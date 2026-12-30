-- Pruebas de 0980 (Quirófano: pedir el material de osteosíntesis al programar).
-- Dos unidades: A (a1): Ortopedia A (b1); B (a2): Ortopedia B (b2), la vecina.
-- 0. Forma: la función es de la sesión (sin unidad ni servicio), la clave es única por servicio.
-- 1. Sin contestar: material_de_estancia dice `contestado` false; «No» lo dice con `respuesta` false;
--    requiere/solicitado no cambian de significado; la cola lleva `material_respuesta`.
-- 2. Residente y médico de base no piden; el jefe pide desde Quirófano: «Sí» en la estancia, solicitud
--    viva «Solicitado» con su nombre; idempotente por clave; pedir otra vez cambia el nombre (sin
--    duplicar); fn_programar deja pasar y liga la solicitud a la cirugía.
-- 3. «Sí» de Piso sin vale (detenido «Falta elegir el material»): el suplente lo pide desde Quirófano;
--    el pendiente queda «Material solicitado», deja de estar detenido y se programa.
-- 4. La vecina no ve ni toca nada de A (ni A de B) con ids reales.
-- Ninguna prueba depende de la hora del día: las fechas salen de app.hoy_de_la_unidad y son futuras.
begin;
\ir lib/sin_pantalla.sql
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000980' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
-- Protocolo completo y apto (como 900).
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto',
    (select d.hoy from dias d where pg_temp.u(d.unidad) = (select e.unidad_id from public.estancias e where e.id = est)),
    null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.est(estancia uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.mat(estancia uuid) returns jsonb
language sql security definer as $$ select app.material_de_estancia(e) from public.estancias e where e.id = estancia $$;
create or replace function pg_temp.solicitudes(estancia uuid) returns integer
language sql security definer as $$
  select count(*)::integer from public.solicitudes_material where estancia_id = estancia and anulada_en is null
$$;
create or replace function pg_temp.solicitud(estancia uuid) returns public.solicitudes_material
language sql security definer as $$
  select * from public.solicitudes_material where estancia_id = estancia and anulada_en is null
   order by creado_en desc limit 1
$$;
create or replace function pg_temp.pendiente_material(estancia uuid) returns public.pendientes
language sql security definer as $$
  select * from public.pendientes where estancia_id = estancia and tipo = 'material_osteosintesis'
   order by creado_en desc limit 1
$$;
create or replace function pg_temp.en_cola(estancia uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = estancia
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A: jefe e1 (cuenta f1), suplente c4 (cuenta f4), médico de base c5 (equipo d5), residente c6
--    (equipo d6). B: jefe e2 (cuenta f2), residente c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f4']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '98000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98000005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), pg_temp.hoy('a1') - 2, pg_temp.hoy('a1') + 60);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_pedir_material_simple(uuid, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_pedir_material_simple(uuid, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.material_de_estancia(public.estancias)', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.fn_pedir_material_simple(uuid, text, uuid)'::regprocedure);
  assert not exists (select from pg_proc p where p.oid = 'app.fn_pedir_material_simple(uuid, text, uuid)'::regprocedure
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio')));
  -- La clave de idempotencia es única por servicio.
  assert (select pg_get_indexdef(i.indexrelid) like '%(servicio_id, clave_idempotencia)%'
            from pg_index i where i.indexrelid = 'public.solicitudes_material_clave'::regclass);
  assert not has_column_privilege('authenticated', 'public.solicitudes_material', 'clave_idempotencia', 'UPDATE');
end $$;

-- ── Hospital: A y B estrenan su quirófano con su sala fija ──────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));

  -- Pacientes de Piso: P1 sin contestar; P2 con «No»; P3 con «Sí» sin vale. En B, PB sin contestar.
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '9800000011'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '9800000029'));
  perform pg_temp.completar(pg_temp.k('p2'));
  perform app.fn_contestar_material(pg_temp.k('p2'), false);
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '9800000037'));
  perform pg_temp.completar(pg_temp.k('p3'));
  perform app.fn_contestar_material(pg_temp.k('p3'), true, 'Placa bloqueada');
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('pb', pg_temp.ingresar('Vecino', '9800000045'));
  perform pg_temp.completar(pg_temp.k('pb'));
end $$;
reset role;
do $$
begin
  perform app.recalcular_estado(pg_temp.k('p3'));
  assert (pg_temp.est(pg_temp.k('p1'))).estado = 'listo_para_programar';
  assert (pg_temp.est(pg_temp.k('p2'))).estado = 'listo_para_programar';
  assert (pg_temp.est(pg_temp.k('p3'))).estado = 'listo_para_programar', (pg_temp.est(pg_temp.k('p3'))).estado::text;
  assert (pg_temp.est(pg_temp.k('pb'))).estado = 'listo_para_programar';
end $$;

-- ── 1. Contestado o no, sin cambiar requiere/solicitado ─────────────────────────────────────────
do $$
declare
  j jsonb;
begin
  j := pg_temp.mat(pg_temp.k('p1'));
  assert not (j ->> 'contestado')::boolean and j -> 'respuesta' = 'null'::jsonb, j::text;
  assert not (j ->> 'requiere')::boolean and not (j ->> 'solicitado')::boolean, j::text;
  j := pg_temp.mat(pg_temp.k('p2'));
  assert (j ->> 'contestado')::boolean and j -> 'respuesta' = 'false'::jsonb, j::text;
  assert not (j ->> 'requiere')::boolean, j::text;
  j := pg_temp.mat(pg_temp.k('p3'));
  assert (j ->> 'contestado')::boolean and j -> 'respuesta' = 'true'::jsonb, j::text;
  assert (j ->> 'requiere')::boolean and not (j ->> 'solicitado')::boolean, j::text;
end $$;
set local role authenticated;
do $$
declare
  x jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  x := pg_temp.en_cola(pg_temp.k('p1'));
  assert x -> 'material_respuesta' = 'null'::jsonb and x -> 'material' = 'null'::jsonb
         and x -> 'detenido' = 'null'::jsonb, x::text;
  x := pg_temp.en_cola(pg_temp.k('p2'));
  assert x -> 'material_respuesta' = 'false'::jsonb and x -> 'material' = 'null'::jsonb, x::text;
  x := pg_temp.en_cola(pg_temp.k('p3'));
  assert x -> 'material_respuesta' = 'true'::jsonb and x -> 'detenido' ->> 'titulo' = 'Falta elegir el material'
         and (x -> 'detenido' ->> 'por_material')::boolean, x::text;
end $$;

-- ── 2. Pedir desde Quirófano: quién, idempotencia, cambiar el nombre, programar ─────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r jsonb;
  r2 jsonb;
  m public.solicitudes_material;
begin
  -- Residente y médico de base no piden.
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS')$q$, pg_temp.k('p1')))
    like '42501:%jefe%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS')$q$, pg_temp.k('p1')))
    like '42501:%jefe%';

  -- El jefe lo pide para P1 (sin contestar): «Sí», solicitud «Solicitado» con su nombre.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_pedir_material_simple(pg_temp.k('p1'), '  DHS   135° ', pg_temp.u('91'));
  assert r ->> 'estado' = 'solicitado' and r ->> 'nombre' = 'DHS 135°' and r ->> 'solicitud_id' is not null, r::text;
  m := pg_temp.solicitud(pg_temp.k('p1'));
  assert m.origen = 'piso' and m.solicitada_por = pg_temp.u('e1') and m.cirugia_id is null, to_jsonb(m)::text;
  assert (pg_temp.est(pg_temp.k('p1'))).requiere_material
         and (pg_temp.est(pg_temp.k('p1'))).requiere_material_por = pg_temp.u('e1');
  -- Idempotente por clave: no duplica.
  r2 := app.fn_pedir_material_simple(pg_temp.k('p1'), 'Otra cosa', pg_temp.u('91'));
  assert (r2 ->> 'repetido')::boolean and r2 ->> 'solicitud_id' = r ->> 'solicitud_id' and r2 ->> 'nombre' = 'DHS 135°', r2::text;
  assert pg_temp.solicitudes(pg_temp.k('p1')) = 1;
  -- Otra vez con otro texto: la misma solicitud con el nombre nuevo.
  r2 := app.fn_pedir_material_simple(pg_temp.k('p1'), 'DHS 130°', pg_temp.u('92'));
  assert r2 ->> 'solicitud_id' = r ->> 'solicitud_id' and r2 ->> 'nombre' = 'DHS 130°', r2::text;
  assert pg_temp.solicitudes(pg_temp.k('p1')) = 1;
  -- Sin texto: «Material a medida» (P2 decía «No»: no bloquea, ahora es «Sí»).
  r2 := app.fn_pedir_material_simple(pg_temp.k('p2'), '   ', null);
  assert r2 ->> 'nombre' = 'Material a medida', r2::text;
  assert (pg_temp.est(pg_temp.k('p2'))).requiere_material;
  assert (pg_temp.mat(pg_temp.k('p2')) ->> 'solicitado')::boolean;
  -- Un id que no existe o de la vecina: no existe.
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS')$q$, gen_random_uuid()))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS')$q$, pg_temp.k('pb')))
    like 'P0002:%';

  -- Se programa con el material solicitado; la solicitud queda en su cirugía.
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  assert r ->> 'estado' = 'programada', r::text;
  assert exists (select from jsonb_array_elements(r -> 'avisos') a where a ->> 'clave' = 'material_sin_confirmar'
                   and a ->> 'texto' like '%DHS 130°%'), r::text;
  m := pg_temp.solicitud(pg_temp.k('p1'));
  assert m.cirugia_id = (r ->> 'cirugia_id')::uuid, to_jsonb(m)::text;
end $$;

-- ── 3. «Sí» de Piso sin vale: el suplente lo pide y se destraba ─────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 4;
  r jsonb;
  pe public.pendientes;
  x jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) = 'P0001: Falta elegir el material';
  perform pg_temp.cuenta(pg_temp.u('f4'));
  r := app.fn_pedir_material_simple(pg_temp.k('p3'), 'Placa bloqueada 3.5', pg_temp.u('93'));
  assert r ->> 'nombre' = 'Placa bloqueada 3.5', r::text;
  pe := pg_temp.pendiente_material(pg_temp.k('p3'));
  assert pe.estado = 'resuelto' and pe.cierre_nota = 'Material solicitado' and pe.cerrado_por = pg_temp.u('c4'),
    to_jsonb(pe)::text;
  assert (pg_temp.solicitud(pg_temp.k('p3'))).pendiente_id = pe.id;
  x := pg_temp.en_cola(pg_temp.k('p3'));
  assert x -> 'detenido' = 'null'::jsonb and (x -> 'material' ->> 'solicitado')::boolean
         and x -> 'material' ->> 'nombre' = 'Placa bloqueada 3.5', x::text;
  r := pg_temp.programar_por_hora(null, pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), 90,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  assert r ->> 'estado' = 'programada', r::text;
end $$;

-- ── 4. La vecina no ve ni toca nada de A ────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS')$q$, pg_temp.k('p2')))
    like 'P0002:%';
  -- Su clave no choca con la de A (única por servicio) ni devuelve lo de A.
  r := app.fn_pedir_material_simple(pg_temp.k('pb'), 'Clavo', pg_temp.u('91'));
  assert not (r ->> 'repetido')::boolean and r ->> 'nombre' = 'Clavo', r::text;
  assert not exists (select from public.solicitudes_material where servicio_id = pg_temp.u('b1')), 'B no ve las de A';
  assert pg_temp.en_cola(pg_temp.k('p2')) is null;
  -- El residente de B tampoco pide.
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS')$q$, pg_temp.k('pb')))
    like '42501:%';
  -- A no ve lo de B.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from public.solicitudes_material where servicio_id = pg_temp.u('b2')), 'A no ve las de B';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material_simple(%L, 'DHS', %L)$q$, pg_temp.k('pb'), pg_temp.u('94')))
    like 'P0002:%';
end $$;
reset role;
do $$
begin
  assert (select nombre from public.solicitudes_material where estancia_id = pg_temp.k('pb')) = 'Clavo';
  assert pg_temp.solicitudes(pg_temp.k('pb')) = 1;
end $$;

rollback;
