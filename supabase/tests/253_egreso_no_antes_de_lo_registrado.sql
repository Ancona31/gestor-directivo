-- Pruebas de 0253 (f1-endurecer-piso, hallazgo 8 de docs/auditoria/2026-12-01-cierre-piso.md):
-- la hora declarada del egreso no puede ser anterior a lo ya registrado de la estancia.
-- · La reproducción de la auditoría: salió de la unidad hace 30 min; egreso declarado hace 90
--   min → rechazo con el hecho y su hora; hace 20 min → pasa y la salida cierra con el egreso.
-- · Regreso, cama liberada, cama asignada tras esperar y cambio de cama también cuentan; una
--   salida deshecha no.
-- · El egreso a la hora de captura y la anulación («registro inválido») no se comparan.
-- · Las horas son relativas a now() (sin depender del reloj del día).
-- · Dos unidades: los hechos de B no frenan a A, y B tiene la misma regla.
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
    return h;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
-- Egreso con hora declarada «hace N minutos».
create or replace function pg_temp.egresar_hace(estancia uuid, minutos integer) returns jsonb
language sql as $$
  select app.fn_egresar_censo(estancia, 'alta', 'propios_medios', p_egreso_en => now() - make_interval(mins => minutos))
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000253a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000253a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000253b1', '00000000-0000-0000-0000-0000000253a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000253b2', '00000000-0000-0000-0000-0000000253a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000253b1', '00000000-0000-0000-0000-0000000253a1', 6, '{}'),
  ('00000000-0000-0000-0000-0000000253b2', '00000000-0000-0000-0000-0000000253a2', 6, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select u, s, (100 + n)::text, n
    from (values ('00000000-0000-0000-0000-0000000253a1'::uuid, '00000000-0000-0000-0000-0000000253b1'::uuid),
                 ('00000000-0000-0000-0000-0000000253a2', '00000000-0000-0000-0000-0000000253b2')) v (u, s),
         generate_series(1, 6) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000253d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000253c1', '00000000-0000-0000-0000-0000000253a1', '00000000-0000-0000-0000-0000000253b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000253c2', '00000000-0000-0000-0000-0000000253a2', '00000000-0000-0000-0000-0000000253b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where id::text like '00000000-0000-0000-0000-0000000253c%';
create temp table tok as
  select app.crear_enlace_persona('00000000-0000-0000-0000-0000000253c1') as a,
         app.crear_enlace_persona('00000000-0000-0000-0000-0000000253c2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000253d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000253d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
select app.fecha_merida(now()) is not null;  -- calentar

do $$
begin
  assert exists (select from pg_trigger where tgname = 'egreso_no_antes_de_lo_registrado'
                  and tgrelid = 'public.estancias'::regclass and tgenabled = 'O');
  assert not has_function_privilege('authenticated', 'app.ultimo_hecho_de_estancia(public.estancias)', 'EXECUTE');
end $$;

-- ── 1. La reproducción: salió hace 30 min; egreso declarado hace 90 ─────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000253d1');
do $$
declare r jsonb; err text; s public.salidas_de_unidad;
begin
  perform pg_temp.guardar('a1', pg_temp.ingresar('Uno A', '2530000001', '101'));
  r := app.fn_sale_de_unidad(pg_temp.k('a1'), 'HGZ de prueba', 'estudio', null, now() - interval '30 minutes',
                             gen_random_uuid(), true);
  perform pg_temp.guardar('s1', (r ->> 'id')::uuid);
  err := pg_temp.error_de(format('select pg_temp.egresar_hace(%L, 90)', pg_temp.k('a1')));
  assert err like '22023: La hora del egreso (%) es anterior a lo ya registrado: salió de la unidad a las %. Corrige la hora del egreso o deshaz ese registro.', err;
  assert pg_temp.pista_de(format('select pg_temp.egresar_hace(%L, 90)', pg_temp.k('a1'))) = 'egreso_antes_de_lo_registrado';
  assert (select egreso_en from public.estancias where id = pg_temp.k('a1')) is null, 'no egresó';
  -- Después de la salida: pasa, y la salida se cierra con el egreso (ya no «después de egresar»).
  r := pg_temp.egresar_hace(pg_temp.k('a1'), 20);
  assert (r ->> 'egresado')::boolean, r::text;
  select * into s from public.salidas_de_unidad where id = pg_temp.k('s1');
  assert s.cierre = 'egreso' and s.cerrada_en = now() - interval '20 minutes' and s.salio_en < s.cerrada_en, s::text;
end $$;

-- ── 2. Cama liberada al salir y regreso registrado después ─────────────────────
do $$
declare r jsonb; err text;
begin
  perform pg_temp.guardar('a2', pg_temp.ingresar('Dos A', '2530000002', '102'));
  -- Salió hace 50 min y se liberó su cama al salir: la liberación cuenta con la hora de la salida.
  r := app.fn_sale_de_unidad(pg_temp.k('a2'), 'HGZ de prueba', 'estudio', null, now() - interval '50 minutes',
                             gen_random_uuid(), false);
  err := pg_temp.error_de(format('select pg_temp.egresar_hace(%L, 60)', pg_temp.k('a2')));
  assert err like '22023:%salió de la unidad a las%' or err like '22023:%se liberó su cama 102 a las%', err;
  -- Regresó hace 40 min (registrado ahora, con cama): la cama que se le dio ahora es parte del
  -- regreso; lo que cuenta es la hora declarada del regreso.
  perform app.fn_regreso_a_unidad(pg_temp.k('a2'), now() - interval '40 minutes', null, '102');
  err := pg_temp.error_de(format('select pg_temp.egresar_hace(%L, 45)', pg_temp.k('a2')));
  assert err like '22023:%regresó a la unidad a las%', err;
  r := pg_temp.egresar_hace(pg_temp.k('a2'), 20);
  assert (r ->> 'egresado')::boolean, r::text;
end $$;

-- ── 3. Cama asignada tras esperar; cambio de cama ──────────────────────────────
do $$
declare err text;
begin
  perform pg_temp.guardar('a3', pg_temp.ingresar('Tres A', '2530000003', null));
  perform app.fn_cambiar_cama(pg_temp.k('a3'), '103');  -- termina la espera ahora
  err := pg_temp.error_de(format('select pg_temp.egresar_hace(%L, 30)', pg_temp.k('a3')));
  assert err like '22023:%se le asignó cama 103 a las%' or err like '22023:%cambio de cama a las%', err;
end $$;
-- Sin hechos posteriores al ingreso: cualquier hora entre el ingreso y ahora vale.
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('a4', pg_temp.ingresar('Cuatro A', '2530000004', '104'));
  r := pg_temp.egresar_hace(pg_temp.k('a4'), 600);
  assert (r ->> 'egresado')::boolean and (r ->> 'registrado_despues')::boolean, r::text;
end $$;

-- ── 4. Salida deshecha: no cuenta ──────────────────────────────────────────────
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('a5', pg_temp.ingresar('Cinco A', '2530000005', '105'));
  r := app.fn_sale_de_unidad(pg_temp.k('a5'), 'HGZ de prueba', 'estudio', null, now() - interval '5 minutes',
                             gen_random_uuid(), true);
  perform app.fn_deshacer_salida_unidad((r ->> 'id')::uuid, 'salida');
  r := pg_temp.egresar_hace(pg_temp.k('a5'), 60);
  assert (r ->> 'egresado')::boolean, r::text;
end $$;

-- ── 5. Egreso a la hora de captura y anulación: no se comparan ─────────────────
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('a6', pg_temp.ingresar('Seis A', '2530000006', '106'));
  perform app.fn_sale_de_unidad(pg_temp.k('a6'), 'HGZ de prueba', 'estudio', null, null, gen_random_uuid(), true);
  r := app.fn_egresar_censo(pg_temp.k('a6'), 'alta', 'propios_medios');
  assert (r ->> 'egresado')::boolean and not coalesce((r ->> 'registrado_despues')::boolean, false), r::text;
end $$;

-- ── 6. Dos unidades: lo de B no frena a A; B tiene la misma regla ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000253d2');
do $$
declare err text;
begin
  perform pg_temp.guardar('b1', pg_temp.ingresar('Uno B', '2530000011', '101'));
  perform app.fn_sale_de_unidad(pg_temp.k('b1'), 'HGZ de prueba', 'estudio', null, now() - interval '30 minutes',
                                gen_random_uuid(), true);
  err := pg_temp.error_de(format('select pg_temp.egresar_hace(%L, 90)', pg_temp.k('b1')));
  assert err like '22023:%salió de la unidad%', err;
  -- B no ve ni egresa a A.
  assert pg_temp.error_de(format('select pg_temp.egresar_hace(%L, 5)', pg_temp.k('a3'))) like 'P0002:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000253d1');
do $$
declare r jsonb;
begin
  -- A sin hechos propios recientes egresa aunque B tenga salidas recientes.
  perform pg_temp.guardar('a7', pg_temp.ingresar('Siete A', '2530000007', null));
  r := pg_temp.egresar_hace(pg_temp.k('a7'), 120);
  assert (r ->> 'egresado')::boolean, r::text;
end $$;

rollback;
