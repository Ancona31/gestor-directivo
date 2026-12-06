-- Pruebas de 0603 (PIN del jefe: ajustes, 6 dic).
-- 1. La verificación vale 12 h desde el ÚLTIMO USO (verificado_en) con tope de 7 días desde la
--    confirmación (confirmado_en): app.jefe(), app.fn_estado_cuenta() y app.verificada_con().
-- 2. app.fn_segundo_factor_uso(true) renueva solo la sesión de quien llama, como mucho cada 5 min,
--    nunca revive una sesión vencida (por falta de uso, por el tope o por la recuperación) y dice
--    cuánto le queda y si vence por el tope.
-- 3. Passkey y PIN confirman igual: último uso y confirmación, ahora.
-- 4. PIN obvios rechazados al crear o cambiar (408 de 10 000); uno ya creado sigue valiendo.
-- 5. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora: las marcas de tiempo se fijan relativas a now().
begin;
set constraints all immediate;

create or replace function pg_temp.rechazo(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid, sesion_auth uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', coalesce(json_build_object('session_id', sesion_auth)::text, ''), true)
$$;
-- Fija las marcas de una sesión: último uso y confirmación, hace tanto.
create or replace function pg_temp.marcas(sesion uuid, uso interval, confirmo interval) returns void
language sql as $$
  update privado.segundo_factor_sesiones
     set verificado_en = now() - uso, confirmado_en = now() - confirmo
   where sesion_auth = sesion
$$;
create or replace function pg_temp.uso(sesion uuid) returns timestamptz
language sql security definer as $$ select verificado_en from privado.segundo_factor_sesiones where sesion_auth = sesion $$;

grant execute on all functions in schema pg_temp to public;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe A (e1, cuenta f1). Unidad B (…a2/b2): jefe B (e2, cuenta f2).
-- Dispositivo anónimo d1. Sesiones de Auth: …aa01… (A) y …bb01… (B).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000603a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000603a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000603b1', '00000000-0000-0000-0000-0000000603a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000603b2', '00000000-0000-0000-0000-0000000603a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000603b%';
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000603f1', 'jefe-a-603@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000603f2', 'jefe-b-603@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000603d1', null, true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000603e1', '00000000-0000-0000-0000-0000000603a1',
   '00000000-0000-0000-0000-0000000603b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000603f1', true),
  ('00000000-0000-0000-0000-0000000603e2', '00000000-0000-0000-0000-0000000603a2',
   '00000000-0000-0000-0000-0000000603b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000603f2', true);

-- ── Permisos ───────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_segundo_factor_uso(boolean)', 'execute');
  assert not has_function_privilege('anon', 'app.fn_segundo_factor_uso(boolean)', 'execute');
  assert not has_function_privilege('authenticated', 'app.pin_es_obvio(text)', 'execute');
  assert not has_function_privilege('anon', 'app.pin_es_obvio(text)', 'execute');
  assert not has_table_privilege('authenticated', 'privado.segundo_factor_sesiones', 'select');
end $$;

-- ── 3. Passkey y PIN confirman: último uso y confirmación, ahora ───────────────
do $$
begin
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000603f1', '00000000-0000-0000-0000-000000aa0001');
  assert (select verificado_en = now() and confirmado_en = now() from privado.segundo_factor_sesiones
           where sesion_auth = '00000000-0000-0000-0000-000000aa0001'), 'la passkey confirma';
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000603f2', '00000000-0000-0000-0000-000000bb0001');
  -- PIN no obvio de A (con la sesión de passkey) y entrar con él en otra sesión.
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000603f1', '00000000-0000-0000-0000-000000aa0001', '4831');
  assert (select resultado from app.pin_cuenta_verificar('00000000-0000-0000-0000-0000000603f1',
           '00000000-0000-0000-0000-000000aa0002', sha256('equipo'::bytea), 'Windows · Chrome', '4831')) = 'ok';
  assert (select verificado_en = now() and confirmado_en = now() and metodo = 'pin'
            from privado.segundo_factor_sesiones where sesion_auth = '00000000-0000-0000-0000-000000aa0002'),
    'el PIN confirma igual';
end $$;

-- ── 1. 12 h desde el último uso, tope de 7 días ────────────────────────────────
-- Confirmó hace 3 días y la usó hace 11 h: sigue vigente (con la regla vieja ya habría vencido).
select pg_temp.marcas('00000000-0000-0000-0000-000000aa0001', interval '11 hours', interval '3 days');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000603f1', '00000000-0000-0000-0000-000000aa0001');
do $$
declare r record;
begin
  assert app.es_jefe() and (app.jefe()).id = '00000000-0000-0000-0000-0000000603e1', 'vigente por uso reciente';
  assert (select verificada from app.fn_estado_cuenta()), 'fn_estado_cuenta igual';
  assert app.fn_verificada_con() = 'passkey';
  -- Leer no renueva.
  select * into r from app.fn_segundo_factor_uso(false);
  assert r.requerido and r.restante_s between 3540 and 3600 and not r.por_tope, r::text;
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') < now() - interval '10 hours', 'leer no escribe';
  -- Renovar: el último uso pasa a ahora y quedan 12 h.
  select * into r from app.fn_segundo_factor_uso(true);
  assert r.requerido and r.restante_s between 43140 and 43200 and not r.por_tope, r::text;
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') = now(), 'renovado';
end $$;
reset role;

-- Como mucho cada 5 min: renovada hace 2 min no se vuelve a escribir.
select pg_temp.marcas('00000000-0000-0000-0000-000000aa0001', interval '2 minutes', interval '3 days');
set local role authenticated;
do $$
declare antes timestamptz := pg_temp.uso('00000000-0000-0000-0000-000000aa0001');
begin
  perform app.fn_segundo_factor_uso(true);
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') = antes, 'no escribe antes de 5 min';
end $$;
reset role;

-- Sin uso más de 12 h: vencida, y renovar no la revive.
select pg_temp.marcas('00000000-0000-0000-0000-000000aa0001', interval '12 hours 1 minute', interval '1 day');
set local role authenticated;
do $$
declare r record;
begin
  assert not app.es_jefe(), '12 h sin uso: vencida';
  assert not (select verificada from app.fn_estado_cuenta());
  assert app.fn_verificada_con() is null;
  select * into r from app.fn_segundo_factor_uso(true);
  assert r.requerido and r.vence_en is null and r.restante_s = 0, r::text;
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') < now() - interval '12 hours', 'no revive';
  assert not app.es_jefe();
end $$;
reset role;

-- Tope: confirmada hace más de 7 días aunque la use a diario.
select pg_temp.marcas('00000000-0000-0000-0000-000000aa0001', interval '10 minutes', interval '7 days 1 minute');
set local role authenticated;
do $$
declare r record;
begin
  assert not app.es_jefe(), 'tope de 7 días';
  select * into r from app.fn_segundo_factor_uso(true);
  assert r.vence_en is null and r.restante_s = 0, r::text;
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') < now() - interval '9 minutes', 'el tope no se renueva';
end $$;
reset role;

-- Cerca del tope: vence por el tope (por_tope) antes que por falta de uso.
select pg_temp.marcas('00000000-0000-0000-0000-000000aa0001', interval '10 minutes', interval '6 days 23 hours');
set local role authenticated;
do $$
declare r record;
begin
  assert app.es_jefe();
  select * into r from app.fn_segundo_factor_uso(true);
  assert r.por_tope and r.restante_s between 3540 and 3600, r::text;
end $$;
reset role;

-- La passkey (o el PIN) vuelve a confirmar y reinicia el tope.
do $$
begin
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000603f1', '00000000-0000-0000-0000-000000aa0001');
  assert app.verificada_con('00000000-0000-0000-0000-0000000603f1', '00000000-0000-0000-0000-000000aa0001') = 'passkey';
end $$;

-- Sin persona o sin sesión de Auth: nada.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000603d1', '00000000-0000-0000-0000-000000aa0009');
do $$
begin
  assert (select count(*) from app.fn_segundo_factor_uso(true)) = 0, 'el dispositivo anónimo no tiene segundo factor';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000603f1', null);
do $$
begin
  assert (select count(*) from app.fn_segundo_factor_uso(true)) = 0, 'sin sesión de Auth';
end $$;
reset role;

-- ── 5. La vecina no ve ni toca nada ────────────────────────────────────────────
select pg_temp.marcas('00000000-0000-0000-0000-000000aa0001', interval '1 hour', interval '1 day');
select pg_temp.marcas('00000000-0000-0000-0000-000000bb0001', interval '1 hour', interval '1 day');
set local role authenticated;
-- B con la sesión de Auth de A en el JWT: no renueva la de A ni la ve.
select pg_temp.como('00000000-0000-0000-0000-0000000603f2', '00000000-0000-0000-0000-000000aa0001');
do $$
declare r record; antes timestamptz := pg_temp.uso('00000000-0000-0000-0000-000000aa0001');
begin
  select * into r from app.fn_segundo_factor_uso(true);
  assert r.requerido and r.vence_en is null, 'B no ve la sesión de A: ' || r::text;
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') = antes, 'ni la toca';
  assert not app.es_jefe(), 'ni se hace jefe con ella';
end $$;
-- B con su propia sesión: renueva la suya y A sigue igual.
select pg_temp.como('00000000-0000-0000-0000-0000000603f2', '00000000-0000-0000-0000-000000bb0001');
do $$
declare antes timestamptz := pg_temp.uso('00000000-0000-0000-0000-000000aa0001');
begin
  perform app.fn_segundo_factor_uso(true);
  assert pg_temp.uso('00000000-0000-0000-0000-000000bb0001') = now();
  assert pg_temp.uso('00000000-0000-0000-0000-000000aa0001') = antes, 'A no se toca';
  assert (app.jefe()).servicio_id = '00000000-0000-0000-0000-0000000603b2';
  assert (select count(*) from public.eventos_acceso where servicio_id = '00000000-0000-0000-0000-0000000603b1') = 0,
    'B no ve los eventos de A';
end $$;
reset role;

-- ── 4. PIN obvios ──────────────────────────────────────────────────────────────
do $$
declare p text; n integer;
begin
  select count(*) into n from generate_series(0, 9999) i where app.pin_es_obvio(lpad(i::text, 4, '0'));
  assert n = 408, 'obvios: ' || n;  -- la misma cuenta en src/lib/acceso/pin-jefe.test.ts
  foreach p in array array['0000', '7777', '1234', '0123', '6789', '4321', '9876', '3210', '1212',
                            '2020', '6969', '1122', '7788', '2580', '0852', '1470', '3690', '1987',
                            '2001', '1900', '2099'] loop
    assert app.pin_es_obvio(p), p;
    assert pg_temp.rechazo(format($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000603f1',
      '00000000-0000-0000-0000-000000aa0001', %L)$q$, p)) like '22023 PIN obvio%', p;
  end loop;
  foreach p in array array['4831', '7294', '1357', '2468', '1221', '0911', '1890', '2101', '8520'] loop
    assert not app.pin_es_obvio(p), p;
  end loop;
  assert not app.pin_es_obvio('12a4') and not app.pin_es_obvio(null) and not app.pin_es_obvio('12345');
  -- Con PIN (no passkey) sigue pidiendo la passkey antes que nada.
  assert pg_temp.rechazo($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000603f1',
    '00000000-0000-0000-0000-000000aa0002', '1234')$q$) like '42501%';
  -- El de B lo acepta en su cuenta y A no cambia.
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000603f2', '00000000-0000-0000-0000-000000bb0001', '7294');
  assert (select resultado from app.pin_cuenta_verificar('00000000-0000-0000-0000-0000000603f1',
           '00000000-0000-0000-0000-000000aa0003', sha256('equipo'::bytea), null, '4831')) = 'ok', 'el de A sigue';
end $$;

-- Un PIN obvio creado antes de 0603 sigue valiendo (solo se revisa al definir).
set local search_path = extensions, public;  -- pgcrypto: extensions en Supabase, public en local
update privado.pines_cuenta set hash = crypt('1234', gen_salt('bf', 4))
 where personal_id = '00000000-0000-0000-0000-0000000603e1';
do $$
begin
  assert (select resultado from app.pin_cuenta_verificar('00000000-0000-0000-0000-0000000603f1',
           '00000000-0000-0000-0000-000000aa0004', sha256('equipo'::bytea), null, '1234')) = 'ok',
    'el PIN ya creado sigue';
end $$;

rollback;
