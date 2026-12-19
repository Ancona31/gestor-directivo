-- Pruebas de 1175 (mesa de la colegiada, P4): el acta nueva congelada al cerrar (asistentes con
-- cómo se registraron, cirugías por servicio, la semana, compromisos nuevos por servicio
-- responsable, lo que quedó fuera; sin suspendidas), la vista previa del moderador antes y después
-- del cierre, imprimir el acta solo moderadores, y los avisos de la mesa dentro de la app (al
-- moderador lo que piden después del cierre; a quien lo pidió, la respuesta). Dos unidades: la
-- vecina (B) no ve ni marca nada de A. Datos ficticios; nada depende de la hora del día.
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001175' || n)::uuid $$;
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
create temp table dias (unidad text primary key, lunes date);
-- Día n de la semana que reparte el ciclo de la carga (lunes + 14 + n).
create or replace function pg_temp.d(n integer, unidad text default 'a1') returns date
language sql stable as $$ select x.lunes + 14 + n from dias x where x.unidad = d.unidad $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.pend(id uuid) returns public.colegiada_pendientes
language sql security definer as $$ select * from public.colegiada_pendientes where colegiada_pendientes.id = pend.id $$;
create or replace function pg_temp.prog_de(pendiente uuid) returns public.programaciones_quirofano
language sql security definer as $$
  select p.* from public.programaciones_quirofano p
    join public.colegiada_pendientes x on x.programacion_id = p.id where x.id = pendiente
$$;
create or replace function pg_temp.horas(p uuid) returns text
language sql stable security definer as $$
  select app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.inicio)) || '–'
         || app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.fin) - 1)
    from public.programaciones_quirofano x where x.id = p
$$;
create or replace function pg_temp.registro(p_tipo text, p_prog uuid default null) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.mesa_registro r
   where r.tipo = p_tipo and (p_prog is null or r.programacion_id = p_prog or r.otra_programacion_id = p_prog)
$$;
create or replace function pg_temp.texto_registro(p_tipo text, p_prog uuid, p_como text default '%') returns text
language sql stable security definer as $$
  select r.texto from public.mesa_registro r
   where r.tipo = p_tipo and r.programacion_id = p_prog and r.texto like p_como order by r.orden desc limit 1
$$;
create or replace function pg_temp.compromiso(id uuid) returns public.colegiada_compromisos
language sql stable security definer as $$ select * from public.colegiada_compromisos k where k.id = compromiso.id $$;
create or replace function pg_temp.vivas() returns integer
language sql stable security definer as $$ select count(*)::integer from public.programaciones_quirofano where liberada_en is null $$;
create or replace function pg_temp.cirugia_estado(id uuid) returns text
language sql stable security definer as $$ select estado::text from public.cirugias c where c.id = cirugia_estado.id $$;
create or replace function pg_temp.cambios(p_tipo text, p_prog uuid) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.programacion_cambios c where c.programacion_id = p_prog and c.tipo = p_tipo
$$;
create or replace function pg_temp.avisos(p_tipo text) returns integer
language sql stable security definer as $$ select count(*)::integer from public.notificaciones n where n.tipo = p_tipo $$;
create or replace function pg_temp.bloqueos(sala uuid) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.mesa_bloqueos b where b.sala_id = sala and b.liberado_en is null
$$;
create or replace function pg_temp.solicitud(prog uuid) returns public.colegiada_solicitudes_cambio
language sql stable security definer as $$
  select * from public.colegiada_solicitudes_cambio s where s.programacion_id = prog and s.mesa
   order by s.estado = 'pendiente' desc, s.resuelta_en desc nulls first limit 1
$$;
-- El formulario corto de la prueba (datos ficticios).
create or replace function pg_temp.corta(paciente text, duracion integer) returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', '9800001175', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
                            'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', duracion)
$$;
create or replace function pg_temp.anotar(n text, paciente text, duracion integer, listo boolean default true) returns uuid
language plpgsql as $$
declare
  v uuid := (app.fn_anotar_pendiente(pg_temp.corta(paciente, duracion)) ->> 'id')::uuid;
begin
  if listo then
    perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  end if;
  return pg_temp.guardar(n, v);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1175', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1175', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['da', 'd2', 'd3', 'de', 'd5', 'df']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Dos', null),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Cirugía General Uno', null),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Asistente Almacén', null),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Urología Vecina', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98117505');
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
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('df'), pg_temp.u('b2'), pg_temp.u('a2'), 'colegiada', pg_temp.u('cf'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
-- Una cirugía de consulta externa de Cirugía general A, con su protocolo vigente (ficticia).
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800117513'), '1M1990OR', 'Externa Ficticia Uno');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9)
values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'externa', '55.04');
insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                        declarado_por, declarado_en, enviada_el, clave_idempotencia)
select pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('c1'), 36, h - 2, h - 2, h - 2, pg_temp.u('e3'), now(), h - 1,
       gen_random_uuid()
  from (select app.hoy_de_la_unidad(pg_temp.u('a1')) as h) z;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3', 'fija', pg_temp.sh('a1', 'GyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;
do $$
begin
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('a8'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, pg_temp.d(0), daterange(pg_temp.d(0), pg_temp.d(7)),
         now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('b8'), pg_temp.u('a2'), pg_temp.u('b2'), j.id, pg_temp.d(0, 'a2'),
         daterange(pg_temp.d(0, 'a2'), pg_temp.d(7, 'a2')),
         now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a2') and j.quitada_en is null;
end $$;

set local role authenticated;

reset role;
create or replace function pg_temp.acta(ciclo uuid) returns public.colegiada_actas
language sql stable security definer as $$
  select * from public.colegiada_actas a where a.ciclo_id = ciclo and a.tipo = 'acta'
$$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- ── 1. Carga y junta; la vista previa del acta (en vivo) ──────────────────────────────────────
do $$
declare
  r jsonb;
  s1 uuid := pg_temp.k('s1');
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.anotar('p1', 'Paciente Uno', 60);
  perform pg_temp.anotar('p2', 'Paciente Dos', 120);
  perform pg_temp.anotar('p3', 'Paciente Tres', 90);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), s1, pg_temp.d(0), 'matutino', 1::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), s1, pg_temp.d(0), 'matutino', 2::smallint);
  perform pg_temp.guardar('q2', (r ->> 'programacion_id')::uuid);
end $$;

reset role;
update public.colegiada_ciclos set junta_en = now() - interval '1 minute' where id = pg_temp.u('a8');
set local role authenticated;

do $$
declare
  r jsonb;
  x jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_llegue(pg_temp.u('a8'));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'),
         'responsable_servicio_hospital_id', pg_temp.sh('a1', 'BS'), 'texto', 'Sangre disponible',
         'programacion_id', pg_temp.k('q1')));
  r := app.mesa_acta_datos(pg_temp.u('a8'));
  assert not (r ->> 'congelada')::boolean and r -> 'actaId' = 'null'::jsonb, r::text;
  assert r -> 'asistentes' @> '[{"nombre": "Urología Uno", "origen": "app"}]'::jsonb, r -> 'asistentes';
  -- Cirugías por servicio: Urología con 2, iniciales, código + complemento y horario (minuto 59).
  x := (select z from jsonb_array_elements(r -> 'cirugias') z where z ->> 'servicio' = 'URO');
  assert (x ->> 'conteo')::int = 2, r -> 'cirugias';
  assert x -> 'lista' -> 0 ->> 'iniciales' = 'P.U.' and x -> 'lista' -> 0 ->> 'horario' = '08:00–08:59'
     and x -> 'lista' -> 0 ->> 'codigo' = '55.04' and (x -> 'lista' -> 0 ->> 'duracionMin')::int = 60, x::text;
  assert x -> 'lista' -> 1 ->> 'horario' = '09:00–10:59', x::text;
  -- La semana como quedó (bloques) y lo que quedó fuera (la lista, por servicio).
  assert jsonb_array_length(r -> 'semana') = 2 and r -> 'semana' -> 0 ->> 'servicio' = 'URO', r -> 'semana';
  x := (select z from jsonb_array_elements(r -> 'fuera') z where z ->> 'servicio' = 'URO');
  assert (x ->> 'conteo')::int = 1 and x -> 'lista' -> 0 ->> 'iniciales' = 'P.T.', r -> 'fuera';
  -- Compromisos nuevos con su cirugía; sin suspendidas.
  assert jsonb_array_length(r -> 'compromisosNuevos') = 1
     and r -> 'compromisosNuevos' -> 0 ->> 'responsableServicioHospitalId' = pg_temp.sh('a1', 'BS')::text
     and r -> 'compromisosNuevos' -> 0 -> 'cirugia' ->> 'codigo' = '55.04', r -> 'compromisosNuevos';
  assert not r ? 'suspendidas';
  assert r -> 'servicios' @> jsonb_build_array(jsonb_build_object('abreviatura', 'BS'));
  assert jsonb_array_length(r -> 'salas') = 3;
  -- El jefe no ve el acta.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format('select app.mesa_acta_datos(%L)', pg_temp.u('a8'))) like '42501:%';
end $$;

-- ── 2. Cierre: el acta de la mesa queda congelada; imprimirla, solo moderadores ────────────────
do $$
declare
  a public.colegiada_actas;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_cerrar_colegiada(pg_temp.u('a8'));
  a := pg_temp.acta(pg_temp.u('a8'));
  assert a.contenido ->> 'formato' = 'mesa' and a.contenido -> 'mesa' -> 'encabezado' ->> 'numero' = a.numero, a.contenido::text;
  assert a.contenido ? 'tablero' and a.contenido ? 'junta', 'lo de siempre sigue';
  assert a.contenido -> 'mesa' -> 'encabezado' ->> 'moderador' = 'Jefe Ortopedia A';
  assert a.contenido -> 'mesa' -> 'encabezado' ->> 'cerradaEn' is not null;
  r := app.mesa_acta_datos(pg_temp.u('a8'));
  assert (r ->> 'congelada')::boolean and r ->> 'actaId' = a.id::text, r::text;
  assert jsonb_array_length(r -> 'cirugias' -> 0 -> 'lista') = 2;
  -- Lo que cambie después no toca el acta congelada.
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_liberar(pg_temp.k('q1'));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_autorizar((pg_temp.solicitud(pg_temp.k('q1'))).id, true);
  assert jsonb_array_length(app.mesa_acta_datos(pg_temp.u('a8')) -> 'semana') = 2;
  -- Imprimir: el moderador sí; el jefe (médico de la colegiada) no; ver sí.
  r := app.acta_colegiada(a.id, 'exportar');
  assert r ->> 'numero' = a.numero;
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format('select app.acta_colegiada(%L, %L)', a.id, 'exportar')) like '42501:%';
  assert pg_temp.error_de(format('select app.acta_colegiada(%L, %L)', a.id, 'reimprimir')) like '42501:%';
  assert app.acta_colegiada(a.id, 'ver') ->> 'id' = a.id::text;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.acta_colegiada(%L, %L)', a.id, 'exportar')) like '42501:%';
end $$;

-- ── 3. Avisos de la mesa en la app ─────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  s public.colegiada_solicitudes_cambio;
begin
  perform pg_temp.como(pg_temp.u('da'));
  -- Lo que el moderador ya resolvió (q1) le dejó a quien lo pidió su respuesta.
  r := app.mesa_avisos();
  assert jsonb_array_length(r) = 1 and not (r -> 0 ->> 'porAutorizar')::boolean
     and r -> 0 ->> 'titulo' = 'Se autorizó tu cambio en la mesa de la colegiada', r::text;
  perform pg_temp.guardar('av1', (r -> 0 ->> 'id')::uuid);
  -- Pide liberar después del cierre: el moderador (jefe del anfitrión) lo ve en sus avisos.
  r := app.fn_mesa_liberar(pg_temp.k('q2'));
  assert (r ->> 'por_autorizar')::boolean, r::text;
  s := pg_temp.solicitud(pg_temp.k('q2'));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_avisos();
  assert jsonb_array_length(r) = 1 and (r -> 0 ->> 'porAutorizar')::boolean and r -> 0 ->> 'solicitudId' = s.id::text
     and r -> 0 ->> 'titulo' = 'URO pide liberar un lugar después del cierre', r::text;
  -- Resuelta, deja de avisar.
  perform app.fn_mesa_autorizar(s.id, false, 'falta_material');
  assert jsonb_array_length(app.mesa_avisos()) = 0;
  -- Quien lo pidió: dos respuestas; las marca vistas (solo las suyas).
  perform pg_temp.como(pg_temp.u('da'));
  r := app.mesa_avisos();
  assert jsonb_array_length(r) = 2 and r @> '[{"cuerpo": "Liberar un lugar · Motivo: falta material."}]'::jsonb, r::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_mesa_avisos_vistos(array[pg_temp.k('av1')]) = 0, 'no es suyo';
  perform pg_temp.como(pg_temp.u('d2'));
  assert jsonb_array_length(app.mesa_avisos()) = 0;
  assert app.fn_mesa_avisos_vistos(array[pg_temp.k('av1')]) = 0, 'no es suyo';
  perform pg_temp.como(pg_temp.u('da'));
  assert app.fn_mesa_avisos_vistos(array[pg_temp.k('av1')]) = 1;
  assert jsonb_array_length(app.mesa_avisos()) = 1;
  assert pg_temp.error_de('select app.fn_mesa_avisos_vistos(null)') like '22023:%';
end $$;

-- ── 4. La vecina no ve ni toca nada de A ──────────────────────────────────────────────────────
do $$
declare
  a public.colegiada_actas := pg_temp.acta(pg_temp.u('a8'));
begin
  perform pg_temp.como(pg_temp.u('df'));
  assert jsonb_array_length(app.mesa_avisos()) = 0;
  assert app.fn_mesa_avisos_vistos(array(select pg_temp.k('av1'))) = 0;
  assert pg_temp.error_de(format('select app.acta_colegiada(%L, %L)', a.id, 'ver')) like 'P0002:%';
  -- El jefe de B (moderador de B): ni el acta de A, ni su vista previa, ni sus avisos.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.acta_colegiada(%L, %L)', a.id, 'exportar')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.mesa_acta_datos(%L)', pg_temp.u('a8'))) like 'P0002:%';
  assert jsonb_array_length(app.mesa_avisos()) = 0;
  assert app.fn_mesa_avisos_vistos(array(select pg_temp.k('av1'))) = 0;
end $$;

rollback;
