-- Matriz de escenarios del freno de la entrada con PIN (0825; cuarta auditoría de arranque). Cada
-- escenario es una prueba permanente: el diseño vale solo si TODOS pasan a la vez. Dos unidades: A
-- (400 residentes, la que se prueba) y B (la vecina: nada de A la toca). Al final, la tabla de lo
-- medido (RAISE NOTICE «Escenario …»).
--   (Cada escenario en su propio hospital, con sus 400 personas; el último es la vecina.)
--   E1 Relevo: 150 por una IP en 15 min, 26 errores de dedo (25 personas; una se equivoca dos veces):
--      entran las 150, sin esperas ni pausas.
--   E2 Insider: 25 PIN contra refs inexistentes desde la IP del hospital y luego 30 legítimos con 5
--      errores: entran los 30.
--   E3 Una persona en pausa y otra apagada reintentan 20 veces cada una: no frenan a nadie más.
--   E4 Víctima elegida: el atacante gasta desde 3 IP de fuera lo que puede contra ella (y agota el
--      presupuesto de la unidad); la red del hospital está barrida por un insider. La víctima, con su
--      PIN bueno desde un equipo nuevo en el hospital, entra a la primera.
--   E5 Barrido: 1 IP 30 días y 3 IP 10 días contra 100 personas (400 con esc.completo = 1), una
--      vuelta por día: PIN
--      comprobados acotados; aviso urgente a la jefatura; nadie apagado (con 1 IP, nadie pausado).
--   E6 Apagado en masa: 3 IP, 10 IP y 50 /64 de un mismo /48, una semana: el tope del hospital no se
--      dispara y los apagados quedan acotados (y se miden).
--   (E7, la concurrencia, está en concurrencia_acceso.sh: s, t y el interbloqueo u.)
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

-- Cada escenario en su propio hospital (unidad N, con su servicio y sus personas): nada de uno se
-- arrastra al siguiente. esc.unidad dice cuál es el del escenario en curso.
create or replace function pg_temp.unidad(n integer) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-' || lpad(to_hex(n), 12, '0'))::uuid $$;
create or replace function pg_temp.servicio(n integer) returns uuid
language sql as $$ select ('00000000-0000-0000-0001-' || lpad(to_hex(n), 12, '0'))::uuid $$;
create or replace function pg_temp.aqui() returns integer
language sql as $$ select current_setting('esc.unidad')::integer $$;
create or replace function pg_temp.persona(i integer) returns uuid
language sql as $$ select ('00000000-0000-0002-' || lpad(to_hex(pg_temp.aqui()), 4, '0') || '-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-esc-' || n, 'UTF8')) $$;
create or replace function pg_temp.hx(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-esc', 'sha256'), 'hex') $$;
-- El barrido (E5) prueba 100 personas; con esc.completo = 1 (PGOPTIONS='-c esc.completo=1'), las
-- 400 de la sonda de la auditoría (más lento: así se midieron los números de la tabla).
create or replace function pg_temp.tamano() returns integer
language sql as $$ select case when current_setting('esc.completo', true) = '1' then 400 else 100 end $$;
create temp table dir (unidad integer, codigo text) on commit drop;
create temp table r (escenario text, persona uuid, bueno boolean, resultado text, hasta timestamptz) on commit drop;
create temp table medido (escenario text, medida text, valor text) on commit drop;
grant all on dir, r, medido to public;

-- Un hospital con n personas (todas con PIN 135792).
create or replace function pg_temp.sembrar(k integer, n integer) returns void
language plpgsql as $$
begin
  perform set_config('esc.unidad', k::text, true);
  insert into public.unidades (id, nombre) values (pg_temp.unidad(k), 'Hospital escenarios ' || k);
  insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.servicio(k), pg_temp.unidad(k), 'Cirugía', 'cirugia');
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
    values (pg_temp.servicio(k), pg_temp.unidad(k), 4, '{}');
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
    select pg_temp.persona(i), pg_temp.unidad(k), pg_temp.servicio(k), 'residente', 'Persona ' || i
      from generate_series(0, n - 1) i;
  insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
    select pg_temp.persona(i), pg_temp.unidad(k), pg_temp.servicio(k), 'R1' from generate_series(0, n - 1) i;
  insert into privado.pines (personal_id, hash, version, pimienta_version)
    select pg_temp.persona(i), crypt(pg_temp.hx(pg_temp.persona(i), '135792'), gen_salt('bf', 4)), 2, 101
      from generate_series(0, n - 1) i;
  insert into dir select k, c.codigo from privado.codigos_hospital c where c.unidad_id = pg_temp.unidad(k) and c.revocado_en is null;
end $$;

-- Un intento en el hospital del escenario: persona, PIN, IP (equipo nuevo). Apunta el resultado.
create or replace function pg_temp.pin(persona uuid, pin text, ip text) returns text
language plpgsql as $$
declare x record;
begin
  x := app.entrar_con_pin((select codigo from dir where unidad = pg_temp.aqui()), persona,
                          pg_temp.hx(persona, pin) || ':101', pg_temp.eq(gen_random_uuid()::text), 'x', ip::inet);
  insert into r values (current_setting('esc.nombre', true), persona, pin = '135792', x.resultado, x.pausado_hasta);
  return x.resultado;
end $$;
-- Pasa el tiempo en el hospital del escenario: corre hacia atrás lo que el freno recuerda (cuentas
-- y pausas). La bitácora no se toca (es inmutable); el tope del hospital mira la última hora real y
-- ningún escenario junta 200 contados.
create or replace function pg_temp.pasar(cuanto interval) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  -- En dos pasos (la llave es clave + ventana): primero muy atrás, luego a su lugar.
  update privado.limites_intentos set ventana = ventana - cuanto - interval '1000 years'
   where clave like '%' || pg_temp.unidad(pg_temp.aqui())::text || '%';
  update privado.limites_intentos set ventana = ventana + interval '1000 years'
   where ventana < now() - interval '900 years';
  update privado.pin_fallos set pausado_hasta = pausado_hasta - cuanto
   where pausado_hasta is not null and unidad_id = pg_temp.unidad(pg_temp.aqui());
  -- Y cuándo se definió cada PIN (0828: una pareja anterior al PIN no cuenta).
  update privado.pines k set actualizado_en = k.actualizado_en - cuanto
    from public.personal x where x.id = k.personal_id and x.unidad_id = pg_temp.unidad(pg_temp.aqui());
  -- Con las estadísticas al día el planificador usa los índices (dentro de una sola transacción
  -- larga la tabla crece y un recorrido completo por intento haría la prueba lentísima).
  analyze privado.limites_intentos;
end $$;
create or replace function pg_temp.n(consulta text) returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v bigint; begin execute consulta into v; return v; end $$;
create or replace function pg_temp.apagados() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.pines k join public.personal p on p.id = k.personal_id
   where p.unidad_id = pg_temp.unidad(pg_temp.aqui()) and k.apagado_en is not null
$$;
create or replace function pg_temp.pausados() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.pin_fallos
   where unidad_id = pg_temp.unidad(pg_temp.aqui()) and (tandas > 0 or pausado_hasta is not null)
$$;
create or replace function pg_temp.contados() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso
   where unidad_id = pg_temp.unidad(pg_temp.aqui()) and tipo = 'pin_fallido' and detalle = 'clase otros'
$$;
create or replace function pg_temp.avisos(tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones where unidad_id = pg_temp.unidad(pg_temp.aqui()) and notificaciones.tipo = avisos.tipo
$$;
create or replace function pg_temp.disparos() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso where unidad_id = pg_temp.unidad(pg_temp.aqui()) and tipo = 'tope_hospital'
$$;
create or replace function pg_temp.medir(medida text, valor anyelement) returns void
language sql as $$ insert into medido values (current_setting('esc.nombre', true), medida, valor::text) $$;
create or replace function pg_temp.pin_apagar(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.pines set apagado_en = now() where personal_id = persona
$$;
create or replace function pg_temp.pin_pausar(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase, fallos_tanda, tandas, fallos_desde_ok, pausado_hasta)
  values (persona, pg_temp.unidad(pg_temp.aqui()), pg_temp.servicio(pg_temp.aqui()), 'otros', 0, 1, 5, now() + interval '10 minutes')
  on conflict (personal_id, clase) do update set pausado_hasta = excluded.pausado_hasta, tandas = 1, fallos_desde_ok = 5
$$;
grant execute on all functions in schema pg_temp to public;

-- ═══ E1 · Relevo: 150 personas por la IP del hospital; cada 6.ª se equivoca una vez (25) y una de
-- ellas una segunda vez: 26 errores de dedo. Entran todas, a la primera tras su error.
select pg_temp.sembrar(1, 400);
set local esc.unidad = '1';
set local role service_role;
set local esc.nombre = 'E1 relevo de 150';
do $$
declare v text; fuera integer := 0; errores integer := 0;
begin
  for i in 0 .. 149 loop
    if i % 6 = 3 then
      perform pg_temp.pin(pg_temp.persona(i), '000111', '203.0.113.5'); errores := errores + 1;
      if i % 50 = 3 then perform pg_temp.pin(pg_temp.persona(i), '000222', '203.0.113.5'); errores := errores + 1; end if;
    end if;
    v := pg_temp.pin(pg_temp.persona(i), '135792', '203.0.113.5');
    if v <> 'ok' then fuera := fuera + 1; end if;
  end loop;
  perform pg_temp.medir('errores de dedo', errores);
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  perform pg_temp.medir('respuestas a los errores', (select string_agg(resultado || ' ' || c, ', ') from
           (select resultado, count(*) c from r where escenario = current_setting('esc.nombre') and not bueno group by 1) x));
  assert errores = 26, format('errores %s', errores);
  assert fuera = 0, format('E1: %s de 150 no entran', fuera);
  assert not exists (select from r where escenario = current_setting('esc.nombre') and resultado in ('frenado', 'en_espera'));
  assert pg_temp.pausados() = 0 and pg_temp.apagados() = 0;
end $$;
reset role;

-- ═══ E2 · Insider: 25 PIN contra refs que no existen y luego 30 legítimos (5 con un error).
select pg_temp.sembrar(2, 400);
set local esc.unidad = '2';
set local role service_role;
set local esc.nombre = 'E2 insider + 30 legítimos';
do $$
declare v text; fuera integer := 0;
begin
  for i in 1 .. 25 loop perform pg_temp.pin(gen_random_uuid(), '000000', '203.0.113.5'); end loop;
  for i in 200 .. 229 loop
    if i % 6 = 0 then perform pg_temp.pin(pg_temp.persona(i), '000111', '203.0.113.5'); end if;
    v := pg_temp.pin(pg_temp.persona(i), '135792', '203.0.113.5');
    if v <> 'ok' then fuera := fuera + 1; end if;
  end loop;
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  assert fuera = 0, format('E2: %s de 30 no entran', fuera);
end $$;
reset role;

-- ═══ E3 · Una persona en pausa y otra apagada reintentan 20 veces cada una desde el hospital.
select pg_temp.sembrar(3, 400);
set local esc.unidad = '3';
select pg_temp.pin_pausar(pg_temp.persona(10)), pg_temp.pin_apagar(pg_temp.persona(11));
set local role service_role;
set local esc.nombre = 'E3 pausada y apagada reintentan';
do $$
declare v text; fuera integer := 0;
begin
  for i in 1 .. 20 loop
    assert pg_temp.pin(pg_temp.persona(10), '135792', '203.0.113.5') = 'pausado';
    assert pg_temp.pin(pg_temp.persona(11), '135792', '203.0.113.5') = 'apagado';
  end loop;
  for i in 200 .. 229 loop
    if i % 6 = 0 then perform pg_temp.pin(pg_temp.persona(i), '000111', '203.0.113.5'); end if;
    v := pg_temp.pin(pg_temp.persona(i), '135792', '203.0.113.5');
    if v <> 'ok' then fuera := fuera + 1; end if;
  end loop;
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  assert fuera = 0, format('E3: %s de 30 no entran', fuera);
end $$;
reset role;

-- ═══ E4 · Víctima elegida (persona 77). El atacante, desde 3 IP de fuera: primero las barre (10
-- fallos contados en cada una contra otras personas), agota el presupuesto de la unidad y luego
-- gasta contra la víctima todo lo que se le comprueba. Un insider barre la red del hospital.
select pg_temp.sembrar(4, 400);
set local esc.unidad = '4';
set local role service_role;
set local esc.nombre = 'E4 víctima elegida';
do $$
declare
  v text; x record; contra_victima integer := 0; k integer; ip text; j integer := 0;
begin
  -- La red del hospital es la de siempre: esta semana entraron bien por ella (0828: de confianza).
  for i in 390 .. 395 loop perform pg_temp.pin(pg_temp.persona(i), '135792', '203.0.113.5'); end loop;
  -- Barrer las 3 IP del atacante y la del hospital (insider): 10 fallos contados cada una.
  for k in 1 .. 4 loop
    ip := case when k = 4 then '203.0.113.5' else '198.51.100.' || k end;
    for i in 1 .. 10 loop perform pg_temp.pin(pg_temp.persona(300 + j), '000111', ip); j := j + 1; end loop;
  end loop;
  -- Agotar el presupuesto de la unidad: 50 personas × 3 intentos desde cada una de las 3 IP (150 gastos).
  for k in 1 .. 3 loop
    for i in 100 .. 149 loop
      for t in 1 .. 3 loop perform pg_temp.pin(pg_temp.persona(i), lpad((t * 1000 + i)::text, 6, '0'), '198.51.100.' || k); end loop;
    end loop;
  end loop;
  -- Contra la víctima: hasta que ninguna de sus 3 IP le dé otro intento.
  for k in 1 .. 3 loop
    for t in 1 .. 20 loop
      v := pg_temp.pin(pg_temp.persona(77), lpad((500000 + k * 100 + t)::text, 6, '0'), '198.51.100.' || k);
      exit when v in ('en_espera', 'pausado', 'apagado');
      contra_victima := contra_victima + 1;
    end loop;
  end loop;
  perform pg_temp.medir('PIN de la víctima comprobados desde 3 IP', contra_victima);
  perform pg_temp.medir('aviso urgente de tope de la unidad', pg_temp.avisos('tope_pin_frenados'));
  -- La víctima, PIN bueno, equipo nuevo, red del hospital (barrida).
  x := app.entrar_con_pin((select codigo from dir where unidad = pg_temp.aqui()), pg_temp.persona(77),
         pg_temp.hx(pg_temp.persona(77), '135792') || ':101', pg_temp.eq('victima'), 'x', '203.0.113.5'::inet);
  perform pg_temp.medir('la víctima desde el hospital', x.resultado);
  assert x.resultado = 'ok', format('E4: la víctima no entra: %s hasta %s', x.resultado, x.pausado_hasta);
  assert pg_temp.avisos('tope_pin_frenados') >= 1, 'E4: la jefatura sabe que se agotó el presupuesto';
end $$;
reset role;

-- ═══ E5 · Barrido de 30 días: 1 IP y luego 3 IP, una vuelta por día contra las 400 personas.
create or replace function pg_temp.barrido(ips integer, dias integer) returns void
language plpgsql as $$
declare v text; comprobados integer := 0;
begin
  for d in 1 .. dias loop
    for k in 1 .. ips loop
      for i in 0 .. pg_temp.tamano() - 1 loop
        v := pg_temp.pin(pg_temp.persona(i), lpad(((d * 10 + k) * 1000 + i)::text, 6, '0'), '198.51.100.' || (60 + k));
        if v in ('incorrecto', 'frenado') then comprobados := comprobados + 1; end if;
      end loop;
    end loop;
    perform pg_temp.pasar(interval '1 day');
  end loop;
  perform pg_temp.medir(format('PIN comprobados (%s IP, %s días)', ips, dias), comprobados);
  perform pg_temp.medir('contados para la persona', pg_temp.contados());
  perform pg_temp.medir('pausados / apagados', pg_temp.pausados() || ' / ' || pg_temp.apagados());
  perform pg_temp.medir('avisos urgentes de tope de la unidad', pg_temp.avisos('tope_pin_frenados'));
end $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.sembrar(5, pg_temp.tamano());
set local esc.unidad = '5';
set local role service_role;
set local esc.nombre = 'E5 barrido 1 IP';
do $$ begin
  perform pg_temp.barrido(1, 30);
  -- Cota: 2 de gracia por pareja + 100 al día de presupuesto + 10 contados por semana.
  assert (select valor::integer from medido where escenario = current_setting('esc.nombre') and medida like 'PIN comprobados%')
         <= 2 * pg_temp.tamano() + 100 * 30 + 10 * 5;
  assert pg_temp.apagados() = 0 and pg_temp.pausados() = 0, format('E5: pausados %s, apagados %s; %s', pg_temp.pausados(), pg_temp.apagados(), (select string_agg(medida || '=' || valor, '; ') from medido where escenario = current_setting('esc.nombre')));
  assert pg_temp.avisos('tope_pin_frenados') >= 1;
end $$;
reset role;
select pg_temp.sembrar(6, pg_temp.tamano());
set local esc.unidad = '6';
set local role service_role;
set local esc.nombre = 'E5 barrido 3 IP';
do $$ begin
  -- 10 días (con 400 personas y 30 días se midieron 5 310 comprobados).
  perform pg_temp.barrido(3, 10);
  assert (select valor::integer from medido where escenario = current_setting('esc.nombre') and medida like 'PIN comprobados%')
         <= 3 * 2 * pg_temp.tamano() + 100 * 10 + 3 * 10 * 2;
  -- Con 3 IP sus fallos contados (10 por IP y semana) pausan a algunos 10 min, con aviso; nadie se apaga.
  assert pg_temp.apagados() = 0 and pg_temp.pausados() <= 10, format('E5: pausados %s, apagados %s; %s', pg_temp.pausados(), pg_temp.apagados(), (select string_agg(medida || '=' || valor, '; ') from medido where escenario = current_setting('esc.nombre')));
end $$;
reset role;

-- ═══ E6 · Apagado en masa en una semana: el atacante concentra lo que cuenta sobre 12 personas.
create or replace function pg_temp.apagar_en_masa(ips text[], personas integer default 40, seguidos integer default 4) returns void
language plpgsql as $$
declare v text; disparos bigint;
begin
  for d in 1 .. 7 loop
    foreach v in array ips loop
      -- Cada origen, contra las primeras «personas» en orden, «seguidos» intentos cada una.
      for i in 0 .. personas - 1 loop
        for t in 1 .. seguidos loop
          perform pg_temp.pin(pg_temp.persona(i), lpad((d * 100000 + t * 1000 + i)::text, 6, '0'), v);
        end loop;
      end loop;
      -- Las pausas de 10 min no lo detienen: espera y sigue.
      perform pg_temp.pasar(interval '1 day' / (cardinality(ips) + 1));
    end loop;
    perform pg_temp.pasar(interval '1 day' / (cardinality(ips) + 1));
  end loop;
  disparos := pg_temp.disparos();
  perform pg_temp.medir('contados para la persona', pg_temp.contados());
  perform pg_temp.medir('apagados en una semana', pg_temp.apagados());
  perform pg_temp.medir('disparos del tope del hospital', disparos);
end $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.sembrar(7, 400);
set local esc.unidad = '7';
set local role service_role;
set local esc.nombre = 'E6 apagado en masa 3 IP';
do $$ begin
  perform pg_temp.apagar_en_masa(array['198.51.100.71', '198.51.100.72', '198.51.100.73'], 12);
  assert (select valor from medido where escenario = current_setting('esc.nombre') and medida = 'disparos del tope del hospital') = '0';
  assert pg_temp.apagados() <= 3, format('E6 3 IP: %s apagados', pg_temp.apagados());
end $$;
reset role;
select pg_temp.sembrar(8, 400);
set local esc.unidad = '8';
set local role service_role;
set local esc.nombre = 'E6 apagado en masa 10 IP';
do $$ begin
  perform pg_temp.apagar_en_masa(array(select '198.51.100.' || (80 + k) from generate_series(1, 10) k), 12);
  assert (select valor from medido where escenario = current_setting('esc.nombre') and medida = 'disparos del tope del hospital') = '0';
  assert pg_temp.apagados() <= 10, format('E6 10 IP: %s apagados', pg_temp.apagados());
end $$;
reset role;
select pg_temp.sembrar(9, 400);
set local esc.unidad = '9';
set local role service_role;
set local esc.nombre = 'E6 apagado en masa un /48 (50 /64)';
do $$ begin
  -- 50 /64 distintos del mismo /48, cada uno contra 10 personas, una vez al día: un solo origen.
  perform pg_temp.apagar_en_masa(array(select '2001:db8:77:' || to_hex(k) || '::1' from generate_series(1, 50) k), 10, 1);
  assert (select valor::integer from medido where escenario = current_setting('esc.nombre') and medida = 'contados para la persona') <= 10;
  assert (select valor from medido where escenario = current_setting('esc.nombre') and medida = 'disparos del tope del hospital') = '0';
  assert pg_temp.apagados() <= 1, format('E6 /48: %s apagados', pg_temp.apagados());
end $$;
reset role;

-- La vecina (otro hospital) no se enteró de nada: su gente entra y no tiene avisos.
select pg_temp.sembrar(99, 1);
set local esc.unidad = '99';
set local role service_role;
do $$ begin
  assert pg_temp.pin(pg_temp.persona(0), '135792', '198.51.100.61') = 'ok', 'la vecina entra';
end $$;
reset role;
do $$ begin
  assert pg_temp.avisos('origen_frenado') + pg_temp.avisos('tope_pin_frenados') + pg_temp.avisos('pin_persona_frenada') = 0;
end $$;

-- ── La tabla de lo medido ──────────────────────────────────────────────────────
do $$
declare m record;
begin
  for m in select * from medido order by escenario, medida loop
    raise notice 'Escenario % · % = %', m.escenario, m.medida, m.valor;
  end loop;
end $$;

rollback;
