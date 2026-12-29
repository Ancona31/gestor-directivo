-- Pruebas de 0530: «Dar de alta» al paciente al corriente.
--   · La regla (app.alta_bloqueos): en evolución, sin nada abierto, sin cirugía en cola o
--     programada, sin estar fuera de la unidad. La base rechaza si hay algo vivo.
--   · Hoy → «listo para alta»; otro día → «prealta» con su reloj ese día a las 07:00 de la unidad
--     (y ese día es listo para alta: app.estado_vigente). No nace ningún pendiente.
--   · Cambiar el día (de hoy a mañana y de vuelta), cancelar (vuelve al estado de antes) y
--     idempotencia por clave. Un pendiente agregado después no la cancela.
--   · Termina sola con «Empeoró» o al egresar; revive si se deshace el egreso.
--   · app.avanzar_prealtas conserva su motivo.
-- Dos unidades: la vecina no ve ni toca nada. Sin depender de la hora: los días se cuentan en el
-- calendario de la unidad y el reloj se compara con app.inicio_dia_alta.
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
-- Ingresa sin protocolo (manejo médico: «en evolución»), sin pendientes.
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de C6 estable',
    p_diagnostico_cie10 => 'S12.2', p_cama => cama, p_ingreso_en => now() - interval '3 days',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(id uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = $1 $$;
create or replace function pg_temp.abiertos(estancia uuid) returns integer
language sql as $$ select count(*)::integer from public.pendientes where estancia_id = estancia and estado = 'abierto' $$;
-- La regla (sin grant a la app): se consulta como dueño.
create or replace function pg_temp.bloqueos(id uuid) returns jsonb
language sql security definer as $$ select app.alta_bloqueos(e) from public.estancias e where e.id = $1 $$;
create or replace function pg_temp.hoy() returns date
language sql security definer as $$ select app.fecha_local(now(), app.zona_horaria_servicio('00000000-0000-0000-0000-0000000530b1')) $$;
create or replace function pg_temp.reloj(dias integer) returns timestamptz
language sql security definer as $$
  select app.inicio_dia_alta(pg_temp.hoy() + dias, app.zona_horaria_servicio('00000000-0000-0000-0000-0000000530b1'))
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000530a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000530a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000530b1', '00000000-0000-0000-0000-0000000530a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000530b2', '00000000-0000-0000-0000-0000000530a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000530b1', '00000000-0000-0000-0000-0000000530a1', 16, '{}'),
  ('00000000-0000-0000-0000-0000000530b2', '00000000-0000-0000-0000-0000000530a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000530a1'::uuid, '00000000-0000-0000-0000-0000000530b1'::uuid, (100 + n)::text, n
    from generate_series(1, 16) n
  union all
  select '00000000-0000-0000-0000-0000000530a2'::uuid, '00000000-0000-0000-0000-0000000530b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000530f1', false), ('00000000-0000-0000-0000-0000000530f2', false),
  ('00000000-0000-0000-0000-0000000530d1', true), ('00000000-0000-0000-0000-0000000530d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000530e1', '00000000-0000-0000-0000-0000000530a1',
   '00000000-0000-0000-0000-0000000530b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000530f1'),
  ('00000000-0000-0000-0000-0000000530e2', '00000000-0000-0000-0000-0000000530a2',
   '00000000-0000-0000-0000-0000000530b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000530f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000530c1', '00000000-0000-0000-0000-0000000530a1', '00000000-0000-0000-0000-0000000530b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000530c2', '00000000-0000-0000-0000-0000000530a1', '00000000-0000-0000-0000-0000000530b1', 'medico_base', 'Médica Prueba Base');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000530c1', '00000000-0000-0000-0000-0000000530a1', '00000000-0000-0000-0000-0000000530b1', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000530b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000530d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000530d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
declare t text := 'public.altas_iniciadas'; f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
  assert has_table_privilege('authenticated', t, 'SELECT'), t;
  assert not has_table_privilege('authenticated', t, 'INSERT') and not has_table_privilege('authenticated', t, 'UPDATE')
     and not has_table_privilege('authenticated', t, 'DELETE') and not has_table_privilege('anon', t, 'SELECT'), t;
  assert (select count(*) from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = 'altas_iniciadas'
             and c.column_name in ('unidad_id', 'servicio_id') and c.is_nullable = 'NO') = 2;
  foreach f in array array['app.fn_dar_de_alta(uuid, integer, date, uuid)', 'app.fn_cambiar_fecha_alta(uuid, integer, date)',
                           'app.fn_cancelar_alta(uuid)', 'app.altas_iniciadas_vigentes()'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.alta_bloqueos(public.estancias)', 'app.al_corriente(public.estancias)',
                           'app.alta_tomar(uuid)', 'app.alta_aplicar_fecha(public.estancias, date, date, text)',
                           'app.alta_iniciada_fija()', 'app.alta_iniciada_sigue()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000530d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000530c1');

-- ── 1. La regla: algo vivo lo impide ───────────────────────────────────────────
do $$
declare e uuid; p uuid; r jsonb;
begin
  e := pg_temp.guardar('a', pg_temp.ingresar('Al corriente', '5300000001', '101'));
  assert (pg_temp.e(e)).estado = 'en_evolucion' and pg_temp.abiertos(e) = 0, (pg_temp.e(e))::text;
  assert pg_temp.bloqueos(e) = '[]'::jsonb;
  -- Un pendiente abierto (cualquiera): «Este paciente todavía tiene pendientes».
  p := (app.fn_crear_pendiente(e, 'curacion')).id;
  assert pg_temp.bloqueos(e) = '[{"n": 1, "clave": "pendientes"}]'::jsonb, pg_temp.bloqueos(e);
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 0)$q$, e)) like 'P0001:%todavía tiene pendientes%';
  assert not exists (select from public.altas_iniciadas where estancia_id = e);
  -- Se cierra: ya está al corriente.
  perform app.fn_resolver_pendiente(p);
  assert pg_temp.bloqueos(e) = '[]'::jsonb;
  -- Fuera de rango, paciente ajeno.
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, -1)$q$, e)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 31)$q$, e)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 0)$q$, gen_random_uuid())) like 'P0002:%';
  -- Un paciente con protocolo (no está en evolución): no.
  e := pg_temp.guardar('protocolo', (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Protocolo', p_via_ingreso => 'urgencias', p_nss => '5300000002',
    p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de tobillo', p_cama => '102',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true) ->> 'estancia_id')::uuid);
  assert pg_temp.bloqueos(e) @> '[{"clave": "estado"}, {"clave": "pendientes"}]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 0)$q$, e)) like 'P0001:%';
end $$;

-- ── 2. Hoy → listo para alta (sin pendientes nuevos); cancelar vuelve ─────────────
do $$
declare e uuid := pg_temp.k('a'); r jsonb; r2 jsonb; a public.altas_iniciadas; motivo text;
begin
  motivo := (pg_temp.e(e)).estado_motivo;
  r := app.fn_dar_de_alta(e, 0, null, '00000000-0000-0000-0000-0000000530aa');
  assert not (r ->> 'repetido')::boolean and r ->> 'estado' = 'listo_para_alta' and (r ->> 'dias')::integer = 0, r;
  perform pg_temp.guardar('a_alta', (r ->> 'alta_id')::uuid);
  assert (pg_temp.e(e)).estado = 'listo_para_alta' and (pg_temp.e(e)).estado_manual
     and (pg_temp.e(e)).estado_motivo = 'Se inició el alta' and (pg_temp.e(e)).prealta_hasta is null;
  assert pg_temp.abiertos(e) = 0, 'No genera pendientes de egreso';
  select * into a from public.altas_iniciadas where id = (r ->> 'alta_id')::uuid;
  assert a.estado_previo = 'en_evolucion' and a.fecha = pg_temp.hoy()
     and a.iniciada_por = '00000000-0000-0000-0000-0000000530c1', a::text;
  -- Doble toque: lo mismo, nada nuevo. Otra vez sin clave: ya está iniciada.
  r2 := app.fn_dar_de_alta(e, 0, null, '00000000-0000-0000-0000-0000000530aa');
  assert (r2 ->> 'repetido')::boolean and r2 ->> 'alta_id' = r ->> 'alta_id', r2;
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 1)$q$, e)) like 'P0001:%alta iniciada%';
  -- La lectura la trae.
  r2 := app.altas_iniciadas_vigentes();
  assert jsonb_array_length(r2) = 1 and r2 -> 0 ->> 'estancia_id' = e::text and (r2 -> 0 ->> 'dias')::integer = 0
     and r2 -> 0 #>> '{por,nombre}' = 'Residente Prueba Uno', r2;
  -- Sin escritura directa.
  assert pg_temp.error_de(format($q$update public.altas_iniciadas set fecha = fecha + 1 where id = %L$q$, a.id))
    like '42501:%';
  -- Cancelar: vuelve a en evolución con su motivo de antes.
  r := app.fn_cancelar_alta(a.id);
  assert not (r ->> 'repetido')::boolean and r ->> 'estado' = 'en_evolucion', r;
  assert (pg_temp.e(e)).estado = 'en_evolucion' and (pg_temp.e(e)).estado_motivo is not distinct from motivo;
  assert (app.fn_cancelar_alta(a.id) ->> 'repetido')::boolean;
  assert app.altas_iniciadas_vigentes() = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_cambiar_fecha_alta(%L, 1)$q$, a.id)) like 'P0001:%ya no está iniciada%';
end $$;

-- ── 3. Otro día → prealta con su reloj; cambiar el día ───────────────────────────
do $$
declare e uuid := pg_temp.k('a'); r jsonb; alta uuid;
begin
  -- Ya tiene una (cancelada); se inicia otra para pasado mañana (lo inicia la médica de base).
  r := app.fn_dar_de_alta(e, 2);
  alta := pg_temp.guardar('a_alta2', (r ->> 'alta_id')::uuid);
  assert r ->> 'estado' = 'prealta' and (r ->> 'dias')::integer = 2, r;
  assert (pg_temp.e(e)).estado = 'prealta' and (pg_temp.e(e)).prealta_hasta = pg_temp.reloj(2), (pg_temp.e(e))::text;
  -- Hoy sigue en prealta; ese día es listo para alta (la regla al leer).
  assert app.estado_vigente('prealta', now(), pg_temp.reloj(2), 24, now()) = 'prealta';
  assert app.estado_vigente('prealta', now(), pg_temp.reloj(2), 24, pg_temp.reloj(2) + interval '1 hour') = 'listo_para_alta';
  -- Se complica un poco: para mañana… y luego sí hoy.
  r := app.fn_cambiar_fecha_alta(alta, 3);
  assert (pg_temp.e(e)).prealta_hasta = pg_temp.reloj(3) and r ->> 'fecha_anterior' = (pg_temp.hoy() + 2)::text, r;
  r := app.fn_cambiar_fecha_alta(alta, 0);
  assert (pg_temp.e(e)).estado = 'listo_para_alta' and (pg_temp.e(e)).prealta_hasta is null, r;
  -- Y de vuelta a una fecha escrita (otra fecha).
  r := app.fn_cambiar_fecha_alta(alta, null, pg_temp.hoy() + 5);
  assert (pg_temp.e(e)).estado = 'prealta' and (pg_temp.e(e)).prealta_hasta = pg_temp.reloj(5), r;
  assert (select fecha_cambiada_por from public.altas_iniciadas where id = alta) = '00000000-0000-0000-0000-0000000530c1';
  -- Un pendiente agregado después no la cancela (decisión: el egreso pide decidirlo).
  perform app.fn_crear_pendiente(e, 'curacion');
  assert (pg_temp.e(e)).estado = 'prealta' and pg_temp.abiertos(e) = 1;
  assert jsonb_array_length(app.altas_iniciadas_vigentes()) = 1;
end $$;

-- ── 4. Termina sola: «Empeoró»; y al egresar (revive al deshacer) ───────────────
do $$
declare e uuid := pg_temp.k('a'); a public.altas_iniciadas;
begin
  perform app.fn_actualizacion_diaria(e, 'empeoro', 'Fiebre');
  assert (pg_temp.e(e)).estado = 'en_evolucion';
  select * into a from public.altas_iniciadas where id = pg_temp.k('a_alta2');
  assert a.terminada_como = 'estado' and a.cancelada_en is null, a::text;
  assert app.altas_iniciadas_vigentes() = '[]'::jsonb;
end $$;
do $$
declare e uuid; r jsonb; a public.altas_iniciadas;
begin
  e := pg_temp.guardar('b', pg_temp.ingresar('Egresa', '5300000003', '103'));
  r := app.fn_dar_de_alta(e, 0);
  perform app.fn_egresar_censo(e, 'alta', 'propios_medios');
  select * into a from public.altas_iniciadas where id = (r ->> 'alta_id')::uuid;
  assert a.terminada_como = 'egreso', a::text;
  perform app.fn_deshacer_egreso(e);
  select * into a from public.altas_iniciadas where id = a.id;
  assert a.terminada_en is null and (pg_temp.e(e)).estado = 'listo_para_alta', a::text;
end $$;

-- ── 5. La tarea de las prealtas conserva el motivo ──────────────────────────────
do $$
declare e uuid; r jsonb;
begin
  e := pg_temp.guardar('c', pg_temp.ingresar('Mañana', '5300000004', '104'));
  r := app.fn_dar_de_alta(e, 1);
  perform pg_temp.guardar('c_alta', (r ->> 'alta_id')::uuid);
end $$;
reset role;
set local session_replication_role = replica;
update public.estancias set prealta_hasta = now() - interval '1 minute' where id = pg_temp.k('c');
set local session_replication_role = origin;
do $$ begin
  perform app.avanzar_prealtas();
  assert (pg_temp.e(pg_temp.k('c'))).estado = 'listo_para_alta'
     and (pg_temp.e(pg_temp.k('c'))).estado_motivo = 'Se inició el alta', (pg_temp.e(pg_temp.k('c')))::text;
  assert (select terminada_en is null from public.altas_iniciadas where id = pg_temp.k('c_alta'));
end $$;
set local role authenticated;

-- ── 6. Cualquiera: el jefe cancela la de otro ──────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000530f1');
do $$
declare r jsonb;
begin
  r := app.fn_cancelar_alta(pg_temp.k('c_alta'));
  assert r ->> 'estado' = 'en_evolucion', r;
end $$;

-- ── 7. La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000530f2');
do $$
declare b uuid; r jsonb;
begin
  assert not exists (select from public.altas_iniciadas);
  assert app.altas_iniciadas_vigentes() = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 0)$q$, pg_temp.k('b'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_cancelar_alta(%L)$q$, pg_temp.k('a_alta2'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_fecha_alta(%L, 1)$q$, pg_temp.k('a_alta2'))) like 'P0002:%';
  -- Su propia alta, con la misma clave que usó A: la clave es por servicio.
  b := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Vecina',
         p_via_ingreso => 'urgencias', p_nss => '5300000009', p_agregado => '1M1960OR',
         p_diagnostico_texto => 'Fractura de C6 estable', p_cama => '201', p_comorbilidades => '{}',
         p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  r := app.fn_dar_de_alta(b, 0, null, '00000000-0000-0000-0000-0000000530aa');
  assert not (r ->> 'repetido')::boolean, r;
  assert (select count(*) from public.altas_iniciadas) = 1;
end $$;

rollback;
