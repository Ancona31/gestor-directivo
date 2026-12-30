-- Pruebas de 0193: pacientes del servicio esperando cama (Urgencias). La espera se abre y se cierra
-- sola desde la estancia; su ubicación ("URG" de fábrica, texto libre corto) no es una cama (no
-- choca con la cama única); la hora de llegada no es futura ni de hace más de 72 h; al tener cama
-- (del servicio o prestada) se cierra guardando cuánto duró; salir de la unidad la pausa y regresar
-- sin cama la reabre con su hora; deshacer (10 min) la reabre; egreso y pase a otro servicio la
-- cierran; umbral del jefe; fila del censo; sin escritura directa; la unidad vecina no ve ni toca.
-- (0242: regresar de fuera abre un tramo nuevo que continúa al anterior; ver 242_esperas_por_tramo.)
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
create or replace function pg_temp.ultima(estancia uuid) returns public.esperas_de_cama
language sql as $$ select * from public.esperas_de_cama where estancia_id = estancia order by secuencia desc limit 1 $$;
create or replace function pg_temp.cuantas(estancia uuid) returns bigint
language sql as $$ select count(*) from public.esperas_de_cama where estancia_id = estancia $$;

-- ── Datos: dos unidades, cada una con su servicio y sus camas ───────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000182a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000182a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000182b1', '00000000-0000-0000-0000-0000000182a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000182b2', '00000000-0000-0000-0000-0000000182a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000182b1', '00000000-0000-0000-0000-0000000182a1', 2, '{}'),
  ('00000000-0000-0000-0000-0000000182b2', '00000000-0000-0000-0000-0000000182a2', 2, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000182a1', '00000000-0000-0000-0000-0000000182b1', (100 + n)::text, n
    from generate_series(1, 2) n;
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000182a2', '00000000-0000-0000-0000-0000000182b2', (100 + n)::text, n
    from generate_series(1, 2) n;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000182f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000182d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000182e1', '00000000-0000-0000-0000-0000000182a1',
   '00000000-0000-0000-0000-0000000182b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000182f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000182c1', '00000000-0000-0000-0000-0000000182a1', '00000000-0000-0000-0000-0000000182b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000182c2', '00000000-0000-0000-0000-0000000182a2', '00000000-0000-0000-0000-0000000182b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000182c1', '00000000-0000-0000-0000-0000000182a1', '00000000-0000-0000-0000-0000000182b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000182c2', '00000000-0000-0000-0000-0000000182a2', '00000000-0000-0000-0000-0000000182b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000182b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000182b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000182d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000182d2', null, null)).id;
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

-- ── 0. Tabla y privilegios ─────────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.esperas_de_cama'::regclass);
  assert has_table_privilege('authenticated', 'public.esperas_de_cama', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.esperas_de_cama', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', 'public.esperas_de_cama', 'SELECT');
  assert not has_table_privilege('service_role', 'public.esperas_de_cama', 'DELETE, TRUNCATE');
  assert has_function_privilege('authenticated', 'app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.sincronizar_espera_cama(uuid, timestamptz, timestamptz, text)', 'EXECUTE');
  assert (app.censo_valores_de_fabrica() ->> 'espera_cama_alerta_horas')::integer = 8;
  assert (app.config_censo('00000000-0000-0000-0000-0000000182b1') ->> 'espera_cama_alerta_horas')::integer = 8;
  assert app.umbral_espera_cama('00000000-0000-0000-0000-0000000182b1') = 8;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000182d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000182c1');

-- ── 1. Ingreso sin cama: espera en URG desde su ingreso; URG no es una cama ─────
do $$
declare a public.esperas_de_cama; f jsonb;
begin
  perform pg_temp.guardar('u1', pg_temp.ingresar('Uno', '1820000001', null, interval '19 hours'));
  perform pg_temp.guardar('u2', pg_temp.ingresar('Dos', '1820000002', null, interval '1 hour'));
  perform pg_temp.guardar('u3', pg_temp.ingresar('Tres', '1820000003', null, interval '30 minutes'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Piso', '1820000004', '101'));
  a := pg_temp.abierta(pg_temp.k('u1'));
  assert a.lugar = 'urgencias' and a.detalle is null and a.desde = (pg_temp.e(pg_temp.k('u1'))).ingreso_en, a::text;
  -- Varios en "URG" a la vez: no es una cama.
  assert (select count(*) from public.esperas_de_cama where hasta is null) = 3;
  assert pg_temp.abierta(pg_temp.k('p1')) is null;
  -- La fila del censo la trae.
  f := pg_temp.fila(pg_temp.k('u1'));
  assert f -> 'espera_cama' ->> 'lugar' = 'urgencias' and f -> 'espera_cama' -> 'detalle' = 'null'::jsonb and f -> 'cama' = 'null'::jsonb, f::text;
  assert pg_temp.fila(pg_temp.k('p1')) -> 'espera_cama' = 'null'::jsonb;

  -- Ubicación y hora de llegada (un toque + texto).
  f := app.fn_espera_cama(pg_temp.k('u2'), '  Pasillo   1 ', now() - interval '3 hours');
  assert f ->> 'detalle' = 'Pasillo 1' and (f ->> 'desde')::timestamptz = now() - interval '3 hours', f::text;
  assert app.fn_espera_cama(pg_temp.k('u3'), 'Cama 10 de choque') ->> 'detalle' = 'Cama 10 de choque';
  -- Cambiar solo dónde espera conserva su hora de llegada.
  assert (app.fn_espera_cama(pg_temp.k('u2'), 'Pasillo 1') ->> 'desde')::timestamptz = now() - interval '3 hours';
  assert app.fn_espera_cama(pg_temp.k('u3'), '   ') -> 'detalle' = 'null'::jsonb;
  assert app.fn_espera_cama(pg_temp.k('u3'), 'URG') -> 'detalle' = 'null'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_espera_cama('%s', 'URG', now() + interval '1 hour')$q$, pg_temp.k('u2')))
         like '22023:%después de ahora%';
  assert pg_temp.error_de(format($q$select app.fn_espera_cama('%s', 'URG', now() - interval '73 hours')$q$, pg_temp.k('u2')))
         like '22023:%72 horas%';
  assert pg_temp.error_de(format($q$select app.fn_espera_cama('%s', 'URG')$q$, pg_temp.k('p1')))
         like 'P0001: No está esperando cama%';
  -- Desde 0500 el detalle de urgencias admite hasta 20 caracteres (antes se recortaba a 40).
  assert pg_temp.error_de(format($q$select app.fn_espera_cama('%s', repeat('x', 41))$q$, pg_temp.k('u3')))
         like '22023:%hasta 20 caracteres%';
  perform app.fn_espera_cama(pg_temp.k('u3'));
  -- Hora de llegada: anotada = exacta; "no se sabe" = desde el ingreso, marcada aproximada (0195).
  assert (app.fn_espera_cama(pg_temp.k('u2'), 'Pasillo 1') ->> 'aproximada')::boolean = false;
  f := app.fn_espera_cama(pg_temp.k('u3'), null, null, true);
  assert (f ->> 'aproximada')::boolean and (f ->> 'desde')::timestamptz = (pg_temp.e(pg_temp.k('u3'))).ingreso_en, f::text;
  assert (pg_temp.fila(pg_temp.k('u3')) -> 'espera_cama' ->> 'aproximada')::boolean;
  -- Cambiar solo dónde espera no la vuelve exacta; anotar la hora, sí.
  assert (app.fn_espera_cama(pg_temp.k('u3'), 'Pasillo 2') ->> 'aproximada')::boolean;
  f := app.fn_espera_cama(pg_temp.k('u3'), null, now() - interval '40 minutes');
  assert not (f ->> 'aproximada')::boolean and (f ->> 'desde')::timestamptz = now() - interval '40 minutes', f::text;
  assert pg_temp.error_de(format($q$select app.fn_espera_cama('%s', 'URG', now() - interval '1 hour', true)$q$, pg_temp.k('u3')))
         like '22023:%no ambas%';
  perform app.fn_espera_cama(pg_temp.k('u3'));
end $$;

-- ── 2. Sube a piso: se cierra guardando cuánto duró; deshacer la reabre ────────
do $$
declare a public.esperas_de_cama; id1 uuid;
begin
  id1 := (pg_temp.abierta(pg_temp.k('u1'))).id;
  perform app.fn_cambiar_cama(pg_temp.k('u1'), '102');
  a := pg_temp.ultima(pg_temp.k('u1'));
  assert a.id = id1 and a.cierre = 'cama' and a.cama = '102' and a.hasta = now(), a::text;
  assert a.hasta - a.desde between interval '18 hours 59 minutes' and interval '19 hours 1 minute', a::text;
  assert a.cerrada_por = '00000000-0000-0000-0000-0000000182c1';
  assert pg_temp.fila(pg_temp.k('u1')) -> 'espera_cama' = 'null'::jsonb;
  -- Deshacer (vuelve a en espera dentro de 10 min): la misma espera, con su hora.
  perform app.fn_cambiar_cama(pg_temp.k('u1'), null);
  a := pg_temp.abierta(pg_temp.k('u1'));
  assert a.id = id1 and a.cierre is null and a.cama is null, a::text;
  assert pg_temp.cuantas(pg_temp.k('u1')) = 1;
  -- Cama prestada (escrita, fuera del catálogo): también cierra la espera.
  perform app.fn_cambiar_cama(pg_temp.k('u1'), 'MI-214');
  assert (pg_temp.ultima(pg_temp.k('u1'))).cierre = 'cama' and (pg_temp.ultima(pg_temp.k('u1'))).cama = 'MI-214';
end $$;
-- Pasados 10 minutos, volver a quedar sin cama es una espera nueva.
reset role;
alter table public.esperas_de_cama disable trigger fijo;
update public.esperas_de_cama set hasta = hasta - interval '11 minutes', desde = desde - interval '11 minutes',
       cierre_registrado_en = cierre_registrado_en - interval '11 minutes'  -- (0242: el plazo se mide con él)
 where estancia_id = pg_temp.k('u1');
alter table public.esperas_de_cama enable trigger fijo;
set local role authenticated;
do $$
begin
  perform app.fn_cambiar_cama(pg_temp.k('u1'), null);
  assert pg_temp.cuantas(pg_temp.k('u1')) = 2 and (pg_temp.abierta(pg_temp.k('u1'))).desde = now();
end $$;

-- ── 3. Fuera de la unidad la pausa; regresar sin cama la reabre con su hora ────
do $$
declare a public.esperas_de_cama; id2 uuid; desde2 timestamptz;
begin
  a := pg_temp.abierta(pg_temp.k('u2'));
  id2 := a.id; desde2 := a.desde;
  perform app.fn_sale_de_unidad(pg_temp.k('u2'), 'HGZ de prueba', 'estudio');
  a := pg_temp.ultima(pg_temp.k('u2'));
  assert a.cierre = 'fuera' and pg_temp.abierta(pg_temp.k('u2')) is null, a::text;
  perform app.fn_regreso_a_unidad(pg_temp.k('u2'));
  -- (0242) Regresar sin cama abre un tramo nuevo que continúa al anterior (el tiempo fuera no
  -- cuenta como espera); lo que se ve sigue contando desde su hora y en su lugar.
  a := pg_temp.abierta(pg_temp.k('u2'));
  assert a.id <> id2 and a.continua_de = id2 and a.origen = 'regreso_fuera' and a.detalle = 'Pasillo 1', a::text;
  assert (pg_temp.fila(pg_temp.k('u2')) -> 'espera_cama' ->> 'desde')::timestamptz = desde2;
  -- Con cama que se libera al salir (0191): al regresar sin cama libre, espera nueva desde el regreso.
  perform app.fn_sale_de_unidad(pg_temp.k('p1'), 'HGZ de prueba', 'estudio', null, now() - interval '20 minutes',
                                null, false);
  assert pg_temp.abierta(pg_temp.k('p1')) is null, 'fuera no espera cama';
  perform pg_temp.guardar('p2', pg_temp.ingresar('Toma', '1820000005', '101'));
  perform app.fn_regreso_a_unidad(pg_temp.k('p1'), now() - interval '5 minutes', null, null, true);
  a := pg_temp.abierta(pg_temp.k('p1'));
  assert a.lugar = 'urgencias' and a.detalle is null and a.desde = now() - interval '5 minutes', a::text;
end $$;

-- ── 3b. Llegada a urgencias (0194): cadera que espera 30 h y sube a piso conserva su reloj ──
do $$
declare llegada timestamptz;
begin
  perform pg_temp.guardar('cx', pg_temp.ingresar('Cadera', '1820000006', null, interval '30 hours'));
  llegada := (pg_temp.e(pg_temp.k('cx'))).ingreso_en;
  assert (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_urgencias')::timestamptz = llegada;
  assert not (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_aproximada')::boolean;
  -- No se sabe la hora: desde el ingreso, aproximada (0195).
  perform app.fn_espera_cama(pg_temp.k('cx'), null, null, true);
  assert (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_aproximada')::boolean;
  assert (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_urgencias')::timestamptz = llegada;
  -- Llegó antes de que lo ingresaran: la hora anotada.
  perform app.fn_espera_cama(pg_temp.k('cx'), null, now() - interval '31 hours');
  llegada := now() - interval '31 hours';
  assert (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_urgencias')::timestamptz = llegada;
  assert not (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_aproximada')::boolean;
  -- Sube a piso: la espera se cierra y la llegada se conserva (el reloj no se reinicia).
  perform app.fn_cambiar_cama(pg_temp.k('cx'), 'MI-30');
  assert pg_temp.fila(pg_temp.k('cx')) -> 'espera_cama' = 'null'::jsonb;
  assert (pg_temp.fila(pg_temp.k('cx')) ->> 'llegada_urgencias')::timestamptz = llegada;
  -- Una espera posterior (cambio a "en espera" más tarde) no es la llegada.
  perform pg_temp.guardar('p3', pg_temp.ingresar('Con cama', '1820000007', 'MI-31'));
  assert pg_temp.fila(pg_temp.k('p3')) -> 'llegada_urgencias' = 'null'::jsonb;
  perform app.fn_cambiar_cama(pg_temp.k('p3'), null);
  assert pg_temp.fila(pg_temp.k('p3')) -> 'llegada_urgencias' = 'null'::jsonb;
end $$;

-- ── 4. Egreso y pase a otro servicio la cierran; deshacer el egreso la reabre ──
do $$
declare a public.esperas_de_cama;
begin
  perform pg_temp.egresar(pg_temp.k('u3'), 'alta');
  a := pg_temp.ultima(pg_temp.k('u3'));
  assert a.cierre = 'egreso' and a.cama is null, a::text;
  perform app.fn_deshacer_egreso(pg_temp.k('u3'));
  assert (pg_temp.abierta(pg_temp.k('u3'))).id = a.id;
  perform app.fn_pasa_a_otro_servicio(pg_temp.k('u3'), 'Medicina Interna', 'Manejo conjunto', false, 'MI-9');
  assert (pg_temp.ultima(pg_temp.k('u3'))).cierre = 'otro_servicio';
  -- Regresa a Ortopedia en espera: espera nueva (el pase duró poco: la misma, con su hora).
  perform app.fn_regresa_ortopedia(pg_temp.k('u3'), null);
  assert (pg_temp.abierta(pg_temp.k('u3'))).id = a.id;
end $$;

-- ── 5. Umbral del jefe ─────────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de('select app.fn_configurar_alerta_espera_cama(10)') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000182f1');
do $$
begin
  assert app.fn_configurar_alerta_espera_cama(12) = 12;
  assert app.umbral_espera_cama('00000000-0000-0000-0000-0000000182b1') = 12;
  assert app.umbral_espera_cama('00000000-0000-0000-0000-0000000182b2') = 8;
  assert (app.config_censo('00000000-0000-0000-0000-0000000182b1') ->> 'espera_cama_alerta_horas')::integer = 12;
  assert pg_temp.error_de('select app.fn_configurar_alerta_espera_cama(0)') like '22023:%';
  assert pg_temp.error_de('select app.fn_configurar_alerta_espera_cama(73)') like '22023:%';
  assert (app.config_censo('00000000-0000-0000-0000-0000000182b2') ->> 'espera_cama_alerta_horas')::integer = 8;
end $$;

-- ── 6. La vecina (unidad B) no ve ni toca nada de A ─────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000182d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000182c2');
do $$
begin
  assert not exists (select from public.esperas_de_cama);
  assert pg_temp.error_de(format($q$select app.fn_espera_cama('%s', 'Pasillo 2')$q$, pg_temp.k('u2'))) like 'P0002:%';
  -- Su propio paciente sin cama tiene su propia espera, también en "URG".
  perform pg_temp.guardar('b1', pg_temp.ingresar('Be', '1820000099'));
  assert (select count(*) from public.esperas_de_cama) = 1;
  assert (pg_temp.abierta(pg_temp.k('b1'))).lugar = 'urgencias';
end $$;

-- ── 7. Sin escritura directa; no se borra; auditada ────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000182d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000182c1');
do $$
begin
  assert pg_temp.error_de(format($q$update public.esperas_de_cama set detalle = 'x' where estancia_id = '%s'$q$,
                                 pg_temp.k('u2'))) like '42501:%';
  assert pg_temp.error_de($q$insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde)
    values ('00000000-0000-0000-0000-0000000182a1', '00000000-0000-0000-0000-0000000182b1', gen_random_uuid(), now())$q$)
         like '42501:%';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$delete from public.esperas_de_cama where estancia_id = '%s'$q$, pg_temp.k('u2')))
         like 'P0001:%no se borra%';
  assert pg_temp.error_de(format($q$update public.esperas_de_cama set estancia_id = '%s' where estancia_id = '%s'$q$,
                                 pg_temp.k('u1'), pg_temp.k('u2'))) like 'P0001:%';
  assert exists (select from auditoria.cambios c where c.tabla = 'public.esperas_de_cama'
                    and c.operacion = 'U' and c.despues ->> 'detalle' = 'Pasillo 1'
                    and c.personal_declarado_id = '00000000-0000-0000-0000-0000000182c1');
end $$;

rollback;
