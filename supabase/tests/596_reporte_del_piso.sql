-- Pruebas de 0596: reporte del piso. Privilegios (nadie de la app elige la hora); solo el jefe o su
-- suplente vigente lo genera (el residente y el médico de base sin suplencia, 42501); el
-- movimiento de ayer y de hoy por día de guardia del SERVICIO (07:00 a 07:00 en la zona de su
-- unidad: 06:59 es de anteayer, 07:01 de ayer, 23:55 y 06:58 del mismo día); las altas
-- voluntarias van aparte de las altas (0602); los registros inválidos no cuentan; la firma; la unidad vecina
-- (en otra zona) no ve ni cuenta nada de la otra. Independiente de la hora real.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Instante de una hora de pared en la zona de la unidad A (Mérida) o B (Ciudad de México).
create or replace function pg_temp.en_a(pared text) returns timestamptz
language sql as $$ select pared::timestamp at time zone 'America/Merida' $$;
create or replace function pg_temp.en_b(pared text) returns timestamptz
language sql as $$ select pared::timestamp at time zone 'America/Mexico_City' $$;
-- Egresa una estancia a un instante, solo en la prueba y sin disparadores.
create or replace function pg_temp.egresar(e uuid, tipo public.tipo_egreso, en timestamptz) returns void
language sql as $$
  update public.estancias
     set ingreso_en = least(ingreso_en, en - interval '3 days'), egreso_en = en, egreso_tipo = tipo,
         invalidada_en = case when tipo = 'registro_invalido' then en end,
         invalidada_tipo = case when tipo = 'registro_invalido'
                                then (enum_range(null::public.invalidacion_estancia))[1] end
   where id = e
$$;
-- El reporte de quien tiene la sesión, a un instante (como superusuario: la función no se concede).
create or replace function pg_temp.reporte(usuario uuid, en timestamptz) returns jsonb
language plpgsql as $$
begin
  perform pg_temp.como(usuario);
  return app.reporte_del_piso_en(en);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1), Res Uno (c1/d1), Dra. Base (c3, auth f3).
-- Unidad B (…a2/b2, Ciudad de México): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000596a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000596a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000596b1', '00000000-0000-0000-0000-0000000596a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000596b2', '00000000-0000-0000-0000-0000000596a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000596b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000596f1', false), ('00000000-0000-0000-0000-0000000596f2', false),
  ('00000000-0000-0000-0000-0000000596f3', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000596d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000596e1', '00000000-0000-0000-0000-0000000596a1',
   '00000000-0000-0000-0000-0000000596b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000596f1'),
  ('00000000-0000-0000-0000-0000000596e2', '00000000-0000-0000-0000-0000000596a2',
   '00000000-0000-0000-0000-0000000596b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000596f2'),
  ('00000000-0000-0000-0000-0000000596c3', '00000000-0000-0000-0000-0000000596a1',
   '00000000-0000-0000-0000-0000000596b1', 'medico_base', 'Dra. Base Prueba', '00000000-0000-0000-0000-0000000596f3');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000596c1', '00000000-0000-0000-0000-0000000596a1', '00000000-0000-0000-0000-0000000596b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000596c9', '00000000-0000-0000-0000-0000000596a2', '00000000-0000-0000-0000-0000000596b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000596c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9985960' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000596c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000596b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000596b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000596d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000596d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.reporte_del_piso()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.reporte_del_piso()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.reporte_del_piso_en(timestamptz)', 'EXECUTE'),
    'nadie de la app elige qué hora es';
  assert not has_function_privilege('anon', 'app.reporte_del_piso_en(timestamptz)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.reporte_del_piso_en(timestamptz)', 'EXECUTE');
end $$;

-- ── 1. Pacientes en las dos unidades ──────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000596d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000596c9');
do $$
begin
  perform pg_temp.guardar('b1', pg_temp.ingresar('Vecino Uno', '5960000091', '401'));
  perform pg_temp.guardar('b2', pg_temp.ingresar('Vecino Dos', '5960000092', '402'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000596d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000596c1');
do $$
begin
  perform pg_temp.guardar('a' || n, pg_temp.ingresar('A ' || n, '596000000' || n, '30' || n))
     from generate_series(1, 7) n;
end $$;

-- Los egresos, a horas de pared fijas. Día de guardia del corte: 5 dic (ayer = 4 dic 07:00 a
-- 5 dic 07:00, en la zona de cada unidad).
reset role;
set local session_replication_role = replica;
select pg_temp.egresar(pg_temp.k('a1'), 'alta', pg_temp.en_a('2026-12-04 07:01'));             -- ayer
select pg_temp.egresar(pg_temp.k('a2'), 'alta', pg_temp.en_a('2026-12-04 06:59'));             -- anteayer
select pg_temp.egresar(pg_temp.k('a3'), 'defuncion', pg_temp.en_a('2026-12-05 06:58'));        -- ayer
select pg_temp.egresar(pg_temp.k('a4'), 'alta_voluntaria', pg_temp.en_a('2026-12-04 23:55'));  -- ayer
select pg_temp.egresar(pg_temp.k('a5'), 'alta', pg_temp.en_a('2026-12-05 07:02'));             -- hoy
select pg_temp.egresar(pg_temp.k('a6'), 'registro_invalido', pg_temp.en_a('2026-12-04 10:00')); -- no cuenta
select pg_temp.egresar(pg_temp.k('a7'), 'traslado', pg_temp.en_a('2026-12-04 12:00'));         -- ayer
-- En B, a las 06:30 de Ciudad de México del 5 dic (= 06:30 en Mérida: es de ayer para B).
select pg_temp.egresar(pg_temp.k('b1'), 'alta', pg_temp.en_b('2026-12-05 06:30'));
select pg_temp.egresar(pg_temp.k('b2'), 'defuncion', pg_temp.en_b('2026-12-05 07:30'));        -- hoy para B
set local session_replication_role = origin;

-- ── 2. Puerta: solo el jefe o su suplente vigente ─────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000596d1');
do $$
begin
  assert pg_temp.error_de('select app.reporte_del_piso()') like '42501:%', 'el residente no lo genera';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000596d9');
do $$
begin
  assert pg_temp.error_de('select app.reporte_del_piso()') like '42501:%', 'el residente vecino tampoco';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000596f3');
do $$
begin
  assert pg_temp.error_de('select app.reporte_del_piso()') like '42501:%', 'el médico de base sin suplencia, no';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.reporte_del_piso()') like '42501:%', 'sin sesión, no';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000596f1');
do $$
declare
  r jsonb := app.reporte_del_piso();
begin
  assert r ? 'ayer' and r ? 'hoy' and r ? 'dia', r::text;
  assert r -> 'firma' = '{"nombre": "Jefe Prueba A", "suplente": false}', r::text;
  assert r ->> 'zona_horaria' = 'America/Merida', r::text;
end $$;

-- ── 3. Movimiento por día de guardia de A ─────────────────────────────────────
reset role;
do $$
declare
  r jsonb := pg_temp.reporte('00000000-0000-0000-0000-0000000596f1', pg_temp.en_a('2026-12-05 07:05'));
begin
  assert r ->> 'dia' = '2026-12-05', r::text;
  assert (r -> 'ayer' ->> 'fecha') = '2026-12-04', r::text;
  assert (r -> 'ayer' ->> 'desde')::timestamptz = pg_temp.en_a('2026-12-04 07:00'), r::text;
  assert (r -> 'ayer' ->> 'hasta')::timestamptz = pg_temp.en_a('2026-12-05 07:00'), r::text;
  -- Ayer: alta de las 07:01, voluntaria de las 23:55 (aparte de las altas desde 0602), defunción
  -- de las 06:58, traslado. No la de las 06:59 del día anterior ni el registro inválido.
  assert (r -> 'ayer' ->> 'altas')::int = 1, r::text;
  assert (r -> 'ayer' ->> 'altas_voluntarias')::int = 1, r::text;
  assert (r -> 'ayer' ->> 'defunciones')::int = 1, r::text;
  assert (r -> 'ayer' ->> 'traslados')::int = 1, r::text;
  assert (r -> 'ayer' ->> 'cambio_servicio')::int = 0, r::text;
  -- Hoy: el alta de las 07:02. Nada de B.
  assert (r -> 'hoy' ->> 'altas')::int = 1, r::text;
  assert (r -> 'hoy' ->> 'defunciones')::int = 0, 'la defunción de B no es de A';
  -- A las 06:55 del 5 dic todavía es el día de guardia del 4: «ayer» es el 3.
  r := pg_temp.reporte('00000000-0000-0000-0000-0000000596f1', pg_temp.en_a('2026-12-05 06:55'));
  assert r ->> 'dia' = '2026-12-04', r::text;
  assert (r -> 'ayer' ->> 'altas')::int = 1, 'el alta de las 06:59 del 4 es del día de guardia del 3';
  assert (r -> 'hoy' ->> 'altas')::int = 1 and (r -> 'hoy' ->> 'altas_voluntarias')::int = 1
     and (r -> 'hoy' ->> 'defunciones')::int = 1, r::text;
end $$;

-- ── 4. La unidad vecina: su zona y solo lo suyo ───────────────────────────────
do $$
declare
  r jsonb := pg_temp.reporte('00000000-0000-0000-0000-0000000596f2', pg_temp.en_b('2026-12-05 07:45'));
begin
  assert r ->> 'zona_horaria' = 'America/Mexico_City', r::text;
  assert r ->> 'dia' = '2026-12-05', r::text;
  assert (r -> 'ayer' ->> 'desde')::timestamptz = pg_temp.en_b('2026-12-04 07:00'), r::text;
  assert (r -> 'ayer' ->> 'altas')::int = 1 and (r -> 'ayer' ->> 'defunciones')::int = 0, r::text;
  assert (r -> 'ayer' ->> 'traslados')::int = 0, 'el traslado de A no es de B';
  assert (r -> 'hoy' ->> 'defunciones')::int = 1 and (r -> 'hoy' ->> 'altas')::int = 0, r::text;
  assert r -> 'firma' ->> 'nombre' = 'Jefe Prueba B', r::text;
end $$;

-- ── 5. El suplente vigente sí, y firma como suplente ──────────────────────────
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  ('00000000-0000-0000-0000-0000000596a1', '00000000-0000-0000-0000-0000000596b1',
   '00000000-0000-0000-0000-0000000596c3', app.fecha_merida(now()), app.fecha_merida(now()));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000596f3');
do $$
declare
  r jsonb := app.reporte_del_piso();
begin
  assert r -> 'firma' = '{"nombre": "Dra. Base Prueba", "suplente": true}', r::text;
  assert r ->> 'zona_horaria' = 'America/Merida', 'el suplente de A ve el piso de A';
end $$;

rollback;
