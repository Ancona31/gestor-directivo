-- Pruebas de 0410: «Espera cama» con su lugar (urgencias, recuperación, otro).
--  · Lugar de fábrica: urgencias, sin detalle; el detalle se corrige sin abrir tramo.
--  · Corregir (tramo de menos de 10 min) no abre tramo: el posquirúrgico que se capturó en urgencias
--    queda en recuperación en la MISMA espera del ingreso, y ya no tiene «llegada a urgencias».
--  · Cambiar de lugar de verdad abre un tramo nuevo: el de urgencias termina en el cambio (lo que
--    lee el indicador) y el reloj que se ve corre desde que entró a recuperación. Volver al lugar
--    anterior en 10 min deshace el cambio. Corregir la hora del cambio mueve el fin del anterior.
--  · «Otro» exige el texto; un lugar fuera de la lista se rechaza.
--  · Ocupación y foto diaria: esperando_cama = solo urgencias; recuperación y otro aparte; los tres
--    en la carga real. En un instante pasado, el lugar de ese momento.
--  · Regresar de fuera continúa el mismo lugar; asignar cama cierra la espera de recuperación.
--  · Formatos: la casilla de la cama sabe dónde espera.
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
create or replace function pg_temp.fila(estancia uuid) returns jsonb
language sql as $$ select app.censo_fila(e) from public.estancias e where e.id = estancia $$;
create or replace function pg_temp.abierta(estancia uuid) returns public.esperas_de_cama
language sql as $$ select * from public.esperas_de_cama where estancia_id = estancia and hasta is null $$;
create or replace function pg_temp.tramos(estancia uuid) returns setof public.esperas_de_cama
language sql as $$ select * from public.esperas_de_cama where estancia_id = estancia order by secuencia $$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000410a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000410a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000410b1', '00000000-0000-0000-0000-0000000410a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000410b2', '00000000-0000-0000-0000-0000000410a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000410b1', '00000000-0000-0000-0000-0000000410a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000410b2', '00000000-0000-0000-0000-0000000410a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000410a1', '00000000-0000-0000-0000-0000000410b1', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000410a2', '00000000-0000-0000-0000-0000000410b2', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000410d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000410c1', '00000000-0000-0000-0000-0000000410a1', '00000000-0000-0000-0000-0000000410b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000410c2', '00000000-0000-0000-0000-0000000410a2', '00000000-0000-0000-0000-0000000410b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000410c1', '00000000-0000-0000-0000-0000000410a1', '00000000-0000-0000-0000-0000000410b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000410c2', '00000000-0000-0000-0000-0000000410a2', '00000000-0000-0000-0000-0000000410b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000410b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000410b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000410d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000410d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Columnas, lista cerrada y privilegios ───────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid)', 'EXECUTE');
  assert to_regprocedure('app.fn_espera_cama(uuid, text, timestamptz, boolean)') is null;
  assert not has_table_privilege('authenticated', 'public.esperas_de_cama', 'INSERT, UPDATE, DELETE');
  assert (select attnotnull from pg_attribute where attrelid = 'public.esperas_de_cama'::regclass and attname = 'lugar');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000410d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000410c1');

-- ── 1. De fábrica: urgencias, sin detalle; el detalle no abre tramo ──────────────
do $$
declare a public.esperas_de_cama; f jsonb;
begin
  perform pg_temp.guardar('u1', pg_temp.ingresar('Urgencias', '4100000001', null, interval '5 hours'));
  a := pg_temp.abierta(pg_temp.k('u1'));
  assert a.lugar = 'urgencias' and a.detalle is null and a.origen = 'ingreso', a::text;
  f := pg_temp.fila(pg_temp.k('u1'));
  assert f -> 'espera_cama' ->> 'lugar' = 'urgencias' and f -> 'espera_cama' -> 'detalle' = 'null'::jsonb, f::text;
  assert not (f -> 'espera_cama' ? 'ubicacion'), f::text;
  f := app.fn_espera_cama(pg_temp.k('u1'), 'Camilla 4', p_lugar => 'urgencias');
  assert f ->> 'detalle' = 'Camilla 4' and f ->> 'lugar' = 'urgencias', f::text;
  assert (select count(*) from pg_temp.tramos(pg_temp.k('u1'))) = 1;
  -- Lugar fuera de la lista; «otro» sin texto.
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, null, p_lugar => 'quirofano')$q$, pg_temp.k('u1')))
         like '22023:%Lugar%';
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, '  ', p_lugar => 'otro')$q$, pg_temp.k('u1')))
         like '22023:%Escribe dónde%';
end $$;

-- ── 2. Corregir no es cambiar: el posquirúrgico capturado en urgencias ────────────
do $$
declare a public.esperas_de_cama; f jsonb;
begin
  perform pg_temp.guardar('pq', pg_temp.ingresar('Posquirurgico', '4100000002', null, interval '1 hour'));
  assert (pg_temp.fila(pg_temp.k('pq')) ->> 'llegada_urgencias')::timestamptz = now() - interval '1 hour';
  -- Recién registrado (menos de 10 min): mismo tramo, sigue siendo la espera del ingreso.
  f := app.fn_espera_cama(pg_temp.k('pq'), null, p_lugar => 'recuperacion');
  a := pg_temp.abierta(pg_temp.k('pq'));
  assert a.lugar = 'recuperacion' and a.origen = 'ingreso' and a.desde = now() - interval '1 hour', a::text;
  assert (select count(*) from pg_temp.tramos(pg_temp.k('pq'))) = 1;
  -- No llegó a urgencias: su reloj de meta empieza con el ingreso (y el indicador no lo cuenta).
  f := pg_temp.fila(pg_temp.k('pq'));
  assert f -> 'llegada_urgencias' = 'null'::jsonb and f -> 'espera_cama' ->> 'lugar' = 'recuperacion', f::text;
end $$;

-- ── 3. Cambiar de lugar de verdad: tramo nuevo; el de urgencias termina en el cambio ─
reset role;
alter table public.esperas_de_cama disable trigger fijo;
update public.esperas_de_cama set creado_en = now() - interval '11 minutes' where estancia_id = pg_temp.k('u1');
alter table public.esperas_de_cama enable trigger fijo;
set local role authenticated;
do $$
declare t public.esperas_de_cama[]; f jsonb;
begin
  -- No antes de que empezara la espera.
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, null, now() - interval '6 hours', false, 'recuperacion')$q$,
                                 pg_temp.k('u1'))) like '22023:%antes de que empezara%';
  -- Pasó a recuperación hace 1 h (se anota ahora).
  f := app.fn_espera_cama(pg_temp.k('u1'), null, now() - interval '1 hour', false, 'recuperacion');
  t := array(select x from pg_temp.tramos(pg_temp.k('u1')) x);
  assert cardinality(t) = 2, t::text;
  assert t[1].origen = 'ingreso' and t[1].lugar = 'urgencias' and t[1].cierre = 'lugar'
         and t[1].hasta = now() - interval '1 hour' and t[1].detalle = 'Camilla 4', t[1]::text;
  assert t[2].origen = 'cambio_de_lugar' and t[2].continua_de = t[1].id and t[2].lugar = 'recuperacion'
         and t[2].desde = now() - interval '1 hour' and t[2].hasta is null and t[2].detalle is null, t[2]::text;
  -- En urgencias estuvo 4 h (lo que lee el indicador: la espera del ingreso en urgencias).
  assert app.espera_duracion(t[1]) = interval '4 hours';
  -- Lo que se ve: recuperación, desde hace 1 h; la llegada a urgencias no cambia.
  f := pg_temp.fila(pg_temp.k('u1'));
  assert f -> 'espera_cama' ->> 'lugar' = 'recuperacion'
         and (f -> 'espera_cama' ->> 'desde')::timestamptz = now() - interval '1 hour', f::text;
  assert (f ->> 'llegada_urgencias')::timestamptz = now() - interval '5 hours', f::text;
  -- Solo el detalle: mismo tramo.
  perform app.fn_espera_cama(pg_temp.k('u1'), 'Cubículo 2');
  assert (select count(*) from pg_temp.tramos(pg_temp.k('u1'))) = 2;
  assert (pg_temp.abierta(pg_temp.k('u1'))).detalle = 'Cubículo 2';
  -- Corregir la hora del cambio (fue hace 90 min): el tramo de urgencias termina ahí.
  f := app.fn_espera_cama(pg_temp.k('u1'), 'Cubículo 2', now() - interval '90 minutes');
  assert (f ->> 'desde')::timestamptz = now() - interval '90 minutes', f::text;
  assert (select hasta from public.esperas_de_cama where id = t[1].id) = now() - interval '90 minutes';
  -- Volver al lugar anterior en 10 min deshace el cambio: el tramo nuevo queda en cero.
  f := app.fn_espera_cama(pg_temp.k('u1'), 'Camilla 4', p_lugar => 'urgencias');
  assert f ->> 'id' = t[1].id::text and f ->> 'lugar' = 'urgencias', f::text;
  assert (pg_temp.abierta(pg_temp.k('u1'))).id = t[1].id;
  assert (select hasta = desde and cierre = 'lugar' from public.esperas_de_cama where id = t[2].id);
  assert (pg_temp.fila(pg_temp.k('u1')) -> 'espera_cama' ->> 'desde')::timestamptz = now() - interval '5 hours';
  -- Y otra vez a recuperación (ahora): tramo nuevo.
  perform app.fn_espera_cama(pg_temp.k('u1'), null, p_lugar => 'recuperacion');
  assert (pg_temp.abierta(pg_temp.k('u1'))).origen = 'cambio_de_lugar';
  assert (select count(*) from pg_temp.tramos(pg_temp.k('u1'))) = 3;
end $$;

-- ── 4. Ocupación y foto: esperando_cama es solo urgencias ──────────────────────
do $$
declare o record; v jsonb;
begin
  perform pg_temp.guardar('ot', pg_temp.ingresar('Otro lugar', '4100000003', null, interval '30 minutes'));
  perform app.fn_espera_cama(pg_temp.k('ot'), 'UCI', p_lugar => 'otro');
  perform pg_temp.guardar('ur', pg_temp.ingresar('Urg dos', '4100000004', null, interval '3 hours'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Piso', '4100000005', '101'));
  -- u1 (recuperación), pq (recuperación), ot (otro), ur (urgencias), p1 (piso).
  select * into o from app.ocupacion_en('00000000-0000-0000-0000-0000000410b1', 'infinity');
  assert (o.pacientes, o.en_cama_propia, o.esperando_cama, o.esperando_recuperacion, o.esperando_otro_lugar)
         = (5, 1, 1, 2, 1), o::text;
  assert o.carga_real = 5 and o.camas_propias_ocupadas = 1, o::text;
  select to_jsonb(x) into v from app.ocupacion_servicio('00000000-0000-0000-0000-0000000410b1') x;
  assert (v ->> 'en_espera_cama')::int = 1 and (v ->> 'en_espera_recuperacion')::int = 2
         and (v ->> 'en_espera_otro_lugar')::int = 1, v::text;
  -- Hace 2 h: u1 estaba en urgencias (y ur también); pq no había ingresado.
  select * into o from app.ocupacion_en('00000000-0000-0000-0000-0000000410b1', now() - interval '2 hours');
  assert (o.pacientes, o.esperando_cama, o.esperando_recuperacion, o.esperando_otro_lugar) = (2, 2, 0, 0), o::text;
end $$;
reset role;
do $$
declare f public.fotos_ocupacion; hoy date := app.fecha_local(now(), app.zona_horaria_servicio('00000000-0000-0000-0000-0000000410b1'));
begin
  perform app.guardar_foto_ocupacion('00000000-0000-0000-0000-0000000410b1', hoy, false);
  select * into f from public.fotos_ocupacion where servicio_id = '00000000-0000-0000-0000-0000000410b1' and fecha = hoy;
  assert (f.esperando_cama, f.esperando_recuperacion, f.esperando_otro_lugar, f.pacientes, f.carga_real)
         = (1, 2, 1, 5, 5), f::text;
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000410d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000410c1');

-- ── 5. Fuera y de regreso: mismo lugar; con cama, la espera de recuperación se cierra ─
do $$
declare a public.esperas_de_cama; d jsonb;
begin
  -- Formatos: la casilla de la cama sabe dónde espera.
  d := app.fn_datos_formato(pg_temp.k('pq'));
  assert d -> 'estancia' ->> 'espera_lugar' = 'recuperacion' and d -> 'estancia' -> 'cama' = 'null'::jsonb, d::text;
  assert app.fn_datos_formato(pg_temp.k('p1')) -> 'estancia' -> 'espera_lugar' = 'null'::jsonb;
  perform app.fn_sale_de_unidad(pg_temp.k('pq'), 'HGZ de prueba', 'estudio', null, now() - interval '20 minutes', null, null);
  perform app.fn_regreso_a_unidad(pg_temp.k('pq'), now() - interval '5 minutes');
  a := pg_temp.abierta(pg_temp.k('pq'));
  assert a.origen = 'regreso_fuera' and a.lugar = 'recuperacion', a::text;
  perform app.fn_cambiar_cama(pg_temp.k('pq'), '102');
  a := (select x from pg_temp.tramos(pg_temp.k('pq')) x order by x.secuencia desc limit 1);
  assert a.cierre = 'cama' and a.cama = '102' and a.lugar = 'recuperacion', a::text;
  assert pg_temp.abierta(pg_temp.k('pq')) is null;
end $$;

-- ── 6. La vecina no ve ni toca nada ───────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000410d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000410c2');
do $$
declare o record;
begin
  assert not exists (select from public.esperas_de_cama);
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, null, p_lugar => 'urgencias')$q$,
                                 pg_temp.k('u1'))) like 'P0002:%';
  select * into o from app.ocupacion_en('00000000-0000-0000-0000-0000000410b1', 'infinity');
  assert o.pacientes = 0 and o.esperando_recuperacion = 0, o::text;
  perform pg_temp.guardar('b1', pg_temp.ingresar('Be', '4100000099'));
  perform app.fn_espera_cama(pg_temp.k('b1'), null, p_lugar => 'recuperacion');
  assert (select count(*) from public.esperas_de_cama) = 1;
end $$;
reset role;
do $$
begin
  -- Nada de A cambió con la sesión de B.
  assert (select lugar from public.esperas_de_cama where estancia_id = pg_temp.k('u1') and hasta is null) = 'recuperacion';
  assert (select count(*) from public.esperas_de_cama where servicio_id = '00000000-0000-0000-0000-0000000410b1') = 7;
  assert (select (lugar, origen) from public.esperas_de_cama where estancia_id = pg_temp.k('b1'))
         = ('recuperacion'::text, 'ingreso'::text);
end $$;
rollback;
