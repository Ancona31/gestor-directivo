-- Pruebas de 0592 (Ángel, 5 dic): la guardia que no entrega sigue en rojo para todos hasta las 07:00
-- siguientes; mientras, la puede entregar (tardía, cuenta como no hecha) o cerrarla el jefe; a las
-- 07:00 queda «no entregada» y la que se debe pasa a la siguiente. Nunca dos atrasadas.
--
-- Sin depender de la hora del día: cada unidad usa una zona fija (Etc/GMT±N) en la que ahora es la
-- hora que se prueba (±59 min): 10:xx (pasada la hora de corte, 09:00 de fábrica), 20:xx (pasadas
-- las 19:00, cuando el relevo de siempre ya cambió), 06:xx (antes de las 07:00 siguientes, con la
-- guardia que recibió ya en su ventana de las 05:00), 08:xx (pasadas las 07:00 siguientes: la de
-- ayer quedó no entregada) y 23:xx y 06:xx para el jefe. D es el día de guardia de ahora en cada
-- unidad: la guardia del día D−1 le debe la entrega a la del día D. Cada unidad es la vecina de las
-- demás: nada cruza.
begin;
\ir lib/computadora_del_piso.sql
-- Las unidades de esta prueba viven en zonas fijas, fuera de las de México (1352).
drop trigger if exists zona_de_mexico on public.unidades;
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
-- Zona fija en la que ahora es la hora local `h` (±59 min).
create or replace function pg_temp.zona_a_las(h integer) returns text
language sql as $$
  select case when n > 0 then 'Etc/GMT-' || n when n < 0 then 'Etc/GMT+' || -n else 'Etc/GMT' end
    from (select (((h - extract(hour from now() at time zone 'UTC')::integer) + 36) % 24) - 12 as n) x
$$;
-- Unidad, servicio, jefe y usuario del jefe de la prueba i (1…6).
create or replace function pg_temp.u(i integer) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000000583a%s', i)::uuid $$;
create or replace function pg_temp.s(i integer) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000000583b%s', i)::uuid $$;
create or replace function pg_temp.jefe(i integer) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000000583f%s', i)::uuid $$;
-- Día de guardia de ahora en la unidad i y la guardia de cada día (se calculan como dueño, abajo:
-- la app no ejecuta esas funciones).
create temp table dias (i integer, dia date, guardia uuid, letra text, primary key (i, dia));
create or replace function pg_temp.d(i integer) returns date language sql as $$
  select min(dia) + 2 from dias where dias.i = $1 $$;
-- La guardia del día `dia` en la unidad i, su nombre y su residente (uno por guardia).
create or replace function pg_temp.g(i integer, dia date) returns uuid language sql as $$
  select guardia from dias where dias.i = $1 and dias.dia = $2 $$;
create or replace function pg_temp.letra(i integer, dia date) returns text language sql as $$
  select letra from dias where dias.i = $1 and dias.dia = $2 $$;
create or replace function pg_temp.res(i integer, dia date) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000005830%s%s', i,
                position(pg_temp.letra(i, dia) in 'ABCD'))::uuid $$;
-- Entra como el residente de la guardia del día `dia` (su usuario del enlace).
create or replace function pg_temp.como_res(i integer, dia date) returns void language sql as $$
  select pg_temp.como(format('00000000-0000-0000-0000-0000005831%s%s', i,
                             position(pg_temp.letra(i, dia) in 'ABCD'))::uuid) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
create temp table horas (i integer primary key, h integer not null);
insert into horas values (1, 10), (2, 20), (3, 6), (4, 8), (5, 23), (6, 6);
insert into public.unidades (id, nombre, zona_horaria)
select pg_temp.u(i), 'Hospital tardía ' || i, pg_temp.zona_a_las(h) from horas;
insert into public.servicios (id, unidad_id, nombre, clave)
select pg_temp.s(i), pg_temp.u(i), 'Ortopedia tardía ' || i, 'ortopedia' from horas;
insert into public.configuracion_servicio (servicio_id, unidad_id, banderas)
select pg_temp.s(i), pg_temp.u(i), '{}' from horas;
insert into auth.users (id, is_anonymous)
select pg_temp.jefe(i), false from horas
union all
select format('00000000-0000-0000-0000-0000005831%s%s', i, n)::uuid, true from horas, generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select format('00000000-0000-0000-0000-0000000583c%s', i)::uuid, pg_temp.u(i), pg_temp.s(i), 'jefe',
       'Jefe Tardía ' || i, pg_temp.jefe(i)
  from horas;
insert into public.guardias (unidad_id, servicio_id, nombre)
select pg_temp.u(i), pg_temp.s(i), n from horas, unnest(array['A', 'B', 'C', 'D']) n;
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select pg_temp.u(i), pg_temp.s(i), app.dia_de_guardia_de(pg_temp.s(i), now()) - 30,
       app.dia_de_guardia_de(pg_temp.s(i), now()) - 20,
       array(select g.id from public.guardias g where g.servicio_id = pg_temp.s(i) order by g.nombre)
  from horas;
insert into dias
select i, x.dia, gd.guardia_id, (select nombre from public.guardias where id = gd.guardia_id)
  from horas, lateral (select app.dia_de_guardia_de(pg_temp.s(i), now()) + k as dia from generate_series(-2, 1) k) x,
       lateral app.guardia_del_dia(pg_temp.s(i), x.dia) gd;
-- Un residente por guardia (n = 1…4 → A…D).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select format('00000000-0000-0000-0000-0000005830%s%s', i, n)::uuid, pg_temp.u(i), pg_temp.s(i), 'residente',
       format('Res Tardía %s%s', i, n)
  from horas, generate_series(1, 4) n;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000005830%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select pg_temp.u(i), pg_temp.s(i), format('00000000-0000-0000-0000-0000005830%s%s', i, n)::uuid,
       (select g.id from public.guardias g where g.servicio_id = pg_temp.s(i) and g.nombre = substr('ABCD', n, 1)),
       pg_temp.d(i) - 40
  from horas, generate_series(1, 4) n;
-- Una entrega vieja en cada unidad (D−5): la cuenta del mes corre desde la primera (0222).
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes,
                                     entregada_en, relevo)
select pg_temp.u(i), pg_temp.s(i), gen_random_uuid(), app.inicio_de_guardia(pg_temp.s(i), pg_temp.d(i) - 6), 0,
       app.inicio_de_guardia(pg_temp.s(i), pg_temp.d(i) - 5) + interval '30 minutes', pg_temp.d(i) - 5
  from horas;
-- Sesiones de los residentes.
create temp table tok as select i, app.crear_enlace_piso(pg_temp.s(i)) as t from horas;
select (app.canjear_enlace(t, format('00000000-0000-0000-0000-0000005831%s%s', i, n)::uuid, null, null)).id
  from tok, generate_series(1, 4) n;
grant execute on all functions in schema pg_temp to public;
grant select on horas, dias to authenticated;
set local role authenticated;
do $$
declare i integer; n integer;
begin
  for i in 1..6 loop
    for n in 1..4 loop
      perform pg_temp.como(format('00000000-0000-0000-0000-0000005831%s%s', i, n)::uuid);
      perform pg_temp.entrar_al_piso(format('00000000-0000-0000-0000-0000005830%s%s', i, n)::uuid);
    end loop;
  end loop;
end $$;

-- ── 0. Privilegios y tabla ─────────────────────────────────────────────────────
reset role;
do $$
declare f text;
begin
  foreach f in array array['app.fin_de_la_entrega(uuid, date)', 'app.puede_cerrar_relevo(uuid, uuid, date)',
                           'app.relevo_que_se_debe(uuid, timestamptz)', 'app.relevo_para(uuid, uuid, timestamptz)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f || ': la app no la ejecuta';
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' es security definer';
  end loop;
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.entregas_guardia'::regclass);
  assert not has_column_privilege('authenticated', 'public.entregas_guardia', 'tarde', 'INSERT, UPDATE');
  -- La hora de corte de fábrica vuelve a ser las 09:00.
  assert app.hora_corte_entrega(pg_temp.s(1)) = time '09:00';
  assert app.config_censo(pg_temp.s(1)) ->> 'entrega_hora_corte' = '09:00';
end $$;
set local role authenticated;

-- ── 1. 10:xx: pasó la hora de corte; sigue en rojo y A todavía entrega, tardía ──
select pg_temp.como(pg_temp.jefe(1));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'atrasada')::boolean and (e #>> '{debe,corte}')::date = pg_temp.d(1), e::text;
  assert (e #>> '{debe,tarde}')::boolean and (e #>> '{debe,con_residentes}')::boolean;
  assert e #>> '{debe,entrega,nombre}' = pg_temp.letra(1, pg_temp.d(1) - 1), e::text;
  assert (e #>> '{debe,hasta}')::timestamptz - (e #>> '{debe,desde}')::timestamptz = interval '24 hours';
  assert (e ->> 'puedo_dar_por_entregada')::boolean and not (e ->> 'puedo_cerrar')::boolean;
end $$;
-- La que recibe (B) la ve igual, pero no la cierra.
select pg_temp.como_res(1, pg_temp.d(1));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'atrasada')::boolean and (e ->> 'corte')::date = pg_temp.d(1), e::text;
  assert not (e ->> 'puedo_cerrar')::boolean and not (e ->> 'puedo_dar_por_entregada')::boolean, e::text;
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 1)') like '42501: La entrega la cierra la Guardia%';
end $$;
-- A: tardía, pero la puede entregar.
select pg_temp.como_res(1, pg_temp.d(1) - 1);
do $$
declare
  e jsonb := app.estado_entrega();
  r jsonb;
  x public.entregas_guardia;
begin
  assert (e ->> 'tarde')::boolean and not (e ->> 'vencida')::boolean and (e ->> 'puedo_cerrar')::boolean, e::text;
  assert (e #>> '{debe,es_la_mia}')::boolean;
  r := app.fn_entregar_guardia(gen_random_uuid(), 3, '{}', pg_temp.g(1, pg_temp.d(1) - 1), pg_temp.g(1, pg_temp.d(1)));
  select * into x from public.entregas_guardia where id = (r ->> 'id')::uuid;
  assert x.tarde and (r ->> 'tarde')::boolean and x.relevo = pg_temp.d(1) and x.cierre = 'guardia', r::text;
  assert x.guardia_entrega_id = pg_temp.g(1, pg_temp.d(1) - 1) and x.guardia_recibe_id = pg_temp.g(1, pg_temp.d(1));
  -- Ya no se debe: el cuadro pasa a la de hoy, con lo acumulado.
  e := app.estado_entrega();
  assert e -> 'debe' = 'null'::jsonb and not (e ->> 'atrasada')::boolean and e -> 'cerrada' ->> 'id' = r ->> 'id', e::text;
end $$;
select pg_temp.como(pg_temp.jefe(1));
do $$
declare e jsonb := app.estado_entrega(); m jsonb := app.entregas_no_hechas_mes();
begin
  assert e -> 'debe' = 'null'::jsonb and not (e ->> 'puedo_dar_por_entregada')::boolean, e::text;
  assert pg_temp.error_de('select app.fn_dar_por_entregada(gen_random_uuid())') like 'P0001: Ya se entregó%';
  assert pg_temp.error_de('select app.fn_pedir_entrega(null, gen_random_uuid())') like 'P0001: La guardia ya se entregó';
  -- La tardía cuenta como no hecha, aparte como tardía (si el día cae en este mes).
  if (m ->> 'desde')::date <= pg_temp.d(1) and pg_temp.d(1) <= (m ->> 'hasta')::date then
    -- (Los días de antes, sin entrega, también cuentan: solo la de hoy es tardía.)
    assert (select (g ->> 'no_hechas')::int >= 1 and (g ->> 'tardias')::int = 1
              from jsonb_array_elements(m -> 'guardias') g
             where g ->> 'nombre' = pg_temp.letra(1, pg_temp.d(1) - 1)), m::text;
    assert (m ->> 'tardias')::int = 1, m::text;
  end if;
end $$;
reset role;
do $$
begin
  assert (select no_hechas = 1 and tardias = 1
            from app.entregas_no_hechas(pg_temp.s(1), pg_temp.d(1), pg_temp.d(1))
           where guardia_id = pg_temp.g(1, pg_temp.d(1) - 1));
  assert (select count(*) from app.entregas_no_hechas(pg_temp.s(1), pg_temp.d(1), pg_temp.d(1))) = 1;
  -- Y B entrega a C de siempre: mañana a las 06:00 su relevo es el suyo, y a las 07:01 lo debe ella.
  assert (select corte from app.relevo_para(pg_temp.s(1), pg_temp.res(1, pg_temp.d(1)),
                                            app.inicio_de_guardia(pg_temp.s(1), pg_temp.d(1) + 1) - interval '1 hour'))
         = pg_temp.d(1) + 1;
  assert app.relevo_que_se_debe(pg_temp.s(1), app.inicio_de_guardia(pg_temp.s(1), pg_temp.d(1) + 1) + interval '1 minute')
         = pg_temp.d(1) + 1;
end $$;
set local role authenticated;

-- ── 2. 20:xx: el relevo de siempre ya cambió, pero se sigue debiendo la de A ───
select pg_temp.como(pg_temp.jefe(2));
do $$
declare e jsonb := app.estado_entrega(); g jsonb := app.guardia_en();
begin
  assert (e ->> 'corte')::date = pg_temp.d(2) and (e #>> '{debe,corte}')::date = pg_temp.d(2), e::text;
  assert (g #>> '{relevo,corte}')::timestamptz = (e ->> 'corte_en')::timestamptz, 'la entrega apunta a la que se debe';
  assert g #>> '{relevo,entrega,guardia,nombre}' = pg_temp.letra(2, pg_temp.d(2) - 1), g::text;
end $$;
select pg_temp.como_res(2, pg_temp.d(2) - 1);
do $$
declare
  g jsonb := app.guardia_en();
  r jsonb;
  x public.entregas_guardia;
begin
  -- Los equipos que manda la pantalla son los de la que se debe: la base los acepta.
  r := app.fn_entregar_guardia(gen_random_uuid(), 2, '{}', (g #>> '{relevo,entrega,guardia,id}')::uuid,
                               (g #>> '{relevo,recibe,guardia,id}')::uuid);
  select * into x from public.entregas_guardia where id = (r ->> 'id')::uuid;
  -- El disparador respeta el relevo que se debe (no el siguiente, que ya empezó a las 19:00).
  assert x.relevo = pg_temp.d(2) and x.tarde, r::text;
  assert x.guardia_entrega_id = pg_temp.g(2, pg_temp.d(2) - 1) and x.guardia_recibe_id = pg_temp.g(2, pg_temp.d(2));
end $$;
-- B la ve cerrada y da el «Recibido».
select pg_temp.como_res(2, pg_temp.d(2));
do $$
declare e jsonb := app.estado_entrega(); a jsonb;
begin
  assert (e ->> 'corte')::date = pg_temp.d(2) and e -> 'cerrada' ->> 'id' is not null, e::text;
  assert (e ->> 'puedo_recibir')::boolean and e -> 'debe' = 'null'::jsonb;
  a := app.fn_acusar_entrega((e -> 'cerrada' ->> 'id')::uuid);
  assert a #>> '{recibida,por,id}' = pg_temp.res(2, pg_temp.d(2))::text, a::text;
end $$;

-- ── 3. 06:xx: A sigue debiendo; B ya entrega la suya a C sin esperar a A ───────
select pg_temp.como_res(3, pg_temp.d(3));
do $$
declare e jsonb := app.estado_entrega(); r jsonb; x public.entregas_guardia;
begin
  assert (e ->> 'corte')::date = pg_temp.d(3) + 1 and (e ->> 'puedo_cerrar')::boolean, e::text;
  assert not (e ->> 'tarde')::boolean and (e #>> '{debe,corte}')::date = pg_temp.d(3)
     and not (e #>> '{debe,es_la_mia}')::boolean, e::text;
  r := app.fn_entregar_guardia(gen_random_uuid(), 2, '{}', pg_temp.g(3, pg_temp.d(3)), pg_temp.g(3, pg_temp.d(3) + 1));
  select * into x from public.entregas_guardia where id = (r ->> 'id')::uuid;
  assert x.relevo = pg_temp.d(3) + 1 and not x.tarde and x.guardia_entrega_id = pg_temp.g(3, pg_temp.d(3))
     and x.guardia_recibe_id = pg_temp.g(3, pg_temp.d(3) + 1), r::text;
end $$;
-- Para todos sigue la nota roja de A.
select pg_temp.como(pg_temp.jefe(3));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e #>> '{debe,corte}')::date = pg_temp.d(3) and (e ->> 'puedo_dar_por_entregada')::boolean, e::text;
  assert e #>> '{debe,entrega,nombre}' = pg_temp.letra(3, pg_temp.d(3) - 1);
end $$;
-- A, a las 06:xx, todavía la entrega: tardía.
select pg_temp.como_res(3, pg_temp.d(3) - 1);
do $$
declare e jsonb := app.estado_entrega(); r jsonb;
begin
  assert (e ->> 'corte')::date = pg_temp.d(3) and (e ->> 'tarde')::boolean and (e ->> 'puedo_cerrar')::boolean, e::text;
  r := app.fn_entregar_guardia(gen_random_uuid(), 2);
  assert (r ->> 'tarde')::boolean and (r ->> 'relevo')::date = pg_temp.d(3), r::text;
end $$;
select pg_temp.como(pg_temp.jefe(3));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert e -> 'debe' = 'null'::jsonb and not (e ->> 'atrasada')::boolean, e::text;
  assert (select count(*) from public.entregas_guardia where relevo in (pg_temp.d(3), pg_temp.d(3) + 1)) = 2;
end $$;
reset role;
do $$
begin
  assert (select no_hechas = 1 and tardias = 1 from app.entregas_no_hechas(pg_temp.s(3), pg_temp.d(3), pg_temp.d(3) + 1)
           where guardia_id = pg_temp.g(3, pg_temp.d(3) - 1));
  assert not exists (select from app.entregas_no_hechas(pg_temp.s(3), pg_temp.d(3), pg_temp.d(3) + 1)
                      where guardia_id = pg_temp.g(3, pg_temp.d(3))), 'B entregó a tiempo';
end $$;
set local role authenticated;

-- ── 4. 08:xx: la de ayer quedó no entregada; la que se debe es la de hoy ───────
select pg_temp.como(pg_temp.jefe(4));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e #>> '{debe,corte}')::date = pg_temp.d(4) and not (e #>> '{debe,tarde}')::boolean, e::text;
  assert e #>> '{debe,entrega,nombre}' = pg_temp.letra(4, pg_temp.d(4) - 1), 'nunca dos atrasadas';
end $$;
-- Quien debía la de ayer ya no la entrega: le toca a la siguiente.
select pg_temp.como_res(4, pg_temp.d(4) - 2);
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'corte')::date = pg_temp.d(4) and not (e ->> 'puedo_cerrar')::boolean, e::text;
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 1)') like '42501: La entrega la cierra la Guardia%';
end $$;
-- La siguiente entrega de siempre, a tiempo.
select pg_temp.como_res(4, pg_temp.d(4) - 1);
do $$
declare r jsonb := app.fn_entregar_guardia(gen_random_uuid(), 1);
begin
  assert not (r ->> 'tarde')::boolean and (r ->> 'relevo')::date = pg_temp.d(4), r::text;
end $$;
reset role;
do $$
begin
  assert (app.entrega_del_relevo(pg_temp.s(4), pg_temp.d(4) - 1)).id is null, 'la de ayer, sin fila';
  assert (select no_hechas = 1 and tardias = 0 from app.entregas_no_hechas(pg_temp.s(4), pg_temp.d(4) - 1, pg_temp.d(4))
           where guardia_id = pg_temp.g(4, pg_temp.d(4) - 2)), 'no entregada';
  assert (select count(*) from app.entregas_no_hechas(pg_temp.s(4), pg_temp.d(4) - 1, pg_temp.d(4))) = 1;
end $$;
set local role authenticated;

-- ── 5 y 6. El jefe la pide y la cierra a cualquier hora del tramo (23:xx y 06:xx) ─
select pg_temp.como(pg_temp.jefe(5));
do $$
declare p jsonb;
begin
  p := app.fn_pedir_entrega(null, gen_random_uuid());
  assert (p ->> 'relevo')::date = pg_temp.d(5), p::text;
end $$;
select pg_temp.como_res(5, pg_temp.d(5) - 1);
do $$
declare p jsonb := app.prioritarios() -> 'entrega_pedida';
begin
  assert p #>> '{entrega,nombre}' = pg_temp.letra(5, pg_temp.d(5) - 1), p::text;
end $$;
do $$
declare i integer; r jsonb;
begin
  foreach i in array array[5, 6] loop
    perform pg_temp.como(pg_temp.jefe(i));
    r := app.fn_dar_por_entregada(gen_random_uuid());
    assert r ->> 'cierre' = 'jefe' and (r ->> 'relevo')::date = pg_temp.d(i) and not (r ->> 'tarde')::boolean, r::text;
    assert r #>> '{guardia_entrega,nombre}' = pg_temp.letra(i, pg_temp.d(i) - 1), r::text;
    assert app.estado_entrega() -> 'debe' = 'null'::jsonb;
  end loop;
end $$;
select pg_temp.como_res(5, pg_temp.d(5) - 1);
do $$
begin
  assert app.prioritarios() -> 'entrega_pedida' = 'null'::jsonb, 'el pedido se cierra solo';
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 1)') like 'P0001: El jefe la dio por entregada%';
end $$;
reset role;
do $$
begin
  assert (select no_hechas = 1 and tardias = 0 from app.entregas_no_hechas(pg_temp.s(5), pg_temp.d(5), pg_temp.d(5))
           where guardia_id = pg_temp.g(5, pg_temp.d(5) - 1)), 'la cerró el jefe: no hecha';
end $$;
set local role authenticated;

-- ── 7. Vecinas: cada unidad ve solo lo suyo ────────────────────────────────────
reset role;
create temp table ajena as select id from public.entregas_guardia where servicio_id = pg_temp.s(2) and tarde;
grant select on ajena to authenticated;
set local role authenticated;
do $$
declare i integer; j integer;
begin
  for i in 1..6 loop
    perform pg_temp.como(pg_temp.jefe(i));
    assert not exists (select from public.entregas_guardia where servicio_id <> pg_temp.s(i)), 'unidad ' || i;
    assert not exists (select from public.entregas_pedidas where servicio_id <> pg_temp.s(i));
  end loop;
  -- Un residente de la 1 no acusa ni ve las de la 2.
  perform pg_temp.como_res(1, pg_temp.d(1));
  assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', (select id from ajena)))
    like 'P0002:%', 'la de otra unidad no existe para ella';
  for j in 2..6 loop
    assert not exists (select from public.entregas_guardia where servicio_id = pg_temp.s(j));
  end loop;
end $$;
reset role;
do $$
begin
  -- Nadie reescribe una entrega (tampoco su marca de tardía).
  assert pg_temp.error_de('update public.entregas_guardia set tarde = false') is not null;
  assert (select count(*) from public.entregas_guardia where tarde) = 3;
end $$;

rollback;
