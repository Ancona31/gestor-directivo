-- Pantallas del censo, lote 4 (docs/decisiones/2026-11-30-entrevista-2.md): "Nuevo" en los
-- pendientes pasa a ser POR PERSONA. Cada quien ve un pendiente manual como nuevo hasta que ÉL
-- MISMO abre la ficha; quien lo creó nunca lo ve como nuevo.
--
--  · public.pendientes_vistos: quién vio qué pendiente y cuándo. Solo inserción (sin update ni
--    delete), RLS activo y forzado; se escribe solo con app.fn_marcar_pendientes_vistos.
--  · app.pendiente_nuevo(pendiente): la regla, para quien mira (security definer: usa
--    app.personal_actual(), que no es ejecutable por authenticated).
--  · censo_fila y hoy_en_el_piso: mismas definiciones que 0079 y 0075, con la regla nueva.
--
-- Transición: lo que ya alguien había visto con la regla anterior (pendientes.visto_en, 0073)
-- queda visto para todos; desde aquí nadie escribe visto_en y la novedad es por persona.

create table public.pendientes_vistos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null references public.pendientes (id),
  personal_id uuid not null,
  visto_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id),
  unique (pendiente_id, personal_id)
);
create index pendientes_vistos_persona on public.pendientes_vistos (personal_id, pendiente_id);

alter table public.pendientes_vistos enable row level security;
alter table public.pendientes_vistos force row level security;
revoke all on public.pendientes_vistos from anon, authenticated;
grant select on public.pendientes_vistos to authenticated;
-- Cada quien lee solo sus propios vistos, dentro de su servicio (jefe o personal).
create policy pendientes_vistos_leer on public.pendientes_vistos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal')
         and personal_id = coalesce((select app.personal_declarado()), (select (app.jefe()).id)));

-- ¿Este pendiente es nuevo para quien mira?
create or replace function app.pendiente_nuevo(x public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.origen = 'manual' and x.estado = 'abierto' and x.visto_en is null
     and app.personal_actual() is not null
     and x.creado_por is distinct from app.personal_actual()
     and not exists (select from public.pendientes_vistos v
                      where v.pendiente_id = x.id and v.personal_id = app.personal_actual())
$$;

-- Abrir la ficha: los pendientes manuales abiertos que creó otra persona quedan vistos PARA MÍ.
-- Devuelve cuántos dejaron de ser nuevos. Repetirlo no hace nada.
create or replace function app.fn_marcar_pendientes_vistos(p_estancia uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  n integer;
begin
  if v_yo is null then
    return 0;
  end if;
  insert into public.pendientes_vistos (unidad_id, servicio_id, pendiente_id, personal_id)
  select p.unidad_id, p.servicio_id, p.id, v_yo
    from public.pendientes p
   where p.estancia_id = p_estancia and p.servicio_id = v_servicio and p.estado = 'abierto'
     and p.origen = 'manual' and p.visto_en is null and p.creado_por is distinct from v_yo
  on conflict (pendiente_id, personal_id) do nothing;
  get diagnostics n = row_count;
  return n;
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
         app.pendiente_nuevo(x) as nuevo, x.del_jefe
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

revoke all on function app.pendiente_nuevo(public.pendientes) from public, anon;
grant execute on function app.pendiente_nuevo(public.pendientes) to authenticated;
grant execute on function app.fn_marcar_pendientes_vistos(uuid) to authenticated;
