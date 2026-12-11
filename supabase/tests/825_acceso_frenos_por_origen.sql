-- Pruebas de 0825 (Acceso: lo mínimo en la búsqueda de nombres y frenos por origen). Dos unidades:
-- A (la que se prueba) y B (la vecina: lo que se frena en A no la toca).
-- · buscar_personas: nombre, grupo y el servicio; nunca el grado ni la guardia del residente; nunca
--   a la gente de B.
-- · entrar_con_pin (frenos por origen, segunda auditoría):
--   · Cambio de turno: 40 personas por la misma IP del hospital, algunas con un error: nadie frenado,
--     todas entran.
--   · Un compañero se equivoca 4 veces con c1 desde la red del hospital: el quinto equivocado dice
--     'frenado' y NO pausa; c1 escribe su PIN bueno desde ahí y entra (y su cuenta se limpia).
--   · 20 equivocados en 15 min desde una IP: frenada para todos; el bueno entra; los equivocados no
--     pausan ni alimentan el tope del hospital, pero siguen contando hacia el apagado (10).
--   · Ventana deslizante: pasadas las 2 h, el origen deja de estar frenado para esa persona.
--   · Un equipo que la persona ya usó no cuenta como origen. IPv6 por su /64.
--   · «Quitar pausa» de la jefatura y un PIN nuevo borran sus cuentas por origen.
--   · 'configuracion' (0824) no cuenta. Lo de A no frena en B. La tarea diaria limpia lo de su unidad.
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

-- ── 2. Frenar adivinanzas, nunca al dueño ──────────────────────────────────────
reset role;
create or replace function pg_temp.origen_persona(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.limites_intentos where clave like 'pin_origen_persona:%:' || persona::text
$$;
create or replace function pg_temp.tope(servicio uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso
   where servicio_id = servicio and tipo = 'pin_fallido' and detalle = 'clase otros'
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
  -- b) Un compañero se equivoca con c1 desde la misma red: al quinto, 'frenado' y sin pausa.
  for i in 1 .. 4 loop
    assert pg_temp.res('a', pg_temp.u('c1'), '000111', ip_hospital) = 'incorrecto';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c1'), '000111', ip_hospital) = 'frenado';
  assert (pg_temp.fallos(pg_temp.u('c1'))).pausado_hasta is null, 'c1 no se pausó';
  assert (pg_temp.fallos(pg_temp.u('c1'))).fallos_desde_ok = 5, 'cuenta hacia el apagado';
  -- c1, con su PIN bueno desde la misma red, entra; su cuenta por origen se limpia.
  r := pg_temp.entrar('a', pg_temp.u('c1'), '135792', ip_hospital);
  assert r.resultado = 'ok' and r.boleto is not null, r::text;
  assert pg_temp.origen_persona(pg_temp.u('c1')) = 0;
  assert (pg_temp.fallos(pg_temp.u('c1'))).fallos_desde_ok = 0;
end $$;
do $$
declare
  r record;
  tope_antes bigint := pg_temp.tope(pg_temp.u('b1'));
begin
  -- c) 20 equivocados en 15 min desde una IP (contra quien sea): frenada para todos.
  for i in 1 .. 20 loop
    assert pg_temp.res('a', gen_random_uuid(), '000111', '192.0.2.1') = 'incorrecto';
  end loop;
  for i in 1 .. 6 loop
    assert pg_temp.res('a', pg_temp.u('c3'), '000111', '192.0.2.1') = 'frenado';
  end loop;
  assert (pg_temp.fallos(pg_temp.u('c3'))).pausado_hasta is null, 'frenado: no pausa';
  assert (pg_temp.fallos(pg_temp.u('c3'))).fallos_desde_ok = 6;
  assert pg_temp.tope(pg_temp.u('b1')) = tope_antes, 'frenado: no alimenta el tope del hospital';
  r := pg_temp.entrar('a', pg_temp.u('c4'), '135792', '192.0.2.1');
  assert r.resultado = 'ok', 'el bueno entra aunque la IP esté frenada';
  -- El total por persona sigue acotado: c3 llega a 10 y su PIN se apaga.
  for i in 1 .. 3 loop
    assert pg_temp.res('a', pg_temp.u('c3'), '000111', '192.0.2.1') = 'frenado';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c3'), '000111', '192.0.2.1') = 'apagado';
  -- IPv6: la misma /64 es el mismo origen.
  for i in 1 .. 4 loop
    assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::' || i) = 'incorrecto';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::99') = 'frenado';
  -- Desde su teléfono de siempre (un equipo que ya usó) no es un origen: ni se frena ni suma.
  r := pg_temp.entrar('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::5', 'tel-c2');
  assert r.resultado = 'pausado', r::text;  -- su sexto fallo cuenta normal (y pausa: 5 en la tanda)
  -- La vecina: la IP frenada en A no lo está en B.
  assert pg_temp.res('b', pg_temp.u('c8'), '135792', '192.0.2.1') = 'ok';
end $$;
reset role;
-- d) Ventana deslizante: dos horas después, la IPv6 ya no está frenada para c2.
update privado.limites_intentos set ventana = ventana - interval '3 hours'
 where clave like 'pin_origen%' ;
update privado.pin_fallos set pausado_hasta = null, fallos_tanda = 0 where personal_id = pg_temp.u('c2');
set local role service_role;
do $$
begin
  assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::7') = 'incorrecto', 'ya no frenada';
end $$;
reset role;
-- e) «Quitar pausa» de la jefatura borra sus cuentas por origen.
select set_config('request.jwt.claim.sub', pg_temp.u('f1')::text, true);
set local role authenticated;
do $$
begin
  assert pg_temp.origen_persona(pg_temp.u('c2')) > 0;
  perform app.fn_desbloquear_pin(pg_temp.u('c2'));
  assert pg_temp.origen_persona(pg_temp.u('c2')) = 0;
end $$;
reset role;
-- f) Un PIN nuevo también.
set local role service_role;
do $$
begin
  for i in 1 .. 2 loop
    perform pg_temp.res('a', pg_temp.u('c4'), '000111', '203.0.113.9');
  end loop;
end $$;
reset role;
update privado.pines set hash = crypt(pg_temp.hx(pg_temp.u('c4'), '246813'), gen_salt('bf', 4))
 where personal_id = pg_temp.u('c4');
do $$ begin
  assert pg_temp.origen_persona(pg_temp.u('c4')) = 0, 'PIN nuevo: sin cuentas por origen';
end $$;

-- ── 4. La tarea diaria limpia lo caducado de SU unidad ─────────────────────────
update privado.limites_intentos set ventana = now() - interval '3 days'
 where clave like 'pin_origen_persona:' || pg_temp.u('a1') || ':%';
insert into privado.limites_intentos (clave, ventana, conteo) values
  ('pin_origen_persona:' || pg_temp.u('a2') || ':x:' || pg_temp.u('c8'), now() - interval '3 days', 4);
do $$
begin
  assert pg_temp.limites('pin_origen_persona:' || pg_temp.u('a1')) > 0;
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  assert pg_temp.limites('pin_origen_persona:' || pg_temp.u('a1')) = 0;
  assert pg_temp.limites('pin_origen_persona:' || pg_temp.u('a2')) = 1, 'la de B no se toca';
  assert pg_temp.limites('codigo_fallos_unidad:') >= 0;
end $$;

rollback;
