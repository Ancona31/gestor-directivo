do $$
declare d text; n text;
begin
  d := pg_get_functiondef('app.cola_piso()'::regprocedure);
  n := replace(d, 'FUNCTION app.cola_piso()', 'FUNCTION app.sim_cola_piso(p_solo uuid[])');
  n := replace(n, 'where x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null',
                  'where x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null and x.id = any(p_solo)');
  if n not like '%any(p_solo)%' then raise exception 'cola_piso cambió'; end if;
  execute n;
  d := pg_get_functiondef('app.ms_cola()'::regprocedure);
  n := replace(d, 'FUNCTION app.ms_cola()', 'FUNCTION app.sim_ms_cola(p_solo uuid[])');
  n := replace(n, 'app.cola_piso()', 'app.sim_cola_piso(p_solo)');
  n := replace(n, 'from app.cola_externa() y loop', 'from app.cola_externa() y where y.id = any(p_solo) loop');
  n := replace(n, 'with ordinality z (y, o) order by o loop
    v_ref', 'with ordinality z (y, o) where (y ->> ''cirugia_id'')::uuid = any(p_solo) or (y ->> ''estancia_id'')::uuid = any(p_solo) order by o loop
    v_ref');
  if (length(n) - length(replace(n, 'p_solo', ''))) / 6 <> 5 then raise exception 'ms_cola cambió: %', (length(n) - length(replace(n, 'p_solo', ''))) / 6; end if;
  execute n;
end $$;
create or replace function app.sim_ms_renglones(p_solo uuid[], p_dias date[]) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('cola', app.sim_ms_cola(p_solo),
    'dias', (select coalesce(jsonb_agg(app.ms_dias(app.ms_sesion_json(), d, d)), '[]') from unnest(p_dias) d))
$$;
grant execute on function app.sim_ms_renglones(uuid[], date[]) to authenticated;
