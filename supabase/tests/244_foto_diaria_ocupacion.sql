-- Pruebas de 0244: foto diaria de ocupación (indicadores, hallazgo 3; especificación §4).
--  · La tarea va servicio por servicio: el error de uno no detiene a los demás; idempotente; una
--    fila por servicio y día; rehace el día en curso; cierra el que quedó «en curso».
--  · La foto de hoy coincide con la ocupación en vivo (la misma función, 0243).
--  · Días pasados: a cargo a las 24:00 sale de la historia; lo que usa el dato de hoy va marcado.
--  · Días-paciente = a cargo a las 24:00 + egresos del mismo día.
--  · El día es el de la zona de cada unidad (A de fábrica, B en America/Tijuana).
--  · RLS forzada: solo el jefe de su servicio lee; nadie escribe ni borra desde la app; una foto
--    cerrada no cambia. Reconstrucción: solo el jefe, solo su servicio, solo días terminados.
-- Sin horas futuras ni dependencia de la hora del día (corre igual a las 00:10 y a las 23:50).
begin;
\ir lib/computadora_del_piso.sql
-- Una unidad de esta prueba tiene la zona rota, fuera de las de México (1352).
drop trigger if exists zona_de_mexico on public.unidades;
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, ingreso timestamptz) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => ingreso,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
-- Inicio del día local de hoy en la zona de una unidad.
create or replace function pg_temp.hoy_inicio(zona text) returns timestamptz
language sql as $$ select ((now() at time zone zona)::date)::timestamp at time zone zona $$;
create or replace function pg_temp.foto(servicio uuid, dia date) returns public.fotos_ocupacion
language sql as $$ select * from public.fotos_ocupacion where servicio_id = servicio and fecha = dia $$;

insert into public.unidades (id, nombre) values ('00000000-0000-0000-0000-0000000244a1', 'Hospital de prueba A');
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000244a2', 'Hospital de prueba B', 'America/Tijuana'),
  -- Una unidad con la zona rota: su foto falla y no debe detener a las demás.
  ('00000000-0000-0000-0000-0000000244a3', 'Hospital de prueba C', 'Zona/Inexistente');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000244b1', '00000000-0000-0000-0000-0000000244a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000244b2', '00000000-0000-0000-0000-0000000244a2', 'Ortopedia B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000244b3', '00000000-0000-0000-0000-0000000244a3', 'Ortopedia C', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000244b1', '00000000-0000-0000-0000-0000000244a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000244b2', '00000000-0000-0000-0000-0000000244a2', 4, '{}'),
  ('00000000-0000-0000-0000-0000000244b3', '00000000-0000-0000-0000-0000000244a3', 4, '{}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000244f1', false), ('00000000-0000-0000-0000-0000000244f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000244d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000244e1', '00000000-0000-0000-0000-0000000244a1',
   '00000000-0000-0000-0000-0000000244b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000244f1'),
  ('00000000-0000-0000-0000-0000000244e2', '00000000-0000-0000-0000-0000000244a2',
   '00000000-0000-0000-0000-0000000244b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000244f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000244c1', '00000000-0000-0000-0000-0000000244a1', '00000000-0000-0000-0000-0000000244b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000244c2', '00000000-0000-0000-0000-0000000244a2', '00000000-0000-0000-0000-0000000244b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000244c1', '00000000-0000-0000-0000-0000000244a1', '00000000-0000-0000-0000-0000000244b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000244c2', '00000000-0000-0000-0000-0000000244a2', '00000000-0000-0000-0000-0000000244b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000244b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000244b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000244d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000244d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.fotos_ocupacion'::regclass);
  assert has_table_privilege('authenticated', 'public.fotos_ocupacion', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.fotos_ocupacion', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('service_role', 'public.fotos_ocupacion', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', 'public.fotos_ocupacion', 'SELECT');
  assert not has_function_privilege('authenticated', 'app.tomar_fotos_ocupacion()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.guardar_foto_ocupacion(uuid, date, boolean)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_reconstruir_fotos_ocupacion(date, date)', 'EXECUTE');
end $$;

-- ── Pacientes (A con la zona de fábrica; B en Tijuana) ──────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000244d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000244c1');
do $$
declare z text := app.zona_horaria_de_fabrica(); ini timestamptz := pg_temp.hoy_inicio(app.zona_horaria_de_fabrica());
begin
  -- Desde hace 3 días (a mediodía local), sigue internado.
  perform pg_temp.guardar('largo', pg_temp.ingresar('Largo', '2440000001', '101', ini - interval '60 hours'));
  -- Ingresó anteayer y egresó ayer (a mediodía local).
  perform pg_temp.guardar('ayer', pg_temp.ingresar('Ayer', '2440000002', '102', ini - interval '36 hours'));
  perform app.fn_egresar_censo(pg_temp.k('ayer'), 'defuncion', p_egreso_en => ini - interval '12 hours');
  -- Hoy: ingresa y egresa el mismo día (entre la medianoche local y ahora).
  perform pg_temp.guardar('hoy', pg_temp.ingresar('Hoy', '2440000003', '103', ini + least(interval '1 minute', (now() - ini) / 2)));
  perform app.fn_egresar_censo(pg_temp.k('hoy'), 'alta', 'propios_medios');
  -- Esperando cama desde hace 2 días.
  perform pg_temp.guardar('espera', pg_temp.ingresar('Espera', '2440000004', null, ini - interval '40 hours'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000244d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000244c2');
do $$
begin
  perform pg_temp.guardar('b', pg_temp.ingresar('Be', '2440000099', '101', pg_temp.hoy_inicio('America/Tijuana') - interval '30 hours'));
end $$;
reset role;
select pg_temp.como(null);

-- ── 1. La tarea: servicio por servicio, con la vecina rota; cierra el día «en curso» ──
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000244b1';
  b constant uuid := '00000000-0000-0000-0000-0000000244b2';
  za text := app.zona_horaria_de_fabrica();
  hoy_a date := (now() at time zone app.zona_horaria_de_fabrica())::date;
  hoy_b date := (now() at time zone 'America/Tijuana')::date;
  f public.fotos_ocupacion;
  o record;
  n integer;
  corte timestamptz;
begin
  -- Ayer quedó «en curso» (la tarea corrió por última vez antes de la medianoche).
  insert into public.fotos_ocupacion (unidad_id, servicio_id, fecha, zona_horaria, medida_en, en_curso, origen,
    pacientes, carga_real, camas_propias_ocupadas, en_cama_propia, fuera_cama_guardada, fuera_de_catalogo, prestadas,
    a_cargo_de_otro, a_cargo_de_otro_conserva_cama, esperando_cama, fuera_cama_liberada, ingresos, egresos,
    egresos_alta, egresos_defuncion, egresos_traslado, egresos_alta_voluntaria, egresos_mismo_dia,
    egresos_mismo_dia_cama_propia, dias_paciente)
  values ('00000000-0000-0000-0000-0000000244a1', a, hoy_a - 1, za, pg_temp.hoy_inicio(za) - interval '1 hour', true, 'foto',
          9, 9, 9, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9);

  n := app.tomar_fotos_ocupacion();
  -- A: de hace 3 días a hoy (4 filas); B: de anteayer (su zona) a hoy; C: nada (su error se avisó).
  assert (select count(*) from public.fotos_ocupacion where servicio_id = a) = 4;
  assert (select min(fecha) from public.fotos_ocupacion where servicio_id = a) = hoy_a - 3;
  assert (select count(*) from public.fotos_ocupacion where servicio_id = b) = hoy_b - (select min(fecha) from public.fotos_ocupacion where servicio_id = b) + 1;
  assert not exists (select from public.fotos_ocupacion where servicio_id = '00000000-0000-0000-0000-0000000244b3');
  assert n = (select count(*) from public.fotos_ocupacion), n::text;

  -- Hoy, en curso: lo mismo que la ocupación en vivo (la misma función que el tablero).
  f := pg_temp.foto(a, hoy_a);
  select * into o from app.ocupacion_servicio(a);
  assert f.en_curso and f.origen = 'foto' and f.aproximado = '{}' and f.medida_en = now(), f::text;
  assert (f.pacientes, f.carga_real, f.camas_propias_ocupadas, f.esperando_cama, f.camas_censables)
       = (o.pacientes, o.carga_real, o.camas_propias_ocupadas, o.en_espera_cama, o.camas_censables), f::text;
  assert (f.pacientes, f.carga_real, f.en_cama_propia, f.esperando_cama) = (2, 2, 1, 1), f::text;
  -- El de hoy ingresó y egresó hoy: un día-paciente más.
  assert (f.ingresos, f.egresos, f.egresos_alta, f.egresos_mismo_dia, f.egresos_mismo_dia_cama_propia, f.dias_paciente)
       = (1, 1, 1, 1, 1, 3), f::text;

  -- Ayer: se cerró (ya no en curso) con el estado de las 24:00: largo y espera (ayer egresó a mediodía).
  f := pg_temp.foto(a, hoy_a - 1);
  corte := pg_temp.hoy_inicio(za);
  assert not f.en_curso and f.medida_en = corte, f::text;
  assert f.origen = case when now() - corte > interval '2 hours' then 'reconstruida' else 'foto' end, f::text;
  assert (f.pacientes, f.carga_real, f.esperando_cama, f.egresos, f.egresos_defuncion, f.ingresos, f.dias_paciente)
       = (2, 2, 1, 1, 1, 0, 2), f::text;
  -- Anteayer: largo, ayer y espera a las 24:00; ingresaron ayer y espera.
  f := pg_temp.foto(a, hoy_a - 2);
  assert (f.pacientes, f.ingresos, f.egresos) = (3, 2, 0), f::text;
  assert f.origen = 'reconstruida' and 'en_cama_propia' = any (f.aproximado), f::text;
  -- Hace 3 días: solo largo.
  assert (pg_temp.foto(a, hoy_a - 3)).pacientes = 1;
  -- B en su zona.
  f := pg_temp.foto(b, hoy_b);
  assert f.zona_horaria = 'America/Tijuana' and f.pacientes = 1 and f.en_curso, f::text;

  -- Idempotente: solo se rehace el día en curso; lo cerrado no cambia.
  perform pg_temp.foto(a, hoy_a - 2);
  n := app.tomar_fotos_ocupacion();
  assert n = 2, 'solo los dos días en curso: ' || n;
  assert (select count(*) from public.fotos_ocupacion where servicio_id in (a, b))
       = 4 + (hoy_b - (select min(fecha) from public.fotos_ocupacion where servicio_id = b) + 1);
end $$;

-- ── 2. Sin borrar; lo cerrado no cambia ─────────────────────────────────────────
do $$
declare a constant uuid := '00000000-0000-0000-0000-0000000244b1';
        hoy_a date := (now() at time zone app.zona_horaria_de_fabrica())::date;
begin
  assert pg_temp.error_de(format($q$delete from public.fotos_ocupacion where servicio_id = %L$q$, a)) like 'P0001:%no se borra%';
  assert pg_temp.error_de(format($q$update public.fotos_ocupacion set fecha = fecha - 10 where servicio_id = %L and fecha = %L$q$,
                                 a, hoy_a)) like 'P0001:%';
  if (pg_temp.foto(a, hoy_a - 1)).origen = 'foto' then
    assert pg_temp.error_de(format($q$update public.fotos_ocupacion set pacientes = 0 where servicio_id = %L and fecha = %L$q$,
                                   a, hoy_a - 1)) like 'P0001:%cerrado%';
  end if;
  assert pg_temp.error_de(format($q$select app.guardar_foto_ocupacion(%L, %L, false)$q$, a, hoy_a + 1)) like '22023:%';
end $$;

-- ── 3. Lectura: solo el jefe, solo su servicio; reconstrucción ──────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000244d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000244c1');
do $$
begin
  assert not exists (select from public.fotos_ocupacion), 'el residente no lee indicadores';
  assert pg_temp.error_de('select app.fn_reconstruir_fotos_ocupacion(current_date - 5, current_date - 2)') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000244f1');
do $$
declare hoy_a date := (now() at time zone app.zona_horaria_de_fabrica())::date; n integer;
begin
  assert (select count(*) from public.fotos_ocupacion) = 4;
  assert not exists (select from public.fotos_ocupacion where servicio_id <> '00000000-0000-0000-0000-0000000244b1');
  assert pg_temp.error_de(format($q$insert into public.fotos_ocupacion (servicio_id) values (%L)$q$,
                                 '00000000-0000-0000-0000-0000000244b1')) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_reconstruir_fotos_ocupacion(%L, %L)', hoy_a - 2, hoy_a)) like '22023:%terminados%';
  -- Reconstruye 10 días: los que faltaban se agregan; los reconstruidos se rehacen; las fotos cerradas no.
  n := app.fn_reconstruir_fotos_ocupacion(hoy_a - 10, hoy_a - 1);
  assert (select count(*) from public.fotos_ocupacion) = 11, (select count(*) from public.fotos_ocupacion)::text;
  assert (select count(*) from public.fotos_ocupacion where fecha < hoy_a - 3 and pacientes = 0 and origen = 'reconstruida') = 7;
  assert n between 9 and 10, n::text;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000244f2');
do $$
declare hoy_b date := (now() at time zone 'America/Tijuana')::date;
begin
  assert not exists (select from public.fotos_ocupacion where servicio_id = '00000000-0000-0000-0000-0000000244b1');
  perform app.fn_reconstruir_fotos_ocupacion(hoy_b - 5, hoy_b - 1);
  assert (select count(*) from public.fotos_ocupacion where fecha between hoy_b - 5 and hoy_b - 1) = 5;
end $$;
reset role;
do $$
begin
  -- La reconstrucción de B no tocó a A.
  assert (select count(*) from public.fotos_ocupacion where servicio_id = '00000000-0000-0000-0000-0000000244b1') = 11;
end $$;
rollback;
