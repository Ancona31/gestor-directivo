-- Pruebas de 1202 (Mi servicio por bloques, S0): programar, mover, reordenar, duración y desprogramar
-- en la sala propia con el motor de la mesa; casos M1–M16 de miservicio-decisiones.md §4.1 (los de
-- préstamos, M8–M12, en 1202_ms_prestamos_ofrecer.sql).
-- Dos unidades:
--   A (a1): Ortopedia A (b1, TyO, anfitrión; su jefe e1 es moderador de fábrica); Cirugía general A
--   (b3, CG; su jefa e3 es la dueña de las salas propias; su residente c6). Médico de la colegiada ca
--   (Urología). Salas propias de CG: S1, S2, S4, S5, S6, S7 (fijas convertidas, chips = CG); S3 de la
--   colegiada («Todos»). Semana W1 en junta (en_sesion); W2 cerrada.
--   B (a2): Ortopedia B (b2, TyO), la vecina, con su sala propia SB.
-- Ninguna prueba depende de la hora del día: los días son hábiles no festivos de W1/W2 (de hoy + 14).
begin;
\ir lib/sin_pantalla.sql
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001201' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table dias (n text primary key, d date);
create or replace function pg_temp.d(n text) returns date language sql stable as $$ select d from dias where dias.n = d.n $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.horas(p uuid) returns text
language sql stable security definer as $$
  select app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.inicio)) || '–'
         || app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.fin) - 1)
    from public.programaciones_quirofano x where x.id = p
$$;
create or replace function pg_temp.cadena(sala uuid, fecha date) returns jsonb
language sql stable security definer as $$ select app.mesa_horas(pg_temp.u('a1'), sala, fecha, 'matutino', null) $$;
create or replace function pg_temp.registro(p_tipo text) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.mesa_registro x where x.unidad_id = pg_temp.u('a1') and x.tipo = p_tipo
$$;
create or replace function pg_temp.solicitudes() returns integer
language sql stable security definer as $$
  select count(*)::integer from public.colegiada_solicitudes_cambio x where x.unidad_id = pg_temp.u('a1')
$$;
create or replace function pg_temp.recorrida(p uuid) returns boolean
language sql stable security definer as $$
  select exists (select from public.programacion_cambios x where x.programacion_id = p and x.tipo = 'recorrida')
$$;
create or replace function pg_temp.t(fecha date, minuto integer) returns timestamptz
language sql stable as $$ select (fecha::timestamp + make_interval(mins => minuto)) at time zone 'America/Mexico_City' $$;
create or replace function pg_temp.estado_cx(id uuid) returns text
language sql stable security definer as $$ select estado::text from public.cirugias c where c.id = estado_cx.id $$;
-- Una cirugía de consulta externa de Cirugía general A en cola (ficticia); vigente: protocolo al día.
create or replace function pg_temp.externa(n text, vigente boolean default true) returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0000120a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0000120c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98012000' || n, '1M1990OR', 'Externa Ficticia ' || n);
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto)
  values (v_cx, pg_temp.u('a1'), pg_temp.u('b3'), v_pa, 'externa', '47.09', 'Apendicectomía ficticia ' || n);
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                          declarado_por, declarado_en, enviada_el, clave_idempotencia)
  values (pg_temp.u('a1'), pg_temp.u('b3'), v_cx, 40, case when vigente then h - 2 else h - 1000 end,
          case when vigente then h - 2 else h - 1000 end, case when vigente then h - 2 else h - 1000 end,
          pg_temp.u('e3'), now(), h - 1, gen_random_uuid());
  return pg_temp.guardar('c' || n, v_cx);
end $$;
-- Programa en «Mi servicio» (como la sesión) y guarda la programación con nombre.
create or replace function pg_temp.ms(nombre text, cx uuid, sala text, fecha date, espacio integer, duracion integer)
returns uuid
language plpgsql as $$
begin
  return pg_temp.guardar(nombre, (app.fn_ms_programar('cirugia', cx, pg_temp.k(sala), fecha, 'matutino',
                                                      espacio::smallint, false, duracion) ->> 'programacion_id')::uuid);
end $$;
-- Piso (como 1138): ingreso con diagnóstico y protocolo completo.
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura de cadera derecha Garden IV', p_tratamiento_requerido => 'Hemiartroplastia de cadera', p_lado => 'derecho',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', pg_temp.d('hoy'), null, null,
                                     gen_random_uuid(), null);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1201', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1201', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d6', 'da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Residente Seis', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'R2');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
declare
  s text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  foreach s in array array['1', '2', '4', '5', '6', '7'] loop
    perform pg_temp.guardar('s' || s, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || s,
              'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
              'fija', pg_temp.sh('a1', 'CG')), null));
  end loop;
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
-- 1200: las salas fijas quedan propias de su servicio (unidad por unidad).
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
-- Días: W1 = lunes de hoy + 14 (en junta), W2 = W1 + 7 (cerrada); días hábiles no festivos.
insert into dias
select 'w' || w || '_' || row_number() over (partition by w order by x), x
  from (select w, (app.lunes_de(app.hoy_de_la_unidad(pg_temp.u('a1'))) + 14 + 7 * (w - 1) + i)::date as x
          from generate_series(1, 2) w, generate_series(0, 4) i) z
 where not exists (select from app.festivos_de_unidad(pg_temp.u('a1'), z.x, z.x));
insert into dias select 'A', pg_temp.d('w1_1') union all select 'B', pg_temp.d('w1_2')
  union all select 'F', pg_temp.d('w1_3') union all select 'C', pg_temp.d('w2_1')
  union all select 'L1', app.lunes_de(pg_temp.d('w1_1')) union all select 'hoy', app.hoy_de_la_unidad(pg_temp.u('a1'));
insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.d('F'), 'Día ficticio de prueba', 'agregado');
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en,
                                     cerrada_en, cerrada_por)
select pg_temp.u('a1'), pg_temp.u('b1'), j.id, w.l, daterange(w.l, w.l + 7), w.c, w.j, w.m, w.x,
       case when w.x is not null then pg_temp.u('e1') end
  from public.colegiada_juntas j
 cross join (values (app.lunes_de(pg_temp.d('A')), now() - interval '3 hours', now() - interval '1 hour', now() + interval '3 hours', null::timestamptz),
                    (app.lunes_de(pg_temp.d('C')), now() - interval '6 hours', now() - interval '5 hours', now() - interval '4 hours', now() - interval '3 hours'))
       w (l, c, j, m, x)
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
select pg_temp.externa(lpad(n::text, 2, '0')) from generate_series(1, 15) n;
select pg_temp.externa('16', false);
-- Una de CG en la sala de la colegiada (S3), apartada por la mesa: la franja «En la colegiada».
do $$
declare
  p uuid;
begin
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                               inicio, fin, cirugia_id, estado, espacio, origen)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CG'), pg_temp.k('s3'), pg_temp.d('B'), 'matutino',
          pg_temp.t(pg_temp.d('B'), 480), pg_temp.t(pg_temp.d('B'), 540), pg_temp.k('c15'), 'propuesta', 1, 'apartado')
  returning id into p;
  update public.cirugias set estado = 'programada', programacion_actual_id = p where id = pg_temp.k('c15');
  perform pg_temp.guardar('q15', p);
end $$;

set local role authenticated;

-- ── 1. M1–M7 y M13 en la junta abierta (W1): programa directo ──────────────────────────────────
do $$
declare
  r jsonb;
  h jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- M1: 150 en e1 → 08:00–10:29; directo aunque la colegiada esté en junta (W1).
  r := app.fn_ms_programar('cirugia', pg_temp.k('c01'), pg_temp.k('s1'), pg_temp.d('A'), 'matutino', 1::smallint, false, 150);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  assert pg_temp.horas(pg_temp.k('q1')) = '08:00–10:29', pg_temp.horas(pg_temp.k('q1'));
  assert r ->> 'estado' = 'programada' and r ->> 'origen' = 'mi_servicio' and not (r ->> 'hora_fija')::boolean, r::text;
  assert (pg_temp.prog(pg_temp.k('q1'))).ciclo_id is null and (pg_temp.prog(pg_temp.k('q1'))).espacio = 1;
  assert pg_temp.estado_cx(pg_temp.k('c01')) = 'programada';
  assert (pg_temp.prog(pg_temp.k('q1'))).colocada_por = pg_temp.u('e3');
  -- M2: 90 en e2 → 10:30–11:59.
  perform pg_temp.ms('q2', pg_temp.k('c02'), 's1', pg_temp.d('A'), 2, 90);
  assert pg_temp.horas(pg_temp.k('q2')) = '10:30–11:59', pg_temp.horas(pg_temp.k('q2'));
  -- Idempotente por clave.
  r := app.fn_ms_programar('cirugia', pg_temp.k('c03'), pg_temp.k('s4'), pg_temp.d('A'), 'matutino', 1::smallint, false, 150,
                           p_clave => pg_temp.u('91'));
  perform pg_temp.guardar('q3', (r ->> 'programacion_id')::uuid);
  assert (app.fn_ms_programar('cirugia', pg_temp.k('c03'), pg_temp.k('s4'), pg_temp.d('A'), 'matutino', 1::smallint,
                              false, 150, p_clave => pg_temp.u('91')) ->> 'repetido')::boolean;
  perform pg_temp.ms('q4', pg_temp.k('c04'), 's4', pg_temp.d('A'), 2, 90);
  -- M3: turno vacío; 90 en e2 → 10:00–11:29 (2.º no antes de).
  perform pg_temp.ms('q5', pg_temp.k('c05'), 's5', pg_temp.d('A'), 2, 90);
  assert pg_temp.horas(pg_temp.k('q5')) = '10:00–11:29', pg_temp.horas(pg_temp.k('q5'));
  -- M6: 330 cabe justo (08:00 + 330 = 13:30) → 08:00–13:29.
  perform pg_temp.ms('q6', pg_temp.k('c06'), 's6', pg_temp.d('A'), 1, 330);
  assert pg_temp.horas(pg_temp.k('q6')) = '08:00–13:29';
  -- M7: 360 no cabe.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint, false, 360)$q$,
           pg_temp.k('c07'), pg_temp.k('s7'), pg_temp.d('A')))
         = 'P0001: No cabe: terminaría a las 13:59 y el turno se aprovecha hasta las 13:30';
  assert pg_temp.estado_cx(pg_temp.k('c07')) = 'en_cola';
  -- M13: 60 + 60 (sobran 210 > 180) → extra e3 a las 10:00.
  perform pg_temp.ms('q8', pg_temp.k('c08'), 's2', pg_temp.d('A'), 1, 60);
  perform pg_temp.ms('q9', pg_temp.k('c09'), 's2', pg_temp.d('A'), 2, 60);
  h := pg_temp.cadena(pg_temp.k('s2'), pg_temp.d('A'));
  assert (h ->> 'extra_libre')::int = 3 and (h ->> 'extra_inicio')::int = 600, h::text;
  -- Ocupado, espacio que no existe, turno completo con el turno lleno.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint, false, 60)$q$,
           pg_temp.k('c07'), pg_temp.k('s1'), pg_temp.d('A'))) = 'P0001: Ese espacio se acaba de ocupar';
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 4::smallint, false, 60)$q$,
           pg_temp.k('c07'), pg_temp.k('s1'), pg_temp.d('A'))) = 'P0001: Ese espacio ya no está disponible';
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', null, true, 60)$q$,
           pg_temp.k('c07'), pg_temp.k('s1'), pg_temp.d('A'))) = 'P0001: Turno completo solo con el turno vacío';
  -- Sala de la colegiada, sala cerrada y fecha pasada: no.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint, false, 60)$q$,
           pg_temp.k('c07'), pg_temp.k('s3'), pg_temp.d('A'))) like 'P0001: Esa sala no es propia de tu servicio%';
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint, false, 60)$q$,
           pg_temp.k('c07'), pg_temp.k('s1'), pg_temp.d('A') - 30)) = 'P0001: Esa fecha ya pasó';
  -- Nadie pidió nada a la colegiada: ni solicitudes ni ciclo.
  assert pg_temp.solicitudes() = 0;
  -- El registro de la mesa anota lo programado en Mi servicio.
  assert pg_temp.registro('programado_ms') = 8, pg_temp.registro('programado_ms')::text;
end $$;

-- ── 2. M4 reordenar, M5 mover, colocada_en ─────────────────────────────────────────────────────
reset role;
-- Marcas viejas (para ver qué cambia): colocadas hace un día.
update public.programaciones_quirofano set colocada_en = now() - interval '1 day'
 where id in (pg_temp.k('q1'), pg_temp.k('q2'), pg_temp.k('q3'), pg_temp.k('q4'));
set local role authenticated;
do $$
declare
  r jsonb;
  v_prog timestamptz := (pg_temp.prog(pg_temp.k('q3'))).programada_en;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- M4: arrastrar e2 (la de 90) encima de e1: e1 = 90 08:00–09:29; e2 = 150 09:30–11:59.
  r := app.fn_ms_ordenar_turno(pg_temp.k('s1'), pg_temp.d('A'), 'matutino',
                               jsonb_build_array(jsonb_build_object('id', pg_temp.k('q2'), 'arrastrada', true), pg_temp.k('q1')));
  assert pg_temp.horas(pg_temp.k('q2')) = '08:00–09:29' and pg_temp.horas(pg_temp.k('q1')) = '09:30–11:59',
         pg_temp.horas(pg_temp.k('q2')) || ' ' || pg_temp.horas(pg_temp.k('q1'));
  assert (pg_temp.prog(pg_temp.k('q2'))).espacio = 1 and (pg_temp.prog(pg_temp.k('q1'))).espacio = 2;
  -- colocada: solo la arrastrada.
  assert (pg_temp.prog(pg_temp.k('q2'))).colocada_en = now();
  assert (pg_temp.prog(pg_temp.k('q1'))).colocada_en < now() - interval '23 hours';
  -- El orden debe traer todas las del turno.
  assert pg_temp.error_de(format($q$select app.fn_ms_ordenar_turno(%L, %L, 'matutino', %L)$q$, pg_temp.k('s1'),
           pg_temp.d('A'), jsonb_build_array(pg_temp.k('q1')))) like 'PT409:%';
  -- M5: la de e1 (150) de S4 al martes de S2, e1 vacío: S4 e2 queda 10:00–11:29; S2 08:00–10:29.
  r := app.fn_ms_mover(pg_temp.k('q3'), null, pg_temp.k('s2'), pg_temp.d('B'), 'matutino', 1::smallint);
  assert pg_temp.horas(pg_temp.k('q4')) = '10:00–11:29' and pg_temp.horas(pg_temp.k('q3')) = '08:00–10:29',
         pg_temp.horas(pg_temp.k('q4')) || ' ' || pg_temp.horas(pg_temp.k('q3'));
  -- colocada_en cambia al mover (no la de la que solo se recalculó); programada_en no.
  assert (pg_temp.prog(pg_temp.k('q3'))).colocada_en = now() and (pg_temp.prog(pg_temp.k('q3'))).programada_en = v_prog;
  assert (pg_temp.prog(pg_temp.k('q4'))).colocada_en < now() - interval '23 hours';
  assert pg_temp.recorrida(pg_temp.k('q4'));
  -- Mover a la sala de la colegiada desde Mi servicio: no (se desprograma y se aparta en la mesa).
  assert pg_temp.error_de(format($q$select app.fn_ms_mover(%L, null, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('q3'), pg_temp.k('s3'), pg_temp.d('B'))) like 'P0001: Esa sala no es propia de tu servicio%';
  -- Lo de la colegiada no se mueve desde Mi servicio.
  assert pg_temp.error_de(format($q$select app.fn_ms_mover(%L, null, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('q15'), pg_temp.k('s2'), pg_temp.d('B'))) like 'P0001: Esa cirugía está en la colegiada%';
  -- Duración (tiempo de sala): la de e2 de S1 a 120 → 09:30–11:29; sin pasarse.
  r := app.fn_ms_duracion(pg_temp.k('q1'), null, 120);
  assert pg_temp.horas(pg_temp.k('q1')) = '09:30–11:29';
  assert pg_temp.error_de(format('select app.fn_ms_duracion(%L, null, 400)', pg_temp.k('q1'))) like 'P0001: No cabe:%';
  -- Desprogramar: vuelve a la cola y el turno se recalcula.
  r := app.fn_ms_desprogramar(pg_temp.k('q3'));
  assert (r ->> 'liberada')::boolean and pg_temp.estado_cx(pg_temp.k('c03')) = 'en_cola';
end $$;

-- ── 3. M14–M15: lo programado por horas (hora fija) en la semana cerrada (W2) ───────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- El camino viejo (por horas): 09:00–10:59 con hora fija en e1.
  r := pg_temp.programar_por_hora(pg_temp.k('c10'), null, pg_temp.k('s1'), pg_temp.t(pg_temp.d('C'), 540), 120);
  perform pg_temp.guardar('qf', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('qf'))).hora_fija and (pg_temp.prog(pg_temp.k('qf'))).espacio = 1;
  -- M14: 120 en e2 → 11:00–12:59 (directo también con la colegiada cerrada).
  r := app.fn_ms_programar('cirugia', pg_temp.k('c11'), pg_temp.k('s1'), pg_temp.d('C'), 'matutino', 2::smallint, false, 120);
  perform pg_temp.guardar('q11', (r ->> 'programacion_id')::uuid);
  assert r ->> 'estado' = 'programada' and r ->> 'autorizacion' is null, r::text;
  assert pg_temp.horas(pg_temp.k('q11')) = '11:00–12:59', pg_temp.horas(pg_temp.k('q11'));
  assert pg_temp.horas(pg_temp.k('qf')) = '09:00–10:59';
  -- M15: arrastrar la vieja a e2: deja de ser hora fija y la cadena la pone donde le toca.
  perform app.fn_ms_ordenar_turno(pg_temp.k('s1'), pg_temp.d('C'), 'matutino',
            jsonb_build_array(pg_temp.k('q11'), jsonb_build_object('id', pg_temp.k('qf'), 'arrastrada', true)));
  assert not (pg_temp.prog(pg_temp.k('qf'))).hora_fija;
  assert pg_temp.horas(pg_temp.k('q11')) = '08:00–09:59' and pg_temp.horas(pg_temp.k('qf')) = '10:00–11:59',
         pg_temp.horas(pg_temp.k('q11')) || ' ' || pg_temp.horas(pg_temp.k('qf'));
  -- Reordenar no mueve la hora fija que no se toca: 30 a las 09:00 (e1), 30 en e2, 30 en el extra e3.
  r := pg_temp.programar_por_hora(pg_temp.k('c12'), null, pg_temp.k('s5'), pg_temp.t(pg_temp.d('C'), 540), 30);
  perform pg_temp.guardar('qf2', (r ->> 'programacion_id')::uuid);
  perform pg_temp.ms('q13', pg_temp.k('c13'), 's5', pg_temp.d('C'), 2, 30);
  perform pg_temp.ms('q14', pg_temp.k('c14'), 's5', pg_temp.d('C'), 3, 30);
  assert pg_temp.horas(pg_temp.k('q13')) = '09:30–09:59' and pg_temp.horas(pg_temp.k('q14')) = '10:00–10:29';
  perform app.fn_ms_ordenar_turno(pg_temp.k('s5'), pg_temp.d('C'), 'matutino',
            jsonb_build_array(pg_temp.k('qf2'), jsonb_build_object('id', pg_temp.k('q14'), 'arrastrada', true), pg_temp.k('q13')));
  assert (pg_temp.prog(pg_temp.k('qf2'))).hora_fija and pg_temp.horas(pg_temp.k('qf2')) = '09:00–09:29';
  assert pg_temp.horas(pg_temp.k('q14')) = '09:30–09:59' and pg_temp.horas(pg_temp.k('q13')) = '10:00–10:29';
end $$;

-- ── 4. M16 festivo; requisitos de la mesa avisan; Piso con sus reglas ──────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1138000011'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1138000029'));
  perform pg_temp.completar(pg_temp.k('p1'));
  -- El residente ve, no programa.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c07'), pg_temp.k('s7'), pg_temp.d('B'))) like '42501:%';
  assert not (app.ms_semana(pg_temp.d('L1')) ->> 'puedeProgramar')::boolean;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- M16: festivo: pide confirmar; al confirmar, se programa con el aviso.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c07'), pg_temp.k('s7'), pg_temp.d('F'))) = 'P0001: Es Día ficticio de prueba: se puede, pero confírmalo';
  r := app.fn_ms_programar('cirugia', pg_temp.k('c07'), pg_temp.k('s7'), pg_temp.d('F'), 'matutino', 1::smallint,
                           p_festivo_ok => true);
  assert exists (select from jsonb_array_elements(r -> 'avisos') a where a ->> 'clave' = 'festivo'), r::text;
  -- Sin duración: el tiempo de sala de fábrica (120).
  assert pg_temp.horas((r ->> 'programacion_id')::uuid) = '08:00–09:59';
  -- Requisito de la mesa que falta (externa vencida): no bloquea, avisa.
  r := app.fn_ms_programar('cirugia', pg_temp.k('c16'), pg_temp.k('s6'), pg_temp.d('B'), 'matutino', 1::smallint, false, 60);
  assert exists (select from jsonb_array_elements(r -> 'avisos') a
                  where a ->> 'clave' = 'protocolo_incompleto' and a ->> 'texto' like 'Protocolo incompleto: falta Valoración preoperatoria%'), r::text;
  -- Piso: no listo → no; sin código → lo pide; con código → programa (estancia «Programado»).
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('estancia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('p2'), pg_temp.k('s4'), pg_temp.d('B'))) like 'P0001: Todavía no está listo para programar%';
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('estancia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('p1'), pg_temp.k('s4'), pg_temp.d('B'))) like '22023: Falta la operación%';
  r := app.fn_ms_programar('estancia', pg_temp.k('p1'), pg_temp.k('s4'), pg_temp.d('B'), 'matutino', 1::smallint,
                           p_codigos => jsonb_build_object('procedimiento_cie9', '81.54',
                                                          'procedimiento_texto', 'ATR derecha de prueba'));
  assert r ->> 'estado_paciente' = 'programado' and r ->> 'estado' = 'programada', r::text;
  assert app.cirugia_programada_de(pg_temp.k('p1')) ->> 'fecha' = pg_temp.d('B')::text;
end $$;

-- ── 5. Quién: el moderador y el jefe de otro servicio no programan en la sala propia ajena ───────
do $$
begin
  -- El jefe de TyO (también moderador): Mi servicio solo en sus salas propias (no tiene).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c12'), pg_temp.k('s7'), pg_temp.d('B'))) like 'P0001: Esa sala no es propia de tu servicio%';
  assert jsonb_array_length(app.ms_semana(pg_temp.d('L1')) -> 'salas') = 0;
  -- En la mesa tampoco: una pendiente de Urología no se aparta en la sala propia de CG (ni el moderador).
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.guardar('pu', (app.fn_anotar_pendiente(jsonb_build_object(
    'paciente', 'Urología Ficticia', 'nss', '9800001201', 'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0',
    'diagnostico', 'Litiasis renal ficticia', 'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
    'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', 60)) ->> 'id')::uuid);
  perform app.fn_mesa_requisitos('pendiente', pg_temp.k('pu'), '{"vpo": true, "vpa": true, "labs": true}');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('pu'), pg_temp.k('s7'), pg_temp.d('B'))) = 'P0001: Esa sala no la usa ese servicio';
  -- Lo de CG en su sala propia es de solo lectura en la mesa (ni el moderador lo mueve).
  assert pg_temp.error_de(format($q$select app.fn_mesa_mover(%L, null, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('q11'), pg_temp.k('s3'), pg_temp.d('C'))) = 'P0001: Sala propia: esa cirugía se cambia en Mi servicio';
end $$;

-- ── 6. La lectura de Mi servicio ────────────────────────────────────────────────────────────────
do $$
declare
  l jsonb;
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  l := app.ms_semana(pg_temp.d('L1'));
  assert jsonb_array_length(l -> 'salas') = 6 and (l ->> 'puedeProgramar')::boolean and l ->> 'faseJunta' = 'en_sesion', l::text;
  assert (l -> 'reglas' ->> 'tiempoSalaMin')::int = 120 and l -> 'servicio' ->> 'abreviatura' = 'CG';
  -- Solo salas propias: ningún turno de S3.
  assert not exists (select from jsonb_array_elements(l -> 'turnos') x where (x ->> 'salaId')::uuid = pg_temp.k('s3'));
  t := (select x from jsonb_array_elements(l -> 'turnos') x
         where (x ->> 'salaId')::uuid = pg_temp.k('s1') and x ->> 'fecha' = pg_temp.d('A')::text and x ->> 'turno' = 'matutino');
  assert t -> 'espacios' -> 0 -> 'cirugia' ->> 'programacionId' = pg_temp.k('q2')::text, t::text;
  assert t -> 'espacios' -> 0 -> 'cirugia' -> 'paciente' ->> 'nombre' = 'Externa Ficticia 02', t::text;
  assert t -> 'espacios' -> 0 -> 'cirugia' ->> 'estadoChip' = 'programada' and t -> 'espacios' -> 0 -> 'prestamo' = 'null'::jsonb;
  assert t -> 'espacios' -> 0 -> 'cirugia' ->> 'subidaEn' is not null and t -> 'espacios' -> 0 -> 'cirugia' ->> 'colocadaPor' = 'Jefa Cirugía A';
  -- La franja «En la colegiada»: lo de CG en S3, solo lectura.
  assert jsonb_array_length(l -> 'franjaColegiada') = 1 and l -> 'franjaColegiada' -> 0 ->> 'salaNombre' = 'Sala 3', l::text;
  -- El mes y la cola.
  assert (select (x ->> 'cirugias')::int from jsonb_array_elements(app.ms_mes(pg_temp.d('A'))) x
           where x ->> 'fecha' = pg_temp.d('A')::text) >= 7;
  assert (select (x ->> 'festivo') from jsonb_array_elements(app.ms_mes(pg_temp.d('F'))) x
           where x ->> 'fecha' = pg_temp.d('F')::text) = 'Día ficticio de prueba';
  l := app.ms_cola();
  assert exists (select from jsonb_array_elements(l -> 'externa') x
                  where x -> 'ref' ->> 'id' = pg_temp.k('c03')::text and x ->> 'subidaEn' is not null
                    and (x ->> 'duracionSugeridaMin')::int = 150), l::text;
  -- Piso: la ya programada sale de la cola.
  assert not exists (select from jsonb_array_elements(l -> 'piso') x where x -> 'ref' ->> 'id' = pg_temp.k('p1')::text);
  assert jsonb_typeof(l -> 'suspendidas') = 'array';
end $$;

-- ── 7. La vecina no ve ni toca nada de A ───────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c12'), pg_temp.k('sb'), pg_temp.d('B'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c12'), pg_temp.k('s1'), pg_temp.d('B'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ms_mover(%L, null, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('q1'), pg_temp.k('sb'), pg_temp.d('B'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_desprogramar(%L)', pg_temp.k('q1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_duracion(%L, null, 60)', pg_temp.k('q1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ms_ordenar_turno(%L, %L, 'matutino', %L)$q$, pg_temp.k('s1'),
           pg_temp.d('A'), jsonb_build_array(pg_temp.k('q1')))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ms_reprogramar(%L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c12'), pg_temp.k('sb'), pg_temp.d('B'))) like 'P0002:%';
  -- Su semana: solo su sala; nada de A.
  assert jsonb_array_length(app.ms_semana(pg_temp.d('L1')) -> 'salas') = 1;
  assert app.ms_semana(pg_temp.d('L1'))::text not like '%Externa Ficticia%';
  assert app.ms_cola()::text not like '%Externa Ficticia%';
  -- Nada de A cambió.
  assert pg_temp.horas(pg_temp.k('q1')) = '09:30–11:29' and pg_temp.estado_cx(pg_temp.k('c12')) = 'programada';
end $$;

reset role;
rollback;
