-- 1381: «¿Cómo sale?» de una cirugía ya cerrada se dice una vez. Dos hospitales: A (se prueba) y B (la vecina).
-- 1. Lo guarda la primera persona; la segunda, si dijo lo mismo, «listo»; si dijo otra cosa, qué quedó, quién y cuándo.
-- 2. Repetir no duplica, y Piso puede marcar otra después, a propósito.
-- 3. Puede quien puede con app.fn_salida_operado: ni más ni menos.
-- 4. La vecina no la ve ni la toca. 5. Lo que no espera cómo sale se rechaza.
-- 6. La salida de un ingreso retirado no cuenta: se dice la del internamiento de ahora.
-- La protección de guardados está apagada (de fábrica): vale igual. La carrera de verdad: concurrencia_como_sale.sh.
begin;
create function pg_temp.u(n text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000001479' || n)::uuid $$;
create function pg_temp.como(usuario text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(usuario)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  return 'pasó';
end $$;
-- Lo que quedó, sin RLS: «salida/motivo» por renglón, en orden.
create function pg_temp.quedo(cirugia text) returns text language sql security definer as $$
  select string_agg(s.salida || '/' || coalesce(s.motivo, '-'), ', ' order by s.secuencia)
    from public.salidas_operado s where s.cirugia_id = pg_temp.u(cirugia) $$;
create function pg_temp.estancia(estancia text) returns text language sql security definer as $$
  select e.estado::text from public.estancias e where e.id = pg_temp.u(estancia) $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital A de prueba', 'America/Mexico_City'), (pg_temp.u('a2'), 'Hospital B de prueba', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia', 'ortopedia'), (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  values (pg_temp.u('b1'), pg_temp.u('a1')), (pg_temp.u('b2'), pg_temp.u('a2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), x not in ('f1', 'f2') from unnest(array['f1', 'f2', 'd1', 'd2', 'd3', 'd4', 'd5']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ficticio', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Vecina Ficticia', pg_temp.u('f2')),
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Ana Ficticia', null),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Beto Ficticio', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), '91479001');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3');
-- d1 Ana, d2 Beto, d3 el piso sin nombre elegido, d4 quirófano, d5 la pantalla del piso.
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d1'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c1'), true, false, 'pin', true),
  (pg_temp.u('d2'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c2'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  select pg_temp.u(e), pg_temp.u('b1'), pg_temp.u('a1'), a::public.ambito_acceso, sha256(convert_to('1381-' || e, 'UTF8')), now()
    from (values ('e3', 'personal'), ('e4', 'quirofano'), ('e5', 'kiosko')) x (e, a);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  select pg_temp.u('d' || right(e, 1)), pg_temp.u('b1'), pg_temp.u('a1'), a::public.ambito_acceso, pg_temp.u(e), 'enlace'
    from (values ('e3', 'personal'), ('e4', 'quirofano'), ('e5', 'kiosko')) x (e, a);

-- Internados con su cirugía ya cerrada y sin salida: 01–08 en A y 09 en B.
create function pg_temp.operado(n text, servicio text, unidad text) returns void language sql as $$
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
    values (pg_temp.u('1' || right(n, 1)), pg_temp.u(unidad), pg_temp.u(servicio), app.nss_canonico('90147900' || n), '1M1990OR', 'Paciente Ficticio ' || n);
  insert into public.estancias (id, unidad_id, servicio_id, paciente_id, via_ingreso, diagnostico_texto, ingreso_en, edad_al_ingreso,
                                clave_idempotencia)
    values (pg_temp.u('2' || right(n, 1)), pg_temp.u(unidad), pg_temp.u(servicio), pg_temp.u('1' || right(n, 1)), 'urgencias', 'Fractura', now() - interval '2 days', 36, gen_random_uuid());
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto,
                               entrada_quirofano, salida_quirofano, cerrada_en)
    values (pg_temp.u('3' || right(n, 1)), pg_temp.u(unidad), pg_temp.u(servicio), pg_temp.u('1' || right(n, 1)), pg_temp.u('2' || right(n, 1)),
            'piso', 'realizada', 'Osteosíntesis', now() - interval '4 hours', now() - interval '2 hours', now() - interval '1 hour') $$;
select pg_temp.operado('0' || n, 'b1', 'a1') from generate_series(1, 8) n;
select pg_temp.operado('09', 'b2', 'a2');
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- ── 1. Una sola, y la otra persona se entera ─────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.como('d1');
  r := app.fn_como_sale(pg_temp.u('31'), 'alta');
  assert r = '{"salida": "alta", "motivo": null, "repetido": false, "otra": null}', r::text;
  assert pg_temp.estancia('21') = 'listo_para_alta', 'la guarda con la función de Piso';

  perform pg_temp.como('d2');
  r := app.fn_como_sale(pg_temp.u('31'), 'alta');
  assert (r ->> 'repetido')::boolean and r ->> 'salida' = 'alta' and r -> 'otra' = 'null', 'lo mismo: ' || r::text;
  r := app.fn_como_sale(pg_temp.u('31'), 'prealta');
  assert r ->> 'salida' = 'alta' and not (r ->> 'repetido')::boolean, 'dice lo que quedó: ' || r::text;
  assert r #> '{otra,por}' = '{"nombre": "Ana Ficticia", "tipo": "medico_base", "grado": null, "tu": false}', 'de quién: ' || r::text;
  assert (r #>> '{otra,en}')::timestamptz = now(), 'y cuándo: ' || r::text;
  assert pg_temp.quedo('31') = 'alta/-' and pg_temp.estancia('21') = 'listo_para_alta', 'la segunda no se guarda';

  -- En evolución, la razón cuenta; «Complicación» es la misma con o sin su detalle.
  r := app.fn_como_sale(pg_temp.u('32'), 'en_evolucion', ' Se agravó ');
  assert r ->> 'motivo' = 'Se agravó', r::text;
  perform pg_temp.como('d1');
  r := app.fn_como_sale(pg_temp.u('32'), 'en_evolucion', 'A cargo de otro servicio');
  assert r ->> 'motivo' = 'Se agravó' and r #>> '{otra,por,nombre}' = 'Beto Ficticio' and r #>> '{otra,por,grado}' = 'R3', r::text;
  perform app.fn_salida_operado(pg_temp.u('23'), 'en_evolucion', 'Complicación posquirúrgica');
  r := app.fn_como_sale(pg_temp.u('33'), 'en_evolucion', 'Complicación posquirúrgica: Sangrado');
  assert (r ->> 'repetido')::boolean, r::text;
  assert pg_temp.quedo('32') = 'en_evolucion/Se agravó' and pg_temp.quedo('33') = 'en_evolucion/Complicación posquirúrgica', 'una de cada una';
end $$;

-- ── 2. Repetir y cambiar después ─────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.como('d1');
  for i in 1..3 loop  -- se perdió la respuesta y vuelve a guardar
    r := app.fn_como_sale(pg_temp.u('34'), 'en_evolucion', 'Se agravó');
    assert r ->> 'salida' = 'en_evolucion' and r -> 'otra' = 'null' and (r ->> 'repetido')::boolean = (i > 1), r::text;
  end loop;
  assert pg_temp.quedo('34') = 'en_evolucion/Se agravó', 'repetir no duplica';
  perform pg_temp.como('d2');
  perform app.fn_salida_operado(pg_temp.u('24'), 'alta', null, pg_temp.u('34'));
  assert pg_temp.quedo('34') = 'en_evolucion/Se agravó, alta/-' and pg_temp.estancia('24') = 'listo_para_alta', 'Piso sí la cambia';
  perform pg_temp.como('d1');
  r := app.fn_como_sale(pg_temp.u('34'), 'en_evolucion', 'Se agravó');
  assert r ->> 'salida' = 'alta' and r #>> '{otra,por,nombre}' = 'Beto Ficticio', 'vale la última: ' || r::text;
end $$;

-- ── 3. Los mismos permisos ───────────────────────────────────────────────────────────────────
do $$
declare
  v text;
  como_sale text;
  piso text;
begin
  assert not has_function_privilege('anon', 'app.fn_como_sale(uuid, public.salida_operado, text)', 'EXECUTE');
  foreach v in array array['f1', 'd1', 'd2', 'd3', 'd4', 'd5', 'f2'] loop
    perform pg_temp.como(v);
    como_sale := pg_temp.error_de(format('select app.fn_como_sale(%L, ''alta'')', pg_temp.u('35')));
    piso := pg_temp.error_de(format('select app.fn_salida_operado(%L, ''alta'')', pg_temp.u('25')));
    assert left(como_sale, 5) = left(piso, 5), v || ': ' || como_sale || ' ≠ ' || piso;
    assert (como_sale = 'pasó') = (v in ('f1', 'd1', 'd2')), v || ': ' || como_sale;
  end loop;
end $$;

-- ── 4. La vecina ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como('f2');
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, ''prealta'')', pg_temp.u('31'))) = 'P0002: Cirugía no encontrada', 'B, la de A';
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, ''prealta'')', pg_temp.u('36'))) = 'P0002: Cirugía no encontrada', 'B, la de A sin salida';
  assert (app.fn_como_sale(pg_temp.u('39'), 'prealta') ->> 'salida') = 'prealta', 'la suya sí';
  perform pg_temp.como('d1');
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, ''alta'')', pg_temp.u('39'))) = 'P0002: Cirugía no encontrada', 'A, la de B';
  assert pg_temp.quedo('31') = 'alta/-' and pg_temp.quedo('36') is null and pg_temp.quedo('39') = 'prealta/-', 'nadie toca lo ajeno';
end $$;

-- ── 5. Lo que no la espera ───────────────────────────────────────────────────────────────────
reset role;
update public.cirugias set estado = 'programada', cerrada_en = null, entrada_quirofano = null, salida_quirofano = null where id = pg_temp.u('37');
update public.estancias set egreso_en = now(), egreso_tipo = 'alta' where id in (pg_temp.u('28'), pg_temp.u('21'));
set local role authenticated;
do $$
begin
  perform pg_temp.como('d1');
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, ''alta'')', pg_temp.u('37'))) = 'P0001: Esta cirugía no espera cómo sale.', 'sin cerrar';
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, ''alta'')', pg_temp.u('38'))) = 'P0001: El paciente ya egresó del censo', 'egresado sin salida';
  assert (app.fn_como_sale(pg_temp.u('31'), 'alta') ->> 'repetido')::boolean, 'egresado con ella ya dicha: listo, como antes';
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, ''en_evolucion'')', pg_temp.u('36'))) like '22023: En evolución requiere motivo%', 'sin motivo';
  assert pg_temp.error_de(format('select app.fn_como_sale(%L, null)', pg_temp.u('36'))) like '22023:%', 'sin salida';
end $$;

-- ── 6. La de un ingreso retirado no cuenta ───────────────────────────────────────────────────
reset role;
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, via_ingreso, diagnostico_texto, ingreso_en, edad_al_ingreso,
                              clave_idempotencia, egreso_en, egreso_tipo, invalidada_en, invalidada_tipo, invalidada_por, invalidada_motivo)
  values (pg_temp.u('51'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('16'), 'urgencias', 'Fractura', now() - interval '3 days', 36,
          gen_random_uuid(), now() - interval '1 hour', 'registro_invalido', now() - interval '1 hour', 'anulado', pg_temp.u('e1'), 'Se anuló el cierre');
insert into public.salidas_operado (unidad_id, servicio_id, estancia_id, cirugia_id, salida, creado_por)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('51'), pg_temp.u('36'), 'alta', pg_temp.u('c2'));
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como('d1');
  r := app.fn_como_sale(pg_temp.u('36'), 'prealta');
  assert r = '{"salida": "prealta", "motivo": null, "repetido": false, "otra": null}', 'se guarda la de ahora: ' || r::text;
  r := app.fn_como_sale(pg_temp.u('36'), 'prealta');
  assert (r ->> 'repetido')::boolean, 'y repetir ya la encuentra: ' || r::text;
  assert pg_temp.quedo('36') = 'alta/-, prealta/-' and pg_temp.estancia('26') = 'prealta', 'en el internamiento de ahora';
end $$;
rollback;
