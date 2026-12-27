-- Pruebas del acceso sin login y de la RLS base. Cada bloque falla con excepción si algo no cumple.
-- Identidades: set local role authenticated + request.jwt.claim.sub = <uuid>.
begin;
\ir lib/computadora_del_piso.sql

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

-- Devuelve "SQLSTATE: mensaje" del error que lanza la consulta (o falla si no lanza).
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

-- Filas afectadas por una sentencia (0 = RLS la filtró sin error).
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

-- Tokens en claro que devuelven las funciones, para usarlos en pasos posteriores.
create temp table tokens (nombre text primary key, valor text not null);
grant select, insert on tokens to service_role;

-- ── Datos: dos unidades, un servicio en cada una ───────────────────────────────
-- Unidad A1 / servicio SA (…b1) · unidad A2 / servicio SB (…b2)
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2');

-- Usuarios: jefes con login (…f1, …f2) y dispositivos anónimos (…d1 a …d9)
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', 'jefe.a@prueba.invalid', false),
  ('00000000-0000-0000-0000-0000000000f2', 'jefe.b@prueba.invalid', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 9) n;

insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo, telegram_usuario) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Activo A', true, 'res_a'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Inactivo A', false, null),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Médico Base A', true, null),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente B', true, null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R4');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '99000001', null, null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, 'R1');

-- (Las guardas globales de RLS y privilegios viven en 999_guardas_globales.sql.)
do $$
begin
  assert not exists (
    select from information_schema.columns
     where table_schema = 'public' and table_name = 'personal_lista'
       and column_name in ('matricula', 'telegram_usuario', 'auth_user_id')),
    'la lista de nombres no expone matrícula, Telegram ni cuenta';
end $$;

-- ── Enlaces (como el servidor: service_role) ───────────────────────────────────
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role service_role;
insert into tokens values
  ('a_personal',  app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1')),
  ('a_quirofano', pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'quirofano')),
  ('a_kiosko',    pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'kiosko')),
  ('a_pantalla',  pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'pantalla')),
  ('b_personal',  app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b2'));

select app.canjear_enlace((select valor from tokens where nombre = 'a_personal'),
  '00000000-0000-0000-0000-0000000000d1', 'Navegador de prueba', '10.0.0.1');
select app.canjear_enlace((select valor from tokens where nombre = 'b_personal'),
  '00000000-0000-0000-0000-0000000000d2', 'Navegador de prueba', '10.0.0.2');
select pg_temp.abrir_sin_persona((select valor from tokens where nombre = 'a_kiosko'),
  '00000000-0000-0000-0000-0000000000d3', 'Tablet', '10.0.0.3');
select pg_temp.abrir_sin_persona((select valor from tokens where nombre = 'a_pantalla'),
  '00000000-0000-0000-0000-0000000000d4', 'Tele', '10.0.0.4');
select pg_temp.abrir_sin_persona((select valor from tokens where nombre = 'a_quirofano'),
  '00000000-0000-0000-0000-0000000000d5', 'PC de sala', '10.0.0.5');
-- d6 y d7 usarán el enlace personal de A hasta que se regenere
select app.canjear_enlace((select valor from tokens where nombre = 'a_personal'),
  '00000000-0000-0000-0000-0000000000d6', 'Celular 6', null);
select app.canjear_enlace((select valor from tokens where nombre = 'a_personal'),
  '00000000-0000-0000-0000-0000000000d7', 'Celular 7', null);
reset role;

do $$
declare
  t record;
  r record;
  encontrado bigint;
begin
  -- Token: ≥32 bytes de azar (43 caracteres base64url) y solo su SHA-256 guardado
  for t in select * from tokens loop
    assert length(t.valor) >= 43, 'token corto: ' || t.nombre;
    assert t.valor ~ '^[A-Za-z0-9_-]+$', 'token apto para URL';
    assert exists (select from privado.enlaces_acceso e
                    where e.token_hash = sha256(convert_to(t.valor, 'UTF8'))), 'hash guardado';
  end loop;
  assert (select count(distinct valor) from tokens) = 5, 'tokens distintos';

  -- El token en claro no aparece en ninguna columna de ninguna tabla
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname in ('public', 'privado', 'auditoria', 'app', 'auth')
  loop
    for t in select * from tokens loop
      execute format('select count(*) from %I.%I x where x::text like $1', r.nspname, r.relname)
        into encontrado using '%' || t.valor || '%';
      assert encontrado = 0, format('token en claro en %I.%I', r.nspname, r.relname);
      execute format('select count(*) from %I.%I x where x::text like $1', r.nspname, r.relname)
        into encontrado using '%' || encode(convert_to(t.valor, 'UTF8'), 'hex') || '%';
      assert encontrado = 0, format('token en hex en %I.%I', r.nspname, r.relname);
    end loop;
  end loop;

  -- La sesión hereda servicio, unidad y ámbito del enlace
  assert (select ambito from public.sesiones_dispositivo
           where id = '00000000-0000-0000-0000-0000000000d5') = 'quirofano';
  assert (select unidad_id from public.sesiones_dispositivo
           where id = '00000000-0000-0000-0000-0000000000d2') = '00000000-0000-0000-0000-0000000000a2';
end $$;

-- Token incorrecto y token revocado dan exactamente el mismo error
set local role service_role;
do $$
declare
  revocado text;
  inexistente text;
  vacio text;
begin
  insert into tokens values
    ('b_residente_viejo', app.crear_enlace_persona('00000000-0000-0000-0000-0000000000e4'));
  insert into tokens values
    ('b_residente', app.crear_enlace_persona('00000000-0000-0000-0000-0000000000e4'));

  revocado := pg_temp.error_de(format(
    'select app.canjear_enlace(%L, %L, null, null)',
    (select valor from tokens where nombre = 'b_residente_viejo'), '00000000-0000-0000-0000-0000000000d8'));
  inexistente := pg_temp.error_de(format(
    'select app.canjear_enlace(%L, %L, null, null)',
    'token-que-no-existe-aaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000d8'));
  vacio := pg_temp.error_de(
    $q$select app.canjear_enlace(null, '00000000-0000-0000-0000-0000000000d8', null, null)$q$);
  assert revocado = inexistente, format('errores distintos: %s / %s', revocado, inexistente);
  assert vacio = inexistente, 'token nulo da el mismo error';
end $$;
-- Un usuario que no es anónimo (el jefe) no puede canjear enlaces
select pg_temp.debe_fallar(format('select app.canjear_enlace(%L, %L, null, null)',
  (select valor from tokens where nombre = 'b_residente'), '00000000-0000-0000-0000-0000000000f1'),
  'canje con usuario no anónimo');
reset role;

do $$
begin
  assert not exists (
    select from privado.enlaces_acceso where revocado_en is null and para_piso
     group by servicio_id having count(*) > 1), 'un enlace del piso vigente por servicio';
  assert (select count(*) from privado.enlaces_acceso
           where personal_id = '00000000-0000-0000-0000-0000000000e4') = 2;
end $$;

-- ── Sin sesión no se lee nada ──────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert app.servicio_id() is null and app.ambito() is null and not app.es_jefe();
  assert (select count(*) from public.unidades) = 0, 'sin sesión: unidades';
  assert (select count(*) from public.servicios) = 0, 'sin sesión: servicios';
  assert (select count(*) from public.configuracion_servicio) = 0, 'sin sesión: configuración';
  assert (select count(*) from public.configuracion_historial) = 0, 'sin sesión: historial';
  assert (select count(*) from public.personal) = 0, 'sin sesión: personal';
  assert (select count(*) from public.personal_lista) = 0, 'sin sesión: lista';
  assert (select count(*) from public.sesiones_dispositivo) = 0, 'sin sesión: sesiones';
end $$;
-- Usuario anónimo que nunca canjeó un enlace: igual que sin sesión
select pg_temp.como('00000000-0000-0000-0000-0000000000d9');
do $$
begin
  assert (select count(*) from public.personal) = 0, 'anónimo sin canje: personal';
  assert (select count(*) from public.servicios) = 0, 'anónimo sin canje: servicios';
  assert (select count(*) from public.sesiones_dispositivo) = 0, 'anónimo sin canje: sesiones';
end $$;
select pg_temp.debe_fallar(
  $q$select app.declarar_personal('00000000-0000-0000-0000-0000000000e1')$q$,
  'declarar sin sesión de dispositivo');
reset role;

set local role anon;
select pg_temp.debe_fallar($q$select * from public.personal$q$, 'anon no lee personal');
select pg_temp.debe_fallar($q$select * from public.servicios$q$, 'anon no lee servicios');
select pg_temp.debe_fallar($q$select * from public.personal_lista$q$, 'anon no lee la lista');
select pg_temp.debe_fallar($q$select * from public.sesiones_dispositivo$q$, 'anon no lee sesiones');
reset role;

-- ── Dispositivo personal del servicio A (d1) ───────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$ begin
  assert (select count(*) from public.personal) = 0 and app.servicio_id() is null, 'sin que nadie entre, no lee';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
do $$
begin
  assert app.ambito() = 'personal';
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000000b1';
  assert app.unidad_id() = '00000000-0000-0000-0000-0000000000a1';
  assert not app.es_jefe();
  assert (select count(*) from public.unidades) = 1;
  assert (select id from public.unidades) = '00000000-0000-0000-0000-0000000000a1';
  assert (select count(*) from public.servicios) = 1;
  assert (select id from public.servicios) = '00000000-0000-0000-0000-0000000000b1';
  assert (select count(*) from public.configuracion_servicio) = 1;
  assert (select count(*) from public.configuracion_historial) = 0, 'historial solo para el jefe';
  -- Activos de A: jefe, residente activo y médico de base
  assert (select count(*) from public.personal) = 3, 'personal activo de A';
  assert not exists (select from public.personal where not activo), 'sin inactivos';
  assert not exists (select from public.personal
                      where servicio_id <> '00000000-0000-0000-0000-0000000000b1'), 'nada de B';
  assert (select count(*) from public.personal_lista) = 3;
  assert not exists (select from public.personal_lista
                      where id = '00000000-0000-0000-0000-0000000000e4'), 'lista sin B';
  -- Solo su propia sesión
  assert (select count(*) from public.sesiones_dispositivo) = 1;
  assert (select id from public.sesiones_dispositivo) = '00000000-0000-0000-0000-0000000000d1';
  assert (select count(*) from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000000b2') = 0;
end $$;

-- Un dispositivo no escribe configuración ni personal
do $$
begin
  assert pg_temp.filas($q$update public.configuracion_servicio
    set camas_censables = 9$q$) = 0, 'dispositivo edita configuración';
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Cambiado'$q$) = 0,
    'dispositivo edita personal';
  assert pg_temp.error_de($q$select app.fn_editar_persona('00000000-0000-0000-0000-0000000000e1', 'nombre_completo', 'Cambiado')$q$)
    like '42501:%', 'dispositivo edita personal por la función';
end $$;
-- 0250: servicio, unidad y etiqueta de la sesión ya no se escriben directo (ni el jefe).
select pg_temp.debe_fallar($q$update public.servicios set nombre = 'Cambiado'$q$, 'dispositivo edita servicio');
select pg_temp.debe_fallar($q$update public.unidades set nombre = 'Cambiado'$q$, 'dispositivo edita unidad');
select pg_temp.debe_fallar($q$update public.sesiones_dispositivo set etiqueta = 'mía'$q$, 'dispositivo edita su sesión');
select pg_temp.debe_fallar(
  $q$insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      'residente', 'Residente Intruso')$q$, 'dispositivo da de alta personal');
select pg_temp.debe_fallar($q$delete from public.personal$q$, 'delete en personal');
select pg_temp.debe_fallar($q$delete from public.sesiones_dispositivo$q$, 'delete en sesiones');
select pg_temp.debe_fallar($q$update public.configuracion_servicio set version = 99$q$,
  'la versión no se edita a mano');
select pg_temp.debe_fallar($q$update public.sesiones_dispositivo set personal_declarado_id = null$q$,
  'personal declarado solo por función');

-- Privado y funciones del servidor: cerrados para authenticated
select pg_temp.debe_fallar($q$select * from privado.enlaces_acceso$q$, 'privado.enlaces_acceso');
select pg_temp.debe_fallar($q$select * from privado.tokens_recurso$q$, 'privado.tokens_recurso');
select pg_temp.debe_fallar($q$select * from privado.limites_intentos$q$, 'privado.limites_intentos');
select pg_temp.debe_fallar(
  $q$select app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1')$q$,
  'authenticated no crea enlaces');
select pg_temp.debe_fallar(
  $q$select app.canjear_enlace('x', '00000000-0000-0000-0000-0000000000d1', null, null)$q$,
  'authenticated no canjea');
select pg_temp.debe_fallar(
  $q$select app.revocar_sesion('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1')$q$,
  'authenticated no revoca por función');
select pg_temp.debe_fallar($q$select app.registrar_intento('x', 1, '1 minute')$q$,
  'authenticated no toca límites');

-- Entra solo personal activo del mismo servicio
select pg_temp.debe_fallar(
  $q$select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e4')$q$,
  'entra personal de otro servicio');
select pg_temp.debe_fallar(
  $q$select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e2')$q$,
  'entra personal inactivo');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
do $$
begin
  assert app.personal_declarado() = '00000000-0000-0000-0000-0000000000e1', 'nombre declarado';
end $$;

-- Telegram: un dispositivo no lo puede pedir (error de permiso, no solo cero filas)
do $$
begin
  assert pg_temp.error_de($q$select telegram_usuario from public.personal$q$) like '42501:%',
    'dispositivo pide telegram_usuario';
  assert pg_temp.error_de($q$select * from public.personal$q$) like '42501:%',
    'select * incluye telegram_usuario';
  assert pg_temp.error_de($q$select * from app.personal_telegram()$q$) like '42501:%',
    'dispositivo usa app.personal_telegram()';
  -- La matrícula sí (se imprime en la hoja de programación)
  assert (select matricula from public.medicos_base
           where personal_id = '00000000-0000-0000-0000-0000000000e3') = '99000001', 'matrícula visible';
  assert (select grado from public.residentes
           where personal_id = '00000000-0000-0000-0000-0000000000e1') is not null, 'grado visible';
  assert not exists (select from public.residentes
           where personal_id = '00000000-0000-0000-0000-0000000000e2'), 'datos del inactivo, no';
end $$;

-- ── Dispositivo del servicio B (d2): no ve nada de A ───────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e4');
do $$
begin
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000000b2';
  assert (select count(*) from public.personal) = 2, 'jefe B y residente B';
  assert not exists (select from public.personal
                      where servicio_id = '00000000-0000-0000-0000-0000000000b1'), 'nada de A';
  assert (select array_agg(id) from public.unidades) = array['00000000-0000-0000-0000-0000000000a2'::uuid];
  assert (select array_agg(id) from public.servicios) = array['00000000-0000-0000-0000-0000000000b2'::uuid];
  assert (select array_agg(servicio_id) from public.configuracion_servicio)
       = array['00000000-0000-0000-0000-0000000000b2'::uuid];
  assert (select array_agg(id) from public.sesiones_dispositivo)
       = array['00000000-0000-0000-0000-0000000000d2'::uuid];
end $$;
select pg_temp.debe_fallar(
  $q$select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1')$q$,
  'B declara personal de A');

-- ── Equipos sin persona: kiosko (d3), pantalla (d4) y quirófano (d5) no leen ni escriben (1611) ─
select pg_temp.como('00000000-0000-0000-0000-0000000000d3');
do $$
begin
  assert app.ambito() is null and (app.sesion()).id is null and app.servicio_id() is null;
  assert (select count(*) from public.personal) = 0, 'kiosko: personal';
  assert (select count(*) from public.personal_lista) = 0, 'kiosko: lista';
  assert (select count(*) from public.configuracion_servicio) = 0, 'kiosko: configuración';
  assert (select count(*) from public.configuracion_historial) = 0, 'kiosko: historial';
  assert (select count(*) from public.servicios) = 0, 'kiosko: servicios';
  assert (select count(*) from public.unidades) = 0, 'kiosko: unidades';
  assert (select count(*) from public.sesiones_dispositivo) = 0, 'kiosko: ni su sesión';
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 9$q$) = 0;
end $$;
select pg_temp.debe_fallar(
  $q$select app.declarar_personal('00000000-0000-0000-0000-0000000000e1')$q$,
  'el kiosko no declara personal');
select pg_temp.debe_fallar($q$select * from app.personal_telegram()$q$, 'kiosko lee telegram');

select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
do $$
begin
  assert app.ambito() is null and (app.sesion()).id is null and app.servicio_id() is null;
  assert (select count(*) from public.personal) = 0, 'pantalla: personal';
  assert (select count(*) from public.personal_lista) = 0, 'pantalla: lista';
  assert (select count(*) from public.configuracion_servicio) = 0, 'pantalla: configuración';
  assert (select count(*) from public.servicios) = 0, 'pantalla: servicios';
  assert (select count(*) from public.unidades) = 0, 'pantalla: unidades';
  assert (select count(*) from public.sesiones_dispositivo) = 0, 'pantalla: ni su sesión';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
do $$
begin
  assert app.ambito() is null and (app.sesion()).id is null and app.servicio_id() is null;
  assert (select count(*) from public.personal) = 0;
  assert (select count(*) from public.configuracion_servicio) = 0;
  assert pg_temp.filas($q$update public.personal set activo = false$q$) = 0;
  assert pg_temp.error_de($q$select app.fn_baja_persona('00000000-0000-0000-0000-0000000000e1')$q$) like '42501:%';
end $$;
reset role;

-- ── Jefe del servicio A (f1) ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert app.es_jefe() and app.ambito() = 'jefe';
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000000b1';
  assert app.sesion() is null or (app.sesion()).id is null, 'el jefe no usa sesión de dispositivo';
  assert (select count(*) from public.personal) = 4, 'jefe ve activos e inactivos de A';
  assert not exists (select from public.personal
                      where servicio_id = '00000000-0000-0000-0000-0000000000b2'), 'jefe A no ve B';
  assert (select count(*) from public.configuracion_historial) = 1, 'historial de A';
  assert (select count(*) from public.servicios) = 1;
  assert (select count(*) from public.unidades) = 1;
  -- Sesiones de A: d1, d3, d4, d5, d6, d7
  assert (select count(*) from public.sesiones_dispositivo) = 6, 'sesiones del servicio A';
  assert not exists (select from public.sesiones_dispositivo
                      where id = '00000000-0000-0000-0000-0000000000d2'), 'sin sesiones de B';

  -- No modifica nada de B (servicio y unidad ya no se escriben directo ni los propios: 0250)
  assert pg_temp.error_de($q$update public.servicios set nombre = 'Tomado'
    where id = '00000000-0000-0000-0000-0000000000b2'$q$) like '42501:%', 'jefe A edita servicio B';
  assert pg_temp.error_de($q$update public.unidades set nombre = 'Tomada'
    where id = '00000000-0000-0000-0000-0000000000a2'$q$) like '42501:%', 'jefe A edita unidad B';
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 1
    where servicio_id = '00000000-0000-0000-0000-0000000000b2'$q$) = 0, 'jefe A edita config B';
  assert pg_temp.filas($q$update public.personal set activo = false
    where id = '00000000-0000-0000-0000-0000000000e4'$q$) = 0, 'jefe A edita personal B';
  assert pg_temp.error_de($q$select app.fn_baja_persona('00000000-0000-0000-0000-0000000000e4')$q$) like 'P0002:%',
    'jefe A edita personal B por la función';
  assert pg_temp.filas($q$update public.sesiones_dispositivo set revocada_en = now()
    where id = '00000000-0000-0000-0000-0000000000d2'$q$) = 0, 'jefe A revoca sesión B';

  -- Sí modifica lo suyo
  assert pg_temp.filas($q$update public.configuracion_servicio
    set umbrales = jsonb_set(umbrales, '{hb_minima_cirugia}', '9')$q$) = 1, 'jefe edita su config';
  assert (select version from public.configuracion_servicio) = 2;
  assert (select count(*) from public.configuracion_historial) = 2, 'versión nueva en historial';
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Residente Activo A.'
    where id = '00000000-0000-0000-0000-0000000000e1'$q$) = 1, 'jefe edita su personal';
  assert pg_temp.filas($q$update public.residentes set grado = 'R3'
    where personal_id = '00000000-0000-0000-0000-0000000000e1'$q$) = 1, 'jefe edita su residente';
  assert pg_temp.filas($q$update public.residentes set grado = 'R3'
    where personal_id = '00000000-0000-0000-0000-0000000000e4'$q$) = 0, 'jefe A edita residente B';
  -- Lo mismo, por la función de la ficha (1336).
  perform app.fn_editar_persona('00000000-0000-0000-0000-0000000000e1', 'nombre_completo', 'Residente Activo A..');
  assert (select nombre_completo from public.personal where id = '00000000-0000-0000-0000-0000000000e1')
       = 'Residente Activo A..', 'jefe edita su personal por la función';
  perform app.fn_editar_persona('00000000-0000-0000-0000-0000000000e1', 'grado', 'R4');
  assert (select grado from public.residentes where personal_id = '00000000-0000-0000-0000-0000000000e1') = 'R4',
    'jefe edita su residente por la función';
  assert pg_temp.error_de($q$select app.fn_editar_persona('00000000-0000-0000-0000-0000000000e4', 'grado', 'R3')$q$)
    like 'P0002:%', 'jefe A edita residente B por la función';
  -- Alta: persona y datos propios en una transacción, por la función (0173).
  perform app.fn_guardias_iniciar(array['A']);
  perform app.fn_alta_residente('Residente Nuevo A', 'R1', (select id from public.guardias where nombre = 'A'));
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2',
      'residente', 'Residente Plantado en B')$q$, 'jefe A da de alta en B');

-- Telegram: tampoco el jefe por la tabla; sí por la función, y solo de su servicio
do $$
begin
  assert pg_temp.error_de($q$select telegram_usuario from public.personal$q$) like '42501:%',
    'la columna sigue cerrada para el jefe';
  assert (select telegram_usuario from app.personal_telegram()
           where personal_id = '00000000-0000-0000-0000-0000000000e1') = 'res_a', 'jefe lee telegram';
  assert (select count(*) from app.personal_telegram()) = 5, 'todo el personal de A (con inactivos)';
  assert not exists (select from app.personal_telegram()
                      where personal_id in ('00000000-0000-0000-0000-0000000000e4',
                                            '00000000-0000-0000-0000-0000000000c2')), 'nada de B';
end $$;
select pg_temp.debe_fallar(
  $q$update public.personal set servicio_id = '00000000-0000-0000-0000-0000000000b2'
     where id = '00000000-0000-0000-0000-0000000000e1'$q$, 'jefe mueve personal de servicio');
select pg_temp.debe_fallar(
  $q$update public.personal set auth_user_id = '00000000-0000-0000-0000-0000000000d1'
     where id = '00000000-0000-0000-0000-0000000000e1'$q$, 'jefe asigna cuentas');
select pg_temp.debe_fallar($q$delete from public.personal where id = '00000000-0000-0000-0000-0000000000e2'$q$,
  'jefe borra personal');
select pg_temp.debe_fallar($q$update public.sesiones_dispositivo set servicio_id = '00000000-0000-0000-0000-0000000000b2'$q$,
  'jefe mueve sesiones');
select pg_temp.debe_fallar($q$insert into public.servicios (unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000a1', 'Otro', 'otro')$q$, 'jefe crea servicios');

-- El jefe revoca el quirófano (d5) con fecha futura: queda revocada ya, con la hora del servidor
do $$
begin
  assert pg_temp.filas($q$update public.sesiones_dispositivo set revocada_en = now() + interval '1 day'
    where id = '00000000-0000-0000-0000-0000000000d5'$q$) = 1, 'jefe revoca sesión de A';
  assert (select revocada_en from public.sesiones_dispositivo
           where id = '00000000-0000-0000-0000-0000000000d5') = now(), 'revocada con hora del servidor';
end $$;
select pg_temp.debe_fallar(
  $q$update public.sesiones_dispositivo set revocada_en = null
     where id = '00000000-0000-0000-0000-0000000000d5'$q$, 'reactivar sesión revocada');

select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
do $$
begin
  assert app.sesion() is null or (app.sesion()).id is null, 'sesión revocada = sin sesión';
  assert app.ambito() is null;
  assert (select count(*) from public.personal) = 0, 'revocada por jefe: personal';
  assert (select count(*) from public.configuracion_servicio) = 0, 'revocada por jefe: config';
  assert (select count(*) from public.sesiones_dispositivo) = 0, 'revocada por jefe: su sesión';
end $$;

-- ── Jefe del servicio B (f2) no ve lo que hizo A ───────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from public.personal) = 2;
  assert (select count(*) from public.sesiones_dispositivo) = 1;
  assert (select count(*) from public.configuracion_historial) = 1;
  assert (select (umbrales ->> 'hb_minima_cirugia')::int from public.configuracion_servicio) = 10;
end $$;
reset role;

-- ── Revocar una sesión por función corta el acceso en la siguiente consulta ────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$ begin assert (select count(*) from public.personal) = 4, 'd1 aún tiene acceso (3 + alta del jefe)'; end $$;
reset role;
set local role service_role;
-- La sesión nueva de referencia (d3) es del mismo servicio (0801).
select app.revocar_sesion('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d3');
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert (select count(*) from public.personal) = 0, 'revocada: personal';
  assert (select count(*) from public.servicios) = 0, 'revocada: servicios';
  assert (select count(*) from public.personal_lista) = 0, 'revocada: lista';
  assert app.personal_declarado() is null, 'revocada: sin nombre declarado';
end $$;
select pg_temp.debe_fallar(
  $q$select app.declarar_personal('00000000-0000-0000-0000-0000000000e1')$q$,
  'sesión revocada no declara personal');
reset role;

-- ── Regenerar el enlace personal de A revoca TODAS sus sesiones ────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d6');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
do $$ begin assert (select count(*) from public.personal) = 4, 'd6 con acceso antes de regenerar'; end $$;
reset role;

set local role service_role;
insert into tokens values
  ('a_personal_nuevo', app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1'));
select pg_temp.debe_fallar(format('select app.canjear_enlace(%L, %L, null, null)',
  (select valor from tokens where nombre = 'a_personal'), '00000000-0000-0000-0000-0000000000d8'),
  'el token viejo ya no sirve');
reset role;

do $$
begin
  assert (select count(*) from public.sesiones_dispositivo s
            join privado.enlaces_acceso e on e.id = s.enlace_id
           where e.token_hash = sha256(convert_to((select valor from tokens where nombre = 'a_personal'), 'UTF8'))
             and s.revocada_en is null) = 0, 'ninguna sesión vigente del enlace viejo';
  assert (select count(*) from public.sesiones_dispositivo
           where id in ('00000000-0000-0000-0000-0000000000d6', '00000000-0000-0000-0000-0000000000d7')
             and revocada_en is not null) = 2, 'd6 y d7 revocadas';
  assert (select revocada_en from public.sesiones_dispositivo
           where id = '00000000-0000-0000-0000-0000000000d3') is null, 'otros ámbitos intactos';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d6');
do $$ begin assert (select count(*) from public.personal) = 0, 'd6 sin acceso tras regenerar'; end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d7');
do $$ begin assert (select count(*) from public.personal) = 0, 'd7 sin acceso tras regenerar'; end $$;
reset role;

-- El token nuevo sí sirve
set local role service_role;
select app.canjear_enlace((select valor from tokens where nombre = 'a_personal_nuevo'),
  '00000000-0000-0000-0000-0000000000d8', 'Celular 8', null);
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d8');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
do $$ begin assert (select count(*) from public.personal) = 4, 'd8 entra con el enlace nuevo (3 + alta del jefe)'; end $$;
reset role;

-- ── Servicio desactivado: sus dispositivos pierden acceso ──────────────────────
update public.servicios set activo = false where id = '00000000-0000-0000-0000-0000000000b2';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$ begin assert (select count(*) from public.personal) = 0, 'servicio inactivo sin acceso'; end $$;
reset role;
set local role service_role;
select pg_temp.debe_fallar(format('select app.canjear_enlace(%L, %L, null, null)',
  (select valor from tokens where nombre = 'b_personal'), '00000000-0000-0000-0000-0000000000d9'),
  'enlace de servicio inactivo');
reset role;
update public.servicios set activo = true where id = '00000000-0000-0000-0000-0000000000b2';

-- ── Límite de intentos ─────────────────────────────────────────────────────────
set local role service_role;
do $$
begin
  assert app.registrar_intento('canje:ip-1', 3, interval '1 minute'), 'intento 1';
  assert app.registrar_intento('canje:ip-1', 3, interval '1 minute'), 'intento 2';
  assert app.registrar_intento('canje:ip-1', 3, interval '1 minute'), 'intento 3';
  assert not app.registrar_intento('canje:ip-1', 3, interval '1 minute'), 'intento 4 cortado';
  assert not app.registrar_intento('canje:ip-1', 3, interval '1 minute'), 'sigue cortado';
  assert app.registrar_intento('canje:ip-2', 3, interval '1 minute'), 'otra clave no se afecta';
end $$;
select pg_temp.debe_fallar($q$select app.registrar_intento('x', 3, interval '0 seconds')$q$,
  'ventana inválida');
reset role;

do $$
begin
  -- Ventana anterior: se limpia y el conteo vuelve a empezar
  update privado.limites_intentos set ventana = ventana - interval '1 hour' where clave = 'canje:ip-1';
  assert app.registrar_intento('canje:ip-1', 3, interval '1 minute'), 'ventana nueva';
  assert (select count(*) from privado.limites_intentos where clave = 'canje:ip-1') = 1,
    'ventanas viejas borradas';
end $$;

-- ── El servicio nunca se queda sin jefe activo ─────────────────────────────────
-- Con un solo jefe (A): no puede desactivarse a sí mismo
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select pg_temp.debe_fallar(
  $q$update public.personal set activo = false where id = '00000000-0000-0000-0000-0000000000c1'$q$,
  'el único jefe se desactiva');
do $$
begin
  assert pg_temp.error_de($q$select app.fn_baja_persona('00000000-0000-0000-0000-0000000000c1')$q$) like 'P0001:%',
    'el único jefe se desactiva por la función';
end $$;
reset role;
-- Ni el servidor puede cambiarle el tipo o desactivarlo (jefe B, sin cuenta ligada para aislar el disparador)
update public.personal set auth_user_id = null where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.debe_fallar(
  $q$update public.personal set tipo = 'residente' where id = '00000000-0000-0000-0000-0000000000c2'$q$,
  'el único jefe cambia de tipo');
select pg_temp.debe_fallar(
  $q$update public.personal set activo = false where id = '00000000-0000-0000-0000-0000000000c2'$q$,
  'el servidor desactiva al único jefe');

-- Con dos jefes en A sí se puede desactivar a uno, pero no al que queda
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Suplente A');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert pg_temp.filas($q$update public.personal set activo = false
    where id = '00000000-0000-0000-0000-0000000000c3'$q$) = 1, 'con dos jefes se desactiva uno';
end $$;
select pg_temp.debe_fallar(
  $q$update public.personal set activo = false where id = '00000000-0000-0000-0000-0000000000c1'$q$,
  'desactivar al jefe que queda');
do $$
begin
  assert pg_temp.error_de($q$select app.fn_baja_persona('00000000-0000-0000-0000-0000000000c1')$q$) like 'P0001:%',
    'desactivar al jefe que queda, por la función';
end $$;
-- Reactivar al suplente y entonces el jefe con cuenta sí puede retirarse
do $$
begin
  assert pg_temp.filas($q$update public.personal set activo = true
    where id = '00000000-0000-0000-0000-0000000000c3'$q$) = 1;
  -- Lo mismo, por las funciones (1337).
  assert app.fn_baja_persona('00000000-0000-0000-0000-0000000000c3') -> 'igual' = 'false', 'con dos jefes se desactiva uno';
  assert app.fn_reactivar_persona('00000000-0000-0000-0000-0000000000c3') -> 'igual' = 'false';
  assert pg_temp.filas($q$update public.personal set activo = false
    where id = '00000000-0000-0000-0000-0000000000c1'$q$) = 1, 'se retira con suplente activo';
  assert not app.es_jefe(), 'al desactivarse deja de ser jefe';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.personal
           where tipo = 'jefe' and activo and servicio_id = '00000000-0000-0000-0000-0000000000b1') = 1;
end $$;

rollback;
