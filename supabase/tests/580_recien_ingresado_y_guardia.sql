-- Pruebas de 0580–0582 (Ángel, 4 dic): el corte de guardia con el servicio (gemelas de
-- src/lib/dominio/corte-guardia.ts), «Ingresos nuevos» (la guardia anterior), el contador del censo,
-- la guardia que se debe (desde 0592, hasta las 07:00 siguientes), el jefe que la da por entregada
-- y el jefe que pide la entrega. Dos unidades: la vecina no ve ni toca nada. La entrega tardía y
-- cada hora del tramo (09:01, 19:01, 06:59, 07:01) se prueban en 592_entrega_tardia.sql.
--
-- Sin depender de la hora del día: la unidad A usa una zona fija (Etc/GMT±N) en la que ahora son
-- las 12:00 (la guardia pasada terminó a las 07:00) y su jefe eligió la hora de corte 19:00; la
-- vecina B, una en la que ahora son las 03:00 (la guardia de ayer se sigue debiendo). Las fechas
-- fijas usan una tercera unidad C en Mérida (hora de corte de fábrica, 09:00). En la D ahora son las 12:00, como en A,
-- pero con el corte a las 09:00: con pacientes, la zona de una unidad ya no se cambia (1392).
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
-- Zona fija en la que ahora es la hora local `h` (±30 min).
create or replace function pg_temp.zona_a_las(h integer) returns text
language sql as $$
  select case when n > 0 then 'Etc/GMT-' || n when n < 0 then 'Etc/GMT+' || -n else 'Etc/GMT' end
    from (select (((h - extract(hour from now() at time zone 'UTC')::integer) + 36) % 24) - 12 as n) x
$$;
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cuando timestamptz) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de radio distal',
    p_requiere_protocolo => false, p_ingreso_en => cuando,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000580a1', 'Hospital corte A', pg_temp.zona_a_las(12)),
  ('00000000-0000-0000-0000-0000000580a2', 'Hospital corte B', pg_temp.zona_a_las(3)),
  ('00000000-0000-0000-0000-0000000580a3', 'Hospital corte C', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000580a4', 'Hospital corte D', pg_temp.zona_a_las(12));
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000580b1', '00000000-0000-0000-0000-0000000580a1', 'Ortopedia corte A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000580b2', '00000000-0000-0000-0000-0000000580a2', 'Ortopedia corte B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000580b3', '00000000-0000-0000-0000-0000000580a3', 'Ortopedia corte C', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000580b4', '00000000-0000-0000-0000-0000000580a4', 'Ortopedia corte D', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, banderas)
select id, unidad_id,
       case when id = '00000000-0000-0000-0000-0000000580b1' then '{"censo": {"entrega_hora_corte": "19:00"}}'::jsonb
            when id = '00000000-0000-0000-0000-0000000580b4' then '{"censo": {"entrega_hora_corte": "09:00"}}'::jsonb
            else '{}'::jsonb end
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000580b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000580f1', false), ('00000000-0000-0000-0000-0000000580f2', false),
  ('00000000-0000-0000-0000-0000000580f3', false), ('00000000-0000-0000-0000-0000000580f4', false),
  ('00000000-0000-0000-0000-0000000580d1', true), ('00000000-0000-0000-0000-0000000580d2', true),
  ('00000000-0000-0000-0000-0000000580d3', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000580c1', '00000000-0000-0000-0000-0000000580a1',
   '00000000-0000-0000-0000-0000000580b1', 'jefe', 'Jefe Corte A', '00000000-0000-0000-0000-0000000580f1'),
  ('00000000-0000-0000-0000-0000000580c2', '00000000-0000-0000-0000-0000000580a2',
   '00000000-0000-0000-0000-0000000580b2', 'jefe', 'Jefe Corte B', '00000000-0000-0000-0000-0000000580f2'),
  ('00000000-0000-0000-0000-0000000580c3', '00000000-0000-0000-0000-0000000580a3',
   '00000000-0000-0000-0000-0000000580b3', 'jefe', 'Jefe Corte C', '00000000-0000-0000-0000-0000000580f3'),
  ('00000000-0000-0000-0000-0000000580c4', '00000000-0000-0000-0000-0000000580a4',
   '00000000-0000-0000-0000-0000000580b4', 'jefe', 'Jefe Corte D', '00000000-0000-0000-0000-0000000580f4');
insert into public.guardias (unidad_id, servicio_id, nombre)
select s.unidad_id, s.id, n
  from public.servicios s, unnest(array['A', 'B', 'C', 'D']) n
 where s.id in ('00000000-0000-0000-0000-0000000580b1', '00000000-0000-0000-0000-0000000580b2', '00000000-0000-0000-0000-0000000580b4');
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select s.unidad_id, s.id, app.dia_de_guardia_de(s.id, now()) - 30, app.dia_de_guardia_de(s.id, now()) - 20,
       array(select pg_temp.g(s.id, n) from unnest(array['A', 'B', 'C', 'D']) n)
  from public.servicios s
 where s.id in ('00000000-0000-0000-0000-0000000580b1', '00000000-0000-0000-0000-0000000580b2', '00000000-0000-0000-0000-0000000580b4');
create temp table relevos as
  select s.id as servicio, r.* from public.servicios s, app.relevo_de_entrega(s.id, now()) r
   where s.id in ('00000000-0000-0000-0000-0000000580b1', '00000000-0000-0000-0000-0000000580b2', '00000000-0000-0000-0000-0000000580b4');
-- Un residente en la guardia que entrega de cada servicio (A, B y D).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select ('00000000-0000-0000-0000-0000000580e' || right(s.id::text, 1))::uuid, s.unidad_id, s.id, 'residente',
       'Res Corte ' || right(s.id::text, 1)
  from public.servicios s
 where s.id in ('00000000-0000-0000-0000-0000000580b1', '00000000-0000-0000-0000-0000000580b2', '00000000-0000-0000-0000-0000000580b4');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000580e%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id, r.entrega, r.corte - 40
  from public.personal p join relevos r on r.servicio = p.servicio_id
 where p.id::text like '00000000-0000-0000-0000-0000000580e%';
create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000580b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000580b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000580d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000580d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on relevos to authenticated;

-- ── 0. Privilegios y tabla ─────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array['app.dia_de_guardia_de(uuid, timestamptz)', 'app.inicio_de_guardia(uuid, date)',
                           'app.recien_ingresado_hasta(uuid, timestamptz)', 'app.entrega_pedida_en(uuid, timestamptz)',
                           'app.relevo_con_residentes(uuid, date, uuid, uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f || ': la app no la ejecuta';
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.guardia_anterior_del_piso()', 'app.fn_dar_por_entregada(uuid)',
                           'app.fn_pedir_entrega(text, uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' es security definer';
  end loop;
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.entregas_pedidas'::regclass);
  assert has_table_privilege('authenticated', 'public.entregas_pedidas', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.entregas_pedidas', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', 'public.entregas_pedidas', 'SELECT');
end $$;

-- ── 1. El corte de guardia con fechas fijas (los mismos casos que corte-guardia.test.ts) ─
do $$
declare
  c constant uuid := '00000000-0000-0000-0000-0000000580b3';
  m text := 'America/Merida';
begin
  assert app.dia_de_guardia_de(c, timestamp '2026-12-04 06:59' at time zone m) = date '2026-12-03';
  assert app.dia_de_guardia_de(c, timestamp '2026-12-04 07:00' at time zone m) = date '2026-12-04';
  assert app.dia_de_guardia_de(c, timestamp '2026-12-04 07:01' at time zone m) = date '2026-12-04';
  assert app.dia_de_guardia_de(c, timestamp '2026-12-04 16:59' at time zone m) = date '2026-12-04';
  assert app.dia_de_guardia_de(c, timestamp '2026-12-05 03:00' at time zone m) = date '2026-12-04';
  assert app.dia_de_guardia_de(c, timestamp '2027-01-01 06:30' at time zone m) = date '2026-12-31', 'fin de año';
  assert app.inicio_de_guardia(c, date '2026-12-04') = timestamp '2026-12-04 07:00' at time zone m;
  -- El ejemplo de Ángel: ingresa el 4 a las 17:00; el 6 a las 07:00 ya no es recién ingresado.
  assert app.recien_ingresado_hasta(c, timestamp '2026-12-04 17:00' at time zone m)
         = timestamp '2026-12-06 07:00' at time zone m;
  assert app.recien_ingresado_hasta(c, timestamp '2026-12-05 03:00' at time zone m)
         = timestamp '2026-12-06 07:00' at time zone m, 'las 03:00 del 5 son de la guardia del 4';
  assert app.recien_ingresado_hasta(c, timestamp '2026-12-04 06:59' at time zone m)
         = timestamp '2026-12-05 07:00' at time zone m;
  assert app.recien_ingresado_hasta(c, timestamp '2026-12-04 07:00' at time zone m)
         = timestamp '2026-12-06 07:00' at time zone m;
  -- Cada unidad con sus 07:00.
  update public.unidades set zona_horaria = 'Asia/Tokyo' where id = '00000000-0000-0000-0000-0000000580a3';
  assert app.dia_de_guardia_de(c, timestamptz '2026-12-04 01:00Z') = date '2026-12-04';
  assert app.inicio_de_guardia(c, date '2026-12-04') = timestamptz '2026-12-03 22:00Z';
  assert app.recien_ingresado_hasta(c, timestamptz '2026-12-04 08:00Z') = timestamptz '2026-12-05 22:00Z';
  -- El relevo de siempre cambia a las 19:00 de SU zona (adelantada a UTC), sin sesión o con la de
  -- otro servicio (0600; antes tomaba la de la sesión: Mérida, donde a las 12:00Z son las 06:00).
  assert (select r.corte from app.relevo_de_entrega(c, timestamptz '2026-12-05 09:59Z') r) = date '2026-12-05';
  assert (select r.corte from app.relevo_de_entrega(c, timestamptz '2026-12-05 10:01Z') r) = date '2026-12-06',
    'las 19:01 de Tokio';
  perform pg_temp.como('00000000-0000-0000-0000-0000000580f1');
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000580b1';
  assert (select r.corte from app.relevo_de_entrega(c, timestamptz '2026-12-05 12:00Z') r) = date '2026-12-06',
    'la zona del servicio, no la de la sesión';
  perform pg_temp.como(null);
  update public.unidades set zona_horaria = 'America/Merida' where id = '00000000-0000-0000-0000-0000000580a3';
  -- A tiempo hasta la hora de corte (09:00 de fábrica); se sigue debiendo, y se puede entregar como
  -- tardía, hasta las 07:00 siguientes (0592): nunca dos guardias atrasadas.
  assert app.limite_entrega(c, date '2026-12-05') = timestamp '2026-12-05 09:00' at time zone m;
  assert app.fin_de_la_entrega(c, date '2026-12-05') = timestamp '2026-12-06 07:00' at time zone m;
  assert app.relevo_que_se_debe(c, timestamp '2026-12-05 06:59' at time zone m) = date '2026-12-04';
  assert app.relevo_que_se_debe(c, timestamp '2026-12-05 07:01' at time zone m) = date '2026-12-05';
  assert app.relevo_que_se_debe(c, timestamp '2026-12-05 19:01' at time zone m) = date '2026-12-05';
  assert app.relevo_que_se_debe(c, timestamp '2026-12-06 06:59' at time zone m) = date '2026-12-05';
  assert app.relevo_que_se_debe(c, timestamp '2026-12-06 07:01' at time zone m) = date '2026-12-06';
  -- El relevo de siempre (sin deuda) cambia a las 19:00.
  assert (select r.corte from app.relevo_de_entrega(c, timestamp '2026-12-05 18:59' at time zone m) r) = date '2026-12-05';
  assert (select r.corte from app.relevo_de_entrega(c, timestamp '2026-12-05 19:01' at time zone m) r) = date '2026-12-06';
  -- Sin guardias no se reclama a nadie.
  assert not app.relevo_con_residentes(c, date '2026-12-05', null, null);
end $$;

-- ── 2. Ingresos en A: de la guardia anterior, de la que va y de antes ──────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000580d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000580e1');
-- Ahora son las 12:00 en A: la guardia anterior fue de ayer 07:00 a hoy 07:00 (hace 29 h a hace 5 h).
insert into k values
  ('nuevo_tarde', pg_temp.ingresar('Nuevo Tarde', '5800000001', now() - interval '20 hours')),
  ('nuevo_madrugada', pg_temp.ingresar('Nuevo Madrugada', '5800000002', now() - interval '8 hours')),
  ('de_hoy', pg_temp.ingresar('De Hoy', '5800000003', now() - interval '1 hour')),
  ('viejo', pg_temp.ingresar('Viejo', '5800000004', now() - interval '31 hours'));
select pg_temp.como('00000000-0000-0000-0000-0000000580d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000580e2');
insert into k values ('vecina', pg_temp.ingresar('Vecina', '5800000005', now() - interval '20 hours'));

select pg_temp.como('00000000-0000-0000-0000-0000000580d1');
do $$
declare
  h jsonb := app.hoy_en_el_piso();
  g jsonb := h -> 'guardia_anterior';
  c jsonb := app.censo_del_dia();
  ids uuid[];
  pend integer;
begin
  assert g is not null, h::text;
  -- El día de guardia anterior en la zona de la unidad (h.guardia.fecha usa app.fecha_merida desde
  -- antes: en una zona lejana de Mérida puede ser otro día; ver el reporte de u5).
  assert (g ->> 'fecha')::date = app.dia_de_guardia(now()) - 1, g::text;
  select array_agg((x ->> 'estancia_id')::uuid order by x ->> 'ingreso_en') into ids
    from jsonb_array_elements(g #> '{ingresos,lista}') x;
  assert ids = array[pg_temp.k('nuevo_tarde'), pg_temp.k('nuevo_madrugada')], 'Ingresos nuevos: ' || g::text;
  assert (g #>> '{ingresos,total}')::int = 2;
  assert (g #>> '{ingresos,sin_cama}')::int = 2, 'ninguno tiene cama';
  reset role;
  select count(*) into pend from public.estancias e
   where e.id in (pg_temp.k('nuevo_tarde'), pg_temp.k('nuevo_madrugada'))
     and exists (select from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto');
  set local role authenticated;
  assert (g #>> '{ingresos,con_pendientes}')::int = pend;
  -- «Cómo va la guardia»: los ingresos que van son solo los de la guardia en curso.
  assert (h #>> '{ingresos,total}')::int = 1 and h #>> '{ingresos,lista,0,estancia_id}' = pg_temp.k('de_hoy')::text;
  -- El censo: la zona de la unidad y el contador de ingresos del día de guardia anterior.
  assert c ->> 'zona_horaria' = (select zona_horaria from public.unidades where id = '00000000-0000-0000-0000-0000000580a1');
  assert (c #>> '{contadores_base,ingresos}')::int = 2, c -> 'contadores_base';
  -- La marca: el de la tarde de ayer y el de hoy la llevan; el de antier en la madrugada, no.
  reset role;
  assert now() < app.recien_ingresado_hasta('00000000-0000-0000-0000-0000000580b1', now() - interval '20 hours');
  assert now() < app.recien_ingresado_hasta('00000000-0000-0000-0000-0000000580b1', now() - interval '1 hour');
  assert now() >= app.recien_ingresado_hasta('00000000-0000-0000-0000-0000000580b1', now() - interval '31 hours');
  set local role authenticated;
  -- Nada de la vecina.
  assert not exists (select from jsonb_array_elements(g #> '{ingresos,lista}') x
                      where (x ->> 'estancia_id')::uuid = pg_temp.k('vecina'));
end $$;

-- Sin sesión, nada.
select pg_temp.como(null);
do $$
begin
  assert app.guardia_anterior_del_piso() is null;
  assert pg_temp.error_de('select app.estado_entrega()') like '42501:%';
  assert pg_temp.error_de('select app.fn_dar_por_entregada(gen_random_uuid())') like '42501:%';
  assert pg_temp.error_de('select app.fn_pedir_entrega(null, gen_random_uuid())') like '42501:%';
end $$;

-- ── 3. A: pasaron las 07:00 y la guardia no ha entregado ───────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000580d1');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'atrasada')::boolean and (e ->> 'con_residentes')::boolean, e::text;
  assert (e ->> 'corte_en')::timestamptz < now() and (e ->> 'limite')::timestamptz > now();
  assert (e ->> 'limite')::timestamptz = (e ->> 'corte_en')::timestamptz + interval '12 hours', 'corte 19:00';
  assert (e ->> 'hasta')::timestamptz = (e ->> 'corte_en')::timestamptz + interval '24 hours', 'hasta las 07:00 siguientes';
  assert (e #>> '{debe,corte}')::date = (e ->> 'corte')::date and (e #>> '{debe,es_la_mia}')::boolean
     and not (e #>> '{debe,tarde}')::boolean and not (e ->> 'tarde')::boolean, e::text;
  assert (e ->> 'puedo_cerrar')::boolean, 'la guardia la puede entregar todavía';
  assert not (e ->> 'puedo_dar_por_entregada')::boolean, 'el residente no la da por entregada';
  assert e -> 'cerrada' = 'null'::jsonb;
  assert pg_temp.error_de('select app.fn_dar_por_entregada(gen_random_uuid())') like '42501:%jefe%';
  assert pg_temp.error_de('select app.fn_pedir_entrega(null, gen_random_uuid())') like '42501:%jefe%';
  assert app.prioritarios() -> 'entrega_pedida' = 'null'::jsonb;
end $$;

-- B: a las 03:00 se sigue debiendo la de ayer (desde sus 07:00 hasta las 07:00 de hoy, 0592): roja
-- para todos y el jefe la puede cerrar. Aquí solo se lee (abajo se comprueba que nada de A cruza).
select pg_temp.como('00000000-0000-0000-0000-0000000580f2');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'atrasada')::boolean and (e ->> 'puedo_dar_por_entregada')::boolean, e::text;
  assert (e #>> '{debe,corte}')::date = (select corte from relevos where servicio = '00000000-0000-0000-0000-0000000580b2') - 1,
    'la de ayer, no la que sigue';
  assert (e #>> '{debe,tarde}')::boolean, 'pasada su hora de corte, tardía';
end $$;

-- ── 4. El jefe de A la pide con un toque ───────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000580f1');
do $$
declare
  e jsonb := app.estado_entrega();
  p jsonb;
  q jsonb;
  v1 text;
begin
  assert (e ->> 'puedo_dar_por_entregada')::boolean, e::text;
  v1 := app.prioritarios_version();
  assert pg_temp.error_de(format('select app.fn_pedir_entrega(%L, gen_random_uuid())', repeat('x', 141))) like '22023:%';
  p := app.fn_pedir_entrega(null, '00000000-0000-0000-0000-0000000580aa');
  assert p ->> 'nota' = 'Entregar la guardia · la pidió el jefe', p::text;
  -- Doble toque y otro toque: el mismo pedido (uno por relevo).
  assert app.fn_pedir_entrega(null, '00000000-0000-0000-0000-0000000580aa') ->> 'id' = p ->> 'id';
  q := app.fn_pedir_entrega('Entreguen ya, por favor', gen_random_uuid());
  assert q ->> 'id' = p ->> 'id' and q ->> 'nota' = p ->> 'nota', q::text;
  assert app.prioritarios_version() <> v1, 'la vigía lo nota';
  assert app.prioritarios_del_jefe() #>> '{entrega_pedida,id}' = p ->> 'id';
end $$;
-- Lo ven todos los residentes de A.
select pg_temp.como('00000000-0000-0000-0000-0000000580d1');
do $$
declare p jsonb := app.prioritarios() -> 'entrega_pedida';
begin
  assert p ->> 'nota' = 'Entregar la guardia · la pidió el jefe', p::text;
  assert p #>> '{pedida_por,nombre}' = 'Jefe Corte A';
  assert (select count(*) from public.entregas_pedidas) = 1;
end $$;
-- La vecina no lo ve ni lo toca.
select pg_temp.como('00000000-0000-0000-0000-0000000580d2');
do $$
begin
  assert app.prioritarios() -> 'entrega_pedida' = 'null'::jsonb;
  assert (select count(*) from public.entregas_pedidas) = 0;
  assert pg_temp.error_de('update public.entregas_pedidas set nota = ''x''') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000580f2');
do $$
begin
  assert app.prioritarios_del_jefe() -> 'entrega_pedida' = 'null'::jsonb;
  assert (select count(*) from public.entregas_pedidas) = 0;
end $$;

-- ── 5. El jefe de A la da por entregada: queda registrado y el pedido se cierra solo ─
select pg_temp.como('00000000-0000-0000-0000-0000000580f1');
do $$
declare r jsonb; e jsonb;
begin
  r := app.fn_dar_por_entregada('00000000-0000-0000-0000-0000000580ab');
  assert r ->> 'cierre' = 'jefe' and (r ->> 'relevo')::date = (select corte from relevos
                                                                where servicio = '00000000-0000-0000-0000-0000000580b1'), r::text;
  assert app.fn_dar_por_entregada('00000000-0000-0000-0000-0000000580ab') ->> 'id' = r ->> 'id', 'idempotente';
  assert pg_temp.error_de('select app.fn_dar_por_entregada(gen_random_uuid())') like 'P0001: Ya la diste por entregada%';
  e := app.estado_entrega();
  assert not (e ->> 'atrasada')::boolean and e #>> '{cerrada,cierre}' = 'jefe', e::text;
  assert app.prioritarios_del_jefe() -> 'entrega_pedida' = 'null'::jsonb, 'se cierra solo';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000580d1');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert not (e ->> 'puedo_cerrar')::boolean, e::text;
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 4)') like 'P0001: El jefe la dio por entregada%';
  assert app.prioritarios() -> 'entrega_pedida' = 'null'::jsonb;
end $$;
-- La regla de los residentes sigue igual y la cuenta del mes la anota como no entregada.
-- Pasada la hora de corte (09:00) ya no se cierra sola (0592): sigue roja, tardía, y el jefe la
-- puede cerrar hasta las 07:00 siguientes. Es el caso de D: las 12:00, con el corte a las 09:00.
select pg_temp.como('00000000-0000-0000-0000-0000000580f4');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'atrasada')::boolean and not (e ->> 'vencida')::boolean and (e #>> '{debe,tarde}')::boolean, e::text;
  assert (e ->> 'puedo_dar_por_entregada')::boolean;
end $$;
reset role;
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000580b1';
  c date := (select corte from relevos where servicio = a);
begin
  assert (select convalidated from pg_constraint where conname = 'entregas_guardia_cierra_la_guardia') is not null;
  assert (select sum(no_hechas) from app.entregas_no_hechas(a, c, c)) = 1;
  assert (select cierre from public.entregas_guardia where servicio_id = a) = 'jefe';
  assert (select count(*) from public.entregas_guardia where servicio_id = '00000000-0000-0000-0000-0000000580b2') = 0,
    'la vecina, sin tocar';
  -- Nada se reescribe.
  perform pg_temp.error_de('update public.entregas_pedidas set nota = ''x''');
end $$;

rollback;
