-- 1367 · Se pierde la respuesta de un guardado, otra persona cambia el dato y la primera repite con su misma clave: se le
-- enseña el choque, encendido o apagado, con quién y cuándo; si lo suyo sigue, se contesta igual y no se escribe. Dos
-- hospitales: la vecina no ve ni toca nada. Los guardados de aquí son de prueba; usan las piezas como las usará cada módulo.
begin;
\ir lib/acceso_dos_hospitales.sql

-- El nombre de una persona: un dato.
create function pg_temp.nombrar(quien text, nombre text, visto text, clave uuid) returns jsonb
language plpgsql as $$
declare
  p public.personal;
  r jsonb := app.guardado_repetido(clave, 'prueba_nombre', jsonb_build_object('quien', quien, 'nombre', nombre));
begin
  select * into p from public.personal x where x.id = pg_temp.k(quien) and x.servicio_id = app.servicio_id() for update;
  if p.id is null then
    raise exception 'No es de tu servicio' using errcode = '42501';
  end if;
  if r is not null then
    perform app.revisar_repetido('public.personal', p.id, jsonb_build_object('nombre', p.nombre_completo),
                                 jsonb_build_object('nombre', nombre), '{"nombre": ["nombre_completo"]}');
    return r;
  end if;
  if app.revisar_guardado('acceso', 'public.personal', p.id, jsonb_build_object('nombre', visto),
       jsonb_build_object('nombre', p.nombre_completo), jsonb_build_object('nombre', nombre),
       '{"nombre": ["nombre_completo"]}') = 'guardar' then
    update public.personal set nombre_completo = nombre where id = p.id;
  end if;
  return app.guardado_listo(clave, jsonb_build_object('id', p.id));
end $$;
create function pg_temp.dice(quien text) returns text language sql as $$
  select nombre_completo from public.personal where id = pg_temp.k(quien) $$;
create function pg_temp.escritos() returns bigint language sql as $$ select count(*) from auditoria.cambios $$;

-- 1. Un dato, apagado y encendido.
do $$
declare
  encendido boolean;
  c uuid; r jsonb; f jsonb; n bigint;
begin
  foreach encendido in array array[false, true] loop
    perform pg_temp.proteger(encendido);
    update public.personal set nombre_completo = 'Residente Uno' where id = pg_temp.k('res-a1');
    c := gen_random_uuid();
    perform pg_temp.soy('ana');
    r := pg_temp.nombrar('res-a1', 'Nombre de Ana', 'Residente Uno', c);
    -- Nadie más tocó nada: contesta lo mismo, sin escribir.
    n := pg_temp.escritos();
    assert pg_temp.nombrar('res-a1', 'Nombre de Ana', 'Residente Uno', c) = r and pg_temp.escritos() = n, 'repetición normal';
    -- Beto lo cambia; Ana no vio el cambio y repite.
    perform pg_temp.soy('beto');
    perform pg_temp.nombrar('res-a1', 'Nombre de Beto', 'Nombre de Ana', gen_random_uuid());
    perform pg_temp.soy('ana');
    n := pg_temp.escritos();
    f := pg_temp.falla(format('select pg_temp.nombrar(%L, %L, %L, %L)', 'res-a1', 'Nombre de Ana', 'Residente Uno', c));
    assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
    assert jsonb_array_length(f #> '{detalle,datos}') = 1 and f #>> '{detalle,datos,0,dato}' = 'nombre'
       and f #>> '{detalle,datos,0,ahora}' = 'Nombre de Beto', f::text;
    assert f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio' and f #> '{detalle,datos,0,por,tu}' = 'false'
       and f #>> '{detalle,datos,0,en}' is not null, f::text;
    assert pg_temp.dice('res-a1') = 'Nombre de Beto' and pg_temp.escritos() = n, 'lo de Beto se queda';
    -- También si Beto regresó el dato a lo que Ana había visto al abrir.
    perform pg_temp.soy('beto');
    perform pg_temp.nombrar('res-a1', 'Residente Uno', 'Nombre de Beto', gen_random_uuid());
    perform pg_temp.soy('ana');
    f := pg_temp.falla(format('select pg_temp.nombrar(%L, %L, %L, %L)', 'res-a1', 'Nombre de Ana', 'Residente Uno', c));
    assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,ahora}' = 'Residente Uno', f::text;
    -- «Poner lo mío» lleva otra clave, y guarda.
    perform pg_temp.nombrar('res-a1', 'Nombre de Ana', 'Residente Uno', gen_random_uuid());
    assert pg_temp.dice('res-a1') = 'Nombre de Ana', 'pone lo suyo';
  end loop;
end $$;

-- 2. Solo cuenta lo que la persona tocó, y un vacío es un valor más. Un dato que falta es un error de quien llama.
do $$
declare f jsonb;
begin
  perform pg_temp.soy('ana');
  perform app.revisar_repetido('public.personal', pg_temp.k('res-a1'), '{"a": 1, "b": 9}', '{"a": 1}');
  perform app.revisar_repetido('public.personal', pg_temp.k('res-a1'), '{"a": null}', '{"a": null}');
  f := pg_temp.falla(format($q$select app.revisar_repetido('public.personal', %L, '{"a": 1, "b": 9}', '{"a": null, "b": 9}')$q$,
                            pg_temp.k('res-a1')));
  assert f ->> 'pista' = 'dato_cambio' and jsonb_array_length(f #> '{detalle,datos}') = 1, f::text;
  assert pg_temp.falla($q$select app.revisar_repetido('public.personal', null, '{"b": 9}', '{"a": 1}')$q$) ->> 'pista' = 'falta_visto';
  assert pg_temp.falla($q$select app.revisar_repetido('public.personal', null, '{"b": 9}', null)$q$) ->> 'pista' = 'falta_visto';
end $$;

-- 3. Donde ya se resolvió quién guarda: el mismo choque, con el valor tapado si no debe ir entero.
do $$
declare
  f jsonb;
  encendido boolean;
  q constant text := format($q$select app.autor_revisar_repetido(p, %L, '{"nombre": "Nombre de Beto"}', %%L,
    '{"nombre": {"tabla": "public.personal", "columnas": ["nombre_completo"]}}', '{"nombre": "···· Beto"}')
    from public.personal p where p.id = %L$q$, pg_temp.k('res-a1'), pg_temp.k('ana'));
begin
  perform pg_temp.soy('beto');
  update public.personal set nombre_completo = 'Nombre de Beto' where id = pg_temp.k('res-a1');
  perform pg_temp.soy('ana');
  foreach encendido in array array[false, true] loop
    perform pg_temp.proteger(encendido);
    assert pg_temp.falla(format(q, '{"nombre": "Nombre de Beto"}')) is null, 'sigue lo que dejó';
    f := pg_temp.falla(format(q, '{"nombre": "Nombre de Ana"}'));
    assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,ahora}' = '···· Beto'
       and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio' and f #>> '{detalle,datos,0,en}' is not null, f::text;
  end loop;
end $$;

-- 4. Listas: lo que sumó otra persona no estorba; si falta lo que agregó, o volvió lo que quitó, ya no sigue.
do $$
begin
  assert app.lista_sigue('{A}', '{A,B}', '{A,B}'), 'igual';
  assert app.lista_sigue('{A}', '{A,B,C}', '{A,B}'), 'otra persona solo sumó';
  assert app.lista_sigue('{A}', '{B}', '{A,B}'), 'otra quitó algo que no era suyo';
  assert not app.lista_sigue('{A}', '{A}', '{A,B}'), 'le quitaron lo que agregó';
  assert app.lista_sigue('{A,B}', '{B,C}', '{B}') and not app.lista_sigue('{A,B}', '{A,B}', '{B}'), 'lo que quitó';
  assert app.lista_sigue(null, '{B,A}', '{A,B}') and not app.lista_sigue(null, null, '{A}'), 'sin lo visto';
  assert not app.lista_sigue(null, '{A,B}', '{A}'), 'sin lo visto no se sabe si B la quitó ella: se enseña';
  assert not app.lista_sigue('{}', '{B}', '{}') and not app.lista_sigue('{A}', '{B}', '{}')
    and not app.lista_sigue('{A}', '{B}', null), 'dejó «ninguna» y ya hay una';
  assert app.lista_sigue('{}', null, '{}') and app.lista_sigue('{A}', '{}', null) and not app.lista_sigue('{A}', '{A}', null), 'vacías';
end $$;

-- 5. Lo que se retiró o se canceló: si no se sabe, tampoco se contesta «listo». Con quién y cuándo, si se dan.
do $$
declare f jsonb;
begin
  perform pg_temp.soy('ana');
  perform app.repetido_ya_no(false), app.repetido_ya_no(false, pg_temp.k('beto'), now());
  foreach f in array array[pg_temp.falla('select app.repetido_ya_no(true)'), pg_temp.falla('select app.repetido_ya_no(null)')] loop
    assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'conflicto_version' and f -> 'detalle' = 'null', f::text;
  end loop;
  f := pg_temp.falla(format($q$select app.repetido_ya_no(true, %L, '2026-12-26T10:00:00Z')$q$, pg_temp.k('beto')));
  assert f ->> 'pista' = 'conflicto_version' and f #>> '{detalle,por,nombre}' = 'Beto Ficticio'
     and (f #>> '{detalle,en}')::timestamptz = '2026-12-26T10:00:00Z', f::text;
end $$;

-- 6. La vecina, con la misma clave y los mismos ids: ni ve ni toca nada, y su guardado es el suyo.
do $$
declare
  c constant uuid := gen_random_uuid();
  f jsonb; n bigint;
begin
  perform pg_temp.proteger(false);
  perform pg_temp.soy('ana');
  perform pg_temp.nombrar('res-a1', 'Nombre de Ana', 'Nombre de Beto', c);
  perform pg_temp.soy('beto');
  perform pg_temp.nombrar('res-a1', 'Nombre de Beto', 'Nombre de Ana', gen_random_uuid());
  perform pg_temp.soy('vera');
  n := pg_temp.escritos();
  assert pg_temp.falla(format('select pg_temp.nombrar(%L, %L, %L, %L)', 'res-a1', 'Nombre de Ana', 'x', c)) ->> 'codigo' = '42501';
  f := pg_temp.falla(format($q$select app.revisar_repetido('public.personal', %L, '{"nombre_completo": 1}', '{"nombre_completo": 2}')$q$,
                            pg_temp.k('res-a1')));
  assert f ->> 'pista' = 'dato_cambio' and f #> '{detalle,datos,0,por}' = 'null' and f #> '{detalle,datos,0,en}' = 'null', f::text;
  f := pg_temp.falla(format($q$select app.autor_revisar_repetido(p, %L, '{"nombre": 1}', '{"nombre": 2}',
    '{"nombre": {"tabla": "public.personal", "columnas": ["nombre_completo"]}}') from public.personal p where p.id = %L$q$,
    pg_temp.k('res-a1'), pg_temp.k('vera')));
  assert f #> '{detalle,datos,0,por}' = 'null' and f #> '{detalle,datos,0,en}' = 'null', f::text;
  f := pg_temp.falla(format('select app.repetido_ya_no(true, %L, now())', pg_temp.k('beto')));
  assert f #> '{detalle,por}' = 'null', f::text;
  assert pg_temp.escritos() = n and pg_temp.dice('res-a1') = 'Nombre de Beto', 'no tocó nada';
  -- Su clave es suya, y lo que guarda no cambia lo que se le contesta a Ana.
  perform pg_temp.nombrar('res-b1', 'Nombre de Vera', 'Residente Vecino', c);
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format('select pg_temp.nombrar(%L, %L, %L, %L)', 'res-a1', 'Nombre de Ana', 'x', c));
  assert f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio', f::text;
end $$;

-- 7. Son internas.
do $$
declare p regprocedure; r text;
begin
  foreach p in array array['app.revisar_repetido(text, uuid, jsonb, jsonb, jsonb)', 'app.datos_que_ya_no(jsonb, jsonb)',
    'app.autor_choque(public.personal, uuid, text[], jsonb, jsonb, jsonb)', 'app.lista_sigue(text[], text[], text[])',
    'app.autor_revisar_repetido(public.personal, uuid, jsonb, jsonb, jsonb, jsonb)',
    'app.repetido_ya_no(boolean, uuid, timestamptz)']::regprocedure[] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(r, p, 'execute'), p || ' ' || r;
    end loop;
  end loop;
end $$;
rollback;
