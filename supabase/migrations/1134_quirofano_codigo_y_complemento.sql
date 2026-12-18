-- Quirófano · código y complemento (decisión de Ángel, 18-dic-2026).
--
-- De cada cirugía se guardan DOS datos del diagnóstico y DOS de la operación: el CÓDIGO del
-- catálogo (CIE-10 / CIE-9, lo que estandariza la estadística: qué se opera, quién opera) y el
-- COMPLEMENTO que escribe el médico («Estenosis L4-L5 Schizas C»; «Instrumentación
-- transpedicular L4-L5 con resección del arco posterior»), opcional. El nombre oficial del código
-- NO se copia en la cirugía: vive una vez en el catálogo y se obtiene por el código. Lo que se
-- muestra es código + complemento o, sin complemento, código + nombre del catálogo.
--
-- Error que corrige: las escrituras rellenaban el texto con el nombre del catálogo cuando venía
-- vacío, y la pantalla metía en él lo tecleado en la búsqueda; al cambiar de código el texto del
-- código anterior se quedaba. Resultado: cirugías «nombradas» con lo tecleado o con el nombre de
-- otro código.
--
-- Las columnas de texto conservan su nombre (Piso las lee directo: tablero-servicio.ts,
-- suspendidas.ts, quirofano-en-piso.ts y varias lecturas del censo) y pasan a SIGNIFICAR el
-- complemento (puede ir vacío):
--   cirugias.diagnostico_texto · procedimiento_planeado_texto · procedimiento_realizado_texto
--   cirugias_otros_servicios.diagnostico_texto · procedimiento_texto
--   colegiada_pendientes.diagnostico_texto · procedimiento_texto
-- (estancias.diagnostico_texto es el complemento de Piso desde 0101/1127 y no se toca.)

-- ── 1. El complemento nunca repite el nombre del catálogo de su código ─────────────────────
-- Un texto idéntico (sin acentos, mayúsculas ni signos) al nombre del catálogo de SU código no es
-- un complemento: es el nombre, que ya está en el catálogo. Pura, sin tablas.
create or replace function app.complemento_limpio(p_texto text, p_nombres text[]) returns text
language sql immutable parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select case
           when nullif(btrim(p_texto), '') is null then null
           when exists (select from unnest(p_nombres) n
                         where n is not null
                           and btrim(regexp_replace(lower(app.sin_acentos(n)), '[^a-z0-9]+', ' ', 'g'))
                             = btrim(regexp_replace(lower(app.sin_acentos(p_texto)), '[^a-z0-9]+', ' ', 'g')))
             then null
           else p_texto
         end
$$;
revoke all on function app.complemento_limpio(text, text[]) from public, anon, authenticated, service_role;
-- La usa el disparador de abajo, que corre con el rol de quien escribe.
grant execute on function app.complemento_limpio(text, text[]) to authenticated, service_role;

-- La regla, en la base y para TODA escritura (las de Quirófano, el cierre, el paso de Piso a
-- Quirófano y cualquier otra que venga): lo que llegue igual al nombre del catálogo de su código
-- se guarda vacío. Los nombres del código: el de la CIE (descripción y texto oficial de la DGIS) y,
-- en las cirugías del servicio, el de su catálogo de procedimientos para ese mismo código.
create or replace function app.complemento_aparte() returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  new.diagnostico_texto := app.complemento_limpio(new.diagnostico_texto, array(
    select x from public.cat_diagnosticos d, unnest(array[d.descripcion, d.descripcion_oficial]) x
     where d.cie10 = new.diagnostico_cie10));
  if tg_table_name = 'cirugias' then
    new.procedimiento_planeado_texto := app.complemento_limpio(new.procedimiento_planeado_texto, array(
      select x.descripcion from public.cat_cie9 x where x.codigo = new.procedimiento_planeado_cie9
      union all
      select p.nombre from public.cat_procedimientos p
       where p.servicio_id = new.servicio_id
         and (p.id = new.procedimiento_planeado_id or p.cie9mc = new.procedimiento_planeado_cie9)));
    new.procedimiento_realizado_texto := app.complemento_limpio(new.procedimiento_realizado_texto, array(
      select x.descripcion from public.cat_cie9 x where x.codigo = new.procedimiento_realizado_cie9
      union all
      select p.nombre from public.cat_procedimientos p
       where p.servicio_id = new.servicio_id
         and (p.id = new.procedimiento_realizado_id or p.cie9mc = new.procedimiento_realizado_cie9)));
  else
    -- cirugias_otros_servicios y colegiada_pendientes: de otros servicios del hospital, solo la CIE.
    new.procedimiento_texto := app.complemento_limpio(new.procedimiento_texto, array(
      select x.descripcion from public.cat_cie9 x where x.codigo = new.procedimiento_cie9));
  end if;
  return new;
end $$;
revoke all on function app.complemento_aparte() from public, anon, authenticated, service_role;

create trigger complemento_aparte
  before insert or update of diagnostico_cie10, diagnostico_texto,
                             procedimiento_planeado_cie9, procedimiento_planeado_id, procedimiento_planeado_texto,
                             procedimiento_realizado_cie9, procedimiento_realizado_id, procedimiento_realizado_texto
  on public.cirugias for each row execute function app.complemento_aparte();
create trigger complemento_aparte
  before insert or update of diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto
  on public.cirugias_otros_servicios for each row execute function app.complemento_aparte();
create trigger complemento_aparte
  before insert or update of diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto
  on public.colegiada_pendientes for each row execute function app.complemento_aparte();

-- Las pendientes de la colegiada exigían texto (1121): el complemento es opcional. Los checks de
-- largo se quedan (un null los cumple).
alter table public.colegiada_pendientes
  alter column diagnostico_texto drop not null,
  alter column procedimiento_texto drop not null;

-- ── 2. Datos existentes ──────────────────────────────────────────────────────────────────────
-- El texto guardado se conserva como complemento, SALVO cuando es el nombre del catálogo de su
-- código (era el relleno automático): entonces queda vacío. Idempotente (solo toca las filas que
-- cambian; el disparador de arriba hace la limpieza), sin borrar nada.
-- Cuáles cambian: la misma regla del disparador, fila por fila.
create function pg_temp.dx_limpio(p_texto text, p_cie10 text) returns text language sql stable as $$
  select app.complemento_limpio(p_texto, array(
    select x from public.cat_diagnosticos d, unnest(array[d.descripcion, d.descripcion_oficial]) x
     where d.cie10 = p_cie10))
$$;
create function pg_temp.op_limpio(p_texto text, p_cie9 text, p_servicio uuid, p_id uuid) returns text
language sql stable as $$
  select app.complemento_limpio(p_texto, array(
    select x.descripcion from public.cat_cie9 x where x.codigo = p_cie9
    union all
    select p.nombre from public.cat_procedimientos p
     where p_servicio is not null and p.servicio_id = p_servicio and (p.id = p_id or p.cie9mc = p_cie9)))
$$;

update public.cirugias c
   set diagnostico_texto = c.diagnostico_texto
 where pg_temp.dx_limpio(c.diagnostico_texto, c.diagnostico_cie10) is distinct from c.diagnostico_texto
    or pg_temp.op_limpio(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9, c.servicio_id,
                         c.procedimiento_planeado_id) is distinct from c.procedimiento_planeado_texto
    or pg_temp.op_limpio(c.procedimiento_realizado_texto, c.procedimiento_realizado_cie9, c.servicio_id,
                         c.procedimiento_realizado_id) is distinct from c.procedimiento_realizado_texto;
update public.colegiada_pendientes c
   set diagnostico_texto = c.diagnostico_texto
 where pg_temp.dx_limpio(c.diagnostico_texto, c.diagnostico_cie10) is distinct from c.diagnostico_texto
    or pg_temp.op_limpio(c.procedimiento_texto, c.procedimiento_cie9, null, null) is distinct from c.procedimiento_texto;
-- Las canceladas no se tocan en la vida normal (app.cirugia_otro_fija); esta limpieza es de datos,
-- no un cambio de la cirugía: se apaga esa guarda solo mientras corre.
alter table public.cirugias_otros_servicios disable trigger fija;
update public.cirugias_otros_servicios c
   set diagnostico_texto = c.diagnostico_texto
 where pg_temp.dx_limpio(c.diagnostico_texto, c.diagnostico_cie10) is distinct from c.diagnostico_texto
    or pg_temp.op_limpio(c.procedimiento_texto, c.procedimiento_cie9, null, null) is distinct from c.procedimiento_texto;
alter table public.cirugias_otros_servicios enable trigger fija;

-- ── 3. Escrituras: dejan de rellenar el complemento con el nombre del catálogo ─────────────
-- Se recrean desde su última definición (fn_solicitar_externa 0890, fn_solicitar_urgencia 0950,
-- colegiada_cirugia_corta y fn_regresar_a_pendientes 1121) con el cuerpo íntegro; lo único que
-- cambia es que el complemento vacío se guarda vacío (null) en vez del nombre del catálogo.

CREATE OR REPLACE FUNCTION app.fn_solicitar_externa(p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_hoy date;
  v_cfg record;
  v_nss text;
  v_agregado text;
  v_nombre text;
  v_edad integer;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_proc uuid;
  v_prioritaria boolean;
  v_ruta text;
  v_paquetes integer;
  v_tipo_sangre text;
  v_tiene_inc boolean;
  v_tipo_inc public.tipo_incapacidad;
  v_inicio_inc date;
  v_requiere boolean;
  v_material text;
  v_fechas date[] := array[null, null, null]::date[];
  v_faltas text[] := '{}';
  v_punto record;
  v_ok boolean;
  v_fecha date;
  v_vence date;
  v_paciente uuid;
  v_cirugia uuid;
  v_id uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.externa_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_externa:' || v_servicio || ':' || p_clave, 0));
  select s.id into v_id from public.solicitudes_externa s
   where s.servicio_id = v_servicio and s.clave_idempotencia = p_clave;
  if v_id is not null then
    return v_id;
  end if;

  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into v_cfg from app.config_externa(v_servicio);

  -- Paciente: NSS y agregado obligatorios, nombre y edad.
  if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is null then
    raise exception 'Falta el NSS' using errcode = '22023';
  end if;
  v_nss := app.nss_canonico(p_paciente ->> 'nss');
  if v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
  end if;
  v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
  if v_agregado is null then
    raise exception 'Falta el agregado' using errcode = '22023';
  end if;
  if not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
  end if;
  if app.agregado_anio(v_agregado) > extract(year from v_hoy) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
  if length(v_nombre) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if length(v_nombre) > 120 then
    raise exception 'El nombre es demasiado largo' using errcode = '22023';
  end if;
  if coalesce(p_paciente ->> 'edad', '') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
    raise exception 'Falta la edad (de 0 a 120 años)' using errcode = '22023';
  end if;
  v_edad := (p_paciente ->> 'edad')::integer;

  -- Diagnóstico (CIE-10) y operación (CIE-9): se elige el código y luego se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_cirugia ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  -- 1134: el complemento vacío se queda vacío (el nombre del catálogo se obtiene por el código).
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_cirugia ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la operación planeada: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_op_texto) > 300 then
    raise exception 'La operación es demasiado larga (300 letras)' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'procedimiento_id', '') is not null then
    -- Solo uno del servicio de la sesión con ese mismo código; si no, se ignora.
    select cp.id into v_proc from public.cat_procedimientos cp
     where cp.id = (case when (p_cirugia ->> 'procedimiento_id') ~ '^[0-9a-fA-F-]{36}$'
                         then (p_cirugia ->> 'procedimiento_id')::uuid end)
       and cp.servicio_id = v_servicio and app.normalizar_cie9(cp.cie9mc) = v_cie9;
  end if;

  if jsonb_typeof(p_cirugia -> 'prioritaria') is distinct from 'boolean' then
    raise exception 'Falta la prioridad: prioritario o puede esperar' using errcode = '22023';
  end if;
  v_prioritaria := (p_cirugia ->> 'prioritaria')::boolean;
  v_ruta := p_cirugia ->> 'ruta';
  if v_ruta is null or v_ruta not in ('ambulatoria', 'con_ingreso') then
    raise exception 'Falta la ruta: ambulatoria o con ingreso' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'sangre_paquetes', '') is not null then
    if (p_cirugia ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_cirugia ->> 'sangre_paquetes')::integer not between 1 and 10 then
      raise exception 'Los paquetes de sangre van de 1 a 10' using errcode = '22023';
    end if;
    v_paquetes := (p_cirugia ->> 'sangre_paquetes')::integer;
    v_tipo_sangre := p_cirugia ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: sí o no; si sí, qué (el pedido completo con sistemas llega en la etapa 5).
  if jsonb_typeof(p_material -> 'requiere') is distinct from 'boolean' then
    raise exception 'Falta decir si requiere material de osteosíntesis' using errcode = '22023';
  end if;
  v_requiere := (p_material ->> 'requiere')::boolean;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_material ->> 'texto', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Incapacidad: sí o no; si sí, tipo y fecha de inicio. «Prolongada» la calcula la app.
  if jsonb_typeof(p_incapacidad -> 'tiene') is distinct from 'boolean' then
    raise exception 'Falta decir si tiene incapacidad' using errcode = '22023';
  end if;
  v_tiene_inc := (p_incapacidad ->> 'tiene')::boolean;
  if v_tiene_inc then
    if coalesce(p_incapacidad ->> 'tipo', '') not in ('riesgo_trabajo', 'enfermedad_general') then
      raise exception 'Falta el tipo de incapacidad: riesgo de trabajo o enfermedad general' using errcode = '22023';
    end if;
    v_tipo_inc := (p_incapacidad ->> 'tipo')::public.tipo_incapacidad;
    if coalesce(p_incapacidad ->> 'inicio', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Falta la fecha de inicio de la incapacidad' using errcode = '22023';
    end if;
    begin
      v_inicio_inc := (p_incapacidad ->> 'inicio')::date;
    exception when others then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end;
    if v_inicio_inc > v_hoy then
      raise exception 'La fecha de inicio de la incapacidad no puede ser después de hoy' using errcode = '22023';
    end if;
    if v_inicio_inc < date '2000-01-01' then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end if;
  end if;

  -- Protocolo: los tres puntos con palomita y fecha, y vigentes hoy. Todo lo que falte, junto.
  for v_punto in
    select * from (values (1, 'laboratorios', 'Laboratorios', v_cfg.laboratorios),
                          (2, 'vpo', 'Valoración preoperatoria', v_cfg.vpo),
                          (3, 'vpa', 'Valoración preanestésica', v_cfg.vpa)) x (n, k, nombre, meses)
     order by n
  loop
    v_ok := coalesce(jsonb_typeof(p_protocolo #> array[v_punto.k, 'ok']) = 'boolean'
                     and (p_protocolo #>> array[v_punto.k, 'ok'])::boolean, false);
    v_fecha := null;
    if coalesce(p_protocolo #>> array[v_punto.k, 'fecha'], '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin
        v_fecha := (p_protocolo #>> array[v_punto.k, 'fecha'])::date;
      exception when others then
        v_fecha := null;
      end;
    end if;
    if not v_ok and v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': palomita y fecha');
    elsif not v_ok then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la palomita');
    elsif v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la fecha');
    elsif v_fecha > v_hoy then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no puede ser después de hoy');
    elsif v_fecha < date '2000-01-01' then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no es válida');
    else
      v_vence := app.vence_protocolo(v_fecha, v_punto.meses);
      if v_vence <= v_hoy then
        v_faltas := v_faltas || (v_punto.nombre || ': venció el ' || app.fecha_en_llano(v_vence)
                                 || '; hace falta una nueva');
      end if;
    end if;
    v_fechas[v_punto.n] := v_fecha;
  end loop;
  if cardinality(v_faltas) > 0 then
    raise exception 'Todavía no se puede enviar. %', array_to_string(v_faltas, '. ') || '.'
      using errcode = '22023', hint = 'protocolo';
  end if;

  -- Paciente de la unidad por NSS + agregado (nunca de otra unidad); si no existe, se crea.
  insert into public.pacientes as p (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
  values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre, app.agregado_sexo(v_agregado), false)
  on conflict (unidad_id, nss, (coalesce(agregado, '')))
    where nss is not null and fusionado_en_id is null
    do nothing
  returning p.id into v_paciente;
  if v_paciente is null then
    select p.id into v_paciente from public.pacientes p
     where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_agregado and p.fusionado_en_id is null
       for update;
  end if;
  if v_paciente is null then
    raise exception 'No se pudo registrar al paciente' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias e
              where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is null
                and e.invalidada_en is null) then
    raise exception 'Este paciente está internado en el servicio: su cirugía va por la cola de piso'
      using errcode = 'P0001';
  end if;
  if exists (select from public.cirugias c
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.origen = 'externa'
                and c.estado in ('en_cola', 'programada', 'suspendida')) then
    raise exception 'Este paciente ya está en la cola de consulta externa del servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, origen, solicitante_id, diagnostico_cie10, diagnostico_texto,
     procedimiento_planeado_id, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, modalidad, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, 'externa', v_yo, v_cie10, v_dx_texto, v_proc, v_cie9, v_op_texto,
     v_requiere, v_prioritaria,
     case v_ruta when 'ambulatoria' then 'ambulatoria' else 'hospitalizacion' end::public.modalidad_cirugia,
     v_paquetes, v_tipo_sangre, 'en_cola')
  returning id into v_cirugia;

  if v_tiene_inc then
    insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
    values (v_unidad, v_servicio, v_paciente, v_cirugia, v_tipo_inc, v_inicio_inc, v_yo);
  end if;

  if v_requiere then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'externa', v_cirugia, v_material, 'solicitado', v_yo);
  end if;

  insert into public.solicitudes_externa
    (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el,
     clave_idempotencia)
  values (v_unidad, v_servicio, v_cirugia, v_edad, v_fechas[1], v_fechas[2], v_fechas[3], v_yo, v_hoy, p_clave)
  returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION app.fn_solicitar_urgencia(p_paciente jsonb, p_datos jsonb, p_clave uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_ahora timestamptz := now();
  v_entrada timestamptz;
  v_guardia date;
  v_dia date;
  v_folio text;
  v_n integer;
  e public.estancias;
  v_paciente uuid;
  v_nombre text;
  v_edad integer;
  v_sexo public.sexo_paciente;
  v_nss text;
  v_agregado text;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_motivo text;
  v_motivo_texto text;
  v_cirujano uuid;
  v_paquetes integer;
  v_tipo_sangre text;
  v_requiere boolean := false;
  v_material text;
  v_cirugia uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.urgencia_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_urgencia:' || v_servicio || ':' || p_clave, 0));
  select u.cirugia_id into v_cirugia from public.cirugia_urgencias u
   where u.servicio_id = v_servicio and u.clave_idempotencia = p_clave;
  if v_cirugia is not null then
    return v_cirugia;
  end if;
  p_paciente := coalesce(p_paciente, '{}'::jsonb);
  p_datos := coalesce(p_datos, '{}'::jsonb);

  -- Hora de entrada: ahora, o la que se diga (registro tardío de hasta 3 días; nunca futura).
  if nullif(p_datos ->> 'entrada_en', '') is null and nullif(p_datos ->> 'entrada_local', '') is null then
    v_entrada := v_ahora;
  else
    begin
      -- `entrada_local`: hora de pared en la zona de la unidad («2026-12-10T03:40»), como la escribe
      -- la pantalla; `entrada_en`: un instante con zona.
      v_entrada := coalesce((nullif(p_datos ->> 'entrada_en', ''))::timestamptz,
                            (p_datos ->> 'entrada_local')::timestamp at time zone app.zona_horaria_unidad(v_unidad));
    exception when others then
      raise exception 'La hora de entrada no es válida' using errcode = '22023';
    end;
    if v_entrada > v_ahora + interval '5 minutes' then
      raise exception 'La hora de entrada no puede ser después de ahora' using errcode = '22023';
    end if;
    if v_entrada < v_ahora - interval '72 hours' then
      raise exception 'La hora de entrada es de hace más de 3 días' using errcode = '22023';
    end if;
  end if;
  v_guardia := app.guardia_de_la_unidad(v_unidad, v_entrada);

  -- Diagnóstico (CIE-10) y cirugía (CIE-9): se elige el código y se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_datos ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  -- 1134: el complemento vacío se queda vacío (el nombre del catálogo se obtiene por el código).
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_datos ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la cirugía: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_op_texto) > 300 then
    raise exception 'La cirugía es demasiado larga (300 letras)' using errcode = '22023';
  end if;

  -- Motivo.
  v_motivo := p_datos ->> 'motivo';
  if v_motivo is null or v_motivo not in ('fractura_expuesta', 'sindrome_compartimental', 'infeccion',
                                          'lesion_vascular', 'luxacion_irreductible', 'otro') then
    raise exception 'Falta el motivo de la urgencia' using errcode = '22023';
  end if;
  if v_motivo = 'otro' then
    v_motivo_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'motivo_texto', '')), '\s+', ' ', 'g'), '');
    if v_motivo_texto is null or length(v_motivo_texto) < 3 then
      raise exception 'Escribe cuál es el motivo de la urgencia' using errcode = '22023';
    end if;
    if length(v_motivo_texto) > 120 then
      raise exception 'El motivo es demasiado largo (120 letras)' using errcode = '22023';
    end if;
  end if;

  -- Cirujano: médico de base o jefe activo del servicio.
  if coalesce(p_datos ->> 'cirujano_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'Falta el cirujano' using errcode = '22023';
  end if;
  select p.id into v_cirujano from public.personal p
   where p.id = (p_datos ->> 'cirujano_id')::uuid and p.servicio_id = v_servicio and p.activo
     and p.tipo in ('jefe', 'medico_base');
  if v_cirujano is null then
    raise exception 'El cirujano debe ser médico activo del servicio' using errcode = '22023';
  end if;

  -- Sangre: 0 a 10 paquetes; con paquetes, el tipo (o «sin tipificar»).
  if nullif(p_datos ->> 'sangre_paquetes', '') is not null then
    if (p_datos ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_datos ->> 'sangre_paquetes')::integer > 10 then
      raise exception 'Los paquetes de sangre van de 0 a 10' using errcode = '22023';
    end if;
    v_paquetes := nullif((p_datos ->> 'sangre_paquetes')::integer, 0);
  end if;
  if v_paquetes is not null then
    v_tipo_sangre := p_datos ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: si aplica, qué.
  if jsonb_typeof(p_datos #> '{material,requiere}') = 'boolean' then
    v_requiere := (p_datos #>> '{material,requiere}')::boolean;
  end if;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_datos #>> '{material,texto}', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Paciente.
  if nullif(p_paciente ->> 'estancia_id', '') is not null then
    -- Del censo del servicio (nunca de otro servicio ni de la vecina).
    if (p_paciente ->> 'estancia_id') !~ '^[0-9a-fA-F-]{36}$' then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into e from public.estancias x
     where x.id = (p_paciente ->> 'estancia_id')::uuid and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       and x.egreso_en is null and x.invalidada_en is null
       for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    v_paciente := e.paciente_id;
    v_edad := e.edad_al_ingreso;
  else
    v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
    if length(v_nombre) < 3 then
      raise exception 'Falta el nombre del paciente' using errcode = '22023';
    end if;
    if length(v_nombre) > 120 then
      raise exception 'El nombre es demasiado largo' using errcode = '22023';
    end if;
    if nullif(p_paciente ->> 'edad', '') is not null then
      if (p_paciente ->> 'edad') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
        raise exception 'La edad va de 0 a 120 años' using errcode = '22023';
      end if;
      v_edad := (p_paciente ->> 'edad')::integer;
    end if;
    if nullif(p_paciente ->> 'sexo', '') is not null then
      if p_paciente ->> 'sexo' not in ('F', 'M') then
        raise exception 'El sexo no es válido' using errcode = '22023';
      end if;
      v_sexo := (p_paciente ->> 'sexo')::public.sexo_paciente;
    end if;
    if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is not null then
      v_nss := app.nss_canonico(p_paciente ->> 'nss');
      if v_nss is null then
        raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
      end if;
      v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
      if v_agregado is not null and not app.agregado_valido(v_agregado) then
        raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
      end if;
    elsif nullif(btrim(coalesce(p_paciente ->> 'agregado', '')), '') is not null then
      raise exception 'El agregado requiere NSS' using errcode = '22023';
    end if;

    if v_nss is not null then
      -- Por NSS + agregado, dentro de la unidad (la vecina nunca se encuentra).
      select p.id into v_paciente from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss and coalesce(p.agregado, '') = coalesce(v_agregado, '')
         and p.fusionado_en_id is null
         for update;
      if v_paciente is null then
        insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
        values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre,
                coalesce(v_sexo, app.agregado_sexo(v_agregado)), v_agregado is null)
        returning id into v_paciente;
      end if;
      -- Si está internado en el servicio, la urgencia es de esa estancia.
      select * into e from public.estancias x
       where x.paciente_id = v_paciente and x.servicio_id = v_servicio and x.egreso_en is null
         and x.invalidada_en is null
         for update;
      if e.id is not null then
        v_edad := coalesce(v_edad, e.edad_al_ingreso);
      end if;
    else
      -- Sin NSS por ahora: paciente provisional (se completa después).
      insert into public.pacientes (unidad_id, servicio_id, nombre_completo, sexo, provisional)
      values (v_unidad, v_servicio, v_nombre, v_sexo, true)
      returning id into v_paciente;
    end if;
  end if;
  if exists (select from public.cirugias c join public.cirugia_urgencias u on u.cirugia_id = c.id
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.estado = 'programada') then
    raise exception 'Este paciente ya tiene una urgencia sin cerrar en el servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, solicitante_id, diagnostico_cie10,
     diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, cirujano_id, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, e.id, 'urgencia', v_entrada, v_yo, v_cie10, v_dx_texto, v_cie9, v_op_texto,
     v_requiere, true, v_cirujano, v_paquetes, v_tipo_sangre, 'programada')
  returning id into v_cirugia;

  if v_requiere then
    insert into public.solicitudes_material
      (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'urgencia', v_cirugia, e.id, v_material, 'solicitado', v_yo);
  end if;

  -- Folio: consecutivo del servicio en el día (de la unidad) en que entró.
  v_dia := app.fecha_local(v_entrada, app.zona_horaria_unidad(v_unidad));
  perform pg_advisory_xact_lock(hashtextextended('folio_urgencia:' || v_servicio || ':' || v_dia, 0));
  select count(*) + 1 into v_n from public.cirugia_urgencias u
   where u.servicio_id = v_servicio and u.folio_texto like 'UR-' || to_char(v_dia, 'YYMMDD') || '-%';
  v_folio := 'UR-' || to_char(v_dia, 'YYMMDD') || '-' || lpad(v_n::text, 2, '0');

  insert into public.cirugia_urgencias
    (unidad_id, servicio_id, cirugia_id, motivo, motivo_texto, edad, entrada_en, guardia, solicitada_por,
     solicitada_en, folio_texto, clave_idempotencia)
  values
    (v_unidad, v_servicio, v_cirugia, v_motivo, v_motivo_texto, v_edad, v_entrada, v_guardia, v_yo,
     v_ahora, v_folio, p_clave);
  return v_cirugia;
end $function$;

CREATE OR REPLACE FUNCTION app.colegiada_cirugia_corta(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_nombre text := nullif(btrim(coalesce(p ->> 'paciente', '')), '');
  v_nss_crudo text := regexp_replace(coalesce(p ->> 'nss', ''), '[\s.-]', '', 'g');
  v_nss text;
  v_agregado text := upper(nullif(regexp_replace(coalesce(p ->> 'agregado', ''), '[\s-]', '', 'g'), ''));
  v_edad integer;
  v_anio_actual integer := extract(year from now())::integer;
  v_dx text := nullif(btrim(coalesce(p ->> 'diagnostico_cie10', '')), '');
  v_dx_texto text := nullif(btrim(coalesce(p ->> 'diagnostico', '')), '');
  v_op text := nullif(btrim(coalesce(p ->> 'procedimiento_cie9', '')), '');
  v_op_texto text := nullif(btrim(coalesce(p ->> 'procedimiento', '')), '');
  v_cirujano text := nullif(btrim(coalesce(p ->> 'cirujano', '')), '');
  v_duracion integer;
  v_material boolean := coalesce((p ->> 'material')::boolean, false);
  v_material_texto text := nullif(btrim(coalesce(p ->> 'material_texto', '')), '');
  v_paquetes smallint;
  v_tipo text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Revisa los datos de la cirugía' using errcode = '22023';
  end if;
  begin
    v_edad := (p ->> 'edad')::integer;
    v_duracion := (p ->> 'duracion_min')::integer;
    if p -> 'sangre' is not null and jsonb_typeof(p -> 'sangre') = 'object' then
      v_paquetes := (p -> 'sangre' ->> 'paquetes')::smallint;
      v_tipo := nullif(p -> 'sangre' ->> 'tipo', '');
    end if;
  exception when others then
    raise exception 'Revisa los datos de la cirugía' using errcode = '22023';
  end;
  if v_nombre is null or length(v_nombre) not between 3 and 120 then
    raise exception 'Escribe el nombre del paciente' using errcode = '22023', hint = 'paciente';
  end if;
  -- Exactamente 10 dígitos (Ángel, 17-dic): sin el verificador.
  if v_nss_crudo !~ '^[0-9]{10}$' then
    raise exception 'Revisa el NSS (10 números)' using errcode = '22023', hint = 'nss';
  end if;
  v_nss := app.normalizar_nss(v_nss_crudo);
  if v_nss is null or not app.nss_valido(v_nss) then
    raise exception 'Revisa el NSS (10 números)' using errcode = '22023', hint = 'nss';
  end if;
  -- El agregado de Piso (1M1990OR) y un año de nacimiento posible (como app.fn_ingresar_paciente).
  if v_agregado is null or not app.agregado_valido(v_agregado) or app.agregado_anio(v_agregado) > v_anio_actual then
    raise exception 'Revisa el agregado (8 caracteres, como 1M1985OR)' using errcode = '22023', hint = 'agregado';
  end if;
  -- La edad sale sola del agregado (se puede corregir a mano).
  v_edad := coalesce(v_edad, v_anio_actual - app.agregado_anio(v_agregado));
  if v_edad is null or v_edad not between 0 and 120 then
    raise exception 'Pon la edad del paciente' using errcode = '22023', hint = 'edad';
  end if;
  if v_dx is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_dx) then
    raise exception 'Elige el diagnóstico del catálogo' using errcode = '22023', hint = 'diagnostico';
  end if;
  if v_op is null or not exists (select from public.cat_cie9 c where c.codigo = v_op) then
    raise exception 'Elige la operación del catálogo' using errcode = '22023', hint = 'procedimiento';
  end if;
  if length(coalesce(v_dx_texto, '')) > 500 or length(coalesce(v_op_texto, '')) > 300 then
    raise exception 'El diagnóstico o la operación son demasiado largos' using errcode = '22023';
  end if;
  if v_cirujano is null or length(v_cirujano) > 120 then
    raise exception 'Escribe el nombre del cirujano' using errcode = '22023', hint = 'cirujano';
  end if;
  if v_duracion is null or v_duracion < 10 or v_duracion > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if v_material and (v_material_texto is null or length(v_material_texto) > 300) then
    raise exception 'Escribe qué material requiere' using errcode = '22023', hint = 'material';
  end if;
  if v_paquetes is not null and (v_paquetes not between 1 and 10
     or v_tipo is null or v_tipo not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar')) then
    raise exception 'Elige los paquetes de sangre (1 a 10) y el tipo; si no se sabe, «Sin tipificar»'
      using errcode = '22023', hint = 'sangre';
  end if;
  return jsonb_build_object('paciente', v_nombre, 'nss', v_nss, 'agregado', v_agregado, 'edad', v_edad,
                            'diagnostico_cie10', v_dx,
                            'diagnostico', v_dx_texto,
                            'procedimiento_cie9', v_op,
                            'procedimiento', v_op_texto,
                            'cirujano', v_cirujano, 'duracion_min', v_duracion, 'material', v_material,
                            'material_texto', case when v_material then v_material_texto end,
                            'sangre_paquetes', v_paquetes, 'sangre_tipo', case when v_paquetes is not null then v_tipo end);
end $function$;

CREATE OR REPLACE FUNCTION app.fn_regresar_a_pendientes(p_programacion uuid, p_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  p public.programaciones_quirofano;
  o public.cirugias_otros_servicios;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  select * into p from public.programaciones_quirofano y
   where y.id = p_programacion and y.unidad_id = q.unidad and y.servicio_hospital_id = q.servicio_hospital
     and y.cirugia_otro_id is not null;
  if p.id is null then
    raise exception 'Cirugía programada no encontrada' using errcode = 'P0002';
  end if;
  select * into o from public.cirugias_otros_servicios c where c.id = p.cirugia_otro_id and c.unidad_id = q.unidad;
  perform app.fn_cancelar_colegiada(p_programacion, 'Regresó a las pendientes de su servicio', p_version);
  select * into x from public.colegiada_pendientes c
   where c.unidad_id = q.unidad and c.programacion_id = p.id for update;
  if x.id is not null then
    update public.colegiada_pendientes
       set estado = 'pendiente', programacion_id = null, programada_en = null, programada_por = null,
           duracion_min = greatest(10, least(960, (extract(epoch from p.fin - p.inicio) / 60)::integer))
     where id = x.id and unidad_id = q.unidad
    returning * into x;
  else
    insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre,
                                             nss, agregado, edad, diagnostico_cie10, diagnostico_texto,
                                             procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min,
                                             requiere_material, material_texto, sangre_paquetes, sangre_tipo)
    values (q.unidad, q.anfitrion, q.servicio_hospital, q.personal_id, o.paciente_nombre,
            left(regexp_replace(o.nss, '[^0-9]', '', 'g'), 10), o.agregado, o.edad,
            o.diagnostico_cie10, o.diagnostico_texto,
            o.procedimiento_cie9, o.procedimiento_texto,
            o.cirujano_nombre, greatest(10, least(960, (extract(epoch from p.fin - p.inicio) / 60)::integer)),
            o.requiere_material, case when o.requiere_material then coalesce(o.material_texto, 'Material') end,
            o.sangre_paquetes, case when o.sangre_paquetes is not null then coalesce(o.sangre_tipo, 'sin_tipificar') end)
    returning * into x;
  end if;
  return jsonb_build_object('pendiente_id', x.id, 'version', x.version);
end $function$;


-- ── 4. Lecturas: lo que se muestra es el complemento o, sin él, el nombre del catálogo ──────
-- Las que devolvían el texto guardado tal cual (y ahora quedaría vacío donde era el nombre del
-- catálogo) lo completan con el nombre del catálogo por el código; las de JSON agregan además el
-- complemento y el nombre del catálogo como campos separados. Mismas firmas; cuerpo íntegro.

CREATE OR REPLACE FUNCTION app.cola_externa()
 RETURNS TABLE(id uuid, solicitud_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, diagnostico text, diagnostico_cie10 text, procedimiento text, procedimiento_cie9 text, procedimiento_id uuid, mandada_por_id uuid, mandada_por text, enviada_el date, enviada_en timestamp with time zone, prioritaria boolean, ruta text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, vence_punto text, vence_el date, vence_en_dias integer, vigencia text, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, espera_dias_habiles integer, espera_semaforo text, orden_sugerido integer, posicion numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_hoy date;
  c record;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select cx.id, se.id as solicitud_id, cx.version, pa.id as paciente_id, pa.nombre_completo as paciente,
           se.edad::integer as edad, pa.nss, pa.agregado,
           coalesce(nullif(btrim(cx.diagnostico_texto), ''), (select d.descripcion from public.cat_diagnosticos d where d.cie10 = cx.diagnostico_cie10), '') as diagnostico,
           cx.diagnostico_cie10,
           coalesce(nullif(btrim(cx.procedimiento_planeado_texto), ''), (select x.descripcion from public.cat_cie9 x where x.codigo = cx.procedimiento_planeado_cie9), '') as procedimiento,
           cx.procedimiento_planeado_cie9 as procedimiento_cie9,
           cx.procedimiento_planeado_id as procedimiento_id,
           se.declarado_por as mandada_por_id, pe.nombre_completo as mandada_por,
           se.enviada_el, se.declarado_en as enviada_en, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio,
           case when inc.inicio is not null then app.dias_de_incapacidad(inc.inicio, v_hoy) end as dias_incapacidad,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha,
           app.vence_protocolo(se.labs_fecha, c.laboratorios) as vence_labs,
           app.vence_protocolo(se.vpo_fecha, c.vpo) as vence_vpo,
           app.vence_protocolo(se.vpa_fecha, c.vpa) as vence_vpa,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           cx.requiere_material, sm.nombre as material_nombre, sm.estado as material_estado,
           cx.sangre_paquetes, cx.sangre_tipo,
           app.dias_habiles_entre_unidad(v_unidad, se.enviada_el, v_hoy) as espera
      from public.cirugias cx
      join public.solicitudes_externa se on se.cirugia_id = cx.id and se.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pe on pe.id = se.declarado_por and pe.servicio_id = v_servicio
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
      left join public.solicitudes_material sm
        on sm.cirugia_id = cx.id and sm.servicio_id = v_servicio and sm.anulada_en is null
     where cx.servicio_id = v_servicio and cx.origen = 'externa' and cx.estado = 'en_cola'
  ), calc as (
    select b.*,
           b.dias_incapacidad is not null and b.dias_incapacidad > c.prolongada as prolongada,
           -- El que vence primero; empate: el orden del protocolo (laboratorios, vpo, vpa).
           case when b.vence_labs <= b.vence_vpo and b.vence_labs <= b.vence_vpa then 'laboratorios'
                when b.vence_vpo <= b.vence_vpa then 'vpo' else 'vpa' end as vence_punto,
           least(b.vence_labs, b.vence_vpo, b.vence_vpa) as vence_el
      from base b
  )
  select k.id, k.solicitud_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.diagnostico, k.diagnostico_cie10, k.procedimiento, k.procedimiento_cie9, k.procedimiento_id,
         k.mandada_por_id, k.mandada_por, k.enviada_el, k.enviada_en, k.prioritaria, k.ruta,
         k.incapacidad_tipo, k.incapacidad_inicio, k.dias_incapacidad, k.prolongada,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha, k.vence_punto, k.vence_el, k.vence_el - v_hoy,
         app.estado_vigencia(k.vence_el, v_hoy), k.archivos, k.requiere_material, k.material_nombre,
         k.material_estado, k.sangre_paquetes, k.sangre_tipo, k.espera,
         app.semaforo_espera(k.espera, c.espera),
         (row_number() over (order by
            case when k.incapacidad_tipo = 'RT' or k.prolongada then 0
                 when k.incapacidad_tipo = 'EG' then 1 else 2 end,
            k.prioritaria desc, k.espera desc, k.id))::integer,
         (select o.posicion from public.cola_orden o
           where o.servicio_id = v_servicio and o.unidad_id = v_unidad and o.cola = 'externa'
             and o.cirugia_id = k.id and o.anulado_en is null)
    from calc k
   order by 39;
end $function$;

CREATE OR REPLACE FUNCTION app.mis_solicitudes()
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, paciente text, edad integer, nss text, agregado text, diagnostico text, procedimiento text, estado estado_cirugia, enviada_el date, espera_dias_habiles integer, incapacidad_tipo text, incapacidad_inicio date, prolongada boolean, prioritaria boolean, ruta text, programada jsonb, archivos integer, suspension jsonb, retiro jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_hoy date;
  c record;
  r record;
  v_prog jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  for r in
    select se.id as solicitud_id, cx.id as cirugia_id, pa.nombre_completo as paciente, se.edad::integer as edad,
           pa.nss, pa.agregado, coalesce(nullif(btrim(cx.diagnostico_texto), ''), (select d.descripcion from public.cat_diagnosticos d where d.cie10 = cx.diagnostico_cie10), '') as diagnostico,
           coalesce(nullif(btrim(cx.procedimiento_planeado_texto), ''), (select x.descripcion from public.cat_cie9 x where x.codigo = cx.procedimiento_planeado_cie9), '') as procedimiento, cx.estado, se.enviada_el,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           -- 0954: el retiro lógico (QX, 0891).
           case when se.retirada_en is not null then jsonb_build_object(
             'en', se.retirada_en, 'motivo', se.retiro_motivo, 'por_mi', se.retirada_por = se.declarado_por)
           end as retiro
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
     where se.servicio_id = v_servicio and se.declarado_por = v_yo
     order by se.declarado_en desc
     limit 200
  loop
    v_prog := null;
    -- La programación viva de la cirugía (una sola por cirugía: programaciones_cirugia_viva).
    select jsonb_build_object('fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio, 'estado', p.estado)
      into v_prog
      from public.programaciones_quirofano p
     where p.cirugia_id = r.cirugia_id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
       and p.liberada_en is null;
    solicitud_id := r.solicitud_id;
    cirugia_id := r.cirugia_id;
    paciente := r.paciente;
    edad := r.edad;
    nss := r.nss;
    agregado := r.agregado;
    diagnostico := r.diagnostico;
    procedimiento := r.procedimiento;
    estado := r.estado;
    enviada_el := r.enviada_el;
    espera_dias_habiles := case when r.estado = 'en_cola'
                                then app.dias_habiles_entre_unidad(v_unidad, r.enviada_el, v_hoy) end;
    incapacidad_tipo := r.incapacidad_tipo;
    incapacidad_inicio := r.incapacidad_inicio;
    prolongada := r.incapacidad_inicio is not null
                  and app.dias_de_incapacidad(r.incapacidad_inicio, v_hoy) > c.prolongada;
    prioritaria := r.prioritaria;
    ruta := r.ruta;
    programada := v_prog;
    archivos := r.archivos;
    -- 0942: la causa de la suspensión o cancelación (la última que no se anuló).
    suspension := case when r.estado in ('suspendida', 'cancelada') then (
      select jsonb_build_object('tipo', s.tipo, 'causa', s.causa, 'causa_texto', app.causa_con_grupo(s.causa),
                                'que_falta', s.que_falta, 'en', s.registrada_en)
        from public.cirugia_suspensiones s
       where s.cirugia_id = r.cirugia_id and s.servicio_id = v_servicio and s.anulada_en is null
       order by s.registrada_en desc limit 1) end;
    retiro := r.retiro;
    return next;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION app.cola_piso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  e public.estancias;
  j jsonb;
  m jsonb;
  c public.cirugias;
  pa public.pacientes;
  v_det jsonb;
  v_meta public.metas_tiempo;
  v_sin jsonb;
  out jsonb := '[]'::jsonb;
begin
  for e in select * from public.estancias x
            where x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
              and x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')
              and not exists (select from public.cirugias c2 where c2.estancia_id = x.id and c2.servicio_id = v_servicio
                                                               and c2.estado = 'programada')
              and not exists (select from public.cirugia_suspensiones s2
                               join public.cirugias c3 on c3.id = s2.cirugia_id and c3.servicio_id = v_servicio
                              where s2.servicio_id = v_servicio and c3.estancia_id = x.id and s2.tipo = 'suspendida'
                                and s2.resuelta_en is null and s2.anulada_en is null and c3.estado = 'suspendida')
            order by x.ingreso_en, x.id loop
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    v_det := null;
    if e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false) then
      m := app.material_de_estancia(e);
      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean then
        v_det := jsonb_build_object('titulo', 'Falta pedir el material',
                                    'detalle', 'Pide el material en su ficha (vale de material) para poder programarlo.',
                                    'por_material', true);
      end if;
    elsif jsonb_array_length(coalesce(j -> 'motivos', '[]')) > 0
          and not exists (select from jsonb_array_elements(j -> 'motivos') x where x ->> 'clave' <> 'detencion') then
      m := app.material_de_estancia(e);
      v_det := jsonb_build_object('titulo', 'Detenido',
                                  'detalle', (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                                  'por_material', false);
    else
      continue;
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'en_cola'
     order by x.creado_en, x.id limit 1;
    select * into pa from public.pacientes x where x.id = e.paciente_id;
    v_meta := app.meta_tiempo_para(v_servicio, e.diagnostico_cie10);
    v_sin := j -> 'sin_protocolo_completo';
    out := out || jsonb_build_object(
      'estancia_id', e.id, 'cirugia_id', c.id, 'version', e.version,
      'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
      'edad', app.quirofano_edad(pa.id, app.hoy_de_la_unidad(e.unidad_id), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', app.dias_estancia(e), 'ingreso_en', e.ingreso_en,
      'reloj', case when v_meta.id is not null then jsonb_build_object(
                 'nombre', v_meta.nombre, 'horas', round((extract(epoch from now() - e.ingreso_en) / 3600)::numeric, 1),
                 'horas_amarillo', v_meta.horas_amarillo, 'horas_rojo', v_meta.horas_rojo) end,
      'diagnostico', coalesce(nullif(btrim(e.diagnostico_texto), ''),
                              (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(e.diagnostico_cie10, ''),
      'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                                (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9),
                                nullif(btrim(e.tratamiento_requerido), ''), ''),
      'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
      'tratante_id', e.medico_tratante_id,
      'tratante', (select x.nombre_completo from public.personal x where x.id = e.medico_tratante_id and x.servicio_id = v_servicio),
      'material', case when (m ->> 'requiere')::boolean then m end,
      -- 0980: la respuesta de Piso (true Sí, false No, null sin contestar) para la hoja de programar.
      'material_respuesta', coalesce(m -> 'respuesta', 'null'::jsonb),
      'sangre', case when c.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
      'tipo_sangre', pa.tipo_sangre,
      'avisos', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'avisos') x), '[]'),
      'sin_protocolo', case when v_sin is not null then jsonb_build_object(
                         'motivo', v_sin ->> 'motivo_texto', 'quien', v_sin ->> 'por', 'cuando', v_sin -> 'en',
                         'falta', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(v_sin -> 'faltan') x), '[]'))
                       end,
      'detenido', v_det,
      'labs_alterados', case when j ? 'labs_alterados' then
                          coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'labs_alterados' -> 'valores') x), '[]'::jsonb)
                        end,
      'posicion', (select o.posicion from public.cola_orden o
                    where o.servicio_id = v_servicio and o.estancia_id = e.id and o.anulado_en is null));
    m := null;
  end loop;
  return out;
end $function$;

CREATE OR REPLACE FUNCTION app.urgencia_json(u cirugia_urgencias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'id', u.id, 'cirugia_id', c.id, 'folio', u.folio_texto, 'estado', c.estado,
    'motivo', u.motivo, 'motivo_texto', app.motivo_urgencia_en_llano(u.motivo, u.motivo_texto),
    'entrada_en', u.entrada_en, 'guardia', u.guardia, 'guardia_texto', app.guardia_en_llano(u.guardia),
    'solicitada_en', u.solicitada_en, 'cerrada_en', c.cerrada_en,
    'paciente', jsonb_build_object(
      'id', p.id, 'nombre', p.nombre_completo, 'nss', p.nss, 'agregado', p.agregado,
      'provisional', p.provisional, 'edad', u.edad, 'sexo', p.sexo, 'tipo_sangre', p.tipo_sangre,
      'estancia_id', e.id, 'cama', e.cama),
    'diagnostico', jsonb_build_object('cie10', c.diagnostico_cie10, 'texto', coalesce(nullif(btrim(c.diagnostico_texto), ''), (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10)),
                                     'complemento', nullif(btrim(c.diagnostico_texto), ''), 'catalogo', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10)),
    'procedimiento', jsonb_build_object('cie9', c.procedimiento_planeado_cie9, 'texto', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''), (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9)),
                                     'complemento', nullif(btrim(c.procedimiento_planeado_texto), ''), 'catalogo', (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9)),
    'cirujano', case when cj.id is not null then jsonb_build_object(
      'id', cj.id, 'nombre', cj.nombre_completo,
      'matricula', coalesce((select mb.matricula from public.medicos_base mb where mb.personal_id = cj.id),
                            (select r.matricula from public.residentes r where r.personal_id = cj.id))) end,
    'solicito', jsonb_build_object(
      'id', sp.id, 'nombre', sp.nombre_completo, 'tipo', sp.tipo,
      'matricula', coalesce((select mb.matricula from public.medicos_base mb where mb.personal_id = sp.id),
                            (select r.matricula from public.residentes r where r.personal_id = sp.id)),
      'grado', (select r.grado from public.residentes r where r.personal_id = sp.id)),
    'sangre', case when c.sangre_paquetes is not null then
      jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'material', (select jsonb_build_object('nombre', m.nombre, 'estado', m.estado)
                   from public.solicitudes_material m
                  where m.cirugia_id = c.id and m.servicio_id = c.servicio_id and m.anulada_en is null))
    from public.cirugias c
    join public.pacientes p on p.id = c.paciente_id and p.unidad_id = c.unidad_id
    left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
    left join public.personal cj on cj.id = c.cirujano_id and cj.servicio_id = c.servicio_id
    join public.personal sp on sp.id = u.solicitada_por and sp.servicio_id = u.servicio_id
   where c.id = u.cirugia_id and c.servicio_id = u.servicio_id
$function$;

CREATE OR REPLACE FUNCTION app.cirugia_ligable_json(c cirugias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'origen', c.origen, 'estado', c.estado,
    -- Para qué se liga: «operarse» (caso 2) o «posoperado» (caso 1).
    'para', case when c.estado = 'realizada' then 'posoperado' else 'operarse' end,
    'paciente_id', c.paciente_id,
    -- 1134: «texto» sigue siendo lo que se muestra (lo que Piso ya lee); aparte, el complemento y
    -- el nombre del catálogo.
    'diagnostico', jsonb_build_object('cie10', c.diagnostico_cie10, 'texto', coalesce(nullif(btrim(c.diagnostico_texto), ''), (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10)),
                                     'complemento', nullif(btrim(c.diagnostico_texto), ''), 'catalogo', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10)),
    -- El nombre del catálogo, con la misma regla que las lecturas de Piso (1133,
    -- app.procedimiento_de_cirugia): el del catálogo del servicio por id y, si no, el CIE-9-MC. Así
    -- la tarjeta del paso y la fila del censo, ya ligada, dicen lo mismo.
    'procedimiento', (select jsonb_build_object(
      'cie9', r.cie9, 'texto', coalesce(r.complemento, r.catalogo), 'complemento', r.complemento, 'catalogo', r.catalogo)
      from (select coalesce(c.procedimiento_realizado_cie9, c.procedimiento_planeado_cie9) as cie9,
                   case when c.procedimiento_realizado_cie9 is not null
                        then nullif(btrim(c.procedimiento_realizado_texto), '')
                        else nullif(btrim(coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto)), '')
                   end as complemento,
                   case when c.procedimiento_realizado_cie9 is not null
                        then app.procedimiento_de_cirugia(null, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9)
                        else app.procedimiento_de_cirugia(null, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)
                   end as catalogo) r),
    'cirujano', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo)
                   from public.personal p where p.id = c.cirujano_id and p.servicio_id = c.servicio_id),
    'programada', (select app.nombre_de_programacion(pq) from public.programaciones_quirofano pq
                    where pq.cirugia_id = c.id and pq.servicio_id = c.servicio_id and pq.liberada_en is null
                    order by pq.inicio desc limit 1),
    'cerrada_en', c.cerrada_en,
    'entrada_quirofano', c.entrada_quirofano,
    'salida_quirofano', c.salida_quirofano)
$function$;

CREATE OR REPLACE FUNCTION app.panel_colegiada(p_ciclo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ses record;
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_pausada boolean;
begin
  select * into ses from app.colegiada_sesion();
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = ses.unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  v_pausada := app.colegiada_pausada(ses.unidad);
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = ses.unidad and x.semana < c.semana
   order by x.semana desc, x.junta_en desc, x.id
   limit 1;
  return jsonb_build_object(
    'ciclo', app.colegiada_ciclo_json(c, v_pausada, now(), ses.moderador, ses.grupo, ses.servicio_hospital),
    'anterior', case when a.id is not null then jsonb_build_object(
                  'id', a.id, 'semana', a.semana, 'desde', lower(a.rango), 'hasta', upper(a.rango) - 1,
                  'junta_en', a.junta_en, 'cerrada', a.cerrada_en is not null) end,
    'directorio', coalesce((select jsonb_agg(jsonb_build_object(
                     'personal_id', d.personal_id, 'nombre', d.nombre, 'cargo', d.cargo,
                     'servicio_hospital_id', d.servicio_hospital_id, 'servicio_nombre', d.servicio_nombre,
                     'grupo', d.grupo, 'moderador', d.moderador,
                     'presente', coalesce((select s.presente from public.colegiada_asistencias s
                                            where s.unidad_id = ses.unidad and s.ciclo_id = c.id
                                              and s.personal_id = d.personal_id), false))
                     order by d.moderador desc, d.nombre)
                     from app.colegiada_directorio(ses.unidad) d), '[]'::jsonb),
    'compromisos', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                               from public.colegiada_compromisos k
                              where k.unidad_id = ses.unidad and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'revision', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                            from public.colegiada_compromisos k
                           where a.id is not null and k.unidad_id = ses.unidad and k.ciclo_id = a.id
                             and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', jsonb_build_object(
      -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
      'app', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', x.id, 'servicio_hospital_id', p.servicio_hospital_id, 'fecha', p.fecha,
                 'paciente', pa.nombre_completo,
                 'procedimiento', coalesce(nullif(btrim(ci.procedimiento_planeado_texto), ''), (select x.descripcion from public.cat_cie9 x where x.codigo = ci.procedimiento_planeado_cie9), ''),
                 'causa', x.causa, 'detalle', x.detalle, 'reprogramada', x.resuelta_en is not null)
                 order by p.fecha, p.inicio)
                 from public.cirugia_suspensiones x
                 join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
                 join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
                 join public.pacientes pa on pa.id = ci.paciente_id
                where x.unidad_id = ses.unidad and x.anulada_en is null and x.tipo = 'suspendida'
                  and p.fecha >= c.semana - 7 and p.fecha < c.semana), '[]'::jsonb),
      'mano', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', x.id, 'servicio_hospital_id', x.servicio_hospital_id, 'paciente', x.paciente_texto,
                  'procedimiento', x.operacion_texto, 'causa', x.causa, 'anotada_en', x.anotada_en)
                  order by x.anotada_en)
                  from public.colegiada_suspendidas_mano x
                 where x.unidad_id = ses.unidad and x.ciclo_id = c.id and x.anulada_en is null), '[]'::jsonb)),
    'solicitudes', coalesce((select jsonb_agg(jsonb_build_object(
                       'id', s.id, 'version', s.version, 'tipo', s.tipo, 'estado', s.estado, 'motivo', s.motivo,
                       'rechazo', s.rechazo, 'rechazo_texto', s.rechazo_texto, 'solicitada_en', s.solicitada_en,
                       'resuelta_en', s.resuelta_en, 'servicio_hospital_id', s.servicio_hospital_id,
                       'solicitante', (select x.nombre_completo from public.personal x where x.id = s.solicitada_por),
                       'mia', s.solicitada_por = ses.personal_id,
                       'programacion_id', s.programacion_id,
                       'antes', (select app.colegiada_lugar_json(ses.unidad, p.sala_id, p.inicio)
                                         || jsonb_build_object('paciente',
                                              coalesce((select pa.nombre_completo from public.cirugias ci
                                                         join public.pacientes pa on pa.id = ci.paciente_id
                                                        where ci.id = p.cirugia_id),
                                                       (select o.paciente_nombre from public.cirugias_otros_servicios o
                                                         where o.id = p.cirugia_otro_id)),
                                              'duracion_min', p.duracion_min)
                                   from public.programaciones_quirofano p
                                  where p.id = s.programacion_id and p.unidad_id = s.unidad_id),
                       'propuesta', app.colegiada_lugar_json(ses.unidad, (s.propuesta ->> 'sala_id')::uuid,
                                                             (s.propuesta ->> 'inicio')::timestamptz)
                                    || jsonb_build_object(
                                         'paciente', coalesce(s.propuesta -> 'cirugia' ->> 'paciente',
                                                              (select pa.nombre_completo from public.cirugias ci
                                                                 join public.pacientes pa on pa.id = ci.paciente_id
                                                                where ci.id = (s.propuesta ->> 'cirugia_id')::uuid
                                                                  and ci.unidad_id = s.unidad_id)),
                                         'procedimiento', coalesce(nullif(btrim(s.propuesta -> 'cirugia' ->> 'procedimiento'), ''),
                                                          (select x.descripcion from public.cat_cie9 x where x.codigo = s.propuesta -> 'cirugia' ->> 'procedimiento_cie9')),
                                         'duracion_min', coalesce((s.propuesta -> 'cirugia' ->> 'duracion_min')::integer,
                                                                  (s.propuesta ->> 'duracion_min')::integer)))
                       order by (s.estado = 'pendiente') desc, s.solicitada_en)
                       from public.colegiada_solicitudes_cambio s
                      where s.unidad_id = ses.unidad and s.ciclo_id = c.id), '[]'::jsonb),
    'resumen', app.colegiada_resumen_cierre(c));
end $function$;

CREATE OR REPLACE FUNCTION app.colegiada_acta_datos(p_ciclo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_tablero jsonb;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo;
  if c.id is null then
    return null;
  end if;
  -- La junta anterior de la unidad (la «sesión pasada» que se revisa).
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = c.unidad_id and x.semana < c.semana
   order by x.semana desc, x.junta_en desc, x.id
   limit 1;

  v_tablero := app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, null);
  v_tablero := jsonb_set(v_tablero, '{cirugias}', (
    select coalesce(jsonb_agg((app.colegiada_cirugia_vista(p, true, null, null, null)
                                 - array['version', 'movible', 'solicitud', 'mis_compromisos'])
                              || app.colegiada_cirugia_json(p)
                              order by p.fecha, s.orden, s.nombre, p.inicio, p.id), '[]')
      from public.programaciones_quirofano p
      join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
     where p.unidad_id = c.unidad_id and p.liberada_en is null
       and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)));

  return jsonb_build_object(
    'tablero', v_tablero,
    'asistentes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'nombre', coalesce(d.nombre, x.nombre_completo), 'cargo', d.cargo, 'servicio', d.servicio_nombre)
               order by coalesce(d.moderador, false) desc, coalesce(d.nombre, x.nombre_completo), x.id)
        from public.colegiada_asistencias s
        join public.personal x on x.id = s.personal_id
        left join app.colegiada_directorio(c.unidad_id) d on d.personal_id = s.personal_id
       where s.unidad_id = c.unidad_id and s.ciclo_id = c.id and s.presente), '[]'::jsonb),
    'revision', coalesce((
      select jsonb_agg(jsonb_build_object(
               'texto', j ->> 'texto', 'responsable', j ->> 'responsable', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''),
               'resultado', j ->> 'estado')
               order by j ->> 'para_fecha', k.creado_en, k.id)
        from public.colegiada_compromisos k
        join public.colegiada_ciclos kc on kc.id = k.ciclo_id and kc.unidad_id = k.unidad_id
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.anulado_en is null and kc.semana < c.semana
         and (k.ciclo_id = a.id or k.revisado_en_ciclo_id = c.id)), '[]'::jsonb),
    'compromisos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'responsable', j ->> 'responsable',
               'servicio', (select h.abreviatura from public.servicios_hospital h
                             where h.id = (j ->> 'servicio_hospital_id')::uuid and h.unidad_id = c.unidad_id),
               'texto', j ->> 'texto', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''))
               order by k.para_fecha, k.creado_en, k.id)
        from public.colegiada_compromisos k
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', coalesce((
      select jsonb_agg(z.j order by z.mano, z.fecha, z.orden)
        from (
          -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
          select false as mano, p.fecha, p.inicio as orden, jsonb_build_object(
                   'paciente', pa.nombre_completo,
                   -- 1134: código y complemento (o el nombre del catálogo).
                   'operacion', nullif(concat_ws(' · ', ci.procedimiento_planeado_cie9,
                                                  nullif(coalesce(nullif(btrim(ci.procedimiento_planeado_texto), ''), (select x.descripcion from public.cat_cie9 x where x.codigo = ci.procedimiento_planeado_cie9), ''), '')), ''),
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = p.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', p.fecha,
                   'causa', coalesce(app.causa_texto(x.causa), x.causa),
                   'que_paso', case when x.resuelta_en is not null then 'Reprogramada' else 'Sin reprogramar' end,
                   'a_mano', false) as j
            from public.cirugia_suspensiones x
            join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
            join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
            join public.pacientes pa on pa.id = ci.paciente_id
           where x.unidad_id = c.unidad_id and x.anulada_en is null and x.tipo = 'suspendida'
             and p.fecha >= c.semana - 7 and p.fecha < c.semana
          union all
          -- Las de servicios sin la app, anotadas a mano por el moderador en esta junta.
          select true, null::date, x.anotada_en, jsonb_build_object(
                   'paciente', x.paciente_texto, 'operacion', x.operacion_texto,
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = x.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', null, 'causa', x.causa, 'que_paso', null, 'a_mano', true)
            from public.colegiada_suspendidas_mano x
           where x.unidad_id = c.unidad_id and x.ciclo_id = c.id and x.anulada_en is null
        ) z), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION app.colegiada_mis_pendientes()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  v_hoy date;
  v_zona text;
begin
  select * into q from app.colegiada_pendientes_quien();
  v_hoy := app.hoy_de_la_unidad(q.unidad);
  v_zona := app.zona_horaria_unidad(q.unidad);
  return jsonb_build_object(
    'hoy', v_hoy,
    'servicio', (select jsonb_build_object('id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color)
                   from public.servicios_hospital h where h.id = q.servicio_hospital and h.unidad_id = q.unidad),
    'anotadas_hoy', (select count(*) from public.colegiada_pendientes c
                      where c.unidad_id = q.unidad and c.servicio_hospital_id = q.servicio_hospital
                        and c.anotada_por = q.personal_id
                        and (c.creado_en at time zone v_zona)::date = v_hoy),
    'pendientes', coalesce((select jsonb_agg(app.colegiada_pendiente_json(c) order by c.creado_en)
                              from public.colegiada_pendientes c
                             where c.unidad_id = q.unidad and c.servicio_hospital_id = q.servicio_hospital
                               and c.estado = 'pendiente'), '[]'::jsonb),
    'en_tablero', coalesce((select jsonb_agg(jsonb_build_object(
                               'programacion_id', p.id, 'version', p.version, 'fecha', p.fecha,
                               'inicio_min', (extract(epoch from (p.inicio at time zone v_zona) - p.fecha::timestamp) / 60)::integer,
                               'duracion_min', (extract(epoch from p.fin - p.inicio) / 60)::integer,
                               'sala', s.nombre, 'estado', p.estado, 'tramo', app.colegiada_tramo_de(p),
                               'paciente', o.paciente_nombre, 'edad', o.edad,
                               'diagnostico', coalesce(nullif(btrim(o.diagnostico_texto), ''), (select d.descripcion from public.cat_diagnosticos d where d.cie10 = o.diagnostico_cie10), ''),
                               'diagnostico_cie10', o.diagnostico_cie10,
                               'procedimiento', coalesce(nullif(btrim(o.procedimiento_texto), ''), (select x.descripcion from public.cat_cie9 x where x.codigo = o.procedimiento_cie9), ''),
                               'procedimiento_cie9', o.procedimiento_cie9,
                               'pendiente_id', (select c.id from public.colegiada_pendientes c
                                                 where c.unidad_id = q.unidad and c.programacion_id = p.id))
                             order by p.inicio)
                              from public.programaciones_quirofano p
                              join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
                              join public.cirugias_otros_servicios o on o.id = p.cirugia_otro_id and o.unidad_id = p.unidad_id
                             where p.unidad_id = q.unidad and p.servicio_hospital_id = q.servicio_hospital
                               and p.liberada_en is null and p.fecha >= v_hoy), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION app.quirofano_cirugia_vista(p programaciones_quirofano, p_propio uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  s public.salas;
  m public.solicitudes_material;
  u record;
  v_dueno public.turno_quirurgico;
  v_propia boolean;
  -- 0965: la incapacidad (RT/EG) y si es prolongada.
  inc record;
  v_prolongada integer;
begin
  select * into c from public.cirugias where id = p.cirugia_id;
  select * into e from public.estancias where id = c.estancia_id;
  select * into pa from public.pacientes where id = c.paciente_id;
  select * into s from public.salas where id = p.sala_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = p.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  select * into u from app.quirofano_ubicar(p.unidad_id, p.inicio);
  v_dueno := app.quirofano_turno_dueno(p.unidad_id, u.turno, u.minuto);
  v_propia := exists (select from app.tramos_de_la_unidad(p.unidad_id, p.fecha, p.fecha, p.sala_id) t
                       where t.turno = v_dueno and t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio);
  -- 0965: como la cola externa (0904): la abierta ligada a la cirugía; si no hay, la abierta del
  -- paciente en el servicio sin cirugía (la de Piso).
  select i.tipo, i.inicio into inc from public.incapacidades i
   where i.servicio_id = p.servicio_id and i.cerrada_en is null
     and (i.cirugia_id = c.id or (i.cirugia_id is null and i.paciente_id = c.paciente_id))
   order by (i.cirugia_id is not null) desc, i.creado_en desc
   limit 1;
  if inc.inicio is not null then
    select x.prolongada into v_prolongada from app.config_externa(p.servicio_id) x;
  end if;
  return jsonb_build_object(
    'id', p.id, 'cirugia_id', c.id, 'version', p.version, 'sala_id', p.sala_id, 'sala', s.nombre,
    'sala_propia', v_propia, 'fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio, 'fin', p.fin,
    -- Minuto dentro de su día quirúrgico (el de madrugada del nocturno, ≥ 1440).
    'inicio_min', (extract(epoch from (p.inicio at time zone app.zona_horaria_unidad(p.unidad_id)) - p.fecha::timestamp) / 60)::integer,
    'duracion_min', p.duracion_min,
    'estado', case when c.estado = 'realizada' then 'realizada' else p.estado::text end,
    'origen', case when c.estancia_id is not null then 'piso' else c.origen::text end,
    'estancia_id', c.estancia_id,
    'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
    'edad', app.quirofano_edad(pa.id, p.fecha, e.edad_al_ingreso),
    'diagnostico', coalesce(nullif(btrim(c.diagnostico_texto), ''),
                            (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = c.cirujano_id), ''),
    'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
    'mandada_por', case when c.estancia_id is null
                        then (select x.nombre_completo from public.personal x where x.id = c.solicitante_id) end,
    'material', case when m.id is not null then jsonb_build_object(
                  'nombre', m.nombre, 'estado', m.estado,
                  'detalle', case when m.estado = 'confirmado' then 'Confirmado el ' || to_char(m.confirmada_en at time zone app.zona_horaria_unidad(p.unidad_id), 'DD/MM HH24:MI')
                                  else 'Solicitado el ' || to_char(m.solicitada_en at time zone app.zona_horaria_unidad(p.unidad_id), 'DD/MM HH24:MI') end) end,
    'sangre', case when c.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'notas', c.notas,
    -- 0965: RT / EG y prolongada (más de los días configurados desde su inicio, hoy de la unidad).
    'incapacidad_tipo', case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end,
    'incapacidad_inicio', inc.inicio,
    'prolongada', inc.inicio is not null
                  and app.dias_de_incapacidad(inc.inicio, app.hoy_de_la_unidad(p.unidad_id)) > v_prolongada,
    'nombre', app.nombre_de_programacion(p) ->> 'texto',
    -- El último cambio del servicio (para «Deshacer» del aviso).
    'ultimo_lote', (select x.lote from public.programacion_cambios x
                     where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                     order by x.orden desc limit 1))
    -- E4B (0989): lo de la colegiada que el servicio ve en su renglón «En sala colegiada».
    || jsonb_build_object(
      -- Propuesta que la junta ya autorizó (sala que no es del servicio, con su ciclo cerrado).
      'autorizada', p.estado = 'programada' and not v_propia and c.estancia_id is null and p.ciclo_id is not null
                    and exists (select from public.colegiada_ciclos k
                                 where k.id = p.ciclo_id and k.unidad_id = p.unidad_id and k.cerrada_en is not null),
      -- El último movimiento que hizo alguien que no es del servicio (el moderador en la junta).
      'cambio_colegiada', (select jsonb_build_object(
                                    'de', app.fecha_dia_mes((x.antes ->> 'fecha')::date) || ' ' ||
                                          to_char((x.antes ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'),
                                    'a', app.fecha_dia_mes((x.despues ->> 'fecha')::date) || ' ' ||
                                         to_char((x.despues ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'),
                                    'quien', (select y.nombre_completo from public.personal y where y.id = x.por),
                                    'cuando', x.en, 'posterior', x.tras_cierre_colegiada)
                             from public.programacion_cambios x
                            where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                              and x.tipo in ('movida', 'intercambiada', 'recorrida') and x.antes is not null
                              and x.despues is not null
                              and not exists (select from public.personal y where y.id = x.por and y.servicio_id = p.servicio_id)
                            order by x.orden desc limit 1),
      -- Sus compromisos pendientes de la colegiada.
      'compromisos', coalesce((select jsonb_agg(jsonb_build_object(
                                 'texto', k.texto, 'para_fecha', k.para_fecha,
                                 'responsable', coalesce((select y.nombre_completo from public.personal y where y.id = k.responsable_personal_id),
                                                         (select h.nombre from public.servicios_hospital h where h.id = k.responsable_servicio_hospital_id)))
                                 order by k.para_fecha, k.creado_en)
                                 from public.colegiada_compromisos k
                                where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                                  and k.estado = 'pendiente'), '[]'::jsonb),
      -- Piso 0960: el programado con laboratorios alterados lleva su letrero rojo (los textos).
      'labs_alterados', app.colegiada_labs_de(c, e))
    -- 1134: código, complemento y nombre del catálogo por separado (para estadística y edición).
    || jsonb_build_object(
      'diagnostico_complemento', nullif(btrim(c.diagnostico_texto), ''),
      'diagnostico_catalogo', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10),
      'procedimiento_complemento', nullif(btrim(c.procedimiento_planeado_texto), ''),
      'procedimiento_catalogo', (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9));
end $function$;

CREATE OR REPLACE FUNCTION app.colegiada_cirugia_vista(p programaciones_quirofano, p_moderador boolean, p_servicio_hospital uuid, p_servicio_argus uuid, p_personal uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  o public.cirugias_otros_servicios;
  m public.solicitudes_material;
  v_zona text := app.zona_horaria_unidad(p.unidad_id);
  v_tramo text := app.colegiada_tramo_de(p);
  v_piso boolean;
  v_movible boolean;
begin
  if p.cirugia_id is not null then
    select * into c from public.cirugias where id = p.cirugia_id;
    select * into e from public.estancias x where x.id = c.estancia_id and x.egreso_en is null and x.invalidada_en is null;
    select * into pa from public.pacientes where id = c.paciente_id;
    select * into m from public.solicitudes_material x
     where x.servicio_id = p.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  else
    select * into o from public.cirugias_otros_servicios where id = p.cirugia_otro_id;
    select * into m from public.solicitudes_material x
     where x.unidad_id = p.unidad_id and x.cirugia_otro_id = o.id and x.anulada_en is null;
  end if;
  v_piso := c.estancia_id is not null;
  v_movible := coalesce(c.estado, 'programada') = 'programada' and p.fecha > app.hoy_de_la_unidad(p.unidad_id)
    and (coalesce(p_moderador, false)
         or (p.servicio_hospital_id = p_servicio_hospital
             and (p.cirugia_id is null or p.servicio_id = p_servicio_argus)
             and (v_tramo = 'propio' or v_piso
                  or coalesce((app.colegiada_regla_carga(p.unidad_id, p.fecha, false) ->> 'puede')::boolean, false))));
  return jsonb_build_object(
    'id', p.id, 'version', p.version, 'sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno,
    'inicio', p.inicio, 'fin', p.fin,
    'inicio_min', (extract(epoch from (p.inicio at time zone v_zona) - p.fecha::timestamp) / 60)::integer,
    'duracion_min', p.duracion_min,
    'estado', case when c.estado = 'realizada' then 'realizada' else p.estado::text end,
    'autorizada', p.estado = 'programada' and v_tramo <> 'propio' and not v_piso and p.ciclo_id is not null
                  and exists (select from public.colegiada_ciclos k
                               where k.id = p.ciclo_id and k.unidad_id = p.unidad_id and k.cerrada_en is not null),
    'tramo', v_tramo,
    'servicio_hospital_id', p.servicio_hospital_id,
    'tipo', case when p.cirugia_id is not null then 'argus' else 'otro' end,
    'paciente', coalesce(pa.nombre_completo, o.paciente_nombre, ''),
    'nss', coalesce(pa.nss, o.nss, ''), 'agregado', coalesce(pa.agregado, o.agregado, ''),
    'edad', case when c.id is not null then app.quirofano_edad(pa.id, p.fecha, e.edad_al_ingreso) else o.edad end,
    'diagnostico', coalesce(nullif(btrim(coalesce(c.diagnostico_texto, o.diagnostico_texto)), ''),
                            (select d.descripcion from public.cat_diagnosticos d
                              where d.cie10 = coalesce(c.diagnostico_cie10, o.diagnostico_cie10)), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, o.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(coalesce(c.procedimiento_planeado_texto, o.procedimiento_texto)), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x
                                where x.codigo = coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9)), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9, ''),
    'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = c.cirujano_id), o.cirujano_nombre, ''),
    'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado)
                     when coalesce(o.requiere_material, c.requiere_material, false)
                       then jsonb_build_object('nombre', coalesce(o.material_texto, 'Material'), 'estado', 'solicitado') end,
    'sangre', case when coalesce(c.sangre_paquetes, o.sangre_paquetes) is not null
                   then jsonb_build_object('paquetes', coalesce(c.sangre_paquetes, o.sangre_paquetes),
                                           'tipo', coalesce(c.sangre_tipo, o.sangre_tipo)) end,
    -- Hospitalizado (Piso): para el aviso del moderador antes de moverlo.
    'hospitalizado', case when e.id is not null then jsonb_build_object('cama', e.cama, 'dias', app.dias_estancia(e)) end,
    -- Piso 0960: letrero rojo de laboratorios alterados (los textos) del programado hospitalizado.
    'labs_alterados', app.colegiada_labs_de(c, e),
    'cambio_posterior', exists (select from public.programacion_cambios x
                                 where x.programacion_id = p.id and x.servicio_id = p.servicio_id and x.tras_cierre_colegiada),
    'compromisos', (select count(*) from public.colegiada_compromisos k
                     where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                       and k.estado = 'pendiente'),
    'mis_compromisos', p_personal is not null
                       and exists (select from public.colegiada_compromisos k
                                    where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                                      and k.responsable_personal_id = p_personal),
    'solicitud', (select jsonb_build_object('id', s.id, 'tipo', s.tipo) from public.colegiada_solicitudes_cambio s
                   where s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente'),
    'movible', v_movible)
    -- 1134: código, complemento y nombre del catálogo por separado.
    || jsonb_build_object(
      'diagnostico_complemento', nullif(btrim(coalesce(c.diagnostico_texto, o.diagnostico_texto)), ''),
      'diagnostico_catalogo', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = coalesce(c.diagnostico_cie10, o.diagnostico_cie10)),
      'procedimiento_complemento', nullif(btrim(coalesce(c.procedimiento_planeado_texto, o.procedimiento_texto)), ''),
      'procedimiento_catalogo', (select x.descripcion from public.cat_cie9 x where x.codigo = coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9)));
end $function$;


-- ── 5. Lectura para la estadística (sin indicadores) ───────────────────────────────────────
-- app.solicitudes_del_servicio (0995) ya devuelve los tres datos por separado; desde aquí su
-- «diagnostico»/«procedimiento» es solo el complemento (vacío si el médico no escribió).
comment on function app.solicitudes_del_servicio(date, date) is
  'Concentrado de solicitudes del servicio. Por cirugía: diagnostico_cie10 (código), diagnostico '
  '(complemento del médico, puede ir vacío), diagnostico_catalogo (nombre del catálogo por el código), '
  'diagnostico_grupo/_texto (categoría de tres caracteres); procedimiento_cie9 (código), procedimiento '
  '(complemento), procedimiento_catalogo (nombre del catálogo). Ver 1134.';
