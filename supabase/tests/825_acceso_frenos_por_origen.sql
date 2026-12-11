-- Pruebas de 0825 (Acceso: lo mínimo en la búsqueda de nombres y frenos por origen). Dos unidades:
-- A (la que se prueba) y B (la vecina: lo que se frena en A no la toca).
-- · buscar_personas: nombre, grupo y el servicio; nunca el grado ni la guardia del residente; nunca
--   a la gente de B.
-- · entrar_con_pin: 4 PIN equivocados de una IP contra una persona frenan a ESA IP para esa persona
--   ('frenado', sin pausar ni apagar a nadie, ni con el PIN bueno); desde otra IP el quinto pausa a
--   la persona (como siempre). Una IPv6 cuenta por su /64. Entrar bien (o un PIN nuevo) libera a la
--   persona. 30 equivocados de una IP en una hora: 'demasiados' hasta la hora siguiente.
--   'configuracion' (0824) no cuenta. Lo de A no frena en B. La tarea diaria limpia lo caducado de
--   su unidad.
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
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.hx(x, '135792'), gen_salt('bf', 4)), 2, 101
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c3'), pg_temp.u('c4'), pg_temp.u('c8')]) x;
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
  assert n = 4, format('las 4 de A (no la de B): %s', n);
  assert (select detalle from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana uno', pg_temp.eq('b')))
         = 'Cirugía A', 'solo el servicio: ni grado ni guardia';
  assert (select grupo from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana orto', pg_temp.eq('b')))
         = 'medico_base';
  assert not exists (select from app.buscar_personas((select codigo from dir where unidad = 'a'), 'ana', pg_temp.eq('b')) x
                      where x.detalle ~ 'R2|Guardia');
  assert not exists (select from app.buscar_personas((select codigo from dir where unidad = 'a'), 'vecina', pg_temp.eq('b')));
end $$;

-- ── 2. El origen se frena antes que la persona ─────────────────────────────────
do $$
declare
  r record;
begin
  for i in 1 .. 4 loop
    assert pg_temp.res('a', pg_temp.u('c1'), '000111', '203.0.113.5') = 'incorrecto';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c1'), '000111', '203.0.113.5') = 'frenado';
  r := pg_temp.entrar('a', pg_temp.u('c1'), '135792', '203.0.113.5');
  assert r.resultado = 'frenado' and r.boleto is null, 'ni con el bueno desde ahí';
  assert (pg_temp.fallos(pg_temp.u('c1'))).fallos_desde_ok = 4 and (pg_temp.fallos(pg_temp.u('c1'))).pausado_hasta is null,
    'la persona no se pausó';
  -- Desde otra IP el quinto sí pausa (como siempre).
  r := pg_temp.entrar('a', pg_temp.u('c1'), '000111', '198.51.100.7');
  assert r.resultado = 'pausado' and r.pausado_hasta > now(), r::text;
  -- Otra persona desde la IP frenada: su propia cuenta.
  assert pg_temp.res('a', pg_temp.u('c3'), '000111', '203.0.113.5') = 'incorrecto';
  -- IPv6: la misma /64 es el mismo origen.
  for i in 1 .. 4 loop
    assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::' || i) = 'incorrecto';
  end loop;
  assert pg_temp.res('a', pg_temp.u('c2'), '000111', '2001:db8:aa:1::99') = 'frenado';
  -- Entrar bien en otro lado la libera: la IPv6 vuelve a poder probarla.
  r := pg_temp.entrar('a', pg_temp.u('c2'), '135792', '198.51.100.8');
  assert r.resultado = 'ok' and r.boleto is not null, r::text;
  assert pg_temp.res('a', pg_temp.u('c2'), '135792', '2001:db8:aa:1::1') = 'ok';
  -- Un PIN nuevo también.
  for i in 1 .. 4 loop
    perform pg_temp.res('a', pg_temp.u('c3'), '000111', '203.0.113.9');
  end loop;
  assert pg_temp.res('a', pg_temp.u('c3'), '000111', '203.0.113.9') = 'frenado';
end $$;
reset role;
update privado.pines set hash = crypt(pg_temp.hx(pg_temp.u('c3'), '246813'), gen_salt('bf', 4))
 where personal_id = pg_temp.u('c3');
update privado.pin_fallos set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null
 where personal_id = pg_temp.u('c3');
set local role service_role;
do $$
begin
  assert pg_temp.res('a', pg_temp.u('c3'), '246813', '203.0.113.9') = 'ok', 'PIN nuevo: sin freno';
  -- La vecina: la IP frenada en A no lo está en B.
  assert pg_temp.res('b', pg_temp.u('c8'), '135792', '203.0.113.5') = 'ok';
end $$;

-- ── 3. Tope por hora de una IP ─────────────────────────────────────────────────
do $$
declare
  r record;
  n integer := 0;
begin
  -- 30 equivocados contra quien sea (aquí, personas que no existen) desde 192.0.2.1.
  for i in 1 .. 30 loop
    assert pg_temp.res('a', gen_random_uuid(), '000111', '192.0.2.1') = 'incorrecto';
  end loop;
  r := pg_temp.entrar('a', pg_temp.u('c4'), '135792', '192.0.2.1');
  assert r.resultado = 'demasiados' and r.boleto is null
     and r.pausado_hasta = date_trunc('hour', now()) + interval '1 hour', r::text;
  -- Otra IP sigue entrando.
  assert pg_temp.res('a', pg_temp.u('c4'), '135792', '192.0.2.2') = 'ok';
end $$;
reset role;

-- ── 4. La tarea diaria limpia lo caducado de SU unidad ─────────────────────────
update privado.limites_intentos set ventana = now() - interval '31 days'
 where clave like 'pin_origen_persona:' || pg_temp.u('a1') || ':%';
insert into privado.limites_intentos (clave, ventana, conteo) values
  ('pin_origen_persona:' || pg_temp.u('a2') || ':x:' || pg_temp.u('c8'), now() - interval '31 days', 4);
do $$
begin
  assert pg_temp.limites('pin_origen_persona:' || pg_temp.u('a1')) > 0;
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  assert pg_temp.limites('pin_origen_persona:' || pg_temp.u('a1')) = 0;
  assert pg_temp.limites('pin_origen_persona:' || pg_temp.u('a2')) = 1, 'la de B no se toca';
  assert pg_temp.limites('pin_origen_hora:' || pg_temp.u('a1')) > 0, 'la de esta hora sigue';
end $$;

rollback;
