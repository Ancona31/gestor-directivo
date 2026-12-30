-- Pruebas de 0215: hora real del egreso. «Ahora» por omisión (la del servidor) u otra hora
-- anterior; nunca futura ni anterior al ingreso; la hora de captura la sella un disparador (el
-- cliente no la escribe) y el egreso registrado después queda marcado; deshacer mide el corte con
-- la hora de captura; registro_invalido no se egresa por aquí. Dos unidades: la vecina no ve ni
-- toca nada. Sin depender de la hora del día: todo relativo a now() y siempre en el pasado.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;  -- persona y datos propios en dos sentencias (0171)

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
create or replace function pg_temp.ingresar(nombre text, nss text, hace interval) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_requiere_protocolo => false, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000215a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000215a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000215b1', '00000000-0000-0000-0000-0000000215a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000215b2', '00000000-0000-0000-0000-0000000215a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000215b1', '00000000-0000-0000-0000-0000000215a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000215b2', '00000000-0000-0000-0000-0000000215a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000215d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000215c1', '00000000-0000-0000-0000-0000000215a1', '00000000-0000-0000-0000-0000000215b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000215c2', '00000000-0000-0000-0000-0000000215a2', '00000000-0000-0000-0000-0000000215b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000215c1', '00000000-0000-0000-0000-0000000215a1', '00000000-0000-0000-0000-0000000215b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000215c2', '00000000-0000-0000-0000-0000000215a2', '00000000-0000-0000-0000-0000000215b2', null, 'R3');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000215b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000215b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000215d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000215d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  firma constant text :=
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz, text, uuid, jsonb, jsonb)';
begin
  assert has_function_privilege('authenticated', firma, 'EXECUTE');
  assert not has_function_privilege('anon', firma, 'EXECUTE');
  assert not has_function_privilege('service_role', firma, 'EXECUTE');
  assert to_regprocedure(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text)') is null,
    'la firma anterior ya no existe (sin sobrecarga ambigua para PostgREST)';
  assert not has_function_privilege('authenticated', 'app.estancia_egreso_sello()', 'EXECUTE');
  -- La hora de captura no la escribe nadie más que el disparador.
  assert not has_column_privilege('authenticated', 'public.estancias', 'egreso_capturado_en', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.estancias', 'egreso_en', 'UPDATE');
  assert has_column_privilege('authenticated', 'public.estancias', 'egreso_capturado_en', 'SELECT');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.estancias'::regclass);
end $$;

-- ── 1. Como el residente de A ──────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000215d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000215c1');
do $$
declare r jsonb; e public.estancias; antes timestamptz;
begin
  perform pg_temp.guardar('ahora', pg_temp.ingresar('Ahora', '2150000001', interval '1 day'));
  perform pg_temp.guardar('tarde', pg_temp.ingresar('Tarde', '2150000002', interval '1 day'));
  perform pg_temp.guardar('corte', pg_temp.ingresar('Corte', '2150000003', interval '3 days'));
  perform pg_temp.guardar('reciente', pg_temp.ingresar('Reciente', '2150000004', interval '2 hours'));

  -- «Ahora» (sin hora): la del servidor; no se marca.
  r := app.fn_egresar_censo(pg_temp.k('ahora'), 'alta', 'propios_medios');
  e := pg_temp.e(pg_temp.k('ahora'));
  assert e.egreso_en = now() and e.egreso_capturado_en = now(), e::text;
  assert not e.egreso_registrado_despues;
  assert not (r ->> 'registrado_despues')::boolean, r::text;

  -- Nunca futura ni anterior al ingreso (nada se guarda).
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_egreso_en => now() + interval '5 minutes')$q$,
                                 pg_temp.k('tarde'))) like '22023:%futura%';
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_egreso_en => now() - interval '3 hours')$q$,
                                 pg_temp.k('reciente'))) like '22023:%anterior al ingreso%';
  -- Hasta 72 h hacia atrás (0220): el de hace 3 días no se puede declarar a 73 h.
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_egreso_en => now() - interval '73 hours')$q$,
                                 pg_temp.k('corte'))) like '22023:%72 horas%';
  assert (pg_temp.e(pg_temp.k('corte'))).egreso_en is null;
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'registro_invalido')$q$,
                                 pg_temp.k('tarde'))) like '22023:%registro inválido%';
  assert (pg_temp.e(pg_temp.k('tarde'))).egreso_en is null and (pg_temp.e(pg_temp.k('reciente'))).egreso_en is null;

  -- Registrado tarde: la hora real se guarda, la captura es la del servidor y queda marcado.
  r := app.fn_egresar_censo(pg_temp.k('tarde'), 'defuncion', p_egreso_en => now() - interval '3 hours');
  e := pg_temp.e(pg_temp.k('tarde'));
  assert e.egreso_en = now() - interval '3 hours' and e.egreso_capturado_en = now(), e::text;
  assert e.egreso_registrado_despues and (r ->> 'registrado_despues')::boolean, r::text;
  assert (r ->> 'egreso_en')::timestamptz = now() - interval '3 hours';
  -- El historial de estados cierra en la hora real, no en la de captura.
  assert (select hasta from public.estancia_estados where estancia_id = e.id order by secuencia desc limit 1)
         = now() - interval '3 hours';
  -- Doble toque: repetido, sin cambiar la hora.
  r := app.fn_egresar_censo(pg_temp.k('tarde'), 'defuncion', p_egreso_en => now() - interval '1 hour');
  assert (r ->> 'repetido')::boolean and (pg_temp.e(pg_temp.k('tarde'))).egreso_en = now() - interval '3 hours';

  -- El cliente no puede reescribir la hora de captura ni la del egreso.
  assert pg_temp.error_de(format($q$update public.estancias set egreso_capturado_en = now() - interval '9 hours' where id = %L$q$,
                                 pg_temp.k('tarde'))) like '42501:%';

  -- Deshacer mide el corte de las 07:00 con la hora de CAPTURA: un egreso de hace 2 días que se
  -- registra hoy lo deshace quien lo registró (sin ser jefe ni dar motivo).
  r := app.fn_egresar_censo(pg_temp.k('corte'), 'alta', 'propios_medios', p_egreso_en => now() - interval '2 days');
  assert (pg_temp.e(pg_temp.k('corte'))).egreso_en < now() - interval '1 day', 'antes del corte de hoy';
  e := app.fn_deshacer_egreso(pg_temp.k('corte'));
  assert e.egreso_en is null and e.egreso_capturado_en is null and not e.egreso_registrado_despues, e::text;
  assert (select not despues_del_corte from public.estancia_egresos_deshechos where estancia_id = e.id);
  -- De vuelta en el censo, egresa «ahora» y la captura se vuelve a sellar.
  antes := now();
  r := app.fn_egresar_censo(pg_temp.k('corte'), 'alta', 'propios_medios');
  assert (pg_temp.e(pg_temp.k('corte'))).egreso_capturado_en = antes;
end $$;

-- ── 2. La vecina (B) no ve ni toca nada de A ───────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000215d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000215c2');
do $$
begin
  assert (select count(*) from public.estancias where servicio_id = '00000000-0000-0000-0000-0000000215b1') = 0,
    'B no ve las estancias de A';
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_egreso_en => now() - interval '1 hour')$q$,
                                 pg_temp.k('reciente'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_egreso(%L)$q$, pg_temp.k('tarde'))) like 'P0002:%';
end $$;

-- ── 3. Como dueño: el disparador manda sobre cualquier escritura ───────────────
reset role;
do $$
declare e public.estancias;
begin
  assert (pg_temp.e(pg_temp.k('reciente'))).egreso_en is null, 'B no egresó al paciente de A';
  update public.estancias set egreso_capturado_en = now() - interval '9 hours' where id = pg_temp.k('tarde');
  e := pg_temp.e(pg_temp.k('tarde'));
  assert e.egreso_capturado_en = now(), 'la captura no se edita: ' || e::text;
  -- Sin egreso no hay captura.
  update public.estancias set egreso_capturado_en = now() where id = pg_temp.k('reciente');
  assert (pg_temp.e(pg_temp.k('reciente'))).egreso_capturado_en is null;
  -- La regla también es un check: la captura nunca antes del egreso.
  begin
    alter table public.estancias disable trigger estancia_egreso_sello;
    update public.estancias set egreso_capturado_en = egreso_en - interval '1 minute' where id = pg_temp.k('tarde');
    raise exception 'Debió fallar el check';
  exception when check_violation then
    null;
  end;
  alter table public.estancias enable trigger estancia_egreso_sello;
end $$;

rollback;
