-- Pruebas de 0985–0989 (Quirófano, etapa 4, Q4B: tablero colegiado y moderador). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica), suplente c4, médico de
--   base c5, residente c6; Cirugía A (b3, servicio inquilino de Argus): jefa e3 y médico de base c9;
--   moderador nombrado sin jefatura c7 (médico de base de Cirugía A con cuenta); médico de la
--   colegiada ca (Urología) y asistente ce (Almacén); proveedor cb.
--   B (a2): Ortopedia B (b2), la vecina, con su quirófano, su sala, una cirugía y su colegiada.
-- Ciclos de A: A1 cubre la semana L+7 y ya se cerró; A2 cubre la semana L+14 y está en la carga.
-- 0. Forma: RLS forzada, lectura de la unidad para quien ve la colegiada, sin escritura directa,
--    auditoría, en vivo, internas sin ejecución, ningún parámetro de unidad ni servicio.
-- 1. Quién lee el tablero colegiado (y quién no): cada tipo de sesión; nunca la lista de listos.
-- 2. Carga preliminar: formulario corto (propuesta en colegiada y en hueco disponible; sala ajena no;
--    moderador a cualquier lugar con aviso), regla de oro sin DETAIL, fn_programar fija el ciclo, el
--    hospitalizado queda programado y trae cama y días para el aviso.
-- 3. En sesión: solo el moderador mueve (también fn_programar y fn_mover_programacion de «Mi
--    servicio» preguntan la fase), intercambiar y recorrer atómicos, compromisos, asistentes,
--    suspendidas a mano, revisión de la sesión pasada, panel y cierre con su resumen.
-- 4. Después del cierre: motivo obligatorio y «cambio posterior», solicitar cambio, aprobar y
--    rechazar, avisos.
-- 5. La vecina no ve ni toca nada de A (lectura y cada función con ids de A).
-- 6. Huella y aviso en vivo sin pacientes.
-- Ninguna prueba depende de la hora del día: las fechas salen del lunes de la unidad y las fases se
-- arman alrededor de now().
begin;
-- Desde la 1463 no se llaman con sesión: aquí se comprueban por dentro, con la sesión de quien mira.
create function pg_temp.tablero(p_desde date, p_hasta date) returns jsonb language sql security definer as
  $$ select app.tablero_colegiado(p_desde, p_hasta) $$;
create function pg_temp.panel(p uuid) returns jsonb language sql security definer as $$ select app.panel_colegiada(p) $$;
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
create or replace function pg_temp.detalle_de(consulta text) returns text
language plpgsql as $$
declare
  d text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics d = pg_exception_detail;
    return coalesce(d, '');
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
create temp table dias (unidad text primary key, hoy date, lunes date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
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
create or replace function pg_temp.sh_de(servicio text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h where h.servicio_argus_id = pg_temp.u(servicio) and h.quitado_en is null
$$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.posterior(prog uuid, motivo text default null) returns boolean
language sql security definer as $$
  select exists (select from public.programacion_cambios x where x.programacion_id = prog and x.tras_cierre_colegiada
                   and (posterior.motivo is null or x.motivo = posterior.motivo))
$$;
create or replace function pg_temp.avisado(destinatario uuid, servicio uuid, tipo text, titulo text default '%') returns boolean
language sql security definer as $$
  select exists (select from public.notificaciones n
                  where n.tipo = avisado.tipo and n.titulo like avisado.titulo
                    and (avisado.destinatario is null or n.destinatario_id = avisado.destinatario)
                    and (avisado.servicio is null or (n.servicio_id = avisado.servicio and n.destinatario_id is null)))
$$;
create or replace function pg_temp.estado(est uuid) returns text
language sql security definer as $$ select estado::text from public.estancias where id = est $$;
-- El formulario corto de la prueba.
create or replace function pg_temp.corta(paciente text, nss text, duracion integer, extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', nss, 'agregado', '1F1980OR', 'edad', 46,
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía percutánea',
                            'cirujano', 'Dr. Prueba Urólogo', 'duracion_min', duracion) || extra
$$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', pg_temp.hoy('a1'), null, null, gen_random_uuid(), null);
end $$;

-- Realtime: el de Supabase si está; si no, el sustituto (se va con el rollback).
do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb,
      event text, private boolean default false, inserted_at timestamptz not null default now());
    create function realtime.topic() returns text language sql stable
      as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private)
             values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_en_vivo_quirofano(), 'la política se instala con Realtime presente';
  end if;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))),
                        app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4', 'f7']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd9', 'db', 'dc', 'de']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Base Cirugía Nueve', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Urología', null),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Asistente Almacén', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '98000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '98000007'),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b3'), '98000009');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), d.hoy - 2, d.hoy + 60 from dias d where d.unidad = 'a1';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Almacén');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c9'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('de'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ce'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
-- Pacientes de consulta externa (cirugías en cola sembradas, como 900).
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800000013'), '1M1990OR', 'Externa Cirugía Uno'),
  (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800000021'), '1M1990OR', 'Externa Cirugía Dos'),
  (pg_temp.u('79'), pg_temp.u('a2'), pg_temp.u('b2'), app.normalizar_nss('9800000096'), '1M1990OR', 'Externa Vecina');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- El médico de la colegiada ca opera Urología. COSTURA con Q4C: su directorio (colegiada_personas)
-- reemplaza app.colegiada_servicio_de_persona; aquí se simula con la misma firma (se va con el rollback).
create or replace function app.colegiada_servicio_de_persona(p_unidad uuid, p_personal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = p_unidad and h.abreviatura = 'URO' and h.quitado_en is null
     and p_personal = '00000000-0000-0000-0000-0000000980ca'::uuid
$$;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['colegiada_compromisos', 'colegiada_asistencias', 'colegiada_suspendidas_mano',
                           'colegiada_solicitudes_cambio'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
    assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = ('public.' || t)::regclass), t;
    assert exists (select from pg_policy where polrelid = ('public.' || t)::regclass
                    and pg_get_expr(polqual, polrelid) like '%unidad_quirofano()%'
                    and pg_get_expr(polqual, polrelid) like '%ve_colegiada()%'), t;
  end loop;
  -- Lo interno no lo ejecuta la app.
  foreach f in array array['app.colegiada_sesion()', 'app.colegiada_directorio(uuid)',
                           'app.colegiada_lugar(uuid, uuid, timestamptz, uuid, boolean, boolean, text)',
                           'app.colegiada_tomar(uuid, uuid, integer, boolean, uuid, uuid)',
                           'app.colegiada_crear_corta(uuid, uuid, uuid, jsonb, uuid, timestamptz, jsonb, uuid, text, uuid)',
                           'app.colegiada_cirugia_vista(public.programaciones_quirofano, boolean, uuid, uuid, uuid)',
                           'app.colegiada_programar_cirugia(uuid, uuid, uuid, timestamptz, integer, uuid, text)',
                           'app.colegiada_resumen_cierre(public.colegiada_ciclos)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la app recibe unidad ni servicio.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_cargar_colegiada', 'fn_mover_colegiada', 'fn_intercambiar_colegiada',
                                          'fn_recorrer_colegiada', 'fn_cancelar_colegiada', 'fn_guardar_compromiso',
                                          'fn_anular_compromiso', 'fn_revisar_compromiso', 'fn_marcar_asistencia',
                                          'fn_anotar_suspendida', 'fn_anular_suspendida', 'fn_solicitar_cambio',
                                          'fn_resolver_cambio', 'tablero_colegiado', 'panel_colegiada')
                        and exists (select from unnest(p.proargnames) a
                                     where a in ('p_unidad', 'p_servicio', 'p_anfitrion', 'p_servicio_hospital')));
end $$;

-- ── Hospital: A lo estrena su jefe. Sala 2 colegiada; Sala 3 fija de Ginecología que ofrece sus
--    huecos; Sala 4 fija de Ortopedia que no se ofrece. B: su sala colegiada.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2'), null));
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3', 'fija', pg_temp.sh('a1', 'GyO'),
                                                                           'ofrece_huecos', true), null));
  perform pg_temp.guardar('s4', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 4', 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));
-- Ciclos de A: A1 (semana L+7) cerrado; A2 (semana L+14) en la carga. B: uno en la carga (semana L+14).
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
  -- Un compromiso de la junta pasada (A1) para revisar en esta.
  insert into public.colegiada_compromisos (id, unidad_id, servicio_id, ciclo_id, responsable_personal_id, texto, para_fecha)
  values (pg_temp.u('ac'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('a7'), pg_temp.u('ce'), 'Material listo', l + 8);
end $$;
-- Cirugías de consulta externa en cola: dos de Cirugía A (A), una de Ortopedia B (B).
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material) values
  (pg_temp.u('81'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'externa', 'en_cola', 'Hernia', 'Plastía', false),
  (pg_temp.u('82'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('72'), 'externa', 'en_cola', 'Colecistitis', 'Colecistectomía', false),
  (pg_temp.u('89'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('79'), 'externa', 'en_cola', 'Gonartrosis', 'Artroplastia', false);
-- Un paciente de Piso de Ortopedia A, listo (el residente lo ingresa y completa su protocolo).
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Piso Uno', '9800000039'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Piso Dos', '9800000047'));
  perform pg_temp.completar(pg_temp.k('p2'));
end $$;
reset role;
do $$
begin
  assert pg_temp.estado(pg_temp.k('p1')) = 'listo_para_programar', pg_temp.estado(pg_temp.k('p1'));
  assert pg_temp.estado(pg_temp.k('p2')) = 'listo_para_programar', pg_temp.estado(pg_temp.k('p2'));
end $$;

-- ── 1. Quién lee el tablero colegiado ───────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  r record;
  t jsonb;
begin
  for r in select * from (values
      ('cuenta', 'f1', true, true), ('cuenta', 'f4', false, true), ('cuenta', 'f3', false, true),
      ('cuenta', 'f7', true, false), ('como', 'dc', false, false), ('como', 'de', false, false))
      v (via, quien, moderador, listos) loop
    if r.via = 'cuenta' then perform pg_temp.cuenta(pg_temp.u(r.quien)); else perform pg_temp.como(pg_temp.u(r.quien)); end if;
    t := pg_temp.tablero(l, l + 6);
    assert (t ->> 'estrenado')::boolean, r.quien || ' ' || t::text;
    assert (t -> 'sesion' ->> 'moderador')::boolean = r.moderador, r.quien || ' ' || (t -> 'sesion')::text;
    assert (t -> 'sesion' ->> 'listos')::boolean = r.listos, r.quien || ' ' || (t -> 'sesion')::text;
    -- Todas las salas de la unidad (y ninguna de B).
    assert jsonb_array_length(t -> 'salas') = 3, r.quien || ' ' || (t -> 'salas')::text;
    assert not exists (select from jsonb_array_elements(t -> 'salas') s where (s ->> 'id')::uuid = pg_temp.k('sb')), r.quien;
    assert jsonb_array_length(t -> 'ciclos') = 1 and t -> 'ciclos' -> 0 ->> 'fase' = 'carga', r.quien || ' ' || (t -> 'ciclos')::text;
    -- Ningún renglón de la lista de listos: solo programaciones.
    assert not (t ? 'cola') and not (t ? 'listos') and jsonb_array_length(t -> 'cirugias') = 0, r.quien;
  end loop;
  -- El médico de la colegiada opera Urología; la asistente no opera nada.
  perform pg_temp.como(pg_temp.u('dc'));
  assert (pg_temp.tablero(l, l + 6) -> 'sesion' ->> 'servicio_hospital_id')::uuid = pg_temp.sh('a1', 'URO');
  perform pg_temp.como(pg_temp.u('de'));
  assert pg_temp.tablero(l, l + 6) -> 'sesion' -> 'servicio_hospital_id' = 'null'::jsonb;
  -- No ven la colegiada: médico de base y residente del servicio, médico de base del inquilino,
  -- proveedor, sin sesión.
  for r in select * from (values ('d5'), ('d6'), ('d9'), ('db')) v (quien) loop
    perform pg_temp.como(pg_temp.u(r.quien));
    assert pg_temp.error_de(format('select pg_temp.tablero(%L, %L)', l, l + 6)) like '42501:%', r.quien;
    assert pg_temp.error_de(format('select pg_temp.panel(%L)', pg_temp.u('a8'))) like '42501:%', r.quien;
    assert (select count(*) from public.colegiada_compromisos) = 0, r.quien;
  end loop;
  perform pg_temp.como(null);
  assert pg_temp.error_de(format('select pg_temp.tablero(%L, %L)', l, l + 6)) like '42501:%';
  -- Rango: a lo más 31 días.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select pg_temp.tablero(%L, %L)', l, l + 40)) like '22023:%';
  -- La operación del formulario corto: el buscador de siempre (app.buscar_cie9) abre la CIE-9
  -- completa también al moderador sin servicio y a la gente de la colegiada; sin sesión, nada.
  -- La app además lee cat_cie9 directo (el tipo de cada código, para dejar solo cirugías): 1120.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert exists (select from app.buscar_cie9('55.04', 5) x where x.codigo = '55.04');
  assert exists (select from public.cat_cie9 where codigo = '55.04' and tipo = 'Q');
  perform pg_temp.como(pg_temp.u('dc'));
  assert exists (select from app.buscar_cie9('55.04', 5) x where x.codigo = '55.04');
  assert exists (select from public.cat_cie9 where codigo = '55.04' and tipo = 'Q');
  perform pg_temp.como(null);
  assert not exists (select from app.buscar_cie9('55.04', 5));
  assert not exists (select from public.cat_cie9);
end $$;

-- ── 2. Carga preliminar ─────────────────────────────────────────────────────────────────────────
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  r jsonb;
  t jsonb;
  c jsonb;
begin
  -- El médico de la colegiada (Urología) carga con el formulario corto en la sala colegiada.
  perform pg_temp.como(pg_temp.u('dc'));
  r := app.fn_cargar_colegiada(pg_temp.corta('Paciente Urología Uno', '9800000054', 120,
                                             '{"sangre": {"paquetes": 2, "tipo": "O-"}}'),
                               pg_temp.k('s2'), pg_temp.t('a1', l, 480), null, pg_temp.u('91'));
  assert r ->> 'estado' = 'propuesta' and r ->> 'fecha' = l::text and r ->> 'turno' = 'matutino', r::text;
  perform pg_temp.guardar('pu1', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('pu1'))).ciclo_id = pg_temp.u('a8');
  assert (pg_temp.prog(pg_temp.k('pu1'))).servicio_hospital_id = pg_temp.sh('a1', 'URO');
  assert (pg_temp.prog(pg_temp.k('pu1'))).servicio_id = pg_temp.u('b1'), 'del anfitrión';
  -- Idempotente por clave.
  assert (app.fn_cargar_colegiada(pg_temp.corta('Paciente Urología Uno', '9800000054', 120), pg_temp.k('s2'),
                                  pg_temp.t('a1', l, 480), null, pg_temp.u('91')) ->> 'repetido')::boolean;
  -- En el hueco disponible de Ginecología (sala fija que ofrece): también propuesta.
  r := app.fn_cargar_colegiada(pg_temp.corta('Paciente Urología Dos', '9800000062', 60, '{"material": true, "material_texto": "Litotriptor"}'),
                               pg_temp.k('s3'), pg_temp.t('a1', l + 1, 540));
  assert r ->> 'estado' = 'propuesta', r::text;
  perform pg_temp.guardar('pu2', (r ->> 'programacion_id')::uuid);
  -- En la sala de Ortopedia que no se ofrece: no.
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s4'), pg_temp.t('a1', l, 480))) = 'P0001: Ese turno es de otro servicio y no se ofrece';
  -- Nada se encima: mensaje llano, sin DETAIL (traería la sala y el horario de otro).
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s2'), pg_temp.t('a1', l, 540))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  assert pg_temp.detalle_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s2'), pg_temp.t('a1', l, 540))) = '';
  -- Datos: NSS, sangre sin tipo, agregado.
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '123', 60),
           pg_temp.k('s2'), pg_temp.t('a1', l, 720))) like '22023: Revisa el NSS%';
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)',
           pg_temp.corta('Paciente Tres', '9800000070', 60, '{"sangre": {"paquetes": 2}}'),
           pg_temp.k('s2'), pg_temp.t('a1', l, 720))) like '22023: Elige los paquetes de sangre%';
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)',
           pg_temp.corta('Paciente Tres', '9800000070', 60, '{"agregado": "XX"}'),
           pg_temp.k('s2'), pg_temp.t('a1', l, 720))) like '22023: Revisa el agregado%';
  -- La asistente no carga; la jefa de Cirugía programa de su cola (no con el formulario corto).
  perform pg_temp.como(pg_temp.u('de'));
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s2'), pg_temp.t('a1', l, 720))) like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s2'), pg_temp.t('a1', l, 720))) like '42501:%';
  -- fn_programar (costura de Q4A): en la carga, propuesta con su ciclo.
  r := pg_temp.programar_por_hora(pg_temp.u('81'), null, pg_temp.k('s2'), pg_temp.t('a1', l, 720), 60);
  assert r ->> 'estado' = 'propuesta', r::text;
  perform pg_temp.guardar('pc1', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('pc1'))).ciclo_id = pg_temp.u('a8');
  -- Y en la colegiada cerrada (A1) ya no: el cambio se pide.
  assert pg_temp.error_de(format('select pg_temp.programar_por_hora(%L, null, %L, %L, 60)', pg_temp.u('82'), pg_temp.k('s2'),
           pg_temp.t('a1', l - 7, 480))) = 'P0001: La colegiada ya se cerró: el cambio se hace desde el tablero colegiado';
  -- El moderador sin jefatura carga para cualquier servicio, también en la sala ajena (con aviso).
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s4'), pg_temp.t('a1', l + 2, 480))) like '22023: Elige el servicio%';
  r := app.fn_cargar_colegiada(pg_temp.corta('Paciente Ginecología', '9800000070', 90)
                               || jsonb_build_object('servicio_hospital_id', pg_temp.sh('a1', 'GyO')),
                               pg_temp.k('s4'), pg_temp.t('a1', l + 2, 480));
  assert r ->> 'estado' = 'propuesta' and r -> 'avisos' @> '[{"clave": "tramo_moderador"}]', r::text;
  perform pg_temp.guardar('pg1', (r ->> 'programacion_id')::uuid);
  -- El hospitalizado de Piso: el jefe lo programa en la sala colegiada y queda programado (no propuesta).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s2'), pg_temp.t('a1', l + 1, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  assert r ->> 'estado' = 'programada' and r ->> 'estado_paciente' = 'programado', r::text;
  perform pg_temp.guardar('pp1', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('pp1'))).ciclo_id = pg_temp.u('a8');
  -- El tablero lo trae puesto, con cama y días para el aviso del moderador; los demás, con sus datos.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  t := pg_temp.tablero(l, l + 6);
  assert jsonb_array_length(t -> 'cirugias') = 5, (t -> 'cirugias')::text;
  c := (select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pp1'));
  assert c ->> 'estado' = 'programada' and c -> 'hospitalizado' ? 'cama'
     and (c -> 'hospitalizado' ->> 'dias')::int >= 1 and c ->> 'tipo' = 'argus' and c ->> 'paciente' = 'Paciente Piso Uno', c::text;
  c := (select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pu1'));
  assert c ->> 'estado' = 'propuesta' and c ->> 'tramo' = 'colegiada' and c ->> 'paciente' = 'Paciente Urología Uno'
     and c ->> 'nss' = '9800000054' and c -> 'sangre' ->> 'tipo' = 'O-' and (c ->> 'movible')::boolean, c::text;
  c := (select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pu2'));
  assert c ->> 'tramo' = 'disponible' and c -> 'material' ->> 'nombre' = 'Litotriptor', c::text;
  -- El médico de la colegiada mueve lo suyo en la carga; lo de otro servicio no.
  perform pg_temp.como(pg_temp.u('dc'));
  t := pg_temp.tablero(l, l + 6);
  assert ((select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pu1')) ->> 'movible')::boolean;
  assert not ((select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pg1')) ->> 'movible')::boolean;
  r := app.fn_mover_colegiada(pg_temp.k('pu2'), pg_temp.k('s3'), pg_temp.t('a1', l + 1, 600));
  assert r ->> 'estado' = 'propuesta' and not (r ->> 'tras_cierre')::boolean, r::text;
  assert pg_temp.error_de(format('select app.fn_mover_colegiada(%L, %L, %L)', pg_temp.k('pg1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 3, 480))) like '42501:%';
  -- La lectura directa: solo quien ve la colegiada, de su unidad.
  assert (select count(*) from public.colegiada_compromisos) = 1;
end $$;

-- ── 3. En sesión ────────────────────────────────────────────────────────────────────────────────
reset role;
update public.colegiada_ciclos set junta_en = now() - interval '1 minute', limite_en = now() + interval '2 hours'
 where id = pg_temp.u('a8');
set local role authenticated;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  r jsonb;
  p public.programaciones_quirofano;
  q public.programaciones_quirofano;
  e jsonb;
begin
  -- Solo el moderador mueve en salas colegiadas.
  perform pg_temp.como(pg_temp.u('dc'));
  assert pg_temp.error_de(format('select app.fn_mover_colegiada(%L, %L, %L)', pg_temp.k('pu1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 2, 840))) = 'P0001: Durante la junta solo el moderador agrega y mueve en salas colegiadas.';
  assert pg_temp.error_de(format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Tres', '9800000070', 60),
           pg_temp.k('s2'), pg_temp.t('a1', l + 2, 840))) like 'P0001: Durante la junta%';
  -- «Mi servicio» también pregunta la fase (programar y mover).
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select pg_temp.programar_por_hora(%L, null, %L, %L, 60)', pg_temp.u('82'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 2, 840))) = 'P0001: Durante la junta solo el moderador agrega y mueve en salas colegiadas.';
  assert pg_temp.error_de(format('select pg_temp.mover_por_hora(%L, %L, %L)', pg_temp.k('pc1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 2, 840))) like 'P0001: Durante la junta%';
  -- El moderador mueve a cualquier lugar.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  r := app.fn_mover_colegiada(pg_temp.k('pu1'), pg_temp.k('s2'), pg_temp.t('a1', l + 2, 840));
  assert r ->> 'estado' = 'propuesta' and not (r ->> 'tras_cierre')::boolean, r::text;
  -- Intercambiar: atómico; cada una toma el lugar de la otra con su duración.
  p := pg_temp.prog(pg_temp.k('pu1'));
  q := pg_temp.prog(pg_temp.k('pc1'));
  r := app.fn_intercambiar_colegiada(pg_temp.k('pu1'), pg_temp.k('pc1'));
  assert (pg_temp.prog(pg_temp.k('pu1'))).inicio = q.inicio and (pg_temp.prog(pg_temp.k('pc1'))).inicio = p.inicio, r::text;
  assert (pg_temp.prog(pg_temp.k('pu1'))).fin = q.inicio + interval '2 hours';
  -- Recorrer: pu2 (Sala 3, martes 10:00, 1 h) se pone a las 08:00 del martes en la Sala 2, sobre el
  -- hospitalizado (08:00–10:00): el hospitalizado se recorre a las 09:00; nada queda encimado.
  r := app.fn_recorrer_colegiada(pg_temp.k('pu2'), pg_temp.k('s2'), pg_temp.t('a1', l + 1, 480));
  assert (r ->> 'recorridas')::int = 1, r::text;
  assert (pg_temp.prog(pg_temp.k('pu2'))).inicio = pg_temp.t('a1', l + 1, 480);
  assert (pg_temp.prog(pg_temp.k('pp1'))).inicio = pg_temp.t('a1', l + 1, 540)
     and (pg_temp.prog(pg_temp.k('pp1'))).estado = 'programada';
  -- Recorrer hacia atrás no: a las 08:30 (dentro de pu2) no alcanza y nada cambia.
  p := pg_temp.prog(pg_temp.k('pg1'));
  assert pg_temp.error_de(format('select app.fn_recorrer_colegiada(%L, %L, %L)', pg_temp.k('pg1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 1, 510))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  assert (pg_temp.prog(pg_temp.k('pg1'))).inicio = p.inicio and (pg_temp.prog(pg_temp.k('pg1'))).sala_id = p.sala_id;
  -- Soltar encima sin intercambiar ni recorrer: no alcanza.
  assert pg_temp.error_de(format('select app.fn_mover_colegiada(%L, %L, %L)', pg_temp.k('pg1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 1, 540))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  -- Solo el moderador intercambia y recorre.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_intercambiar_colegiada(%L, %L)', pg_temp.k('pu1'), pg_temp.k('pc1'))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_recorrer_colegiada(%L, %L, %L)', pg_temp.k('pu1'), pg_temp.k('s2'),
           pg_temp.t('a1', l, 480))) like '42501:%';

  -- Compromisos: solo el moderador; la persona del directorio; para la fecha de la cirugía.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  r := app.fn_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('ce'),
                                                          'texto', 'Material listo', 'programacion_id', pg_temp.k('pu2')),
                                 null, pg_temp.u('92'));
  perform pg_temp.guardar('k2', (r ->> 'id')::uuid);
  assert (select para_fecha from public.colegiada_compromisos where id = pg_temp.k('k2')) = l + 1;
  assert (app.fn_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('ce'),
                                                             'texto', 'Material listo'), null, pg_temp.u('92')) ->> 'repetido')::boolean;
  -- Un servicio como responsable (general, sin cirugía).
  r := app.fn_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_servicio_hospital_id',
                                                          pg_temp.sh('a1', 'GyO'), 'texto', 'Cama de terapia', 'para_fecha', l + 3));
  perform pg_temp.guardar('k3', (r ->> 'id')::uuid);
  assert pg_temp.error_de(format('select app.fn_guardar_compromiso(null, %L)',
           jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('c5'), 'texto', 'Equipo',
                              'para_fecha', l))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_guardar_compromiso(null, %L)',
           jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('ce'), 'texto', 'Equipo'))) like '22023: Elige para cuándo%';
  perform app.fn_anular_compromiso(pg_temp.k('k3'));
  assert (select anulado_en is not null from public.colegiada_compromisos where id = pg_temp.k('k3'));
  -- Asistentes: palomita idempotente; fuera del directorio no.
  perform app.fn_marcar_asistencia(pg_temp.u('a8'), pg_temp.u('ce'), true);
  perform app.fn_marcar_asistencia(pg_temp.u('a8'), pg_temp.u('ce'), true);
  perform app.fn_marcar_asistencia(pg_temp.u('a8'), pg_temp.u('ca'), true);
  perform app.fn_marcar_asistencia(pg_temp.u('a8'), pg_temp.u('ca'), false);
  assert pg_temp.error_de(format('select app.fn_marcar_asistencia(%L, %L, true)', pg_temp.u('a8'), pg_temp.u('c5'))) like 'P0002:%';
  -- Suspendidas a mano: solo de servicios que no usan la app.
  perform pg_temp.guardar('sm1', app.fn_anotar_suspendida(pg_temp.u('a8'), jsonb_build_object(
    'servicio_hospital_id', pg_temp.sh('a1', 'GyO'), 'paciente', 'Paciente Suspendida', 'operacion', 'Histerectomía',
    'causa', 'Falta de tiempo quirúrgico')));
  assert pg_temp.error_de(format('select app.fn_anotar_suspendida(%L, %L)', pg_temp.u('a8'), jsonb_build_object(
    'servicio_hospital_id', pg_temp.sh('a1', 'TyO'), 'paciente', 'Paciente X', 'causa', 'Otra')))
    = 'P0001: Las suspendidas de ese servicio salen solas: las registra en la app';
  -- Revisión de la sesión pasada: el de A1 (cerrada) sí; el de esta junta no.
  r := app.fn_revisar_compromiso(pg_temp.u('ac'), 'cumplido');
  assert r ->> 'estado' = 'cumplido', r::text;
  assert (select revisado_en_ciclo_id from public.colegiada_compromisos where id = pg_temp.u('ac')) = pg_temp.u('a8');
  assert pg_temp.error_de(format('select app.fn_revisar_compromiso(%L, %L)', pg_temp.k('k2'), 'cumplido'))
         = 'P0001: Los compromisos se revisan al iniciar la junta siguiente';
  -- Nadie más anota, revisa, palomea ni cierra.
  for r in select to_jsonb(v) from (values ('dc'), ('de')) v (quien) loop
    perform pg_temp.como(pg_temp.u(r ->> 'quien'));
    assert pg_temp.error_de(format('select app.fn_guardar_compromiso(null, %L)',
             jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('ce'), 'texto', 'X',
                                'para_fecha', l))) like '42501:%';
    assert pg_temp.error_de(format('select app.fn_revisar_compromiso(%L, %L)', pg_temp.u('ac'), 'no_cumplido')) like '42501:%';
    assert pg_temp.error_de(format('select app.fn_marcar_asistencia(%L, %L, true)', pg_temp.u('a8'), pg_temp.u('ce'))) like '42501:%';
    assert pg_temp.error_de(format('select app.fn_cerrar_colegiada(%L)', pg_temp.u('a8'))) like '42501:%';
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_cerrar_colegiada(%L)', pg_temp.u('a8'))) like '42501:%';

  -- El panel: lo ven todos los de la colegiada (como consulta).
  perform pg_temp.como(pg_temp.u('de'));
  e := pg_temp.panel(pg_temp.u('a8'));
  assert e -> 'ciclo' ->> 'fase' = 'en_sesion' and e -> 'anterior' ->> 'id' = pg_temp.u('a7')::text, e::text;
  assert exists (select from jsonb_array_elements(e -> 'directorio') x
                  where (x ->> 'personal_id')::uuid = pg_temp.u('ce') and (x ->> 'presente')::boolean), (e -> 'directorio')::text;
  assert exists (select from jsonb_array_elements(e -> 'directorio') x
                  where (x ->> 'personal_id')::uuid = pg_temp.u('ca') and not (x ->> 'presente')::boolean);
  assert exists (select from jsonb_array_elements(e -> 'directorio') x where (x ->> 'personal_id')::uuid = pg_temp.u('c7')
                  and (x ->> 'moderador')::boolean);
  assert not exists (select from jsonb_array_elements(e -> 'directorio') x where (x ->> 'personal_id')::uuid in (pg_temp.u('c5'), pg_temp.u('e2')));
  assert jsonb_array_length(e -> 'compromisos') = 1 and e -> 'compromisos' -> 0 -> 'programacion' ->> 'paciente' = 'Paciente Urología Dos', e::text;
  assert jsonb_array_length(e -> 'revision') = 1 and e -> 'revision' -> 0 ->> 'estado' = 'cumplido', e::text;
  assert jsonb_array_length(e -> 'suspendidas' -> 'mano') = 1, e::text;
  assert (e -> 'resumen' ->> 'autorizar')::int = 4 and (e -> 'resumen' ->> 'compromisos')::int = 1
     and jsonb_array_length(e -> 'resumen' -> 'presentes') = 1, (e -> 'resumen')::text;
  -- Cerrar: autoriza lo propuesto y trae el resumen; el hospitalizado sigue programado.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  r := app.fn_cerrar_colegiada(pg_temp.u('a8'));
  assert (r ->> 'autorizadas')::int = 4 and (r ->> 'compromisos')::int = 1
     and r -> 'presentes' = '[{"nombre": "Asistente Almacén"}]'::jsonb, r::text;
  assert (pg_temp.prog(pg_temp.k('pu1'))).estado = 'programada' and (pg_temp.prog(pg_temp.k('pu1'))).ciclo_id = pg_temp.u('a8');
  assert (pg_temp.prog(pg_temp.k('pc1'))).estado = 'programada';
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- «Mi servicio» de Cirugía: la suya en sala colegiada, ya autorizada.
  assert exists (select from jsonb_array_elements(app.tablero_servicio(l, l + 6) -> 'cirugias') x
                  where (x ->> 'id')::uuid = pg_temp.k('pc1') and (x ->> 'autorizada')::boolean
                    and not (x ->> 'sala_propia')::boolean), app.tablero_servicio(l, l + 6)::text;
end $$;

-- ── 4. Después del cierre ───────────────────────────────────────────────────────────────────────
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  r jsonb;
  s jsonb;
  c jsonb;
begin
  -- El servicio ya no mueve: pide el cambio.
  perform pg_temp.como(pg_temp.u('dc'));
  assert pg_temp.error_de(format('select app.fn_mover_colegiada(%L, %L, %L)', pg_temp.k('pu2'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 4, 480))) like 'P0001: La colegiada ya se cerró%';
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, %L, %L, %L)', 'mover', pg_temp.k('pu2'),
           jsonb_build_object('sala_id', pg_temp.k('s2'), 'inicio', pg_temp.t('a1', l + 4, 480)), '')) like '22023: Escribe el motivo%';
  s := app.fn_solicitar_cambio('mover', pg_temp.k('pu2'),
                               jsonb_build_object('sala_id', pg_temp.k('s2'), 'inicio', pg_temp.t('a1', l + 4, 480)),
                               'El paciente pidió otro día', pg_temp.u('93'));
  perform pg_temp.guardar('so1', (s ->> 'id')::uuid);
  assert (app.fn_solicitar_cambio('mover', pg_temp.k('pu2'), '{}', 'Otra vez', pg_temp.u('93')) ->> 'repetido')::boolean;
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, %L, %L, %L)', 'cancelar', pg_temp.k('pu2'), '{}', 'Otra'))
         = 'P0001: Esa cirugía ya tiene una solicitud por resolver';
  -- Lo de otro servicio no se pide.
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, %L, %L, %L)', 'cancelar', pg_temp.k('pg1'), '{}', 'X')) like '42501:%';
  -- La jefa de Cirugía: desde «Mi servicio» tampoco mueve su autorizada.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select pg_temp.mover_por_hora(%L, %L, %L)', pg_temp.k('pc1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 4, 600))) = 'P0001: La colegiada ya se cerró: el cambio se hace desde el tablero colegiado';
  s := app.fn_solicitar_cambio('cancelar', pg_temp.k('pc1'), '{}', 'Ya no se opera');
  perform pg_temp.guardar('so2', (s ->> 'id')::uuid);
  -- El moderador cambia directo con motivo: «cambio posterior» y aviso al servicio de Argus.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, %L, %L, %L)', 'cancelar', pg_temp.k('pg1'), '{}', 'X'))
         like 'P0001: Como moderador%';
  assert pg_temp.error_de(format('select app.fn_mover_colegiada(%L, %L, %L)', pg_temp.k('pu1'), pg_temp.k('s2'),
           pg_temp.t('a1', l + 3, 840))) = '22023: Después del cierre, el cambio lleva motivo';
  r := app.fn_mover_colegiada(pg_temp.k('pu1'), pg_temp.k('s2'), pg_temp.t('a1', l + 3, 840), null, 'Acuerdo con Urología');
  assert (r ->> 'tras_cierre')::boolean and r ->> 'estado' = 'programada', r::text;
  assert pg_temp.posterior(pg_temp.k('pu1'), 'Acuerdo con Urología');
  -- Resolver: rechazar pide motivo de un toque; aprobar hace el cambio.
  assert pg_temp.error_de(format('select app.fn_resolver_cambio(%L, false)', pg_temp.k('so2'))) like '22023: Elige el motivo del rechazo%';
  s := app.fn_resolver_cambio(pg_temp.k('so2'), false, 'afecta_otro_servicio');
  assert s ->> 'estado' = 'rechazada', s::text;
  assert (pg_temp.prog(pg_temp.k('pc1'))).liberada_en is null;
  assert pg_temp.error_de(format('select app.fn_resolver_cambio(%L, true)', pg_temp.k('so2'))) = 'P0001: Esa solicitud ya se resolvió';
  s := app.fn_resolver_cambio(pg_temp.k('so1'), true);
  assert s ->> 'estado' = 'aprobada', s::text;
  assert (pg_temp.prog(pg_temp.k('pu2'))).inicio = pg_temp.t('a1', l + 4, 480)
     and (pg_temp.prog(pg_temp.k('pu2'))).estado = 'programada';
  -- El panel lo muestra con su lugar de antes y el propuesto.
  c := (select x from jsonb_array_elements(pg_temp.panel(pg_temp.u('a8')) -> 'solicitudes') x
         where (x ->> 'id')::uuid = pg_temp.k('so1'));
  assert c ->> 'estado' = 'aprobada' and c -> 'propuesta' ->> 'fecha' = (l + 4)::text and (c -> 'propuesta' ->> 'inicio_min')::int = 480, c::text;
  -- Agregar en un hueco (formulario corto), aprobado: programada y «cambio posterior».
  perform pg_temp.como(pg_temp.u('dc'));
  s := app.fn_solicitar_cambio('agregar', null, jsonb_build_object('sala_id', pg_temp.k('s2'), 'inicio', pg_temp.t('a1', l + 4, 660),
                                                                   'cirugia', pg_temp.corta('Paciente Urología Tres', '9800000088', 60)),
                               'Urgencia diferida');
  perform pg_temp.cuenta(pg_temp.u('f7'));
  s := app.fn_resolver_cambio((s ->> 'id')::uuid, true);
  assert (pg_temp.prog((s ->> 'programacion_id')::uuid)).estado = 'programada', s::text;
  assert pg_temp.posterior((s ->> 'programacion_id')::uuid);
  -- Quien lo pidió tiene su aviso; el servicio de Argus afectado por el moderador también.
  assert pg_temp.avisado(pg_temp.u('ca'), null, 'colegiada_solicitud');
  assert pg_temp.avisado(pg_temp.u('e3'), null, 'colegiada_solicitud', '%rechazó%');
end $$;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
begin
  -- El moderador de otro servicio (el jefe de Ortopedia) mueve la de Cirugía: avisa a su servicio.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mover_colegiada(pg_temp.k('pc1'), pg_temp.k('s2'), pg_temp.t('a1', l + 4, 840), null, 'Reacomodo de la junta');
end $$;
reset role;
do $$
begin
  assert exists (select from public.notificaciones n where n.servicio_id = pg_temp.u('b3') and n.destinatario_id is null
                    and n.tipo = 'colegiada_cambio');
end $$;

-- Costuras E4B + E4C (0996): el acta que nació al cerrar trae la junta real (asistentes = firmas,
-- compromisos, revisión, suspendidas a mano) y el tablero congelado con lo de E4B; los cambios
-- posteriores dicen quién pidió y quién decidió. Nada de la vecina.
do $$
declare
  a public.colegiada_actas;
  k jsonb := app.colegiada_cambios_posteriores(pg_temp.u('a1'), pg_temp.u('a8'), '-infinity', null);
begin
  select * into a from public.colegiada_actas x
   where x.unidad_id = pg_temp.u('a1') and x.ciclo_id = pg_temp.u('a8') and x.tipo = 'acta';
  assert a.id is not null, 'el acta no nació al cerrar';
  assert jsonb_array_length(a.contenido -> 'junta' -> 'asistentes') = 1
     and a.contenido -> 'junta' -> 'asistentes' -> 0 ->> 'nombre' = 'Asistente Almacén'
     and a.contenido -> 'junta' -> 'asistentes' -> 0 ->> 'cargo' = 'Asistente', a.contenido::text;
  assert jsonb_array_length(a.contenido -> 'junta' -> 'compromisos') = 1, a.contenido::text;
  assert jsonb_array_length(a.contenido -> 'junta' -> 'revision') = 1
     and a.contenido -> 'junta' -> 'revision' -> 0 ->> 'resultado' = 'cumplido', a.contenido::text;
  assert exists (select from jsonb_array_elements(a.contenido -> 'junta' -> 'suspendidas') x
                  where (x ->> 'a_mano')::boolean), a.contenido::text;
  assert jsonb_array_length(a.contenido -> 'tablero' -> 'cirugias') > 0
     and (select bool_and(x ? 'autorizada' and x ? 'hora_inicio' and x -> 'servicio' ? 'abreviatura')
            from jsonb_array_elements(a.contenido -> 'tablero' -> 'cirugias') x), a.contenido::text;
  assert not exists (select from jsonb_array_elements(a.contenido -> 'tablero' -> 'cirugias') x
                      where not exists (select from public.salas s where s.id = (x ->> 'sala_id')::uuid
                                                                     and s.unidad_id = pg_temp.u('a1')));
  assert exists (select from jsonb_array_elements(k) x
                  where (x ->> 'programacion_id')::uuid = pg_temp.k('pu2') and x ->> 'solicito' = 'Colegiada Urología'
                    and x ->> 'decidio' is not null), k::text;
  assert exists (select from jsonb_array_elements(k) x
                  where (x ->> 'programacion_id')::uuid = pg_temp.k('pu1') and x ->> 'solicito' is null
                    and x ->> 'motivo' = 'Acuerdo con Urología'), k::text;
  -- Con los ids de la vecina, nada.
  assert app.colegiada_cambios_posteriores(pg_temp.u('a2'), pg_temp.u('a8'), '-infinity', null) = '[]';
end $$;

-- ── 5. La vecina ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  lb date := pg_temp.lunes('a2') + 14;
  t jsonb;
  f text;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  -- Su tablero: su sala y nada de A.
  t := pg_temp.tablero(lb, lb + 6);
  assert jsonb_array_length(t -> 'salas') = 1 and t -> 'salas' -> 0 ->> 'id' = pg_temp.k('sb')::text, t::text;
  assert jsonb_array_length(t -> 'cirugias') = 0 and t -> 'ciclos' -> 0 ->> 'id' = pg_temp.u('b8')::text, t::text;
  -- Sus lecturas directas: nada de A.
  assert (select count(*) from public.colegiada_compromisos) = 0;
  assert (select count(*) from public.colegiada_asistencias) = 0;
  assert (select count(*) from public.colegiada_suspendidas_mano) = 0;
  assert (select count(*) from public.colegiada_solicitudes_cambio) = 0;
  -- Cada función con ids de A: no existe.
  foreach f in array array[
      format('select pg_temp.panel(%L)', pg_temp.u('a8')),
      format('select app.fn_mover_colegiada(%L, %L, %L, null, %L)', pg_temp.k('pu1'), pg_temp.k('sb'), pg_temp.t('a2', lb, 480), 'x'),
      format('select app.fn_intercambiar_colegiada(%L, %L, null, null, %L)', pg_temp.k('pu1'), pg_temp.k('pc1'), 'x'),
      format('select app.fn_recorrer_colegiada(%L, %L, %L, null, %L)', pg_temp.k('pu1'), pg_temp.k('s2'), pg_temp.t('a1', l, 480), 'x'),
      format('select app.fn_cancelar_colegiada(%L, %L)', pg_temp.k('pu1'), 'x'),
      format('select app.fn_cargar_colegiada(%L, %L, %L)', pg_temp.corta('Paciente Vecina', '9800000096', 60), pg_temp.k('s2'), pg_temp.t('a1', l + 5, 480)),
      format('select app.fn_guardar_compromiso(null, %L)', jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('e2'), 'texto', 'X', 'para_fecha', lb)),
      format('select app.fn_anular_compromiso(%L)', pg_temp.k('k2')),
      format('select app.fn_revisar_compromiso(%L, %L)', pg_temp.u('ac'), 'pendiente'),
      format('select app.fn_marcar_asistencia(%L, %L, true)', pg_temp.u('a8'), pg_temp.u('e2')),
      format('select app.fn_anotar_suspendida(%L, %L)', pg_temp.u('a8'), jsonb_build_object('servicio_hospital_id', pg_temp.sh('a2', 'GyO'), 'paciente', 'Paciente X', 'causa', 'Otra')),
      format('select app.fn_anular_suspendida(%L)', pg_temp.k('sm1')),
      format('select app.fn_resolver_cambio(%L, true)', pg_temp.k('so2')),
      format('select app.fn_cerrar_colegiada(%L)', pg_temp.u('a8'))] loop
    assert pg_temp.error_de(f) like 'P0002:%', f || ' → ' || pg_temp.error_de(f);
  end loop;
  -- Su compromiso en su ciclo, con alguien de A: no está en SU directorio.
  assert pg_temp.error_de(format('select app.fn_guardar_compromiso(null, %L)', jsonb_build_object('ciclo_id', pg_temp.u('b8'),
           'responsable_personal_id', pg_temp.u('ce'), 'texto', 'X', 'para_fecha', lb))) like 'P0002:%';
  -- Nada de A cambió.
  assert (select count(*) from public.colegiada_compromisos) = 0;
end $$;
reset role;
do $$
begin
  assert (select anulado_en is null from public.colegiada_compromisos where id = pg_temp.k('k2'));
  assert (select anulada_en is null from public.colegiada_suspendidas_mano where id = pg_temp.k('sm1'));
  assert (pg_temp.prog(pg_temp.k('pu1'))).liberada_en is null;
  assert (select estado from public.colegiada_compromisos where id = pg_temp.u('ac')) = 'cumplido';
end $$;

-- ── 6. Escritura directa, huella y aviso en vivo ────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  ha text;
  hb text;
begin
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert pg_temp.error_de(format($q$insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_personal_id, texto, para_fecha)
           values (%L, %L, %L, %L, 'X', %L)$q$, pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('a8'), pg_temp.u('ce'), l)) like '42501:%';
  assert pg_temp.error_de($q$update public.colegiada_asistencias set presente = false$q$) like '42501:%';
  ha := app.quirofano_version(l, l + 6);
  perform pg_temp.cuenta(pg_temp.u('f2'));
  hb := app.quirofano_version(l, l + 6);
  perform pg_temp.cuenta(pg_temp.u('f7'));
  perform app.fn_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'responsable_personal_id', pg_temp.u('ca'),
                                                             'texto', 'Sangre disponible', 'para_fecha', l + 2));
  assert app.quirofano_version(l, l + 6) <> ha, 'el compromiso nuevo mueve la huella de A';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(l, l + 6) = hb, 'la huella de B no cambia por A';
  -- La asistente lee lo de la colegiada directo (de su unidad).
  perform pg_temp.como(pg_temp.u('de'));
  assert (select count(*) from public.colegiada_compromisos) = 4;
  assert (select count(*) from public.colegiada_solicitudes_cambio) = 3;
end $$;
reset role;
do $$
begin
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1'));
  assert not exists (select from realtime.messages where topic like 'quirofano:%'
                      and (payload::text like '%Paciente%' or payload::text like '%9800000%'));
end $$;

-- ── 7. Laboratorios alterados (Piso 0960): confirmación al programar y letrero rojo ─────────────
-- El residente captura una Hb de 9.5; el médico de base pide «Programar de todos modos». La cola
-- del jefe lo trae con sus textos; fn_programar pide la confirmación (como «Sin protocolo
-- completo»); con ella queda programado y los dos tableros llevan el letrero. La vecina no lo ve.
set local role authenticated;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  r jsonb;
  t jsonb;
  c jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform app.fn_capturar_laboratorios(pg_temp.k('p2'), 9.5, null, null, null, null, now() - interval '30 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_programar_con_labs_alterados(pg_temp.k('p2'), 'urgencia', null, gen_random_uuid());
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := (select x from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p2'));
  assert c -> 'labs_alterados' = '["Corregir Hb 9.5, menor de 10"]'::jsonb, c::text;
  assert pg_temp.error_de(format('select pg_temp.programar_por_hora(null, %L, %L, %L, 60)', pg_temp.k('p2'), pg_temp.k('s4'),
           pg_temp.t('a1', l + 4, 600))) like 'P0001: Tiene laboratorios alterados%';
  r := pg_temp.programar_por_hora(null, pg_temp.k('p2'), pg_temp.k('s4'), pg_temp.t('a1', l + 4, 600), 60, null, null, null, true,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  assert r ->> 'estado' = 'programada', r::text;
  perform pg_temp.guardar('pp2', (r ->> 'programacion_id')::uuid);
  t := app.tablero_servicio(l, l + 6);
  c := (select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pp2'));
  assert c -> 'labs_alterados' = '["Corregir Hb 9.5, menor de 10"]'::jsonb, c::text;
  -- Los demás programados no llevan letrero.
  assert not exists (select from jsonb_array_elements(t -> 'cirugias') x
                      where (x ->> 'id')::uuid <> pg_temp.k('pp2') and x -> 'labs_alterados' <> 'null'::jsonb);
  perform pg_temp.cuenta(pg_temp.u('f7'));
  t := pg_temp.tablero(l, l + 6);
  c := (select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('pp2'));
  assert c -> 'labs_alterados' = '["Corregir Hb 9.5, menor de 10"]'::jsonb and c -> 'hospitalizado' ? 'cama', c::text;
  -- La vecina: ni su tablero ni la colegiada de A traen nada de esto.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert not exists (select from jsonb_array_elements(pg_temp.tablero(pg_temp.lunes('a2') + 14, pg_temp.lunes('a2') + 20) -> 'cirugias') x
                      where (x ->> 'id')::uuid = pg_temp.k('pp2') or x ->> 'paciente' like '%Piso Dos%');
  assert pg_temp.error_de(format('select app.fn_mover_colegiada(%L, %L, %L)', pg_temp.k('pp2'), pg_temp.k('sb'),
           pg_temp.t('a2', pg_temp.lunes('a2') + 18, 600))) like 'P0002:%';
end $$;
reset role;

rollback;
