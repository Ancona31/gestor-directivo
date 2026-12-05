-- Pruebas de 0222: la cuenta de entregas «No se entregó» por guardia (app.entregas_no_hechas y
-- app.entregas_no_hechas_mes). Se calcula al leer: relevos cuyo corte ya pasó, sin entrega
-- registrada, no anteriores al ancla de la rotación ni a la primera entrega registrada; se le anota
-- a la guardia a la que le tocaba (la que entregaba o, si nadie de ella estuvo su día de guardia
-- según las ausencias registradas, la que recibía). Dos unidades: la vecina no ve ni toca nada.
--
-- Sin depender de la hora del día: todo con días fijos relativos al día de guardia de hoy (H) y
-- siempre en el pasado (H−25 … H−5), cuyos cortes ya pasaron a cualquier hora en que se corra.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;
create or replace function pg_temp.h() returns date language sql as $$ select app.dia_de_guardia(now()) $$;
-- Cuenta como {"A": 2, …} (solo las que tienen alguna).
create or replace function pg_temp.cuenta(servicio uuid, desde date, hasta date) returns jsonb
language sql as $$
  select coalesce(jsonb_object_agg(x.nombre, x.no_hechas), '{}') from app.entregas_no_hechas(servicio, desde, hasta) x
$$;
-- Una entrega registrada del relevo del día `corte` (cerrada a las 08:00 de ese día en la zona de
-- la unidad, la misma que usa app.dia_de_guardia).
create or replace function pg_temp.entregada(servicio uuid, corte date) returns void
language sql as $$
  insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en)
  select s.unidad_id, s.id, gen_random_uuid(), now(), 3, (corte + time '08:00') at time zone u.zona_horaria
    from public.servicios s join public.unidades u on u.id = s.unidad_id where s.id = servicio
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A: servicio b1 con guardias A, B, C, D (un residente cada una), ancla H−20.
-- Unidad B: servicio b2, guardias sin residentes, ancla H−8.
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000222a1', 'Hospital cuenta A'),
  ('00000000-0000-0000-0000-0000000222a2', 'Hospital cuenta B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000222b1', '00000000-0000-0000-0000-0000000222a1', 'Ortopedia cuenta A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000222b2', '00000000-0000-0000-0000-0000000222a2', 'Ortopedia cuenta B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000222b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000222f1', false), ('00000000-0000-0000-0000-0000000222f2', false),
  ('00000000-0000-0000-0000-0000000222d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000222c0', '00000000-0000-0000-0000-0000000222a1',
   '00000000-0000-0000-0000-0000000222b1', 'jefe', 'Jefe Cuenta A', '00000000-0000-0000-0000-0000000222f1'),
  ('00000000-0000-0000-0000-0000000222d0', '00000000-0000-0000-0000-0000000222a2',
   '00000000-0000-0000-0000-0000000222b2', 'jefe', 'Jefe Cuenta B', '00000000-0000-0000-0000-0000000222f2');
insert into public.guardias (unidad_id, servicio_id, nombre)
select s.u::uuid, s.id::uuid, n
  from (values ('00000000-0000-0000-0000-0000000222b1', '00000000-0000-0000-0000-0000000222a1'),
               ('00000000-0000-0000-0000-0000000222b2', '00000000-0000-0000-0000-0000000222a2')) s (id, u),
       unnest(array['A', 'B', 'C', 'D']) n;
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select s.u::uuid, s.id::uuid, pg_temp.h() - 30, pg_temp.h() - s.ancla,
       array(select pg_temp.g(s.id::uuid, n) from unnest(array['A', 'B', 'C', 'D']) n)
  from (values ('00000000-0000-0000-0000-0000000222b1', '00000000-0000-0000-0000-0000000222a1', 20),
               ('00000000-0000-0000-0000-0000000222b2', '00000000-0000-0000-0000-0000000222a2', 8)) s (id, u, ancla);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select ('00000000-0000-0000-0000-0000000222e' || i)::uuid, '00000000-0000-0000-0000-0000000222a1',
       '00000000-0000-0000-0000-0000000222b1', 'residente', 'Res Cuenta ' || n
  from unnest(array['A', 'B', 'C', 'D']) with ordinality x (n, i);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000222e%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id, pg_temp.g(p.servicio_id, right(p.nombre_completo, 1)), pg_temp.h() - 40
  from public.personal p where p.id::text like '00000000-0000-0000-0000-0000000222e%';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000222b1', 'personal') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000222d1', null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.entregas_no_hechas_mes()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.entregas_no_hechas_mes()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.entregas_no_hechas(uuid, date, date)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.entregas_no_hechas(uuid, date, date)', 'EXECUTE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.entregas_guardia'::regclass);
end $$;

-- ── 1. Sin ninguna entrega registrada no cuenta nada (aún no usan la entrega) ──
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000222b1';
begin
  assert pg_temp.cuenta(a, pg_temp.h() - 25, pg_temp.h() - 5) = '{}', 'sin entregas registradas';
end $$;

-- ── 2. Unidad A ────────────────────────────────────────────────────────────────
-- Entregas registradas de los relevos H−15 (la primera), H−12, H−10 y H−6. Rango H−25 … H−5.
--   · H−25 … H−16: antes de la primera entrega (y H−25 … H−21 además antes del ancla): no cuentan.
--   · no hechas: H−14, H−13, H−11, H−9, H−8, H−7 y H−5. Entrega la guardia del día anterior
--     (orden A, B, C, D con A en H−20): H−14 → B, H−13 → C, H−11 → A, H−9 → C, H−8 → D,
--     H−7 → A, H−5 → C.
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000222b1';
  d integer;
begin
  foreach d in array array[15, 12, 10, 6] loop
    perform pg_temp.entregada(a, pg_temp.h() - d);
  end loop;
  assert (select count(*) from public.entregas_guardia where servicio_id = a and relevo is not null) = 4,
    'el disparador pone el relevo';
  assert (select min(relevo) from public.entregas_guardia where servicio_id = a) = pg_temp.h() - 15;
  assert pg_temp.cuenta(a, pg_temp.h() - 25, pg_temp.h() - 5) = '{"A": 2, "B": 1, "C": 3, "D": 1}',
    pg_temp.cuenta(a, pg_temp.h() - 25, pg_temp.h() - 5)::text;
  -- El rango manda: solo H−9 … H−7.
  assert pg_temp.cuenta(a, pg_temp.h() - 9, pg_temp.h() - 7) = '{"A": 1, "C": 1, "D": 1}';
  -- Un relevo con entrega registrada no cuenta aunque su corte haya pasado.
  assert pg_temp.cuenta(a, pg_temp.h() - 6, pg_temp.h() - 6) = '{}';
end $$;

-- «Nadie de la guardia que entrega estuvo» se mide por las ausencias registradas ese día de
-- guardia: el residente de la B faltó el día H−15 (el que entregaba en el relevo H−14). Ese
-- relevo le tocaba a la que recibía (C).
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
values ('00000000-0000-0000-0000-0000000222a1', '00000000-0000-0000-0000-0000000222b1',
        '00000000-0000-0000-0000-0000000222e2', 'vacaciones', pg_temp.h() - 15, pg_temp.h() - 15);
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000222b1';
begin
  assert app.guardia_que_cierra(a, pg_temp.g(a, 'B'), pg_temp.h() - 14) = 'recibe';
  assert app.guardia_que_cierra(a, pg_temp.g(a, 'B'), pg_temp.h() - 10) = 'entrega', 'otro día de guardia, sí estuvo';
  assert pg_temp.cuenta(a, pg_temp.h() - 25, pg_temp.h() - 5) = '{"A": 2, "C": 4, "D": 1}',
    pg_temp.cuenta(a, pg_temp.h() - 25, pg_temp.h() - 5)::text;
end $$;
-- Una ausencia que empieza el día del corte (no el de guardia) no cuenta.
update public.ausentismos set desde = pg_temp.h() - 14, hasta = pg_temp.h() - 14
 where personal_id = '00000000-0000-0000-0000-0000000222e2';
do $$
begin
  assert app.guardia_que_cierra('00000000-0000-0000-0000-0000000222b1',
                                pg_temp.g('00000000-0000-0000-0000-0000000222b1', 'B'), pg_temp.h() - 14) = 'entrega';
end $$;
update public.ausentismos set desde = pg_temp.h() - 15, hasta = pg_temp.h() - 15
 where personal_id = '00000000-0000-0000-0000-0000000222e2';

-- ── 3. Unidad B: ancla H−8; su única entrega (H−20) es anterior al ancla ───────
-- Cuentan H−8 … H−5 (4), sin residentes: le tocaban a la guardia que recibía.
do $$
declare
  b constant uuid := '00000000-0000-0000-0000-0000000222b2';
begin
  perform pg_temp.entregada(b, pg_temp.h() - 20);
  assert (select sum(x.no_hechas) from app.entregas_no_hechas(b, pg_temp.h() - 25, pg_temp.h() - 5) x) = 4,
    pg_temp.cuenta(b, pg_temp.h() - 25, pg_temp.h() - 5)::text;
  -- Las de A no cambian por las de B.
  assert pg_temp.cuenta('00000000-0000-0000-0000-0000000222b1', pg_temp.h() - 25, pg_temp.h() - 5)
         = '{"A": 2, "C": 4, "D": 1}';
end $$;

-- ── 4. La del jefe: el mes calendario de la zona de la unidad ──────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.entregas_no_hechas_mes()') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000222d1');
do $$
begin
  assert pg_temp.error_de('select app.entregas_no_hechas_mes()') like '42501:%jefe%', 'el residente no';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000222f1');
do $$
declare
  r jsonb := app.entregas_no_hechas_mes();
  z text := (select u.zona_horaria from public.unidades u where u.id = '00000000-0000-0000-0000-0000000222a1');
  hoy date := (now() at time zone z)::date;
  esperado jsonb;
begin
  assert (r ->> 'desde')::date = date_trunc('month', hoy)::date and (r ->> 'hasta')::date = hoy, r::text;
  assert r ->> 'mes' = to_char(hoy, 'YYYY-MM');
  -- Lo mismo que la cuenta interna en ese rango (lo que haya del mes en esta prueba).
  reset role;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.guardia_id, 'nombre', x.nombre, 'no_hechas', x.no_hechas,
                                               'tardias', x.tardias)
                            order by x.nombre), '[]')
    into esperado from app.entregas_no_hechas('00000000-0000-0000-0000-0000000222b1', (r ->> 'desde')::date, hoy) x;
  set local role authenticated;
  assert r -> 'guardias' = esperado, format('%s ≠ %s', r, esperado);
  assert (r ->> 'total')::integer = (select coalesce(sum((g ->> 'no_hechas')::integer), 0)
                                       from jsonb_array_elements(r -> 'guardias') g);
  -- Las tardías (0592) son parte de las no hechas.
  assert (r ->> 'tardias')::integer = (select coalesce(sum((g ->> 'tardias')::integer), 0)
                                         from jsonb_array_elements(r -> 'guardias') g)
     and (r ->> 'tardias')::integer <= (r ->> 'total')::integer;
  -- Solo guardias de su servicio.
  assert not exists (select from jsonb_array_elements(r -> 'guardias') g
                      where (g ->> 'id')::uuid not in (select id from public.guardias));
end $$;
-- La vecina: su cuenta, nunca la de A.
select pg_temp.como('00000000-0000-0000-0000-0000000222f2');
do $$
declare r jsonb := app.entregas_no_hechas_mes();
begin
  assert not exists (select from jsonb_array_elements(r -> 'guardias') g
                      where (g ->> 'id')::uuid in (select id from public.guardias
                                                    where servicio_id = '00000000-0000-0000-0000-0000000222b1')), r::text;
  assert (select count(*) from public.entregas_guardia where servicio_id = '00000000-0000-0000-0000-0000000222b1') = 0;
end $$;

rollback;
