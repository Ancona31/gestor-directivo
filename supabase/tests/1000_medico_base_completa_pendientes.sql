-- Pruebas de 1000 (p17): el médico de base completa pendientes como el residente y el jefe (decisión
-- del jefe del servicio, 16 dic). La regla única (app.exigir_quien_completa) lo deja pasar; las reglas
-- que no dependen del rol siguen (lo que se cierra haciendo, «Cerrar la cirugía» sin «No aplica»).
-- Dos unidades: el médico de base de la vecina no ve ni toca nada de A, y en su piso completa lo suyo.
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
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
-- El residente agrega (fn_crear_pendiente); el médico de base pide a su nombre (fn_pedir_pendiente).
create or replace function pg_temp.pedir(e uuid, t public.tipo_pendiente, d text default null) returns uuid
language sql as $$ select (app.fn_crear_pendiente(e, t, d)).id $$;
create or replace function pg_temp.pedir_base(e uuid, t public.tipo_pendiente, d text default null) returns uuid
language sql as $$ select (app.fn_pedir_pendiente(e, t, d) ->> 'pendiente_id')::uuid $$;

-- ── Datos: dos unidades, cada una con un residente y un médico de base ─────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-000000100aa1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-000000100aa2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-000000100bb1', '00000000-0000-0000-0000-000000100aa1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-000000100bb2', '00000000-0000-0000-0000-000000100aa2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-000000100bb%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000100dd' || n)::uuid, true from unnest(array[1, 2, 3, 4]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000000100cc1', '00000000-0000-0000-0000-000000100aa1', '00000000-0000-0000-0000-000000100bb1', 'residente', 'Res Prueba A'),
  ('00000000-0000-0000-0000-000000100cc2', '00000000-0000-0000-0000-000000100aa1', '00000000-0000-0000-0000-000000100bb1', 'medico_base', 'Dra. Base Prueba A'),
  ('00000000-0000-0000-0000-000000100cc3', '00000000-0000-0000-0000-000000100aa2', '00000000-0000-0000-0000-000000100bb2', 'residente', 'Res Prueba B'),
  ('00000000-0000-0000-0000-000000100cc4', '00000000-0000-0000-0000-000000100aa2', '00000000-0000-0000-0000-000000100bb2', 'medico_base', 'Dr. Base Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-000000100cc%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9981000' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-000000100cc%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-000000100bb1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-000000100bb2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-000000100dd' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-000000100dd' || n)::uuid, null, null)).id
  from unnest(array[3, 4]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.puedo_completar()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.puedo_completar()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.exigir_quien_completa()', 'EXECUTE');
  -- Sin sesión, nadie completa.
  assert not app.puedo_completar();
end $$;

set local role authenticated;
-- Cada quien declara su nombre (la vecina también, para después).
select pg_temp.como('00000000-0000-0000-0000-000000100dd3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000000100cc3');
select pg_temp.como('00000000-0000-0000-0000-000000100dd4');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000000100cc4');
select pg_temp.como('00000000-0000-0000-0000-000000100dd2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000000100cc2');
select pg_temp.como('00000000-0000-0000-0000-000000100dd1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000000100cc1');

-- El residente de A ingresa (así lo del médico de base no es «la primera hora de su ingreso»).
do $$
declare e uuid;
begin
  e := pg_temp.guardar('e', pg_temp.ingresar('Uno', '1000000001'));
  perform pg_temp.guardar('simple', pg_temp.pedir(e, 'otro', 'Hablar con la familia'));
  perform pg_temp.guardar('nota', pg_temp.pedir(e, 'otro', 'Revisar la férula'));
  perform pg_temp.guardar('ecg', pg_temp.pedir(e, 'ecg'));
  perform pg_temp.guardar('lab', (app.fn_crear_pendiente(e, 'lab_especial', 'Procalcitonina', '{"escrito": true}',
                                                         gen_random_uuid())).id);
end $$;

-- ── 1. El médico de base de A completa como el residente ───────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000100dd2');
do $$
declare r jsonb; p public.pendientes;
begin
  assert app.puedo_completar();
  -- Hecho con un toque.
  r := app.fn_resolver_pendiente(pg_temp.k('simple'));
  assert r #>> '{pendiente,estado}' = 'resuelto', r::text;
  select * into p from public.pendientes where id = pg_temp.k('simple');
  assert p.cerrado_por = '00000000-0000-0000-0000-000000100cc2', 'queda a su nombre';
  -- Hecho con nota.
  r := app.fn_decidir_pendiente(pg_temp.k('nota'), 'hecho', 'Férula bien colocada');
  assert (select estado from public.pendientes where id = pg_temp.k('nota')) = 'resuelto', r::text;
  -- Primer tiempo de una solicitud («Ya la entregué sin imprimir»).
  assert (app.fn_pendiente_solicitar(pg_temp.k('ecg')) #>> '{solicitud,modo}') = 'sin_imprimir';
  -- Laboratorio especial con su resultado, y la nota agregada después.
  perform app.fn_capturar_bateria(pg_temp.k('e'), now(), gen_random_uuid(), '{"procalcitonina": 0.2}', p_con_hora => true,
                                   p_pendiente => pg_temp.k('lab'));
  r := app.fn_agregar_resultado_pendiente(pg_temp.k('lab'), 'Control en 48 h', null);
  assert r -> 'agregado' ->> 'texto' = 'Control en 48 h', r::text;
  -- La pantalla le ofrece «No aplica» como a quien completa (censo_filas lee la misma regla).
  assert (select (y ->> 'puede_no_aplica')::boolean
            from public.estancias z, jsonb_array_elements(app.censo_fila(z) -> 'pendientes') y
           where z.id = pg_temp.k('e') and y ->> 'tipo' = 'ecg');
end $$;

-- ── 2. Las reglas que no dependen del rol siguen ─────────────────────────────────────
do $$
declare v uuid;
begin
  -- «No aplica» exige motivo para él también.
  v := pg_temp.pedir_base(pg_temp.k('e'), 'otro', 'Pedir interconsulta a Cardiología');
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', v, 'no_aplica')) like '22023:%';
  -- Lo ya cerrado por otro se rechaza con quién (candado de doble trabajo, 0591).
  perform pg_temp.guardar('doble', v);
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000100dd1');
select app.fn_resolver_pendiente(pg_temp.k('doble')) is not null;
select pg_temp.como('00000000-0000-0000-0000-000000100dd2');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', pg_temp.k('doble'))) not like '42501:%';
end $$;

-- ── 3. La vecina (médico de base de B) no ve ni toca nada de A ─────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000100dd4');
do $$
declare b uuid; propio uuid;
begin
  assert app.puedo_completar(), 'en su servicio completa';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('e'));
  assert not exists (select from public.pendiente_resultados_agregados);
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', pg_temp.k('doble'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', pg_temp.k('ecg'), 'hecho', 'x'))
    like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_pendiente_solicitar(%L)', pg_temp.k('ecg'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', pg_temp.k('lab'), 'Ajeno'))
    like 'P0002:%';
  -- En su propio piso completa lo suyo (lo ingresa su residente, no él).
  perform pg_temp.como('00000000-0000-0000-0000-000000100dd3');
  b := pg_temp.ingresar('Vecino', '1000000099');
  propio := pg_temp.pedir(b, 'otro', 'Hablar con la familia');
  perform pg_temp.como('00000000-0000-0000-0000-000000100dd4');
  assert app.fn_resolver_pendiente(propio) #>> '{pendiente,estado}' = 'resuelto';
  assert (select cerrado_por from public.pendientes where id = propio) = '00000000-0000-0000-0000-000000100cc4';
end $$;
reset role;
do $$
begin
  -- En A nada cambió por la vecina: el ECG sigue en su segundo tiempo y nada se cerró a su nombre.
  assert (select estado from public.pendientes where id = (select id from k where nombre = 'ecg')) = 'abierto';
  assert not exists (select from public.pendientes
                      where servicio_id = '00000000-0000-0000-0000-000000100bb1'
                        and cerrado_por = '00000000-0000-0000-0000-000000100cc4');
  assert (select count(*) from public.pendiente_resultados_agregados
           where servicio_id = '00000000-0000-0000-0000-000000100bb1') = 1;
end $$;

rollback;
