-- Alerta de pendientes antiguos y lecturas con el nacimiento (docs/decisiones/
-- 2026-11-30-historial-de-pendientes.md, "La antigüedad no se puede falsear; alerta de 72 horas").
--
--  · Umbral configurable por el jefe en Configuración › Servicio: banderas.censo.alerta_pendiente_horas
--    (configuración versionada del servicio; de fábrica 72 h). app.fn_configurar_alerta_pendientes.
--  · app.pendientes_antiguos(): UNA lectura nueva, solo para el jefe (titular o suplente vigente),
--    security invoker (decide la RLS de pendientes, estancias, pacientes y personal): los
--    pendientes sin resolver de todo el servicio, del más viejo al más nuevo, con cama, paciente,
--    quién lo creó y el umbral. Si pasa del umbral lo decide la interfaz con una sola función de
--    dominio (src/lib/dominio/censo/antiguedad.ts, pasaDelUmbral).
--  · La ficha (app.censo_fila) y Hoy en el piso (app.hoy_en_el_piso) traen nacio_en y
--    proceso_desde; la ficha además si quien mira puede anular el pendiente, hasta cuándo y si
--    nació solo (la ficha ofrece anular solo lo agregado a mano; el jefe anula lo demás desde la
--    base si hiciera falta).
--  · Historial (app.historial_pendientes): lo anulado no cuenta en el protocolo ni en "otros"; el
--    jefe lo ve aparte ("anulados"), con motivo y quién.

-- ── Configuración ────────────────────────────────────────────────────────────────
create or replace function app.censo_valores_de_fabrica() returns jsonb
language sql immutable parallel safe as $$
  select jsonb_build_object(
    'hb_baja', 10,
    'hb_transfusion', 8,
    'tp_prolongado_seg', 15,
    'plaquetas_bajas', 150000,
    'glucosa_no_operable', 200,
    'tsh_baja', 0.4,
    'tsh_alta', 4.5,
    'tsh_critica', 10,
    'edad_valoracion', 45,
    'sangrado_sugiere_hb_ml', 100,
    'estancia_prolongada_dias', 7,
    'alerta_listo_alta_dias', 1,
    'alerta_en_evolucion_dias', 3,
    'cama_unica', true,
    'actualizacion_diaria', 'aviso',
    'hb_control_cie10', jsonb_build_array('S72', 'M16', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S42.2',
                                          'S32.3', 'S32.4', 'S32.5', 'S32.7'),
    'ambulancia_cie10', jsonb_build_array('S72', 'M16', 'S73', 'S42.2', 'S42.3', 'S42.4', 'S52.2', 'S52.3',
                                          'S52.4', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S32', 'S33', 'S12',
                                          'S13', 'S22.0', 'S22.1', 'M41', 'M43', 'M48', 'M50', 'M51'),
    'tratante_modo', 'quien_ingresa',
    'anular_ingreso_min', 15,
    'adjuntos_max_por_estancia', 30,
    'adjuntos_mb_por_estancia', 60,
    'unidades_destino', jsonb_build_array(),
    -- Horas sin resolver a partir de las cuales un pendiente es alerta (0142).
    'alerta_pendiente_horas', 72
  )
$$;

-- Solo el jefe; entre 12 h y 30 días. Devuelve el umbral vigente.
create or replace function app.fn_configurar_alerta_pendientes(p_horas integer) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia el umbral de pendientes antiguos' using errcode = '42501';
  end if;
  if p_horas is null or p_horas < 12 or p_horas > 720 then
    raise exception 'El umbral va de 12 horas a 30 días' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,alerta_pendiente_horas}', to_jsonb(p_horas))
   where servicio_id = v_servicio
     and (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric is distinct from p_horas;
  return (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric::integer;
end $$;

-- ── Pendientes antiguos del servicio (solo el jefe) ──────────────────────────────
create or replace function app.pendientes_antiguos() returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve los pendientes antiguos del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', x.id, 'estancia_id', e.id, 'cama', e.cama, 'nombre', pa.nombre_completo,
               'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo), 'descripcion', x.descripcion,
               'origen', x.origen, 'del_jefe', x.del_jefe,
               'creado_en', x.creado_en, 'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
               'proceso_desde', x.proceso_desde,
               'creado_por', case when x.creado_por is not null then jsonb_build_object(
                 'id', x.creado_por,
                 'nombre', (select m.nombre_completo from public.personal m where m.id = x.creado_por)) end)
             order by x.nacio_en, x.id)
        from public.pendientes x
        join public.estancias e on e.id = x.estancia_id
        join public.pacientes pa on pa.id = e.paciente_id
       where x.servicio_id = v_servicio and x.estado = 'abierto'
         and e.egreso_en is null and e.invalidada_en is null
         -- "A cargo de otro servicio" es un estado del paciente con su actualización diaria, no un
         -- trabajo por hacer: no entra.
         and x.tipo <> 'a_cargo_otro_servicio'), '[]'::jsonb));
end $$;

-- ── Historial: nacimiento, quién lo pidió y anulados aparte ─────────────────────
create or replace function app.pendiente_historial_json(p public.pendientes) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', p.cierre_nota,
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'nacio_en', p.nacio_en, 'nacio_de', p.nacio_de, 'proceso_desde', p.proceso_desde,
    'creado_por', case when p.creado_por is not null then jsonb_build_object(
      'id', p.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.creado_por)) end,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por)) end,
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id
               where j.pendiente_id = p.id and a.subido_en is not null))
$$;

create or replace function app.historial_pendientes(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with vivos as (
    select p.* from public.pendientes p
     where p.estancia_id = p_estancia
       and not exists (select from public.pendientes s
                        where s.anterior_id = p.id and s.tipo = p.tipo and s.estancia_id = p.estancia_id)
  ), protocolo as (
    select v.* from vivos v
     where v.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')
       and not (v.estado = 'cancelado' and v.cierre_nota is not distinct from 'Sin protocolo prequirúrgico')
       and v.cierre_decision is distinct from 'anulado'
  )
  select jsonb_build_object(
    'protocolo', (select coalesce(jsonb_agg(app.pendiente_historial_json(x)
                    order by array_position(array['labs_prequirurgicos', 'labs_tomados', 'tomar_tsh', 'ecg',
                                                  'rx_lesion', 'rx_torax', 'vpo', 'vpa']::public.tipo_pendiente[], x.tipo),
                             x.creado_en, x.id), '[]'::jsonb)
                    from protocolo x),
    'otros', (select coalesce(jsonb_agg(app.pendiente_historial_json(x) order by x.cerrado_en desc, x.id), '[]'::jsonb)
                from vivos x
               where x.estado <> 'abierto' and x.cierre_decision is distinct from 'anulado'
                 and x.tipo not in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')),
    -- Solo el jefe: lo anulado, apagado, con motivo y quién (si se anuló y se volvió a pedir, lo nota aquí).
    'anulados', case when app.es_jefe() then (
      select coalesce(jsonb_agg(app.pendiente_historial_json(x) order by x.cerrado_en desc, x.id), '[]'::jsonb)
        from vivos x where x.cierre_decision = 'anulado') else '[]'::jsonb end)
$$;

-- ── Ficha y Hoy en el piso con el nacimiento ─────────────────────────────────────
create or replace function app.censo_fila(e public.estancias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
                        + make_interval(mins => coalesce((app.config_censo(e.servicio_id) ->> 'anular_ingreso_min')::integer, 15)),
      'puede_anular', app.puede_anular_ingreso(e)),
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
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio,
                         'destino', e.envio_tercer_nivel_destino) end,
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
                                          'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
                                          'proceso_desde', x.proceso_desde,
                                          'puede_anular', app.puede_anular_pendiente(x),
                                          'nace_solo', app.pendiente_nace_solo(x),
                                          'anulable_hasta', app.pendiente_anulable_hasta(x),
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', app.pendiente_nuevo(x))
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
        from app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10) mt),
    -- Ronda 3: laboratorios personalizados (resumen) y adjuntos (conteo)
    'labs_personalizados', app.censo_labs_personalizados(e.id),
    'adjuntos', app.censo_adjuntos_conteo(e.id)
  )
$function$;

create or replace function app.hoy_en_el_piso()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
         app.pendiente_nuevo(x) as nuevo, x.del_jefe, x.creado_en, x.nacio_en, x.proceso_desde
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
         a.id, a.nombre, a.cama, false, false, null::timestamptz, null::timestamptz, null::timestamptz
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
                                                'nuevo', nuevo, 'del_jefe', del_jefe, 'creado_en', creado_en,
                                                'nacio_en', nacio_en, 'proceso_desde', proceso_desde)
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
$function$;

-- ── Ejecución ────────────────────────────────────────────────────────────────────
revoke all on function app.fn_configurar_alerta_pendientes(integer) from public;
revoke all on function app.pendientes_antiguos() from public;
grant execute on function app.fn_configurar_alerta_pendientes(integer) to authenticated;
grant execute on function app.pendientes_antiguos() to authenticated;
