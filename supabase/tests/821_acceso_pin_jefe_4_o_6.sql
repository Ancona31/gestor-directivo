-- Pruebas de 0821 (PIN del jefe de 4 o de 6, 10 dic).
-- 1. Un PIN de 4 ya guardado (sin largo, de antes de 0821) sigue sirviendo y dice largo 4.
-- 2. Crear o cambiar: 4 sirve, 6 sirve; 5 y 7 no (ni letras). Los de 6 obvios tampoco.
-- 3. Entrar (app.pin_cuenta_verificar) y la acción con PIN (app.pin_cuenta_comprobar): el de 4 y
--    el de 6 pasan; uno de 5 o de 7 nunca, aunque fuera el guardado.
-- 4. app.pin_cuenta_estado da el largo (y nada más nuevo); sigue siendo solo del servidor.
-- 5. La unidad vecina no ve ni toca nada.
begin;
set constraints all immediate;

create or replace function pg_temp.rechazo(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-' || n, 'UTF8')) $$;
-- Entrar con el PIN en una sesión de Auth nueva (cada llamada, su sesión: ninguna verificada antes).
create or replace function pg_temp.entra(usuario uuid, sesion uuid, pin text) returns text
language sql as $$ select resultado from app.pin_cuenta_verificar(usuario, sesion, pg_temp.eq('casa'), 'Windows · Chrome', pin) $$;
create or replace function pg_temp.largo(usuario uuid) returns integer
language sql as $$ select largo from app.pin_cuenta_estado(usuario, '00000000-0000-0000-0000-000000082199', null) $$;

grant execute on all functions in schema pg_temp to public;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe A (e1, cuenta f1). Unidad B (…a2/b2): jefe B (e2, cuenta f2).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000821a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000821a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000821b1', '00000000-0000-0000-0000-0000000821a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000821b2', '00000000-0000-0000-0000-0000000821a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000821b%';
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000821f1', 'jefe-a-821@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000821f2', 'jefe-b-821@ejemplo.test', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000821e1', '00000000-0000-0000-0000-0000000821a1',
   '00000000-0000-0000-0000-0000000821b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000821f1', true),
  ('00000000-0000-0000-0000-0000000821e2', '00000000-0000-0000-0000-0000000821a2',
   '00000000-0000-0000-0000-0000000821b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000821f2', true);

-- El PIN de 4 de A, creado antes de 0821 (sin largo). pgcrypto: «extensions» en Supabase y
-- «public» en el Postgres de pruebas.
set local search_path = public, extensions;
insert into privado.pines_cuenta (personal_id, unidad_id, servicio_id, hash)
values ('00000000-0000-0000-0000-0000000821e1', '00000000-0000-0000-0000-0000000821a1',
        '00000000-0000-0000-0000-0000000821b1', crypt('4826', gen_salt('bf', 4)));
reset search_path;

-- ── 4. Solo el servidor ────────────────────────────────────────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.pin_cuenta_estado(uuid, uuid, bytea)', 'execute');
  assert not has_function_privilege('anon', 'app.pin_cuenta_estado(uuid, uuid, bytea)', 'execute');
  assert not has_function_privilege('public', 'app.pin_cuenta_estado(uuid, uuid, bytea)', 'execute');
  assert has_function_privilege('service_role', 'app.pin_cuenta_estado(uuid, uuid, bytea)', 'execute');
  assert not has_column_privilege('authenticated', 'privado.pines_cuenta', 'largo', 'select');
  assert not has_column_privilege('service_role', 'privado.pines_cuenta', 'largo', 'select');
end $$;

-- ── 1. El de 4 de antes sigue sirviendo ────────────────────────────────────────
do $$
begin
  assert pg_temp.largo('00000000-0000-0000-0000-0000000821f1') = 4, 'el de antes es de 4';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082101', '4826') = 'ok';
  assert app.verificada_con('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082101') = 'pin';
  -- B no tiene PIN y no ve el de A.
  assert (select tiene_pin and largo is null from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000821f2',
           '00000000-0000-0000-0000-000000082201', null)) is false;
  assert (select largo from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000821f2',
           '00000000-0000-0000-0000-000000082201', null)) is null, 'B sin PIN: sin largo';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f2', '00000000-0000-0000-0000-000000082202', '4826') = 'sin_pin',
    'el PIN de A no sirve en la cuenta de B';
end $$;

-- ── 2. Crear o cambiar: 4 o 6 ──────────────────────────────────────────────────
do $$
declare
  f text;
begin
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110');
  foreach f in array array['58319', '5831904', '58a190', '', '1234567890'] loop
    assert pg_temp.rechazo(format($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1',
      '00000000-0000-0000-0000-000000082110', %L)$q$, f)) = '22023', 'largo inválido: ' || f;
  end loop;
  assert pg_temp.rechazo($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1',
    '00000000-0000-0000-0000-000000082110', null)$q$) = '22023', 'nulo';
  -- Seis obvios.
  foreach f in array array['000000', '777777', '123456', '456789', '654321', '121212', '123123', '090909'] loop
    assert app.pin_es_obvio(f), f;
    assert pg_temp.rechazo(format($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1',
      '00000000-0000-0000-0000-000000082110', %L)$q$, f)) = '22023', 'obvio: ' || f;
  end loop;
  foreach f in array array['583190', '274915', '908172'] loop
    assert not app.pin_es_obvio(f), f;
  end loop;
  -- Los de 4 siguen igual (0603).
  assert (select count(*) from generate_series(0, 9999) i where app.pin_es_obvio(lpad(i::text, 4, '0'))) = 408;
  assert not app.pin_es_obvio('12345') and not app.pin_es_obvio('1234567');
  -- Los de 6: 1100 de 1 000 000, igual que pinObvio (src/lib/acceso/pin-jefe.test.ts).
  assert (select count(*) from generate_series(0, 999999) i where app.pin_es_obvio(lpad(i::text, 6, '0'))) = 1100;

  -- A cambia a uno de 6.
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110', '583190');
  assert pg_temp.largo('00000000-0000-0000-0000-0000000821f1') = 6;
  assert (select hash not like '%583190%' from privado.pines_cuenta
           where personal_id = '00000000-0000-0000-0000-0000000821e1'), 'bcrypt, nunca en claro';
  assert not exists (select from public.eventos_acceso where detalle like '%583190%'), 'ni en los eventos';
  -- Y de vuelta a uno de 4.
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110', '4831');
  assert pg_temp.largo('00000000-0000-0000-0000-0000000821f1') = 4;
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110', '583190');
end $$;

-- ── 3. Entrar con el de 6; uno de 5 o de 7 nunca ───────────────────────────────
do $$
declare
  a public.personal := (select p from public.personal p where p.id = '00000000-0000-0000-0000-0000000821e1');
begin
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082111', '583190') = 'ok';
  assert app.verificada_con('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082111') = 'pin';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082112', '4831') = 'incorrecto',
    'el de 4 anterior ya no sirve';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082113', '58319') = 'incorrecto';
  -- La acción con PIN (depurar censos) también acepta el de 6.
  assert (select resultado from app.pin_cuenta_comprobar(a, pg_temp.eq('casa'), null, '583190')) = 'ok';
  assert (select resultado from app.pin_cuenta_comprobar(a, pg_temp.eq('casa'), null, '5831900')) = 'incorrecto';
end $$;

-- Aunque el guardado fuera de 5 o de 7 (no se puede crear, pero se siembra), nunca pasa.
set local search_path = public, extensions;
update privado.pines_cuenta set hash = crypt('58319', gen_salt('bf', 4))
 where personal_id = '00000000-0000-0000-0000-0000000821e1';
reset search_path;
do $$
declare
  a public.personal := (select p from public.personal p where p.id = '00000000-0000-0000-0000-0000000821e1');
begin
  perform app.pin_cuenta_desbloquear('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110');
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082114', '58319') = 'incorrecto', '5';
  assert (select resultado from app.pin_cuenta_comprobar(a, pg_temp.eq('casa'), null, '58319')) = 'incorrecto', '5 en acción';
end $$;
set local search_path = public, extensions;
update privado.pines_cuenta set hash = crypt('5831904', gen_salt('bf', 4))
 where personal_id = '00000000-0000-0000-0000-0000000821e1';
reset search_path;
do $$
declare
  a public.personal := (select p from public.personal p where p.id = '00000000-0000-0000-0000-0000000821e1');
begin
  perform app.pin_cuenta_desbloquear('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110');
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082115', '5831904') = 'incorrecto', '7';
  assert (select resultado from app.pin_cuenta_comprobar(a, pg_temp.eq('casa'), null, '5831904')) = 'incorrecto', '7 en acción';
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082110', '583190');
end $$;

-- ── 5. La unidad vecina no ve ni toca nada ─────────────────────────────────────
do $$
declare
  hash_a text := (select hash from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000821e1');
begin
  -- La sesión de B no puede crear el PIN (sin passkey) ni tocar el de A.
  assert pg_temp.rechazo($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f2',
    '00000000-0000-0000-0000-000000082110', '274915')$q$) = '42501', 'la sesión de A no le sirve a B';
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000821f2', '00000000-0000-0000-0000-000000082210');
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000821f2', '00000000-0000-0000-0000-000000082210', '2749');
  assert pg_temp.largo('00000000-0000-0000-0000-0000000821f2') = 4, 'B con 4';
  assert pg_temp.largo('00000000-0000-0000-0000-0000000821f1') = 6, 'A sigue con 6';
  assert (select hash from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000821e1') = hash_a,
    'el PIN de A no cambia';
  assert (select servicio_id from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000821e2')
       = '00000000-0000-0000-0000-0000000821b2', 'el de B queda en su servicio';
  -- Ninguno sirve en la cuenta del otro.
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f2', '00000000-0000-0000-0000-000000082211', '583190') = 'incorrecto';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082116', '2749') = 'incorrecto';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f2', '00000000-0000-0000-0000-000000082212', '2749') = 'ok';
  assert pg_temp.entra('00000000-0000-0000-0000-0000000821f1', '00000000-0000-0000-0000-000000082117', '583190') = 'ok';
  -- Los fallos de B quedan en B: los intentos de A no los ven.
  assert not exists (select from app.pin_cuenta_intentos('00000000-0000-0000-0000-0000000821f1',
           '00000000-0000-0000-0000-000000082110') i
           where i.veces > 0 and i.descripcion is distinct from 'Windows · Chrome'), 'sin equipos ajenos';
  assert (select count(*) from privado.pin_cuenta_fallos
           where personal_id = '00000000-0000-0000-0000-0000000821e2'
             and servicio_id is distinct from '00000000-0000-0000-0000-0000000821b2') = 0;
  assert (select count(*) from privado.pin_cuenta_fallos
           where personal_id = '00000000-0000-0000-0000-0000000821e1'
             and servicio_id is distinct from '00000000-0000-0000-0000-0000000821b1') = 0;
  -- El fallo de B con el PIN de A cuenta solo en B.
  assert (select count(*) from privado.pin_cuenta_fallos where personal_id = '00000000-0000-0000-0000-0000000821e2') = 1;
end $$;

-- Nadie de la app lee la tabla ni el largo.
set local role authenticated;
do $$
begin
  assert pg_temp.rechazo($q$select largo from privado.pines_cuenta$q$) = '42501';
  assert pg_temp.rechazo($q$select * from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000821f1',
    '00000000-0000-0000-0000-000000082110', null)$q$) = '42501';
end $$;
reset role;

rollback;
