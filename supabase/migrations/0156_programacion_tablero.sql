-- Programación en el tablero del jefe (respuesta de Ángel del 30 nov y agregado del dueño):
--
--  · app.programar_condicion_viva(pendiente, estancia): la condición de "Programar cirugía"
--    calculada EN LA LECTURA ("listo" o "condicionado" y sus motivos), con la misma regla que
--    app.sincronizar_programar (0152): lo que vence con el reloj se ve aunque la sincronización
--    todavía no haya corrido.
--  · app.programacion_servicio(): una lectura, solo para el jefe (titular o suplente vigente),
--    security invoker (decide la RLS de pendientes, estancias, pacientes y eventos): cada
--    "Programar cirugía" abierto del servicio con cama, paciente, diagnóstico, condición viva,
--    desde cuándo está listo o condicionado, su nacimiento original (nacio_en), lo que le falta
--    (los faltantes, con su nacimiento: cada uno alerta por su propia antigüedad) y quién lo
--    pidió. La interfaz arma dos secciones: "Listos para programar" y "Programación condicionada".
--    Punto de enganche del bloque de Quirófano: el renglón "listo" es lo que abrirá la solicitud
--    de quirófano; hoy abre la ficha en ese pendiente.
--  · app.pendientes_antiguos() (0142) trae 'condicion' de cada "Programar": el condicionado NO
--    se pinta como alerta de pendiente antiguo por sí mismo (lo detenido son sus faltantes, que
--    alertan por su propia antigüedad; decisión del dueño).

create or replace function app.programar_condicion_viva(p public.pendientes, e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with r as materialized (select app.protocolo_para_programar(e) as r),
  f as (select exists (select from public.pendientes x
                        where x.estancia_id = e.id and x.estado = 'abierto'
                          and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text) as faltan)
  select jsonb_build_object(
    'condicion', case when (r.r ->> 'cumple')::boolean and not f.faltan then 'listo' else 'condicionado' end,
    'motivos', coalesce(r.r -> 'motivos', '[]'::jsonb))
    from r, f
$$;

create or replace function app.programacion_servicio() returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve la programación del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'programar', coalesce((
      select jsonb_agg(fila order by fila ->> 'nacio_en', fila ->> 'pendiente_id')
        from (
          select jsonb_build_object(
                   'pendiente_id', p.id, 'estancia_id', e.id, 'cama', e.cama, 'cama_ajena', e.cama_ajena,
                   'nombre', pa.nombre_completo,
                   'diagnostico', jsonb_build_object(
                     'cie10', e.diagnostico_cie10, 'texto', e.diagnostico_texto, 'lado', e.lado,
                     'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10)),
                   'nacio_en', p.nacio_en,
                   'condicion', viva ->> 'condicion',
                   'motivos', viva -> 'motivos',
                   'confirmado_en', p.datos ->> 'confirmado_en',
                   -- Desde cuándo está listo: el último "nace"/"listo" del linaje (si la base aún lo
                   -- tiene condicionado y ya cumple, desde ahora).
                   'listo_desde', case when viva ->> 'condicion' = 'listo' then
                     case when coalesce(p.datos ->> 'condicion', 'listo') = 'listo' then coalesce(ev.ultimo_listo, p.nacio_en)
                          else now() end end,
                   -- Desde cuándo está condicionado: el primer condicionamiento (no deshecho) después
                   -- del último "listo"; si solo lo sabe la lectura (vencieron los labs y aún no
                   -- corre la sincronización), desde que vencieron.
                   'condicionado_desde', case when viva ->> 'condicion' = 'condicionado' then
                     coalesce(ev.condicionado_desde,
                              case when jsonb_array_length(vig -> 'vencidos') > 0 then
                                ((select min((x.value ->> 'vence_el')::date) from jsonb_each(vig -> 'labs') x
                                   where (x.value ->> 'restantes')::integer < 0) + 1)::timestamp
                                  at time zone 'America/Merida' end,
                              now()) end,
                   'pidio', ev.pidio, 'pidio_otro', ev.pidio_otro,
                   'faltantes', coalesce((
                     select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                                         'faltante', x.datos ->> 'faltante', 'nacio_en', x.nacio_en,
                                                         'pidio', x.datos ->> 'pidio', 'pidio_otro', x.datos ->> 'pidio_otro')
                                      order by x.nacio_en, x.id)
                       from public.pendientes x
                      where x.estancia_id = e.id and x.estado = 'abierto'
                        and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text), '[]'::jsonb)) as fila
            from public.pendientes p
            join public.estancias e on e.id = p.estancia_id
            join public.pacientes pa on pa.id = e.paciente_id
            -- offset 0: cada cálculo una sola vez por renglón (sin él, el planificador sustituye
            -- la expresión en cada uso y la repite).
            cross join lateral (select app.programar_condicion_viva(p, e) as viva, app.vigencia_labs(e) as vig
                                offset 0) c
            cross join lateral (
              with linaje as (
                select v.* from public.programar_eventos v
                 where v.pendiente_id in (select y.id from public.pendientes y
                                           where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                             and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
                   and not exists (select from public.programar_eventos d where d.deshace_id = v.id)
              ), ul as (select max(l.creado_en) as en from linaje l where l.tipo in ('nace', 'listo'))
              select (select en from ul) as ultimo_listo,
                     (select min(l.creado_en) from linaje l
                       where l.tipo = 'condicionado' and l.creado_en >= coalesce((select en from ul), '-infinity')) as condicionado_desde,
                     (select l.pidio from linaje l
                       where l.tipo = 'condicionado' and l.origen = 'manual'
                         and l.creado_en >= coalesce((select en from ul), '-infinity')
                       order by l.secuencia desc limit 1) as pidio,
                     (select l.pidio_otro from linaje l
                       where l.tipo = 'condicionado' and l.origen = 'manual'
                         and l.creado_en >= coalesce((select en from ul), '-infinity')
                       order by l.secuencia desc limit 1) as pidio_otro
            ) ev
           where p.servicio_id = v_servicio and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
             and e.egreso_en is null and e.invalidada_en is null
        ) t), '[]'::jsonb));
end $$;

-- pendientes_antiguos (0142) + la condición viva de cada "Programar".
do $$
declare
  def text := pg_get_functiondef('app.pendientes_antiguos()'::regprocedure);
  nueva text;
begin
  if position('programar_condicion_viva' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$               'proceso_desde', x.proceso_desde,$v$,
$v$               'proceso_desde', x.proceso_desde,
               'condicion', case when x.tipo = 'programar_cirugia'
                                 then app.programar_condicion_viva(x, e) ->> 'condicion' end,$v$);
  if nueva = def then
    raise exception 'app.pendientes_antiguos cambió: revisa dónde agregar la condición';
  end if;
  execute nueva;
end $$;

revoke all on function app.programar_condicion_viva(public.pendientes, public.estancias) from public;
grant execute on function app.programar_condicion_viva(public.pendientes, public.estancias) to authenticated;
revoke all on function app.programacion_servicio() from public;
grant execute on function app.programacion_servicio() to authenticated;
