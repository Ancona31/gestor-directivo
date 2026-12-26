-- 1345 · Sistemas, juegos y claves, dato por dato, con dos hospitales. Lo de dos personas a la vez está en
-- guardados_material.sh; aquí: cómo se mezclan los renglones y su orden, firmas, claves contra repetidos y el vecino.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1345-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('sesion-' || n)), true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail;
  return jsonb_build_object('codigo', s, 'pista', h, 'detalle', case when d like '{%' then d::jsonb end);
end $$;
-- «A B@2 C!» → renglones (clave, medida, opcional) y de vuelta. A, B… no son claves de verdad: solo para la mezcla.
create function pg_temp.rs(t text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', 'juego', 'juego_id', split_part(rtrim(x, '!'), '@', 1),
                                               'opcional', x like '%!', 'nota', null) order by n), '[]')
    from unnest(string_to_array(nullif(t, ''), ' ')) with ordinality u (x, n) $$;
create function pg_temp.texto(r jsonb) returns text language sql as $$
  select coalesce(string_agg((e ->> 'juego_id') || case when e -> 'opcional' = 'true' then '!' else '' end, ' ' order by n), '')
    from jsonb_array_elements(r) with ordinality u (e, n) $$;
create function pg_temp.mezcla(v text, a text, n text) returns text language sql as $$
  select pg_temp.texto(m.final) || coalesce(' · choca ' || (select string_agg(d ->> 'dato', ',' order by d ->> 'dato')
                                                              from jsonb_array_elements(m.choques) d), '')
    from app.mezclar_renglones(pg_temp.rs(v), pg_temp.rs(a), pg_temp.rs(n)) m $$;
create function pg_temp.piezas(t text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('tipo', 'pieza', 'clave', split_part(x, '@', 1), 'medida', nullif(replace(split_part(x, '@', 2), '_', ' '), ''),
                                      'opcional', false, 'nota', null) order by n)
    from unnest(string_to_array(t, ' ')) with ordinality u (x, n) $$;
create function pg_temp.medidas(v text, a text, n text) returns text language sql as $$
  select string_agg((e ->> 'clave') || coalesce('@' || replace(e ->> 'medida', ' ', '_'), ''), ' ' order by i)
         || case when m.choques = '[]' then '' else ' · choca ' || (m.choques #>> '{0,dato}') end
    from app.mezclar_renglones(pg_temp.piezas(v), pg_temp.piezas(a), pg_temp.piezas(n)) m,
         jsonb_array_elements(m.final) with ordinality u (e, i) group by m.choques $$;

-- 1. La mezcla: visto, ahora, nuevo.
do $$
begin
  assert pg_temp.mezcla('a b', 'a b', 'a b') = 'a b', 'nadie tocó nada';
  assert pg_temp.mezcla('a b', 'a b c', 'a b d') = 'a b c d', 'los dos agregan al final';
  assert pg_temp.mezcla('a b', 'a b c', 'a x b') = 'a x b c', 'lo que se puso en medio se queda en medio';
  assert pg_temp.mezcla('a b c', 'a c', 'a b c!') = 'a c!', 'uno quita y otro cambia otra';
  assert pg_temp.mezcla('a b c', 'b c', 'a b') = 'b', 'cada quien quita la suya';
  assert pg_temp.mezcla('a b', 'a', 'a') = 'a', 'los dos quitan la misma';
  assert pg_temp.mezcla('a b', 'a b c', 'a b c') = 'a b c', 'los dos agregan la misma';
  assert pg_temp.mezcla('a b', 'a b!', 'a') like '% · choca renglon:b', 'uno la cambia y otro la quita';
  assert pg_temp.mezcla('a b', 'a', 'a b!') like '% · choca renglon:b', 'uno la quita y otro la cambia';
  assert pg_temp.mezcla('a b c', 'c a b', 'a b c d') = 'c a b d', 'solo uno movió';
  assert pg_temp.mezcla('a b c', 'a b c d', 'c a b') = 'c a b d', 'solo yo moví, y conservo lo agregado';
  assert pg_temp.mezcla('a b c', 'c a b', 'c a b') = 'c a b', 'los dos igual';
  assert pg_temp.mezcla('a b c', 'c a b', 'b a c') like '% · choca orden', 'los dos movieron distinto';
  assert pg_temp.mezcla('', 'a', 'b') = 'a b', 'lista vacía';
  -- Medidas: con una sola, es el dato de la pieza; con varias, cada medida es la suya.
  assert pg_temp.medidas('060.899.0370', '060.899.0370@2.0_mm', '060.899.0370@1.6_mm') like '% · choca renglon:060.899.0370';
  assert pg_temp.medidas('060.899.0370@2.0_mm', '060.899.0370@2_mm', '060.899.0370@2.0_mm 060.899.0370@1.6_mm')
         = '060.899.0370@2_mm 060.899.0370@1.6_mm', '«2.0 mm» y «2 mm» son la misma';
  assert pg_temp.medidas('060.899.0305', '060.899.0305 060.899.0370@2.0_mm', '060.899.0305 060.899.0370@1.6_mm')
         = '060.899.0305 060.899.0370@2.0_mm 060.899.0370@1.6_mm', 'agregada por dos en medidas distintas: las dos';
end $$;

-- 2. Una sola firma de cada una, y lo de escribir ya no se puede llamar desde la app.
do $$
begin
  assert not exists (select from pg_proc where pronamespace = 'app'::regnamespace and proname in (
    'fn_guardar_sistema_material', 'fn_guardar_juego_material', 'fn_editar_clave_material', 'fn_marcar_equivalencia',
    'fn_quitar_grupo_contrato', 'clave_material') group by proname having count(*) > 1);
  assert not has_function_privilege('authenticated', 'app.guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer)', 'EXECUTE');
end $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 'ortopedia'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k(x), false from unnest(array['ana', 'beto', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Ana Jefa', pg_temp.k('ana')),
  (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Beto Jefe', pg_temp.k('beto')),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'jefe', 'Carla Vecina', pg_temp.k('carla'));
select app.proteger_guardados(pg_temp.k(x), 'material', true) from unnest(array['sa', 'sb']) x;

-- 3. Sistema: la cabecera por dato, los prefijos como lista, y sin cambios no se escribe.
create temp table ids (h text primary key, sistema uuid, juego uuid) on commit drop;
do $$
declare
  s uuid;
  g uuid;
  v integer;
  f jsonb;
  visto jsonb := jsonb_build_object('nombre', 'Prueba 1345', 'region', 'mano', 'para', null, 'cie9', '["79.3"]'::jsonb,
                                    'renglones', pg_temp.piezas('060.725.1642'));
begin
  perform pg_temp.soy('ana');
  g := app.fn_guardar_juego_material(null, 'Juego 1345', array['060.899.0305'], 0, null, pg_temp.k('juego'));
  assert app.fn_guardar_juego_material(null, 'Juego 1345', array['060.899.0305'], 0, null, pg_temp.k('juego')) = g, 'repetir «Crear»';
  s := app.fn_guardar_sistema_material(null, 'Prueba 1345', 'mano', null, pg_temp.piezas('060.725.1642'), '{79.3}', 0);
  insert into ids values ('a', s, g);
  v := (select version from public.sistemas_material where id = s);
  perform app.fn_guardar_sistema_material(s, 'Prueba 1345', 'mano', null, pg_temp.piezas('060.725.1642'), '{79.3}', 0, visto);
  assert (select version from public.sistemas_material where id = s) = v, 'sin tocar nada no se escribe';
  perform pg_temp.soy('beto');
  perform app.fn_guardar_sistema_material(s, 'Prueba 1345', 'pie', null, pg_temp.piezas('060.725.1642'), '{79.3,80}', 0, visto);
  perform pg_temp.soy('ana');
  perform app.fn_guardar_sistema_material(s, 'Prueba de Ana', 'mano', null, pg_temp.piezas('060.725.1642'), '{81}', 0, visto);
  assert (select (x.nombre, x.region, x.cie9_prefijos) = ('Prueba de Ana', 'pie', '{80,81}'::text[])
            from public.sistemas_material x where x.id = s), 'nombre de una, región de otro, y los prefijos de los dos';
  f := pg_temp.falla(format($q$select app.fn_guardar_sistema_material(%L, 'Prueba 1345', 'cadera', null, %L, '{79.3}', 0, %L)$q$,
                            s, pg_temp.piezas('060.725.1642'), visto));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,dato}' = 'region' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Jefe', f::text;
  f := pg_temp.falla(format($q$select app.fn_guardar_sistema_material(%L, 'Prueba 1345', 'mano', null, %L, '{79.3}', 0, %L)$q$,
                            s, pg_temp.piezas('060.725.1642'), visto - 'renglones'));
  assert f ->> 'pista' = 'falta_visto', f::text;
  f := pg_temp.falla(format($q$select app.fn_guardar_sistema_material(%L, 'Prueba 1345', 'mano', null, %L, '{79.3}', 0, %L)$q$,
                            s, pg_temp.piezas('060.725.1642 060.725.1642'), visto));
  assert f ->> 'codigo' = '22023', 'la misma pieza dos veces: ' || f::text;
end $$;

-- 4. Juego: si entre los dos lo dejan vacío, no se guarda.
do $$
declare
  a ids;
  f jsonb;
  q constant text := $q$select app.fn_guardar_juego_material(%L, 'Juego 1345', %L, 0, %L)$q$;
begin
  select * into a from ids;
  perform pg_temp.soy('ana');
  perform app.fn_guardar_juego_material(a.juego, 'Juego 1345', array['060.899.0305', '060.899.0370'], 0,
                                        '{"nombre": "Juego 1345", "claves": ["060.899.0305"]}');
  execute format(q, a.juego, '{060.899.0305}', '{"nombre": "Juego 1345", "claves": ["060.899.0305", "060.899.0370"]}');
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format(q, a.juego, '{060.899.0370}', '{"nombre": "Juego 1345", "claves": ["060.899.0305", "060.899.0370"]}'));
  assert f ->> 'codigo' = '22023', f::text;
end $$;

-- 5. Claves: los otros nombres se suman, sin repetir por acentos; deshacer lo propio no se lleva lo ajeno.
do $$
declare
  n public.claves_material_nacional;
  fabrica constant jsonb := '{"nombre_corto": null, "otros_nombres": null, "oculta": false}';
  f record;
begin
  select * into n from public.claves_material_nacional where clave = '060.211.1718';
  perform pg_temp.soy('beto');
  perform app.fn_editar_clave_material(n.clave, null, n.otros_nombres || 'Ángulo 1345'::text, false, 0, fabrica);
  perform pg_temp.soy('ana');
  perform app.fn_editar_clave_material(n.clave, null, n.otros_nombres || array['angulo 1345', 'De Ana'], false, 0, fabrica);
  select * into f from app.clave_material(n.clave);
  assert f.otros_nombres = n.otros_nombres || array['Ángulo 1345', 'De Ana'], f.otros_nombres::text;
  -- Ana deshace: lo visto es lo que dejó; lo nuevo, lo de antes.
  perform app.fn_editar_clave_material(n.clave, null, null, false, 0, jsonb_build_object(
    'nombre_corto', null, 'otros_nombres', to_jsonb(n.otros_nombres || array['De Ana']), 'oculta', false));
  select * into f from app.clave_material(n.clave);
  assert f.otros_nombres = n.otros_nombres || array['Ángulo 1345'], f.otros_nombres::text;
  -- Volver al de fábrica escribiéndolo, y deshacerlo: no es un choque.
  perform app.fn_editar_clave_material(n.clave, 'Nombre 1345', null, false, 0, fabrica);
  perform app.fn_editar_clave_material(n.clave, n.nombre_corto, null, false, 0, fabrica || '{"nombre_corto": "Nombre 1345"}');
  perform app.fn_editar_clave_material(n.clave, 'Nombre 1345', null, false, 0, fabrica || jsonb_build_object('nombre_corto', n.nombre_corto));
  assert (select x.nombre_corto from app.clave_material(n.clave) x) = 'Nombre 1345';
  -- La ficha dice con cuáles ya se dijo que no.
  perform app.fn_marcar_equivalencia(n.clave, '060.899.0370', 'distinta', '{"veredicto": null}');
  select * into f from app.clave_material('060.899.0370');
  assert f.distintas = array[n.clave] and f.equivalentes = '[]', f.distintas::text;
  perform app.fn_marcar_equivalencia(n.clave, '060.899.0370', 'misma', '{"veredicto": "distinta"}');
  select * into f from app.clave_material('060.899.0370');
  assert f.distintas = '{}' and f.equivalentes #>> '{0,clave}' = n.clave, 'cambió quien ya lo había visto';
end $$;

-- 5 bis. «Deshacer» regresa a lo que ese guardado reemplazó, en su lugar; sin haber escrito, no hay a qué regresar.
do $$
declare
  k constant text := '060.899.0321';
  o constant text := '060.899.0495';
  fabrica constant jsonb := '{"nombre_corto": null, "otros_nombres": null, "oculta": false}';
  r jsonb;
  f jsonb;
  otros text[];
begin
  -- Ana abre; Beto pone B; Ana, avisada, pone C encima y deshace: queda B.
  perform pg_temp.soy('beto');
  perform app.fn_editar_clave_material(k, 'Nombre B', null, false, 0, fabrica);
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format('select app.fn_editar_clave_material(%L, ''Nombre C'', null, false, 0, %L)', k, fabrica)) ->> 'pista' = 'dato_cambio';
  r := app.fn_editar_clave_material(k, 'Nombre C', null, false, 0, fabrica || '{"nombre_corto": "Nombre B"}', pg_temp.k('undo'));
  assert r #>> '{antes,nombre_corto}' = 'Nombre B' and r #>> '{dejo,nombre_corto}' = 'Nombre C', r::text;
  assert app.fn_editar_clave_material(k, 'Nombre C', null, false, 0, fabrica || '{"nombre_corto": "Nombre B"}', pg_temp.k('undo')) = r,
    'repetirlo por mala señal contesta lo mismo, también para deshacer';
  assert not app.fn_editar_clave_material(k, 'Nombre C', null, false, 0, fabrica || '{"nombre_corto": "Nombre B"}') ? 'antes',
    'ya estaba igual: no hay qué deshacer';
  perform app.fn_editar_clave_material(k, r #>> '{antes,nombre_corto}', null, false, 0, (r -> 'dejo') || '{"deshacer": true}');
  assert (select x.nombre_corto from app.clave_material(k) x) = 'Nombre B', 'regresa a B, no al de fábrica';
  -- Si Beto lo cambia después, el «Deshacer» de Ana choca y no pisa.
  r := app.fn_editar_clave_material(k, 'Nombre D', null, false, 0, fabrica || '{"nombre_corto": "Nombre B"}');
  perform pg_temp.soy('beto');
  perform app.fn_editar_clave_material(k, 'Nombre E', null, false, 0, fabrica || '{"nombre_corto": "Nombre D"}');
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format('select app.fn_editar_clave_material(%L, %L, null, false, 0, %L)', k, r #>> '{antes,nombre_corto}', r -> 'dejo'));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Jefe', f::text;
  assert (select x.nombre_corto from app.clave_material(k) x) = 'Nombre E';

  -- Un nombre quitado de en medio, o el último, regresa a su lugar; lo que Beto agregó después se queda.
  perform app.fn_editar_clave_material(k, 'Nombre E', array['uno', 'dos', 'tres'], false, 0, fabrica || '{"nombre_corto": "Nombre E"}');
  foreach otros slice 1 in array array[['uno', 'tres'], ['uno', 'dos']] loop
    perform pg_temp.soy('ana');
    r := app.fn_editar_clave_material(k, 'Nombre E', otros, false, 0,
      '{"nombre_corto": "Nombre E", "otros_nombres": ["uno", "dos", "tres"], "oculta": false}');
    assert r #> '{antes,otros_nombres}' = '["uno", "dos", "tres"]' and r #> '{dejo,otros_nombres}' = to_jsonb(otros), r::text;
    perform pg_temp.soy('beto');
    perform app.fn_editar_clave_material(k, 'Nombre E', otros || 'de Beto'::text, false, 0, r -> 'dejo');
    perform pg_temp.soy('ana');
    perform app.fn_editar_clave_material(k, 'Nombre E', array['uno', 'dos', 'tres'], false, 0, (r -> 'dejo') || '{"deshacer": true}');
    assert (select x.otros_nombres from app.clave_material(k) x) = array['uno', 'dos', 'tres', 'de Beto'],
      (select x.otros_nombres::text from app.clave_material(k) x);
    perform app.fn_editar_clave_material(k, 'Nombre E', array['uno', 'dos', 'tres'], false, 0,
      '{"nombre_corto": "Nombre E", "otros_nombres": ["uno", "dos", "tres", "de Beto"], "oculta": false}');
  end loop;
  assert pg_temp.falla(format('select app.fn_editar_clave_material(%L, null, ''{uno,UNO}'', false, 0, %L)', k, fabrica)) ->> 'codigo' = '22023';

  -- Equivalencia: lo que reemplazó, también si nadie lo había dicho.
  r := app.fn_marcar_equivalencia(k, o, 'misma', '{"veredicto": null}');
  assert r = '{"antes": null}', r::text;
  assert app.fn_marcar_equivalencia(o, k, 'misma', '{"veredicto": "misma"}') = '{}', 'ya estaba igual';
  perform app.fn_marcar_equivalencia(k, o, null, '{"veredicto": "misma"}');
  assert (select x.equivalentes = '[]' and x.distintas = '{}' from app.clave_material(k) x), 'nadie lo ha dicho otra vez';
  perform pg_temp.soy('beto');
  perform app.fn_marcar_equivalencia(k, o, 'distinta', '{"veredicto": null}');
  perform pg_temp.soy('ana');
  assert app.fn_marcar_equivalencia(k, o, 'misma', '{"veredicto": "distinta"}') = '{"antes": "distinta"}';
  perform pg_temp.soy('beto');
  perform app.fn_marcar_equivalencia(k, o, 'distinta', '{"veredicto": "misma"}');
  perform pg_temp.soy('ana');
  assert app.fn_marcar_equivalencia(k, o, 'distinta', '{"veredicto": "misma"}') = '{}', 'deshacer lo que ya está así no escribe';
  assert pg_temp.falla(format('select app.fn_marcar_equivalencia(%L, %L, null)', k, o)) ->> 'codigo' = '22023', 'vacío solo al deshacer';
  -- El vecino no ve nada de esto, ni en lo que reemplaza.
  perform pg_temp.soy('carla');
  r := app.fn_editar_clave_material(k, 'De Carla', null, false, 0, fabrica);
  assert r -> 'antes' = fabrica, r::text;
  assert app.fn_marcar_equivalencia(k, o, 'misma', '{"veredicto": null}') = '{"antes": null}';
end $$;

-- 6. El vecino: lo suyo es aparte, y con los ids de A ni cambia nada ni se entera de quién.
do $$
declare
  a ids; f jsonb; q text; r record;
begin
  select * into a from ids;
  perform pg_temp.soy('carla');
  foreach q in array array[
    format($q$select app.fn_guardar_sistema_material(%L, 'X ajeno', 'mano', null, %L, '{}', 1, '{"nombre": "Y"}')$q$, a.sistema, pg_temp.piezas('060.725.1642')),
    format($q$select app.fn_guardar_juego_material(%L, 'X ajeno', '{060.899.0305}', 1, '{"nombre": "Y", "claves": []}')$q$, a.juego),
    format('select app.fn_activar_sistema_material(%L, false, 1)', a.sistema),
    format('select app.fn_activar_juego_material(%L, false, 1)', a.juego)] loop
    f := pg_temp.falla(q);
    assert f ->> 'codigo' = '42501' and f -> 'detalle' = 'null', q || f::text;
  end loop;
  select * into r from app.clave_material('060.211.1718');
  assert r.version = 0 and not r.otros_propios and r.distintas = '{}' and r.equivalentes = '[]', 'su catálogo sigue de fábrica';
  assert pg_temp.falla($q$select app.fn_marcar_equivalencia('060.211.1718', '060.899.0370', 'distinta', '{"veredicto": null}')$q$) is null,
    'lo que dijo A no le estorba';
  perform pg_temp.soy('ana');
  assert (select x.equivalentes #>> '{0,clave}' from app.clave_material('060.211.1718') x) = '060.899.0370', 'ni ella a A';
end $$;

rollback;
