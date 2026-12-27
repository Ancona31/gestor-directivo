-- Prueba de 1394 (la dirección pública de la programación es siempre la misma; sigue a 1334): antes de liberar no
-- existe; una por hospital (la de quien libera); igual tras apagar y encender, tras liberar otro día y otra versión; cambia solo al
-- «cambiar», y la de antes no vuelve; lo que sale y, sobre todo, lo que NO sale (afiliación, agregado, edad, sexo,
-- diagnóstico y códigos); lo último liberado de hoy en adelante, nunca un día pasado; nada liberado; el logo; los enlaces de
-- un día repartidos antes; permisos, dos moderadores a la vez y repetir sin respuesta, freno y registro. Dos unidades en zonas distintas (el
-- escenario de 1245), y otro servicio en la primera: la vecina no ve ni toca nada. El reloj es app.oficial_ahora, que aquí
-- lee un ajuste de la prueba (se deshace con ella).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001394' || n)::uuid $$;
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1394', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1394', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f5']) x;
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', pg_temp.u('f5')),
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
-- El segundo moderador del hospital A: un médico de base con su cuenta.
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), pg_temp.u('b1'));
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
create or replace function pg_temp.huella(t text, ip text default '198.51.100.7') returns text
language sql security definer as $$ select app.programacion_del_dia_huella(pg_temp.hash(t), ip) $$;
create or replace function pg_temp.logo(t text, ip text default '198.51.100.7') returns text
language sql security definer as $$ select app.programacion_del_dia_logo(pg_temp.hash(t), ip) $$;
-- El enlace que tiene a la vista quien lo cambia o lo apaga: el vigente en la unidad de la sesión.
create or replace function pg_temp.visto() returns uuid
language sql stable security definer as $$
  select e.id from privado.programacion_enlaces e
   where e.cambiado_en is null
     and e.unidad_id = (select p.unidad_id from public.personal p where p.auth_user_id = auth.uid())
$$;
create or replace function pg_temp.movimiento() returns integer
language sql stable security definer as $$
  select e.movimiento from privado.programacion_enlaces e where e.id = pg_temp.visto()
$$;
-- Con lo que hay ahora a la vista; sin el movimiento, que se revisa aparte (5b).
create or replace function pg_temp.enlace(accion text, id text default null, t text default null) returns jsonb
language sql as $$
  select app.fn_programacion_enlace(accion, pg_temp.u(id), pg_temp.hash(t), 7, pg_temp.visto(), pg_temp.movimiento())
         #- '{enlace,movimiento}'
$$;
-- Con lo que esa pantalla tenía a la vista.
create or replace function pg_temp.con(accion text, visto text, mov integer, id text default null, t text default null) returns jsonb
language sql as $$ select app.fn_programacion_enlace(accion, pg_temp.u(id), pg_temp.hash(t), 7, pg_temp.u(visto), mov) $$;
-- Cómo queda: enlace, apagado, movimiento y, si chocó, quién.
create or replace function pg_temp.corto(r jsonb) returns text
language sql immutable as $$
  select concat_ws(' ', right(r #>> '{enlace,id}', 2), case when (r #>> '{enlace,apagado}')::boolean then 'apagado' else 'encendido' end,
                   r #>> '{enlace,movimiento}', r #>> '{choque,por,nombre}')
$$;
create or replace function pg_temp.json_de(id text, apagado boolean default false) returns jsonb
language sql immutable as $$
  select jsonb_build_object('enlace', jsonb_build_object('id', pg_temp.u(json_de.id), 'version_clave', 7, 'apagado', apagado))
$$;
create or replace function pg_temp.enlaces() returns integer
language sql stable security definer as $$ select count(*)::integer from privado.programacion_enlaces $$;
create or replace function pg_temp.lecturas(id text) returns integer
language sql stable security definer as $$
  select count(*)::integer from auditoria.lecturas l
   where l.objeto_tipo = 'oficial_enlace' and l.objeto_id = pg_temp.u(lecturas.id) and l.unidad_id = pg_temp.u('a1')
$$;
create or replace function pg_temp.fechas(r jsonb) returns date[]
language sql immutable as $$ select array_agg((x ->> 'fecha')::date order by n) from jsonb_array_elements(r -> 'dias') with ordinality t (x, n) $$;
-- Ni un dato de más: las únicas llaves permitidas, y ningún valor de los que no deben salir.
create or replace function pg_temp.limpio(r jsonb) returns void
language plpgsql as $$
declare
  x text;
begin
  assert (select array_agg(distinct k order by k) from jsonb_object_keys(r) k)
         = array['dias', 'estado', 'faltan_ms', 'fijo', 'hospital', 'hoy', 'huella', 'logo', 'zona'], r::text;
  assert not exists (select from jsonb_array_elements(r -> 'dias') d, jsonb_object_keys(d) k
                      where k not in ('fecha', 'festivo', 'version', 'liberada_en', 'por_liberar', 'filas')), r::text;
  assert not exists (select from jsonb_array_elements(r -> 'dias') d, jsonb_array_elements(d -> 'filas') f, jsonb_object_keys(f) k
                      where k not in ('sala', 'turno', 'horario', 'inicio', 'fin', 'servicio', 'procedencia', 'paciente',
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

-- ── 1. Las tablas y los permisos ─────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
  r text;
begin
  foreach t in array array['privado.oficial_enlaces', 'privado.programacion_enlaces'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    foreach f in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
      foreach r in array array['authenticated', 'service_role', 'anon'] loop
        assert not has_table_privilege(r, t, f), concat_ws(' ', r, f, t);
      end loop;
    end loop;
  end loop;
end $$;

-- ── 2. Antes de liberar no existe; quien no modera, nada ────────────────────────────────────────
set local role authenticated;
do $$
declare
  x text;
begin
  perform pg_temp.son(0, '14:05');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', ''91'', ''uno'')') = 'P0001: Todavía no se libera ninguna programación';
  assert pg_temp.enlaces() = 0;
  perform app.fn_mesa_liberar_oficial(pg_temp.dias(1));
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), pg_temp.k('s1'), 'matutino', null, 'Dra. Ana Ficticia');
  -- La jefa de otro servicio del mismo hospital, el médico de base, la colegiada y sin sesión: ninguna de las cuatro cosas.
  foreach x in array array['compartir', 'encender', 'cambiar', 'apagar'] loop
    perform pg_temp.cuenta(pg_temp.u('f3'));
    assert pg_temp.error_de(format('select pg_temp.enlace(%L, ''91'', ''uno'')', x)) like '42501:%', x;
    perform pg_temp.como(pg_temp.u('d5'));
    assert pg_temp.error_de(format('select pg_temp.enlace(%L, ''91'', ''uno'')', x)) like '42501:%', x;
    perform pg_temp.como(pg_temp.u('da'));
    assert pg_temp.error_de(format('select pg_temp.enlace(%L, ''91'', ''uno'')', x)) like '42501:%', x;
    perform pg_temp.como(null);
    assert pg_temp.error_de(format('select pg_temp.enlace(%L, ''91'', ''uno'')', x)) like '42501:%', x;
  end loop;
  -- Nadie con sesión llega a la lectura pública: solo el servidor.
  assert pg_temp.error_de('select app.programacion_del_dia(pg_temp.hash(''uno''), null)') like '42501:%';
  assert pg_temp.error_de('select app.programacion_del_dia_logo(pg_temp.hash(''uno''), null)') like '42501:%';
end $$;
reset role;
set local role anon;
do $$ begin
  assert pg_temp.error_de('select app.programacion_del_dia(pg_temp.hash(''uno''), null)') like '42501:%';
  assert pg_temp.error_de('select app.programacion_del_dia_logo(pg_temp.hash(''uno''), null)') like '42501:%';
end $$;
reset role;

-- ── 3. Compartir: la misma dirección, y solo lo de la maqueta ───────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
  f jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de('select app.fn_programacion_enlace(''compartir'')') = '22023: Enlace inválido';
  assert pg_temp.error_de('select app.fn_programacion_enlace(''otra'')') = '22023: Acción inválida';
  r := pg_temp.enlace('compartir', '91', 'uno');
  assert r = pg_temp.json_de('91'), r::text;
  -- Otro toque (u otro moderador): el mismo.
  assert pg_temp.enlace('compartir', '92', 'dos') = r and pg_temp.enlaces() = 1;
  assert pg_temp.abrir('dos') = '{"estado": "no_disponible"}';

  r := pg_temp.abrir('uno');
  perform pg_temp.limpio(r);
  assert r ->> 'estado' = 'publicada' and r ->> 'hospital' = 'Hospital de prueba A 1394' and (r ->> 'fijo')::boolean
         and r ->> 'hoy' = pg_temp.d(0)::text and not (r ->> 'logo')::boolean, r::text;
  r := r -> 'dias' -> 0;
  assert r ->> 'fecha' = pg_temp.d(1)::text and r ->> 'version' = '1' and not (r ->> 'por_liberar')::boolean, r::text;
  assert (select string_agg(x ->> 'paciente', ' · ' order by n) from jsonb_array_elements(r -> 'filas') with ordinality z (x, n))
         = 'Paciente p1 · Paciente p2 · Externa Ficticia Uno', r::text;
  f := pg_temp.fila(r -> 'filas', 'Paciente p1');
  -- El horario del turno es el que guardó la copia liberada.
  assert f ->> 'horario' ~ '^\d\d:\d\d–\d\d:\d\d$', f::text;
  assert f ->> 'horario' = pg_temp.fila((pg_temp.copia(1, 1)).contenido -> 'filas', 'Paciente p1') ->> 'horarioTurno', f::text;
  assert f - 'horario' = jsonb_build_object('sala', 'Sala 1', 'turno', 'matutino', 'inicio', '08:00', 'fin', '08:59', 'servicio', 'URO',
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

-- ── 5. Apagar y encender conserva la misma; cambiar da otra. Inexistente, apagada y cambiada son lo mismo ──
do $$
declare
  r jsonb;
  no constant jsonb := '{"estado": "no_disponible"}';
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Con la versión 2 sigue siendo la misma.
  assert pg_temp.enlace('compartir', '92', 'dos') = pg_temp.json_de('91');
  r := pg_temp.enlace('apagar');
  assert r = pg_temp.json_de('91', true), r::text;
  assert pg_temp.abrir('uno') = no and pg_temp.abrir('no existe') = no and pg_temp.huella('uno') is null and pg_temp.logo('uno') is null;
  assert pg_temp.enlace('apagar') = r, 'apagarla dos veces no cambia nada';
  -- «Compartir» no la vuelve a encender sola; «encender», sí, y es la misma.
  assert pg_temp.enlace('compartir', '92', 'dos') = r;
  assert pg_temp.enlace('encender', '92', 'dos') = pg_temp.json_de('91') and pg_temp.enlace('encender') = pg_temp.json_de('91');
  assert pg_temp.abrir('uno') ->> 'estado' = 'publicada' and pg_temp.abrir('dos') = no and pg_temp.enlaces() = 1;
  -- La huella que pregunta la página abierta: la misma que recibió al abrir; de la inventada, nada.
  assert pg_temp.abrir('uno') ->> 'huella' = pg_temp.huella('uno') and pg_temp.huella('no existe') is null;
  -- Cambiar: la de antes deja de abrir y ya no hay cómo volver a encenderla.
  assert pg_temp.enlace('cambiar', '93', 'tres') = pg_temp.json_de('93');
  assert pg_temp.abrir('uno') = no and pg_temp.huella('uno') is null and pg_temp.abrir('tres') ->> 'estado' = 'publicada';
  -- Otra persona, con la pantalla de antes: ni apaga ni cambia ni enciende la nueva; se entera de cuál es la de ahora.
  perform pg_temp.cuenta(pg_temp.u('f5'));
  r := pg_temp.con('apagar', '91', 2);
  assert pg_temp.corto(r) = '93 encendido 0 Jefe Ortopedia A' and r #>> '{choque,en}' is not null
         and not (r #>> '{choque,por,tu}')::boolean, r::text;
  assert pg_temp.con('encender', '91', 2) = r and pg_temp.con('cambiar', '91', 2, '95', 'cinco') = r;
  assert app.fn_programacion_enlace('apagar') = r and app.fn_programacion_enlace('apagar', null, null, null, pg_temp.u('93')) = r,
         'sin decir qué se veía, tampoco';
  assert pg_temp.abrir('uno') = no and pg_temp.abrir('tres') ->> 'estado' = 'publicada' and pg_temp.enlaces() = 2;
end $$;

-- ── 5b. Dos moderadores y respuestas perdidas. A: el jefe (f1); B: el médico de base que modera (f5) ─────────
-- Al final se deshace: las secciones que siguen usan el enlace de la 5.
do $$
declare
  a constant uuid := pg_temp.u('f1');
  b constant uuid := pg_temp.u('f5');
  no constant jsonb := '{"estado": "no_disponible"}';
  r jsonb;
begin
 begin
  perform pg_temp.cuenta(a);
  assert pg_temp.corto(pg_temp.con('apagar', '93', 0)) = '93 apagado 1';
  -- A enciende y se pierde la respuesta; repetir con lo que veía contesta igual, sin volver a escribir.
  r := pg_temp.con('encender', '93', 1);
  assert pg_temp.corto(r) = '93 encendido 2' and pg_temp.con('encender', '93', 1) = r, r::text;
  -- B la apaga; A repite: sigue apagada y se le dice quién.
  perform pg_temp.cuenta(b);
  assert pg_temp.corto(pg_temp.con('apagar', '93', 2)) = '93 apagado 3';
  perform pg_temp.cuenta(a);
  assert pg_temp.corto(pg_temp.con('encender', '93', 1)) = '93 apagado 3 Base Cinco';
  assert pg_temp.abrir('tres') = no;
  -- Al revés: B, que la apagó sin recibir respuesta, repite después de que A la encendió.
  assert pg_temp.corto(pg_temp.con('encender', '93', 3)) = '93 encendido 4';
  perform pg_temp.cuenta(b);
  assert pg_temp.corto(pg_temp.con('apagar', '93', 2)) = '93 encendido 4 Jefe Ortopedia A';
  assert pg_temp.abrir('tres') ->> 'estado' = 'publicada';
  -- Apagada y encendida: quedó igual que como A la veía, pero se movió. Ni se apaga ni se cambia.
  perform pg_temp.con('apagar', '93', 4);
  assert pg_temp.corto(pg_temp.con('encender', '93', 5)) = '93 encendido 6';
  perform pg_temp.cuenta(a);
  assert pg_temp.corto(pg_temp.con('apagar', '93', 4)) = '93 encendido 6 Base Cinco';
  assert pg_temp.corto(pg_temp.con('cambiar', '93', 4, '95', 'cinco')) = '93 encendido 6 Base Cinco';
  -- Como A la quería, pero por B: se dice quién, no «listo».
  assert pg_temp.corto(pg_temp.con('encender', '93', 3)) = '93 encendido 6 Base Cinco';
  -- La misma persona con una pantalla vieja: tampoco se toca, y se dice que fue ella.
  perform pg_temp.con('apagar', '93', 6);
  r := pg_temp.con('encender', '93', 4);
  assert pg_temp.corto(r) = '93 apagado 7 Jefe Ortopedia A' and (r #>> '{choque,por,tu}')::boolean, r::text;
  -- Una la apagó y la otra, que la veía encendida, la cambia: no se toca.
  perform pg_temp.cuenta(b);
  assert pg_temp.corto(pg_temp.con('cambiar', '93', 6, '95', 'cinco')) = '93 apagado 7 Jefe Ortopedia A';
  assert pg_temp.enlaces() = 2 and pg_temp.abrir('cinco') = no;

  -- Viéndola apagada sí se cambia, sin reabrirla: nace otra encendida y la de antes no abre nunca.
  r := pg_temp.con('cambiar', '93', 7, '95', 'cinco');
  assert pg_temp.corto(r) = '95 encendido 0' and pg_temp.enlaces() = 3, r::text;
  assert pg_temp.abrir('tres') = no and pg_temp.abrir('cinco') ->> 'estado' = 'publicada';
  -- Se perdió la respuesta de «cambiar»: repetir contesta la misma nueva, sin decir que fue otra persona ni crear otra.
  assert pg_temp.con('cambiar', '93', 7, '96', 'seis') = r and pg_temp.enlaces() = 3 and pg_temp.abrir('seis') = no;
  -- Para A, que no la cambió, sí es otra. Ni encender la de antes la revive.
  perform pg_temp.cuenta(a);
  assert pg_temp.corto(pg_temp.con('cambiar', '93', 7, '96', 'seis')) = '95 encendido 0 Base Cinco';
  assert pg_temp.corto(pg_temp.con('encender', '93', 7)) = '95 encendido 0 Base Cinco' and pg_temp.abrir('tres') = no;
  -- A apaga la nueva; B repite su «cambiar»: apagada se queda.
  perform pg_temp.con('apagar', '95', 0);
  perform pg_temp.cuenta(b);
  assert pg_temp.corto(pg_temp.con('cambiar', '93', 7, '96', 'seis')) = '95 apagado 1 Jefe Ortopedia A';
  assert pg_temp.enlaces() = 3 and pg_temp.abrir('cinco') = no;
  raise exception using errcode = 'ZZ139', message = 'se deshace';
 exception when sqlstate 'ZZ139' then null;
 end;
 assert pg_temp.enlaces() = 2 and pg_temp.abrir('tres') ->> 'estado' = 'publicada';
end $$;

-- ── 6. Lo último liberado, de hoy en adelante; no caduca; sin nada liberado lo dice ─────────────
do $$
declare
  r jsonb;
  h text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- 23:59 de ese día, todavía; a la medianoche de la unidad el día ya no sale, y la dirección sigue siendo la misma.
  perform pg_temp.son(1, '23:59');
  r := pg_temp.abrir('tres');
  assert pg_temp.fechas(r) = pg_temp.dias(1) and (r ->> 'faltan_ms')::bigint = 60000, 'un minuto para vaciarse';
  h := r ->> 'huella';
  perform pg_temp.son(2, '00:00');
  r := pg_temp.abrir('tres');
  perform pg_temp.limpio(r);
  assert r ->> 'estado' = 'publicada' and r -> 'dias' = '[]'::jsonb and strpos(r::text, 'Paciente') = 0, 'nada liberado: no enseña la anterior';
  assert pg_temp.huella('tres') = r ->> 'huella' and r ->> 'huella' <> h, 'la página abierta se entera de que terminó';
  h := r ->> 'huella';
  -- El viernes se liberan tres días: entran solos, en la misma dirección.
  perform pg_temp.son(4, '14:05');
  perform app.fn_mesa_liberar_oficial(pg_temp.dias(5, 6, 7));
  assert pg_temp.enlace('compartir', '96', 'seis') = pg_temp.json_de('93') and pg_temp.huella('tres') <> h;
  r := pg_temp.abrir('tres', '198.51.100.8');
  assert pg_temp.fechas(r) = pg_temp.dias(5, 6, 7), r::text;
  -- Cada día se quita al terminar, y nunca vuelve un día pasado.
  perform pg_temp.son(6, '09:00');
  assert pg_temp.fechas(pg_temp.abrir('tres', '198.51.100.8')) = pg_temp.dias(6, 7);
  perform pg_temp.son(7, '23:59');
  assert pg_temp.fechas(pg_temp.abrir('tres', '198.51.100.8')) = pg_temp.dias(7);
  perform pg_temp.son(30, '10:00');
  assert pg_temp.abrir('tres', '198.51.100.8') -> 'dias' = '[]'::jsonb, 'semanas después sigue abriendo';
  perform pg_temp.son(4, '14:10');
end $$;
reset role;

-- ── 7. El logo del servicio que libera: su ruta, solo para el servidor y mientras abre ──────────
do $$
declare
  v_ruta text := pg_temp.u('b1') || '/logo-principal-' || pg_temp.u('99') || '.png';
begin
  update public.configuracion_servicio set membrete = jsonb_build_object('logo', jsonb_build_object('ruta', v_ruta))
   where servicio_id = pg_temp.u('b1');
  assert pg_temp.logo('tres') = v_ruta and pg_temp.logo('uno') is null and pg_temp.logo('no existe') is null;
  assert (pg_temp.abrir('tres') ->> 'logo')::boolean;
  perform pg_temp.limpio(pg_temp.abrir('tres'));
  -- La ruta de otro servicio no se entrega.
  update public.configuracion_servicio
     set membrete = jsonb_build_object('logo', jsonb_build_object('ruta', replace(v_ruta, pg_temp.u('b1')::text, pg_temp.u('b2')::text)))
   where servicio_id = pg_temp.u('b1');
  assert pg_temp.logo('tres') is null and not (pg_temp.abrir('tres') ->> 'logo')::boolean;
end $$;

-- ── 8. Los enlaces de un día que ya se repartieron (1334) ───────────────────────────────────────
insert into privado.oficial_enlaces (id, unidad_id, servicio_id, dias, token_hash, version_clave, creado_por, caduca_en)
values (pg_temp.u('d1'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.dias(5, 6), pg_temp.hash('viejo'), 7, pg_temp.u('e1'),
        app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(7), 0));
set local role authenticated;
do $$
declare
  r jsonb;
  no constant jsonb := '{"estado": "no_disponible"}';
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.abrir('viejo');
  perform pg_temp.limpio(r);
  assert pg_temp.fechas(r) = pg_temp.dias(5, 6) and not (r ->> 'fijo')::boolean and r ->> 'huella' = pg_temp.huella('viejo'),
         'siguen abriendo lo suyo: ' || r::text;
  perform pg_temp.son(6, '09:00');
  assert pg_temp.fechas(pg_temp.abrir('viejo')) = pg_temp.dias(6);
  perform pg_temp.son(7, '00:00');
  assert pg_temp.abrir('viejo') = no and pg_temp.huella('viejo') is null, 'y terminan cuando iban a terminar';
  perform pg_temp.son(4, '14:10');
  -- Apagado, nadie entra por ninguno; al encender vuelven los dos.
  perform pg_temp.enlace('apagar');
  assert pg_temp.abrir('viejo') = no and pg_temp.huella('viejo') is null and pg_temp.logo('viejo') is null;
  perform pg_temp.enlace('encender');
  assert pg_temp.abrir('viejo') ->> 'estado' = 'publicada';
  -- Al cambiarlo dejan de servir para siempre.
  assert pg_temp.enlace('cambiar', '9a', 'diez') = pg_temp.json_de('9a');
  assert pg_temp.abrir('viejo') = no and pg_temp.abrir('tres') = no and pg_temp.abrir('diez') ->> 'estado' = 'publicada';
end $$;

-- ── 9. La vecina: ni ve, ni comparte, ni apaga lo de aquí ───────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de('select pg_temp.enlace(''compartir'', ''97'', ''siete'')') = 'P0001: Todavía no se libera ninguna programación',
         'lo liberado aquí no cuenta allá';
  -- Ni diciendo que ve el de aquí.
  assert pg_temp.con('apagar', '9a', 0) = '{"enlace": null, "choque": {"en": null, "por": null}}', 'ni quién es la de aquí';
  assert pg_temp.con('cambiar', '9a', 0, '97', 'siete') = '{"enlace": null, "choque": {"en": null, "por": null}}';
  assert pg_temp.abrir('diez', '198.51.100.9') ->> 'estado' = 'publicada', 'el de aquí sigue abierto';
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
  assert pg_temp.enlace('compartir', '98', 'ocho') = pg_temp.json_de('98');
  r := pg_temp.abrir('ocho', '198.51.100.9');
  assert r ->> 'hospital' = 'Hospital de prueba B 1394' and r ->> 'zona' = 'America/Tijuana' and pg_temp.fechas(r) = pg_temp.dias(5)
         and r -> 'dias' -> 0 -> 'filas' = '[]'::jsonb, r::text;
  perform pg_temp.enlace('apagar');
  assert pg_temp.abrir('ocho', '198.51.100.9') = '{"estado": "no_disponible"}';
  assert pg_temp.abrir('diez', '198.51.100.9') ->> 'estado' = 'publicada', 'apagar el de allá no apaga el de aquí';
  perform pg_temp.enlace('encender');
end $$;
reset role;
do $$
begin
  -- La medianoche es la de cada hospital: a las 00:30 de aquí, allá sigue siendo ayer.
  perform pg_temp.son(6, '00:30');
  assert pg_temp.fechas(pg_temp.abrir('ocho', '198.51.100.9')) = pg_temp.dias(5);
  assert pg_temp.fechas(pg_temp.abrir('diez', '198.51.100.9')) = pg_temp.dias(6, 7);
  perform pg_temp.son(4, '14:10');
end $$;

-- ── 10. El freno ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  i integer;
begin
  for i in 1..20 loop
    assert pg_temp.abrir('inventado ' || i, '203.0.113.5') = '{"estado": "no_disponible"}', i::text;
  end loop;
  assert pg_temp.abrir('uno más', '203.0.113.5') = '{"estado": "espera"}', 'quien prueba enlaces espera';
  assert pg_temp.abrir('diez', '203.0.113.5') ->> 'estado' = 'publicada', 'el vigente pasa siempre';
  assert pg_temp.abrir('diez', '203.0.113.77') ->> 'estado' = 'publicada', 'los demás no';
  -- Uno que sí existió y se apagó o se cambió no cuenta, por más veces que se abra; el bueno sigue abriendo.
  for i in 1..25 loop
    assert pg_temp.abrir('uno', '203.0.113.9') = '{"estado": "no_disponible"}', i::text;
  end loop;
  assert pg_temp.abrir('inventado', '203.0.113.9') = '{"estado": "no_disponible"}', 'los apagados no contaron';
  for i in 1..150 loop
    perform pg_temp.abrir('diez', '203.0.113.9');
  end loop;
  assert pg_temp.abrir('diez', '203.0.113.9') ->> 'estado' = 'publicada', 'muchos desde la misma red';
  -- «¿Sigue vigente?» cuenta para el mismo freno, y a quien tiene abierto uno vigente nunca lo detiene.
  for i in 1..20 loop
    assert pg_temp.huella('inventado ' || i, '203.0.113.11') is null;
  end loop;
  assert pg_temp.abrir('uno más', '203.0.113.11') = '{"estado": "espera"}', 'las dos consultas suman';
  assert pg_temp.huella('diez', '203.0.113.11') = pg_temp.abrir('diez', '203.0.113.11') ->> 'huella', 'el vigente, siempre';
  for i in 1..25 loop
    assert pg_temp.huella('uno', '203.0.113.12') is null;
  end loop;
  assert pg_temp.abrir('inventado', '203.0.113.12') = '{"estado": "no_disponible"}', 'preguntar por uno apagado no cuenta';
  -- Direcciones raras no rompen nada.
  assert pg_temp.abrir('diez', 'basura') ->> 'estado' = 'publicada' and pg_temp.abrir('diez', null) ->> 'estado' = 'publicada';
end $$;
rollback;
