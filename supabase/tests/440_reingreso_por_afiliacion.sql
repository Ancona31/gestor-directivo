-- Pruebas de 0440: reingreso por afiliación y siempre por rol.
--  · app.paciente_por_nss: los pacientes del servicio con ese NSS (titular y beneficiaria: uno por
--    agregado), con su identidad guardada y su último egreso; el internado no se ofrece; con
--    agregado, solo esa persona.
--  · app.fn_ingresar_paciente: el reingreso se marca (reingreso_de_id, días) y su tratante sale
--    del rol, no del internamiento anterior. Un nombre mal tecleado no pisa el guardado; con
--    p_corregir_nombre, sí se corrige.
--  · Dos unidades: la vecina no ve a los pacientes de A y su ingreso con el mismo NSS es otra
--    persona (no toca el nombre de A).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
-- Urgencias sin protocolo (para egresar sin candado).
create or replace function pg_temp.ingresar(nombre text, nss text, agregado text,
                                            corregir boolean default false) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => agregado, p_diagnostico_texto => 'Fractura',
    p_requiere_protocolo => false, p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_corregir_nombre => corregir)
$$;
create or replace function pg_temp.egresar(r jsonb) returns void
language sql as $$
  select app.fn_egresar_censo((r ->> 'estancia_id')::uuid, 'alta', 'propios_medios'::public.medio_egreso);
  select null::void
$$;
create or replace function pg_temp.medico(r jsonb) returns text
language sql as $$ select nombre_completo from public.personal where id = (r ->> 'medico_tratante_id')::uuid $$;
create or replace function pg_temp.nombre_guardado(r jsonb) returns text
language sql as $$
  select p.nombre_completo from public.pacientes p where p.id = (r ->> 'paciente_id')::uuid
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Datos: dos unidades; A con dos médicos de base en el rol y un residente; B con un residente ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000440a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000440a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000440b1', '00000000-0000-0000-0000-0000000440a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000440b2', '00000000-0000-0000-0000-0000000440a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 6, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000440b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000440d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000440c1', '00000000-0000-0000-0000-0000000440a1', '00000000-0000-0000-0000-0000000440b1', 'residente', 'Res Prueba A'),
  ('00000000-0000-0000-0000-0000000440c2', '00000000-0000-0000-0000-0000000440a1', '00000000-0000-0000-0000-0000000440b1', 'medico_base', 'Dr. Prueba Uno'),
  ('00000000-0000-0000-0000-0000000440c3', '00000000-0000-0000-0000-0000000440a1', '00000000-0000-0000-0000-0000000440b1', 'medico_base', 'Dr. Prueba Dos'),
  ('00000000-0000-0000-0000-0000000440c9', '00000000-0000-0000-0000-0000000440a2', '00000000-0000-0000-0000-0000000440b2', 'residente', 'Res Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000440c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000440c2', '00000000-0000-0000-0000-0000000440a1', '00000000-0000-0000-0000-0000000440b1', '99844001', null, 1),
  ('00000000-0000-0000-0000-0000000440c3', '00000000-0000-0000-0000-0000000440a1', '00000000-0000-0000-0000-0000000440b1', '99844002', null, 2);
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000440b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000440b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000440d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000440d9', null, null)).id;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000440d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000440c9');
select pg_temp.como('00000000-0000-0000-0000-0000000440d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000440c1');

-- ── 1. Titular y beneficiaria con el mismo NSS; los dos egresan ─────────────────
do $$
declare r jsonb;
begin
  r := pg_temp.ingresar('Paciente Prueba Titular', '4400000001', '1M1960OR');
  assert pg_temp.medico(r) = 'Dr. Prueba Uno', 'primero del rol';
  perform pg_temp.guardar('titular1', (r ->> 'estancia_id')::uuid);
  perform pg_temp.egresar(r);
  r := pg_temp.ingresar('Paciente Prueba Beneficiaria', '4400000001', '2F1990OR');
  assert pg_temp.medico(r) = 'Dr. Prueba Dos';
  perform pg_temp.egresar(r);
  -- Otro paciente que mueve el rol: al titular le toca «Dos», no «Uno» (su médico anterior).
  r := pg_temp.ingresar('Paciente Prueba Otro', '4400000002', '1M1970OR');
  assert pg_temp.medico(r) = 'Dr. Prueba Uno';
end $$;

-- ── 2. Búsqueda por NSS: los dos, con su identidad y su egreso ───────────────────
do $$
declare r jsonb;
begin
  r := app.paciente_por_nss('4400000001');
  assert r -> 'activo' = 'null'::jsonb;
  assert jsonb_array_length(r -> 'pacientes') = 2, r::text;
  assert (select array_agg(p ->> 'nombre' order by p ->> 'nombre') from jsonb_array_elements(r -> 'pacientes') p)
         = array['Paciente Prueba Beneficiaria', 'Paciente Prueba Titular'];
  assert exists (select from jsonb_array_elements(r -> 'pacientes') p
                  where p ->> 'agregado' = '2F1990OR' and p ->> 'sexo' = 'F' and p ->> 'egreso_en' is not null
                    and (p ->> 'dias')::int = 0 and not p ? 'medico');
  r := app.paciente_por_nss(app.nss_completo('4400000001'), '1M1960OR');
  assert jsonb_array_length(r -> 'pacientes') = 1 and r -> 'pacientes' -> 0 ->> 'nombre' = 'Paciente Prueba Titular';
  r := app.paciente_por_nss('4400000001', '3M2000OR');
  assert r -> 'pacientes' = '[]'::jsonb, 'otro agregado: nadie';
  r := app.paciente_por_nss('4400000002');
  assert r -> 'pacientes' = '[]'::jsonb and r -> 'activo' ->> 'nombre' = 'Paciente Prueba Otro',
    'el internado no se ofrece: se avisa que ya está';
end $$;

-- ── 3. Reingreso: marcado, por rol y sin pisar el nombre guardado ────────────────
do $$
declare r jsonb;
begin
  r := pg_temp.ingresar('Paciente Prueva Titlar', '4400000001', '1M1960OR');
  assert r ->> 'resultado' = 'creada';
  assert (r ->> 'reingreso_de_id')::uuid = pg_temp.k('titular1') and (r ->> 'reingreso_dias')::int = 0, r::text;
  assert pg_temp.medico(r) = 'Dr. Prueba Dos', 'por rol, no con su médico anterior (Uno)';
  assert pg_temp.nombre_guardado(r) = 'Paciente Prueba Titular', 'un nombre mal tecleado no pisa el guardado';
  assert jsonb_array_length(app.paciente_por_nss('4400000001') -> 'pacientes') = 1, 'internado: ya no se ofrece';
  perform pg_temp.egresar(r);
  -- Corregido a propósito: sí cambia (y se ve en la búsqueda).
  r := pg_temp.ingresar('  Paciente   Prueba Titular Corregido ', '4400000001', '1M1960OR', true);
  assert pg_temp.nombre_guardado(r) = 'Paciente Prueba Titular Corregido';
  assert r ->> 'reingreso_de_id' is not null and pg_temp.medico(r) = 'Dr. Prueba Uno', 'y el rol siguió';
  perform pg_temp.egresar(r);
  assert (select count(*) from jsonb_array_elements(app.paciente_por_nss('4400000001', '1M1960OR') -> 'pacientes') p
           where p ->> 'nombre' = 'Paciente Prueba Titular Corregido') = 1;
end $$;

-- ── 4. La vecina no ve ni toca nada ─────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000440d9');
do $$
declare r jsonb;
begin
  r := app.paciente_por_nss('4400000001');
  assert r -> 'activo' = 'null'::jsonb and r -> 'pacientes' = '[]'::jsonb, 'B no ve a los pacientes de A';
  r := app.paciente_por_nss('4400000002');
  assert r -> 'activo' = 'null'::jsonb, 'B no ve al internado de A';
  -- El mismo NSS y agregado en B es otra persona: sin reingreso y sin tocar el nombre de A.
  r := pg_temp.ingresar('Paciente Prueba Vecino', '4400000001', '1M1960OR', true);
  assert r ->> 'reingreso_de_id' is null;
  assert pg_temp.nombre_guardado(r) = 'Paciente Prueba Vecino', 'su propio paciente, en B';
end $$;
reset role;
do $$
begin
  assert (select nombre_completo from public.pacientes
           where unidad_id = '00000000-0000-0000-0000-0000000440a1' and nss = '4400000001' and agregado = '1M1960OR')
         = 'Paciente Prueba Titular Corregido', 'el nombre de A sigue igual';
  assert (select nombre_completo from public.pacientes
           where unidad_id = '00000000-0000-0000-0000-0000000440a2' and nss = '4400000001')
         = 'Paciente Prueba Vecino';
end $$;

-- ── 5. Sin sesión: nada ─────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  begin
    perform app.paciente_por_nss('4400000001');
    raise exception 'Debió fallar sin sesión';
  exception when insufficient_privilege or raise_exception then
    if sqlerrm = 'Debió fallar sin sesión' then raise; end if;
  end;
end $$;
reset role;

rollback;
