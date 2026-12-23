-- Pruebas de 0802 (acceso, PIN de 6 con prehash). Dos unidades: A (la del piso que se prueba) y B
-- (la vecina, que no ve ni toca nada de A y cuyo tope no depende del de A).
-- · Formato: solo prehash de 64 hex o PIN v1 de 4 dígitos, nunca los dos.
-- · Respuesta pareja en la computadora del piso: sin PIN, PIN mal, persona inexistente, de la
--   vecina o jefe → 'incorrecto'; siempre corre bcrypt. Acceso terminado solo tras PIN correcto.
-- · El fallo cuenta también a quien no tiene PIN. 5 fallos → pausa 10 min; tandas: 20, 40, 60.
-- · Clase 'otros': 10 fallos apagan el PIN (aviso al dueño, pin_apagado); sin PIN, misma respuesta.
--   Clase 'propio': nunca se apaga. Los fallos de una clase no pausan la otra; un acierto limpia la
--   suya. El PIN apagado no cuenta en fn_estado_sesion; un PIN nuevo lo enciende.
-- · PIN v1 (4 dígitos) mientras app.pin_v1_vigente: solo para quien aún no tiene el de 6.
-- · Tope del hospital: 200 fallos/h de la clase 'otros' en A → pausa 15 min en A (evento y aviso a
--   su jefe); B sigue sin pausa.
-- · Búsquedas: 3 letras, sin acentos ni mayúsculas, nombre o apellido en cualquier orden, máximo
--   6, solo médicos de base y residentes activos del servicio de la sesión (o de la unidad del
--   código del hospital), límite de 60 por 10 min en la computadora del piso y de 30 por equipo
--   desconocido.
-- · Jefatura: pausas vigentes, quitar pausa y restablecer solo en su servicio y unidad.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000802' || n)::uuid $$;
-- Prehash como el del servidor (HMAC-SHA256 con una pimienta de prueba).
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-802', 'sha256'), 'hex') $$;
-- Computadora del piso: resultado de desbloquear con PIN de 6 (o de 4, v1).
create or replace function pg_temp.piso(persona uuid, pin text) returns text
language sql as $$
  select case when length(pin) = 4 then (app.fn_desbloquear_piso(persona, null, pin)).resultado
              else (app.fn_desbloquear_piso(persona, pg_temp.ph(persona, pin))).resultado end
$$;
create or replace function pg_temp.propio(persona uuid, pin text) returns text
language sql as $$ select (app.fn_desbloquear_con_pin(pg_temp.ph(persona, pin))).resultado $$;
-- Lecturas de privado y public como dueño (las pruebas cambian de rol).
create or replace function pg_temp.fallos(persona uuid, clase text) returns privado.pin_fallos
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.pin_fallos f where f.personal_id = persona and f.clase = fallos.clase
$$;
create or replace function pg_temp.expirar(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.pin_fallos set pausado_hasta = now() - interval '1 second'
   where personal_id = persona and pausado_hasta is not null
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo
     and (persona is null or e.personal_id = persona)
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text, destinatario uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n
   where n.servicio_id = servicio and n.tipo = avisos.tipo
     and n.destinatario_id is not distinct from avisos.destinatario
$$;
create or replace function pg_temp.apagado(persona uuid) returns boolean
language sql security definer set search_path = pg_catalog, public as $$
  select apagado_en is not null from privado.pines where personal_id = persona
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefa e1 «Ana Jefa Prueba» (cuenta f1); residentes c1 «Ana Ñúñez Páez» (PIN 6),
--   c2 «Bruno Ibáñez Soto» (sin PIN), c3 «Carla Ibarra Luz» (PIN de 4, v1), c5 «Elena Ensayo Paz»
--   (rotación terminada ayer; PIN 6), c6 «Ana Baja Rey» (inactiva; PIN 6); médico de base c4
--   «Darío Pérez Ana» (PIN 6); ocho residentes «Zeta …»; teléfono d1 de c1; piso d3.
-- B (a2/b2): jefe e2 (cuenta f2); residente c8 «Ana Núñez Vecina» (PIN 6); piso d9.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-802-a'), (pg_temp.u('a2'), 'hgz-prueba-802-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Ana Jefa Prueba', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Ñúñez Páez', true),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Ibáñez Soto', true),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Ibarra Luz', true),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Elena Ensayo Paz', true),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Baja Rey', false),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Núñez Vecina', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select ('00000000-0000-0000-0000-00000080200' || n)::uuid, pg_temp.u('a1'), pg_temp.u('b1'), 'residente',
         'Zeta Prueba ' || (array['Uno','Dos','Tres','Cuatro','Cinco','Seis','Siete','Ocho'])[n]
    from generate_series(1, 8) n;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
  select p.id, p.unidad_id, p.servicio_id, 'R1', p.id = pg_temp.u('c5'),
         case when p.id = pg_temp.u('c5') then app.hoy_del_servicio(p.servicio_id) - 1 end
    from public.personal p
   where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Pérez Ana');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '80200001');
-- PIN de 6 (v2) con el prehash de prueba; c3 con el de 4 de hoy (v1).
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.ph(x, '135792'), gen_salt('bf', 4)), 2, 1
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c4'), pg_temp.u('c5'), pg_temp.u('c6'), pg_temp.u('c8')]) x;
insert into privado.pines (personal_id, hash) values (pg_temp.u('c3'), crypt('4321', gen_salt('bf', 4)));

create temp table tok as
  select app.crear_enlace_persona(pg_temp.u('c1')) as c1,
         app.crear_enlace_piso(pg_temp.u('b1')) as piso_a,
         app.crear_enlace_piso(pg_temp.u('b2')) as piso_b;
select (app.canjear_enlace((select c1 from tok), pg_temp.u('d1'), 'Tel', null)).id;
select (app.canjear_enlace((select piso_a from tok), pg_temp.u('d3'), 'Piso A', null)).id;
select (app.canjear_enlace((select piso_b from tok), pg_temp.u('d9'), 'Piso B', null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_definir_pin(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_desbloquear_con_pin(text, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_desbloquear_piso(uuid, text, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.buscar_en_piso(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.buscar_personas(text, text, bytea)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.buscar_personas(text, text, bytea)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.buscar_personas(text, text, bytea)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.personal_para_piso()', 'EXECUTE'), 'retirada';
  assert not has_function_privilege('authenticated', 'app.comprobar_pin(uuid, text, text, text, boolean)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.comprobar_pin(uuid, text, text, text, boolean)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.tope_hospital_vigente(uuid)', 'EXECUTE');
  assert to_regprocedure('app.fn_desbloquear_piso(uuid, text)') is null, 'la versión del PIN en claro ya no existe';
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.pin_fallos'::regclass);
  assert not has_table_privilege('authenticated', 'privado.pin_fallos', 'SELECT');
  assert not has_table_privilege('service_role', 'privado.pin_fallos', 'SELECT');
end $$;

-- ── 1. Formato y respuesta pareja en la computadora del piso ───────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
declare
  t0 timestamptz;
begin
  assert pg_temp.error_de(format('select app.fn_desbloquear_piso(%L, %L)', pg_temp.u('c1'), '1234')) = '22023',
    'el PIN en claro no va como prehash';
  assert pg_temp.error_de(format('select app.fn_desbloquear_piso(%L, %L)', pg_temp.u('c1'), repeat('A', 64))) = '22023',
    'solo hex en minúsculas';
  assert pg_temp.error_de(format('select app.fn_desbloquear_piso(%L, %L, %L)', pg_temp.u('c1'),
                                 pg_temp.ph(pg_temp.u('c1'), '135792'), '1234')) = '22023', 'nunca los dos';
  assert pg_temp.error_de(format('select app.fn_desbloquear_piso(%L, null, %L)', pg_temp.u('c3'), '12345')) = '22023';

  -- Sin PIN, PIN mal, inexistente, de la vecina (aun con su PIN bueno) o jefa: lo mismo.
  assert pg_temp.piso(pg_temp.u('c2'), '135792') = 'incorrecto', 'sin PIN';
  assert pg_temp.piso(pg_temp.u('c1'), '246810') = 'incorrecto', 'PIN mal';
  t0 := clock_timestamp();
  assert pg_temp.piso(gen_random_uuid(), '135792') = 'incorrecto', 'no existe';
  assert clock_timestamp() - t0 > interval '1 millisecond', 'también corre bcrypt';
  assert pg_temp.piso(pg_temp.u('c8'), '135792') = 'incorrecto', 'de la vecina, aun con su PIN';
  assert pg_temp.piso(pg_temp.u('e1'), '135792') = 'incorrecto', 'la jefa no entra en el piso';
  assert (app.fn_desbloquear_piso(pg_temp.u('c2'), pg_temp.ph(pg_temp.u('c2'), '111111'))).pausado_hasta is null;

  -- El fallo cuenta también a quien no tiene PIN; nada para la vecina ni la jefa.
  assert (pg_temp.fallos(pg_temp.u('c2'), 'otros')).fallos_tanda = 2;
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_tanda = 1;
  assert (pg_temp.fallos(pg_temp.u('c8'), 'otros')).personal_id is null, 'la vecina no se toca';
  assert (pg_temp.fallos(pg_temp.u('e1'), 'otros')).personal_id is null;

  -- PIN correcto: entra y limpia su clase.
  assert pg_temp.piso(pg_temp.u('c1'), '135792') = 'ok';
  assert (app.sesion()).personal_declarado_id = pg_temp.u('c1');
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_tanda = 0;
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_desde_ok = 0;
  perform app.fn_bloquear_ahora();

  -- Acceso terminado (rotación o baja): solo se dice tras el PIN correcto.
  assert pg_temp.piso(pg_temp.u('c5'), '246810') = 'incorrecto';
  assert pg_temp.piso(pg_temp.u('c5'), '135792') = 'terminado';
  assert pg_temp.piso(pg_temp.u('c6'), '135792') = 'terminado';
  assert (app.sesion()).id is null, 'terminado no desbloquea';

  -- PIN de 4 (v1) mientras dure la transición, solo para quien aún no tiene el de 6.
  assert pg_temp.piso(pg_temp.u('c3'), '9999') = 'incorrecto';
  assert pg_temp.piso(pg_temp.u('c3'), '135792') = 'incorrecto', 'c3 no tiene PIN de 6';
  assert pg_temp.piso(pg_temp.u('c3'), '4321') = 'ok', 'v1 vale en el piso';
  perform app.fn_bloquear_ahora();
  assert pg_temp.piso(pg_temp.u('c1'), '1357') = 'incorrecto', 'con PIN de 6, el de 4 no sirve';
end $$;
reset role;
do $$
begin
  -- Sin la transición, el v1 no vale.
  create or replace function app.pin_v1_vigente(p_servicio uuid) returns boolean
  language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $f$
  begin return false; end $f$;
end $$;
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert pg_temp.piso(pg_temp.u('c3'), '4321') = 'incorrecto', 'v1 apagado tras la transición';
end $$;
reset role;
create or replace function app.pin_v1_vigente(p_servicio uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $f$
begin return p_servicio is not null; end $f$;
revoke all on function app.pin_v1_vigente(uuid) from public, anon, authenticated, service_role;

-- ── 2. Pausas y apagado desde otros equipos (clase 'otros') ────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
declare
  i integer;
  r record;
begin
  -- c4 (médico de base): 4 fallos → incorrecto; el 5.º pausa 10 min, aun con el PIN bueno.
  for i in 1 .. 4 loop
    assert pg_temp.piso(pg_temp.u('c4'), '000111') = 'incorrecto';
  end loop;
  r := app.fn_desbloquear_piso(pg_temp.u('c4'), pg_temp.ph(pg_temp.u('c4'), '000111'));
  assert r.resultado = 'pausado' and r.pausado_hasta = now() + interval '10 minutes', '5.º fallo: 10 min';
  r := app.fn_desbloquear_piso(pg_temp.u('c4'), pg_temp.ph(pg_temp.u('c4'), '135792'));
  assert r.resultado = 'pausado' and r.pausado_hasta = now() + interval '10 minutes', 'pausado aunque ponga el bueno';
  assert (pg_temp.fallos(pg_temp.u('c4'), 'otros')).fallos_desde_ok = 5, 'en pausa no se cuenta';
  perform pg_temp.expirar(pg_temp.u('c4'));
  -- 5 más sin acierto: el 10.º apaga el PIN (no hay segunda pausa).
  for i in 1 .. 4 loop
    assert pg_temp.piso(pg_temp.u('c4'), '000111') = 'incorrecto';
  end loop;
  assert pg_temp.piso(pg_temp.u('c4'), '000111') = 'apagado', '10.º fallo apaga';
  assert pg_temp.piso(pg_temp.u('c4'), '135792') = 'apagado', 'ya no sirve ni el bueno';
  assert pg_temp.apagado(pg_temp.u('c4'));

  -- Sin PIN, la misma respuesta (c2 ya lleva 2 fallos).
  for i in 1 .. 2 loop
    assert pg_temp.piso(pg_temp.u('c2'), '000111') = 'incorrecto';
  end loop;
  assert pg_temp.piso(pg_temp.u('c2'), '000111') = 'pausado';
  perform pg_temp.expirar(pg_temp.u('c2'));
  for i in 1 .. 4 loop
    assert pg_temp.piso(pg_temp.u('c2'), '000111') = 'incorrecto';
  end loop;
  assert pg_temp.piso(pg_temp.u('c2'), '000111') = 'apagado', 'sin PIN responde igual';
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'pin_apagado', pg_temp.u('c4')) = 1;
  assert pg_temp.avisos(pg_temp.u('b1'), 'pin_apagado', pg_temp.u('c4')) = 1, 'aviso al dueño';
  assert pg_temp.eventos(pg_temp.u('b1'), 'pin_apagado', pg_temp.u('c2')) = 1;
  assert pg_temp.avisos(pg_temp.u('b1'), 'pin_apagado', pg_temp.u('c2')) = 0, 'sin PIN no hay a quién avisar';
  assert pg_temp.eventos(pg_temp.u('b1'), 'pin_pausado', pg_temp.u('c4')) = 1;
  assert pg_temp.avisos(pg_temp.u('b1'), 'pin_bloqueado') >= 1, 'aviso de la pausa al jefe';
  assert pg_temp.eventos(pg_temp.u('b1'), 'pin_fallido', pg_temp.u('c4')) = 10;
end $$;

-- ── 3. Teléfono propio (clase 'propio'): esperas crecientes, nunca se apaga ────
-- c1: antes, 5 fallos en el piso (clase 'otros') la pausan allá pero no en su teléfono.
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
declare i integer;
begin
  for i in 1 .. 4 loop
    perform pg_temp.piso(pg_temp.u('c1'), '000111');
  end loop;
  assert pg_temp.piso(pg_temp.u('c1'), '000111') = 'pausado';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  i integer;
  t integer;
  r record;
  esperas integer[] := array[10, 20, 40, 60, 60];
begin
  assert (select tiene_pin from app.fn_estado_sesion(false));
  assert pg_temp.propio(pg_temp.u('c1'), '135792') = 'ok', 'los fallos de otros no pausan su teléfono';
  assert pg_temp.error_de(format('select app.fn_desbloquear_con_pin(%L)', '123456')) = '22023';
  for t in 1 .. 5 loop
    for i in 1 .. 4 loop
      assert pg_temp.propio(pg_temp.u('c1'), '000111') = 'incorrecto';
    end loop;
    r := app.fn_desbloquear_con_pin(pg_temp.ph(pg_temp.u('c1'), '000111'));
    assert r.resultado = 'pausado', format('tanda %s pausa', t);
    assert r.pausado_hasta = now() + make_interval(mins => esperas[t]), format('tanda %s: %s min', t, esperas[t]);
    assert pg_temp.propio(pg_temp.u('c1'), '135792') = 'pausado';
    perform pg_temp.expirar(pg_temp.u('c1'));
  end loop;
  assert (pg_temp.fallos(pg_temp.u('c1'), 'propio')).fallos_desde_ok = 25;
  assert not pg_temp.apagado(pg_temp.u('c1')), 'su teléfono nunca apaga el PIN';
  -- Los fallos del teléfono tampoco pausan el piso (la pausa de 'otros' de c1 ya se venció).
  assert pg_temp.propio(pg_temp.u('c1'), '135792') = 'ok';
  assert (pg_temp.fallos(pg_temp.u('c1'), 'propio')).tandas = 0, 'un acierto limpia su clase';
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_desde_ok = 5, 'y no la otra';
end $$;
-- 5 fallos más desde otros equipos (ya van 5): el PIN de c1 se apaga; su estado ya no lo cuenta; un
-- PIN nuevo lo enciende y limpia los fallos.
select pg_temp.como(pg_temp.u('d3'));
do $$
declare i integer;
begin
  for i in 1 .. 4 loop
    assert pg_temp.piso(pg_temp.u('c1'), '000111') = 'incorrecto';
  end loop;
  assert pg_temp.piso(pg_temp.u('c1'), '000111') = 'apagado';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert not (select tiene_pin from app.fn_estado_sesion(false)), 'apagado no cuenta';
  assert pg_temp.propio(pg_temp.u('c1'), '135792') = 'apagado';
  assert pg_temp.error_de(format('select app.fn_definir_pin(%L)', '135792')) = '22023';
  perform app.fn_definir_pin(pg_temp.ph(pg_temp.u('c1'), '975310'));
  assert (select tiene_pin from app.fn_estado_sesion(false));
  assert pg_temp.propio(pg_temp.u('c1'), '975310') = 'ok';
  assert pg_temp.propio(pg_temp.u('c1'), '135792') = 'incorrecto', 'el anterior ya no sirve';
end $$;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert pg_temp.piso(pg_temp.u('c1'), '975310') = 'ok', 'el PIN nuevo vale en el piso';
  perform app.fn_bloquear_ahora();
end $$;
reset role;
do $$
begin
  assert (select version = 2 and pimienta_version = 1 and apagado_en is null and hash like '$2%'
            from privado.pines where personal_id = pg_temp.u('c1'));
end $$;

-- ── 4. Jefatura: pausas, quitar pausa y restablecer (solo su servicio) ─────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
declare i integer;
begin
  for i in 1 .. 5 loop
    perform pg_temp.piso(pg_temp.u('c3'), '0000');
  end loop;
  assert pg_temp.piso(pg_temp.u('c3'), '4321') = 'pausado';
  assert pg_temp.error_de(format('select app.fn_desbloquear_pin(%L)', pg_temp.u('c3'))) = '42501', 'el piso no';
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert not exists (select from app.pines_bloqueados() x where x.personal_id = pg_temp.u('c3')), 'la vecina no ve';
  assert pg_temp.error_de(format('select app.fn_desbloquear_pin(%L)', pg_temp.u('c3'))) = '42501';
  assert pg_temp.error_de(format('select app.fn_restablecer_pin(%L)', pg_temp.u('c3'))) = '42501';
end $$;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert exists (select from app.pines_bloqueados() x where x.personal_id = pg_temp.u('c3'));
  assert pg_temp.error_de(format('select app.fn_desbloquear_pin(%L)', pg_temp.u('c8'))) = '42501', 'ni a la vecina';
  perform app.fn_desbloquear_pin(pg_temp.u('c3'));
  assert not exists (select from app.pines_bloqueados() x where x.personal_id = pg_temp.u('c3'));
end $$;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert pg_temp.piso(pg_temp.u('c3'), '4321') = 'ok', 'quitada la pausa';
  perform app.fn_bloquear_ahora();
end $$;
select pg_temp.como(pg_temp.u('f1'));
select app.fn_restablecer_pin(pg_temp.u('c3'));
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert pg_temp.piso(pg_temp.u('c3'), '4321') = 'incorrecto', 'restablecido: sin PIN';
end $$;

-- ── 5. Vecina: nada de A ───────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d9'));
do $$
declare
  antes integer := (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_desde_ok;
begin
  assert pg_temp.piso(pg_temp.u('c1'), '975310') = 'incorrecto', 'c1 no entra en el piso de B';
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_desde_ok = antes, 'ni le cuenta un fallo';
  assert pg_temp.piso(pg_temp.u('c8'), '135792') = 'ok', 'la suya sí';
  perform app.fn_bloquear_ahora();
end $$;

-- ── 6. Tope del hospital ───────────────────────────────────────────────────────
reset role;
do $$
begin
  assert not app.tope_hospital_vigente(pg_temp.u('a1'));
  assert not app.tope_hospital_vigente(pg_temp.u('a2'));
end $$;
-- 199 fallos de otros equipos en A en la última hora; el siguiente llega a 200.
insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, tipo, detalle)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c2'), 'pin_fallido', 'clase otros'
    from generate_series(1, 199 - (select count(*)::integer from public.eventos_acceso
                                    where unidad_id = pg_temp.u('a1') and tipo = 'pin_fallido'
                                      and detalle = 'clase otros' and ocurrido_en > now() - interval '1 hour'));
-- Y muchos en B, pero de su propio teléfono (no cuentan).
insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, tipo, detalle)
  select pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('c8'), 'pin_fallido', 'clase propio'
    from generate_series(1, 250);
set local role authenticated;
select pg_temp.como(pg_temp.u('d9'));
do $$
begin
  assert pg_temp.piso(pg_temp.u('c8'), '000111') = 'incorrecto';
end $$;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert pg_temp.piso(pg_temp.u('c5'), '000111') = 'incorrecto', 'el 200';
  assert pg_temp.piso(pg_temp.u('c5'), '000222') = 'incorrecto';
  assert pg_temp.piso(pg_temp.u('c1'), '975310') = 'ok', 'el piso (equipo registrado) sigue';
  perform app.fn_bloquear_ahora();
end $$;
reset role;
do $$
begin
  assert app.tope_hospital_vigente(pg_temp.u('a1')), 'A en pausa';
  assert not app.tope_hospital_vigente(pg_temp.u('a2')), 'B no';
  assert pg_temp.eventos(pg_temp.u('b1'), 'tope_hospital') = 1, 'un solo evento';
  assert pg_temp.avisos(pg_temp.u('b1'), 'tope_hospital') = 1, 'aviso a los jefes de A';
  assert pg_temp.eventos(pg_temp.u('b2'), 'tope_hospital') = 0;
  assert pg_temp.avisos(pg_temp.u('b2'), 'tope_hospital') = 0;
end $$;

-- ── 7. Búsquedas ───────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
declare
  i integer;
  e text;
  n integer := 0;
begin
  assert (select count(*) from app.buscar_en_piso('an')) = 0, 'menos de 3 letras: nada';
  assert (select count(*) from app.buscar_en_piso(' a  n ')) = 0;
  assert (select array_agg(ref order by nombre) from app.buscar_en_piso('ana'))
       = array[pg_temp.u('c1'), pg_temp.u('c4')],
    'nombre o apellido; sin la jefa, la inactiva, la terminada ni la vecina';
  assert (select array_agg(ref) from app.buscar_en_piso('NÚÑEZ')) = array[pg_temp.u('c1')], 'sin acentos ni mayúsculas';
  assert (select array_agg(ref) from app.buscar_en_piso('nunez')) = array[pg_temp.u('c1')];
  assert (select array_agg(ref) from app.buscar_en_piso('paez ana')) = array[pg_temp.u('c1')], 'en cualquier orden';
  assert (select array_agg(ref) from app.buscar_en_piso('perez')) = array[pg_temp.u('c4')], 'médico de base';
  assert (select count(*) from app.buscar_en_piso('ibá')) = 2, 'Ibáñez e Ibarra';
  assert (select count(*) from app.buscar_en_piso('ana ibañez')) = 0, 'todas las palabras';
  assert (select count(*) from app.buscar_en_piso('zeta')) = 6, 'máximo 6';
  assert (select count(*) from app.buscar_en_piso('ens')) = 0, 'rotación terminada';
  assert (select grupo from app.buscar_en_piso('perez')) = 'medico_base';
  assert (select grupo = 'residente' and detalle like 'R1%' from app.buscar_en_piso('paez'));
  -- Límite: 60 búsquedas por 10 min en esta computadora (ya van 10; las cortas no cuentan).
  for i in 1 .. 70 loop
    e := null;
    begin
      perform app.buscar_en_piso('zeta');
    exception when others then
      e := sqlstate;
    end;
    exit when e is not null;
    n := n + 1;
  end loop;
  assert e = '54000', 'demasiadas búsquedas';
  assert n between 40 and 50, format('el límite llegó tras %s más', n);
end $$;
-- El piso de B: solo lo suyo, con su propio límite.
select pg_temp.como(pg_temp.u('d9'));
do $$
begin
  assert (select array_agg(ref) from app.buscar_en_piso('ana')) = array[pg_temp.u('c8')], 'la vecina solo ve lo suyo';
  assert (select count(*) from app.buscar_en_piso('zeta')) = 0;
end $$;
-- Un teléfono personal no busca en el piso; tampoco llama a buscar_personas.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de($q$select * from app.buscar_en_piso('ana')$q$) = '42501';
  assert pg_temp.error_de($q$select * from app.buscar_personas('hgz-prueba-802-a', 'ana', '\x00'::bytea)$q$) = '42501';
end $$;
reset role;
set local role service_role;
do $$
declare
  eq bytea := decode(repeat('ab', 32), 'hex');
  i integer;
  e text;
  n integer := 0;
begin
  assert (select array_agg(ref order by nombre) from app.buscar_personas('hgz-prueba-802-a', 'ana', eq))
       = array[pg_temp.u('c1'), pg_temp.u('c4')], 'la unidad sale del código';
  assert (select array_agg(ref) from app.buscar_personas('HGZ-Prueba-802-B', 'ana', eq)) = array[pg_temp.u('c8')];
  assert (select detalle from app.buscar_personas('hgz-prueba-802-a', 'perez', eq)) = 'Cirugía A';
  assert (select count(*) from app.buscar_personas('no-existe', 'ana', eq)) = 0, 'código inexistente';
  assert (select count(*) from app.buscar_personas('hgz-prueba-802-a', 'an', eq)) = 0, 'menos de 3 letras';
  assert pg_temp.error_de($q$select * from app.buscar_personas('hgz-prueba-802-a', 'ana', '\x00'::bytea)$q$) = '22023';
  for i in 1 .. 40 loop
    e := null;
    begin
      perform app.buscar_personas('hgz-prueba-802-a', 'zeta', eq);
    exception when others then
      e := sqlstate;
    end;
    exit when e is not null;
    n := n + 1;
  end loop;
  assert e = '54000' and n between 20 and 29, format('límite por equipo y unidad (%s)', n);
  assert (select count(*) from app.buscar_personas('hgz-prueba-802-a', 'zeta', decode(repeat('cd', 32), 'hex'))) = 6,
    'otro equipo, su propio límite';
  assert (select count(*) from app.buscar_personas('hgz-prueba-802-b', 'ana', eq)) = 1, 'la otra unidad, su propio límite';
end $$;
reset role;

rollback;
