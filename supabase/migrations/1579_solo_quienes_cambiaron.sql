-- «Mi servicio» lee solo a quien cambió (pedido 175). Aquí, la base; la pantalla la usa después.
--
-- Cuando otra persona guarda, la pantalla vuelve a leer la cola «Por programar» completa, que juzga el protocolo de cada paciente.
-- app.ms_renglones devuelve solo los renglones de quienes cambiaron y los días de la semana donde salen. Lo demás sigue como se ve.
--
--  · Las funciones de la cola aceptan «solo a estos»; sin lista, todos. Un solo cuerpo para la lectura completa y la corta.
--  · app.ms_cola trae además las horas del reloj y la suspensión: la pantalla volvía a leer las dos colas solo por eso.
--  · No cambia quién ve qué: la unidad y el servicio salen de la sesión, y un id ajeno no devuelve nada suyo.

-- ── La cola de Piso ──────────────────────────────────────────────────────────────
create function app.cola_piso_de(p_solo uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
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
              and (p_solo is null or x.id = any (p_solo))
              and (x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')
                   or app.programar_directo_vigente(x) is not null)  -- 1510
              and not exists (select from public.cirugias c2 where c2.estancia_id = x.id and c2.servicio_id = v_servicio
                                                               and c2.estado = 'programada')
              and not exists (select from public.cirugia_suspensiones s2
                               join public.cirugias c3 on c3.id = s2.cirugia_id and c3.servicio_id = v_servicio
                              where s2.servicio_id = v_servicio and c3.estancia_id = x.id and s2.tipo = 'suspendida'
                                and s2.resuelta_en is null and s2.anulada_en is null and c3.estado = 'suspendida')
            order by x.ingreso_en, x.id loop
    j := app.juicio_para_programar(e);
    v_det := null;
    if (j ->> 'listo')::boolean then
      m := app.material_de_estancia(e);
      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean and not j ? 'directo' then
        v_det := jsonb_build_object('titulo', 'Falta elegir el material',
                                    'detalle', 'Elige el material en su ficha para poder programarlo.',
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
      'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9),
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
                       else (j -> 'directo') || '{"motivo": null}' end,
      'cirugias_previas', app.cirugias_previas(e),
      'detenido', v_det,
      'labs_alterados', case when j ? 'labs_alterados' then
                          coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'labs_alterados' -> 'valores') x), '[]'::jsonb)
                        end,
      'posicion', (select o.posicion from public.cola_orden o
                    where o.servicio_id = v_servicio and o.estancia_id = e.id and o.anulado_en is null));
    m := null;
  end loop;
  return out;
end $$;

create or replace function app.cola_piso() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.cola_piso_de(null)
$$;

-- ── Las suspendidas por reprogramar ──────────────────────────────────────────────
drop function app.suspendidas_de(uuid, uuid);
create function app.suspendidas_de(p_unidad uuid, p_servicio uuid, p_solo uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := app.zona_horaria_unidad(p_unidad);
  v_sh uuid := (select h.id from public.servicios_hospital h
                 where h.unidad_id = p_unidad and h.servicio_argus_id = p_servicio and h.quitado_en is null);
  r record;
  e public.estancias;
  j jsonb;
  m public.solicitudes_material;
  v_motivo text;
  out jsonb := '[]'::jsonb;
begin
  for r in
    select s.id as suspension_id, s.causa, s.grupo, s.detalle, s.que_falta, s.registrada_en,
           (select x.nombre_completo from public.personal x where x.id = s.registrada_por) as por,
           c.*, pq.sala_id as antes_sala, pq.inicio as antes_inicio, pq.duracion_min as antes_duracion,
           pa.nombre_completo as paciente_nombre, pa.nss as paciente_nss, pa.agregado as paciente_agregado,
           pa.tipo_sangre as paciente_tipo_sangre
      from public.cirugia_suspensiones s
      join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = p_servicio
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano pq on pq.id = s.programacion_id and pq.servicio_id = p_servicio
     where s.servicio_id = p_servicio and s.unidad_id = p_unidad and s.tipo = 'suspendida'
       and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'
       and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is null  -- 1424
       and (p_solo is null or c.id = any (p_solo))
     order by s.registrada_en, s.id
  loop
    e := null;
    j := null;
    v_motivo := null;
    if r.estancia_id is not null then
      select * into e from public.estancias x
       where x.id = r.estancia_id and x.servicio_id = p_servicio;
      if e.egreso_en is not null or e.invalidada_en is not null then
        v_motivo := 'Ya salió del censo';
      else
        j := app.juicio_para_programar(e);  -- 1510
        if not (j ->> 'listo')::boolean then
          v_motivo := coalesce('Todavía no está listo para programar: '
                               || (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                               'Todavía no está listo para programar');
        end if;
      end if;
    end if;
    select * into m from public.solicitudes_material x
     where x.servicio_id = p_servicio and x.cirugia_id = r.id and x.anulada_en is null;
    out := out || jsonb_build_object(
      'cirugia_id', r.id, 'suspension_id', r.suspension_id, 'version', r.version,
      'origen', case when r.estancia_id is not null then 'piso' else 'externa' end,
      'estancia_id', r.estancia_id, 'directo', j -> 'directo',
      'paciente', r.paciente_nombre, 'nss', r.paciente_nss, 'agregado', r.paciente_agregado,
      'edad', app.quirofano_edad(r.paciente_id, app.hoy_de_la_unidad(p_unidad), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
      'diagnostico', coalesce(app.diagnostico_de_cirugia(r.diagnostico_texto, r.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(r.diagnostico_cie10, ''),
      'procedimiento', coalesce(app.quirofano_nombre_cie9(r.procedimiento_planeado_texto, r.procedimiento_planeado_cie9), ''),
      'procedimiento_cie9', coalesce(r.procedimiento_planeado_cie9, ''),
      'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = r.cirujano_id), ''),
      'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado) end,
      'sangre', case when r.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', r.sangre_paquetes, 'tipo', r.sangre_tipo) end,
      'tipo_sangre', r.paciente_tipo_sangre,
      'duracion_min', r.antes_duracion,
      'colegiada', r.antes_sala is not null and app.sala_propia_de(p_unidad, r.antes_sala) is distinct from v_sh,
      'suspension', jsonb_build_object(
        'fecha', app.fecha_local(r.registrada_en, v_zona),
        'lugar', case when r.antes_inicio is not null then
                   coalesce((select x.nombre from public.salas x where x.id = r.antes_sala), '') || ' · '
                   || app.fecha_dia_mes(app.fecha_local(r.antes_inicio, v_zona)) || ' · '
                   || to_char(r.antes_inicio at time zone v_zona, 'HH24:MI') else '' end,
        'grupo', r.grupo, 'causa', r.causa, 'causa_texto', app.causa_con_grupo(r.causa),
        'inherente', app.causa_inherente(r.causa),
        'detalle', r.detalle, 'que_falta', r.que_falta, 'por', r.por,
        'reprogramable', v_motivo is null, 'motivo', v_motivo));
  end loop;
  return out;
end $$;

-- ── La cola «Por programar» de Mi servicio ───────────────────────────────────────
-- «ordenExterna»: todas las de consulta externa, en su orden, aunque se pida solo a unos.
create function app.ms_cola_de(p_solo uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  x jsonb;
  e public.estancias;
  j jsonb;
  m jsonb;
  v_ref jsonb;
  v_piso jsonb := '[]'::jsonb;
  v_externa jsonb := '[]'::jsonb;
  v_susp jsonb := '[]'::jsonb;
  v_orden jsonb := '[]'::jsonb;
  r record;
begin
  -- Piso (0980): por paciente.
  for x in select y from jsonb_array_elements(app.cola_piso_de(p_solo)) with ordinality z (y, o) order by o loop
    select * into e from public.estancias y where y.id = (x ->> 'estancia_id')::uuid and y.unidad_id = v_unidad;
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    m := app.material_de_estancia(e);
    v_piso := v_piso || jsonb_build_object(
      'ref', jsonb_build_object('tipo', 'estancia', 'id', e.id), 'version', (x ->> 'version')::integer, 'cola', 'piso',
      'paciente', app.mesa_paciente_json(x ->> 'paciente', (x ->> 'edad')::integer, x ->> 'nss', true),
      'cama', x -> 'cama', 'diasEstancia', x -> 'dias_estancia',
      'codigo', nullif(x ->> 'procedimiento_cie9', ''), 'complemento', coalesce(x ->> 'procedimiento', ''),
      'duracionMin', (select d.duracion_min from public.mesa_cirugia_datos d
                       where d.unidad_id = v_unidad and d.ref_tipo = 'estancia' and d.ref_id = e.id),
      'duracionSugeridaMin', app.ms_duracion_sugerida(v_unidad, 'estancia', e.id),
      'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, 'estancia', e.id)),
      'detenido', case when x -> 'detenido' is not null and x -> 'detenido' <> 'null'::jsonb
                       then jsonb_build_object('titulo', x -> 'detenido' ->> 'titulo', 'detalle', x -> 'detenido' ->> 'detalle') end,
      'sinProtocolo', case when x -> 'sin_protocolo' is not null and x -> 'sin_protocolo' <> 'null'::jsonb
                           then jsonb_build_object('motivo', x -> 'sin_protocolo' ->> 'motivo', 'quien', x -> 'sin_protocolo' ->> 'quien',
                                                   'falta', coalesce(x -> 'sin_protocolo' -> 'falta', '[]'::jsonb)) end,
      'labsAlterados', j ? 'labs_alterados',
      'material', case when x -> 'sin_protocolo' -> 'motivo' = 'null' and not (m ->> 'requiere')::boolean and not (m ->> 'contestado')::boolean
                       then 'sin_contestar'  -- 1510
                       else app.ms_material((m ->> 'requiere')::boolean, (m ->> 'solicitado')::boolean, m ->> 'estado') end,
      'sinCodigo', coalesce(x ->> 'procedimiento_cie9', '') = '' or coalesce(x ->> 'diagnostico_cie10', '') = '',
      'incapacidad', null, 'esperaDias', null, 'posicion', x -> 'posicion',
      'subidaEn', case when x -> 'sin_protocolo' -> 'motivo' = 'null' then x -> 'sin_protocolo' -> 'cuando'  -- 1510
                       else to_jsonb(app.ms_subida('estancia', e.id)) end,
      'cirugiasPrevias', x -> 'cirugias_previas', 'urgente', false, 'relojHoras', x -> 'reloj' -> 'horas',
      'ficha', jsonb_build_object('agregado', x -> 'agregado', 'cie10', nullif(x ->> 'diagnostico_cie10', ''),
                                  'diagnostico', coalesce(x ->> 'diagnostico', ''), 'puntos', app.ms_puntos_piso(e.id))
               || app.ms_sangre_de(e.id, (x ->> 'cirugia_id')::uuid));
  end loop;
  -- Consulta externa (0904): las cirugías en cola, en su orden.
  for r in select y.* from app.cola_externa() y loop
    v_orden := v_orden || to_jsonb(r.id);
    continue when p_solo is not null and not r.id = any (p_solo);
    v_externa := v_externa || jsonb_build_object(
      'ref', jsonb_build_object('tipo', 'cirugia', 'id', r.id), 'version', r.version, 'cola', 'externa',
      'paciente', app.mesa_paciente_json(r.paciente, r.edad, r.nss, true),
      'cama', null, 'diasEstancia', null,
      'codigo', r.procedimiento_cie9, 'complemento', coalesce(r.procedimiento, ''),
      'duracionMin', (select d.duracion_min from public.mesa_cirugia_datos d
                       where d.unidad_id = v_unidad and d.ref_tipo = 'cirugia' and d.ref_id = r.id),
      'duracionSugeridaMin', app.ms_duracion_sugerida(v_unidad, 'cirugia', r.id),
      'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, 'cirugia', r.id)),
      'detenido', null, 'sinProtocolo', null, 'labsAlterados', false,
      'material', app.ms_material(r.requiere_material, r.material_estado is not null, r.material_estado::text),
      'sinCodigo', r.procedimiento_cie9 is null,
      'incapacidad', r.incapacidad_tipo, 'esperaDias', r.espera_dias_habiles, 'posicion', r.posicion,
      'ficha', jsonb_build_object('agregado', r.agregado, 'cie10', r.diagnostico_cie10, 'diagnostico', r.diagnostico,
                                  'puntos', app.ms_puntos_externa(r.id), 'sangre', r.sangre_paquetes),
      'subidaEn', app.ms_subida('cirugia', r.id), 'urgente', coalesce(r.prioritaria, false),
      'prioritaria', exists (select from public.solicitudes_externa se
                              where se.id = r.solicitud_id and se.unidad_id = v_unidad and se.prioritaria_en is not null));
  end loop;
  -- Suspendidas por reprogramar (0941).
  for x in select y from jsonb_array_elements(app.suspendidas_de(v_unidad, (s ->> 'servicio')::uuid, p_solo)) with ordinality z (y, o) order by o loop
    v_ref := jsonb_build_object('tipo', 'cirugia', 'id', x ->> 'cirugia_id');
    v_susp := v_susp || jsonb_build_object(
      'ref', v_ref, 'version', (x ->> 'version')::integer, 'cola', 'suspendidas',
      'paciente', app.mesa_paciente_json(x ->> 'paciente', (x ->> 'edad')::integer, x ->> 'nss', true),
      'cama', x -> 'cama', 'diasEstancia', x -> 'dias_estancia',
      'codigo', nullif(x ->> 'procedimiento_cie9', ''), 'complemento', coalesce(x ->> 'procedimiento', ''),
      'duracionMin', x -> 'duracion_min',
      'duracionSugeridaMin', coalesce((x ->> 'duracion_min')::integer,
                                      app.ms_duracion_sugerida(v_unidad, 'cirugia', (x ->> 'cirugia_id')::uuid)),
      'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, 'cirugia', (x ->> 'cirugia_id')::uuid)),
      'detenido', case when not coalesce((x -> 'suspension' ->> 'reprogramable')::boolean, true)
                       then jsonb_build_object('titulo', 'Detenido', 'detalle', x -> 'suspension' ->> 'motivo') end,
      'sinProtocolo', case when jsonb_typeof(x -> 'directo') = 'object'
                           then jsonb_build_object('motivo', null, 'quien', x -> 'directo' -> 'quien', 'falta', x -> 'directo' -> 'falta') end,
      'estanciaId', x -> 'estancia_id', 'labsAlterados', false,
      'material', case when x -> 'material' is null or x -> 'material' = 'null'::jsonb then 'no_requiere'
                       when x -> 'material' ->> 'estado' = 'confirmado' then 'confirmado' else 'pedido' end,
      'sinCodigo', coalesce(x ->> 'procedimiento_cie9', '') = '' or coalesce(x ->> 'diagnostico_cie10', '') = '',
      'incapacidad', null, 'esperaDias', null, 'posicion', null,
      'subidaEn', app.ms_subida('cirugia', (x ->> 'cirugia_id')::uuid), 'urgente', false,
      'suspension', jsonb_build_object('fecha', x -> 'suspension' ->> 'fecha', 'causa', coalesce(x -> 'suspension' ->> 'causa_texto', ''),
                                       'falta', nullif(btrim(x -> 'suspension' ->> 'que_falta', E' \t\r\n'), '')),
      'ficha', jsonb_build_object('agregado', x -> 'agregado', 'cie10', nullif(x ->> 'diagnostico_cie10', ''),
                                  'diagnostico', coalesce(x ->> 'diagnostico', ''),
                                  'puntos', case when x ->> 'estancia_id' is not null then app.ms_puntos_piso((x ->> 'estancia_id')::uuid)
                                                 else app.ms_puntos_externa((x ->> 'cirugia_id')::uuid) end)
               || app.ms_sangre_de((x ->> 'estancia_id')::uuid, (x ->> 'cirugia_id')::uuid));
  end loop;
  return jsonb_build_object('piso', v_piso, 'externa', v_externa, 'suspendidas', v_susp, 'ordenExterna', v_orden);
end $$;

create or replace function app.ms_cola() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.ms_cola_de(null) - 'ordenExterna'
$$;

-- ── Solo quienes cambiaron ───────────────────────────────────────────────────────
-- p_ids: internamientos o cirugías. p_lunes: la semana que se ve. p_dias: los días donde estaban.
--  · ids: lo que se volvió a leer. Un id arrastra todos los internamientos y las cirugías de su paciente en el servicio.
--  · cola: sus renglones, como en app.ms_cola. Quien está en «ids» y no viene aquí ya salió de la cola.
--  · orden: todas las de consulta externa y todas las suspendidas, en su orden. relojes: las horas de todos los de Piso que lo llevan.
--  · semana: del primero al último de los días donde salen, como en app.ms_semana; null si no salen en ella.
--  · cursor: hasta dónde llega lo leído. Lo que se lea después trae al menos eso.
create function app.ms_renglones(p_ids uuid[], p_lunes date, p_dias date[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_pacientes uuid[];
  v_ids uuid[];
  v_cola jsonb;
  v_desde date;
  v_hasta date;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 50 or array_position(p_ids, null) is not null or coalesce(cardinality(p_dias), 0) > 50 then
    raise exception 'Lista no válida' using errcode = '22023';
  end if;
  v_pacientes := array(select e.paciente_id from public.estancias e where e.id = any (p_ids) and e.servicio_id = v_servicio and e.unidad_id = v_unidad
                       union select c.paciente_id from public.cirugias c where c.id = any (p_ids) and c.servicio_id = v_servicio and c.unidad_id = v_unidad);
  v_ids := array(select unnest(p_ids)
                 union select e.id from public.estancias e where e.paciente_id = any (v_pacientes) and e.servicio_id = v_servicio and e.unidad_id = v_unidad
                 union select c.id from public.cirugias c where c.paciente_id = any (v_pacientes) and c.servicio_id = v_servicio and c.unidad_id = v_unidad);
  v_cola := app.ms_cola_de(v_ids);
  -- Lo que aparta otro servicio solo sale si está en una sala de este.
  select min(d), max(d) into v_desde, v_hasta
    from (select unnest(p_dias)
          union select p.fecha from public.programaciones_quirofano p
                 where p.unidad_id = v_unidad and p.fecha between p_lunes and p_lunes + 6 and (p.cirugia_id = any (v_ids) or p.cirugia_otro_id = any (v_ids))
                   and (p.servicio_id = v_servicio or app.sala_propia_de(v_unidad, p.sala_id) = v_sh)) x (d)
   where d between p_lunes and p_lunes + 6;
  return jsonb_build_object(
    'cursor', app.huella_de_quirofano(p_lunes, p_lunes + 6), 'hoy', app.hoy_de_la_unidad(v_unidad), 'ids', to_jsonb(v_ids),
    'cola', v_cola - 'ordenExterna',
    'orden', jsonb_build_object('externa', v_cola -> 'ordenExterna',
      -- Las mismas condiciones y el mismo orden que app.suspendidas_de, sin juzgar a nadie.
      'suspendidas', (select coalesce(jsonb_agg(c.id order by x.registrada_en, x.id), '[]')
                        from public.cirugia_suspensiones x join public.cirugias c on c.id = x.cirugia_id and c.servicio_id = v_servicio
                       where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'suspendida' and x.resuelta_en is null and x.anulada_en is null
                         and c.estado = 'suspendida' and coalesce(x.egreso_estancia_id, x.salida_estancia_id) is null)),
    'relojes', (select coalesce(jsonb_object_agg(e.id, round((extract(epoch from now() - e.ingreso_en) / 3600)::numeric, 1)), '{}')
                  from public.estancias e
                 where e.servicio_id = v_servicio and e.unidad_id = v_unidad and e.egreso_en is null and e.invalidada_en is null
                   and (app.meta_tiempo_para(v_servicio, e.diagnostico_cie10)).id is not null),
    'semana', case when v_desde is not null then app.ms_dias(s, v_desde, v_hasta) end);
end $$;

revoke all on function app.cola_piso_de(uuid[]), app.suspendidas_de(uuid, uuid, uuid[]), app.ms_cola_de(uuid[]), app.ms_renglones(uuid[], date, date[])
  from public, anon, authenticated, service_role;
grant execute on function app.ms_renglones(uuid[], date, date[]) to authenticated;

-- ── La bitácora de la mesa ───────────────────────────────────────────────────────
-- Programar o mover escribe su renglón en la bitácora, que avisaba como «junta», sin decir de cuál cirugía: todo lo de Quirófano se leía
-- completo. El renglón de una cirugía avisa ahora como ella; los demás, como la junta. Quien oye a la junta oye también a las cirugías.
create function app.anotar_bitacora_de_la_mesa() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct p.unidad_id, p.servicio_id, 'hospital', 'cirugia', coalesce(p.cirugia_id, p.cirugia_otro_id, p.servicio_id)
    from filas f join public.programaciones_quirofano p on p.unidad_id = f.unidad_id and p.id in (f.programacion_id, f.otra_programacion_id)
  union all
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'junta', f.servicio_id from filas f where f.programacion_id is null
  on conflict do nothing;
  return null;
end $$;
revoke all on function app.anotar_bitacora_de_la_mesa() from public, anon, authenticated, service_role;

drop trigger anotar_nuevas on public.mesa_registro;
drop trigger anotar_cambiadas on public.mesa_registro;
drop trigger anotar_borradas on public.mesa_registro;
create trigger anotar_nuevas after insert on public.mesa_registro referencing new table as filas for each statement execute function app.anotar_bitacora_de_la_mesa();
create trigger anotar_cambiadas after update on public.mesa_registro referencing new table as filas for each statement execute function app.anotar_bitacora_de_la_mesa();
create trigger anotar_borradas after delete on public.mesa_registro referencing old table as filas for each statement execute function app.anotar_bitacora_de_la_mesa();
