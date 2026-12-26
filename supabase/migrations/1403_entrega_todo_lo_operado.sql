-- 1403 · La entrega de guardia enseña todo lo que se operó, y la entrega tardía también se ve y se recibe.
-- Origen: Ángel, 26-dic (pedido 2026-12-26-75): «debe mostrar todo, a final de cuentas es una cirugía. No es como que
-- esté limitado a un paciente. Te tiene que mostrar todo lo que se hizo pues en la guardia.»
--
-- Lo operado. Un solo conjunto: el de app.cirugias_de_la_guardia (1312), que también usan «Cómo va la guardia» y
-- «Cirugías hoy» del tablero del jefe. De ahí la entrega toma lo que ya entró a quirófano: lo realizado y la urgencia
-- sin cerrar. La realizada sin ninguna hora sigue fuera.
--   · En la tarjeta del paciente van TODAS sus cirugías de la guardia, en orden de entrada («cirugias_guardia»).
--     «cirugia_guardia», la última, se conserva para las pantallas abiertas durante la publicación.
--   · La que nunca se ligó a su ingreso sale en la tarjeta de ese paciente, si está en el censo de la entrega.
--   · Aparte («cirugias_aparte»): la de quien no se internó, y las de guardias anteriores, con la guardia a la que
--     pertenecen: la que se cerró después de que la suya entregara, y TODAS las de una guardia que nunca entregó o que el
--     jefe dio por entregada. No cuentan otra vez: la cuenta es solo de lo de esta guardia. Mientras la anterior no
--     entregue y todavía pueda hacerlo, las enseña ella. Si no, la siguiente entrega que se haga, aunque sea varias
--     guardias después: cada una sale en una sola y no se pierde.
--   · Si el jefe anula un cierre ya entregado y se cierra otra vez: igual, no sale; con algo distinto, sale una vez, como
--     corregida («corregida»).
--   · La cuenta («cirugias») y sus palabras son las de «Cómo va la guardia»: realizadas y por operar. La urgencia sin
--     cerrar es «por operar», nunca operada.
--   · El ingreso posquirúrgico sin su cirugía registrada sale operado por su ingreso, aunque se capture cuando el
--     paciente ya entró a otra cirugía.
--
-- La tardía. De 05:00 a 07:00 la guardia que recibió ya ve la suya (0592). Si la anterior entrega en ese rato, ahora ve
-- también esa: «por_recibir» en app.estado_entrega y su contenido en app.entrega_por_recibir(). Al revés igual: si le
-- entregan a tiempo mientras se debe una anterior. Quién y hasta cuándo no cambia (app.fn_acusar_entrega): a las 07:00
-- ya no se acusa y queda «Sin acuse».
--
-- Varias unidades: el servicio sale de la sesión y se compara en cada tabla; las 07:00 son las de cada unidad.
-- Nada de esto guarda: lo que dice una entrega ya cerrada (public.entregas_guardia) no cambia.

-- Las 07:00 con que empieza un día de guardia, en la unidad de la sesión.
create function app.inicio_del_dia_de_guardia(p_dia date) returns timestamptz
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  return app.inicio_de_guardia(v_servicio, p_dia);
end $$;
revoke all on function app.inicio_del_dia_de_guardia(date) from public, anon, service_role;
grant execute on function app.inicio_del_dia_de_guardia(date) to authenticated;

-- ── Las cirugías que enseña la entrega del corte p_corte ───────────────────────────────────────────
-- ¿Ya se hizo esa entrega en ese instante, o ya no se podía hacer? Mientras no, lo de su guardia lo enseña ella.
create function app.entrega_resuelta(p_servicio uuid, p_corte date, p_instante timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p_instante >= app.fin_de_la_entrega(p_servicio, p_corte)
      or exists (select from public.entregas_guardia e
                  where e.servicio_id = p_servicio and e.relevo = p_corte and e.entregada_en <= p_instante)
$$;
revoke all on function app.entrega_resuelta(uuid, date, timestamptz) from public, anon, authenticated, service_role;

-- Lo que dice el cierre de una cirugía. Se compara para saber si, al anularlo y cerrarla otra vez, algo cambió; quién la
-- cerró, cuándo y por dónde no cuenta.
create function app.lo_que_dice_el_cierre(c public.cirugias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_array(c.fue_la_planeada, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9, c.procedimiento_realizado_texto,
                           coalesce(c.complicaciones, false), c.complicaciones_texto, c.sangrado_ml, c.entrada_quirofano, c.salida_quirofano,
                           c.cirujano_id, c.mayor_medico, c.herida, c.destino_tras_cirugia, c.ingreso_sale, c.defuncion_en)
$$;
revoke all on function app.lo_que_dice_el_cierre(public.cirugias) from public, anon, authenticated, service_role;

create function app.cirugias_de_la_entrega(p_corte date)
returns table(cirugia_id uuid, estancia_id uuid, anterior boolean, entro timestamptz, datos jsonb, quien jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz;
  v_hecha timestamptz;    -- cuándo se hizo esta entrega: lo de guardias anteriores se queda como estaba entonces
  v_en timestamptz;       -- ese instante o, si no se ha hecho, ahora
  v_buscar timestamptz;   -- desde qué registro se buscan
begin
  -- Los mismos que leen las urgencias y la programación.
  if v_servicio is null or p_corte is null or not coalesce(app.ambito() in ('jefe', 'personal'), false) then
    return;
  end if;
  v_desde := app.inicio_de_guardia(v_servicio, p_corte - 1);
  select e.entregada_en into v_hecha from public.entregas_guardia e
   where e.servicio_id = v_servicio and e.relevo = p_corte and e.cierre = 'guardia';
  v_en := coalesce(v_hecha, now());
  -- La última que se hizo ya enseñó todo lo de antes, menos lo de la guardia que en ese momento todavía podía entregar:
  -- esa empezó a lo más dos días antes (49 horas, por el cambio de horario). Si no hay ninguna, una semana.
  select e.entregada_en - interval '49 hours' into v_buscar from public.entregas_guardia e
   where e.servicio_id = v_servicio and e.cierre = 'guardia' and e.relevo <> p_corte and (v_hecha is null or e.entregada_en < v_hecha)
   order by e.entregada_en desc limit 1;
  v_buscar := coalesce(v_buscar, v_desde - interval '7 days');
  return query
  with suyas as (
    select (x ->> 'cirugia_id')::uuid as id, x ->> 'estado' as situacion
      from jsonb_array_elements(app.cirugias_de_la_guardia(p_corte - 1) -> 'lista') x
  ), recientes as materialized (
    select a.id from public.cirugias a where a.servicio_id = v_servicio and a.estado = 'realizada' and a.cerrada_en > v_buscar
    union
    select w.cirugia_id from public.cirugia_urgencias w where w.servicio_id = v_servicio and w.anulada_en is null and w.solicitada_en > v_buscar
    union
    select x.cirugia_id from public.cirugia_cierres_anulados x where x.servicio_id = v_servicio and x.anulado_en > v_buscar
  ), todas as materialized (
    -- Con su urgencia; la que se suspendió ya no cuenta por esa entrada (1312).
    select a.id, a.estado, w.entrada_en, w.solicitada_en, app.cirugia_abierta(a) as abierta
      from (select r.id from recientes r union select s.id from suyas s) i
      join public.cirugias a on a.id = i.id and a.servicio_id = v_servicio
      left join public.cirugia_urgencias w on w.cirugia_id = a.id and w.servicio_id = v_servicio and w.anulada_en is null
       and not exists (select from public.cirugia_suspensiones x where x.servicio_id = v_servicio and x.cirugia_id = a.id
                          and x.tipo = 'suspendida' and x.anulada_en is null)
  ), cierres as materialized (
    -- Cada cierre que ha tenido, con el rato en que valió y la guardia de la hora que dice.
    select t.id, z.desde, z.hasta, z.dice,
           app.dia_de_guardia_de(v_servicio, coalesce(z.entrada, t.entrada_en, z.salida)) as dia
      from todas t
     cross join lateral (
       select a.cerrada_en as desde, 'infinity'::timestamptz as hasta, app.lo_que_dice_el_cierre(a) as dice,
              a.entrada_quirofano as entrada, a.salida_quirofano as salida
         from public.cirugias a where a.id = t.id and a.servicio_id = v_servicio and a.estado = 'realizada'
       union all
       select y.cerrada_en, x.anulado_en, app.lo_que_dice_el_cierre(y), y.entrada_quirofano, y.salida_quirofano
         from public.cirugia_cierres_anulados x, jsonb_populate_record(null::public.cirugias, x.cierre) y
        where x.cirugia_id = t.id and x.servicio_id = v_servicio) z
  ), dichas as materialized (
    -- Lo último que una entrega ya hecha dijo de su cierre: la de su guardia o, si esa no se hizo, otra posterior.
    select distinct on (z.id) z.id, z.dice
      from cierres z
      join public.entregas_guardia e
        on e.servicio_id = v_servicio and e.cierre = 'guardia' and e.relevo <> p_corte and (v_hecha is null or e.entregada_en < v_hecha)
       and e.entregada_en >= z.desde and e.entregada_en < z.hasta
       and (e.relevo = z.dia + 1 or (e.relevo > z.dia + 1 and app.entrega_resuelta(v_servicio, z.dia + 1, e.entregada_en)))
     order by z.id, e.entregada_en desc
  ), conjunto as (
    select s.id, s.situacion, false as anterior, p_corte - 1 as dia, d.id is not null as corregida
      from suyas s left join dichas d on d.id = s.id
    union all
    -- De guardias anteriores: todo lo que la suya ya no puede enseñar y ninguna entrega hecha ha dicho. La que se cerró
    -- otra vez sale solo si su cierre dice algo distinto de lo que ya se dijo, y sale como corregida.
    select t.id, case t.estado when 'realizada' then 'realizada' else 'programada' end, true, k.dia, k.corregida
      from todas t
     cross join lateral (
       select z.dia, z.desde as registro, d.id is not null as corregida
         from cierres z left join dichas d on d.id = z.id
        where z.id = t.id and z.desde <= v_en and z.hasta > v_en and (d.id is null or d.dice is distinct from z.dice)
       union all
       -- La urgencia que entonces seguía sin cerrar.
       select g.dia, t.solicitada_en, false
         from (select app.dia_de_guardia_de(v_servicio, coalesce(
                        (select p.inicio from public.programaciones_quirofano p
                          where p.cirugia_id = t.id and p.servicio_id = v_servicio and p.liberada_en is null and t.estado <> 'realizada'), t.entrada_en)) as dia) g
        where t.entrada_en is not null and t.solicitada_en <= v_en
          and (t.estado = 'realizada' or (t.estado in ('programada', 'en_cola') and t.abierta))
          and not exists (select from cierres z where z.id = t.id and z.desde <= v_en and z.hasta > v_en)
          and not exists (select from public.entregas_guardia e
                           where e.servicio_id = v_servicio and e.cierre = 'guardia' and e.relevo <> p_corte
                             and (v_hecha is null or e.entregada_en < v_hecha) and t.solicitada_en <= e.entregada_en
                             and (e.relevo = g.dia + 1
                                  or (e.relevo > g.dia + 1 and app.entrega_resuelta(v_servicio, g.dia + 1, e.entregada_en))))) k
     where k.dia < p_corte - 1 and k.registro > v_buscar and app.entrega_resuelta(v_servicio, k.dia + 1, v_en)
       and not exists (select from suyas s where s.id = t.id and s.situacion <> 'suspendida')
  )
  select c.id, est.id, k.anterior, h.entro,
         jsonb_build_object(
           'cirugia_id', c.id,
           'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                     app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
           'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                                              c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
           'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml, 'paciente_estable', c.paciente_estable,
           'cirujano', (select m.nombre_completo from public.personal m
                         where m.id = c.cirujano_id and m.servicio_id = v_servicio),
           'entrada_quirofano', case k.situacion when 'realizada' then coalesce(c.entrada_quirofano, u.entrada_en) else u.entrada_en end,
           'salida_quirofano', c.salida_quirofano,
           'sala', (select sa.nombre from public.programaciones_quirofano p
                      join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p.unidad_id
                     where p.cirugia_id = c.id and p.servicio_id = v_servicio and p.liberada_en is null),
           'complicaciones', c.complicaciones, 'complicaciones_texto', c.complicaciones_texto,
           'sin_cerrar', k.situacion <> 'realizada', 'corregida', k.corregida),
         jsonb_build_object(
           'nombre', pa.nombre_completo, 'cama', est.cama,
           'guardia', case when k.anterior then jsonb_build_object('dia', k.dia,
                        'nombre', (select g.nombre from app.guardia_del_dia(v_servicio, k.dia) g)) end)
    from conjunto k
    join public.cirugias c on c.id = k.id and c.servicio_id = v_servicio
    join public.pacientes pa on pa.id = c.paciente_id and pa.unidad_id = c.unidad_id
    left join public.cirugia_urgencias u
      on u.cirugia_id = c.id and u.servicio_id = v_servicio and u.anulada_en is null
     and not exists (select from public.cirugia_suspensiones s
                      where s.servicio_id = v_servicio and s.cirugia_id = c.id and s.tipo = 'suspendida' and s.anulada_en is null)
   cross join lateral (select case k.situacion when 'realizada' then coalesce(c.entrada_quirofano, u.entrada_en, c.salida_quirofano)
                                               when 'programada' then u.entrada_en end) h (entro)
    -- La tarjeta en que sale: su internamiento o, si no se ligó, el del mismo paciente. Los de la guardia aunque ya
    -- hayan egresado (0969).
    left join lateral (
      select e.id, e.cama from public.estancias e
       where e.servicio_id = v_servicio and (e.id = c.estancia_id or e.paciente_id = c.paciente_id)
         and e.invalidada_en is null and e.egreso_tipo is distinct from 'registro_invalido'
         and (e.egreso_en is null or e.egreso_en >= v_desde)
       order by (e.id = c.estancia_id) desc nulls last, e.ingreso_en desc, e.id limit 1) est on true
   where h.entro is not null;
end $$;
revoke all on function app.cirugias_de_la_entrega(date) from public, anon, service_role;
grant execute on function app.cirugias_de_la_entrega(date) to authenticated;

-- ── «Qué vigilar» de un corte; el de quien mira, desde su versión vigente (0592) ───────────────────
create function app.vigilar_del_corte(p_corte date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '{}'::jsonb;
  end if;
  return coalesce((
    select jsonb_object_agg(v.estancia_id::text, jsonb_build_object(
             'etiquetas', to_jsonb(v.etiquetas), 'texto', v.texto,
             'por', (select p.nombre_completo from public.personal p
                      where p.id = v.escrito_por and p.servicio_id = v.servicio_id),
             'en', v.actualizado_en))
      from public.entrega_vigilar v
     where v.servicio_id = v_servicio and v.relevo = p_corte
       and (cardinality(v.etiquetas) > 0 or v.texto is not null)), '{}'::jsonb);
end $$;
revoke all on function app.vigilar_del_corte(date) from public, anon, service_role;
grant execute on function app.vigilar_del_corte(date) to authenticated;

create or replace function app.vigilar_del_relevo() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  return app.vigilar_del_corte((select x.corte from app.relevo_para(v_servicio, app.personal_actual(), now()) x));
end $$;

-- ── La entrega de un corte, desde su versión vigente (1313) ────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.entrega_de_guardia_en(p_corte date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), g as (
  select p.desde, p.desde + interval '24 hours' as hasta, p_corte as corte
    from (select app.guardia_desde() as desde) p where p_corte is null
  union all
  select app.inicio_del_dia_de_guardia(p_corte - 1), app.inicio_del_dia_de_guardia(p_corte), p_corte where p_corte is not null
), vig as (
  select app.vigilar_del_corte(p_corte) as m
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
), operadas as materialized (
  -- 1403 · Las del conjunto de «Cómo va la guardia», cada una con el internamiento en cuya tarjeta sale.
  select x.* from app.cirugias_de_la_entrega(p_corte) x
), posoperados as materialized (
  -- Uno por paciente, con todas sus cirugías de la guardia en orden de entrada (1403) o, si la suya no está
  -- registrada, por su ingreso posquirúrgico (0969). «cirugia_guardia» es la última: la leen las pantallas de antes.
  select o.estancia_id as id, max(o.entro) as entrada_quirofano,
         jsonb_build_object(
           'cirugias_guardia', jsonb_agg(o.datos order by o.entro, o.cirugia_id),
           'cirugia_guardia', (array_agg(o.datos order by o.entro desc, o.cirugia_id desc))[1]
             - array['entrada_quirofano', 'salida_quirofano', 'sala', 'complicaciones', 'complicaciones_texto', 'sin_cerrar', 'corregida']) as extra
    from operadas o
   where o.estancia_id is not null and not o.anterior
   group by o.estancia_id
  union all
  select e.id, e.ingreso_en, '{}'::jsonb
    from rel e
   where e.via_ingreso = 'posquirurgico'
     and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
     and not exists (select from operadas o where o.estancia_id = e.id and not o.anterior)
     -- 1313 · Si la cirugía por la que ingresó está registrada, sale en la guardia en que entró, no en la del ingreso.
     and not exists (
       select from public.cirugias c
         left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id and u.anulada_en is null
        where c.servicio_id = e.servicio_id and c.estado <> 'cancelada'
          and (c.estancia_id = e.id
               or (c.estancia_id is null and c.paciente_id = e.paciente_id
                   and coalesce(c.entrada_quirofano, u.entrada_en) > e.ingreso_en - interval '72 hours'))
          -- 1403 · Es la que ya había entrado al INGRESAR; la reoperación de después no lo es, aunque el ingreso se
          -- capture tarde…
          and (u.entrada_en <= e.ingreso_en
               or (c.estado = 'realizada'
                   and coalesce(c.entrada_quirofano, u.entrada_en, c.salida_quirofano) <= e.ingreso_en)
               -- …o la que ya estaba registrada cuando se capturó el ingreso y se ligó a él, aunque diga otra entrada.
               or (c.estancia_id = e.id and (u.id is not null or c.estado = 'realizada')
                   and coalesce(u.solicitada_en, c.creado_en) <= e.creado_en)))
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
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.cierre is null) fa on true
    cross join lateral (
      select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
             count(*) as n
        from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.cierre = 'regreso'
         and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
   where fa.salio_en is not null or fg.n > 0
), laboratorios as materialized (
  select e.id, e.cama, e.ingreso_en, lg.lista
    from act e
    cross join lateral (
      select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
        from public.laboratorios_personalizados l
       where l.estancia_id = e.id and l.servicio_id = e.servicio_id and l.anulado_en is null
         and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
         and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
   where lg.lista is not null
), programados as materialized (
  -- Todos los que se operan el día que empieza (la fecha del corte); las recomendaciones llegan
  -- ya escritas, como «qué vigilar» (0452, 0466).
  select e.* from act e
   where exists (select from public.cirugias c
                   join public.cirugia_preparacion cp on cp.cirugia_id = c.id and cp.servicio_id = c.servicio_id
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
    join public.estancias e on e.id = f.estancia_id and e.servicio_id = (select id from s)
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_local(desde, app.zona_horaria_sesion()),
                                        'desde', desde, 'hasta', hasta, 'corte', corte) from g),
  'generado_en', now(),
  -- 1403 · La cuenta de «Cómo va la guardia», con sus mismas palabras, y las que no van en la tarjeta de un paciente:
  -- quien no se internó y las de guardias anteriores que ninguna entrega ha dicho.
  'cirugias', app.cirugias_de_la_guardia(p_corte - 1) - array['lista', 'programadas', 'suspendidas'],
  'cirugias_aparte', coalesce((select jsonb_agg(o.datos || o.quien order by o.anterior desc, o.entro, o.cirugia_id)
                                 from operadas o where o.anterior or o.estancia_id is null), '[]'::jsonb),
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
revoke all on function app.entrega_de_guardia_en(date) from public, anon, service_role;
grant execute on function app.entrega_de_guardia_en(date) to authenticated;

-- La de quien mira, como siempre.
create or replace function app.entrega_de_guardia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.entrega_de_guardia_en((select p.corte from app.periodo_de_la_entrega() p))
$$;

-- ── La otra entrega que le hicieron a su guardia ───────────────────────────────────────────────────
-- La cerrada, sin acuse y dirigida a la guardia de esta persona que NO es la que ve como suya: la tardía del día de
-- guardia de ahora, o la del relevo siguiente cuando ve la que se debe. Solo mientras app.fn_acusar_entrega la acepta.
create function app.relevo_por_recibir(p_servicio uuid, p_persona uuid, p_instante timestamptz) returns date
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_dia date := app.dia_de_guardia_de(p_servicio, p_instante);
  v_suyo date;
  v_otro date;
  r public.entregas_guardia;
begin
  if p_servicio is null or p_persona is null then
    return null;
  end if;
  select x.corte into v_suyo from app.relevo_para(p_servicio, p_persona, p_instante) x;
  v_otro := case when v_suyo = v_dia then v_dia + 1 else v_dia end;
  r := app.entrega_del_relevo(p_servicio, v_otro);
  if r.id is null or r.relevo is null or not (r.tarde or v_otro > v_dia)
     or not app.es_de_la_guardia(p_servicio, p_persona, r.guardia_recibe_id, r.relevo)
     or exists (select from public.acuses_entrega a where a.entrega_id = r.id and a.servicio_id = p_servicio) then
    return null;
  end if;
  return v_otro;
end $$;
revoke all on function app.relevo_por_recibir(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

create function app.estado_por_recibir(p_servicio uuid, p_persona uuid, p_instante timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_corte date := app.relevo_por_recibir(p_servicio, p_persona, p_instante);
  r public.entregas_guardia;
begin
  if v_corte is null then
    return null;
  end if;
  r := app.entrega_del_relevo(p_servicio, v_corte);
  return jsonb_build_object(
    'corte', v_corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = r.guardia_entrega_id and g.servicio_id = p_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = r.guardia_recibe_id and g.servicio_id = p_servicio),
    'corte_en', app.inicio_de_guardia(p_servicio, v_corte),
    'inicio', app.inicio_entrega(p_servicio, v_corte),
    'limite', app.limite_entrega(p_servicio, v_corte),
    'hasta', app.fin_de_la_entrega(p_servicio, v_corte),
    'puedo_cerrar', false,
    'puedo_recibir', true,
    'cerrada', app.entrega_guardia_json(r));
end $$;
revoke all on function app.estado_por_recibir(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- app.estado_entrega, desde su versión vigente (0592).
CREATE OR REPLACE FUNCTION app.estado_entrega()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
  v_relevo record;
  v_yo uuid;
  v_inicio timestamptz;
  v_limite timestamptz;
  v_hasta timestamptz;
  v_corte_en timestamptz;
  v_cierra text;
  v_puedo boolean;
  v_recibir boolean := false;
  v_debe date;
  v_debe_entrega uuid;
  v_debe_recibe uuid;
  r public.entregas_guardia;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  select * into v_relevo from app.relevo_para(v_servicio, v_yo, v_ahora);
  r := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  v_inicio := app.inicio_entrega(v_servicio, v_relevo.corte);
  v_limite := app.limite_entrega(v_servicio, v_relevo.corte);
  v_hasta := app.fin_de_la_entrega(v_servicio, v_relevo.corte);
  v_corte_en := app.inicio_de_guardia(v_servicio, v_relevo.corte);
  v_cierra := case when v_relevo.entrega is not null
                   then app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) end;
  -- La misma regla que exige app.fn_entregar_guardia.
  v_puedo := r.id is null and v_ahora >= v_inicio and v_ahora < v_hasta
             and v_relevo.recibe is not null and v_relevo.entrega is not null
             and app.puede_cerrar_relevo(v_servicio, v_yo, v_relevo.corte);
  -- La misma regla que exige app.fn_acusar_entrega.
  if r.id is not null
     and not exists (select from public.acuses_entrega a
                      where a.entrega_id = r.id and a.servicio_id = v_servicio) then
    v_recibir := app.es_de_la_guardia(v_servicio, v_yo, r.guardia_recibe_id, r.relevo);
  end if;
  -- La guardia que se debe: la que pinta la nota roja y congela el cuadro, para todos.
  v_debe := app.relevo_que_se_debe(v_servicio, v_ahora);
  if v_debe is not null then
    select g.guardia_id into v_debe_entrega from app.guardia_del_dia(v_servicio, v_debe - 1) g;
    select g.guardia_id into v_debe_recibe from app.guardia_del_dia(v_servicio, v_debe) g;
  end if;
  return jsonb_build_object(
    'corte', v_relevo.corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = v_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = v_relevo.recibe and g.servicio_id = v_servicio),
    'inicio', v_inicio,
    'limite', v_limite,
    'hasta', v_hasta,
    'corte_en', v_corte_en,
    'antes_de_hora', r.id is null and v_ahora < v_inicio,
    'tarde', r.id is null and v_ahora > v_limite and v_ahora < v_hasta,
    'vencida', r.id is null and v_ahora >= v_hasta,
    'atrasada', v_debe is not null,
    'debe', case when v_debe is not null then jsonb_build_object(
              'corte', v_debe,
              'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                           where g.id = v_debe_entrega and g.servicio_id = v_servicio),
              'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                          where g.id = v_debe_recibe and g.servicio_id = v_servicio),
              'desde', app.inicio_de_guardia(v_servicio, v_debe),
              'hasta', app.fin_de_la_entrega(v_servicio, v_debe),
              'limite', app.limite_entrega(v_servicio, v_debe),
              'tarde', v_ahora > app.limite_entrega(v_servicio, v_debe),
              'con_residentes', app.relevo_con_residentes(v_servicio, v_debe, v_debe_entrega, v_debe_recibe),
              'es_la_mia', v_relevo.corte = v_debe) end,
    'con_residentes', app.relevo_con_residentes(v_servicio, v_relevo.corte, v_relevo.entrega, v_relevo.recibe),
    'cierra', v_cierra,
    'puedo_cerrar', coalesce(v_puedo, false),
    'puedo_recibir', coalesce(v_recibir, false),
    'puedo_dar_por_entregada', v_debe is not null and app.es_jefe(),
    'cerrada', case when r.id is not null then app.entrega_guardia_json(r) end,
    -- 1403 · La otra entrega que le hicieron a su guardia y todavía puede acusar (la tardía, junto a la propia).
    'por_recibir', app.estado_por_recibir(v_servicio, v_yo, v_ahora));
end $function$;

-- Lo que la pantalla enseña de esa otra entrega además de los pacientes: su gente y sus egresos.
create function app.datos_por_recibir() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_estado jsonb;
  v_corte date;
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return null;
  end if;
  v_estado := app.estado_por_recibir(v_servicio, app.personal_actual(), now());
  if v_estado is null then
    return null;
  end if;
  v_corte := (v_estado ->> 'corte')::date;
  v_desde := app.inicio_de_guardia(v_servicio, v_corte - 1);
  v_hasta := app.inicio_de_guardia(v_servicio, v_corte);
  return jsonb_build_object(
    'corte', v_corte,
    'guardia', app.guardia_en(v_hasta) || jsonb_build_object('entrega', v_estado),
    'egresos', jsonb_build_object('dia', v_corte - 1, 'zona', app.zona_horaria_sesion(), 'desde', v_desde, 'hasta', v_hasta,
                                  'generado_en', now(), 'egresos', app.egresos_entre(v_servicio, v_desde, v_hasta)));
end $$;
revoke all on function app.datos_por_recibir() from public, anon, service_role;
grant execute on function app.datos_por_recibir() to authenticated;

-- Todo junto, con las políticas de quien mira; null si no hay ninguna que recibir aparte de la suya.
create function app.entrega_por_recibir() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select d.j || jsonb_build_object('entrega', app.entrega_de_guardia_en((d.j ->> 'corte')::date))
    from (select app.datos_por_recibir() as j) d
   where d.j is not null
$$;
revoke all on function app.entrega_por_recibir() from public, anon, service_role;
grant execute on function app.entrega_por_recibir() to authenticated;
