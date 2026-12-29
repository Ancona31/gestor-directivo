-- Pruebas de 0071: lecturas del embudo de ingreso (datos_para_ingreso, buscar_diagnosticos_ingreso,
-- paciente_por_nss, lado_de_texto). Solo leen; solo del propio servicio; sin sesión, nada.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000060a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000060a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000060b1', '00000000-0000-0000-0000-0000000060a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000060b2', '00000000-0000-0000-0000-0000000060a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000060b1', '00000000-0000-0000-0000-0000000060a1', 20),
  ('00000000-0000-0000-0000-0000000060b2', '00000000-0000-0000-0000-0000000060a2', 20);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000060b1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000060f1', false),
  ('00000000-0000-0000-0000-0000000060d1', true), ('00000000-0000-0000-0000-0000000060d2', true),
  ('00000000-0000-0000-0000-0000000060d3', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000060c1', '00000000-0000-0000-0000-0000000060a1',
   '00000000-0000-0000-0000-0000000060b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000060f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000060c3', '00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000060c4', '00000000-0000-0000-0000-0000000060a2', '00000000-0000-0000-0000-0000000060b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000060c3', '00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000060c4', '00000000-0000-0000-0000-0000000060a2', '00000000-0000-0000-0000-0000000060b2', null, 'R2');
-- M1, M2, M3 en el rol; M4 inactivo; M2 de vacaciones hoy (el rol lo salta).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo)
  select ('00000000-0000-0000-0000-0000000061' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1', 'medico_base', 'Dr. Prueba M' || n, n < 4
    from generate_series(1, 4) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
  select ('00000000-0000-0000-0000-0000000061' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1', '9900060' || n, case when n < 4 then n end
    from generate_series(1, 4) n;
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
values ('00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1',
        '00000000-0000-0000-0000-000000006102', 'vacaciones', app.fecha_merida(now()) - 1, app.fecha_merida(now()) + 3);
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000060b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000060b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000060b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000060d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000060d2', null, null)).id;
-- 0252: capturar exige persona declarada: el dispositivo de B eligió a su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000060cb', '00000000-0000-0000-0000-0000000060a2', '00000000-0000-0000-0000-0000000060b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000060cb', '00000000-0000-0000-0000-0000000060a2', '00000000-0000-0000-0000-0000000060b2', null, 'R2');
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000060cb' where id = '00000000-0000-0000-0000-0000000060d2';
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000060d3', null, null)).id;
-- 0251: app.fn_egresar ya no existe; se egresa por app.fn_egresar_censo (la de la app) y se
-- devuelve la fila, como hacía la vieja.
create or replace function pg_temp.egresar(estancia uuid, tipo public.tipo_egreso) returns public.estancias
language plpgsql as $egr$
declare r public.estancias;
begin
  perform app.fn_egresar_censo(estancia, tipo,
    case when tipo <> 'defuncion' then 'propios_medios'::public.medio_egreso end,
    p_pendientes => 'no_aplican');  -- 0593: ningún egreso deja pendientes sin decidir
  select * into r from public.estancias where id = estancia;
  return r;
end $egr$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- Lado leído del procedimiento
do $$
begin
  assert app.lado_de_texto('RAFI de tobillo derecho') = 'derecho';
  assert app.lado_de_texto('Hemiartroplastia de cadera IZQUIERDA') = 'izquierdo';
  assert app.lado_de_texto('Artroscopia bilateral de rodilla') = 'bilateral';
  assert app.lado_de_texto('Clavo centromedular de fémur') is null;
  assert app.lado_de_texto('Retiro de material derecho e izquierdo') is null, 'ambos: no se adivina';
  assert app.lado_de_texto(null) is null;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000060d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000060c3');

-- Pacientes del servicio A: uno internado en la 301-A, uno egresado (con su médico) y uno de 302-B
-- egresado hace tiempo (su cama queda libre conocida).
do $$
declare v jsonb;
begin
  v := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 60',
    p_via_ingreso => 'urgencias', p_nss => '6000000001', p_agregado => '1M1970OR',
    p_diagnostico_texto => 'Fractura', p_cama => '301-A');
  insert into k values ('internado', (v ->> 'estancia_id')::uuid);
  v := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 61',
    p_via_ingreso => 'urgencias', p_nss => '6000000002', p_agregado => '2F1960OR',
    p_diagnostico_texto => 'Fractura', p_cama => '302-B', p_comorbilidades => array['hipertension'],
    p_anticoagulante => true, p_anticoagulante_detalle => 'Enoxaparina');
  insert into k values ('egresado', (v ->> 'estancia_id')::uuid);
  insert into k values ('medico_egresado', (v ->> 'medico_tratante_id')::uuid);
  perform pg_temp.egresar(pg_temp.k('egresado'), 'alta');
end $$;
reset role;
-- La cirugía realizada del egresado (sin internamiento nuevo) y una vieja que ya no se ofrece.
insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_cie10,
  procedimiento_realizado_texto, cerrada_en, cerrada_por, cirujano_id, entrada_quirofano, salida_quirofano, sangrado_ml)
select '00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1', e.paciente_id, 'externa',
       'realizada', 'S72.0', 'Hemiartroplastia de cadera izquierda', now() - interval '1 hour',
       '00000000-0000-0000-0000-000000006103', '00000000-0000-0000-0000-000000006103', now() - interval '3 hours', now() - interval '1 hour', 420
  from public.estancias e where e.id = pg_temp.k('egresado');
insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_cie10,
  procedimiento_realizado_texto, cerrada_en, cerrada_por, cirujano_id, entrada_quirofano, salida_quirofano, sangrado_ml)
select '00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060b1', e.paciente_id, 'externa',
       'realizada', 'S52.5', 'RAFI de radio derecho', now() - interval '3 days', '00000000-0000-0000-0000-000000006101', '00000000-0000-0000-0000-000000006101',
       now() - interval '3 days 2 hours', now() - interval '3 days', 30
  from public.estancias e where e.id = pg_temp.k('egresado');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000060d1');

-- ── datos_para_ingreso ─────────────────────────────────────────────────────────
do $$
declare
  d jsonb := app.datos_para_ingreso();
  cx jsonb;
  quien uuid;
begin
  assert (d -> 'yo' ->> 'id')::uuid = '00000000-0000-0000-0000-0000000060c3', 'yo: el residente declarado';
  assert jsonb_array_length(d -> 'medicos') = 3, 'solo médicos de base activos';
  assert not exists (select from jsonb_array_elements(d -> 'medicos') m where m ->> 'nombre' = 'Dr. Prueba M4');
  assert exists (select from jsonb_array_elements(d -> 'medicos') m
                  where m ->> 'nombre' = 'Dr. Prueba M2' and (m ->> 'ausente')::boolean);
  -- 'Quién sigue' coincide con el que realmente asignaría el rol (sin moverlo).
  quien := (d -> 'siguiente_rol' ->> 'id')::uuid;
  assert quien is not null and quien <> '00000000-0000-0000-0000-000000006102', 'el ausente no sigue';
  assert (d -> 'camas_libres') = '["302-B"]'::jsonb, format('camas libres: %s', d -> 'camas_libres');
  assert (d -> 'camas_ocupadas') = '["301-A"]'::jsonb;
  assert jsonb_array_length(d -> 'cirugias') = 1, 'solo la reciente sin internamiento';
  cx := d -> 'cirugias' -> 0;
  assert cx -> 'paciente' ->> 'nombre' = 'Paciente Prueba 61';
  assert cx -> 'paciente' ->> 'nss' = '6000000002' and cx -> 'paciente' ->> 'agregado' = '2F1960OR';
  assert cx ->> 'lado' = 'izquierdo' and (cx ->> 'mayor')::boolean and (cx ->> 'sangrado_ml')::int = 420;
  assert (cx -> 'diagnostico' ->> 'admite_lado')::boolean;
  assert cx -> 'cirujano' ->> 'nombre' = 'Dr. Prueba M3';
  assert cx -> 'antecedentes' -> 'comorbilidades' = '["hipertension"]'::jsonb
     and (cx -> 'antecedentes' ->> 'anticoagulante')::boolean, 'antecedentes de su última estancia';
  assert jsonb_array_length(d -> 'diagnosticos_frecuentes') = 7;
  assert (d -> 'diagnosticos_frecuentes' -> 0 ->> 'cie10') = 'S72.0';
  assert (select bool_and((f ->> 'admite_lado')::boolean) from jsonb_array_elements(d -> 'diagnosticos_frecuentes') f);
  assert (d -> 'config' ->> 'tsh_critica')::numeric = 10;
end $$;

-- Se usó una vez el rol: "quién sigue" avanza igual que la asignación real.
do $$
declare
  antes uuid := (app.datos_para_ingreso() -> 'siguiente_rol' ->> 'id')::uuid;
  v jsonb;
begin
  v := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 62',
    p_via_ingreso => 'urgencias', p_nss => '6000000003', p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura');
  assert (v ->> 'medico_tratante_id')::uuid = antes, 'el anunciado es el que asignó el rol';
  assert (app.datos_para_ingreso() -> 'siguiente_rol' ->> 'id')::uuid <> antes, 'y el rol avanzó';
end $$;

-- ── buscar_diagnosticos_ingreso ────────────────────────────────────────────────
do $$
begin
  assert exists (select from app.buscar_diagnosticos_ingreso('cadera') b where b.cie10 = 'S72.0' and b.admite_lado and b.mayor);
  assert exists (select from app.buscar_diagnosticos_ingreso('S82.6') b where b.cie10 = 'S82.6' and b.admite_lado and not b.mayor);
  assert not exists (select from app.buscar_diagnosticos_ingreso(''));
end $$;

-- ── paciente_por_nss ───────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := app.paciente_por_nss('6000000001');
  assert r -> 'activo' ->> 'nombre' = 'Paciente Prueba 60' and r -> 'activo' ->> 'cama' = '301-A';
  assert r -> 'pacientes' = '[]'::jsonb, 'el internado no se ofrece para reingresar';
  r := app.paciente_por_nss(app.nss_completo('6000000002'), '2F1960OR');
  assert r -> 'activo' = 'null'::jsonb;
  assert jsonb_array_length(r -> 'pacientes') = 1;
  assert r -> 'pacientes' -> 0 ->> 'nombre' = 'Paciente Prueba 61' and (r -> 'pacientes' -> 0 ->> 'dias')::int = 0
     and r -> 'pacientes' -> 0 ->> 'agregado' = '2F1960OR' and r -> 'pacientes' -> 0 ->> 'egreso_en' is not null;
  assert not (r -> 'pacientes' -> 0) ? 'medico', 'ya no se dice su médico anterior (0440)';
  r := app.paciente_por_nss('6000000002', '1M1990OR');
  assert r -> 'pacientes' = '[]'::jsonb, 'otro agregado: otra persona';
  r := app.paciente_por_nss('60000000');
  assert r -> 'activo' = 'null'::jsonb and r -> 'pacientes' = '[]'::jsonb, 'NSS incompleto';
end $$;

-- ── Otro servicio no ve nada del A ─────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000060d2');
select pg_temp.entrar_alguien_al_piso();
do $$
declare d jsonb := app.datos_para_ingreso(); r jsonb;
begin
  assert jsonb_array_length(d -> 'medicos') = 0 and jsonb_array_length(d -> 'cirugias') = 0;
  assert d -> 'siguiente_rol' = 'null'::jsonb and jsonb_array_length(d -> 'camas_libres') = 0;
  r := app.paciente_por_nss('6000000002');
  assert r -> 'pacientes' = '[]'::jsonb, 'el egreso del A no se ve desde el B';
  -- El internado del A existe en la unidad A, no en la B: tampoco aparece.
  r := app.paciente_por_nss('6000000001');
  assert r -> 'activo' = 'null'::jsonb;
end $$;

-- ── Quirófano, sin sesión y anónimo: nada ──────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000060d3');
select pg_temp.debe_fallar('select app.datos_para_ingreso()', 'quirófano no captura');
select pg_temp.debe_fallar($q$select app.paciente_por_nss('6000000001')$q$, 'quirófano no busca por NSS');
select pg_temp.como(null);
select pg_temp.debe_fallar('select app.datos_para_ingreso()', 'sin sesión');
select pg_temp.debe_fallar($q$select * from app.buscar_diagnosticos_ingreso('cadera')$q$, 'sin sesión');
reset role;
set local role anon;
select pg_temp.debe_fallar('select app.datos_para_ingreso()', 'anónimo');
select pg_temp.debe_fallar($q$select app.paciente_por_nss('6000000001')$q$, 'anónimo');

rollback;
