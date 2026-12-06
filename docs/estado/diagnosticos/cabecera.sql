-- Pruebas de 0604 (n1; Ángel, 6 dic): «Agregar pendiente» con un solo camino. Todo tipo de la lista
-- lleva su texto: curación, transfundir, material, Hb posquirúrgica y donadores se escriben como los
-- escritos de 0565; los que solo admiten uno abierto siguen así y otro texto no se funde en silencio;
-- lo de antes (sin texto) no cambia; el médico de base y las series lo piden igual.
-- Dos unidades: la vecina no ve ni toca nada. Sin hora fija.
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
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null,
                                            via public.via_ingreso default 'urgencias',
                                            detalle text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000604a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000604a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000604b1', '00000000-0000-0000-0000-0000000604a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000604b2', '00000000-0000-0000-0000-0000000604a2', 'Ortopedia B', 'ortopedia');
-- Dos camas censables en A (sin catálogo de camas: el parámetro manda).
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, case when id = '00000000-0000-0000-0000-0000000604b1' then 2 else 10 end, '{}'
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000604b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000604f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000604d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000604e1', '00000000-0000-0000-0000-0000000604a1',
   '00000000-0000-0000-0000-0000000604b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000604f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000604c1', '00000000-0000-0000-0000-0000000604a1', '00000000-0000-0000-0000-0000000604b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000604c3', '00000000-0000-0000-0000-0000000604a1', '00000000-0000-0000-0000-0000000604b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000604c9', '00000000-0000-0000-0000-0000000604a2', '00000000-0000-0000-0000-0000000604b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000604c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986040' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000604c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000604b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000604b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000604d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000604d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.pendiente_datos_pedido()', 'EXECUTE');
  assert exists (select from pg_trigger where tgname = 'datos_pedido' and tgrelid = 'public.pendientes'::regclass);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000604d9');
select app.declarar_personal('00000000-0000-0000-0000-0000000604c9');
select pg_temp.como('00000000-0000-0000-0000-0000000604d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000604c3');
select pg_temp.como('00000000-0000-0000-0000-0000000604d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000604c1');
