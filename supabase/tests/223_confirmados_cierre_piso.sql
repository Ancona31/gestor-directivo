-- Confirmados por el dueño (1 dic, cierre de Piso 3), sin cambios en la base; aquí se prueban:
--   · el tipo de hospital vive en la unidad: dos servicios del mismo hospital leen el mismo tipo y
--     el jefe de cualquiera lo cambia para los dos; la unidad vecina no se entera;
--   · los pendientes escritos antes del cambio de nombre conservan su texto («tercer nivel»): ni las
--     migraciones ni la lectura del censo lo reescriben.
-- («Nadie de la guardia que entrega estuvo» se mide por las ausencias de ese día de guardia: 222.)
-- Dos unidades: la vecina no ve ni toca nada.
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

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A con dos servicios (b1 Ortopedia, b3 Cirugía), cada uno con su jefe; unidad B (b2).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000223a1', 'Hospital confirmados A'),
  ('00000000-0000-0000-0000-0000000223a2', 'Hospital confirmados B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000223b1', '00000000-0000-0000-0000-0000000223a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000223b3', '00000000-0000-0000-0000-0000000223a1', 'Cirugía A', 'cirugia'),
  ('00000000-0000-0000-0000-0000000223b2', '00000000-0000-0000-0000-0000000223a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000223b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000223f1', false), ('00000000-0000-0000-0000-0000000223f2', false),
  ('00000000-0000-0000-0000-0000000223f3', false), ('00000000-0000-0000-0000-0000000223d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000223e1', '00000000-0000-0000-0000-0000000223a1',
   '00000000-0000-0000-0000-0000000223b1', 'jefe', 'Jefe Ortopedia A', '00000000-0000-0000-0000-0000000223f1'),
  ('00000000-0000-0000-0000-0000000223e3', '00000000-0000-0000-0000-0000000223a1',
   '00000000-0000-0000-0000-0000000223b3', 'jefe', 'Jefe Cirugía A', '00000000-0000-0000-0000-0000000223f3'),
  ('00000000-0000-0000-0000-0000000223e2', '00000000-0000-0000-0000-0000000223a2',
   '00000000-0000-0000-0000-0000000223b2', 'jefe', 'Jefe Ortopedia B', '00000000-0000-0000-0000-0000000223f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000223c1', '00000000-0000-0000-0000-0000000223a1',
   '00000000-0000-0000-0000-0000000223b1', 'residente', 'Residente Confirmados A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000223c1', '00000000-0000-0000-0000-0000000223a1',
   '00000000-0000-0000-0000-0000000223b1', null, 'R2');
update public.unidades set tipo_hospital = null, nivel_atencion = 2
 where id::text like '00000000-0000-0000-0000-0000000223a%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000223b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000223d1', null, null)).id;
create temp table k (nombre text primary key, id uuid not null);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

-- ── 1. El tipo de hospital vive en la unidad ───────────────────────────────────
do $$
begin
  assert exists (select from information_schema.columns
                  where table_schema = 'public' and table_name = 'unidades' and column_name = 'tipo_hospital');
  assert not exists (select from information_schema.columns
                      where table_schema = 'public' and table_name in ('servicios', 'configuracion_servicio')
                        and column_name = 'tipo_hospital'), 'no hay un tipo por servicio';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000223f1');
do $$
begin
  assert app.fn_elegir_tipo_hospital('hgr') ->> 'tipo' = 'hgr';
end $$;
-- El jefe del otro servicio del mismo hospital lee el mismo tipo y lo cambia para los dos.
select pg_temp.como('00000000-0000-0000-0000-0000000223f3');
do $$
begin
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000223b3') ->> 'tipo' = 'hgr';
  assert app.fn_elegir_tipo_hospital('umae_traumatologia') ->> 'nivel' = '3';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000223f1');
do $$
begin
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000223b1') ->> 'tipo' = 'umae_traumatologia';
  -- La vecina no se ve ni se toca.
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000223b2') is null;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000223f2');
do $$
begin
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000223b2') ->> 'tipo' is null, 'B sigue sin tipo';
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000223b1') is null, 'B no lee el de A';
end $$;
reset role;
do $$
begin
  assert (select tipo_hospital from public.unidades where id = '00000000-0000-0000-0000-0000000223a2') is null;
  assert (select tipo_hospital from public.unidades where id = '00000000-0000-0000-0000-0000000223a1') = 'umae_traumatologia';
end $$;

-- ── 2. Un pendiente escrito antes con «tercer nivel» conserva su texto ──────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000223d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000223c1');
do $$
declare
  e uuid;
  fila jsonb;
begin
  e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Confirmados',
         p_via_ingreso => 'urgencias', p_nss => '2230000001', p_agregado => '1M2000OR',
         p_diagnostico_texto => 'Fractura de radio', p_requiere_protocolo => false,
         p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid;
  insert into k values ('e', e);
  perform app.fn_crear_pendiente(e, 'otro', 'Capturar folio de tercer nivel');
  select x into fila from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') x
   where x ->> 'estancia_id' = e::text;
  assert exists (select from jsonb_array_elements(fila -> 'pendientes') p
                  where p ->> 'descripcion' = 'Capturar folio de tercer nivel'), fila::text;
end $$;
reset role;
do $$
begin
  assert (select descripcion from public.pendientes where estancia_id = (select id from k where nombre = 'e')
           and tipo = 'otro') = 'Capturar folio de tercer nivel';
end $$;

rollback;
