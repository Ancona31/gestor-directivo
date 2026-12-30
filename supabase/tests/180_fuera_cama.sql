-- Pruebas de 0191–0192: "Sale de la unidad" pregunta si se guarda su cama o se libera.
-- · Sin respuesta no se registra (con cama propia); "se guarda" es lo de antes (apartada).
-- · "Se libera": la cama queda libre de verdad (camas libres, ingreso, cambio de cama, ocupación);
--   el paciente sigue en el censo, fuera y sin cama, con la cama liberada en su salida.
-- · Liberar después (ficha o "Liberar y usar"), con clave, quién y cuándo; deshacer en 10 minutos
--   si la cama sigue libre (quien la liberó o el jefe).
-- · Regresó sin cama: pide cama (la de antes si sigue libre, otra libre) o queda en espera; deshacer
--   el regreso lo deja otra vez fuera y sin cama.
-- · Deshacer la salida devuelve la cama o dice que ya la ocupó otro; egreso y pase a otro servicio
--   estando fuera sin cama cierran la salida; camas apartadas en el ingreso.
-- · Dos unidades: la vecina no ve ni toca nada; su ocupación no cambia.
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
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.fila(estancia uuid) returns jsonb
language sql as $$ select app.censo_fila(e) from public.estancias e where e.id = estancia $$;
create or replace function pg_temp.s(salida uuid) returns public.salidas_de_unidad
language sql as $$ select * from public.salidas_de_unidad where id = salida $$;
create or replace function pg_temp.ocupan(servicio uuid) returns integer
language sql as $$ select estancias_activas from app.ocupacion_servicio(servicio) $$;
create or replace function pg_temp.espera(servicio uuid) returns integer
language sql as $$ select en_espera_cama from app.ocupacion_servicio(servicio) $$;

-- ── Datos: dos unidades, cada una con su servicio y sus camas ───────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000180a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000180a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000180b1', '00000000-0000-0000-0000-0000000180a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000180b2', '00000000-0000-0000-0000-0000000180a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000180b1', '00000000-0000-0000-0000-0000000180a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000180b2', '00000000-0000-0000-0000-0000000180a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000180a1', '00000000-0000-0000-0000-0000000180b1', (100 + n)::text, n
    from generate_series(1, 4) n;
-- La vecina tiene camas con los MISMOS nombres: la cama única es por servicio.
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000180a2', '00000000-0000-0000-0000-0000000180b2', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000180f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000180d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000180e1', '00000000-0000-0000-0000-0000000180a1',
   '00000000-0000-0000-0000-0000000180b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000180f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000180c1', '00000000-0000-0000-0000-0000000180a1', '00000000-0000-0000-0000-0000000180b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000180c2', '00000000-0000-0000-0000-0000000180a2', '00000000-0000-0000-0000-0000000180b2', 'residente', 'Residente Prueba B'),
  ('00000000-0000-0000-0000-0000000180c3', '00000000-0000-0000-0000-0000000180a1', '00000000-0000-0000-0000-0000000180b1', 'residente', 'Residente Prueba A2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000180c1', '00000000-0000-0000-0000-0000000180a1', '00000000-0000-0000-0000-0000000180b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000180c2', '00000000-0000-0000-0000-0000000180a2', '00000000-0000-0000-0000-0000000180b2', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000180c3', '00000000-0000-0000-0000-0000000180a1', '00000000-0000-0000-0000-0000000180b1', null, 'R1');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000180b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000180b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000180d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000180d2', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000180d3', null, null)).id;
-- 0251: app.fn_egresar ya no existe; se egresa por app.fn_egresar_censo (la de la app) y se
-- devuelve la fila, como hacía la vieja.
create or replace function pg_temp.egresar(estancia uuid, tipo public.tipo_egreso) returns public.estancias
language plpgsql as $egr$
declare r public.estancias;
begin
  perform app.fn_egresar_censo(estancia, tipo,
    case when tipo <> 'defuncion' then 'propios_medios'::public.medio_egreso end,
    p_pendientes => 'no_aplican');  -- 0593: ningún egreso deja pendientes sin decidir
  select * into r from public.estancias where id = estancia;
  return r;
end $egr$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

select app.fecha_merida(now()) is not null;  -- calentar

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated',
    'app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text, jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_liberar_cama_fuera(uuid, uuid, text, jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_deshacer_liberar_cama(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_liberar_cama_fuera(uuid, uuid, text, jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_deshacer_liberar_cama(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.salida_tomar_cama(public.estancias, text, text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.camas_apartadas(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.zona_horaria_servicio(uuid)', 'EXECUTE');
  -- Las firmas viejas ya no existen (no quedan dos versiones en la API).
  assert to_regprocedure('app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid)') is null;
  assert to_regprocedure('app.fn_regreso_a_unidad(uuid, timestamptz, uuid)') is null;
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.salidas_de_unidad'::regclass);
  assert not has_table_privilege('authenticated', 'public.salidas_de_unidad', 'INSERT, UPDATE, DELETE, TRUNCATE');
end $$;

-- ── 1. Se libera al salir ──────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000180d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000180c1');
do $$
declare r jsonb; f jsonb; oc integer; es integer;
begin
  perform pg_temp.guardar('a1', pg_temp.ingresar('Uno', '1800000001', '101'));
  perform pg_temp.guardar('a2', pg_temp.ingresar('Dos', '1800000002', '102'));
  perform pg_temp.guardar('a3', pg_temp.ingresar('Tres', '1800000003', '103'));
  oc := pg_temp.ocupan('00000000-0000-0000-0000-0000000180b1');
  es := pg_temp.espera('00000000-0000-0000-0000-0000000180b1');
  assert oc = 3 and es = 0, format('%s %s', oc, es);

  -- Con cama propia hay que contestar: sin opción por omisión, nada se guarda.
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ de prueba', 'estudio')$q$, pg_temp.k('a1')))
         like '22023: Indica si se guarda su cama 101%';
  assert not exists (select from public.salidas_de_unidad where estancia_id = pg_temp.k('a1'));

  -- Se libera.
  r := app.fn_sale_de_unidad(pg_temp.k('a1'), 'HGZ de prueba', 'estudio', null, now() - interval '5 minutes',
                             '00000000-0000-0000-0000-00000180c1a1', false);
  perform pg_temp.guardar('s1', (r ->> 'id')::uuid);
  assert r ->> 'cama_liberada' = '101' and r -> 'cama' = 'null'::jsonb, r::text;
  assert r -> 'cama_liberada_por' ->> 'nombre' = 'Residente Prueba A' and (r ->> 'cama_liberada_en')::timestamptz = now();
  -- Repetir con la misma clave: la misma salida.
  assert (app.fn_sale_de_unidad(pg_temp.k('a1'), 'Otra', 'estudio', null, null,
                                '00000000-0000-0000-0000-00000180c1a1', true) ->> 'repetida')::boolean;

  -- Sigue en el censo, fuera y sin cama; conserva estado y pendientes.
  assert (pg_temp.e(pg_temp.k('a1'))).cama is null and not (pg_temp.e(pg_temp.k('a1'))).cama_ajena
     and (pg_temp.e(pg_temp.k('a1'))).egreso_en is null;
  assert app.fuera_sin_cama(pg_temp.e(pg_temp.k('a1')));
  f := pg_temp.fila(pg_temp.k('a1'));
  assert f -> 'cama' = 'null'::jsonb and f -> 'fuera' ->> 'cama_liberada' = '101', f::text;
  assert exists (select from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') x where x ->> 'estancia_id' = pg_temp.k('a1')::text);

  -- La cama queda libre de verdad: no ocupa ni espera; está en camas libres.
  assert pg_temp.ocupan('00000000-0000-0000-0000-0000000180b1') = oc - 1;
  assert pg_temp.espera('00000000-0000-0000-0000-0000000180b1') = es;
  assert app.camas_libres('00000000-0000-0000-0000-0000000180b1') ? '101';
  assert app.datos_para_ingreso() -> 'camas_libres' ? '101';
  assert not (app.datos_para_ingreso() -> 'camas_ocupadas' ? '101');
  assert app.datos_para_ingreso() -> 'camas_apartadas' = '[]'::jsonb;
  -- La vecina no cambia: su 101 es otra cama.
  assert pg_temp.ocupan('00000000-0000-0000-0000-0000000180b2') = 0;

  -- Otro paciente la toma por cambio de cama (regla de cama única de siempre).
  perform app.fn_cambiar_cama(pg_temp.k('a3'), '101');
  assert (pg_temp.e(pg_temp.k('a3'))).cama = '101';
end $$;

-- ── 2. Deshacer la salida con la cama ya ocupada por otro: no se puede, y lo dice ─
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'salida')$q$, pg_temp.k('s1')))
         like '23505: No se puede deshacer la salida: registra «Regresó» y elige cama. La cama 101 ya la ocupa Paciente Tres.';
  assert (pg_temp.s(pg_temp.k('s1'))).cierre is null, 'sigue fuera';
  -- Tampoco la liberación (y no hay doble deshacer por debajo).
  assert pg_temp.error_de(format($q$select app.fn_deshacer_liberar_cama('%s')$q$, pg_temp.k('s1')))
         like '23505:%La cama 101 ya la ocupa Paciente Tres.';
  -- Liberada una vez en esta salida: no se libera otra vez (ya está sin cama).
  assert pg_temp.error_de(format($q$select app.fn_liberar_cama_fuera('%s')$q$, pg_temp.k('a1')))
         like 'P0001: No tiene cama apartada%';
end $$;

-- ── 3. Regresó sin cama: pide cama ─────────────────────────────────────────────
do $$
declare r jsonb; oc integer;
begin
  oc := pg_temp.ocupan('00000000-0000-0000-0000-0000000180b1');
  -- Sin cama ni "en espera": pide cama (con pista para la interfaz).
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s')$q$, pg_temp.k('a1')))
         like '22023: Su cama 101 se liberó: indica a qué cama regresa%';
  assert pg_temp.pista_de(format($q$select app.fn_regreso_a_unidad('%s')$q$, pg_temp.k('a1'))) = 'pide_cama';
  -- Su cama ya es de otro: no la toma.
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s', null, null, '101')$q$, pg_temp.k('a1')))
         like '23505: Elige otra cama. La cama 101 ya la ocupa Paciente Tres.';
  assert (pg_temp.s(pg_temp.k('s1'))).cierre is null;
  -- Regresa a una libre (la 103, que dejó Tres).
  r := app.fn_regreso_a_unidad(pg_temp.k('a1'), null, '00000000-0000-0000-0000-00000180c1b1', ' 103 ');
  assert r ->> 'cierre' = 'regreso' and r ->> 'cama' = '103' and r ->> 'cama_al_regresar' = '103', r::text;
  assert (pg_temp.e(pg_temp.k('a1'))).cama = '103';
  assert pg_temp.ocupan('00000000-0000-0000-0000-0000000180b1') = oc + 1;
  assert (app.fn_regreso_a_unidad(pg_temp.k('a1'), null, '00000000-0000-0000-0000-00000180c1b1') ->> 'repetida')::boolean;
  -- Deshacer el regreso: otra vez fuera y sin cama; la 103 vuelve a estar libre.
  r := app.fn_deshacer_salida_unidad(pg_temp.k('s1'), 'regreso');
  assert r -> 'cierre' = 'null'::jsonb and r -> 'cama' = 'null'::jsonb, r::text;
  assert (pg_temp.e(pg_temp.k('a1'))).cama is null and app.camas_libres('00000000-0000-0000-0000-0000000180b1') ? '103';
  assert (pg_temp.s(pg_temp.k('s1'))).cama_al_regresar is null;
  -- Sin camas libres: queda en espera de cama (el estado de siempre para quien no tiene cama).
  perform pg_temp.guardar('a4', pg_temp.ingresar('Cuatro', '1800000004', '103'));
  perform pg_temp.guardar('a5', pg_temp.ingresar('Cinco', '1800000005', '104'));
  assert app.camas_libres('00000000-0000-0000-0000-0000000180b1') = '[]'::jsonb;
  r := app.fn_regreso_a_unidad(pg_temp.k('a1'), null, null, null, true);
  assert r ->> 'cierre' = 'regreso' and r -> 'cama' = 'null'::jsonb and r -> 'cama_al_regresar' = 'null'::jsonb, r::text;
  assert not app.fuera_sin_cama(pg_temp.e(pg_temp.k('a1')));
  -- Ahora sí cuenta: en la carga real (sobreocupación) y en espera; no ocupa cama propia (0243).
  assert pg_temp.espera('00000000-0000-0000-0000-0000000180b1') = 1;
  assert pg_temp.ocupan('00000000-0000-0000-0000-0000000180b1') = 4;
  assert (select carga_real from app.ocupacion_servicio('00000000-0000-0000-0000-0000000180b1')) = 5;
  -- El historial dice qué cama se liberó.
  assert pg_temp.fila(pg_temp.k('a1')) -> 'salidas_unidad' -> 0 ->> 'cama_liberada' = '101';
end $$;

-- ── 4. Se guarda; liberar después; deshacer la liberación ──────────────────────
do $$
declare r jsonb;
begin
  r := app.fn_sale_de_unidad(pg_temp.k('a2'), 'UMAE de prueba', 'procedimiento', p_guarda_cama => true);
  perform pg_temp.guardar('s2', (r ->> 'id')::uuid);
  assert r ->> 'cama' = '102' and r -> 'cama_liberada' = 'null'::jsonb, r::text;
  -- Apartada: ocupada, no libre, y visible como apartada en el ingreso.
  assert not (app.camas_libres('00000000-0000-0000-0000-0000000180b1') ? '102');
  assert app.datos_para_ingreso() -> 'camas_apartadas' -> 0 ->> 'cama' = '102'
     and app.datos_para_ingreso() -> 'camas_apartadas' -> 0 ->> 'nombre' = 'Paciente Dos'
     and app.datos_para_ingreso() -> 'camas_apartadas' -> 0 ->> 'estancia_id' = pg_temp.k('a2')::text;
  assert pg_temp.error_de($q$select pg_temp.ingresar('Seis', '1800000006', '102')$q$) like '23505:%ocupada%';
  -- "Regresó" con otra cama cuando la suya sigue apartada: no (regresa a ella).
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s', null, null, '101')$q$, pg_temp.k('a2')))
         like '22023: Su cama 102 sigue apartada%';

  -- Liberar después, con clave.
  r := app.fn_liberar_cama_fuera(pg_temp.k('a2'), '00000000-0000-0000-0000-00000180c1c1');
  assert r ->> 'cama_liberada' = '102' and not (r ->> 'repetida')::boolean, r::text;
  assert (app.fn_liberar_cama_fuera(pg_temp.k('a2'), '00000000-0000-0000-0000-00000180c1c1') ->> 'repetida')::boolean;
  assert (pg_temp.e(pg_temp.k('a2'))).cama is null;
  assert app.camas_libres('00000000-0000-0000-0000-0000000180b1') ? '102';
  assert app.datos_para_ingreso() -> 'camas_apartadas' = '[]'::jsonb;
  assert (pg_temp.s(pg_temp.k('s2'))).cama_liberada_por = '00000000-0000-0000-0000-0000000180c1';
end $$;
-- Otro residente del servicio no deshace la liberación de A; el jefe sí.
select pg_temp.como('00000000-0000-0000-0000-0000000180d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000180c3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_liberar_cama('%s')$q$, pg_temp.k('s2'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000180f1');
do $$
declare r jsonb;
begin
  r := app.fn_deshacer_liberar_cama(pg_temp.k('s2'));
  assert r ->> 'cama' = '102' and r -> 'cama_liberada' = 'null'::jsonb and not (r ->> 'repetido')::boolean, r::text;
  assert (pg_temp.e(pg_temp.k('a2'))).cama = '102';
  assert (app.fn_deshacer_liberar_cama(pg_temp.k('s2')) ->> 'repetido')::boolean;
  -- Liberar otra vez (la liberación deshecha no cuenta) y usarla: "Liberar y usar".
  perform app.fn_liberar_cama_fuera(pg_temp.k('a2'));
  perform pg_temp.guardar('a6', pg_temp.ingresar('Seis', '1800000006', '102'));
  assert (pg_temp.e(pg_temp.k('a6'))).cama = '102';
  -- Ya ocupada: deshacer la liberación no se puede.
  assert pg_temp.error_de(format($q$select app.fn_deshacer_liberar_cama('%s')$q$, pg_temp.k('s2')))
         like '23505:%La cama 102 ya la ocupa Paciente Seis.';
end $$;
-- Pasado el plazo, nadie deshace la liberación.
reset role;
alter table public.salidas_de_unidad disable trigger fijo;
update public.salidas_de_unidad set cama_liberada_en = cama_liberada_en - interval '11 minutes',
                                    salio_en = salio_en - interval '11 minutes',
                                    creado_en = creado_en - interval '11 minutes'
 where id = pg_temp.k('s2');
alter table public.salidas_de_unidad enable trigger fijo;
set local role authenticated;
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_liberar_cama('%s')$q$, pg_temp.k('s2')))
         like 'P0001: Ya pasó el tiempo%';
end $$;

-- ── 5. Egreso y pase a otro servicio estando fuera sin cama ────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000180d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000180c1');
do $$
declare s public.salidas_de_unidad;
begin
  -- a2 sigue fuera y sin cama (su 102 la tiene Seis): egresa estando fuera.
  perform pg_temp.egresar(pg_temp.k('a2'), 'traslado');
  s := pg_temp.s(pg_temp.k('s2'));
  assert s.cierre = 'egreso' and s.cama_liberada = '102', s::text;
  -- Deshacer el egreso: otra vez fuera y sin cama (no hay cama que devolver).
  perform app.fn_deshacer_egreso(pg_temp.k('a2'));
  assert (pg_temp.s(pg_temp.k('s2'))).cierre is null and (pg_temp.e(pg_temp.k('a2'))).cama is null;
  assert app.fuera_sin_cama(pg_temp.e(pg_temp.k('a2')));
  -- Pasa a cama de otro servicio estando fuera sin cama: la salida se cierra sola (0179).
  perform app.fn_pasa_a_otro_servicio(pg_temp.k('a2'), 'Medicina Interna', 'Manejo conjunto', false, 'MI-2');
  s := pg_temp.s(pg_temp.k('s2'));
  assert s.cierre = 'otro_servicio' and (pg_temp.e(pg_temp.k('a2'))).cama_ajena, s::text;
  assert not app.fuera_sin_cama(pg_temp.e(pg_temp.k('a2')));
end $$;

-- ── 6. Deshacer la salida con la cama libre: se le devuelve ─────────────────────
do $$
declare r jsonb;
begin
  r := app.fn_sale_de_unidad(pg_temp.k('a5'), 'HGZ de prueba', 'interconsulta', p_guarda_cama => false);
  perform pg_temp.guardar('s5', (r ->> 'id')::uuid);
  assert (pg_temp.e(pg_temp.k('a5'))).cama is null;
  r := app.fn_deshacer_salida_unidad(pg_temp.k('s5'), 'salida');
  assert r ->> 'cierre' = 'deshecho' and r ->> 'cama' = '104', r::text;
  assert (pg_temp.e(pg_temp.k('a5'))).cama = '104';
  -- "Grave y fuera" conviven también sin cama.
  r := app.fn_sale_de_unidad(pg_temp.k('a5'), 'HGZ de prueba', 'estudio', p_guarda_cama => false);
  perform app.fn_marcar_grave(pg_temp.k('a5'), true, 'Desaturación');
  assert (pg_temp.e(pg_temp.k('a5'))).grave and app.fuera_sin_cama(pg_temp.e(pg_temp.k('a5')));
  -- Sin cama propia (en espera) no se pregunta por la cama.
  perform app.fn_sale_de_unidad(pg_temp.k('a1'), 'HGZ de prueba', 'estudio');
  assert (select cama_liberada from public.salidas_de_unidad where estancia_id = pg_temp.k('a1') and cierre is null) is null;
  assert app.fuera_sin_cama(pg_temp.e(pg_temp.k('a1')));
  -- Hoy en el piso: quien ingresó en la guardia y está fuera sin cama no es "ingreso sin cama".
  perform pg_temp.guardar('a7', (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Siete', p_via_ingreso => 'urgencias', p_nss => '1800000007', p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura', p_requiere_protocolo => false, p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid);
  assert (app.hoy_en_el_piso() -> 'ingresos' ->> 'sin_cama')::integer = 1;
  perform app.fn_sale_de_unidad(pg_temp.k('a7'), 'HGZ de prueba', 'estudio');
  assert (app.hoy_en_el_piso() -> 'ingresos' ->> 'sin_cama')::integer = 0;
  assert pg_temp.error_de(format($q$select app.fn_liberar_cama_fuera('%s')$q$, pg_temp.k('a1')))
         like 'P0001: No tiene cama apartada%';
  -- Regresa sin pedir cama (no se le liberó ninguna): sigue en espera como antes.
  assert app.fn_regreso_a_unidad(pg_temp.k('a1')) ->> 'cierre' = 'regreso';
end $$;

-- ── 7. La vecina (unidad B) no ve ni toca nada de A ─────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000180d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000180c2');
do $$
begin
  assert not exists (select from public.salidas_de_unidad);
  assert pg_temp.error_de(format($q$select app.fn_liberar_cama_fuera('%s')$q$, pg_temp.k('a5'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_liberar_cama('%s')$q$, pg_temp.k('s5'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s', null, null, '101')$q$, pg_temp.k('a5'))) like 'P0002:%';
  -- La clave de A no le devuelve nada a B.
  assert pg_temp.error_de(format($q$select app.fn_liberar_cama_fuera('%s', '00000000-0000-0000-0000-00000180c1c1')$q$,
                                 pg_temp.k('a5'))) like 'P0002:%';
  assert app.datos_para_ingreso() -> 'camas_apartadas' = '[]'::jsonb;
  -- Su propia 101 sigue libre; la de A no le afecta.
  assert app.camas_libres('00000000-0000-0000-0000-0000000180b2') ? '101';
  perform pg_temp.guardar('b1', pg_temp.ingresar('Be', '1800000099', '101'));
  assert (pg_temp.e(pg_temp.k('b1'))).cama = '101';
  assert pg_temp.ocupan('00000000-0000-0000-0000-0000000180b2') = 1;
end $$;

-- ── 8. La liberación no se edita a mano, ni tras cerrar; queda auditada ─────────
reset role;
do $$
begin
  -- s2 está cerrada (otro servicio): su liberación ya no cambia.
  assert pg_temp.error_de(format($q$update public.salidas_de_unidad set cama_liberada = null, cama_liberada_en = null,
    cama_liberada_por = null where id = '%s'$q$, pg_temp.k('s2'))) like 'P0001:%cerrada ya no se libera%';
  assert pg_temp.error_de(format($q$delete from public.salidas_de_unidad where id = '%s'$q$, pg_temp.k('s2')))
         like 'P0001:%no se borra%';
  -- Auditada: quién la liberó y quién deshizo la liberación.
  assert exists (select from auditoria.cambios c where c.tabla = 'public.salidas_de_unidad'
                    and c.registro_id = pg_temp.k('s2') and c.operacion = 'U'
                    and c.despues ->> 'cama_liberada' = '102'
                    and c.personal_declarado_id = '00000000-0000-0000-0000-0000000180c1');
  assert exists (select from auditoria.cambios c where c.tabla = 'public.salidas_de_unidad'
                    and c.registro_id = pg_temp.k('s2') and c.operacion = 'U'
                    and c.antes ->> 'cama_liberada' = '102' and c.despues -> 'cama_liberada' = 'null'::jsonb);
  -- La clave de liberación se acota al servicio.
  assert exists (select from pg_indexes where indexname = 'salidas_de_unidad_clave_liberacion'
                    and indexdef like '%(servicio_id, clave_liberacion)%');
end $$;

rollback;
