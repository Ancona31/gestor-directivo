-- Pruebas de 1007 (Quirófano, colegiada, E4H; decisiones del jefe del 16-dic-2026). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 modera), Cirugía A (b3, servicio de Argus; su
--           jefa e3 pide de su cola de consulta externa: cirugías 81 y 82). Ciclo a7 (semana L+7)
--           cerrado; ciclo a8 (semana L+14) en la carga.
--   B (a2): Ortopedia B (b2, anfitrión; jefe e2) y Cirugía B (b4; jefa e4, cirugía 89), la vecina,
--           con su sala y su ciclo b7 cerrado.
-- 0. Forma: el índice único parcial lleva la unidad en la clave; las funciones del enlace conservan
--    sus permisos.
-- 1. Sin solicitudes duplicadas: la cirugía de la cola con una solicitud de «agregar» pendiente no
--    se vuelve a pedir (ni en otro lugar ni con otra clave); otra cirugía sí; rechazada se vuelve a
--    pedir; aprobada ya no está en la cola. La lectura directa (lo que usa la lista) la ve pendiente.
-- 2. Enlace apagado: 'al_cerrar' crea si el ciclo nunca tuvo enlace, respeta el apagado y conserva
--    el vigente; `apagado` en la respuesta; 'crear' lo vuelve a encender.
-- 3. La vecina no ve ni toca nada de A (lectura, solicitudes y enlace con ids de A).
-- 4. Autorregistro (piezas para Acceso): app.colegiada_ficha_de_registro crea y actualiza la ficha;
--    servicio o persona de la vecina, rechazados; app.colegiada_servicios_del_hospital trae solo
--    los de la unidad pedida; ni authenticated ni anon ejecutan ninguna de las dos.
-- Ninguna prueba depende de la hora del día.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001007' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create or replace function pg_temp.hash(t text) returns bytea
language sql immutable as $$ select sha256(convert_to(t, 'UTF8')) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table dias (unidad text primary key, lunes date, zona text);
create or replace function pg_temp.lunes(unidad text) returns date language sql stable as $$ select d.lunes from dias d where d.unidad = lunes.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
-- La propuesta de «agregar» de la cola: lugar, cirugía y duración.
create or replace function pg_temp.agregar(sala text, unidad text, dia integer, minuto integer, cirugia text) returns jsonb
language sql stable as $$
  select jsonb_build_object('sala_id', pg_temp.k(sala), 'inicio', pg_temp.t(unidad, pg_temp.lunes(unidad) + dia, minuto),
                            'cirugia_id', pg_temp.u(cirugia), 'duracion_min', 60)
$$;
create or replace function pg_temp.enlaces(ciclo text) returns bigint
language sql security definer as $$ select count(*) from privado.colegiada_enlaces e where e.ciclo_id = pg_temp.u(ciclo) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b4'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios
   where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'), pg_temp.u('b4'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('e4'), pg_temp.u('a2'), pg_temp.u('b4'), 'jefe', 'Jefa Cirugía B', pg_temp.u('f4'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800000013'), '1M1990OR', 'Externa Cirugía Uno'),
  (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800000021'), '1M1990OR', 'Externa Cirugía Dos'),
  (pg_temp.u('79'), pg_temp.u('a2'), pg_temp.u('b4'), app.normalizar_nss('9800000096'), '1M1990OR', 'Externa Vecina');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material) values
  (pg_temp.u('81'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'externa', 'en_cola', 'Hernia', 'Plastía', false),
  (pg_temp.u('82'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('72'), 'externa', 'en_cola', 'Colecistitis', 'Colecistectomía', false),
  (pg_temp.u('89'), pg_temp.u('a2'), pg_temp.u('b4'), pg_temp.u('79'), 'externa', 'en_cola', 'Gonartrosis', 'Artroplastia', false);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  d text := (select pg_get_indexdef(i.indexrelid) from pg_index i
              where i.indexrelid = 'public.colegiada_solicitudes_agregar_pendiente'::regclass);
begin
  assert d like 'CREATE UNIQUE INDEX%(unidad_id, ((propuesta ->> ''cirugia_id''::text)))%', d;
  assert d like '%pendiente%' and d like '%agregar%' and d like '%cirugia_id%', d;
  assert has_function_privilege('authenticated', 'app.fn_enlace_publico(text, uuid, uuid, bytea, integer, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_enlace_publico(text, uuid, uuid, bytea, integer, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.colegiada_enlace_json(uuid, public.colegiada_ciclos)', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.fn_enlace_publico(text, uuid, uuid, bytea, integer, jsonb, uuid)'::regprocedure);
end $$;

-- El quirófano de las dos unidades, con una sala colegiada cada una.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2'), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;
-- A: a7 (semana L+7) cerrado y a8 (semana L+14) en la carga. B: b7 (semana L+7) cerrado.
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
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                       limite_en, cerrada_en, cerrada_por)
  select pg_temp.u('b7'), pg_temp.u('a2'), pg_temp.u('b2'), j.id, lb + 7, daterange(lb + 7, lb + 14),
         now() - interval '3 days', now() - interval '2 days', now() - interval '2 days' + interval '3 hours',
         now() - interval '2 days' + interval '1 hour', pg_temp.u('e2')
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a2') and j.quitada_en is null;
end $$;

-- ── 1. Sin solicitudes duplicadas ───────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  s jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  s := app.fn_solicitar_cambio('agregar', null, pg_temp.agregar('s2', 'a1', 8, 480, '81'), 'Dolor que no cede', gen_random_uuid());
  perform pg_temp.guardar('so1', (s ->> 'id')::uuid);
  -- La misma clave es la misma solicitud (idempotencia de siempre).
  -- Otra clave, mismo lugar u otro: ya está pedida.
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, null, %L, %L, %L)', 'agregar',
           pg_temp.agregar('s2', 'a1', 8, 480, '81'), 'Otra vez', gen_random_uuid()))
         = 'P0001: Esa cirugía ya tiene una solicitud por resolver';
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, null, %L, %L, %L)', 'agregar',
           pg_temp.agregar('s2', 'a1', 9, 720, '81'), 'Otro día', null))
         = 'P0001: Esa cirugía ya tiene una solicitud por resolver';
  -- Otra cirugía de la cola, sí.
  s := app.fn_solicitar_cambio('agregar', null, pg_temp.agregar('s2', 'a1', 8, 480, '82'), 'También', gen_random_uuid());
  perform pg_temp.guardar('so2', (s ->> 'id')::uuid);
  -- Lo que lee la lista: las cirugías de la cola con su «agregar» pendiente.
  assert (select array_agg(x.propuesta ->> 'cirugia_id' order by x.propuesta ->> 'cirugia_id')
            from public.colegiada_solicitudes_cambio x where x.estado = 'pendiente' and x.tipo = 'agregar')
         = array[pg_temp.u('81')::text, pg_temp.u('82')::text];
  -- El moderador rechaza la de 81: se vuelve a pedir.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  s := app.fn_resolver_cambio(pg_temp.k('so1'), false, 'sin_hueco');
  assert s ->> 'estado' = 'rechazada', s::text;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  s := app.fn_solicitar_cambio('agregar', null, pg_temp.agregar('s2', 'a1', 9, 720, '81'), 'Otra vez, otro día', gen_random_uuid());
  perform pg_temp.guardar('so3', (s ->> 'id')::uuid);
  -- Aprobada: sale de la cola y ya no se pide (lo normal).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  s := app.fn_resolver_cambio(pg_temp.k('so3'), true);
  assert s ->> 'estado' = 'aprobada', s::text;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, null, %L, %L, %L)', 'agregar',
           pg_temp.agregar('s2', 'a1', 10, 480, '81'), 'Una más', gen_random_uuid())) like 'P0002:%';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.colegiada_solicitudes_cambio
           where unidad_id = pg_temp.u('a1') and estado = 'pendiente') = 1;
  -- Escribir de lado tampoco: el índice lo impide aun sin la función.
  begin
    insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, servicio_hospital_id,
                                                     propuesta, motivo, solicitada_por)
    select x.unidad_id, x.servicio_id, x.ciclo_id, 'agregar', x.servicio_hospital_id, x.propuesta, 'De lado', x.solicitada_por
      from public.colegiada_solicitudes_cambio x where x.id = pg_temp.k('so2');
    raise exception 'Debió fallar: duplicada de lado';
  exception when unique_violation then
    null;
  end;
end $$;

-- ── 2. Enlace apagado ───────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  e jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Nunca tuvo enlace: ni apagado ni encendido; al cerrar se crea.
  e := app.enlace_publico_de(pg_temp.u('a8'));
  assert not (e ->> 'apagado')::boolean and e -> 'enlace' = 'null', e::text;
  e := app.fn_enlace_publico('al_cerrar', pg_temp.u('a8'), pg_temp.u('91'), pg_temp.hash('1007-a'), 1);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('91')::text and not (e ->> 'apagado')::boolean, e::text;
  -- Con uno vigente, al cerrar se queda ese.
  e := app.fn_enlace_publico('al_cerrar', pg_temp.u('a8'), pg_temp.u('92'), pg_temp.hash('1007-b'), 1);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('91')::text, e::text;
  -- El moderador lo apaga: al cerrar NO se vuelve a encender.
  e := app.fn_enlace_publico('apagar', pg_temp.u('a8'));
  assert (e ->> 'apagado')::boolean and e -> 'enlace' = 'null', e::text;
  e := app.fn_enlace_publico('al_cerrar', pg_temp.u('a8'), pg_temp.u('93'), pg_temp.hash('1007-c'), 1);
  assert (e ->> 'apagado')::boolean and e -> 'enlace' = 'null', e::text;
  assert (app.enlace_publico_de(pg_temp.u('a8')) ->> 'apagado')::boolean;
  -- «Encender enlace»: crear, como siempre.
  e := app.fn_enlace_publico('crear', pg_temp.u('a8'), pg_temp.u('94'), pg_temp.hash('1007-d'), 1);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('94')::text and not (e ->> 'apagado')::boolean, e::text;
  -- «Cambiar» deja uno vigente: no cuenta como apagado.
  e := app.fn_enlace_publico('cambiar', pg_temp.u('a8'), pg_temp.u('95'), pg_temp.hash('1007-e'), 1);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('95')::text and not (e ->> 'apagado')::boolean, e::text;
  -- Al cerrar, 'al_cerrar' también valida el enlace nuevo como 'crear'.
  assert pg_temp.error_de(format('select app.fn_enlace_publico(%L, %L, null, null, null)', 'al_cerrar', pg_temp.u('a7')))
         like '22023:%';
  -- Solo el moderador.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_enlace_publico(%L, %L, %L, %L, 1)', 'al_cerrar', pg_temp.u('a7'),
           gen_random_uuid(), pg_temp.hash('1007-x'))) like '42501:%';
end $$;
reset role;
do $$
begin
  -- 91 (apagado), 94 (apagado al cambiar) y 95; ni 92 ni 93 se crearon. a7 sigue sin enlace.
  assert pg_temp.enlaces('a8') = 3, pg_temp.enlaces('a8')::text;
  assert pg_temp.enlaces('a7') = 0;
end $$;

-- ── 3. La vecina ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  f text;
  s jsonb;
begin
  -- La jefa de Cirugía B: no ve las solicitudes de A ni pide la cirugía de A.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert (select count(*) from public.colegiada_solicitudes_cambio) = 0;
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, null, %L, %L, %L)', 'agregar',
           pg_temp.agregar('sb', 'a2', 8, 480, '81'), 'De la vecina', gen_random_uuid())) like 'P0002:%';
  -- La suya, una vez; su duplicada choca solo en B.
  s := app.fn_solicitar_cambio('agregar', null, pg_temp.agregar('sb', 'a2', 8, 480, '89'), 'Suya', gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_solicitar_cambio(%L, null, %L, %L, %L)', 'agregar',
           pg_temp.agregar('sb', 'a2', 9, 480, '89'), 'Suya otra vez', gen_random_uuid()))
         = 'P0001: Esa cirugía ya tiene una solicitud por resolver';
  assert (select count(*) from public.colegiada_solicitudes_cambio) = 1;
  -- Su moderador, con los ids de A: nada existe.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.colegiada_solicitudes_cambio
           where unidad_id = pg_temp.u('a1')) = 0;
  foreach f in array array[
      format('select app.enlace_publico_de(%L)', pg_temp.u('a8')),
      format('select app.fn_enlace_publico(%L, %L, %L, %L, 1)', 'al_cerrar', pg_temp.u('a7'), gen_random_uuid(), pg_temp.hash('1007-v1')),
      format('select app.fn_enlace_publico(%L, %L, %L, %L, 1)', 'crear', pg_temp.u('a8'), gen_random_uuid(), pg_temp.hash('1007-v2')),
      format('select app.fn_enlace_publico(%L, %L)', 'apagar', pg_temp.u('a8')),
      format('select app.fn_resolver_cambio(%L, false, %L)', pg_temp.k('so2'), 'otro')] loop
    assert pg_temp.error_de(f) like 'P0002:%', f || ' → ' || pg_temp.error_de(f);
  end loop;
  -- Su propio ciclo: al cerrar, el suyo.
  s := app.fn_enlace_publico('al_cerrar', pg_temp.u('b7'), pg_temp.u('96'), pg_temp.hash('1007-vecina'), 1);
  assert s -> 'enlace' ->> 'id' = pg_temp.u('96')::text and not (s ->> 'apagado')::boolean, s::text;
end $$;
reset role;
do $$
begin
  -- Nada de A cambió.
  assert pg_temp.enlaces('a8') = 3 and pg_temp.enlaces('a7') = 0;
  assert (select count(*) from privado.colegiada_enlaces e where e.ciclo_id = pg_temp.u('a8') and e.apagado_en is null) = 1;
  assert (select estado from public.colegiada_solicitudes_cambio where id = pg_temp.k('so2')) = 'pendiente';
  assert (select count(*) from public.colegiada_solicitudes_cambio where unidad_id = pg_temp.u('a2')) = 1;
end $$;

-- ── 4. Autorregistro de la colegiada (piezas para Acceso) ──────────────────────────────────────
-- Gente de la colegiada (como la daría de alta Acceso): en A, un médico (ca) y una asistente (ce);
-- en B, un médico (cz).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('ca'), pg_temp.u('a1'), app.anfitrion_de(pg_temp.u('a1')), 'colegiada_medico', 'Colegiada Urología'),
  (pg_temp.u('ce'), pg_temp.u('a1'), app.anfitrion_de(pg_temp.u('a1')), 'colegiada_asistente', 'Asistente Almacén'),
  (pg_temp.u('cf'), pg_temp.u('a2'), app.anfitrion_de(pg_temp.u('a2')), 'colegiada_medico', 'Colegiada Vecina');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select x.id, x.unidad_id, x.servicio_id, x.tipo, null from public.personal x
   where x.id in (pg_temp.u('ca'), pg_temp.u('ce'), pg_temp.u('cf'));
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
grant execute on function pg_temp.sh(text, text) to public;
do $$
declare
  f text;
  v uuid;
  r public.colegiada_personas;
begin
  -- Forma: sin grant a la app (la ficha ni a service_role); la lista solo al servidor.
  foreach f in array array['app.colegiada_ficha_de_registro(uuid, uuid, uuid, text)',
                           'app.colegiada_servicios_del_hospital(uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert (select prosecdef and proconfig is not null from pg_proc where oid = f::regprocedure), f;
  end loop;
  assert not has_function_privilege('service_role', 'app.colegiada_ficha_de_registro(uuid, uuid, uuid, text)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.colegiada_servicios_del_hospital(uuid)', 'EXECUTE');

  -- Crea la ficha (con su servicio del hospital y su cargo) y la actualiza (misma ficha).
  v := app.colegiada_ficha_de_registro(pg_temp.u('a1'), pg_temp.u('ca'), pg_temp.sh('a1', 'URO'), '  Urólogo   adscrito ');
  select * into r from public.colegiada_personas x where x.id = v;
  assert r.unidad_id = pg_temp.u('a1') and r.personal_id = pg_temp.u('ca') and r.cargo = 'Urólogo adscrito'
     and r.servicio_hospital_id = pg_temp.sh('a1', 'URO') and r.servicio_id = app.anfitrion_de(pg_temp.u('a1')), r::text;
  assert app.colegiada_ficha_de_registro(pg_temp.u('a1'), pg_temp.u('ca'), pg_temp.sh('a1', 'GyO'), null) = v;
  select * into r from public.colegiada_personas x where x.id = v;
  assert r.servicio_hospital_id = pg_temp.sh('a1', 'GyO') and r.cargo is null and r.version = 2, r::text;
  -- La asistente sí va a un servicio que solo asiste; el médico no.
  perform app.colegiada_ficha_de_registro(pg_temp.u('a1'), pg_temp.u('ce'), pg_temp.sh('a1', 'ALM'), 'Almacenista');
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a1'),
           pg_temp.u('ca'), pg_temp.sh('a1', 'ALM'))) like '22023: Almacén solo asiste%';
  -- Servicio de la vecina, o ninguno: rechazado.
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a1'),
           pg_temp.u('ca'), pg_temp.sh('a2', 'URO'))) = '22023: Registro: elige su servicio del hospital';
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, null, null)', pg_temp.u('a1'),
           pg_temp.u('ca'))) like '22023:%';
  -- Persona de la vecina (o de A en la unidad de B): rechazada.
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a1'),
           pg_temp.u('cf'), pg_temp.sh('a1', 'URO'))) = 'P0002: Esa persona no es de la colegiada de esa unidad';
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a2'),
           pg_temp.u('ca'), pg_temp.sh('a2', 'URO'))) = 'P0002: Esa persona no es de la colegiada de esa unidad';
  -- Quien no es de la colegiada (un jefe de servicio) tampoco; una unidad inexistente, menos.
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a1'),
           pg_temp.u('e3'), pg_temp.sh('a1', 'URO'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', gen_random_uuid(),
           pg_temp.u('ca'), pg_temp.sh('a1', 'URO'))) = 'P0002: Esa unidad no tiene colegiada';
  -- La de B, en B.
  perform app.colegiada_ficha_de_registro(pg_temp.u('a2'), pg_temp.u('cf'), pg_temp.sh('a2', 'URO'), null);
  assert (select count(*) from public.colegiada_personas where unidad_id = pg_temp.u('a1')) = 2;
  assert (select count(*) from public.colegiada_personas where unidad_id = pg_temp.u('a2')) = 1;

  -- La lista de servicios: los vivos de la unidad pedida, por nombre; nada de la otra.
  assert (select count(*) from app.colegiada_servicios_del_hospital(pg_temp.u('a1')))
       = (select count(*) from public.servicios_hospital h where h.unidad_id = pg_temp.u('a1') and h.quitado_en is null);
  assert (select count(*) from app.colegiada_servicios_del_hospital(pg_temp.u('a1'))) > 3;
  assert not exists (select from app.colegiada_servicios_del_hospital(pg_temp.u('a1')) s
                      join public.servicios_hospital h on h.id = s.id where h.unidad_id <> pg_temp.u('a1'));
  assert not exists (select from app.colegiada_servicios_del_hospital(pg_temp.u('a2')) s
                      join public.servicios_hospital h on h.id = s.id where h.unidad_id <> pg_temp.u('a2'));
  assert (select array_agg(s.nombre) from app.colegiada_servicios_del_hospital(pg_temp.u('a1')) s)
       = (select array_agg(h.nombre order by h.nombre, h.id) from public.servicios_hospital h
           where h.unidad_id = pg_temp.u('a1') and h.quitado_en is null);
  -- Un servicio quitado ya no sale.
  update public.servicios_hospital set quitado_en = now() where id = pg_temp.sh('a1', 'GyO');
  assert not exists (select from app.colegiada_servicios_del_hospital(pg_temp.u('a1')) s where s.abreviatura = 'GyO');
  assert (select count(*) from app.colegiada_servicios_del_hospital(gen_random_uuid())) = 0;
end $$;
-- authenticated y anon no ejecutan ninguna de las dos.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a1'),
           pg_temp.u('ca'), pg_temp.sh('a1', 'URO'))) like '42501:%';
  assert pg_temp.error_de(format('select * from app.colegiada_servicios_del_hospital(%L)', pg_temp.u('a1'))) like '42501:%';
end $$;
reset role;
set local role anon;
do $$
begin
  assert pg_temp.error_de(format('select app.colegiada_ficha_de_registro(%L, %L, %L, null)', pg_temp.u('a1'),
           pg_temp.u('ca'), pg_temp.u('00'))) like '42501:%';
  assert pg_temp.error_de(format('select * from app.colegiada_servicios_del_hospital(%L)', pg_temp.u('a1'))) like '42501:%';
end $$;
reset role;

rollback;
