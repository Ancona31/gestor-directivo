-- 1308–1309 · La regla común de los guardados, con dos hospitales: compara por dato, dice quién y cuándo, suma listas,
-- pide confirmar al quitar, no repite una clave, respeta el interruptor y nunca enseña nada del vecino.
begin;
\ir lib/computadora_del_piso.sql

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1309-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text; m text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail, m = message_text;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m,
                            'detalle', case when d like '{%' then d::jsonb end);
end $$;

-- Dos hospitales (A y B); en A, dos personas y un paciente con alergia; en B, una persona y un paciente.
insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 'g1309-a'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 'g1309-b');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k(x), true from unnest(array['ana', 'beto', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'residente', 'Ana Ficticia'),
  (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), 'residente', 'Beto Ficticio'),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'residente', 'Carla Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'R3'), (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), 'R2'),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'R1');
do $$
declare a text := app.crear_enlace_piso(pg_temp.k('sa')); b text := app.crear_enlace_piso(pg_temp.k('sb'));
begin
  perform app.canjear_enlace(a, pg_temp.k('ana'), 'prueba', null), app.canjear_enlace(a, pg_temp.k('beto'), 'prueba', null),
          app.canjear_enlace(b, pg_temp.k('carla'), 'prueba', null);
  perform pg_temp.entrar_al_piso(pg_temp.k(
            case id when pg_temp.k('ana') then 'p-ana' when pg_temp.k('beto') then 'p-beto' else 'p-carla' end), id)
     from public.sesiones_dispositivo where servicio_id in (pg_temp.k('sa'), pg_temp.k('sb'));
end $$;
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, provisional) values
  (pg_temp.k('pac-a'), pg_temp.k('ua'), pg_temp.k('sa'), 'Paciente A', true),
  (pg_temp.k('pac-b'), pg_temp.k('ub'), pg_temp.k('sb'), 'Paciente B', true);

-- 1. Interruptor: sin fila, apagado; encenderlo en A no toca a B ni a otro módulo.
do $$
begin
  perform pg_temp.soy('ana');
  assert not app.guardados_protegidos('piso'), 'nace apagado';
  assert app.revisar_guardado('piso', 'public.pacientes', pg_temp.k('pac-a'), '{"x": 1}', '{"x": 2}', '{"x": 3}') = 'guardar',
    'apagado: gana el último, como hoy';
  assert app.lista_protegida('piso', '{A}', '{A,B}', '{A,C}') = '{A,C}', 'apagado: la lista se reemplaza';
  assert app.lista_por_confirmar('piso', 'public.pacientes', pg_temp.k('pac-a'), 'alergias', '{}', '{Penicilina}', '{}') = '{}',
    'apagado: no pregunta';
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
  assert app.guardados_protegidos('piso') and not app.guardados_protegidos('material'), 'solo piso';
  perform pg_temp.soy('carla');
  assert not app.guardados_protegidos('piso'), 'el vecino sigue apagado';
end $$;

-- 2. Por dato: lo no tocado no choca; igual a lo que quiero, «igual»; distinto, choque con quién y cuándo.
do $$
declare f jsonb;
begin
  perform pg_temp.soy('beto');
  update public.pacientes set alergias = '{Penicilina}' where id = pg_temp.k('pac-a');
  perform pg_temp.soy('ana');
  assert app.revisar_guardado('piso', 'public.pacientes', pg_temp.k('pac-a'),
    '{"alergias": [], "telefono": null}', '{"alergias": ["Penicilina"], "telefono": null}', '{"telefono": "1"}') = 'guardar',
    'solo cuenta lo que se toca';
  assert app.revisar_guardado('piso', 'public.pacientes', pg_temp.k('pac-a'),
    '{"cama": "201"}', '{"cama": "208"}', '{"cama": "208"}') = 'igual', 'ya está así';
  f := pg_temp.falla(format($q$select app.revisar_guardado('piso', 'public.pacientes', %L, '{"a": [], "t": 1}',
    '{"a": ["Penicilina"], "t": 1}', '{"a": ["Látex"], "t": 2}', '{"a": ["alergias"]}')$q$, pg_temp.k('pac-a')));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
  assert jsonb_array_length(f #> '{detalle,datos}') = 1, 'solo el dato que choca';
  assert f #> '{detalle,datos,0,ahora}' = '["Penicilina"]', f::text;
  assert f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio' and f #>> '{detalle,datos,0,por,grado}' = 'R2'
     and f #> '{detalle,datos,0,por,tu}' = 'false' and f #>> '{detalle,datos,0,en}' is not null, f::text;
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format($q$select app.revisar_guardado('piso', 'public.pacientes', %L, '{"alergias": []}',
    '{"alergias": ["Penicilina"]}', '{"alergias": ["Látex"]}')$q$, pg_temp.k('pac-a')));
  assert f #> '{detalle,datos,0,por,tu}' = 'true', 'el cambio era suyo';
  f := pg_temp.falla($q$select app.revisar_guardado('piso', 'public.pacientes', null, '{"a": 1}', '{"a": 1, "b": 1}', '{"b": 2}')$q$);
  assert f ->> 'pista' = 'falta_visto', 'una pantalla que olvida lo visto se nota';
  assert app.revisar_guardado('piso', 'public.pacientes', null, null, '{"a": 1}', '{"a": 2}') = 'guardar', 'pantalla vieja';
end $$;

-- 3. El vecino: aunque llegara el id de otro hospital, no se dice quién ni cuándo.
do $$
declare f jsonb;
begin
  perform app.proteger_guardados(pg_temp.k('sb'), 'piso', true);
  perform pg_temp.soy('carla');
  f := pg_temp.falla(format($q$select app.revisar_guardado('piso', 'public.pacientes', %L, '{"alergias": 1}',
    '{"alergias": 2}', '{"alergias": 3}')$q$, pg_temp.k('pac-a')));
  assert f #> '{detalle,datos,0,por}' = 'null' and f #> '{detalle,datos,0,en}' = 'null', f::text;
  assert app.guardado_quien(pg_temp.k('p-beto')) is null, 'ni el nombre por su id';
end $$;

-- 4. Listas: se suma lo de los dos; quitar algo pide confirmar lo que hay ahora.
do $$
declare
  f jsonb;
  q constant text := format($q$select app.lista_por_confirmar('piso', 'public.pacientes', %L, 'alergias', %%L, %%L, %%L, %%L)$q$,
                            pg_temp.k('pac-a'));
begin
  perform pg_temp.soy('ana');
  assert app.lista_protegida('piso', '{H1}', '{H1,H2}', '{H1,H3}') = '{H1,H2,H3}', 'los dos agregan';
  assert app.lista_protegida('piso', '{A,B}', '{A,B,C}', '{B}') = '{B,C}', 'quita la suya y conserva la nueva';
  assert app.lista_protegida('piso', '{A}', '{}', '{A,B}') = '{B}', 'no revive lo que otro quitó';
  assert app.lista_protegida('piso', '{}', null, '{A}') = '{A}', 'lista vacía';
  assert app.lista_por_confirmar('piso', 'public.pacientes', pg_temp.k('pac-a'), 'alergias', '{}', '{Penicilina}', '{Látex}')
         = '{Penicilina,Látex}', 'agregar suma';
  f := pg_temp.falla(format(q, '{}', '{Penicilina}', '{}', null));
  assert f ->> 'pista' = 'confirmar_quitar' and f #> '{detalle,datos,0,ahora}' = '["Penicilina"]'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio', f::text;
  assert pg_temp.falla(format(q, '{}', '{Penicilina}', '{}', '{Penicilina}')) is null, 'confirmada, se quita';
  f := pg_temp.falla(format(q, '{}', '{Penicilina,Sulfas}', '{}', '{Penicilina}'));
  assert f ->> 'pista' = 'confirmar_quitar', 'si cambió otra vez, se vuelve a preguntar';
  f := pg_temp.falla(format(q, '{Penicilina}', '{Penicilina}', '{}', null));
  assert f ->> 'pista' = 'confirmar_quitar', 'quitar pregunta aunque nadie la haya cambiado';
  assert app.lista_por_confirmar('piso', 'public.pacientes', pg_temp.k('pac-a'), 'alergias', '{}', '{}', '{}') = '{}', 'vacía';
end $$;

-- 5. Claves: repetir contesta lo mismo; con otros datos o de otra persona, no; la del vecino es otra; se limpia.
do $$
declare f jsonb; n integer;
begin
  perform pg_temp.soy('ana');
  assert app.guardado_repetido(null, 'cama', '{}') is null, 'sin clave';
  assert app.guardado_repetido(pg_temp.k('clave'), 'cama', '{"c": 1}') is null, 'nueva';
  perform app.guardado_listo(pg_temp.k('clave'), '{"id": 7}');
  assert app.guardado_repetido(pg_temp.k('clave'), 'cama', '{"c": 1}') = '{"id": 7}', 'repetida';
  f := pg_temp.falla(format($q$select app.guardado_repetido(%L, 'cama', '{"c": 2}')$q$, pg_temp.k('clave')));
  assert f ->> 'pista' = 'clave_usada', f::text;
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format($q$select app.guardado_repetido(%L, 'cama', '{"c": 1}')$q$, pg_temp.k('clave')));
  assert f ->> 'pista' = 'clave_usada', 'de otra persona';
  perform pg_temp.soy('carla');
  assert app.guardado_repetido(pg_temp.k('clave'), 'cama', '{"c": 1}') is null, 'la misma clave en otro hospital es otra';
  update privado.guardados_recibidos set creado_en = now() - interval '8 days' where servicio_id = pg_temp.k('sa');
  n := app.limpiar_guardados_recibidos();
  assert n >= 1 and not exists (select from privado.guardados_recibidos where servicio_id = pg_temp.k('sa'))
     and exists (select from privado.guardados_recibidos where servicio_id = pg_temp.k('sb')), 'limpia solo lo viejo';
end $$;

-- 6. Egreso: quién y cuándo; el del vecino no se ve.
select pg_temp.soy('ana');
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, diagnostico_texto, edad_al_ingreso)
values (pg_temp.k('est-a'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('pac-a'), pg_temp.k('cl-a'), 'urgencias', 'Fractura', 50);
do $$
declare f jsonb;
begin
  perform pg_temp.soy('ana');
  perform app.avisar_egreso(pg_temp.k('est-a'));
  set local session_replication_role = replica;
  update public.estancias set egreso_en = now(), egreso_tipo = 'alta', egreso_registrado_por = pg_temp.k('p-beto'),
    egreso_capturado_en = now() where id = pg_temp.k('est-a');
  set local session_replication_role = origin;
  f := pg_temp.falla(format('select app.avisar_egreso(%L)', pg_temp.k('est-a')));
  assert f ->> 'codigo' = 'P0001' and f ->> 'pista' = 'egresado' and f #>> '{detalle,egreso,por,nombre}' = 'Beto Ficticio'
     and f #>> '{detalle,egreso,tipo}' = 'alta', f::text;
  perform pg_temp.soy('carla');
  perform app.avisar_egreso(pg_temp.k('est-a'));
end $$;

-- 7. Nadie de la app las ejecuta ni lee las tablas; sin sesión no contestan.
do $$
declare v text; f jsonb;
begin
  select string_agg(p.oid::regprocedure::text || '/' || r, ', ') into v
    from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
   where p.pronamespace = 'app'::regnamespace
     and (p.proname like 'guardado%' or p.proname in ('revisar_guardado', 'proteger_guardados', 'mezclar_lista',
          'lista_protegida', 'lista_por_confirmar', 'avisar_egreso', 'limpiar_guardados_recibidos'))
     and has_function_privilege(r, p.oid, 'execute');
  assert v is null, v;
  assert not has_table_privilege('authenticated', 'public.proteccion_guardados', 'select')
     and not has_table_privilege('authenticated', 'privado.guardados_recibidos', 'select');
  perform set_config('request.jwt.claim.sub', '', true);
  f := pg_temp.falla($q$select app.guardados_protegidos('piso')$q$);
  assert f ->> 'codigo' = '42501', f::text;
end $$;
rollback;
