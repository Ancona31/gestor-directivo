-- Pruebas de 0219 (decisiones del dueño, 1 dic): una sola entrega por relevo, hora de corte del
-- servicio (09:00 de fábrica; 0581 la subió a 19:00 y 0592 la regresó; único punto de lectura) y,
-- si nadie de la guardia que entrega estuvo, la cierra la guardia que recibe y queda anotado. Dos
-- unidades: la vecina no ve ni toca. Lo relativo a "ahora" se calcula con
-- app.relevo_para(servicio, null, now()) (0592: el relevo que se debe): pasa a cualquier hora. Para
-- no depender de la hora, el corte de los servicios se pone en 19:00; «pasó la hora de corte» y
-- «le toca a la siguiente» se prueban al final reemplazando app.limite_entrega y
-- app.fin_de_la_entrega dentro de la transacción (su cálculo con fechas fijas, en §1).
begin;
\ir lib/computadora_del_piso.sql
-- De 05:00 a 07:00 la guardia que recibió ya entrega la suya aunque la anterior deba (0592). Estas
-- pruebas corren «a cualquier hora» (scripts/bd-reloj.sh): esa franja se fija fuera de su alcance
-- dentro de esta transacción; la prueba 592_entrega_tardia.sql prueba la de verdad.
create or replace function app.abre_el_relevo_siguiente(p_servicio uuid, p_dia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select 'infinity'::timestamptz
$$;
-- El cierre se acepta desde las 05:00 del día del relevo (0330). Para cerrar a cualquier hora en
-- esta prueba, la ventana abre «desde siempre» solo dentro de esta transacción (se deshace con el
-- rollback); el horario se prueba en 330_entrega_clinica.sql.
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select '-infinity'::timestamptz
$$;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    declare d text;
    begin
      get stacked diagnostics d = pg_exception_hint;
      return sqlstate || ': ' || sqlerrm || ' [' || coalesce(d, '') || ']';
    end;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A: servicio b1 (jefe f1/c0; e1 entrega y faltó; r1 recibe; o1 otra guardia).
-- Unidad B: servicio b2 (jefe f2/d0; v1 entrega; w1 recibe).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000219a1', 'Hospital corte A'),
  ('00000000-0000-0000-0000-0000000219a2', 'Hospital corte B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000219b1', '00000000-0000-0000-0000-0000000219a1', 'Ortopedia corte A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000219b2', '00000000-0000-0000-0000-0000000219a2', 'Ortopedia corte B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000219b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000219f1', false), ('00000000-0000-0000-0000-0000000219f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000021' || n)::uuid, true from generate_series(901, 906) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000219c0', '00000000-0000-0000-0000-0000000219a1',
   '00000000-0000-0000-0000-0000000219b1', 'jefe', 'Jefe Corte A', '00000000-0000-0000-0000-0000000219f1'),
  ('00000000-0000-0000-0000-0000000219d0', '00000000-0000-0000-0000-0000000219a2',
   '00000000-0000-0000-0000-0000000219b2', 'jefe', 'Jefe Corte B', '00000000-0000-0000-0000-0000000219f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select v.id::uuid, v.u::uuid, v.s::uuid, 'residente', v.nombre
  from (values
    ('00000000-0000-0000-0000-0000000219e1', '00000000-0000-0000-0000-0000000219a1', '00000000-0000-0000-0000-0000000219b1', 'Res Corte Entrega'),
    ('00000000-0000-0000-0000-0000000219e2', '00000000-0000-0000-0000-0000000219a1', '00000000-0000-0000-0000-0000000219b1', 'Res Corte Recibe'),
    ('00000000-0000-0000-0000-0000000219e3', '00000000-0000-0000-0000-0000000219a1', '00000000-0000-0000-0000-0000000219b1', 'Res Corte Otra'),
    ('00000000-0000-0000-0000-0000000219e4', '00000000-0000-0000-0000-0000000219a2', '00000000-0000-0000-0000-0000000219b2', 'Res Corte Vecina Entrega'),
    ('00000000-0000-0000-0000-0000000219e5', '00000000-0000-0000-0000-0000000219a2', '00000000-0000-0000-0000-0000000219b2', 'Res Corte Vecina Recibe'),
    ('00000000-0000-0000-0000-0000000219e6', '00000000-0000-0000-0000-0000000219a2', '00000000-0000-0000-0000-0000000219b2', 'Res Corte Vecina Cambio')
  ) v (id, u, s, nombre);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000219e%';
insert into public.guardias (unidad_id, servicio_id, nombre)
select s.u::uuid, s.id::uuid, n
  from (values ('00000000-0000-0000-0000-0000000219b1', '00000000-0000-0000-0000-0000000219a1'),
               ('00000000-0000-0000-0000-0000000219b2', '00000000-0000-0000-0000-0000000219a2')) s (id, u),
       unnest(array['A', 'B', 'C', 'D']) n;
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select s.u::uuid, s.id::uuid, app.dia_de_guardia(now()) - 1, app.dia_de_guardia(now()),
       array(select pg_temp.g(s.id::uuid, n) from unnest(array['A', 'B', 'C', 'D']) n)
  from (values ('00000000-0000-0000-0000-0000000219b1', '00000000-0000-0000-0000-0000000219a1'),
               ('00000000-0000-0000-0000-0000000219b2', '00000000-0000-0000-0000-0000000219a2')) s (id, u);
create temp table relevos as
  select s.id as servicio, r.* from public.servicios s, app.relevo_para(s.id, null, now()) r
   where s.id::text like '00000000-0000-0000-0000-0000000219b%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id,
       case when p.nombre_completo like '%Entrega' then r.entrega
            when p.nombre_completo like '%Recibe' then r.recibe
            else (select g.id from public.guardias g where g.servicio_id = p.servicio_id
                     and g.id not in (r.entrega, r.recibe) order by g.nombre limit 1) end,
       app.dia_de_guardia(now()) - 30
  from public.personal p join relevos r on r.servicio = p.servicio_id
 where p.id::text like '00000000-0000-0000-0000-0000000219e%' and p.nombre_completo not like '%Cambio';
-- En B, e6 cambió de guardia «desde hoy»: hasta el día de guardia que se entrega estuvo en la que
-- entrega; desde el corte, en otra (0220: puede cerrar la entrega de su guardia anterior).
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde, hasta)
select '00000000-0000-0000-0000-0000000219a2', r.servicio, '00000000-0000-0000-0000-0000000219e6', x.g, x.desde, x.hasta
  from relevos r,
       lateral (values (r.entrega, r.corte - 30, r.corte - 1),
                       ((select g.id from public.guardias g where g.servicio_id = r.servicio
                           and g.id not in (r.entrega, r.recibe) order by g.nombre limit 1), r.corte, null::date)
               ) x (g, desde, hasta)
 where r.servicio = '00000000-0000-0000-0000-0000000219b2';
-- En A, toda la guardia que entrega (solo e1) faltó su día de guardia (el anterior al corte).
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
select '00000000-0000-0000-0000-0000000219a1', '00000000-0000-0000-0000-0000000219b1',
       '00000000-0000-0000-0000-0000000219e1', 'vacaciones', r.corte - 3, r.corte + 3
  from relevos r where r.servicio = '00000000-0000-0000-0000-0000000219b1';

create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000219b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000219b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-000000021' || n)::uuid, null, null)).id
  from generate_series(901, 903) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-000000021' || n)::uuid, null, null)).id
  from generate_series(904, 906) n;
create temp table hechas (que text primary key, r jsonb);
grant execute on all functions in schema pg_temp to public;
grant select, insert on hechas to authenticated;
grant select on relevos to authenticated;

-- ── 1. Hora de corte: valor de fábrica, cálculo con fechas fijas ───────────────
do $$
declare
  s constant uuid := '00000000-0000-0000-0000-0000000219b1';
  z text := app.zona_horaria_servicio('00000000-0000-0000-0000-0000000219b1');
begin
  -- De fábrica, 09:00 (0592 la regresa: 0581 la había subido a 19:00). Desde 0592 solo dice «a
  -- tiempo»: después todavía se entrega, como tardía, hasta las 07:00 siguientes.
  assert app.hora_corte_entrega(s) = time '09:00', 'de fábrica, 09:00';
  assert app.config_censo(s) ->> 'entrega_hora_corte' = '09:00';
  assert app.limite_entrega(s, date '2026-12-02') = (timestamp '2026-12-02 09:00' at time zone z);
  assert app.limite_entrega(s, date '2027-01-01') = (timestamp '2027-01-01 09:00' at time zone z), 'fin de año';
  assert app.fin_de_la_entrega(s, date '2026-12-02') = (timestamp '2026-12-03 07:00' at time zone z);
  -- Un valor guardado fuera de rango no se usa: sigue 09:00.
  update public.configuracion_servicio set banderas = '{"censo": {"entrega_hora_corte": "05:00"}}'
   where servicio_id = s;
  assert app.hora_corte_entrega(s) = time '09:00';
  update public.configuracion_servicio set banderas = '{}' where servicio_id = s;
  -- Sin residentes en la guardia: la cierra la que recibe. Fecha anterior a toda asignación
  -- sembrada (que es relativa a «ahora»), para no depender del día en que corre la prueba.
  assert app.guardia_que_cierra(s, pg_temp.g(s, 'D'), date '2020-01-02') = 'recibe';
end $$;

set local role authenticated;
do $$
begin
  for n in 1..3 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000021' || (900 + n))::uuid);
    perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000000219e' || n)::uuid);
  end loop;
  for n in 4..6 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000021' || (900 + n))::uuid);
    perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000000219e' || n)::uuid);
  end loop;
end $$;

-- El residente no la cambia; el jefe sí, dentro de su rango; la vecina no se entera.
select pg_temp.como('00000000-0000-0000-0000-000000021901');
do $$
begin
  assert pg_temp.error_de($q$select app.fn_configurar_corte_entrega('10:00')$q$) like '42501:%jefe%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000219f1');
do $$
begin
  assert app.fn_configurar_corte_entrega('10:30') = '10:30';
  assert app.config_censo('00000000-0000-0000-0000-0000000219b1') ->> 'entrega_hora_corte' = '10:30';
  assert pg_temp.error_de($q$select app.fn_configurar_corte_entrega('06:59')$q$) like '22023:%';
  assert pg_temp.error_de($q$select app.fn_configurar_corte_entrega('19:30')$q$) like '22023:%';
  -- Para cerrar a cualquier hora en esta prueba: 19:00 (hasta que termina el relevo).
  assert app.fn_configurar_corte_entrega('19:00') = '19:00';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000219f2');
do $$
begin
  assert app.config_censo('00000000-0000-0000-0000-0000000219b2') ->> 'entrega_hora_corte' = '09:00', 'la vecina sigue en 09:00';
  assert app.fn_configurar_corte_entrega('19:00') = '19:00';
end $$;

-- ── 2. Nadie de la guardia que entrega estuvo: la cierra la que recibe ─────────
do $$
declare
  n integer;
  e jsonb;
begin
  for n in 1..3 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000021' || (900 + n))::uuid);
    e := app.estado_entrega();
    assert e ->> 'cierra' = 'recibe', format('cierra: %s', e);
    assert not (e ->> 'vencida')::boolean and e -> 'cerrada' = 'null'::jsonb;
    -- e1 (de la que entrega, aunque faltó) y r1 (de la que recibe) pueden; o1 no.
    assert (e ->> 'puedo_cerrar')::boolean = (n in (1, 2)), format('puedo_cerrar de e%s: %s', n, e);
  end loop;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000021903');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 2)')
    like '42501: Nadie de la Guardia % estuvo: la cierra la Guardia % [otra_guardia]', 'otra guardia';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000021902');
do $$
declare
  r jsonb;
  e public.entregas_guardia;
begin
  r := app.fn_entregar_guardia('00000000-0000-0000-0000-00000021900a', 2, '{"ingresos": 2}');
  select * into e from public.entregas_guardia where id = (r ->> 'id')::uuid;
  assert (r ->> 'cerro_quien_recibe')::boolean and e.cerro_quien_recibe, 'queda anotado';
  assert e.relevo = (select corte from relevos where servicio = '00000000-0000-0000-0000-0000000219b1');
  assert e.entrega_por = '00000000-0000-0000-0000-0000000219e2';
  assert e.guardia_entrega_id = (select entrega from relevos where servicio = e.servicio_id);
  insert into hechas values ('a', r);
end $$;

-- ── 3. Una sola por relevo ─────────────────────────────────────────────────────
do $$
begin
  -- El mismo toque (reintento) devuelve la misma.
  assert (app.fn_entregar_guardia('00000000-0000-0000-0000-00000021900a', 9) ->> 'id')
         = (select r ->> 'id' from hechas where que = 'a');
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000021901');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 2)')
    like 'P0001: Ya se entregó a las __:__ [ya_entregada]', 'segundo cierre';
  assert not (e ->> 'puedo_cerrar')::boolean and (e -> 'cerrada' ->> 'cerro_quien_recibe')::boolean;
  assert e -> 'cerrada' ->> 'id' = (select r ->> 'id' from hechas where que = 'a');
  assert (select count(*) from public.entregas_guardia) = 1;
end $$;
-- Ni el dueño mete otra del mismo relevo (índice único por servicio y relevo).
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia,
    guardia_desde, pacientes, entregada_en, relevo) values ('00000000-0000-0000-0000-0000000219a1',
    '00000000-0000-0000-0000-0000000219b1', gen_random_uuid(), now(), 0, now(), %L)$q$,
    (select corte from relevos where servicio = '00000000-0000-0000-0000-0000000219b1'))) like '23505:%', 'índice único';
end $$;

-- ── 4. La vecina: su relevo, su regla; no ve la de A ───────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000021904');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (select count(*) from public.entregas_guardia) = 0, 'no ve la de A';
  assert e ->> 'cierra' = 'entrega' and (e ->> 'puedo_cerrar')::boolean and e -> 'cerrada' = 'null'::jsonb;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000021905');
do $$
begin
  -- Su guardia que entrega sí estuvo: quien recibe no la cierra.
  assert not (app.estado_entrega() ->> 'puedo_cerrar')::boolean;
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 1)')
    like '42501: La entrega la cierra la Guardia % [otra_guardia]';
  -- La misma clave que usó A es otra entrega aquí (todavía no hay ninguna).
  assert (select count(*) from public.entregas_guardia) = 0;
end $$;

-- Cambió de guardia «desde hoy»: cierra la de su guardia anterior (le tocó ese día).
select pg_temp.como('00000000-0000-0000-0000-000000021906');
do $$
begin
  assert (app.estado_entrega() ->> 'puedo_cerrar')::boolean, 'cambio de guardia desde hoy';
end $$;

-- ── 5. Pasó la hora de corte: todavía se entrega, como tardía (0592) ───────────
-- El cálculo del límite se probó en §1; aquí se adelanta a "hace un minuto" solo en esta
-- transacción (se deshace con el rollback).
reset role;
create or replace function app.limite_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select now() - interval '1 minute'
$$;
-- Y a las 07:00 siguientes le toca a la guardia siguiente: ya no se cierra.
create or replace function app.fin_de_la_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select now() - interval '1 second'
$$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000021904');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'vencida')::boolean and not (e ->> 'puedo_cerrar')::boolean, format('vencida: %s', e);
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 1)')
    like 'P0001: Ya le toca entregar a la guardia siguiente%[fuera_de_hora]';
  assert (select count(*) from public.entregas_guardia) = 0;
end $$;
reset role;
create or replace function app.fin_de_la_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.inicio_de_guardia(p_servicio, p_corte + 1)
$$;
set local role authenticated;
do $$
declare
  e jsonb := app.estado_entrega();
  r jsonb;
begin
  assert (e ->> 'tarde')::boolean and not (e ->> 'vencida')::boolean and (e ->> 'puedo_cerrar')::boolean,
    format('tardía: %s', e);
  r := app.fn_entregar_guardia(gen_random_uuid(), 1);
  assert (r ->> 'tarde')::boolean, format('entregada tarde: %s', r);
  assert (select tarde from public.entregas_guardia where id = (r ->> 'id')::uuid);
end $$;
-- La de A ya cerrada no se vuelve a reclamar: ni tardía ni vencida.
select pg_temp.como('00000000-0000-0000-0000-000000021901');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert not (e ->> 'vencida')::boolean and not (e ->> 'tarde')::boolean
     and e -> 'cerrada' ->> 'id' is not null and e -> 'debe' = 'null'::jsonb, e::text;
end $$;
rollback;
