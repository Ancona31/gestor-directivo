-- Pruebas de 1242 (Piso): si quien operó no puede ser médico tratante, el ingreso posquirúrgico pide
-- elegirlo (fn_ingresar_paciente).
--  1. Opera el jefe, un residente o un médico de base ya inactivo: sin tratante → error 22023 y no
--     queda nada; con un médico de base elegido → queda él.
--  2. Opera un médico de base: sin cambios. Suplencia con el jefe de cirujano: el titular. Sin
--     cirujano anotado: sin cambios (queda pendiente y se ingresa).
--  3. Urgencia sin registrar con el jefe de cirujano: igual que la registrada.
--  4. Ya internado con su tratante: lo opera el jefe y se cierra la cirugía → el mismo tratante; el
--     reintento de ingreso posquirúrgico sin tratante → «ya_internado», el mismo, sin error.
--  5. Dos unidades: la misma regla en la vecina, y su médico de base no vale aquí. Datos ficticios.
begin;
\ir lib/computadora_del_piso.sql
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
create or replace function pg_temp.u(t text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-000001242' || t)::uuid $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────
-- A (aa1): jefe c00, médicos de base c01 y c02, inactivo c03, residente c04 (equipo dd1).
-- B (aa2): jefe c10, médico de base c11, residente c14 (equipo dd2).
insert into public.unidades (id, nombre) values
  (pg_temp.u('aa1'), 'Hospital de prueba 1242 A'), (pg_temp.u('aa2'), 'Hospital de prueba 1242 B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('bb1'), pg_temp.u('aa1'), 'Ortopedia 1242 A', 'ortopedia'),
  (pg_temp.u('bb2'), pg_temp.u('aa2'), 'Ortopedia 1242 B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id in (pg_temp.u('bb1'), pg_temp.u('bb2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('dd1'), true), (pg_temp.u('dd2'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo) values
  (pg_temp.u('c00'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'jefe', 'Jefe Prueba 1242 A', true),
  (pg_temp.u('c01'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1242 Uno', true),
  (pg_temp.u('c02'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1242 Dos', true),
  (pg_temp.u('c03'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1242 Inactivo', false),
  (pg_temp.u('c04'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'residente', 'Res Prueba 1242 A', true),
  (pg_temp.u('c10'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'jefe', 'Jefe Prueba 1242 B', true),
  (pg_temp.u('c11'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'medico_base', 'Dr. Prueba 1242 Vecino', true),
  (pg_temp.u('c14'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'residente', 'Res Prueba 1242 Vecino', true);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select id, unidad_id, servicio_id, null, 'R2' from public.personal
 where id in (pg_temp.u('c04'), pg_temp.u('c14'));
create temp table tok as select app.crear_enlace_piso(pg_temp.u('bb1')) as a,
                                app.crear_enlace_piso(pg_temp.u('bb2')) as b;
select (app.canjear_enlace((select a from tok), pg_temp.u('dd1'), null, null)).id;
select (app.canjear_enlace((select b from tok), pg_temp.u('dd2'), null, null)).id;

-- Cirugías realizadas, sin internamiento, y quién operó cada una.
create temp table casos (n int primary key, servicio uuid, opero uuid);
insert into casos values
  (1, pg_temp.u('bb1'), pg_temp.u('c00')),  -- el jefe
  (2, pg_temp.u('bb1'), pg_temp.u('c04')),  -- un residente
  (3, pg_temp.u('bb1'), pg_temp.u('c03')),  -- un médico de base ya inactivo
  (4, pg_temp.u('bb1'), pg_temp.u('c01')),  -- un médico de base
  (5, pg_temp.u('bb1'), pg_temp.u('c00')),  -- el jefe, en suplencia
  (6, pg_temp.u('bb1'), null),              -- nadie anotado
  (7, pg_temp.u('bb2'), pg_temp.u('c10'));  -- la vecina: su jefe
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado)
select pg_temp.u('e0' || c.n), s.unidad_id, s.id, 'Paciente Prueba 1242 ' || c.n, '124200001' || c.n, '1M2000OR'
  from casos c join public.servicios s on s.id = c.servicio;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado,
                             procedimiento_realizado_texto, procedimiento_realizado_cie9,
                             diagnostico_texto, diagnostico_cie10, fue_la_planeada, sangrado_ml,
                             cirujano_id, cerrada_por, entrada_quirofano, salida_quirofano, cerrada_en)
select pg_temp.u('f0' || c.n), s.unidad_id, s.id, pg_temp.u('e0' || c.n), 'urgencia', 'realizada',
       'Osteosíntesis de prueba', '79.36', 'Fractura expuesta de prueba', 'T14.2', true, 50,
       c.opero, null, now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours'
  from casos c join public.servicios s on s.id = c.servicio;

-- Ingreso posquirúrgico del paciente n: ligado a su cirugía o, con `cirujano`, de urgencia sin registrar.
create or replace function pg_temp.ingresar(n int, tratante uuid default null, suplido boolean default false,
                                            cirujano uuid default null) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Prueba 1242 ' || n, p_via_ingreso => 'posquirurgico',
    p_nss => '124200001' || n, p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura expuesta de prueba',
    p_cirugia_id => case when cirujano is null then pg_temp.u('f0' || n) end,
    p_cirujano_id => cirujano, p_medico_tratante_id => tratante, p_tratante_suplido => suplido)
$$;
create or replace function pg_temp.tratante(estancia uuid) returns uuid
language sql security definer as $$ select medico_tratante_id from public.estancias where id = estancia $$;
create or replace function pg_temp.estancias_de(nss_ text) returns bigint
language sql security definer as $$
  select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id where p.nss = nss_ $$;
create or replace function pg_temp.cirugia(cirugia uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias where id = cirugia $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
select pg_temp.como(pg_temp.u('dd2'));
select pg_temp.entrar_al_piso(pg_temp.u('c14'));
select pg_temp.como(pg_temp.u('dd1'));
select pg_temp.entrar_al_piso(pg_temp.u('c04'));

-- ── 1. Quien operó no puede ser tratante: se elige ─────────────────────────────────────
do $$
declare
  n int;
  e text;
  r jsonb;
begin
  -- La lista de la que se elige no trae ni al jefe, ni a residentes, ni a inactivos.
  assert (select array_agg((m ->> 'id')::uuid order by m ->> 'id') from jsonb_array_elements(app.datos_para_ingreso() -> 'medicos') m)
         = array[pg_temp.u('c01'), pg_temp.u('c02')], app.datos_para_ingreso() ->> 'medicos';
  foreach n in array array[1, 2, 3] loop
    e := pg_temp.error_de(format('select pg_temp.ingresar(%s)', n));
    assert e = '22023: Quien lo operó no puede ser su médico tratante: elige a un médico de base', n || ': ' || e;
    assert pg_temp.estancias_de('124200001' || n) = 0, 'no queda nada a medias';
    -- Elegir a quien operó tampoco vale; ni al médico de base de la vecina.
    e := pg_temp.error_de(format('select pg_temp.ingresar(%s, %L)', n, (pg_temp.cirugia(pg_temp.u('f0' || n))).cirujano_id));
    assert e = '22023: El médico tratante debe ser médico de base activo del servicio', n || ': ' || e;
    e := pg_temp.error_de(format('select pg_temp.ingresar(%s, %L)', n, pg_temp.u('c11')));
    assert e = '22023: El médico tratante debe ser médico de base activo del servicio', n || ': ' || e;
    r := pg_temp.ingresar(n, pg_temp.u('c02'));
    assert r ->> 'resultado' = 'creada' and (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c02'), n || ': ' || r::text;
    assert (pg_temp.cirugia(pg_temp.u('f0' || n))).estancia_id = (r ->> 'estancia_id')::uuid, 'su cirugía queda ligada';
  end loop;
  assert (pg_temp.cirugia(pg_temp.u('f01'))).cirujano_id = pg_temp.u('c00'), 'el jefe sigue siendo el cirujano';
end $$;

-- ── 2. Lo que no cambia ────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  r := pg_temp.ingresar(4);
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c01'), 'opera un médico de base: es él: ' || r::text;
  r := pg_temp.ingresar(5, pg_temp.u('c02'), true);
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c02'), 'suplencia: el titular: ' || r::text;
  r := pg_temp.ingresar(6);
  assert r ->> 'resultado' = 'creada' and r ->> 'medico_tratante_id' is null, 'sin cirujano: queda pendiente: ' || r::text;
end $$;

-- ── 3. Urgencia sin registrar ──────────────────────────────────────────────────────────
do $$
declare
  e text;
  r jsonb;
begin
  e := pg_temp.error_de(format('select pg_temp.ingresar(8, null, false, %L)', pg_temp.u('c00')));
  assert e = '22023: Quien lo operó no puede ser su médico tratante: elige a un médico de base', e;
  r := pg_temp.ingresar(8, pg_temp.u('c01'), false, pg_temp.u('c00'));
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c01'), r::text;
  r := pg_temp.ingresar(9, null, false, pg_temp.u('c02'));
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c02'), 'opera un médico de base: ' || r::text;
end $$;

-- ── 4. Ya internado: conserva a su tratante ────────────────────────────────────────────
do $$
declare
  r jsonb;
  est uuid;
  cx uuid;
begin
  -- El 9 está internado con c02; lo opera el jefe y se cierra la cirugía.
  est := (pg_temp.ingresar(9, null, false, pg_temp.u('c02')) ->> 'estancia_id')::uuid;
  cx := app.fn_solicitar_urgencia(jsonb_build_object('estancia_id', est),
    jsonb_build_object('diagnostico_cie10', 'T14.2', 'diagnostico_texto', 'Fractura expuesta de prueba',
                       'procedimiento_cie9', '78.17', 'procedimiento_texto', 'Lavado y fijación externa de tibia',
                       'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('c00')), gen_random_uuid());
  r := app.fn_cerrar_cirugia(cx, jsonb_build_object('fue_la_planeada', true, 'complicaciones', false,
    'sangrado_ml', 50, 'entrada', now() - interval '2 hours', 'salida', now() - interval '1 hour',
    'mayor', true, 'herida', 'limpia', 'material', '[]'::jsonb, 'sale', 'prealta',
    'cirujano_id', pg_temp.u('c00')), 'mano', gen_random_uuid());
  assert r ->> 'estado' = 'realizada' and (pg_temp.cirugia(cx)).cirujano_id = pg_temp.u('c00')
     and (pg_temp.cirugia(cx)).estancia_id = est, r::text;
  assert pg_temp.tratante(est) = pg_temp.u('c02'), 'lo operó el jefe: mismo tratante';

  -- Reintento del ingreso posquirúrgico, sin tratante: ni error ni cambio.
  r := pg_temp.ingresar(9, null, false, pg_temp.u('c00'));
  assert r ->> 'resultado' = 'ya_internado' and (r ->> 'estancia_id')::uuid = est
     and (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c02'), r::text;
  -- Tampoco si alguien manda a otro.
  r := pg_temp.ingresar(9, pg_temp.u('c01'), false, pg_temp.u('c00'));
  assert r ->> 'resultado' = 'ya_internado' and pg_temp.tratante(est) = pg_temp.u('c02'), r::text;
  -- Ni para el que se ingresó de una cirugía registrada (caso 1: operó el jefe, eligieron a c02).
  r := pg_temp.ingresar(1);
  assert r ->> 'resultado' = 'ya_internado' and (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c02'), r::text;
  assert not exists (select from jsonb_array_elements(app.datos_para_ingreso() -> 'cirugias')), 'a los internados no se les ofrece';
end $$;

-- ── 5. La vecina ───────────────────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('dd2'));
do $$
declare
  e text;
  r jsonb;
begin
  e := pg_temp.error_de('select pg_temp.ingresar(7)');
  assert e = '22023: Quien lo operó no puede ser su médico tratante: elige a un médico de base', e;
  e := pg_temp.error_de(format('select pg_temp.ingresar(7, %L)', pg_temp.u('c01')));
  assert e = '22023: El médico tratante debe ser médico de base activo del servicio', e;
  r := pg_temp.ingresar(7, pg_temp.u('c11'));
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c11'), r::text;
  assert (select array_agg(m ->> 'nombre') from jsonb_array_elements(app.datos_para_ingreso() -> 'medicos') m)
         = array['Dr. Prueba 1242 Vecino'], 'la vecina solo ve a los suyos';
end $$;

rollback;
