-- Costuras de la integración de «Estados automáticos» (l1, 0420–0422) con «Pendientes con ciclo»
-- (i1, 0400–0401) y «Espera cama» (k1, 0410). Sin migración nueva: comprueba que las tres conviven.
--  a) El candado de alta (0421) cuenta un pendiente del protocolo en su segundo tiempo («recabar»,
--     con solicitud impresa o entregada) como protocolo pendiente; «se va sin operarse» lo cierra
--     como «ya no aplica» y «deshacer» lo reabre todavía en «recabar» (misma hoja, folio y desde).
--  c) El jefe tampoco cambia el estado a mano; sigue asignando (0401).
--  d) El médico de base no completa pendientes (0401) pero el candado le aplica igual: «Ya puede
--     irse» con el protocolo abierto se niega con el mismo error; puede elegir por qué se va sin
--     operarse (decisión clínica, como el egreso), y después sí «Ya puede irse».
--  b) Un paciente que espera cama (0410) con protocolo abierto sigue guardado «recién ingresado»
--     (la pantalla lo ve «Completar protocolo» a las 12 h) y el candado le aplica igual.
-- Dos unidades: la vecina no ve ni toca nada.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text,
                                            hace interval default interval '20 hours') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.abierto(estancia uuid, t public.tipo_pendiente) returns public.pendientes
language sql as $$
  select * from public.pendientes where estancia_id = estancia and tipo = t and estado = 'abierto'
$$;
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;
create or replace function pg_temp.protocolo_abierto(estancia uuid) returns bigint
language sql as $$
  select count(*) from public.pendientes
   where estancia_id = estancia and estado = 'abierto'
     and tipo = any (array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
                           'tomar_tsh']::public.tipo_pendiente[])
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A: jefe (e1, auth f1), residente (c1/d1), médico de base (c3/d3). Unidad B: residente (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000423a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000423a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000423b1', '00000000-0000-0000-0000-0000000423a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000423b2', '00000000-0000-0000-0000-0000000423a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 6, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000423b%';
insert into public.camas (unidad_id, servicio_id, identificador, orden)
select s.unidad_id, s.id, (100 + n)::text, n
  from public.servicios s, generate_series(1, 6) n where s.id::text like '00000000-0000-0000-0000-0000000423b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000423f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000423d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000423e1', '00000000-0000-0000-0000-0000000423a1',
   '00000000-0000-0000-0000-0000000423b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000423f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000423c1', '00000000-0000-0000-0000-0000000423a1', '00000000-0000-0000-0000-0000000423b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000423c3', '00000000-0000-0000-0000-0000000423a1', '00000000-0000-0000-0000-0000000423b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000423c9', '00000000-0000-0000-0000-0000000423a2', '00000000-0000-0000-0000-0000000423b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000423c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '99842301', null, null from public.personal p
 where p.id = '00000000-0000-0000-0000-0000000423c3';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000423b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000423b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000423d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000423d9', null, null)).id;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000423d9');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c9');
select pg_temp.como('00000000-0000-0000-0000-0000000423d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c3');
select pg_temp.como('00000000-0000-0000-0000-0000000423d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c1');

-- ── a) Candado con pendientes del protocolo en «recabar» ────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('a', pg_temp.ingresar('Recabar', '4230000001', '101'));
  rx public.pendientes;
  labs public.pendientes;
  h public.formatos_emitidos;
  r jsonb;
begin
  rx := pg_temp.abierto(e, 'rx_lesion');
  labs := pg_temp.abierto(e, 'labs_prequirurgicos');
  assert rx.id is not null and labs.id is not null, 'el ingreso abre el protocolo';
  -- Radiografía de la lesión: solicitud IMPRESA (hoja con folio) → «recabar».
  h := app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["huesos"], "proyecciones": ["AP"]}}',
                             rx.id, gen_random_uuid());
  assert (pg_temp.sol(rx.id)).modo = 'impresa' and (pg_temp.sol(rx.id)).folio = h.folio;
  -- Laboratorios: «Hecho» en el primer tiempo = se tomaron → el mismo pendiente en «recabar».
  r := app.fn_resolver_pendiente(labs.id);
  assert (pg_temp.sol(labs.id)).modo = 'sin_imprimir', r::text;
  assert (pg_temp.abierto(e, 'labs_prequirurgicos')).id = labs.id, 'el mismo pendiente sigue abierto';
  perform pg_temp.guardar('a_rx', rx.id);
  perform pg_temp.guardar('a_labs', labs.id);
  -- En «recabar» siguen siendo protocolo pendiente: «Ya puede irse» se niega.
  assert pg_temp.protocolo_abierto(e) > 0;
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'Papeleo')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', 'alta demorada con el protocolo en recabar';
  -- Manejo médico mientras tanto (en evolución sí se puede); «Ya puede irse» se niega igual.
  perform app.fn_cambiar_estado(e, 'en_evolucion', 'Manejo médico');
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'puede_irse')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', '«ya puede irse» con el protocolo en recabar';
  assert pg_temp.protocolo_abierto(e) > 0 and (pg_temp.sol(rx.id)).id is not null, 'nada cambió';
end $$;

-- La vecina no toca nada de A.
select pg_temp.como('00000000-0000-0000-0000-0000000423d9');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c9');
do $$ begin
  assert pg_temp.error_de(format($q$select app.fn_se_va_sin_operarse(%L, 'traslado')$q$, pg_temp.k('a')))
    like 'P0002:%';
  assert not exists (select from public.pendiente_solicitudes where estancia_id = pg_temp.k('a'));
  assert jsonb_array_length(app.solicitudes_de_pendientes()) = 0, 'B no ve solicitudes de A';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000423d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c1');

do $$
declare
  e uuid := pg_temp.k('a');
  rx_sol public.pendiente_solicitudes := pg_temp.sol(pg_temp.k('a_rx'));
  r jsonb;
  nuevo public.pendientes;
begin
  -- Se va sin operarse (manejo conservador): cierra TODO el protocolo, también lo que estaba en
  -- «recabar», como «ya no aplica» con su motivo.
  r := app.fn_se_va_sin_operarse(e, 'manejo_conservador');
  assert pg_temp.protocolo_abierto(e) = 0, r::text;
  assert (select estado = 'cancelado' and cierre_decision = 'no_aplica'
                 and cierre_nota = 'Se va sin operarse: Manejo conservador (no se opera)'
            from public.pendientes where id = pg_temp.k('a_rx'));
  assert (select estado = 'cancelado' and cierre_decision = 'no_aplica'
            from public.pendientes where id = pg_temp.k('a_labs'));
  -- La hoja impresa queda registrada (el papel ya salió): la solicitud no se deshace ni se borra.
  assert (pg_temp.sol(pg_temp.k('a_rx'))).id = rx_sol.id;
  assert not exists (select from jsonb_array_elements(app.solicitudes_de_pendientes()) x
                      where x ->> 'estancia_id' = e::text
                        and x ->> 'pendiente_id' in (select id::text from public.pendientes
                                                      where estancia_id = e and estado = 'abierto')),
    'ningún pendiente abierto con solicitud';
  -- Ahora sí: «Ya puede irse».
  perform app.fn_actualizacion_diaria(e, 'puede_irse');
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
  -- Deshacer: reabre el protocolo y la radiografía vuelve a «recabar» con la MISMA hoja, folio y
  -- desde (hereda la solicitud, 0401); los laboratorios, también en «recabar».
  r := app.fn_deshacer_sin_operarse(e);
  assert (r ->> 'reabiertos')::integer = pg_temp.protocolo_abierto(e) and pg_temp.protocolo_abierto(e) > 0, r::text;
  nuevo := pg_temp.abierto(e, 'rx_lesion');
  assert nuevo.anterior_id = pg_temp.k('a_rx') and nuevo.origen = 'cadena', to_jsonb(nuevo)::text;
  assert (pg_temp.sol(nuevo.id)).modo = 'impresa' and (pg_temp.sol(nuevo.id)).folio = rx_sol.folio
     and (pg_temp.sol(nuevo.id)).desde = rx_sol.desde
     and (pg_temp.sol(nuevo.id)).formato_emitido_id = rx_sol.formato_emitido_id, 'sigue en recabar';
  assert (pg_temp.sol((pg_temp.abierto(e, 'labs_prequirurgicos')).id)).modo = 'sin_imprimir';
end $$;

-- ── c) El jefe: tampoco hay cambio a mano; sigue asignando ──────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000423f1');
do $$
declare
  e uuid := pg_temp.guardar('c', pg_temp.ingresar('Del jefe', '4230000003', '103'));
  p uuid := (pg_temp.abierto(e, 'ecg')).id;
begin
  assert app.es_jefe();
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_alta')$q$, e)) like 'P0001:%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'prealta')$q$, e)) like 'P0001:%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_programar')$q$, e)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'Papeleo')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', 'el candado también para el jefe';
  perform app.fn_cambiar_estado(e, 'en_evolucion', 'Manejo médico');
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'puede_irse')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', '«ya puede irse» del jefe';
  perform app.fn_asignar_pendiente(p, '00000000-0000-0000-0000-0000000423c1');
  assert (select origen from public.pendiente_asignaciones where pendiente_id = p and retirada_en is null) = 'jefe';
end $$;

-- ── d) Médico de base: no completa, el candado le aplica igual ──────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000423d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c3');
do $$
declare
  e uuid := pg_temp.k('c');
  p uuid := (pg_temp.abierto(pg_temp.k('c'), 'rx_torax')).id;
begin
  -- No completa pendientes (0401).
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', p)) like '42501:%médicos de base%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', p, 'no_aplica', 'x')) like '42501:%';
  -- «Ya puede irse» con el protocolo abierto: el mismo candado, el mismo error.
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'puede_irse')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', 'candado para el médico de base';
  -- Ni cambio de estado a mano.
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_alta')$q$, e)) like 'P0001:%';
  -- Decide por qué se va sin operarse (decisión clínica, como el egreso): cierra con su nombre.
  perform app.fn_se_va_sin_operarse(e, 'alta_voluntaria');
  assert pg_temp.protocolo_abierto(e) = 0;
  assert (select cerrado_por from public.pendientes where id = p) = '00000000-0000-0000-0000-0000000423c3';
  perform app.fn_actualizacion_diaria(e, 'puede_irse');
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
end $$;

-- ── b) Espera cama con el protocolo abierto ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000423d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000423c1');
do $$
declare
  e uuid := pg_temp.guardar('b', pg_temp.ingresar('Espera', '4230000002', null, interval '14 hours'));
  f jsonb;
begin
  perform app.fn_espera_cama(e, 'Camilla 4', now() - interval '14 hours', false, 'urgencias');
  select app.censo_fila(x) into f from public.estancias x where x.id = e;
  -- Guardado «recién ingresado» con 14 h: la pantalla (estadoVisible) lo dice «Completar protocolo».
  assert f ->> 'estado' = 'recien_ingresado' and f #>> '{espera_cama,lugar}' = 'urgencias'
     and f #>> '{espera_cama,detalle}' = 'Camilla 4'
     and (f ->> 'ingreso_en')::timestamptz <= now() - interval '12 hours', f::text;
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'Sin cama')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%';
  assert (pg_temp.e(e)).estado = 'recien_ingresado';
end $$;

rollback;
