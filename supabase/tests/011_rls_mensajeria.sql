-- Pruebas de RLS de mensajería: notificaciones, outbox y Telegram.
-- Cruces: otro servicio, ámbitos, sin sesión, jefe ajeno, worker y columnas reservadas.
begin;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;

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

create or replace function pg_temp.filas(consulta text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute consulta;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, activo) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1', true),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2', true),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Uno A', null, true),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Inactivo A', null, false),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Dos A', null, true),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente B', null, true);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, null);

-- Dispositivos: d1 personal A (declara e1) · d6 personal A (sin declarar) · d2 personal B (e4)
--               d3 kiosko A · d4 pantalla A · d5 quirófano A (declara e1)
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000000b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d6', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000000d2', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'kiosko'),
  '00000000-0000-0000-0000-0000000000d3', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'pantalla'),
  '00000000-0000-0000-0000-0000000000d4', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'quirofano'),
  '00000000-0000-0000-0000-0000000000d5', null, null)).id;

-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000000e1');
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000000e4');
select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
select app.declarar_personal('00000000-0000-0000-0000-0000000000e1');
reset role;

-- Notificaciones (como el servidor): n1 al jefe A · n2 a e1 · n3 a e3 · n4 a e4 (B) · n5 al jefe B
select app.fn_notificar('00000000-0000-0000-0000-0000000000b1', 'prueba', 'info', 'Para el jefe A', 'n1');
select app.fn_notificar('00000000-0000-0000-0000-0000000000b1', 'prueba', 'atencion', 'Para e1', 'n2',
  p_destinatario_id => '00000000-0000-0000-0000-0000000000e1');
select app.fn_notificar('00000000-0000-0000-0000-0000000000b1', 'prueba', 'info', 'Para e3', 'n3',
  p_destinatario_id => '00000000-0000-0000-0000-0000000000e3');
select app.fn_notificar('00000000-0000-0000-0000-0000000000b2', 'prueba', 'info', 'Para e4', 'n4',
  p_destinatario_id => '00000000-0000-0000-0000-0000000000e4');
select app.fn_notificar('00000000-0000-0000-0000-0000000000b2', 'prueba', 'urgente', 'Para el jefe B', 'n5');

-- Outbox: un correo de A con dirección y un telegram de B
select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'correo', 'proveedor',
  gen_random_uuid(), 'prueba', '{"folio": "A-1"}', 'prueba:A-1', 'proveedor@prueba.invalid');
select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b2', 'telegram', 'personal',
  '00000000-0000-0000-0000-0000000000e4', 'prueba', '{"folio": "B-1"}', 'prueba:B-1');

-- ── Sin sesión ─────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert (select count(*) from public.notificaciones) = 0, 'sin sesión: notificaciones';
  assert (select count(id) from public.mensajes_salientes) = 0, 'sin sesión: outbox';
  assert (select count(personal_id) from public.telegram_vinculos) = 0, 'sin sesión: vínculos';
  assert (select count(id) from public.telegram_entrantes) = 0, 'sin sesión: entrantes';
  assert pg_temp.filas($q$update public.notificaciones set leida_en = now()$q$) = 0;
end $$;
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e1')$q$,
  'sin sesión no genera códigos');
reset role;

set local role anon;
select pg_temp.debe_fallar($q$select count(*) from public.notificaciones$q$, 'anon: notificaciones');
select pg_temp.debe_fallar($q$select count(id) from public.mensajes_salientes$q$, 'anon: outbox');
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e1')$q$,
  'anon no genera códigos');
reset role;

-- ── Jefe de A ──────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select count(*) from public.notificaciones) = 3, 'las tres de A';
  assert not exists (select from public.notificaciones
                      where servicio_id = '00000000-0000-0000-0000-0000000000b2'), 'nada de B';
  -- Marca leída y resuelta; el sello lleva la hora del servidor
  assert pg_temp.filas($q$update public.notificaciones set leida_en = now() + interval '1 day'
    where clave_dedupe = 'n1'$q$) = 1;
  assert (select leida_en from public.notificaciones where clave_dedupe = 'n1') = now();
  -- 0250: la app solo marca leído; resolver es del sistema (ni el jefe por la tabla).
  assert pg_temp.error_de($q$update public.notificaciones set resuelta_en = now()
    where clave_dedupe = 'n1'$q$) like '42501:%', 'el jefe resuelve directo';
  assert pg_temp.filas($q$update public.notificaciones set leida_en = now()
    where clave_dedupe = 'n4'$q$) = 0, 'jefe A marca B';

  -- Outbox: lo mínimo, sin destino ni variables
  assert (select count(id) from public.mensajes_salientes) = 1, 'solo el mensaje de A';
  assert (select estado from public.mensajes_salientes) = 'pendiente';
  assert pg_temp.error_de($q$select correo_destino from public.mensajes_salientes$q$) like '42501:%',
    'jefe ve el correo';
  assert pg_temp.error_de($q$select variables from public.mensajes_salientes$q$) like '42501:%',
    'jefe ve las variables';
  assert pg_temp.error_de($q$select * from public.mensajes_salientes$q$) like '42501:%';
end $$;
select pg_temp.debe_fallar($q$update public.mensajes_salientes set estado = 'cancelado'$q$,
  'jefe edita outbox');
select pg_temp.debe_fallar($q$update public.notificaciones set leida_en = null where clave_dedupe = 'n1'$q$,
  'desmarcar notificación');
select pg_temp.debe_fallar($q$update public.notificaciones set titulo = 'x'$q$, 'editar título');
select pg_temp.debe_fallar($q$delete from public.notificaciones$q$, 'borrar notificaciones');

-- Funciones de encolado y notificación: no para authenticated
select pg_temp.debe_fallar(
  $q$select app.fn_notificar('00000000-0000-0000-0000-0000000000b1', 'prueba', 'info', 'x', 'manual')$q$,
  'jefe notifica a mano');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
     '00000000-0000-0000-0000-0000000000e1', 'prueba', '{"folio": "X"}', 'manual')$q$,
  'jefe encola a mano');
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000e4')$q$,
  'la función del servidor no es para authenticated');

-- Código de vinculación: solo personal activo de su servicio
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e4')$q$,
  'jefe A genera código para personal de B');
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e2')$q$,
  'código para personal inactivo');
create temp table codigo_e1 as
  select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e1') as codigo;
reset role;

do $$
begin
  assert (select codigo from codigo_e1) ~ '^[A-HJ-NP-Z2-9]{10}$', 'código de 10 caracteres';
  assert (select count(*) from privado.codigos_vinculo_telegram
           where personal_id = '00000000-0000-0000-0000-0000000000e1' and consumido_en is null) = 1;
end $$;
grant select on codigo_e1 to trabajador_mensajes;

-- El worker vincula con su función, pero no lee tablas
-- En Supabase postgres no es superusuario: al crear el rol solo recibe ADMIN, no SET
-- (PG 16+). Se concede SET dentro de esta transacción, que termina en rollback.
grant trabajador_mensajes to current_user with set true, inherit false;
set local role trabajador_mensajes;
do $$
begin
  assert app.vincular_telegram_personal(7770001, (select codigo from codigo_e1)) = 'vinculado';
end $$;
select pg_temp.debe_fallar($q$select count(*) from public.notificaciones$q$, 'worker: notificaciones');
select pg_temp.debe_fallar($q$select count(*) from public.mensajes_salientes$q$, 'worker: outbox');
select pg_temp.debe_fallar($q$select count(*) from public.telegram_vinculos$q$, 'worker: vínculos');
select pg_temp.debe_fallar($q$select count(*) from public.telegram_entrantes$q$, 'worker: entrantes');
select pg_temp.debe_fallar($q$select count(*) from public.personal$q$, 'worker: personal');
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e1')$q$,
  'worker genera códigos');
reset role;

-- Telegram visto por el jefe: quién está vinculado, sin chat_id
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select array_agg(personal_id) from public.telegram_vinculos)
       = array['00000000-0000-0000-0000-0000000000e1'::uuid], 'vínculo de e1';
  assert pg_temp.error_de($q$select chat_id from public.telegram_vinculos$q$) like '42501:%',
    'jefe ve chat_id del vínculo';
  assert (select count(id) from public.telegram_entrantes) = 1, 'el /start registrado';
  assert pg_temp.error_de($q$select chat_id from public.telegram_entrantes$q$) like '42501:%',
    'jefe ve chat_id entrante';
end $$;
select pg_temp.debe_fallar($q$update public.telegram_vinculos set revocado_en = now()$q$,
  'jefe edita vínculos');

-- ── Jefe de B ──────────────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select array_agg(clave_dedupe order by clave_dedupe) from public.notificaciones) = array['n4', 'n5'];
  assert (select count(id) from public.mensajes_salientes) = 1;
  assert (select count(personal_id) from public.telegram_vinculos) = 0, 'B no ve vínculos de A';
  assert (select count(id) from public.telegram_entrantes) = 0, 'B no ve entrantes de A';
  assert (select leida_en from public.notificaciones where clave_dedupe = 'n4') is null;
end $$;

-- ── Dispositivo personal de A con e1 declarado (d1) ────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert (select array_agg(clave_dedupe) from public.notificaciones) = array['n2'], 'solo la suya';
  assert pg_temp.filas($q$update public.notificaciones set leida_en = now()$q$) = 1, 'marca leída la suya';
  assert pg_temp.filas($q$update public.notificaciones set leida_en = now()
    where clave_dedupe in ('n1', 'n3', 'n4')$q$) = 0, 'no marca ajenas';
  assert (select count(id) from public.mensajes_salientes) = 0, 'dispositivo: outbox';
  assert (select count(personal_id) from public.telegram_vinculos) = 0, 'dispositivo: vínculos';
  assert (select count(id) from public.telegram_entrantes) = 0, 'dispositivo: entrantes';
end $$;
do $$
begin
  assert pg_temp.error_de($q$update public.notificaciones set resuelta_en = now()
    where clave_dedupe = 'n2'$q$) like '42501:%', 'el dispositivo no resuelve';  -- 0250: sin grant
end $$;
select pg_temp.debe_fallar(
  $q$select app.generar_codigo_telegram_jefe('00000000-0000-0000-0000-0000000000e1')$q$,
  'dispositivo genera códigos');

-- Al cambiar de nombre declarado deja de ver las de e1
select app.declarar_personal('00000000-0000-0000-0000-0000000000e3');
do $$
begin
  assert (select array_agg(clave_dedupe) from public.notificaciones) = array['n3'], 'sigue al nombre declarado';
end $$;

-- ── Personal sin declarar (d6), quirófano (d5), kiosko (d3), pantalla (d4): nada ─
select pg_temp.como('00000000-0000-0000-0000-0000000000d6');
do $$ begin assert (select count(*) from public.notificaciones) = 0, 'sin nombre declarado'; end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
do $$
begin
  assert app.personal_declarado() = '00000000-0000-0000-0000-0000000000e1';
  assert (select count(*) from public.notificaciones) = 0, 'quirófano no lee notificaciones';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d3');
do $$
begin
  assert (select count(*) from public.notificaciones) = 0, 'kiosko: notificaciones';
  assert (select count(id) from public.mensajes_salientes) = 0, 'kiosko: outbox';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
do $$ begin assert (select count(*) from public.notificaciones) = 0, 'pantalla: notificaciones'; end $$;

-- ── Dispositivo de B (d2, e4) ──────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  assert (select array_agg(clave_dedupe) from public.notificaciones) = array['n4'];
end $$;
reset role;

-- Las funciones de dominio (no authenticated) sí pueden resolver
do $$
begin
  update public.notificaciones set resuelta_en = now() where clave_dedupe = 'n3';
  assert (select resuelta_en from public.notificaciones where clave_dedupe = 'n3') is not null;
end $$;

rollback;
