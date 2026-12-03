-- 0391 · Formatos imprimibles: registro de cada hoja emitida, folio por servicio, reimpresiones,
-- catálogos del servicio y la lectura de lo que se precarga (docs/propuestas/formatos-imprimibles.md
-- §4–§7; ronda del 2 dic, puntos 5–7 y 25; entrevista del 2 dic, puntos 22–27).
--
-- FRONTERA: son HOJAS EN PAPEL que se imprimen y se entregan en mano. Nada de esto se envía, se lee
-- ni se copia a ningún sistema institucional. La base solo guarda qué se pidió, quién y cuándo.
--
--  · public.formatos_emitidos: una fila por hoja emitida (y una por cada reimpresión, que conserva
--    el folio del original y apunta a él). Guarda el formato, la estancia, el pendiente que la
--    originó (si lo hay) y `contenido`: lo que se capturó antes de imprimir (lista de estudios,
--    región, servicio, material…), con llaves cerradas por formato. NO guarda el PDF (se regenera)
--    ni nada sobre firmas. Folio consecutivo por servicio (único por servicio entre originales).
--    Sin escrituras directas: app.fn_emitir_formato y app.fn_reimprimir_formato, con el servicio y
--    la persona de la sesión (app.exigir_captura). Sin delete. Inmutable.
--  · banderas.formatos de public.configuracion_servicio (versionado y auditado como el resto): la
--    lista corta de estudios de laboratorio del servicio, el paquete prequirúrgico y el texto
--    habitual de riesgos y beneficios del consentimiento. De fábrica no se guarda nada. Solo el jefe
--    (app.fn_configurar_formatos); lo leen todos (app.fn_formatos_config).
--  · app.fn_datos_formato(estancia): lo que Argus ya sabe y se imprime solo (paciente, estancia,
--    cirugía, laboratorios, tratante, jefe o suplente de hoy, quien imprime, identidad).
--
-- El servicio y la persona salen SIEMPRE de la sesión; los ids que llegan (estancia, pendiente,
-- hoja a reimprimir) se buscan solo dentro del servicio de la sesión.

-- ── Formatos y su relación con los pendientes ─────────────────────────────────
create or replace function app.formatos_imprimibles() returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['estudios', 'servicios', 'referencia', 'hoja_quirurgica', 'consentimiento',
               'material', 'transfusion']
$$;

-- Qué formato puede originar cada tipo de pendiente (§4 del análisis).
create or replace function app.formatos_de_pendiente(t public.tipo_pendiente) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case t::text
    when 'labs_prequirurgicos' then array['estudios']
    when 'actualizar_labs' then array['estudios']
    when 'tomar_tsh' then array['estudios']
    when 'hb_posquirurgica' then array['estudios']
    when 'lab_especial' then array['estudios']
    when 'rx_lesion' then array['estudios']
    when 'rx_torax' then array['estudios']
    when 'rx_control' then array['estudios']
    when 'vpo' then array['servicios']
    when 'vpa' then array['servicios']
    when 'ecg' then array['servicios']
    when 'a_cargo_otro_servicio' then array['servicios']
    when 'otro' then array['servicios', 'referencia']
    when 'envio_tercer_nivel' then array['referencia']
    when 'donadores' then array['transfusion']
    when 'transfundir' then array['transfusion']
    when 'programar_cirugia' then array['hoja_quirurgica', 'consentimiento', 'material', 'transfusion']
    else '{}'::text[] end
$$;

-- Llaves admitidas en `contenido` por formato. La app normaliza cada valor contra sus listas
-- cerradas (src/lib/dominio/formatos); aquí se cierra la forma y el tamaño.
create or replace function app.llaves_contenido_formato(p_formato text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case p_formato
    when 'estudios' then array['laboratorio', 'rayos']
    when 'servicios' then array['para', 'motivo', 'diagnostico']
    when 'referencia' then array['prioridad', 'especialidad', 'unidad_destino', 'delegacion_destino',
                                 'diagnostico', 'resumen', 'motivo']
    when 'hoja_quirurgica' then array['prioridad', 'tipo', 'anestesia', 'sangre_quirofano_ml',
                                      'sangre_reserva_ml', 'fecha_solicitada', 'hora', 'tiempo_estimado',
                                      'diagnostico', 'operacion']
    when 'consentimiento' then array['tipo', 'diagnostico', 'procedimiento', 'riesgos', 'beneficios']
    when 'material' then array['material', 'alternativo', 'fecha_cirugia', 'diagnostico']
    when 'transfusion' then array['producto', 'producto_otro', 'prioridad', 'paquetes', 'inmediata_ml',
                                  'reserva_ml', 'transfusiones_previas', 'reacciones', 'fecha_operacion',
                                  'hora_operacion', 'diagnostico']
  end
$$;

create or replace function app.contenido_formato_valido(p_formato text, p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_formato = any (app.formatos_imprimibles())
     and jsonb_typeof(p) = 'object'
     and length(p::text) <= 16000
     and not exists (select from jsonb_object_keys(p) k
                      where k <> all (app.llaves_contenido_formato(p_formato)))
     -- Ningún texto con caracteres de control salvo el salto de línea, ni más largo de 2400.
     and not exists (select from jsonb_path_query(p, 'strict $.**') v
                      where jsonb_typeof(v) = 'string'
                        and (length(v #>> '{}') > 2400 or (v #>> '{}') ~ '[\x01-\x09\x0b-\x1f\x7f]'))
     -- Estudios: al menos una de las dos mitades.
     and (p_formato <> 'estudios'
          or coalesce(jsonb_typeof(p -> 'laboratorio') = 'object', false)
          or coalesce(jsonb_typeof(p -> 'rayos') = 'object', false)), false)
$$;

revoke all on function app.formatos_imprimibles() from public, anon;
revoke all on function app.formatos_de_pendiente(public.tipo_pendiente) from public, anon;
revoke all on function app.llaves_contenido_formato(text) from public, anon;
revoke all on function app.contenido_formato_valido(text, jsonb) from public, anon;
grant execute on function app.formatos_imprimibles() to authenticated, service_role;
grant execute on function app.formatos_de_pendiente(public.tipo_pendiente) to authenticated, service_role;
grant execute on function app.llaves_contenido_formato(text) to authenticated, service_role;
grant execute on function app.contenido_formato_valido(text, jsonb) to authenticated, service_role;

-- ── Tabla ──────────────────────────────────────────────────────────────────────
-- Para la llave foránea compuesta (pendiente del mismo servicio).
alter table public.pendientes add constraint pendientes_id_servicio_unico unique (id, servicio_id);

create table public.formatos_emitidos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  pendiente_id uuid,
  formato text not null check (formato = any (app.formatos_imprimibles())),
  folio integer not null check (folio > 0),
  contenido jsonb not null,
  reimpresion_de uuid,
  clave_idempotencia uuid not null,
  emitido_por uuid not null,
  emitido_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (emitido_por, servicio_id) references public.personal (id, servicio_id),
  check (app.contenido_formato_valido(formato, contenido)),
  constraint formatos_emitidos_id_servicio unique (id, servicio_id),
  constraint formatos_emitidos_clave unique (servicio_id, clave_idempotencia)
);
alter table public.formatos_emitidos
  add foreign key (reimpresion_de, servicio_id) references public.formatos_emitidos (id, servicio_id);
-- Folio consecutivo por servicio entre los originales; la reimpresión conserva el del original.
create unique index formatos_emitidos_folio on public.formatos_emitidos (servicio_id, folio)
  where reimpresion_de is null;
create index formatos_emitidos_estancia on public.formatos_emitidos (estancia_id, emitido_en desc);
create index formatos_emitidos_pendiente on public.formatos_emitidos (pendiente_id) where pendiente_id is not null;

create trigger inmutable before update or delete on public.formatos_emitidos
  for each row execute function app.impedir_cambios();

alter table public.formatos_emitidos enable row level security;
alter table public.formatos_emitidos force row level security;
revoke all on public.formatos_emitidos from anon, authenticated, service_role;
grant select on public.formatos_emitidos to authenticated;
create policy formatos_emitidos_leer on public.formatos_emitidos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));

call auditoria.activar('public.formatos_emitidos');

-- ── Catálogos del servicio (banderas.formatos) ─────────────────────────────────
create or replace function app.formatos_config_fabrica() returns jsonb
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object(
    -- Lista corta de laboratorio (entrevista del 2 dic, punto 23): las doce de la maqueta.
    'laboratorio', jsonb_build_array(
      'Biometría hemática', 'Química sanguínea', 'Electrolitos séricos', 'Tiempos de coagulación',
      'Grupo y Rh', 'Examen general de orina', 'Pruebas de función hepática', 'Perfil tiroideo / TSH',
      'Proteína C reactiva', 'Velocidad de sedimentación', 'Hemoglobina glucosilada', 'Pruebas cruzadas'),
    -- Lo que abre marcado el pendiente «Laboratorios prequirúrgicos» (§5 del análisis).
    'prequirurgicos', jsonb_build_array(
      'Biometría hemática', 'Química sanguínea', 'Tiempos de coagulación', 'Grupo y Rh'),
    -- Texto habitual del servicio (punto 25: uno del servicio, ajustable antes de imprimir). Se
    -- conserva el del formato original con la ortografía corregida.
    'riesgos', 'Infección, sangrado, trombosis, lesión neurovascular, lesión nerviosa por isquemia, '
      || 'fístula, dehiscencia de la herida, anafilaxia, rechazo o reacción al material, lesión renal '
      || 'por sangrado, inestabilidad del material, fractura, rechazo al material de sutura, dolor '
      || 'posquirúrgico, limitación de la movilidad, metalosis, lesión vascular, shock, sepsis, '
      || 'infarto, coma y muerte.',
    'beneficios', 'Limitación del daño.')
$$;

create or replace function app.formatos_config_valida(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_typeof(p) = 'object'
     and not exists (select from jsonb_object_keys(p) k
                      where k not in ('laboratorio', 'prequirurgicos', 'riesgos', 'beneficios'))
     and (not p ? 'laboratorio'
          or (jsonb_typeof(p -> 'laboratorio') = 'array'
              and jsonb_array_length(p -> 'laboratorio') between 1 and 24
              and not exists (select from jsonb_array_elements(p -> 'laboratorio') x
                               where jsonb_typeof(x) <> 'string'
                                  or not app.renglon_identidad_valido(x, 60))))
     and (not p ? 'prequirurgicos'
          or (jsonb_typeof(p -> 'prequirurgicos') = 'array'
              and jsonb_array_length(p -> 'prequirurgicos') <= 24
              and not exists (select from jsonb_array_elements(p -> 'prequirurgicos') x
                               where jsonb_typeof(x) <> 'string'
                                  or not app.renglon_identidad_valido(x, 60))))
     and (not p ? 'riesgos' or (jsonb_typeof(p -> 'riesgos') = 'string'
                                and length(btrim(p ->> 'riesgos')) between 1 and 1500))
     and (not p ? 'beneficios' or (jsonb_typeof(p -> 'beneficios') = 'string'
                                   and length(btrim(p ->> 'beneficios')) between 1 and 600)), false)
$$;

revoke all on function app.formatos_config_fabrica() from public, anon;
revoke all on function app.formatos_config_valida(jsonb) from public, anon;
grant execute on function app.formatos_config_fabrica() to authenticated, service_role;
grant execute on function app.formatos_config_valida(jsonb) to authenticated, service_role;

-- Lo vigente para el servicio de la sesión: cada llave guardada válida o la de fábrica.
create or replace function app.fn_formatos_config() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_guardado jsonb;
  v_fabrica jsonb := app.formatos_config_fabrica();
  v_res jsonb := '{}'::jsonb;
  k text;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select c.banderas -> 'formatos' into v_guardado
    from public.configuracion_servicio c where c.servicio_id = v_servicio;
  foreach k in array array['laboratorio', 'prequirurgicos', 'riesgos', 'beneficios'] loop
    v_res := v_res || jsonb_build_object(k,
      case when v_guardado ? k and app.formatos_config_valida(jsonb_build_object(k, v_guardado -> k))
           then v_guardado -> k else v_fabrica -> k end);
  end loop;
  return v_res || jsonb_build_object(
    'editable', app.es_jefe(),
    'de_fabrica', coalesce(v_guardado, '{}'::jsonb) = '{}'::jsonb);
end $$;

-- Solo el jefe. Lo igual a fábrica no se guarda (null = todo de fábrica).
create or replace function app.fn_configurar_formatos(p_config jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fabrica jsonb := app.formatos_config_fabrica();
  v_limpio jsonb := '{}'::jsonb;
  k text;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia los catálogos de los formatos' using errcode = '42501';
  end if;
  if p_config is not null and jsonb_typeof(p_config) = 'null' then
    p_config := null;
  end if;
  if p_config is not null and not app.formatos_config_valida(p_config) then
    raise exception 'Catálogo de formatos mal formado' using errcode = '22023';
  end if;
  if p_config is not null then
    foreach k in array array['laboratorio', 'prequirurgicos', 'riesgos', 'beneficios'] loop
      if p_config ? k and p_config -> k is distinct from v_fabrica -> k then
        v_limpio := v_limpio || jsonb_build_object(k,
          case when jsonb_typeof(p_config -> k) = 'string' then to_jsonb(btrim(p_config ->> k))
               else (select jsonb_agg(to_jsonb(btrim(x #>> '{}'))) from jsonb_array_elements(p_config -> k) x) end);
      end if;
    end loop;
  end if;
  if v_limpio = '{}'::jsonb then
    update public.configuracion_servicio c set banderas = c.banderas - 'formatos'
     where c.servicio_id = v_servicio and c.banderas ? 'formatos';
  else
    update public.configuracion_servicio c set banderas = jsonb_set(c.banderas, '{formatos}', v_limpio)
     where c.servicio_id = v_servicio and c.banderas -> 'formatos' is distinct from v_limpio;
  end if;
  return app.fn_formatos_config();
end $$;

-- ── Emitir y reimprimir ────────────────────────────────────────────────────────
create or replace function app.fn_emitir_formato(
  p_estancia uuid, p_formato text, p_contenido jsonb, p_pendiente uuid, p_clave uuid
) returns public.formatos_emitidos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_persona uuid := app.personal_actual();
  v_unidad uuid;
  v_tipo public.tipo_pendiente;
  v_folio integer;
  v_fila public.formatos_emitidos;
begin
  if p_clave is null then
    raise exception 'Falta la clave de la emisión' using errcode = '22023';
  end if;
  -- Repetir con la misma clave devuelve la misma hoja (doble toque, reintento de red).
  select * into v_fila from public.formatos_emitidos f
   where f.servicio_id = v_servicio and f.clave_idempotencia = p_clave;
  if found then
    return v_fila;
  end if;
  if p_formato is null or not (p_formato = any (app.formatos_imprimibles())) then
    raise exception 'Formato desconocido' using errcode = '22023';
  end if;
  if p_contenido is null or not app.contenido_formato_valido(p_formato, p_contenido) then
    raise exception 'Lo capturado para el formato está mal formado' using errcode = '22023';
  end if;
  select e.unidad_id into v_unidad from public.estancias e
   where e.id = p_estancia and e.servicio_id = v_servicio and e.invalidada_en is null;
  if v_unidad is null then
    raise exception 'Paciente no encontrado en este servicio' using errcode = 'P0002';
  end if;
  if p_pendiente is not null then
    select p.tipo into v_tipo from public.pendientes p
     where p.id = p_pendiente and p.servicio_id = v_servicio and p.estancia_id = p_estancia;
    if v_tipo is null then
      raise exception 'Pendiente no encontrado en este paciente' using errcode = 'P0002';
    end if;
    if not (p_formato = any (app.formatos_de_pendiente(v_tipo))) then
      raise exception 'Ese pendiente no se pide con este formato' using errcode = '22023';
    end if;
  end if;
  -- Folio consecutivo por servicio: un candado por servicio mientras se asigna.
  perform pg_advisory_xact_lock(hashtextextended('formatos_folio:' || v_servicio::text, 0));
  select coalesce(max(f.folio), 0) + 1 into v_folio
    from public.formatos_emitidos f where f.servicio_id = v_servicio;
  insert into public.formatos_emitidos
    (unidad_id, servicio_id, estancia_id, pendiente_id, formato, folio, contenido,
     clave_idempotencia, emitido_por)
  values (v_unidad, v_servicio, p_estancia, p_pendiente, p_formato, v_folio, p_contenido,
          p_clave, v_persona)
  returning * into v_fila;
  return v_fila;
end $$;

create or replace function app.fn_reimprimir_formato(p_formato_emitido uuid, p_clave uuid)
returns public.formatos_emitidos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_persona uuid := app.personal_actual();
  v_orig public.formatos_emitidos;
  v_fila public.formatos_emitidos;
begin
  if p_clave is null then
    raise exception 'Falta la clave de la emisión' using errcode = '22023';
  end if;
  select * into v_fila from public.formatos_emitidos f
   where f.servicio_id = v_servicio and f.clave_idempotencia = p_clave;
  if found then
    return v_fila;
  end if;
  select * into v_orig from public.formatos_emitidos f
   where f.id = p_formato_emitido and f.servicio_id = v_servicio;
  if v_orig.id is null then
    raise exception 'Hoja no encontrada en este servicio' using errcode = 'P0002';
  end if;
  insert into public.formatos_emitidos
    (unidad_id, servicio_id, estancia_id, pendiente_id, formato, folio, contenido, reimpresion_de,
     clave_idempotencia, emitido_por)
  values (v_orig.unidad_id, v_servicio, v_orig.estancia_id, v_orig.pendiente_id, v_orig.formato,
          v_orig.folio, v_orig.contenido, coalesce(v_orig.reimpresion_de, v_orig.id), p_clave, v_persona)
  returning * into v_fila;
  return v_fila;
end $$;

-- Hojas emitidas de un paciente (la entrada «Formatos» de la ficha): originales con cuántas
-- reimpresiones llevan, quién y cuándo.
create or replace function app.fn_formatos_de_estancia(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', f.id, 'formato', f.formato, 'folio', f.folio, 'contenido', f.contenido,
             'pendiente_id', f.pendiente_id, 'emitido_en', f.emitido_en,
             'emitido_por', p.nombre_completo,
             'reimpresiones', (select count(*) from public.formatos_emitidos r
                                where r.reimpresion_de = f.id and r.servicio_id = v_servicio),
             'ultima_en', (select max(r.emitido_en) from public.formatos_emitidos r
                            where r.reimpresion_de = f.id and r.servicio_id = v_servicio))
           order by f.emitido_en desc, f.folio desc)
      from public.formatos_emitidos f
      left join public.personal p on p.id = f.emitido_por and p.servicio_id = v_servicio
     where f.servicio_id = v_servicio and f.estancia_id = p_estancia and f.reimpresion_de is null),
    '[]'::jsonb);
end $$;

-- ── Lo que se precarga ─────────────────────────────────────────────────────────
-- Persona como se imprime al pie: nombre, matrícula y cargo.
create or replace function app.persona_de_formato(p_persona uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'nombre', p.nombre_completo,
           'matricula', coalesce(mb.matricula, r.matricula),
           'tipo', p.tipo,
           'grado', r.grado)
    from public.personal p
    left join public.medicos_base mb on mb.personal_id = p.id and mb.servicio_id = p_servicio
    left join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
   where p.id = p_persona and p.servicio_id = p_servicio
$$;

create or replace function app.fn_datos_formato(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_hoy date;
  v_e public.estancias;
  v_p public.pacientes;
  v_c public.cirugias;
  v_fecha_cx date;
  v_duracion integer;
  v_jefe uuid;
  v_suplente boolean := false;
  v_labs jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select * into v_e from public.estancias e
   where e.id = p_estancia and e.servicio_id = v_servicio and e.invalidada_en is null;
  if v_e.id is null then
    raise exception 'Paciente no encontrado en este servicio' using errcode = 'P0002';
  end if;
  select * into v_p from public.pacientes p where p.id = v_e.paciente_id and p.unidad_id = v_e.unidad_id;
  v_hoy := (now() at time zone app.zona_horaria_servicio(v_servicio))::date;
  -- La cirugía vigente de la estancia (en cola, programada o suspendida), la más reciente.
  select * into v_c from public.cirugias c
   where c.estancia_id = v_e.id and c.servicio_id = v_servicio
     and c.estado in ('en_cola', 'programada', 'suspendida')
   order by c.solicitada_en desc limit 1;
  if v_c.id is not null then
    select cp.fecha_cirugia into v_fecha_cx from public.cirugia_preparacion cp
     where cp.cirugia_id = v_c.id and cp.servicio_id = v_servicio;
    select cp.duracion_estimada_min into v_duracion from public.cat_procedimientos cp
     where cp.id = v_c.procedimiento_planeado_id and cp.servicio_id = v_servicio;
  end if;
  -- Jefe o suplente de hoy (entrevista del 2 dic, punto 24): ya impreso, solo firma.
  select s.personal_id into v_jefe from public.suplencias_jefatura s
   where s.servicio_id = v_servicio and s.anulado_en is null and v_hoy between s.desde and s.hasta
   order by s.creado_en desc limit 1;
  v_suplente := v_jefe is not null;
  if v_jefe is null then
    select p.id into v_jefe from public.personal p
     where p.servicio_id = v_servicio and p.tipo = 'jefe' and p.activo
     order by p.creado_en limit 1;
  end if;
  v_labs := app.censo_labs_vigentes(v_e.id);
  return jsonb_build_object(
    'hoy', v_hoy,
    'zona', app.zona_horaria_servicio(v_servicio),
    'paciente', jsonb_build_object(
      'nombre', v_p.nombre_completo, 'nss', v_p.nss, 'agregado', v_p.agregado, 'curp', v_p.curp,
      'sexo', v_p.sexo, 'telefono', v_p.telefono, 'tipo_sangre', v_p.tipo_sangre,
      'edad', coalesce(extract(year from age(v_hoy, v_p.fecha_nacimiento))::integer, v_e.edad_al_ingreso)),
    'estancia', jsonb_build_object(
      'id', v_e.id, 'cama', v_e.cama, 'diagnostico_texto', v_e.diagnostico_texto,
      'diagnostico_cie10', v_e.diagnostico_cie10, 'lado', v_e.lado, 'ingreso_en', v_e.ingreso_en,
      'fecha_ingreso', (v_e.ingreso_en at time zone app.zona_horaria_servicio(v_servicio))::date,
      'comorbilidades', to_jsonb(v_e.comorbilidades), 'comorbilidad_otra', v_e.comorbilidad_otra,
      'hb_ultima', v_e.hb_ultima, 'envio_destino', v_e.envio_tercer_nivel_destino,
      'region', (select d.region_anatomica from public.cat_diagnosticos d
                  where d.cie10 = v_e.diagnostico_cie10),
      'egresado', v_e.egreso_en is not null),
    'labs', v_labs,
    'cirugia', case when v_c.id is null then null else jsonb_build_object(
      'id', v_c.id, 'estado', v_c.estado, 'origen', v_c.origen,
      'prioridad', coalesce(v_c.prioridad_manual, v_c.prioridad_calculada),
      'diagnostico_texto', v_c.diagnostico_texto, 'diagnostico_cie10', v_c.diagnostico_cie10,
      'procedimiento', v_c.procedimiento_planeado_texto, 'requiere_material', v_c.requiere_material,
      'fecha', v_fecha_cx, 'duracion_min', v_duracion) end,
    'tratante', case when v_e.medico_tratante_id is null then null
                     else app.persona_de_formato(v_e.medico_tratante_id, v_servicio) end,
    'jefe', case when v_jefe is null then null
                 else app.persona_de_formato(v_jefe, v_servicio) || jsonb_build_object('suplente', v_suplente) end,
    'quien', case when app.personal_actual() is null then null
                  else app.persona_de_formato(app.personal_actual(), v_servicio) end);
end $$;

revoke all on function app.fn_formatos_config() from public, anon, service_role;
revoke all on function app.fn_configurar_formatos(jsonb) from public, anon, service_role;
revoke all on function app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid) from public, anon, service_role;
revoke all on function app.fn_reimprimir_formato(uuid, uuid) from public, anon, service_role;
revoke all on function app.fn_formatos_de_estancia(uuid) from public, anon, service_role;
revoke all on function app.persona_de_formato(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_datos_formato(uuid) from public, anon, service_role;
grant execute on function app.fn_formatos_config() to authenticated;
grant execute on function app.fn_configurar_formatos(jsonb) to authenticated;
grant execute on function app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid) to authenticated;
grant execute on function app.fn_reimprimir_formato(uuid, uuid) to authenticated;
grant execute on function app.fn_formatos_de_estancia(uuid) to authenticated;
grant execute on function app.fn_datos_formato(uuid) to authenticated;
