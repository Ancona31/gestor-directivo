-- Pruebas de 1409: la base de la agenda del servicio. Dos hospitales: el vecino no ve ni toca nada.
begin;
\ir lib/dos_hospitales.sql

-- Guardia única de cada hospital: dos residentes (R4 y R1). El R3 no está en ella: es quien suple.
do $$
declare h text; n int;
begin
  foreach h in array array['a', 'b'] loop
    set local session_replication_role = replica;
    delete from public.guardia_asignaciones where servicio_id = pg_temp.id_de(h);
    delete from public.ausentismos where servicio_id = pg_temp.id_de(h);
    for n in 20..22 loop
      insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
      values (pg_temp.id_de(h, n), pg_temp.id_de(h), pg_temp.id_de(h), 'residente', 'Residente ' || n || h);
      insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
      values (pg_temp.id_de(h, n), pg_temp.id_de(h), pg_temp.id_de(h), case n when 20 then 'R4' when 21 then 'R1' else 'R3' end);
      if n < 22 then
        perform pg_temp.agregar(h, 'guardia_asignaciones', jsonb_build_object('id', n, 'residente_id', n, 'hasta', null));
      end if;
    end loop;
    set local session_replication_role = origin;
    perform app.proteger_guardados(pg_temp.id_de(h), 'acceso', true);
  end loop;
end $$;

create temp table memoria (k text primary key, v jsonb) on commit drop;
grant all on memoria to authenticated;
create function pg_temp.m(p text) returns jsonb language sql as $$ select v from memoria where k = p $$;
create function pg_temp.pon(p text, x jsonb) returns void language sql as $$
  insert into memoria values (p, x) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.agenda() returns jsonb language sql as $$ select app.agenda_del_servicio('2030-01-01', '2030-02-15') $$;
create function pg_temp.guardia(d date) returns jsonb language sql as $$
  select g from jsonb_array_elements(pg_temp.agenda() -> 'guardias') g where (g ->> 'dia')::date = d $$;
create function pg_temp.dias(evento uuid) returns text language sql as $$
  select string_agg(e ->> 'dia', ' ' order by e ->> 'dia') from jsonb_array_elements(pg_temp.agenda() -> 'eventos') e where e ->> 'id' = evento::text $$;
create function pg_temp.rechaza(consulta text, codigo text) returns void language plpgsql as $$
declare c text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics c = returned_sqlstate;
    assert c = codigo, format('se esperaba %s y fue %s (%s): %s', codigo, c, sqlerrm, consulta);
    return;
  end;
  raise exception 'Debió fallar con %: %', codigo, consulta;
end $$;

grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- ── 1. Ausencia con suplente, y quién ve qué ─────────────────────────────────
select pg_temp.entrar('a', 'jefe');
do $$
declare
  v jsonb;
  k uuid := gen_random_uuid();
  datos jsonb := jsonb_build_object('tipo', 'curso', 'desde', '2030-01-07', 'hasta', '2030-01-11', 'suplente', null);
begin
  v := app.fn_guardar_ausencia(null, pg_temp.id_de('a', 4), datos, '{}', null, k);
  assert app.fn_guardar_ausencia(null, pg_temp.id_de('a', 4), datos, '{}', null, k) = v, 'repetir por mala señal no la duplica';
  perform pg_temp.pon('base', v);
  v := pg_temp.agenda() -> 'ausencias' -> 0;
  assert v ->> 'tipo' = 'curso' and v -> 'suplente' = 'null', 'sin suplente todavía, y se nota: ' || v;
  perform app.fn_guardar_ausencia((pg_temp.m('base') ->> 'id')::uuid, pg_temp.id_de('a', 4),
    jsonb_build_object('suplente', pg_temp.id_de('a', 2)), '{}', '{"suplente": null}');
  assert pg_temp.agenda() #>> '{ausencias,0,suplente,id}' = pg_temp.id_de('a', 2)::text, 'queda el suplente';
  -- Encimada, sin fechas, al revés, con un dato de más o con un suplente que no puede.
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(null, %L, '{"tipo":"otro","desde":"2030-01-10","hasta":"2030-01-20","suplente":null}')$q$, pg_temp.id_de('a', 4)), '23P01');
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(null, %L, '{"tipo":"otro","desde":"2030-01-20","hasta":"2030-01-19","suplente":null}')$q$, pg_temp.id_de('a', 4)), '22023');
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(null, %L, '{"tipo":"otro","desde":"2030-01-20","hasta":"2030-01-21","suplente":null,"nota":"x"}')$q$, pg_temp.id_de('a', 4)), '22023');
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(null, %L, '{"tipo":"otro","desde":"2030-01-20","hasta":"2030-01-21","suplente":"%s"}')$q$, pg_temp.id_de('a', 4), x), 'P0002')
     from unnest(array[pg_temp.id_de('a', 4), pg_temp.id_de('a', 20), pg_temp.id_de('b', 2), pg_temp.id_de('e', 2)]) x;
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(null, %L, '{"tipo":"otro","desde":"2030-01-20","hasta":"2030-01-21","suplente":null}')$q$, x), 'P0002')
     from unnest(array[pg_temp.id_de('b', 4), pg_temp.id_de('e', 4)]) x;
end $$;
-- El suplente de jefatura la cambia mientras el jefe la veía: el jefe se entera y no la pisa ni la quita.
select pg_temp.entrar('a', 'suplente');
select app.fn_guardar_ausencia((pg_temp.m('base') ->> 'id')::uuid, pg_temp.id_de('a', 4), '{"hasta": "2030-01-14"}', '{}', '{"hasta": "2030-01-11"}');
select pg_temp.entrar('a', 'jefe');
do $$
declare
  id uuid := pg_temp.m('base') ->> 'id';
  visto text := format('{"tipo":"curso","desde":"2030-01-07","hasta":"2030-01-11","suplente":"%s","cubre":[]}', pg_temp.id_de('a', 2));
begin
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(%L, %L, '{"hasta": "2030-01-18"}', '{}', %L)$q$, id, pg_temp.id_de('a', 4), visto), 'PT409');
  perform pg_temp.rechaza(format('select app.fn_quitar_ausencia(%L, %L)', id, visto), 'PT409');
  perform app.fn_guardar_ausencia(id, pg_temp.id_de('a', 4), '{"tipo": "vacaciones"}', '{}', visto::jsonb);
  assert pg_temp.agenda() #>> '{ausencias,0,hasta}' = '2030-01-14', 'cada quien cambió un dato: quedan los dos';
end $$;
-- Quien no es jefe sabe que está ausente y quién lo suple; ni el tipo, ni lo que es del jefe.
do $$
declare v jsonb; quien text;
begin
  foreach quien in array array['residente', 'computadora'] loop
    perform pg_temp.entrar('a', quien);
    v := pg_temp.agenda();
    assert jsonb_array_length(v -> 'ausencias') = 1 and v #>> '{ausencias,0,suplente,id}' = pg_temp.id_de('a', 2)::text, 've al suplente';
    assert v #> '{ausencias,0,tipo}' = 'null' and v::text !~ '"vacaciones"', quien || ' no recibe el tipo';
    assert not v ?| '{reglas,r1}' and not v #> '{ausencias,0}' ? 'cubre' and not v #> '{guardias,0}' ? 'corta', 'lo del jefe no se envía';
  end loop;
  perform pg_temp.entrar('a', 'medico_base');
  assert pg_temp.agenda() #>> '{ausencias,0,tipo}' = 'vacaciones', 'el propio ausente sí ve su tipo';
  perform pg_temp.rechaza(format($q$select app.fn_quitar_ausencia(%L)$q$, pg_temp.m('base') ->> 'id'), '42501');
  perform pg_temp.rechaza($q$select app.fn_marcar_sin_vacaciones('2030-01-01', '2030-01-02')$q$, '42501');
  foreach quien in array array['moderador', 'colegiada', 'proveedor'] loop
    perform pg_temp.entrar('a', quien);
    perform pg_temp.rechaza('select pg_temp.agenda()', '42501');
  end loop;
end $$;

-- ── 2. Guardia: quién falta, «la cubre» y suplente ───────────────────────────
select pg_temp.entrar('a', 'jefe');
do $$
declare v jsonb; id uuid;
begin
  assert (pg_temp.guardia('2030-01-22') -> 'corta') = 'false', 'con los dos no queda corta: ' || pg_temp.guardia('2030-01-22');
  -- El R4 sale; el mismo guardado pone suplente un día y marca otro que sí cubre.
  id := app.fn_guardar_ausencia(null, pg_temp.id_de('a', 20),
    '{"tipo": "vacaciones", "desde": "2030-01-21", "hasta": "2030-01-25", "suplente": null, "cubre": ["2030-01-23", "2030-02-20"]}',
    jsonb_build_object('2030-01-22', pg_temp.id_de('a', 22)), '{"guardias": {"2030-01-22": null}}') ->> 'id';
  perform pg_temp.pon('res', to_jsonb(id));
  v := pg_temp.guardia('2030-01-21');
  assert v -> 'corta' = 'true' and v #>> '{faltan,0,id}' = pg_temp.id_de('a', 20)::text and v -> 'suplente' = 'null', 'falta y queda corta: ' || v;
  v := pg_temp.guardia('2030-01-22');
  assert v -> 'corta' = 'false' and v #>> '{suplente,id}' = pg_temp.id_de('a', 22)::text, 'con suplente R3 ya no: ' || v;
  v := pg_temp.guardia('2030-01-23');
  assert v -> 'corta' = 'false' and jsonb_array_length(v -> 'cubren') = 2 and v -> 'faltan' = '[]', 'la cubre: ' || v;
  assert (select x -> 'cubre' = '["2030-01-23"]' from jsonb_array_elements(pg_temp.agenda() -> 'ausencias') x where x ->> 'id' = id::text),
    'lo que cae fuera de la ausencia no se guarda';
  -- El calendario de guardias que ya existía dice lo mismo.
  assert app.calendario_guardias('2030-01-23', '2030-01-23') #> '{0,faltan}' = '[]', 'guardias y agenda coinciden';
  -- Un residente no lleva suplente de consulta, ni suple quien no es residente o es de otro servicio.
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(%L, %L, '{"suplente": "%s"}')$q$, id, pg_temp.id_de('a', 20), pg_temp.id_de('a', 2)), 'P0002');
  perform pg_temp.rechaza(format($q$select app.fn_suplente_de_guardia('2030-01-21', %L)$q$, x), 'P0002')
     from unnest(array[pg_temp.id_de('a', 2), pg_temp.id_de('b', 22), pg_temp.id_de('e', 5)]) x;
  -- Ni el propio ausente, ni quien ya está en la guardia, ni un día en que no falta nadie (también en el mismo guardado).
  perform pg_temp.rechaza(format($q$select app.fn_suplente_de_guardia('2030-01-21', %L)$q$, pg_temp.id_de('a', 20)), 'P0001');
  perform pg_temp.rechaza(format($q$select app.fn_suplente_de_guardia('2030-01-21', %L)$q$, v #>> '{cubren,0,id}'), 'P0001');
  perform pg_temp.rechaza(format($q$select app.fn_suplente_de_guardia('2030-01-23', %L)$q$, pg_temp.id_de('a', 22)), 'P0001');
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(%L, %L, '{"cubre": ["2030-01-21"]}', '{"2030-01-21": "%s"}')$q$,
    id, pg_temp.id_de('a', 20), pg_temp.id_de('a', 22)), 'P0001');
  -- Otra persona ya había puesto suplente ese día.
  perform pg_temp.rechaza(format($q$select app.fn_suplente_de_guardia('2030-01-22', null, '{"residente": null}'::jsonb || '{"residente": "%s"}')$q$, pg_temp.id_de('a', 21)), 'PT409');
  -- Al acortar la ausencia, la guardia en que ya no falta nadie se queda sin suplente.
  perform app.fn_guardar_ausencia(id, pg_temp.id_de('a', 20), '{"desde": "2030-01-24"}', '{}', '{"desde": "2030-01-21"}');
  assert (select x -> 'cubre' = '[]' from jsonb_array_elements(pg_temp.agenda() -> 'ausencias') x where x ->> 'id' = id::text), 'se cae el día que quedó fuera';
  perform app.fn_guardar_ausencia(id, pg_temp.id_de('a', 20), '{"desde": "2030-01-21"}', '{}', '{"desde": "2030-01-24"}');
  assert pg_temp.guardia('2030-01-22') -> 'suplente' = 'null', 'el suplente se soltó';
  -- Las reglas del jefe mandan sobre «corta».
  perform app.fn_guardar_reglas_residentes('{"minimo_guardia": 1, "grado_alto": null}', '{"minimo_guardia": 2, "grado_alto": "R3"}');
  assert pg_temp.guardia('2030-01-21') -> 'corta' = 'false', 'con mínimo de 1 y sin grado alto no queda corta';
  perform pg_temp.rechaza($q$select app.fn_guardar_reglas_residentes('{"minimo_guardia": 3}', '{"minimo_guardia": 2}')$q$, 'PT409');
  perform pg_temp.rechaza($q$select app.fn_guardar_reglas_residentes('{"periodos": 40}')$q$, '22023');
  assert pg_temp.agenda() -> 'reglas' = '{"periodos": 2, "dias_periodo": 10, "minimo_guardia": 1, "grado_alto": null}', 'lo demás sigue de fábrica';
  -- Quitar dos veces es lo mismo.
  perform app.fn_quitar_ausencia(id);
  perform app.fn_quitar_ausencia(id);
  perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(%L, %L, '{"tipo": "otro"}')$q$, id, pg_temp.id_de('a', 20)), 'PT409');
end $$;

-- ── 3. Eventos: uno, cada semana, solo un día ────────────────────────────────
do $$
declare
  id uuid; suelto uuid; k uuid := gen_random_uuid();
  visto jsonb := '{"tipo": "sesion", "nombre": null, "dia": "2029-12-19", "hora": "07:00", "semanal": true}';
begin
  id := app.fn_guardar_evento(null, visto) ->> 'id';
  assert pg_temp.dias(id) = '2030-01-02 2030-01-09 2030-01-16 2030-01-23 2030-01-30 2030-02-06 2030-02-13', 'cada semana: ' || pg_temp.dias(id);
  -- «Solo este día»: sale de la serie y queda aparte.
  suelto := app.fn_guardar_evento(id, '{"tipo": "otro", "nombre": " Visita  de prueba ", "dia": "2030-01-10", "hora": "12:30", "semanal": false}', '2030-01-09', visto, k) ->> 'id';
  assert suelto <> id and pg_temp.dias(suelto) = '2030-01-10' and pg_temp.dias(id) !~ '2030-01-09', 'solo ese día';
  assert (app.fn_guardar_evento(id, '{"tipo": "otro", "nombre": " Visita  de prueba ", "dia": "2030-01-10", "hora": "12:30", "semanal": false}', '2030-01-09', visto, k) ->> 'id')::uuid = suelto, 'repetir no lo duplica';
  assert (select e ->> 'nombre' = 'Visita de prueba' from jsonb_array_elements(pg_temp.agenda() -> 'eventos') e where e ->> 'id' = suelto::text), 'nombre limpio';
  perform pg_temp.rechaza(format($q$select app.fn_quitar_evento(%L, '2030-01-10')$q$, id), 'P0002');
  perform app.fn_quitar_evento(id, '2030-01-16', visto);
  perform app.fn_quitar_evento(id, '2030-01-16', visto);
  -- «Todos»: se mueve la serie, y lo quitado con ella.
  perform app.fn_guardar_evento(id, '{"dia": "2029-12-20", "hora": "08:00"}', null, visto);
  assert pg_temp.dias(id) = '2030-01-03 2030-01-24 2030-01-31 2030-02-07 2030-02-14', 'la serie se mueve completa: ' || pg_temp.dias(id);
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(%L, %L, null, %L)', id, '{"hora": "09:00"}', visto), 'PT409');
  perform pg_temp.rechaza(format('select app.fn_quitar_evento(%L, null, %L)', id, visto), 'PT409');
  perform app.fn_quitar_evento(id);
  perform app.fn_quitar_evento(id);
  assert pg_temp.dias(id) is null, 'se quitó toda';
  perform pg_temp.rechaza($q$select app.fn_guardar_evento(null, '{"tipo": "otro", "nombre": " ", "dia": "2030-01-10", "hora": "08:00", "semanal": false}')$q$, '22023');
end $$;

-- ── 4. Fechas sin vacaciones y decisión de los R1 ────────────────────────────
do $$
declare id uuid;
begin
  id := app.fn_marcar_sin_vacaciones('2030-02-01', '2030-02-05', ' Congreso ') ->> 'id';
  assert pg_temp.agenda() #>> '{sin_vacaciones,0,motivo}' = 'Congreso', 'quedan marcadas';
  perform pg_temp.rechaza($q$select app.fn_marcar_sin_vacaciones('2030-02-05', '2030-02-08')$q$, '23P01');
  perform app.fn_quitar_sin_vacaciones(id);
  perform app.fn_quitar_sin_vacaciones(id);
  assert pg_temp.agenda() -> 'sin_vacaciones' = '[]', 'se quitan';
  perform app.fn_decidir_r1(2030, 'rearmar', '{"decision": null}');
  assert pg_temp.agenda() #>> '{r1,2030}' = 'rearmar', 'queda decidido';
  perform pg_temp.rechaza($q$select app.fn_decidir_r1(2030, 'cambiar', '{"decision": null}')$q$, 'PT409');
  perform app.fn_decidir_r1(2030, null, '{"decision": "rearmar"}');
  assert not pg_temp.agenda() -> 'r1' ? '2030', 'deshacer lo deja sin decidir';
  perform app.fn_marcar_sin_vacaciones('2030-02-01', '2030-02-05');
  perform app.fn_decidir_r1(2030, 'cambiar');
end $$;

-- ── 5. El vecino: ni el otro hospital ni el otro servicio ven o tocan nada ───
do $$
declare h text; v jsonb;
begin
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    v := pg_temp.agenda();
    assert v -> 'ausencias' = '[]' and v -> 'sin_vacaciones' = '[]' and not v -> 'r1' ? '2030' and v::text !~ 'a{8}-0000-4000-8000-0000000000(2|04)', h || ' no ve nada';
    assert v #>> '{reglas,minimo_guardia}' = '2', 'reglas propias';
    perform pg_temp.rechaza(format('select app.fn_quitar_ausencia(%L)', pg_temp.m('base') ->> 'id'), 'P0002');
    perform pg_temp.rechaza(format($q$select app.fn_guardar_ausencia(%L, %L, '{"tipo": "otro"}')$q$, pg_temp.m('base') ->> 'id', pg_temp.id_de(h, 4)), 'P0002');
    -- Lo mismo en las mismas fechas: no choca con el otro.
    perform app.fn_marcar_sin_vacaciones('2030-02-01', '2030-02-05');
    perform app.fn_suplente_de_guardia('2030-01-22', null);
  end loop;
  perform pg_temp.entrar('a', 'jefe');
  assert jsonb_array_length(pg_temp.agenda() -> 'ausencias') = 1, 'lo del hospital a sigue igual';
end $$;
rollback;
