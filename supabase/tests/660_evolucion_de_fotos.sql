-- Pruebas de 0660 (f1; Ángel, 6 dic): evolución de las fotos de un pendiente y espacio para fotos.
-- 1. Espacio: de fábrica 150 archivos y 60 MB por internamiento, impuesto por la base (el archivo 150
--    entra, el 151 no; 60 MB entran, un byte más no). El jefe lo amplía para su servicio (el residente
--    no); la regla de migración sube a 150 a quien tenía guardado el 30 de fábrica y respeta lo
--    personalizado.
-- 2. La evolución: una serie diaria con foto, con un día sin foto (no realizada), trae todas sus
--    vueltas en orden con su día de guardia y «Día N»; el día sin foto viene sin fotos (hueco); una
--    foto anulada deja hueco; una serie sin foto ni fotos no viene.
-- 3. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora: los instantes salen de los periodos que nacieron.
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
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_requiere_protocolo => false,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_ingreso_en => now() - interval '2 days',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.al_dia(servicio uuid, en timestamptz) returns integer
language sql security definer as $$ select app.series_al_dia_en(servicio, en) $$;
create or replace function pg_temp.vuelta(serie uuid, n integer) returns public.pendiente_serie_vueltas
language sql security definer as $$ select * from public.pendiente_serie_vueltas where serie_id = serie and numero = n $$;
create or replace function pg_temp.dia(servicio uuid, en timestamptz) returns date
language sql security definer as $$ select app.dia_de_guardia_de(servicio, en) $$;
create or replace function pg_temp.cuota(servicio uuid) returns text
language sql security definer as $$
  select (c ->> 'adjuntos_max_por_estancia') || '/' || (c ->> 'adjuntos_mb_por_estancia') from app.config_censo(servicio) c
$$;
create or replace function pg_temp.confirmar_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set subido_en = now(), sha256 = sha256(archivo::text::bytea) where id = archivo;
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.anular_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set anulado_en = now(), anulado_motivo = 'Foto de prueba anulada' where id = archivo;
  set local session_replication_role = origin;
end $$;
-- Un documento chico (como la foto recortada en PDF de la app).
create or replace function pg_temp.reservar(e uuid, bytes bigint, pendiente uuid default null) returns jsonb
language sql as $$
  select app.fn_reservar_adjunto(e, 'documento', 'application/pdf', bytes, p_titulo => 'Evidencia de prueba',
                                 p_paginas => 1, p_pendiente => pendiente)
$$;
create or replace function pg_temp.foto(e uuid, pendiente uuid) returns uuid
language plpgsql as $$
declare a uuid;
begin
  a := (pg_temp.reservar(e, 90000, pendiente) ->> 'archivo_id')::uuid;
  perform pg_temp.confirmar_foto(a);
  return a;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1) y Res Uno (c1/d1).
-- Unidad B (…a2/b2, Ciudad de México): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000660a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000660a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000660b1', '00000000-0000-0000-0000-0000000660a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000660b2', '00000000-0000-0000-0000-0000000660a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000660b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000660f1', false), ('00000000-0000-0000-0000-0000000660f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000660d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000660e1', '00000000-0000-0000-0000-0000000660a1',
   '00000000-0000-0000-0000-0000000660b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000660f1'),
  ('00000000-0000-0000-0000-0000000660e2', '00000000-0000-0000-0000-0000000660a2',
   '00000000-0000-0000-0000-0000000660b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000660f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000660c1', '00000000-0000-0000-0000-0000000660a1', '00000000-0000-0000-0000-0000000660b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000660c9', '00000000-0000-0000-0000-0000000660a2', '00000000-0000-0000-0000-0000000660b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000660c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000660b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000660b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000660d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000660d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k, t to authenticated;

-- ── 0. Estructura y privilegios ─────────────────────────────────────────────────
do $$
begin
  assert (app.censo_valores_de_fabrica() ->> 'adjuntos_max_por_estancia')::int = 150;
  assert (app.censo_valores_de_fabrica() ->> 'adjuntos_mb_por_estancia')::int = 60;
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b1') = '150/60';
  assert has_function_privilege('authenticated', 'app.evolucion_de_fotos(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.evolucion_de_fotos(uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.evolucion_de_fotos(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_configurar_cuota_adjuntos(integer, integer)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_configurar_cuota_adjuntos(integer, integer)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.cuota_de_fabrica_al_dia()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.cuota_de_fabrica_al_dia()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000660d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c9');
select pg_temp.como('00000000-0000-0000-0000-0000000660d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c1');

-- ── 1a. La cuota de fábrica: el archivo 150 entra, el 151 no ─────────────────────
do $$
declare e uuid; r jsonb;
begin
  e := pg_temp.guardar('q', pg_temp.ingresar('Cuota', '6600000001'));
  for i in 1 .. 150 loop
    r := pg_temp.reservar(e, 1000);
    perform pg_temp.confirmar_foto((r ->> 'archivo_id')::uuid);  -- ya subidas: sin terminar solo caben 60 por persona (1541)
  end loop;
  assert (r #>> '{cuota,archivos}')::int = 150 and (r #>> '{cuota,max_archivos}')::int = 150, r;
  assert pg_temp.pista_de(format('select pg_temp.reservar(%L, 1000)', e)) = '22023: cuota_adjuntos';
  assert pg_temp.error_de(format('select pg_temp.reservar(%L, 1000)', e)) like '%150 archivos, 60 MB%';
end $$;

-- ── 1b. Los 60 MB: entran justos, un byte más no ───────────────────────────────
do $$
declare e uuid;
begin
  e := pg_temp.guardar('m', pg_temp.ingresar('Megas', '6600000002'));
  for i in 1 .. 6 loop
    perform pg_temp.reservar(e, 10485760);
  end loop;
  assert pg_temp.pista_de(format('select pg_temp.reservar(%L, 1)', e)) = '22023: cuota_adjuntos';
end $$;

-- ── 1c. El jefe amplía el espacio de su servicio; el residente no ─────────────────
do $$
begin
  assert pg_temp.error_de('select app.fn_configurar_cuota_adjuntos(200, 60)') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000660f1');
do $$
declare r jsonb;
begin
  assert pg_temp.error_de('select app.fn_configurar_cuota_adjuntos(501, 60)') like '22023:%';
  assert pg_temp.error_de('select app.fn_configurar_cuota_adjuntos(150, 0)') like '22023:%';
  r := app.fn_configurar_cuota_adjuntos(160, 70);
  assert r = '{"archivos": 160, "mb": 70}'::jsonb, r;
  -- El 151 ya entra (y el 1 MB extra del otro paciente también).
  perform pg_temp.reservar(pg_temp.k('q'), 1000);
  perform pg_temp.reservar(pg_temp.k('m'), 1048576);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000660d1');
reset role;
do $$
begin
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b1') = '160/70';
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b2') = '150/60', 'la vecina no cambió';
  -- La regla de migración: quien tenía guardado el 30 de fábrica recibe 150; lo personalizado se queda.
  update public.configuracion_servicio set banderas = '{"censo": {"adjuntos_max_por_estancia": 30}}'
   where servicio_id = '00000000-0000-0000-0000-0000000660b2';
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b2') = '30/60';
  assert app.cuota_de_fabrica_al_dia() >= 1;
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b2') = '150/60';
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b1') = '160/70', 'lo personalizado no se toca';
  assert app.cuota_de_fabrica_al_dia() = 0, 'idempotente';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000660d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c1');

-- ── 2. La evolución: una serie diaria con foto y un día sin foto ─────────────────
do $$
declare e uuid; r jsonb; v public.pendiente_serie_vueltas;
begin
  e := pg_temp.guardar('e', pg_temp.ingresar('Evolucion', '6600000003'));
  r := app.fn_serie_crear(e, 'curacion', p_frecuencia => 'diario', p_exige_foto => true, p_clave => gen_random_uuid());
  perform pg_temp.guardar('cur', (r ->> 'serie_id')::uuid);
  perform pg_temp.guardar('v1', (r ->> 'pendiente_id')::uuid);
  -- Una serie sin foto (transfundir diario) y un pendiente suelto: no son de la evolución.
  r := app.fn_serie_crear(e, 'transfundir', 'Transfundir 1 PG', p_frecuencia => 'diario', p_clave => gen_random_uuid());
  perform pg_temp.guardar('sin_foto', (r ->> 'serie_id')::uuid);
  -- Día 1: con foto.
  perform pg_temp.guardar('f1', pg_temp.foto(e, pg_temp.k('v1')));
  perform app.fn_decidir_pendiente(pg_temp.k('v1'), 'hecho', 'Bordes afrontados');
  v := pg_temp.vuelta(pg_temp.k('cur'), 1);
  assert v.resultado = 'hecha', v::text;
  perform pg_temp.guardar_t('t0', v.periodo_hasta);
end $$;
reset role;
-- Día 2 pasa sin foto (no realizada) y nace el 3.
select pg_temp.al_dia('00000000-0000-0000-0000-0000000660b1', pg_temp.t('t0') + interval '5 minutes');
select pg_temp.al_dia('00000000-0000-0000-0000-0000000660b1', pg_temp.t('t0') + interval '1 day 5 minutes');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000660d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c1');
do $$
declare e uuid := pg_temp.k('e'); v public.pendiente_serie_vueltas;
begin
  v := pg_temp.vuelta(pg_temp.k('cur'), 2);
  assert v.resultado = 'no_realizada', v::text;
  v := pg_temp.vuelta(pg_temp.k('cur'), 3);
  assert v.resultado is null, v::text;
  perform pg_temp.guardar('v3', v.pendiente_id);
  -- Día 3: dos fotos (se tomó otra), y hecha.
  perform pg_temp.foto(e, v.pendiente_id);
  perform pg_temp.guardar('f3b', pg_temp.foto(e, v.pendiente_id));
  perform app.fn_resolver_pendiente(v.pendiente_id);
end $$;
reset role;
select pg_temp.al_dia('00000000-0000-0000-0000-0000000660b1', pg_temp.t('t0') + interval '2 days 5 minutes');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000660d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c1');
do $$
declare ev jsonb; s jsonb; vs jsonb; d date;
begin
  ev := app.evolucion_de_fotos(pg_temp.k('e'));
  assert (ev ->> 'hoy')::date = pg_temp.dia('00000000-0000-0000-0000-0000000660b1', now()), ev ->> 'hoy';
  assert ev ->> 'zona' = 'America/Merida', ev ->> 'zona';
  assert jsonb_array_length(ev -> 'series') = 1, 'solo la que pide foto: ' || (ev -> 'series')::text;
  s := ev -> 'series' -> 0;
  assert s ->> 'id' = pg_temp.k('cur')::text and s ->> 'nombre' is not null and (s ->> 'exige_foto')::boolean, s;
  vs := s -> 'vueltas';
  assert jsonb_array_length(vs) = 4, vs;
  -- En orden, con su día de guardia y «Día N».
  d := (vs -> 0 ->> 'dia')::date;
  assert d = pg_temp.dia('00000000-0000-0000-0000-0000000660b1', (vs -> 0 ->> 'desde')::timestamptz);
  for i in 0 .. 3 loop
    assert (vs -> i ->> 'dia_n')::int = i + 1 and (vs -> i ->> 'dia')::date = d + i
       and (vs -> i ->> 'numero')::int = i + 1, vs -> i;
  end loop;
  -- Día 1: su foto, quién y su nota.
  assert jsonb_array_length(vs -> 0 -> 'fotos') = 1 and vs -> 0 ->> 'resultado' = 'hecha'
     and vs -> 0 #>> '{por,nombre}' = 'Res Uno Prueba' and vs -> 0 ->> 'nota' = 'Bordes afrontados', vs -> 0;
  assert vs -> 0 -> 'fotos' -> 0 ->> 'archivo_id' = pg_temp.k('f1')::text, vs -> 0;
  -- Día 2: el hueco (no realizada, sin fotos).
  assert vs -> 1 ->> 'resultado' = 'no_realizada' and jsonb_array_length(vs -> 1 -> 'fotos') = 0, vs -> 1;
  -- Día 3: sus dos fotos (en la misma transacción comparten la hora); Día 4: la vigente, sin foto.
  assert jsonb_array_length(vs -> 2 -> 'fotos') = 2
     and vs -> 2 -> 'fotos' @> jsonb_build_array(jsonb_build_object('archivo_id', pg_temp.k('f3b'))), vs -> 2;
  assert vs -> 3 ->> 'resultado' is null and jsonb_array_length(vs -> 3 -> 'fotos') = 0, vs -> 3;
  -- Los pendientes de la serie (para mostrarla en un solo renglón de los completados).
  assert s -> 'pendientes' @> jsonb_build_array(pg_temp.k('v1'), pg_temp.k('v3')), s -> 'pendientes';
  assert not (s -> 'pendientes' @> jsonb_build_array(pg_temp.k('sin_foto'))), s -> 'pendientes';
end $$;

-- Una foto anulada deja hueco.
reset role;
select pg_temp.anular_foto(pg_temp.k('f1'));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000660d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c1');
do $$
declare vs jsonb := app.evolucion_de_fotos(pg_temp.k('e')) -> 'series' -> 0 -> 'vueltas';
begin
  assert jsonb_array_length(vs) = 4 and jsonb_array_length(vs -> 0 -> 'fotos') = 0
     and vs -> 0 ->> 'resultado' = 'hecha', vs -> 0;
  assert jsonb_array_length(vs -> 2 -> 'fotos') = 2, vs -> 2;
end $$;

-- ── 3. La unidad vecina no ve ni toca nada ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000660d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000660c9');
do $$
declare eb uuid; ev jsonb;
begin
  ev := app.evolucion_de_fotos(pg_temp.k('e'));
  assert ev -> 'series' = '[]'::jsonb, ev;
  assert ev ->> 'zona' = 'America/Mexico_City', 'la zona es la de SU unidad';
  assert not exists (select from public.adjuntos where estancia_id = pg_temp.k('e'));
  assert pg_temp.error_de(format('select pg_temp.reservar(%L, 1000, %L)', pg_temp.k('e'), pg_temp.k('v3')))
         like 'P0002:%';
  assert pg_temp.error_de('select app.fn_configurar_cuota_adjuntos(500, 2000)') like '42501:%';
  -- Su propia serie con foto sí la ve, con su cuota de fábrica.
  eb := pg_temp.ingresar('Vecino', '6600000009');
  perform app.fn_serie_crear(eb, 'curacion', p_frecuencia => 'diario', p_exige_foto => true, p_clave => gen_random_uuid());
  assert jsonb_array_length(app.evolucion_de_fotos(eb) -> 'series') = 1;
  assert ((pg_temp.reservar(eb, 1000)) #>> '{cuota,max_archivos}')::int = 150;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000660f2');
do $$
begin
  -- El jefe vecino cambia lo suyo, nunca lo de A.
  perform app.fn_configurar_cuota_adjuntos(300, 100);
end $$;
reset role;
do $$
begin
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b1') = '160/70';
  assert pg_temp.cuota('00000000-0000-0000-0000-0000000660b2') = '300/100';
  assert (select count(*) from public.pendiente_series where estancia_id = pg_temp.k('e')) = 2;
end $$;

rollback;
