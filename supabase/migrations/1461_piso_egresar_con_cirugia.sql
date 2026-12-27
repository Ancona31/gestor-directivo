-- 1461 · Piso: egresar a quien tiene cirugía programada (docs/especificacion/egresar-con-cirugia.md, pedido 2026-12-26-72).
-- Ángel, 26-dic: «si un paciente programado se egresa por alguna cuestión, que se quite la cirugía».
--
--  · app.cirugias_para_egreso: qué cirugía tiene, para la alerta (lo mismo que app.egreso_cirugias, 1424, que es interna).
--  · fn_egresar_censo y fn_egresar_cambio_servicio reciben p_cirugia {motivo, detalle, vistas: [{cirugia_id, sala, fecha, hora}]}.
--    En todo egreso, y solo cuando de verdad se va, quitan su cirugía (app.egreso_quitar_cirugias) en el mismo guardado, todo o
--    nada, y contestan en «quirofano» qué se quitó. Con ambulancia que todavía no está no se quita nada. Un egreso repetido no
--    vuelve a quitar.
--  · El motivo lo dice el tipo de egreso (defunción, traslado, alta voluntaria, otro servicio); el «alta» lo pide: ya no se quiere
--    operar, ya no necesita cirugía u otra causa.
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

create function app.cirugias_para_egreso(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not exists (select from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio) then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  return app.egreso_cirugias(p_estancia);
end $$;
comment on function app.cirugias_para_egreso(uuid) is 'Las cirugías abiertas de quien se va a egresar, para la alerta (1461)';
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
  if p_tipo = 'alta' and v_motivo is null then
    raise exception 'Tiene cirugía programada: elige el motivo del egreso' using errcode = 'P0001', hint = 'falta_motivo_cirugia';
  end if;
  if p_tipo = 'alta' and v_motivo not in ('no_quiere', 'no_necesita', 'otra') then
    raise exception 'Elige el motivo del egreso' using errcode = '22023', hint = 'motivo';
  end if;
  return v_motivo;
end $$;

revoke all on function app.egreso_revisar_vistas(jsonb, jsonb),
  app.egreso_motivo_cirugia(public.estancias, public.tipo_egreso, jsonb) from public, anon, authenticated, service_role;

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
      raise exception '1461: app.% cambió; revisa dónde entra la cirugía: %', p_nombre, p_cambios[i][1];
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
  [E'  -- 0670 · El egreso cierra todo, también la VPA sin resultado',
   E'  -- 1461 · Su cirugía programada: la que se veía, y con motivo.\n'
   || E'  v_motivo_cirugia := app.egreso_motivo_cirugia(e, p_tipo, p_cirugia);\n\n'
   || E'  -- 0670 · El egreso cierra todo, también la VPA sin resultado'],
  [E'  return jsonb_build_object(''estancia_id'', e.id, ''egresado'', true, ''repetido'', false, ''estado'', e.estado,\n',
   E'  -- 1461 · Y se quita, en este mismo guardado; en todo egreso, que también saca de «Suspendidas».\n'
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
   E'  -- 1461 · Al final, con el paciente ya en el censo: su cirugía, si su lugar sigue libre.\n'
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
