-- Pruebas de 0165–0167: "Fuera de la unidad" como estado temporal. La cama queda apartada (no se
-- libera ni se ofrece; la ocupación no cambia), "Regresó" con hora, deshacer en su plazo, las
-- reglas de coherencia (ya fuera, cama ajena, egresado, egreso estando fuera, grave + fuera),
-- idempotencia, privilegios, RLS por servicio, umbral del jefe, lectura y auditoría.
-- Sin depender de la hora: las horas se dan relativas a now() y los plazos se prueban moviendo
-- hacia atrás fechas propias de la prueba (como dueño).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;  -- persona y datos propios en dos sentencias (0171)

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
create or replace function pg_temp.ingresar(nombre text, nss text, via public.via_ingreso default 'urgencias',
                                            cama text default null, detalle text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_requiere_protocolo => false,
    p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.fila(estancia uuid) returns jsonb
language sql as $$ select app.censo_fila(e) from public.estancias e where e.id = estancia $$;
create or replace function pg_temp.s(salida uuid) returns public.salidas_de_unidad
language sql as $$ select * from public.salidas_de_unidad where id = salida $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000165a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000165a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000165b1', '00000000-0000-0000-0000-0000000165a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000165b2', '00000000-0000-0000-0000-0000000165a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000165b1', '00000000-0000-0000-0000-0000000165a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000165b2', '00000000-0000-0000-0000-0000000165a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000165a1', '00000000-0000-0000-0000-0000000165b1', (100 + n)::text, n
    from generate_series(1, 6) n;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000165f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000165d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000165e1', '00000000-0000-0000-0000-0000000165a1',
   '00000000-0000-0000-0000-0000000165b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000165f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000165c1', '00000000-0000-0000-0000-0000000165a1', '00000000-0000-0000-0000-0000000165b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000165c2', '00000000-0000-0000-0000-0000000165a2', '00000000-0000-0000-0000-0000000165b2', 'residente', 'Residente Prueba B'),
  ('00000000-0000-0000-0000-0000000165c3', '00000000-0000-0000-0000-0000000165a1', '00000000-0000-0000-0000-0000000165b1', 'residente', 'Residente Prueba A2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000165c1', '00000000-0000-0000-0000-0000000165a1', '00000000-0000-0000-0000-0000000165b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000165c2', '00000000-0000-0000-0000-0000000165a2', '00000000-0000-0000-0000-0000000165b2', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000165c3', '00000000-0000-0000-0000-0000000165a1', '00000000-0000-0000-0000-0000000165b1', null, 'R1');
-- d1: residente A · d2: residente B · d3: otro residente A (A2)
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000165b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000165b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000165d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000165d2', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000165d3', null, null)).id;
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
  assert has_function_privilege('authenticated', 'app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_deshacer_salida_unidad(uuid, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_configurar_alerta_fuera(integer)', 'EXECUTE');
  assert not has_function_privilege('anon',
    'app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text, jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.salida_unidad_egreso()', 'EXECUTE');
  assert has_table_privilege('authenticated', 'public.salidas_de_unidad', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.salidas_de_unidad', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', 'public.salidas_de_unidad', 'SELECT');
  assert not has_table_privilege('service_role', 'public.salidas_de_unidad', 'DELETE, TRUNCATE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.salidas_de_unidad'::regclass);
  assert (app.censo_valores_de_fabrica() ->> 'fuera_alerta_horas')::integer = 8;
  assert (app.config_censo('00000000-0000-0000-0000-0000000165b1') ->> 'fuera_alerta_horas')::integer = 8;
end $$;

-- ── 1. Sale de la unidad: la cama queda apartada ───────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000165d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c1');
do $$
declare o_antes record; o record; r jsonb; f jsonb;
begin
  perform pg_temp.guardar('o1', pg_temp.ingresar('Uno', '1650000001', 'urgencias', '101'));
  perform pg_temp.guardar('o2', pg_temp.ingresar('Dos', '1650000002', 'urgencias', '102'));
  select * into o_antes from app.ocupacion_servicio('00000000-0000-0000-0000-0000000165b1');
  assert (pg_temp.fila(pg_temp.k('o1')) -> 'fuera') = 'null'::jsonb, pg_temp.fila(pg_temp.k('o1'))::text;
  assert (pg_temp.fila(pg_temp.k('o1')) -> 'salidas_unidad') = '[]'::jsonb;

  -- Validaciones (nada se guarda).
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', ' ', 'estudio')$q$, pg_temp.k('o1'))) like '22023:%unidad%';
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ de prueba', null)$q$, pg_temp.k('o1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ de prueba', 'otro', '  ')$q$, pg_temp.k('o1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ de prueba', 'estudio', null, now() + interval '1 hour')$q$,
                                 pg_temp.k('o1'))) like '22023:%después de ahora%';
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ de prueba', 'estudio', null, now() - interval '3 days')$q$,
                                 pg_temp.k('o1'))) like '22023:%';
  assert not exists (select from public.salidas_de_unidad where estancia_id = pg_temp.k('o1'));

  -- Sale a un estudio, con hora de hace 20 minutos y clave.
  -- (0191: con cama propia hay que decir si se guarda; aquí, apartada como siempre.)
  r := app.fn_sale_de_unidad(pg_temp.k('o1'), '  HGZ   de prueba 1 ', 'estudio', 'ignorado', now() - interval '20 minutes',
                             '00000000-0000-0000-0000-00000165c1a1', true);
  perform pg_temp.guardar('s1', (r ->> 'id')::uuid);
  assert r ->> 'destino' = 'HGZ de prueba 1' and r ->> 'motivo' = 'estudio' and r -> 'motivo_texto' = 'null'::jsonb, r::text;
  assert not (r ->> 'repetida')::boolean and r ->> 'cama' = '101';
  assert r -> 'creado_por' ->> 'nombre' = 'Residente Prueba A';
  -- Repetir con la misma clave devuelve la misma (doble toque).
  r := app.fn_sale_de_unidad(pg_temp.k('o1'), 'Otra', 'interconsulta', null, null, '00000000-0000-0000-0000-00000165c1a1');
  assert (r ->> 'repetida')::boolean and (r ->> 'id')::uuid = pg_temp.k('s1'), r::text;
  -- Ya está fuera: no se marca otra vez.
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'Otra', 'estudio')$q$, pg_temp.k('o1')))
         like 'P0001: Ya está fuera de la unidad desde las %';

  -- Su cama sigue suya y ocupada: la ocupación no cambia, no está libre y nadie la toma.
  assert (pg_temp.e(pg_temp.k('o1'))).cama = '101' and (pg_temp.e(pg_temp.k('o1'))).egreso_en is null;
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000165b1');
  assert o.estancias_activas = o_antes.estancias_activas and o.en_espera_cama = o_antes.en_espera_cama, o::text;
  assert not (app.camas_libres('00000000-0000-0000-0000-0000000165b1') ? '101');
  assert pg_temp.error_de($q$select pg_temp.ingresar('Tres', '1650000003', 'urgencias', '101')$q$) like '23505:%ocupada%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_cama('%s', '101')$q$, pg_temp.k('o2'))) like '23505:%ocupada%';

  -- La fila del censo trae la marca; el estado y los pendientes no cambian.
  f := pg_temp.fila(pg_temp.k('o1'));
  assert f -> 'fuera' ->> 'destino' = 'HGZ de prueba 1' and f -> 'fuera' ->> 'motivo' = 'estudio', f::text;
  assert (f -> 'fuera' ->> 'salio_en')::timestamptz < now() - interval '19 minutes';
  assert f ->> 'cama' = '101' and f ->> 'estado' = (pg_temp.e(pg_temp.k('o1'))).estado::text;

  -- Grave y fuera conviven.
  perform app.fn_marcar_grave(pg_temp.k('o1'), true, 'Desaturación');
  assert (pg_temp.e(pg_temp.k('o1'))).grave and pg_temp.fila(pg_temp.k('o1')) -> 'fuera' <> 'null'::jsonb;
  perform app.fn_marcar_grave(pg_temp.k('o1'), false);

  -- Estando fuera pasa a cama de otro servicio (entrevista 4, 0179): la salida se cierra sola a
  -- esa hora, con su propio cierre, y entra al historial; deshacer el pase la reabre igual.
  declare
    abierta uuid := (select x.id from public.salidas_de_unidad x
                      where x.estancia_id = pg_temp.k('o1') and x.cierre is null);
    s public.salidas_de_unidad;
    cambio uuid;
  begin
    perform app.fn_pasa_a_otro_servicio(pg_temp.k('o1'), 'Cardiología', 'Infarto', false, 'UC-1');
    assert (pg_temp.e(pg_temp.k('o1'))).cama_ajena, 'pasó a cama de otro servicio';
    select * into s from public.salidas_de_unidad where id = abierta;
    assert s.cierre = 'otro_servicio' and s.cerrada_en = now() and s.cerrada_por is not null, s::text;
    assert pg_temp.fila(pg_temp.k('o1')) -> 'fuera' = 'null'::jsonb, 'ya no está fuera';
    assert pg_temp.fila(pg_temp.k('o1')) -> 'salidas_unidad' -> 0 ->> 'cierre' = 'otro_servicio',
      'en el historial, distinguible';
    select c.id into cambio from public.cambios_de_servicio c
     where c.estancia_id = pg_temp.k('o1') order by c.secuencia desc limit 1;
    perform app.fn_deshacer_cambio_servicio(cambio);
    assert (pg_temp.e(pg_temp.k('o1'))).cama = '101' and not (pg_temp.e(pg_temp.k('o1'))).cama_ajena;
    select * into s from public.salidas_de_unidad where id = abierta;
    assert s.cierre is null and s.cerrada_en is null and s.cerrada_por is null, 'deshacer el pase la reabre';
    assert pg_temp.fila(pg_temp.k('o1')) -> 'fuera' ->> 'destino' = 'HGZ de prueba 1';
  end;
end $$;

-- ── 2. Cama de otro servicio: no se marca fuera ─────────────────────────────────
do $$
begin
  perform pg_temp.guardar('mi', pg_temp.ingresar('Ajena', '1650000004', 'otro_servicio', 'MI-1', 'Medicina Interna'));
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ', 'estudio')$q$, pg_temp.k('mi')))
         like 'P0001: Está en cama de otro servicio%';
  -- Otro motivo: "Otro" exige y guarda su texto.
  perform app.fn_sale_de_unidad(pg_temp.k('o2'), 'UMAE de prueba', 'otro', ' Hemodiálisis ', p_guarda_cama => true);
  assert (select motivo_texto from public.salidas_de_unidad where estancia_id = pg_temp.k('o2') and cierre is null) = 'Hemodiálisis';
end $$;

-- ── 3. Regresó ─────────────────────────────────────────────────────────────────
do $$
declare r jsonb; f jsonb;
begin
  -- No antes de la salida ni en el futuro.
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s', now() - interval '1 hour')$q$, pg_temp.k('o1')))
         like '22023:%antes de la salida%';
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s', now() + interval '1 hour')$q$, pg_temp.k('o1')))
         like '22023:%';
  r := app.fn_regreso_a_unidad(pg_temp.k('o1'), now() - interval '5 minutes', '00000000-0000-0000-0000-00000165c1b1');
  assert r ->> 'cierre' = 'regreso' and (r ->> 'cerrada_en')::timestamptz <= now() - interval '5 minutes', r::text;
  assert r -> 'cerrada_por' ->> 'nombre' = 'Residente Prueba A' and r ->> 'cama' = '101';
  -- Idempotente por clave; sin clave y ya dentro, es un error claro.
  r := app.fn_regreso_a_unidad(pg_temp.k('o1'), null, '00000000-0000-0000-0000-00000165c1b1');
  assert (r ->> 'repetida')::boolean, r::text;
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s')$q$, pg_temp.k('o1'))) like 'P0001: No está fuera%';
  -- Ya no tiene marca; queda en su historial con destino, motivo, salida, regreso y quién.
  f := pg_temp.fila(pg_temp.k('o1'));
  assert f -> 'fuera' = 'null'::jsonb, f::text;
  assert jsonb_array_length(f -> 'salidas_unidad') = 1;
  assert f -> 'salidas_unidad' -> 0 ->> 'destino' = 'HGZ de prueba 1'
     and f -> 'salidas_unidad' -> 0 ->> 'cierre' = 'regreso'
     and (f -> 'salidas_unidad' -> 0 ->> 'cerrada_en')::timestamptz
         - (f -> 'salidas_unidad' -> 0 ->> 'salio_en')::timestamptz between interval '14 minutes' and interval '16 minutes'
     and f -> 'salidas_unidad' -> 0 -> 'creado_por' ->> 'nombre' = 'Residente Prueba A', f::text;
  -- Volver a otra cama es el cambio de cama de siempre.
  perform app.fn_cambiar_cama(pg_temp.k('o1'), '103');
  assert (pg_temp.e(pg_temp.k('o1'))).cama = '103';
end $$;

-- ── 4. Deshacer: solo quien lo hizo o el jefe, en 10 minutos ────────────────────
-- Otro residente del servicio no deshace lo de A.
select pg_temp.como('00000000-0000-0000-0000-0000000165d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'regreso')$q$, pg_temp.k('s1'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'otra')$q$, pg_temp.k('s1'))) like '22023:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000165d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c1');
do $$
declare r jsonb;
begin
  -- Deshacer el regreso: sigue fuera (la misma salida).
  r := app.fn_deshacer_salida_unidad(pg_temp.k('s1'), 'regreso');
  assert r -> 'cierre' = 'null'::jsonb and not (r ->> 'repetido')::boolean, r::text;
  assert pg_temp.fila(pg_temp.k('o1')) -> 'fuera' ->> 'id' = pg_temp.k('s1')::text;
  assert (app.fn_deshacer_salida_unidad(pg_temp.k('s1'), 'regreso') ->> 'repetido')::boolean;
  -- La salida no se deshace por debajo de un regreso; aquí ya está abierta: se deshace.
  r := app.fn_deshacer_salida_unidad(pg_temp.k('s1'), 'salida');
  assert r ->> 'cierre' = 'deshecho', r::text;
  assert (app.fn_deshacer_salida_unidad(pg_temp.k('s1'), 'salida') ->> 'repetido')::boolean;
  -- No ocurrió: sin marca y fuera del historial.
  assert pg_temp.fila(pg_temp.k('o1')) -> 'fuera' = 'null'::jsonb;
  assert pg_temp.fila(pg_temp.k('o1')) -> 'salidas_unidad' = '[]'::jsonb;
  -- Ya deshecha no regresa ni se reabre.
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'regreso')$q$, pg_temp.k('s1'))) like 'P0001:%';

  -- Una nueva salida y su regreso; con el regreso dentro no se deshace la salida.
  perform pg_temp.guardar('s2', (app.fn_sale_de_unidad(pg_temp.k('o1'), 'HGZ de prueba 1', 'interconsulta', p_guarda_cama => true) ->> 'id')::uuid);
  perform app.fn_regreso_a_unidad(pg_temp.k('o1'));
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'salida')$q$, pg_temp.k('s2')))
         like 'P0001: Ya regresó%';
  -- Una tercera salida abierta: el regreso de la segunda ya no se deshace.
  perform pg_temp.guardar('s3', (app.fn_sale_de_unidad(pg_temp.k('o1'), 'UMAE de prueba', 'procedimiento', p_guarda_cama => true) ->> 'id')::uuid);
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'regreso')$q$, pg_temp.k('s2')))
         like 'P0001: Hubo otra salida después%';
end $$;
-- Pasado el plazo, ni quien lo hizo lo deshace; el jefe tampoco (el plazo es para todos).
reset role;
alter table public.salidas_de_unidad disable trigger fijo;
update public.salidas_de_unidad set creado_en = creado_en - interval '11 minutes', salio_en = salio_en - interval '11 minutes'
 where id = pg_temp.k('s3');
alter table public.salidas_de_unidad enable trigger fijo;
set local role authenticated;
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'salida')$q$, pg_temp.k('s3')))
         like 'P0001: Ya pasó el tiempo%';
end $$;
-- El jefe sí deshace lo de otro dentro del plazo.
select pg_temp.como('00000000-0000-0000-0000-0000000165d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c3');
do $$
begin
  perform app.fn_regreso_a_unidad(pg_temp.k('o1'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000165f1');
do $$
begin
  assert app.fn_deshacer_salida_unidad(pg_temp.k('s3'), 'regreso') -> 'cierre' = 'null'::jsonb;
  assert (select cierre from public.salidas_de_unidad where id = pg_temp.k('s3')) is null;
  -- Umbral de "lleva mucho fuera": solo el jefe, de 1 a 72 h.
  assert app.fn_configurar_alerta_fuera(12) = 12;
  assert (app.config_censo('00000000-0000-0000-0000-0000000165b1') ->> 'fuera_alerta_horas')::integer = 12;
  assert pg_temp.error_de('select app.fn_configurar_alerta_fuera(0)') like '22023:%';
  assert pg_temp.error_de('select app.fn_configurar_alerta_fuera(73)') like '22023:%';
  assert (app.config_censo('00000000-0000-0000-0000-0000000165b2') ->> 'fuera_alerta_horas')::integer = 8;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000165d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c1');
do $$
begin
  assert pg_temp.error_de('select app.fn_configurar_alerta_fuera(10)') like '42501:%';
end $$;

-- ── 5. Egreso estando fuera: la salida se cierra con ese evento ─────────────────
do $$
declare s public.salidas_de_unidad;
begin
  perform pg_temp.egresar(pg_temp.k('o2'), 'traslado');
  select * into s from public.salidas_de_unidad where estancia_id = pg_temp.k('o2');
  assert s.cierre = 'egreso' and s.cerrada_en = (pg_temp.e(pg_temp.k('o2'))).egreso_en, s::text;
  -- Egresado: ni sale ni regresa.
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ', 'estudio')$q$, pg_temp.k('o2'))) like 'P0001:%egresó%';
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s')$q$, pg_temp.k('o2'))) like 'P0001:%egresó%';
  -- Deshacer el egreso: vuelve a estar fuera, con su salida de antes.
  perform app.fn_deshacer_egreso(pg_temp.k('o2'));
  select * into s from public.salidas_de_unidad where estancia_id = pg_temp.k('o2');
  assert s.cierre is null and s.cerrada_en is null, s::text;
  assert pg_temp.fila(pg_temp.k('o2')) -> 'fuera' ->> 'motivo_texto' = 'Hemodiálisis';
  -- Egreso otra vez: el historial lo muestra cerrado por egreso.
  perform pg_temp.egresar(pg_temp.k('o2'), 'alta');
  assert pg_temp.fila(pg_temp.k('o2')) -> 'salidas_unidad' -> 0 ->> 'cierre' = 'egreso';
end $$;

-- ── 6. Otro servicio (B) no ve ni toca nada de A ───────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000165d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c2');
do $$
begin
  assert not exists (select from public.salidas_de_unidad);
  assert pg_temp.error_de(format($q$select app.fn_regreso_a_unidad('%s')$q$, pg_temp.k('o1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ', 'estudio')$q$, pg_temp.k('o1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_salida_unidad('%s', 'salida')$q$, pg_temp.k('s3'))) like 'P0002:%';
  -- Repetir con la clave de una salida de A no la devuelve a B.
  assert pg_temp.error_de(format($q$select app.fn_sale_de_unidad('%s', 'HGZ', 'estudio', null, null, '00000000-0000-0000-0000-00000165c1a1')$q$,
                                 pg_temp.k('o1'))) like 'P0002:%';
end $$;

-- ── 7. Sin escritura directa; no se edita ni se borra ──────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000165d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000165c1');
-- Entrega de guardia: sección "Fuera de la unidad" entre detenidos y laboratorios, con quien está
-- fuera (o1: s3 abierta) y lo que salió y regresó en la guardia (o1: s2), y el umbral del jefe.
do $$
declare g jsonb := app.entrega_de_guardia(); sec jsonb; p jsonb;
begin
  assert (select array_agg(x ->> 'clave' order by o) from jsonb_array_elements(g -> 'secciones') with ordinality s (x, o))
       = array['graves', 'ingresos', 'posoperados', 'programados', 'altas', 'prealtas', 'detenidos', 'fuera',
               'laboratorios'], g::text;
  select x into sec from jsonb_array_elements(g -> 'secciones') x where x ->> 'clave' = 'fuera';
  assert (sec ->> 'umbral_horas')::integer = 12, sec::text;
  assert jsonb_array_length(sec -> 'pacientes') = 1, sec::text;  -- o2 egresó; mi nunca salió
  p := sec -> 'pacientes' -> 0;
  assert p ->> 'estancia_id' = pg_temp.k('o1')::text and p -> 'fuera' ->> 'id' = pg_temp.k('s3')::text, p::text;
  -- 0331: el regreso cuenta en la guardia que se entrega (de las 07:00 del día anterior al corte a
  -- las 07:00 del corte); de 07:00 a 19:00, el de ahora ya es de la siguiente entrega.
  if now() < (select hasta from app.periodo_de_la_entrega()) then
    assert jsonb_array_length(p -> 'salidas_guardia') = 1 and p -> 'salidas_guardia' -> 0 ->> 'id' = pg_temp.k('s2')::text,
           p -> 'salidas_guardia';
  else
    assert jsonb_array_length(p -> 'salidas_guardia') = 0, p -> 'salidas_guardia';
  end if;
end $$;
do $$
begin
  assert (select count(*) from public.salidas_de_unidad where estancia_id = pg_temp.k('o1')) = 3;
  assert pg_temp.error_de(format($q$update public.salidas_de_unidad set destino = 'x' where id = '%s'$q$, pg_temp.k('s3')))
         like '42501:%';
  assert pg_temp.error_de(format($q$delete from public.salidas_de_unidad where id = '%s'$q$, pg_temp.k('s3'))) like '42501:%';
  assert pg_temp.error_de(format($q$insert into public.salidas_de_unidad (unidad_id, servicio_id, estancia_id, destino, motivo, salio_en)
    values ('00000000-0000-0000-0000-0000000165a1', '00000000-0000-0000-0000-0000000165b1', '%s', 'x', 'estudio', now())$q$,
    pg_temp.k('o1'))) like '42501:%';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$update public.salidas_de_unidad set destino = 'x' where id = '%s'$q$, pg_temp.k('s3')))
         like 'P0001:%no se edita%';
  assert pg_temp.error_de(format($q$delete from public.salidas_de_unidad where id = '%s'$q$, pg_temp.k('s3')))
         like 'P0001:%no se borra%';
  -- Una deshecha es final.
  assert pg_temp.error_de(format($q$update public.salidas_de_unidad set cierre = null, cerrada_en = null,
    cierre_registrado_en = null, cerrada_por = null where id = '%s'$q$, pg_temp.k('s1'))) like 'P0001:%deshizo%';
  -- A lo más una abierta por estancia.
  assert (select count(*) from public.salidas_de_unidad where estancia_id = pg_temp.k('o1') and cierre is null) = 1;
  -- Auditada: salida, regreso y deshacer, con quién.
  assert exists (select from auditoria.cambios c where c.tabla = 'public.salidas_de_unidad'
                    and c.registro_id = pg_temp.k('s1') and c.operacion = 'I'
                    and c.personal_declarado_id = '00000000-0000-0000-0000-0000000165c1');
  assert exists (select from auditoria.cambios c where c.tabla = 'public.salidas_de_unidad'
                    and c.registro_id = pg_temp.k('s1') and c.operacion = 'U' and c.despues ->> 'cierre' = 'deshecho');
  assert exists (select from auditoria.cambios c where c.tabla = 'public.salidas_de_unidad'
                    and c.registro_id = pg_temp.k('s2') and c.operacion = 'U' and c.despues ->> 'cierre' = 'regreso');
end $$;

rollback;
