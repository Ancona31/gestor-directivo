-- Un pendiente guarda solo los datos que la pantalla manda, cada uno con su tipo (1531), por los cuatro caminos que lo crean;
-- lo que anota la base se sigue guardando. Dos unidades: A con su jefe, su médico de base y su residente; B, la vecina.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
create function pg_temp.u(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000001531' || n)::uuid $$;
create function pg_temp.como(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create function pg_temp.ingresa(n text, nss text) returns void language sql as $$
  insert into k values (n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid) $$;
-- Lo que queda guardado al crearlo; sin conservarlo, para que cada caso empiece igual.
create function pg_temp.guarda(tipo public.tipo_pendiente, d jsonb) returns jsonb language plpgsql as $$
declare p public.pendientes;
begin
  p := app.fn_crear_pendiente(pg_temp.k('uno'), tipo, 'Prueba', d, gen_random_uuid());
  raise exception using errcode = 'XX999', message = p.datos::text;
exception when sqlstate 'XX999' then
  return sqlerrm::jsonb;
end $$;
-- El código con que se rechaza, o «pasó».
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'pasó';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'), (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'), (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d1', 'd5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Uno', pg_temp.u('d1')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Médico Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where id in (pg_temp.u('c6'), pg_temp.u('c8'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['5', '6', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant select, insert on k to authenticated;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$ begin perform pg_temp.como('d8'), pg_temp.ingresa('vecino', '01234567897'); end $$;
do $$ begin perform pg_temp.como('d6'), pg_temp.ingresa('uno', '01234567897'); end $$;
do $$
declare
  c record;
  r jsonb;
  t text;
  v uuid;
begin
  -- 1. Cada dato de la pantalla se guarda como lo mandó.
  for c in select * from (values
    ('otro', '{"escrito": true}'),
    ('curacion', '{"escrito": true, "exige_foto": true}'),
    ('lab_especial', '{"escrito": true, "estudios": ["hb", "tp"], "raro": "Ferritina"}'),
    ('interconsulta', '{"escrito": true, "servicio": "Cardiología", "ambito": "dentro", "formato": "servicios"}'),
    ('interconsulta', '{"escrito": true, "servicio": "Cardiología", "ambito": "fuera", "formato": "referencia"}'),
    ('donadores', '{"escrito": true, "paquetes": 3, "tipo_sangre": "AB-"}'),
    ('curacion', '{"pedido": ["Biometría hemática", "Tiempos"]}'),
    ('otro', '{}')) x(tipo, d) loop
    r := pg_temp.guarda(c.tipo::public.tipo_pendiente, c.d::jsonb);
    assert r = c.d::jsonb, format('%s %s quedó %s', c.tipo, c.d, r);
  end loop;
  -- El servicio y el estudio, hasta el largo de la pantalla.
  r := pg_temp.guarda('interconsulta', jsonb_build_object('servicio', repeat('ñ', 120), 'ambito', 'dentro'));
  assert length(r ->> 'servicio') = 120;

  -- 2. Otro dato, otro tipo u otro largo, no: por los cuatro caminos.
  for c in select d, puerta from (values
    ('{"escrito": true, "otra_cosa": "x"}'), ('{"escrito": "sí"}'), ('{"escrito": true, "exige_foto": 1}'),
    ('{"paquetes": "2"}'), ('{"servicio": 7}'), ('{"servicio": null}'), ('{"formato": "carta"}'), ('{"tipo_sangre": ["A+"]}'),
    ('{"estudios": "hb"}'), ('{"estudios": [1]}'), ('{"raro": {}}'), ('{"pedido": "Biometría"}'), ('{"pedido": [["Biometría"]]}'),
    (format('{"servicio": "%s"}', repeat('a', 121))), (format('{"pedido": ["%s"]}', repeat('a', 61))),
    (format('{"pedido": %s}', array_to_json(array_fill('a'::text, array[11])))), ('[]'), ('"texto"')) x(d),
    unnest(array['residente', 'repite', 'base', 'jefe']) puerta loop
    perform pg_temp.como(case c.puerta when 'base' then 'd5' when 'jefe' then 'd1' else 'd6' end);
    t := pg_temp.dice(format(case c.puerta
      when 'residente' then 'select app.fn_crear_pendiente(%L, ''curacion'', ''Prueba'', %L)'
      when 'repite' then 'select app.fn_serie_crear(%L, ''curacion'', ''Prueba'', %L)'
      when 'base' then 'select app.fn_pedir_pendiente(%L, ''curacion'', ''Prueba'', p_datos => %L)'
      else 'select app.fn_pendiente_prioritario_crear(%L, ''curacion'', ''Prueba'', p_datos => %L)' end, pg_temp.k('uno'), c.d));
    assert t = '22023 Datos del pendiente inválidos', format('%s con %s: %s', c.puerta, left(c.d, 60), t);
  end loop;

  -- 3. Lo que anota la base se sigue guardando: quién lo pidió y que se repite.
  perform pg_temp.como('d5');
  v := (app.fn_pedir_pendiente(pg_temp.k('uno'), 'otro', 'Del médico', p_datos => '{"escrito": true}') ->> 'pendiente_id')::uuid;
  assert (select datos from public.pendientes where id = v) = jsonb_build_object('escrito', true, 'solicitado_por',
    jsonb_build_object('id', pg_temp.u('c5'), 'nombre', 'Médico Cinco'));
  perform pg_temp.como('d1');
  v := (app.fn_pendiente_prioritario_crear(pg_temp.k('uno'), 'otro', 'Del jefe', p_datos => '{"escrito": true}') ->> 'pendiente_id')::uuid;
  assert (select datos from public.pendientes where id = v) = '{"escrito": true}';
  perform app.fn_resolver_pendiente(v);
  perform pg_temp.como('d6');
  v := (app.fn_serie_crear(pg_temp.k('uno'), 'curacion', 'Se repite', '{"escrito": true}') ->> 'pendiente_id')::uuid;
  assert (select datos - 'serie' = '{"escrito": true}' and datos #>> '{serie,frecuencia}' = 'diario' from public.pendientes where id = v);
  -- Y quién lo deshizo.
  v := (app.fn_crear_pendiente(pg_temp.k('uno'), 'otro', 'Se deshace', '{"escrito": true}')).id;
  perform app.fn_resolver_pendiente(v);
  v := (app.fn_deshacer_pendiente(v) #>> '{pendiente,id}')::uuid;
  perform app.fn_resolver_pendiente(v);
  r := jsonb_path_query_first(app.historial_pendientes(pg_temp.k('uno'))::jsonb, '$.** ? (@.id == $i)', jsonb_build_object('i', v));
  assert r #>> '{deshecho,por,id}' = pg_temp.u('c6')::text and r #> '{deshecho,en}' is not null, r::text;
end $$;

do $$
declare
  e constant uuid := pg_temp.k('uno');
  v uuid;
  t text;
begin
  -- 4. La vecina no ve ni toca nada de A, y lo suyo tiene las mismas reglas.
  perform pg_temp.como('d6');
  v := (app.fn_crear_pendiente(e, 'otro', 'De A', '{"escrito": true}')).id;
  perform pg_temp.como('d8');
  assert not exists (select from public.pendientes where estancia_id = e), 'la vecina ve';
  foreach t in array array[
    format('select app.fn_crear_pendiente(%L, ''otro'', ''Prueba'', ''{"escrito": true}'')', e),
    format('select app.fn_serie_crear(%L, ''curacion'', ''Prueba'', ''{"escrito": true}'')', e),
    format('select app.fn_resolver_pendiente(%L)', v)] loop
    assert pg_temp.dice(t) like 'P0002 %', t || ': ' || pg_temp.dice(t);
  end loop;
  assert pg_temp.dice(format('select app.fn_crear_pendiente(%L, ''otro'', ''Prueba'', ''{"otra_cosa": 1}'')', pg_temp.k('vecino')))
         = '22023 Datos del pendiente inválidos';
  perform app.fn_crear_pendiente(pg_temp.k('vecino'), 'otro', 'Prueba', '{"escrito": true}');
  perform pg_temp.como('d6');
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('vecino'));
  assert (select estado = 'abierto' from public.pendientes where id = v);
end $$;
reset role;

-- 5. Permisos de las dos funciones.
do $$
begin
  assert not has_function_privilege('authenticated', 'app.pendiente_datos_de_la_pantalla(jsonb)', 'execute');
  assert not has_function_privilege('anon', 'app.uuid_o_nulo(text)', 'execute');
  assert app.uuid_o_nulo('') is null and app.uuid_o_nulo(null) is null and app.uuid_o_nulo('7') is null;
  assert app.uuid_o_nulo(pg_temp.u('a1')::text) = pg_temp.u('a1');
end $$;
rollback;
