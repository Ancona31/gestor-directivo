-- Matriz de escenarios del freno de la entrada con PIN, segunda parte (0828; quinta auditoría de
-- arranque: «orígenes de confianza»). Junto con 825_acceso_frenos_escenarios.sql: el diseño vale solo
-- si todos pasan a la vez. Cada escenario en su propio hospital. Al final, la tabla de lo medido.
--   C1 Presupuestos agotados desde fuera (3 IP) y luego el relevo de 150 en la red del hospital
--      (de confianza), con 20 personas que se equivocan 1 vez, 4 que se equivocan 2 y 3 que se
--      equivocan 3: entran todos, sin esperas.
--   C2 Víctima con UN error de dedo desde el hospital (barrido y de confianza) con los presupuestos
--      agotados: entra al segundo intento, sin esperas.
--   C3 Apagado dirigido: 3 IP nuevas y luego 7 más contra una persona en minutos; y sin IP, 10
--      cookies nuevas: ni pausa ni apagado; ella entra desde el hospital.
--   C4 Tope del hospital: 25 IP de fuera × 10 fallos (el tiempo pasa también en la bitácora): no se
--      dispara.
--   C5 300 refs falsas desde el hospital: ninguna «comprobada» (el servidor no las cuenta); la gente
--      entra.
--   C6 Muchos orígenes: 360 IP contra 400 personas, 3 días: PIN comprobados por hospital acotados por
--      el techo diario de la unidad.
--   C7 Hospital nuevo, sin ninguna red de confianza: su primer relevo (150, 26 errores) entra.
--   C8 El PIN nuevo deja sin efecto las parejas anteriores (aunque el borrado se las saltara).
--   C9 app.origen_de_ip con IPv4 dentro de IPv6 (::ffff:a.b.c.d) da esa IPv4.
--   C10 Las parejas de una persona se encuentran por índice (no recorriendo la tabla).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
-- Para pasar el tiempo también en la bitácora (inmutable): solo en esta transacción, que se deshace.
alter table public.eventos_acceso disable trigger inmutable;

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
create temp table r (escenario text, persona uuid, bueno boolean, resultado text, hasta timestamptz, comprobado boolean) on commit drop;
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
  insert into r values (current_setting('esc.nombre', true), persona, pin = '135792', x.resultado, x.pausado_hasta,
                       (to_jsonb(x) ->> 'comprobado')::boolean);
  return x.resultado;
end $$;
-- Sin IP (fuera de Vercel sin cabecera confiable): el origen es la cookie del equipo.
create or replace function pg_temp.pin_sin_ip(persona uuid, pin text, equipo text) returns text
language plpgsql as $$
declare x record;
begin
  x := app.entrar_con_pin((select codigo from dir where unidad = pg_temp.aqui()), persona,
                          pg_temp.hx(persona, pin) || ':101', pg_temp.eq(equipo), 'x', null);
  insert into r values (current_setting('esc.nombre', true), persona, pin = '135792', x.resultado, x.pausado_hasta,
                       (to_jsonb(x) ->> 'comprobado')::boolean);
  return x.resultado;
end $$;
-- Hace «de confianza» una red: ayer entraron bien por ella 6 personas distintas (las 390..395).
create or replace function pg_temp.confiar(ip text) returns void
language plpgsql as $$
begin
  for i in 390 .. 395 loop
    perform pg_temp.pin(pg_temp.persona(i), '135792', ip);
  end loop;
end $$;
-- Pasa el tiempo en el hospital del escenario: corre hacia atrás lo que el freno recuerda (cuentas,
-- pausas, entradas buenas) y la bitácora (el tope del hospital mira su última hora).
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
  -- La bitácora también (el tope del hospital mira la última hora): su disparador de inmutable
  -- está apagado en esta prueba (arriba, solo dentro de la transacción).
  update public.eventos_acceso set ocurrido_en = ocurrido_en - cuanto
   where unidad_id = pg_temp.unidad(pg_temp.aqui());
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

-- Lo comprobado de un escenario: PIN que la base comparó y dio por equivocados.
create or replace function pg_temp.comprobados(escenario text) returns bigint
language sql as $$ select count(*) from r where r.escenario = comprobados.escenario and r.resultado in ('incorrecto', 'frenado') $$;
-- El origen es de confianza (0828)? Por nombre de función en texto: así la prueba corre también sobre
-- una base sin 0828 (y falla ahí, que es lo que muestra).
create or replace function pg_temp.confianza(ip text) returns text
language plpgsql as $$
declare v text;
begin
  execute 'select app.origen_de_confianza($1, $2::inet)' into v using (select codigo from dir where unidad = pg_temp.aqui()), ip;
  return v;
end $$;
-- Cambia el PIN de una persona y deja sus parejas como estaban (como si el borrado con SKIP LOCKED se
-- las hubiera saltado por estar tomadas en ese momento).
create or replace function pg_temp.cambiar_pin_sin_borrar(persona uuid, pin text) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare filas privado.limites_intentos[];
begin
  select array_agg(l) into filas from privado.limites_intentos l
   where l.clave like 'pin%' and l.clave like '%' || persona::text || '%';
  update privado.pines set hash = crypt(pg_temp.hx(persona, pin), gen_salt('bf', 4)), actualizado_en = now()
   where personal_id = persona;
  insert into privado.limites_intentos select * from unnest(filas) on conflict do nothing;
end $$;
-- Un hospital nuevo para cada escenario (todos con 400 personas: las 390..395 son las que hacen «de
-- confianza» una red con pg_temp.confiar).
select pg_temp.sembrar(k, 400) from generate_series(101, 115) k;
select pg_temp.sembrar(199, 1);
grant execute on all functions in schema pg_temp to public;

-- ═══ C1 · Presupuestos agotados desde fuera y luego el relevo (sondas SA2 de la quinta auditoría).
create or replace function pg_temp.c1() returns void
language plpgsql as $$
declare v text; fuera integer := 0; detalle text := ''; e integer; errores integer := 0; desde_fuera bigint;
begin
  perform set_config('esc.unidad', '101', true);
  perform set_config('esc.nombre', 'C1 atacante agota la unidad', true);
  perform pg_temp.confiar('203.0.113.5');
  -- Desde 3 IP de fuera, contra las personas 200..299, 5 intentos a cada una desde cada IP (1 500).
  for k in 1 .. 3 loop
    for i in 200 .. 299 loop
      for t in 1 .. 5 loop
        perform pg_temp.pin(pg_temp.persona(i), lpad((k * 100000 + t * 1000 + i)::text, 6, '0'), '198.51.100.' || k);
      end loop;
    end loop;
  end loop;
  desde_fuera := pg_temp.comprobados(current_setting('esc.nombre'));
  perform pg_temp.medir('PIN del atacante comprobados (3 IP, 1 500 peticiones en un día)', desde_fuera);
  perform pg_temp.medir('aviso urgente a la jefatura', pg_temp.avisos('tope_pin_frenados'));
  -- El relevo por la red del hospital: 13 se equivocan una vez, 6 dos veces y 4 tres veces.
  perform set_config('esc.nombre', 'C1 relevo con la unidad agotada', true);
  for i in 0 .. 149 loop
    e := case when i % 7 = 1 and i < 91 then 1 when i % 7 = 2 and i < 42 then 2
              when i % 7 = 3 and i < 28 then 3 else 0 end;
    for t in 1 .. e loop
      perform pg_temp.pin(pg_temp.persona(i), lpad((t * 1000 + i)::text, 6, '0'), '203.0.113.5');
      errores := errores + 1;
    end loop;
    v := pg_temp.pin(pg_temp.persona(i), '135792', '203.0.113.5');
    if v <> 'ok' then fuera := fuera + 1; detalle := detalle || format(' p%s (%s errores): %s', i, e, v); end if;
  end loop;
  perform pg_temp.medir('errores de dedo del relevo', errores);
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  assert errores = 37;
  assert fuera = 0, format('C1: %s de 150 no entran:%s', fuera, detalle);
  assert pg_temp.pausados() = 0 and pg_temp.apagados() = 0, 'C1: nadie en pausa ni apagado';
  assert desde_fuera <= 130, format('C1: %s PIN comprobados desde fuera en un día (techo 30 + 100)', desde_fuera);
  assert pg_temp.avisos('tope_pin_frenados') >= 1, 'C1: la jefatura sabe que se llegó al techo';
end $$;

-- ═══ C2 · Víctima con UN error de dedo (sondas SB1 y SB1b). a) La red del hospital barrida por los
-- errores de la semana; el atacante agota su presupuesto desde 2 IP barridas y la carga desde 3 IP
-- nuevas. b) Igual, con la red del hospital sin barrer.
create or replace function pg_temp.victima(barrer_hospital boolean) returns void
language plpgsql as $$
declare v text; j integer := 20;
begin
  perform pg_temp.confiar('203.0.113.5');
  if barrer_hospital then
    for i in 1 .. 10 loop
      perform pg_temp.pin(pg_temp.persona(60 + i), '000111', '203.0.113.5');
      perform pg_temp.pin(pg_temp.persona(60 + i), '135792', '203.0.113.5');
    end loop;
  end if;
  for k in 1 .. 2 loop
    for i in 1 .. 10 loop perform pg_temp.pin(pg_temp.persona(j), '000111', '198.51.100.' || k); j := j + 1; end loop;
  end loop;
  for k in 1 .. 2 loop
    for t in 1 .. 6 loop perform pg_temp.pin(pg_temp.persona(7), lpad((k * 100 + t)::text, 6, '0'), '198.51.100.' || k); end loop;
  end loop;
  for k in 1 .. 3 loop
    for t in 1 .. 4 loop
      v := pg_temp.pin(pg_temp.persona(7), lpad((k * 1000 + t)::text, 6, '0'), '198.51.100.' || (10 + k));
      if v = 'pausado' then perform pg_temp.pasar(interval '11 minutes'); end if;
    end loop;
  end loop;
  perform pg_temp.medir('PIN de la víctima comprobados desde fuera',
                        (select count(*) from r where escenario = current_setting('esc.nombre')
                            and persona = pg_temp.persona(7) and resultado in ('incorrecto', 'frenado')));
  v := pg_temp.pin(pg_temp.persona(7), '999999', '203.0.113.5');
  perform pg_temp.medir('su error de dedo en el hospital', v);
  v := pg_temp.pin(pg_temp.persona(7), '135792', '203.0.113.5');
  perform pg_temp.medir('luego, su PIN bueno en el hospital', v);
  assert v = 'ok', format('%s: la víctima no entra: %s', current_setting('esc.nombre'), v);
  assert pg_temp.pausados() = 0 and pg_temp.apagados() = 0, 'nadie en pausa ni apagado';
  -- Desde sus datos móviles (una red nueva y sin confianza) puede tocarle esperar: se mide.
  perform pg_temp.medir('su PIN bueno desde sus datos móviles', pg_temp.pin(pg_temp.persona(7), '135792', '203.0.113.99'));
end $$;
create or replace function pg_temp.c2a() returns void
language plpgsql as $$ begin
  perform set_config('esc.unidad', '102', true);
  perform set_config('esc.nombre', 'C2a víctima, hospital barrido', true);
  perform pg_temp.victima(true);
end $$;
create or replace function pg_temp.c2b() returns void
language plpgsql as $$ begin
  perform set_config('esc.unidad', '103', true);
  perform set_config('esc.nombre', 'C2b víctima, hospital sin barrer', true);
  perform pg_temp.victima(false);
end $$;

-- ═══ C3 · Apagado dirigido (sondas SB2 y SE): 10 IP nuevas, 4 intentos cada una, esperando cada
-- pausa; y sin IP, 12 intentos con una cookie nueva cada vez.
create or replace function pg_temp.c3() returns void
language plpgsql as $$
declare v text;
begin
  perform set_config('esc.unidad', '104', true);
  perform set_config('esc.nombre', 'C3 apagado dirigido', true);
  perform pg_temp.confiar('203.0.113.5');
  for k in 1 .. 10 loop
    for t in 1 .. 4 loop
      v := pg_temp.pin(pg_temp.persona(3), lpad((k * 100 + t)::text, 6, '0'), '198.51.100.' || (20 + k));
      if v = 'pausado' then perform pg_temp.pasar(interval '11 minutes'); end if;
    end loop;
  end loop;
  for t in 1 .. 12 loop
    v := pg_temp.pin_sin_ip(pg_temp.persona(4), lpad((900 + t)::text, 6, '0'), gen_random_uuid()::text);
    if v = 'pausado' then perform pg_temp.pasar(interval '11 minutes'); end if;
  end loop;
  perform pg_temp.medir('PIN comprobados (10 IP + 12 sin IP)', pg_temp.comprobados(current_setting('esc.nombre')));
  perform pg_temp.medir('pausados / apagados', pg_temp.pausados() || ' / ' || pg_temp.apagados());
  assert pg_temp.pausados() = 0 and pg_temp.apagados() = 0,
         format('C3: pausados %s, apagados %s', pg_temp.pausados(), pg_temp.apagados());
  assert pg_temp.pin(pg_temp.persona(3), '135792', '203.0.113.5') = 'ok', 'C3: entra desde el hospital';
  assert pg_temp.pin(pg_temp.persona(4), '135792', '203.0.113.5') = 'ok', 'C3: la de sin IP también';
end $$;

-- ═══ C4 · Tope del hospital (sonda SB3): 25 IP nuevas × 10 fallos en menos de una hora, tres horas
-- seguidas (el tiempo pasa también en la bitácora).
create or replace function pg_temp.c4() returns void
language plpgsql as $$
declare j integer := 0;
begin
  perform set_config('esc.unidad', '105', true);
  perform set_config('esc.nombre', 'C4 tope del hospital con 75 IP', true);
  perform pg_temp.confiar('203.0.113.5');
  for h in 1 .. 3 loop
    for k in 1 .. 25 loop
      for i in 1 .. 10 loop
        perform pg_temp.pin(pg_temp.persona(j % 380), '000111', '198.51.' || h || '.' || k);
        j := j + 1;
      end loop;
    end loop;
    perform pg_temp.pasar(interval '1 hour');
  end loop;
  perform pg_temp.medir('contados para las personas', pg_temp.contados());
  perform pg_temp.medir('disparos del tope del hospital', pg_temp.disparos());
  assert pg_temp.disparos() = 0, format('C4: el tope del hospital se disparó %s veces', pg_temp.disparos());
  assert pg_temp.pin(pg_temp.persona(399), '135792', '203.0.113.5') = 'ok', 'C4: la gente entra';
end $$;

-- ═══ C5 · 300 refs falsas desde el hospital (sonda SB4): ninguna «comprobada» (el servidor no las
-- cuenta en su freno por IP); un PIN equivocado de alguien que existe sí.
create or replace function pg_temp.c5() returns void
language plpgsql as $$
declare n bigint;
begin
  perform set_config('esc.unidad', '106', true);
  perform set_config('esc.nombre', 'C5 refs falsas', true);
  for i in 1 .. 300 loop perform pg_temp.pin(gen_random_uuid(), '000000', '203.0.113.5'); end loop;
  select count(*) into n from r where escenario = current_setting('esc.nombre') and comprobado is not false;
  perform pg_temp.medir('refs falsas «comprobadas» (de 300)', n);
  assert n = 0, format('C5: %s de 300 refs falsas salen comprobadas', n);
  perform set_config('esc.nombre', 'C5 PIN equivocado real', true);
  perform pg_temp.pin(pg_temp.persona(1), '000000', '203.0.113.5');
  assert (select bool_and(comprobado) from r where escenario = current_setting('esc.nombre')), 'C5: el real sí';
  assert pg_temp.pin(pg_temp.persona(1), '135792', '203.0.113.5') = 'ok';
end $$;

-- ═══ C6 · Muchos orígenes (sonda sC2): M IP contra 10 personas, 3 días, 3 rondas al día; cada IP
-- prueba en cada ronda hasta 6 PIN por persona mientras se los comprueben.
create or replace function pg_temp.muchos(m integer, dias integer, confiable boolean default false) returns bigint
language plpgsql as $$
declare v text; comprobados bigint := 0; ip text; llamadas integer := 0;
begin
  if confiable then perform pg_temp.confiar('198.0.1.7'); end if;
  for d in 1 .. dias loop
    for ro in 1 .. 3 loop
      for k in 1 .. m loop
        ip := '198.' || (k / 250) || '.' || (k % 250) || '.7';
        for i in 0 .. 9 loop
          for t in 1 .. 6 loop
            llamadas := llamadas + 1;
            v := pg_temp.pin(pg_temp.persona(i), lpad((((d * 37 + ro * 7 + k) * 131 + t * 1009 + i * 17) % 1000000)::text, 6, '0'), ip);
            exit when v not in ('incorrecto', 'frenado');
            comprobados := comprobados + 1;
          end loop;
        end loop;
      end loop;
      perform pg_temp.pasar(interval '8 hours');
    end loop;
  end loop;
  perform pg_temp.medir(format('PIN comprobados (%s IP%s, %s días, 10 personas; %s peticiones)', m,
                               case when confiable then ' de confianza' else '' end, dias, llamadas), comprobados);
  perform pg_temp.medir('pausados / apagados', pg_temp.pausados() || ' / ' || pg_temp.apagados());
  assert pg_temp.pausados() = 0 and pg_temp.apagados() = 0,
         format('%s: pausados %s, apagados %s', current_setting('esc.nombre'), pg_temp.pausados(), pg_temp.apagados());
  return comprobados;
end $$;
create or replace function pg_temp.c6() returns void
language plpgsql as $$
declare n bigint; m integer; k integer := 107;
begin
  foreach m in array array[1, 3, 20, 360] loop
    perform set_config('esc.unidad', k::text, true);
    perform set_config('esc.nombre', format('C6 %s orígenes', m), true);
    n := pg_temp.muchos(m, 3);
    -- Techo de la unidad desde orígenes sin confianza: 30 contados + 100 sin contar en 24 h.
    assert n <= 3 * 130, format('C6 %s orígenes: %s comprobados en 3 días', m, n);
    k := k + 1;
  end loop;
  -- Un insider en la red del hospital (de confianza): lo acota la escalera de cada pareja.
  perform set_config('esc.unidad', '111', true);
  perform set_config('esc.nombre', 'C6 insider en la red de confianza', true);
  n := pg_temp.muchos(1, 3, true);
  assert n <= 10 * 10, format('C6 insider: %s comprobados en 3 días', n);
end $$;

-- ═══ C7 · Hospital nuevo, sin ninguna red de confianza: su primer relevo (150, 26 errores) entra, y
-- con eso su red queda de confianza; la de la vecina no.
create or replace function pg_temp.c7() returns void
language plpgsql as $$
declare v text; fuera integer := 0;
begin
  perform set_config('esc.unidad', '112', true);
  perform set_config('esc.nombre', 'C7 primer relevo de un hospital nuevo', true);
  perform pg_temp.medir('la red antes del relevo', pg_temp.confianza('203.0.113.9'));
  for i in 0 .. 149 loop
    if i % 6 = 3 then
      perform pg_temp.pin(pg_temp.persona(i), '000111', '203.0.113.9');
      if i % 50 = 3 then perform pg_temp.pin(pg_temp.persona(i), '000222', '203.0.113.9'); end if;
    end if;
    v := pg_temp.pin(pg_temp.persona(i), '135792', '203.0.113.9');
    if v <> 'ok' then fuera := fuera + 1; end if;
  end loop;
  perform pg_temp.medir('no entran con su PIN bueno', fuera);
  perform pg_temp.medir('la red después del relevo', pg_temp.confianza('203.0.113.9'));
  assert fuera = 0, format('C7: %s de 150 no entran', fuera);
  assert pg_temp.confianza('203.0.113.9') = 'confianza', 'C7: tras el relevo la red es de confianza';
  perform set_config('esc.unidad', '199', true);
  assert pg_temp.confianza('203.0.113.9') = 'normal', 'C7: en la vecina no';
end $$;

-- ═══ C8 · El PIN nuevo deja sin efecto las parejas de antes, aunque el borrado se las haya saltado.
create or replace function pg_temp.c8() returns void
language plpgsql as $$
declare v text;
begin
  perform set_config('esc.unidad', '113', true);
  perform set_config('esc.nombre', 'C8 PIN nuevo', true);
  for t in 1 .. 7 loop v := pg_temp.pin(pg_temp.persona(5), lpad((700 + t)::text, 6, '0'), '198.51.100.40'); end loop;
  assert v = 'en_espera', format('C8: tras 7 fallos, %s', v);
  perform pg_temp.pasar(interval '1 minute');
  perform pg_temp.cambiar_pin_sin_borrar(pg_temp.persona(5), '246810');
  v := pg_temp.pin(pg_temp.persona(5), '246810', '198.51.100.40');
  perform pg_temp.medir('con su PIN nuevo, desde la misma red', v);
  assert v = 'ok', format('C8: con su PIN nuevo: %s', v);
end $$;

-- ═══ C9 · Una IPv4 dentro de IPv6 (::ffff:a.b.c.d) es esa IPv4 (como origen.ts).
create or replace function pg_temp.c9() returns void
language plpgsql security definer set search_path = pg_catalog, public as $$ begin
  perform set_config('esc.nombre', 'C9 IPv4 dentro de IPv6', true);
  perform pg_temp.medir('origen de ::ffff:198.51.100.7', app.origen_de_ip('::ffff:198.51.100.7'));
  assert app.origen_de_ip('::ffff:198.51.100.7') = '198.51.100.7', app.origen_de_ip('::ffff:198.51.100.7');
  assert app.origen_de_ip('::ffff:198.51.100.8') <> app.origen_de_ip('::ffff:198.51.100.7');
  assert app.origen_de_ip('2001:db8:5:1::1') = app.origen_de_ip('2001:db8:5:ffff::9');
end $$;

-- ═══ C10 · Las parejas de una persona y las entradas buenas de una red se encuentran por índice, no
-- recorriendo la tabla (con 50 000 parejas ajenas).
create or replace function pg_temp.c10() returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare s0 bigint; s1 bigint;
begin
  perform set_config('esc.unidad', '114', true);
  perform set_config('esc.nombre', 'C10 índice de prefijos', true);
  insert into privado.limites_intentos (clave, ventana, conteo)
  select 'pin_par:' || gen_random_uuid() || ':' || gen_random_uuid() || ':' || md5(i::text),
         now() - (i % 1000) * interval '1 minute', 1
    from generate_series(1, 50000) i;
  analyze privado.limites_intentos;
  select seq_scan into s0 from pg_stat_xact_user_tables where relid = 'privado.limites_intentos'::regclass;
  perform app.liberar_frenos_de_persona(pg_temp.unidad(114), pg_temp.persona(1));
  select seq_scan into s1 from pg_stat_xact_user_tables where relid = 'privado.limites_intentos'::regclass;
  perform pg_temp.medir('recorridos completos al borrar las parejas de una persona', s1 - s0);
  assert s1 = s0, format('C10: borrar las parejas de una persona recorrió la tabla %s veces', s1 - s0);
  s0 := s1;
  perform pg_temp.confianza('203.0.113.5');
  select seq_scan into s1 from pg_stat_xact_user_tables where relid = 'privado.limites_intentos'::regclass;
  perform pg_temp.medir('recorridos completos al ver si una red es de confianza', s1 - s0);
  assert s1 = s0, format('C10: ver la confianza de una red recorrió la tabla %s veces', s1 - s0);
  delete from privado.limites_intentos where clave like 'pin_par:%' and clave !~ '^pin_par:00000000-';
  analyze privado.limites_intentos;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── Todos los escenarios, cada uno en su subtransacción: uno que falla no esconde a los demás ──
create temp table fallidos (escenario text, motivo text) on commit drop;
grant all on fallidos to public;
set local role service_role;
do $$
declare e text;
begin
  foreach e in array array['c1', 'c2a', 'c2b', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'] loop
    begin
      execute format('select pg_temp.%I()', e);
    exception when assert_failure or others then
      insert into fallidos values (e, sqlerrm);
    end;
  end loop;
end $$;
reset role;

-- La vecina (otro hospital) no se enteró de nada: su gente entra y no tiene avisos.
set local esc.unidad = '199';
set local role service_role;
do $$ begin
  assert pg_temp.pin(pg_temp.persona(0), '135792', '198.51.100.1') = 'ok', 'la vecina entra';
end $$;
reset role;
do $$ begin
  assert pg_temp.avisos('origen_frenado') + pg_temp.avisos('tope_pin_frenados') + pg_temp.avisos('pin_persona_frenada') = 0;
end $$;

-- ── La tabla de lo medido y lo que falló ───────────────────────────────────────
do $$
declare m record; f text;
begin
  for m in select * from medido order by escenario, medida loop
    raise notice 'Escenario % · % = %', m.escenario, m.medida, m.valor;
  end loop;
  select string_agg(escenario || ': ' || motivo, E'\n  ' order by escenario) into f from fallidos;
  assert f is null, E'Escenarios que fallan:\n  ' || f;
end $$;

rollback;
