-- Pruebas de 0594 (PIN del jefe, 5 dic).
-- 1. Crear el PIN exige la sesión verificada CON PASSKEY (no con PIN); se guarda solo como bcrypt.
-- 2. El PIN no sirve sin una cuenta con contraseña (dispositivo anónimo, cuenta sin ligar, sin
--    sesión de Auth, equipo inválido), y nadie de la app ejecuta las funciones ni lee las tablas.
-- 3. PIN correcto: ESTA sesión de Auth queda verificada (app.jefe) con metodo 'pin' y el evento
--    'segundo_factor_pin'; otra sesión no lo hereda; con PIN no se cambia el PIN.
-- 4. 5 fallos en un equipo → bloqueado 10 min en ese equipo (ni el PIN correcto pasa); otro
--    equipo sigue; la passkey sigue funcionando; con ella se ven los intentos y se desbloquea.
-- 5. Tope de la cuenta: 15 fallos en 24 h repartidos en equipos → PIN apagado en todos lados;
--    la passkey sigue; desbloquear o cambiar el PIN lo vuelve a encender.
-- 6. La recuperación de emergencia (0091) borra el PIN.
-- 7. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora: todo es relativo a now() y nada cruza el corte del día.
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.claims(sesion_auth uuid) returns void
language sql as $$ select set_config('request.jwt.claims', coalesce(json_build_object('session_id', sesion_auth)::text, ''), true) $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-' || n, 'UTF8')) $$;
create or replace function pg_temp.pin(usuario uuid, sesion uuid, equipo text, pin text) returns text
language sql as $$ select resultado from app.pin_cuenta_verificar(usuario, sesion, pg_temp.eq(equipo), 'Windows · Chrome', pin) $$;

grant execute on all functions in schema pg_temp to public;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe A (e1, cuenta f1). Unidad B (…a2/b2): jefe B (e2, cuenta f2).
-- Dispositivo anónimo d1. Sesiones de Auth: aa01… (A) y bb01… (B).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000594a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000594a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000594b1', '00000000-0000-0000-0000-0000000594a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000594b2', '00000000-0000-0000-0000-0000000594a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000594b%';
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000594f1', 'jefe-a-594@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000594f2', 'jefe-b-594@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000594f3', 'sin-ligar-594@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000594d1', null, true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000594e1', '00000000-0000-0000-0000-0000000594a1',
   '00000000-0000-0000-0000-0000000594b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000594f1', true),
  ('00000000-0000-0000-0000-0000000594e2', '00000000-0000-0000-0000-0000000594a2',
   '00000000-0000-0000-0000-0000000594b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000594f2', true);

-- ── 2. Nadie de la app llega directo ───────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'app.pin_cuenta_estado(uuid, uuid, bytea)', 'app.pin_cuenta_verificar(uuid, uuid, bytea, text, text)',
    'app.pin_cuenta_definir(uuid, uuid, text)', 'app.pin_cuenta_quitar(uuid, uuid)',
    'app.pin_cuenta_desbloquear(uuid, uuid)', 'app.pin_cuenta_intentos(uuid, uuid)',
    'app.pin_cuenta_visto(uuid, uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'execute'), f || ' authenticated';
    assert not has_function_privilege('anon', f, 'execute'), f || ' anon';
    assert has_function_privilege('service_role', f, 'execute'), f || ' service_role';
  end loop;
  foreach f in array array['privado.pines_cuenta', 'privado.pin_cuenta_equipos', 'privado.pin_cuenta_fallos'] loop
    assert not has_table_privilege('authenticated', f, 'select'), f;
    assert not has_table_privilege('service_role', f, 'select'), f;
  end loop;
  assert has_function_privilege('authenticated', 'app.fn_verificada_con()', 'execute');
end $$;

-- ── 1. Crear el PIN exige passkey ──────────────────────────────────────────────
do $$
begin
  assert pg_temp.rechazo($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa001', '4321')$q$) = '42501', 'sin verificar no crea PIN';
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa001');
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa001') = 'passkey';
  assert pg_temp.rechazo($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa001', '12a4')$q$) = '22023', 'solo 4 números';
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa001', '4321');
  assert (select hash like '$2a$10$%' and hash <> '4321' from privado.pines_cuenta
           where personal_id = '00000000-0000-0000-0000-0000000594e1'), 'bcrypt, nunca en claro';
  assert not exists (select from public.eventos_acceso where detalle like '%4321%'), 'ni en los eventos';
  assert exists (select from public.eventos_acceso where tipo = 'pin_cuenta_definido'
                  and personal_id = '00000000-0000-0000-0000-0000000594e1');
  -- La cuenta B no tiene PIN aunque la de A sí.
  assert (select tiene_pin from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000594f2',
           '00000000-0000-0000-0000-0000000bb001', null)) = false;
end $$;

-- ── 2. Sin contraseña no hay PIN ───────────────────────────────────────────────
do $$
begin
  assert pg_temp.rechazo($q$select pg_temp.pin('00000000-0000-0000-0000-0000000594d1',
    '00000000-0000-0000-0000-0000000aa009', 'x', '4321')$q$) = '42501', 'dispositivo anónimo';
  assert pg_temp.rechazo($q$select pg_temp.pin('00000000-0000-0000-0000-0000000594f3',
    '00000000-0000-0000-0000-0000000aa009', 'x', '4321')$q$) = '42501', 'cuenta sin ligar';
  assert pg_temp.rechazo($q$select pg_temp.pin('00000000-0000-0000-0000-0000000594f1', null, 'x', '4321')$q$) = '42501',
    'sin sesión de Auth';
  assert pg_temp.rechazo($q$select app.pin_cuenta_verificar('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa009', '\x01', null, '4321')$q$) = '42501', 'equipo inválido';
  assert (select count(*) from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000594d1',
           '00000000-0000-0000-0000-0000000aa009', null)) = 0, 'el anónimo no ve estado';
  -- La sesión de Auth de OTRA cuenta (B, ya verificada) no se puede tomar con el PIN de A.
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000594f2', '00000000-0000-0000-0000-0000000bb001');
  assert pg_temp.rechazo($q$select pg_temp.pin('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000bb001', 'x', '4321')$q$) = '42501', 'sesión ajena';
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f2', '00000000-0000-0000-0000-0000000bb001') = 'passkey';
end $$;

-- ── 3. PIN correcto verifica ESTA sesión ───────────────────────────────────────
do $$
declare r record;
begin
  select * into r from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa002', pg_temp.eq('casa'));
  assert r.tiene_pin and r.bloqueado_hasta is null and not r.bloqueo_total and r.verificada_con is null, r::text;
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa002', 'casa', '4321') = 'ok';
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa002') = 'pin';
  assert exists (select from public.eventos_acceso where tipo = 'segundo_factor_pin'
                  and personal_id = '00000000-0000-0000-0000-0000000594e1' and detalle = 'Windows · Chrome');
  -- Con PIN no se cambia el PIN ni se ven ni se desbloquean los intentos.
  assert pg_temp.rechazo($q$select app.pin_cuenta_definir('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa002', '1111')$q$) = '42501';
  assert pg_temp.rechazo($q$select app.pin_cuenta_desbloquear('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa002')$q$) = '42501';
  assert pg_temp.rechazo($q$select * from app.pin_cuenta_intentos('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa002')$q$) = '42501';
  assert pg_temp.rechazo($q$select app.pin_cuenta_quitar('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa002')$q$) = '42501';
  -- Una sesión ya verificada con passkey no baja a PIN.
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa001', 'casa', '4321') = 'ok';
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa001') = 'passkey';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000594f1');
select pg_temp.claims('00000000-0000-0000-0000-0000000aa002');
do $$
begin
  assert app.es_jefe() and (app.jefe()).id = '00000000-0000-0000-0000-0000000594e1', 'el PIN da el segundo factor';
  assert app.fn_verificada_con() = 'pin';
  assert (select count(*) from public.eventos_acceso where servicio_id = '00000000-0000-0000-0000-0000000594b2') = 0,
    'no ve los eventos de la vecina';
  assert exists (select from public.eventos_acceso where tipo = 'segundo_factor_pin');
end $$;
select pg_temp.claims('00000000-0000-0000-0000-0000000aa003');
do $$
begin
  assert not app.es_jefe(), 'otra sesión de Auth no hereda el PIN';
  assert app.fn_verificada_con() is null;
end $$;
reset role;

-- ── 4. 5 fallos en un equipo → bloqueado 10 min; la passkey sigue ──────────────
do $$
declare r record; i integer;
begin
  for i in 1..4 loop
    select * into r from app.pin_cuenta_verificar('00000000-0000-0000-0000-0000000594f1',
      '00000000-0000-0000-0000-0000000aa003', pg_temp.eq('intruso'), 'Linux · Firefox', '0000');
    assert r.resultado = 'incorrecto' and r.restantes = 5 - i, r::text;
  end loop;
  select * into r from app.pin_cuenta_verificar('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa003', pg_temp.eq('intruso'), 'Linux · Firefox', '0000');
  assert r.resultado = 'bloqueado' and r.bloqueado_hasta between now() + interval '9 minutes' and now() + interval '11 minutes', r::text;
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003', 'intruso', '4321') = 'bloqueado',
    'bloqueado: ni el correcto pasa';
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003') is null;
  select * into r from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa003', pg_temp.eq('intruso'));
  assert r.bloqueado_hasta is not null and not r.bloqueo_total, r::text;
  assert exists (select from public.eventos_acceso where tipo = 'pin_cuenta_bloqueado'
                  and personal_id = '00000000-0000-0000-0000-0000000594e1');
  -- Otro equipo de la misma cuenta sigue con su PIN.
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa004', 'oficina', '4321') = 'ok';
  -- La passkey en la sesión bloqueada sigue funcionando.
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003');
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003') = 'passkey';
  -- Con la passkey ve los intentos: 5 en «Linux · Firefox», sin ver, y el equipo bloqueado.
  select * into r from app.pin_cuenta_intentos('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003');
  assert r.descripcion = 'Linux · Firefox' and r.veces = 5 and r.sin_ver = 5 and r.bloqueado_hasta is not null
     and not r.bloqueo_total, r::text;
  perform app.pin_cuenta_visto('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003');
  select * into r from app.pin_cuenta_intentos('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003');
  assert r.sin_ver = 0 and r.bloqueado_hasta is not null, 'verlo no desbloquea';
  perform app.pin_cuenta_desbloquear('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa003');
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa005', 'intruso', '4321') = 'ok',
    'desbloqueado al instante';
  assert exists (select from public.eventos_acceso where tipo = 'pin_cuenta_desbloqueado');
end $$;

-- ── 5. Tope de la cuenta (fuerza bruta repartida) ──────────────────────────────
do $$
declare r record; i integer;
begin
  -- 3 equipos × 5 fallos = 15 fallos sin perdonar en 24 h.
  for i in 1..15 loop
    perform pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa006',
                        'red-' || ((i - 1) / 5)::text, '9999');
  end loop;
  assert app.pin_cuenta_fallos_vigentes('00000000-0000-0000-0000-0000000594e1') = 15;
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa006', 'otro-mas', '4321') = 'bloqueo_total',
    'el tope apaga el PIN en un equipo nuevo';
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa006', 'oficina', '4321') = 'bloqueo_total',
    'y en el equipo de siempre';
  select * into r from app.pin_cuenta_estado('00000000-0000-0000-0000-0000000594f1',
    '00000000-0000-0000-0000-0000000aa006', pg_temp.eq('oficina'));
  assert r.bloqueo_total, r::text;
  assert app.pin_cuenta_fallos_vigentes('00000000-0000-0000-0000-0000000594e1') = 15, 'el tope no sigue contando';
  -- La passkey sigue; cambiar el PIN perdona y lo vuelve a encender.
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa006');
  select * into r from app.pin_cuenta_intentos('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa006') limit 1;
  assert r.bloqueo_total, r::text;
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa006', '2580');
  assert app.pin_cuenta_fallos_vigentes('00000000-0000-0000-0000-0000000594e1') = 0;
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa007', 'otro-mas', '4321') = 'incorrecto',
    'el PIN anterior ya no sirve';
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa007', 'otro-mas', '2580') = 'ok';
end $$;

-- ── 7. La vecina no ve ni toca nada ────────────────────────────────────────────
do $$
declare r record; antes text;
begin
  select hash into antes from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000594e1';
  -- Jefe B (verificado con passkey en bb001) no tiene PIN, no ve los intentos de A y lo suyo no toca A.
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f2', '00000000-0000-0000-0000-0000000bb002', 'casa', '2580') = 'sin_pin';
  assert (select count(*) from app.pin_cuenta_intentos('00000000-0000-0000-0000-0000000594f2',
           '00000000-0000-0000-0000-0000000bb001')) = 0, 'no ve los intentos de A';
  perform app.pin_cuenta_definir('00000000-0000-0000-0000-0000000594f2', '00000000-0000-0000-0000-0000000bb001', '2580');
  perform app.pin_cuenta_desbloquear('00000000-0000-0000-0000-0000000594f2', '00000000-0000-0000-0000-0000000bb001');
  assert (select hash from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000594e1') = antes,
    'el PIN de A sigue igual';
  assert (select servicio_id from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000594e2')
         = '00000000-0000-0000-0000-0000000594b2', 'el de B en su servicio';
  -- Fallos de B no cuentan para A.
  for i in 1..3 loop
    perform pg_temp.pin('00000000-0000-0000-0000-0000000594f2', '00000000-0000-0000-0000-0000000bb003', 'casa', '0000');
  end loop;
  assert app.pin_cuenta_fallos_vigentes('00000000-0000-0000-0000-0000000594e1') = 1, 'solo el fallo propio de A (PIN anterior)';
  assert app.pin_cuenta_fallos_vigentes('00000000-0000-0000-0000-0000000594e2') = 3;
  assert not exists (select from privado.pin_cuenta_fallos
                      where personal_id = '00000000-0000-0000-0000-0000000594e2'
                        and servicio_id <> '00000000-0000-0000-0000-0000000594b2');
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000594f2');
select pg_temp.claims('00000000-0000-0000-0000-0000000bb001');
do $$
begin
  assert app.es_jefe() and (app.jefe()).id = '00000000-0000-0000-0000-0000000594e2';
  assert (select count(*) from public.eventos_acceso where servicio_id = '00000000-0000-0000-0000-0000000594b1') = 0,
    'B no ve los eventos de A';
  assert (select count(*) from public.eventos_acceso where tipo = 'pin_cuenta_fallido') = 3, 'solo los suyos';
  assert pg_temp.rechazo($q$select * from privado.pines_cuenta$q$) = '42501';
end $$;
reset role;

-- ── 6. La recuperación de emergencia borra el PIN ──────────────────────────────
do $$
begin
  assert app.recuperar_jefe(sha256(convert_to('codigo-594', 'UTF8')), 'jefe-a-594@ejemplo.test')
         = '00000000-0000-0000-0000-0000000594f1';
  assert (select hash from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000594e1') is null;
  assert pg_temp.pin('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa008', 'casa', '2580') = 'sin_pin';
  assert app.verificada_con('00000000-0000-0000-0000-0000000594f1', '00000000-0000-0000-0000-0000000aa007') is null,
    'la recuperación anula también la sesión verificada con PIN';
  assert (select hash from privado.pines_cuenta where personal_id = '00000000-0000-0000-0000-0000000594e2') is not null,
    'la de B no se toca';
end $$;

rollback;
