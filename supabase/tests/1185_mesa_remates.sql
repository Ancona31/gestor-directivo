-- Pruebas de 1185 (mesa de la colegiada, remates P7). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica); médico de Urología de la
--   colegiada ca. Salas S1 y S2. Ciclo A8 en la carga (cubre la semana L+14).
--   B (a2): Ortopedia B (b2), la vecina, con su quirófano, su sala y su ciclo.
-- 1. Siglas de fábrica del dueño: TyO y GyO (no ORT ni GIN), con su icono; las mayúsculas se
--    respetan al guardar en Ajustes y la sigla es única sin distinguir mayúsculas.
-- 2. Código obligatorio al apartar: un paciente de Piso sin código de la operación no se aparta; la
--    cola dice qué le falta; fn_mesa_completar_codigo lo pone (con complemento) y entonces se aparta.
--    La vecina no lo completa ni lo aparta con ids reales.
-- 3. Lo que la mesa no muestra: la suspendida y la cancelada liberan su espacio (no salen en la
--    semana, ni en el mes, ni en la oficial); la operada sigue como confirmada.
-- Ninguna prueba depende de la hora del día: las fechas salen del lunes de la unidad.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001185' || n)::uuid $$;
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
create temp table dias (unidad text primary key, lunes date, hoy date);
create or replace function pg_temp.d(n integer, unidad text default 'a1') returns date
language sql stable as $$ select x.lunes + 14 + n from dias x where x.unidad = d.unidad $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.servicio(id uuid) returns public.servicios_hospital
language sql stable security definer as $$ select * from public.servicios_hospital h where h.id = servicio.id $$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.cirugias_de(estancia uuid) returns integer
language sql security definer as $$ select count(*)::integer from public.cirugias where estancia_id = estancia $$;
-- El espacio de un turno en la lectura de la semana.
create or replace function pg_temp.espacio(semana jsonb, sala uuid, fecha date, turno text, n integer) returns jsonb
language sql stable as $$
  select e from jsonb_array_elements(semana -> 'turnos') t, jsonb_array_elements(t -> 'espacios') e
   where (t ->> 'salaId')::uuid = sala and (t ->> 'fecha')::date = fecha and t ->> 'turno' = turno
     and (e ->> 'espacio')::integer = n
$$;
create or replace function pg_temp.en_semana(semana jsonb, prog uuid) returns boolean
language sql stable as $$
  select exists (select from jsonb_array_elements(semana -> 'turnos') t, jsonb_array_elements(t -> 'espacios') e
                  where e -> 'cirugia' ->> 'programacionId' = prog::text)
$$;
create or replace function pg_temp.item(cola jsonb, ref uuid) returns jsonb
language sql stable as $$ select x from jsonb_array_elements(cola) x where x -> 'ref' ->> 'id' = ref::text $$;
-- Ingreso de Piso con diagnóstico CIE-10 y protocolo completo (como 1138).
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura de cadera derecha Garden IV', p_tratamiento_requerido => 'Hemiartroplastia de cadera',
    p_lado => 'derecho', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', (select d.hoy from dias d where d.unidad = 'a1'), null, null,
                                     gen_random_uuid(), null);
end $$;
create or replace function pg_temp.corta(paciente text, duracion integer) returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', '9800001185', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
                            'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', duracion)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1185', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1185', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))), app.hoy_de_la_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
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
  perform pg_temp.guardar('est', pg_temp.ingresar('Uno Remates', '9800118501'));
  perform pg_temp.completar(pg_temp.k('est'));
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

-- ── 1. Siglas de fábrica ───────────────────────────────────────────────────────────────────────
do $$
declare
  v uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Las del dueño, en las dos unidades; las viejas ya no existen.
  assert pg_temp.sh('a1', 'TyO') is not null and pg_temp.sh('a2', 'TyO') is not null;
  assert pg_temp.sh('a1', 'GyO') is not null and pg_temp.sh('a1', 'ORT') is null and pg_temp.sh('a1', 'GIN') is null;
  assert (pg_temp.servicio(pg_temp.sh('a1', 'TyO'))).nombre = 'Traumatología y Ortopedia';
  assert (pg_temp.servicio(pg_temp.sh('a1', 'GyO'))).icono = 'utero';
  assert (pg_temp.servicio(pg_temp.sh('a1', 'TyO'))).icono = 'fractura';
  -- El estreno ligó el servicio de Argus con la sigla nueva.
  assert (pg_temp.servicio(pg_temp.sh('a1', 'TyO'))).servicio_argus_id = pg_temp.u('b1');
  -- La lectura de la mesa trae la sigla tal cual.
  assert exists (select from jsonb_array_elements(app.mesa_semana(pg_temp.d(0)) -> 'servicios') s
                  where s ->> 'abreviatura' = 'TyO');
  -- Ajustes de quirófano respeta las minúsculas y la sigla es única sin distinguir mayúsculas.
  v := pg_temp.sh('a1', 'URO');
  perform app.fn_guardar_servicio_hospital(v, '{"abreviatura": "uRo"}', null);
  assert (pg_temp.servicio(v)).abreviatura = 'URo', (pg_temp.servicio(v)).abreviatura;
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"abreviatura": "TYO"}', null)$q$, v))
         like '23505:%';
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"abreviatura": "T1"}', null)$q$, v))
         like '22023:%';
  perform app.fn_guardar_servicio_hospital(v, '{"abreviatura": "URO"}', null);
  -- La vecina no toca un servicio de A.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"abreviatura": "Xx"}', null)$q$, v))
         like 'P0002:%';
  assert (pg_temp.servicio(v)).abreviatura = 'URO';
end $$;

-- ── 2. Código obligatorio al apartar ───────────────────────────────────────────────────────────
do $$
declare
  est uuid := pg_temp.k('est');
  s1 uuid := pg_temp.k('s1');
  i jsonb;
  r jsonb;
  c public.cirugias;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- La cola de Piso dice qué le falta: el código de la operación (el diagnóstico ya lo trae).
  i := pg_temp.item(app.mesa_cola(), est);
  assert i is not null and (i -> 'protocolo' ->> 'completo')::boolean, i::text;
  assert (i -> 'faltaCodigo' ->> 'operacion')::boolean and not (i -> 'faltaCodigo' ->> 'diagnostico')::boolean, i::text;
  -- Sin código no se aparta y no queda nada.
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'estancia', est, s1,
                                 pg_temp.d(0), 'matutino'))
         = 'P0001: Falta el código de la operación: ponlo antes de apartar';
  assert pg_temp.cirugias_de(est) = 0;
  -- La vecina no lo completa (ni con el id real).
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_completar_codigo('estancia', %L, '81.52', 'Bipolar izquierda cementada')$q$,
                                 est)) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'estancia', est,
                                 pg_temp.k('sb'), pg_temp.d(0, 'a2'), 'matutino')) like 'P0002:%';
  assert pg_temp.cirugias_de(est) = 0;
  -- El médico de otro servicio de la colegiada tampoco.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_completar_codigo('estancia', %L, '81.52', 'Bipolar izquierda cementada')$q$,
                                 est)) like 'P0002:%';
  -- Su jefe: código que no es cirugía o complemento vacío, rechazado.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_completar_codigo('estancia', %L, '93.11', 'Rehabilitación')$q$, est))
         like '22023:%no es una cirugía%';
  assert pg_temp.error_de(format($q$select app.fn_mesa_completar_codigo('estancia', %L, '81.52', '  ')$q$, est))
         like '22023: Falta el complemento de la operación%';
  assert pg_temp.cirugias_de(est) = 0;
  -- Con código y complemento: la cirugía queda en la cola de su estancia con los dos.
  r := app.fn_mesa_completar_codigo('estancia', est, '81.52', 'Bipolar izquierda cementada');
  c := pg_temp.cx((r ->> 'cirugia_id')::uuid);
  assert c.estado = 'en_cola' and c.estancia_id = est and c.procedimiento_planeado_cie9 = '81.52'
     and c.procedimiento_planeado_texto = 'Bipolar izquierda cementada' and c.diagnostico_cie10 = 'S72.0', to_jsonb(c)::text;
  -- La estancia de Piso no se toca.
  assert (select e.tratamiento_requerido from public.estancias e where e.id = est) = 'Hemiartroplastia de cadera';
  -- Otra vez: no cambia nada ni crea otra.
  assert not (app.fn_mesa_completar_codigo('estancia', est, '81.51', 'Otra') ->> 'cambio')::boolean;
  assert pg_temp.cirugias_de(est) = 1;
  i := pg_temp.item(app.mesa_cola(), est);
  assert not (i -> 'faltaCodigo' ->> 'operacion')::boolean and i ->> 'codigo' = '81.52', i::text;
  -- Ya se aparta: la misma cirugía queda programada en el espacio.
  r := app.fn_mesa_apartar('estancia', est, s1, pg_temp.d(0), 'matutino', 1::smallint, false, 120);
  perform pg_temp.guardar('qe', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('qe'))).cirugia_id = c.id and (pg_temp.cx(c.id)).estado = 'programada';
  assert pg_temp.cirugias_de(est) = 1;
  -- Una pendiente de otro servicio ya trae su código: no se completa.
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.guardar('p1', (app.fn_anotar_pendiente(pg_temp.corta('Paciente Uno', 60)) ->> 'id')::uuid);
  perform app.fn_mesa_requisitos('pendiente', pg_temp.k('p1'), '{"vpo": true, "vpa": true, "labs": true}');
  assert pg_temp.error_de(format($q$select app.fn_mesa_completar_codigo('pendiente', %L, '55.04', 'X')$q$,
                                 pg_temp.k('p1'))) like 'P0001: Esa cirugía ya trae su código%';
  assert not (pg_temp.item(app.mesa_cola(), pg_temp.k('p1')) -> 'faltaCodigo' ->> 'operacion')::boolean;
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), s1, pg_temp.d(1), 'matutino', 1::smallint);
  perform pg_temp.guardar('qp', (r ->> 'programacion_id')::uuid);
end $$;

-- ── 3. Lo que la mesa no muestra ───────────────────────────────────────────────────────────────
do $$
declare
  s jsonb;
  e jsonb;
  est uuid := pg_temp.k('est');
  s1 uuid := pg_temp.k('s1');
  cx uuid := (pg_temp.prog(pg_temp.k('qe'))).cirugia_id;
  libres0 integer;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  s := app.mesa_semana(pg_temp.d(0));
  assert pg_temp.en_semana(s, pg_temp.k('qe')) and pg_temp.en_semana(s, pg_temp.k('qp'));
  libres0 := (select (x ->> 'libres')::integer from jsonb_array_elements(app.mesa_mes(pg_temp.d(0))) x
               where (x ->> 'fecha')::date = pg_temp.d(0));
  -- Suspendida: libera su espacio; no sale en la semana, ni en el mes, ni en la oficial.
  perform app.fn_suspender(cx, 'suspendida', 'falta_insumos', 'Sin material ficticio', 'Material');
  s := app.mesa_semana(pg_temp.d(0));
  assert not pg_temp.en_semana(s, pg_temp.k('qe'));
  e := pg_temp.espacio(s, s1, pg_temp.d(0), 'matutino', 1);
  assert e -> 'cirugia' = 'null'::jsonb and e -> 'bloqueo' = 'null'::jsonb, e::text;
  assert (select (x ->> 'libres')::integer from jsonb_array_elements(app.mesa_mes(pg_temp.d(0))) x
           where (x ->> 'fecha')::date = pg_temp.d(0)) = libres0 + 1;
  assert not exists (select from jsonb_array_elements(app.mesa_oficial(pg_temp.d(0)) -> 'dias') x
                      cross join lateral jsonb_array_elements(x -> 'filas') f
                      where x ->> 'fecha' = pg_temp.d(0)::text and f ->> 'salaId' = s1::text);
  -- Su lugar se vuelve a tomar.
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.guardar('p2', (app.fn_anotar_pendiente(pg_temp.corta('Paciente Dos', 60)) ->> 'id')::uuid);
  perform app.fn_mesa_requisitos('pendiente', pg_temp.k('p2'), '{"vpo": true, "vpa": true, "labs": true}');
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), s1, pg_temp.d(0), 'matutino', 1::smallint);
  -- Cancelada (se libera en la mesa): desaparece y su espacio queda libre.
  perform app.fn_mesa_liberar(pg_temp.k('qp'));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  s := app.mesa_semana(pg_temp.d(0));
  assert not pg_temp.en_semana(s, pg_temp.k('qp'));
  assert pg_temp.espacio(s, s1, pg_temp.d(1), 'matutino', 1) -> 'cirugia' = 'null'::jsonb;
  -- La vecina no ve nada de A en su semana.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  s := app.mesa_semana(pg_temp.d(0, 'a2'));
  assert not exists (select from jsonb_array_elements(s -> 'turnos') t where (t ->> 'salaId')::uuid = s1);
  assert not exists (select from jsonb_array_elements(s -> 'servicios') x where x ->> 'id' = pg_temp.sh('a1', 'TyO')::text);
end $$;

-- Lo confirmado (como queda la operada: cerrar la cirugía no toca su programación) se ve sólido.
reset role;
do $$
declare
  p uuid := (select x.id from public.programaciones_quirofano x
              join public.colegiada_pendientes y on y.programacion_id = x.id
             where y.id = pg_temp.k('p2'));
begin
  update public.programaciones_quirofano set estado = 'programada' where id = p;
  perform pg_temp.guardar('qo', p);
end $$;
set local role authenticated;
do $$
declare
  s jsonb;
  e jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  s := app.mesa_semana(pg_temp.d(0));
  e := pg_temp.espacio(s, pg_temp.k('s1'), pg_temp.d(0), 'matutino', 1);
  assert e -> 'cirugia' ->> 'programacionId' = pg_temp.k('qo')::text and e -> 'cirugia' ->> 'estado' = 'confirmado', e::text;
end $$;

rollback;
