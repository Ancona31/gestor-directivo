-- Prueba de 1334 (enlace público de la programación oficial del día): antes de liberar no existe; uno por
-- liberación (los días que se liberan juntos, uno para todos); compartir, apagar, encender y cambiar; lo
-- que sale y, sobre todo, lo que NO sale (afiliación, agregado, edad, sexo, diagnóstico y códigos); la
-- versión nueva y lo que falta liberar; caduca al terminar el último día en la hora de la unidad;
-- permisos, freno y registro. Dos unidades en zonas distintas (el escenario de 1245): la vecina no ve ni
-- toca nada. El reloj es app.oficial_ahora, que aquí lee un ajuste de la prueba (se deshace con ella).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001334' || n)::uuid $$;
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
  select jsonb_build_object('paciente', paciente, 'nss', '9800001253', 'agregado', '1F1980OR',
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1334', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1334', 'America/Tijuana');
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98125305');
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
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800125313'), '1M1990OR', 'Externa Ficticia Uno');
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
  -- 1186: la sala fija ya no cierra la mesa a los demás; la cierran sus chips (solo GyO).
  perform app.fn_mesa_guardar_permitidos(pg_temp.k('s3'), false, jsonb_build_array(pg_temp.sh('a1', 'GyO')));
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
create or replace function app.oficial_ahora(p_unidad uuid) returns timestamptz
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(nullif(current_setting('pruebas.ahora', true), '')::timestamptz, now())
$$;
-- Son las «hora» del día n (lunes = 0) en la unidad A.
create or replace function pg_temp.son(n integer, hora text) returns void
language sql security definer as $$
  select set_config('pruebas.ahora', ((pg_temp.d(n) + hora::time) at time zone 'America/Mexico_City')::text, true)
$$;
create or replace function pg_temp.dias(variadic n integer[]) returns date[]
language sql stable as $$ select array(select pg_temp.d(x) from unnest(n) x order by 1) $$;
create or replace function pg_temp.dia(n integer) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.mesa_oficial(pg_temp.d(n)) -> 'dias') x where x ->> 'fecha' = pg_temp.d(n)::text
$$;
create or replace function pg_temp.paquete() returns date[]
language sql stable security definer as $$ select t.paquete from app.oficial_momento(pg_temp.u('a1')) t $$;
create or replace function pg_temp.copia(n integer, v integer) returns public.mesa_liberaciones
language sql stable security definer as $$
  select * from public.mesa_liberaciones x where x.unidad_id = pg_temp.u('a1') and x.fecha = pg_temp.d(n) and x.version = v
$$;
create or replace function pg_temp.publicadas(servicio uuid, n integer) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.publicaciones_dia x where x.servicio_id = servicio and x.fecha = pg_temp.d(n)
$$;
create or replace function pg_temp.papel(n integer, v integer default null) returns jsonb
language sql as $$ select app.fn_mesa_papel_oficial(array[pg_temp.d(n)], v) -> 'dias' -> 0 $$;
create or replace function pg_temp.fila(filas jsonb, quien text) returns jsonb
language sql immutable as $$ select x from jsonb_array_elements(filas) x where x ->> 'paciente' = quien $$;
grant execute on all functions in schema pg_temp to public;

-- Ningún festivo de fábrica se mete en las semanas de la prueba (corre cualquier día del año).
insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
  select pg_temp.u('a1'), pg_temp.u('b1'), f.fecha, f.nombre, 'quitado'
    from app.festivos_de_unidad(pg_temp.u('a1'), pg_temp.d(-7), pg_temp.d(21)) f;

-- Cirugías confirmadas: tres del formulario corto y una de Argus (Cirugía general); una urgencia.
set local role authenticated;
do $$
declare
  v text;
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  for v in select unnest(array['p1', 'p2', 'p3']) loop
    perform pg_temp.guardar(v, (app.fn_anotar_pendiente(pg_temp.corta('Paciente ' || v, 60)
                                 || jsonb_build_object('procedencia', case when v = 'p1' then 'Cama 218' end)) ->> 'id')::uuid);
    perform app.fn_mesa_requisitos('pendiente', pg_temp.k(v), '{"vpo": true, "vpa": true, "labs": true}');
  end loop;
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.d(1), 'matutino', 1::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.d(1), 'matutino', 2::smallint);
  perform pg_temp.guardar('q2', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p3'), pg_temp.k('s2'), pg_temp.d(5), 'matutino', 1::smallint);
  perform pg_temp.guardar('q3', (r ->> 'programacion_id')::uuid);
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_mesa_apartar('cirugia', pg_temp.u('c1'), pg_temp.k('s2'), pg_temp.d(1), 'vespertino', 1::smallint, false, 90);
  perform pg_temp.guardar('qc', (r ->> 'programacion_id')::uuid);
end $$;
reset role;
do $$
begin
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set estado = 'programada' where unidad_id = pg_temp.u('a1');
  -- Una en la sala propia de Ginecología y una urgencia con lugar en la sala.
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9)
  values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'urgencia', '55.04');
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CG'), pg_temp.k('s2'), pg_temp.d(1), 'nocturno',
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(1), 1300), app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(1), 1360),
          pg_temp.u('c9'), 'programada');
  perform set_config('app.mesa_escribe', '', true);
end $$;

-- Lo que ve quien abre el enlace, como el servidor (service_role). Interna de la prueba.
create or replace function pg_temp.hash(t text) returns bytea language sql immutable as $$ select sha256(t::bytea) $$;
create or replace function pg_temp.abrir(t text, ip text default '198.51.100.7') returns jsonb
language sql security definer as $$ select app.programacion_del_dia(pg_temp.hash(t), ip) $$;
-- El enlace que tiene a la vista quien lo cambia o lo apaga: el vigente de ese día en la unidad de la sesión.
create or replace function pg_temp.huella(t text, ip text default '198.51.100.7') returns text
language sql security definer as $$ select app.programacion_del_dia_huella(pg_temp.hash(t), ip) $$;
create or replace function pg_temp.visto(n integer) returns uuid
language sql stable security definer as $$
  select e.id from privado.oficial_enlaces e
   where e.apagado_en is null and pg_temp.d(n) = any (e.dias)
     and e.unidad_id = (select p.unidad_id from public.personal p where p.auth_user_id = auth.uid())
$$;
create or replace function pg_temp.enlace(accion text, n integer, id text default null, t text default null) returns jsonb
language sql as $$ select app.fn_oficial_enlace(accion, pg_temp.d(n), pg_temp.u(id), pg_temp.hash(t), 7, pg_temp.visto(n)) $$;
create or replace function pg_temp.enlaces() returns integer
language sql stable security definer as $$ select count(*)::integer from privado.oficial_enlaces $$;
create or replace function pg_temp.lecturas(id text) returns integer
language sql stable security definer as $$
  select count(*)::integer from auditoria.lecturas l
   where l.objeto_tipo = 'oficial_enlace' and l.objeto_id = pg_temp.u(lecturas.id) and l.unidad_id = pg_temp.u('a1')
$$;
-- Ni un dato de más: las únicas llaves permitidas, y ningún valor de los que no deben salir.
create or replace function pg_temp.limpio(r jsonb) returns void
language plpgsql as $$
declare
  x text;
begin
  assert (select array_agg(distinct k order by k) from jsonb_object_keys(r) k)
         = array['caduca_en', 'dias', 'estado', 'faltan_ms', 'hospital', 'huella', 'zona'], r::text;
  assert not exists (select from jsonb_array_elements(r -> 'dias') d, jsonb_object_keys(d) k
                      where k not in ('fecha', 'festivo', 'version', 'liberada_en', 'por_liberar', 'filas')), r::text;
  assert not exists (select from jsonb_array_elements(r -> 'dias') d, jsonb_array_elements(d -> 'filas') f, jsonb_object_keys(f) k
                      where k not in ('sala', 'turno', 'inicio', 'fin', 'servicio', 'procedencia', 'paciente',
                                      'procedimiento', 'cirujano', 'anestesiologo', 'marca')), r::text;
  assert not exists (select from jsonb_array_elements(r -> 'dias') d, jsonb_array_elements(d -> 'filas') f,
                              jsonb_object_keys(case when jsonb_typeof(f -> 'marca') = 'object' then f -> 'marca' else '{}' end) k
                      where k not in ('tipo', 'antes')), r::text;
  foreach x in array array['9800001253', '9800125313', '1F1980OR', '1M1990OR', '55.04', 'N20.0', 'Litiasis', 'afiliación',
                           'agregado', 'diagnóstico', 'CIE'] loop
    assert strpos(r::text, x) = 0, x || ' salió en ' || r::text;
  end loop;
  -- Tampoco ids de nada.
  assert r::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', r::text;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. La tabla y los permisos ──────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.oficial_enlaces'::regclass);
  foreach f in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
    assert not has_table_privilege('authenticated', 'privado.oficial_enlaces', f), f;
    assert not has_table_privilege('service_role', 'privado.oficial_enlaces', f), f;
    assert not has_table_privilege('anon', 'privado.oficial_enlaces', f), f;
  end loop;
end $$;

-- ── 2. Antes de liberar no existe; quien no modera, nada ────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.son(0, '14:05');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.oficial_enlace_de(pg_temp.d(1));
  assert not (r ->> 'liberada')::boolean and r -> 'enlace' = 'null'::jsonb, r::text;
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', 1, ''91'', ''uno'')') = 'P0001: Ese día todavía no se libera';
  assert pg_temp.enlaces() = 0;
  perform app.fn_mesa_liberar_oficial(pg_temp.dias(1));
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), pg_temp.k('s1'), 'matutino', null, 'Dra. Ana Ficticia');
  -- La jefa de otro servicio, el médico de base, la colegiada y sin sesión.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', 1, ''91'', ''uno'')') like '42501:%';
  assert pg_temp.error_de(format('select app.oficial_enlace_de(%L)', pg_temp.d(1))) like '42501:%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', 1, ''91'', ''uno'')') like '42501:%';
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', 1, ''91'', ''uno'')') like '42501:%';
  perform pg_temp.como(null);
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', 1, ''91'', ''uno'')') like '42501:%';
  -- Nadie con sesión llega a la lectura pública: solo el servidor.
  assert pg_temp.error_de('select app.programacion_del_dia(pg_temp.hash(''uno''), null)') like '42501:%';
end $$;
reset role;
set local role anon;
do $$ begin
  assert pg_temp.error_de('select app.programacion_del_dia(pg_temp.hash(''uno''), null)') like '42501:%';
end $$;
reset role;

-- ── 3. Compartir: el mismo enlace, y solo lo de la maqueta ──────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
  f jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_oficial_enlace(''compartir'', %L)', pg_temp.d(1))) = '22023: Enlace inválido';
  assert pg_temp.error_de(format('select app.fn_oficial_enlace(''otra'', %L)', pg_temp.d(1))) = '22023: Acción inválida';
  r := pg_temp.enlace('compartir', 1, '91', 'uno');
  assert r -> 'enlace' ->> 'id' = pg_temp.u('91')::text and r -> 'dias' = to_jsonb(pg_temp.dias(1))
         and not (r ->> 'apagado')::boolean and not (r ->> 'caducado')::boolean, r::text;
  -- Caduca al terminar ese día en la hora de la unidad.
  assert (r ->> 'caduca_en')::timestamptz = (pg_temp.d(2)::timestamp at time zone 'America/Mexico_City'), r::text;
  -- Otro toque (u otro moderador): el mismo.
  assert pg_temp.enlace('compartir', 1, '92', 'dos') -> 'enlace' ->> 'id' = pg_temp.u('91')::text;
  assert pg_temp.enlaces() = 1;
  assert pg_temp.abrir('dos') = '{"estado": "no_disponible"}';

  r := pg_temp.abrir('uno');
  perform pg_temp.limpio(r);
  assert r ->> 'estado' = 'publicada' and r ->> 'hospital' = 'Hospital de prueba A 1334', r::text;
  r := r -> 'dias' -> 0;
  assert r ->> 'fecha' = pg_temp.d(1)::text and r ->> 'version' = '1' and not (r ->> 'por_liberar')::boolean, r::text;
  assert (select string_agg(x ->> 'paciente', ' · ' order by n) from jsonb_array_elements(r -> 'filas') with ordinality z (x, n))
         = 'Paciente p1 · Paciente p2 · Externa Ficticia Uno', r::text;
  f := pg_temp.fila(r -> 'filas', 'Paciente p1');
  assert f = jsonb_build_object('sala', 'Sala 1', 'turno', 'matutino', 'inicio', '08:00', 'fin', '08:59', 'servicio', 'URO',
                                'procedencia', 'Cama 218', 'paciente', 'Paciente p1', 'procedimiento', 'Nefrolitotomía ficticia',
                                'cirujano', 'Dr. Prueba Ficticio', 'anestesiologo', 'Dra. Ana Ficticia', 'marca', null), f::text;
  -- Cada vez que se abre queda anotado.
  assert pg_temp.lecturas('91') = 1;
  -- La cama cambia sin versión nueva y sin pedir que se libere.
  perform app.fn_mesa_poner_procedencia(pg_temp.k('q1'), 'Cama 305');
  r := pg_temp.abrir('uno') -> 'dias' -> 0;
  assert pg_temp.fila(r -> 'filas', 'Paciente p1') ->> 'procedencia' = 'Cama 305' and not (r ->> 'por_liberar')::boolean;
end $$;
reset role;

-- ── 4. Cambia: avisa sin decir qué; con la versión 2, lo marca sin contar de más ────────────────
do $$
begin
  -- p1: solo afiliación y diagnóstico (aquí no se ven). p2: cirujano y hora. La externa se va; llega p3.
  update public.cirugias_otros_servicios o set nss = '9800009999', diagnostico_texto = 'Secreto ficticio'
    from public.programaciones_quirofano p where p.id = pg_temp.k('q1') and o.id = p.cirugia_otro_id;
  update public.cirugias_otros_servicios o set cirujano_nombre = 'Dra. Nueva Ficticia'
    from public.programaciones_quirofano p where p.id = pg_temp.k('q2') and o.id = p.cirugia_otro_id;
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set inicio = inicio + interval '30 minutes', fin = fin + interval '30 minutes'
   where id = pg_temp.k('q2');
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada' where id = pg_temp.k('qc');
  update public.programaciones_quirofano set fecha = pg_temp.d(1), turno = 'vespertino', sala_id = pg_temp.k('s3'), espacio = 1,
         inicio = app.instante_en_unidad(unidad_id, pg_temp.d(1), 900), fin = app.instante_en_unidad(unidad_id, pg_temp.d(1), 960)
   where id = pg_temp.k('q3');
  perform set_config('app.mesa_escribe', '', true);
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
  t text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.abrir('uno');
  perform pg_temp.limpio(r);
  r := r -> 'dias' -> 0;
  assert r ->> 'version' = '1' and (r ->> 'por_liberar')::boolean, r::text;
  -- La última liberada, sin decir qué cambió.
  assert pg_temp.fila(r -> 'filas', 'Paciente p2') ->> 'cirujano' = 'Dr. Prueba Ficticio' and pg_temp.fila(r -> 'filas', 'Paciente p3') is null;
  assert not exists (select from jsonb_array_elements(r -> 'filas') f where f -> 'marca' <> 'null'::jsonb), r::text;

  perform app.fn_mesa_version_oficial(pg_temp.d(1), 1);
  r := pg_temp.abrir('uno');
  perform pg_temp.limpio(r);
  t := r::text;
  assert strpos(t, 'Secreto') = 0 and strpos(t, '9800009999') = 0, t;
  r := r -> 'dias' -> 0;
  assert r ->> 'version' = '2' and not (r ->> 'por_liberar')::boolean, r::text;
  assert pg_temp.fila(r -> 'filas', 'Paciente p1') -> 'marca' = 'null'::jsonb, 'lo que aquí no se ve no se menciona';
  assert pg_temp.fila(r -> 'filas', 'Paciente p2') -> 'marca' = '{"tipo": "cambio", "antes": "09:00; Dr. Prueba Ficticio"}'::jsonb,
         pg_temp.fila(r -> 'filas', 'Paciente p2')::text;
  assert pg_temp.fila(r -> 'filas', 'Externa Ficticia Uno') -> 'marca' = '{"tipo": "quitada"}'::jsonb;
  assert pg_temp.fila(r -> 'filas', 'Paciente p3') -> 'marca' = '{"tipo": "nueva"}'::jsonb;
end $$;

-- ── 5. Apagar, encender y cambiar; inexistente, apagado y caducado son lo mismo ─────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.enlace('apagar', 1);
  assert (r ->> 'apagado')::boolean and r -> 'enlace' = 'null'::jsonb, r::text;
  assert pg_temp.abrir('uno') = '{"estado": "no_disponible"}' and pg_temp.abrir('no existe') = '{"estado": "no_disponible"}';
  assert pg_temp.enlace('apagar', 1) = r, 'apagarlo dos veces no cambia nada';
  -- «Compartir» no lo vuelve a encender solo; «encender», sí, y es otro.
  assert pg_temp.enlace('compartir', 1, '92', 'dos') = r;
  assert pg_temp.enlace('encender', 1, '92', 'dos') -> 'enlace' ->> 'id' = pg_temp.u('92')::text;
  assert pg_temp.abrir('uno') = '{"estado": "no_disponible"}' and pg_temp.abrir('dos') ->> 'estado' = 'publicada';
  -- La huella que pregunta la página abierta: la misma que recibió al abrir; del apagado y del inventado, nada.
  assert pg_temp.abrir('dos') ->> 'huella' = pg_temp.huella('dos') and pg_temp.huella('uno') is null
     and pg_temp.huella('no existe') is null;
  -- Cambiar: el de antes deja de abrir.
  assert pg_temp.enlace('cambiar', 1, '93', 'tres') -> 'enlace' ->> 'id' = pg_temp.u('93')::text;
  assert pg_temp.abrir('dos') = '{"estado": "no_disponible"}' and pg_temp.abrir('tres') ->> 'estado' = 'publicada';
  -- Otra persona, con la pantalla de antes: no apaga ni cambia el nuevo; se entera de cuál es el de ahora.
  r := app.fn_oficial_enlace('apagar', pg_temp.d(1), null, null, null, pg_temp.u('92'));
  assert (r ->> 'choque')::boolean and r -> 'enlace' ->> 'id' = pg_temp.u('93')::text, r::text;
  r := app.fn_oficial_enlace('cambiar', pg_temp.d(1), pg_temp.u('95'), pg_temp.hash('cinco'), 7, pg_temp.u('92'));
  assert (r ->> 'choque')::boolean and r -> 'enlace' ->> 'id' = pg_temp.u('93')::text, r::text;
  assert pg_temp.abrir('tres') ->> 'estado' = 'publicada' and pg_temp.enlaces() = 3;
  -- 23:59 de ese día, todavía; a la medianoche de la unidad, ya no.
  perform pg_temp.son(1, '23:59');
  assert pg_temp.abrir('tres') ->> 'estado' = 'publicada';
  assert (pg_temp.abrir('tres') ->> 'faltan_ms')::bigint = 60000, 'un minuto para vaciarse';
  perform pg_temp.son(2, '00:00');
  assert pg_temp.huella('tres') is null;
  assert pg_temp.abrir('tres') = '{"estado": "no_disponible"}';
  r := app.oficial_enlace_de(pg_temp.d(1));
  assert (r ->> 'caducado')::boolean and r -> 'enlace' = 'null'::jsonb, r::text;
  assert pg_temp.error_de('select pg_temp.enlace(''cambiar'', 1, ''94'', ''cuatro'')') = 'P0001: Esa programación ya terminó';
  assert pg_temp.enlaces() = 3;
end $$;

-- ── 6. Viernes: sábado a lunes, un enlace; cada día se quita al terminar ────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.son(4, '14:05');
  perform app.fn_mesa_liberar_oficial(pg_temp.dias(5, 6, 7));
  r := pg_temp.enlace('compartir', 6, '95', 'cinco');
  assert r -> 'dias' = to_jsonb(pg_temp.dias(5, 6, 7)), r::text;
  assert pg_temp.enlace('compartir', 7, '96', 'seis') -> 'enlace' ->> 'id' = pg_temp.u('95')::text, 'de cualquiera de los tres, el mismo';
  assert app.oficial_enlace_de(pg_temp.d(1)) -> 'enlace' = 'null'::jsonb, 'el del martes es otro';
  r := pg_temp.abrir('cinco', '198.51.100.8');
  assert jsonb_array_length(r -> 'dias') = 3, r::text;
  perform pg_temp.son(6, '09:00');
  r := pg_temp.abrir('cinco', '198.51.100.8');
  assert (select array_agg((x ->> 'fecha')::date) from jsonb_array_elements(r -> 'dias') x) = pg_temp.dias(6, 7), r::text;
  perform pg_temp.son(7, '23:59');
  assert jsonb_array_length(pg_temp.abrir('cinco', '198.51.100.8') -> 'dias') = 1;
  perform pg_temp.son(8, '00:00');
  assert pg_temp.abrir('cinco', '198.51.100.8') = '{"estado": "no_disponible"}';
end $$;

-- ── 7. La vecina: ni ve, ni comparte, ni apaga lo de aquí ───────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.son(4, '14:10');
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := app.oficial_enlace_de(pg_temp.d(5));
  assert not (r ->> 'liberada')::boolean and r -> 'enlace' = 'null'::jsonb, r::text;
  assert pg_temp.error_de('select pg_temp.enlace(''apagar'', 5)') = 'P0001: Ese día todavía no se libera';
  assert pg_temp.error_de('select pg_temp.enlace(''cambiar'', 5, ''97'', ''siete'')') = 'P0001: Ese día todavía no se libera';
  assert pg_temp.abrir('cinco', '198.51.100.9') ->> 'estado' = 'publicada', 'el de aquí sigue abierto';
end $$;
reset role;
do $$
declare
  a public.mesa_liberaciones;
begin
  select * into a from public.mesa_liberaciones x where x.unidad_id = pg_temp.u('a1') and x.fecha = pg_temp.d(5);
  insert into public.mesa_liberaciones (unidad_id, servicio_id, fecha, version, contenido, liberada_por, liberada_en)
  values (pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.d(5), 1, '{"filas": [], "festivo": null}', pg_temp.u('e2'), a.liberada_en);
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := pg_temp.enlace('compartir', 5, '98', 'ocho');
  assert r -> 'dias' = to_jsonb(pg_temp.dias(5)), 'liberadas en el mismo instante, cada hospital la suya: ' || r::text;
  assert (r ->> 'caduca_en')::timestamptz = (pg_temp.d(6)::timestamp at time zone 'America/Tijuana'), r::text;
  r := pg_temp.abrir('ocho', '198.51.100.9');
  assert r ->> 'hospital' = 'Hospital de prueba B 1334' and r -> 'dias' -> 0 -> 'filas' = '[]'::jsonb, r::text;
  perform pg_temp.enlace('apagar', 5);
  assert pg_temp.abrir('cinco', '198.51.100.9') ->> 'estado' = 'publicada';
end $$;
reset role;

-- ── 8. El freno ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  i integer;
begin
  for i in 1..20 loop
    assert pg_temp.abrir('inventado ' || i, '203.0.113.5') = '{"estado": "no_disponible"}', i::text;
  end loop;
  assert pg_temp.abrir('uno más', '203.0.113.5') = '{"estado": "espera"}', 'quien prueba enlaces espera';
  assert pg_temp.abrir('cinco', '203.0.113.5') ->> 'estado' = 'publicada', 'el vigente pasa siempre';
  assert pg_temp.abrir('cinco', '203.0.113.77') ->> 'estado' = 'publicada', 'los demás no';
  -- Uno que sí existió y se apagó no cuenta, por más veces que se abra; el bueno sigue abriendo.
  for i in 1..25 loop
    assert pg_temp.abrir('dos', '203.0.113.9') = '{"estado": "no_disponible"}', i::text;
  end loop;
  assert pg_temp.abrir('inventado', '203.0.113.9') = '{"estado": "no_disponible"}', 'los apagados no contaron';
  for i in 1..150 loop
    perform pg_temp.abrir('cinco', '203.0.113.9');
  end loop;
  assert pg_temp.abrir('cinco', '203.0.113.9') ->> 'estado' = 'publicada', 'muchos desde la misma red';
  -- «¿Sigue vigente?» cuenta para el mismo freno, y a quien tiene abierto uno vigente nunca lo detiene.
  for i in 1..20 loop
    assert pg_temp.huella('inventado ' || i, '203.0.113.11') is null;
  end loop;
  assert pg_temp.abrir('uno más', '203.0.113.11') = '{"estado": "espera"}', 'las dos consultas suman';
  assert pg_temp.huella('cinco', '203.0.113.11') = pg_temp.abrir('cinco', '203.0.113.11') ->> 'huella', 'el vigente, siempre';
  for i in 1..25 loop
    assert pg_temp.huella('dos', '203.0.113.12') is null;
  end loop;
  assert pg_temp.abrir('inventado', '203.0.113.12') = '{"estado": "no_disponible"}', 'preguntar por uno apagado no cuenta';
  -- Direcciones raras no rompen nada.
  assert pg_temp.abrir('cinco', 'basura') ->> 'estado' = 'publicada' and pg_temp.abrir('cinco', null) ->> 'estado' = 'publicada';
end $$;
rollback;
