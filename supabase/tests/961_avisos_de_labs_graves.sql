-- Pruebas de 0961 (t1; Ángel, 11 dic): «Valorar transfusión» para cualquier Hb menor del corte de
-- transfusión del servicio, urgente, al tratante y al jefe, una por laboratorio (sin duplicar); el
-- PROGRAMADO no se desprograma y su aviso urgente dice que no se desprogramó (Hb o glucosa no
-- operable). Cortes distintos por servicio; la vecina no ve nada. Sin hora fija.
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
create or replace function pg_temp.ingresar(nombre text, nss text, tratante uuid) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true, p_medico_tratante_id => tratante) ->> 'estancia_id')::uuid
$$;
-- Cada toma, un minuto después de la anterior (la vigente es la más reciente), siempre en el pasado.
create temp sequence toma;
grant usage on sequence toma to authenticated;
create or replace function pg_temp.lab(est uuid, hb numeric default null, glu numeric default null) returns void
language sql as $$
  select app.fn_capturar_laboratorios(est, hb, null, null, glu, null,
                                      now() - interval '6 hours' + make_interval(mins => nextval('toma')::int),
                                      'prequirurgico', null, gen_random_uuid())
$$;
-- Protocolo completo y normal (Hb 13).
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '7 hours', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.est(n text) returns public.estancias
language sql as $$ select * from public.estancias where id = pg_temp.k(n) $$;
create or replace function pg_temp.juicio(n text) returns jsonb
language sql as $$ select app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) from public.estancias e where e.id = pg_temp.k(n) $$;
create or replace function pg_temp.claves(j jsonb, llave text default 'motivos') returns text[]
language sql as $$ select array(select m ->> 'clave' from jsonb_array_elements(j -> llave) m) $$;
create or replace function pg_temp.programar(n text) returns text
language sql as $$
  select coalesce(p.datos ->> 'condicion', 'listo') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$$;

-- ── Datos: dos unidades; B con cortes propios (transfusión 7, descontrol 250) ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000961a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000961a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000961b1', '00000000-0000-0000-0000-0000000961a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000961b2', '00000000-0000-0000-0000-0000000961a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000961b1', '00000000-0000-0000-0000-0000000961a1', 40, '{}'),
  ('00000000-0000-0000-0000-0000000961b2', '00000000-0000-0000-0000-0000000961a2', 40,
   '{"censo": {"hb_transfusion": 7, "glucosa_no_operable": 250}}');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000961f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000961d' || n)::uuid, true from unnest(array[1, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000961e1', '00000000-0000-0000-0000-0000000961a1',
   '00000000-0000-0000-0000-0000000961b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000961f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000961c1', '00000000-0000-0000-0000-0000000961a1', '00000000-0000-0000-0000-0000000961b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000961c3', '00000000-0000-0000-0000-0000000961a1', '00000000-0000-0000-0000-0000000961b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000961c8', '00000000-0000-0000-0000-0000000961a2', '00000000-0000-0000-0000-0000000961b2', 'medico_base', 'Dr. Base Vecino'),
  ('00000000-0000-0000-0000-0000000961c9', '00000000-0000-0000-0000-0000000961a2', '00000000-0000-0000-0000-0000000961b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000961c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9989610' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000961c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000961b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000961b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000961d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000961d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- Sin tratante (para ver que el aviso del jefe sale igual).
create or replace function pg_temp.ingresar_sin(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert exists (select from pg_trigger where tgname = 'avisos_graves' and tgrelid = 'public.laboratorios'::regclass);
  assert not has_function_privilege('authenticated', 'app.labs_avisos_graves()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000961d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c9');
select pg_temp.guardar('b', pg_temp.ingresar('Vecino', '9610000009', '00000000-0000-0000-0000-0000000961c8'));
select pg_temp.como('00000000-0000-0000-0000-0000000961d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c1');
select pg_temp.guardar('a', pg_temp.ingresar('Listo', '9610000001', '00000000-0000-0000-0000-0000000961c3'));
select pg_temp.completar(pg_temp.k('a'));
select pg_temp.guardar('s', pg_temp.ingresar_sin('Sin tratante', '9610000002'));
-- La tratante de A (por urgencias, el modo del servicio decide; aquí se fija a mano).
reset role;
update public.estancias set medico_tratante_id = '00000000-0000-0000-0000-0000000961c3' where id = pg_temp.k('a');
update public.estancias set medico_tratante_id = '00000000-0000-0000-0000-0000000961c8' where id = pg_temp.k('b');
update public.estancias set medico_tratante_id = null where id = pg_temp.k('s');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000961d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c1');

-- ── 1. «Valorar transfusión» con cualquier Hb menor del corte: al tratante y al jefe ──
do $$
declare r jsonb;
begin
  r := app.fn_capturar_laboratorios(pg_temp.k('a'), 7.5, null, null, null, null, now() - interval '30 minutes',
                                    'prequirurgico', null, gen_random_uuid());
  assert r -> 'alertas' @> '[{"clave": "valorar_transfusion", "nueva": true}]', 'también prequirúrgica: ' || r::text;
  r := app.fn_capturar_laboratorios(pg_temp.k('a'), 8, null, null, null, null, now() - interval '20 minutes',
                                    'prequirurgico', null, gen_random_uuid());
  assert not (r -> 'alertas' @> '[{"clave": "valorar_transfusion"}]'), '8 no: ' || r::text;
  perform app.fn_capturar_laboratorios(pg_temp.k('s'), 6, null, null, null, null, now() - interval '20 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  -- Por la batería también (venga de donde venga).
  perform app.fn_capturar_bateria(pg_temp.k('a'), now() - interval '10 minutes', gen_random_uuid(), '{"hb": 7.2}');
end $$;
reset role;
do $$
declare
  a uuid := pg_temp.k('a');
begin
  assert (select count(*) from public.notificaciones where tipo = 'valorar_transfusion' and recurso_id = a) = 4,
    'dos laboratorios bajos × (tratante y jefe), sin duplicar: ' || (select string_agg(coalesce(destinatario_id::text,'jefe') || ' ' || titulo, ' | ') from public.notificaciones where recurso_id = a);
  assert (select count(*) filter (where destinatario_id = '00000000-0000-0000-0000-0000000961c3') = 2
                 and count(*) filter (where destinatario_id is null) = 2 and bool_and(severidad = 'urgente')
            from public.notificaciones where tipo = 'valorar_transfusion' and recurso_id = a);
  assert exists (select from public.notificaciones where recurso_id = a and titulo like 'Valorar transfusión · Hb 7.5 g/dL · %'
                    and cuerpo like '%menor de 8 g/dL. Valorar transfusión.');
  assert (select count(*) from public.notificaciones where recurso_id = pg_temp.k('s')) = 1
     and (select destinatario_id is null from public.notificaciones where recurso_id = pg_temp.k('s')), 'sin tratante, solo al jefe';
  -- Como lo deja Quirófano al programarlo (fuera de esta rama).
  update public.estancias set estado = 'programado', estado_manual = false where id = a;
end $$;

-- ── 2. El programado no se desprograma: aviso urgente al tratante y al jefe ────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000961d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c1');
do $$
begin
  perform app.fn_capturar_laboratorios(pg_temp.k('a'), 9, null, null, 300, null, now() - interval '5 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform app.fn_capturar_laboratorios(pg_temp.k('a'), 7, null, null, null, null, now() - interval '4 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  -- Hb 9.9 sola: menor de 10 (Ángel, 11 dic) avisa; 10 no.
  perform app.fn_capturar_laboratorios(pg_temp.k('a'), 9.9, null, null, null, null, now() - interval '3 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform app.fn_capturar_laboratorios(pg_temp.k('a'), 10, null, null, null, null, now() - interval '2 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  assert (select estado from public.estancias where id = pg_temp.k('a')) = 'programado', 'no se desprograma';
end $$;
reset role;
do $$
declare a uuid := pg_temp.k('a');
begin
  assert (select count(*) from public.notificaciones where tipo = 'labs_alterados_programado' and recurso_id = a
            and severidad = 'urgente' and titulo like 'Programado con Hb 9 g/dL · glucosa 300 mg/dL · %'
            and cuerpo like '%hemoglobina de 9 g/dL, menor de 10; glucosa de 300 mg/dL%no se desprogramó%') = 2;
  assert (select count(*) from public.notificaciones where tipo = 'labs_alterados_programado' and recurso_id = a
            and titulo like 'Programado con Hb 9.9 g/dL · %') = 2, '9.9 avisa al tratante y al jefe';
  assert (select count(*) from public.notificaciones where tipo = 'labs_alterados_programado' and recurso_id = a) = 4,
    '10 no avisa: ' || (select string_agg(titulo, ' | ') from public.notificaciones where recurso_id = a);
  assert (select count(*) from public.notificaciones where tipo = 'valorar_transfusion' and recurso_id = a
            and titulo like '%· programado ·%' and cuerpo like '%no se desprogramó%') = 2, 'un solo aviso para la Hb';
  assert not exists (select from public.notificaciones where tipo = 'labs_alterados_programado' and recurso_id = a
                      and titulo like 'Programado con Hb 7 %'), 'la Hb menor de 8 ya avisó con «Valorar transfusión»';
end $$;

-- ── 3. Cortes del servicio y la vecina ─────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000961d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c9');
do $$
begin
  perform app.fn_capturar_laboratorios(pg_temp.k('b'), 7.5, null, null, null, null, now() - interval '10 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform app.fn_capturar_laboratorios(pg_temp.k('b'), 6.5, null, null, null, null, now() - interval '5 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  assert (select count(*) from public.notificaciones) = 0, 'el residente vecino no ve avisos de nadie';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000961d8');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c8');
do $$
begin
  assert (select count(*) from public.notificaciones) = 1
     and (select titulo like 'Valorar transfusión · Hb 6.5 g/dL%' from public.notificaciones),
    'con corte 7, solo 6.5 avisa; y solo ve lo suyo';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000961d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000961c3');
do $$
begin
  assert (select count(*) from public.notificaciones) = 5, 'la tratante de A ve las suyas: 2 de transfusión, 2 de programado con labs alterados y 1 de transfusión programada';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.notificaciones where servicio_id = '00000000-0000-0000-0000-0000000961b2') = 2;
end $$;

rollback;
