-- Pruebas de 0900–0903 (Quirófano, Q2A: la programación). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión al estrenar) y Cirugía A (b3, otro servicio de la misma unidad).
--   B (a2): Ortopedia B (b2, anfitrión sembrado por operador), la vecina.
-- 0. Forma: RLS forzada, solo lectura, sin escritura directa, exclusión diferible, auditoría, en vivo.
-- 1. Piso: no listo no se programa; «Falta elegir el material» detiene; residente y médico de base no
--    programan; el jefe programa (programada, «Programado», preparación, «Programar» se cierra, nombre).
-- 2. Nada se encima: lo impone la base (23P01 directo); las funciones dicen «No alcanza…» sin DETAIL;
--    dos servicios de la misma unidad chocan en la sala colegiada aunque no se vean; otra unidad no.
-- 3. Mover: al instante, misma duración, versión, material confirmado → solicitado, Piso mueve la
--    fecha; hoy solo sala u hora; lo pasado no; festivo solo avisa.
-- 4. Intercambiar y recorrer: atómicos (un choque no deja nada a medias).
-- 5. Desprogramar: «Programado» de ida y vuelta (renace «Programar»); hoy no.
-- 6. Deshacer: quien lo hizo en 10 min; pasados 10 min falla; el jefe titular sí; cambio posterior no.
-- 7. Cola: lectura de Piso (listos, detenidos, sin protocolo) y acomodo a mano.
-- 8. La vecina (y el otro servicio) no ve ni toca nada con ids reales.
-- 9. Lecturas del tablero y del mes; huella y señal en vivo.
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
-- El DETAIL del error (debe venir vacío: el de 23P01 trae la sala y el horario de otro servicio).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000900' || n)::uuid $$;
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
-- Instante de un minuto de un día en la zona de la unidad.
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
-- Protocolo completo y apto (como 641).
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  -- La fecha de hoy de SU unidad (B está en otra zona: a medianoche de A, B sigue en el día anterior).
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto',
    (select d.hoy from dias d where d.unidad in ('a1', 'a2') and pg_temp.u(d.unidad) = (select e.unidad_id from public.estancias e where e.id = est)),
    null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.estado(est uuid) returns text
language sql security definer as $$ select estado::text from public.estancias where id = est $$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.lote_de(prog uuid) returns uuid
language sql security definer as $$
  select lote from public.programacion_cambios where programacion_id = prog order by orden desc limit 1
$$;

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
-- A: Ortopedia A (b1): jefe e1 (cuenta f1), suplente c4 (cuenta f4), médico de base c5 (equipo d5),
--    residente c6 (equipo d6). Cirugía A (b3): jefa e3 (cuenta f3). B: Ortopedia B (b2): jefe e2
--    (cuenta f2), residente c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '90000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '90000005');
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
-- Pacientes de consulta externa (las solicitudes reales son de Q2B; aquí, cirugías en cola sembradas).
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, tipo_sangre) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9000000011'), '1M1990OR', 'Externa Uno', 'O+'),
  (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9000000029'), '1M1990OR', 'Externa Dos', null),
  (pg_temp.u('73'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9000000037'), '1M1990OR', 'Externa Tres', null),
  (pg_temp.u('79'), pg_temp.u('a2'), pg_temp.u('b2'), app.normalizar_nss('9000000094'), '1M1990OR', 'Externa Vecina', null);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['programaciones_quirofano', 'programacion_cambios', 'cola_orden', 'cirugias_otros_servicios'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
  end loop;
  foreach t in array array['programaciones_quirofano', 'cola_orden', 'cirugias_otros_servicios'] loop
    assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = ('public.' || t)::regclass), t;
  end loop;
  -- La regla de oro es de la base y diferible.
  assert (select contype = 'x' and condeferrable and not condeferred from pg_constraint
           where conname = 'programaciones_sin_traslape'), 'exclusión diferible, inicialmente inmediata';
  -- Lo interno no lo ejecuta la app.
  foreach f in array array['app.preparar_cirugia_interna(uuid, date)', 'app.soltar_programado(uuid)',
                           'app.programacion_tomar(uuid, integer)', 'app.quirofano_candados(text[])',
                           'app.material_de_estancia(public.estancias)', 'app.instante_en_unidad(uuid, date, integer)',
                           'app.programaciones_vivas(uuid, uuid, uuid, date, public.turno_quirurgico, boolean)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la app recibe unidad ni servicio.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_intercambiar', 'fn_recorrer',
                                          'fn_desprogramar', 'fn_deshacer_cambio', 'fn_ordenar_cola', 'fn_marcar_material',
                                          'cola_piso', 'tablero_servicio', 'quirofano_mes', 'cirugia_programada_de',
                                          'instante_quirofano')
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio', 'p_servicio_id')));
end $$;

-- ── Hospital: A lo estrena su jefe; Sala 1 fija de Ortopedia (los tres turnos, toda la semana),
--    Sala 2 colegiada (matutino y vespertino). B: su sala fija.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2'), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
-- 1200 (Mi servicio por bloques): la sala fija es la sala propia de su servicio (chips de uno), como
-- deja la conversión de 1200 lo que ya existía.
insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
select s.unidad_id, s.servicio_id, s.id, s.fija_servicio_hospital_id from public.salas s
 where s.id in (pg_temp.k('s1'), pg_temp.k('sb'));
update public.salas set admite = 'lista' where id in (pg_temp.k('s1'), pg_temp.k('sb'));
-- E4B (0986): en salas colegiadas y huecos disponibles solo se carga en la carga preliminar de la
-- colegiada (fuera de ella, solo el moderador). Las semanas de la prueba quedan en la carga de A
-- (un ciclo por semana, armado alrededor de now()).
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select pg_temp.u('a1'), pg_temp.u('b1'), j.id, g::date, daterange(g::date, g::date + 7),
       now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
  from public.colegiada_juntas j
 cross join generate_series(app.lunes_de(pg_temp.hoy('a1')) - 7, app.lunes_de(pg_temp.hoy('a1')) + 56, interval '7 days') g
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
-- Cirugías de consulta externa en cola (A: dos de Ortopedia, una de Cirugía; B: una).
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material) values
  (pg_temp.u('86'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Seis', 'Seis', false),
  (pg_temp.u('87'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Siete', 'Siete', false),
  (pg_temp.u('88'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Ocho', 'Ocho', false),
  (pg_temp.u('8b'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Ocho B', 'Ocho B', false),
  (pg_temp.u('8c'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Ocho C', 'Ocho C', false),
  (pg_temp.u('81'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Gonartrosis', 'Artroplastia de rodilla', false),
  (pg_temp.u('82'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), 'externa', 'en_cola', 'Fractura antigua', 'Osteosíntesis', true),
  (pg_temp.u('83'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('73'), 'externa', 'en_cola', 'Hernia', 'Plastía', false),
  (pg_temp.u('89'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('79'), 'externa', 'en_cola', 'Gonartrosis', 'Artroplastia', false);
-- k2 requiere material y ya se pidió (la solicitud real es de Q2B/Q5A).
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado)
  values (pg_temp.u('a1'), pg_temp.u('b1'), 'externa', pg_temp.u('82'), 'DHS', 'solicitado');

-- Pacientes de Piso: el residente los ingresa; P1 completo; P2 completo con material sin pedir;
-- P3 sin completar. En B, PB completo.
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '9000000045'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '9000000052'));
  perform pg_temp.completar(pg_temp.k('p2'));
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '9000000060'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('pb', pg_temp.ingresar('Vecino', '9000000078'));
  perform pg_temp.completar(pg_temp.k('pb'));
end $$;
reset role;
-- Material de P2: un pendiente «Material de osteosíntesis» abierto (sin vale todavía).
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_por)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.k('p2'), 'material_osteosintesis', 'manual', pg_temp.u('c6'));
do $$
begin
  perform app.recalcular_estado(pg_temp.k('p2'));
  assert pg_temp.estado(pg_temp.k('p1')) = 'listo_para_programar', pg_temp.estado(pg_temp.k('p1'));
  assert pg_temp.estado(pg_temp.k('p2')) = 'listo_para_programar', pg_temp.estado(pg_temp.k('p2'));
  assert pg_temp.estado(pg_temp.k('p3')) = 'recien_ingresado';
  assert pg_temp.estado(pg_temp.k('pb')) = 'listo_para_programar';
  insert into k values ('dia', '00000000-0000-0000-0000-000000000000');
end $$;

-- ── 1. Piso: programar ──────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r jsonb;
  c jsonb;
begin
  -- La cola de Piso: P1 listo, P2 detenido por material, P3 no entra.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := app.cola_piso();
  assert jsonb_array_length(c) = 2, c::text;
  assert exists (select from jsonb_array_elements(c) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p1')
                   and x -> 'detenido' = 'null'::jsonb and x ->> 'paciente' = 'Paciente Uno'), c::text;
  assert exists (select from jsonb_array_elements(c) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p2')
                   and x -> 'detenido' ->> 'titulo' = 'Falta elegir el material'
                   and (x -> 'detenido' ->> 'por_material')::boolean), c::text;
  -- El residente y el médico de base ven la cola pero no programan.
  perform pg_temp.como(pg_temp.u('d6'));
  assert jsonb_array_length(app.cola_piso()) = 2;
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) like '42501:%jefe%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) like '42501:%jefe%';
  -- El jefe: sin protocolo completo no; material sin pedir no; sin duración no.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) like 'P0001: Todavía no está listo para programar:%';
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) = 'P0001: Falta elegir el material';
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, null)$q$,
           pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) like '22023: Pon la duración%';
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') - 1, 480))) like '22023: Esa fecha ya pasó%';
  -- Sala 2 en la noche: no opera ese turno.
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p1'), pg_temp.k('s2'), pg_temp.t('a1', d, 1320))) = 'P0001: La sala no opera en ese turno';
  -- Programa P1: Sala 1, día d, 08:00, 2 h, con sangre (tipo del expediente: sin tipificar).
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), 120, null,
                        '{"paquetes": 2}', 'Llevar arco en C', false, pg_temp.u('91'),
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  assert r ->> 'estado' = 'programada' and r ->> 'fecha' = d::text and r ->> 'turno' = 'matutino', r::text;
  assert r ->> 'estado_paciente' = 'programado', r::text;
  assert r -> 'nombre' ->> 'texto' = app.fecha_dia_mes(d) || ', turno matutino, primera hora', r::text;
  perform pg_temp.guardar('pr1', (r ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('cx1', (r ->> 'cirugia_id')::uuid);
  -- Idempotente por clave; una sola viva por paciente.
  assert (pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), 120, null, null, null,
                           false, pg_temp.u('91')) ->> 'repetido')::boolean;
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d + 1, 480))) = 'P0001: Ya está programado';
  -- Lo que Piso lee (encargo E1).
  assert app.cirugia_programada_de(pg_temp.k('p1')) ->> 'texto' = app.fecha_dia_mes(d) || ', turno matutino, primera hora';
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cirugia_programada_de(pg_temp.k('p1')) ->> 'fecha' = d::text, 'el residente también la lee';
end $$;
reset role;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
begin
  -- Piso: «Programado», su preparación con la fecha, «Programar» cerrado; la cirugía con sus datos.
  assert pg_temp.estado(pg_temp.k('p1')) = 'programado';
  assert (select fecha_cirugia from public.cirugia_preparacion where cirugia_id = pg_temp.k('cx1')) = d;
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'programar_cirugia'
                                                     and estado = 'abierto');
  assert (select estado = 'programada' and programacion_actual_id = pg_temp.k('pr1') and origen = 'piso'
                 and sangre_paquetes = 2 and sangre_tipo = 'sin_tipificar' and notas = 'Llevar arco en C'
            from public.cirugias where id = pg_temp.k('cx1'));
  assert (select tipo from public.programacion_cambios where programacion_id = pg_temp.k('pr1')) = 'programada';
  -- «Programado» no retrocede por un recálculo.
  perform app.recalcular_estado(pg_temp.k('p1'));
  assert pg_temp.estado(pg_temp.k('p1')) = 'programado';
end $$;

-- ── 2. Nada se encima ───────────────────────────────────────────────────────────────────────────
-- La base lo impone aun sin las funciones (como dueño, sin RLS): 23P01.
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
begin
  assert pg_temp.error_de(format($q$insert into public.programaciones_quirofano (unidad_id, servicio_id,
      servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
      values (%L, %L, %L, %L, %L, 'matutino', %L, %L, %L, 'programada')$q$,
      pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s1'), d,
      pg_temp.t('a1', d, 540), pg_temp.t('a1', d, 600), pg_temp.u('81'))) like '23P01:%';
end $$;
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Se encima con P1 (08:00–10:00): mensaje llano, sin DETAIL.
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 60)$q$,
           pg_temp.u('81'), pg_temp.k('s1'), pg_temp.t('a1', d, 540))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  assert pg_temp.detalle_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 60)$q$,
           pg_temp.u('81'), pg_temp.k('s1'), pg_temp.t('a1', d, 540))) = '';
  -- Justo al terminar ([) ) sí cabe; con avisos de preparación (0 min de 45).
  r := pg_temp.programar_por_hora(pg_temp.u('81'), null, pg_temp.k('s1'), pg_temp.t('a1', d, 600), 60);
  assert r ->> 'estado' = 'programada', r::text;
  assert r -> 'avisos' @> '[{"clave": "preparacion_antes"}]', r::text;
  perform pg_temp.guardar('prk1', (r ->> 'programacion_id')::uuid);
  -- Externa en sala colegiada: propuesta. k2 (material solicitado) a las 08:00 en Sala 2.
  r := pg_temp.programar_por_hora(pg_temp.u('82'), null, pg_temp.k('s2'), pg_temp.t('a1', d, 480), 120);
  assert r ->> 'estado' = 'propuesta', r::text;
  assert r -> 'avisos' @> '[{"clave": "material_sin_confirmar"}]', r::text;
  perform pg_temp.guardar('prk2', (r ->> 'programacion_id')::uuid);
  -- Pasarse del turno solo avisa: k1 a otro día, Sala 1 a las 13:30 (dura 1 h; se regresa abajo).
  r := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d + 5, 810));
  assert r -> 'avisos' @> '[{"clave": "fin_de_turno"}]', r::text;
  r := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 600));
  assert r -> 'avisos' @> '[{"clave": "preparacion_antes"}]', r::text;
end $$;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
begin
  -- Otro servicio de la MISMA unidad (Cirugía A) no ve lo de Ortopedia...
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert (select count(*) from public.programaciones_quirofano) = 0;
  assert (select count(*) from public.programacion_cambios) = 0;
  -- ...pero choca con ello en la sala colegiada, sin que el mensaje diga de quién ni a qué hora.
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 60)$q$,
           pg_temp.u('83'), pg_temp.k('s2'), pg_temp.t('a1', d, 540))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  assert pg_temp.detalle_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 60)$q$,
           pg_temp.u('83'), pg_temp.k('s2'), pg_temp.t('a1', d, 540))) = '';
  -- Al terminar la de Ortopedia sí entra (propuesta: es colegiada).
  assert pg_temp.programar_por_hora(pg_temp.u('83'), null, pg_temp.k('s2'), pg_temp.t('a1', d, 600), 60) ->> 'estado' = 'propuesta';
  -- La Sala 1 es fija de Ortopedia: Cirugía no programa ahí.
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 30)$q$,
           pg_temp.u('83'), pg_temp.k('s1'), pg_temp.t('a1', d + 1, 480))) like 'P0001: %';
  -- Otra unidad: las mismas horas en su sala no chocan.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.programar_por_hora(null, pg_temp.k('pb'), pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2') + 3, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba')
           ->> 'estado' = 'programada';
  perform pg_temp.guardar('prb', (select id from public.programaciones_quirofano limit 1));
end $$;
reset role;

-- ── 3. Mover ────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r jsonb;
  v integer;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v := (pg_temp.prog(pg_temp.k('pr1'))).version;
  -- Versión vieja: PT409.
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L, %s)$q$,
           pg_temp.k('pr1'), pg_temp.k('s1'), pg_temp.t('a1', d + 1, 600), v + 7)) like 'PT409:%';
  -- Encima de k1 (10:00–11:00): no.
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.k('pr1'), pg_temp.k('s1'), pg_temp.t('a1', d, 570))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  -- Al día siguiente a las 10:00: al instante, misma duración; Piso mueve su fecha.
  r := pg_temp.mover_por_hora(pg_temp.k('pr1'), pg_temp.k('s1'), pg_temp.t('a1', d + 1, 600), v);
  assert r ->> 'fecha' = (d + 1)::text and r ->> 'lote' is not null, r::text;
  assert (pg_temp.prog(pg_temp.k('pr1'))).duracion_min = 120;
  assert (pg_temp.prog(pg_temp.k('pr1'))).inicio = pg_temp.t('a1', d + 1, 600);
  assert app.cirugia_programada_de(pg_temp.k('p1')) ->> 'texto'
         = app.fecha_dia_mes(d + 1) || ', turno matutino, primera cirugía, 10:00';
  -- Material: k2 confirmado por el jefe; al cambiar de día vuelve a «Solicitado».
  assert app.fn_marcar_material(pg_temp.u('82'), null, 'confirmado') ->> 'estado' = 'confirmado';
  r := pg_temp.mover_por_hora(pg_temp.k('prk2'), pg_temp.k('s2'), pg_temp.t('a1', d + 2, 480));
  assert r -> 'avisos' @> '[{"clave": "material_regresa"}]', r::text;
  assert (select estado from public.solicitudes_material where cirugia_id = pg_temp.u('82')) = 'solicitado';
  -- Mismo día, otra hora: el material confirmado no cambia.
  perform app.fn_marcar_material(pg_temp.u('82'), null, 'confirmado');
  r := pg_temp.mover_por_hora(pg_temp.k('prk2'), pg_temp.k('s2'), pg_temp.t('a1', d + 2, 600));
  assert not (r -> 'avisos' @> '[{"clave": "material_regresa"}]'), r::text;
  assert (select estado from public.solicitudes_material where cirugia_id = pg_temp.u('82')) = 'confirmado';
  -- Sangre de un cambio de sala a la noche: fuera de los turnos de Sala 2.
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.k('prk2'), pg_temp.k('s2'), pg_temp.t('a1', d + 2, 1290))) = 'P0001: La sala no opera en ese turno';
end $$;
reset role;
-- Hoy y en el pasado: sembradas a mano (otra cirugía de consulta externa para cada una).
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado) values
  (pg_temp.u('84'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), 'externa', 'programada'),
  (pg_temp.u('85'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), 'externa', 'programada');
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                             inicio, fin, cirugia_id, estado) values
  (pg_temp.u('61'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s1'), pg_temp.hoy('a1'),
   'nocturno', pg_temp.t('a1', pg_temp.hoy('a1'), 1380), pg_temp.t('a1', pg_temp.hoy('a1'), 1410), pg_temp.u('84'), 'programada'),
  (pg_temp.u('62'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s1'), pg_temp.hoy('a1') - 2,
   'matutino', pg_temp.t('a1', pg_temp.hoy('a1') - 2, 480), pg_temp.t('a1', pg_temp.hoy('a1') - 2, 540), pg_temp.u('85'), 'programada');
update public.cirugias set programacion_actual_id = pg_temp.u('61') where id = pg_temp.u('84');
update public.cirugias set programacion_actual_id = pg_temp.u('62') where id = pg_temp.u('85');
-- El próximo festivo de A (de fábrica o de la unidad).
insert into dias select 'festivo', min(x.fecha), null
  from app.festivos_de_unidad(pg_temp.u('a1'), pg_temp.hoy('a1') + 1, pg_temp.hoy('a1') + 400) x;
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  f date := pg_temp.hoy('festivo');
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Hoy: no cambia de día; sí de hora.
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.u('61'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 1, 480)))
         = 'P0001: Hoy solo se cambia la sala, la hora o el orden';
  r := pg_temp.mover_por_hora(pg_temp.u('61'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1'), 1320));
  assert r ->> 'fecha' = pg_temp.hoy('a1')::text, r::text;
  -- Hoy no se desprograma (se suspende, etapa 3).
  assert pg_temp.error_de(format($q$select app.fn_desprogramar(%L)$q$, pg_temp.u('61')))
         = 'P0001: Solo se desprograma de mañana en adelante';
  -- Lo pasado no se toca.
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.u('62'), pg_temp.k('s1'), pg_temp.t('a1', d + 6, 480))) = 'P0001: Esa cirugía ya pasó: no se mueve';
  assert pg_temp.error_de(format($q$select app.fn_desprogramar(%L)$q$, pg_temp.u('62')))
         = 'P0001: Solo se desprograma de mañana en adelante';
  -- Un festivo no bloquea: solo avisa (y se regresa).
  assert f is not null;
  r := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', f, 480));
  assert r -> 'avisos' @> '[{"clave": "festivo"}]', r::text;
  perform pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 600));
end $$;

-- ── 4. Intercambiar y recorrer (atómicos) ───────────────────────────────────────────────────────
do $$
declare
  e date := pg_temp.hoy('a1') + 13;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('p6', (pg_temp.programar_por_hora(pg_temp.u('86'), null, pg_temp.k('s1'), pg_temp.t('a1', e, 480), 120) ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('p7', (pg_temp.programar_por_hora(pg_temp.u('87'), null, pg_temp.k('s1'), pg_temp.t('a1', e, 600), 120) ->> 'programacion_id')::uuid);
  -- Intercambio que solo cabe porque la regla se revisa al final de la operación (diferible).
  r := app.fn_intercambiar(pg_temp.k('p6'), pg_temp.k('p7'));
  perform pg_temp.guardar('lote_int', (r ->> 'lote')::uuid);
  assert (pg_temp.prog(pg_temp.k('p6'))).inicio = pg_temp.t('a1', e, 600);
  assert (pg_temp.prog(pg_temp.k('p7'))).inicio = pg_temp.t('a1', e, 480);
  assert (select count(*) from public.programacion_cambios where lote = (r ->> 'lote')::uuid and tipo = 'intercambiada') = 2;
  -- Deshacer el intercambio: las dos regresan juntas.
  assert (app.fn_deshacer_cambio((r ->> 'lote')::uuid) ->> 'deshechas')::integer = 2;
  assert (pg_temp.prog(pg_temp.k('p6'))).inicio = pg_temp.t('a1', e, 480);
  assert (pg_temp.prog(pg_temp.k('p7'))).inicio = pg_temp.t('a1', e, 600);
  -- Día e + 1: 08 (1 h), 8b 09–11, 8c 11–12.
  perform pg_temp.guardar('p8', (pg_temp.programar_por_hora(pg_temp.u('88'), null, pg_temp.k('s1'), pg_temp.t('a1', e + 1, 480), 60) ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('p8b', (pg_temp.programar_por_hora(pg_temp.u('8b'), null, pg_temp.k('s1'), pg_temp.t('a1', e + 1, 540), 120) ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('p8c', (pg_temp.programar_por_hora(pg_temp.u('8c'), null, pg_temp.k('s1'), pg_temp.t('a1', e + 1, 660), 60) ->> 'programacion_id')::uuid);
  -- Intercambiar la de 1 h con la de 2 h: la de 2 h quedaría encima. Nada cambia.
  assert pg_temp.error_de(format($q$select app.fn_intercambiar(%L, %L)$q$, pg_temp.k('p8'), pg_temp.k('p8b')))
         = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  assert pg_temp.detalle_de(format($q$select app.fn_intercambiar(%L, %L)$q$, pg_temp.k('p8'), pg_temp.k('p8b'))) = '';
  assert (pg_temp.prog(pg_temp.k('p8'))).inicio = pg_temp.t('a1', e + 1, 480);
  assert (pg_temp.prog(pg_temp.k('p8b'))).inicio = pg_temp.t('a1', e + 1, 540);
  -- Recorrer: 8c a las 08:00 recorre las otras dos con su duración y orden.
  r := app.fn_recorrer(pg_temp.k('p8c'), pg_temp.k('s1'), pg_temp.t('a1', e + 1, 480));
  assert (r ->> 'recorridas')::integer = 2, r::text;
  assert (pg_temp.prog(pg_temp.k('p8c'))).inicio = pg_temp.t('a1', e + 1, 480);
  assert (pg_temp.prog(pg_temp.k('p8'))).inicio = pg_temp.t('a1', e + 1, 540)
     and (pg_temp.prog(pg_temp.k('p8'))).fin = pg_temp.t('a1', e + 1, 600);
  assert (pg_temp.prog(pg_temp.k('p8b'))).inicio = pg_temp.t('a1', e + 1, 600)
     and (pg_temp.prog(pg_temp.k('p8b'))).fin = pg_temp.t('a1', e + 1, 720);
  assert (select count(*) from public.programacion_cambios where lote = (r ->> 'lote')::uuid and tipo = 'recorrida') = 3;
  -- Recorrer a media cirugía de otra: no; nada cambia.
  assert pg_temp.error_de(format($q$select app.fn_recorrer(%L, %L, %L)$q$,
           pg_temp.k('p8b'), pg_temp.k('s1'), pg_temp.t('a1', e + 1, 510))) = 'P0001: No alcanza el tiempo quirúrgico para esta cirugía';
  assert (pg_temp.prog(pg_temp.k('p8b'))).inicio = pg_temp.t('a1', e + 1, 600);
end $$;

-- ── 5. Desprogramar: «Programado» de ida y vuelta ───────────────────────────────────────────────
do $$
declare
  r jsonb;
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_desprogramar(pg_temp.k('pr1'), 'El paciente pidió otra fecha');
  assert r ->> 'estado_paciente' = 'listo_para_programar', r::text;
  assert app.cirugia_programada_de(pg_temp.k('p1')) is null;
  c := app.cola_piso();
  assert exists (select from jsonb_array_elements(c) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p1')
                   and (x ->> 'cirugia_id')::uuid = pg_temp.k('cx1')), c::text;
  -- Una liberada ya no se mueve.
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.k('pr1'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 20, 480))) = 'P0001: Esa cirugía ya no está programada';
end $$;
reset role;
do $$
begin
  assert pg_temp.estado(pg_temp.k('p1')) = 'listo_para_programar';
  -- Renace «Programar».
  assert exists (select from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'programar_cirugia'
                                                 and estado = 'abierto');
  assert (select estado = 'en_cola' and programacion_actual_id is null from public.cirugias where id = pg_temp.k('cx1'));
  assert (select liberada_motivo = 'desprogramada' from public.programaciones_quirofano where id = pg_temp.k('pr1'));
  assert (select motivo from public.programacion_cambios where programacion_id = pg_temp.k('pr1') and tipo = 'desprogramada')
         = 'El paciente pidió otra fecha';
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  -- Se vuelve a programar con la misma cirugía.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 20, 480), 90,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  assert (r ->> 'cirugia_id')::uuid = pg_temp.k('cx1') and r ->> 'estado_paciente' = 'programado', r::text;
  assert not (r -> 'avisos' @> '[{"clave": "vence_antes"}]'), r::text;
  perform pg_temp.guardar('pr1b', (r ->> 'programacion_id')::uuid);
  -- Los laboratorios de Piso valen 30 días: a 45 días, avisa (no impide); y se regresa.
  r := pg_temp.mover_por_hora(pg_temp.k('pr1b'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 45, 480));
  assert r -> 'avisos' @> '[{"clave": "vence_antes"}]', r::text;
  assert (select x ->> 'texto' from jsonb_array_elements(r -> 'avisos') x where x ->> 'clave' = 'vence_antes')
         like 'Los laboratorios vencen el %, antes de la cirugía.', r::text;
  perform pg_temp.mover_por_hora(pg_temp.k('pr1b'), pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 20, 480));
end $$;

-- ── 6. Deshacer ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r jsonb;
begin
  -- El suplente mueve y deshace dentro de sus 10 minutos.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  r := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 900));
  assert app.fn_deshacer_cambio((r ->> 'lote')::uuid) ->> 'deshechas' = '1';
  assert (pg_temp.prog(pg_temp.k('prk1'))).inicio = pg_temp.t('a1', d, 600);
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, r ->> 'lote')) = 'P0001: Ya se deshizo';
  -- Otro movimiento del suplente: se «envejece» abajo.
  r := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 900));
  perform pg_temp.guardar('lote_viejo', (r ->> 'lote')::uuid);
  -- Médico de base y residente no deshacen.
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, r ->> 'lote')) like '42501:%';
end $$;
reset role;
alter table public.programacion_cambios disable trigger inmutable;
update public.programacion_cambios set en = en - interval '11 minutes' where lote = pg_temp.k('lote_viejo');
alter table public.programacion_cambios enable trigger inmutable;
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r1 jsonb;
  r2 jsonb;
begin
  -- Pasados 10 minutos, el suplente ya no; el jefe titular sí.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, pg_temp.k('lote_viejo')))
         = '42501: Pasaron más de 10 minutos: pídele al jefe que la regrese';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_deshacer_cambio(pg_temp.k('lote_viejo'));
  assert (pg_temp.prog(pg_temp.k('prk1'))).inicio = pg_temp.t('a1', d, 600);
  -- Con un cambio posterior, el anterior ya no se deshace.
  r1 := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 900));
  r2 := pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 960));
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, r1 ->> 'lote'))
         = 'P0001: Esa cirugía cambió después; muévela de nuevo';
  perform app.fn_deshacer_cambio((r2 ->> 'lote')::uuid);
  assert (pg_temp.prog(pg_temp.k('prk1'))).inicio = pg_temp.t('a1', d, 900);
  -- Deshacer también cuenta como cambio posterior: el primero ya no se deshace; se mueve.
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, r1 ->> 'lote'))
         = 'P0001: Esa cirugía cambió después; muévela de nuevo';
  perform pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 600));
  -- La primera programación no se «deshace» (se desprograma).
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, pg_temp.lote_de(pg_temp.k('p6'))))
         = 'P0001: Eso no se deshace aquí';
end $$;

-- ── 7. Cola: acomodo a mano ─────────────────────────────────────────────────────────────────────
do $$
declare
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- P1 volvió a programarse: en la cola quedan P2 (detenido) y nada más.
  assert app.fn_ordenar_cola('piso', array[pg_temp.k('p2'), pg_temp.k('p3')]) = 2;
  c := app.cola_piso();
  assert (select (x ->> 'posicion')::numeric from jsonb_array_elements(c) x
           where (x ->> 'estancia_id')::uuid = pg_temp.k('p2')) = 1, c::text;
  -- Volver al sugerido: nada se borra, se anula.
  assert app.fn_ordenar_cola('piso', '{}') = 0;
  assert (select x -> 'posicion' from jsonb_array_elements(app.cola_piso()) x
           where (x ->> 'estancia_id')::uuid = pg_temp.k('p2')) = 'null'::jsonb;
  assert (select count(*) from public.cola_orden where anulado_en is not null) = 2;
  assert pg_temp.error_de($q$select app.fn_ordenar_cola('quirofano', '{}')$q$) like '22023:%';
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format($q$select app.fn_ordenar_cola('piso', array[%L]::uuid[])$q$, pg_temp.k('p2'))) like '42501:%';
end $$;

-- ── 8. La vecina y el otro servicio no ven ni tocan nada ────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.programaciones_quirofano where unidad_id = pg_temp.u('a1')) = 0;
  assert (select count(*) from public.programacion_cambios where unidad_id = pg_temp.u('a1')) = 0;
  assert (select count(*) from public.cola_orden where unidad_id = pg_temp.u('a1')) = 0;
  assert (select count(*) from public.cirugias_otros_servicios) = 0;
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.k('prk1'), pg_temp.k('sb'), pg_temp.t('a2', d, 480))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.k('prb'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) like 'P0002: Sala no encontrada';
  assert pg_temp.error_de(format($q$select app.fn_desprogramar(%L)$q$, pg_temp.k('prk1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_intercambiar(%L, %L)$q$, pg_temp.k('prk1'), pg_temp.k('prb'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_recorrer(%L, %L, %L)$q$,
           pg_temp.k('prk1'), pg_temp.k('sb'), pg_temp.t('a2', d, 480))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio(%L)$q$, pg_temp.k('lote_int'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p2'), pg_temp.k('sb'), pg_temp.t('a2', d, 600))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 60)$q$,
           pg_temp.u('81'), pg_temp.k('sb'), pg_temp.t('a2', d, 600))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select pg_temp.programar_por_hora(%L, null, %L, %L, 60)$q$,
           pg_temp.u('89'), pg_temp.k('s1'), pg_temp.t('a1', d + 30, 480))) like 'P0002: Sala no encontrada';
  assert pg_temp.error_de(format($q$select app.fn_marcar_material(%L, null, 'confirmado')$q$, pg_temp.u('82'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_marcar_material(null, %L, 'confirmado')$q$, pg_temp.k('p2'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ordenar_cola('piso', array[%L]::uuid[])$q$, pg_temp.k('p2'))) like 'P0002:%';
  assert app.cirugia_programada_de(pg_temp.k('p1')) is null;
  t := app.tablero_servicio(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 40);
  assert jsonb_array_length(t -> 'cirugias') = 1 and (t -> 'cirugias' -> 0 ->> 'id')::uuid = pg_temp.k('prb'), t::text;
  assert not exists (select from jsonb_array_elements(t -> 'salas') s where (s ->> 'id')::uuid in (pg_temp.k('s1'), pg_temp.k('s2')));
  assert app.cola_piso() = '[]'::jsonb;
  -- El otro servicio de la misma unidad tampoco mueve lo de Ortopedia.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format($q$select pg_temp.mover_por_hora(%L, %L, %L)$q$,
           pg_temp.k('prk1'), pg_temp.k('s2'), pg_temp.t('a1', d + 9, 480))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_desprogramar(%L)$q$, pg_temp.k('pr1b'))) like 'P0002:%';
  assert app.cirugia_programada_de(pg_temp.k('p1')) is null;
  assert jsonb_array_length(app.tablero_servicio(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 40) -> 'cirugias') = 1,
    'Cirugía A solo ve la suya';
  -- Escritura directa: nadie.
  assert pg_temp.error_de(format($q$insert into public.programaciones_quirofano (unidad_id, servicio_id,
      servicio_hospital_id, sala_id, fecha, inicio, fin, cirugia_id, estado)
      values (%L, %L, %L, %L, %L, now(), now() + interval '1 hour', %L, 'programada')$q$,
      pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CA'), pg_temp.k('s2'), d + 30, pg_temp.u('83'))) like '42501:%';
  assert pg_temp.error_de($q$update public.programaciones_quirofano set estado = 'propuesta'$q$) like '42501:%';
end $$;

-- ── 9. Lecturas, huella y señal en vivo ─────────────────────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  t jsonb;
  m jsonb;
  h text;
  hb text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  t := app.tablero_servicio(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 40);
  assert (t ->> 'puede_programar')::boolean and t ->> 'servicio' = 'Ortopedia A', t::text;
  -- Solo las salas del servicio (la colegiada no).
  assert jsonb_array_length(t -> 'salas') = 1 and (t -> 'salas' -> 0 ->> 'id')::uuid = pg_temp.k('s1'), t::text;
  assert jsonb_array_length(t -> 'turnos') = 3 and t -> 'turnos' -> 2 ->> 'fin' = '07:00', t::text;
  -- La suya en sala colegiada va aparte (sala_propia = false).
  assert exists (select from jsonb_array_elements(t -> 'cirugias') x
                  where (x ->> 'id')::uuid = pg_temp.k('prk2') and not (x ->> 'sala_propia')::boolean
                    and x ->> 'estado' = 'propuesta' and x -> 'material' ->> 'estado' = 'confirmado'), t::text;
  assert exists (select from jsonb_array_elements(t -> 'cirugias') x
                  where (x ->> 'id')::uuid = pg_temp.k('prk1') and (x ->> 'sala_propia')::boolean
                    and (x ->> 'inicio_min')::integer = 600 and (x ->> 'duracion_min')::integer = 60
                    and x ->> 'paciente' = 'Externa Uno' and x ->> 'origen' = 'externa'), t::text;
  -- Ninguna cirugía de otro servicio (Cirugía A tiene una en la Sala 2).
  assert not exists (select from jsonb_array_elements(t -> 'cirugias') x where x ->> 'paciente' = 'Externa Tres'), t::text;
  assert jsonb_array_length(t -> 'tramos') > 0 and jsonb_array_length(t -> 'cirujanos') = 3, t::text;
  m := app.quirofano_mes(d);
  assert exists (select from jsonb_array_elements(m) x where x ->> 'fecha' = d::text and (x ->> 'externa')::integer = 1
                   -- 1201: un solo horario (el papel del hospital, 07:30–14:00 de fábrica): 1410 (antes 1380).
                   and (x ->> 'tramo_min')::integer = 1410), m::text;
  -- Residente: ve, no programa.
  perform pg_temp.como(pg_temp.u('d6'));
  assert not (app.tablero_servicio(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 7) ->> 'puede_programar')::boolean;
  assert pg_temp.error_de(format($q$select app.tablero_servicio(%L, %L)$q$, pg_temp.hoy('a1'), pg_temp.hoy('a1') + 90))
         like '22023:%';
  -- Huella: lo de A la mueve; a B no.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  hb := app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  h := app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30);
  insert into k values ('huella', md5(h)::uuid), ('huella_b', md5(hb)::uuid);
  perform pg_temp.mover_por_hora(pg_temp.k('prk1'), pg_temp.k('s1'), pg_temp.t('a1', d, 660));
end $$;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert md5(app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30))::uuid <> pg_temp.k('huella');
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert md5(app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30))::uuid = pg_temp.k('huella_b');
end $$;
reset role;
do $$
begin
  -- Señales al tema de la unidad, sin pacientes.
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text
                    and payload ->> 'sala' = pg_temp.k('s1')::text);
  assert not exists (select from realtime.messages where topic like 'quirofano:%'
                        and (payload::text like '%Paciente%' or payload::text like '%Externa%'));
  -- Auditoría y cambios: cada operación dejó su rastro.
  assert (select count(*) from public.programacion_cambios where tipo = 'deshecha') >= 5;
end $$;

rollback;
