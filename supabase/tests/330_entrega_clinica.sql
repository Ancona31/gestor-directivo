-- Pruebas de 0330 (entrevista del 2 dic, puntos 10–12): horario de la entrega también en la base
-- (antes de las 05:00 no se cierra), graves primero y sin repetir, «qué vigilar» opcional y
-- «Recibido» de la guardia que entra. Dos unidades: la vecina no ve ni toca nada.
--
-- Sin depender de la hora real: el cálculo de las 05:00 se prueba con fechas fijas (§1); para el
-- resto, app.inicio_entrega se reemplaza dentro de esta transacción («hace un minuto» o «dentro de
-- una hora») y el corte de los dos servicios es 19:00 (todo el relevo), como en 219.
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
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, cuando timestamptz) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => cuando,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
-- Pacientes de una sección de la entrega (ids), en su orden.
create or replace function pg_temp.seccion(e jsonb, clave text) returns uuid[]
language sql as $$
  select coalesce(array_agg((p ->> 'estancia_id')::uuid order by o), '{}')
    from jsonb_array_elements(e -> 'secciones') s,
         jsonb_array_elements(s -> 'pacientes') with ordinality x (p, o)
   where s ->> 'clave' = clave
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A, servicio b1: jefe c0 (f1); e1 entrega; e2 recibe; e3 otra guardia.
-- Unidad B, servicio b2: jefe d0 (f2); e4 entrega (faltó); e5 recibe.
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000330a1', 'Hospital entrega clínica A'),
  ('00000000-0000-0000-0000-0000000330a2', 'Hospital entrega clínica B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000330b1', '00000000-0000-0000-0000-0000000330a1', 'Ortopedia clínica A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000330b2', '00000000-0000-0000-0000-0000000330a2', 'Ortopedia clínica B', 'ortopedia');
-- Corte 19:00 (todo el relevo): la prueba no depende de la hora del día.
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{"censo": {"entrega_hora_corte": "19:00"}}'
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000330b%';
insert into public.camas (unidad_id, servicio_id, identificador, orden)
select s.unidad_id, s.id, (300 + n)::text, n
  from public.servicios s, generate_series(1, 6) n where s.id::text like '00000000-0000-0000-0000-0000000330b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000330f1', false), ('00000000-0000-0000-0000-0000000330f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000033' || n)::uuid, true from generate_series(901, 905) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000330c0', '00000000-0000-0000-0000-0000000330a1',
   '00000000-0000-0000-0000-0000000330b1', 'jefe', 'Jefe Clínica A', '00000000-0000-0000-0000-0000000330f1'),
  ('00000000-0000-0000-0000-0000000330d0', '00000000-0000-0000-0000-0000000330a2',
   '00000000-0000-0000-0000-0000000330b2', 'jefe', 'Jefe Clínica B', '00000000-0000-0000-0000-0000000330f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select v.id::uuid, v.u::uuid, v.s::uuid, 'residente', v.nombre
  from (values
    ('00000000-0000-0000-0000-0000000330e1', '00000000-0000-0000-0000-0000000330a1', '00000000-0000-0000-0000-0000000330b1', 'Res Clínica Entrega'),
    ('00000000-0000-0000-0000-0000000330e2', '00000000-0000-0000-0000-0000000330a1', '00000000-0000-0000-0000-0000000330b1', 'Res Clínica Recibe'),
    ('00000000-0000-0000-0000-0000000330e3', '00000000-0000-0000-0000-0000000330a1', '00000000-0000-0000-0000-0000000330b1', 'Res Clínica Otra'),
    ('00000000-0000-0000-0000-0000000330e4', '00000000-0000-0000-0000-0000000330a2', '00000000-0000-0000-0000-0000000330b2', 'Res Vecina Entrega'),
    ('00000000-0000-0000-0000-0000000330e5', '00000000-0000-0000-0000-0000000330a2', '00000000-0000-0000-0000-0000000330b2', 'Res Vecina Recibe')
  ) v (id, u, s, nombre);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000330e%';
insert into public.guardias (unidad_id, servicio_id, nombre)
select s.unidad_id, s.id, n
  from public.servicios s, unnest(array['A', 'B', 'C', 'D']) n
 where s.id::text like '00000000-0000-0000-0000-0000000330b%';
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select s.unidad_id, s.id, app.dia_de_guardia(now()) - 1, app.dia_de_guardia(now()),
       array(select pg_temp.g(s.id, n) from unnest(array['A', 'B', 'C', 'D']) n)
  from public.servicios s where s.id::text like '00000000-0000-0000-0000-0000000330b%';
create temp table relevos as
  select s.id as servicio, r.* from public.servicios s, app.relevo_para(s.id, null, now()) r
   where s.id::text like '00000000-0000-0000-0000-0000000330b%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id,
       case when p.nombre_completo like '%Entrega' then r.entrega
            when p.nombre_completo like '%Recibe' then r.recibe
            else (select g.id from public.guardias g where g.servicio_id = p.servicio_id
                     and g.id not in (r.entrega, r.recibe) order by g.nombre limit 1) end,
       app.dia_de_guardia(now()) - 30
  from public.personal p join relevos r on r.servicio = p.servicio_id
 where p.id::text like '00000000-0000-0000-0000-0000000330e%';
-- Un instante de la guardia que se entrega (0331: de las 07:00 del día anterior al corte a las
-- 07:00 del corte): 5 min antes de ahora o, de 07:00 a 19:00, las 05:00 del corte.
create temp table en_guardia as
  select least(now() - interval '5 minutes',
               (r.corte + time '05:00') at time zone u.zona_horaria) as t
    from relevos r join public.unidades u on u.id = '00000000-0000-0000-0000-0000000330a1'
   where r.servicio = '00000000-0000-0000-0000-0000000330b1';
-- En B toda la guardia que entrega (solo e4) faltó su día de guardia: la cierra la que recibe.
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
select '00000000-0000-0000-0000-0000000330a2', r.servicio, '00000000-0000-0000-0000-0000000330e4',
       'vacaciones', r.corte - 3, r.corte + 3
  from relevos r where r.servicio = '00000000-0000-0000-0000-0000000330b2';

create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000330b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000330b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-000000033' || n)::uuid, null, null)).id
  from generate_series(901, 903) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-000000033' || n)::uuid, null, null)).id
  from generate_series(904, 905) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on relevos, en_guardia to authenticated;

-- ── 0. Privilegios y tablas ────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['public.entrega_vigilar', 'public.acuses_entrega'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t || ' sin RLS forzada';
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', t, 'INSERT, UPDATE, DELETE, TRUNCATE'), t || ': escritura directa';
    assert not has_table_privilege('anon', t, 'SELECT'), t || ': anon';
    assert not has_table_privilege('service_role', t, 'DELETE, TRUNCATE'), t || ': service_role borra';
  end loop;
  assert has_function_privilege('authenticated', 'app.fn_acusar_entrega(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_guardar_vigilar(uuid, text[], text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_acusar_entrega(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.inicio_entrega(uuid, date)', 'EXECUTE');
end $$;

-- ── 1. Las 05:00 en la zona de la unidad, con fechas fijas ─────────────────────
do $$
declare
  s constant uuid := '00000000-0000-0000-0000-0000000330b1';
  z text := app.zona_horaria_servicio('00000000-0000-0000-0000-0000000330b1');
begin
  assert app.inicio_entrega(s, date '2026-12-02') = (timestamp '2026-12-02 05:00' at time zone z);
  assert app.inicio_entrega(s, date '2027-01-01') = (timestamp '2027-01-01 05:00' at time zone z), 'fin de año';
  assert app.inicio_entrega(s, date '2026-12-02') < app.limite_entrega(s, date '2026-12-02');
end $$;
-- Otra zona en la unidad vecina: sus 05:00 son las suyas.
update public.unidades set zona_horaria = 'America/Tijuana' where id = '00000000-0000-0000-0000-0000000330a2';
do $$
begin
  assert app.inicio_entrega('00000000-0000-0000-0000-0000000330b2', date '2026-12-02')
         = (timestamp '2026-12-02 05:00' at time zone 'America/Tijuana');
  assert app.inicio_entrega('00000000-0000-0000-0000-0000000330b2', date '2026-12-02')
         <> app.inicio_entrega('00000000-0000-0000-0000-0000000330b1', date '2026-12-02');
end $$;
update public.unidades set zona_horaria = (select zona_horaria from public.unidades where id = '00000000-0000-0000-0000-0000000330a1')
 where id = '00000000-0000-0000-0000-0000000330a2';

-- ── 2. Pacientes (A: dos graves y uno no; B: uno grave) ────────────────────────
set local role authenticated;
do $$
begin
  for n in 1..3 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000033' || (900 + n))::uuid);
    perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000000330e' || n)::uuid);
  end loop;
  for n in 4..5 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000033' || (900 + n))::uuid);
    perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000000330e' || n)::uuid);
  end loop;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000033901');
-- g1: grave que ingresó en la guardia (sería «Ingresos»); g2: grave de días (no cae en ninguna
-- sección); n1: ingreso de la guardia no grave.
insert into k values
  ('g1', pg_temp.ingresar('Grave Ingreso', '3300000011', '302', (select t from en_guardia))),
  ('g2', pg_temp.ingresar('Grave Viejo', '3300000012', '301', now() - interval '5 days')),
  ('n1', pg_temp.ingresar('No Grave', '3300000013', '303', (select t from en_guardia)));
select app.fn_marcar_grave(pg_temp.k('g1'), true, 'Sangrado activo');
select app.fn_marcar_grave(pg_temp.k('g2'), true, 'Delirium');
select pg_temp.como('00000000-0000-0000-0000-000000033905');
insert into k values ('vb', pg_temp.ingresar('Grave Vecina', '3300000014', '301', now() - interval '2 days'));
select app.fn_marcar_grave(pg_temp.k('vb'), true, 'Choque');

-- ── 3. Antes de las 05:00: no se cierra ni se anota (también en la base) ───────
reset role;
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select now() + interval '1 hour'
$$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000033901');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert (e ->> 'antes_de_hora')::boolean and not (e ->> 'puedo_cerrar')::boolean, format('antes: %s', e);
  assert not (e ->> 'vencida')::boolean;
  assert (e ->> 'inicio')::timestamptz > now();
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 3)')
    like 'P0001: La entrega se cierra desde las 05:00%[antes_de_hora]', 'cierre antes de hora';
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, ''{Dolor}'', null)', pg_temp.k('g1')))
    like 'P0001:%[fuera_de_hora]', 'vigilar antes de hora';
  assert (select count(*) from public.entregas_guardia) = 0;
  assert (select count(*) from public.entrega_vigilar) = 0;
end $$;

-- ── 4. Dentro del horario ──────────────────────────────────────────────────────
reset role;
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select now() - interval '1 minute'
$$;
set local role authenticated;

-- Graves primero, todos, sin repetir; la vecina no aparece.
do $$
declare
  e jsonb := app.entrega_de_guardia();
  graves uuid[] := pg_temp.seccion(e, 'graves');
  todos uuid[];
begin
  assert e -> 'secciones' -> 0 ->> 'clave' = 'graves', 'graves va primero';
  assert graves = array[pg_temp.k('g2'), pg_temp.k('g1')], format('graves por cama: %s', graves);
  assert pg_temp.seccion(e, 'ingresos') = array[pg_temp.k('n1')], 'el grave no se repite en ingresos';
  assert (select x -> 'tambien' from jsonb_array_elements(e -> 'secciones' -> 0 -> 'pacientes') x
           where (x ->> 'estancia_id')::uuid = pg_temp.k('g1')) = '["ingresos"]'::jsonb, 'g1 también es ingreso';
  assert (select x -> 'tambien' from jsonb_array_elements(e -> 'secciones' -> 0 -> 'pacientes') x
           where (x ->> 'estancia_id')::uuid = pg_temp.k('g2')) = '[]'::jsonb;
  select array_agg((p ->> 'estancia_id')::uuid) into todos
    from jsonb_array_elements(e -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p;
  assert cardinality(todos) = (select count(distinct t) from unnest(todos) t), 'nadie se repite';
  assert not (pg_temp.k('vb') = any (todos)), 'la vecina no aparece';
end $$;

-- Qué vigilar: lo anota la guardia que cierra; sugerencias sin repetir y texto libre.
do $$
declare r jsonb;
begin
  r := app.fn_guardar_vigilar(pg_temp.k('g1'), array['Sangrado', 'sangrado ', ' Dolor', ''], '  Hb de control a las 12 ');
  assert r -> 'etiquetas' = '["Sangrado", "Dolor"]'::jsonb, format('etiquetas: %s', r);
  assert r ->> 'texto' = 'Hb de control a las 12' and r ->> 'por' = 'Res Clínica Entrega';
  -- Cambiarlo: la misma fila.
  r := app.fn_guardar_vigilar(pg_temp.k('g1'), array['Sangrado', 'Signos vitales'], 'Hb de control a las 12');
  assert r -> 'etiquetas' = '["Sangrado", "Signos vitales"]'::jsonb;
  assert (select count(*) from public.entrega_vigilar) = 1;
  -- Vaciarlo no borra: deja de decir algo.
  perform app.fn_guardar_vigilar(pg_temp.k('n1'), '{Dolor}', null);
  perform app.fn_guardar_vigilar(pg_temp.k('n1'), '{}', '   ');
  assert (select count(*) from public.entrega_vigilar) = 2;
  assert app.vigilar_del_relevo() ? pg_temp.k('g1')::text and not app.vigilar_del_relevo() ? pg_temp.k('n1')::text;
  -- Se ve en la tarjeta de la entrega.
  assert (select x -> 'vigilar' -> 'etiquetas' from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones' -> 0 -> 'pacientes') x
           where (x ->> 'estancia_id')::uuid = pg_temp.k('g1')) = '["Sangrado", "Signos vitales"]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, null, %L)', pg_temp.k('g1'), repeat('x', 281)))
    like '22023:%';
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, %L, null)', pg_temp.k('g1'),
    array['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])) like '22023:%';
  -- Un paciente de la vecina: no existe aquí.
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, ''{Dolor}'', null)', pg_temp.k('vb'))) like 'P0002:%';
  -- Nadie escribe directo.
  assert pg_temp.error_de(format('update public.entrega_vigilar set texto = ''x'' where estancia_id = %L', pg_temp.k('g1')))
    like '42501:%';
end $$;
-- La guardia que recibe (la que entrega sí estuvo), otra guardia y el jefe: no anotan.
do $$
declare n integer;
begin
  for n in 2..3 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000033' || (900 + n))::uuid);
    assert not (app.estado_entrega() ->> 'puedo_cerrar')::boolean;
    assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, ''{Dolor}'', null)', pg_temp.k('g2')))
      like '42501:%[otra_guardia]', format('e%s', n);
    -- Pero todos lo leen.
    assert (select count(*) from public.entrega_vigilar) = 2;
  end loop;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000330f1');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, ''{Dolor}'', null)', pg_temp.k('g2')))
    like '42501:%';
  assert (select count(*) from public.entrega_vigilar) = 2, 'el jefe lee';
end $$;

-- Antes de cerrar no hay acuse.
select pg_temp.como('00000000-0000-0000-0000-000000033902');
do $$
begin
  assert not (app.estado_entrega() ->> 'puedo_recibir')::boolean;
  assert pg_temp.error_de('select app.fn_acusar_entrega(gen_random_uuid())') like 'P0002:%';
end $$;

-- ── 5. Cierra la guardia que entrega; «Recibido» de la que entra ───────────────
select pg_temp.como('00000000-0000-0000-0000-000000033901');
do $$
declare r jsonb;
begin
  r := app.fn_entregar_guardia('00000000-0000-0000-0000-00000033000a', 3, '{"graves": 2, "ingresos": 1}');
  assert r -> 'recibida' = 'null'::jsonb, 'cerrar no exige el acuse';
  assert (r ->> 'vigilar')::integer = 1, format('vigilar: %s', r);
  insert into k values ('entrega_a', (r ->> 'id')::uuid);
  -- Cerrada: lo que vigilar queda congelado.
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, ''{Dolor}'', null)', pg_temp.k('g2')))
    like 'P0001:%[ya_entregada]';
  -- Quien cerró no acusa: es de la guardia que entrega.
  assert not (app.estado_entrega() ->> 'puedo_recibir')::boolean;
  assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', pg_temp.k('entrega_a')))
    like '42501: El acuse lo da la Guardia %[otra_guardia]';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000033903');
do $$
begin
  assert not (app.estado_entrega() ->> 'puedo_recibir')::boolean, 'otra guardia';
  assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', pg_temp.k('entrega_a'))) like '42501:%[otra_guardia]';
end $$;
-- Pasado su relevo (desde 0592, también su día de guardia: hasta las 07:00 siguientes) ya no se acusa: se simula moviendo
-- el relevo y el día de guardia de ahora al siguiente solo en este tramo.
reset role;
create or replace function app.relevo_de_entrega(servicio uuid, instante timestamptz)
returns table (corte date, entrega uuid, recibe uuid)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select c.dia + 1,
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia) g),
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia + 1) g)
    from (select app.dia_de_guardia(instante + interval '12 hours') as dia) c
$$;
-- Y el día de guardia (0592: la del día de guardia de ahora también se acusa, hasta sus 07:00).
create or replace function app.dia_de_guardia_de(p_servicio uuid, p_instante timestamptz) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select ((p_instante at time zone coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica()))
          - interval '7 hours')::date + 1
$$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000033902');
do $$
begin
  assert not (app.estado_entrega() ->> 'puedo_recibir')::boolean, 'otro relevo';
  assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', pg_temp.k('entrega_a')))
    like 'P0001:%[otro_relevo]';
end $$;
reset role;
create or replace function app.relevo_de_entrega(servicio uuid, instante timestamptz)
returns table (corte date, entrega uuid, recibe uuid)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select c.dia,
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia - 1) g),
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia) g)
    from (select app.dia_de_guardia(instante + interval '12 hours') as dia) c
$$;
create or replace function app.dia_de_guardia_de(p_servicio uuid, p_instante timestamptz) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select ((p_instante at time zone coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica()))
          - interval '7 hours')::date
$$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000033902');
do $$
declare
  r jsonb;
  r2 jsonb;
  e jsonb;
begin
  assert (app.estado_entrega() ->> 'puedo_recibir')::boolean, 'la guardia que recibe acusa';
  r := app.fn_acusar_entrega(pg_temp.k('entrega_a'));
  assert r -> 'recibida' -> 'por' ->> 'id' = '00000000-0000-0000-0000-0000000330e2', format('acuse: %s', r);
  assert not (r -> 'recibida' ->> 'automatico')::boolean;
  -- Doble toque: el mismo acuse.
  r2 := app.fn_acusar_entrega(pg_temp.k('entrega_a'));
  assert r2 -> 'recibida' = r -> 'recibida';
  assert (select count(*) from public.acuses_entrega) = 1;
  e := app.estado_entrega();
  assert not (e ->> 'puedo_recibir')::boolean and e -> 'cerrada' -> 'recibida' ->> 'en' is not null;
  -- Nadie escribe directo.
  assert pg_temp.error_de(format(
    'insert into public.acuses_entrega (unidad_id, servicio_id, entrega_id, recibio_por) values (%L, %L, %L, %L)',
    '00000000-0000-0000-0000-0000000330a1', '00000000-0000-0000-0000-0000000330b1', pg_temp.k('entrega_a'),
    '00000000-0000-0000-0000-0000000330e3')) like '42501:%';
end $$;
-- El acuse no se cambia ni se borra (ni el dueño).
reset role;
do $$
begin
  assert pg_temp.error_de('update public.acuses_entrega set automatico = true') not like 'Debió%';
  assert pg_temp.error_de('delete from public.acuses_entrega') not like 'Debió%';
  assert pg_temp.error_de('delete from public.entrega_vigilar') not like 'Debió%';
  assert (select count(*) from public.acuses_entrega) = 1 and (select count(*) from public.entrega_vigilar) = 2;
end $$;
set local role authenticated;

-- ── 6. La vecina: no ve ni toca nada de A; su guardia que recibe cierra y eso es el acuse ──
select pg_temp.como('00000000-0000-0000-0000-000000033905');
do $$
declare
  r jsonb;
  e jsonb;
begin
  assert (select count(*) from public.entregas_guardia) = 0, 'no ve la entrega de A';
  assert (select count(*) from public.acuses_entrega) = 0, 'no ve el acuse de A';
  assert (select count(*) from public.entrega_vigilar) = 0, 'no ve qué vigilar de A';
  assert app.vigilar_del_relevo() = '{}'::jsonb;
  assert pg_temp.error_de(format('select app.fn_acusar_entrega(%L)', pg_temp.k('entrega_a'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_guardar_vigilar(%L, ''{Dolor}'', null)', pg_temp.k('g1'))) like 'P0002:%';
  -- Su entrega: sus graves.
  assert pg_temp.seccion(app.entrega_de_guardia(), 'graves') = array[pg_temp.k('vb')];
  -- Nadie de su guardia que entrega estuvo: cierra la que recibe, y su cierre es el acuse.
  e := app.estado_entrega();
  assert e ->> 'cierra' = 'recibe' and (e ->> 'puedo_cerrar')::boolean, format('vecina: %s', e);
  r := app.fn_entregar_guardia(gen_random_uuid(), 1, '{"graves": 1}');
  assert (r ->> 'cerro_quien_recibe')::boolean;
  assert (r -> 'recibida' ->> 'automatico')::boolean
     and r -> 'recibida' -> 'por' ->> 'id' = '00000000-0000-0000-0000-0000000330e5', format('auto: %s', r);
  assert (r -> 'recibida' ->> 'en')::timestamptz = (r ->> 'entregada_en')::timestamptz;
  assert not (app.estado_entrega() ->> 'puedo_recibir')::boolean;
  assert (select count(*) from public.acuses_entrega) = 1;
end $$;
-- A sigue con lo suyo.
select pg_temp.como('00000000-0000-0000-0000-0000000330f1');
do $$
begin
  assert (select count(*) from public.acuses_entrega) = 1;
  assert (select a.recibio_por from public.acuses_entrega a) = '00000000-0000-0000-0000-0000000330e2';
  assert (app.estado_entrega() -> 'cerrada' ->> 'vigilar')::integer = 1;
end $$;

rollback;
