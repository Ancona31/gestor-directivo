-- Pruebas de 0826 (Acceso: salud del arranque). Dos unidades: A (la que se prueba) y B (la vecina).
-- · salud_acceso (solo service_role): cuántas unidades y cuántas sin dirección, en agregado; si la
--   tarea diaria está programada (sin pg_cron: no).
-- · salud_acceso_del_servicio (jefe o suplente; 42501 a los demás): si SU unidad tiene dirección,
--   la tarea y las fallas de clave de las últimas 24 h de SU servicio (nunca las de B).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000826' || n)::uuid $$;

insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 826'), (pg_temp.u('a2'), 'Hospital de prueba B 826');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno');
-- Dos fallas de clave en A (ayer por la noche y hoy) y una vieja; ninguna en B.
insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, tipo, detalle, ocurrido_en) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'pimienta_desconocida', 'prueba', now() - interval '20 hours'),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'pimienta_desconocida', 'prueba', now()),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'pimienta_desconocida', 'prueba', now() - interval '3 days');
-- Un boleto de A que Supabase no dejó canjear (429): lo apunta el servidor.
create temp table bol on commit drop as
  select app.emitir_boleto(pg_temp.u('c1'), 'pin', sha256('equipo-826'), 'Tel', null) as b;
grant select on bol to public;
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert has_function_privilege('service_role', 'app.salud_acceso()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.salud_acceso()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.salud_acceso()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.salud_acceso_del_servicio()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.salud_acceso_del_servicio()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.salud_acceso_del_servicio()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.tarea_de_accesos_programada()', 'EXECUTE');
end $$;

-- ── Límite de inicios anónimos (429) ───────────────────────────────────────────
set local role service_role;
do $$
begin
  perform app.registrar_limite_anonimos((select b from bol), null);
  perform app.registrar_limite_anonimos((select b from bol), null);
  perform app.registrar_limite_anonimos('no-existe', null);
  perform app.registrar_limite_anonimos(null, 'enlace-que-no-existe');
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.eventos_acceso where tipo = 'limite_anonimos'
           and servicio_id = pg_temp.u('b1')) = 2;
  assert (select count(*) from public.notificaciones where tipo = 'limite_anonimos'
           and servicio_id = pg_temp.u('b1')) = 1, 'un aviso por hora';
  assert not exists (select from public.eventos_acceso where tipo = 'limite_anonimos'
                      and servicio_id = pg_temp.u('b2'));
  assert not has_function_privilege('authenticated', 'app.registrar_limite_anonimos(text, text)', 'EXECUTE');
end $$;

-- ── En agregado ────────────────────────────────────────────────────────────────
set local role service_role;
do $$
declare
  r record;
begin
  select * into r from app.salud_acceso();
  assert r.unidades >= 2 and r.unidades_sin_direccion = 0, r::text;
  -- (Por el catálogo: service_role no tiene uso del esquema cron.)
  assert exists (select from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'cron' and c.relname = 'job') or not r.tarea_programada,
    'sin pg_cron: no programada';
end $$;
reset role;
-- Una unidad sin dirección (solo se logra saltándose la guarda, como en una base rota).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now() where unidad_id = pg_temp.u('a2');
set local role service_role;
do $$
begin
  assert (select unidades_sin_direccion from app.salud_acceso()) = 1;
end $$;
reset role;

-- ── Por servicio ───────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  select * into r from app.salud_acceso_del_servicio();
  assert r.con_direccion and r.fallas_de_clave = 2 and r.limite_anonimos = 2, r::text;
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  r record;
begin
  select * into r from app.salud_acceso_del_servicio();
  assert not r.con_direccion and r.fallas_de_clave = 0 and r.limite_anonimos = 0, r::text;
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select * from app.salud_acceso_del_servicio()') = '42501';
end $$;
reset role;

rollback;
