-- 1464 · Piso: egresar a quien tiene cirugía programada (docs/especificacion/egresar-con-cirugia.md, pedido 2026-12-26-72).
-- Ángel, 26-dic: «si un paciente programado se egresa por alguna cuestión, que se quite la cirugía».
--
--  · app.cirugias_para_egreso: qué cirugía tiene, para la alerta (lo mismo que app.egreso_cirugias, 1424, que es interna).
--  · fn_egresar_censo y fn_egresar_cambio_servicio reciben p_cirugia {motivo, detalle, vistas: [{cirugia_id, sala, fecha, hora}]}.
--    En todo egreso, y solo cuando de verdad se va, quitan su cirugía (app.egreso_quitar_cirugias) en el mismo guardado, todo o
--    nada, y contestan en «quirofano» qué se quitó. Un egreso repetido no vuelve a quitar.
--  · Con ambulancia que todavía no está no se quita nada, pero el motivo queda guardado (estancia_estados.egreso_previsto) para no
--    volver a preguntarlo cuando se vaya. Vive en el renglón abierto de su alta demorada: al deshacerla, al cancelar el alta o al
--    cambiar de estado, ese renglón se cierra y ya no cuenta. Corregirlo es volver a guardarlo.
--  · El motivo lo dice el tipo de egreso (defunción, traslado, alta voluntaria, otro servicio); el «alta» lo pide: ya no se quiere
--    operar, ya no necesita cirugía u otra causa.
--  · La que sigue en lista de espera, sin fecha, cuenta igual: pide motivo, queda cancelada y al deshacer vuelve a la lista.
--  · Si tiene una cirugía que la pantalla no enseñó, la que enseñó ya no está, o cambió de día, hora o sala, no se guarda y se dice.
--  · Deshacer: app.fn_regresar_al_censo hace lo que hacía fn_deshacer_egreso, regresa la cirugía (app.egreso_regresar_cirugias) y
--    contesta qué pasó con ella. fn_deshacer_egreso la llama y contesta lo de siempre: ningún «Deshacer» deja la cirugía fuera.
--  · El protocolo que sigue abierto se cierra también con «Ya no se quiere operar» y «Otra causa».
--
-- Varias unidades: el servicio sale de la sesión en la primera línea y todo se busca dentro de él.

create or replace function app.texto_sin_cirugia(motivo text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case motivo
           when 'manejo_conservador' then 'Manejo conservador (no se opera)'
           when 'alta_voluntaria' then 'Alta voluntaria'
           when 'traslado' then 'Traslado a otra unidad'
           when 'no_quiere' then 'Ya no se quiere operar'
           when 'otra_causa' then 'Otra causa'
         end
$$;

alter table public.estancia_estados add column egreso_previsto jsonb
  constraint estancia_estados_egreso_previsto_check
  check (egreso_previsto is null or estado = 'alta_demorada' and jsonb_typeof(egreso_previsto) = 'object');
comment on column public.estancia_estados.egreso_previsto is
  'Alta demorada sin ambulancia de quien tiene cirugía programada: el motivo del egreso, ya dicho {motivo, detalle, destino, vistas, por, en} (1464)';

-- Lo que se veía de cada cirugía: para saber si es la misma y en el mismo lugar.
create function app.egreso_vistas(p_cirugias jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('cirugia_id', c -> 'cirugia_id', 'sala', c -> 'sala', 'fecha', c -> 'fecha',
                                               'hora', c -> 'hora') order by c ->> 'cirugia_id'), '[]')
    from jsonb_array_elements(p_cirugias) c
$$;

-- El motivo ya dicho, si sigue en alta demorada.
create function app.egreso_previsto(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  return (select h.egreso_previsto from public.estancia_estados h
           where h.estancia_id = p_estancia and h.servicio_id = v_servicio and h.hasta is null and h.estado = 'alta_demorada');
end $$;

create function app.cirugias_para_egreso(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_leido jsonb;
  v_previsto jsonb;
begin
  if not exists (select from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio) then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  v_leido := app.egreso_cirugias(p_estancia);
  v_previsto := app.egreso_previsto(p_estancia);
  -- «igual»: su cirugía sigue como cuando se dijo el motivo; si no, se vuelve a avisar.
  return v_leido || jsonb_build_object('previsto', (v_previsto - 'vistas' - 'por')
    || jsonb_build_object('igual', v_previsto -> 'vistas' = app.egreso_vistas(v_leido -> 'cirugias')));
end $$;
comment on function app.cirugias_para_egreso(uuid) is 'Las cirugías abiertas de quien se va a egresar y el motivo ya dicho, para la alerta (1464)';
revoke all on function app.cirugias_para_egreso(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cirugias_para_egreso(uuid) to authenticated;

-- Rechaza si alguna de estas cirugías no es de las que se veían, o ya no está en el mismo lugar. Sin «vistas» no compara.
create function app.egreso_revisar_vistas(p_cirugias jsonb, p_cirugia jsonb) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_cirugia ? 'vistas' and exists (
    select from jsonb_array_elements(p_cirugias) c
     where not (p_cirugia -> 'vistas') @> jsonb_build_array(jsonb_build_object(
       'cirugia_id', c -> 'cirugia_id', 'sala', c -> 'sala', 'fecha', c -> 'fecha', 'hora', c -> 'hora'))) then
    raise exception 'Su cirugía programada cambió mientras lo egresabas. No se guardó nada: revísala y vuelve a confirmar'
      using errcode = 'P0001', hint = 'cirugia_cambio', detail = jsonb_build_object('cirugias', p_cirugias)::text;
  end if;
end $$;

-- Antes de egresar: lo que se veía y el motivo. Contesta el motivo como lo conoce Quirófano; nulo si no tiene cirugía.
create function app.egreso_motivo_cirugia(e public.estancias, p_tipo public.tipo_egreso, p_cirugia jsonb) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cirugias jsonb;
  v_motivo text := case when p_tipo = 'alta' then p_cirugia ->> 'motivo' else p_tipo::text end;
  v_previsto jsonb := app.egreso_previsto(e.id);
begin
  if e.servicio_id is distinct from v_servicio then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  v_cirugias := app.egreso_cirugias(e.id) -> 'cirugias';
  -- La que se veía y ya no está (la quitaron, la cerraron o la suspendieron): también se dice.
  if exists (select from jsonb_array_elements(p_cirugia -> 'vistas') x
              where not v_cirugias @> jsonb_build_array(jsonb_build_object('cirugia_id', x -> 'cirugia_id'))) then
    raise exception 'Su cirugía programada cambió mientras lo egresabas. No se guardó nada: revísala y vuelve a confirmar'
      using errcode = 'P0001', hint = 'cirugia_cambio', detail = jsonb_build_object('cirugias', v_cirugias)::text;
  end if;
  if v_cirugias = '[]' then
    return null;
  end if;
  perform app.egreso_revisar_vistas(v_cirugias, p_cirugia);
  -- Su material, si la pantalla dice cuál enseñaba: también se cancela.
  if exists (select from jsonb_array_elements(p_cirugia -> 'vistas') x
               join jsonb_array_elements(v_cirugias) c on c -> 'cirugia_id' = x -> 'cirugia_id'
              where x ? 'material' and x -> 'material' is distinct from c -> 'material') then
    raise exception 'El material de su cirugía cambió mientras lo egresabas. No se guardó nada: revísalo y vuelve a confirmar'
      using errcode = 'P0001', hint = 'cirugia_cambio', detail = jsonb_build_object('cirugias', v_cirugias)::text;
  end if;
  if p_tipo = 'alta' and v_motivo is null then
    raise exception 'Tiene cirugía programada: elige el motivo del egreso' using errcode = 'P0001', hint = 'falta_motivo_cirugia';
  end if;
  if p_tipo = 'alta' and v_motivo not in ('no_quiere', 'no_necesita', 'otra') then
    raise exception 'Elige el motivo del egreso' using errcode = '22023', hint = 'motivo';
  end if;
  if v_motivo = 'otra' and length(trim(coalesce(p_cirugia ->> 'detalle', ''))) not between 1 and 300 then
    raise exception 'Escribe la causa, de hasta 300 letras' using errcode = '22023', hint = 'detalle';
  end if;
  -- Otra persona ya había dicho otro motivo y esta pantalla no lo enseñó. Repetir lo mismo no es otro motivo.
  if p_cirugia ? 'previsto' and v_previsto ->> 'en' is distinct from p_cirugia ->> 'previsto'
     and (v_previsto ->> 'motivo', v_previsto ->> 'detalle')
         is distinct from (v_motivo, case when v_motivo = 'otra' then trim(p_cirugia ->> 'detalle') end)
     and v_previsto is not null then
    raise exception 'Otra persona cambió el motivo del egreso. No se guardó nada: revísalo y vuelve a confirmar'
      using errcode = 'P0001', hint = 'motivo_cambio';
  end if;
  return v_motivo;
end $$;

-- Todavía sin ambulancia: el motivo se guarda con su alta demorada. Sin cirugía, se quita el que hubiera. Repetido, no se toca.
create function app.egreso_guardar_motivo(e public.estancias, p_motivo text, p_detalle text, p_destino text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_nuevo jsonb;
begin
  if p_motivo is not null then
    v_nuevo := jsonb_build_object('motivo', p_motivo, 'detalle', case when p_motivo = 'otra' then trim(p_detalle) end,
      'destino', p_destino, 'vistas', app.egreso_vistas(app.egreso_cirugias(e.id) -> 'cirugias'));
  end if;
  update public.estancia_estados h
     set egreso_previsto = v_nuevo || jsonb_build_object('por', app.personal_actual(), 'en', clock_timestamp())
   where h.estancia_id = e.id and h.servicio_id = v_servicio and h.hasta is null and h.estado = 'alta_demorada'
     and (h.egreso_previsto - 'por' - 'en') is distinct from v_nuevo;
end $$;

revoke all on function app.egreso_vistas(jsonb), app.egreso_previsto(uuid),
  app.egreso_guardar_motivo(public.estancias, text, text, text), app.egreso_revisar_vistas(jsonb, jsonb),
  app.egreso_motivo_cirugia(public.estancias, public.tipo_egreso, jsonb) from public, anon, authenticated, service_role;

-- ── La que no tiene lugar (acordado con Quirófano) ──────────────────────────────
-- Leer y quitar (1424) solo tomaban la que ya tenía fecha: la de lista de espera seguía «en espera» después del alta. Se cambia en
-- esas dos funciones y no en app.cirugia_abierta, que en el resto del sistema sí quiere decir «con fecha» o urgencia.
-- Por cada cirugía: con lugar vivo queda «suspendida»; sin él, «cancelada» (nada se suspendió, y no suma en veces_suspendida). La
-- causa es la del egreso en las dos. Por defunción, todas «cancelada», como antes.
do $$
declare
  v record;
  d text;
begin
  for v in select f, array_agg(antes order by o) as antes, array_agg(despues order by o) as despues from (values
      (1, 'app.egreso_cirugias(uuid)', 'app.cirugia_abierta(c)', '(c.estado = ''en_cola'' or app.cirugia_abierta(c))'),
      (2, 'app.egreso_quitar_cirugias(uuid, text, text)', 'app.cirugia_abierta(x)', '(x.estado = ''en_cola'' or app.cirugia_abierta(x))'),
      (3, 'app.egreso_quitar_cirugias(uuid, text, text)',
       'v_tipo text := case when p_motivo = ''defuncion'' then ''cancelada'' else ''suspendida'' end;', 'v_tipo text;'),
      (4, 'app.egreso_quitar_cirugias(uuid, text, text)', E'    p := app.programacion_viva_de(c);\n',
       E'    p := app.programacion_viva_de(c);\n'
       || E'    -- 1464 · Sin lugar no hay nada que suspender: se cancela.\n'
       || E'    v_tipo := case when p_motivo = ''defuncion'' or p.id is null then ''cancelada'' else ''suspendida'' end;\n')) x (o, f, antes, despues)
    group by f loop
    d := pg_get_functiondef(v.f::regprocedure);
    for i in 1 .. cardinality(v.antes) loop
      if (length(d) - length(replace(d, v.antes[i], ''))) / length(v.antes[i]) <> 1 then
        raise exception '1464: % cambió; revisa cómo toma la cirugía sin lugar: %', v.f, v.antes[i];
      end if;
      d := replace(d, v.antes[i], v.despues[i]);
    end loop;
    execute d;
  end loop;
end $$;
alter table public.cirugia_suspensiones
  drop constraint cirugia_suspensiones_check,
  add constraint cirugia_suspensiones_check check (
    case when causa = 'defuncion' or egreso_estancia_id is null then causa = any (app.causas_de(tipo))
         else (tipo = 'suspendida' or tipo = 'cancelada' and programacion_id is null)
              and causa in ('egreso_no_quiere', 'egreso_alta_voluntaria', 'egreso_no_necesita',
                            'egreso_traslado', 'egreso_cambio_servicio', 'egreso_otra') end);

-- ── Las funciones del egreso ───────────────────────────────────────────────────
-- Cada una parte de su versión vigente, sea cual sea su firma: p_cirugia va al final. Si el texto donde entra ya no está, o está
-- dos veces, la migración se detiene. p_cambios: pares {antes, después}.
create function pg_temp.cambiar(p_nombre text, p_cambios text[], p_nueva text default null) returns void language plpgsql as $$
declare
  v_fn regprocedure;
  v_comentario text;
  d text;
begin
  select p.oid::regprocedure, pg_get_functiondef(p.oid), obj_description(p.oid, 'pg_proc') into strict v_fn, d, v_comentario
    from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = p_nombre;
  for i in 1 .. array_length(p_cambios, 1) loop
    if (length(d) - length(replace(d, p_cambios[i][1], ''))) / length(p_cambios[i][1]) <> 1 then
      raise exception '1464: app.% cambió; revisa dónde entra la cirugía: %', p_nombre, p_cambios[i][1];
    end if;
    d := replace(d, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  if p_nueva is null then
    execute format('drop function %s', v_fn);
  end if;
  execute d;
  select p.oid::regprocedure into strict v_fn
    from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = coalesce(p_nueva, p_nombre);
  execute format('revoke all on function %s from public, anon, authenticated, service_role', v_fn);
  execute format('grant execute on function %s to authenticated', v_fn);
  execute format('comment on function %s is %L', v_fn, v_comentario);
end $$;

select pg_temp.cambiar('fn_egresar_censo', array[
  [E')\n RETURNS jsonb', E', p_cirugia jsonb DEFAULT NULL::jsonb)\n RETURNS jsonb'],
  [E'  v_antes public.estancia_egresos_deshechos;\n',
   E'  v_antes public.estancia_egresos_deshechos;\n  v_motivo_cirugia text;\n  v_quirofano jsonb;\n'],
  [E'  -- Necesita ambulancia y no está: alta demorada',
   E'  -- 1464 · Su cirugía programada: la que se veía, y con motivo.\n'
   || E'  v_motivo_cirugia := app.egreso_motivo_cirugia(e, p_tipo, p_cirugia);\n\n'
   || E'  -- Necesita ambulancia y no está: alta demorada'],
  [E'    return jsonb_build_object(''estancia_id'', e.id, ''egresado'', false,',
   E'    -- 1464 · El motivo ya dicho, para no volver a preguntarlo cuando se vaya.\n'
   || E'    perform app.egreso_guardar_motivo(e, v_motivo_cirugia, p_cirugia ->> ''detalle'', v_destino);\n'
   || E'    return jsonb_build_object(''estancia_id'', e.id, ''egresado'', false,'],
  [E'  return jsonb_build_object(''estancia_id'', e.id, ''egresado'', true, ''repetido'', false, ''estado'', e.estado,\n',
   E'  -- 1464 · Y se quita, en este mismo guardado; en todo egreso, que también saca de «Suspendidas».\n'
   || E'  v_quirofano := app.egreso_quitar_cirugias(e.id, v_motivo_cirugia, case when v_motivo_cirugia = ''otra'' then p_cirugia ->> ''detalle'' end);\n'
   || E'  if v_motivo_cirugia is not null then\n'
   || E'    perform app.egreso_revisar_vistas(v_quirofano -> ''quitadas'', p_cirugia);\n'
   || E'  end if;\n'
   || E'  return jsonb_build_object(''estancia_id'', e.id, ''egresado'', true, ''repetido'', false, ''estado'', e.estado,\n'
   || E'                            ''quirofano'', v_quirofano,\n']]);

select pg_temp.cambiar('fn_egresar_cambio_servicio', array[
  [E')\n RETURNS jsonb', E', p_cirugia jsonb DEFAULT NULL::jsonb)\n RETURNS jsonb'],
  ['p_clave => p_clave', 'p_clave => p_clave, p_cirugia => p_cirugia']]);

-- ── Deshacer ───────────────────────────────────────────────────────────────────
select pg_temp.cambiar('fn_deshacer_egreso', array[
  ['FUNCTION app.fn_deshacer_egreso(', 'FUNCTION app.fn_regresar_al_censo('],
  [E')\n RETURNS estancias', E')\n RETURNS jsonb'],
  [E'      return v_e;\n', E'      return jsonb_build_object(''estancia_id'', v_e.id, ''cama'', v_e.cama);\n'],
  [E'  return v_e;\nend $function$',
   E'  -- 1464 · Al final, con el paciente ya en el censo: su cirugía, si su lugar sigue libre.\n'
   || E'  return jsonb_build_object(''estancia_id'', v_e.id, ''cama'', v_e.cama, ''quirofano'', app.egreso_regresar_cirugias(v_e.id));\nend $function$']],
  'fn_regresar_al_censo');

create or replace function app.fn_deshacer_egreso(p_estancia uuid, p_motivo text default null, p_egreso timestamptz default null,
                                                  p_de_otra_persona boolean default false) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
begin
  perform app.fn_regresar_al_censo(p_estancia, p_motivo, p_egreso, p_de_otra_persona);
  select * into v_e from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio;
  return v_e;
end $$;
