-- Pruebas de 0825 (Acceso: lo mínimo en la búsqueda de nombres y el freno de la entrada con PIN).
-- Dos unidades: A (la que se prueba) y B (la vecina: lo que se frena en A no la toca). Las piezas
-- del freno, una por una; los escenarios completos (relevo, insider, víctima, barrido, apagado en
-- masa) están en 825_acceso_frenos_escenarios.sql.
-- · buscar_personas: nombre, grupo y el servicio; nunca el grado ni la guardia del residente; nunca
--   a la gente de B.
-- · entrar_con_pin:
--   a) Pareja: 4 fallos al momento (contados), el 5.º al momento y sin contar ('frenado', 2 h), luego
--      'en_espera' sin comprobar; a las 2 h, 8 h y 24 h un intento más. Nadie se pausa.
--   b) Origen barrido: tras 10 contados en 7 días, lo suyo ya no cuenta; aviso a la jefatura (uno).
--   c) Presupuesto de la unidad (100 en 24 h): aviso urgente; luego lo que no cuenta espera (0828).
--   d) Presupuesto de la persona (10 en 24 h): aviso con su nombre; luego lo que no cuenta espera
--      (0828: ya no hay «primer intento por origen»).
--   (Lo de 0828, orígenes de confianza y techos de la unidad, en 828_acceso_frenos_confianza.sql.)
--   e) Equipo reconocido (sesión vigente) no es origen; el de una sesión revocada, sí.
--   f) IPv6 por su /48. Refs que no existen y respuestas 'pausado'/'apagado' no cuentan para nada.
--   g) «Quitar pausa» (la jefatura), «Quitar la espera del PIN» (el moderador, con su colegiada) y un
--      PIN nuevo borran los frenos.
--   El acierto desde un origen borra solo su pareja. Lo de A no frena en B.
-- · freno_por_ip (el del servidor): ventana deslizante; consultar no suma; registrar_freno_ip avisa.
-- · La tarea diaria limpia lo caducado (también lo que no lleva unidad).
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
-- La colegiada de A tiene su anfitrión en Cirugía A; Carmen (c9) es de la colegiada.
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b1'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Carmen Colegiada');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Anestesiología');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c9'), crypt(pg_temp.hx(pg_temp.u('c9'), '135792'), gen_salt('bf', 4)), 2, 101);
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

-- ── 2. El freno, pieza por pieza ───────────────────────────────────────────────
reset role;
create or replace function pg_temp.pareja(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.limites_intentos
   where clave like 'pin_par:%:' || persona::text || ':%' or clave like 'pin_sin_contar_persona:%:' || persona::text
$$;
create or replace function pg_temp.contados(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso
   where personal_id = persona and tipo = 'pin_fallido' and detalle = 'clase otros'
$$;
create or replace function pg_temp.avisos(tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  -- En Cirugía A (b1); a Ortopedia A (b3) le llega el mismo.
  select count(*) from public.notificaciones n where n.tipo = avisos.tipo and n.servicio_id = pg_temp.u('b1')
$$;
create or replace function pg_temp.aviso(tipo text) returns public.notificaciones
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.notificaciones n where n.tipo = aviso.tipo and n.servicio_id = pg_temp.u('b1') limit 1
$$;
create or replace function pg_temp.envejecer(prefijo text, cuanto interval) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.limites_intentos set ventana = ventana - cuanto - interval '1000 years' where clave like prefijo || '%';
  update privado.limites_intentos set ventana = ventana + interval '1000 years' where ventana < now() - interval '900 years';
  -- 0828: una pareja anterior al PIN no cuenta; el PIN también «se definió antes».
  update privado.pines set actualizado_en = actualizado_en - cuanto;
$$;
create or replace function pg_temp.sin_pausa(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.pin_fallos set pausado_hasta = null, fallos_tanda = 0 where personal_id = persona
$$;
create or replace function pg_temp.borrar_frenos() returns void
language sql security definer set search_path = pg_catalog, public as $$
  delete from privado.limites_intentos where clave like 'pin_%';
  update privado.pin_fallos set pausado_hasta = null, fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0;
$$;
create or replace function pg_temp.persona(n integer) returns uuid
language sql as $$ select pg_temp.u(to_hex(n + 16)) $$;
grant execute on all functions in schema pg_temp to public;
set local role service_role;
do $$
declare
  r record;
begin
  -- a) La pareja (c1, 198.51.100.7): 4 al momento, contados; el 5.º al momento, sin contar.
  for i in 1 .. 4 loop
    assert pg_temp.res('a', pg_temp.u('c1'), '00011' || i, '198.51.100.7') = 'incorrecto';
  end loop;
  r := pg_temp.entrar('a', pg_temp.u('c1'), '000115', '198.51.100.7');
  assert r.resultado = 'frenado' and r.pausado_hasta between now() + interval '119 minutes' and now() + interval '121 minutes', r::text;
  r := pg_temp.entrar('a', pg_temp.u('c1'), '135792', '198.51.100.7');
  assert r.resultado = 'en_espera', 'en espera ni el bueno se comprueba';
  assert pg_temp.contados(pg_temp.u('c1')) = 4 and (pg_temp.fallos(pg_temp.u('c1'))).pausado_hasta is null;
  -- Desde otra red, c1 entra; la pareja de la red del atacante sigue igual.
  assert pg_temp.res('a', pg_temp.u('c1'), '135792', '198.51.100.8') = 'ok';
  assert pg_temp.res('a', pg_temp.u('c1'), '135792', '198.51.100.7') = 'en_espera';
  -- f) Refs que no existen: no cuentan para nada.
  for i in 1 .. 30 loop
    assert pg_temp.res('a', gen_random_uuid(), '000000', '198.51.100.9') = 'incorrecto';
  end loop;
end $$;
reset role;
do $$ begin
  assert not exists (select from privado.limites_intentos where clave like 'pin_contados_origen:%'
                       and conteo > 0 and clave not like '%' || md5('198.51.100.7') || '%'), 'refs inexistentes: nada';
end $$;
-- a) La escalera: a las 2 h, otro; luego 8 h; luego 24 h.
select pg_temp.envejecer('pin_par:', interval '121 minutes');
set local role service_role;
do $$
declare r record;
begin
  r := pg_temp.entrar('a', pg_temp.u('c1'), '000116', '198.51.100.7');
  assert r.resultado = 'frenado' and r.pausado_hasta > now() + interval '479 minutes', r::text;
end $$;
reset role;
select pg_temp.envejecer('pin_par:', interval '481 minutes');
set local role service_role;
do $$
declare r record;
begin
  r := pg_temp.entrar('a', pg_temp.u('c1'), '000117', '198.51.100.7');
  assert r.resultado = 'frenado' and r.pausado_hasta > now() + interval '1439 minutes', r::text;
  assert pg_temp.contados(pg_temp.u('c1')) = 4, 'lo frenado no cuenta';
end $$;
reset role;
select pg_temp.borrar_frenos();

-- b) Origen barrido: 10 contados contra 10 personas; el 11.º ya no cuenta; un aviso.
set local role service_role;
do $$
begin
  for i in 1 .. 10 loop
    assert pg_temp.res('a', pg_temp.persona(i), '000111', '192.0.2.1') = 'incorrecto';
  end loop;
  assert pg_temp.avisos('origen_frenado') = 1;
  assert pg_temp.res('a', pg_temp.persona(11), '000111', '192.0.2.1') = 'incorrecto';
  assert pg_temp.contados(pg_temp.persona(11)) = 0, 'origen barrido: no cuenta';
  assert pg_temp.res('a', pg_temp.persona(12), '000111', '192.0.2.1') = 'incorrecto';
  assert pg_temp.avisos('origen_frenado') = 1, 'un aviso';
  -- En un origen barrido todos siguen entrando: el que se equivoca una vez entra al segundo.
  assert pg_temp.res('a', pg_temp.persona(11), '135792', '192.0.2.1') = 'ok';
  -- f) 'pausado' no cuenta para el origen ni para la pareja.
end $$;
reset role;
select pg_temp.borrar_frenos();

-- c) Presupuesto de la unidad: 100 sin contar en 24 h (0828: sin «gracia»).
set local role service_role;
do $$
declare v text; r record;
begin
  -- Barrer 192.0.2.2 y gastar: 40 personas × 5 intentos.
  for i in 1 .. 10 loop perform pg_temp.res('a', pg_temp.persona(i), '000111', '192.0.2.2'); end loop;
  for i in 1 .. 40 loop
    for t in 1 .. 5 loop perform pg_temp.res('a', pg_temp.persona(i), '00022' || t, '192.0.2.2'); end loop;
  end loop;
  assert pg_temp.avisos('tope_pin_frenados') = 1, 'aviso urgente';
  assert (pg_temp.aviso('tope_pin_frenados')).severidad::text = 'urgente';
  -- Agotado: lo que no cuenta, en espera; desde una red sin barrer (cuenta) se comprueba.
  r := pg_temp.entrar('a', pg_temp.persona(30), '000333', '192.0.2.2');
  assert r.resultado = 'en_espera' and r.pausado_hasta > now() + interval '23 hours', r::text;
  assert pg_temp.res('a', pg_temp.persona(39), '000111', '192.0.2.3') = 'incorrecto';
  assert pg_temp.res('a', pg_temp.persona(39), '135792', '192.0.2.3') = 'ok';
end $$;
reset role;
select pg_temp.borrar_frenos();

-- d) Presupuesto de la persona (c3): 10 sin contar en 24 h desde 3 redes barridas.
set local role service_role;
do $$
declare r record; k integer;
begin
  for k in 1 .. 3 loop
    for i in 1 .. 10 loop perform pg_temp.res('a', pg_temp.persona(k * 10 + i), '000111', '192.0.2.1' || k); end loop;
  end loop;
  for k in 1 .. 3 loop
    for t in 1 .. 5 loop
      r := pg_temp.entrar('a', pg_temp.u('c3'), '00044' || t, '192.0.2.1' || k);
      exit when r.resultado = 'en_espera';
    end loop;
  end loop;
  assert pg_temp.avisos('pin_persona_frenada') = 1;
  assert (pg_temp.aviso('pin_persona_frenada')).titulo = 'Muchos intentos con el nombre de Ana Tres';
  assert pg_temp.contados(pg_temp.u('c3')) = 0;
  -- Sin presupuesto: desde un origen con fallos, en espera; desde otro barrido también (0828: ya no
  -- hay «primer intento por origen»); desde una red sin barrer, lo suyo cuenta y se comprueba.
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '192.0.2.13') = 'en_espera';
  for i in 1 .. 10 loop perform pg_temp.res('a', pg_temp.persona(i), '000111', '192.0.2.14'); end loop;
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '192.0.2.14') = 'en_espera', 'barrida: espera';
  -- Los 30 contados de los barridos llenaron además el techo de contados de la unidad desde fuera
  -- (0828): desde una red sin barrer también espera; en una de confianza (por donde entraron bien 5
  -- personas esta semana: la del hospital) entra.
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '192.0.2.15') = 'en_espera', 'red sin barrer, sin confianza';
  for i in 21 .. 25 loop
    assert pg_temp.res('a', pg_temp.persona(i), '135792', '192.0.2.16') = 'ok';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c3'), '135792', '192.0.2.16') = 'ok', 'la dueña desde la red de confianza';
end $$;
reset role;
select pg_temp.borrar_frenos();

-- e) Equipo reconocido. El teléfono de una sesión REVOCADA de c2 es un origen más.
set local role service_role;
do $$
declare r record;
begin
  for i in 1 .. 4 loop perform pg_temp.entrar('a', pg_temp.u('c2'), '00055' || i, '2001:db8:aa:1::5', 'tel-c2'); end loop;
  r := pg_temp.entrar('a', pg_temp.u('c2'), '000556', '2001:db8:aa:1::5', 'tel-c2');
  assert r.resultado = 'frenado', 'revocada: es un origen';
  -- f) IPv6 por su /48: otra dirección del mismo /48 (otro /56) es el mismo origen; otro /48, otro.
  assert pg_temp.res('a', pg_temp.u('c2'), '135792', '2001:db8:aa:ff00::9') = 'en_espera', 'mismo /48';
  assert pg_temp.res('a', pg_temp.u('c2'), '135792', '2001:db8:ab::9') = 'ok', 'otro /48';
end $$;
reset role;
-- Su teléfono de siempre, con sesión vigente: no es un origen (cuenta normal, sin frenos).
insert into auth.users (id, is_anonymous) values (pg_temp.u('d3'), true);
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado, equipo)
values (pg_temp.u('d3'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c2'), true, false, 'pin',
        true, pg_temp.eq('tel-c2b'));
set local role service_role;
do $$
declare r record;
begin
  for i in 1 .. 6 loop perform pg_temp.entrar('a', pg_temp.u('c4'), '00066' || i, '2001:db8:aa:1::5', 'tel-c2b'); end loop;
  r := pg_temp.entrar('a', pg_temp.u('c2'), '135792', '2001:db8:aa:1::5', 'tel-c2b');
  assert r.resultado = 'ok', r::text;
end $$;
reset role;

-- g) «Quitar pausa» de la jefatura y del moderador; PIN nuevo.
set local role service_role;
do $$ begin
  for i in 1 .. 5 loop perform pg_temp.res('a', pg_temp.u('c3'), '00077' || i, '203.0.113.9'); end loop;
  for i in 1 .. 5 loop perform pg_temp.res('a', pg_temp.u('c9'), '00077' || i, '203.0.113.9'); end loop;
end $$;
reset role;
select set_config('request.jwt.claim.sub', pg_temp.u('f1')::text, true);
set local role authenticated;
do $$
begin
  assert pg_temp.pareja(pg_temp.u('c3')) > 0;
  perform app.fn_desbloquear_pin(pg_temp.u('c3'));
  assert pg_temp.pareja(pg_temp.u('c3')) = 0;
  -- La jefa del anfitrión modera la colegiada: «Quitar pausa» no le sirve con Carmen (colegiada),
  -- pero sí «Quitar la espera del PIN» de la colegiada.
  assert pg_temp.pareja(pg_temp.u('c9')) > 0;
  begin
    perform app.fn_desbloquear_pin(pg_temp.u('c9'));
    assert false, 'Quitar pausa no es para la colegiada';
  exception when insufficient_privilege then null;
  end;
  perform app.fn_quitar_espera_colegiada(pg_temp.u('c9'));
  assert pg_temp.pareja(pg_temp.u('c9')) = 0;
  begin
    perform app.fn_quitar_espera_colegiada(pg_temp.u('c3'));
    assert false, 'una residente no es de la colegiada';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role service_role;
do $$
begin
  for i in 1 .. 2 loop perform pg_temp.res('a', pg_temp.u('c4'), '000111', '203.0.113.9'); end loop;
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
  -- Freno lleno: aviso a la jefatura de cada servicio de esa unidad (uno por hora y operación).
  perform app.registrar_freno_ip((select codigo from dir where unidad = 'a'), 'entrar_con_pin');
  perform app.registrar_freno_ip((select codigo from dir where unidad = 'a'), 'entrar_con_pin');
  perform app.registrar_freno_ip('no-existe', 'entrar_con_pin');
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.notificaciones where tipo = 'freno_ip_lleno' and servicio_id = pg_temp.u('b1')) = 1;
  assert (select count(*) from public.notificaciones where tipo = 'freno_ip_lleno' and servicio_id = pg_temp.u('b3')) = 1;
  assert (select count(*) from public.notificaciones where tipo = 'freno_ip_lleno' and unidad_id = pg_temp.u('a2')) = 0;
end $$;
set local role service_role;
do $$ begin
  null;
end $$;
reset role;
select pg_temp.envejecer('prueba825:ip', interval '16 minutes');
set local role service_role;
do $$ begin
  assert app.freno_por_ip('prueba825:ip', 3, interval '15 minutes', false), 'salieron de la ventana';
end $$;
reset role;

-- ── 4. La tarea diaria limpia lo caducado (de su unidad y lo que no lleva unidad) ─
insert into privado.limites_intentos (clave, ventana, conteo) values
  ('pin_par:' || pg_temp.u('a1') || ':' || pg_temp.u('c1') || ':x', now() - interval '31 days', 4),
  ('pin_par:' || pg_temp.u('a1') || ':' || pg_temp.u('c2') || ':y', now() - interval '20 days', 4),
  ('pin_contados_origen:' || pg_temp.u('a1') || ':x', now() - interval '9 days', 1),
  ('pin_contados_origen:' || pg_temp.u('a1') || ':y', now() - interval '6 days', 1),
  ('pin_sin_contar:' || pg_temp.u('a1'), now() - interval '3 days', 1),
  ('pin_par:' || pg_temp.u('a2') || ':' || pg_temp.u('c8') || ':x', now() - interval '31 days', 4),
  ('entrar_con_pin:abcdef', now() - interval '9 days', 3),
  ('entrar_con_pin:fedcba', now() - interval '1 day', 3),
  ('codigo:' || pg_temp.u('a1') || ':ab', now() - interval '9 days', 3),
  ('codigo:' || pg_temp.u('a2') || ':ab', now() - interval '9 days', 3);
do $$
begin
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  assert pg_temp.limites('pin_par:' || pg_temp.u('a1') || ':' || pg_temp.u('c1') || ':x') = 0;
  assert pg_temp.limites('pin_par:' || pg_temp.u('a1') || ':' || pg_temp.u('c2') || ':y') = 1, 'pareja de 20 días: sigue';
  assert pg_temp.limites('pin_contados_origen:' || pg_temp.u('a1') || ':x') = 0;
  assert pg_temp.limites('pin_contados_origen:' || pg_temp.u('a1') || ':y') = 1;
  assert not exists (select from privado.limites_intentos where clave = 'pin_sin_contar:' || pg_temp.u('a1')
                       and ventana < now() - interval '2 days');
  assert pg_temp.limites('pin_par:' || pg_temp.u('a2')) = 1, 'la de B no se toca (es de 31 días, pero de otra unidad)';
  assert pg_temp.limites('entrar_con_pin:abcdef') = 0, 'sin unidad y vieja: fuera';
  assert pg_temp.limites('entrar_con_pin:fedcba') = 1;
  assert pg_temp.limites('codigo:' || pg_temp.u('a1')) = 0, 'registrar_intento de A, viejo: fuera';
  assert pg_temp.limites('codigo:' || pg_temp.u('a2')) = 1, 'el de B, no (su tarea lo hará)';
end $$;

rollback;
