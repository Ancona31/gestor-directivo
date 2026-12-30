-- Pruebas de 1312 (Ángel, 25-dic): «Cómo va la guardia» cuenta un solo conjunto de cirugías por guardia,
-- de 07:00 a 07:00 de la zona de cada unidad: total = realizadas + por operar; las suspendidas, aparte.
-- Dos unidades: A (Mérida) y B (Tijuana, la vecina), con los mismos casos en distinta cantidad. Y C, otro servicio del
-- mismo hospital que A.
--  1. El caso de Ángel: hecha en la guardia sin estar programada para ese día: 1 de 1 y 0 por operar (era «1 de 0»).
--  2. Programada para hoy y hecha de madrugada, antes de las 07:00: solo en la guardia en que entró.
--  3. Urgencia que se solicita a las 06:30 y entra a las 07:30: una sola guardia, la de su entrada.
--  4. Externa programada (sin internamiento ni fecha en cirugia_preparacion): por operar.
--  5. Suspendida ayer y tocada hoy: en la de ayer. Reprogramada para hoy: sigue suspendida ayer y hoy por operar.
--  6. Suspendida y vuelta a operar en la misma guardia: una vez, en el total.
--  7. La cancelada no cuenta. Las 07:00 en punto son de la guardia que empieza.
--  8. «Sin cama» y su lista dicen lo mismo: el que está fuera de la unidad no espera cama.
--  8 bis. Un pendiente anulado no cuenta como «pendiente nuevo» del pase.
--  7 bis. Una urgencia suspendida deja de contar por su entrada (revisión de Quirófano, 26-dic): reprogramada, por
--     operar en la guardia de su lugar nuevo; sin lugar, en ninguna. Reprogramada a otro día, la guardia en que se
--     suspendió conserva su suspendida.
--  9. La vecina no ve ni cuenta nada, ni el otro servicio del hospital; sin sesión, ceros.
-- Vale a cualquier hora: todo se calcula de las 07:00 de cada unidad.
begin;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001313' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
-- Un instante contado desde las 07:00 de hoy (de guardia) de la unidad del servicio.
create or replace function pg_temp.t(s text, corrimiento interval) returns timestamptz
language sql stable security definer as $$
  select app.inicio_de_guardia(pg_temp.u(s), app.dia_de_guardia_de(pg_temp.u(s), now())) + corrimiento
$$;
create temp table salas_t (s text primary key, id uuid);

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1312', 'America/Merida'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1312', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía C', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ficticio A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ficticio B', pg_temp.u('f2')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ficticio C', pg_temp.u('f3'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert on salas_t to authenticated;

set local role authenticated;
do $$
declare r record;
begin
  for r in select * from (values ('b1', 'f1'), ('b2', 'f2')) x (s, f) loop
    perform pg_temp.cuenta(pg_temp.u(r.f));
    perform app.fn_estrenar_quirofano();
    insert into salas_t values (r.s, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  end loop;
end $$;
reset role;

-- Una cirugía con su paciente, puesta como la deja Quirófano (aquí, el superusuario). El nombre dice el caso.
create or replace function pg_temp.cx(s text, n integer, caso text, estado public.estado_cirugia,
                                      entrada interval default null, origen public.origen_cirugia default 'externa')
returns uuid language plpgsql as $$
declare
  v_s public.servicios;
  v_id uuid := ('00000000-0000-0000-139' || right(s, 1) || '-00000000' || lpad(n::text, 4, '0'))::uuid;
begin
  select * into v_s from public.servicios where id = pg_temp.u(s);
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
  values (v_id, v_s.unidad_id, v_s.id, '139' || right(s, 1) || lpad(n::text, 6, '0'), '1M1980OR', caso, 'M');
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, procedimiento_planeado_texto,
                               entrada_quirofano, salida_quirofano)
  values (v_id, v_s.unidad_id, v_s.id, v_id, origen, estado, 'Osteosíntesis de prueba',
          pg_temp.t(s, entrada), pg_temp.t(s, entrada + interval '1 hour'));
  return v_id;
end $$;
create or replace function pg_temp.lugar(s text, c uuid, inicio interval, libre boolean default false) returns void
language sql as $$
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, inicio, fin,
                                               cirugia_id, estado, liberada_en, liberada_motivo)
  select v.unidad_id, v.id,
         (select h.id from public.servicios_hospital h where h.unidad_id = v.unidad_id and h.quitado_en is null order by h.id limit 1),
         (select x.id from salas_t x join public.servicios y on y.id = pg_temp.u(x.s) where y.unidad_id = v.unidad_id),
         (pg_temp.t(s, inicio) at time zone (select zona_horaria from public.unidades where id = v.unidad_id))::date,
         pg_temp.t(s, inicio), pg_temp.t(s, inicio + interval '1 hour'), c, 'propuesta', case when libre then now() end,
         case when libre then 'suspendida'::public.fin_programacion end
    from public.servicios v where v.id = pg_temp.u(s)
$$;
create or replace function pg_temp.suspender(s text, c uuid, cuando interval, resuelta boolean default false) returns void
language sql as $$
  -- 1529: cuenta en la guardia del lugar que tenía.
  select pg_temp.lugar(s, c, cuando, true);
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa, registrada_por,
                                           registrada_en, via, resuelta_en)
  select v.unidad_id, v.id, c, (select p.id from public.programaciones_quirofano p where p.cirugia_id = c), 'suspendida',
         app.causa_grupo('falta_personal'), 'falta_personal',
         pg_temp.u('e' || right(s, 1)), pg_temp.t(s, cuando), 'mano', case when resuelta then pg_temp.t(s, cuando) end
    from public.servicios v where v.id = pg_temp.u(s)
$$;
create or replace function pg_temp.urgencia(s text, c uuid, entrada interval) returns void
language sql as $$
  insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por,
                                        solicitada_en, folio_texto, clave_idempotencia)
  select v.unidad_id, v.id, c, 'fractura_expuesta', pg_temp.t(s, entrada),
         app.dia_de_guardia_de(v.id, pg_temp.t(s, entrada)), pg_temp.u('e' || right(s, 1)),
         greatest(now(), pg_temp.t(s, entrada)), 'UR-000000-' || right(replace(c::text, '-', ''), 2), gen_random_uuid()
    from public.servicios v where v.id = pg_temp.u(s)
$$;
-- Lo que dice la guardia: 'ayer' (la pasada) u 'hoy' (la que va), leído como lo lee la pantalla.
create or replace function pg_temp.dice(cual text) returns jsonb
language sql stable as $$
  select case cual when 'hoy' then h -> 'cirugias_hoy' else h #> '{guardia_anterior,cirugias}' end
    from (select app.hoy_en_el_piso() as h) x
$$;
create or replace function pg_temp.esta(j jsonb, caso text) returns text
language sql immutable as $$
  select string_agg(x ->> 'estado', ',') from jsonb_array_elements(j -> 'lista') x where x ->> 'nombre' = caso
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. El caso de Ángel, solo ──────────────────────────────────────────────────
select pg_temp.cx('b1', 1, 'Caso Angel', 'realizada', interval '-20 hours');
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'));
do $$
declare a jsonb := pg_temp.dice('ayer');
begin
  assert (a ->> 'realizadas')::int = 1 and (a ->> 'programadas')::int = 1 and (a ->> 'por_operar')::int = 0,
    format('1 de 1 y 0 por operar, no «1 de 0»: %s', a);
  assert (a ->> 'total')::int = 1, a::text;
end $$;
reset role;

-- ── Los demás casos, en A y en B (con las horas de cada unidad) ────────────────
do $$
declare s text; c uuid; v_u uuid;
begin
  foreach s in array array['b1', 'b2'] loop
    -- 2. Con lugar hoy a las 08:00 y hecha a las 05:00 (guardia de ayer).
    c := pg_temp.cx(s, 2, 'Adelantada', 'realizada', interval '-2 hours');
    perform pg_temp.lugar(s, c, interval '1 hour');
    -- 3. Urgencia registrada con entrada 06:30 y cerrada con entrada 07:30.
    c := pg_temp.cx(s, 3, 'Urgencia cruzada', 'realizada', interval '30 minutes', 'urgencia');
    perform pg_temp.urgencia(s, c, interval '-30 minutes');
    -- Y una abierta que entró a las 03:00: por operar (sin cerrar) en la de ayer.
    c := pg_temp.cx(s, 4, 'Urgencia abierta', 'programada', null, 'urgencia');
    perform pg_temp.urgencia(s, c, interval '-4 hours');
    -- 4. Externa con lugar hoy a las 13:00.
    c := pg_temp.cx(s, 5, 'Externa', 'programada');
    perform pg_temp.lugar(s, c, interval '6 hours');
    -- 5. Suspendida ayer; hoy alguien le corrige una nota.
    c := pg_temp.cx(s, 6, 'Suspendida tocada', 'suspendida');
    perform pg_temp.suspender(s, c, interval '-10 hours');
    update public.cirugias set notas = 'Nota de hoy' where id = c;
    -- Suspendida ayer y reprogramada para hoy.
    c := pg_temp.cx(s, 7, 'Reprogramada', 'programada');
    perform pg_temp.suspender(s, c, interval '-9 hours', true);
    perform pg_temp.lugar(s, c, interval '8 hours');
    -- 6. Suspendida ayer en la mañana y operada ayer en la noche.
    c := pg_temp.cx(s, 8, 'Suspendida y operada', 'realizada', interval '-8 hours');
    perform pg_temp.suspender(s, c, interval '-22 hours', true);
    -- 7. Cancelada, y dos en el filo de las 07:00.
    perform pg_temp.cx(s, 9, 'Cancelada', 'cancelada');
    perform pg_temp.cx(s, 10, 'Siete en punto', 'realizada', interval '0');
    perform pg_temp.cx(s, 11, 'Un segundo antes', 'realizada', interval '-1 second');
    -- 7 bis. Urgencias que entraron ayer a las 20:00. Suspendida ayer y reprogramada para hoy a las 21:30.
    c := pg_temp.cx(s, 14, 'Urgencia reprogramada', 'programada', null, 'urgencia');
    perform pg_temp.urgencia(s, c, interval '-11 hours');
    perform pg_temp.suspender(s, c, interval '-9 hours', true);
    perform pg_temp.lugar(s, c, interval '14 hours 30 minutes');
    -- Suspendida hoy y reprogramada para hoy.
    c := pg_temp.cx(s, 15, 'Urgencia suspendida hoy', 'programada', null, 'urgencia');
    perform pg_temp.urgencia(s, c, interval '-11 hours');
    perform pg_temp.suspender(s, c, interval '1 minute', true);
    perform pg_temp.lugar(s, c, interval '16 hours');
    -- Suspendida ayer y pasada a mañana, de urgencia y programada.
    c := pg_temp.cx(s, 16, 'Urgencia a otro día', 'programada', null, 'urgencia');
    perform pg_temp.urgencia(s, c, interval '-11 hours');
    perform pg_temp.suspender(s, c, interval '-9 hours', true);
    perform pg_temp.lugar(s, c, interval '30 hours');
    c := pg_temp.cx(s, 17, 'Programada a otro día', 'programada');
    perform pg_temp.suspender(s, c, interval '-9 hours', true);
    perform pg_temp.lugar(s, c, interval '32 hours');
    -- Suspendida ayer, reprogramada y sin lugar otra vez: espera fecha.
    c := pg_temp.cx(s, 18, 'Urgencia sin lugar', 'en_cola', null, 'urgencia');
    perform pg_temp.urgencia(s, c, interval '-11 hours');
    perform pg_temp.suspender(s, c, interval '-9 hours', true);
    -- Reprogramada para hoy y hecha hoy, cerrada sin su hora de entrada.
    c := pg_temp.cx(s, 19, 'Urgencia hecha sin entrada', 'realizada', null, 'urgencia');
    update public.cirugias set salida_quirofano = pg_temp.t(s, interval '3 hours') where id = c;
    perform pg_temp.urgencia(s, c, interval '-11 hours');
    perform pg_temp.suspender(s, c, interval '-9 hours', true);
  end loop;
  -- C, el otro servicio del hospital de A.
  perform pg_temp.cx('b3', 20, 'Solo de C', 'realizada', interval '-5 hours');
  c := pg_temp.cx('b3', 21, 'Solo de C urgencia', 'programada', null, 'urgencia');
  perform pg_temp.urgencia('b3', c, interval '-6 hours');
  c := pg_temp.cx('b3', 22, 'Solo de C suspendida', 'suspendida');
  perform pg_temp.suspender('b3', c, interval '-9 hours');
  -- B, además, dos suyas: su cuenta es otra.
  perform pg_temp.cx('b2', 12, 'Solo de B', 'realizada', interval '-5 hours');
  perform pg_temp.cx('b2', 13, 'Solo de B hoy', 'realizada', interval '1 minute');
end $$;

create or replace function pg_temp.comprobar(ayer jsonb, hoy jsonb) returns void
language plpgsql as $$
declare j jsonb;
begin
  assert pg_temp.esta(ayer, 'Adelantada') = 'realizada' and pg_temp.esta(hoy, 'Adelantada') is null, 'adelantada: ' || hoy::text;
  assert pg_temp.esta(ayer, 'Urgencia cruzada') is null and pg_temp.esta(hoy, 'Urgencia cruzada') = 'realizada',
    'la urgencia cuenta en una sola guardia: ' || ayer::text;
  assert pg_temp.esta(ayer, 'Urgencia abierta') = 'programada' and pg_temp.esta(hoy, 'Urgencia abierta') is null;
  assert pg_temp.esta(ayer, 'Externa') is null and pg_temp.esta(hoy, 'Externa') = 'programada', 'externa por operar: ' || hoy::text;
  assert pg_temp.esta(ayer, 'Suspendida tocada') = 'suspendida' and pg_temp.esta(hoy, 'Suspendida tocada') is null,
    'la suspendida, en la guardia en que se suspendió: ' || hoy::text;
  assert pg_temp.esta(ayer, 'Reprogramada') = 'suspendida' and pg_temp.esta(hoy, 'Reprogramada') = 'programada', ayer::text;
  assert pg_temp.esta(ayer, 'Suspendida y operada') = 'realizada', 'una sola vez: ' || ayer::text;
  assert pg_temp.esta(ayer, 'Cancelada') is null and pg_temp.esta(hoy, 'Cancelada') is null;
  assert pg_temp.esta(hoy, 'Urgencia reprogramada') = 'programada' and pg_temp.esta(ayer, 'Urgencia reprogramada') is null,
    'la urgencia suspendida no cuenta (1529): ' || ayer::text;
  assert pg_temp.esta(hoy, 'Urgencia suspendida hoy') = 'programada' and pg_temp.esta(ayer, 'Urgencia suspendida hoy') is null, ayer::text;
  assert pg_temp.esta(ayer, 'Urgencia a otro día') is null and pg_temp.esta(hoy, 'Urgencia a otro día') is null, ayer::text;
  assert pg_temp.esta(ayer, 'Programada a otro día') = 'suspendida' and pg_temp.esta(hoy, 'Programada a otro día') is null, ayer::text;
  assert pg_temp.esta(ayer, 'Urgencia sin lugar') is null and pg_temp.esta(hoy, 'Urgencia sin lugar') is null, ayer::text;
  assert pg_temp.esta(ayer, 'Urgencia hecha sin entrada') is null and pg_temp.esta(hoy, 'Urgencia hecha sin entrada') = 'realizada', ayer::text;
  assert pg_temp.esta(ayer, 'Siete en punto') is null and pg_temp.esta(hoy, 'Siete en punto') = 'realizada';
  assert pg_temp.esta(ayer, 'Un segundo antes') = 'realizada' and pg_temp.esta(hoy, 'Un segundo antes') is null;
  foreach j in array array[ayer, hoy] loop
    assert (j ->> 'total')::int = (j ->> 'realizadas')::int + (j ->> 'por_operar')::int, 'total = realizadas + por operar: ' || j::text;
    assert j ->> 'programadas' = j ->> 'total', j::text;
    assert jsonb_array_length(j -> 'lista') = (j ->> 'total')::int + (j ->> 'suspendidas')::int, 'la lista cuadra: ' || j::text;
  end loop;
end $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'));
do $$
declare a jsonb := pg_temp.dice('ayer'); h jsonb := pg_temp.dice('hoy');
begin
  perform pg_temp.comprobar(a, h);
  -- Ayer: Angel, Adelantada, Suspendida y operada, Un segundo antes; por operar, Urgencia abierta; 3 suspendidas.
  assert (a ->> 'realizadas')::int = 4 and (a ->> 'por_operar')::int = 1 and (a ->> 'suspendidas')::int = 3, a::text;
  -- Hoy: Urgencia cruzada, Siete en punto y Urgencia hecha sin entrada; por operar, Externa, Reprogramada y dos urgencias.
  assert (h ->> 'realizadas')::int = 3 and (h ->> 'por_operar')::int = 4 and (h ->> 'suspendidas')::int = 0, h::text;
  -- 9. Nada de la vecina.
  assert a::text not like '%Solo de%' and h::text not like '%Solo de%', 'ni la vecina ni el otro servicio: ' || a::text;
end $$;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$
declare a jsonb := pg_temp.dice('ayer'); h jsonb := pg_temp.dice('hoy');
begin
  -- C solo cuenta lo suyo, en el mismo hospital que A.
  assert (a ->> 'realizadas')::int = 1 and (a ->> 'por_operar')::int = 1 and (a ->> 'suspendidas')::int = 1
     and (h ->> 'total')::int = 0 and (h ->> 'suspendidas')::int = 0, a::text || h::text;
end $$;
select pg_temp.cuenta(pg_temp.u('f2'));
do $$
declare a jsonb := pg_temp.dice('ayer'); h jsonb := pg_temp.dice('hoy');
begin
  perform pg_temp.comprobar(a, h);
  assert (a ->> 'realizadas')::int = 4 and pg_temp.esta(a, 'Caso Angel') is null and pg_temp.esta(a, 'Solo de B') = 'realizada', a::text;
  assert (h ->> 'realizadas')::int = 4 and pg_temp.esta(h, 'Solo de B hoy') = 'realizada', h::text;
end $$;

-- ── 8. «Sin cama» y su lista ───────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'));
do $$
declare i jsonb;
begin
  perform app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Espera Ficticia', p_via_ingreso => 'urgencias', p_nss => '1313000099', p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura', p_requiere_protocolo => false, p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false);
  i := app.hoy_en_el_piso() -> 'ingresos';
  assert (i ->> 'sin_cama')::int = 1, i::text;
  assert (select count(*) from jsonb_array_elements(i -> 'lista') x where (x ->> 'sin_cama')::boolean) = 1, 'la lista lo dice: ' || i::text;
end $$;
reset role;
insert into public.salidas_de_unidad (unidad_id, servicio_id, estancia_id, motivo, destino, salio_en)
select e.unidad_id, e.servicio_id, e.id, 'estudio', 'Tomografía', now() from public.estancias e where e.servicio_id = pg_temp.u('b1');
set local role authenticated;
do $$
declare i jsonb := app.hoy_en_el_piso() -> 'ingresos';
begin
  assert (i ->> 'sin_cama')::int = 0, i::text;
  assert not exists (select from jsonb_array_elements(i -> 'lista') x where (x ->> 'sin_cama')::boolean), 'fuera no es sin cama: ' || i::text;
end $$;

-- ── 8 bis. «Pendientes nuevos» sin los anulados ─────────────────────────────────
do $$
declare v_est uuid := (select id from public.estancias where servicio_id = pg_temp.u('b1')); v_p uuid;
begin
  perform app.fn_crear_pendiente(v_est, 'otro', 'Uno que se queda', '{}', gen_random_uuid());
  v_p := (app.fn_crear_pendiente(v_est, 'otro', 'Uno por error', '{}', gen_random_uuid())).id;
  assert (app.pase_de_visita() ->> 'agregados_servicio')::int = 2, app.pase_de_visita() ->> 'agregados_servicio';
  perform app.fn_anular_pendiente(v_p, 'repetido');
  assert (app.pase_de_visita() ->> 'agregados_servicio')::int = 1, 'el anulado no cuenta';
end $$;

-- ── 8 ter. Internado: urgencia suspendida, reprogramada y desprogramada ─────────────
-- Con las funciones de Quirófano y por los tres caminos (0921, «Mi servicio» y la mesa): sin lugar vivo no es de
-- ningún día, aunque su preparación guarde la fecha que tenía (revisión de Quirófano, 26-dic).
reset role;
-- El primer día hábil desde pasado mañana (de mañana en adelante a cualquier hora, sin caer en festivo).
create or replace function pg_temp.dias_faltan() returns integer
language sql stable security definer as $$
  select min(k) from generate_series(2, 12) k
   where not exists (select from app.festivos_de_unidad(pg_temp.u('a1'), app.dia_de_guardia_de(pg_temp.u('b1'), now()) + k,
                                                        app.dia_de_guardia_de(pg_temp.u('b1'), now()) + k))
$$;
create or replace function pg_temp.ese() returns date
language sql stable security definer as $$
  select app.dia_de_guardia_de(pg_temp.u('b1'), now()) + pg_temp.dias_faltan()
$$;
create or replace function pg_temp.ese_dia() returns jsonb
language sql stable security definer as $$
  select app.cirugias_de_la_guardia(app.dia_de_guardia_de(pg_temp.u('b1'), now()) + pg_temp.dias_faltan())
$$;
create or replace function pg_temp.tyo() returns uuid
language sql stable security definer as $$
  select id from public.servicios_hospital where unidad_id = pg_temp.u('a1') and abreviatura = 'TyO' and quitado_en is null
$$;
create or replace function pg_temp.lugar_vivo(c uuid) returns public.programaciones_quirofano
language sql stable security definer as $$
  select p from public.programaciones_quirofano p where p.cirugia_id = c and p.liberada_en is null
$$;
-- La suspendida vuelve a la cola, como al reprogramarla.
create or replace function pg_temp.a_la_cola(c uuid) returns void
language sql security definer as $$
  update public.cirugias set estado = 'en_cola' where id = c;
  update public.cirugia_suspensiones set resuelta_en = now() where cirugia_id = c and resuelta_en is null
$$;
create or replace function pg_temp.fecha_guardada(c uuid) returns date
language sql stable security definer as $$ select fecha_cirugia from public.cirugia_preparacion where cirugia_id = c $$;
-- La semana de ese día, en junta: la mesa la reparte.
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select j.unidad_id, pg_temp.u('b1'), j.id, w.l, daterange(w.l, w.l + 7), now() - interval '3 hours', now() - interval '1 hour', now() + interval '3 hours'
  from public.colegiada_juntas j
 cross join (select app.lunes_de(app.dia_de_guardia_de(pg_temp.u('b1'), now()) + pg_temp.dias_faltan()) as l) w
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null
on conflict do nothing;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'));
do $$
declare
  v_camino text; n integer := 0; e uuid; c uuid; p public.programaciones_quirofano;
  -- La de la colegiada y la propia del servicio («Mi servicio» solo mueve lo de la suya).
  v_mesa uuid := app.fn_guardar_sala(null, '{"nombre": "Sala mesa", "turnos": ["matutino"], "opera_fin_de_semana": true}', null);
  v_propia uuid := app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala propia', 'turnos', jsonb_build_array('matutino'),
                     'opera_fin_de_semana', true, 'admite', 'lista', 'permitidos', jsonb_build_array(pg_temp.tyo())), null);
  v_dia date := pg_temp.ese();
begin
  foreach v_camino in array array['desprogramar', 'mi_servicio', 'mesa'] loop
    n := n + 1;
    e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
      p_nombre_completo => 'Internado Ficticio ' || v_camino, p_via_ingreso => 'urgencias', p_nss => '131300008' || n, p_agregado => '1M2000OR',
      p_diagnostico_texto => 'Fractura', p_requiere_protocolo => true, p_comorbilidades => '{}',
      p_sin_alergias_conocidas => true, p_anticoagulante => false, p_cama => '40' || n) ->> 'estancia_id')::uuid;
    c := app.fn_solicitar_urgencia(jsonb_build_object('estancia_id', e), jsonb_build_object('entrada_en', pg_temp.t('b1', interval '-11 hours'),
      'diagnostico_cie10', 'T14.2', 'diagnostico_texto', 'Fractura expuesta de tibia', 'procedimiento_cie9', '7936',
      'procedimiento_texto', 'Osteosíntesis de tibia', 'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('e1')), gen_random_uuid());
    perform app.fn_suspender(c, 'suspendida', 'falta_personal');
    perform app.fn_programar_sin_protocolo(e, 'urgencia');
    if v_camino = 'mesa' then
      perform pg_temp.a_la_cola(c);
      perform pg_temp.programar_por_hora(c, null, v_mesa, pg_temp.t('b1', make_interval(days => pg_temp.dias_faltan(), hours => 3)), 60,
                                         p_sin_protocolo => true);
    else
      perform app.fn_ms_reprogramar(c, v_propia, v_dia, 'matutino', 1::smallint, p_sin_protocolo => true, p_festivo_ok => true);
    end if;
    assert (pg_temp.ese_dia() ->> 'por_operar')::int = 1, v_camino || ', con su lugar: ' || pg_temp.ese_dia()::text;
    p := pg_temp.lugar_vivo(c);
    case v_camino
      when 'desprogramar' then perform app.fn_desprogramar(p.id);
      when 'mi_servicio' then perform app.fn_ms_desprogramar(p.id, p.version);
      else perform app.fn_mesa_liberar(p.id, p.version);
    end case;
    assert (pg_temp.lugar_vivo(c)).id is null and pg_temp.fecha_guardada(c) is not null, v_camino || ': la preparación guarda la fecha';
    assert (pg_temp.ese_dia() ->> 'total')::int = 0, v_camino || ', sin lugar: ' || pg_temp.ese_dia()::text;
    assert pg_temp.esta(pg_temp.dice('hoy'), 'Internado Ficticio ' || v_camino) is null, v_camino || ': la urgencia suspendida no cuenta (1529)';
  end loop;
end $$;

-- ── 9. Sin sesión, ceros; anon no la ejecuta ───────────────────────────────────
select pg_temp.cuenta(null);
do $$
begin
  assert app.cirugias_de_la_guardia(current_date) ->> 'total' = '0'
     and app.cirugias_de_la_guardia(current_date) -> 'lista' = '[]'::jsonb;
  assert not has_function_privilege('anon', 'app.cirugias_de_la_guardia(date)', 'execute');
end $$;
reset role;
rollback;
