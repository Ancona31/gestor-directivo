-- 1133 · Piso pinta el procedimiento y el diagnóstico de una cirugía desde el catálogo.
--
-- En las cirugías, diagnostico_texto, procedimiento_planeado_texto y procedimiento_realizado_texto
-- pasan a ser solo el complemento que escribe el médico (pueden quedar nulos o vacíos); el nombre
-- oficial sale del catálogo por su código. Las lecturas de Piso que pintaban ese texto caen ahora,
-- con la misma regla que la app (nombreProcedimiento, leerProcedimientos, censo/suspendidas):
--   procedimiento: texto no vacío → cat_procedimientos por id → cat_cie9 por código;
--   diagnóstico:   texto no vacío → cat_diagnosticos por CIE-10.
-- Funciona con los datos de hoy (texto lleno) y con los de después (texto vacío o nulo).
--
-- Se recrean desde su última definición vigente, cambiando solo cómo se obtiene ese texto (mismas
-- llaves y tipos del JSON, mismo security, search_path y permisos): censo_filas, censo_del_dia,
-- hoy_en_el_piso, entrega_de_guardia, guardia_anterior_del_piso, historico_laboratorios,
-- entradas_de_estancia, fn_datos_formato y datos_para_ingreso. estancias.diagnostico_texto (el
-- diagnóstico del internamiento) no cambia de significado y no se toca. Única otra diferencia,
-- obligada por la regla de zona (verificar-aislamiento): las fechas locales que pedían
-- app.fecha_merida ahora usan app.fecha_local con la zona de la unidad (igual en Mérida).

-- Auxiliares: security invoker (las de Piso que son definer las llaman igual) y filtradas por el
-- servicio de la sesión aunque la llamadora salte RLS. cat_cie9 y cat_diagnosticos son globales.
create or replace function app.procedimiento_de_cirugia(p_texto text, p_procedimiento_id uuid, p_cie9 text)
returns text
language sql
stable
as $$
  select coalesce(
    nullif(btrim(p_texto), ''),
    (select p.nombre from public.cat_procedimientos p
      where p.id = p_procedimiento_id and p.servicio_id = app.servicio_id()),
    (select x.descripcion from public.cat_cie9 x where x.codigo = p_cie9))
$$;

comment on function app.procedimiento_de_cirugia(text, uuid, text) is
  'Texto a mostrar de un procedimiento de cirugía: el complemento si no está vacío; si no, el nombre del catálogo del servicio por id; si no, la descripción CIE-9-MC por código.';

create or replace function app.diagnostico_de_cirugia(p_texto text, p_cie10 text)
returns text
language sql
stable
as $$
  select coalesce(
    nullif(btrim(p_texto), ''),
    (select d.descripcion from public.cat_diagnosticos d where d.cie10 = p_cie10))
$$;

comment on function app.diagnostico_de_cirugia(text, text) is
  'Texto a mostrar del diagnóstico de una cirugía: el complemento si no está vacío; si no, la descripción CIE-10 por código.';

revoke all on function app.procedimiento_de_cirugia(text, uuid, text) from public, anon;
revoke all on function app.diagnostico_de_cirugia(text, text) from public, anon;
grant execute on function app.procedimiento_de_cirugia(text, uuid, text) to authenticated;
grant execute on function app.diagnostico_de_cirugia(text, text) to authenticated;

-- ── app.censo_filas ──
CREATE OR REPLACE FUNCTION app.censo_filas(p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(estancia_id uuid, fila jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_ids uuid[] := p_estancias;
  v_es_jefe boolean := app.es_jefe();
  -- 1000: quien mira completa pendientes (jefe, médico de base o residente).
  v_completa boolean := app.puedo_completar();
  -- La persona de la sesión: lo mismo que «personal_actual» (que authenticated no ejecuta).
  v_personal uuid := coalesce(app.personal_declarado(), (app.jefe()).id);
  v_uid uuid := auth.uid();
  v_desde timestamptz := app.guardia_desde();
  v_zona text := app.zona_horaria_sesion();
  v_hoy_guardia date := app.fecha_local(app.guardia_desde(), v_zona);
begin
  if v_ids is null then
    select coalesce(array_agg(x.id), '{}') into v_ids
      from public.estancias x where x.servicio_id = v_servicio and x.egreso_en is null;
  end if;
  return query
  with
  -- Lo del servicio, una vez por lectura (por servicio de las estancias leídas).
  sv as materialized (
    select s.servicio_id, app.config_censo(s.servicio_id) as cfg, app.umbral_espera_cama(s.servicio_id) as umbral,
           exists (select from public.camas k where k.servicio_id = s.servicio_id and k.activa) as hay_camas
      from (select distinct x.servicio_id from public.estancias x where x.id = any (v_ids)) s
  ),
  -- Las reglas de cada renglón (laboratorios, valoraciones, vigencia, semáforo, protocolo).
  k as materialized (
    select r.estancia_id as id, r.labs, r.vpo, r.vpa, r.vig, r.sem, r.prot, r.hay_programar
      from app.censo_reglas(v_ids) r
  )
  -- El renglón: el cuerpo de app.censo_fila (0142 y siguientes) con lo ya calculado.
  select e.id, (
  select jsonb_build_object(
           -- copia de app.espera_cama_abierta_json(e)
           'espera_cama', (select app.espera_cama_json(a) || jsonb_build_object('umbral_horas', sv.umbral)
                             from public.esperas_de_cama a
                            where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.hasta is null),
           -- La llegada a Urgencias se lee con sus funciones (no se copia aquí): f1-cimientos-indicadores
           -- (0242) cambia su regla (la espera de origen «ingreso»), y así esta lectura la sigue
           -- en cualquier orden de integración.
           'llegada_urgencias', app.llegada_urgencias(e),
           'llegada_aproximada', coalesce(app.llegada_urgencias_aproximada(e), false),
           -- copia de app.fuera_de_unidad_json(e)
           'fuera', (select app.salida_unidad_json(s) from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.cierre is null),
           -- copia de app.salidas_de_unidad_json(e)
           'salidas_unidad', (select coalesce(jsonb_agg(app.salida_unidad_json(s) order by s.salio_en desc, s.secuencia desc), '[]'::jsonb)
                                from (select * from public.salidas_de_unidad x
                                       where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                         and x.cierre in ('regreso', 'egreso', 'otro_servicio')
                                       order by x.salio_en desc, x.secuencia desc limit 20) s)) || jsonb_build_object(
           'protocolo', app.protocolo_juicio(e, k.sem), 'operado', app.estancia_operada(e)) || jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', (
      select jsonb_build_object(
        'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
        'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
        'edad', case when pa.fecha_nacimiento is not null
                     then extract(year from age(app.fecha_local(now(), v_zona), pa.fecha_nacimiento))::integer
                     else e.edad_al_ingreso + (extract(year from app.fecha_local(now(), v_zona))
                                               - extract(year from app.fecha_local(e.ingreso_en, v_zona)))::integer end,
        'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
        'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional)
        from public.pacientes pa where pa.id = e.paciente_id),
    'cama', e.cama,
    'cama_ajena', e.cama_ajena,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia(e),
    -- copia de app.dias_estancia_esperados(e.servicio_id, e.diagnostico_cie10)
    'dias_esperados', coalesce(
      (select ee.dias from public.estancia_esperada ee
        where ee.servicio_id = e.servicio_id and app.cie10_empieza_con(e.diagnostico_cie10, ee.cie10_prefijo)
        order by length(replace(ee.cie10_prefijo, '.', '')) desc limit 1),
      (select (c.umbrales ->> 'estancia_esperada_default_dias')::integer
         from public.configuracion_servicio c where c.servicio_id = e.servicio_id),
      (app.umbrales_de_fabrica() ->> 'estancia_esperada_default_dias')::integer),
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
                        + make_interval(mins => coalesce((sv.cfg ->> 'anular_ingreso_min')::integer, 15)),
      'puede_anular', app.puede_anular_ingreso_de(e, v_es_jefe, v_personal, v_uid)),
    -- copia de app.cama_censable(e.servicio_id, e.cama)
    'cama_censable', case when not sv.hay_camas then null
                          when e.cama is null then null
                          else exists (select from public.camas c where c.servicio_id = e.servicio_id and c.activa
                                          and upper(c.identificador) = upper(trim(e.cama))) end,
    'avisos_programacion', app.avisos_de(sv.cfg, k.labs, k.vpo, k.vpa),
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
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, sv.cfg -> 'ambulancia_cie10'),
    'horas_alta_demorada', (
      select case when x.s is not null or x.d is not null
                  then round(((coalesce(x.s, 0) + coalesce(x.d, 0)) / 3600)::numeric, 1) end
        from (select (select extract(epoch from sum(coalesce(h.hasta, now()) - h.desde))
                        from public.estancia_estados h
                       where h.estancia_id = e.id and h.estado = 'alta_demorada') as s,
                     extract(epoch from now() - app.alta_demorada_desde(
                       e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(sv.cfg), now())) as d) x),
    'labs', k.labs) || jsonb_build_object('labs_ultimos', app.labs_ultimos(e.id),
    'labs_alterados', case when e.estado = 'programado' then app.labs_alterados_con(e) end,
    'vigencia_labs', k.vig,
    'hb_posquirurgica', (
      select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'cirugia_id', l.cirugia_id)
        from public.laboratorios l
       where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null and l.contexto = 'posquirurgico'
       order by l.tomado_en desc, l.secuencia desc limit 1),
    'valoraciones', jsonb_build_object('vpo', k.vpo, 'vpa', k.vpa),
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo),
                                          'descripcion', x.descripcion, 'origen', x.origen, 'datos', x.datos,
                                          'creado_en', x.creado_en, 'anterior_id', x.anterior_id,
                                          'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
                                          'proceso_desde', x.proceso_desde,
                                          'puede_anular', app.puede_anular_pendiente_de(x, v_es_jefe, v_personal),
                                          'nace_solo', app.pendiente_nace_solo(x),
                                          'puede_no_aplica', app.puede_no_aplica_de(x, e, v_es_jefe, v_personal, v_completa),
                                          'anulable_hasta', app.pendiente_anulable_hasta_de(x, v_es_jefe, v_personal),
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', (select n from app.pendiente_nuevo_de(x, v_personal) n))
                       order by x.creado_en, x.id)
        from public.pendientes x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'), '[]'::jsonb),
    'manejo_conjunto', (
      select jsonb_build_object('id', m.id, 'servicio', m.servicio_conjunto, 'motivo', m.motivo,
                                'origen', m.origen, 'desde', m.iniciado_en,
                                'por', (select q.nombre_completo from public.personal q
                                         where q.id = m.iniciado_por and q.servicio_id = m.servicio_id))
        from public.manejos_conjuntos m
       where m.estancia_id = e.id and m.servicio_id = e.servicio_id and m.concluido_en is null),
    'actualizacion', (
      select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                'fecha_bitacora', a.fecha_bitacora,
                                'hoy', a.fecha_bitacora = v_hoy_guardia)
        from public.pendiente_actualizaciones a where a.anulada_en is null and a.estancia_id = e.id
       order by a.secuencia desc limit 1),
    'semaforo', k.sem,
    'programar', case when k.hay_programar then (select pj from app.programar_json_de(e, k.prot) pj) end,
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', (select h from app.cirugia_hb_control_de(c, sv.cfg -> 'hb_control_cie10') h),
               'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
               'fecha_programada', (select cp.fecha_cirugia from public.cirugia_preparacion cp where cp.cirugia_id = c.id),
               'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                            from public.salidas_operado so where so.cirugia_id = c.id
                           order by so.secuencia desc limit 1))
        from public.cirugias c
       where c.estancia_id = e.id and c.estado <> 'cancelada'
       order by (c.estado = 'realizada') desc,
                coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.solicitada_en) desc
       limit 1),
    -- copia de app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10)
    'meta_tiempo', (
      select jsonb_build_object('nombre', mt.nombre, 'horas_amarillo', mt.horas_amarillo, 'horas_rojo', mt.horas_rojo)
        from public.metas_tiempo mt
        cross join lateral unnest(mt.cie10_prefijos) as p (prefijo)
       where mt.servicio_id = e.servicio_id and mt.activo and app.cie10_empieza_con(e.diagnostico_cie10, p.prefijo)
       order by length(replace(p.prefijo, '.', '')) desc, mt.nombre
       limit 1),
    -- Ronda 3: laboratorios personalizados (resumen; copia de app.censo_labs_personalizados) y
    -- adjuntos (conteo; copia de app.censo_adjuntos_conteo)
    'labs_personalizados', (
      with v as (
        select l.* from public.laboratorios_personalizados l
         where l.estancia_id = e.id and l.anulado_en is null
      ), ult as (
        select distinct on (lower(v.nombre)) v.* from v order by lower(v.nombre), v.tomado_en desc, v.secuencia desc
      )
      select jsonb_build_object(
        'total', (select count(*) from v),
        'de_la_guardia', (select count(*) from v where greatest(v.tomado_en, v.creado_en) >= v_desde),
        'ultimos', coalesce((select jsonb_agg(x.j order by x.tomado_en desc)
                               from (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'valor', u.valor,
                                                               'unidad', u.unidad, 'tomado_en', u.tomado_en) as j,
                                            u.tomado_en
                                       from ult u order by u.tomado_en desc, u.secuencia desc limit 3) x), '[]'::jsonb))),
    'adjuntos', (
      select jsonb_build_object('estudios', count(*) filter (where j.tipo = 'estudio'),
                                'documentos', count(*) filter (where j.tipo = 'documento'))
        from public.adjuntos j join public.archivos a on a.id = j.archivo_id
       where j.estancia_id = e.id and a.subido_en is not null and a.anulado_en is null)
  ))
    from public.estancias e
    join k on k.id = e.id
    join sv on sv.servicio_id = e.servicio_id
   where e.id = any (v_ids);
end $function$;

-- ── app.censo_del_dia ──
CREATE OR REPLACE FUNCTION app.censo_del_dia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), cfg as materialized (
  select app.config_censo((select id from s)) as conf
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_local(desde, app.zona_horaria_sesion()) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'zona_horaria', app.zona_horaria_sesion(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', (select conf from cfg), 'config_labs', app.config_labs((select id from s)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) - interval '24 hours' and e.ingreso_en < (select desde from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by e.cama nulls last, e.ingreso_en)
                           from public.estancias e
                           join app.censo_filas() f on f.estancia_id = e.id
                          where e.servicio_id = (select id from s) and e.egreso_en is null), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo,
                                        'egreso_medio', e.egreso_medio,
                                        'registrado_despues', e.egreso_registrado_despues)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s) and e.invalidada_en is null
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
             'mayor', (select h from app.cirugia_hb_control_de(c, (select conf from cfg) -> 'hb_control_cie10') h),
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
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
)
$function$;

-- ── app.hoy_en_el_piso ──
CREATE OR REPLACE FUNCTION app.hoy_en_el_piso()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id, app.config_censo(app.servicio_id()) as cfg
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta,
         app.fecha_local(app.guardia_desde(), app.zona_horaria_sesion()) as hoy
), act as (
  select e.*, pa.nombre_completo as nombre
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.egreso_en is null
), ingresos as (
  select e.id, pa.nombre_completo as nombre, e.cama, e.cama_ajena, e.via_ingreso, e.ingreso_en, e.egreso_en,
         (select count(*) from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto') as pendientes
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), egr as (
  -- Egresos de la guardia en curso: los cuenta la guardia en turno cuando ocurrió el egreso (0969).
  select e.id, pa.nombre_completo as nombre, e.cama, e.egreso_tipo, e.egreso_en
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.egreso_tipo is distinct from 'registro_invalido'
     and e.egreso_en >= (select desde from g) and e.egreso_en < (select hasta from g)
), cx as (
  select c.*, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre,
         (u.id is not null) as urgencia
    from public.cirugias c
    join public.pacientes pa on pa.id = c.paciente_id
    left join public.estancias e on e.id = c.estancia_id
    left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
    -- Urgencia de Quirófano (0950) que entró en esta guardia: cuenta aunque no tenga fecha programada.
    left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id
          and u.entrada_en >= (select desde from g) and u.entrada_en < (select hasta from g)
   where c.servicio_id = (select id from s)
     and ((c.estado in ('programada', 'realizada') and u.id is not null)
          or (c.estado = 'programada' and cp.fecha_cirugia = (select hoy from g))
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
  select 'sin_actualizar_hoy', a.id, 'otro'::public.tipo_pendiente,
         coalesce((select left('Manejo conjunto con ' || m.servicio_conjunto, 300) from public.manejos_conjuntos m
                    where m.estancia_id = a.id and m.concluido_en is null),
                  'En evolución' || coalesce(': ' || a.estado_motivo, '')),
         a.id, a.nombre, a.cama, false, false, null::timestamptz, null::timestamptz, null::timestamptz
    from act a
   where (a.estado = 'en_evolucion' and a.estado_desde < (select desde from g)
          or exists (select from public.manejos_conjuntos m where m.estancia_id = a.id and m.concluido_en is null))
     and not exists (select from public.pendiente_actualizaciones u
                      where u.anulada_en is null and u.estancia_id = a.id and u.fecha_bitacora = (select hoy from g))
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', hoy, 'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'guardia_anterior', app.guardia_anterior_del_piso(),
  'graves', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                          'motivo', a.grave_motivo, 'desde', a.grave_desde)
                                       order by a.grave_desde)
                        from act a where a.grave), '[]'::jsonb),
  'ingresos', jsonb_build_object(
    'total', (select count(*) from ingresos),
    'con_pendientes', (select count(*) from ingresos where pendientes > 0),
    'sin_cama', (select count(*) from ingresos i where i.cama is null and not i.cama_ajena and i.egreso_en is null
                                  and not exists (select from public.salidas_de_unidad x
                                                   where x.estancia_id = i.id and x.cierre is null)),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                                           'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena, 'ingreso_en', i.ingreso_en,
                                                           'pendientes', i.pendientes, 'egresado', i.egreso_en is not null)
                                        order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
  'egresos', jsonb_build_object(
    'total', (select count(*) from egr),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', x.id, 'nombre', x.nombre, 'cama', x.cama,
                                                           'egreso_tipo', x.egreso_tipo, 'egreso_en', x.egreso_en)
                                        order by x.egreso_en) from egr x), '[]'::jsonb)),
  'cirugias_hoy', jsonb_build_object(
    'programadas', (select count(*) from cx where fecha_cirugia = (select hoy from g) or urgencia),
    'realizadas', (select count(*) from cx where estado = 'realizada'),
    'suspendidas', (select count(*) from cx where estado = 'suspendida'),
    'por_operar', (select count(*) from cx where estado = 'programada'),
    'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', c.nombre, 'cama', c.cama,
                                'estado', c.estado,
                                'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                  app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)))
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
                              where app.estado_vigente(a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now()) = 'listo_para_alta'),
                            '[]'::jsonb),
    'altas_detenidas', coalesce((select jsonb_agg(jsonb_build_object(
                                   'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama, 'causa', case when a.estado = 'alta_demorada' then a.estado_motivo end,
                                   'dias_cama_perdidos', round(((coalesce(extract(epoch from (
                                      select sum(coalesce(h.hasta, now()) - h.desde) from public.estancia_estados h
                                       where h.estancia_id = a.id and h.estado = 'alta_demorada')), 0)
                                   + coalesce(extract(epoch from now() - app.alta_demorada_desde(
                                       a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now())), 0))
                                   / 86400)::numeric, 1))
                                   order by a.estado_desde)
                                   from act a where app.estado_vigente(a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now()) = 'alta_demorada'), '[]'::jsonb),
    'prealtas', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                              'prealta_hasta', a.prealta_hasta) order by a.prealta_hasta)
                            from act a where a.estado = 'prealta' and a.prealta_hasta > now()), '[]'::jsonb)),
  'preparar_manana', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', cp.cirugia_id, 'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
             'fecha_cirugia', cp.fecha_cirugia,
             'procedimiento', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9),
             'anticoagulante', a.anticoagulante, 'anticoagulante_detalle', a.anticoagulante_detalle,
             -- p3 (0974): los pendientes reales de la preparación (true hecho, false por hacer).
             'tareas', coalesce((
               select jsonb_object_agg(v.tarea, v.hecho)
                 from (select distinct on (x.datos #>> '{preparacion,tarea}')
                              x.datos #>> '{preparacion,tarea}' as tarea,
                              case x.estado when 'abierto' then false when 'resuelto' then true end as hecho
                         from public.pendientes x
                        where x.servicio_id = (select id from s) and x.estancia_id = a.id
                          and x.datos #>> '{preparacion,cirugia_id}' = cp.cirugia_id::text
                          and x.datos #>> '{preparacion,fecha}' = to_char(cp.fecha_cirugia, 'YYYY-MM-DD')
                          and not exists (select from public.pendientes y
                                           where y.anterior_id = x.id and y.servicio_id = x.servicio_id)
                        order by x.datos #>> '{preparacion,tarea}', (x.estado = 'abierto') desc, x.creado_en desc, x.id) v
                where v.hecho is not null), '{}'::jsonb))
           order by a.cama nulls last, a.nombre)
      from public.cirugia_preparacion cp
      join public.cirugias c on c.id = cp.cirugia_id and c.estado = 'programada'
      join act a on a.id = cp.estancia_id
     where cp.fecha_cirugia = (select hoy from g) + 1), '[]'::jsonb),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o)
)
$function$;

-- ── app.entrega_de_guardia ──
CREATE OR REPLACE FUNCTION app.entrega_de_guardia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), g as (
  select p.desde, p.hasta, p.corte from app.periodo_de_la_entrega() p
), vig as (
  select app.vigilar_del_relevo() as m
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
), rel as materialized (
  -- Los de la guardia aunque ya hayan egresado (0969): egresó durante o después de la guardia.
  select e.* from public.estancias e
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.egreso_tipo is distinct from 'registro_invalido'
     and (e.egreso_en is null or e.egreso_en >= (select desde from g))
), graves as materialized (
  -- Todos los graves del servicio, caigan o no en otra sección (entrevista del 2 dic, punto 10).
  select e.* from act e where e.grave
), ingresos as materialized (
  select e.* from rel e
   where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), posoperados as materialized (
  -- Uno por paciente: la cirugía realizada en la guardia, la urgencia de Quirófano (0950) que entró
  -- en ella aunque no se haya cerrado, o el ingreso posquirúrgico de la guardia (0969).
  select distinct on (x.id) x.id, x.entrada_quirofano, x.extra
    from (
      select e.id, coalesce(c.entrada_quirofano, c.salida_quirofano, u.entrada_en) as entrada_quirofano,
             jsonb_build_object('cirugia_guardia', jsonb_build_object(
               'cirugia_id', c.id,
               'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
               'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
               'paciente_estable', c.paciente_estable,
               'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por))) as extra,
             0 as prioridad
        from public.cirugias c
        join rel e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
        left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id
              and u.entrada_en >= (select desde from g) and u.entrada_en < (select hasta from g)
       where (c.estado = 'realizada'
              and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
              and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g))
          or (c.estado in ('programada', 'realizada') and u.id is not null)
      union all
      select e.id, e.ingreso_en, '{}'::jsonb, 1
        from rel e
       where e.via_ingreso = 'posquirurgico'
         and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
    ) x
   order by x.id, x.prioridad, x.entrada_quirofano desc nulls last
), altas as materialized (
  select e.* from act e
   where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'listo_para_alta'
), prealtas as materialized (
  select e.* from act e where e.estado = 'prealta' and e.prealta_hasta > now()
  union all
  -- Estuvo en prealta durante la guardia y ya egresó (0969): sale aunque se haya ido de día.
  select e.* from rel e
   where e.egreso_en is not null
     and exists (select from public.estancia_estados h
                  where h.estancia_id = e.id and h.servicio_id = e.servicio_id and h.estado = 'prealta'
                    and h.desde < least(e.egreso_en, (select hasta from g))
                    and coalesce(h.hasta, 'infinity') > (select desde from g))
), detenidos as materialized (
  select e.* from act e where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'alta_demorada' or e.envio_tercer_nivel
), fuera as materialized (
  select e.id, e.cama, e.ingreso_en, fa.salio_en, fg.lista
    from act e
    left join lateral (
      select x.salio_en from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre is null) fa on true
    cross join lateral (
      select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
             count(*) as n
        from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre = 'regreso'
         and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
   where fa.salio_en is not null or fg.n > 0
), laboratorios as materialized (
  select e.id, e.cama, e.ingreso_en, lg.lista
    from act e
    cross join lateral (
      select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
        from public.laboratorios_personalizados l
       where l.estancia_id = e.id and l.anulado_en is null
         and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
         and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
   where lg.lista is not null
), programados as materialized (
  -- Todos los que se operan el día que empieza (la fecha del corte); las recomendaciones llegan
  -- ya escritas, como «qué vigilar» (0452, 0466).
  select e.* from act e
   where exists (select from public.cirugias c
                   join public.cirugia_preparacion cp on cp.cirugia_id = c.id
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada'
                    and cp.fecha_cirugia = (select corte from g))
), filas as materialized (
  select f.estancia_id,
         f.fila || jsonb_build_object('vigilar', (select m from vig) -> f.estancia_id::text,
                                      'egreso', case when e.egreso_en is not null then
                                        jsonb_build_object('egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo) end) as fila
    from app.censo_filas(array(select id from graves union select id from ingresos
                               union select id from posoperados
                               union select id from altas union select id from prealtas
                               union select id from detenidos union select id from fuera
                               union select id from laboratorios union select id from programados)) f
    join public.estancias e on e.id = f.estancia_id
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_local(desde, app.zona_horaria_sesion()),
                                        'desde', desde, 'hasta', hasta, 'corte', corte) from g),
  'generado_en', now(),
  'secciones', jsonb_build_array(
    jsonb_build_object('clave', 'graves', 'titulo', 'Graves', 'pacientes', coalesce((
      select jsonb_agg(
               (select f.fila from filas f where f.estancia_id = e.id)
               || coalesce((select p.extra from posoperados p where p.id = e.id
                             order by p.entrada_quirofano desc nulls last limit 1), '{}'::jsonb)
               || coalesce((select jsonb_build_object('salidas_guardia', x.lista) from fuera x where x.id = e.id), '{}'::jsonb)
               || coalesce((select jsonb_build_object('laboratorios_guardia', x.lista) from laboratorios x where x.id = e.id), '{}'::jsonb)
               || jsonb_build_object('tambien', to_jsonb(array_remove(array[
                    case when exists (select from ingresos x where x.id = e.id) then 'ingresos' end,
                    case when exists (select from posoperados x where x.id = e.id) then 'posoperados' end,
                    case when exists (select from altas x where x.id = e.id) then 'altas' end,
                    case when exists (select from prealtas x where x.id = e.id) then 'prealtas' end,
                    case when exists (select from detenidos x where x.id = e.id) then 'detenidos' end,
                    case when exists (select from fuera x where x.id = e.id) then 'fuera' end,
                    case when exists (select from laboratorios x where x.id = e.id) then 'laboratorios' end,
                    case when exists (select from programados x where x.id = e.id) then 'programados' end
                  ], null)))
               order by e.cama nulls last, e.ingreso_en)
        from graves e), '[]'::jsonb)),
    jsonb_build_object('clave', 'ingresos', 'titulo', 'Ingresos de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.ingreso_en)
        from ingresos e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || e.extra order by e.entrada_quirofano)
        from posoperados e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'programados', 'titulo', 'Se operan hoy', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id)
                       || jsonb_build_object('otras_recomendaciones', coalesce((
                            select jsonb_agg(jsonb_build_object('quien', u.quien, 'texto', u.motivo)
                                             order by u.orden)
                              from public.valoracion_vueltas u
                             where u.estancia_id = e.id and u.servicio_id = e.servicio_id
                               and u.anulada_en is null
                               and (u.respuesta = 'sin_pendientes'
                                    or (u.respuesta = 'pidio_y_no_vuelve' and u.motivo is not null))), '[]'::jsonb))
                       order by e.cama nulls last, e.ingreso_en)
        from programados e), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from altas e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.prealta_hasta)
        from prealtas e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from detenidos e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('salidas_guardia', e.lista)
                       order by e.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from fuera e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('laboratorios_guardia', e.lista)
                       order by e.cama nulls last, e.ingreso_en)
        from laboratorios e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)))
)
$function$;

-- ── app.guardia_anterior_del_piso ──
CREATE OR REPLACE FUNCTION app.guardia_anterior_del_piso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_dia date;
  v_desde timestamptz;
  v_hasta timestamptz;
  v jsonb;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    return null;
  end if;
  v_dia := app.dia_de_guardia_de(v_servicio, now()) - 1;
  v_desde := app.inicio_de_guardia(v_servicio, v_dia);
  v_hasta := app.inicio_de_guardia(v_servicio, v_dia + 1);
  with ingresos as (
    select e.id, pa.nombre_completo as nombre, e.cama, e.cama_ajena, e.via_ingreso, e.ingreso_en, e.egreso_en,
           (select count(*) from public.pendientes x
             where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto') as pendientes
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.ingreso_en >= v_desde and e.ingreso_en < v_hasta
  ), egr as (
    select e.id, pa.nombre_completo as nombre, e.cama, e.egreso_tipo, e.egreso_en
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.egreso_tipo is distinct from 'registro_invalido'
       and e.egreso_en >= v_desde and e.egreso_en < v_hasta
  ), cx as (
    select c.id, c.estancia_id, c.estado, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre,
           (u.id is not null) as urgencia,
           coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                    app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)) as procedimiento
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
      left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
      left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = v_servicio
            and u.entrada_en >= v_desde and u.entrada_en < v_hasta
     where c.servicio_id = v_servicio
       and ((c.estado in ('programada', 'realizada') and u.id is not null)
            or (c.estado = 'programada' and cp.fecha_cirugia = v_dia)
            or (c.estado = 'realizada' and coalesce(c.entrada_quirofano, c.salida_quirofano) >= v_desde
                and coalesce(c.entrada_quirofano, c.salida_quirofano) < v_hasta)
            or (c.estado = 'suspendida' and c.actualizado_en >= v_desde and c.actualizado_en < v_hasta))
  )
  select jsonb_build_object(
    'fecha', v_dia,
    'desde', v_desde,
    'hasta', v_hasta,
    'ingresos', jsonb_build_object(
      'total', (select count(*) from ingresos),
      'con_pendientes', (select count(*) from ingresos where pendientes > 0),
      'sin_cama', (select count(*) from ingresos i where i.cama is null and not i.cama_ajena and i.egreso_en is null
                     and not exists (select from public.salidas_de_unidad x
                                      where x.estancia_id = i.id and x.cierre is null)),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                 'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena,
                                 'ingreso_en', i.ingreso_en, 'pendientes', i.pendientes,
                                 'egresado', i.egreso_en is not null)
                               order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
    'egresos', jsonb_build_object(
      'total', (select count(*) from egr),
      'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', x.id, 'nombre', x.nombre, 'cama', x.cama,
                                                             'egreso_tipo', x.egreso_tipo, 'egreso_en', x.egreso_en)
                                          order by x.egreso_en) from egr x), '[]'::jsonb)),
    'cirugias', jsonb_build_object(
      'programadas', (select count(*) from cx where fecha_cirugia = v_dia or urgencia),
      'realizadas', (select count(*) from cx where estado = 'realizada'),
      'suspendidas', (select count(*) from cx where estado = 'suspendida'),
      'por_operar', (select count(*) from cx where estado = 'programada'),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', c.nombre,
                                 'cama', c.cama, 'estado', c.estado, 'procedimiento', c.procedimiento)
                               order by c.estado, c.nombre) from cx c), '[]'::jsonb)))
    into v;
  return v;
end $function$;

-- ── app.historico_laboratorios ──
CREATE OR REPLACE FUNCTION app.historico_laboratorios(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'estancia_id', e.id,
    'ingreso_en', e.ingreso_en,
    'egreso_en', e.egreso_en,
    'paciente', (select x.nombre_completo from public.pacientes x where x.id = e.paciente_id),
    'cama', e.cama,
    'zona', app.zona_horaria_sesion(),
    'config', app.config_labs(e.servicio_id),
    'fijos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'bateria_id', l.bateria_id, 'tomado_en', l.tomado_en,
               'con_hora', coalesce(b.con_hora, true), 'contexto', l.contexto, 'secuencia', l.secuencia,
               'valores', jsonb_strip_nulls(jsonb_build_object(
                 'hb', l.hb, 'tp', l.tp_seg, 'inr', l.inr, 'ttpa', l.ttpa_seg, 'plaquetas', l.plaquetas,
                 'glucosa', l.glucosa, 'creatinina', l.creatinina, 'pcr', l.pcr,
                 'procalcitonina', l.procalcitonina, 'tsh', l.tsh)),
               'pcr_unidad', l.pcr_unidad,
               'anulado_en', l.anulado_en, 'anulado_motivo', l.anulado_motivo)
             order by l.tomado_en, l.secuencia)
        from public.laboratorios l
        left join public.baterias_laboratorio b on b.id = l.bateria_id
       where l.estancia_id = e.id and l.servicio_id = e.servicio_id), '[]'::jsonb),
    'otros', coalesce((
      select jsonb_agg(app.lab_personalizado_json(l) || jsonb_build_object(
               'bateria_id', l.bateria_id, 'secuencia', l.secuencia,
               'con_hora', coalesce(b.con_hora, true),
               'clave', app.lab_clave_de_nombre(l.nombre),
               'unidad_normal', app.lab_unidad_de(app.lab_clave_de_nombre(l.nombre), l.unidad))
             order by l.tomado_en, l.secuencia)
        from public.laboratorios_personalizados l
        left join public.baterias_laboratorio b on b.id = l.bateria_id
       where l.estancia_id = e.id and l.servicio_id = e.servicio_id), '[]'::jsonb),
    'cirugias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'en', coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en),
               'texto', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)))
             order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
        from public.cirugias c
       where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'
         and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) is not null), '[]'::jsonb))
    from public.estancias e
   where e.id = p_estancia and e.servicio_id = app.servicio_id()
$function$;

-- ── app.entradas_de_estancia ──
CREATE OR REPLACE FUNCTION app.entradas_de_estancia(p_estancia uuid, p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_contar boolean DEFAULT false)
 RETURNS TABLE(clave text, en timestamp with time zone, dato jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
begin
  if v_servicio is null then
    return;
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    return;
  end if;
  return query
  with nombres as (
    select m.id, m.nombre_completo as nombre from public.personal m where m.unidad_id = e.unidad_id
  ), cerrados as (
    select p.* from public.pendientes p
     where p.servicio_id = v_servicio and p.estancia_id = e.id
       and p.estado <> 'abierto' and p.cerrado_en is not null
       and p.cierre_decision is distinct from 'anulado'
  ), ligados as (
    select r.bateria_id, r.valoracion_id from public.pendiente_resultados r
      join cerrados c on c.id = r.pendiente_id
     where r.servicio_id = v_servicio
  ), tomas as (
    -- Una toma: la batería; lo de antes de las baterías, por su instante (como el histórico).
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text) as toma, l.bateria_id, l.tomado_en,
           l.capturado_por, l.creado_en, 'fijo' as de, jsonb_build_object(
             'id', l.id, 'bateria_id', l.bateria_id, 'tomado_en', l.tomado_en,
             'con_hora', coalesce(b.con_hora, true), 'contexto', l.contexto, 'secuencia', l.secuencia,
             'valores', jsonb_strip_nulls(jsonb_build_object(
               'hb', l.hb, 'tp', l.tp_seg, 'inr', l.inr, 'ttpa', l.ttpa_seg, 'plaquetas', l.plaquetas,
               'glucosa', l.glucosa, 'creatinina', l.creatinina, 'pcr', l.pcr,
               'procalcitonina', l.procalcitonina, 'tsh', l.tsh)),
             'pcr_unidad', l.pcr_unidad, 'anulado_en', null, 'anulado_motivo', null) as fila
      from public.laboratorios l
      left join public.baterias_laboratorio b on b.id = l.bateria_id and b.servicio_id = v_servicio
     where l.servicio_id = v_servicio and l.estancia_id = e.id and l.anulado_en is null
    union all
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text), l.bateria_id, l.tomado_en,
           l.capturado_por, l.creado_en, 'otro',
           app.lab_personalizado_json(l) || jsonb_build_object(
             'bateria_id', l.bateria_id, 'secuencia', l.secuencia, 'con_hora', coalesce(b.con_hora, true),
             'clave', app.lab_clave_de_nombre(l.nombre),
             'unidad_normal', app.lab_unidad_de(app.lab_clave_de_nombre(l.nombre), l.unidad))
      from public.laboratorios_personalizados l
      left join public.baterias_laboratorio b on b.id = l.bateria_id and b.servicio_id = v_servicio
     where l.servicio_id = v_servicio and l.estancia_id = e.id and l.anulado_en is null
  ), tomas_sueltas as (
    select t.toma, min(t.tomado_en) as en,
           (array_agg(t.capturado_por order by t.creado_en) filter (where t.capturado_por is not null))[1] as por,
           coalesce(jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = 'fijo'), '[]'::jsonb) as fijos,
           coalesce(jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = 'otro'), '[]'::jsonb) as otros
      from tomas t
     where t.bateria_id is null or t.bateria_id not in (select g.bateria_id from ligados g where g.bateria_id is not null)
     group by t.toma
  ), movimientos as (
    -- El ingreso.
    select 'm:ingreso' as clave, e.ingreso_en as en, jsonb_build_object(
             'que', 'ingreso', 'cama', e.cama, 'via', e.via_ingreso,
             'por', (select n.nombre from nombres n where n.id = e.ingresado_por)) as dato
    union all
    -- Cambios de estado (el primero ya lo dice el ingreso).
    select 'm:estado:' || s.id, s.desde, jsonb_build_object(
             'que', 'estado', 'estado', s.estado, 'motivo', s.motivo, 'manual', s.manual)
      from public.estancia_estados s
     where s.servicio_id = v_servicio and s.estancia_id = e.id
       and s.desde > e.ingreso_en + interval '1 minute'
    union all
    -- Pasa a otro servicio o regresa (lo deshecho no).
    select 'm:servicio:' || c.id, c.creado_en, jsonb_build_object(
             'que', case c.sentido when 'regresa' then 'regresa' else 'otro_servicio' end,
             'servicio', c.servicio_destino, 'motivo', c.motivo,
             'cama_anterior', c.cama_anterior, 'cama_nueva', c.cama_nueva,
             'por', (select n.nombre from nombres n where n.id = c.creado_por))
      from public.cambios_de_servicio c
     where c.servicio_id = v_servicio and c.estancia_id = e.id and c.deshecho_en is null
    union all
    -- Sale de la unidad (a un estudio, interconsulta…) y regresa.
    select 'm:salida:' || u.id, u.salio_en, jsonb_build_object(
             'que', 'salida', 'destino', u.destino, 'motivo', u.motivo, 'detalle', u.motivo_texto,
             'por', (select n.nombre from nombres n where n.id = u.creado_por))
      from public.salidas_de_unidad u
     where u.servicio_id = v_servicio and u.estancia_id = e.id and u.salio_en is not null
    union all
    select 'm:regreso:' || u.id, u.cerrada_en, jsonb_build_object(
             'que', 'regreso', 'destino', u.destino, 'cama', u.cama_al_regresar,
             'por', (select n.nombre from nombres n where n.id = u.cerrada_por))
      from public.salidas_de_unidad u
     where u.servicio_id = v_servicio and u.estancia_id = e.id and u.cierre = 'regreso' and u.cerrada_en is not null
    union all
    -- Alta iniciada (y si se canceló).
    select 'm:alta:' || a.id, a.iniciada_en, jsonb_build_object(
             'que', 'alta_iniciada', 'fecha', a.fecha,
             'por', (select n.nombre from nombres n where n.id = a.iniciada_por))
      from public.altas_iniciadas a
     where a.servicio_id = v_servicio and a.estancia_id = e.id and a.iniciada_en is not null
    union all
    select 'm:alta_cancelada:' || a.id, a.cancelada_en, jsonb_build_object(
             'que', 'alta_cancelada',
             'por', (select n.nombre from nombres n where n.id = a.cancelada_por))
      from public.altas_iniciadas a
     where a.servicio_id = v_servicio and a.estancia_id = e.id and a.cancelada_en is not null
    union all
    -- El egreso.
    select 'm:egreso', e.egreso_en, jsonb_build_object(
             'que', 'egreso', 'tipo', e.egreso_tipo, 'destino', e.egreso_destino,
             'por', (select n.nombre from nombres n where n.id = e.egreso_registrado_por))
     where e.egreso_en is not null
  )
  -- Pendientes cerrados (también los que renacieron después: cada cierre es historia).
  select 'p:' || c.id::text, c.cerrado_en, jsonb_build_object(
           'clase', 'pendiente',
           'renglon', case when not p_contar
                           then app.pendiente_historial_json(c) || jsonb_build_object('guardia_dia', c.guardia_dia) end)
    from cerrados c
   where p_desde is null or c.cerrado_en > p_desde
  union all
  -- Estudios y documentos sueltos.
  select 'a:' || j.id::text, coalesce(a.subido_en, j.creado_en), jsonb_build_object(
           'clase', 'adjunto', 'adjunto', case when not p_contar then app.adjunto_json(j, a) end)
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
   where j.servicio_id = v_servicio and j.estancia_id = e.id and a.subido_en is not null and a.anulado_en is null
     and j.pendiente_id is null and j.bateria_id is null
     and (p_desde is null or coalesce(a.subido_en, j.creado_en) > p_desde)
  union all
  -- Tomas de laboratorio sueltas.
  select 'l:' || t.toma, t.en, jsonb_build_object(
           'clase', 'toma', 'toma', t.toma, 'fijos', t.fijos, 'otros', t.otros,
           'por', (select n.nombre from nombres n where n.id = t.por))
    from tomas_sueltas t
   where p_desde is null or t.en > p_desde
  union all
  -- Valoraciones sin pendiente.
  select 'v:' || v.id::text, v.creado_en, jsonb_build_object(
           'clase', 'valoracion', 'tipo', v.tipo, 'resultado', v.resultado, 'riesgo', v.riesgo,
           'nota', v.nota, 'fecha', v.fecha, 'valoro', v.valoro,
           'por', (select n.nombre from nombres n where n.id = v.capturado_por))
    from public.valoraciones v
   where v.servicio_id = v_servicio and v.estancia_id = e.id and v.anulado_en is null
     and v.id not in (select g.valoracion_id from ligados g where g.valoracion_id is not null)
     and (p_desde is null or v.creado_en > p_desde)
  union all
  -- Cirugías realizadas y su cierre.
  select 'q:' || q.id::text, coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en), jsonb_build_object(
           'clase', 'cirugia',
           'texto', coalesce(app.procedimiento_de_cirugia(q.procedimiento_realizado_texto, q.procedimiento_realizado_id, q.procedimiento_realizado_cie9),
                            app.procedimiento_de_cirugia(q.procedimiento_planeado_texto, q.procedimiento_planeado_id, q.procedimiento_planeado_cie9)),
           'fue_la_planeada', q.fue_la_planeada, 'notas', q.notas,
           'cirujano', (select n.nombre from nombres n where n.id = q.cirujano_id),
           'cerrada_en', q.cerrada_en,
           'por', (select n.nombre from nombres n where n.id = q.cerrada_por))
    from public.cirugias q
   where q.servicio_id = v_servicio and q.estancia_id = e.id and q.estado = 'realizada'
     and coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en) is not null
     and (p_desde is null or coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en) > p_desde)
  union all
  -- Suspensiones de sus cirugías.
  select 's:' || x.id::text, x.registrada_en, jsonb_build_object(
           'clase', 'suspension', 'causa', x.causa, 'detalle', x.detalle, 'grupo', x.grupo,
           'texto', app.procedimiento_de_cirugia(q.procedimiento_planeado_texto, q.procedimiento_planeado_id, q.procedimiento_planeado_cie9),
           'por', (select n.nombre from nombres n where n.id = x.registrada_por))
    from public.cirugia_suspensiones x
    join public.cirugias q on q.id = x.cirugia_id and q.servicio_id = v_servicio and q.estancia_id = e.id
   where x.servicio_id = v_servicio and x.anulada_en is null and x.registrada_en is not null
     and (p_desde is null or x.registrada_en > p_desde)
  union all
  select m.clave, m.en, m.dato || jsonb_build_object('clase', 'movimiento')
    from movimientos m
   where m.en is not null and (p_desde is null or m.en > p_desde);
end $function$;

-- ── app.fn_datos_formato ──
CREATE OR REPLACE FUNCTION app.fn_datos_formato(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
      'egresado', v_e.egreso_en is not null,
      'espera_lugar', (select w.lugar from public.esperas_de_cama w
                        where w.estancia_id = v_e.id and w.servicio_id = v_servicio and w.hasta is null),
      'espera_detalle', (select w.detalle from public.esperas_de_cama w
                          where w.estancia_id = v_e.id and w.servicio_id = v_servicio and w.hasta is null)),
    'labs', v_labs,
    'cirugia', case when v_c.id is null then null else jsonb_build_object(
      'id', v_c.id, 'estado', v_c.estado, 'origen', v_c.origen,
      'prioridad', coalesce(v_c.prioridad_manual, v_c.prioridad_calculada),
      'diagnostico_texto', app.diagnostico_de_cirugia(v_c.diagnostico_texto, v_c.diagnostico_cie10),
      'diagnostico_cie10', v_c.diagnostico_cie10,
      'procedimiento', app.procedimiento_de_cirugia(v_c.procedimiento_planeado_texto, v_c.procedimiento_planeado_id, v_c.procedimiento_planeado_cie9),
      'requiere_material', v_c.requiere_material,
      'fecha', v_fecha_cx, 'duracion_min', v_duracion) end,
    'tratante', case when v_e.medico_tratante_id is null then null
                     else app.persona_de_formato(v_e.medico_tratante_id, v_servicio) end,
    'jefe', case when v_jefe is null then null
                 else app.persona_de_formato(v_jefe, v_servicio) || jsonb_build_object('suplente', v_suplente) end,
    'quien', case when app.personal_actual() is null then null
                  else app.persona_de_formato(app.personal_actual(), v_servicio) end);
end $function$;

-- ── app.datos_para_ingreso ──
CREATE OR REPLACE FUNCTION app.datos_para_ingreso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_fecha date := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  v_cfg jsonb := app.config_censo(v_servicio);
  v_ultimo_orden smallint;
  v_siguiente jsonb;
  v_yo uuid := app.personal_actual();
begin
  select r.ultimo_orden into v_ultimo_orden from public.rol_tratante r where r.servicio_id = v_servicio;
  -- Misma regla que app.asignar_medico_rol (0016) y app.rol_del_servicio (0030), sin mover el puntero.
  select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and app.orden_rol(p.id) is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (app.orden_rol(p.id) <= coalesce(v_ultimo_orden, 0)), app.orden_rol(p.id)
   limit 1;

  return jsonb_build_object(
    'yo', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
             from public.personal p where p.id = v_yo and p.servicio_id = v_servicio),
    'siguiente_rol', v_siguiente,
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo,
                                          'en_rol', app.orden_rol(p.id) is not null,
                                          'ausente', app.personal_ausente(p.id, v_fecha))
                       order by app.orden_rol(p.id) nulls last, p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo), '[]'::jsonb),
    -- Del catálogo de camas cuando existe; si no, las usadas en 120 días (app.camas_libres).
    'camas_libres', app.camas_libres(v_servicio),
    'camas_catalogo', exists (select from public.camas c where c.servicio_id = v_servicio and c.activa),
    'tratante_modo', app.tratante_modo(v_servicio),
    -- Apartadas por una salida de la unidad (0191): se ven y se pueden liberar para usarlas.
    'camas_apartadas', app.camas_apartadas(v_servicio),
    'camas_ocupadas', coalesce((
      select jsonb_agg(e.cama order by e.cama) from public.estancias e
       where e.servicio_id = v_servicio and e.egreso_en is null and e.cama is not null
         and not e.cama_ajena), '[]'::jsonb),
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
            'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                      app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
            'lado', app.lado_de_texto(coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                      app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9))),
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
        from app.lista_diagnosticos_frecuentes(v_servicio) f
        join public.cat_diagnosticos d on d.cie10 = f.cie10), '[]'::jsonb),
    'config', v_cfg
  );
end $function$;
