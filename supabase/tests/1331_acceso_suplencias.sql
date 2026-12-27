-- 1331 · Suplencias de jefatura por la base: clave contra repetidos, la que ya está no se escribe dos veces, la encimada
-- que no se vio avisa con quién y cuándo, y solo el titular nombra y quita. Dos hospitales.
begin;
\ir lib/acceso_dos_hospitales.sql
select pg_temp.telefono_de_residente();
create function pg_temp.nombra(p text, d integer, h integer, visto jsonb default null, clave uuid default null) returns jsonb
language sql as $$ select app.fn_nombrar_suplente(pg_temp.k(p), current_date + d, current_date + h, visto, clave) $$;
create function pg_temp.las_de(p text) returns text language sql as $$
  select string_agg(((x ->> 'desde')::date - current_date) || '-' || ((x ->> 'hasta')::date - current_date), ',' order by x ->> 'desde')
    from jsonb_array_elements(pg_temp.fila('public.suplencias_jefatura',
      format('x.personal_id = %L and x.anulado_en is null', pg_temp.k(p)))) x $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare r jsonb; f jsonb; v uuid; c constant uuid := gen_random_uuid();
begin
  perform pg_temp.soy('ana');
  -- La misma clave contesta lo mismo; con otros datos se rechaza.
  r := pg_temp.nombra('caro', 10, 12, '{"suplencias": []}', c);
  assert not (r ->> 'igual')::boolean, r::text;
  assert pg_temp.nombra('caro', 10, 12, '{"suplencias": []}', c) = r and pg_temp.las_de('caro') = '10-12', 'repetida';
  assert pg_temp.falla(format('select pg_temp.nombra(''caro'', 10, 13, ''{"suplencias": []}'', %L)', c)) ->> 'pista' = 'clave_usada';
  -- Otra clave: si ya lo era todos esos días, contesta la que hay.
  assert pg_temp.nombra('caro', 10, 12, '{"suplencias": []}', gen_random_uuid()) = jsonb_build_object('id', r -> 'id', 'igual', true);
  assert pg_temp.nombra('caro', 11, 11) ->> 'id' = r ->> 'id' and pg_temp.las_de('caro') = '10-12', 'dentro';

  -- Encimada en parte. Apagada, o sin decir lo que se vio, como antes.
  v := (pg_temp.nombra('caro', 12, 14, '{"suplencias": []}') ->> 'id')::uuid;
  perform app.fn_anular_suplencia(v);
  perform pg_temp.proteger(true);
  f := pg_temp.falla($q$select pg_temp.nombra('caro', 12, 14, '{"suplencias": []}')$q$);
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia'
     and f #>> '{detalle,datos,0,ahora,hasta}' = (current_date + 12)::text and f #>> '{detalle,datos,0,en}' is not null, f::text;
  assert pg_temp.las_de('caro') = '10-12', 'el rechazo no deja nada';
  -- A sabiendas, se alarga; y sin encimarse no hay nada que avisar.
  perform pg_temp.nombra('caro', 12, 14, jsonb_build_object('suplencias', jsonb_build_array(r -> 'id')));
  perform pg_temp.nombra('caro', 20, 21, '{"suplencias": []}');
  perform pg_temp.nombra('caro', 21, 22);
  assert pg_temp.las_de('caro') = '10-12,12-14,20-21,21-22', pg_temp.las_de('caro');
  assert pg_temp.falla($q$select pg_temp.nombra('caro', 30, 31, '{}')$q$) ->> 'pista' = 'falta_visto';

  -- Quitar: repetirlo deja lo mismo; la anulada no estorba y repetir el envío viejo no la revive: choca (1385).
  perform app.fn_anular_suplencia((r ->> 'id')::uuid);
  perform app.fn_anular_suplencia((r ->> 'id')::uuid);
  assert pg_temp.falla(format('select pg_temp.nombra(''caro'', 10, 12, ''{"suplencias": []}'', %L)', c)) ->> 'pista' = 'conflicto_version'
     and pg_temp.las_de('caro') = '12-14,20-21,21-22', 'anulada';
  assert not (pg_temp.nombra('caro', 10, 11, '{"suplencias": []}') ->> 'igual')::boolean, 'libre otra vez';

  -- A quién y qué fechas.
  assert pg_temp.falla($q$select pg_temp.nombra('res-a1', 1, 2)$q$) ->> 'codigo' = '22023', 'residente';
  assert pg_temp.falla($q$select pg_temp.nombra('med-b', 1, 2)$q$) ->> 'codigo' = '22023', 'de otro hospital';
  assert pg_temp.falla($q$select pg_temp.nombra('caro', 5, 4)$q$) ->> 'codigo' = '23514', 'fechas al revés';
  assert pg_temp.falla($q$select pg_temp.nombra('caro', 5, null)$q$) ->> 'codigo' = '23502', 'sin fecha';
end $$;

-- Solo el titular: ni el suplente vigente, ni la médica, ni el residente, ni sin sesión.
do $$
declare quien text; v uuid := (pg_temp.fila('public.suplencias_jefatura', format('x.personal_id = %L', pg_temp.k('beto'))) #>> '{0,id}')::uuid;
begin
  foreach quien in array array['beto', 'caro', 'res', null] loop
    perform pg_temp.soy(quien);
    assert pg_temp.falla($q$select pg_temp.nombra('caro', 40, 41)$q$) ->> 'codigo' = '42501', quien;
    assert pg_temp.falla(format('select app.fn_anular_suplencia(%L)', v)) ->> 'codigo' = '42501', quien;
  end loop;
  -- La vecina: no la quita, y nombra a los suyos.
  perform pg_temp.soy('vera');
  assert pg_temp.falla(format('select app.fn_anular_suplencia(%L)', v)) ->> 'codigo' = 'P0002', 'ajena';
  assert pg_temp.falla($q$select pg_temp.nombra('caro', 40, 41)$q$) ->> 'codigo' = '22023', 'persona ajena';
  perform pg_temp.nombra('med-b', 10, 12, '{"suplencias": []}');
  assert pg_temp.las_de('med-b') = '10-12' and pg_temp.las_de('beto') = '-2-2', 'cada hospital lo suyo';
  perform pg_temp.soy('ana');
  perform app.fn_anular_suplencia(v);
  assert pg_temp.las_de('beto') is null, 'la titular sí';
  assert pg_temp.falla($q$insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('caro'), current_date, current_date)$q$) ->> 'codigo' = '42501', 'directo';
  assert pg_temp.falla($q$update public.suplencias_jefatura set anulado_en = now()$q$) ->> 'codigo' = '42501', 'directo';
end $$;
reset role;
do $$
declare f text;
begin
  foreach f in array array['app.fn_nombrar_suplente(uuid, date, date, jsonb, uuid)', 'app.fn_anular_suplencia(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
       and not has_function_privilege('service_role', f, 'execute'), f;
  end loop;
end $$;
rollback;
