-- Pruebas de 0700: «Lo último» del pase trae hasta diez hechos por paciente (antes, dos), los más
-- recientes primero, siempre del servicio de la sesión; los permisos no cambian (la app no elige
-- la hora) y la unidad vecina no ve nada. Independiente de la hora: todo es relativo a now().
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.ultimos_de(r jsonb, estancia uuid) returns jsonb
language sql as $$
  select coalesce(jsonb_agg(u), '[]'::jsonb) from jsonb_array_elements(r -> 'ultimos') u
   where u ->> 'estancia_id' = estancia::text
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): Res Uno (c1/d1). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000700a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000700a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000700b1', '00000000-0000-0000-0000-0000000700a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000700b2', '00000000-0000-0000-0000-0000000700a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000700b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000700d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000700c1', '00000000-0000-0000-0000-0000000700a1', '00000000-0000-0000-0000-0000000700b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000700c9', '00000000-0000-0000-0000-0000000700a2', '00000000-0000-0000-0000-0000000700b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000700c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000700b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000700b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000700d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000700d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Permisos: los mismos de 0480 ───────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.pase_de_visita(uuid[])', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.pase_de_visita_en(timestamptz, uuid[])', 'EXECUTE'),
    'nadie de la app elige qué hora es';
  assert not has_function_privilege('anon', 'app.pase_de_visita(uuid[])', 'EXECUTE');
  assert position('u.n <= 10' in pg_get_functiondef('app.pase_de_visita_en(timestamptz, uuid[])'::regprocedure)) > 0;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000700d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000700c9');
select pg_temp.como('00000000-0000-0000-0000-0000000700d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000700c1');

-- ── 1. Doce pendientes cerrados de un paciente; dos de otro ────────────────────
do $$
declare
  i int;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Lo ultimo A', '7000000001'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Lo ultimo B', '7000000002'));
  for i in 1..12 loop
    perform pg_temp.guardar('pa' || i,
      (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Hecho de prueba ' || i)).id);
    perform app.fn_resolver_pendiente(pg_temp.k('pa' || i));
  end loop;
  for i in 1..2 loop
    perform pg_temp.guardar('pb' || i,
      (app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Hecho de B ' || i)).id);
    perform app.fn_resolver_pendiente(pg_temp.k('pb' || i));
  end loop;
end $$;
-- Cada cierre en su minuto (la transacción tiene un solo now()): el 12 es el más reciente.
reset role;
set local session_replication_role = replica;
update public.pendientes p set cerrado_en = now() - make_interval(mins => 13 - k.n)
  from (select id, substring(nombre from 3)::int as n from k where nombre like 'pa%') k
 where p.id = k.id;
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000700d1');

-- ── 2. La lectura trae diez de «a» (los más recientes) y los dos de «b» ────────
do $$
declare
  r jsonb := app.pase_de_visita();
  a jsonb := pg_temp.ultimos_de(r, pg_temp.k('a'));
  b jsonb := pg_temp.ultimos_de(r, pg_temp.k('b'));
begin
  assert jsonb_array_length(a) = 10, a::text;
  assert jsonb_array_length(b) = 2, b::text;
  assert a -> 0 ->> 'descripcion' = 'Hecho de prueba 12', 'el más reciente primero: ' || a::text;
  assert a -> 9 ->> 'descripcion' = 'Hecho de prueba 3', 'el décimo: ' || a::text;
  assert not exists (select from jsonb_array_elements(a) u
                      where u ->> 'descripcion' in ('Hecho de prueba 1', 'Hecho de prueba 2')),
    'los dos más viejos quedan fuera';
  -- Cada hecho sigue con su resultado y quién lo cerró (0630).
  assert (select bool_and(u ? 'resultado' and u ->> 'por' = 'Res Uno Prueba') from jsonb_array_elements(a) u);
end $$;

-- ── 3. La foto que queda lista durante el pase avisa (en vivo) ────────────────
create temp table huella (n int primary key, v text not null);
grant select, insert on huella to authenticated;
do $$
declare r jsonb;
begin
  r := to_jsonb(app.fn_reservar_adjunto(p_estancia => pg_temp.k('b'), p_tipo => 'estudio',
         p_mime => 'image/jpeg', p_bytes => 1000, p_modalidad => 'rx'));
  perform pg_temp.guardar('archivo', (r ->> 'archivo_id')::uuid);
  insert into huella values (1, app.en_vivo_version());
end $$;
reset role;
do $$
begin
  assert exists (select from pg_trigger where tgrelid = 'public.archivos'::regclass and tgname = 'en_vivo'),
    'la confirmación del archivo avisa';
  assert not has_function_privilege('authenticated', 'app.en_vivo_avisar_archivo()', 'EXECUTE');
end $$;
-- Lo que hace app.fn_confirmar_archivo al final (sin Storage en esta base): el disparador corre sin error.
update public.archivos set subido_en = now(), sha256 = sha256(convert_to('foto de prueba', 'UTF8'))
 where id = pg_temp.k('archivo');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000700d1');
do $$
begin
  assert app.en_vivo_version() <> (select v from huella where n = 1),
    'la huella del sondeo cambia cuando el archivo queda listo';
end $$;

-- ── 4. La unidad vecina no ve nada ────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000700d9');
do $$
declare r jsonb := app.pase_de_visita();
begin
  assert r -> 'ultimos' = '[]'::jsonb, r::text;
  assert not exists (select from public.pendientes), 'la vecina no ve pendientes ajenos';
end $$;

-- ── 5. Sin sesión: nada ───────────────────────────────────────────────────────
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select app.pase_de_visita()$q$) like '42501:%';
end $$;
reset role;

rollback;
