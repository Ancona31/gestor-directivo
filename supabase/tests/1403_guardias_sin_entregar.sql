-- Pruebas de 1403 (decidido el 26-dic): si una guardia nunca entregó, o el jefe la dio por entregada, la siguiente entrega
-- que se haga enseña TODAS sus cirugías, con el nombre de su guardia; de la que sí entregó, lo que se cerró después.
-- Nunca se pierde ni se repite, y lo que dijo una entrega ya hecha no cambia.
-- Dos semanas de entregas en dos hospitales (Mérida y Tijuana): a tiempo, a las 05:30, tardía después de que la siguiente
-- ya entregó, dada por entregada por el jefe y nunca hecha, una o dos seguidas. Cientos de cirugías cerradas a toda clase de horas.
-- Vale a cualquier hora: todo pasó antes de las 07:00 de hoy de cada unidad, menos la entrega que falta por hacer.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000013713' || n)::uuid $$;
-- El corte número n: 14 es el de hoy (de guardia); 15, el de la entrega que falta por hacer.
create or replace function pg_temp.corte(s text, n integer) returns date
language sql stable security definer as $$ select app.dia_de_guardia_de(pg_temp.u(s), now()) - 14 + n $$;
create or replace function pg_temp.siete(s text, n integer) returns timestamptz
language sql stable security definer as $$ select app.inicio_de_guardia(pg_temp.u(s), pg_temp.corte(s, n)) $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital sin entregar A', 'America/Merida'), (pg_temp.u('a2'), 'Hospital sin entregar B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'), (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 10, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select pg_temp.u('e' || right(v.id::text, 1)), v.unidad_id, v.id, 'jefe', 'Jefe Ficticio ' || right(v.id::text, 1), pg_temp.u('f' || right(v.id::text, 1))
  from public.servicios v where v.id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.guardias (unidad_id, servicio_id, nombre)
select v.unidad_id, v.id, n from public.servicios v, unnest(array['P', 'Q', 'R']) n where v.id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select v.unidad_id, v.id, pg_temp.corte(s, 0) - 30, pg_temp.corte(s, 0), array(select g.id from public.guardias g where g.servicio_id = v.id order by g.nombre)
  from unnest(array['b1', 'b2']) s join public.servicios v on v.id = pg_temp.u(s);
create or replace function pg_temp.cuenta(s text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u('f' || right(s, 1))::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;

-- Cómo quedó cada corte. B lleva la misma historia, recorrida.
create temp table plan as
select s, n, como,
       pg_temp.siete(s, n) + case como when 'a tiempo' then interval '20 minutes' when 'a las 05:30' then interval '-90 minutes'
                                       when 'tarde' then interval '22 hours 45 minutes' when 'jefe' then interval '4 hours' end as hecha
  from unnest(array['b1', 'b2']) s, generate_series(1, 14) n,
       lateral (select (array['a tiempo', 'nunca', 'a las 05:30', 'a tiempo', 'tarde', 'a las 05:30', 'nunca', 'nunca', 'a tiempo', 'jefe',
                              'nunca', 'a las 05:30', 'nunca', 'a las 05:30'])[case s when 'b1' then n else 1 + (n + 6) % 14 end] as como) c;
set local session_replication_role = replica;
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo, tarde, cierre,
                                     guardia_entrega_id, guardia_recibe_id)
select v.unidad_id, v.id, gen_random_uuid(), pg_temp.siete(s, n - 1), 0, p.hecha, pg_temp.corte(s, n), como = 'tarde',
       case como when 'jefe' then 'jefe' else 'guardia' end, (select min(id::text)::uuid from public.guardias where servicio_id = v.id), (select max(id::text)::uuid from public.guardias where servicio_id = v.id)
  from plan p join public.servicios v on v.id = pg_temp.u(s) where p.hecha is not null;

-- 30 por guardia: entran a tres horas y se registran a cinco distancias; realizadas y urgencias sin cerrar.
create temp table muchas as
select s, g, clase, gen_random_uuid() as id, pg_temp.siete(s, g) + o as entro, pg_temp.siete(s, g) + o + r as registro,
       row_number() over (partition by s order by g, clase, o, r) as n
  from unnest(array['b1', 'b2']) s, generate_series(0, 13) g, generate_series(1, 2) clase,
       unnest(array['1 hour', '12 hours', '23 hours 10 minutes']::interval[]) o,
       unnest(array['1 minute', '70 minutes', '10 hours', '23 hours 20 minutes', '47 hours']::interval[]) r
 where pg_temp.siete(s, g) + o + r <= pg_temp.siete(s, 14);
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
select m.id, v.unidad_id, v.id, '17' || right(s, 1) || lpad(n::text, 7, '0'), '1M1980OR', 'Ficticio ' || n, 'M' from muchas m join public.servicios v on v.id = pg_temp.u(s);
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, procedimiento_planeado_texto, entrada_quirofano, salida_quirofano, cerrada_en)
select m.id, v.unidad_id, v.id, m.id, 'urgencia', case clase when 1 then 'realizada' else 'programada' end::public.estado_cirugia, 'Lavado de prueba',
       case clase when 1 then entro end, case clase when 1 then entro + interval '1 minute' end, case clase when 1 then registro end
  from muchas m join public.servicios v on v.id = pg_temp.u(s);
insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por, solicitada_en, folio_texto, clave_idempotencia)
select v.unidad_id, v.id, m.id, 'fractura_expuesta', entro, pg_temp.corte(s, g), pg_temp.u('e' || right(s, 1)), registro,
       'UR-' || lpad((n / 1000)::text, 6, '0') || '-' || lpad((n % 1000)::text, 3, '0'), gen_random_uuid()
  from muchas m join public.servicios v on v.id = pg_temp.u(s);
set local session_replication_role = origin;

-- Lo que enseñan de guardias anteriores todas las entregas hechas y la que falta (15).
create or replace function pg_temp.anteriores(s text) returns table (n integer, id uuid, dia date, guardia text)
language sql as $$
  select c.n, (p ->> 'cirugia_id')::uuid, (p #>> '{guardia,dia}')::date, p #>> '{guardia,nombre}'
    from generate_series(1, 15) c (n), jsonb_array_elements(app.entrega_de_guardia_en(pg_temp.corte(s, c.n)) -> 'cirugias_aparte') p
   where p ->> 'guardia' is not null
     and (c.n = 15 or exists (select from plan where plan.s = $1 and plan.n = c.n and como in ('a tiempo', 'a las 05:30', 'tarde')))
$$;
create temp table dicho (s text, n integer, id uuid, dia date, guardia text);
create or replace function pg_temp.lo_dicho(p_s text) returns table (n integer, id uuid) language sql as $$ select n, id from dicho where s = p_s $$;
grant execute on all functions in schema pg_temp to public;
grant select on plan, muchas to authenticated;
grant select, insert on dicho to authenticated;
set local role authenticated;
do $$ begin perform pg_temp.cuenta('b1'); insert into dicho select 'b1', * from pg_temp.anteriores('b1');
            perform pg_temp.cuenta('b2'); insert into dicho select 'b2', * from pg_temp.anteriores('b2'); end $$;
reset role;

-- ── 1. Cada una, una sola vez, en la primera que se hizo después de registrarse ─────────────────────
-- La dice la suya si entregó después de que se registró; la que hoy todavía puede entregar, también la dirá ella.
create temp view debidas as
select m.*, p.como in ('a tiempo', 'a las 05:30', 'tarde') and m.registro <= p.hecha or (p.hecha is null and p.n = 14) as la_dijo_la_suya
  from muchas m join plan p on p.s = m.s and p.n = m.g + 1;
do $$
declare mal text; hay integer;
begin
  select string_agg(format('%s, guardia %s, registrada %s: salió %s veces', d.s, d.g, d.registro, v.veces), E'\n') into mal
    from debidas d cross join lateral (select count(*) as veces from dicho x where x.id = d.id) v
   where v.veces <> case when d.la_dijo_la_suya then 0 else 1 end;
  assert mal is null, E'se pierden o se repiten:\n' || mal;
  -- Nunca antes de registrarse, ni la trae quien ya había entregado; y con el nombre y el día de su guardia.
  select string_agg(format('%s, guardia %s, entrega %s', d.s, d.g, x.n), E'\n') into mal
    from dicho x join debidas d on d.id = x.id left join plan p on p.s = x.s and p.n = x.n
   where p.hecha < d.registro or x.n < d.g + 2 or x.s <> d.s or x.dia <> pg_temp.corte(d.s, d.g)
      or x.guardia <> (array['P', 'Q', 'R'])[1 + d.g % 3];
  assert mal is null, mal;
  select count(*) into hay from dicho;
  assert hay > 300, format('la siembra cubre: %s', hay);
  assert (select count(*) from dicho where n = 15) > 0;
end $$;
-- La primera que pudo: ninguna entrega hecha antes, de una guardia posterior y con la suya resuelta, se la brincó.
do $$
declare mal text;
begin
  select string_agg(format('%s, guardia %s: la dijo la %s y pudo la %s', d.s, d.g, x.n, p.n), E'\n') into mal
    from dicho x join debidas d on d.id = x.id
    join plan p on p.s = d.s and p.n > d.g + 1 and p.n <> x.n and p.como in ('a tiempo', 'a las 05:30', 'tarde') and p.hecha >= d.registro
               and p.hecha < coalesce((select q.hecha from plan q where q.s = x.s and q.n = x.n), 'infinity')
   where p.hecha >= pg_temp.siete(p.s, d.g + 2) or exists (select from plan q where q.s = p.s and q.n = d.g + 1 and q.hecha <= p.hecha);
  assert mal is null, mal;
end $$;

-- Lo de guardias anteriores no mueve la cuenta: la de cada entrega es la de «Cómo va la guardia» y la de «Cirugías hoy».
set local role authenticated;
do $$
declare s text; e jsonb; va jsonb;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(s);
    for n in 1..15 loop
      e := app.entrega_de_guardia_en(pg_temp.corte(s, n)); va := app.cirugias_de_la_guardia(pg_temp.corte(s, n) - 1);
      assert (e #>> '{cirugias,total}')::integer = (va ->> 'total')::integer
         and (n > 13 or (va ->> 'total')::integer > 15), format('%s, entrega %s: %s y %s', s, n, e -> 'cirugias', va ->> 'total');
      -- Una misma cirugía no sale dos veces en la misma entrega.
      assert (select count(*) = count(distinct p ->> 'cirugia_id') from jsonb_array_elements(e -> 'cirugias_aparte') p), 'repetida';
      if n = 14 then
        assert app.hoy_en_el_piso() #> '{guardia_anterior,cirugias,total}' = va -> 'total', 'el tablero, la de ayer';
      elsif n = 15 then
        assert app.hoy_en_el_piso() #> '{cirugias_hoy,total}' = va -> 'total', 'el tablero, la de hoy';
      end if;
    end loop;
  end loop;
end $$;
reset role;

-- ── 2. Los casos, por su nombre (hospital A) ───────────────────────────────────────────────────────
create or replace function pg_temp.donde(p_g integer, p_o interval, p_r interval) returns integer
language sql as $$
  select x.n from muchas m join dicho x on x.id = m.id
   where m.s = 'b1' and m.g = p_g and m.clase = 1 and m.entro = pg_temp.siete('b1', p_g) + p_o and m.registro = m.entro + p_r
$$;
do $$
begin
  -- La guardia 1 nunca entregó (corte 2) y la siguiente entregó 05:30 (corte 3): la trae la 4, aunque se cerró ese día.
  assert pg_temp.donde(1, '23 hours 10 minutes', '10 hours') = 4, 'nunca entregó y la siguiente se adelantó';
  -- Dos seguidas sin entregar (cortes 7 y 8): lo tardío de las dos, en la 9.
  assert pg_temp.donde(6, '23 hours 10 minutes', '10 hours') = 9 and pg_temp.donde(7, '23 hours 10 minutes', '70 minutes') = 9, 'dos seguidas';
  -- También lo que esas dos cerraron a tiempo, antes de sus 07:00: nadie lo había dicho.
  assert pg_temp.donde(6, '1 hour', '10 hours') = 9 and pg_temp.donde(7, '1 hour', '1 minute') = 9 and pg_temp.donde(1, '1 hour', '1 minute') = 4, 'a tiempo';
  -- La que sí entregó ya lo había dicho.
  assert pg_temp.donde(2, '1 hour', '1 minute') is null, 'lo dijo la suya';
  -- Tardía (corte 5, a las 05:45) después de que la 6 entregó 05:30: lo que alcanzó a decir la suya no sale en otra…
  assert pg_temp.donde(4, '23 hours 10 minutes', '10 hours') is null, 'la dijo la tardía';
  -- …y lo que se cerró después de la tardía, en la 9: la 6 ya había entregado, y la 7 y la 8 nunca.
  assert pg_temp.donde(4, '23 hours 10 minutes', '47 hours') = 9, 'después de la tardía';
  -- La que dio por entregada el jefe (corte 10) no enseñó nada: lo tardío sigue hasta la primera que se hizo.
  assert pg_temp.donde(9, '23 hours 10 minutes', '70 minutes') = 12
     and pg_temp.donde(9, '1 hour', '1 minute') = 12, 'la dio por entregada el jefe';
end $$;

-- ── 3. Lo que ya dijeron no cambia, ni por cerrar otra ni por entregar después ──────────────────────
set local session_replication_role = replica;
update public.cirugias c set cerrada_en = now() from muchas m
 where c.id = m.id and m.clase = 1 and m.g = 13 and m.id not in (select id from dicho);
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo, guardia_entrega_id, guardia_recibe_id)
select v.unidad_id, v.id, gen_random_uuid(), pg_temp.siete(s, 14), 0, now(), pg_temp.corte(s, 15), (select min(id::text)::uuid from public.guardias where servicio_id = v.id),
       (select max(id::text)::uuid from public.guardias where servicio_id = v.id)
  from unnest(array['b1', 'b2']) s join public.servicios v on v.id = pg_temp.u(s);
set local session_replication_role = origin;
set local role authenticated;
do $$
declare s text; dif integer;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(s);
    select count(*) into dif from (
      (select d.n, d.id from pg_temp.lo_dicho(s) d
       except select a.n, a.id from pg_temp.anteriores(s) a)
      union all
      (select a.n, a.id from pg_temp.anteriores(s) a where a.n < 15
       except select d.n, d.id from pg_temp.lo_dicho(s) d)) x;
    assert dif = 0, format('%s: cambiaron %s', s, dif);
    -- Hecha la de hoy, la siguiente ya no las repite.
    assert not exists (select from jsonb_array_elements(app.entrega_de_guardia_en(pg_temp.corte(s, 16)) -> 'cirugias_aparte') p where p ->> 'guardia' is not null);
  end loop;
end $$;

-- ── 4. Un servicio que nunca ha entregado: lo de la última semana, y no toda su historia ─────
reset role;
set local session_replication_role = replica;
delete from public.entregas_guardia where servicio_id = pg_temp.u('b1');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare v date[];
begin
  perform pg_temp.cuenta('b1');
  select array_agg(distinct (p #>> '{guardia,dia}')::date order by (p #>> '{guardia,dia}')::date) into v
    from jsonb_array_elements(app.entrega_de_guardia_en(pg_temp.corte('b1', 15)) -> 'cirugias_aparte') p where p ->> 'guardia' is not null;
  -- La de ayer no: la suya todavía la puede enseñar.
  assert not pg_temp.corte('b1', 13) = any (v) and pg_temp.corte('b1', 12) = any (v) and pg_temp.corte('b1', 11) = any (v) and v[1] >= pg_temp.corte('b1', 5), v::text;
end $$;
rollback;
