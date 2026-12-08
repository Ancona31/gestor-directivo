-- Pruebas de 0691: exportar, depurar con candados y límite del historial de censos. Privilegios
-- (nadie de la app borra, ni escribe exportaciones ni depuraciones directo); registrar una
-- exportación (solo el jefe, un día o un mes completo, con el servicio de la sesión); el medidor y
-- el límite (de fábrica 500 MB, ajustable por el jefe, solo avisa: la copia diaria se sigue
-- tomando); depurar: sin exportar, reciente, palabra y PIN malos se rechazan sin borrar (el PIN
-- malo cuenta como fallo), el suplente no depura, el correcto borra solo ese periodo de ESE
-- servicio y deja registro permanente; el disparador sigue rechazando todo delete fuera de la
-- depuración; dos unidades: la vecina no ve, no exporta y no depura nada de la otra. Las fechas de
-- las copias viejas son fijas (2024) y las recientes se calculan con el día de guardia de cada
-- servicio: nada depende de la hora real.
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
-- Una copia de un día, hecha a mano (como postgres) con un contenido mínimo.
create or replace function pg_temp.copia(p_servicio uuid, p_fecha date, p_tomado timestamptz default null)
returns void language sql as $$
  insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria, programado_para, tomado_en,
                                     servicio_nombre, pacientes, contenido)
  select s.unidad_id, s.id, p_fecha, 'America/Merida', (p_fecha + time '07:00') at time zone 'America/Merida',
         coalesce(p_tomado, (p_fecha + time '07:00') at time zone 'America/Merida'), s.nombre, 1,
         jsonb_build_object('censo', jsonb_build_object('pacientes', jsonb_build_array(
           jsonb_build_object('nombre', 'Paciente Ficticio ' || p_fecha))))
    from public.servicios s where s.id = p_servicio
$$;
create or replace function pg_temp.equipo() returns bytea language sql as $$ select decode(repeat('ab', 32), 'hex') $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe titular (e1, auth f1, PIN 4826), suplente (e3, auth f3), residente (e5, f5).
-- Unidad B (…a2/b2): jefe vecino (e2, auth f2, PIN 4826).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000691a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000691a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000691b1', '00000000-0000-0000-0000-0000000691a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000691b2', '00000000-0000-0000-0000-0000000691a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000691b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000691f' || n)::uuid, false from unnest(array[1, 2, 3, 5]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000691e1', '00000000-0000-0000-0000-0000000691a1',
   '00000000-0000-0000-0000-0000000691b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000691f1'),
  ('00000000-0000-0000-0000-0000000691e3', '00000000-0000-0000-0000-0000000691a1',
   '00000000-0000-0000-0000-0000000691b1', 'medico_base', 'Suplente Prueba A', '00000000-0000-0000-0000-0000000691f3'),
  ('00000000-0000-0000-0000-0000000691e5', '00000000-0000-0000-0000-0000000691a1',
   '00000000-0000-0000-0000-0000000691b1', 'medico_base', 'Base Prueba A', '00000000-0000-0000-0000-0000000691f5'),
  ('00000000-0000-0000-0000-0000000691e2', '00000000-0000-0000-0000-0000000691a2',
   '00000000-0000-0000-0000-0000000691b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000691f2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  ('00000000-0000-0000-0000-0000000691a1', '00000000-0000-0000-0000-0000000691b1',
   '00000000-0000-0000-0000-0000000691e3', current_date - 2, current_date + 2);
-- pgcrypto vive en «extensions» en Supabase y en «public» en el Postgres de pruebas.
set local search_path = public, extensions;
insert into privado.pines_cuenta (personal_id, unidad_id, servicio_id, hash)
select p.id, p.unidad_id, p.servicio_id, crypt('4826', gen_salt('bf', 4))
  from public.personal p where p.id in ('00000000-0000-0000-0000-0000000691e1', '00000000-0000-0000-0000-0000000691e2',
                                        '00000000-0000-0000-0000-0000000691e3');
reset search_path;

-- Copias: A tiene marzo (3 días) y abril (2 días) de 2024, y dos recientes (ayer y hace 40 días
-- en su día de guardia); B tiene marzo de 2024 (2 días).
do $$
declare
  v_hoy date := app.dia_de_guardia_de('00000000-0000-0000-0000-0000000691b1', now());
begin
  perform pg_temp.copia('00000000-0000-0000-0000-0000000691b1', d::date)
     from generate_series(date '2024-03-01', date '2024-03-03', interval '1 day') d;
  perform pg_temp.copia('00000000-0000-0000-0000-0000000691b1', d::date)
     from generate_series(date '2024-04-10', date '2024-04-11', interval '1 day') d;
  perform pg_temp.copia('00000000-0000-0000-0000-0000000691b1', v_hoy - 1, now() - interval '1 day');
  perform pg_temp.copia('00000000-0000-0000-0000-0000000691b1', v_hoy - 40, now() - interval '40 days');
  perform pg_temp.copia('00000000-0000-0000-0000-0000000691b2', d::date)
     from generate_series(date '2024-03-01', date '2024-03-02', interval '1 day') d;
end $$;
create temp table hoy as select app.dia_de_guardia_de('00000000-0000-0000-0000-0000000691b1', now()) as d;
grant select on hoy to public;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_registrar_exportacion_censos(date, date, timestamptz)', 'app.fn_configurar_limite_censos(integer)',
                           'app.almacenamiento_censos()', 'app.meses_de_censos()',
                           'app.depuracion_censos_posible(integer, integer)',
                           'app.fn_depurar_censos(integer, integer, text, text, bytea, text)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f || ': el jefe la llama con su sesión';
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.pin_cuenta_comprobar(public.personal, bytea, text, text)',
                           'app.periodo_de_depuracion(uuid, integer, integer)', 'app.cobertura_censos(uuid, date, date)',
                           'app.limite_censos_mb(uuid)', 'app.bytes_de_censo(public.censos_diarios)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f || ': interna';
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  assert not has_table_privilege('authenticated', 'public.censos_diarios', 'INSERT, UPDATE, DELETE, TRUNCATE'),
    'sin delete desde la app';
  assert not has_table_privilege('service_role', 'public.censos_diarios', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert has_table_privilege('authenticated', 'public.exportaciones_censos', 'SELECT');
  assert has_table_privilege('authenticated', 'public.depuraciones_censos', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.exportaciones_censos', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('authenticated', 'public.depuraciones_censos', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('service_role', 'public.depuraciones_censos', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('authenticated', 'privado.depuracion_en_curso', 'SELECT, INSERT, UPDATE, DELETE');
  assert not has_table_privilege('service_role', 'privado.depuracion_en_curso', 'SELECT, INSERT, UPDATE, DELETE');
  -- Inmutables, también para el dueño fuera de la depuración.
  assert pg_temp.error_de($q$delete from public.censos_diarios where servicio_id = '00000000-0000-0000-0000-0000000691b1'$q$)
    like 'P0001: Un censo del historial no se borra%';
  assert pg_temp.error_de($q$update public.censos_diarios set pacientes = 9$q$)
    like 'P0001: Un censo del historial no se modifica%';
end $$;

-- ── 1. Medidor y límite ────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000691f1');
do $$
declare
  a jsonb := app.almacenamiento_censos();
  v_hoy date := (select d from hoy);
begin
  assert (a ->> 'copias')::integer = 7, 'A tiene 7 copias: ' || a::text;
  assert (a ->> 'limite_mb')::integer = 500, 'de fábrica 500 MB';
  assert (a ->> 'titular')::boolean and (a ->> 'tiene_pin')::boolean, 'titular con PIN';
  assert (a ->> 'corte')::date = ((select d from hoy) - interval '12 months')::date, 'corte: hoy − 12 meses';
  assert (a ->> 'usado_bytes')::bigint > 7 * 160, 'lo usado cuenta el contenido';
  assert (a ->> 'desde')::date = date '2024-03-01' and (a ->> 'hasta')::date = v_hoy - 1, 'desde y hasta';
  assert app.fn_configurar_limite_censos(1000) = 1000, 'el jefe lo sube';
  assert (app.almacenamiento_censos() ->> 'limite_mb')::integer = 1000;
  assert pg_temp.error_de($q$select app.fn_configurar_limite_censos(10)$q$) like '22023:%', 'fuera de rango';
  assert jsonb_array_length(app.meses_de_censos()) >= 3, 'marzo, abril y lo reciente';
  assert (select (m ->> 'copias')::integer from jsonb_array_elements(app.meses_de_censos()) m
           where (m ->> 'anio')::integer = 2024 and (m ->> 'mes')::integer = 3) = 3, 'marzo de A: 3';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000691f2');
do $$
begin
  assert (app.almacenamiento_censos() ->> 'copias')::integer = 2, 'B solo ve sus 2';
  assert (app.almacenamiento_censos() ->> 'limite_mb')::integer = 500, 'el límite de A no cambió el de B';
  assert (select count(*) from public.censos_diarios) = 2, 'B no ve las copias de A';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000691f5');
do $$
begin
  assert app.almacenamiento_censos() is null, 'un médico de base no ve el medidor';
  assert app.meses_de_censos() = '[]'::jsonb;
  assert pg_temp.error_de($q$select app.fn_configurar_limite_censos(800)$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.fn_registrar_exportacion_censos('2024-03-01', '2024-03-31', now())$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.fn_depurar_censos(2024, 3, '4826', 'DEPURAR', pg_temp.equipo(), null)$q$) like '42501:%';
end $$;
-- La copia diaria no depende del límite: con un límite mínimo y A muy por encima, se sigue tomando.
reset role;
update public.configuracion_servicio
   set banderas = jsonb_build_object('historial_censos', jsonb_build_object('limite_mb', 50))
 where servicio_id = '00000000-0000-0000-0000-0000000691b2';
do $$
begin
  assert app.tomar_censo_diario_servicio('00000000-0000-0000-0000-0000000691b2'), 'la copia de hoy se toma';
end $$;

-- ── 2. Exportar ────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000691f1');
do $$
declare
  e jsonb;
begin
  assert pg_temp.error_de($q$select app.fn_registrar_exportacion_censos('2024-03-01', '2024-03-15', now())$q$)
    like '22023: Se exporta un día o un mes completo%';
  assert pg_temp.error_de($q$select app.fn_registrar_exportacion_censos('2024-05-01', '2024-05-31', now())$q$)
    like 'P0002:%', 'sin copias no se registra';
  e := app.fn_registrar_exportacion_censos('2024-03-01', '2024-03-31', now());
  assert (e ->> 'copias')::integer = 3, 'cuenta las copias de A, no las de B: ' || e::text;
  -- Un día suelto también cuenta como exportado.
  e := app.fn_registrar_exportacion_censos('2024-04-10', '2024-04-10', now());
  assert (e ->> 'copias')::integer = 1;
  -- Un ZIP de abril armado antes de que existiera la copia del 11: no la cubre.
  e := app.fn_registrar_exportacion_censos('2024-04-01', '2024-04-30', timestamptz '2024-04-10 13:30+00');
  assert (e ->> 'copias')::integer = 1, 'solo la copia que ya existía: ' || e::text;
  assert pg_temp.error_de($q$select app.fn_registrar_exportacion_censos('2024-04-01', '2024-04-30', now() + interval '1 hour')$q$)
    like '22023:%', 'no cubre el futuro';
  assert (select count(*) from public.exportaciones_censos) = 3;
  assert (select tipo from public.exportaciones_censos where desde = '2024-04-10') = 'dia';
  assert pg_temp.error_de($q$insert into public.exportaciones_censos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, copias, cubre_hasta)
     values ('00000000-0000-0000-0000-0000000691a1', '00000000-0000-0000-0000-0000000691b1',
             '00000000-0000-0000-0000-0000000691e1', 'mes', '2024-04-01', '2024-04-30', 2, now())$q$) like '42501:%',
    'nadie registra una exportación directo';
  assert pg_temp.error_de($q$delete from public.exportaciones_censos$q$) like '42501:%';
  assert (select (m ->> 'exportadas')::integer from jsonb_array_elements(app.meses_de_censos()) m
           where (m ->> 'anio')::integer = 2024 and (m ->> 'mes')::integer = 4) = 1, 'abril: 1 de 2 exportada';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000691f2');
do $$
begin
  assert (select count(*) from public.exportaciones_censos) = 0, 'B no ve las exportaciones de A';
  assert (select (m ->> 'exportadas')::integer from jsonb_array_elements(app.meses_de_censos()) m
           where (m ->> 'anio')::integer = 2024 and (m ->> 'mes')::integer = 3) = 0,
    'la exportación de marzo de A no cubre el marzo de B';
end $$;

-- ── 3. Depurar: los candados ───────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000691f1');
do $$
declare
  v_hoy date := (select d from hoy);
  r jsonb;
begin
  -- Abril: falta exportar un día.
  r := app.depuracion_censos_posible(2024, 4);
  assert r ->> 'motivo' = 'sin_exportar' and (r ->> 'copias')::integer = 2 and (r ->> 'exportadas')::integer = 1, r::text;
  r := app.fn_depurar_censos(2024, 4, '4826', 'DEPURAR', pg_temp.equipo(), 'Prueba');
  assert r ->> 'motivo' = 'sin_exportar', r::text;
  -- El mes de ayer: reciente (aunque se exportara).
  perform app.fn_registrar_exportacion_censos(v_hoy - 1, v_hoy - 1, now());
  r := app.fn_depurar_censos(extract(year from v_hoy - 1)::integer, extract(month from v_hoy - 1)::integer,
                             '4826', 'DEPURAR', pg_temp.equipo(), 'Prueba');
  assert r ->> 'motivo' = 'reciente', r::text;
  -- El año en curso y el anterior completo tocan los últimos 12 meses.
  assert app.fn_depurar_censos(extract(year from v_hoy)::integer, null, '4826', 'DEPURAR', pg_temp.equipo(), null) ->> 'motivo'
         = 'reciente';
  -- Un mes sin copias.
  assert app.fn_depurar_censos(2023, 7, '4826', 'DEPURAR', pg_temp.equipo(), null) ->> 'motivo' = 'vacio';
  -- La palabra.
  assert app.fn_depurar_censos(2024, 3, '4826', 'depura', pg_temp.equipo(), null) ->> 'motivo' = 'palabra';
  -- Mes fuera de rango.
  assert pg_temp.error_de($q$select app.fn_depurar_censos(2024, 13, '4826', 'DEPURAR', pg_temp.equipo(), null)$q$)
    like '22023:%';
  -- Marzo listo para depurar, con PIN malo: no borra y cuenta el fallo.
  r := app.depuracion_censos_posible(2024, 3);
  assert r ->> 'motivo' is null and (r ->> 'copias')::integer = 3 and (r ->> 'tiene_pin')::boolean, r::text;
  r := app.fn_depurar_censos(2024, 3, '1111', 'DEPURAR', pg_temp.equipo(), 'Prueba');
  assert r ->> 'motivo' = 'pin_incorrecto' and (r ->> 'restantes')::integer = 4, r::text;
  assert (select count(*) from public.censos_diarios where fecha between '2024-03-01' and '2024-03-31') = 3,
    'el PIN malo no borró nada';
  assert (select count(*) from public.depuraciones_censos) = 0;
  -- Directo, nada.
  assert pg_temp.error_de($q$delete from public.censos_diarios where fecha = '2024-03-01'$q$) like '42501:%';
  assert pg_temp.error_de($q$insert into privado.depuracion_en_curso values (txid_current(),
     '00000000-0000-0000-0000-0000000691b1', '00000000-0000-0000-0000-0000000691a1', '2024-01-01', '2024-12-31')$q$)
    like '42501:%', 'el contexto de la depuración no se falsifica';
end $$;
reset role;
do $$
begin
  assert (select count(*) from privado.pin_cuenta_fallos where personal_id = '00000000-0000-0000-0000-0000000691e1') = 1,
    'el PIN malo quedó en los intentos del jefe';
end $$;

-- El suplente (jefatura vigente) consulta y exporta, pero no depura.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000691f3');
do $$
begin
  assert (app.almacenamiento_censos() ->> 'copias')::integer = 7, 'el suplente ve el medidor';
  assert not (app.almacenamiento_censos() ->> 'titular')::boolean, 'el suplente no es el titular';
  assert app.depuracion_censos_posible(2024, 3) ->> 'motivo' = 'suplente';
  assert app.fn_depurar_censos(2024, 3, '4826', 'DEPURAR', pg_temp.equipo(), null) ->> 'motivo' = 'suplente';
end $$;

-- B intenta su marzo (sin exportar) y no toca el de A.
select pg_temp.como('00000000-0000-0000-0000-0000000691f2');
do $$
begin
  assert app.fn_depurar_censos(2024, 3, '4826', 'DEPURAR', pg_temp.equipo(), null) ->> 'motivo' = 'sin_exportar';
end $$;

-- ── 4. Depurar: el correcto ────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000691f1');
do $$
declare
  r jsonb;
begin
  r := app.fn_depurar_censos(2024, 3, '4826', ' depurar ', pg_temp.equipo(), 'Prueba');
  assert (r ->> 'ok')::boolean and (r ->> 'copias')::integer = 3, r::text;
  assert (select count(*) from public.censos_diarios where fecha between '2024-03-01' and '2024-03-31') = 0,
    'marzo de A se fue';
  assert (select count(*) from public.censos_diarios) = 4, 'abril y lo reciente siguen';
  assert (select count(*) from public.depuraciones_censos) = 1;
  assert (select persona_nombre || ' ' || tipo || ' ' || desde || ' ' || hasta || ' ' || copias
            from public.depuraciones_censos) = 'Jefe Prueba A mes 2024-03-01 2024-03-31 3', 'registro de la depuración';
  assert (app.almacenamiento_censos() ->> 'copias')::integer = 4, 'el medidor baja';
  -- Ya no hay nada que depurar en marzo.
  assert app.fn_depurar_censos(2024, 3, '4826', 'DEPURAR', pg_temp.equipo(), null) ->> 'motivo' = 'vacio';
  assert pg_temp.error_de($q$delete from public.depuraciones_censos$q$) like '42501:%';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.censos_diarios where servicio_id = '00000000-0000-0000-0000-0000000691b2'
            and fecha between '2024-03-01' and '2024-03-31') = 2, 'el marzo de B sigue intacto';
  assert not exists (select from privado.depuracion_en_curso), 'el contexto no queda vivo';
  -- Fuera de la depuración el disparador vuelve a rechazar, también en la misma transacción.
  assert pg_temp.error_de($q$delete from public.censos_diarios where fecha = '2024-04-10'$q$)
    like 'P0001: Un censo del historial no se borra%';
  assert pg_temp.error_de($q$update public.depuraciones_censos set copias = 1$q$) like 'P0001:%', 'registro permanente';
  assert pg_temp.error_de($q$delete from public.depuraciones_censos$q$) like 'P0001:%';
  assert pg_temp.error_de($q$delete from public.exportaciones_censos$q$) like 'P0001:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000691f2');
set local role authenticated;
do $$
begin
  assert (select count(*) from public.depuraciones_censos) = 0, 'B no ve las depuraciones de A';
end $$;

-- ── 5. PIN: cinco fallos en el equipo lo bloquean ───────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000691f1');
do $$
declare
  r jsonb;
begin
  perform app.fn_registrar_exportacion_censos('2024-04-01', '2024-04-30', now());
  -- El PIN correcto de la depuración puso el contador del equipo en cero: cuatro fallos y el quinto bloquea.
  for i in 1..4 loop
    r := app.fn_depurar_censos(2024, 4, '0000', 'DEPURAR', pg_temp.equipo(), null);
    assert r ->> 'motivo' = 'pin_incorrecto', r::text;
  end loop;
  r := app.fn_depurar_censos(2024, 4, '0000', 'DEPURAR', pg_temp.equipo(), null);
  assert r ->> 'motivo' = 'pin_bloqueado' and r ->> 'bloqueado_hasta' is not null, r::text;
  r := app.fn_depurar_censos(2024, 4, '4826', 'DEPURAR', pg_temp.equipo(), null);
  assert r ->> 'motivo' = 'pin_bloqueado', 'bloqueado, ni con el bueno: ' || r::text;
  assert (select count(*) from public.censos_diarios where fecha between '2024-04-01' and '2024-04-30') = 2;
end $$;

-- ── 6. Sin sesión, nada ────────────────────────────────────────────────────────
select pg_temp.como(null);
do $$
begin
  assert app.almacenamiento_censos() is null;
  assert (select count(*) from public.exportaciones_censos) = 0;
  assert pg_temp.error_de($q$select app.fn_depurar_censos(2024, 4, '4826', 'DEPURAR', pg_temp.equipo(), null)$q$) like '42501:%';
end $$;
reset role;
set local role anon;
do $$
begin
  assert pg_temp.error_de($q$select app.almacenamiento_censos()$q$) like '42501:%';
  assert pg_temp.error_de($q$select count(*) from public.depuraciones_censos$q$) like '42501:%';
end $$;

rollback;
