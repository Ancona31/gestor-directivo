-- Matriz de escenarios del freno de la entrada con PIN (0825; cuarta auditoría de arranque). Cada
-- escenario es una prueba permanente: el diseño vale solo si TODOS pasan a la vez. Dos unidades: A
-- (400 residentes, la que se prueba) y B (la vecina: nada de A la toca). Al final, la tabla de lo
-- medido (RAISE NOTICE «Escenario …»).
--   E1 Relevo: 150 por una IP en 15 min, 26 errores de dedo (25 personas; una se equivoca dos veces):
--      entran las 150, sin esperas ni pausas.
--   E2 Insider: 25 PIN contra refs inexistentes desde la IP del hospital y luego 30 legítimos con 5
--      errores: entran los 30.
--   E3 Una persona en pausa y otra apagada reintentan 20 veces cada una: no frenan a nadie más.
--   E4 Víctima elegida: el atacante gasta desde 3 IP de fuera lo que puede contra ella (y agota el
--      presupuesto de la unidad); la red del hospital está barrida por un insider. La víctima, con su
--      PIN bueno desde un equipo nuevo en el hospital, entra a la primera.
--   E5 Barrido: 1 IP y 3 IP contra 400 personas durante 30 días (una vuelta por día): PIN
--      comprobados acotados; aviso urgente a la jefatura; nadie apagado (con 1 IP, nadie pausado).
--   E6 Apagado en masa: 3 IP, 10 IP y 50 /64 de un mismo /48, una semana: el tope del hospital no se
--      dispara y los apagados quedan acotados (y se miden).
--   (E7, la concurrencia, está en concurrencia_acceso.sh: s, t y el interbloqueo u.)
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n integer) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-' || lpad(to_hex(n), 12, '0'))::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-esc-' || n, 'UTF8')) $$;
create or replace function pg_temp.hx(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-esc', 'sha256'), 'hex') $$;

insert into public.unidades (id, nombre) values (pg_temp.u(1), 'Hospital escenarios A'), (pg_temp.u(2), 'Hospital escenarios B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u(11), pg_temp.u(1), 'Cirugía A', 'cirugia'), (pg_temp.u(12), pg_temp.u(2), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u(11), pg_temp.u(12));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.u(1000 + n), pg_temp.u(1), pg_temp.u(11), 'residente', 'Persona ' || n from generate_series(0, 399) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  values (pg_temp.u(2000), pg_temp.u(2), pg_temp.u(12), 'residente', 'Vecina B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R1' from public.personal where servicio_id in (pg_temp.u(11), pg_temp.u(12));
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select id, crypt(pg_temp.hx(id, '135792'), gen_salt('bf', 4)), 2, 101
    from public.personal where servicio_id in (pg_temp.u(11), pg_temp.u(12));
create temp table dir on commit drop as
  select unidad_id, codigo from privado.codigos_hospital where unidad_id in (pg_temp.u(1), pg_temp.u(2)) and revocado_en is null;
create temp table r (escenario text, persona uuid, bueno boolean, resultado text, hasta timestamptz) on commit drop;
create temp table medido (escenario text, medida text, valor text) on commit drop;
grant all on dir, r, medido to public;

-- Un intento: persona, PIN, IP (equipo nuevo salvo que se dé). Apunta el resultado.
create or replace function pg_temp.pin(persona uuid, pin text, ip text, unidad integer default 1) returns text
language plpgsql as $$
declare x record;
begin
  x := app.entrar_con_pin((select codigo from dir where unidad_id = pg_temp.u(unidad)), persona,
                          pg_temp.hx(persona, pin) || ':101', pg_temp.eq(gen_random_uuid()::text), 'x', ip::inet);
  insert into r values (current_setting('esc.nombre', true), persona, pin = '135792', x.resultado, x.pausado_hasta);
  return x.resultado;
end $$;
-- Borra todo lo de A entre escenarios (como si pasaran en días distintos sin memoria).
create or replace function pg_temp.limpiar() returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from privado.limites_intentos where clave like '%' || pg_temp.u(1)::text || '%';
  delete from public.eventos_acceso where unidad_id = pg_temp.u(1);
  delete from public.notificaciones where unidad_id = pg_temp.u(1);
  update privado.pin_fallos set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null
   where unidad_id = pg_temp.u(1);
  update privado.pines set apagado_en = null where personal_id in (select id from public.personal where unidad_id = pg_temp.u(1));
  delete from privado.actividad_sesiones a using public.sesiones_dispositivo s
   where s.id = a.sesion_id and s.unidad_id = pg_temp.u(1);
  delete from public.sesiones_dispositivo where unidad_id = pg_temp.u(1);
  delete from privado.boletos_acceso where unidad_id = pg_temp.u(1);
  perform set_config('session_replication_role', 'origin', true);
end $$;
-- Pasa el tiempo: corre hacia atrás todo lo que el freno recuerda (cuentas, bitácora, pausas).
create or replace function pg_temp.pasar(cuanto interval) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  -- En dos pasos (la llave es clave + ventana): primero muy atrás, luego a su lugar.
  update privado.limites_intentos set ventana = ventana - cuanto - interval '1000 years'
   where clave like '%' || pg_temp.u(1)::text || '%';
  update privado.limites_intentos set ventana = ventana + interval '1000 years'
   where ventana < now() - interval '900 years';
  perform set_config('session_replication_role', 'replica', true);
  update public.eventos_acceso set ocurrido_en = ocurrido_en - cuanto where unidad_id = pg_temp.u(1);
  update public.notificaciones set creado_en = creado_en - cuanto where unidad_id = pg_temp.u(1);
  perform set_config('session_replication_role', 'origin', true);
  update privado.pin_fallos set pausado_hasta = pausado_hasta - cuanto
   where pausado_hasta is not null and unidad_id = pg_temp.u(1);
end $$;
create or replace function pg_temp.n(consulta text) returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v bigint; begin execute consulta into v; return v; end $$;
create or replace function pg_temp.apagados() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.pines k join public.personal p on p.id = k.personal_id
   where p.unidad_id = pg_temp.u(1) and k.apagado_en is not null
$$;
create or replace function pg_temp.pausados() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.pin_fallos where unidad_id = pg_temp.u(1) and (tandas > 0 or pausado_hasta is not null)
$$;
create or replace function pg_temp.contados() returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso where unidad_id = pg_temp.u(1) and tipo = 'pin_fallido' and detalle = 'clase otros'
$$;
create or replace function pg_temp.avisos(tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones where unidad_id = pg_temp.u(1) and notificaciones.tipo = avisos.tipo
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
  values (persona, pg_temp.u(1), pg_temp.u(11), 'otros', 0, 1, 5, now() + interval '10 minutes')
  on conflict (personal_id, clase) do update set pausado_hasta = excluded.pausado_hasta, tandas = 1, fallos_desde_ok = 5
$$;
grant execute on all functions in schema pg_temp to public;

-- ═══ E1 · Relevo: 150 personas por la IP del hospital; cada 6.ª se equivoca una vez (25) y una de
-- ellas una segunda vez: 26 errores de dedo. Entran todas, a la primera tras su error.
set local role service_role;
set local esc.nombre = 'E1 relevo de 150';
do $$
declare v text; fuera integer := 0; errores integer := 0;
begin
  for i in 0 .. 149 loop
    if i % 6 = 3 then
      perform pg_temp.pin(pg_temp.u(1000 + i), '000111', '203.0.113.5'); errores := errores + 1;
      if i % 50 = 3 then perform pg_temp.pin(pg_temp.u(1000 + i), '000222', '203.0.113.5'); errores := errores + 1; end if;
    end if;
    v := pg_temp.pin(pg_temp.u(1000 + i), '135792', '203.0.113.5');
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
select pg_temp.limpiar();

-- ═══ E2 · Insider: 25 PIN contra refs que no existen y luego 30 legítimos (5 con un error).
set local role service_role;
set local esc.nombre = 'E2 insider + 30 legítimos';
do $$
declare v text; fuera integer := 0;
begin
  for i in 1 .. 25 loop perform pg_temp.pin(gen_random_uuid(), '000000', '203.0.113.5'); end loop;
  for i in 200 .. 229 loop
    if i % 6 = 0 then perform pg_temp.pin(pg_temp.u(1000 + i), '000111', '203.0.113.5'); end if;
    v := pg_temp.pin(pg_temp.u(1000 + i), '135792', '203.0.113.5');
    if v <> 'ok' then fuera := fuera + 1; end if;
  end loop;
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  assert fuera = 0, format('E2: %s de 30 no entran', fuera);
end $$;
reset role;
select pg_temp.limpiar();

-- ═══ E3 · Una persona en pausa y otra apagada reintentan 20 veces cada una desde el hospital.
select pg_temp.pin_pausar(pg_temp.u(1010)), pg_temp.pin_apagar(pg_temp.u(1011));
set local role service_role;
set local esc.nombre = 'E3 pausada y apagada reintentan';
do $$
declare v text; fuera integer := 0;
begin
  for i in 1 .. 20 loop
    assert pg_temp.pin(pg_temp.u(1010), '135792', '203.0.113.5') = 'pausado';
    assert pg_temp.pin(pg_temp.u(1011), '135792', '203.0.113.5') = 'apagado';
  end loop;
  for i in 200 .. 229 loop
    if i % 6 = 0 then perform pg_temp.pin(pg_temp.u(1000 + i), '000111', '203.0.113.5'); end if;
    v := pg_temp.pin(pg_temp.u(1000 + i), '135792', '203.0.113.5');
    if v <> 'ok' then fuera := fuera + 1; end if;
  end loop;
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  assert fuera = 0, format('E3: %s de 30 no entran', fuera);
end $$;
reset role;
select pg_temp.limpiar();

-- ═══ E4 · Víctima elegida (persona 77). El atacante, desde 3 IP de fuera: primero las barre (10
-- fallos contados en cada una contra otras personas), agota el presupuesto de la unidad y luego
-- gasta contra la víctima todo lo que se le comprueba. Un insider barre la red del hospital.
set local role service_role;
set local esc.nombre = 'E4 víctima elegida';
do $$
declare
  v text; x record; contra_victima integer := 0; k integer; ip text; j integer := 0;
begin
  -- Barrer las 3 IP del atacante y la del hospital (insider): 10 fallos contados cada una.
  for k in 1 .. 4 loop
    ip := case when k = 4 then '203.0.113.5' else '198.51.100.' || k end;
    for i in 1 .. 10 loop perform pg_temp.pin(pg_temp.u(1000 + 300 + j), '000111', ip); j := j + 1; end loop;
  end loop;
  -- Agotar el presupuesto de la unidad: probar personas 100..299 desde las 3 IP hasta que nada se compruebe.
  for k in 1 .. 3 loop
    for i in 100 .. 299 loop
      for t in 1 .. 3 loop perform pg_temp.pin(pg_temp.u(1000 + i), lpad((t * 1000 + i)::text, 6, '0'), '198.51.100.' || k); end loop;
    end loop;
  end loop;
  -- Contra la víctima: hasta que ninguna de sus 3 IP le dé otro intento.
  for k in 1 .. 3 loop
    for t in 1 .. 20 loop
      v := pg_temp.pin(pg_temp.u(1077), lpad((500000 + k * 100 + t)::text, 6, '0'), '198.51.100.' || k);
      exit when v in ('en_espera', 'pausado', 'apagado');
      contra_victima := contra_victima + 1;
    end loop;
  end loop;
  perform pg_temp.medir('PIN de la víctima comprobados desde 3 IP', contra_victima);
  perform pg_temp.medir('aviso urgente de tope de la unidad', pg_temp.avisos('tope_pin_frenados'));
  -- La víctima, PIN bueno, equipo nuevo, red del hospital (barrida).
  x := app.entrar_con_pin((select codigo from dir where unidad_id = pg_temp.u(1)), pg_temp.u(1077),
         pg_temp.hx(pg_temp.u(1077), '135792') || ':101', pg_temp.eq('victima'), 'x', '203.0.113.5'::inet);
  perform pg_temp.medir('la víctima desde el hospital', x.resultado);
  assert x.resultado = 'ok', format('E4: la víctima no entra: %s hasta %s', x.resultado, x.pausado_hasta);
  assert pg_temp.avisos('tope_pin_frenados') >= 1, 'E4: la jefatura sabe que se agotó el presupuesto';
end $$;
reset role;
select pg_temp.limpiar();

-- ═══ E5 · Barrido de 30 días: 1 IP y luego 3 IP, una vuelta por día contra las 400 personas.
create or replace function pg_temp.barrido(ips integer, dias integer) returns void
language plpgsql as $$
declare v text; comprobados integer := 0;
begin
  for d in 1 .. dias loop
    for k in 1 .. ips loop
      for i in 0 .. 399 loop
        v := pg_temp.pin(pg_temp.u(1000 + i), lpad(((d * 10 + k) * 1000 + i)::text, 6, '0'), '198.51.100.' || (60 + k));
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
set local role service_role;
set local esc.nombre = 'E5 barrido 1 IP';
do $$ begin
  perform pg_temp.barrido(1, 30);
  assert (select valor::integer from medido where escenario = current_setting('esc.nombre') and medida like 'PIN comprobados%') <= 4000;
  assert pg_temp.apagados() = 0 and pg_temp.pausados() = 0, format('E5: pausados %s, apagados %s; %s', pg_temp.pausados(), pg_temp.apagados(), (select string_agg(medida || '=' || valor, '; ') from medido where escenario = current_setting('esc.nombre')));
  assert pg_temp.avisos('tope_pin_frenados') >= 1;
end $$;
reset role;
select pg_temp.limpiar();
set local role service_role;
set local esc.nombre = 'E5 barrido 3 IP';
do $$ begin
  perform pg_temp.barrido(3, 30);
  assert (select valor::integer from medido where escenario = current_setting('esc.nombre') and medida like 'PIN comprobados%') <= 6000;
  -- Con 3 IP sus fallos contados (10 por IP y semana) pausan a algunos 10 min, con aviso; nadie se apaga.
  assert pg_temp.apagados() = 0 and pg_temp.pausados() <= 10, format('E5: pausados %s, apagados %s; %s', pg_temp.pausados(), pg_temp.apagados(), (select string_agg(medida || '=' || valor, '; ') from medido where escenario = current_setting('esc.nombre')));
end $$;
reset role;
select pg_temp.limpiar();

-- ═══ E6 · Apagado en masa en una semana: el atacante concentra lo que cuenta sobre pocas personas.
create or replace function pg_temp.apagar_en_masa(ips text[], personas integer default 40, seguidos integer default 4) returns void
language plpgsql as $$
declare v text; disparos bigint;
begin
  for d in 1 .. 7 loop
    foreach v in array ips loop
      -- Cada origen, contra las personas 0..39 en orden, 4 seguidos cada una (lo que da una pareja).
      for i in 0 .. personas - 1 loop
        for t in 1 .. seguidos loop
          perform pg_temp.pin(pg_temp.u(1000 + i), lpad((d * 100000 + t * 1000 + i)::text, 6, '0'), v);
        end loop;
      end loop;
      -- Las pausas de 10 min no lo detienen: espera y sigue.
      perform pg_temp.pasar(interval '1 day' / (cardinality(ips) + 1));
    end loop;
    perform pg_temp.pasar(interval '1 day' / (cardinality(ips) + 1));
  end loop;
  disparos := pg_temp.n(format($q$select count(*) from public.eventos_acceso where unidad_id = %L and tipo = 'tope_hospital'$q$, pg_temp.u(1)));
  perform pg_temp.medir('contados para la persona', pg_temp.contados());
  perform pg_temp.medir('apagados en una semana', pg_temp.apagados());
  perform pg_temp.medir('disparos del tope del hospital', disparos);
end $$;
grant execute on all functions in schema pg_temp to public;
set local role service_role;
set local esc.nombre = 'E6 apagado en masa 3 IP';
do $$ begin
  perform pg_temp.apagar_en_masa(array['198.51.100.71', '198.51.100.72', '198.51.100.73']);
  assert (select valor from medido where escenario = current_setting('esc.nombre') and medida = 'disparos del tope del hospital') = '0';
  assert pg_temp.apagados() <= 3, format('E6 3 IP: %s apagados', pg_temp.apagados());
end $$;
reset role;
select pg_temp.limpiar();
set local role service_role;
set local esc.nombre = 'E6 apagado en masa 10 IP';
do $$ begin
  perform pg_temp.apagar_en_masa(array(select '198.51.100.' || (80 + k) from generate_series(1, 10) k));
  assert (select valor from medido where escenario = current_setting('esc.nombre') and medida = 'disparos del tope del hospital') = '0';
  assert pg_temp.apagados() <= 10, format('E6 10 IP: %s apagados', pg_temp.apagados());
end $$;
reset role;
select pg_temp.limpiar();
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

-- La vecina B no se enteró de nada.
set local role service_role;
do $$ begin
  assert pg_temp.pin(pg_temp.u(2000), '135792', '198.51.100.61', 2) = 'ok', 'B entra';
end $$;
reset role;
do $$ begin
  assert pg_temp.n(format('select count(*) from public.notificaciones where unidad_id = %L', pg_temp.u(2))) = 0;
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
