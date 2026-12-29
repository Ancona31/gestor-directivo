-- Pruebas de 0590: «en vivo». Privilegios; el tema y la huella salen del servicio de la SESIÓN;
-- la huella cambia con lo del propio servicio y no con lo de la vecina; el aviso lleva solo ids
-- opacos (la estancia y quién), nunca nombres, diagnósticos ni notas; uno por transacción y
-- paciente; la política de realtime.messages solo deja leer el tema del propio servicio (ni la
-- vecina ni un tema inventado ni sin sesión) y nadie emite desde la app.
-- Con Supabase (CI e2e, pila local) se prueba el Realtime de verdad; en Postgres pelado, un
-- sustituto con la misma forma (realtime.messages, realtime.send, realtime.topic) creado aquí.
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
create or replace function pg_temp.tema(t text) returns void
language sql as $$ select set_config('realtime.topic', coalesce(t, ''), true) $$;
-- Olvida lo ya avisado en esta transacción (cada paso de la prueba es «otra transacción»).
create or replace function pg_temp.nueva_tx() returns void
language sql as $$ select set_config('app.en_vivo', '', true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura secreta de prueba') ->> 'estancia_id')::uuid
$$;

-- Realtime: el de Supabase si está; si no, el sustituto (se va con el rollback).
do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb,
      event text, private boolean default false, inserted_at timestamptz not null default now());
    create function realtime.topic() returns text language sql stable
      as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private)
             values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_en_vivo(), 'la política se instala con Realtime presente';
  end if;
end $$;
-- Los avisos de esta prueba: solo los de sus temas (en Supabase hay otros) y de un paciente (desde
-- 0690 también avisa lo que no es de un paciente, como la configuración que se siembra abajo).
create or replace function pg_temp.avisos(servicio uuid) returns setof realtime.messages
language sql as $$ select * from realtime.messages where topic = 'en-vivo:' || servicio::text
                                                     and payload ->> 'estancia' is not null $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): Res Uno (c1/d1), Res Dos (c2/d2). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000590a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000590a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000590b1', '00000000-0000-0000-0000-0000000590a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000590b2', '00000000-0000-0000-0000-0000000590a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000590b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000590d' || n)::uuid, true from unnest(array[1, 2, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000590c1', '00000000-0000-0000-0000-0000000590a1', '00000000-0000-0000-0000-0000000590b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000590c2', '00000000-0000-0000-0000-0000000590a1', '00000000-0000-0000-0000-0000000590b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000590c9', '00000000-0000-0000-0000-0000000590a2', '00000000-0000-0000-0000-0000000590b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000590c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000590b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000590b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000590d' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000590d9', null, null)).id;
create temp table huellas (quien text primary key, v text);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k, huellas to authenticated;

-- ── 0. Privilegios y forma ────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.en_vivo_canal()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.en_vivo_version()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.en_vivo_canal()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.en_vivo_version()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.en_vivo_avisar()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.instalar_en_vivo()', 'EXECUTE');
  -- Ninguna tabla clínica se publica para postgres_changes: el canal es solo de avisos.
  assert not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'),
    'nada de public en supabase_realtime';
  -- El aviso sale de todo lo que la tarjeta del pase enseña (16; 0599 suma las series y sus
  -- vueltas). 0690 suma lo del resto de la app: la cuenta exacta está en 690_en_vivo_en_toda_la_app.
  assert (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where t.tgname = 'en_vivo' and c.relnamespace = 'public'::regnamespace) >= 18;
  -- La política de realtime.messages: solo recibir, solo broadcast.
  assert exists (select from pg_policy where polname = 'en_vivo_servicio_recibe' and polcmd = 'r'
                  and polrelid = 'realtime.messages'::regclass);
  assert not exists (select from pg_policy where polrelid = 'realtime.messages'::regclass
                      and polname like 'en_vivo%' and polcmd <> 'r');
end $$;

set local role authenticated;
-- Sin sesión: nada.
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.en_vivo_canal()') like '42501:%';
  assert pg_temp.error_de('select app.en_vivo_version()') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000590d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000590c9');
select pg_temp.como('00000000-0000-0000-0000-0000000590d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000590c2');
select pg_temp.como('00000000-0000-0000-0000-0000000590d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000590c1');

-- ── 1. El tema y la huella son los del servicio de la sesión ──────────────────
do $$
begin
  assert app.en_vivo_canal() = 'en-vivo:00000000-0000-0000-0000-0000000590b1';
  insert into huellas values ('a0', app.en_vivo_version());
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000590d9');
do $$
begin
  assert app.en_vivo_canal() = 'en-vivo:00000000-0000-0000-0000-0000000590b2';
  insert into huellas values ('b0', app.en_vivo_version());
end $$;

-- ── 2. Res Uno ingresa y pide: avisa a su servicio, con ids y nada más ────────
select pg_temp.como('00000000-0000-0000-0000-0000000590d1');
select pg_temp.nueva_tx();
do $$
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Secreto Uno', '5900000001', '301'));
end $$;
select pg_temp.nueva_tx();
do $$
begin
  -- Dos cambios del mismo paciente en una transacción: un solo aviso.
  perform pg_temp.guardar('p1', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Nota confidencial')).id);
  perform pg_temp.guardar('p2', (app.fn_crear_pendiente(pg_temp.k('a'), 'curacion')).id);
  assert app.en_vivo_version() <> (select v from huellas where quien = 'a0'), 'la huella del servicio cambió';
end $$;
reset role;
do $$
declare m realtime.messages; n integer;
begin
  select count(*) into n from pg_temp.avisos('00000000-0000-0000-0000-0000000590b1');
  assert n = 2, 'un aviso por el ingreso y uno por los dos pendientes: ' || n;
  for m in select * from pg_temp.avisos('00000000-0000-0000-0000-0000000590b1') loop
    assert m.event = 'cambio' and m.extension = 'broadcast', to_jsonb(m)::text;
    -- realtime.send agrega su propio «id» (uuid del mensaje).
    assert (select array_agg(x order by x) from jsonb_object_keys(m.payload - 'id') x) = array['estancia', 'por'],
      'solo ids: ' || m.payload::text;
    assert (m.payload ->> 'estancia')::uuid = pg_temp.k('a') and m.payload ->> 'por' = '00000000-0000-0000-0000-0000000590c1',
      m.payload::text;
    assert m.payload::text !~* 'secreto|paciente|confidencial|fractura|res uno', 'sin datos del paciente';
  end loop;
  assert not exists (select from pg_temp.avisos('00000000-0000-0000-0000-0000000590b2')), 'la vecina no recibe nada';
end $$;
set local role authenticated;

-- ── 3. Res Dos cierra; un visto del pase; la huella de la vecina no se mueve ──
select pg_temp.como('00000000-0000-0000-0000-0000000590d2');
select pg_temp.nueva_tx();
do $$
begin
  perform app.fn_resolver_pendiente(pg_temp.k('p2'));
  perform app.fn_pase_visto(pg_temp.k('a'), 'telefono', gen_random_uuid());
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000590d9');
do $$
begin
  assert app.en_vivo_version() = (select v from huellas where quien = 'b0'), 'la huella de la vecina no cambia';
end $$;
reset role;
do $$
begin
  assert (select count(*) from pg_temp.avisos('00000000-0000-0000-0000-0000000590b1')
           where payload ->> 'por' = '00000000-0000-0000-0000-0000000590c2') = 1,
    'el cierre y el visto del mismo paciente, en una transacción: un aviso';
end $$;
set local role authenticated;

-- ── 4. Quién puede leer el canal (la autorización de Realtime) ────────────────
-- Res Uno, en el tema de su servicio: sí.
select pg_temp.como('00000000-0000-0000-0000-0000000590d1');
select pg_temp.tema('en-vivo:00000000-0000-0000-0000-0000000590b1');
do $$
begin
  assert (select count(*) from realtime.messages) >= 3, 'quien es del servicio recibe sus avisos';
end $$;
-- Res Uno con un tema inventado (el de la vecina): nada.
select pg_temp.tema('en-vivo:00000000-0000-0000-0000-0000000590b2');
do $$
begin
  assert not exists (select from realtime.messages), 'un tema ajeno no se lee';
end $$;
-- La vecina con el tema de A: nada.
select pg_temp.como('00000000-0000-0000-0000-0000000590d9');
select pg_temp.tema('en-vivo:00000000-0000-0000-0000-0000000590b1');
do $$
begin
  assert not exists (select from realtime.messages), 'la vecina no se suscribe al servicio A';
end $$;
-- Sin sesión vigente: nada.
select pg_temp.como(null);
do $$
begin
  assert not exists (select from realtime.messages), 'sin sesión no se lee';
end $$;
-- Nadie emite desde la app (sin política de insert).
select pg_temp.como('00000000-0000-0000-0000-0000000590d1');
select pg_temp.tema('en-vivo:00000000-0000-0000-0000-0000000590b1');
do $$
begin
  assert pg_temp.error_de($q$insert into realtime.messages (topic, extension, payload, event)
                             values ('en-vivo:00000000-0000-0000-0000-0000000590b1', 'broadcast', '{}', 'cambio')$q$)
         like '42501:%';
end $$;
reset role;

rollback;
