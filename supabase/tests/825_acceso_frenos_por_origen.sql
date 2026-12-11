-- Pruebas de 0825 (Acceso: lo mínimo en la búsqueda de nombres y frenos por origen). Dos unidades:
-- A (la que se prueba) y B (la vecina: lo que se frena en A no la toca).
-- · buscar_personas: nombre, grupo y el servicio; nunca el grado ni la guardia del residente; nunca
--   a la gente de B.
-- · entrar_con_pin (frenos por origen, segunda y tercera auditoría):
--   · Cambio de turno: 40 personas por la misma IP del hospital, algunas con un error: todas entran.
--   · Un compañero se equivoca 4 veces con c1 desde la red del hospital: sin pausa, aviso a la
--     jefatura; c1 escribe su PIN bueno desde ahí y entra (y sus frenos se limpian).
--   · Un atacante con 100 intentos contra c3 desde una IP: 4 'incorrecto', 1 'frenado' y 95
--     'en_espera' (sin comprobar); c3 ni se pausa ni se apaga; al tope del hospital solo van 4.
--     Luego un intento a las 2 h, a las 8 h y a las 24 h; a lo más 3 frenados por persona en 24 h.
--   · 100 intentos contra 10 personas desde una IP: ningún PIN apagado ni pausado; al tope del
--     hospital, 16 (nunca más de 20, el máximo del origen); un solo aviso por hora y unidad.
--   · Ventana deslizante del origen (15 min). IPv6 por su /56. Un equipo que la persona ya usó (en
--     una sesión no revocada) no es un origen; uno de una sesión revocada, sí.
--   · Al apagarse un PIN (10 fallos libres desde varios orígenes) se avisa también a la jefatura.
--   · «Quitar pausa» de la jefatura y un PIN nuevo borran sus frenos. Lo de A no frena en B. La
--     tarea diaria limpia lo caducado de su unidad.
--   · freno_por_ip (el del servidor): ventana deslizante; consultar no suma.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000825' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-825-' || n, 'UTF8')) $$;
create or replace function pg_temp.hx(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-825', 'sha256'), 'hex') $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select pg_temp.hx(persona, pin) || ':101' $$;
create or replace function pg_temp.entrar(unidad text, persona uuid, pin text, ip text, equipo text default null)
returns record
language plpgsql as $$
declare
  r record;
begin
  r := app.entrar_con_pin((select codigo from dir where dir.unidad = entrar.unidad), persona,
                          pg_temp.ph(persona, pin), pg_temp.eq(coalesce(equipo, gen_random_uuid()::text)),
                          'x', ip::inet);
  return r;
end $$;
create or replace function pg_temp.res(unidad text, persona uuid, pin text, ip text) returns text
language plpgsql as $$
declare
  r record;
begin
  r := app.entrar_con_pin((select codigo from dir where dir.unidad = res.unidad), persona,
                          pg_temp.ph(persona, pin), pg_temp.eq(gen_random_uuid()::text), 'x', ip::inet);
  return r.resultado;
end $$;
create or replace function pg_temp.fallos(persona uuid) returns privado.pin_fallos
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.pin_fallos where personal_id = persona and clase = 'otros'
$$;
create or replace function pg_temp.limites(prefijo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.limites_intentos where clave like prefijo || '%'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1): Cirugía A (b1): residentes c1, c2, c3 «Ana …» (R2, guardia A); Ortopedia A (b3): médico
--   de base c4 «Ana Ortopedia». B (a2/b2): residente c8 «Ana Vecina». Todos con PIN 135792.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 825'), (pg_temp.u('a2'), 'Hospital de prueba B 825');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios
   where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Tres'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
   where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Ana Ortopedia');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), '82500004');
-- Cambio de turno: 40 residentes más de Cirugía A («Turno 1»…«Turno 40»), ids 11…38 (hex).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.u(to_hex(n + 16)), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Turno ' || n
    from generate_series(1, 40) n;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.u(to_hex(n + 16)), pg_temp.u('a1'), pg_temp.u('b1'), 'R1' from generate_series(1, 40) n;
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.hx(x, '135792'), gen_salt('bf', 4)), 2, 101
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c3'), pg_temp.u('c4'), pg_temp.u('c8')]
                || array(select pg_temp.u(to_hex(n + 16)) from generate_series(1, 40) n)) x;
-- La jefa de Cirugía A (para «Quitar pausa») y un teléfono que c2 ya usó.
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('d2'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1'));
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado,
   equipo, revocada_en)
values (pg_temp.u('d2'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c2'), true, false, 'pin',
        true, pg_temp.eq('tel-c2'), now());
create temp table dir on commit drop as
  select case unidad_id when pg_temp.u('a1') then 'a' else 'b' end as unidad, codigo
    from privado.codigos_hospital where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2')) and revocado_en is null;
grant select on dir to public;
grant execute on all functions in schema pg_temp to public;

-- ── 1. La búsqueda: lo mínimo ──────────────────────────────────────────────────
set local role service_role;
do $$
declare
  n integer;
begin
  select count(*) into n from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana', pg_temp.eq('b'));
  assert n = 4, format('las 4 «Ana» de A (no la de B): %s', n);
  assert (select detalle from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana uno', pg_temp.eq('b')))
         = 'Cirugía A', 'solo el servicio: ni grado ni guardia';
  assert (select grupo from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana orto', pg_temp.eq('b')))
         = 'medico_base';
  assert not exists (select from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana', pg_temp.eq('b')) x
                      where x.detalle ~ 'R2|Guardia');
  assert not exists (select from app.buscar_personas((select codigo from dir where unidad = 'a'), 'vecina', pg_temp.eq('b')));
end $$;

-- ── 2. Acotar adivinanzas sin castigar al dueño ────────────────────────────────
reset role;
create or replace function pg_temp.pareja(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.limites_intentos
   where clave like 'pin_par:%:' || persona::text or clave like 'pin_frenado_persona:%:' || persona::text
$$;
create or replace function pg_temp.tope(servicio uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso
   where servicio_id = servicio and tipo = 'pin_fallido' and detalle = 'clase otros'
$$;
create or replace function pg_temp.avisos(tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.tipo = avisos.tipo and n.destinatario_id is null
$$;
create or replace function pg_temp.avisos_en(servicio uuid, tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.servicio_id = servicio and n.tipo = avisos_en.tipo
$$;
create or replace function pg_temp.apagados(personas uuid[]) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.pines where personal_id = any (personas) and apagado_en is not null
$$;
create or replace function pg_temp.pausados(personas uuid[]) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.pin_fallos where personal_id = any (personas) and pausado_hasta is not null
$$;
create or replace function pg_temp.sin_pausa(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.pin_fallos set pausado_hasta = null where personal_id = persona
$$;
create or replace function pg_temp.envejecer(prefijo text, cuanto interval) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.limites_intentos set ventana = ventana - cuanto where clave like prefijo || '%'
$$;
grant execute on all functions in schema pg_temp to public;
set local role service_role;
do $$
declare
  r record;
  ip_hospital constant text := '203.0.113.5';
begin
  -- a) Cambio de turno: 40 personas por la IP del hospital; 1 de cada 5 se equivoca una vez.
  for i in 1 .. 40 loop
    if i % 5 = 0 then
      assert pg_temp.res('a', pg_temp.u(to_hex(i + 16)), '000111', ip_hospital) = 'incorrecto';
    end if;
    assert pg_temp.res('a', pg_temp.u(to_hex(i + 16)), '135792', ip_hospital) = 'ok', format('turno %s', i);
  end loop;
  assert pg_temp.avisos('origen_frenado') = 0, 'un cambio de turno no frena nada';
  -- b) Un compañero se equivoca 4 veces con c1 desde la misma red: sin pausa; aviso a la jefatura.
  for i in 1 .. 4 loop
    assert pg_temp.res('a', pg_temp.u('c1'), '000111', ip_hospital) = 'incorrecto';
  end loop;
  assert (pg_temp.fallos(pg_temp.u('c1'))).pausado_hasta is null, 'c1 no se pausó';
  assert (pg_temp.fallos(pg_temp.u('c1'))).fallos_desde_ok = 4;
  assert pg_temp.avisos_en(pg_temp.u('b1'), 'origen_frenado') = 1
     and pg_temp.avisos_en(pg_temp.u('b3'), 'origen_frenado') = 1, 'aviso en cada servicio de la unidad';
  assert pg_temp.avisos_en(pg_temp.u('b2'), 'origen_frenado') = 0, 'nada en B';
  -- c1, con su PIN bueno desde la misma red, entra (el primer intento frenado se comprueba ya).
  r := pg_temp.entrar('a', pg_temp.u('c1'), '135792', ip_hospital);
  assert r.resultado = 'ok' and r.boleto is not null, r::text;
  assert pg_temp.pareja(pg_temp.u('c1')) = 0 and (pg_temp.fallos(pg_temp.u('c1'))).fallos_desde_ok = 0;
  -- (su pareja con esa red se borró al entrar)
end $$;
do $$
declare
  r record;
  tope_antes bigint := pg_temp.tope(pg_temp.u('b1'));
  n_incorrecto integer := 0;
  n_frenado integer := 0;
  n_espera integer := 0;
begin
  -- c) Un atacante, 100 intentos contra c3 desde una IP.
  for i in 1 .. 100 loop
    r := pg_temp.entrar('a', pg_temp.u('c3'), lpad(i::text, 6, '0'), '198.51.100.7');
    case r.resultado
      when 'incorrecto' then n_incorrecto := n_incorrecto + 1;
      when 'frenado' then n_frenado := n_frenado + 1;
      when 'en_espera' then n_espera := n_espera + 1;
         assert r.pausado_hasta between now() + interval '119 minutes' and now() + interval '121 minutes', r::text;
      else assert false, r::text;
    end case;
  end loop;
  assert (n_incorrecto, n_frenado, n_espera) = (4, 1, 95), format('%s %s %s', n_incorrecto, n_frenado, n_espera);
  assert (pg_temp.fallos(pg_temp.u('c3'))).pausado_hasta is null, 'ni pausa';
  assert (pg_temp.fallos(pg_temp.u('c3'))).fallos_desde_ok = 4, 'ni cuenta hacia el apagado';
  assert pg_temp.apagados(array[pg_temp.u('c3')]) = 0, 'ni apagado';
  assert pg_temp.tope(pg_temp.u('b1')) = tope_antes + 4, 'al tope del hospital solo los 4 libres';
  assert pg_temp.avisos_en(pg_temp.u('b1'), 'origen_frenado') = 1, 'a lo más un aviso por hora';
  -- En espera ni el PIN bueno se comprueba (no revela nada).
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '198.51.100.7') = 'en_espera';
  -- Desde otra red, c3 entra; lo que el atacante gastó en la suya no se le devuelve.
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '198.51.100.8') = 'ok';
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '198.51.100.7') = 'en_espera';
end $$;
do $$
declare
  r record;
  tope_antes bigint := pg_temp.tope(pg_temp.u('b1'));
begin
  -- d) 100 intentos contra 10 personas (Turno 1…10) desde una IP nueva: nadie apagado ni pausado.
  for k in 1 .. 10 loop
    for i in 1 .. 10 loop
      r := pg_temp.entrar('a', pg_temp.u(to_hex(k + 16)), '0' || lpad((k * 100 + i)::text, 5, '0'), '192.0.2.1');
      assert r.resultado in ('incorrecto', 'frenado', 'en_espera'), r::text;
    end loop;
  end loop;
  assert pg_temp.apagados(array(select pg_temp.u(to_hex(k + 16)) from generate_series(1, 10) k)) = 0;
  assert pg_temp.pausados(array(select pg_temp.u(to_hex(k + 16)) from generate_series(1, 10) k)) = 0;
  -- Al tope del hospital solo los libres: 4 de cada una hasta que el origen suma 20 equivocados
  -- (los frenados también cuentan para el origen): 16, nunca más de 20.
  assert pg_temp.tope(pg_temp.u('b1')) = tope_antes + 16, format('al tope: %s',
                                                                   pg_temp.tope(pg_temp.u('b1')) - tope_antes);
  -- El bueno entra aunque la IP esté frenada (su primer intento frenado se comprueba).
  assert pg_temp.res('a', pg_temp.u('c4'), '135792', '192.0.2.1') = 'ok';
  -- La vecina: la IP frenada en A no lo está en B.
  assert pg_temp.res('b', pg_temp.u('c8'), '135792', '192.0.2.1') = 'ok';
end $$;
reset role;
-- e) El horario de c3 desde la IP del atacante: a las 2 h, a las 8 h, a las 24 h…
select pg_temp.envejecer('pin_par:', interval '121 minutes');
set local role service_role;
do $$
declare
  r record;
begin
  r := pg_temp.entrar('a', pg_temp.u('c3'), '999001', '198.51.100.7');
  assert r.resultado = 'frenado' and r.pausado_hasta > now() + interval '7 hours 59 minutes', r::text;
  assert pg_temp.res('a', pg_temp.u('c3'), '999002', '198.51.100.7') = 'en_espera';
end $$;
reset role;
select pg_temp.envejecer('pin_par:', interval '481 minutes');
set local role service_role;
do $$
declare
  r record;
begin
  r := pg_temp.entrar('a', pg_temp.u('c3'), '999003', '198.51.100.7');
  assert r.resultado = 'frenado' and r.pausado_hasta > now() + interval '23 hours 59 minutes', r::text;
end $$;
reset role;
-- Tres frenados de c3 en 24 h (sumando orígenes): aunque a la pareja ya le toque, espera.
select pg_temp.envejecer('pin_par:', interval '25 hours');
set local role service_role;
do $$
declare
  r record;
begin
  r := pg_temp.entrar('a', pg_temp.u('c3'), '999004', '198.51.100.7');
  assert r.resultado = 'en_espera' and r.pausado_hasta > now() + interval '23 hours', r::text;
end $$;
reset role;
select pg_temp.envejecer('pin_frenado_persona:', interval '25 hours');
set local role service_role;
do $$ begin
  assert pg_temp.res('a', pg_temp.u('c3'), '999005', '198.51.100.7') = 'frenado';
  assert (pg_temp.fallos(pg_temp.u('c3'))).fallos_desde_ok = 0, 'nada de esto cuenta para c3';
end $$;
reset role;
-- f) Ventana deslizante del origen: 16 min después, la IP de d) ya no está frenada para todos.
select pg_temp.envejecer('pin_origen:', interval '16 minutes');
set local role service_role;
do $$ begin
  assert pg_temp.res('a', pg_temp.u('c4'), '000111', '192.0.2.1') = 'incorrecto', 'ya no frenada';
end $$;
-- g) IPv6 por su /56: ::1 de …:aa:1 y de …:aa:ff son el mismo origen; …:aa:100 es otro.
do $$
declare
  r record;
begin
  for i in 1 .. 2 loop
    assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::' || i) = 'incorrecto';
  end loop;
  for i in 1 .. 2 loop
    assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:ff::' || i) = 'incorrecto';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c2'), '000112', '2001:db8:aa:80::9') = 'frenado', 'mismo /56';
  -- Otro /56: cuenta como otro origen: es el quinto fallo libre de c2 y la pausa (como siempre).
  assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:100::1') = 'pausado';
  -- El teléfono de una sesión REVOCADA de c2 sí es un origen (frenado en el mismo /56).
  r := pg_temp.entrar('a', pg_temp.u('c2'), '000113', '2001:db8:aa:1::5', 'tel-c2');
  assert r.resultado = 'en_espera', r::text;
end $$;
reset role;
-- Su teléfono de siempre, con sesión vigente.
insert into auth.users (id, is_anonymous) values (pg_temp.u('d3'), true);
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado, equipo)
values (pg_temp.u('d3'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c2'), true, false, 'pin',
        true, pg_temp.eq('tel-c2b'));
update privado.pin_fallos set pausado_hasta = null, fallos_tanda = 0 where personal_id = pg_temp.u('c2');
set local role service_role;
do $$
declare
  r record;
begin
  -- Desde su teléfono de siempre (sesión vigente) no es un origen: se comprueba y cuenta normal.
  r := pg_temp.entrar('a', pg_temp.u('c2'), '000114', '2001:db8:aa:1::5', 'tel-c2b');
  assert r.resultado = 'incorrecto', r::text;
  r := pg_temp.entrar('a', pg_temp.u('c2'), '135792', '2001:db8:aa:1::5', 'tel-c2b');
  assert r.resultado = 'ok', r::text;
end $$;
reset role;
-- h) Al apagarse un PIN (10 fallos libres desde orígenes distintos, quitando la pausa de por
-- medio): aviso a la persona Y a la jefatura.
set local role service_role;
do $$
declare
  v text;
begin
  for i in 1 .. 10 loop
    v := pg_temp.res('a', pg_temp.u('c1'), '000111', '198.18.0.' || i);
    assert v = case when i = 10 then 'apagado' when i = 5 then 'pausado' else 'incorrecto' end,
           format('%s: %s', i, v);
    if v = 'pausado' then
      perform pg_temp.sin_pausa(pg_temp.u('c1'));
    end if;
  end loop;
end $$;
reset role;
do $$ begin
  assert exists (select from privado.pines where personal_id = pg_temp.u('c1') and apagado_en is not null);
  assert exists (select from public.notificaciones where tipo = 'pin_apagado' and destinatario_id = pg_temp.u('c1'));
  assert exists (select from public.notificaciones where tipo = 'pin_apagado' and destinatario_id is null
                   and servicio_id = pg_temp.u('b1') and titulo = 'Apagamos el PIN de Ana Uno'), 'a la jefatura';
end $$;
-- i) «Quitar pausa» de la jefatura borra sus frenos.
select set_config('request.jwt.claim.sub', pg_temp.u('f1')::text, true);
set local role authenticated;
do $$
begin
  assert pg_temp.pareja(pg_temp.u('c3')) > 0;
  perform app.fn_desbloquear_pin(pg_temp.u('c3'));
  assert pg_temp.pareja(pg_temp.u('c3')) = 0;
end $$;
reset role;
-- j) Un PIN nuevo también.
set local role service_role;
do $$
begin
  for i in 1 .. 2 loop
    perform pg_temp.res('a', pg_temp.u('c4'), '000111', '203.0.113.9');
  end loop;
end $$;
reset role;
do $$ begin
  assert pg_temp.pareja(pg_temp.u('c4')) > 0;
end $$;
update privado.pines set hash = crypt(pg_temp.hx(pg_temp.u('c4'), '246813'), gen_salt('bf', 4))
 where personal_id = pg_temp.u('c4');
do $$ begin
  assert pg_temp.pareja(pg_temp.u('c4')) = 0, 'PIN nuevo: sin frenos';
end $$;

-- ── 3. El freno por IP del servidor: ventana deslizante; consultar no suma ─────
set local role service_role;
do $$
begin
  for i in 1 .. 3 loop
    assert app.freno_por_ip('prueba825:ip', 3, interval '15 minutes', true), format('%s dentro', i);
  end loop;
  assert not app.freno_por_ip('prueba825:ip', 3, interval '15 minutes', false), 'tres contados: fuera';
  assert not app.freno_por_ip('prueba825:ip', 3, interval '15 minutes', false), 'consultar no suma';
  assert not app.freno_por_ip('prueba825:ip', 3, interval '15 minutes', true), 'rechazado: no suma';
  assert pg_temp.limites('prueba825:ip') >= 1;
  assert app.freno_por_ip('prueba825:otra', 3, interval '15 minutes', false), 'otra clave, aparte';
end $$;
reset role;
select pg_temp.envejecer('prueba825:ip', interval '16 minutes');
set local role service_role;
do $$ begin
  assert app.freno_por_ip('prueba825:ip', 3, interval '15 minutes', false), 'salieron de la ventana';
end $$;
reset role;

-- ── 4. La tarea diaria limpia lo caducado de SU unidad ─────────────────────────
update privado.limites_intentos set ventana = ventana - interval '31 days'
 where clave like 'pin_par:' || pg_temp.u('a1') || ':%';
update privado.limites_intentos set ventana = ventana - interval '3 days'
 where clave like 'pin_frenado_persona:' || pg_temp.u('a1') || ':%' or clave like 'pin_origen:' || pg_temp.u('a1') || ':%';
insert into privado.limites_intentos (clave, ventana, conteo) values
  ('pin_par:' || pg_temp.u('a2') || ':x:' || pg_temp.u('c8'), now() - interval '31 days', 4);
do $$
begin
  assert pg_temp.limites('pin_par:' || pg_temp.u('a1')) > 0;
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  assert pg_temp.limites('pin_par:' || pg_temp.u('a1')) = 0;
  assert pg_temp.limites('pin_frenado_persona:' || pg_temp.u('a1')) = 0;
  assert pg_temp.limites('pin_origen:' || pg_temp.u('a1')) = 0;
  assert pg_temp.limites('pin_par:' || pg_temp.u('a2')) = 1, 'la de B no se toca';
end $$;

rollback;
