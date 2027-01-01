select usuario as u, sesion as se from medicion.sesiones order by n limit 1 \gset
select json_build_object('sub',:'u','session_id',:'se','role','authenticated','aud','authenticated','is_anonymous',true)::text as j \gset
select set_config('request.jwt.claims',:'j',false) is not null;
select pg_stat_reset();
set track_functions='all'; grant select on pg_stat_user_functions to authenticated;
set role authenticated;
select length(app.:"f"()::text);
reset role; select pg_sleep(1.2);
select funcname, calls, round(total_time::numeric) tot, round(self_time::numeric) propio from pg_stat_user_functions where total_time>8 order by self_time desc limit 16;
