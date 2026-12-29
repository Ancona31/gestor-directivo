-- Pruebas de 0422: estados automáticos.
--  · app.estado_vigente: listo para alta pasa solo a alta demorada al cumplir el umbral (de fábrica
--    1 día = 24 h; 23 h 59 → listo, 24 h 01 → alta demorada); la prealta vencida cuenta desde que
--    venció; el umbral es del servicio (alerta_listo_alta_dias). Instante inyectado.
--  · Días-cama perdidos (censo y Hoy en el piso) cuentan la alta demorada automática.
--  · «Empeoró» regresa a en evolución a quien ya podía irse; deshacer la actualización lo devuelve.
--  · fn_cambiar_estado ya no fija listo para alta ni prealta (solo deshacer en 10 min).
--  · Dos unidades: la vecina no ve ni toca nada.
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
-- Urgencias de 30 años sin comorbilidades: protocolo con laboratorios, ECG y radiografías.
create or replace function pg_temp.ingresar(nombre text, nss text, cama text,
                                            hace interval default interval '2 hours') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1996OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.tipos() returns public.tipo_pendiente[]
language sql as $$
  select array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
               'tomar_tsh']::public.tipo_pendiente[]
$$;
create or replace function pg_temp.protocolo_abierto(estancia uuid) returns bigint
language sql as $$
  select count(*) from public.pendientes
   where estancia_id = estancia and estado = 'abierto' and tipo = any (pg_temp.tipos())
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Datos: dos unidades, cada una con su servicio, camas y un residente ─────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000422a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000422a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000422b1', '00000000-0000-0000-0000-0000000422a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000422b2', '00000000-0000-0000-0000-0000000422a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000422b1', '00000000-0000-0000-0000-0000000422a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000422b2', '00000000-0000-0000-0000-0000000422a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000422a1', '00000000-0000-0000-0000-0000000422b1', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000422a2', '00000000-0000-0000-0000-0000000422b2', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000422d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-0000000422a1', '00000000-0000-0000-0000-0000000422b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000422c2', '00000000-0000-0000-0000-0000000422a2', '00000000-0000-0000-0000-0000000422b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-0000000422a1', '00000000-0000-0000-0000-0000000422b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000422c2', '00000000-0000-0000-0000-0000000422a2', '00000000-0000-0000-0000-0000000422b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000422b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000422b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000422d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000422d2', null, null)).id;


-- ── 1. La regla con instante inyectado ──────────────────────────────────────────
do $$
declare t0 timestamptz := '2026-12-02 12:00:00+00'; h numeric := app.horas_demora_alta('{}'::jsonb);
begin
  assert h = 24, h::text;
  assert app.horas_demora_alta('{"alerta_listo_alta_dias": 2}') = 48;
  assert app.estado_vigente('listo_para_alta', t0, null, h, t0 + interval '23 hours 59 minutes') = 'listo_para_alta';
  assert app.estado_vigente('listo_para_alta', t0, null, h, t0 + interval '24 hours 1 minute') = 'alta_demorada';
  assert app.alta_demorada_desde('listo_para_alta', t0, null, h, t0 + interval '30 hours') = t0 + interval '24 hours';
  assert app.alta_demorada_desde('listo_para_alta', t0, null, h, t0 + interval '23 hours') is null;
  -- Prealta: listo desde que venció; alta demorada 24 h después.
  assert app.estado_vigente('prealta', t0 - interval '5 hours', t0, h, t0 - interval '1 minute') = 'prealta';
  assert app.estado_vigente('prealta', t0 - interval '5 hours', t0, h, t0 + interval '23 hours 59 minutes') = 'listo_para_alta';
  assert app.estado_vigente('prealta', t0 - interval '5 hours', t0, h, t0 + interval '24 hours 1 minute') = 'alta_demorada';
  -- Otros estados no cambian con el reloj.
  assert app.estado_vigente('en_evolucion', t0, null, h, t0 + interval '30 days') = 'en_evolucion';
  assert app.estado_vigente('recien_ingresado', t0, null, h, t0 + interval '30 days') = 'recien_ingresado';
  assert app.estado_vigente('alta_demorada', t0, null, h, t0 + interval '1 hour') = 'alta_demorada';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000422d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000422c1');

-- ── 2. Ya puede irse → empeoró → deshacer; sin cambio libre ─────────────────────
do $$
declare e uuid; r jsonb;
begin
  -- Sin protocolo (manejo conservador): en evolución desde el ingreso.
  e := pg_temp.guardar('a', pg_temp.ingresar('Uno', '4220000001', '101', interval '3 days'));
  perform app.fn_requiere_protocolo(e, false);
  assert (pg_temp.e(e)).estado = 'en_evolucion';
  -- Ni listo para alta ni prealta a mano.
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_alta')$q$, e))
    like 'P0001:%ya no se cambia a mano%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'prealta')$q$, e))
    like 'P0001:%ya no se cambia a mano%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_programar')$q$, e))
    like '22023:%';
  -- «Ya puede irse» → listo para alta.
  r := app.fn_actualizacion_diaria(e, 'puede_irse');
  assert r ->> 'estado' = 'listo_para_alta';
  -- Ya listo: se sigue actualizando; «Empeoró» lo regresa a en evolución.
  r := app.fn_actualizacion_diaria(e, 'empeoro');
  assert r ->> 'estado' = 'en_evolucion' and (pg_temp.e(e)).estado_motivo = 'Empeoró (actualización diaria)';
  -- Deshacer el «Empeoró» devuelve listo para alta, con su motivo.
  r := app.fn_anular_actualizacion((r -> 'actualizacion' ->> 'id')::uuid);
  assert r ->> 'estado' = 'listo_para_alta', r::text;
  assert (pg_temp.e(e)).estado_motivo = 'Ya puede irse (actualización diaria)';
  -- Deshacer en los 10 minutos (embudo de alta demorada): de alta demorada a listo.
  perform app.fn_cambiar_estado(e, 'alta_demorada', 'Sin ambulancia');
  perform app.fn_cambiar_estado(e, 'listo_para_alta');
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
end $$;

-- ── 3. Alta demorada automática a las 24 h: censo y Hoy en el piso ──────────────
reset role;
-- Listo para alta desde hace 30 h (ajuste de prueba sin disparadores ni auditoría).
set local session_replication_role = replica;
update public.estancias set estado_desde = now() - interval '30 hours' where id = pg_temp.k('a');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000422d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000422c1');
do $$
declare e uuid := pg_temp.k('a'); f jsonb; h jsonb; d jsonb;
begin
  -- La base no lo guardó: sigue listo para alta (alta demorada al leer).
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
  select x.fila into f from app.censo_filas(array[e]) x;
  assert (f ->> 'horas_alta_demorada')::numeric between 5.9 and 6.1, f ->> 'horas_alta_demorada';
  h := app.hoy_en_el_piso();
  select x into d from jsonb_array_elements(h #> '{salidas,altas_detenidas}') x where (x ->> 'estancia_id')::uuid = e;
  assert d is not null, h -> 'salidas';
  assert (d ->> 'dias_cama_perdidos')::numeric = 0.3 and d -> 'causa' = 'null'::jsonb, d::text;
  assert not exists (select from jsonb_array_elements(h #> '{salidas,por_egresar}') x
                      where (x ->> 'estancia_id')::uuid = e), 'ya no está «por egresar»';
  -- Anotar la causa («¿Por qué no se ha ido?») la guarda; sigue en altas detenidas.
  perform app.fn_cambiar_estado(e, 'alta_demorada', 'Espera familiar');
  h := app.hoy_en_el_piso();
  select x into d from jsonb_array_elements(h #> '{salidas,altas_detenidas}') x where (x ->> 'estancia_id')::uuid = e;
  assert d ->> 'causa' = 'Espera familiar', d::text;
end $$;

-- ── 4. La unidad vecina no ve ni toca ───────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000422d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000422c2');
do $$
declare h jsonb := app.hoy_en_el_piso();
begin
  assert jsonb_array_length(h #> '{salidas,altas_detenidas}') = 0, 'B no ve las altas detenidas de A';
  assert not exists (select from app.censo_filas(array[pg_temp.k('a')]));
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'x')$q$, pg_temp.k('a')))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'empeoro')$q$, pg_temp.k('a')))
    like 'P0002:%';
end $$;

rollback;
