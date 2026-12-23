-- 1155 · Mesa de la colegiada (P0): lecturas (mesa-plan.md §3.3, forma §3.5).
-- Devuelven jsonb con las llaves que usan los tipos de TypeScript (camelCase:
-- src/lib/dominio/quirofano/mesa/tipos.ts), para que la capa de datos no tenga que traducir.
--
--   app.mesa_semana(lunes)        → LecturaMesa (todos los que ven Quirófano; médico de base y residente leen)
--   app.mesa_mes(mes)             → [{fecha, libres, porServicio}]
--   app.mesa_cola(servicio_hosp.) → [ItemCola] (jefe: la suya; moderador: la pedida o todas)
--   app.mesa_bandeja()            → {porAutorizar, mePiden, propuestas}
--   app.mesa_compromisos(ciclo)   → {actuales, pasados} (apoyo: solo los suyos)
--   app.mesa_presentes(ciclo)     → [PresenteMesa] (moderador)
--   app.mesa_oficial(semana)      → la programación oficial (moderador)
--   app.mesa_acta_datos(ciclo)    → el contenido del acta (moderador)
--   app.mesa_configuracion()      → horarios, reglas y servicios
--
-- Privacidad (decisión de diciembre y aclaración 1 del orquestador): el nombre completo y el NSS
-- solo los ven el moderador y el servicio dueño; los demás ven iniciales, código y complemento. La
-- cola de otro servicio solo trae lo que ese servicio subió a la colegiada (sus pendientes de la
-- colegiada y lo que su jefe subió), nunca su lista interna de listos.
--
-- Varias unidades: la sesión en la primera línea (app.mesa_sesion()); todo dentro de su unidad.

-- ── 1. Piezas ──────────────────────────────────────────────────────────────────
create or replace function app.mesa_iniciales(p_nombre text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(string_agg(left(w, 1), '' order by o), '')
    from unnest(string_to_array(upper(app.sin_acentos(btrim(coalesce(p_nombre, '')))), ' ')) with ordinality x (w, o)
   where w <> '' and w not in ('DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y')
$$;
revoke all on function app.mesa_iniciales(text) from public, anon, authenticated, service_role;

create or replace function app.mesa_paciente_json(p_nombre text, p_edad integer, p_nss text, p_ver boolean) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('nombre', case when p_ver then p_nombre end, 'iniciales', app.mesa_iniciales(p_nombre),
                            'edad', p_edad, 'nss', case when p_ver then p_nss end)
$$;
revoke all on function app.mesa_paciente_json(text, integer, text, boolean) from public, anon, authenticated, service_role;

create or replace function app.mesa_protocolo_json(pr jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('completo', coalesce((pr ->> 'completo')::boolean, true),
                            'falta', coalesce(pr -> 'falta', '[]'::jsonb),
                            'vpo', pr -> 'vpo', 'vpa', pr -> 'vpa', 'labs', pr -> 'labs',
                            'editable', coalesce((pr ->> 'editable')::boolean, false),
                            'donadores', coalesce((pr ->> 'donadores')::integer, 0),
                            'material', coalesce(pr ->> 'material', 'no_requiere'))
$$;
revoke all on function app.mesa_protocolo_json(jsonb) from public, anon, authenticated, service_role;

-- ¿La sesión ve el nombre de lo de ese servicio del hospital?
create or replace function app.mesa_ve_nombre(s jsonb, p_sh uuid) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce((s ->> 'moderador')::boolean, false) or (p_sh is not null and p_sh::text = s ->> 'sh')
$$;
revoke all on function app.mesa_ve_nombre(jsonb, uuid) from public, anon, authenticated, service_role;

create or replace function app.mesa_sesion_json() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('unidad', s.unidad, 'anfitrion', s.anfitrion, 'personal_id', s.personal_id, 'rol', s.rol,
                            'moderador', s.moderador, 'sh', s.servicio_hospital, 'argus', s.servicio_argus)
    from app.mesa_sesion() s
$$;
revoke all on function app.mesa_sesion_json() from public, anon, authenticated, service_role;

-- Una cirugía de la cola (ItemCola).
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
  end if;
  return v_base || jsonb_build_object(
    'ref', jsonb_build_object('tipo', p_ref_tipo, 'id', p_ref_id),
    'duracionSugeridaMin', app.mesa_duracion_sugerida(p_unidad, p_ref_tipo, p_ref_id),
    'protocolo', app.mesa_protocolo_json(pr), 'urgente', false,
    'adelantada', d.adelantada_en is not null, 'subida', d.subida_en is not null or p_ref_tipo = 'pendiente');
end $$;
revoke all on function app.mesa_item_json(uuid, text, uuid, boolean) from public, anon, authenticated, service_role;

-- Una programación en la mesa (CirugiaMesa).
create or replace function app.mesa_cirugia_json(p public.programaciones_quirofano, p_ver boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o public.cirugias_otros_servicios;
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  r jsonb := app.mesa_ref_de(p);
  pr jsonb;
  v_pac jsonb;
  v_codigo text;
  v_comp text;
  v_cir text;
  v_edad integer;
  v_sol text;
  v_avisos text[] := '{}';
begin
  if p.cirugia_otro_id is not null then
    select * into o from public.cirugias_otros_servicios y where y.id = p.cirugia_otro_id and y.unidad_id = p.unidad_id;
    v_edad := o.edad;
    v_pac := app.mesa_paciente_json(o.paciente_nombre, o.edad, o.nss, p_ver);
    v_codigo := o.procedimiento_cie9;
    v_comp := coalesce(o.procedimiento_texto, '');
    v_cir := o.cirujano_nombre;
  else
    select * into c from public.cirugias y where y.id = p.cirugia_id;
    select * into pa from public.pacientes y where y.id = c.paciente_id;
    select * into e from public.estancias y where y.id = c.estancia_id;
    v_edad := app.quirofano_edad(pa.id, p.fecha, coalesce(e.edad_al_ingreso,
                (select y.edad from public.solicitudes_externa y where y.cirugia_id = c.id order by y.creado_en desc limit 1)));
    v_pac := app.mesa_paciente_json(pa.nombre_completo, v_edad, pa.nss, p_ver);
    v_codigo := c.procedimiento_planeado_cie9;
    v_comp := coalesce(c.procedimiento_planeado_texto, '');
    v_cir := (select y.nombre_completo from public.personal y where y.id = c.cirujano_id);
  end if;
  if r ->> 'id' is not null then
    pr := app.mesa_protocolo(p.unidad_id, r ->> 'tipo', (r ->> 'id')::uuid);
  end if;
  -- Ya en la mesa: el protocolo de una programada cuenta como completo salvo lo que diga Piso o las palomitas.
  if pr is null or not coalesce((pr ->> 'existe')::boolean, false) then
    pr := jsonb_build_object('completo', true, 'falta', '[]'::jsonb, 'editable', false, 'donadores', 0,
                             'material', 'no_requiere');
  end if;
  select s.tipo into v_sol from public.colegiada_solicitudes_cambio s
   where s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente' and s.mesa;
  if not coalesce((pr ->> 'completo')::boolean, true) then
    v_avisos := v_avisos || ('Ya no está lista: falta ' || (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x));
  end if;
  if pr ->> 'material' = 'sin_confirmar' then
    v_avisos := v_avisos || 'Material sin confirmar'::text;
  end if;
  if p.forzada then
    v_avisos := v_avisos || 'Puede no caber'::text;
  end if;
  if c.cirujano_id is not null and exists (
       select from public.programaciones_quirofano y join public.cirugias z on z.id = y.cirugia_id
        where y.unidad_id = p.unidad_id and y.fecha = p.fecha and y.turno = p.turno and y.liberada_en is null
          and y.id <> p.id and y.sala_id <> p.sala_id and z.cirujano_id = c.cirujano_id) then
    v_avisos := v_avisos || 'El mismo cirujano está en otra sala en este turno'::text;
  end if;
  return jsonb_build_object(
    'programacionId', p.id, 'version', p.version, 'ref', r, 'servicioHospitalId', p.servicio_hospital_id,
    'paciente', v_pac, 'codigo', v_codigo, 'complemento', v_comp, 'cirujano', v_cir, 'duracionMin', p.duracion_min,
    'inicio', p.inicio, 'fin', p.fin,
    'inicioMin', app.mesa_minuto_de(p.unidad_id, p.fecha, p.inicio), 'finMin', app.mesa_minuto_de(p.unidad_id, p.fecha, p.fin),
    'estado', case when p.autorizacion = 'por_autorizar' then 'por_autorizar'
                   when p.estado = 'programada' then 'confirmado'
                   when p.origen = 'junta' then 'propuesto' else 'apartado' end,
    'origen', p.origen, 'aceptacion', p.aceptacion, 'porAutorizar', v_sol, 'forzada', p.forzada,
    'horaFija', p.hora_fija, 'turnoCompleto', p.turno_completo, 'protocolo', app.mesa_protocolo_json(pr),
    'pediatrico', coalesce(v_edad < 18, false), 'avisos', to_jsonb(v_avisos), 'cedidaA', null,
    'salaId', p.sala_id, 'fecha', p.fecha, 'turno', p.turno, 'espacio', p.espacio);
end $$;
revoke all on function app.mesa_cirugia_json(public.programaciones_quirofano, boolean) from public, anon, authenticated, service_role;

create or replace function app.mesa_servicios_json(p_unidad uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'abreviatura', h.abreviatura, 'nombre', h.nombre,
                                               'color', h.color, 'icono', h.icono, 'opera', h.opera,
                                               'respondeCompromisos', h.responde_compromisos, 'version', h.version)
                            order by h.opera desc, h.orden, h.nombre), '[]'::jsonb)
    from public.servicios_hospital h where h.unidad_id = p_unidad and h.quitado_en is null
$$;
revoke all on function app.mesa_servicios_json(uuid) from public, anon, authenticated, service_role;

create or replace function app.mesa_ciclo_json(c public.colegiada_ciclos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when c.id is not null then
    jsonb_build_object('id', c.id, 'version', c.version, 'juntaEn', c.junta_en, 'limiteEn', c.limite_en,
                       'cerradaEn', c.cerrada_en, 'desde', lower(c.rango), 'hasta', upper(c.rango) - 1) end
$$;
revoke all on function app.mesa_ciclo_json(public.colegiada_ciclos) from public, anon, authenticated, service_role;

-- Un turno de la mesa (TurnoMesa).
create or replace function app.mesa_turno_json(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  ab jsonb := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  h jsonb := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null);
  v_esp jsonb := '[]'::jsonb;
  f jsonb;
  p public.programaciones_quirofano;
  e integer;
  v_max integer;
begin
  select coalesce(max(x::integer), 0) into v_max from jsonb_array_elements_text(h -> 'ocupados') x;
  if (h ->> 'completo')::boolean then
    for f in select x from jsonb_array_elements(h -> 'filas') x loop
      select * into p from public.programaciones_quirofano y where y.id = (f ->> 'programacion_id')::uuid;
      v_esp := v_esp || jsonb_build_object('espacio', (f ->> 'espacio')::integer, 'extra', false,
                                           'cirugia', app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id)),
                                           'bloqueo', null, 'inicioMin', (f ->> 'inicio_min')::integer,
                                           'finMin', (f ->> 'fin_min')::integer);
    end loop;
  else
    for e in 1 .. greatest((h ->> 'n')::integer, v_max) loop
      select x into f from jsonb_array_elements(h -> 'filas') x where (x ->> 'espacio')::integer = e
       order by (x ->> 'es_bloqueo')::boolean limit 1;
      if f is null then
        v_esp := v_esp || jsonb_build_object('espacio', e, 'extra', e > (h ->> 'n')::integer, 'cirugia', null,
                                             'bloqueo', null, 'inicioMin', null, 'finMin', null);
      elsif (f ->> 'es_bloqueo')::boolean then
        v_esp := v_esp || jsonb_build_object('espacio', e, 'extra', e > (h ->> 'n')::integer, 'cirugia', null,
                                             'bloqueo', jsonb_build_object('programacionId', f ->> 'programacion_id',
                                                                           'duracionMin', (f ->> 'duracion_min')::integer),
                                             'inicioMin', (f ->> 'inicio_min')::integer, 'finMin', (f ->> 'fin_min')::integer);
      else
        select * into p from public.programaciones_quirofano y where y.id = (f ->> 'programacion_id')::uuid;
        v_esp := v_esp || jsonb_build_object('espacio', e, 'extra', e > (h ->> 'n')::integer,
                                             'cirugia', app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id)),
                                             'bloqueo', null, 'inicioMin', app.mesa_minuto_de(v_unidad, p_fecha, p.inicio),
                                             'finMin', app.mesa_minuto_de(v_unidad, p_fecha, p.fin));
      end if;
    end loop;
    if h ->> 'extra_libre' is not null then
      v_esp := v_esp || jsonb_build_object('espacio', (h ->> 'extra_libre')::integer, 'extra', true, 'cirugia', null,
                                           'bloqueo', null, 'inicioMin', (h ->> 'extra_inicio')::integer, 'finMin', null);
    end if;
  end if;
  return jsonb_build_object(
    'salaId', p_sala, 'fecha', p_fecha, 'turno', p_turno, 'jornada', app.mesa_jornada(p_fecha),
    'abierto', (ab ->> 'abierto')::boolean, 'soloServicioHospitalId', ab -> 'solo_servicio_hospital_id',
    'permitidos', ab -> 'permitidos',
    'horario', jsonb_build_object('papel0', (h ->> 'papel0')::integer, 'papel1', (h ->> 'papel1')::integer,
                                  'P', (h ->> 'p')::integer, 'F', (h ->> 'f')::integer, 'S', (h ->> 's')::integer,
                                  'L', (h ->> 'l')::integer),
    'espacios', v_esp, 'extraLibre', h -> 'extra_libre', 'turnoCompleto', (h ->> 'completo')::boolean,
    'quedanMin', (h ->> 'quedan')::integer);
end $$;
revoke all on function app.mesa_turno_json(jsonb, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- Una petición de lugar (PeticionMesa).
create or replace function app.mesa_peticion_json(s jsonb, k public.mesa_peticiones) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_a uuid := (select x.servicio_hospital_id from public.programaciones_quirofano x where x.id = k.programacion_id);
  i jsonb := app.mesa_item_json(k.unidad_id, k.ref_tipo, k.ref_id, app.mesa_ve_nombre(s, k.pide_servicio_hospital_id));
begin
  return jsonb_build_object('id', k.id, 'programacionId', k.programacion_id,
                            'pideServicioHospitalId', k.pide_servicio_hospital_id, 'aServicioHospitalId', v_a,
                            'cirugia', jsonb_build_object('paciente', i -> 'paciente', 'codigo', i -> 'codigo',
                                                          'complemento', i -> 'complemento', 'duracionMin', k.duracion_min),
                            'destinoTexto', k.destino ->> 'texto', 'estado', k.estado, 'aviso', k.aviso);
end $$;
revoke all on function app.mesa_peticion_json(jsonb, public.mesa_peticiones) from public, anon, authenticated, service_role;

-- ── 2. La semana ───────────────────────────────────────────────────────────────
create or replace function app.mesa_semana(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  c public.colegiada_ciclos;
  v_fase text := 'sin_ciclo';
  v_turnos jsonb := '[]'::jsonb;
  t record;
  v_reglas record;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  select * into c from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.rango && daterange(p_lunes, p_lunes + 7)
   order by x.semana, x.junta_en limit 1;
  if c.id is not null then
    v_fase := app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), now());
  end if;
  select * into v_reglas from app.mesa_reglas(v_unidad);
  for t in select x.sala_id, x.fecha, x.turno from app.tramos_de_la_unidad(v_unidad, p_lunes, p_lunes + 6) x loop
    v_turnos := v_turnos || app.mesa_turno_json(s, t.sala_id, t.fecha, t.turno);
  end loop;
  return jsonb_build_object(
    'lunes', p_lunes,
    'dias', (select jsonb_agg(p_lunes + i order by i) from generate_series(0, 6) i),
    'fase', v_fase, 'ciclo', app.mesa_ciclo_json(c), 'rol', s ->> 'rol',
    'miServicioHospitalId', s -> 'sh',
    'reglas', jsonb_build_object('espaciosPorTurno', v_reglas.n, 'extraSiSobranMin', v_reglas.umbral),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'orden', x.orden)
                                        order by x.orden, x.nombre, x.id)
                         from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null), '[]'::jsonb),
    'turnos', v_turnos,
    'servicios', app.mesa_servicios_json(v_unidad),
    'fueraDeTurno', coalesce((select jsonb_agg(app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id))
                                               order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.liberada_en is null and p.espacio is null
                                 and p.fecha between p_lunes and p_lunes + 6), '[]'::jsonb),
    'peticiones', coalesce((select jsonb_agg(app.mesa_peticion_json(s, k) order by k.pedida_en)
                              from public.mesa_peticiones k
                              join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                             where k.unidad_id = v_unidad and k.estado = 'pendiente'
                               and p.fecha between p_lunes and p_lunes + 6
                               and ((s ->> 'moderador')::boolean
                                    or k.pide_servicio_hospital_id::text = s ->> 'sh'
                                    or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb),
    'porAutorizar', (select count(*) from public.colegiada_solicitudes_cambio x
                      where x.unidad_id = v_unidad and x.mesa and x.estado = 'pendiente'
                        and ((s ->> 'moderador')::boolean or x.servicio_hospital_id::text = s ->> 'sh')),
    'presentes', (select count(*) from public.colegiada_asistencias a
                   where a.unidad_id = v_unidad and a.ciclo_id = c.id and a.presente),
    'generadoEn', now());
end $$;

-- ── 3. El mes ──────────────────────────────────────────────────────────────────
-- Por día: espacios libres (base libres de los turnos abiertos + extra disponible) y espacios
-- ocupados por servicio (turno completo = N).
create or replace function app.mesa_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_desde date := date_trunc('month', p_mes)::date;
  v_hasta date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  t record;
  ab jsonb;
  h jsonb;
  v_n integer := (select x.n from app.mesa_reglas(v_unidad) x);
  v_dias jsonb := '{}'::jsonb;
  v_libres integer;
  v_por jsonb;
  d date;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    for t in select x.sala_id, x.turno, x.asignacion from app.tramos_de_la_unidad(v_unidad, d, d) x
              where x.asignacion in ('servicio', 'colegiada') loop
      if exists (select from public.programaciones_quirofano p
                  where p.unidad_id = v_unidad and p.sala_id = t.sala_id and p.fecha = d and p.turno = t.turno
                    and p.liberada_en is null and p.espacio is not null)
         or exists (select from public.mesa_bloqueos b
                     where b.unidad_id = v_unidad and b.sala_id = t.sala_id and b.fecha = d and b.turno = t.turno
                       and b.liberado_en is null) then
        h := app.mesa_horas(v_unidad, t.sala_id, d, t.turno, null);
        if not (h ->> 'completo')::boolean then
          v_libres := v_libres + (select count(*) from generate_series(1, v_n) e where not ((h -> 'ocupados') @> to_jsonb(e)))::integer
                      + case when h ->> 'extra_libre' is not null then 1 else 0 end;
        end if;
      else
        v_libres := v_libres + v_n;
      end if;
    end loop;
    select coalesce(jsonb_object_agg(z.sh, z.n), '{}'::jsonb) into v_por
      from (select p.servicio_hospital_id::text as sh,
                   sum(case when p.turno_completo then v_n else 1 end)::integer as n
              from public.programaciones_quirofano p
             where p.unidad_id = v_unidad and p.fecha = d and p.liberada_en is null and p.espacio is not null
             group by p.servicio_hospital_id) z;
    out := out || jsonb_build_object('fecha', d, 'libres', v_libres, 'porServicio', v_por);
  end loop;
  return out;
end $$;

-- ── 4. La cola ─────────────────────────────────────────────────────────────────
create or replace function app.mesa_cola(p_servicio_hospital uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_mod boolean := coalesce((s ->> 'moderador')::boolean, false);
  h record;
  v_propia boolean;
  out jsonb := '[]'::jsonb;
  v_ver boolean;
begin
  if not v_mod and s ->> 'rol' <> 'jefe' then
    raise exception 'Solo el jefe de un servicio y el moderador ven la cola' using errcode = '42501';
  end if;
  if not v_mod then
    p_servicio_hospital := (s ->> 'sh')::uuid;
  end if;
  for h in select x.id, x.servicio_argus_id from public.servicios_hospital x
            where x.unidad_id = v_unidad and x.quitado_en is null and x.opera
              and (p_servicio_hospital is null or x.id = p_servicio_hospital)
            order by x.orden, x.nombre loop
    v_propia := h.id::text = s ->> 'sh';
    v_ver := v_mod or v_propia;
    -- Pendientes de la colegiada (lo que el servicio subió).
    out := out || coalesce((select jsonb_agg(app.mesa_item_json(v_unidad, 'pendiente', x.id, v_ver) order by x.creado_en)
                              from public.colegiada_pendientes x
                             where x.unidad_id = v_unidad and x.servicio_hospital_id = h.id and x.estado = 'pendiente'
                               and x.solicitud_id is null), '[]'::jsonb);
    if h.servicio_argus_id is not null then
      -- Piso: los del censo con protocolo, sin cirugía programada ni suspensión abierta.
      out := out || coalesce((select jsonb_agg(app.mesa_item_json(v_unidad, 'estancia', e.id, v_ver) order by e.ingreso_en)
                                from public.estancias e
                               where e.servicio_id = h.servicio_argus_id and e.unidad_id = v_unidad
                                 and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo
                                 and e.estado in ('recien_ingresado', 'listo_para_programar')
                                 and not exists (select from public.cirugias c2 where c2.estancia_id = e.id
                                                   and c2.servicio_id = e.servicio_id and c2.estado = 'programada')
                                 and not exists (select from public.cirugia_suspensiones s2
                                                  join public.cirugias c3 on c3.id = s2.cirugia_id
                                                 where s2.servicio_id = e.servicio_id and c3.estancia_id = e.id
                                                   and s2.tipo = 'suspendida' and s2.resuelta_en is null
                                                   and s2.anulada_en is null and c3.estado = 'suspendida')
                                 and (v_propia or exists (select from public.mesa_cirugia_datos d
                                                           where d.unidad_id = v_unidad and d.ref_tipo = 'estancia'
                                                             and d.ref_id = e.id and d.subida_en is not null))), '[]'::jsonb);
      -- Consulta externa: las cirugías en cola.
      out := out || coalesce((select jsonb_agg(app.mesa_item_json(v_unidad, 'cirugia', c.id, v_ver) order by c.solicitada_en)
                                from public.cirugias c
                               where c.servicio_id = h.servicio_argus_id and c.unidad_id = v_unidad
                                 and c.origen = 'externa' and c.estado = 'en_cola' and c.estancia_id is null
                                 and (v_propia or exists (select from public.mesa_cirugia_datos d
                                                           where d.unidad_id = v_unidad and d.ref_tipo = 'cirugia'
                                                             and d.ref_id = c.id and d.subida_en is not null))), '[]'::jsonb);
    end if;
  end loop;
  return out;
end $$;

-- ── 5. Bandeja ─────────────────────────────────────────────────────────────────
create or replace function app.mesa_bandeja() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_mod boolean := coalesce((s ->> 'moderador')::boolean, false);
begin
  return jsonb_build_object(
    'porAutorizar', case when v_mod then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'accion', x.tipo, 'programacionId', x.programacion_id,
               'servicioHospitalId', x.servicio_hospital_id,
               'de', case when x.tipo = 'mover'
                          then app.mesa_lugar_texto(v_unidad, (x.propuesta -> 'de' ->> 'sala_id')::uuid,
                                                    (x.propuesta -> 'de' ->> 'fecha')::date,
                                                    (x.propuesta -> 'de' ->> 'turno')::public.turno_quirurgico)
                          when x.tipo = 'liberar' then app.mesa_lugar_texto(v_unidad, p.sala_id, p.fecha, p.turno) end,
               'a', case when x.tipo in ('mover', 'apartar') then app.mesa_lugar_texto(v_unidad, p.sala_id, p.fecha, p.turno) end,
               'quien', (select y.nombre_completo from public.personal y where y.id = x.solicitada_por),
               'cuando', x.solicitada_en,
               'cirugia', app.mesa_cirugia_json(p, true))
             order by x.solicitada_en)
        from public.colegiada_solicitudes_cambio x
        join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
       where x.unidad_id = v_unidad and x.mesa and x.estado = 'pendiente'), '[]'::jsonb) else '[]'::jsonb end,
    'mePiden', coalesce((
      select jsonb_agg(app.mesa_peticion_json(s, k) order by k.pedida_en)
        from public.mesa_peticiones k
        join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
       where k.unidad_id = v_unidad and k.estado = 'pendiente' and p.servicio_hospital_id::text = s ->> 'sh'), '[]'::jsonb),
    'propuestas', coalesce((
      select jsonb_agg(app.mesa_cirugia_json(p, true) order by p.fecha, p.inicio)
        from public.programaciones_quirofano p
       where p.unidad_id = v_unidad and p.liberada_en is null and p.aceptacion = 'pendiente'
         and p.servicio_hospital_id::text = s ->> 'sh'), '[]'::jsonb));
end $$;

-- ── 6. Compromisos ─────────────────────────────────────────────────────────────
create or replace function app.mesa_compromiso_json(k public.colegiada_compromisos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', k.id, 'version', k.version, 'general', k.general, 'programacionId', k.programacion_id,
    'responsableServicioHospitalId', k.responsable_servicio_hospital_id,
    'responsablePersona', (select y.nombre_completo from public.personal y where y.id = k.responsable_personal_id),
    'texto', k.texto, 'paraFecha', k.para_fecha, 'estado', k.estado, 'cicloId', k.ciclo_id,
    'cirugia', (select jsonb_build_object('paciente', j -> 'paciente', 'codigo', j -> 'codigo',
                                          'complemento', j -> 'complemento', 'servicioHospitalId', j -> 'servicioHospitalId')
                  from public.programaciones_quirofano p, lateral app.mesa_cirugia_json(p, false) j
                 where p.id = k.programacion_id and p.unidad_id = k.unidad_id))
$$;
revoke all on function app.mesa_compromiso_json(public.colegiada_compromisos) from public, anon, authenticated, service_role;

create or replace function app.mesa_compromisos(p_ciclo uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_mod boolean := coalesce((s ->> 'moderador')::boolean, false);
  c public.colegiada_ciclos;
begin
  if s ->> 'rol' = 'lector' then
    raise exception 'Sin acceso a los compromisos' using errcode = '42501';
  end if;
  if p_ciclo is not null then
    select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = v_unidad;
    if c.id is null then
      raise exception 'Esa colegiada no existe' using errcode = 'P0002';
    end if;
  else
    select * into c from public.colegiada_ciclos x
     where x.unidad_id = v_unidad order by x.cerrada_en is null desc, x.junta_en desc limit 1;
  end if;
  return jsonb_build_object(
    'cicloId', c.id,
    'actuales', coalesce((select jsonb_agg(app.mesa_compromiso_json(k) order by k.para_fecha, k.anotado_en)
                            from public.colegiada_compromisos k
                            left join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                           where k.unidad_id = v_unidad and k.ciclo_id = c.id and k.anulado_en is null
                             and (v_mod or k.responsable_servicio_hospital_id::text = s ->> 'sh'
                                  or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb),
    'pasados', coalesce((select jsonb_agg(app.mesa_compromiso_json(k) order by k.para_fecha, k.anotado_en)
                           from public.colegiada_compromisos k
                           join public.colegiada_ciclos a on a.id = k.ciclo_id and a.unidad_id = k.unidad_id
                           left join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                          where k.unidad_id = v_unidad and k.anulado_en is null and a.cerrada_en is not null
                            and a.id <> c.id and a.semana <= c.semana
                            and (k.estado = 'pendiente' or k.revisado_en_ciclo_id = c.id)
                            and (v_mod or k.responsable_servicio_hospital_id::text = s ->> 'sh'
                                 or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb));
end $$;

-- ── 7. Presentes ───────────────────────────────────────────────────────────────
create or replace function app.mesa_presentes(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
begin
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);
  return coalesce((select jsonb_agg(jsonb_build_object(
                     'personalId', a.personal_id,
                     'nombre', coalesce(d.nombre, (select y.nombre_completo from public.personal y where y.id = a.personal_id)),
                     'cargo', d.cargo, 'servicio', d.servicio_nombre, 'origen', a.origen, 'presente', a.presente,
                     'hora', coalesce(a.entro_en, a.marcada_en))
                   order by a.presente desc, coalesce(a.entro_en, a.marcada_en))
                     from public.colegiada_asistencias a
                     left join app.colegiada_directorio(v_unidad) d on d.personal_id = a.personal_id
                    where a.unidad_id = v_unidad and a.ciclo_id = c.id), '[]'::jsonb);
end $$;

-- ── 8. Programación oficial ────────────────────────────────────────────────────
-- Lo vigente de la semana: confirmado (programada) y lo extemporáneo autorizado; un movimiento por
-- autorizar va en su lugar anterior; un «liberar» por autorizar sigue; un apartado por autorizar no.
create or replace function app.mesa_oficial(p_semana date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_ult public.mesa_impresiones;
  v_cambios integer;
  v_filas jsonb;
begin
  if p_semana is null or extract(isodow from p_semana) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  select * into v_ult from public.mesa_impresiones x
   where x.unidad_id = v_unidad and x.semana = p_semana order by x.impresa_en desc, x.registro_hasta desc limit 1;
  select count(*) into v_cambios from public.mesa_registro r
   where r.unidad_id = v_unidad and r.fecha between p_semana and p_semana + 6 and r.orden > coalesce(v_ult.registro_hasta, 0)
     and r.tipo in ('autorizado', 'no_autorizado', 'extemporaneo_moderador', 'movido', 'liberado', 'apartado',
                    'propuesto', 'turno_completo', 'cedio', 'duracion', 'no_listo_cambiada', 'cerrada');
  with vivas as (
    select p.*, s.propuesta, s.tipo as sol_tipo
      from public.programaciones_quirofano p
      left join public.colegiada_solicitudes_cambio s
        on s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente' and s.mesa
     where p.unidad_id = v_unidad and p.liberada_en is null and p.fecha between p_semana and p_semana + 6
       and p.estado = 'programada'
  ), lugar as (
    select v.*,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'sala_id')::uuid else v.sala_id end as o_sala,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'fecha')::date else v.fecha end as o_fecha,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'turno')::public.turno_quirurgico else v.turno end as o_turno,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'inicio')::timestamptz else v.inicio end as o_inicio,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'fin')::timestamptz else v.fin end as o_fin
      from vivas v
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'fecha', l.o_fecha, 'salaId', l.o_sala, 'sala', sa.nombre, 'salaOrden', sa.orden, 'turno', l.o_turno,
           'horario', app.mesa_hhmm(app.mesa_minuto_de(v_unidad, l.o_fecha, l.o_inicio)) || '–'
                      || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, l.o_fecha, l.o_fin) - 1),
           'inicio', l.o_inicio, 'servicio', h.abreviatura, 'servicioHospitalId', l.servicio_hospital_id,
           'paciente', j -> 'paciente' ->> 'nombre', 'nss', j -> 'paciente' ->> 'nss',
           'codigo', j ->> 'codigo', 'complemento', j ->> 'complemento', 'cirujano', j ->> 'cirujano',
           'duracionMin', (extract(epoch from l.o_fin - l.o_inicio) / 60)::integer,
           'porAutorizar', l.sol_tipo)
         order by l.o_fecha, sa.orden, sa.nombre, l.o_turno, l.o_inicio), '[]'::jsonb)
    into v_filas
    from lugar l
    join public.salas sa on sa.id = l.o_sala and sa.unidad_id = v_unidad
    join public.servicios_hospital h on h.id = l.servicio_hospital_id and h.unidad_id = v_unidad
    cross join lateral app.mesa_cirugia_json((select x from public.programaciones_quirofano x where x.id = l.id), true) j;
  return jsonb_build_object(
    'semana', p_semana,
    'hospital', (select u.nombre from public.unidades u where u.id = v_unidad),
    'ultimaImpresion', case when v_ult.id is not null then jsonb_build_object(
                         'id', v_ult.id, 'en', v_ult.impresa_en,
                         'por', (select y.nombre_completo from public.personal y where y.id = v_ult.impresa_por)) end,
    'cambiosDesde', v_cambios,
    'filas', v_filas);
end $$;

-- ── 9. Acta ────────────────────────────────────────────────────────────────────
create or replace function app.mesa_acta_datos(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  v_zona text := app.zona_horaria_unidad(v_unidad);
begin
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);
  return jsonb_build_object(
    'encabezado', jsonb_build_object(
      'hospital', (select u.nombre from public.unidades u where u.id = v_unidad),
      'numero', (select a.numero from public.colegiada_actas a where a.unidad_id = v_unidad and a.ciclo_id = c.id and a.tipo = 'acta'),
      'semana', c.semana, 'desde', lower(c.rango), 'hasta', upper(c.rango) - 1,
      'juntaEn', c.junta_en, 'cerradaEn', c.cerrada_en, 'zona', v_zona),
    'asistentes', coalesce((select jsonb_agg(jsonb_build_object(
                     'nombre', coalesce(d.nombre, y.nombre_completo), 'cargo', d.cargo, 'servicio', d.servicio_nombre,
                     'origen', a.origen) order by coalesce(d.nombre, y.nombre_completo))
                     from public.colegiada_asistencias a
                     join public.personal y on y.id = a.personal_id
                     left join app.colegiada_directorio(v_unidad) d on d.personal_id = a.personal_id
                    where a.unidad_id = v_unidad and a.ciclo_id = c.id and a.presente), '[]'::jsonb),
    'compromisosPasados', coalesce((select jsonb_agg(app.mesa_compromiso_json(k) order by k.para_fecha)
                                      from public.colegiada_compromisos k
                                     where k.unidad_id = v_unidad and k.revisado_en_ciclo_id = c.id
                                       and k.anulado_en is null), '[]'::jsonb),
    'cirugias', coalesce((select jsonb_agg(jsonb_build_object(
                   'servicioHospitalId', z.sh, 'servicio', z.abreviatura, 'conteo', z.n, 'lista', z.lista)
                   order by z.abreviatura)
                   from (select p.servicio_hospital_id as sh, h.abreviatura, count(*) as n,
                                jsonb_agg(jsonb_build_object(
                                  'fecha', p.fecha, 'sala', sa.nombre, 'turno', p.turno,
                                  'horario', app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.inicio)) || '–'
                                             || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1),
                                  'paciente', j -> 'paciente' ->> 'nombre', 'codigo', j ->> 'codigo',
                                  'complemento', j ->> 'complemento') order by p.fecha, sa.orden, p.inicio) as lista
                           from public.programaciones_quirofano p
                           join public.servicios_hospital h on h.id = p.servicio_hospital_id
                           join public.salas sa on sa.id = p.sala_id
                           cross join lateral app.mesa_cirugia_json(p, true) j
                          where p.unidad_id = v_unidad and p.liberada_en is null and p.espacio is not null
                            and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)
                          group by p.servicio_hospital_id, h.abreviatura) z), '[]'::jsonb),
    'semana', coalesce((select jsonb_agg(jsonb_build_object(
                 'fecha', p.fecha, 'salaId', p.sala_id, 'sala', sa.nombre, 'turno', p.turno, 'espacio', p.espacio,
                 'turnoCompleto', p.turno_completo, 'servicio', h.abreviatura)
                 order by p.fecha, sa.orden, p.turno, p.espacio)
                 from public.programaciones_quirofano p
                 join public.servicios_hospital h on h.id = p.servicio_hospital_id
                 join public.salas sa on sa.id = p.sala_id
                where p.unidad_id = v_unidad and p.liberada_en is null and p.espacio is not null
                  and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)), '[]'::jsonb),
    'cesiones', coalesce((select jsonb_agg(r.texto order by r.orden) from public.mesa_registro r
                           where r.unidad_id = v_unidad and r.ciclo_id = c.id and r.tipo = 'cedio'), '[]'::jsonb),
    'desacuerdos', coalesce((select jsonb_agg(r.texto order by r.orden) from public.mesa_registro r
                              where r.unidad_id = v_unidad and r.ciclo_id = c.id and r.tipo = 'desacuerdo'
                                and r.texto like 'Desacuerdo:%'), '[]'::jsonb),
    'compromisosNuevos', coalesce((select jsonb_agg(app.mesa_compromiso_json(k)
                                                    order by k.responsable_servicio_hospital_id, k.para_fecha)
                                     from public.colegiada_compromisos k
                                    where k.unidad_id = v_unidad and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'fuera', coalesce((select jsonb_agg(jsonb_build_object('servicioHospitalId', h.id, 'servicio', h.abreviatura,
                                                           'conteo', (select count(*) from public.colegiada_pendientes x
                                                                       where x.unidad_id = v_unidad and x.servicio_hospital_id = h.id
                                                                         and x.estado = 'pendiente'))
                                        order by h.orden)
                         from public.servicios_hospital h
                        where h.unidad_id = v_unidad and h.quitado_en is null and h.opera
                          and exists (select from public.colegiada_pendientes x
                                       where x.unidad_id = v_unidad and x.servicio_hospital_id = h.id
                                         and x.estado = 'pendiente')), '[]'::jsonb),
    'firmas', coalesce((select jsonb_agg(d.nombre order by d.nombre) from app.colegiada_directorio(v_unidad) d
                         where d.moderador), '[]'::jsonb));
end $$;

-- ── 10. Configuración ──────────────────────────────────────────────────────────
create or replace function app.mesa_horario_json(p_papel_inicio time, p_papel_fin time, p_primera time, p_fin time,
                                                  p_segundo time) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('papelInicio', to_char(p_papel_inicio, 'HH24:MI'), 'papelFin', to_char(p_papel_fin, 'HH24:MI'),
                            'primera', to_char(p_primera, 'HH24:MI'), 'fin', to_char(p_fin, 'HH24:MI'),
                            'segundo', to_char(p_segundo, 'HH24:MI'))
$$;
revoke all on function app.mesa_horario_json(time, time, time, time, time) from public, anon, authenticated, service_role;

-- → {puedeEditar, reglas {espaciosPorTurno, extraSiSobranMin, version}, servicios [ServicioMesa+version],
--    hospital [{jornada, turno, horario, deFabrica, version}], salas [{salaId, nombre, propio, horarios [...]}]}
create or replace function app.mesa_configuracion() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  q public.quirofano_unidad;
begin
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad;
  return jsonb_build_object(
    'puedeEditar', coalesce((s ->> 'moderador')::boolean, false) or app.puede_configurar_quirofano(),
    'reglas', jsonb_build_object('espaciosPorTurno', coalesce(q.espacios_por_turno, 2),
                                 'extraSiSobranMin', coalesce(q.extra_si_sobran_min, 180), 'version', q.version),
    'servicios', app.mesa_servicios_json(v_unidad),
    'hospital', (select jsonb_agg(jsonb_build_object(
                   'jornada', j.j, 'turno', f.turno,
                   'horario', coalesce((select app.mesa_horario_json(x.papel_inicio, x.papel_fin, x.primera, x.fin_aprovechable, x.segundo_no_antes) from public.mesa_horarios x
                                         where x.unidad_id = v_unidad and x.sala_id is null and x.anulado_en is null
                                           and x.jornada = j.j and x.turno = f.turno), app.mesa_horario_json(f.papel_inicio, f.papel_fin, f.primera, f.fin_aprovechable, f.segundo_no_antes)),
                   'deFabrica', not exists (select from public.mesa_horarios x
                                             where x.unidad_id = v_unidad and x.sala_id is null and x.anulado_en is null
                                               and x.jornada = j.j and x.turno = f.turno),
                   'version', (select x.version from public.mesa_horarios x
                                where x.unidad_id = v_unidad and x.sala_id is null and x.anulado_en is null
                                  and x.jornada = j.j and x.turno = f.turno))
                   order by j.j, f.turno)
                   from unnest(enum_range(null::public.jornada_quirofano)) j (j)
                   cross join app.mesa_horarios_de_fabrica() f),
    'salas', coalesce((select jsonb_agg(jsonb_build_object(
                'salaId', sa.id, 'nombre', sa.nombre,
                'propio', exists (select from public.mesa_horarios x where x.unidad_id = v_unidad and x.sala_id = sa.id
                                                                       and x.anulado_en is null),
                'horarios', coalesce((select jsonb_agg(jsonb_build_object('jornada', x.jornada, 'turno', x.turno,
                                                                          'horario', app.mesa_horario_json(x.papel_inicio, x.papel_fin, x.primera, x.fin_aprovechable, x.segundo_no_antes),
                                                                          'version', x.version)
                                                       order by x.jornada, x.turno)
                                        from public.mesa_horarios x
                                       where x.unidad_id = v_unidad and x.sala_id = sa.id and x.anulado_en is null), '[]'::jsonb))
                order by sa.orden, sa.nombre)
                from public.salas sa where sa.unidad_id = v_unidad and sa.quitada_en is null), '[]'::jsonb));
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.mesa_semana(date)', 'app.mesa_mes(date)', 'app.mesa_cola(uuid)', 'app.mesa_bandeja()',
                           'app.mesa_compromisos(uuid)', 'app.mesa_presentes(uuid)', 'app.mesa_oficial(date)',
                           'app.mesa_acta_datos(uuid)', 'app.mesa_configuracion()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
