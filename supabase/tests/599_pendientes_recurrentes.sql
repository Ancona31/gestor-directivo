-- Pruebas de 0599: pendientes recurrentes (series). Privilegios; el periodo por frecuencia en la zona
-- de la unidad del servicio (Mérida y Hermosillo); crear por rol (residente, médico de base,
-- jefe) con sus límites; la vuelta nace al crearla y es un pendiente normal; cerrarla no adelanta la
-- siguiente (nace al empezar su periodo); vencer → «no realizada» con su motivo, periodos sin vuelta y
-- omisiones (total y seguidas); idempotencia del generador y de los toques; exige foto; pausar,
-- reanudar, cambiar frecuencia y terminar con su constancia; N veces y fecha fin; el egreso la
-- termina y no bloquea «Dar de alta» ni pide decisión; la unidad vecina no ve ni toca nada.
-- Independiente de la hora real: los instantes se calculan desde los periodos que nacieron.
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
create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ': ' || coalesce(h, '');
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table t (nombre text primary key, en timestamptz not null);
create or replace function pg_temp.t(n text) returns timestamptz language sql as $$ select en from t where nombre = n $$;
create or replace function pg_temp.guardar_t(n text, v timestamptz) returns timestamptz
language sql as $$ insert into t values (n, v) on conflict (nombre) do update set en = excluded.en returning en $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.en_a(pared text) returns timestamptz
language sql as $$ select pared::timestamp at time zone 'America/Merida' $$;
create or replace function pg_temp.en_b(pared text) returns timestamptz
language sql as $$ select pared::timestamp at time zone 'America/Hermosillo' $$;
-- Lo que no se concede a la app, como dueño.
create or replace function pg_temp.al_dia(servicio uuid, en timestamptz) returns integer
language sql security definer as $$ select app.series_al_dia_en(servicio, en) $$;
create or replace function pg_temp.periodo(servicio uuid, f public.frecuencia_serie, ancla date, en timestamptz)
returns text language sql security definer as $$
  select format('%s|%s', p.desde, p.hasta) from app.periodo_de_serie(servicio, f, ancla, en) p
$$;
create or replace function pg_temp.vuelta(serie uuid, n integer) returns public.pendiente_serie_vueltas
language sql security definer as $$ select * from public.pendiente_serie_vueltas where serie_id = serie and numero = n $$;
create or replace function pg_temp.vueltas(serie uuid) returns integer
language sql security definer as $$ select count(*)::integer from public.pendiente_serie_vueltas where serie_id = serie $$;
create or replace function pg_temp.serie(id uuid) returns public.pendiente_series
language sql security definer as $$ select * from public.pendiente_series where id = $1 $$;
create or replace function pg_temp.resumen(id uuid) returns jsonb
language sql security definer as $$ select app.serie_resumen(s) from public.pendiente_series s where s.id = $1 $$;
create or replace function pg_temp.pendiente(id uuid) returns public.pendientes
language sql security definer as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.hoy() returns date
language sql security definer as $$ select app.dia_de_guardia_de('00000000-0000-0000-0000-0000000599b1', now()) $$;
create or replace function pg_temp.bloqueos(id uuid) returns jsonb
language sql security definer as $$ select app.alta_bloqueos(e) from public.estancias e where e.id = $1 $$;
-- La foto de una vuelta: se reserva por la app y se confirma como lo haría el servidor.
create or replace function pg_temp.confirmar_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set subido_en = now(), sha256 = sha256(archivo::text::bytea) where id = archivo;
  set local session_replication_role = origin;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2), Dra. Base (c3/d3).
-- Unidad B (…a2/b2, Hermosillo): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000599a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000599a2', 'Hospital de prueba B', 'America/Hermosillo');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000599b1', '00000000-0000-0000-0000-0000000599a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000599b2', '00000000-0000-0000-0000-0000000599a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000599b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000599f1', false), ('00000000-0000-0000-0000-0000000599f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000599d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000599e1', '00000000-0000-0000-0000-0000000599a1',
   '00000000-0000-0000-0000-0000000599b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000599f1'),
  ('00000000-0000-0000-0000-0000000599e2', '00000000-0000-0000-0000-0000000599a2',
   '00000000-0000-0000-0000-0000000599b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000599f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000599c1', '00000000-0000-0000-0000-0000000599a1', '00000000-0000-0000-0000-0000000599b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000599c2', '00000000-0000-0000-0000-0000000599a1', '00000000-0000-0000-0000-0000000599b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000599c3', '00000000-0000-0000-0000-0000000599a1', '00000000-0000-0000-0000-0000000599b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000599c9', '00000000-0000-0000-0000-0000000599a2', '00000000-0000-0000-0000-0000000599b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000599c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9985990' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000599c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000599b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000599b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000599d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000599d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k, t to authenticated;

-- ── 0. Privilegios y forma ──────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array['app.fn_serie_crear(uuid, public.tipo_pendiente, text, jsonb, public.frecuencia_serie, text, integer, date, boolean, uuid, boolean, uuid)',
                           'app.fn_serie_cambiar(uuid, text, public.frecuencia_serie, uuid)', 'app.fn_series_al_dia()',
                           'app.series_del_piso()', 'app.series_de_estancia(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.series_al_dia_en(uuid, timestamptz)', 'app.series_al_dia_todas()',
                           'app.periodo_de_serie(uuid, public.frecuencia_serie, date, timestamptz)',
                           'app.serie_poner_al_dia(uuid, uuid, timestamptz)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), 'nadie de la app elige la hora: ' || f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_series'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_serie_vueltas'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_serie_cambios'::regclass);
  assert not has_table_privilege('authenticated', 'public.pendiente_series', 'INSERT,UPDATE,DELETE');
  assert not has_table_privilege('authenticated', 'public.pendiente_serie_vueltas', 'INSERT,UPDATE,DELETE');
  -- La tarea programada (solo donde hay pg_cron: la base postgres de Supabase).
  if exists (select from pg_extension where extname = 'pg_cron') then
    execute $q$select count(*) = 1 from cron.job where jobname = 'series_de_pendientes'
                                         and command = 'select app.series_al_dia_todas()'$q$ into strict f;
    assert f::boolean, 'la tarea series_de_pendientes está programada';
  end if;
end $$;

-- ── 1. El periodo: 07:00 a 07:00 en la zona de la unidad del servicio ──────────
do $$
declare a uuid := '00000000-0000-0000-0000-0000000599b1'; b uuid := '00000000-0000-0000-0000-0000000599b2';
begin
  -- Diario: el día de guardia.
  assert pg_temp.periodo(a, 'diario', '2026-12-01', pg_temp.en_a('2026-12-05 06:59'))
       = format('%s|%s', pg_temp.en_a('2026-12-04 07:00'), pg_temp.en_a('2026-12-05 07:00')), '06:59 es de ayer';
  assert pg_temp.periodo(a, 'diario', '2026-12-01', pg_temp.en_a('2026-12-05 07:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 07:00'), pg_temp.en_a('2026-12-06 07:00')), '07:00 ya es hoy';
  assert pg_temp.periodo(a, 'diario', '2026-12-01', pg_temp.en_a('2026-12-06 00:10'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 07:00'), pg_temp.en_a('2026-12-06 07:00')), '00:10 sigue en la guardia';
  -- La misma hora absoluta en la otra zona: 07:30 de Mérida son 06:30 de Hermosillo.
  assert pg_temp.periodo(b, 'diario', '2026-12-01', pg_temp.en_a('2026-12-05 07:30'))
       = format('%s|%s', pg_temp.en_b('2026-12-04 07:00'), pg_temp.en_b('2026-12-05 07:00')), 'B, todavía ayer';
  assert pg_temp.periodo(a, 'diario', '2026-12-01', pg_temp.en_a('2026-12-05 07:30'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 07:00'), pg_temp.en_a('2026-12-06 07:00')), 'A, ya hoy';
  -- Turnos del piso: 07–14, 14–21, 21–07.
  assert pg_temp.periodo(a, 'cada_turno', '2026-12-01', pg_temp.en_a('2026-12-05 13:59'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 07:00'), pg_temp.en_a('2026-12-05 14:00'));
  assert pg_temp.periodo(a, 'cada_turno', '2026-12-01', pg_temp.en_a('2026-12-05 14:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 14:00'), pg_temp.en_a('2026-12-05 21:00'));
  assert pg_temp.periodo(a, 'cada_turno', '2026-12-01', pg_temp.en_a('2026-12-05 23:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 21:00'), pg_temp.en_a('2026-12-06 07:00'));
  assert pg_temp.periodo(a, 'cada_turno', '2026-12-01', pg_temp.en_a('2026-12-06 06:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 21:00'), pg_temp.en_a('2026-12-06 07:00'));
  -- Cada 12 h: 07–19, 19–07.
  assert pg_temp.periodo(a, 'cada_12h', '2026-12-01', pg_temp.en_a('2026-12-05 19:01'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 19:00'), pg_temp.en_a('2026-12-06 07:00'));
  assert pg_temp.periodo(a, 'cada_12h', '2026-12-01', pg_temp.en_a('2026-12-05 18:59'))
       = format('%s|%s', pg_temp.en_a('2026-12-05 07:00'), pg_temp.en_a('2026-12-05 19:00'));
  -- Bloques de días anclados al día de inicio (también hacia atrás).
  assert pg_temp.periodo(a, 'cada_2_dias', '2026-12-01', pg_temp.en_a('2026-12-04 10:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-03 07:00'), pg_temp.en_a('2026-12-05 07:00'));
  assert pg_temp.periodo(a, 'cada_3_dias', '2026-12-01', pg_temp.en_a('2026-12-04 06:59'))
       = format('%s|%s', pg_temp.en_a('2026-12-01 07:00'), pg_temp.en_a('2026-12-04 07:00'));
  assert pg_temp.periodo(a, 'semanal', '2026-12-01', pg_temp.en_a('2026-12-09 08:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-08 07:00'), pg_temp.en_a('2026-12-15 07:00'));
  assert pg_temp.periodo(a, 'cada_2_dias', '2026-12-05', pg_temp.en_a('2026-12-04 08:00'))
       = format('%s|%s', pg_temp.en_a('2026-12-03 07:00'), pg_temp.en_a('2026-12-05 07:00'));
  -- Fin de año.
  assert pg_temp.periodo(a, 'diario', '2026-12-01', pg_temp.en_a('2026-12-31 23:50'))
       = format('%s|%s', pg_temp.en_a('2026-12-31 07:00'), pg_temp.en_a('2027-01-01 07:00'));
end $$;

-- ── 2. Pacientes en las dos unidades ──────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000599d9');
select app.declarar_personal('00000000-0000-0000-0000-0000000599c9');
do $$ begin perform pg_temp.guardar('pb1', pg_temp.ingresar('Vecino Uno', '5990000091', '401')); end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000599d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000599c3');
select pg_temp.como('00000000-0000-0000-0000-0000000599d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000599c2');
select pg_temp.como('00000000-0000-0000-0000-0000000599d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000599c1');
do $$
begin
  perform pg_temp.guardar('pa' || n, pg_temp.ingresar('A ' || n, '599000000' || n, '30' || n)) from generate_series(1, 4) n;
end $$;

-- ── 3. Crear: el residente ──────────────────────────────────────────────────────
do $$
declare r jsonb; r2 jsonb; s public.pendiente_series; v public.pendiente_serie_vueltas; p public.pendientes;
        clave uuid := '00000000-0000-0000-0000-0000000599aa';
begin
  r := app.fn_serie_crear(pg_temp.k('pa1'), 'curacion', p_frecuencia => 'diario', p_exige_foto => true, p_clave => clave);
  assert not (r ->> 'repetida')::boolean and r ->> 'pendiente_id' is not null, r;
  perform pg_temp.guardar('cur', (r ->> 'serie_id')::uuid);
  perform pg_temp.guardar('cur_v1', (r ->> 'pendiente_id')::uuid);
  s := pg_temp.serie(pg_temp.k('cur'));
  assert s.estado = 'activa' and s.hasta = 'alta' and s.exige_foto and s.creada_por = '00000000-0000-0000-0000-0000000599c1'
     and not s.del_jefe and s.asignada_a is null and s.unidad_id = '00000000-0000-0000-0000-0000000599a1', s::text;
  -- La vuelta 1 nace ya, en el periodo de ahora, y es un pendiente normal con su marca.
  v := pg_temp.vuelta(s.id, 1);
  assert v.pendiente_id = pg_temp.k('cur_v1') and v.resultado is null, v::text;
  assert format('%s|%s', v.periodo_desde, v.periodo_hasta)
       = pg_temp.periodo(s.servicio_id, 'diario', s.ancla, now()), 'el periodo de ahora';
  assert v.periodo_desde <= now() and now() < v.periodo_hasta;
  perform pg_temp.guardar_t('t0', v.periodo_hasta);
  p := pg_temp.pendiente(v.pendiente_id);
  assert p.estado = 'abierto' and p.tipo = 'curacion' and p.origen = 'manual'
     and p.creado_por = '00000000-0000-0000-0000-0000000599c1', p::text;
  assert p.datos -> 'serie' ->> 'id' = s.id::text and p.datos #>> '{serie,frecuencia}' = 'diario'
     and (p.datos #>> '{serie,numero}')::int = 1 and (p.datos #>> '{serie,exige_foto}')::boolean, p.datos;
  -- Lo ve en sus lecturas (RLS: su servicio).
  assert (select count(*) from public.pendiente_series where id = s.id) = 1;
  assert (select count(*) from public.pendiente_serie_cambios where serie_id = s.id and accion = 'crear'
                                                               and por = '00000000-0000-0000-0000-0000000599c1') = 1;
  -- El mismo toque otra vez: lo mismo.
  r2 := app.fn_serie_crear(pg_temp.k('pa1'), 'curacion', p_frecuencia => 'diario', p_exige_foto => true, p_clave => clave);
  assert (r2 ->> 'repetida')::boolean and r2 ->> 'serie_id' = r ->> 'serie_id'
     and r2 ->> 'pendiente_id' = r ->> 'pendiente_id', r2;
  -- Otra serie igual viva: no.
  assert pg_temp.pista_de(format($q$select app.fn_serie_crear(%L, 'curacion')$q$, pg_temp.k('pa1')))
       = '23505: serie_repetida';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion')$q$, pg_temp.k('pa1')))
       like '23505: Ya se repite «Curación» para este paciente%';
  -- Límites del residente y de los datos.
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'otro', 'Glucemia', p_para => %L)$q$,
                                 pg_temp.k('pa2'), '00000000-0000-0000-0000-0000000599c2')) like '42501:%asigna%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'otro', 'Glucemia', p_prioritario => true)$q$,
                                 pg_temp.k('pa2'))) like '42501:%prioritarios%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'vpa')$q$, pg_temp.k('pa2'))) like '22023:%no se puede repetir%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'otro')$q$, pg_temp.k('pa2'))) like '22023:%Escribe%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'actualizar_labs', p_exige_foto => true)$q$,
                                 pg_temp.k('pa2'))) like '22023:%foto%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion', p_hasta => 'veces', p_veces => 0)$q$,
                                 pg_temp.k('pa2'))) like '22023:%veces%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion', p_hasta => 'fecha', p_hasta_fecha => %L)$q$,
                                 pg_temp.k('pa2'), current_date - 3)) like '22023:%fecha%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion', p_frecuencia => null)$q$,
                                 pg_temp.k('pa2'))) like '22023:%cada cuánto%';
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion')$q$, gen_random_uuid())) like 'P0002:%';
  -- Sin escritura directa.
  assert pg_temp.error_de(format($q$update public.pendiente_series set frecuencia = 'semanal' where id = %L$q$, s.id))
       like '42501:%';
  assert pg_temp.error_de(format($q$delete from public.pendiente_serie_vueltas where serie_id = %L$q$, s.id))
       like '42501:%';
end $$;

-- ── 4. Crear: la médica de base (asignada a un residente) y el jefe (prioritaria) ─
select pg_temp.como('00000000-0000-0000-0000-0000000599d3');
do $$
declare r jsonb; s public.pendiente_series; p public.pendientes;
begin
  r := app.fn_serie_crear(pg_temp.k('pa2'), 'otro', '  Glucemia   capilar ', p_frecuencia => 'cada_12h',
                          p_para => '00000000-0000-0000-0000-0000000599c2', p_datos => '{"serie": {"id": "x"}, "solicitado_por": "y"}');
  perform pg_temp.guardar('glu', (r ->> 'serie_id')::uuid);
  s := pg_temp.serie(pg_temp.k('glu'));
  assert s.descripcion = 'Glucemia capilar' and s.asignada_a = '00000000-0000-0000-0000-0000000599c2'
     and s.datos #>> '{solicitado_por,nombre}' = 'Dra. Base Prueba' and not (s.datos ? 'serie'), s::text;
  p := pg_temp.pendiente((r ->> 'pendiente_id')::uuid);
  assert p.descripcion = 'Glucemia capilar' and p.datos #>> '{serie,id}' = s.id::text
     and p.datos #>> '{solicitado_por,nombre}' = 'Dra. Base Prueba', p::text;
  -- La vuelta nace asignada (y entra al aviso de asignados de Res Dos).
  assert exists (select from public.pendiente_asignaciones a
                  where a.pendiente_id = p.id and a.asignada_a = '00000000-0000-0000-0000-0000000599c2'
                    and a.retirada_en is null and a.origen = 'medico_base');
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion', p_prioritario => true)$q$,
                                 pg_temp.k('pa3'))) like '42501:%prioritarios%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000599f1');
do $$
declare r jsonb; s public.pendiente_series;
begin
  r := app.fn_serie_crear(pg_temp.k('pa3'), 'curacion', p_frecuencia => 'diario', p_hasta => 'veces', p_veces => 2,
                          p_para => '00000000-0000-0000-0000-0000000599c1', p_prioritario => true);
  perform pg_temp.guardar('jef', (r ->> 'serie_id')::uuid);
  perform pg_temp.guardar('jef_v1', (r ->> 'pendiente_id')::uuid);
  s := pg_temp.serie(pg_temp.k('jef'));
  assert s.del_jefe and s.creada_por = '00000000-0000-0000-0000-0000000599e1' and s.veces = 2, s::text;
  assert (pg_temp.pendiente(pg_temp.k('jef_v1'))).del_jefe;
  assert exists (select from public.pendiente_prioridades x where x.pendiente_id = pg_temp.k('jef_v1')),
    'el jefe la marca prioritaria: la vuelta de ahora';
  -- Fecha fin: hasta mañana (día de guardia).
  r := app.fn_serie_crear(pg_temp.k('pa4'), 'otro', 'Retirar drenaje si gasto < 50 ml', p_frecuencia => 'diario',
                          p_hasta => 'fecha', p_hasta_fecha => pg_temp.hoy() + 1);
  perform pg_temp.guardar('fec', (r ->> 'serie_id')::uuid);
  -- El jefe ve las series vivas del piso, con cama.
  r := app.series_del_piso();
  assert jsonb_array_length(r) = 4 and r -> 0 ->> 'cama' = '301', r;
end $$;

-- ── 5. La vecina (otra zona): no ve ni toca ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000599d9');
do $$
declare r jsonb;
begin
  assert (select count(*) from public.pendiente_series) = 0, 'no ve las series de A';
  assert (select count(*) from public.pendiente_serie_vueltas) = 0;
  assert (select count(*) from public.pendiente_serie_cambios) = 0;
  assert app.series_del_piso() = '[]'::jsonb;
  assert app.series_de_estancia(pg_temp.k('pa1')) = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_serie_crear(%L, 'curacion')$q$, pg_temp.k('pa1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_serie_cambiar(%L, 'pausar')$q$, pg_temp.k('cur'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_serie_cambiar(%L, 'terminar')$q$, pg_temp.k('cur'))) like 'P0002:%';
  -- La suya, en su zona: cada turno.
  r := app.fn_serie_crear(pg_temp.k('pb1'), 'otro', 'Glucemia capilar', p_frecuencia => 'cada_turno');
  perform pg_temp.guardar('vec', (r ->> 'serie_id')::uuid);
  assert format('%s|%s', (pg_temp.vuelta(pg_temp.k('vec'), 1)).periodo_desde, (pg_temp.vuelta(pg_temp.k('vec'), 1)).periodo_hasta)
       = pg_temp.periodo('00000000-0000-0000-0000-0000000599b2', 'cada_turno', null, now());
  assert jsonb_array_length(app.series_del_piso()) = 1;
end $$;

-- ── 6. La vuelta: exige foto; hecha no adelanta la siguiente ──────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000599d1');
do $$
declare r jsonb; v public.pendiente_serie_vueltas; t0 timestamptz := pg_temp.t('t0');
begin
  -- Sin foto no se marca hecha.
  assert pg_temp.pista_de(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k('cur_v1'))) = 'P0001: falta_foto';
  assert (pg_temp.pendiente(pg_temp.k('cur_v1'))).estado = 'abierto';
  -- Reservada pero sin subir todavía: tampoco.
  r := app.fn_reservar_adjunto(pg_temp.k('pa1'), 'estudio', 'image/jpeg', 120000, p_modalidad => 'otro',
                               p_pendiente => pg_temp.k('cur_v1'));
  perform pg_temp.guardar('foto1', (r ->> 'archivo_id')::uuid);
  assert pg_temp.pista_de(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k('cur_v1'))) = 'P0001: falta_foto';
  perform pg_temp.confirmar_foto(pg_temp.k('foto1'));
  perform app.fn_resolver_pendiente(pg_temp.k('cur_v1'));
  v := pg_temp.vuelta(pg_temp.k('cur'), 1);
  assert v.resultado = 'hecha' and v.motivo is null and v.cerrada_en is not null, v::text;
  -- «Deshacer» la vuelve vigente (otro pendiente encadenado, la misma vuelta) y la foto sigue valiendo.
  perform app.fn_deshacer_pendiente(pg_temp.k('cur_v1'));
  v := pg_temp.vuelta(pg_temp.k('cur'), 1);
  assert v.resultado is null and v.pendiente_id <> pg_temp.k('cur_v1'), v::text;
  perform pg_temp.guardar('cur_v1b', v.pendiente_id);
  assert (pg_temp.pendiente(v.pendiente_id)).datos #>> '{serie,id}' = pg_temp.k('cur')::text;
  perform app.fn_resolver_pendiente(v.pendiente_id);
  assert (pg_temp.vuelta(pg_temp.k('cur'), 1)).resultado = 'hecha';
  -- Hecha: la siguiente no nace antes de que empiece su periodo (ni con la pantalla, ni a 1 minuto).
  perform app.fn_series_al_dia();
  perform pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 - interval '1 minute');
  assert pg_temp.vueltas(pg_temp.k('cur')) = 1, 'no se adelanta';
  -- Empieza el periodo: nace la vuelta 2 (justo de t0 a t0 + 1 día).
  perform pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 + interval '5 minutes');
  v := pg_temp.vuelta(pg_temp.k('cur'), 2);
  assert v.periodo_desde = t0 and v.periodo_hasta = t0 + interval '1 day' and v.resultado is null
     and v.pendiente_id is not null, v::text;
  perform pg_temp.guardar('cur_v2', v.pendiente_id);
  assert (pg_temp.pendiente(v.pendiente_id)).estado = 'abierto'
     and ((pg_temp.pendiente(v.pendiente_id)).datos #>> '{serie,numero}')::int = 2;
  -- La vecina, intacta (otro servicio).
  assert pg_temp.vueltas(pg_temp.k('vec')) = 1;
  -- Idempotente: otra vez al mismo instante, nada nuevo.
  assert pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 + interval '5 minutes') = 0;
  assert pg_temp.vueltas(pg_temp.k('cur')) = 2;
end $$;

-- ── 7. Vencer: «no realizada», su motivo y las omisiones ──────────────────────────
-- En la vuelta 3, el paciente estuvo en tomografía (fuera de la unidad).
reset role;
set local session_replication_role = replica;
insert into public.salidas_de_unidad (unidad_id, servicio_id, estancia_id, destino, motivo, salio_en, creado_en,
                                      cierre, cerrada_en, cierre_registrado_en)
values ('00000000-0000-0000-0000-0000000599a1', '00000000-0000-0000-0000-0000000599b1', pg_temp.k('pa1'), 'Tomografía',
        'estudio', pg_temp.t('t0') + interval '1 day 2 hours', pg_temp.t('t0') + interval '1 day 2 hours', 'regreso',
        pg_temp.t('t0') + interval '1 day 4 hours', pg_temp.t('t0') + interval '1 day 4 hours');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000599d1');
do $$
declare v public.pendiente_serie_vueltas; p public.pendientes; r jsonb; n integer; t0 timestamptz := pg_temp.t('t0');
begin
  -- Pasa el día sin hacerla: no realizada (cerrada por el sistema, sin aviso) y nace la 3.
  perform pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 + interval '1 day 5 minutes');
  v := pg_temp.vuelta(pg_temp.k('cur'), 2);
  assert v.resultado = 'no_realizada' and v.motivo is null, v::text;
  p := pg_temp.pendiente(pg_temp.k('cur_v2'));
  assert p.estado = 'cancelado' and p.cierre_decision = 'no_aplica' and p.cerrado_por is null
     and p.cierre_nota = 'No se realizó en su periodo', p::text;
  assert (pg_temp.vuelta(pg_temp.k('cur'), 3)).resultado is null;
  r := pg_temp.resumen(pg_temp.k('cur'));
  assert (r ->> 'omisiones')::int = 1 and (r ->> 'racha')::int = 1 and (r ->> 'hechas')::int = 1
     and (r #>> '{vigente,numero}')::int = 3 and (r #>> '{ultima_omision,numero}')::int = 2, r;
  -- Pasan dos días más sin abrir la app: la 3 no realizada (estaba fuera de la unidad), la 4 pasó
  -- entera sin nacer (no realizada, sin pendiente) y nace la 5.
  n := pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 + interval '3 days 5 minutes');
  assert n >= 3, n;
  v := pg_temp.vuelta(pg_temp.k('cur'), 3);
  assert v.resultado = 'no_realizada' and v.motivo = 'fuera_de_la_unidad', v::text;
  assert (pg_temp.pendiente(v.pendiente_id)).cierre_nota = 'No se realizó en su periodo (estaba fuera de la unidad)';
  v := pg_temp.vuelta(pg_temp.k('cur'), 4);
  assert v.resultado = 'no_realizada' and v.pendiente_id is null
     and v.periodo_desde = t0 + interval '2 days' and v.periodo_hasta = t0 + interval '3 days', v::text;
  v := pg_temp.vuelta(pg_temp.k('cur'), 5);
  assert v.resultado is null and v.periodo_desde = t0 + interval '3 days', v::text;
  perform pg_temp.guardar('cur_v5', v.pendiente_id);
  r := pg_temp.resumen(pg_temp.k('cur'));
  assert (r ->> 'omisiones')::int = 3 and (r ->> 'racha')::int = 3 and (r ->> 'vueltas')::int = 5, r;
  -- Una sola abierta y nunca dos para el mismo periodo: repetir no cambia nada.
  assert pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 + interval '3 days 5 minutes') = 0;
  assert pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', t0 + interval '3 days 6 hours') = 0;
  assert pg_temp.vueltas(pg_temp.k('cur')) = 5;
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('pa1') and estado = 'abierto') = 1;
  -- La ficha: la tira en orden, con la foto de la vuelta 1, y quién la cerró.
  r := app.series_de_estancia(pg_temp.k('pa1')) -> 0;
  assert jsonb_array_length(r -> 'tira') = 5 and r -> 'tira' -> 0 ->> 'resultado' = 'hecha'
     and jsonb_array_length(r -> 'tira' -> 0 -> 'fotos') = 1
     and r -> 'tira' -> 0 #>> '{por,nombre}' = 'Res Uno Prueba'
     and r -> 'tira' -> 2 ->> 'motivo' = 'fuera_de_la_unidad'
     and r -> 'tira' -> 3 ->> 'pendiente_id' is null and r -> 'tira' -> 4 ->> 'resultado' is null, r;
  -- La serie de N veces del jefe (2): la vuelta 2 nace; la 3 ya no: termina sola.
  assert (pg_temp.serie(pg_temp.k('jef'))).estado = 'terminada'
     and (pg_temp.serie(pg_temp.k('jef'))).terminada_motivo = 'veces', (pg_temp.serie(pg_temp.k('jef')))::text;
  assert pg_temp.vueltas(pg_temp.k('jef')) = 2;
  assert (pg_temp.vuelta(pg_temp.k('jef'), 2)).resultado = 'no_realizada', 'la 2 venció antes de terminar';
  -- La de fecha fin (hasta mañana): dos días de guardia y termina sola.
  assert (pg_temp.serie(pg_temp.k('fec'))).estado = 'terminada'
     and (pg_temp.serie(pg_temp.k('fec'))).terminada_motivo = 'fecha';
  assert pg_temp.vueltas(pg_temp.k('fec')) = 2, pg_temp.vueltas(pg_temp.k('fec'));
  assert (select count(*) from public.pendiente_serie_cambios c where c.serie_id = pg_temp.k('fec')
                                                                 and c.accion = 'terminar' and c.por is null) = 1;
end $$;

-- ── 8. Pausar, reanudar, cambiar frecuencia y terminar (en B, a su hora) ────────
select pg_temp.como('00000000-0000-0000-0000-0000000599d9');
do $$
declare v public.pendiente_serie_vueltas; r jsonb; t1 timestamptz; t2 timestamptz;
        s uuid := pg_temp.k('vec'); b uuid := '00000000-0000-0000-0000-0000000599b2';
begin
  v := pg_temp.vuelta(s, 1);
  t1 := v.periodo_hasta;
  -- Pausar: la vuelta abierta se cancela; no cuenta como omisión.
  r := app.fn_serie_cambiar(s, 'pausar', p_clave => '00000000-0000-0000-0000-0000000599ab');
  assert not (r ->> 'repetida')::boolean, r;
  assert (app.fn_serie_cambiar(s, 'pausar', p_clave => '00000000-0000-0000-0000-0000000599ab') ->> 'repetida')::boolean;
  v := pg_temp.vuelta(s, 1);
  assert v.resultado = 'cancelada' and v.motivo = 'en_pausa', v::text;
  assert (pg_temp.pendiente(v.pendiente_id)).cierre_nota = 'La serie se pausó'
     and (pg_temp.pendiente(v.pendiente_id)).cerrado_por = '00000000-0000-0000-0000-0000000599c9';
  -- En pausa no nace nada aunque pasen periodos.
  assert pg_temp.al_dia(b, t1 + interval '1 minute') = 0;
  assert pg_temp.vueltas(s) = 1;
  -- Reanudar en el mismo periodo: la siguiente nace al empezar el próximo, sin omisiones.
  perform app.fn_serie_cambiar(s, 'reanudar');
  assert pg_temp.vueltas(s) = 1;
  perform pg_temp.al_dia(b, t1 + interval '1 minute');
  v := pg_temp.vuelta(s, 2);
  assert v.periodo_desde = t1 and v.resultado is null, v::text;
  assert (pg_temp.resumen(s) ->> 'omisiones')::int = 0;
  t2 := v.periodo_hasta;
  -- Cambiar a diario: aplica al terminar la vuelta en curso; el primer periodo empieza donde ella termina.
  perform app.fn_serie_cambiar(s, 'frecuencia', 'diario');
  assert (pg_temp.serie(s)).frecuencia = 'diario' and pg_temp.vueltas(s) = 2;
  assert (pg_temp.vuelta(s, 2)).resultado is null, 'la vuelta en curso sigue';
  perform pg_temp.al_dia(b, t2 + interval '1 minute');
  v := pg_temp.vuelta(s, 3);
  assert v.periodo_desde = t2 and v.periodo_hasta
       = split_part(pg_temp.periodo(b, 'diario', null, t2), '|', 2)::timestamptz, v::text;
  assert (pg_temp.vuelta(s, 2)).resultado = 'no_realizada';
  -- Cada cambio, con quién y cuándo.
  assert (select array_agg(c.accion order by c.accion) from public.pendiente_serie_cambios c
           where c.serie_id = s and c.por = '00000000-0000-0000-0000-0000000599c9')
       = array['crear', 'frecuencia', 'pausar', 'reanudar'], 'constancia';
  -- Terminar: la vuelta abierta se cierra; ya no cambia.
  perform app.fn_serie_cambiar(s, 'terminar');
  assert (pg_temp.serie(s)).estado = 'terminada' and (pg_temp.serie(s)).terminada_motivo = 'manual'
     and (pg_temp.serie(s)).terminada_por = '00000000-0000-0000-0000-0000000599c9';
  assert (pg_temp.vuelta(s, 3)).resultado = 'terminada'
     and (pg_temp.pendiente((pg_temp.vuelta(s, 3)).pendiente_id)).cierre_nota = 'La serie se terminó';
  assert (app.fn_serie_cambiar(s, 'terminar') ->> 'repetida')::boolean;
  assert pg_temp.pista_de(format($q$select app.fn_serie_cambiar(%L, 'reanudar')$q$, s)) = 'P0001: serie_terminada';
  assert pg_temp.al_dia(b, t2 + interval '3 days') = 0 and pg_temp.vueltas(s) = 3;
  assert app.series_del_piso() = '[]'::jsonb;
  -- Ya terminada, se puede pedir otra igual.
  perform app.fn_serie_crear(pg_temp.k('pb1'), 'otro', 'Glucemia capilar');
end $$;

-- ── 9. Alta y egreso: no bloquea; termina con él ────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000599d1');
do $$
declare r jsonb; s public.pendiente_series; v public.pendiente_serie_vueltas;
begin
  -- Curación de pa1 con su vuelta 5 abierta: «Dar de alta» no la cuenta.
  assert (pg_temp.pendiente(pg_temp.k('cur_v5'))).estado = 'abierto';
  assert not (pg_temp.bloqueos(pg_temp.k('pa1')) @> '[{"clave": "pendientes"}]'), pg_temp.bloqueos(pg_temp.k('pa1'));
  r := app.fn_dar_de_alta(pg_temp.k('pa1'), 0);
  assert r ->> 'estado' = 'listo_para_alta', r;
  assert (pg_temp.serie(pg_temp.k('cur'))).estado = 'activa', 'iniciar el alta no la termina';
  -- El egreso no pide decidirla: la serie termina y su vuelta se cierra.
  r := app.fn_egresar_censo(pg_temp.k('pa1'), 'alta', 'propios_medios');
  assert (r ->> 'egresado')::boolean, r;
  s := pg_temp.serie(pg_temp.k('cur'));
  assert s.estado = 'terminada' and s.terminada_motivo = 'egreso', s::text;
  v := pg_temp.vuelta(s.id, 5);
  assert v.resultado = 'terminada' and v.motivo = 'egreso', v::text;
  assert (pg_temp.pendiente(v.pendiente_id)).cierre_nota = 'Al egreso: la serie termina';
  -- Nada vuelve a nacer.
  assert pg_temp.al_dia('00000000-0000-0000-0000-0000000599b1', pg_temp.t('t0') + interval '9 days') >= 0;
  assert pg_temp.vueltas(s.id) = 5;
end $$;

-- Cualquier otro egreso (aquí, directo en la estancia): igual.
reset role;
update public.estancias set egreso_en = now(), egreso_tipo = 'traslado'
 where id = pg_temp.k('pa2');
do $$
begin
  assert (pg_temp.serie(pg_temp.k('glu'))).estado = 'terminada'
     and (pg_temp.serie(pg_temp.k('glu'))).terminada_motivo = 'egreso';
  assert not exists (select from public.pendiente_serie_vueltas
                      where serie_id = pg_temp.k('glu') and resultado is null);
end $$;

-- ── 10. La tarea programada: servicio por servicio ───────────────────────────────
do $$
begin
  assert app.series_al_dia_todas() >= 0;
end $$;

rollback;
