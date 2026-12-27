-- 1468 · Juntas de la semana y cirugías pendientes de la colegiada sin pisarse, con dos hospitales
-- (lib/quirofano_dos_personas.sql). Datos distintos se guardan los dos; el mismo choca y dice qué hay y quién; «Deshacer»
-- solo deshace lo propio; apagado o sin lo visto, como antes; la vecina no las encuentra; quien modera sin ser jefe, la misma regla.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_repetir.sql

insert into t select 'junta-' || h, j.id from unnest(array['a', 'b']) h
  join public.colegiada_juntas j on j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null;
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h), pg_temp.t('junta-' || h),
         l, daterange(l, l + 7), now() - interval '1 hour', date_trunc('hour', now()) + interval '1 day',
         date_trunc('hour', now()) + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h, lateral (select app.lunes_de(current_date) + 21) y (l);
-- Urología: Eva y Fer en A, Gil en B, cada quien con su equipo; y dos pendientes en cada hospital.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k('s' || h), 'colegiada_medico', initcap(n)
    from (values ('eva', 'a'), ('fer', 'a'), ('gil', 'b')) x (n, h);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select id, unidad_id, servicio_id, tipo, 'Urología' from public.personal where id in (pg_temp.k('p-eva'), pg_temp.k('p-fer'), pg_temp.k('p-gil'));
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from unnest(array['eva', 'fer', 'gil']) n;
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.k(n), pg_temp.k('s' || h), pg_temp.k('u' || h), 'colegiada', pg_temp.k('p-' || n), true, false, 'pin', true
    from (values ('eva', 'a'), ('fer', 'a'), ('gil', 'b')) x (n, h);
insert into public.colegiada_pendientes (id, unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre, nss, agregado, edad,
    diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min, procedencia)
  select pg_temp.k('x' || i || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select s.id from public.servicios_hospital s where s.unidad_id = pg_temp.k('u' || h) and s.nombre = 'Urología' and s.quitado_en is null),
         pg_temp.k(case h when 'a' then 'p-eva' else 'p-gil' end), 'Paciente Ficticio', '980146800' || i, '1F1970OR', 56, 'N20.0', 'Lito de prueba',
         '55.04', 'Con láser de prueba', 'Dr. Uno', 60, 'Externo'
    from unnest(array['a', 'b']) h, generate_series(1, 2) i;
create function pg_temp.junta(h text default 'a') returns text language sql security definer as $$
  select concat_ws('|', dia_semana, to_char(hora, 'HH24:MI'), rango_dias, apertura, apertura_dia, to_char(limite_hora, 'HH24:MI'),
           case when quitada_en is not null then 'quitada' end) from public.colegiada_juntas where id = pg_temp.t('junta-' || h) $$;
create function pg_temp.junta_vista(n text default 'junta-a') returns jsonb language sql security definer as $$
  select app.colegiada_junta_vista(j) from public.colegiada_juntas j where j.id = pg_temp.t(n) $$;
create function pg_temp.hora(h text default 'a') returns timestamptz language sql security definer as $$
  select junta_en from public.colegiada_ciclos where id = pg_temp.k('ciclo-' || h) $$;
create function pg_temp.x(n text) returns text language sql security definer as $$
  select concat_ws('|', cirujano_nombre, duracion_min, procedimiento_cie9, procedimiento_texto, coalesce(material_texto, '-'), sangre_paquetes, estado)
    from public.colegiada_pendientes where id = pg_temp.k(n) $$;
create function pg_temp.vista(n text) returns jsonb language sql security definer as $$
  select app.colegiada_pendiente_vista(x) from public.colegiada_pendientes x where x.id = pg_temp.k(n) $$;
-- Lo que manda la pantalla: el formulario entero, como se veía, con lo que cambia.
create function pg_temp.forma(cambio jsonb) returns jsonb language sql as $$
  select jsonb_build_object('paciente', 'Paciente Ficticio', 'nss', '9801468001', 'agregado', '1F1970OR', 'edad', 56,
    'diagnostico_cie10', 'N20.0', 'diagnostico', 'Lito de prueba', 'procedimiento_cie9', '55.04', 'procedimiento', 'Con láser de prueba',
    'cirujano', 'Dr. Uno', 'duracion_min', 60, 'material', false, 'material_texto', null, 'sangre', null, 'procedencia', 'Externo') || cambio $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 0. Repetir, cuando se perdió la respuesta.
do $$
declare
  j constant text := format('select app.fn_guardar_junta(%L, %%L, %%s, %%L, %%s)', pg_temp.t('junta-a'));
  m constant text := format('select 1 from app.fn_mover_junta(%L, %%L, %%s, %%L, %%s)', pg_temp.k('ciclo-a'));
  e constant text := format('select app.fn_editar_pendiente(%L, %%L, %%s, %%L, %%s)', pg_temp.k('x1a'));
  q constant text := format('select app.fn_quitar_pendiente(%L, %%s, %%L, %%s)', pg_temp.k('x2a'));
  d constant text := format('select app.fn_restaurar_pendiente(%L, null, %%s)', pg_temp.k('x2a'));
  x2 constant jsonb := jsonb_build_object('cirugia', pg_temp.vista('x2a'));
  de_fer constant text := format(e, pg_temp.forma('{"cirujano": "Dr. Fer"}'), 'null', '{"cirujano": "Dra. Eva"}', 'null');
  h constant timestamptz := pg_temp.hora();
  jv constant jsonb := pg_temp.junta_vista();
  v text;
begin
  foreach v in array array['null', '{V}'] loop
    perform pg_temp.repite('junta ' || v, 'ana', 'beto', format(j, '{"hora": "12:30"}', v, jsonb_build_object('hora', jv ->> 'hora'), '{K}'),
      format(j, '{"limite_hora": "16:00"}', 'null', jsonb_build_object('limite_hora', jv ->> 'limite_hora'), 'null'),
      format(j, '{"hora": "11:00"}', 'null', '{"hora": "12:30"}', 'null'),
      format(j, '{"hora": "12:30"}', 'null', '{"hora": "11:00"}', 'null'), 'hora|11:00|Beto');
    perform pg_temp.repite('mover ' || v, 'ana', 'beto', format(m, h + interval '1 hour', v, jsonb_build_object('junta_en', h), '{K}'),
      format(j, '{"limite_hora": "16:00"}', 'null', jsonb_build_object('limite_hora', jv ->> 'limite_hora'), 'null'),
      format(m, h + interval '2 hours', 'null', jsonb_build_object('junta_en', h + interval '1 hour'), 'null'),
      format(m, h + interval '1 hour', 'null', jsonb_build_object('junta_en', h + interval '2 hours'), 'null'), 'junta_en|%|Beto');
    perform pg_temp.repite('editar ' || v, 'eva', 'fer', format(e, pg_temp.forma('{"cirujano": "Dra. Eva"}'), v, '{"cirujano": "Dr. Uno"}', '{K}'),
      format(e, pg_temp.forma('{"duracion_min": 90}'), 'null', '{"duracion": 60}', 'null'), de_fer,
      format(e, pg_temp.forma('{"cirujano": "Dra. Eva"}'), 'null', '{"cirujano": "Dr. Fer"}', 'null'), 'cirujano|Dr. Fer|Fer');
    perform pg_temp.repite('quitar ' || v, 'eva', 'fer', format(q, v, x2, '{K}'), format(e, pg_temp.forma('{"duracion_min": 90}'), 'null', '{"duracion": 60}', 'null'),
      format(d, 'null'), format(q, 'null', x2, 'null'), 'cirugia|%|Fer');
  end loop;
  -- Apagado la primera vez se guardó la captura completa: cuenta toda, aunque lo visto nombre un solo dato.
  perform pg_temp.interruptor(false);
  perform pg_temp.soy('eva');
  v := replace(format(e, pg_temp.forma('{"cirujano": "Dra. Eva"}'), 'null', '{"cirujano": "Dr. Uno"}', '{K}'), '{K}', quote_literal(pg_temp.k('completa')));
  execute v;
  assert pg_temp.choque(v) = 'guardó';
  perform pg_temp.soy('fer');
  execute format(e, pg_temp.forma('{"cirujano": "Dra. Eva", "duracion_min": 90}'), 'null', null, 'null');
  perform pg_temp.soy('eva');
  assert pg_temp.choque(v) = 'duracion|90|Fer', pg_temp.choque(v);
  perform app.fn_editar_pendiente(pg_temp.k('x1a'), pg_temp.forma('{}'));
  -- Regresarla a pendientes, y que otra persona la vuelva a quitar.
  perform app.fn_quitar_pendiente(pg_temp.k('x2a'));
  perform app.fn_restaurar_pendiente(pg_temp.k('x2a'), null, pg_temp.k('regresar'));
  perform app.fn_restaurar_pendiente(pg_temp.k('x2a'), null, pg_temp.k('regresar'));
  perform pg_temp.soy('fer');
  perform app.fn_quitar_pendiente(pg_temp.k('x2a'));
  perform pg_temp.soy('eva');
  assert pg_temp.choque(format(d, quote_literal(pg_temp.k('regresar')))) like 'quitada|%|Fer', pg_temp.choque(format(d, quote_literal(pg_temp.k('regresar'))));
  perform app.fn_restaurar_pendiente(pg_temp.k('x2a'));
  perform pg_temp.interruptor(true);
end $$;

-- 1. La configuración de la junta.
do $$
declare
  q constant text := format('select app.fn_guardar_junta(%L, %%L, %%L, %%L, %%L)', pg_temp.t('junta-a'));
  v constant jsonb := pg_temp.junta_vista();
  h text := v ->> 'hora';
  l text := v ->> 'limite_hora';
begin
  perform pg_temp.soy('ana');
  execute format(q, '{"hora": "12:30"}', 1, jsonb_build_object('hora', h), pg_temp.k('j1'));
  -- La hora límite de Beto ya no se rechaza, aunque la versión sea otra.
  perform pg_temp.soy('beto');
  execute format(q, '{"limite_hora": "16:00"}', 1, jsonb_build_object('limite_hora', l), null);
  assert pg_temp.junta() like '%|12:30|%|16:00', pg_temp.junta();
  assert pg_temp.choque(format(q, '{"hora": "11:00"}', null, jsonb_build_object('hora', h), null)) = 'hora|12:30|Ana';
  assert pg_temp.choque(format(q, '{"hora": "12:30"}', null, jsonb_build_object('hora', h), null)) = 'guardó';
  execute format(q, '{"hora": "11:00"}', null, '{"hora": "12:30"}', null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '{"hora": "12:30"}', 1, jsonb_build_object('hora', h), pg_temp.k('j1'))) = 'hora|11:00|Beto'
    and pg_temp.junta() like '%|11:00|%', 'repetida: no pisa a Beto';
  -- La apertura (tipo, día y hora) es un solo dato; y los días que reparte.
  execute format(q, '{"apertura": "al_cerrar"}', null, jsonb_build_object('apertura', v -> 'apertura'), null);
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, '{"apertura": "dia", "apertura_dia": 2, "apertura_hora": "08:00"}', null, jsonb_build_object('apertura', v -> 'apertura'), null))
         = 'apertura|{"dia": null, "hora": null, "tipo": "al_cerrar"}|Ana';
  execute format(q, '{"rango": [0, 1, 2, 3, 4]}', null, jsonb_build_object('rango', v -> 'rango'), null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '{"rango": [0, 1, 2]}', null, jsonb_build_object('rango', v -> 'rango'), null)) = 'rango|[0, 1, 2, 3, 4]|Beto';
  -- Las reglas de siempre siguen: con lo que hay ahora, no con lo que se veía.
  assert pg_temp.falla(format(q, '{"limite_hora": "10:30"}', null, '{"limite_hora": "16:00"}', null)) ->> 'codigo' = 'P0001';
  assert pg_temp.falla(format(q, '{"hora": "10:00"}', null, '{}', null)) ->> 'pista' = 'falta_visto';
  assert pg_temp.falla(format(q, '{"hora": "10:00"}', null, '{"cama": 1}', null)) ->> 'pista' = 'visto';
  -- Sin lo visto, como antes: la versión vieja se rechaza; sin versión, queda el último.
  assert pg_temp.falla(format(q, '{"hora": "10:00"}', 1, null, null)) ->> 'pista' = 'conflicto_version';
  execute format(q, '{"hora": "10:00"}', null, null, null);
  assert pg_temp.junta() like '%|10:00|%', pg_temp.junta();
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, '{"hora": "09:00"}', null, jsonb_build_object('hora', h), null));
end $$;

-- 2. Agregar una junta (repetir no agrega otra) y quitarla.
do $$
declare
  a uuid;
  v jsonb;
  q text;
begin
  perform pg_temp.soy('ana');
  a := app.fn_guardar_junta(null, '{}', null, null, pg_temp.k('j2'));
  assert app.fn_guardar_junta(null, '{}', null, null, pg_temp.k('j2')) = a, 'la misma';
  insert into t values ('otra', a);
  v := jsonb_build_object('junta', pg_temp.junta_vista('otra'));
  q := format('select app.fn_quitar_junta(%L, 1, %%L, %%L)', a);
  perform pg_temp.soy('beto');
  perform app.fn_guardar_junta(a, '{"hora": "13:00"}');
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, v, null)) like 'junta|%"hora": "13:00"%|Beto', pg_temp.choque(format(q, v, null));
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, v, null));
  perform pg_temp.soy('ana');
  execute format(q, jsonb_set(v, '{junta,hora}', '"13:00"'), pg_temp.k('j3'));
  -- Otra vez, o cuando ya la quitó otra persona: nada que decir.
  assert pg_temp.falla(format(q, v, pg_temp.k('j3'))) is null;
  perform pg_temp.soy('beto');
  assert pg_temp.falla(format(q, v, null)) is null;
  assert pg_temp.falla(format(q, null, null)) ->> 'codigo' = 'P0002', 'sin lo visto, como antes';
  assert pg_temp.falla(format('select app.fn_quitar_junta(%L, null, %L)', pg_temp.t('junta-a'), jsonb_build_object('junta', pg_temp.junta_vista())))
         ->> 'codigo' = 'P0001', 'debe quedar una';
end $$;

-- 3. Mover la junta de esta semana.
do $$
declare
  q constant text := format('select app.fn_mover_junta(%L, %%L, 1, %%L, %%L)', pg_temp.k('ciclo-a'));
  h constant timestamptz := pg_temp.hora();
begin
  perform pg_temp.soy('ana');
  execute format(q, h + interval '1 hour', jsonb_build_object('junta_en', h), pg_temp.k('m1'));
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, h + interval '2 hours', jsonb_build_object('junta_en', h), null)) like 'junta_en|%|Ana' and pg_temp.hora() = h + interval '1 hour';
  assert pg_temp.choque(format(q, h + interval '1 hour', jsonb_build_object('junta_en', h), null)) = 'guardó';
  -- El mismo instante escrito en otra zona es el que veía.
  execute format(q, h + interval '2 hours', jsonb_build_object('junta_en', to_char((h + interval '1 hour') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, h + interval '1 hour', jsonb_build_object('junta_en', h), pg_temp.k('m1'))) like 'junta_en|%|Beto'
    and pg_temp.hora() = h + interval '2 hours', 'repetida: no pisa a Beto';
  assert pg_temp.falla(format(q, h, '{"junta_en": "ayer"}', null)) ->> 'pista' = 'visto';
  assert pg_temp.falla(format(q, h, null, null)) ->> 'pista' = 'conflicto_version', 'sin lo visto, como antes';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, h, jsonb_build_object('junta_en', h), null));
end $$;

-- 4. Editar una pendiente: dos médicos del mismo servicio, con la pantalla abierta desde antes.
do $$
declare
  q constant text := format('select app.fn_editar_pendiente(%L, %%L, 1, %%L, %%L)', pg_temp.k('x1a'));
  v constant jsonb := pg_temp.vista('x1a');
  o constant jsonb := v -> 'operacion';
  r jsonb;
begin
  perform pg_temp.soy('eva');
  assert app.colegiada_mis_pendientes() ->> 'zona' is not null;
  execute format(q, pg_temp.forma('{"cirujano": "Dra. Eva"}'), '{"cirujano": "Dr. Uno"}', pg_temp.k('x1')) into r;
  perform pg_temp.soy('fer');
  execute format(q, pg_temp.forma('{"duracion_min": 90}'), '{"duracion": 60}', null);
  assert pg_temp.x('x1a') = 'Dra. Eva|90|55.04|Con láser de prueba|-|pendiente', pg_temp.x('x1a');
  assert pg_temp.choque(format(q, pg_temp.forma('{"cirujano": "Dr. Fer"}'), '{"cirujano": "Dr. Uno"}', null)) = 'cirujano|Dra. Eva|Eva';
  assert pg_temp.choque(format(q, pg_temp.forma('{"cirujano": "Dra. Eva"}'), '{"cirujano": "Dr. Uno"}', null)) = 'guardó';
  -- El código va con su complemento; el material, con cuál; la sangre, con su tipo.
  execute format(q, pg_temp.forma('{"procedimiento": "Izquierda de prueba", "material": true, "material_texto": "Láser", "sangre": {"paquetes": 2, "tipo": "O-"}}'),
    jsonb_build_object('operacion', o, 'material', null, 'sangre', null), null);
  assert pg_temp.x('x1a') = 'Dra. Eva|90|55.04|Izquierda de prueba|Láser|2|pendiente', pg_temp.x('x1a');
  perform pg_temp.soy('eva');
  assert pg_temp.choque(format(q, pg_temp.forma('{"procedimiento": "Derecha de prueba"}'), jsonb_build_object('operacion', o), null))
         = 'operacion|{"texto": "Izquierda de prueba", "codigo": "55.04"}|Fer';
  assert pg_temp.choque(format(q, pg_temp.forma('{"material": true, "material_texto": "Pinza"}'), '{"material": null}', null)) = 'material|Láser|Fer';
  -- «Poner lo mío»; y su primer guardado, repetido, no pisa.
  perform pg_temp.soy('fer');
  execute format(q, pg_temp.forma('{"cirujano": "Dr. Fer"}'), '{"cirujano": "Dra. Eva"}', null);
  perform pg_temp.soy('eva');
  assert pg_temp.choque(format(q, pg_temp.forma('{"cirujano": "Dra. Eva"}'), '{"cirujano": "Dr. Uno"}', pg_temp.k('x1'))) = 'cirujano|Dr. Fer|Fer', 'repetida';
  assert pg_temp.x('x1a') like 'Dr. Fer|90|%', pg_temp.x('x1a');
  assert pg_temp.falla(format(q, pg_temp.forma('{}'), '{"cama": 1}', null)) ->> 'pista' = 'visto';
  -- Lo que se toca se sigue revisando.
  assert pg_temp.falla(format(q, pg_temp.forma('{"duracion_min": 5}'), '{"duracion": 90}', null)) ->> 'pista' = 'duracion';
  -- Sin lo visto, como antes: la versión vieja se rechaza.
  assert pg_temp.falla(format(q, pg_temp.forma('{}'), null, null)) ->> 'pista' = 'conflicto_version';
  perform app.fn_editar_pendiente(pg_temp.k('x1a'), pg_temp.forma('{}'));
  assert pg_temp.x('x1a') = 'Dr. Uno|60|55.04|Con láser de prueba|-|pendiente', pg_temp.x('x1a');
  perform pg_temp.soy('gil');
  assert pg_temp.no_la_ve(format(q, pg_temp.forma('{"cirujano": "Dr. Gil"}'), '{"cirujano": "Dr. Uno"}', null));
end $$;

-- 5. Quitarla y «Deshacer».
do $$
declare
  q constant text := format('select app.fn_quitar_pendiente(%L, 1, %%L, %%L)', pg_temp.k('x2a'));
  d constant text := format('select app.fn_restaurar_pendiente(%L, %%L, %%L)', pg_temp.k('x2a'));
  v constant jsonb := jsonb_build_object('cirugia', pg_temp.vista('x2a'));
  de_eva jsonb;
  de_fer jsonb;
begin
  perform pg_temp.soy('fer');
  perform app.fn_editar_pendiente(pg_temp.k('x2a'), pg_temp.forma('{"cirujano": "Dr. Fer", "nss": "9801468002"}'));
  perform pg_temp.soy('eva');
  assert pg_temp.choque(format(q, v, null)) like 'cirugia|%Dr. Fer%|Fer' and pg_temp.x('x2a') like '%|pendiente';
  perform pg_temp.soy('gil');
  assert pg_temp.no_la_ve(format(q, v, null)) and pg_temp.no_la_ve(format(d, '{"quitada": 1}', null));
  perform pg_temp.soy('eva');
  execute format(q, jsonb_build_object('cirugia', pg_temp.vista('x2a')), null) into de_eva;
  -- Fer la regresa y luego la quita él: Eva ya no puede deshacer lo suyo, que ya no está.
  perform pg_temp.soy('fer');
  execute format(d, jsonb_build_object('quitada', de_eva -> 'version'), null);
  assert pg_temp.x('x2a') like '%|pendiente';
  execute format(q, jsonb_build_object('cirugia', pg_temp.vista('x2a')), pg_temp.k('q2')) into de_fer;
  perform pg_temp.soy('eva');
  assert pg_temp.choque(format(d, jsonb_build_object('quitada', de_eva -> 'version'), null)) = format('quitada|%s|Fer', de_fer ->> 'version');
  assert pg_temp.x('x2a') like '%|quitada', pg_temp.x('x2a');
  perform pg_temp.soy('fer');
  execute format(d, jsonb_build_object('quitada', de_fer -> 'version'), pg_temp.k('r2'));
  assert pg_temp.x('x2a') like 'Dr. Fer|%|pendiente', pg_temp.x('x2a');
  -- Repetir el quitado no la quita otra vez: dice que ya regresó. Deshacer lo deshecho no cambia nada.
  assert pg_temp.choque(format(q, v, pg_temp.k('q2'))) like 'cirugia|%Dr. Fer%|Fer', pg_temp.choque(format(q, v, pg_temp.k('q2')));
  execute format(d, jsonb_build_object('quitada', de_fer -> 'version'), null);
  assert pg_temp.x('x2a') like '%|pendiente', pg_temp.x('x2a');
  -- Sin lo visto, como antes.
  assert pg_temp.falla(format(q, null, null)) ->> 'pista' = 'conflicto_version';
  perform app.fn_quitar_pendiente(pg_temp.k('x2a'));
  perform app.fn_restaurar_pendiente(pg_temp.k('x2a'));
  assert pg_temp.x('x2a') like '%|pendiente', pg_temp.x('x2a');
end $$;

-- 6. En B, apagado: como antes, aunque se mande lo visto. A sigue igual.
do $$
declare
  a constant text := pg_temp.junta() || pg_temp.x('x1a') || pg_temp.hora();
  v jsonb;
begin
  perform pg_temp.soy('carla');
  perform app.fn_guardar_junta(pg_temp.t('junta-b'), '{"hora": "10:00"}', null, '{"hora": "07:00"}');
  assert pg_temp.junta('b') like '%|10:00|%', pg_temp.junta('b');
  assert pg_temp.falla(format('select app.fn_guardar_junta(%L, ''{"hora": "11:00"}'', 1, ''{"hora": "10:00"}'')', pg_temp.t('junta-b'))) ->> 'pista' = 'conflicto_version';
  perform app.fn_mover_junta(pg_temp.k('ciclo-b'), pg_temp.hora('b') + interval '1 hour', null, '{"junta_en": "2026-01-01T00:00:00Z"}');
  perform pg_temp.soy('gil');
  perform app.fn_editar_pendiente(pg_temp.k('x1b'), pg_temp.forma('{"cirujano": "Dr. Gil", "duracion_min": 90}'), null, '{"cirujano": "otro"}');
  assert pg_temp.x('x1b') like 'Dr. Gil|90|%', 'apagado se guarda el formulario entero';
  v := app.fn_quitar_pendiente(pg_temp.k('x1b'), null, '{"cirugia": null}');
  perform app.fn_restaurar_pendiente(pg_temp.k('x1b'), '{"quitada": 1}');
  assert pg_temp.x('x1b') like '%|pendiente' and pg_temp.junta() || pg_temp.x('x1a') || pg_temp.hora() = a;
end $$;
reset role;

-- 7. Dora modera con su cuenta, sin ser jefa ni suplente: apagado, como antes; encendido, la misma regla (1339).
\ir lib/quirofano_dora.sql
create function pg_temp.guarda_dora() returns void language plpgsql as $$
declare
  h constant timestamptz := pg_temp.hora();
  a uuid;
begin
  perform pg_temp.soy('dora');
  perform app.fn_guardar_junta(pg_temp.t('junta-a'), '{"hora": "09:01"}', null, '{"hora": "07:00"}', pg_temp.k('dora-j'));
  perform app.fn_mover_junta(pg_temp.k('ciclo-a'), h + interval '5 minutes', null, '{"junta_en": "2026-01-01T00:00:00Z"}', pg_temp.k('dora-m'));
  a := app.fn_guardar_junta(null, '{}', null, null, pg_temp.k('dora-n'));
  perform app.fn_quitar_junta(a, null, '{"junta": null}', pg_temp.k('dora-q'));
  assert (app.fn_pausar_colegiada(true) ->> 'pausada')::boolean and not (app.fn_pausar_colegiada(false) ->> 'pausada')::boolean;
  assert pg_temp.junta() like '%|09:01|%' and pg_temp.hora() = h + interval '5 minutes', pg_temp.junta();
end $$;
grant execute on all functions in schema pg_temp to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format('select app.fn_guardar_junta(%L, ''{"hora": "08:00"}'', null, ''{"hora": "10:00"}'')', pg_temp.t('junta-a')))
         = 'hora|09:01|Dora';
  perform pg_temp.soy('dora');
  assert pg_temp.choque(format('select app.fn_mover_junta(%L, %L, null, ''{"junta_en": "2026-01-01T00:00:00Z"}'')', pg_temp.k('ciclo-a'),
           pg_temp.hora() + interval '1 hour')) like 'junta_en|%|Dora';
  perform app.fn_guardar_junta(pg_temp.t('junta-a'), '{"hora": "08:00"}', null, '{"hora": "09:01"}', pg_temp.k('dora-j2'));
  assert pg_temp.junta() like '%|08:00|%', pg_temp.junta();
end $$;
reset role;

rollback;
