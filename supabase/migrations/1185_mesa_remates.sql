-- 1185 · Mesa de la colegiada (P7, remates): siglas del dueño, código obligatorio al apartar y lo
-- que la mesa no muestra.
--
-- 1. Siglas de fábrica: las del dueño. «Traumatología y Ortopedia» es TyO (no ORT) y «Ginecología y
--    obstetricia» es GyO (no GIN); la restricción de sala dice «solo TyO». Se recrea
--    app.servicios_hospital_de_fabrica (lo que siembra una unidad nueva y con lo que el estreno liga
--    los servicios de Argus) y se cambian las de fábrica ya sembradas que siguen con la sigla vieja
--    (solo si nadie más usa la nueva en esa unidad). El icono de fábrica reconoce GyO. La mesa usa
--    siempre servicios_hospital.abreviatura (editable en Configuración de la colegiada junto al icono).
--    app.fn_guardar_servicio_hospital (Ajustes de quirófano, 0861) ya no pasa todo a mayúsculas: la
--    misma regla de 1150 (^[A-Z][A-Za-z]{1,3}$, única sin distinguir mayúsculas). Sin esto, guardar un
--    color en Ajustes volvía «TyO» en «TYO».
-- 2. Código obligatorio al apartar (Ángel: «El código es obligatorio en todos lados», 1138): un
--    paciente de Piso (o una cirugía de consulta externa vieja) sin código CIE-9 de la operación no se
--    aparta. app.mesa_crear_programacion lo rechaza (hint 'sin_codigo'); la cola dice qué falta
--    (ItemCola.faltaCodigo) y la mesa lo pide en ese momento con app.fn_mesa_completar_codigo: la misma
--    captura de 1138 (código del catálogo, quirúrgico, y complemento obligatorio). Para Piso deja la
--    cirugía en la cola de su estancia (como una desprogramada) con su código; nada se escribe en la
--    estancia. Las pendientes de otros servicios ya traen su código (1121).
--    En la mesa el paciente va con iniciales con punto, como en la maqueta (app.mesa_iniciales).
-- 3. Lo que la mesa no muestra: las suspendidas y canceladas liberan su programación (fn_suspender,
--    0953; liberar en la mesa, 1152) y la mesa solo lee programaciones vivas (liberada_en nula): su
--    espacio queda libre. La operada (cirugía realizada) conserva su lugar como confirmada, sin color
--    de estado aparte. Sin cambio de lectura: lo comprueba supabase/tests/1185_mesa_remates.sql.
--
-- Varias unidades: la sesión en la primera línea (app.mesa_contexto); todo id se busca dentro de su
-- unidad; la vecina recibe «no encontrado».

-- ── 1. Siglas de fábrica ────────────────────────────────────────────────────────
create or replace function app.servicios_hospital_de_fabrica()
returns table (orden smallint, abreviatura text, nombre text, opera boolean, claves text[])
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select o::smallint, a, n, p, c
    from (values
      (1, 'TyO', 'Traumatología y Ortopedia', true, array['traumatologia y ortopedia', 'ortopedia y traumatologia', 'ortopedia', 'traumatologia']),
      (2, 'CG', 'Cirugía general', true, array['cirugia general']),
      (3, 'GyO', 'Ginecología y obstetricia', true, array['ginecologia y obstetricia', 'ginecologia', 'ginecoobstetricia']),
      (4, 'URO', 'Urología', true, array['urologia']),
      (5, 'OFT', 'Oftalmología', true, array['oftalmologia']),
      (6, 'ORL', 'Otorrinolaringología', true, array['otorrinolaringologia', 'otorrino']),
      (7, 'ANG', 'Angiología', true, array['angiologia', 'cirugia vascular']),
      (8, 'NCX', 'Neurocirugía', true, array['neurocirugia']),
      (9, 'CPR', 'Cirugía plástica', true, array['cirugia plastica', 'cirugia plastica y reconstructiva']),
      (10, 'CPED', 'Cirugía pediátrica', true, array['cirugia pediatrica']),
      (11, 'MAX', 'Cirugía maxilofacial', true, array['cirugia maxilofacial', 'maxilofacial']),
      (12, 'ONC', 'Oncología quirúrgica', true, array['oncologia quirurgica', 'cirugia oncologica']),
      (13, 'CPX', 'Coloproctología', true, array['coloproctologia']),
      (14, 'CTX', 'Cirugía cardiotorácica', true, array['cirugia cardiotoracica', 'cardiotorax']),
      (15, 'END', 'Endoscopia', true, array['endoscopia']),
      (16, 'ANE', 'Anestesiología', false, array['anestesiologia']),
      (17, 'ENF', 'Enfermería quirúrgica', false, array['enfermeria quirurgica']),
      (18, 'CEYE', 'CEyE', false, array['ceye']),
      (19, 'BS', 'Banco de sangre', false, array['banco de sangre']),
      (20, 'ALM', 'Almacén', false, array['almacen']),
      (21, 'UTI', 'Terapia intensiva', false, array['terapia intensiva']),
      (22, 'LAB', 'Laboratorio', false, array['laboratorio']),
      (23, 'IMG', 'Imagenología', false, array['imagenologia']),
      (24, 'TS', 'Trabajo social', false, array['trabajo social']),
      (25, 'ADM', 'Admisión', false, array['admision']),
      (26, 'FAR', 'Farmacia', false, array['farmacia']),
      (27, 'CYB', 'Conservación y biomédica', false, array['conservacion y biomedica'])
    ) f (o, a, n, p, c)
$$;
revoke all on function app.servicios_hospital_de_fabrica() from public, anon, authenticated, service_role;

create or replace function app.mesa_icono_de_fabrica(p_abreviatura text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case upper(p_abreviatura)
    when 'ORT' then 'fractura' when 'TYO' then 'fractura' when 'CG' then 'bisturi' when 'GIN' then 'utero'
    when 'GYO' then 'utero'
    when 'URO' then 'rinon' when 'OFT' then 'ojo' when 'ORL' then 'oido' when 'ANG' then 'arteria'
    when 'NCX' then 'cerebro' when 'CPR' then 'llama' when 'CPED' then 'nino' when 'MAX' then 'mandibula'
    when 'ONC' then 'liston' when 'CPX' then 'colon' when 'CTX' then 'cardiotorax' when 'END' then 'laparoscopio'
    when 'ANE' then 'jeringa' when 'ENF' then 'estetoscopio' when 'CEYE' then 'instrumental' when 'BS' then 'bolsa'
    when 'ALM' then 'paquete' when 'UTI' then 'cama' when 'UCI' then 'cama' when 'LAB' then 'tubo'
    when 'IMG' then 'rayosx' when 'FAR' then 'cruz'
  end
$$;
revoke all on function app.mesa_icono_de_fabrica(text) from public, anon, authenticated, service_role;

-- Las de fábrica ya sembradas con la sigla vieja (unidad por unidad; solo si la nueva está libre).
update public.servicios_hospital h
   set abreviatura = n.nueva
  from (values ('ORT', 'TyO'), ('GIN', 'GyO')) n (vieja, nueva)
 where h.de_fabrica and h.abreviatura = n.vieja
   and not exists (select from public.servicios_hospital y
                    where y.unidad_id = h.unidad_id and y.quitado_en is null and y.id <> h.id
                      and upper(y.abreviatura) = upper(n.nueva));

-- Ajustes de quirófano: la abreviatura respeta minúsculas (desde 0861; cambia solo eso).
create or replace function app.fn_guardar_servicio_hospital(p_servicio uuid, p_datos jsonb, p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_nombre text;
  v_abrev text;
  v_color int;
  v_opera boolean;
  v_otro text;
  v_uso jsonb;
  k text;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('nombre', 'abreviatura', 'color', 'opera') then
      raise exception 'Dato desconocido: %', k using errcode = '22023';
    end if;
  end loop;
  if p_servicio is not null then
    select * into h from public.servicios_hospital x
     where x.id = p_servicio and x.unidad_id = v_unidad for update;
    if not found then
      raise exception 'Servicio no encontrado' using errcode = 'P0002';
    end if;
    if h.quitado_en is not null then
      raise exception 'Ese servicio está quitado; márcalo primero' using errcode = 'P0001';
    end if;
    if p_version is not null and h.version <> p_version then
      raise exception 'El servicio cambió mientras lo editabas; vuelve a cargar'
        using errcode = '40001', hint = 'conflicto_version';
    end if;
  end if;

  v_nombre := coalesce(btrim(p_datos ->> 'nombre'), h.nombre);
  if v_nombre is null or length(v_nombre) not between 1 and 80 then
    raise exception 'Escribe el nombre del servicio (hasta 80 letras)' using errcode = '22023';
  end if;
  if p_datos ? 'abreviatura' then
    -- 1185: respeta las minúsculas del dueño («TyO», «GyO»); la primera, mayúscula.
    v_abrev := app.sin_acentos(btrim(coalesce(p_datos ->> 'abreviatura', '')));
    v_abrev := upper(left(v_abrev, 1)) || substr(v_abrev, 2);
    if v_abrev !~ '^[A-Z][A-Za-z]{1,3}$' then
      raise exception 'La abreviatura lleva de 2 a 4 letras (la primera, mayúscula)' using errcode = '22023';
    end if;
  else
    v_abrev := coalesce(h.abreviatura, app.abreviatura_libre(v_unidad, v_nombre));
  end if;
  if p_datos ? 'color' then
    if jsonb_typeof(p_datos -> 'color') <> 'number' or (p_datos ->> 'color')::numeric not in
       (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11) then
      raise exception 'Color no válido' using errcode = '22023';
    end if;
    v_color := (p_datos ->> 'color')::int;
  else
    v_color := coalesce(h.color, app.color_libre(v_unidad));
  end if;
  if p_datos ? 'opera' then
    if jsonb_typeof(p_datos -> 'opera') <> 'boolean' then
      raise exception 'Dato no válido: opera' using errcode = '22023';
    end if;
    v_opera := (p_datos ->> 'opera')::boolean;
  else
    v_opera := coalesce(h.opera, true);
  end if;

  select x.nombre into v_otro from public.servicios_hospital x
   where x.unidad_id = v_unidad and x.quitado_en is null and upper(x.abreviatura) = upper(v_abrev)
     and x.id is distinct from h.id;
  if found then
    raise exception 'La abreviatura % ya es de %', v_abrev, v_otro using errcode = '23505';
  end if;
  if exists (select from public.servicios_hospital x
              where x.unidad_id = v_unidad and x.quitado_en is null and lower(x.nombre) = lower(v_nombre)
                and x.id is distinct from h.id) then
    raise exception 'Ya hay un servicio que se llama así' using errcode = '23505';
  end if;

  if h.id is null then
    insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera, orden)
    values (v_unidad, v_anfitrion, v_nombre, v_abrev, v_color, v_opera,
            coalesce((select max(x.orden) from public.servicios_hospital x where x.unidad_id = v_unidad), 0) + 1)
    returning * into h;
    return h.id;
  end if;

  if h.opera and not v_opera then
    v_uso := app.uso_de_servicio_hospital(v_unidad, h.id);
    if app.texto_uso_servicio(v_uso) <> '' then
      raise exception '% no puede pasar a «solo asiste»: %.', h.nombre, app.texto_uso_servicio(v_uso)
        using errcode = 'P0001';
    end if;
  end if;
  update public.servicios_hospital x
     set nombre = v_nombre, abreviatura = v_abrev, color = v_color, opera = v_opera
   where x.id = h.id;
  return h.id;
end $$;
revoke all on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer) to authenticated;



-- ── 1b. Iniciales como en la maqueta («M.E.T. · 82 a») ─────────────────────────
-- En la pantalla compartida el paciente va con iniciales: el primer nombre y los dos apellidos (los
-- tres últimos si hay más palabras), con punto; sin partículas (de, la, y…) ni números.
create or replace function app.mesa_iniciales(p_nombre text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  with w as (
    select x.w, x.o, row_number() over (order by x.o) as r, count(*) over () as n
      from unnest(string_to_array(upper(app.sin_acentos(btrim(coalesce(p_nombre, '')))), ' ')) with ordinality x (w, o)
     where x.w ~ '^[A-Z]' and x.w not in ('DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'E'))
  select coalesce(string_agg(left(w.w, 1) || '.', '' order by w.o), '')
    from w where w.n <= 3 or w.r = 1 or w.r > w.n - 2
$$;
revoke all on function app.mesa_iniciales(text) from public, anon, authenticated, service_role;

-- ── 2. Código obligatorio al apartar ───────────────────────────────────────────
-- La cola dice qué le falta a cada cirugía para apartarse (faltaCodigo {operacion, diagnostico}).
create or replace function app.mesa_item_json(p_unidad uuid, p_ref_tipo text, p_ref_id uuid, p_ver boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.mesa_cirugia_datos;
  x public.colegiada_pendientes;
  e public.estancias;
  c public.cirugias;
  pa public.pacientes;
  se public.solicitudes_externa;
  pr jsonb := app.mesa_protocolo(p_unidad, p_ref_tipo, p_ref_id);
  v_hoy date := app.hoy_de_la_unidad(p_unidad);
  v_zona text := app.zona_horaria_unidad(p_unidad);
  v_edad integer;
  v_base jsonb;
  v_falta jsonb := jsonb_build_object('operacion', false, 'diagnostico', false);
begin
  select * into d from public.mesa_cirugia_datos y
   where y.unidad_id = p_unidad and y.ref_tipo = p_ref_tipo and y.ref_id = p_ref_id;
  if p_ref_tipo = 'pendiente' then
    select * into x from public.colegiada_pendientes y where y.id = p_ref_id and y.unidad_id = p_unidad;
    v_base := jsonb_build_object(
      'version', x.version, 'servicioHospitalId', x.servicio_hospital_id,
      'paciente', app.mesa_paciente_json(x.paciente_nombre, x.edad, x.nss, p_ver),
      'codigo', x.procedimiento_cie9, 'complemento', coalesce(x.procedimiento_texto, ''), 'cirujano', x.cirujano_nombre,
      'duracionMin', coalesce(d.duracion_min, x.duracion_min), 'pediatrico', x.edad < 18,
      'esperaDias', greatest(0, v_hoy - (x.creado_en at time zone v_zona)::date), 'subidaEn', x.creado_en);
  elsif p_ref_tipo = 'estancia' then
    select * into e from public.estancias y where y.id = p_ref_id and y.unidad_id = p_unidad;
    select * into pa from public.pacientes y where y.id = e.paciente_id;
    select * into c from public.cirugias y
     where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.estado in ('en_cola', 'programada')
     order by y.estado = 'programada' desc, y.creado_en limit 1;
    v_edad := app.quirofano_edad(pa.id, v_hoy, e.edad_al_ingreso);
    v_base := jsonb_build_object(
      'version', e.version, 'servicioHospitalId', pr -> 'servicio_hospital_id',
      'paciente', app.mesa_paciente_json(pa.nombre_completo, v_edad, pa.nss, p_ver),
      'codigo', c.procedimiento_planeado_cie9,
      'complemento', coalesce(c.procedimiento_planeado_texto, nullif(btrim(e.tratamiento_requerido), ''), ''),
      'cirujano', (select y.nombre_completo from public.personal y where y.id = coalesce(c.cirujano_id, e.medico_tratante_id)),
      'duracionMin', d.duracion_min, 'pediatrico', coalesce(v_edad < 18, false),
      'esperaDias', greatest(0, v_hoy - (e.ingreso_en at time zone v_zona)::date),
      'subidaEn', coalesce(d.subida_en, e.ingreso_en));
    -- 1185: lo que le falta para apartar (se pide en la mesa antes de apartar).
    v_falta := jsonb_build_object('operacion', c.procedimiento_planeado_cie9 is null,
                                  'diagnostico', coalesce(c.diagnostico_cie10, e.diagnostico_cie10) is null);
  else
    select * into c from public.cirugias y where y.id = p_ref_id and y.unidad_id = p_unidad;
    select * into pa from public.pacientes y where y.id = c.paciente_id;
    select * into se from public.solicitudes_externa y
     where y.cirugia_id = c.id and y.servicio_id = c.servicio_id order by y.creado_en desc limit 1;
    v_edad := app.quirofano_edad(pa.id, v_hoy, se.edad);
    v_base := jsonb_build_object(
      'version', c.version, 'servicioHospitalId', pr -> 'servicio_hospital_id',
      'paciente', app.mesa_paciente_json(pa.nombre_completo, v_edad, pa.nss, p_ver),
      'codigo', c.procedimiento_planeado_cie9, 'complemento', coalesce(c.procedimiento_planeado_texto, ''),
      'cirujano', (select y.nombre_completo from public.personal y where y.id = c.cirujano_id),
      'duracionMin', d.duracion_min, 'pediatrico', coalesce(v_edad < 18, false),
      'esperaDias', greatest(0, v_hoy - coalesce(se.enviada_el, (c.solicitada_en at time zone v_zona)::date)),
      'subidaEn', coalesce(d.subida_en, c.solicitada_en));
    v_falta := jsonb_build_object('operacion', c.procedimiento_planeado_cie9 is null, 'diagnostico', false);
  end if;
  return v_base || jsonb_build_object(
    'ref', jsonb_build_object('tipo', p_ref_tipo, 'id', p_ref_id),
    'duracionSugeridaMin', app.mesa_duracion_sugerida(p_unidad, p_ref_tipo, p_ref_id),
    'protocolo', app.mesa_protocolo_json(pr), 'urgente', false,
    'adelantada', d.adelantada_en is not null, 'subida', d.subida_en is not null or p_ref_tipo = 'pendiente',
    'faltaCodigo', v_falta);
end $$;
revoke all on function app.mesa_item_json(uuid, text, uuid, boolean) from public, anon, authenticated, service_role;


-- Sin el código de la operación no se crea la programación (desde 1152; cambia solo el candado).
create or replace function app.mesa_crear_programacion(p_unidad uuid, p_ref_tipo text, p_ref_id uuid, p_sh uuid,
                                                       p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                       p_espacio integer, p_completo boolean, p_inicio timestamptz,
                                                       p_fin timestamptz, p_estado public.estado_programacion,
                                                       p_origen text, p_autorizacion text, p_aceptacion text,
                                                       p_forzada boolean, p_quien uuid, p_clave uuid, p_ciclo uuid)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.colegiada_pendientes;
  e public.estancias;
  c public.cirugias;
  o public.cirugias_otros_servicios;
  p public.programaciones_quirofano;
  d jsonb;
  v_mat jsonb;
  v_dur integer := (extract(epoch from p_fin - p_inicio) / 60)::integer;
  v_serv uuid;
begin
  if p_ref_tipo = 'pendiente' then
    select * into x from public.colegiada_pendientes y where y.id = p_ref_id and y.unidad_id = p_unidad for update;
    if x.id is null then
      raise exception 'Cirugía pendiente no encontrada' using errcode = 'P0002';
    end if;
    perform app.colegiada_pendiente_libre(x);
    d := app.colegiada_cirugia_corta(app.colegiada_pendiente_corta(x, v_dur));
    insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre, nss,
                                                 agregado, edad, diagnostico_cie10, diagnostico_texto,
                                                 procedimiento_cie9, procedimiento_texto, cirujano_nombre,
                                                 requiere_material, material_texto, sangre_paquetes, sangre_tipo,
                                                 capturada_por, clave_idempotencia)
    values (p_unidad, x.servicio_id, x.servicio_hospital_id, d ->> 'paciente', d ->> 'nss', d ->> 'agregado',
            (d ->> 'edad')::smallint, d ->> 'diagnostico_cie10', left(d ->> 'diagnostico', 500),
            d ->> 'procedimiento_cie9', left(d ->> 'procedimiento', 300), d ->> 'cirujano',
            (d ->> 'material')::boolean, d ->> 'material_texto', (d ->> 'sangre_paquetes')::smallint,
            d ->> 'sangre_tipo', p_quien, p_clave)
    returning * into o;
    begin
      insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                   inicio, fin, cirugia_otro_id, estado, ciclo_id, programada_por,
                                                   clave_idempotencia, espacio, turno_completo, hora_fija, origen,
                                                   autorizacion, aceptacion, forzada)
      values (p_unidad, x.servicio_id, x.servicio_hospital_id, p_sala, p_fecha, p_turno, p_inicio, p_fin, o.id,
              p_estado, p_ciclo, p_quien, p_clave, p_espacio, coalesce(p_completo, false), false, p_origen,
              p_autorizacion, p_aceptacion, coalesce(p_forzada, false))
      returning * into p;
    exception when unique_violation then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end;
    if o.requiere_material then
      insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_otro_id, nombre, estado,
                                               solicitada_por)
      values (p_unidad, x.servicio_id, 'colegiada', o.id, left(o.material_texto, 200), 'solicitado', p_quien);
    end if;
    update public.colegiada_pendientes
       set estado = 'programada', programacion_id = p.id, programada_en = now(), programada_por = p_quien,
           duracion_min = v_dur
     where id = x.id and unidad_id = p_unidad;
    v_serv := x.servicio_id;
  else
    if p_ref_tipo = 'estancia' then
      select * into e from public.estancias y
       where y.id = p_ref_id and y.unidad_id = p_unidad and y.egreso_en is null and y.invalidada_en is null
         for update;
      if e.id is null then
        raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
      end if;
      if exists (select from public.cirugias y where y.estancia_id = e.id and y.servicio_id = e.servicio_id
                                                 and y.estado = 'programada') then
        raise exception 'Ya está programado' using errcode = 'P0001', hint = 'estado';
      end if;
      select * into c from public.cirugias y
       where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.estado = 'en_cola'
       order by y.creado_en, y.id limit 1 for update;
      if c.id is null then
        v_mat := app.material_de_estancia(e);
        insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                     diagnostico_cie10, diagnostico_texto, procedimiento_planeado_texto,
                                     requiere_material, modalidad)
        values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso',
                (select y.id from public.personal y where y.id = p_quien and y.servicio_id = e.servicio_id),
                e.diagnostico_cie10, left(e.diagnostico_texto, 500), left(nullif(btrim(e.tratamiento_requerido), ''), 300),
                coalesce((v_mat ->> 'requiere')::boolean, false), 'hospitalizacion')
        returning * into c;
      end if;
    else
      select * into c from public.cirugias y where y.id = p_ref_id and y.unidad_id = p_unidad for update;
      if c.id is null then
        raise exception 'Cirugía no encontrada' using errcode = 'P0002';
      end if;
      if c.estado <> 'en_cola' or c.estancia_id is not null then
        raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
      end if;
    end if;
    -- 1185: «El código es obligatorio en todos lados»: sin el código de la operación no se aparta.
    -- La mesa lo pide antes (app.fn_mesa_completar_codigo).
    if c.procedimiento_planeado_cie9 is null then
      raise exception 'Falta el código de la operación: ponlo antes de apartar'
        using errcode = 'P0001', hint = 'sin_codigo';
    end if;
    begin
      insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                   inicio, fin, cirugia_id, estado, ciclo_id, programada_por,
                                                   clave_idempotencia, espacio, turno_completo, hora_fija, origen,
                                                   autorizacion, aceptacion, forzada)
      values (p_unidad, c.servicio_id, p_sh, p_sala, p_fecha, p_turno, p_inicio, p_fin, c.id, p_estado, p_ciclo,
              p_quien, p_clave, p_espacio, coalesce(p_completo, false), false, p_origen, p_autorizacion, p_aceptacion,
              coalesce(p_forzada, false))
      returning * into p;
    exception when unique_violation then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end;
    update public.cirugias
       set estado = 'programada', programacion_actual_id = p.id,
           cirujano_id = coalesce(c.cirujano_id, (select y.id from public.personal y
                                                   where y.id = e.medico_tratante_id and y.servicio_id = c.servicio_id and y.activo))
     where id = c.id
    returning * into c;
    perform app.quirofano_material_de_cirugia(c, true);
    if c.estancia_id is not null then
      perform app.preparar_cirugia_interna(c.id, p.fecha);
    end if;
    v_serv := c.servicio_id;
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, lote, por)
  values (p_unidad, v_serv, p.id, 'programada', null, app.programacion_foto(p), p_origen = 'extemporaneo',
          gen_random_uuid(), p_quien);
  return p;
end $$;
revoke all on function app.mesa_crear_programacion(uuid, text, uuid, uuid, uuid, date, public.turno_quirurgico, integer,
                                                   boolean, timestamptz, timestamptz, public.estado_programacion, text,
                                                   text, text, boolean, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;


-- Pone el código que le falta a una cirugía de la cola antes de apartarla (la mesa lo pide al tocar
-- «+»). Quien puede apartarla: su jefe o un moderador (de otro servicio de Argus, solo lo que su jefe
-- subió a la colegiada). Piso: la cirugía en cola de su estancia (la crea si no hay, como la
-- desprogramada) con el código; el diagnóstico de la estancia si la cirugía no lo tiene y, si
-- tampoco la estancia, el que se capture. Lo que ya trae código no cambia.
--   → {cirugia_id, cambio}
create or replace function app.fn_mesa_completar_codigo(p_ref_tipo text, p_ref_id uuid,
                                                        p_procedimiento_cie9 text default null,
                                                        p_procedimiento_texto text default null,
                                                        p_diagnostico_cie10 text default null,
                                                        p_diagnostico_texto text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  r jsonb;
  pr jsonb;
  v_sh uuid;
  e public.estancias;
  x public.cirugias;
  v_mat jsonb;
  v_op jsonb;
  v_dx jsonb;
begin
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  if r ->> 'tipo' = 'pendiente' then
    raise exception 'Esa cirugía ya trae su código' using errcode = 'P0001', hint = 'estado';
  end if;
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_sh := (pr ->> 'servicio_hospital_id')::uuid;
  if v_mod then
    if v_sh::text is distinct from c ->> 'sh'
       and not exists (select from public.mesa_cirugia_datos d
                        where d.unidad_id = v_unidad and d.ref_tipo = r ->> 'tipo' and d.ref_id = (r ->> 'id')::uuid
                          and d.subida_en is not null) then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
  elsif not app.mesa_es_suyo(c, v_sh, (pr ->> 'servicio_id')::uuid) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if pr ->> 'estado' <> 'pendiente' then
    raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
  end if;
  if r ->> 'tipo' = 'estancia' then
    select * into e from public.estancias y
     where y.id = (r ->> 'id')::uuid and y.unidad_id = v_unidad and y.egreso_en is null and y.invalidada_en is null
       for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into x from public.cirugias y
     where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.unidad_id = v_unidad and y.estado = 'en_cola'
     order by y.creado_en, y.id limit 1 for update;
    if x.procedimiento_planeado_cie9 is null then
      v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
    end if;
    if coalesce(x.diagnostico_cie10, e.diagnostico_cie10) is null then
      v_dx := app.diagnostico_capturado(p_diagnostico_cie10, p_diagnostico_texto);
    end if;
    if x.id is null then
      v_mat := app.material_de_estancia(e);
      insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                   diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9,
                                   procedimiento_planeado_texto, requiere_material, modalidad)
      values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso',
              (select y.id from public.personal y where y.id = v_quien and y.servicio_id = e.servicio_id),
              coalesce(e.diagnostico_cie10, v_dx ->> 'codigo'),
              case when e.diagnostico_cie10 is not null then left(e.diagnostico_texto, 500) else v_dx ->> 'texto' end,
              v_op ->> 'codigo', v_op ->> 'texto',
              coalesce((v_mat ->> 'requiere')::boolean, false), 'hospitalizacion')
      returning * into x;
      return jsonb_build_object('cirugia_id', x.id, 'cambio', true);
    end if;
    if v_op is null and v_dx is null and x.diagnostico_cie10 is not null then
      return jsonb_build_object('cirugia_id', x.id, 'cambio', false);
    end if;
    update public.cirugias y
       set procedimiento_planeado_cie9 = coalesce(v_op ->> 'codigo', y.procedimiento_planeado_cie9),
           procedimiento_planeado_texto = case when v_op is not null then v_op ->> 'texto'
                                               else y.procedimiento_planeado_texto end,
           diagnostico_cie10 = coalesce(y.diagnostico_cie10, e.diagnostico_cie10, v_dx ->> 'codigo'),
           diagnostico_texto = case when y.diagnostico_cie10 is not null then y.diagnostico_texto
                                    when e.diagnostico_cie10 is not null then left(e.diagnostico_texto, 500)
                                    else v_dx ->> 'texto' end
     where y.id = x.id
    returning * into x;
    return jsonb_build_object('cirugia_id', x.id, 'cambio', true);
  end if;
  select * into x from public.cirugias y where y.id = (r ->> 'id')::uuid and y.unidad_id = v_unidad for update;
  if x.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if x.estado <> 'en_cola' then
    raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
  end if;
  if x.procedimiento_planeado_cie9 is not null then
    return jsonb_build_object('cirugia_id', x.id, 'cambio', false);
  end if;
  v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
  update public.cirugias y
     set procedimiento_planeado_cie9 = v_op ->> 'codigo', procedimiento_planeado_texto = v_op ->> 'texto'
   where y.id = x.id;
  return jsonb_build_object('cirugia_id', x.id, 'cambio', true);
end $$;
revoke all on function app.fn_mesa_completar_codigo(text, uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_mesa_completar_codigo(text, uuid, text, text, text, text) to authenticated;
comment on function app.fn_mesa_completar_codigo(text, uuid, text, text, text, text) is
  'Mesa de la colegiada (1185): pone el código CIE-9 (y el CIE-10 si falta) con su complemento a una cirugía de la cola antes de apartarla.';
