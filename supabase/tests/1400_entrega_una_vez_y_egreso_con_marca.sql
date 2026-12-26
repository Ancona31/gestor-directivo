-- Pruebas de 1400 (pedido 2026-12-26-16).
-- 1. Entrega de guardia: cada cirugía sale una sola vez, en la guardia en que entró a quirófano. Dos entregas
--    seguidas («primera» y «segunda», con las 07:00 de en medio) de dos hospitales: A (Mérida) y B (Tijuana).
-- 2. «Deshacer egreso» reabre lo que cerró el egreso y nada de lo que cerró una persona, escriba lo que escriba.
-- 3. Con cientos de cirugías de casos mezclados, la entrega y app.cirugias_de_la_guardia (1313) ponen cada una en la
--    misma guardia.
-- C es otro servicio del hospital de A: no ve ni cuenta nada de A.
-- Vale a cualquier hora y cualquier día: las 07:00 de en medio son las de ayer (de guardia) de cada unidad, así que las
-- dos guardias ya pasaron completas. Para leer las dos entregas se fija cuál relevo toca (lo demás es lo de verdad).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001400' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
-- El día de las 07:00 de en medio, y un instante contado desde ellas.
create or replace function pg_temp.dia(s text) returns date
language sql stable security definer as $$ select app.dia_de_guardia_de(pg_temp.u(s), now()) - 1 $$;
create or replace function pg_temp.t(s text, corrimiento interval) returns timestamptz
language sql stable security definer as $$ select app.inicio_de_guardia(pg_temp.u(s), pg_temp.dia(s)) + corrimiento $$;
-- Cuál relevo se lee: 0, la primera entrega (hasta las 07:00 de en medio); 1, la segunda (desde ellas).
create or replace function app.periodo_de_la_entrega()
returns table (corte date, desde timestamptz, hasta timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d, app.inicio_de_guardia(app.servicio_id(), d - 1), app.inicio_de_guardia(app.servicio_id(), d)
    from (select app.dia_de_guardia_de(app.servicio_id(), now()) - 1 + current_setting('prueba.relevo')::int) x (d)
$$;

create temp table k (s text, nombre text, id uuid, primary key (s, nombre));
create or replace function pg_temp.k(s text, n text) returns uuid
language sql stable as $$ select id from k where k.s = $1 and nombre = n $$;
create or replace function pg_temp.guardar(s text, n text, v uuid) returns uuid
language sql as $$ insert into k values (s, n, v) returning id $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1400', 'America/Merida'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1400', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía C', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 30, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ficticio A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ficticio B', pg_temp.u('f2')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ficticio C', pg_temp.u('f3'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Dra. Base Ficticia A'),
  (pg_temp.u('c2'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Dra. Base Ficticia B');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select p.id, p.unidad_id, p.servicio_id, '9914000' || right(p.id::text, 1) from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c2'));

-- El NSS sale del hospital y del número del caso.
create or replace function pg_temp.nss(s text, n integer) returns text
language sql immutable as $$ select '1400' || right(s, 1) || lpad(n::text, 5, '0') $$;
create or replace function pg_temp.ingresar(s text, n integer, caso text, cuando interval, via public.via_ingreso default 'urgencias',
                                            cirugia uuid default null, es_grave boolean default false) returns uuid
language sql as $$
  select pg_temp.guardar(s, caso, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Ficticio ' || caso, p_via_ingreso => via, p_nss => pg_temp.nss(s, n), p_agregado => '1M1980OR',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false, p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_cama => '4' || lpad(n::text, 2, '0'),
    p_ingreso_en => pg_temp.t(s, cuando), p_medico_tratante_id => case when via = 'posquirurgico' then pg_temp.u('c' || right(s, 1)) end,
    p_cirugia_id => cirugia, p_grave => es_grave, p_grave_motivo => case when es_grave then 'Choque' end) ->> 'estancia_id')::uuid)
$$;
create or replace function pg_temp.urgencia(s text, paciente jsonb, entrada interval) returns uuid
language sql as $$
  select app.fn_solicitar_urgencia(paciente, jsonb_build_object('entrada_en', pg_temp.t(s, entrada),
    'diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia', 'procedimiento_cie9', '78.17',
    'procedimiento_texto', 'Lavado y fijación externa de tibia', 'motivo', 'fractura_expuesta',
    'cirujano_id', pg_temp.u('c' || right(s, 1))), gen_random_uuid())
$$;
create or replace function pg_temp.fuera(s text, n integer, caso text) returns jsonb
language sql immutable as $$
  select jsonb_build_object('nombre', 'Ficticio ' || caso, 'edad', '46', 'sexo', 'M', 'nss', pg_temp.nss(s, n), 'agregado', '1M1980OR')
$$;
create or replace function pg_temp.cerrar(s text, c uuid, entrada interval, salida interval, mas jsonb default '{}') returns void
language sql as $$
  select app.fn_cerrar_cirugia(c, jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', pg_temp.t(s, entrada), 'salida', pg_temp.t(s, salida), 'mayor', true, 'herida', 'limpia',
    'sale', 'en_evolucion', 'razon', 'se_agravo') || mas)
$$;
-- En qué secciones de esa entrega sale el paciente del caso.
create or replace function pg_temp.sale(relevo integer, s text, caso text) returns text
language sql as $$
  select set_config('prueba.relevo', relevo::text, true);
  select coalesce(string_agg(x ->> 'clave', ',' order by x ->> 'clave'), '')
    from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p
   where (p ->> 'estancia_id')::uuid = pg_temp.k(s, caso)
$$;
create or replace function pg_temp.fila(relevo integer, s text, caso text, seccion text) returns jsonb
language sql as $$
  select set_config('prueba.relevo', relevo::text, true);
  select p from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p
   where (p ->> 'estancia_id')::uuid = pg_temp.k(s, caso) and x ->> 'clave' = seccion
$$;
create or replace function pg_temp.espera(s text, caso text, primera text, segunda text) returns void
language plpgsql as $$
begin
  assert (pg_temp.sale(0, s, caso), pg_temp.sale(1, s, caso)) = (primera, segunda),
    format('%s · %s: primera «%s» y segunda «%s»; debía ser «%s» y «%s»', s, caso, pg_temp.sale(0, s, caso), pg_temp.sale(1, s, caso),
           primera, segunda);
end $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

-- ── 1. Los casos, con las funciones de la app ───────────────────────────────────
set local role authenticated;
do $$
declare s text; c uuid;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    -- Caso 1: urgencia registrada con entrada 06:30 y cerrada con entrada 07:30.
    c := pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 1, 'cruzada', '-40 hours')), '-30 minutes');
    perform pg_temp.espera(s, 'cruzada', 'posoperados', '');  -- a las 06:55 la presenta abierta la que sale
    perform pg_temp.cerrar(s, c, '30 minutes', '90 minutes');
    -- Caso 2: de fuera del censo, 06:30 a 08:00; ingresa posquirúrgico a las 08:32.
    c := pg_temp.urgencia(s, pg_temp.fuera(s, 2, 'ingresada'), '-30 minutes');
    perform pg_temp.cerrar(s, c, '-30 minutes', '1 hour');
    perform pg_temp.ingresar(s, 2, 'ingresada', '92 minutes', 'posquirurgico', c);
    -- Lo mismo, grave: encabeza la entrega y «también» no lo repite como operado.
    c := pg_temp.urgencia(s, pg_temp.fuera(s, 3, 'grave'), '-30 minutes');
    perform pg_temp.cerrar(s, c, '-30 minutes', '1 hour');
    perform pg_temp.ingresar(s, 3, 'grave', '92 minutes', 'posquirurgico', c, true);
    -- Al revés: ingresó 06:00 y entró a quirófano 07:30.
    c := pg_temp.urgencia(s, pg_temp.fuera(s, 4, 'antes'), '30 minutes');
    perform pg_temp.cerrar(s, c, '30 minutes', '1 hour');
    perform pg_temp.ingresar(s, 4, 'antes', '-1 hour', 'posquirurgico', c);
    -- Operado e ingresado en la misma guardia: en las dos secciones de una sola entrega, como hoy.
    c := pg_temp.urgencia(s, pg_temp.fuera(s, 5, 'misma'), '-5 hours');
    perform pg_temp.cerrar(s, c, '-5 hours', '-4 hours');
    perform pg_temp.ingresar(s, 5, 'misma', '-3 hours', 'posquirurgico', c);
    -- Registrada 06:30, ingresa posquirúrgico 06:50 con ella abierta, se liga y se cierra con entrada 07:30.
    c := pg_temp.urgencia(s, pg_temp.fuera(s, 15, 'ligada'), '-30 minutes');
    perform app.fn_ligar_cirugia(pg_temp.ingresar(s, 15, 'ligada', '-10 minutes', 'posquirurgico'), c);
    perform pg_temp.espera(s, 'ligada', 'ingresos,posoperados', '');  -- a las 06:55, abierta
    perform pg_temp.cerrar(s, c, '30 minutes', '90 minutes');
    -- La que registra el propio embudo del ingreso, con su hora corregida al cerrar.
    c := (app.fn_urgencia_del_ingreso(pg_temp.ingresar(s, 16, 'del embudo', '-10 minutes', 'posquirurgico'),
      jsonb_build_object('diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia', 'procedimiento_cie9', '78.17',
        'procedimiento_texto', 'Lavado y fijación externa de tibia', 'motivo', 'fractura_expuesta',
        'cirujano_id', pg_temp.u('c' || right(s, 1))), gen_random_uuid()) ->> 'cirugia_id')::uuid;
    perform pg_temp.cerrar(s, c, '30 minutes', '90 minutes');
    -- Posquirúrgico sin cirugía registrada (la operaron en otra parte): por su ingreso, como hoy.
    perform pg_temp.ingresar(s, 6, 'sin registro', '-2 hours', 'posquirurgico');
    -- Sin cerrar, que entró a las 05:00; una que cruza las 07:00 y una que entra a las 07:00 en punto.
    perform pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 7, 'abierta', '-40 hours')), '-2 hours');
    c := pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 8, 'cruza', '-40 hours')), '-1 hour');
    perform pg_temp.cerrar(s, c, '-1 hour', '2 hours');
    c := pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 9, 'en punto', '-40 hours')), '0');
    perform pg_temp.cerrar(s, c, '0', '1 hour');
    -- Suspendidas: una se queda así; la otra se reprograma y se opera después (abajo).
    c := pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 10, 'suspendida', '-40 hours')), '-5 hours');
    perform app.fn_suspender(c, 'suspendida', 'falta_personal');
    c := pg_temp.guardar(s, 'cx reprogramada',
                         pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 11, 'reprogramada', '-40 hours')), '-5 hours'));
    perform app.fn_suspender(c, 'suspendida', 'falta_personal');
    -- Para las que se arman abajo.
    perform pg_temp.guardar(s, 'cx sin entrada',
                            pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 12, 'sin entrada', '-40 hours')), '-30 minutes'));
    perform pg_temp.cerrar(s, pg_temp.k(s, 'cx sin entrada'), '-30 minutes', '1 hour');
    perform pg_temp.guardar(s, 'cx desprogramada',
                            pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 13, 'desprogramada', '-40 hours')), '-5 hours'));
    perform app.fn_suspender(pg_temp.k(s, 'cx desprogramada'), 'suspendida', 'falta_personal');
  end loop;
end $$;
reset role;

-- En la vida real el ingreso se captura a su hora, y la urgencia a la suya; en esta transacción todo es del mismo instante.
set local session_replication_role = replica;
-- «antes» ingresó a las 06:00, pero se capturó al salir de quirófano.
update public.estancias e set creado_en = e.ingreso_en + case k.nombre when 'antes' then interval '3 hours' else interval '0' end
  from k where k.id = e.id;
update public.cirugia_urgencias set solicitada_en = entrada_en where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
set local session_replication_role = origin;

-- Lo que ninguna función deja hacer en el pasado, puesto como queda: reprogramada (sin operar), cerrada sin su hora de
-- entrada (registro viejo), desprogramada con su fecha guardada, y la cirugía de una externa ya realizada.
update public.cirugias set estado = 'programada' where id in (select id from k where nombre = 'cx reprogramada');
update public.cirugias set entrada_quirofano = null where id in (select id from k where nombre = 'cx sin entrada');
update public.cirugias set estado = 'en_cola' where id in (select id from k where nombre = 'cx desprogramada');
insert into public.cirugia_preparacion (cirugia_id, unidad_id, servicio_id, estancia_id, fecha_cirugia)
select c.id, c.unidad_id, c.servicio_id, c.estancia_id, pg_temp.dia(k.s) from k join public.cirugias c on c.id = k.id
 where k.nombre = 'cx desprogramada'
on conflict (cirugia_id) do update set fecha_cirugia = excluded.fecha_cirugia;
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
select pg_temp.u('d' || right(s, 1)), v.unidad_id, v.id, pg_temp.nss(s, 14), '1M1980OR', 'Ficticio externa', 'M'
  from unnest(array['b1', 'b2']) s join public.servicios v on v.id = pg_temp.u(s);
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, modalidad, diagnostico_cie10, diagnostico_texto,
                             procedimiento_planeado_cie9, procedimiento_planeado_texto, cirujano_id)
select p.id, p.unidad_id, p.servicio_id, p.id, 'externa', 'programada', 'hospitalizacion', 'T14.2', 'Fractura de prueba', '78.17',
       'Osteosíntesis de prueba', pg_temp.u('c' || right(p.id::text, 1))
  from public.pacientes p where p.id in (pg_temp.u('d1'), pg_temp.u('d2'));
set local role authenticated;
do $$
declare s text;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    -- Externa: entra 06:30, sale 08:00 y se interna al salir.
    perform pg_temp.cerrar(s, pg_temp.u('d' || right(s, 1)), '-30 minutes', '1 hour', '{"destino": "interna"}');
    perform pg_temp.guardar(s, 'externa', (select estancia_id from public.cirugias where id = pg_temp.u('d' || right(s, 1))));
    assert pg_temp.k(s, 'externa') is not null, 'la externa se internó';
  end loop;
end $$;

create or replace function pg_temp.comprobar(s text) returns void
language plpgsql as $$
begin
  perform pg_temp.espera(s, 'cruzada', '', 'posoperados');
  perform pg_temp.espera(s, 'ingresada', 'posoperados', 'ingresos');
  assert pg_temp.fila(0, s, 'ingresada', 'posoperados') #>> '{cirugia_guardia,procedimiento}' = 'Lavado y fijación externa de tibia';
  perform pg_temp.espera(s, 'antes', 'ingresos', 'posoperados');
  assert pg_temp.fila(1, s, 'antes', 'posoperados') -> 'cirugia_guardia' is not null, 'con sus datos';
  assert pg_temp.fila(0, s, 'grave', 'graves') -> 'tambien' = '["posoperados"]'
     and pg_temp.fila(1, s, 'grave', 'graves') -> 'tambien' = '["ingresos"]'
     and pg_temp.fila(1, s, 'grave', 'graves') -> 'cirugia_guardia' is null, format('grave: %s', pg_temp.fila(1, s, 'grave', 'graves') -> 'tambien');
  perform pg_temp.espera(s, 'misma', 'ingresos,posoperados', '');
  perform pg_temp.espera(s, 'sin registro', 'ingresos,posoperados', '');
  perform pg_temp.espera(s, 'ligada', 'ingresos', 'posoperados');
  perform pg_temp.espera(s, 'del embudo', 'ingresos', 'posoperados');
  perform pg_temp.espera(s, 'abierta', 'posoperados', '');
  perform pg_temp.espera(s, 'cruza', 'posoperados', '');
  perform pg_temp.espera(s, 'en punto', '', 'posoperados');
  perform pg_temp.espera(s, 'sin entrada', 'posoperados', '');
  perform pg_temp.espera(s, 'suspendida', '', '');
  perform pg_temp.espera(s, 'desprogramada', '', '');
  perform pg_temp.espera(s, 'externa', 'posoperados', 'ingresos');
end $$;
do $$
declare s text;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    perform pg_temp.comprobar(s);
    -- Suspendida y reprogramada: no es «operada» en la guardia en que se suspendió…
    perform pg_temp.espera(s, 'reprogramada', '', '');
    -- …y sale una vez, cuando de verdad entra.
    perform pg_temp.cerrar(s, pg_temp.k(s, 'cx reprogramada'), '3 hours', '4 hours');
    perform pg_temp.espera(s, 'reprogramada', '', 'posoperados');
  end loop;
end $$;

-- Un reoperado: posquirúrgico sin registro en la primera guardia y otra cirugía en la segunda. Son dos cirugías.
do $$
declare s text; c uuid;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    c := pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.k(s, 'sin registro')), '5 hours');
    perform pg_temp.guardar(s, 'cx reoperado', c);
    perform pg_temp.espera(s, 'sin registro', 'ingresos,posoperados', 'posoperados');
    perform pg_temp.cerrar(s, c, '5 hours', '6 hours');
  end loop;
end $$;
do $$
declare s text;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    perform pg_temp.espera(s, 'sin registro', 'ingresos,posoperados', 'posoperados');
    assert pg_temp.fila(0, s, 'sin registro', 'posoperados') -> 'cirugia_guardia' is null
       and (pg_temp.fila(1, s, 'sin registro', 'posoperados') #>> '{cirugia_guardia,cirugia_id}')::uuid = pg_temp.k(s, 'cx reoperado');
  end loop;
end $$;

-- C y B no ven nada de A.
do $$
declare r integer; todos uuid[]; v text;
begin
  foreach v in array array['f3', 'f2'] loop
    perform pg_temp.cuenta(pg_temp.u(v));
    for r in 0..1 loop
      perform set_config('prueba.relevo', r::text, true);
      select coalesce(array_agg((p ->> 'estancia_id')::uuid), '{}') into todos
        from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p;
      assert not todos && (select array_agg(id) from k where s = 'b1'), v || ' ve pacientes de A';
      assert v <> 'f3' or todos = '{}', 'el otro servicio del hospital, vacío';
    end loop;
  end loop;
end $$;

-- ── 2. «Deshacer egreso» ─────────────────────────────────────────────────────────
do $$
declare s text; e uuid; p uuid;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    e := pg_temp.ingresar(s, 20, 'egreso', '1 hour');
    -- Dos que cierra una persona con una nota que empieza igual que las del egreso; uno es la vuelta de una serie.
    p := pg_temp.guardar(s, 'persona', (app.fn_crear_pendiente(e, 'otro', 'Avisar a trabajo social')).id);
    perform app.fn_decidir_pendiente(p, 'hecho', 'Al egreso: ya se le explicó a la familia');
    perform pg_temp.guardar(s, 'serie persona', (app.fn_serie_crear(e, 'otro', 'Glucemia capilar') ->> 'serie_id')::uuid);
    p := pg_temp.guardar(s, 'vuelta persona', (select v.pendiente_id from public.pendiente_serie_vueltas v where v.serie_id = pg_temp.k(s, 'serie persona')));
    perform app.fn_decidir_pendiente(p, 'hecho', 'Al egreso: 98 mg/dl');
    -- Los que cierra el egreso: el prioritario del jefe, una serie y uno cualquiera.
    p := pg_temp.guardar(s, 'prioritario', (app.fn_crear_pendiente(e, 'otro', 'Pedir resumen clínico')).id);
    perform app.fn_prioridad_marcar(p);
    perform pg_temp.guardar(s, 'serie', (app.fn_serie_crear(e, 'otro', 'Vigilar drenaje') ->> 'serie_id')::uuid);
    perform pg_temp.guardar(s, 'vuelta', (select v.pendiente_id from public.pendiente_serie_vueltas v where v.serie_id = pg_temp.k(s, 'serie')));
    perform pg_temp.guardar(s, 'ambulancia', (app.fn_crear_pendiente(e, 'solicitar_ambulancia')).id);
    perform pg_temp.guardar(s, 'normal', (app.fn_crear_pendiente(e, 'otro', 'Llamar al familiar')).id);
  end loop;
end $$;
reset role;
-- La persona los cerró 30 segundos antes del egreso (aquí todo es del mismo instante).
set local session_replication_role = replica;
update public.pendientes set cerrado_en = cerrado_en - interval '30 seconds'
 where id in (select id from k where nombre in ('persona', 'vuelta persona'));
set local session_replication_role = origin;

create or replace function pg_temp.reabierto(s text, n text) returns boolean
language sql stable security definer as $$
  select exists (select from public.pendientes x where x.anterior_id = pg_temp.k(s, n) and x.estado = 'abierto')
$$;
create or replace function pg_temp.pendiente(s text, n text) returns public.pendientes
language sql stable security definer as $$ select x from public.pendientes x where x.id = pg_temp.k(s, n) $$;
create or replace function pg_temp.vuelven(s text) returns void
language plpgsql as $$
declare n text;
begin
  perform app.fn_deshacer_egreso(pg_temp.k(s, 'egreso'), 'Se egresó por error');
  foreach n in array array['prioritario', 'vuelta', 'normal', 'ambulancia'] loop
    assert pg_temp.reabierto(s, n), s || ' · lo cerró el egreso y no volvió: ' || n;
  end loop;
  foreach n in array array['persona', 'vuelta persona'] loop
    assert not pg_temp.reabierto(s, n), s || ' · lo cerró una persona y se reabrió: ' || n;
  end loop;
end $$;
grant execute on all functions in schema pg_temp to public;

-- A, con la marca. B, como un egreso de antes de 1400: sin ella.
set local role authenticated;
do $$
declare s text; r jsonb;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    r := app.fn_egresar_censo(pg_temp.k(s, 'egreso'), 'alta_voluntaria', 'ambulancia', 'disponible', p_pendientes => 'no_aplican');
    assert (r ->> 'egresado')::boolean, r::text;
    assert (pg_temp.pendiente(s, 'vuelta')).cierre_nota = 'Al egreso: la serie termina'
       and (pg_temp.pendiente(s, 'prioritario')).cierre_nota = 'Al egreso: no se completó (alta voluntaria)', 'las notas no cambian';
  end loop;
end $$;
select pg_temp.cuenta(pg_temp.u('f1'));
do $$ begin perform pg_temp.vuelven('b1'); end $$;
reset role;
do $$
declare n text;
begin
  foreach n in array array['prioritario', 'vuelta', 'normal', 'ambulancia'] loop
    assert (pg_temp.pendiente('b1', n)).cerrado_al_egreso, 'con su marca: ' || n;
  end loop;
  foreach n in array array['persona', 'vuelta persona'] loop
    assert not (pg_temp.pendiente('b1', n)).cerrado_al_egreso, 'una persona no la pone: ' || n;
  end loop;
end $$;
set local session_replication_role = replica;
update public.pendientes set cerrado_al_egreso = false where estancia_id = pg_temp.k('b2', 'egreso');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'));
do $$
declare v_estado text;
begin
  -- La vecina no deshace nada de A.
  begin
    perform app.fn_deshacer_egreso(pg_temp.k('b1', 'egreso'));
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate;
  end;
  assert v_estado = 'P0002', coalesce(v_estado, 'no falló');
  perform pg_temp.vuelven('b2');
end $$;
reset role;

-- La marca solo nace al cerrar, y la app no la escribe.
do $$
declare v_estado text;
begin
  assert not has_column_privilege('authenticated', 'public.pendientes', 'cerrado_al_egreso', 'update')
     and not has_column_privilege('authenticated', 'public.pendientes', 'cerrado_al_egreso', 'insert')
     and not has_function_privilege('authenticated', 'app.lo_cerro_el_egreso(public.pendientes, timestamptz)', 'execute');
  begin
    update public.pendientes set cerrado_al_egreso = true where id = pg_temp.k('b1', 'persona');
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate;
  end;
  assert v_estado = 'P0001', 'no se pone a un pendiente ya cerrado';
end $$;

-- ── 3. Muchas a la vez: la entrega y «Cómo va la guardia» ponen cada cirugía en la misma guardia ───────────
-- Un paciente por cirugía. Diferencias aceptadas: la entrega solo trae las ligadas a un internamiento (todas estas lo
-- están), una por paciente, y no las realizadas sin ninguna hora (caso 8).
create temp table muchas as
select s, n, clase, via, gen_random_uuid() as id, gen_random_uuid() as est, gen_random_uuid() as pac,
       pg_temp.t(s, o) as hora,  -- con que se registró la urgencia o, sin ella, la de entrada o salida
       pg_temp.t(s, o) + case n % 5 when 0 then '-90 minutes' when 1 then '0' when 2 then '45 minutes' when 3 then '10 hours'
                                    else '25 hours' end::interval as otra  -- la que dice el cierre
  from (select s, clase, via, o, row_number() over (partition by s order by clase, via, o)::int as n
          from unnest(array['b1', 'b2']) s, generate_series(1, 13) clase,
               unnest(array['urgencias', 'posquirurgico', 'consulta_externa']) via,
               unnest(array['-26 hours', '-20 hours', '-30 minutes', '-1 second', '0', '30 minutes', '5 hours', '23 hours',
                            '26 hours']::interval[]) o
         -- El posquirúrgico cuya cirugía no tiene hora de entrada posible sale por su ingreso: se prueba arriba.
         where via <> 'posquirurgico' or clase not in (8, 9, 11)) x;
-- clase: 1 realizada con entrada; 2 urgencia cerrada con otra entrada; 3 urgencia abierta; 4 suspendida; 5 suspendida y
-- reprogramada; 6 suspendida, reprogramada y operada; 7 realizada solo con salida; 8 realizada sin ninguna hora;
-- 9 programada sin operar; 10 urgencia cerrada solo con salida; 11 urgencia cancelada; 12 suspendida y desprogramada;
-- 13 suspendida y operada, solo con salida.
set local session_replication_role = replica;
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
select m.pac, v.unidad_id, v.id, '15' || right(m.s, 1) || lpad(m.n::text, 7, '0'), '1M1980OR', 'Ficticio ' || m.n, 'M'
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s);
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, ingreso_en, creado_en, edad_al_ingreso,
                              diagnostico_cie10, diagnostico_texto, requiere_protocolo, estado, estado_manual, estado_motivo, ingresado_por)
select m.est, v.unidad_id, v.id, m.pac, gen_random_uuid(), m.via::public.via_ingreso, i.en, i.en, 46, 'T14.2', 'Fractura de prueba', false,
       'en_evolucion', true, 'Vigilancia posquirúrgica', pg_temp.u('e' || right(m.s, 1))
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s)
 cross join lateral (select m.hora + case m.via when 'posquirurgico' then interval '20 minutes' else interval '-48 hours' end as en) i;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto,
                             entrada_quirofano, salida_quirofano, cerrada_en)
select m.id, v.unidad_id, v.id, m.pac, m.est,
       case when clase in (1, 7, 8, 9) then 'piso' else 'urgencia' end::public.origen_cirugia,
       case when clase in (1, 2, 6, 7, 8, 10, 13) then 'realizada' when clase in (3, 5, 9) then 'programada'
            when clase = 4 then 'suspendida' when clase = 11 then 'cancelada' else 'en_cola' end::public.estado_cirugia,
       'Osteosíntesis de prueba',
       case clase when 1 then hora when 2 then otra when 6 then otra end,
       case clase when 1 then hora when 2 then otra when 6 then otra when 7 then hora - interval '40 minutes' when 10 then otra when 13 then otra end + interval '40 minutes',
       case when clase in (1, 2, 6, 7, 8, 10, 13) then greatest(hora, otra) + interval '2 hours' end
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s);
insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por, solicitada_en,
                                      folio_texto, clave_idempotencia)
select v.unidad_id, v.id, m.id, 'fractura_expuesta', m.hora, app.dia_de_guardia_de(v.id, m.hora), pg_temp.u('e' || right(m.s, 1)),
       m.hora, 'UR-000000-' || m.n, gen_random_uuid()
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where clase not in (1, 7, 8, 9);
insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo, grupo, causa, registrada_por, registrada_en, via, resuelta_en)
select v.unidad_id, v.id, m.id, 'suspendida', app.causa_grupo('falta_personal'), 'falta_personal', pg_temp.u('e' || right(m.s, 1)),
       m.hora + interval '10 minutes', 'mano', case when clase <> 4 then m.hora + interval '15 minutes' end
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where clase in (4, 5, 6, 12, 13);
set local session_replication_role = origin;
grant select on muchas to authenticated;
set local role authenticated;
do $$
declare s text; r integer; entrega uuid[]; va uuid[]; antes uuid[]; total integer; dif text;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    antes := '{}'; total := 0;
    for r in 0..1 loop
      perform set_config('prueba.relevo', r::text, true);
      select coalesce(array_agg(m.id), '{}') into entrega
        from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p
        join muchas m on m.est = (p ->> 'estancia_id')::uuid
       where x ->> 'clave' = 'posoperados';
      -- Lo operado (o en quirófano sin cerrar) según «Cómo va la guardia»; lo programado y lo suspendido no es posoperado.
      select coalesce(array_agg(m.id), '{}') into va
        from jsonb_array_elements(app.cirugias_de_la_guardia(pg_temp.dia(s) - 1 + r) -> 'lista') c
        join muchas m on m.id = (c ->> 'cirugia_id')::uuid
       where m.clase <> 8 and (c ->> 'estado' = 'realizada' or (c ->> 'estado' = 'programada' and m.clase = 3));
      select string_agg(format('clase %s, %s, %s → %s', m.clase, m.via, m.hora, m.otra), E'\n') into dif
        from muchas m where (m.id = any (entrega)) <> (m.id = any (va));
      assert dif is null, format(E'%s, entrega %s: no coincide con «Cómo va la guardia»\n%s', s, r + 1, dif);
      assert cardinality(entrega) = (select count(distinct y) from unnest(entrega) y) and not entrega && antes, 'una sola vez';
      antes := entrega; total := total + cardinality(entrega);
    end loop;
    assert total > 100, format('la siembra cubre: %s', total);
  end loop;
end $$;

rollback;
