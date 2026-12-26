-- Pruebas de 0250 (f1-endurecer-piso, hallazgo 1 de docs/auditoria/2026-12-01-cierre-piso.md):
-- ninguna sesión escribe directo lo clínico ni la estructura; todo pasa por las funciones.
-- · Cada papel de la unidad A (jefe, médico de base, residente, computadora del piso
--   desbloqueada) intenta el `update`/`insert` directo que hace un PATCH/POST a la Data API sobre
--   estancias, pacientes, cirugías, incapacidades, catálogos, servicio, unidad y turnos: 42501.
-- · La reproducción de la auditoría (fuera de la unidad con cama guardada → `cama = null`) ya no
--   pasa: la cama sigue apartada.
-- · Los flujos siguen funcionando por sus funciones (ingreso, cama, estado, grave, traslado,
--   fuera de la unidad, espera, egreso y deshacer) y lo que la jefatura escribe directo
--   (lista blanca de la guarda 21) sigue sirviendo, y también la función de la ficha (1336).
-- · Dos unidades: nada de B cambia (huella antes y después) y A no escribe en B ni lo permitido.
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
create or replace function pg_temp.filas(consulta text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute consulta;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
-- Huella de todo lo de la unidad B en las tablas que se atacan (como dueño, sin RLS).
create or replace function pg_temp.huella_b() returns text
language sql security definer set search_path = pg_catalog, public as $$
  select md5(concat_ws('|',
    (select string_agg(md5(e::text), ',' order by e.id) from public.estancias e where e.unidad_id = '00000000-0000-0000-0000-0000000250a2'),
    (select string_agg(md5(p::text), ',' order by p.id) from public.pacientes p where p.unidad_id = '00000000-0000-0000-0000-0000000250a2'),
    (select string_agg(md5(p::text), ',' order by p.id) from public.personal p where p.unidad_id = '00000000-0000-0000-0000-0000000250a2'),
    (select string_agg(md5(c::text), ',' order by c.servicio_id) from public.configuracion_servicio c where c.unidad_id = '00000000-0000-0000-0000-0000000250a2'),
    (select string_agg(md5(s::text), ',' order by s.id) from public.servicios s where s.unidad_id = '00000000-0000-0000-0000-0000000250a2'),
    (select md5(u::text) from public.unidades u where u.id = '00000000-0000-0000-0000-0000000250a2')))
$$;

-- ── Datos: dos unidades con jefe, médico de base, residente y computadora del piso ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000250a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000250a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000250b1', '00000000-0000-0000-0000-0000000250a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000250b2', '00000000-0000-0000-0000-0000000250a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000250b1', '00000000-0000-0000-0000-0000000250a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000250b2', '00000000-0000-0000-0000-0000000250a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select u, s, (100 + n)::text, n
    from (values ('00000000-0000-0000-0000-0000000250a1'::uuid, '00000000-0000-0000-0000-0000000250b1'::uuid),
                 ('00000000-0000-0000-0000-0000000250a2', '00000000-0000-0000-0000-0000000250b2')) v (u, s),
         generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000250f1', false), ('00000000-0000-0000-0000-0000000250f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000250d' || n)::uuid, true from generate_series(1, 5) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000250e1', '00000000-0000-0000-0000-0000000250a1',
   '00000000-0000-0000-0000-0000000250b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000250f1'),
  ('00000000-0000-0000-0000-0000000250e2', '00000000-0000-0000-0000-0000000250a2',
   '00000000-0000-0000-0000-0000000250b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000250f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000250c1', '00000000-0000-0000-0000-0000000250a1', '00000000-0000-0000-0000-0000000250b1', 'medico_base', 'Base Prueba A'),
  ('00000000-0000-0000-0000-0000000250c2', '00000000-0000-0000-0000-0000000250a1', '00000000-0000-0000-0000-0000000250b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000250c3', '00000000-0000-0000-0000-0000000250a2', '00000000-0000-0000-0000-0000000250b2', 'residente', 'Residente Prueba B');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  ('00000000-0000-0000-0000-0000000250c1', '00000000-0000-0000-0000-0000000250a1', '00000000-0000-0000-0000-0000000250b1', '99025001');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('00000000-0000-0000-0000-0000000250c2', '00000000-0000-0000-0000-0000000250a1', '00000000-0000-0000-0000-0000000250b1', 'R2'),
  ('00000000-0000-0000-0000-0000000250c3', '00000000-0000-0000-0000-0000000250a2', '00000000-0000-0000-0000-0000000250b2', 'R2');
insert into privado.pines (personal_id, hash, actualizado_en) values
  ('00000000-0000-0000-0000-0000000250c2', crypt('2501', gen_salt('bf', 4)), now());
-- Enlaces como los de la app: uno por persona (nombre fijo) y el de la computadora del piso.
create temp table tok as
  select app.crear_enlace_persona('00000000-0000-0000-0000-0000000250c1') as base_a,
         app.crear_enlace_persona('00000000-0000-0000-0000-0000000250c2') as res_a,
         app.crear_enlace_persona('00000000-0000-0000-0000-0000000250c3') as res_b,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000250b1') as piso_a;
select (app.canjear_enlace((select base_a from tok), '00000000-0000-0000-0000-0000000250d1', null, null)).id;
select (app.canjear_enlace((select res_a from tok), '00000000-0000-0000-0000-0000000250d2', null, null)).id;
select (app.canjear_enlace((select res_b from tok), '00000000-0000-0000-0000-0000000250d3', null, null)).id;
select (app.canjear_enlace((select piso_a from tok), '00000000-0000-0000-0000-0000000250d4', 'Piso', null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

select app.fecha_merida(now()) is not null;  -- calentar

-- ── 0. Privilegios: sin escritura directa en lo clínico ni en la estructura ──────
do $$
declare t text;
begin
  foreach t in array array['estancias', 'pacientes', 'cirugias', 'incapacidades', 'cat_procedimientos',
                           'cat_servicios_interconsulta', 'estancia_esperada', 'metas_tiempo', 'servicios',
                           'unidades', 'turnos', 'salidas_de_unidad', 'esperas_de_cama', 'pendientes',
                           'laboratorios', 'valoraciones', 'camas'] loop
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t || ' INSERT';
    assert not has_any_column_privilege('authenticated', 'public.' || t, 'INSERT'), t || ' INSERT por columna';
    assert not has_any_column_privilege('authenticated', 'public.' || t, 'UPDATE'), t || ' UPDATE por columna';
  end loop;
  assert not exists (select from pg_policy where polrelid = 'public.estancias'::regclass and polcmd in ('w', 'a', '*')),
    'sin política de escritura en estancias';
  assert not has_column_privilege('authenticated', 'public.personal', 'tipo', 'UPDATE'), 'el tipo va por función';
  assert not has_table_privilege('authenticated', 'public.personal', 'INSERT'), 'altas por función';
  assert not has_column_privilege('authenticated', 'public.configuracion_servicio', 'membrete', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.notificaciones', 'resuelta_en', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.sesiones_dispositivo', 'etiqueta', 'UPDATE');
end $$;

-- ── 1. Pacientes de A (residente A) y de B (residente B), por las funciones ─────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000250d2');
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('a1', pg_temp.ingresar('Uno A', '2500000001', '101'));
  perform pg_temp.guardar('a2', pg_temp.ingresar('Dos A', '2500000002', '102'));
  perform pg_temp.guardar('a3', pg_temp.ingresar('Tres A', '2500000003', null));
  -- La reproducción de la auditoría: sale de la unidad guardando su cama.
  r := app.fn_sale_de_unidad(pg_temp.k('a1'), 'HGZ de prueba', 'estudio', null, now() - interval '30 minutes',
                             gen_random_uuid(), true);
  assert r ->> 'cama' = '101' and r -> 'cama_liberada' = 'null'::jsonb, r::text;
  perform pg_temp.guardar('sa1', (r ->> 'id')::uuid);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000250d3');
do $$
begin
  perform pg_temp.guardar('b1', pg_temp.ingresar('Uno B', '2500000011', '101'));
end $$;
reset role;
create temp table huella as select pg_temp.huella_b() as antes;
grant select on huella to authenticated;

-- ── 2. Cada papel de A: nada directo (lo suyo ni lo de B) ───────────────────────
-- Computadora del piso desbloqueada por la residente de A.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000250d4');
select (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000250c2', null, '2501')).resultado = 'ok';
do $$
declare
  quien uuid;
  consulta text;
  e uuid;
begin
  foreach quien in array array['00000000-0000-0000-0000-0000000250f1',   -- jefe A
                               '00000000-0000-0000-0000-0000000250d1',   -- médico de base A
                               '00000000-0000-0000-0000-0000000250d2',   -- residente A
                               '00000000-0000-0000-0000-0000000250d4']::uuid[] loop  -- piso A
    perform pg_temp.como(quien);
    assert app.servicio_id() = '00000000-0000-0000-0000-0000000250b1', 'sesión vigente de A: ' || quien;
    foreach e in array array[pg_temp.k('a1'), pg_temp.k('b1')] loop
      foreach consulta in array array[
        -- Lo de la auditoría: cama, estado y traslado sin sus funciones.
        format($q$update public.estancias set cama = null where id = %L$q$, e),
        format($q$update public.estancias set cama = '103' where id = %L$q$, e),
        format($q$update public.estancias set estado = 'listo_para_alta', estado_manual = true where id = %L$q$, e),
        format($q$update public.estancias set envio_tercer_nivel = true where id = %L$q$, e),
        format($q$update public.estancias set grave = true, grave_motivo = 'x' where id = %L$q$, e),
        format($q$update public.estancias set diagnostico_texto = 'x', comorbilidades = '{}' where id = %L$q$, e),
        format($q$update public.estancias set egreso_en = now(), egreso_tipo = 'alta' where id = %L$q$, e),
        format($q$update public.pacientes set nss = '2500000099' where id = (select paciente_id from public.estancias where id = %L)$q$, e),
        format($q$insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen)
                  select unidad_id, servicio_id, paciente_id, id, 'piso' from public.estancias where id = %L$q$, e)
      ] loop
        assert pg_temp.error_de(consulta) like '42501:%', format('%s pudo: %s', quien, consulta);
      end loop;
    end loop;
    foreach consulta in array array[
      $q$insert into public.pacientes (unidad_id, servicio_id, nombre_completo, provisional)
         values ('00000000-0000-0000-0000-0000000250a1', '00000000-0000-0000-0000-0000000250b1', 'Directo', true)$q$,
      $q$insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
         select unidad_id, servicio_id, id, 'riesgo_trabajo', current_date from public.pacientes limit 1$q$,
      $q$update public.servicios set activo = false$q$,
      $q$update public.unidades set nombre = 'Otra'$q$,
      $q$update public.cat_procedimientos set activo = false$q$,
      $q$update public.metas_tiempo set horas_rojo = 1$q$,
      $q$update public.turnos set cerrado_en = now()$q$,
      $q$update public.configuracion_servicio set membrete = '{}'$q$,
      $q$update public.personal set tipo = 'medico_base'$q$,
      $q$update public.sesiones_dispositivo set etiqueta = 'x'$q$,
      $q$update public.notificaciones set resuelta_en = now()$q$
    ] loop
      assert pg_temp.error_de(consulta) like '42501:%', format('%s pudo: %s', quien, consulta);
    end loop;
  end loop;
end $$;

-- La reproducción de la auditoría ya no deja la cama libre a escondidas.
reset role;
do $$
begin
  assert (pg_temp.e(pg_temp.k('a1'))).cama = '101', 'la cama guardada sigue apartada';
  assert not (app.camas_libres('00000000-0000-0000-0000-0000000250b1') ? '101');
  assert (select cama_liberada from public.salidas_de_unidad where id = pg_temp.k('sa1')) is null;
end $$;

-- ── 3. Los flujos siguen por sus funciones ──────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000250d2');
do $$
declare r jsonb;
begin
  perform app.fn_cambiar_cama(pg_temp.k('a2'), '103');
  assert (pg_temp.e(pg_temp.k('a2'))).cama = '103';
  perform app.fn_cambiar_estado(pg_temp.k('a2'), 'en_evolucion', 'Vigilancia');
  assert (pg_temp.e(pg_temp.k('a2'))).estado = 'en_evolucion';
  perform app.fn_marcar_grave(pg_temp.k('a2'), true, 'Choque');
  assert (pg_temp.e(pg_temp.k('a2'))).grave;
  perform app.fn_envio_tercer_nivel(pg_temp.k('a2'), true, now(), 'F-250');
  assert (pg_temp.e(pg_temp.k('a2'))).envio_tercer_nivel;
  -- Fuera de la unidad: liberar después y regresar.
  r := app.fn_liberar_cama_fuera(pg_temp.k('a1'));
  assert r ->> 'cama_liberada' = '101', r::text;
  assert (pg_temp.e(pg_temp.k('a1'))).cama is null;
  r := app.fn_regreso_a_unidad(pg_temp.k('a1'), null, null, '101');
  assert r ->> 'cierre' = 'regreso' and (pg_temp.e(pg_temp.k('a1'))).cama = '101', r::text;
  -- Sin cama: dónde espera.
  perform app.fn_espera_cama(pg_temp.k('a3'), 'Pasillo de urgencias');
  assert (select detalle from public.esperas_de_cama where estancia_id = pg_temp.k('a3') and hasta is null)
         = 'Pasillo de urgencias';
  -- Egreso y deshacer.
  r := app.fn_egresar_censo(pg_temp.k('a2'), 'alta', 'propios_medios', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean, r::text;
  perform app.fn_deshacer_egreso(pg_temp.k('a2'));
  assert (pg_temp.e(pg_temp.k('a2'))).egreso_en is null;
end $$;

-- La computadora del piso también captura (a nombre de quien la desbloqueó).
select pg_temp.como('00000000-0000-0000-0000-0000000250d4');
do $$
begin
  perform app.fn_cambiar_estado(pg_temp.k('a3'), 'en_evolucion', 'Desde el piso');
  assert (pg_temp.e(pg_temp.k('a3'))).estado = 'en_evolucion';
end $$;

-- ── 4. La jefatura: lo que la app escribe directo sigue sirviendo, solo en A ─────
select pg_temp.como('00000000-0000-0000-0000-0000000250f1');
do $$
begin
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 5$q$) = 1;
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Residente Prueba A.'
    where id = '00000000-0000-0000-0000-0000000250c2'$q$) = 1;
  assert pg_temp.filas($q$update public.residentes set grado = 'R3'
    where personal_id = '00000000-0000-0000-0000-0000000250c2'$q$) = 1;
  assert pg_temp.filas($q$update public.medicos_base set turno = 'matutino'
    where personal_id = '00000000-0000-0000-0000-0000000250c1'$q$) = 1;
  -- Los datos de las personas, también por su función (1336).
  perform app.fn_editar_persona('00000000-0000-0000-0000-0000000250c2', 'nombre_completo', 'Residente Prueba A..');
  perform app.fn_editar_persona('00000000-0000-0000-0000-0000000250c2', 'grado', 'R4');
  perform app.fn_editar_persona('00000000-0000-0000-0000-0000000250c1', 'turno', 'vespertino');
  assert (select nombre_completo from public.personal where id = '00000000-0000-0000-0000-0000000250c2') = 'Residente Prueba A..'
     and (select grado from public.residentes where personal_id = '00000000-0000-0000-0000-0000000250c2') = 'R4'
     and (select turno from public.medicos_base where personal_id = '00000000-0000-0000-0000-0000000250c1') = 'vespertino';
  -- Lo permitido no alcanza a B.
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 1
    where servicio_id = '00000000-0000-0000-0000-0000000250b2'$q$) = 0;
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Tomado'
    where id = '00000000-0000-0000-0000-0000000250c3'$q$) = 0;
  assert pg_temp.filas($q$update public.residentes set grado = 'R1'
    where personal_id = '00000000-0000-0000-0000-0000000250c3'$q$) = 0;
  assert pg_temp.error_de($q$select app.fn_editar_persona('00000000-0000-0000-0000-0000000250c3',
    'nombre_completo', 'Tomado')$q$) like 'P0002:%';
  assert pg_temp.error_de($q$select app.fn_editar_persona('00000000-0000-0000-0000-0000000250c3', 'grado', 'R1')$q$)
    like 'P0002:%';
end $$;
-- Médico de base y residente: ni lo de la jefatura.
select pg_temp.como('00000000-0000-0000-0000-0000000250d1');
do $$
begin
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 9$q$) = 0;
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Yo mismo'$q$) = 0;
  assert pg_temp.error_de($q$select app.fn_editar_persona('00000000-0000-0000-0000-0000000250c1',
    'nombre_completo', 'Yo mismo')$q$) like '42501:%';
end $$;

-- ── 5. La vecina, intacta ──────────────────────────────────────────────────────
reset role;
do $$
begin
  assert pg_temp.huella_b() = (select antes from huella), 'algo de B cambió';
  assert (pg_temp.e(pg_temp.k('b1'))).cama = '101';
end $$;

rollback;
