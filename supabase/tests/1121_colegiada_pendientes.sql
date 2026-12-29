-- Pruebas de 1121 (E4K: las cirugías pendientes de programar de cada servicio del hospital en la
-- colegiada). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica). Médicos de la
--   colegiada: ca y c2 (Urología), c3 (Cirugía general); asistente ce; proveedor cb; kiosko.
--   Salas: S2 colegiada; S3 fija de Urología (su tramo propio); S4 fija de Ortopedia que no se
--   ofrece; S5 fija de Ginecología que ofrece sus huecos (disponible).
--   Ciclos: A7 (semana L+7) cerrado; A8 (semana L+14) en la carga.
--   B (a2): Ortopedia B (b2), la vecina, con su colegiada en la carga y su médico de Urología cf.
-- 0. Forma: RLS forzada, sin lectura ni escritura directa, internas sin ejecución, ninguna función
--    recibe unidad ni servicio, en vivo y auditada.
-- 1. NSS de exactamente 10 dígitos y agregado de Piso; la edad sale sola del agregado (también en
--    el formulario corto del tablero).
-- 2. La lista es del servicio del hospital: Urología la ve y la edita entera; Cirugía general no.
-- 3. Quitar y deshacer; lo quitado no se programa.
-- 4. Programar: tramo propio programada; colegiada y disponible, propuesta; ajeno no; nada se
--    encima; regresar a pendientes (con sus días de espera); idempotente.
-- 5. Tras el cierre: en sala colegiada se pide al moderador; aprobada → programada.
-- 6. El moderador las lee todas y no escribe; sin sesión, asistente, kiosko y proveedor nada.
-- 7. La vecina no ve ni toca nada de A.
-- 8. Huella.
begin;
\ir lib/computadora_del_piso.sql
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001121' || n)::uuid $$;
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
create temp table dias (unidad text primary key, hoy date, lunes date, zona text);
create or replace function pg_temp.lunes(unidad text) returns date language sql stable as $$ select d.lunes from dias d where d.unidad = lunes.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.pend(id uuid) returns public.colegiada_pendientes
language sql security definer as $$ select * from public.colegiada_pendientes where colegiada_pendientes.id = pend.id $$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
-- El formulario corto de la prueba (datos ficticios).
create or replace function pg_temp.corta(paciente text, duracion integer, extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', '9800001121', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía percutánea',
                            'cirujano', 'Dr. Prueba Urólogo', 'duracion_min', duracion) || extra
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1121', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1121', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))),
                        app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['da', 'd2', 'd3', 'de', 'db', 'df', 'd7']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Dos', null),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Cirugía General Uno', null),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Asistente Almacén', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Urología Vecina', null);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Cirugía general'),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Almacén'),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('d2'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('c2'), true, false, 'pin', true),
  (pg_temp.u('d3'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('c3'), true, false, 'pin', true),
  (pg_temp.u('de'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ce'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true),
  (pg_temp.u('df'), pg_temp.u('b2'), pg_temp.u('a2'), 'colegiada', pg_temp.u('cf'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'kiosko'), pg_temp.u('d7'), null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.colegiada_pendientes'::regclass);
  foreach f in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
    assert not has_table_privilege('authenticated', 'public.colegiada_pendientes', f), f;
    assert not has_table_privilege('anon', 'public.colegiada_pendientes', f), f;
  end loop;
  assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = 'public.colegiada_pendientes'::regclass);
  assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = 'public.colegiada_pendientes'::regclass);
  assert exists (select from pg_policy where polrelid = 'public.colegiada_pendientes'::regclass
                  and pg_get_expr(polqual, polrelid) like '%unidad_quirofano()%');
  foreach f in array array['app.colegiada_pendientes_quien()',
                           'app.colegiada_pendiente_tomar(uuid, uuid, uuid, integer)',
                           'app.colegiada_pendiente_libre(public.colegiada_pendientes)',
                           'app.colegiada_pendiente_corta(public.colegiada_pendientes, integer)',
                           'app.colegiada_pendiente_json(public.colegiada_pendientes)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_anotar_pendiente', 'fn_editar_pendiente', 'fn_quitar_pendiente',
                                          'fn_restaurar_pendiente', 'fn_programar_pendiente', 'fn_solicitar_pendiente',
                                          'fn_regresar_a_pendientes', 'colegiada_mis_pendientes',
                                          'colegiada_pendientes_de_todos')
                        and exists (select from unnest(p.proargnames) a
                                     where a in ('p_unidad', 'p_servicio', 'p_anfitrion', 'p_servicio_hospital')));
end $$;

-- ── Hospital: A y B los estrenan sus jefes ─────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2'), null));
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3', 'fija', pg_temp.sh('a1', 'URO')), null));
  perform pg_temp.guardar('s4', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 4', 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.guardar('s5', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 5', 'fija', pg_temp.sh('a1', 'GyO'),
                                                                           'ofrece_huecos', true), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;
do $$
declare
  l date := pg_temp.lunes('a1');
  lb date := pg_temp.lunes('a2');
begin
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                       limite_en, cerrada_en, cerrada_por)
  select pg_temp.u('a7'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, l + 7, daterange(l + 7, l + 14),
         now() - interval '3 days', now() - interval '2 days', now() - interval '2 days' + interval '3 hours',
         now() - interval '2 days' + interval '1 hour', pg_temp.u('e1')
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('a8'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, l + 14, daterange(l + 14, l + 21),
         now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('b8'), pg_temp.u('a2'), pg_temp.u('b2'), j.id, lb + 14, daterange(lb + 14, lb + 21),
         now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a2') and j.quitada_en is null;
end $$;

set local role authenticated;

-- ── 1. NSS, agregado y edad ────────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  huella text;
  l date := pg_temp.lunes('a1') + 14;
begin
  perform pg_temp.como(pg_temp.u('da'));
  huella := app.quirofano_version(l, l + 6);
  -- NSS: 11 dígitos (con verificador) o 9 no; agregado mal o con año futuro no.
  assert pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)', pg_temp.corta('Paciente Uno', 90, '{"nss": "98000011210"}')))
         like '22023: Revisa el NSS%';
  assert pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)', pg_temp.corta('Paciente Uno', 90, '{"nss": "980000112"}')))
         like '22023: Revisa el NSS%';
  assert pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)', pg_temp.corta('Paciente Uno', 90, '{"agregado": "1X1990"}')))
         like '22023: Revisa el agregado%';
  assert pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)',
           pg_temp.corta('Paciente Uno', 90, jsonb_build_object('agregado', '1F' || (extract(year from now())::int + 1) || 'OR'))))
         like '22023: Revisa el agregado%';
  -- Sin edad: sale sola del agregado. Con sangre y material.
  r := app.fn_anotar_pendiente(pg_temp.corta('Paciente Uno', 90, '{"nss": "98000-01121", "material": true,
                                 "material_texto": "Asa bipolar", "sangre": {"paquetes": 2, "tipo": "O-"}}'), pg_temp.u('91'));
  assert not (r ->> 'repetido')::boolean, r::text;
  perform pg_temp.guardar('p1', (r ->> 'id')::uuid);
  assert (pg_temp.pend(pg_temp.k('p1'))).edad = extract(year from now())::int - 1980;
  assert (pg_temp.pend(pg_temp.k('p1'))).nss = '9800001121';
  assert (pg_temp.pend(pg_temp.k('p1'))).servicio_hospital_id = pg_temp.sh('a1', 'URO');
  assert (pg_temp.pend(pg_temp.k('p1'))).servicio_id = pg_temp.u('b1'), 'del anfitrión';
  -- Idempotente por clave.
  assert (app.fn_anotar_pendiente(pg_temp.corta('Paciente Uno', 90), pg_temp.u('91')) ->> 'id')::uuid = pg_temp.k('p1');
  -- Con edad a mano, se respeta.
  r := app.fn_anotar_pendiente(pg_temp.corta('Paciente Dos', 60, '{"edad": 47}'));
  perform pg_temp.guardar('p2', (r ->> 'id')::uuid);
  assert (pg_temp.pend(pg_temp.k('p2'))).edad = 47;
  r := app.fn_anotar_pendiente(pg_temp.corta('Paciente Tres', 120));
  perform pg_temp.guardar('p3', (r ->> 'id')::uuid);
  -- La huella cambia (el cajón del tablero se refresca).
  assert app.quirofano_version(l, l + 6) <> huella;
  -- La lista: tres pendientes, anotadas hoy por él, cero días de espera.
  r := app.colegiada_mis_pendientes();
  assert jsonb_array_length(r -> 'pendientes') = 3, r::text;
  assert (r ->> 'anotadas_hoy')::int = 3, r::text;
  assert r -> 'servicio' ->> 'abreviatura' = 'URO', r::text;
  assert (r -> 'pendientes' -> 0 ->> 'dias')::int = 0, r::text;
  assert r -> 'pendientes' -> 0 -> 'sangre' ->> 'tipo' = 'O-', r::text;
  -- El formulario corto del tablero aplica la misma regla.
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)',
           pg_temp.corta('Paciente Cuatro', 60, '{"nss": "98000011210"}'), pg_temp.k('s2'), pg_temp.t('a1', l, 900)))
         like '22023: Revisa el NSS%';
end $$;

-- ── 2. La lista es del servicio del hospital ───────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  -- El otro médico de Urología ve las mismas y las edita.
  perform pg_temp.como(pg_temp.u('d2'));
  r := app.colegiada_mis_pendientes();
  assert jsonb_array_length(r -> 'pendientes') = 3, r::text;
  assert (r ->> 'anotadas_hoy')::int = 0, r::text;
  r := app.fn_editar_pendiente(pg_temp.k('p2'), pg_temp.corta('Paciente Dos Editado', 75, '{"edad": 48}'),
                               (pg_temp.pend(pg_temp.k('p2'))).version);
  assert (pg_temp.pend(pg_temp.k('p2'))).paciente_nombre = 'Paciente Dos Editado';
  assert (pg_temp.pend(pg_temp.k('p2'))).duracion_min = 75;
  assert (pg_temp.pend(pg_temp.k('p2'))).anotada_por = pg_temp.u('ca'), 'no cambia quién la anotó';
  -- Versión vieja: conflicto.
  assert pg_temp.error_de(format('select app.fn_editar_pendiente(%L, %L, 1)', pg_temp.k('p2'),
           pg_temp.corta('Paciente Dos', 75))) like 'PT409:%';
  -- Cirugía general no las ve ni las toca.
  perform pg_temp.como(pg_temp.u('d3'));
  r := app.colegiada_mis_pendientes();
  assert jsonb_array_length(r -> 'pendientes') = 0 and r -> 'servicio' ->> 'abreviatura' = 'CG', r::text;
  assert pg_temp.error_de(format('select app.fn_editar_pendiente(%L, %L)', pg_temp.k('p1'), pg_temp.corta('X Y Z', 60))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_quitar_pendiente(%L)', pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_restaurar_pendiente(%L)', pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p1'), pg_temp.k('s2'),
           pg_temp.t('a1', pg_temp.lunes('a1') + 14, 480))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_solicitar_pendiente(%L, %L, %L, 60, %L)', pg_temp.k('p1'), pg_temp.k('s2'),
           pg_temp.t('a1', pg_temp.lunes('a1') + 8, 480), 'Motivo')) like 'P0002:%';
  -- Sin lectura directa.
  assert pg_temp.error_de('select count(*) from public.colegiada_pendientes') like '42501:%';
end $$;

-- ── 3. Quitar y deshacer ───────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_quitar_pendiente(pg_temp.k('p3'));
  assert (pg_temp.pend(pg_temp.k('p3'))).estado = 'quitada';
  assert jsonb_array_length(app.colegiada_mis_pendientes() -> 'pendientes') = 2;
  -- Lo quitado no se programa ni se edita.
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p3'), pg_temp.k('s3'),
           pg_temp.t('a1', pg_temp.lunes('a1') + 14, 480))) = 'P0001: Esa cirugía ya se quitó de tus pendientes';
  assert pg_temp.error_de(format('select app.fn_editar_pendiente(%L, %L)', pg_temp.k('p3'), pg_temp.corta('Paciente Tres', 60)))
         = 'P0001: Esa cirugía ya se quitó de tus pendientes';
  -- Deshacer: vuelve, y otra vez se quita (para lo que sigue queda quitada).
  perform app.fn_restaurar_pendiente(pg_temp.k('p3'));
  assert (pg_temp.pend(pg_temp.k('p3'))).estado = 'pendiente';
  assert jsonb_array_length(app.colegiada_mis_pendientes() -> 'pendientes') = 3;
  perform app.fn_quitar_pendiente(pg_temp.k('p3'));
end $$;

-- ── 4. Programar y regresar ────────────────────────────────────────────────────────────────────
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  r jsonb;
  m jsonb;
  dias integer;
begin
  perform pg_temp.como(pg_temp.u('da'));
  -- Su tramo propio (Sala 3, fija de Urología): programada, con la duración que se eligió.
  r := app.fn_programar_pendiente(pg_temp.k('p1'), pg_temp.k('s3'), pg_temp.t('a1', l, 480), 120, null, pg_temp.u('92'));
  assert r ->> 'estado' = 'programada' and not (r ->> 'repetido')::boolean, r::text;
  perform pg_temp.guardar('g1', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.pend(pg_temp.k('p1'))).estado = 'programada';
  assert (pg_temp.pend(pg_temp.k('p1'))).programacion_id = pg_temp.k('g1');
  assert (pg_temp.prog(pg_temp.k('g1'))).servicio_hospital_id = pg_temp.sh('a1', 'URO');
  assert (pg_temp.prog(pg_temp.k('g1'))).fin - (pg_temp.prog(pg_temp.k('g1'))).inicio = interval '120 minutes';
  -- Idempotente por clave.
  assert (app.fn_programar_pendiente(pg_temp.k('p1'), pg_temp.k('s3'), pg_temp.t('a1', l, 480), 120, null,
                                     pg_temp.u('92')) ->> 'repetido')::boolean;
  -- Ya en el tablero: no se vuelve a programar.
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p1'), pg_temp.k('s3'),
           pg_temp.t('a1', l + 1, 480))) = 'P0001: Esa cirugía ya está en el tablero';
  -- Nada se encima: el mismo horario de la Sala 3.
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p2'), pg_temp.k('s3'),
           pg_temp.t('a1', l, 540))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  -- Tramo de otro servicio que no se ofrece: no.
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p2'), pg_temp.k('s4'),
           pg_temp.t('a1', l, 480))) = 'P0001: Ese turno es de otro servicio y no se ofrece';
  -- Hueco disponible (Ginecología lo ofrece): propuesta.
  r := app.fn_programar_pendiente(pg_temp.k('p2'), pg_temp.k('s5'), pg_temp.t('a1', l, 480));
  assert r ->> 'estado' = 'propuesta', r::text;
  perform pg_temp.guardar('g2', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('g2'))).ciclo_id = pg_temp.u('a8');
  m := app.colegiada_mis_pendientes();
  assert jsonb_array_length(m -> 'pendientes') = 0, m::text;
  assert jsonb_array_length(m -> 'en_tablero') = 2, m::text;
  assert exists (select from jsonb_array_elements(m -> 'en_tablero') e
                  where (e ->> 'programacion_id')::uuid = pg_temp.k('g1') and e ->> 'tramo' = 'propio'
                    and (e ->> 'inicio_min')::int = 480 and (e ->> 'pendiente_id')::uuid = pg_temp.k('p1')), m::text;
  -- Regresar a pendientes: la misma pendiente (con sus días), y el lugar queda libre.
  reset role;
  -- (la fecha de anotación no se cambia nunca; aquí, sin disparadores, para simular la espera)
  set local session_replication_role = replica;
  update public.colegiada_pendientes set creado_en = now() - interval '5 days' where id = pg_temp.k('p2');
  set local session_replication_role = origin;
  set local role authenticated;
  perform pg_temp.como(pg_temp.u('d2'));
  r := app.fn_regresar_a_pendientes(pg_temp.k('g2'));
  assert (r ->> 'pendiente_id')::uuid = pg_temp.k('p2'), r::text;
  assert (pg_temp.pend(pg_temp.k('p2'))).estado = 'pendiente' and (pg_temp.pend(pg_temp.k('p2'))).programacion_id is null;
  assert (pg_temp.prog(pg_temp.k('g2'))).liberada_en is not null;
  select (e ->> 'dias')::int into dias from jsonb_array_elements(app.colegiada_mis_pendientes() -> 'pendientes') e
   where (e ->> 'id')::uuid = pg_temp.k('p2');
  assert dias between 4 and 6, dias::text;
  -- Sala colegiada en la carga: propuesta.
  r := app.fn_programar_pendiente(pg_temp.k('p2'), pg_temp.k('s2'), pg_temp.t('a1', l, 600));
  assert r ->> 'estado' = 'propuesta', r::text;
  perform pg_temp.guardar('g3', (r ->> 'programacion_id')::uuid);
  -- Una cargada con el formulario corto también regresa (nace su pendiente).
  r := app.fn_cargar_colegiada(pg_temp.corta('Paciente Cinco', 60, '{"edad": 30}'), pg_temp.k('s3'), pg_temp.t('a1', l + 1, 480));
  r := app.fn_regresar_a_pendientes((r ->> 'programacion_id')::uuid);
  assert (pg_temp.pend((r ->> 'pendiente_id')::uuid)).paciente_nombre = 'Paciente Cinco';
  assert (pg_temp.pend((r ->> 'pendiente_id')::uuid)).duracion_min = 60;
  perform pg_temp.guardar('p5', (r ->> 'pendiente_id')::uuid);
  -- Cirugía general no regresa una de Urología.
  perform pg_temp.como(pg_temp.u('d3'));
  assert pg_temp.error_de(format('select app.fn_regresar_a_pendientes(%L)', pg_temp.k('g1'))) like 'P0002:%';
end $$;

-- ── 5. Tras el cierre ──────────────────────────────────────────────────────────────────────────
do $$
declare
  l date := pg_temp.lunes('a1') + 7;
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  -- En sala colegiada ya no se carga directo: la regla de la fase lo dice.
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p5'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 1, 480))) like 'P0001:%';
  -- Su tramo propio sí, siempre.
  r := app.fn_programar_pendiente(pg_temp.k('p5'), pg_temp.k('s3'), pg_temp.t('a1', l + 1, 480));
  assert r ->> 'estado' = 'programada', r::text;
  perform app.fn_regresar_a_pendientes((r ->> 'programacion_id')::uuid);
  -- Se pide al moderador: queda solicitada (no se edita, quita ni programa hasta que conteste).
  r := app.fn_solicitar_pendiente(pg_temp.k('p5'), pg_temp.k('s2'), pg_temp.t('a1', l + 1, 480), 60, 'Paciente prioritario',
                                  pg_temp.u('93'));
  perform pg_temp.guardar('so', (r ->> 'id')::uuid);
  assert (pg_temp.pend(pg_temp.k('p5'))).solicitud_id = pg_temp.k('so');
  assert (app.fn_solicitar_pendiente(pg_temp.k('p5'), pg_temp.k('s2'), pg_temp.t('a1', l + 1, 480), 60, 'Otra vez',
                                     pg_temp.u('93')) ->> 'repetido')::boolean;
  assert pg_temp.error_de(format('select app.fn_quitar_pendiente(%L)', pg_temp.k('p5')))
         = 'P0001: Esa cirugía ya tiene una solicitud por resolver';
  assert exists (select from jsonb_array_elements(app.colegiada_mis_pendientes() -> 'pendientes') e
                  where (e ->> 'id')::uuid = pg_temp.k('p5') and (e ->> 'solicitada')::boolean);
  -- El moderador la aprueba: la pendiente queda programada en ese lugar.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_resolver_cambio(pg_temp.k('so'), true);
  assert (pg_temp.pend(pg_temp.k('p5'))).estado = 'programada', (pg_temp.pend(pg_temp.k('p5')))::text;
  assert (pg_temp.prog((pg_temp.pend(pg_temp.k('p5'))).programacion_id)).sala_id = pg_temp.k('s2');
end $$;

-- ── 6. El moderador lee todo y no escribe; los demás, nada ───────────────────────────────────
do $$
declare
  r jsonb;
  q record;
begin
  perform pg_temp.como(pg_temp.u('d3'));
  perform app.fn_anotar_pendiente(pg_temp.corta('Paciente General', 60));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- (Urología ya acomodó todas las suyas: solo Cirugía general tiene pendientes.)
  r := app.colegiada_pendientes_de_todos();
  assert jsonb_array_length(r) = 1 and r -> 0 -> 'servicio' ->> 'abreviatura' = 'CG', r::text;
  assert (select count(*) from jsonb_array_elements(r) g, jsonb_array_elements(g -> 'pendientes')) = 1, r::text;
  assert pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)', pg_temp.corta('Paciente Seis', 60))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_editar_pendiente(%L, %L)', pg_temp.k('p2'), pg_temp.corta('X Y Z', 60))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_quitar_pendiente(%L)', pg_temp.k('p2'))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p2'), pg_temp.k('s2'),
           pg_temp.t('a1', pg_temp.lunes('a1') + 15, 480))) like '42501:%';
  assert pg_temp.error_de('select app.colegiada_mis_pendientes()') like '42501:%';
  -- Los médicos no leen las de todos.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de('select app.colegiada_pendientes_de_todos()') like '42501:%';
  -- Asistente, proveedor, kiosko y sin sesión: nada.
  for q in select * from (values ('de'), ('db'), ('d7'), (null)) v (quien) loop
    perform pg_temp.como(case when q.quien is null then null else pg_temp.u(q.quien) end);
    assert pg_temp.error_de('select app.colegiada_mis_pendientes()') like '42501:%', coalesce(q.quien, 'sin sesión');
    assert pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)', pg_temp.corta('Paciente Siete', 60))) like '42501:%',
           coalesce(q.quien, 'sin sesión');
    assert pg_temp.error_de(format('select app.fn_quitar_pendiente(%L)', pg_temp.k('p2'))) like '42501:%',
           coalesce(q.quien, 'sin sesión');
    assert pg_temp.error_de('select app.colegiada_pendientes_de_todos()') like '42501:%', coalesce(q.quien, 'sin sesión');
  end loop;
end $$;

-- ── 7. La vecina no ve ni toca nada de A ───────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('df'));
  r := app.colegiada_mis_pendientes();
  assert jsonb_array_length(r -> 'pendientes') = 0 and jsonb_array_length(r -> 'en_tablero') = 0, r::text;
  assert r -> 'servicio' ->> 'id' = pg_temp.sh('a2', 'URO')::text, r::text;
  assert pg_temp.error_de(format('select app.fn_editar_pendiente(%L, %L)', pg_temp.k('p2'), pg_temp.corta('X Y Z', 60))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_quitar_pendiente(%L)', pg_temp.k('p2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_restaurar_pendiente(%L)', pg_temp.k('p3'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_programar_pendiente(%L, %L, %L)', pg_temp.k('p2'), pg_temp.k('sb'),
           pg_temp.t('a2', pg_temp.lunes('a2') + 14, 480))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_regresar_a_pendientes(%L)', pg_temp.k('g1'))) like 'P0002:%';
  -- Su propia pendiente queda en B; A no la ve.
  perform app.fn_anotar_pendiente(pg_temp.corta('Paciente Vecina', 60));
  assert jsonb_array_length(app.colegiada_mis_pendientes() -> 'pendientes') = 1;
  perform pg_temp.como(pg_temp.u('da'));
  assert not exists (select from jsonb_array_elements(app.colegiada_mis_pendientes() -> 'pendientes') e
                      where e ->> 'paciente' = 'Paciente Vecina');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from jsonb_array_elements(app.colegiada_pendientes_de_todos()) g,
                                 jsonb_array_elements(g -> 'pendientes') e
                      where e ->> 'paciente' = 'Paciente Vecina');
end $$;
reset role;

-- Todas las pendientes de la prueba son de su unidad y su servicio del hospital.
do $$
begin
  assert not exists (select from public.colegiada_pendientes c
                       join public.servicios_hospital h on h.id = c.servicio_hospital_id
                      where h.unidad_id <> c.unidad_id);
end $$;

rollback;
