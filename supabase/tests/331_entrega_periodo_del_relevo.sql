-- Pruebas de 0331: la entrega arma su periodo con el RELEVO que se entrega (de las 07:00 del día
-- anterior al corte a las 07:00 del corte, zona de la unidad), no con la guardia en curso. Lo de
-- la guardia entrante (después de las 07:00 del corte) no entra. Dos unidades.
--
-- Vale a cualquier hora: las horas se calculan del relevo de ahora. Lo que depende de la hora
-- (el ingreso «de la entrante», que solo existe de 07:00 a 19:00) se comprueba cuando aplica; la
-- corrida de scripts/bd-reloj.sh a las 06:30, 07:30 y 08:45 cubre los tres casos.
begin;
\ir lib/computadora_del_piso.sql
-- De 05:00 a 07:00 la guardia que recibió ya entrega la suya aunque la anterior deba (0592). Estas
-- pruebas corren «a cualquier hora» (scripts/bd-reloj.sh): esa franja se fija fuera de su alcance
-- dentro de esta transacción; la prueba 592_entrega_tardia.sql prueba la de verdad.
create or replace function app.abre_el_relevo_siguiente(p_servicio uuid, p_dia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select 'infinity'::timestamptz
$$;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select '-infinity'::timestamptz
$$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, cuando timestamptz) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => cuando,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.ingresos(e jsonb) returns uuid[]
language sql as $$
  select coalesce(array_agg((p ->> 'estancia_id')::uuid), '{}')
    from jsonb_array_elements(e -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p
   where s ->> 'clave' = 'ingresos'
$$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000331a1', 'Hospital periodo A'),
  ('00000000-0000-0000-0000-0000000331a2', 'Hospital periodo B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000331b1', '00000000-0000-0000-0000-0000000331a1', 'Ortopedia periodo A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000331b2', '00000000-0000-0000-0000-0000000331a2', 'Ortopedia periodo B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{"censo": {"entrega_hora_corte": "19:00"}}'
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000331b%';
insert into public.camas (unidad_id, servicio_id, identificador, orden)
select s.unidad_id, s.id, (300 + n)::text, n
  from public.servicios s, generate_series(1, 4) n where s.id::text like '00000000-0000-0000-0000-0000000331b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000033' || n)::uuid, true from generate_series(191, 192) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000331e1', '00000000-0000-0000-0000-0000000331a1', '00000000-0000-0000-0000-0000000331b1', 'residente', 'Res Periodo A'),
  ('00000000-0000-0000-0000-0000000331e2', '00000000-0000-0000-0000-0000000331a2', '00000000-0000-0000-0000-0000000331b2', 'residente', 'Res Periodo B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000331e%';
insert into public.guardias (unidad_id, servicio_id, nombre)
select s.unidad_id, s.id, n from public.servicios s, unnest(array['A', 'B']) n
 where s.id::text like '00000000-0000-0000-0000-0000000331b%';
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select s.unidad_id, s.id, app.dia_de_guardia(now()) - 1, app.dia_de_guardia(now()),
       array[pg_temp.g(s.id, 'A'), pg_temp.g(s.id, 'B')]
  from public.servicios s where s.id::text like '00000000-0000-0000-0000-0000000331b%';
create temp table relevos as
  select s.id as servicio, r.* from public.servicios s, app.relevo_para(s.id, null, now()) r
   where s.id::text like '00000000-0000-0000-0000-0000000331b%';
-- Cada residente, de la guardia que entrega en su servicio.
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id, r.entrega, app.dia_de_guardia(now()) - 30
  from public.personal p join relevos r on r.servicio = p.servicio_id
 where p.id::text like '00000000-0000-0000-0000-0000000331e%';
-- El periodo esperado, calculado aparte con la zona de cada unidad.
create temp table esperado as
  select r.servicio, r.corte,
         ((r.corte - 1) + time '07:00') at time zone u.zona_horaria as desde,
         (r.corte + time '07:00') at time zone u.zona_horaria as hasta
    from relevos r join public.servicios s on s.id = r.servicio join public.unidades u on u.id = s.unidad_id;
create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000331b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000331b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000000033191', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000000033192', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;
grant select on relevos, esperado to authenticated;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000033191');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000331e1');
-- «sal»: ingresó en la guardia que entrega (5 min antes de ahora o, si ya pasaron las 07:00 del
-- corte, a las 05:00 del corte). «ent»: ingresó en la entrante (solo existe de 07:00 a 19:00).
-- «vie»: ingresó antes de la guardia que entrega.
do $$
declare x esperado;
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000331b1';
  insert into k values ('sal', pg_temp.ingresar('Saliente', '3310000011', '301',
                                                least(now() - interval '5 minutes', x.hasta - interval '2 hours')));
  insert into k values ('vie', pg_temp.ingresar('Vieja', '3310000012', '302', x.desde - interval '3 hours'));
  if now() > x.hasta + interval '10 minutes' then
    insert into k values ('ent', pg_temp.ingresar('Entrante', '3310000013', '303', x.hasta + interval '5 minutes'));
  end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000033192');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000331e2');
insert into k select 'veb', pg_temp.ingresar('Vecina', '3310000014', '301',
                                           least(now() - interval '5 minutes', x.hasta - interval '2 hours'))
  from esperado x where x.servicio = '00000000-0000-0000-0000-0000000331b2';

-- ── A: el periodo es el del relevo; la entrante no entra ───────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000033191');
do $$
declare
  x esperado;
  e jsonb := app.entrega_de_guardia();
  eg jsonb := app.egresos_de_la_guardia();
  p record;
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000331b1';
  select * into p from app.periodo_de_la_entrega();
  assert p.corte = x.corte and p.desde = x.desde and p.hasta = x.hasta, format('periodo: %s', p);
  assert (e #>> '{guardia,desde}')::timestamptz = x.desde and (e #>> '{guardia,hasta}')::timestamptz = x.hasta
     and (e #>> '{guardia,corte}')::date = x.corte, format('guardia: %s', e -> 'guardia');
  assert (eg ->> 'desde')::timestamptz = x.desde and (eg ->> 'hasta')::timestamptz = x.hasta, 'egresos';
  -- Antes de las 07:00 del corte (y de las 19:00 a medianoche) es la guardia en curso: lo de antes.
  if now() < x.hasta then
    assert x.desde = app.guardia_desde(), 'antes de las 07:00, idéntico a la guardia en curso';
  else
    assert x.desde = app.guardia_desde() - interval '24 hours', 'de 07:00 a 19:00, la guardia que entregó';
  end if;
  assert pg_temp.k('sal') = any (pg_temp.ingresos(e)), 'el ingreso de la guardia que entrega sí';
  assert not (pg_temp.k('vie') = any (pg_temp.ingresos(e))), 'el de antes de la guardia no';
  assert pg_temp.k('ent') is null or not (pg_temp.k('ent') = any (pg_temp.ingresos(e))),
    'el ingreso de la entrante es de la siguiente entrega';
  assert not (pg_temp.k('veb') = any (pg_temp.ingresos(e))), 'la vecina no';
end $$;

-- ── Cierre: guarda el inicio de su guardia y su historial dice su periodo ──────
do $$
declare
  x esperado;
  r jsonb := app.fn_entregar_guardia(gen_random_uuid(), 1, '{"ingresos": 1}');
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000331b1';
  assert (r #>> '{periodo,desde}')::timestamptz = x.desde and (r #>> '{periodo,hasta}')::timestamptz = x.hasta,
    format('periodo de la cerrada: %s', r -> 'periodo');
  assert (select guardia_desde from public.entregas_guardia where id = (r ->> 'id')::uuid) = x.desde;
  assert (app.estado_entrega() #>> '{cerrada,periodo,desde}')::timestamptz = x.desde;
end $$;

-- ── B: su periodo, sus pacientes ───────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000033192');
do $$
declare
  x esperado;
  e jsonb := app.entrega_de_guardia();
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000331b2';
  assert (e #>> '{guardia,desde}')::timestamptz = x.desde;
  assert pg_temp.ingresos(e) = array[pg_temp.k('veb')], format('B: %s', pg_temp.ingresos(e));
  assert (select count(*) from public.entregas_guardia) = 0, 'no ve la entrega de A';
end $$;
rollback;
