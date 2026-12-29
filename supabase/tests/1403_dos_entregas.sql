-- Pruebas de 1403 (Ángel, 26-dic: «Sí, está bien»): si una guardia entrega tarde, de 05:00 a 07:00, quien debía recibirla
-- ve las dos, la atrasada y la suya; cada una dice de qué guardia es, y puede tocar «Recibido» en la atrasada sin que le
-- estorbe para entregar la propia. Solo la acusa quien ya podía, y hasta las 07:00, como siempre.
--
-- Cada hospital tiene su zona, en la que ahora son exactamente las 04:59, 05:00, 06:59, 07:00, 07:01 y 05:31. A debe la
-- entrega a B (relevo D) y B entrega a C (relevo D+1). Cada unidad es la vecina de las demás: nada cruza.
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
-- Una zona en la que ahora son exactamente las `h` (al segundo): cada hospital tiene la suya.
create or replace function pg_temp.zona_a_las(h time) returns text
language sql as $$
  select '<P>' || case when s < 0 then '-' else '+' end || to_char(make_interval(secs => abs(s)), 'HH24:MI:SS')
    from (select (((extract(epoch from date_trunc('second', now() at time zone 'UTC')::time) - extract(epoch from h))::integer + 43200 + 86400) % 86400) - 43200 as s) x
$$;
-- Unidad, servicio, jefe y usuario del jefe de la prueba i (1…6).
create or replace function pg_temp.u(i integer) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000001371a%s', i)::uuid $$;
create or replace function pg_temp.s(i integer) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000001371b%s', i)::uuid $$;
create or replace function pg_temp.jefe(i integer) returns uuid language sql as $$
  select format('00000000-0000-0000-0000-0000001371f%s', i)::uuid $$;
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
  select format('00000000-0000-0000-0000-0000013710%s%s', i,
                position(pg_temp.letra(i, dia) in 'ABCD'))::uuid $$;
-- Entra como el residente de la guardia del día `dia` (su usuario del enlace).
create or replace function pg_temp.como_res(i integer, dia date) returns void language sql as $$
  select pg_temp.como(format('00000000-0000-0000-0000-0000013711%s%s', i,
                             position(pg_temp.letra(i, dia) in 'ABCD'))::uuid) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
create temp table horas (i integer primary key, h time not null);
insert into horas values (1, '04:59'), (2, '05:00'), (3, '06:59'), (4, '07:00'), (5, '07:01'), (6, '05:31');
insert into public.unidades (id, nombre, zona_horaria)
select pg_temp.u(i), 'Hospital dos entregas ' || i, pg_temp.zona_a_las(h) from horas;
insert into public.servicios (id, unidad_id, nombre, clave)
select pg_temp.s(i), pg_temp.u(i), 'Ortopedia dos entregas ' || i, 'ortopedia' from horas;
insert into public.configuracion_servicio (servicio_id, unidad_id, banderas)
select pg_temp.s(i), pg_temp.u(i), '{}' from horas;
insert into auth.users (id, is_anonymous)
select pg_temp.jefe(i), false from horas
union all
select format('00000000-0000-0000-0000-0000013711%s%s', i, n)::uuid, true from horas, generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select format('00000000-0000-0000-0000-0000001371c%s', i)::uuid, pg_temp.u(i), pg_temp.s(i), 'jefe',
       'Jefe Ficticio ' || i, pg_temp.jefe(i)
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
select format('00000000-0000-0000-0000-0000013710%s%s', i, n)::uuid, pg_temp.u(i), pg_temp.s(i), 'residente',
       format('Res Ficticio %s%s', i, n)
  from horas, generate_series(1, 4) n;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000013710%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select pg_temp.u(i), pg_temp.s(i), format('00000000-0000-0000-0000-0000013710%s%s', i, n)::uuid,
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
select (app.canjear_enlace(t, format('00000000-0000-0000-0000-0000013711%s%s', i, n)::uuid, null, null)).id
  from tok, generate_series(1, 4) n;
grant execute on all functions in schema pg_temp to public;
grant select on horas, dias to authenticated;
set local role authenticated;
do $$
declare i integer; n integer;
begin
  for i in 1..6 loop
    for n in 1..4 loop
      perform pg_temp.como(format('00000000-0000-0000-0000-0000013711%s%s', i, n)::uuid);
      perform pg_temp.entrar_al_piso(format('00000000-0000-0000-0000-0000013710%s%s', i, n)::uuid);
    end loop;
  end loop;
end $$;


reset role;
create or replace function pg_temp.entregar() returns jsonb language sql as $$ select app.fn_entregar_guardia(gen_random_uuid(), 1) $$;
create or replace function pg_temp.par(e jsonb) returns text language sql as $$
  select concat(e #>> '{entrega,nombre}', '>', e #>> '{recibe,nombre}', ' ', e ->> 'corte') $$;
-- De la guardia del día p_dia a la siguiente.
create or replace function pg_temp.de(i integer, p_dia date) returns text language sql as $$
  select concat(pg_temp.letra(i, p_dia), '>', pg_temp.letra(i, p_dia + 1), ' ', p_dia + 1) $$;
grant execute on function pg_temp.entregar(), pg_temp.par(jsonb), pg_temp.de(integer, date) to public;
-- La hora de cada hospital es la que se prueba.
do $$
begin
  assert not exists (select from horas where to_char(now() at time zone app.zona_horaria_servicio(pg_temp.s(i)), 'HH24:MI') <> to_char(h, 'HH24:MI')), 'las horas';
end $$;
-- 07:00 y 07:01: la de A se entregó tarde, a las 06:58, y nadie la acusó.
insert into public.entregas_guardia (id, unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo, tarde)
select format('00000000-0000-0000-0000-0000013719%s', lpad(i::text, 2, '0'))::uuid, pg_temp.u(i), pg_temp.s(i), gen_random_uuid(),
       app.inicio_de_guardia(pg_temp.s(i), pg_temp.d(i) - 2), 1, app.inicio_de_guardia(pg_temp.s(i), pg_temp.d(i)) - interval '2 minutes', pg_temp.d(i) - 1, true
  from horas where i in (4, 5);
set local role authenticated;

-- ── 0. Lo que queda abierto en el hospital 1 cuando A entregue: uno sin tocar, otro completado y deshecho, y uno ya hecho ──
create temp table quedo (n text primary key, id uuid not null);
create or replace function pg_temp.q(p text) returns uuid language sql as $$ select id from quedo where n = p $$;
select pg_temp.como_res(1, pg_temp.d(1) - 1);
insert into quedo select 'paciente', (app.fn_ingresar_paciente(gen_random_uuid(), 'Ficticio De La Entrega', 'urgencias', p_nss => '1432000001',
  p_agregado => '1M1980OR', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false,
  p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_cama => '401') ->> 'estancia_id')::uuid;
insert into quedo select n, (app.fn_crear_pendiente(pg_temp.q('paciente'), 'otro', n)).id from unnest(array['abierto', 'deshecho', 'hecho']) n;
select app.fn_resolver_pendiente(id) from quedo where n in ('deshecho', 'hecho');
select app.fn_deshacer_pendiente(pg_temp.q('deshecho'), gen_random_uuid());
create or replace function pg_temp.dejados() returns jsonb language sql as $$
  select pendientes_dejados from public.entregas_guardia where servicio_id = pg_temp.s(1) and relevo = pg_temp.d(1) $$;

-- ── 1. 04:59: todavía ve una sola; al entregarse la atrasada, la recibe ahí mismo ──────────────────
select pg_temp.como_res(1, pg_temp.d(1));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert pg_temp.par(e) = pg_temp.de(1, pg_temp.d(1) - 1) and not (e ->> 'puedo_cerrar')::boolean and e -> 'por_recibir' = 'null', e::text;
  assert app.entrega_por_recibir() is null;
end $$;
select pg_temp.como_res(1, pg_temp.d(1) - 1);
do $$ begin assert (pg_temp.entregar() ->> 'tarde')::boolean; end $$;
select pg_temp.como_res(1, pg_temp.d(1));
do $$
declare e jsonb := app.estado_entrega();
begin
  assert pg_temp.par(e) = pg_temp.de(1, pg_temp.d(1) - 1) and (e ->> 'puedo_recibir')::boolean and e -> 'por_recibir' = 'null', e::text;
end $$;

-- ── 2. 05:00 y 06:59: la suya y, en cuanto entregan la atrasada, las dos ───────────────────────────
do $$
declare i integer; e jsonb; x jsonb; r jsonb; d date; v_atrasada uuid;
begin
  foreach i in array array[2, 3] loop
    d := pg_temp.d(i);
    -- Sin entregar todavía la atrasada: B ve y puede entregar la suya; la que se debe se sigue diciendo.
    perform pg_temp.como_res(i, d);
    e := app.estado_entrega();
    assert pg_temp.par(e) = pg_temp.de(i, d) and (e ->> 'puedo_cerrar')::boolean and e -> 'por_recibir' = 'null'
       and pg_temp.par(e -> 'debe') = pg_temp.de(i, d - 1), e::text;
    -- A las 06:59, B entrega primero la suya.
    if i = 3 then
      r := pg_temp.entregar();
      assert (r ->> 'relevo')::date = d + 1 and not (r ->> 'tarde')::boolean, r::text;
    end if;
    perform pg_temp.como_res(i, d - 1);
    r := pg_temp.entregar();
    assert (r ->> 'relevo')::date = d and (r ->> 'tarde')::boolean, r::text;
    v_atrasada := (r ->> 'id')::uuid;
    -- Quien no la recibe no la ve aparte: ni A, ni C, ni el jefe.
    assert app.estado_entrega() -> 'por_recibir' = 'null' and app.entrega_por_recibir() is null, 'A';
    perform pg_temp.como(pg_temp.jefe(i));
    assert app.estado_entrega() -> 'por_recibir' = 'null' and app.entrega_por_recibir() is null, 'el jefe';
    perform pg_temp.como_res(i, d + 1);
    assert app.estado_entrega() -> 'por_recibir' = 'null' and app.entrega_por_recibir() is null, 'C';
    assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', v_atrasada)) like '42501:%', 'C no la acusa';
    -- Ni la guardia del otro hospital.
    perform pg_temp.como_res(1, pg_temp.d(1));
    assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', v_atrasada)) like 'P0002:%', 'otro hospital';
    -- B ve las dos, cada una con su guardia, y la suya sigue siendo la principal.
    perform pg_temp.como_res(i, d);
    e := app.estado_entrega(); x := e -> 'por_recibir';
    assert pg_temp.par(e) = pg_temp.de(i, d) and (e ->> 'puedo_cerrar')::boolean = (i = 2), e::text;
    assert pg_temp.par(x) = pg_temp.de(i, d - 1) and (x ->> 'puedo_recibir')::boolean and not (x ->> 'puedo_cerrar')::boolean
       and x #>> '{cerrada,id}' = v_atrasada::text and x #> '{cerrada,recibida}' = 'null' and (x #>> '{cerrada,tarde}')::boolean, x::text;
    assert (x ->> 'hasta')::timestamptz = app.inicio_del_dia_de_guardia(d + 1), 'hasta las 07:00';
    -- Con su contenido: la guardia de A, su gente y sus egresos; el de B sigue siendo el suyo.
    r := app.entrega_por_recibir();
    assert (r ->> 'corte')::date = d and (r #>> '{entrega,guardia,corte}')::date = d and (r #>> '{entrega,guardia,fecha}')::date = d - 1
       and r #>> '{guardia,relevo,entrega,guardia,nombre}' = pg_temp.letra(i, d - 1) and r #>> '{guardia,relevo,recibe,guardia,nombre}' = pg_temp.letra(i, d)
       and r #> '{guardia,entrega}' = x and (r #>> '{egresos,dia}')::date = d - 1, r::text;
    assert (app.entrega_de_guardia() #>> '{guardia,corte}')::date = d + 1;
    -- «Recibido» en la atrasada: no estorba para entregar la propia.
    r := app.fn_acusar_entrega(v_atrasada);
    assert r #>> '{recibida,por,id}' = pg_temp.res(i, d)::text, r::text;
    assert app.estado_entrega() -> 'por_recibir' = 'null' and app.entrega_por_recibir() is null, 'ya recibida';
    if i = 2 then
      r := pg_temp.entregar();
      assert (r ->> 'relevo')::date = d + 1 and not (r ->> 'tarde')::boolean, r::text;
    end if;
  end loop;
end $$;

-- ── 3. 07:00 y 07:01: lo que ya hacía la base. La atrasada ya no se acusa; B entrega la suya ───────
do $$
declare i integer; e jsonb; d date; r jsonb;
begin
  foreach i in array array[4, 5] loop
    d := pg_temp.d(i);
    perform pg_temp.como_res(i, d - 1);  -- la que recibió la atrasada, y ahora debe la suya
    e := app.estado_entrega();
    assert pg_temp.par(e) = pg_temp.de(i, d - 1) and (e ->> 'puedo_cerrar')::boolean and e -> 'por_recibir' = 'null' and app.entrega_por_recibir() is null, e::text;
    assert pg_temp.error_de(format('select app.fn_acusar_entrega(''00000000-0000-0000-0000-0000013719%s'')', lpad(i::text, 2, '0'))) like 'P0001: Esa entrega es de un relevo anterior%';
    r := pg_temp.entregar();
    assert (r ->> 'relevo')::date = d and not (r ->> 'tarde')::boolean, r::text;
    assert not exists (select from public.acuses_entrega a where a.servicio_id = pg_temp.s(i)), 'queda «Sin acuse»';
  end loop;
end $$;

-- ── 4. 05:31, al revés: A no ha entregado y B ya entregó la suya a C, a tiempo. C ve la que se debe y recibe la suya ──
do $$
declare e jsonb; d date := pg_temp.d(6); r jsonb;
begin
  perform pg_temp.como_res(6, d);
  r := pg_temp.entregar();
  assert (r ->> 'relevo')::date = d + 1;
  perform pg_temp.como_res(6, d + 1);
  e := app.estado_entrega();
  assert pg_temp.par(e) = pg_temp.de(6, d - 1) and pg_temp.par(e -> 'por_recibir') = pg_temp.de(6, d), e::text;
  assert app.fn_acusar_entrega((r ->> 'id')::uuid) #>> '{recibida,por,id}' = pg_temp.res(6, d + 1)::text;
  assert app.estado_entrega() -> 'por_recibir' = 'null';
end $$;

-- ── 4 bis. «Entregas anteriores» conserva lo que estaba abierto al entregar, aunque después se complete o se deshaga (1386) ──
select pg_temp.como_res(1, pg_temp.d(1) - 1);
do $$
declare antes jsonb := pg_temp.dejados(); v uuid;
begin
  assert (select array_agg(lower(x ->> 'texto') order by lower(x ->> 'texto')) from jsonb_array_elements(antes) x
           where lower(x ->> 'texto') in ('abierto', 'deshecho', 'hecho')) = array['abierto', 'deshecho'], antes::text;
  assert not antes @> jsonb_build_array(jsonb_build_object('pendiente_id', pg_temp.q('deshecho'))), 'el deshecho, una sola vez y el que sigue abierto';
  perform app.fn_deshacer_pendiente(pg_temp.q('hecho'), gen_random_uuid());
  perform app.fn_resolver_pendiente(pg_temp.q('abierto'));
  assert pg_temp.dejados() = antes, 'completar y deshacer después no la cambian';
  perform app.fn_deshacer_pendiente(pg_temp.q('abierto'), gen_random_uuid());
  select p.id into strict v from public.pendientes p where p.anterior_id = pg_temp.q('deshecho');
  perform app.fn_resolver_pendiente(v);
  assert pg_temp.dejados() = antes, 'ni volver a completar';
  perform pg_temp.como_res(2, pg_temp.d(2));
  assert pg_temp.dejados() is null and app.estado_entrega() is not null, 'el otro hospital no la ve';
end $$;

-- ── 5. Una entrega ya cerrada dice lo mismo que decía ──────────────────────────────────────────────
reset role;
do $$
begin
  assert pg_temp.error_de('update public.entregas_guardia set pacientes = 9') is not null, 'no se cambia';
  assert (select count(*) from public.entregas_guardia where relevo is not null and entregada_en = now() and pacientes = 1) = 8, 'ocho entregas en esta prueba';
end $$;
rollback;
