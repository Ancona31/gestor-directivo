-- Ronda 2 del censo (docs/decisiones/2026-11-29-ronda-nocturna.md): lecturas.
--
--  · Semáforo: el "no apto" lleva su motivo (el comentario de la valoración), y ya no hay
--    "impedimentos" (TCE, derrame pleural): eran ejemplos de motivo de GRAVEDAD; se marca grave
--    con su motivo y un grave ya es rojo (decisión del dueño). censo_fila.impedimentos queda vacío.
--  · app.avisos_programacion(estancia): Hb < 10 y los comentarios de VPO/VPA para la programación.
--  · app.censo_fila: tratante temporal, quién ingresó y hasta cuándo se puede anular, cama
--    censable, avisos para la programación, y por pendiente quién lo creó, si es del jefe y si es
--    nuevo.
--  · app.censo_del_dia: sin registros inválidos en los contadores ni en egresos del día; camas
--    libres del catálogo; ocupación nueva (en espera de cama ocupa cama, sobreocupación).
--  · app.hoy_en_el_piso: "Sin actualizar hoy" incluye a los en evolución (desde antes de la
--    guardia) sin actualización del día; nuevos y del jefe por grupo y en total; sin registros
--    inválidos.
--  · app.datos_para_ingreso: camas libres del catálogo y modo del tratante; sin registros
--    inválidos. app.paciente_por_nss: un registro inválido no es "previo".
-- Mismas reglas que antes (invoker con RLS, o definer con app.exigir_captura en las de 0071).

create or replace function app.semaforo_prequirurgico(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  labs jsonb := app.censo_labs_vigentes(e.id);
  motivos jsonb := '[]'::jsonb;
  hay_rojo boolean := false;
  v numeric;
  tsh numeric;
  abiertos text[];
  r text;
  vv jsonb;
  m record;
begin
  -- Rojo: no operable
  if e.grave then
    motivos := motivos || jsonb_build_object('clave', 'grave', 'nivel', 'rojo', 'texto',
      'Grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), ''));
  end if;
  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;
  tsh := (labs #>> '{tsh,valor}')::numeric;
  if tsh > (cfg ->> 'tsh_critica')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_critica', 'nivel', 'rojo',
      'texto', format('TSH mayor de %s: probable hipotiroidismo sin control', cfg ->> 'tsh_critica'));
  end if;
  for m in select * from (values ('vpo', 'VPO'), ('vpa', 'VPA')) x (tipo, etiqueta) loop
    vv := app.censo_valoracion_vigente(e.id, m.tipo::public.tipo_valoracion);
    r := vv ->> 'resultado';
    if r = 'no_apto' then
      motivos := motivos || jsonb_build_object('clave', m.tipo || '_no_apto', 'nivel', 'rojo',
        'texto', m.etiqueta || ': no apto' || coalesce(' · ' || nullif(trim(vv ->> 'nota'), ''), ''));
    end if;
  end loop;
  hay_rojo := jsonb_array_length(motivos) > 0;

  -- Amarillo: le falta algo o algo está fuera de rango. (Los "impedimentos" TCE y derrame pleural
  -- ya no existen: eran ejemplos de motivo de gravedad; un paciente grave ya es rojo.)
  v := (labs #>> '{hb,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_hb', 'nivel', 'amarillo', 'texto', 'Falta hemoglobina');
  elsif v < (cfg ->> 'hb_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'hb_baja', 'nivel', 'amarillo',
      'texto', format('Hb menor de %s g/dL', cfg ->> 'hb_baja'));
  end if;
  v := (labs #>> '{tp,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_tp', 'nivel', 'amarillo', 'texto', 'Falta tiempo de protrombina');
  elsif v > (cfg ->> 'tp_prolongado_seg')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tp_prolongado', 'nivel', 'amarillo',
      'texto', format('TP mayor de %s s', cfg ->> 'tp_prolongado_seg'));
  end if;
  v := (labs #>> '{plaquetas,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_plaquetas', 'nivel', 'amarillo', 'texto', 'Faltan plaquetas');
  elsif v < (cfg ->> 'plaquetas_bajas')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'plaquetas_bajas', 'nivel', 'amarillo',
      'texto', format('Plaquetas menores de %s', to_char((cfg ->> 'plaquetas_bajas')::numeric, 'FM999,999,999')));
  end if;
  if 'diabetes' = any (e.comorbilidades) and labs -> 'glucosa' = 'null'::jsonb then
    motivos := motivos || jsonb_build_object('clave', 'falta_glucosa', 'nivel', 'amarillo', 'texto', 'Falta glucosa (diabético)');
  end if;
  if tsh is null then
    if 'tiroides' = any (e.comorbilidades) then
      motivos := motivos || jsonb_build_object('clave', 'falta_tsh', 'nivel', 'amarillo', 'texto', 'Falta TSH');
    end if;
  elsif tsh <= (cfg ->> 'tsh_critica')::numeric and tsh > (cfg ->> 'tsh_alta')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_elevada', 'nivel', 'amarillo',
      'texto', format('TSH elevada (mayor de %s)', cfg ->> 'tsh_alta'));
  elsif tsh < (cfg ->> 'tsh_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_baja', 'nivel', 'amarillo',
      'texto', format('TSH baja (menor de %s)', cfg ->> 'tsh_baja'));
  end if;
  abiertos := array(select distinct p.tipo::text from public.pendientes p
                     where p.estancia_id = e.id and p.estado = 'abierto'
                       and p.tipo in ('ecg', 'rx_torax', 'vpo', 'vpa'));
  if 'ecg' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_ecg', 'nivel', 'amarillo', 'texto', 'Falta electrocardiograma');
  end if;
  if 'rx_torax' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_torax', 'nivel', 'amarillo', 'texto', 'Falta tele de tórax');
  end if;
  if 'vpo' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpo', 'nivel', 'amarillo',
      'texto', 'Falta valoración preoperatoria (VPO)');
  end if;
  if 'vpa' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpa', 'nivel', 'amarillo',
      'texto', 'Falta valoración preanestésica (VPA)');
  end if;

  return jsonb_build_object(
    'color', case when hay_rojo then 'rojo' when jsonb_array_length(motivos) > 0 then 'amarillo' else 'verde' end,
    'motivos', motivos);
end $$;

-- ── Avisos para la programación (igual que avisosProgramacion en TS) ───────────
-- Nunca bloquean. Hb < 10; y por cada valoración vigente con comentario o condición:
--   apto con comentario       → "VPO: <recomendación>"
--   condicionada              → "VPO apto con recomendación: <comentario o riesgo>"
--   no apto                   → "VPO no apto: <motivo>" (o solo "VPO no apto")
-- En la interfaz, "condicionada" se llama "Apto con recomendación" (el enum no cambia).
create or replace function app.avisos_programacion(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  hb numeric := (app.censo_labs_vigentes(e.id) #>> '{hb,valor}')::numeric;
  avisos jsonb := '[]'::jsonb;
  v jsonb;
  t text;
  c text;
begin
  if hb is not null and hb < (cfg ->> 'hb_baja')::numeric then
    avisos := avisos || to_jsonb(format(
      'La última hemoglobina registrada es menor de %s. Actualice el dato; riesgo alto de suspensión.', cfg ->> 'hb_baja'));
  end if;
  foreach t in array array['vpo', 'vpa'] loop
    v := app.censo_valoracion_vigente(e.id, t::public.tipo_valoracion);
    c := nullif(trim(v ->> 'nota'), '');
    if v ->> 'resultado' = 'condicionada' then
      c := coalesce(c, nullif(trim(v ->> 'riesgo'), ''));
      avisos := avisos || to_jsonb(upper(t) || ' apto con recomendación' || coalesce(': ' || c, ''));
    elsif v ->> 'resultado' = 'no_apto' then
      avisos := avisos || to_jsonb(upper(t) || ' no apto' || coalesce(': ' || c, ''));
    elsif v ->> 'resultado' = 'apto' and c is not null then
      avisos := avisos || to_jsonb(upper(t) || ': ' || c);
    end if;
  end loop;
  return avisos;
end $$;

create or replace function app.censo_fila(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', (
      select jsonb_build_object(
        'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
        'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
        'edad', case when pa.fecha_nacimiento is not null
                     then extract(year from age(app.fecha_merida(now()), pa.fecha_nacimiento))::integer
                     else e.edad_al_ingreso + (extract(year from app.fecha_merida(now()))
                                               - extract(year from app.fecha_merida(e.ingreso_en)))::integer end,
        'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
        'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional)
        from public.pacientes pa where pa.id = e.paciente_id),
    'cama', e.cama,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia(e),
    'dias_esperados', app.dias_estancia_esperados(e.servicio_id, e.diagnostico_cie10),
    'diagnostico', jsonb_build_object(
      'cie10', e.diagnostico_cie10,
      'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10),
      'texto', e.diagnostico_texto, 'lado', e.lado),
    'comorbilidades', to_jsonb(e.comorbilidades),
    'comorbilidad_otra', e.comorbilidad_otra,
    'estudios_imagen', to_jsonb(e.estudios_imagen),
    'anticoagulante', e.anticoagulante,
    'anticoagulante_detalle', e.anticoagulante_detalle,
    'grave', e.grave, 'grave_motivo', e.grave_motivo, 'grave_desde', e.grave_desde,
    -- Obsoleto (ronda 2): siempre vacío; se conserva la llave para no romper a quien la lea.
    'impedimentos', '[]'::jsonb,
    'requiere_protocolo', e.requiere_protocolo,
    'manejo_inicial', e.manejo_inicial,
    'tratamiento_requerido', e.tratamiento_requerido,
    'estado', e.estado, 'estado_desde', e.estado_desde, 'estado_motivo', e.estado_motivo,
    'estado_manual', e.estado_manual, 'prealta_hasta', e.prealta_hasta,
    'medico_tratante', case when e.medico_tratante_id is not null then
      jsonb_build_object('id', e.medico_tratante_id,
                         'nombre', (select m.nombre_completo from public.personal m where m.id = e.medico_tratante_id),
                         'temporal', e.tratante_temporal) end,
    'ingreso', jsonb_build_object(
      'por', case when e.ingresado_por is not null then
        jsonb_build_object('id', e.ingresado_por,
                           'nombre', (select m.nombre_completo from public.personal m where m.id = e.ingresado_por)) end,
      'anulable_hasta', e.creado_en
                        + make_interval(mins => coalesce((app.config_censo(e.servicio_id) ->> 'anular_ingreso_min')::integer, 15))),
    'cama_censable', app.cama_censable(e.servicio_id, e.cama),
    'avisos_programacion', app.avisos_programacion(e),
    'suplencia', case when e.suplente_cirujano_id is not null then
      jsonb_build_object(
        'cirujano_id', e.suplente_cirujano_id,
        'cirujano', (select m.nombre_completo from public.personal m where m.id = e.suplente_cirujano_id),
        'titular_id', e.suplente_de_id,
        'titular', (select m.nombre_completo from public.personal m where m.id = e.suplente_de_id)) end,
    'reingreso', case when e.reingreso_de_id is not null then
      jsonb_build_object('de_id', e.reingreso_de_id, 'dias', e.reingreso_dias) end,
    'envio_tercer_nivel', case when e.envio_tercer_nivel then
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio) end,
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, app.config_censo(e.servicio_id) -> 'ambulancia_cie10'),
    'horas_alta_demorada', (
      select round((extract(epoch from sum(coalesce(h.hasta, now()) - h.desde)) / 3600)::numeric, 1)
        from public.estancia_estados h where h.estancia_id = e.id and h.estado = 'alta_demorada'),
    'labs', app.censo_labs_vigentes(e.id),
    'hb_posquirurgica', (
      select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'cirugia_id', l.cirugia_id)
        from public.laboratorios l
       where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null and l.contexto = 'posquirurgico'
       order by l.tomado_en desc, l.secuencia desc limit 1),
    'valoraciones', jsonb_build_object('vpo', app.censo_valoracion_vigente(e.id, 'vpo'),
                                       'vpa', app.censo_valoracion_vigente(e.id, 'vpa')),
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo),
                                          'descripcion', x.descripcion, 'origen', x.origen, 'datos', x.datos,
                                          'creado_en', x.creado_en, 'anterior_id', x.anterior_id,
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', x.origen = 'manual' and x.visto_en is null)
                       order by x.creado_en, x.id)
        from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto'), '[]'::jsonb),
    'a_cargo_otro_servicio', (
      select jsonb_build_object(
               'pendiente_id', x.id, 'motivo', x.descripcion, 'servicio', x.datos ->> 'servicio',
               'desde', x.creado_en,
               'ultima_actualizacion', (
                 select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                           'fecha_bitacora', a.fecha_bitacora)
                   from public.pendiente_actualizaciones a where a.estancia_id = e.id
                  order by a.secuencia desc limit 1),
               'actualizado_hoy', exists (
                 select from public.pendiente_actualizaciones a
                  where a.estancia_id = e.id and a.fecha_bitacora = app.fecha_merida(app.guardia_desde())))
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.tipo = 'a_cargo_otro_servicio'),
    'actualizacion', (
      select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                'fecha_bitacora', a.fecha_bitacora,
                                'hoy', a.fecha_bitacora = app.fecha_merida(app.guardia_desde()))
        from public.pendiente_actualizaciones a where a.estancia_id = e.id
       order by a.secuencia desc limit 1),
    'semaforo', app.semaforo_prequirurgico(e),
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', app.cirugia_hb_control(c),
               'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                         c.procedimiento_planeado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_planeado_id)),
               'fecha_programada', (select cp.fecha_cirugia from public.cirugia_preparacion cp where cp.cirugia_id = c.id),
               'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                            from public.salidas_operado so where so.cirugia_id = c.id
                           order by so.secuencia desc limit 1))
        from public.cirugias c
       where c.estancia_id = e.id and c.estado <> 'cancelada'
       order by (c.estado = 'realizada') desc,
                coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.solicitada_en) desc
       limit 1),
    'meta_tiempo', (
      select case when mt.id is not null then
               jsonb_build_object('nombre', mt.nombre, 'horas_amarillo', mt.horas_amarillo, 'horas_rojo', mt.horas_rojo) end
        from app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10) mt)
  )
$$;

create or replace function app.censo_del_dia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_merida(desde) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', app.config_censo((select id from s)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) and e.ingreso_en < (select hasta from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(app.censo_fila(e) order by e.cama nulls last, e.ingreso_en)
                           from public.estancias e
                          where e.servicio_id = (select id from s) and e.egreso_en is null), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo,
                                        'egreso_medio', e.egreso_medio)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s) and e.invalidada_en is null
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', coalesce(c.procedimiento_planeado_texto, pp.nombre),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', coalesce(c.procedimiento_realizado_texto, pr.nombre),
             'mayor', app.cirugia_hb_control(c),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por),
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
      left join public.cat_procedimientos pp on pp.id = c.procedimiento_planeado_id
      left join public.cat_procedimientos pr on pr.id = c.procedimiento_realizado_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
)
$$;

create or replace function app.hoy_en_el_piso() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id, app.config_censo(app.servicio_id()) as cfg
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta,
         app.fecha_merida(app.guardia_desde()) as hoy
), act as (
  select e.*, pa.nombre_completo as nombre
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.egreso_en is null
), ingresos as (
  select e.id, pa.nombre_completo as nombre, e.cama, e.via_ingreso, e.ingreso_en, e.egreso_en,
         (select count(*) from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto') as pendientes
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), cx as (
  select c.*, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre
    from public.cirugias c
    join public.pacientes pa on pa.id = c.paciente_id
    left join public.estancias e on e.id = c.estancia_id
    left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
   where c.servicio_id = (select id from s)
     and ((c.estado = 'programada' and cp.fecha_cirugia = (select hoy from g))
          or (c.estado = 'realizada' and coalesce(c.entrada_quirofano, c.salida_quirofano)
                >= (select desde from g) and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g))
          or (c.estado = 'suspendida' and c.actualizado_en >= (select desde from g)))
), pend as (
  select app.grupo_pendiente(x.tipo) as grupo, x.id, x.tipo, x.descripcion, a.id as estancia_id, a.nombre, a.cama,
         x.origen = 'manual' and x.visto_en is null as nuevo, x.del_jefe
    from public.pendientes x join act a on a.id = x.estancia_id
   where x.estado = 'abierto'
  union all
  -- "Sin actualizar hoy": a cargo de otro servicio, o en evolución desde antes de esta guardia,
  -- sin la actualización de la guardia. Un renglón por paciente: si está a cargo de otro
  -- servicio, el de ese pendiente; si solo está en evolución, pendiente_id = la estancia (no hay
  -- pendiente) con tipo "otro" y el texto "En evolución: <motivo>" (así lo pintan las pantallas
  -- sin cambiar; no se resuelve aquí sino con la actualización diaria).
  select 'sin_actualizar_hoy',
         coalesce((select x.id from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                      and x.tipo = 'a_cargo_otro_servicio'), a.id),
         case when exists (select from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                              and x.tipo = 'a_cargo_otro_servicio')
              then 'a_cargo_otro_servicio' else 'otro' end::public.tipo_pendiente,
         coalesce((select x.descripcion from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                      and x.tipo = 'a_cargo_otro_servicio'),
                  'En evolución' || coalesce(': ' || a.estado_motivo, '')),
         a.id, a.nombre, a.cama, false, false
    from act a
   where (a.estado = 'en_evolucion' and a.estado_desde < (select desde from g)
          or exists (select from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                       and x.tipo = 'a_cargo_otro_servicio'))
     and not exists (select from public.pendiente_actualizaciones u
                      where u.estancia_id = a.id and u.fecha_bitacora = (select hoy from g))
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', hoy, 'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'graves', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                          'motivo', a.grave_motivo, 'desde', a.grave_desde)
                                       order by a.grave_desde)
                        from act a where a.grave), '[]'::jsonb),
  'ingresos', jsonb_build_object(
    'total', (select count(*) from ingresos),
    'con_pendientes', (select count(*) from ingresos where pendientes > 0),
    'sin_cama', (select count(*) from ingresos where cama is null and via_ingreso <> 'otro_servicio' and egreso_en is null),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                                           'via_ingreso', i.via_ingreso, 'ingreso_en', i.ingreso_en,
                                                           'pendientes', i.pendientes, 'egresado', i.egreso_en is not null)
                                        order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
  'cirugias_hoy', jsonb_build_object(
    'programadas', (select count(*) from cx where fecha_cirugia = (select hoy from g)),
    'realizadas', (select count(*) from cx where estado = 'realizada'),
    'suspendidas', (select count(*) from cx where estado = 'suspendida'),
    'por_operar', (select count(*) from cx where estado = 'programada'),
    'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', c.nombre, 'cama', c.cama,
                                'estado', c.estado,
                                'procedimiento', coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto,
                                  (select p.nombre from public.cat_procedimientos p
                                    where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id))))
                              order by c.estado, c.nombre) from cx c), '[]'::jsonb)),
  'pendientes_por_tipo', coalesce((
    select jsonb_agg(jsonb_build_object('grupo', grupo, 'conteo', conteo, 'nuevos', nuevos, 'del_jefe', del_jefe,
                                        'pacientes', pacientes) order by conteo desc, grupo)
      from (select grupo, count(*) as conteo, count(*) filter (where nuevo) as nuevos,
                   count(*) filter (where del_jefe) as del_jefe,
                   jsonb_agg(jsonb_build_object('estancia_id', estancia_id, 'nombre', nombre, 'cama', cama,
                                                'pendiente_id', id, 'tipo', tipo, 'descripcion', descripcion,
                                                'nuevo', nuevo, 'del_jefe', del_jefe)
                             order by cama nulls last, nombre) as pacientes
              from pend group by grupo) t), '[]'::jsonb),
  'pendientes_resumen', jsonb_build_object(
    'abiertos', (select count(*) from pend where grupo <> 'sin_actualizar_hoy'),
    'nuevos', (select count(*) from pend where nuevo),
    'del_jefe', (select count(*) from pend where del_jefe),
    'sin_actualizar_hoy', (select count(*) from pend where grupo = 'sin_actualizar_hoy')),
  'salidas', jsonb_build_object(
    'por_egresar', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                                 'estado', a.estado, 'desde', a.estado_desde,
                                                                 'ambulancia_sugerida',
                                                                 app.cie10_en_lista(a.diagnostico_cie10, (select cfg from s) -> 'ambulancia_cie10'))
                                              order by a.estado_desde)
                               from act a
                              where a.estado = 'listo_para_alta' or (a.estado = 'prealta' and a.prealta_hasta <= now())),
                            '[]'::jsonb),
    'altas_detenidas', coalesce((select jsonb_agg(jsonb_build_object(
                                   'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama, 'causa', a.estado_motivo,
                                   'dias_cama_perdidos', round((extract(epoch from (
                                      select sum(coalesce(h.hasta, now()) - h.desde) from public.estancia_estados h
                                       where h.estancia_id = a.id and h.estado = 'alta_demorada')) / 86400)::numeric, 1))
                                   order by a.estado_desde)
                                   from act a where a.estado = 'alta_demorada'), '[]'::jsonb),
    'prealtas', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                              'prealta_hasta', a.prealta_hasta) order by a.prealta_hasta)
                            from act a where a.estado = 'prealta' and a.prealta_hasta > now()), '[]'::jsonb)),
  'preparar_manana', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', cp.cirugia_id, 'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
             'fecha_cirugia', cp.fecha_cirugia,
             'procedimiento', coalesce(c.procedimiento_planeado_texto,
                                       (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_planeado_id)),
             'anticoagulante', a.anticoagulante, 'anticoagulante_detalle', a.anticoagulante_detalle,
             'tareas', jsonb_build_object(
               'ayuno', cp.ayuno_en is not null,
               'indicaciones', cp.indicaciones_en is not null,
               'suspender_anticoagulante', case when a.anticoagulante then cp.suspender_anticoagulante_en is not null end,
               'antibiotico', cp.antibiotico_en is not null))
           order by a.cama nulls last, a.nombre)
      from public.cirugia_preparacion cp
      join public.cirugias c on c.id = cp.cirugia_id and c.estado = 'programada'
      join act a on a.id = cp.estancia_id
     where cp.fecha_cirugia = (select hoy from g) + 1), '[]'::jsonb),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o)
)
$$;

create or replace function app.datos_para_ingreso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fecha date := app.fecha_merida(now());
  v_cfg jsonb := app.config_censo(v_servicio);
  v_ultimo_orden smallint;
  v_siguiente jsonb;
  v_yo uuid := app.personal_actual();
begin
  select r.ultimo_orden into v_ultimo_orden from public.rol_tratante r where r.servicio_id = v_servicio;
  -- Misma regla que app.asignar_medico_rol (0016) y app.rol_del_servicio (0030), sin mover el puntero.
  select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and p.orden_rol is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (p.orden_rol <= coalesce(v_ultimo_orden, 0)), p.orden_rol
   limit 1;

  return jsonb_build_object(
    'yo', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
             from public.personal p where p.id = v_yo and p.servicio_id = v_servicio),
    'siguiente_rol', v_siguiente,
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo,
                                          'en_rol', p.orden_rol is not null,
                                          'ausente', app.personal_ausente(p.id, v_fecha))
                       order by p.orden_rol nulls last, p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo), '[]'::jsonb),
    -- Del catálogo de camas cuando existe; si no, las usadas en 120 días (app.camas_libres).
    'camas_libres', app.camas_libres(v_servicio),
    'camas_catalogo', exists (select from public.camas c where c.servicio_id = v_servicio and c.activa),
    'tratante_modo', app.tratante_modo(v_servicio),
    'camas_ocupadas', coalesce((
      select jsonb_agg(e.cama order by e.cama) from public.estancias e
       where e.servicio_id = v_servicio and e.egreso_en is null and e.cama is not null
         and e.via_ingreso <> 'otro_servicio'), '[]'::jsonb),
    -- Cirugías realizadas en las últimas 36 h que aún no tienen internamiento: el posquirúrgico
    -- las elige y su cirujano queda como tratante. Antecedentes: los de la última estancia del
    -- paciente en el servicio, si la hubo (si no, el embudo los pregunta).
    'cirugias', coalesce((
      select jsonb_agg(x.j order by x.fin desc nulls last) from (
        select coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) as fin,
          jsonb_build_object(
            'id', c.id,
            'paciente', jsonb_build_object('nombre', pa.nombre_completo, 'nss', pa.nss,
                                           'agregado', pa.agregado, 'alergias', to_jsonb(pa.alergias),
                                           'sin_alergias_conocidas', pa.sin_alergias_conocidas),
            'diagnostico', jsonb_build_object(
              'cie10', c.diagnostico_cie10,
              'descripcion', d.descripcion,
              'texto', c.diagnostico_texto,
              'admite_lado', coalesce(d.admite_lado, false)),
            'procedimiento', coalesce(c.procedimiento_realizado_texto, pr.nombre,
                                      c.procedimiento_planeado_texto, pp.nombre),
            'lado', app.lado_de_texto(coalesce(c.procedimiento_realizado_texto, pr.nombre,
                                               c.procedimiento_planeado_texto, pp.nombre)),
            'fin', coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en),
            'sangrado_ml', c.sangrado_ml,
            'mayor', app.cirugia_hb_control(c),
            'cirujano', case when cx.id is not null
                          then jsonb_build_object('id', cx.id, 'nombre', cx.nombre_completo) end,
            'antecedentes', case when prev.id is not null then jsonb_build_object(
                'comorbilidades', to_jsonb(prev.comorbilidades),
                'anticoagulante', prev.anticoagulante,
                'anticoagulante_detalle', prev.anticoagulante_detalle) end) as j
          from public.cirugias c
          join public.pacientes pa on pa.id = c.paciente_id
          left join public.cat_diagnosticos d on d.cie10 = c.diagnostico_cie10
          left join public.cat_procedimientos pr on pr.id = c.procedimiento_realizado_id
          left join public.cat_procedimientos pp on pp.id = c.procedimiento_planeado_id
          left join public.personal cx on cx.id = c.cerrada_por and cx.servicio_id = v_servicio
          left join lateral (
            select e.id, e.comorbilidades, e.anticoagulante, e.anticoagulante_detalle
              from public.estancias e
             where e.paciente_id = c.paciente_id and e.servicio_id = v_servicio and e.egreso_en is not null
             order by e.egreso_en desc limit 1) prev on true
         where c.servicio_id = v_servicio and c.estado = 'realizada' and c.estancia_id is null
           and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) > now() - interval '36 hours'
           and not exists (select from public.estancias e where e.paciente_id = c.paciente_id and e.egreso_en is null)
         order by fin desc nulls last
         limit 12) x), '[]'::jsonb),
    -- Frecuentes: los más usados por el servicio en 180 días, completados con los de fábrica.
    'diagnosticos_frecuentes', coalesce((
      select jsonb_agg(jsonb_build_object('cie10', d.cie10, 'descripcion', d.descripcion,
                                          'admite_lado', d.admite_lado,
                                          'mayor', app.cie10_en_lista(d.cie10, v_cfg -> 'hb_control_cie10'))
                       order by f.orden)
        from (select cie10, min(orden) as orden from (
                select u.cie10, row_number() over (order by u.n desc, u.cie10) as orden
                  from (select e.diagnostico_cie10 as cie10, count(*) as n from public.estancias e
                         where e.servicio_id = v_servicio and e.diagnostico_cie10 is not null
                           and e.invalidada_en is null and e.ingreso_en > now() - interval '180 days'
                         group by 1 order by 2 desc limit 7) u
                union all
                select f.c, 100 + f.o from unnest(array['S72.0', 'S72.1', 'S52.5', 'S82.8', 'S72.3', 'S82.2', 'S42.2'])
                  with ordinality f (c, o)) t
              group by cie10 order by min(orden) limit 7) f
        join public.cat_diagnosticos d on d.cie10 = f.cie10), '[]'::jsonb),
    'config', v_cfg
  );
end $$;

create or replace function app.paciente_por_nss(p_nss text, p_agregado text default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.nss_canonico(p_nss);
  v_agregado text := app.normalizar_agregado(nullif(trim(p_agregado), ''));
  v_activo jsonb;
  v_previo jsonb;
begin
  if v_nss is null then
    return jsonb_build_object('activo', null, 'previo', null);
  end if;
  select jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                            'agregado', pa.agregado, 'otro_servicio', e.servicio_id <> v_servicio)
    into v_activo
    from public.pacientes pa
    join public.estancias e on e.paciente_id = pa.id and e.egreso_en is null
   where pa.unidad_id = v_unidad and pa.nss = v_nss and pa.fusionado_en_id is null
     and (v_agregado is null or pa.agregado = v_agregado)
   order by e.ingreso_en desc limit 1;
  if v_activo is not null and (v_activo ->> 'otro_servicio')::boolean then
    -- De otro servicio solo se dice que existe, sin datos.
    v_activo := jsonb_build_object('otro_servicio', true);
  end if;

  select jsonb_build_object(
           'nombre', pa.nombre_completo, 'agregado', pa.agregado, 'egreso_en', e.egreso_en,
           'dias', app.fecha_merida(now()) - app.fecha_merida(e.egreso_en),
           'medico', case when app.medico_tratante_valido(e.medico_tratante_id, v_servicio)
                       then jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) end)
    into v_previo
    from public.pacientes pa
    join public.estancias e on e.paciente_id = pa.id and e.servicio_id = v_servicio and e.egreso_en is not null
                           and e.invalidada_en is null
    left join public.personal m on m.id = e.medico_tratante_id
   where pa.unidad_id = v_unidad and pa.nss = v_nss and pa.fusionado_en_id is null
     and (v_agregado is null or pa.agregado = v_agregado)
   order by e.egreso_en desc limit 1;

  return jsonb_build_object('activo', v_activo, 'previo', v_previo);
end $$;

grant execute on function app.avisos_programacion(public.estancias) to authenticated, service_role;
-- Las demás conservan sus grants (create or replace, misma firma).
