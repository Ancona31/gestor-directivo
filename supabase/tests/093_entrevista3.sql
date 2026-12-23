-- Pruebas de 0092–0095 (entrevista 3, docs/decisiones/2026-11-30-entrevista-3.md):
--  · lateralidad "No aplica";
--  · "Anular ingreso": la fila dice si quien mira puede anular (quien ingresó o el jefe), y la base
--    lo exige; en la computadora compartida del piso cuenta la persona, no el dispositivo;
--  · cirugía mayor marcada por el médico (manda sobre la regla y dispara la Hb de control);
--  · unidades de destino: lista del jefe, destino del envío a tercer nivel y del traslado;
--  · entrega de guardia registrada (de guardia a guardia desde 0185), solo por función, sin delete;
--  · el censo no muestra incapacidades.
begin;
-- El cierre se acepta desde las 05:00 del día del relevo (0330). Para cerrar a cualquier hora en
-- esta prueba, la ventana abre «desde siempre» solo dentro de esta transacción (se deshace con el
-- rollback); el horario se prueba en 330_entrega_clinica.sql.
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select '-infinity'::timestamptz
$$;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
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
create or replace function pg_temp.fila(n text) returns jsonb
language sql as $$ select app.censo_fila(e) from public.estancias e where e.id = pg_temp.k(n) $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
            p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1970OR',
            p_diagnostico_texto => 'Fractura', p_cama => cama) ->> 'estancia_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000093a1', 'Hospital de prueba 93A'),
  ('00000000-0000-0000-0000-0000000093a2', 'Hospital de prueba 93B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000093b1', '00000000-0000-0000-0000-0000000093a1', 'Ortopedia 93A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000093b2', '00000000-0000-0000-0000-0000000093a2', 'Ortopedia 93B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000093b1', '00000000-0000-0000-0000-0000000093a1', 20),
  ('00000000-0000-0000-0000-0000000093b2', '00000000-0000-0000-0000-0000000093a2', 20);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000093b1');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000093f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000093d' || n)::uuid, true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000093c1', '00000000-0000-0000-0000-0000000093a1',
   '00000000-0000-0000-0000-0000000093b1', 'jefe', 'Jefe Prueba 93', '00000000-0000-0000-0000-0000000093f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000093c2', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'residente', 'Residente Prueba 93 Uno'),
  ('00000000-0000-0000-0000-0000000093c3', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'residente', 'Residente Prueba 93 Dos'),
  ('00000000-0000-0000-0000-0000000093c4', '00000000-0000-0000-0000-0000000093a2', '00000000-0000-0000-0000-0000000093b2', 'residente', 'Residente Prueba 93 Otro'),
  ('00000000-0000-0000-0000-0000000093c5', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'residente', 'Residente Prueba 93 Cinco'),
  ('00000000-0000-0000-0000-0000000093c6', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'residente', 'Residente Prueba 93 Seis');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000093c2', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000093c3', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', null, 'R3');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000093c4', '00000000-0000-0000-0000-0000000093a2', '00000000-0000-0000-0000-0000000093b2', null, 'R1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000093c5', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000093c6', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', null, 'R1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000093e1', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'medico_base', 'Dr. Prueba 93');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000093e1', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', '99009301', null, 1);
insert into privado.pines (personal_id, hash, actualizado_en) values
  ('00000000-0000-0000-0000-0000000093c5', crypt('1234', gen_salt('bf', 4)), now()),
  ('00000000-0000-0000-0000-0000000093c6', crypt('5678', gen_salt('bf', 4)), now());
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000093b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000093b2', 'personal') as b,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000093b1') as piso;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000093d' || n)::uuid, null, null)).id
  from generate_series(1, 2) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000093d3', null, null)).id;
select (app.canjear_enlace((select piso from tok), '00000000-0000-0000-0000-0000000093d4', 'Piso', null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- Hora de corte de la entrega en 19:00 (= todo el relevo, 0219): estas pruebas no dependen de la
-- hora del día. El corte de las 09:00 se prueba en 219_entrega_unica_corte.sql.
update public.configuracion_servicio
   set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                 else banderas || '{"censo": {}}'::jsonb end,
                            '{censo,entrega_hora_corte}', '"19:00"');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000093d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000093c3');
select pg_temp.como('00000000-0000-0000-0000-0000000093d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000093c4');
select pg_temp.como('00000000-0000-0000-0000-0000000093d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000093c2');

-- ── 1. Lateralidad: No aplica ─────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  assert 'no_aplica' = any (enum_range(null::public.lado_diagnostico)::text[]);
  assert enum_range(null::public.lado_diagnostico)::text[] = array['derecho', 'izquierdo', 'bilateral', 'no_aplica'];
  -- El CIE admite lado: sin lado se rechaza; "No aplica" vale.
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Lado 93', p_via_ingreso => 'urgencias', p_nss => '9300000999',
    p_agregado => '1M1970OR', p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura de prueba')$q$) like '22023:%';
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Lado 93',
    p_via_ingreso => 'urgencias', p_nss => '9300000999', p_agregado => '1M1970OR', p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura de prueba',
    p_lado => 'no_aplica', p_cama => '939');
  perform pg_temp.guardar('lado', (r ->> 'estancia_id')::uuid);
  assert pg_temp.fila('lado') -> 'diagnostico' ->> 'lado' = 'no_aplica';
end $$;

-- ── 2. Anular ingreso: quien ingresó o el jefe ────────────────────────────────
do $$
begin
  perform pg_temp.guardar('e', pg_temp.ingresar('Paciente Prueba 93', '9300000901', '931'));
  assert (pg_temp.fila('e') -> 'ingreso' ->> 'puede_anular')::boolean, 'quien ingresó puede anular';
  assert pg_temp.fila('e') -> 'ingreso' ->> 'anulable_hasta' is not null;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093d2');
do $$
begin
  assert not (pg_temp.fila('e') -> 'ingreso' ->> 'puede_anular')::boolean, 'otra persona no ve el botón';
  assert pg_temp.error_de(format('select app.fn_anular_ingreso(%L)', pg_temp.k('e'))) like '42501:%',
    'y la base no la deja';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093f1');
do $$
begin
  assert (pg_temp.fila('e') -> 'ingreso' ->> 'puede_anular')::boolean, 'el jefe sí';
end $$;
-- Computadora compartida del piso: Cinco ingresa; Seis, en el mismo dispositivo, no puede anular.
select pg_temp.como('00000000-0000-0000-0000-0000000093d4');
do $$
begin
  assert (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000093c5', null, '1234')).resultado = 'ok';
  perform pg_temp.guardar('piso', pg_temp.ingresar('Paciente Piso 93', '9300000902', '932'));
  assert (pg_temp.fila('piso') -> 'ingreso' ->> 'puede_anular')::boolean;
  perform app.fn_bloquear_ahora();
  assert (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000093c6', null, '5678')).resultado = 'ok';
  assert not (pg_temp.fila('piso') -> 'ingreso' ->> 'puede_anular')::boolean,
    'mismo dispositivo, otra persona: no';
  assert pg_temp.error_de(format('select app.fn_anular_ingreso(%L)', pg_temp.k('piso'))) like '42501:%';
  perform app.fn_bloquear_ahora();
  assert (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000093c5', null, '1234')).resultado = 'ok';
  assert (app.fn_anular_ingreso(pg_temp.k('piso')) ->> 'anulada')::boolean, 'quien ingresó sí anula';
  perform app.fn_bloquear_ahora();
end $$;

-- ── 3. Cirugía mayor marcada por el médico ────────────────────────────────────
reset role;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             procedimiento_planeado_id, entrada_quirofano, salida_quirofano, sangrado_ml)
select '00000000-0000-0000-0000-0000000093aa', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'urgencia',
       'realizada', (select id from public.cat_procedimientos
                      where servicio_id = e.servicio_id and nombre = 'RAFI de clavícula'),
       now() - interval '3 hours', now() - interval '1 hour', 50
  from public.estancias e where e.id = pg_temp.k('e');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             procedimiento_planeado_texto)
select '00000000-0000-0000-0000-0000000093ab', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada',
       'RAFI'
  from public.estancias e where e.id = pg_temp.k('lado');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000093d1');
do $$
declare c public.cirugias; r jsonb;
begin
  assert not (pg_temp.fila('e') -> 'cirugia' ->> 'mayor')::boolean, 'clavícula, sangrado 50: no es mayor por regla';
  assert pg_temp.error_de($q$select app.fn_marcar_cirugia_mayor('00000000-0000-0000-0000-0000000093aa', null)$q$)
    like '22023:%';
  assert pg_temp.error_de($q$select app.fn_marcar_cirugia_mayor('00000000-0000-0000-0000-0000000093ab', true)$q$)
    like 'P0001:%realizada%', 'solo realizada';
  c := app.fn_marcar_cirugia_mayor('00000000-0000-0000-0000-0000000093aa', true);
  assert c.mayor_medico and c.mayor_marcada_por = '00000000-0000-0000-0000-0000000093c2' and c.mayor_marcada_en is not null;
  assert (pg_temp.fila('e') -> 'cirugia' ->> 'mayor')::boolean, 'la marca manda';
  r := app.fn_salida_operado(pg_temp.k('e'), 'alta');
  assert (r ->> 'cirugia_mayor')::boolean and (r ->> 'sugerir_hb')::boolean, 'dispara la Hb de control';
  c := app.fn_marcar_cirugia_mayor('00000000-0000-0000-0000-0000000093aa', false);
  assert not (pg_temp.fila('e') -> 'cirugia' ->> 'mayor')::boolean, 'No también manda';
  assert pg_temp.error_de($q$update public.cirugias set mayor_medico = true$q$) like '42501:%', 'sin update directo';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093d3');
do $$
begin
  assert pg_temp.error_de($q$select app.fn_marcar_cirugia_mayor('00000000-0000-0000-0000-0000000093aa', true)$q$)
    like 'P0002:%', 'otro servicio no la ve';
end $$;

-- ── 4. Unidades de destino ────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000093d1');
do $$
begin
  assert app.config_censo('00000000-0000-0000-0000-0000000093b1') -> 'unidades_destino' = '[]'::jsonb, 'vacía de fábrica';
  assert pg_temp.error_de($q$select app.fn_configurar_unidades_destino(array['UMAE Prueba'])$q$) like '42501:%',
    'solo el jefe';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093f1');
do $$
declare l jsonb;
begin
  l := app.fn_configurar_unidades_destino(array['  UMAE   Prueba Uno ', 'Hospital Prueba Dos', 'umae prueba uno', '', null]);
  assert l = '["UMAE Prueba Uno", "Hospital Prueba Dos"]'::jsonb, l::text;
  assert app.config_censo('00000000-0000-0000-0000-0000000093b1') -> 'unidades_destino' = l;
  assert app.fn_configurar_unidades_destino(array['UMAE Prueba Uno', 'Hospital Prueba Dos']) = l, 'repetir no cambia';
  assert pg_temp.error_de($q$select app.fn_configurar_unidades_destino(
    array(select 'Unidad ' || n from generate_series(1, 41) n))$q$) like '22023:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093d1');
do $$
declare e public.estancias; r jsonb;
begin
  -- Envío a tercer nivel con unidad que lo recibe; cancelarlo la quita.
  e := app.fn_envio_tercer_nivel(pg_temp.k('lado'), true, now() + interval '1 day', 'F-93', 'UMAE Prueba Uno');
  assert e.envio_tercer_nivel_destino = 'UMAE Prueba Uno';
  assert pg_temp.fila('lado') -> 'envio_tercer_nivel' ->> 'destino' = 'UMAE Prueba Uno';
  assert (select datos ->> 'destino' from public.pendientes
           where estancia_id = pg_temp.k('lado') and tipo = 'envio_tercer_nivel' and estado = 'abierto') = 'UMAE Prueba Uno';
  e := app.fn_envio_tercer_nivel(pg_temp.k('lado'), true, p_folio => 'F-93B');
  assert e.envio_tercer_nivel_destino = 'UMAE Prueba Uno', 'sin destino nuevo conserva el anterior';
  e := app.fn_envio_tercer_nivel(pg_temp.k('lado'), false);
  assert e.envio_tercer_nivel_destino is null;
  -- Traslado: destino libre ("Otra") o de la lista; solo en traslado.
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_destino => 'X')$q$,
    pg_temp.k('lado'))) like '22023:%traslado%';
  r := app.fn_egresar_censo(pg_temp.k('lado'), 'traslado', 'ambulancia', 'disponible', p_pendientes => 'no_aplican',
                            p_destino => ' Hospital  Otro 93 ');
  assert (r ->> 'egresado')::boolean and r ->> 'destino' = 'Hospital Otro 93', r::text;
  assert (select egreso_destino from public.estancias where id = pg_temp.k('lado')) = 'Hospital Otro 93';
  -- Deshacer el egreso borra el destino.
  perform app.fn_deshacer_egreso(pg_temp.k('lado'));
  assert (select egreso_destino from public.estancias where id = pg_temp.k('lado')) is null;
  -- Sin destino también egresa (no bloquea).
  r := app.fn_egresar_censo(pg_temp.k('lado'), 'traslado', 'propios_medios', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean and r ->> 'destino' is null;
  assert pg_temp.error_de(format($q$update public.estancias set egreso_destino = 'Y' where id = %L$q$,
    pg_temp.k('lado'))) like '42501:%', 'sin escritura directa';
end $$;

-- ── 5. Entrega de guardia ─────────────────────────────────────────────────────
-- Desde 0185 es de guardia a guardia y la cierra un residente (detalle en 185_entrega_por_guardia).
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(null)') like '22023:%';
  -- Sin guardias configuradas no se inventan equipos.
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like 'P0001:%guardias%',
    'sin guardias no se cierra';
end $$;
reset role;
insert into public.guardias (id, unidad_id, servicio_id, nombre) values
  ('00000000-0000-0000-0000-000000009391', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'A'),
  ('00000000-0000-0000-0000-000000009392', '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', 'B');
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden) values
  ('00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1', app.dia_de_guardia(now()) - 10,
   array['00000000-0000-0000-0000-000000009391', '00000000-0000-0000-0000-000000009392']::uuid[]);
-- Desde 0187 solo la cierra la guardia que entrega: el residente es de ella.
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000093a1', '00000000-0000-0000-0000-0000000093b1',
       '00000000-0000-0000-0000-0000000093c2', r.entrega, app.dia_de_guardia(now()) - 30
  from app.relevo_para('00000000-0000-0000-0000-0000000093b1', null, now()) r;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000093d1');
do $$
declare r jsonb; e public.entregas_guardia; clave uuid := gen_random_uuid();
  -- El periodo de la guardia que se entrega, leído antes de entregarla (ya entregada, de 05:00 a
  -- 07:00 el periodo es el del relevo siguiente: 0592).
  v_desde timestamptz := (select desde from app.periodo_de_la_entrega());
begin
  r := app.fn_entregar_guardia(clave, 7, '{"ingresos": 2, "altas": 5}');
  select * into e from public.entregas_guardia where id = (r ->> 'id')::uuid;
  assert e.entrega_por = '00000000-0000-0000-0000-0000000093c2' and e.recibe_id is null
     and e.pacientes = 7 and e.secciones ->> 'altas' = '5'
     -- 0331: el inicio de la guardia que entrega (07:00 del día anterior al corte).
     and e.guardia_desde = v_desde
     and e.entrega_sesion = '00000000-0000-0000-0000-0000000093d1'
     and e.guardia_entrega_id is not null and e.guardia_recibe_id is not null;
  assert (app.fn_entregar_guardia(clave) ->> 'id')::uuid = e.id, 'misma clave: la misma entrega';
  assert (select count(*) from public.entregas_guardia) = 1, 'la ve el personal del servicio';
  assert pg_temp.error_de($q$insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia,
    guardia_desde, recibe_id, pacientes) values ('00000000-0000-0000-0000-0000000093a1',
    '00000000-0000-0000-0000-0000000093b1', gen_random_uuid(), now(), '00000000-0000-0000-0000-0000000093c3', 0)$q$)
    like '42501:%', 'sin insert directo';
  assert pg_temp.error_de('update public.entregas_guardia set pacientes = 0') like '42501:%', 'sin update';
  assert pg_temp.error_de('delete from public.entregas_guardia') like '42501:%', 'sin delete';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093f1');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%residentes%',
    'el jefe no entrega guardia';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000093d3');
do $$
begin
  assert (select count(*) from public.entregas_guardia) = 0, 'otro servicio no ve las entregas';
end $$;
reset role;
do $$
begin
  assert exists (select from pg_trigger where tgrelid = 'public.entregas_guardia'::regclass and tgname = 'auditar');
  assert exists (select from pg_trigger where tgrelid = 'public.entregas_guardia'::regclass and tgname = 'inmutable');
end $$;

-- ── 6. Sin incapacidades en el censo ──────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000093d1');
do $$
begin
  assert app.censo_del_dia()::text not ilike '%incapacidad%', 'censo del día sin incapacidades';
  assert app.hoy_en_el_piso()::text not ilike '%incapacidad%', 'Hoy en el piso sin incapacidades';
  assert app.entrega_de_guardia()::text not ilike '%incapacidad%', 'entrega sin incapacidades';
end $$;

rollback;
