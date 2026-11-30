-- Laboratorios por batería y fecha de toma obligatoria (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md, §2).
--
--   1. public.baterias_laboratorio: una toma (fecha y, si se sabe, hora) con todos sus valores.
--      Dos tomas de fechas distintas son dos baterías; un laboratorio suelto es una batería de un
--      renglón. Inmutable (lo equivocado se anula renglón por renglón, como siempre).
--   2. laboratorios.bateria_id y laboratorios_personalizados.bateria_id: cada renglón nuevo cuelga
--      de su batería (misma estancia por llave compuesta). Los guardados antes quedan sin batería
--      (nulo): no se inventa a qué toma pertenecían.
--   3. La fecha de toma la pone SIEMPRE quien captura: fn_capturar_laboratorios,
--      fn_agregar_laboratorio y fn_completar_ingreso (con laboratorios) ya no caen a now() ni al
--      ingreso; sin fecha, 22023. Futura (más de 5 min): 22023, como antes. Más de 30 días antes
--      del ingreso: 22023 (la regla que ya tenían los personalizados).
--   4. app.fn_capturar_bateria: la batería completa (fijos y otros) en UNA llamada, atómica e
--      idempotente por su clave. Mismos efectos que capturar laboratorios: Hb del censo, cierra
--      pendientes de laboratorio, avisos de Hb posquirúrgica, recalcula el estado.
--   5. Foto de la hoja: adjuntos.bateria_id y app.fn_reservar_hoja_laboratorio (documento PDF
--      "Hoja de laboratorio", fecha = la de la toma). No toca app.fn_reservar_adjunto.
--   6. Lectura: app.baterias_de(estancia), agrupada por batería, con la vigencia que ya existe
--      (el último valor no anulado de cada laboratorio es el vigente; no hay plazo en días).
--
-- Corre sobre staging con datos: agrega una tabla, tres columnas nulas y funciones; reemplaza
-- funciones con la MISMA firma (los grants siguen). Sin privilegios por omisión (guarda 16): la
-- tabla nueva solo da SELECT a authenticated; nada a service_role.

-- ── 1. Baterías ────────────────────────────────────────────────────────────────
create table public.baterias_laboratorio (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  clave_idempotencia uuid unique,
  -- Orden de captura: desempata tomas con la misma hora.
  secuencia bigint generated always as identity,
  tomado_en timestamptz not null,
  -- false: solo se eligió el día (la hora guardada es convencional, no se muestra).
  con_hora boolean not null default false,
  contexto public.contexto_laboratorio not null,
  cirugia_id uuid references public.cirugias (id),
  capturado_por uuid,
  capturado_sesion uuid,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (capturado_por, servicio_id) references public.personal (id, servicio_id),
  constraint baterias_laboratorio_id_estancia unique (id, estancia_id)
);
create index baterias_laboratorio_estancia on public.baterias_laboratorio (estancia_id, tomado_en desc);

create trigger inmutable before update or delete on public.baterias_laboratorio
  for each row execute function app.impedir_cambios();

alter table public.baterias_laboratorio enable row level security;
alter table public.baterias_laboratorio force row level security;
revoke all on public.baterias_laboratorio from public, anon, authenticated, service_role;
grant select on public.baterias_laboratorio to authenticated;
-- Como los laboratorios: jefe, personal y quirófano del servicio.
create policy baterias_laboratorio_leer on public.baterias_laboratorio for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.baterias_laboratorio');

-- ── 2. Renglones y foto ligados a su batería ───────────────────────────────────
alter table public.laboratorios
  add column bateria_id uuid,
  add constraint laboratorios_bateria_misma_estancia
    foreign key (bateria_id, estancia_id) references public.baterias_laboratorio (id, estancia_id);
create index laboratorios_bateria on public.laboratorios (bateria_id) where bateria_id is not null;

alter table public.laboratorios_personalizados
  add column bateria_id uuid,
  add constraint laboratorios_personalizados_bateria_misma_estancia
    foreign key (bateria_id, estancia_id) references public.baterias_laboratorio (id, estancia_id);
create index laboratorios_personalizados_bateria
  on public.laboratorios_personalizados (bateria_id) where bateria_id is not null;

alter table public.adjuntos
  add column bateria_id uuid,
  add constraint adjuntos_bateria_misma_estancia
    foreign key (bateria_id, estancia_id) references public.baterias_laboratorio (id, estancia_id),
  add constraint adjuntos_bateria_documento check (bateria_id is null or tipo = 'documento');
create index adjuntos_bateria on public.adjuntos (bateria_id) where bateria_id is not null;

-- La batería es parte de la identidad (laboratorios ya es fila fija por app.censo_fila_fija).
create or replace function app.lab_personalizado_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.estancia_id, new.clave_idempotencia, new.secuencia,
      new.capturado_por, new.capturado_sesion, new.creado_en, new.bateria_id)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.estancia_id, old.clave_idempotencia, old.secuencia,
      old.capturado_por, old.capturado_sesion, old.creado_en, old.bateria_id) then
    raise exception 'La identidad de un laboratorio no cambia' using errcode = 'P0001';
  end if;
  if old.anulado_en is not null then
    raise exception 'Un laboratorio anulado ya no cambia' using errcode = 'P0001';
  end if;
  if new.anulado_en is not null then
    new.anulado_en := now();
  end if;
  if (new.nombre, new.valor, new.unidad, new.tomado_en) is distinct from (old.nombre, old.valor, old.unidad, old.tomado_en) then
    new.corregido_en := now();
  end if;
  return new;
end $$;

create or replace function app.adjunto_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.estancia_id, new.paciente_id, new.archivo_id, new.tipo,
      new.creado_por, new.creado_en, new.pendiente_id, new.bateria_id)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.estancia_id, old.paciente_id, old.archivo_id, old.tipo,
      old.creado_por, old.creado_en, old.pendiente_id, old.bateria_id) then
    raise exception 'La identidad de un adjunto no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── 3. Fecha de toma: la pone quien captura ────────────────────────────────────
-- Valida la fecha de una toma: obligatoria, no futura (5 min de margen por relojes) y no de más
-- de 30 días antes del ingreso (la regla de los personalizados, ahora para toda toma nueva).
create or replace function app.censo_validar_toma(p_tomado_en timestamptz, p_ingreso timestamptz) returns void
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_tomado_en is null then
    raise exception 'Elige la fecha de toma del laboratorio' using errcode = '22023', hint = 'fecha_toma';
  end if;
  if p_tomado_en > now() + interval '5 minutes' then
    raise exception 'La fecha del laboratorio no puede ser futura' using errcode = '22023';
  end if;
  if p_tomado_en < p_ingreso - interval '30 days' then
    raise exception 'La fecha de toma no corresponde a este internamiento' using errcode = '22023';
  end if;
end $$;

-- Contexto de una toma: posquirúrgico si hay una cirugía realizada antes (o la indicada).
create or replace function app.censo_contexto_de_toma(
  e public.estancias, p_tomado_en timestamptz, p_contexto public.contexto_laboratorio, p_cirugia uuid,
  out contexto public.contexto_laboratorio, out cirugia_id uuid
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  cirugia_id := p_cirugia;
  if cirugia_id is not null then
    if not exists (select from public.cirugias c where c.id = cirugia_id and c.estancia_id = e.id) then
      raise exception 'La cirugía no es de este internamiento' using errcode = '22023';
    end if;
  else
    select c.id into cirugia_id from public.cirugias c
     where c.estancia_id = e.id and c.estado = 'realizada'
       and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) <= p_tomado_en
     order by coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) desc limit 1;
  end if;
  contexto := coalesce(p_contexto,
                       (case when cirugia_id is not null then 'posquirurgico' else 'prequirurgico' end)
                         ::public.contexto_laboratorio);
  if contexto <> 'posquirurgico' and p_cirugia is null then
    cirugia_id := null;
  end if;
end $$;

-- Crea la batería de una toma (la fecha ya validada).
create or replace function app.censo_nueva_bateria(
  e public.estancias, p_tomado_en timestamptz, p_con_hora boolean,
  p_contexto public.contexto_laboratorio, p_cirugia uuid, p_clave uuid
) returns public.baterias_laboratorio
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c record;
  b public.baterias_laboratorio;
begin
  perform app.censo_validar_toma(p_tomado_en, e.ingreso_en);
  select * into c from app.censo_contexto_de_toma(e, p_tomado_en, p_contexto, p_cirugia);
  insert into public.baterias_laboratorio
    (unidad_id, servicio_id, estancia_id, clave_idempotencia, tomado_en, con_hora, contexto, cirugia_id,
     capturado_por, capturado_sesion)
  values (e.unidad_id, e.servicio_id, e.id, p_clave, p_tomado_en, coalesce(p_con_hora, false), c.contexto,
          c.cirugia_id, app.personal_actual(), auth.uid())
  returning * into b;
  return b;
end $$;

-- Los cinco fijos de una batería y sus efectos (lo que hacía fn_capturar_laboratorios desde 0042):
-- Hb del censo, cierra pendientes de laboratorio, avisos de Hb posquirúrgica (uno breve por
-- cirugía; "valorar transfusión" por toma) y recalcula el estado. No recalcula si p_recalcular
-- es false (la batería lo hace una vez al final).
create or replace function app.censo_capturar_fijos(
  e public.estancias, b public.baterias_laboratorio,
  p_hb numeric, p_tp_seg numeric, p_plaquetas integer, p_glucosa numeric, p_tsh numeric,
  p_clave uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  l public.laboratorios;
  v_labs jsonb;
  v_cerrar public.tipo_pendiente[] := array['labs_tomados', 'actualizar_labs']::public.tipo_pendiente[];
  v_alertas jsonb := '[]'::jsonb;
  v_nombre text;
  v_id uuid;
begin
  insert into public.laboratorios
    (unidad_id, servicio_id, estancia_id, cirugia_id, clave_idempotencia, tomado_en, contexto,
     hb, tp_seg, plaquetas, glucosa, tsh, capturado_por, bateria_id)
  values (e.unidad_id, e.servicio_id, e.id, b.cirugia_id, p_clave, b.tomado_en, b.contexto,
          p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh, app.personal_actual(), b.id)
  returning * into l;

  perform app.censo_actualizar_hb(e.id);

  v_labs := app.censo_labs_vigentes(e.id);
  if v_labs -> 'hb' <> 'null'::jsonb and v_labs -> 'tp' <> 'null'::jsonb
     and v_labs -> 'plaquetas' <> 'null'::jsonb then
    v_cerrar := v_cerrar || 'labs_prequirurgicos'::public.tipo_pendiente;
  end if;
  if p_tsh is not null then
    v_cerrar := v_cerrar || 'tomar_tsh'::public.tipo_pendiente;
  end if;
  if p_hb is not null and b.contexto = 'posquirurgico' then
    v_cerrar := v_cerrar || 'hb_posquirurgica'::public.tipo_pendiente;
  end if;
  perform app.censo_cerrar_pendientes(e.id, v_cerrar, 'resuelto', 'Resultados capturados');

  if p_hb is not null and b.contexto = 'posquirurgico' and p_hb < (cfg ->> 'hb_baja')::numeric then
    select p.nombre_completo into v_nombre from public.pacientes p where p.id = e.paciente_id;
    insert into public.notificaciones
      (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
    values (e.unidad_id, e.servicio_id, e.medico_tratante_id, 'hb_posquirurgica_baja', 'atencion',
            left(format('Hb posquirúrgica %s g/dL · %s', p_hb, coalesce('cama ' || e.cama, v_nombre)), 200),
            left(format('%s: hemoglobina posquirúrgica menor de %s g/dL.', v_nombre, cfg ->> 'hb_baja'), 2000),
            'estancia', e.id,
            'censo:hb_posquirurgica:' || e.id::text || ':' || coalesce(b.cirugia_id::text, 'sin_cirugia'))
    on conflict (servicio_id, clave_dedupe) do nothing
    returning id into v_id;
    v_alertas := v_alertas || jsonb_build_object('clave', 'hb_posquirurgica_baja', 'nueva', v_id is not null);
    v_id := null;
    if p_hb < (cfg ->> 'hb_transfusion')::numeric then
      insert into public.notificaciones
        (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      values (e.unidad_id, e.servicio_id, e.medico_tratante_id, 'valorar_transfusion', 'urgente',
              left(format('Valorar transfusión · Hb %s g/dL · %s', p_hb, coalesce('cama ' || e.cama, v_nombre)), 200),
              left(format('%s: hemoglobina posquirúrgica menor de %s g/dL. Valorar transfusión.', v_nombre,
                          cfg ->> 'hb_transfusion'), 2000),
              'estancia', e.id, 'censo:transfusion:' || l.id::text)
      on conflict (servicio_id, clave_dedupe) do nothing
      returning id into v_id;
      v_alertas := v_alertas || jsonb_build_object('clave', 'valorar_transfusion', 'nueva', v_id is not null);
    end if;
  end if;
  return jsonb_build_object('laboratorio_id', l.id, 'alertas', v_alertas);
end $$;

-- Misma firma y respuesta que en 0042; ahora la fecha es obligatoria y el renglón nace en su
-- propia batería (un laboratorio suelto es una batería de un renglón).
create or replace function app.fn_capturar_laboratorios(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_tomado_en timestamptz default null,
  p_contexto public.contexto_laboratorio default null,
  p_cirugia uuid default null,
  p_clave_idempotencia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  l public.laboratorios;
  b public.baterias_laboratorio;
  r jsonb;
begin
  if coalesce(p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh) is null then
    raise exception 'Captura al menos un valor de laboratorio' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into l from public.laboratorios where clave_idempotencia = p_clave_idempotencia;
    if found then
      if l.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return jsonb_build_object('laboratorio_id', l.id, 'repetido', true, 'contexto', l.contexto,
                                'cirugia_id', l.cirugia_id, 'alertas', '[]'::jsonb, 'bateria_id', l.bateria_id);
    end if;
  end if;
  b := app.censo_nueva_bateria(e, p_tomado_en, true, p_contexto, p_cirugia, null);
  r := app.censo_capturar_fijos(e, b, p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh, p_clave_idempotencia);
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('laboratorio_id', r ->> 'laboratorio_id', 'repetido', false, 'contexto', b.contexto,
                            'cirugia_id', b.cirugia_id, 'alertas', r -> 'alertas', 'bateria_id', b.id);
end $$;

-- Misma firma que en 0078; la fecha es obligatoria y el renglón nace en su propia batería.
create or replace function app.fn_agregar_laboratorio(
  p_estancia uuid,
  p_nombre text,
  p_valor text,
  p_unidad text default null,
  p_tomado_en timestamptz default null,
  p_clave_idempotencia uuid default null
) returns public.laboratorios_personalizados
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nombre text := app.texto_corto(p_nombre);
  v_valor text := app.texto_corto(p_valor);
  v_unidad text := app.texto_corto(p_unidad);
  l public.laboratorios_personalizados;
  b public.baterias_laboratorio;
begin
  if p_clave_idempotencia is not null then
    select * into l from public.laboratorios_personalizados where clave_idempotencia = p_clave_idempotencia;
    if found then
      if l.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return l;
    end if;
  end if;
  perform app.censo_validar_toma(p_tomado_en, e.ingreso_en);
  perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, p_tomado_en, e.ingreso_en);
  b := app.censo_nueva_bateria(e, p_tomado_en, true, null, null, null);
  insert into public.laboratorios_personalizados
    (unidad_id, servicio_id, estancia_id, clave_idempotencia, nombre, valor, unidad, tomado_en,
     capturado_por, capturado_sesion, bateria_id)
  values (e.unidad_id, e.servicio_id, e.id, p_clave_idempotencia, v_nombre, v_valor, v_unidad, p_tomado_en,
          app.personal_actual(), auth.uid(), b.id)
  returning * into l;
  return l;
end $$;

-- Misma firma que en 0138. Con laboratorios, la fecha de toma es obligatoria (antes caía al
-- ingreso). La app ya no manda laboratorios por aquí: usa app.fn_capturar_bateria.
create or replace function app.fn_completar_ingreso(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_labs_tomados_en timestamptz default null,
  p_protocolo text[] default '{}',
  p_impedimentos text[] default null,
  p_pedir_hb_posquirurgica boolean default false,
  p_labs_especiales text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_tipos public.tipo_pendiente[];
begin
  if not coalesce(p_protocolo, '{}') <@ array['labs', 'ecg', 'rx_lesion', 'rx_torax'] then
    raise exception 'Protocolo desconocido (labs, ecg, rx_lesion, rx_torax)' using errcode = '22023';
  end if;
  if coalesce(p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh) is not null then
    if p_labs_tomados_en is null then
      raise exception 'Elige la fecha de toma del laboratorio' using errcode = '22023', hint = 'fecha_toma';
    end if;
    perform app.fn_capturar_laboratorios(
      p_estancia => e.id, p_hb => p_hb, p_tp_seg => p_tp_seg, p_plaquetas => p_plaquetas,
      p_glucosa => p_glucosa, p_tsh => p_tsh, p_tomado_en => p_labs_tomados_en,
      p_contexto => case when e.via_ingreso = 'posquirurgico' then 'posquirurgico' else 'prequirurgico' end
                      ::public.contexto_laboratorio,
      p_clave_idempotencia => md5('censo:ingreso:labs:' || e.id::text)::uuid);
  end if;
  v_tipos := array(select case t when 'labs' then 'labs_prequirurgicos' else t end::public.tipo_pendiente
                     from unnest(coalesce(p_protocolo, '{}')) t);
  if cardinality(v_tipos) > 0 then
    perform app.censo_cerrar_pendientes(e.id, v_tipos, 'resuelto', 'Ya lo tenía al ingresar');
  end if;
  -- p_impedimentos ya no se usa (ronda 2): se acepta y se ignora para no romper llamadas viejas.
  if coalesce(p_pedir_hb_posquirurgica, false) then
    perform app.fn_crear_pendiente(e.id, 'hb_posquirurgica');
  end if;
  perform app.fn_crear_pendiente(e.id, 'lab_especial', l)
     from unnest(coalesce(p_labs_especiales, '{}')) l where length(trim(l)) > 0;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'estado', e.estado, 'version', e.version,
                            'semaforo', app.semaforo_prequirurgico(e));
end $$;

-- ── 4. La batería en una sola operación ────────────────────────────────────────
-- p_fijos: {"hb": 12.1, "tp_seg": 13, "plaquetas": 240000, "glucosa": 110, "tsh": 2.1} (los que
--          haya; null o ausente = no se capturó).
-- p_otros: [{"nombre": "NT-proBNP", "valor": "1450", "unidad": "pg/mL"}, …] (valor como se lee).
-- p_con_hora: false si solo se eligió el día. p_clave_idempotencia: obligatoria; repetir con la
-- misma clave devuelve la batería ya guardada (repetido = true) sin tocar nada.
-- Devuelve {bateria_id, repetido, tomado_en, contexto, cirugia_id, laboratorio_id, otros: [id],
-- alertas, estado}.
create or replace function app.fn_capturar_bateria(
  p_estancia uuid,
  p_tomado_en timestamptz,
  p_clave_idempotencia uuid,
  p_fijos jsonb default '{}'::jsonb,
  p_otros jsonb default '[]'::jsonb,
  p_con_hora boolean default false,
  p_contexto public.contexto_laboratorio default null,
  p_cirugia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  b public.baterias_laboratorio;
  f jsonb := coalesce(p_fijos, '{}'::jsonb);
  o jsonb := coalesce(p_otros, '[]'::jsonb);
  v_hb numeric;
  v_tp numeric;
  v_plt numeric;
  v_glu numeric;
  v_tsh numeric;
  r jsonb := null;
  x jsonb;
  v_nombre text;
  v_valor text;
  v_unidad text;
  v_vistos text[] := '{}';
  v_ids jsonb := '[]'::jsonb;
  lp public.laboratorios_personalizados;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la captura' using errcode = '22023';
  end if;
  select * into b from public.baterias_laboratorio where clave_idempotencia = p_clave_idempotencia;
  if found then
    if b.estancia_id <> e.id then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'bateria_id', b.id, 'repetido', true, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
      'cirugia_id', b.cirugia_id,
      'laboratorio_id', (select l.id from public.laboratorios l where l.bateria_id = b.id limit 1),
      'otros', (select coalesce(jsonb_agg(l.id order by l.secuencia), '[]'::jsonb)
                  from public.laboratorios_personalizados l where l.bateria_id = b.id),
      'alertas', '[]'::jsonb, 'estado', e.estado);
  end if;

  if jsonb_typeof(f) <> 'object' or jsonb_typeof(o) <> 'array' then
    raise exception 'Formato de la batería no reconocido' using errcode = '22023';
  end if;
  if exists (select from jsonb_object_keys(f) k where k not in ('hb', 'tp_seg', 'plaquetas', 'glucosa', 'tsh')) then
    raise exception 'Laboratorio fijo desconocido (hb, tp_seg, plaquetas, glucosa, tsh)' using errcode = '22023';
  end if;
  if exists (select from jsonb_each(f) k where jsonb_typeof(k.value) not in ('number', 'null')) then
    raise exception 'Los valores de los laboratorios fijos son números' using errcode = '22023';
  end if;
  v_hb := (f ->> 'hb')::numeric;
  v_tp := (f ->> 'tp_seg')::numeric;
  v_plt := (f ->> 'plaquetas')::numeric;
  v_glu := (f ->> 'glucosa')::numeric;
  v_tsh := (f ->> 'tsh')::numeric;
  if v_plt is not null and v_plt <> trunc(v_plt) then
    raise exception 'Las plaquetas van en número entero' using errcode = '22023';
  end if;
  if jsonb_array_length(o) > 30 then
    raise exception 'Una batería lleva hasta 30 laboratorios agregados' using errcode = '22023';
  end if;
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh) is null and jsonb_array_length(o) = 0 then
    raise exception 'Captura al menos un valor de laboratorio' using errcode = '22023';
  end if;

  -- Fecha primero (obligatoria, no futura, del internamiento), luego cada renglón agregado.
  perform app.censo_validar_toma(p_tomado_en, e.ingreso_en);
  for x in select value from jsonb_array_elements(o) loop
    if jsonb_typeof(x) <> 'object' then
      raise exception 'Formato de la batería no reconocido' using errcode = '22023';
    end if;
    v_nombre := app.texto_corto(x ->> 'nombre');
    v_valor := app.texto_corto(x ->> 'valor');
    v_unidad := app.texto_corto(x ->> 'unidad');
    perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, p_tomado_en, e.ingreso_en);
    if lower(v_nombre) = any (v_vistos) then
      raise exception '% está dos veces en la misma toma', v_nombre using errcode = '22023';
    end if;
    v_vistos := v_vistos || lower(v_nombre);
  end loop;

  b := app.censo_nueva_bateria(e, p_tomado_en, p_con_hora, p_contexto, p_cirugia, p_clave_idempotencia);
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh) is not null then
    r := app.censo_capturar_fijos(e, b, v_hb, v_tp, v_plt::integer, v_glu, v_tsh, null);
  end if;
  for x in select value from jsonb_array_elements(o) loop
    insert into public.laboratorios_personalizados
      (unidad_id, servicio_id, estancia_id, nombre, valor, unidad, tomado_en, capturado_por, capturado_sesion,
       bateria_id)
    values (e.unidad_id, e.servicio_id, e.id, app.texto_corto(x ->> 'nombre'), app.texto_corto(x ->> 'valor'),
            app.texto_corto(x ->> 'unidad'), b.tomado_en, app.personal_actual(), auth.uid(), b.id)
    returning * into lp;
    v_ids := v_ids || to_jsonb(lp.id);
  end loop;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object(
    'bateria_id', b.id, 'repetido', false, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
    'cirugia_id', b.cirugia_id, 'laboratorio_id', r ->> 'laboratorio_id', 'otros', v_ids,
    'alertas', coalesce(r -> 'alertas', '[]'::jsonb), 'estado', e.estado);
end $$;

-- ── 5. Foto de la hoja de laboratorio ──────────────────────────────────────────
-- Reserva un documento PDF ligado a la batería ("Hoja de laboratorio", fecha de la toma), con la
-- misma cuota que el resto de adjuntos. Después: subida directa y confirmación, como siempre.
create or replace function app.fn_reservar_hoja_laboratorio(
  p_bateria uuid,
  p_bytes bigint,
  p_paginas integer default 1
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  b public.baterias_laboratorio;
  e public.estancias;
  cfg jsonb;
  v_max_archivos integer;
  v_max_bytes bigint;
  v_usados record;
  a public.archivos;
  j public.adjuntos;
begin
  select * into b from public.baterias_laboratorio where id = p_bateria and servicio_id = v_servicio;
  if not found then
    raise exception 'Laboratorios no encontrados' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(b.estancia_id);
  if p_paginas is null or p_paginas not between 1 and 50 then
    raise exception 'Páginas: de 1 a 50' using errcode = '22023';
  end if;
  cfg := app.config_censo(e.servicio_id);
  v_max_archivos := greatest(1, (cfg ->> 'adjuntos_max_por_estancia')::integer);
  v_max_bytes := greatest(1, (cfg ->> 'adjuntos_mb_por_estancia')::numeric) * 1048576;
  select * into v_usados from app.adjuntos_ocupacion(e.id);
  if v_usados.archivos + 1 > v_max_archivos
     or v_usados.bytes + coalesce(p_bytes, 0) > v_max_bytes then
    raise exception 'Este internamiento llegó al límite de adjuntos (% archivos, % MB)',
      v_max_archivos, v_max_bytes / 1048576 using errcode = '22023', hint = 'cuota_adjuntos';
  end if;
  a := app.insertar_archivo(e.servicio_id, 'documento', 'application/pdf', p_bytes, 'estancia', e.id,
                            app.personal_actual());
  insert into public.adjuntos
    (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, titulo, fecha, paginas, creado_por,
     bateria_id)
  values (e.unidad_id, e.servicio_id, e.id, e.paciente_id, a.id, 'documento', 'Hoja de laboratorio',
          app.fecha_merida(b.tomado_en), p_paginas, app.personal_actual(), b.id)
  returning * into j;
  return jsonb_build_object(
    'adjunto_id', j.id, 'archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes,
    'bateria_id', j.bateria_id,
    'cuota', jsonb_build_object('archivos', v_usados.archivos + 1, 'bytes', v_usados.bytes + a.bytes,
                                'max_archivos', v_max_archivos, 'max_bytes', v_max_bytes));
end $$;

-- adjunto_json (0120) + bateria_id: la lista general de documentos deja fuera las hojas de
-- laboratorio (se ven junto a su batería).
create or replace function app.adjunto_json(j public.adjuntos, a public.archivos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', j.id, 'archivo_id', a.id, 'estancia_id', j.estancia_id, 'tipo', j.tipo, 'modalidad', j.modalidad,
    'descripcion', j.descripcion, 'titulo', j.titulo, 'fecha', j.fecha, 'paginas', j.paginas,
    'mime', a.mime, 'bytes', a.bytes, 'subido_en', a.subido_en, 'creado_en', j.creado_en, 'version', j.version,
    'creado_por', case when j.creado_por is not null then jsonb_build_object(
      'id', j.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = j.creado_por)) end,
    'pendiente_id', j.pendiente_id,
    'pendiente_tipo', (select x.tipo from public.pendientes x where x.id = j.pendiente_id),
    'bateria_id', j.bateria_id,
    'anulado_en', a.anulado_en, 'anulado_motivo', a.anulado_motivo)
$$;

-- ── 6. Lectura por batería ─────────────────────────────────────────────────────
-- Baterías del internamiento, la toma más reciente primero. Los renglones guardados antes de
-- 0154 (sin batería) se agrupan por su fecha y hora exactas y van con legado = true.
-- Vigencia: la que ya existe; un valor fijo es "vigente" si es el último no anulado de ese
-- laboratorio (app.censo_labs_vigentes, el que usa el semáforo); uno agregado, si es el último
-- de su nombre. SECURITY INVOKER: la RLS decide (otro servicio no ve nada; quirófano no ve fotos).
create or replace function app.baterias_de(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with vig as (select app.censo_labs_vigentes(p_estancia) as v),
  lf as (
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text) as grupo, l.bateria_id,
           l.tomado_en, l.contexto, l.secuencia, l.creado_en, l.capturado_por,
           jsonb_strip_nulls(jsonb_build_object(
             'hb', case when l.hb is not null then jsonb_build_object('valor', l.hb, 'laboratorio_id', l.id,
                     'vigente', (vig.v #>> '{hb,laboratorio_id}') = l.id::text) end,
             'tp', case when l.tp_seg is not null then jsonb_build_object('valor', l.tp_seg, 'laboratorio_id', l.id,
                     'vigente', (vig.v #>> '{tp,laboratorio_id}') = l.id::text) end,
             'plaquetas', case when l.plaquetas is not null then jsonb_build_object('valor', l.plaquetas,
                     'laboratorio_id', l.id, 'vigente', (vig.v #>> '{plaquetas,laboratorio_id}') = l.id::text) end,
             'glucosa', case when l.glucosa is not null then jsonb_build_object('valor', l.glucosa,
                     'laboratorio_id', l.id, 'vigente', (vig.v #>> '{glucosa,laboratorio_id}') = l.id::text) end,
             'tsh', case when l.tsh is not null then jsonb_build_object('valor', l.tsh, 'laboratorio_id', l.id,
                     'vigente', (vig.v #>> '{tsh,laboratorio_id}') = l.id::text) end)) as valores
      from public.laboratorios l cross join vig
     where l.estancia_id = p_estancia and l.anulado_en is null
  ),
  lp as (
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text) as grupo, l.bateria_id,
           l.tomado_en, l.secuencia, l.creado_en, l.capturado_por, l.nombre,
           app.lab_personalizado_json(l) || jsonb_build_object('vigente', not exists (
             select from public.laboratorios_personalizados m
              where m.estancia_id = l.estancia_id and m.anulado_en is null and lower(m.nombre) = lower(l.nombre)
                and (m.tomado_en, m.secuencia) > (l.tomado_en, l.secuencia))) as j
      from public.laboratorios_personalizados l
     where l.estancia_id = p_estancia and l.anulado_en is null
  ),
  renglones as (
    select grupo, bateria_id, tomado_en, secuencia, creado_en, capturado_por from lf
    union all
    select grupo, bateria_id, tomado_en, secuencia, creado_en, capturado_por from lp
  ),
  grupos as (
    select r.grupo, (array_agg(r.bateria_id))[1] as bateria_id, min(r.tomado_en) as tomado_en,
           max(r.secuencia) as secuencia, min(r.creado_en) as creado_en,
           (array_agg(r.capturado_por order by r.secuencia))[1] as capturado_por
      from renglones r group by r.grupo
  ),
  armadas as (
    select coalesce(b.tomado_en, g.tomado_en) as tomado_en, coalesce(b.secuencia, g.secuencia) as secuencia,
           jsonb_build_object(
             'id', b.id,
             'legado', b.id is null,
             'tomado_en', coalesce(b.tomado_en, g.tomado_en),
             'con_hora', coalesce(b.con_hora, true),
             'contexto', coalesce(b.contexto, (select lf.contexto from lf where lf.grupo = g.grupo
                                                order by lf.secuencia desc limit 1)),
             'creado_en', coalesce(b.creado_en, g.creado_en),
             'capturado_por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                                 from public.personal m where m.id = coalesce(b.capturado_por, g.capturado_por)),
             'fijos', coalesce((select jsonb_object_agg(k.key, k.value order by lf.secuencia)
                                  from lf cross join lateral jsonb_each(lf.valores) k
                                 where lf.grupo = g.grupo), '{}'::jsonb),
             'otros', coalesce((select jsonb_agg(lp.j order by lower(lp.nombre), lp.secuencia)
                                  from lp where lp.grupo = g.grupo), '[]'::jsonb),
             'fotos', case when b.id is null then '[]'::jsonb else
                        (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                           from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                          where j.bateria_id = b.id and a.subido_en is not null) end
           ) as bateria
      from grupos g
      left join public.baterias_laboratorio b on b.id = g.bateria_id
  )
  select coalesce(jsonb_agg(x.bateria order by x.tomado_en desc, x.secuencia desc), '[]'::jsonb)
    from armadas x
$$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
-- Internas (las llaman las security definer de arriba): nadie más.
revoke all on function app.censo_validar_toma(timestamptz, timestamptz) from public;
revoke all on function app.censo_contexto_de_toma(public.estancias, timestamptz, public.contexto_laboratorio, uuid) from public;
revoke all on function app.censo_nueva_bateria(public.estancias, timestamptz, boolean, public.contexto_laboratorio, uuid, uuid) from public;
revoke all on function app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric, integer,
                                                numeric, numeric, uuid) from public;
-- Quien captura.
revoke all on function app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean,
                                               public.contexto_laboratorio, uuid) from public;
grant execute on function app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean,
                                                   public.contexto_laboratorio, uuid) to authenticated;
revoke all on function app.fn_reservar_hoja_laboratorio(uuid, bigint, integer) from public;
grant execute on function app.fn_reservar_hoja_laboratorio(uuid, bigint, integer) to authenticated;
revoke all on function app.baterias_de(uuid) from public;
grant execute on function app.baterias_de(uuid) to authenticated;
