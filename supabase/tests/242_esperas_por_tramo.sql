-- Pruebas de 0242: esperas de cama coherentes para el indicador.
--  · Egreso con hora declarada anterior: la espera termina en el egreso, no en la captura
--    (indicadores hallazgo 4; cierre de Piso hallazgo 4: 5 h esperando, egreso de hace 3 h).
--  · Deshacer el egreso pasados 10 min continúa la MISMA espera con su inicio (cierre de Piso 5).
--  · Salir de la unidad y volver: cada tramo es su fila, el de fuera no cuenta; lo que se ve sigue
--    contando desde el inicio (indicadores 5). Deshacer la salida la reabre; deshacer el regreso
--    deja su tramo en cero.
--  · Origen de cada espera (indicadores 6) y la «llegada a urgencias» solo de la del ingreso: corregir
--    otra espera no mueve el reloj de cadera (cierre de Piso 6).
--  · Base del hallazgo 1: espera ya cerrada «llegada → ingreso, cama» y llegada_urgencias la lee.
--  · Tiempo fuera consultable en tramos viejos (reabiertos antes de 0242).
-- Dos unidades: la vecina no ve ni toca nada.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null,
                                            hace interval default interval '2 hours') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.fila(estancia uuid) returns jsonb
language sql as $$ select app.censo_fila(e) from public.estancias e where e.id = estancia $$;
create or replace function pg_temp.abierta(estancia uuid) returns public.esperas_de_cama
language sql as $$ select * from public.esperas_de_cama where estancia_id = estancia and hasta is null $$;
create or replace function pg_temp.tramos(estancia uuid) returns setof public.esperas_de_cama
language sql as $$ select * from public.esperas_de_cama where estancia_id = estancia order by secuencia $$;
create or replace function pg_temp.ultima(estancia uuid) returns public.esperas_de_cama
language sql as $$ select * from public.esperas_de_cama where estancia_id = estancia order by secuencia desc limit 1 $$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000242a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000242a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000242b1', '00000000-0000-0000-0000-0000000242a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000242b2', '00000000-0000-0000-0000-0000000242a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000242b1', '00000000-0000-0000-0000-0000000242a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000242b2', '00000000-0000-0000-0000-0000000242a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000242a1', '00000000-0000-0000-0000-0000000242b1', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000242a2', '00000000-0000-0000-0000-0000000242b2', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000242d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000242c1', '00000000-0000-0000-0000-0000000242a1', '00000000-0000-0000-0000-0000000242b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000242c2', '00000000-0000-0000-0000-0000000242a2', '00000000-0000-0000-0000-0000000242b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000242c1', '00000000-0000-0000-0000-0000000242a1', '00000000-0000-0000-0000-0000000242b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000242c2', '00000000-0000-0000-0000-0000000242a2', '00000000-0000-0000-0000-0000000242b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000242b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000242b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000242d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000242d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Columnas y privilegios ──────────────────────────────────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.sincronizar_espera_cama(uuid, timestamptz, timestamptz, text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.registrar_llegada_urgencias(uuid, timestamptz, boolean)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.espera_duracion(public.esperas_de_cama)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.esperas_de_cama', 'INSERT, UPDATE, DELETE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000242d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000242c1');

-- ── 1. Egreso con hora real (cierre de Piso 4): 5 h esperando, egreso de hace 3 h ──
do $$
declare a public.esperas_de_cama;
begin
  perform pg_temp.guardar('eg', pg_temp.ingresar('Egreso', '2420000001', null, interval '5 hours'));
  a := pg_temp.abierta(pg_temp.k('eg'));
  assert a.origen = 'ingreso' and a.desde = now() - interval '5 hours', a::text;
  perform app.fn_egresar_censo(pg_temp.k('eg'), 'alta', 'propios_medios', p_egreso_en => now() - interval '3 hours');
  a := pg_temp.ultima(pg_temp.k('eg'));
  -- Antes: 305 min (hasta la captura). Ahora: 120 min, hasta el egreso declarado.
  assert a.cierre = 'egreso' and a.hasta = now() - interval '3 hours', a::text;
  assert a.cierre_registrado_en = now(), a::text;
  assert app.espera_duracion(a) = interval '2 hours', app.espera_duracion(a)::text;
end $$;

-- ── 2. Deshacer el egreso pasados 10 min: la misma espera, con su inicio (cierre de Piso 5) ──
reset role;
alter table public.esperas_de_cama disable trigger fijo;
update public.esperas_de_cama set cierre_registrado_en = now() - interval '11 minutes'
 where estancia_id = pg_temp.k('eg');
alter table public.esperas_de_cama enable trigger fijo;
set local role authenticated;
do $$
declare a public.esperas_de_cama; f jsonb;
begin
  perform app.fn_deshacer_egreso(pg_temp.k('eg'));
  a := pg_temp.abierta(pg_temp.k('eg'));
  assert a.origen = 'ingreso' and a.desde = now() - interval '5 hours' and a.cierre_registrado_en is null, a::text;
  assert (select count(*) from pg_temp.tramos(pg_temp.k('eg'))) = 1;
  -- Sigue en el aviso con sus 5 h.
  f := pg_temp.fila(pg_temp.k('eg'));
  assert (f -> 'espera_cama' ->> 'desde')::timestamptz = now() - interval '5 hours', f::text;
end $$;

-- ── 3. Sale de la unidad y vuelve: tramos separados; se ve desde el inicio ─────
do $$
declare t public.esperas_de_cama[]; a public.esperas_de_cama; f jsonb; s uuid;
begin
  perform pg_temp.guardar('fu', pg_temp.ingresar('Fuera', '2420000002', null, interval '6 hours'));
  perform app.fn_espera_cama(pg_temp.k('fu'), 'Pasillo 1');
  -- Salió hace 4 h (capturado ahora) y regresó hace 1 h, sin cama.
  perform app.fn_sale_de_unidad(pg_temp.k('fu'), 'HGZ de prueba', 'estudio', null, now() - interval '4 hours', null, null);
  a := pg_temp.ultima(pg_temp.k('fu'));
  assert a.cierre = 'fuera' and a.hasta = now() - interval '4 hours', 'el fin es la hora de la salida: ' || a::text;
  perform app.fn_regreso_a_unidad(pg_temp.k('fu'), now() - interval '1 hour');
  t := array(select x from pg_temp.tramos(pg_temp.k('fu')) x);
  assert cardinality(t) = 2, t::text;
  assert t[1].origen = 'ingreso' and t[1].cierre = 'fuera' and t[1].hasta = now() - interval '4 hours';
  assert t[2].origen = 'regreso_fuera' and t[2].continua_de = t[1].id and t[2].hasta is null
         and t[2].desde = now() - interval '1 hour' and t[2].detalle = 'Pasillo 1', t[2]::text;
  -- Lo que se ve no cambia: «URG · Pasillo 1» desde la llegada, hace 6 h.
  f := pg_temp.fila(pg_temp.k('fu'));
  assert (f -> 'espera_cama' ->> 'desde')::timestamptz = now() - interval '6 hours', f::text;
  assert f -> 'espera_cama' ->> 'detalle' = 'Pasillo 1';
  assert (f ->> 'llegada_urgencias')::timestamptz = now() - interval '6 hours';
  -- Lo que esperó de verdad: 2 h + 1 h (las 3 h fuera no cuentan).
  assert app.espera_duracion(t[1]) + app.espera_duracion(t[2]) = interval '3 hours';
  assert app.espera_tiempo_fuera(t[1]) = interval '0' and app.espera_tiempo_fuera(t[2]) = interval '0';
  -- Anotar la hora de llegada corrige el inicio de la cadena (como antes, la única fila).
  f := app.fn_espera_cama(pg_temp.k('fu'), null, now() - interval '7 hours');
  assert (f ->> 'desde')::timestamptz = now() - interval '7 hours', f::text;
  assert (select desde from public.esperas_de_cama where id = t[1].id) = now() - interval '7 hours';
  assert (pg_temp.abierta(pg_temp.k('fu'))).desde = now() - interval '1 hour';

  -- Deshacer el regreso: el tramo del regreso queda en cero; regresar otra vez continúa la cadena.
  s := (select id from public.salidas_de_unidad where estancia_id = pg_temp.k('fu'));
  perform app.fn_deshacer_salida_unidad(s, 'regreso');
  a := (select x from public.esperas_de_cama x where x.id = t[2].id);
  assert a.cierre = 'fuera' and a.hasta = a.desde, a::text;
  assert pg_temp.abierta(pg_temp.k('fu')) is null;
  perform app.fn_regreso_a_unidad(pg_temp.k('fu'));
  a := pg_temp.abierta(pg_temp.k('fu'));
  assert a.continua_de = t[2].id and a.origen = 'regreso_fuera', a::text;
  assert (pg_temp.fila(pg_temp.k('fu')) -> 'espera_cama' ->> 'desde')::timestamptz = now() - interval '7 hours';

  -- Deshacer la SALIDA (no ocurrió): se reabre el mismo tramo, sin uno nuevo.
  perform pg_temp.guardar('ds', pg_temp.ingresar('Deshace', '2420000003', null, interval '3 hours'));
  a := pg_temp.abierta(pg_temp.k('ds'));
  perform app.fn_sale_de_unidad(pg_temp.k('ds'), 'HGZ de prueba', 'estudio', null, null, null, null);
  assert pg_temp.abierta(pg_temp.k('ds')) is null;
  perform app.fn_deshacer_salida_unidad((select id from public.salidas_de_unidad where estancia_id = pg_temp.k('ds')), 'salida');
  assert (pg_temp.abierta(pg_temp.k('ds'))).id = a.id;
  assert (select count(*) from pg_temp.tramos(pg_temp.k('ds'))) = 1;
end $$;

-- ── 4. Origen de cada espera; la llegada a urgencias solo de la del ingreso ─────
do $$
declare a public.esperas_de_cama; f jsonb;
begin
  -- Ingresó con cama hace 2 h; luego se queda sin cama («en espera»): cambio_a_espera.
  perform pg_temp.guardar('cx', pg_temp.ingresar('Cadera', '2420000004', '101', interval '2 hours'));
  perform app.fn_cambiar_cama(pg_temp.k('cx'), null);
  a := pg_temp.abierta(pg_temp.k('cx'));
  assert a.origen = 'cambio_a_espera', a::text;
  -- Cierre de Piso 6: anotar «llegó hace 50 h» en esta espera no la vuelve «llegada a urgencias».
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, null, now() - interval '50 hours')$q$,
                                 pg_temp.k('cx'))) like '22023:%antes de que se quedara sin cama%';
  f := pg_temp.fila(pg_temp.k('cx'));
  assert f -> 'llegada_urgencias' = 'null'::jsonb, f::text;
  -- «No se sabe» en una espera posterior: cuenta desde que se quedó sin cama, no desde el ingreso.
  f := app.fn_espera_cama(pg_temp.k('cx'), null, null, true);
  assert (f ->> 'desde')::timestamptz = now(), f::text;
  assert pg_temp.fila(pg_temp.k('cx')) -> 'llegada_urgencias' = 'null'::jsonb;

  -- Pasa a otro servicio y regresa sin cama pasado el plazo: regreso_otro_servicio.
  perform pg_temp.guardar('os', pg_temp.ingresar('Otro', '2420000005', '102', interval '4 hours'));
  perform app.fn_pasa_a_otro_servicio(pg_temp.k('os'), 'Medicina Interna', 'Manejo conjunto', false, 'MI-9');
end $$;
reset role;
alter table public.cambios_de_servicio disable trigger user;
update public.cambios_de_servicio set creado_en = now() - interval '1 hour' where estancia_id = pg_temp.k('os');
alter table public.cambios_de_servicio enable trigger user;
set local role authenticated;
do $$
declare a public.esperas_de_cama;
begin
  perform app.fn_regresa_ortopedia(pg_temp.k('os'), null);
  a := pg_temp.abierta(pg_temp.k('os'));
  assert a.origen = 'regreso_otro_servicio', a::text;
  -- Las del ingreso y de regreso de fuera, en las secciones anteriores.
  assert (select array_agg(origen order by secuencia) from public.esperas_de_cama where estancia_id = pg_temp.k('fu'))
         = array['ingreso', 'regreso_fuera', 'regreso_fuera'];
end $$;

-- ── 5. Base del hallazgo 1: llegada de quien recibió cama al ingresar ────────────
reset role;  -- (sin grant: la llamará el embudo de ingreso, security definer; la sesión sigue)
do $$
declare a public.esperas_de_cama;
begin
  perform pg_temp.guardar('h1', pg_temp.ingresar('Llegada', '2420000006', '103', interval '1 hour'));
  assert pg_temp.fila(pg_temp.k('h1')) -> 'llegada_urgencias' = 'null'::jsonb;
  assert pg_temp.error_de(format($q$select app.registrar_llegada_urgencias(%L, now() - interval '73 hours')$q$,
                                 pg_temp.k('h1'))) like '22023:%72 horas%';
  assert pg_temp.error_de(format($q$select app.registrar_llegada_urgencias(%L, now())$q$,
                                 pg_temp.k('h1'))) like '22023:%después del ingreso%';
  a := app.registrar_llegada_urgencias(pg_temp.k('h1'), now() - interval '20 hours');
  assert a.origen = 'ingreso' and a.desde = now() - interval '20 hours' and a.hasta = now() - interval '1 hour'
         and a.cierre = 'cama' and a.cama = '103' and not a.llegada_aproximada, a::text;
  assert (pg_temp.fila(pg_temp.k('h1')) ->> 'llegada_urgencias')::timestamptz = now() - interval '20 hours';
  assert pg_temp.fila(pg_temp.k('h1')) -> 'espera_cama' = 'null'::jsonb, 'no está esperando';
  assert app.espera_duracion(a) = interval '19 hours';
  assert pg_temp.error_de(format($q$select app.registrar_llegada_urgencias(%L, now() - interval '2 hours')$q$,
                                 pg_temp.k('h1'))) like 'P0001:%ya está anotada%';
  -- «No se sabe»: desde el ingreso, aproximada.
  perform pg_temp.guardar('h2', pg_temp.ingresar('Aprox', '2420000007', '104', interval '30 minutes'));
  a := app.registrar_llegada_urgencias(pg_temp.k('h2'), null, true);
  assert a.desde = (pg_temp.e(pg_temp.k('h2'))).ingreso_en and a.llegada_aproximada;
  assert (pg_temp.fila(pg_temp.k('h2')) ->> 'llegada_aproximada')::boolean;
end $$;

-- ── 6. Tramos viejos (reabiertos antes de 0242): el tiempo fuera se descuenta ─────
do $$
declare s public.salidas_de_unidad; a public.esperas_de_cama;
begin
  select * into s from public.salidas_de_unidad where estancia_id = pg_temp.k('fu') order by salio_en limit 1;
  a.estancia_id := s.estancia_id; a.servicio_id := s.servicio_id;
  a.desde := s.salio_en - interval '2 hours'; a.hasta := s.cerrada_en + interval '30 minutes';
  assert app.espera_tiempo_fuera(a) = s.cerrada_en - s.salio_en, app.espera_tiempo_fuera(a)::text;
  assert app.espera_duracion(a) = interval '2 hours 30 minutes', app.espera_duracion(a)::text;
end $$;

-- ── 7. La vecina no ve ni toca nada ───────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000242d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000242c2');
do $$
begin
  assert not exists (select from public.esperas_de_cama);
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, 'Pasillo 9', now() - interval '1 hour')$q$,
                                 pg_temp.k('fu'))) like 'P0002:%';
  perform pg_temp.guardar('b1', pg_temp.ingresar('Be', '2420000099'));
  assert (select count(*) from public.esperas_de_cama) = 1;
  assert (pg_temp.abierta(pg_temp.k('b1'))).origen = 'ingreso';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$select app.registrar_llegada_urgencias(%L, now() - interval '2 hours')$q$,
                                 pg_temp.k('h2'))) like 'P0002:%';
  -- Nada de A cambió con la sesión de B.
  -- (En la sección 3 se anotó la hora sin lugar: «URG», como siempre.)
  assert (select (lugar, detalle) from public.esperas_de_cama where estancia_id = pg_temp.k('fu') and hasta is null) = ('urgencias'::text, null::text);
  assert pg_temp.error_de(format($q$update public.esperas_de_cama set origen = 'ingreso' where estancia_id = %L$q$,
                                 pg_temp.k('cx'))) like 'P0001:%';
end $$;
rollback;
