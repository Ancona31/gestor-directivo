-- Pruebas de 0490–0491: modo pendientes. Solo residentes toman, posponen y laten (el jefe y el médico
-- de base no tienen modo); «Empezar» toma la tanda y el segundo que toca recibe quién la tiene; una
-- tanda a la vez; 45 min sin avance la suelta (al leer) y quien vuelve a tomar sella la vieja; «Hecho»
-- por el camino de siempre (resolver o imprimir la solicitud) sella la toma y avanza la tanda;
-- «Más tarde» sin motivo y «No se pudo» con motivo, idempotentes, sin tocar la fila del pendiente; un
-- prioritario del jefe no se toma ni se pospone aquí; la versión cambia con cada cosa; y la unidad
-- vecina no ve ni toca nada. Independiente de la hora: todo es relativo a now().
begin;
\ir lib/computadora_del_piso.sql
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- La toma (de la lectura del modo) de un pendiente.
create or replace function pg_temp.toma(lectura jsonb, pendiente uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(lectura -> 'tomas') x
   where x ->> 'pendiente_id' = pendiente::text
   -- La más reciente; en el mismo instante, la que no se soltó por tomar otra tanda.
   order by x ->> 'tomada_en' desc, (x ->> 'soltada_motivo') is not distinct from 'otra_tanda' limit 1
$$;
-- Mueve hacia atrás el último avance de las tomas de un pendiente (solo en la prueba).
create or replace function pg_temp.atrasar(pendiente uuid, minutos integer) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.pendiente_tomas set ultimo_avance_en = ultimo_avance_en - make_interval(mins => minutos),
                                    tomada_en = tomada_en - make_interval(mins => minutos)
   where pendiente_id = pendiente;
  set local session_replication_role = origin;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2), Dra. Base (c3/d3).
-- Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000490a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000490a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000490b1', '00000000-0000-0000-0000-0000000490a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000490b2', '00000000-0000-0000-0000-0000000490a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000490b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000490f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000490d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000490e1', '00000000-0000-0000-0000-0000000490a1',
   '00000000-0000-0000-0000-0000000490b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000490f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000490c1', '00000000-0000-0000-0000-0000000490a1', '00000000-0000-0000-0000-0000000490b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000490c2', '00000000-0000-0000-0000-0000000490a1', '00000000-0000-0000-0000-0000000490b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000490c3', '00000000-0000-0000-0000-0000000490a1', '00000000-0000-0000-0000-0000000490b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000490c9', '00000000-0000-0000-0000-0000000490a2', '00000000-0000-0000-0000-0000000490b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000490c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9984900' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000490c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000490b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000490b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000490d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000490d' || n)::uuid, null, null)).id
  from unnest(array[9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios y políticas ─────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['pendiente_aplazamientos', 'pendientera_presencias', 'pendiente_tomas'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'DELETE'), t;
    assert (select count(*) from pg_policies where schemaname = 'public' and tablename = t) = 1, 'una política: ' || t;
  end loop;
  assert has_function_privilege('authenticated', 'app.fn_modo_tomar(uuid[], uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.modo_estado()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.modo_estado()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.modo_sellar_caducas(uuid, uuid[])', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.modo_exigir_residente(uuid)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000490d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000490c9');
select pg_temp.como('00000000-0000-0000-0000-0000000490d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000490c3');
select pg_temp.como('00000000-0000-0000-0000-0000000490d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000490c2');
select pg_temp.como('00000000-0000-0000-0000-0000000490d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000490c1');

-- ── 1. Res Uno ingresa tres pacientes con pendientes ───────────────────────────
do $$
declare p public.pendientes;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Modo A', '4900000001'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Modo B', '4900000002'));
  perform pg_temp.guardar('c', pg_temp.ingresar('Modo C', '4900000003'));
  p := app.fn_crear_pendiente(pg_temp.k('a'), 'curacion');
  perform pg_temp.guardar('pa', p.id);
  p := app.fn_crear_pendiente(pg_temp.k('b'), 'curacion');
  perform pg_temp.guardar('pb', p.id);
  p := app.fn_crear_pendiente(pg_temp.k('c'), 'labs_prequirurgicos');
  perform pg_temp.guardar('pc', p.id);
  p := app.fn_crear_pendiente(pg_temp.k('c'), 'otro', 'Hablar con el familiar');
  perform pg_temp.guardar('pd', p.id);
  assert (app.modo_estado() ->> 'soy_residente')::boolean;
  assert app.modo_estado() -> 'tomas' = '[]'::jsonb;
end $$;

-- Foto de las filas de los pendientes (tomar y posponer no deben cambiar nada).
reset role;
create temp table antes as select id, to_jsonb(x) - 'version' - 'actualizado_en' as fila from public.pendientes x
 where x.estancia_id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('c'));
create temp table version0 (v text);
grant select, insert on antes, version0 to authenticated;
set local role authenticated;
insert into version0 select app.modo_version();

-- ── 2. «Empezar»: Uno toma; Dos llega tarde y sabe quién la tiene ──────────────
do $$
declare r jsonb; t uuid := gen_random_uuid(); e jsonb;
begin
  perform pg_temp.guardar('t1', t);
  assert pg_temp.error_de(format($q$select app.fn_modo_tomar('{}', %L)$q$, t)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_modo_tomar(array[%L]::uuid[], null)$q$, pg_temp.k('pa'))) like '22023:%';
  r := app.fn_modo_tomar(array[pg_temp.k('pa'), pg_temp.k('pb')], t);
  assert jsonb_array_length(r -> 'tomados') = 2 and r -> 'de_otros' = '[]'::jsonb, r::text;
  -- Mismo toque: lo mismo (idempotente) y solo refresca.
  r := app.fn_modo_tomar(array[pg_temp.k('pa'), pg_temp.k('pb')], t);
  assert jsonb_array_length(r -> 'tomados') = 2, r::text;
  e := app.modo_estado();
  assert (pg_temp.toma(e, pg_temp.k('pa')) ->> 'vigente')::boolean;
  assert pg_temp.toma(e, pg_temp.k('pa')) ->> 'tanda' = t::text;
  assert (select v from version0) <> app.modo_version(), 'la versión cambia al tomar';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000490d2');
do $$
declare r jsonb;
begin
  r := app.fn_modo_tomar(array[pg_temp.k('pa'), pg_temp.k('pc')], gen_random_uuid());
  assert r -> 'tomados' = jsonb_build_array(pg_temp.k('pc')), r::text;
  assert jsonb_array_length(r -> 'de_otros') = 1
     and r -> 'de_otros' -> 0 -> 'persona' ->> 'nombre' = 'Res Uno Prueba', r::text;
  -- Dos ve las tomas de Uno con su nombre (lectura del servicio).
  assert pg_temp.toma(app.modo_estado(), pg_temp.k('pa')) -> 'persona' ->> 'nombre' = 'Res Uno Prueba';
end $$;

-- ── 3. El jefe y el médico de base no tienen modo; sin sesión, nada ────────────
select pg_temp.como('00000000-0000-0000-0000-0000000490d3');
do $$
begin
  assert not (app.modo_estado() ->> 'soy_residente')::boolean;
  assert pg_temp.error_de(format($q$select app.fn_modo_tomar(array[%L]::uuid[], gen_random_uuid())$q$,
                                 pg_temp.k('pd'))) like '42501:%solo para residentes%';
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'mas_tarde')$q$,
                                 pg_temp.k('pd'))) like '42501:%';
  assert pg_temp.error_de($q$select app.fn_modo_latido('telefono')$q$) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000490f1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_modo_tomar(array[%L]::uuid[], gen_random_uuid())$q$,
                                 pg_temp.k('pd'))) like '42501:%';
  -- El jefe sí lee (para el tablero), sin ser residente.
  assert not (app.modo_estado() ->> 'soy_residente')::boolean;
  assert jsonb_array_length(app.modo_estado() -> 'tomas') = 3;
end $$;

-- ── 4. «No ahora» ──────────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000490d1');
do $$
declare r jsonb; clave uuid := gen_random_uuid(); e jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'mas_tarde', 'sin_material')$q$,
                                 pg_temp.k('pa'))) like '22023:%', 'más tarde no lleva motivo';
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'no_se_pudo')$q$,
                                 pg_temp.k('pa'))) like '22023:%', 'no se pudo lleva motivo';
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'no_se_pudo', 'otro', '  ')$q$,
                                 pg_temp.k('pa'))) like '22023:%', 'otro dice cuál';
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'despues')$q$,
                                 pg_temp.k('pa'))) like '22023:%';
  r := app.fn_modo_aplazar(array[pg_temp.k('pa')], 'no_se_pudo', 'sin_material', null, clave);
  assert (r -> 'veces' ->> pg_temp.k('pa')::text)::int = 1, r::text;
  -- Mismo toque: no se duplica.
  r := app.fn_modo_aplazar(array[pg_temp.k('pa')], 'no_se_pudo', 'sin_material', null, clave);
  assert (r -> 'veces' ->> pg_temp.k('pa')::text)::int = 1, r::text;
  e := app.modo_estado();
  assert pg_temp.toma(e, pg_temp.k('pa')) ->> 'soltada_motivo' = 'no_se_pudo';
  assert not (pg_temp.toma(e, pg_temp.k('pa')) ->> 'vigente')::boolean;
  assert (pg_temp.toma(e, pg_temp.k('pb')) ->> 'vigente')::boolean, 'lo demás de la tanda sigue';
  assert jsonb_array_length(e -> 'aplazamientos') = 1
     and e -> 'aplazamientos' -> 0 ->> 'motivo' = 'sin_material'
     and e -> 'aplazamientos' -> 0 -> 'persona' ->> 'nombre' = 'Res Uno Prueba';
  r := app.fn_modo_aplazar(array[pg_temp.k('pd')], 'mas_tarde');
  assert (r -> 'veces' ->> pg_temp.k('pd')::text)::int = 1;
end $$;
-- La fila de los pendientes no cambió.
do $$
begin
  assert not exists (select from antes a join public.pendientes x on x.id = a.id
                      where to_jsonb(x) - 'version' - 'actualizado_en' <> a.fila),
    'tomar y posponer no tocan la fila del pendiente';
end $$;

-- ── 5. «Hecho» por el camino de siempre sella la toma y avanza la tanda ────────
do $$
declare e jsonb; antes_b timestamptz; r jsonb;
begin
  -- Uno toma «pb» y «pd» en una tanda nueva: lo suyo de la anterior se suelta.
  r := app.fn_modo_tomar(array[pg_temp.k('pb'), pg_temp.k('pd')], pg_temp.guardar('t2', gen_random_uuid()));
  assert jsonb_array_length(r -> 'tomados') = 2, r::text;
  e := app.modo_estado();
  assert exists (select from jsonb_array_elements(e -> 'tomas') x
                  where x ->> 'tanda' = pg_temp.k('t1')::text and x ->> 'pendiente_id' = pg_temp.k('pb')::text
                    and x ->> 'soltada_motivo' = 'otra_tanda'), e::text;
  reset role;
  perform pg_temp.atrasar(pg_temp.k('pd'), 10);
  select ultimo_avance_en into antes_b from public.pendiente_tomas
   where pendiente_id = pg_temp.k('pd') and soltada_en is null;
  set local role authenticated;
  perform app.fn_resolver_pendiente(pg_temp.k('pb'));
  e := app.modo_estado();
  assert pg_temp.toma(e, pg_temp.k('pb')) ->> 'soltada_motivo' = 'hecho', e::text;
  assert (pg_temp.toma(e, pg_temp.k('pd')) ->> 'ultimo_avance_en')::timestamptz > antes_b, 'avanzó la tanda';
  assert (e ->> 'hechos_hoy')::int >= 1;
end $$;
-- Dos imprime la solicitud de «pc» (la tenía él): pasa a recabar y su toma queda 'paso'.
select pg_temp.como('00000000-0000-0000-0000-0000000490d2');
do $$
declare e jsonb;
begin
  perform app.fn_pendiente_solicitar(pg_temp.k('pc'));
  e := app.modo_estado();
  assert pg_temp.toma(e, pg_temp.k('pc')) ->> 'soltada_motivo' = 'paso', e::text;
  -- Dos resuelve el «otro» que tiene Uno: para Uno queda 'otro_lo_hizo'.
  perform app.fn_resolver_pendiente(pg_temp.k('pd'), 'Ya se habló con la familiar');
  e := app.modo_estado();
  assert pg_temp.toma(e, pg_temp.k('pd')) ->> 'soltada_motivo' = 'otro_lo_hizo', e::text;
end $$;

-- ── 6. 45 min sin avance: deja de valer al leer y otro la puede tomar ──────────
select pg_temp.como('00000000-0000-0000-0000-0000000490d1');
do $$
declare p public.pendientes; r jsonb;
begin
  p := app.fn_crear_pendiente(pg_temp.k('b'), 'curacion');
  perform pg_temp.guardar('pe', p.id);
  r := app.fn_modo_tomar(array[p.id], gen_random_uuid());
  assert jsonb_array_length(r -> 'tomados') = 1;
  reset role;
  perform pg_temp.atrasar(p.id, 44);
  set local role authenticated;
  assert (pg_temp.toma(app.modo_estado(), p.id) ->> 'vigente')::boolean, '44 min: sigue';
  reset role;
  perform pg_temp.atrasar(p.id, 2);
  set local role authenticated;
  assert not (pg_temp.toma(app.modo_estado(), p.id) ->> 'vigente')::boolean, '46 min: ya no vale';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000490d2');
do $$
declare r jsonb;
begin
  r := app.fn_modo_tomar(array[pg_temp.k('pe')], gen_random_uuid());
  assert r -> 'tomados' = jsonb_build_array(pg_temp.k('pe')), r::text;
  assert exists (select from jsonb_array_elements(app.modo_estado() -> 'tomas') x
                  where x ->> 'pendiente_id' = pg_temp.k('pe')::text and x ->> 'soltada_motivo' = 'inactividad');
end $$;

-- ── 7. Un prioritario del jefe no se toma ni se pospone desde el modo ──────────
select pg_temp.como('00000000-0000-0000-0000-0000000490f1');
do $$
begin
  perform app.fn_prioridad_marcar(pg_temp.k('pa'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000490d1');
do $$
declare r jsonb;
begin
  r := app.fn_modo_tomar(array[pg_temp.k('pa')], gen_random_uuid());
  assert r -> 'tomados' = '[]'::jsonb and r -> 'no_disponibles' = jsonb_build_array(pg_temp.k('pa')), r::text;
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'mas_tarde')$q$,
                                 pg_temp.k('pa'))) like '22023:%prioritario%';
end $$;

-- ── 8. Latido: presencia por persona y aparato ─────────────────────────────────
do $$
declare v text; e jsonb;
begin
  assert pg_temp.error_de($q$select app.fn_modo_latido('tableta')$q$) like '22023:%';
  v := app.fn_modo_latido('computadora');
  assert v = app.modo_version();
  e := app.modo_estado();
  assert jsonb_array_length(e -> 'presencias') = 1
     and e -> 'presencias' -> 0 ->> 'dispositivo' = 'computadora', e::text;
  perform app.fn_modo_latido('computadora');
  assert (select count(*) from public.pendientera_presencias) = 1;
  assert v = app.fn_modo_latido('computadora'), 'latir otra vez sin cambios no mueve la versión';
  assert v <> app.fn_modo_latido('telefono'), 'cambiar de aparato sí';
end $$;

-- ── 9. La unidad vecina no ve ni toca nada ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000490d9');
do $$
declare r jsonb; e jsonb;
begin
  assert (app.modo_estado() ->> 'soy_residente')::boolean;
  e := app.modo_estado();
  assert e -> 'tomas' = '[]'::jsonb and e -> 'aplazamientos' = '[]'::jsonb and e -> 'presencias' = '[]'::jsonb, e::text;
  assert not exists (select from public.pendiente_tomas);
  assert not exists (select from public.pendiente_aplazamientos);
  assert not exists (select from public.pendientera_presencias);
  -- Por id directo: nada se toma ni se pospone.
  r := app.fn_modo_tomar(array[pg_temp.k('pc'), pg_temp.k('pe')], gen_random_uuid());
  assert r -> 'tomados' = '[]'::jsonb and r -> 'de_otros' = '[]'::jsonb
     and jsonb_array_length(r -> 'no_disponibles') = 2, r::text;
  assert pg_temp.error_de(format($q$select app.fn_modo_aplazar(array[%L]::uuid[], 'mas_tarde')$q$,
                                 pg_temp.k('pe'))) like 'P0002:%';
  perform app.fn_modo_latido('telefono');
end $$;
-- Y lo suyo no lo ve la unidad A.
select pg_temp.como('00000000-0000-0000-0000-0000000490d1');
do $$
begin
  assert jsonb_array_length(app.modo_estado() -> 'presencias') = 1;
  assert (select count(*) from public.pendientera_presencias) = 1;
end $$;

-- ── 10. Sin sesión: nada ───────────────────────────────────────────────────────
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select app.modo_estado()$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.modo_version()$q$) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_modo_tomar(array[%L]::uuid[], gen_random_uuid())$q$,
                                 pg_temp.k('pe'))) like '42501:%';
end $$;
reset role;

-- Escritura directa: nadie (ni con una sesión válida).
select pg_temp.como('00000000-0000-0000-0000-0000000490d1');
set local role authenticated;
do $$
begin
  assert pg_temp.error_de(format($q$insert into public.pendiente_aplazamientos
    (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, clase)
    values ('00000000-0000-0000-0000-0000000490a1', '00000000-0000-0000-0000-0000000490b1', %L, %L,
            '00000000-0000-0000-0000-0000000490c1', 'mas_tarde')$q$, pg_temp.k('pe'), pg_temp.k('a'))) like '42501:%';
  assert pg_temp.error_de($q$update public.pendientera_presencias set dispositivo = 'telefono'$q$) like '42501:%';
end $$;
reset role;

rollback;
