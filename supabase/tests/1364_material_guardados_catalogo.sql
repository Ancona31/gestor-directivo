-- 1364 · Sistemas, juegos y claves, dato por dato, con dos hospitales. Lo de dos personas a la vez está en
-- guardados_material.sh; aquí: cómo se mezclan los renglones y su orden, firmas, claves contra repetidos y el vecino.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1364-' || n)::uuid $$;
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
    from app.mezclar_renglones_material(pg_temp.rs(v), pg_temp.rs(a), pg_temp.rs(n)) m $$;
create function pg_temp.piezas(t text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('tipo', 'pieza', 'clave', split_part(x, '@', 1), 'medida', nullif(replace(split_part(x, '@', 2), '_', ' '), ''),
                                      'opcional', false, 'nota', null) order by n)
    from unnest(string_to_array(t, ' ')) with ordinality u (x, n) $$;
create function pg_temp.medidas(v text, a text, n text) returns text language sql as $$
  select string_agg((e ->> 'clave') || coalesce('@' || replace(e ->> 'medida', ' ', '_'), ''), ' ' order by i)
         || case when m.choques = '[]' then '' else ' · choca ' || (m.choques #>> '{0,dato}') end
    from app.mezclar_renglones_material(pg_temp.piezas(v), pg_temp.piezas(a), pg_temp.piezas(n)) m,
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
  visto jsonb := jsonb_build_object('nombre', 'Prueba 1364', 'region', 'mano', 'para', null, 'cie9', '["79.3"]'::jsonb,
                                    'renglones', pg_temp.piezas('060.725.1642'));
begin
  perform pg_temp.soy('ana');
  g := app.fn_guardar_juego_material(null, 'Juego 1364', array['060.899.0305'], 0, null, pg_temp.k('juego'));
  assert app.fn_guardar_juego_material(null, 'Juego 1364', array['060.899.0305'], 0, null, pg_temp.k('juego')) = g, 'repetir «Crear»';
  s := app.fn_guardar_sistema_material(null, 'Prueba 1364', 'mano', null, pg_temp.piezas('060.725.1642'), '{79.3}', 0);
  insert into ids values ('a', s, g);
  v := (select version from public.sistemas_material where id = s);
  perform app.fn_guardar_sistema_material(s, 'Prueba 1364', 'mano', null, pg_temp.piezas('060.725.1642'), '{79.3}', 0, visto);
  assert (select version from public.sistemas_material where id = s) = v, 'sin tocar nada no se escribe';
  perform pg_temp.soy('beto');
  perform app.fn_guardar_sistema_material(s, 'Prueba 1364', 'pie', null, pg_temp.piezas('060.725.1642'), '{79.3,80}', 0, visto);
  perform pg_temp.soy('ana');
  perform app.fn_guardar_sistema_material(s, 'Prueba de Ana', 'mano', null, pg_temp.piezas('060.725.1642'), '{81}', 0, visto);
  assert (select (x.nombre, x.region, x.cie9_prefijos) = ('Prueba de Ana', 'pie', '{80,81}'::text[])
            from public.sistemas_material x where x.id = s), 'nombre de una, región de otro, y los prefijos de los dos';
  f := pg_temp.falla(format($q$select app.fn_guardar_sistema_material(%L, 'Prueba 1364', 'cadera', null, %L, '{79.3}', 0, %L)$q$,
                            s, pg_temp.piezas('060.725.1642'), visto));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,dato}' = 'region' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Jefe', f::text;
  f := pg_temp.falla(format($q$select app.fn_guardar_sistema_material(%L, 'Prueba 1364', 'mano', null, %L, '{79.3}', 0, %L)$q$,
                            s, pg_temp.piezas('060.725.1642'), visto - 'renglones'));
  assert f ->> 'pista' = 'falta_visto', f::text;
  f := pg_temp.falla(format($q$select app.fn_guardar_sistema_material(%L, 'Prueba 1364', 'mano', null, %L, '{79.3}', 0, %L)$q$,
                            s, pg_temp.piezas('060.725.1642 060.725.1642'), visto));
  assert f ->> 'codigo' = '22023', 'la misma pieza dos veces: ' || f::text;
end $$;

-- 4. Juego: si entre los dos lo dejan vacío, no se guarda.
do $$
declare
  a ids;
  f jsonb;
  q constant text := $q$select app.fn_guardar_juego_material(%L, 'Juego 1364', %L, 0, %L)$q$;
begin
  select * into a from ids;
  perform pg_temp.soy('ana');
  perform app.fn_guardar_juego_material(a.juego, 'Juego 1364', array['060.899.0305', '060.899.0370'], 0,
                                        '{"nombre": "Juego 1364", "claves": ["060.899.0305"]}');
  execute format(q, a.juego, '{060.899.0305}', '{"nombre": "Juego 1364", "claves": ["060.899.0305", "060.899.0370"]}');
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format(q, a.juego, '{060.899.0370}', '{"nombre": "Juego 1364", "claves": ["060.899.0305", "060.899.0370"]}'));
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
  perform app.fn_editar_clave_material(n.clave, null, n.otros_nombres || 'Ángulo 1364'::text, false, 0, fabrica);
  perform pg_temp.soy('ana');
  perform app.fn_editar_clave_material(n.clave, null, n.otros_nombres || array['angulo 1364', 'De Ana'], false, 0, fabrica);
  select * into f from app.clave_material(n.clave);
  assert f.otros_nombres = n.otros_nombres || array['Ángulo 1364', 'De Ana'], f.otros_nombres::text;
  -- Ana deshace: lo visto es lo que dejó; lo nuevo, lo de antes.
  perform app.fn_editar_clave_material(n.clave, null, null, false, 0, jsonb_build_object(
    'nombre_corto', null, 'otros_nombres', to_jsonb(n.otros_nombres || array['De Ana']), 'oculta', false));
  select * into f from app.clave_material(n.clave);
  assert f.otros_nombres = n.otros_nombres || array['Ángulo 1364'], f.otros_nombres::text;
  -- Volver al de fábrica escribiéndolo, y deshacerlo: no es un choque.
  perform app.fn_editar_clave_material(n.clave, 'Nombre 1364', null, false, 0, fabrica);
  perform app.fn_editar_clave_material(n.clave, n.nombre_corto, null, false, 0, fabrica || '{"nombre_corto": "Nombre 1364"}');
  perform app.fn_editar_clave_material(n.clave, 'Nombre 1364', null, false, 0, fabrica || jsonb_build_object('nombre_corto', n.nombre_corto));
  assert (select x.nombre_corto from app.clave_material(n.clave) x) = 'Nombre 1364';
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

-- 6. Se perdió la respuesta y se repite: sin cambios de nadie contesta lo mismo y no escribe; si Beto lo cambió (aunque sea
-- para regresarlo a como Ana lo vio), choca con su nombre y no dice «ok». La vecina, con la misma clave y lo suyo, guarda.
-- Con el interruptor apagado, igual, pero el rechazo es el de la versión y no dice quién. $C = la clave.
create function pg_temp.repetir(caso text, q text, cambia text, mira text, q_vecina text, mira_vecina text) returns void
language plpgsql as $$
declare
  c constant text := quote_literal(pg_temp.k('repetir ' || caso));
  uno text; dos text; apagado text; antes text; ahora text; f jsonb;
begin
  perform pg_temp.soy('ana');
  execute replace(q, '$C', c) into uno;
  execute mira into antes;
  execute replace(q, '$C', c) into dos;
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', false);
  execute replace(q, '$C', c) into apagado;
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', true);
  execute mira into ahora;
  assert uno is not distinct from dos and uno is not distinct from apagado and antes = ahora,
    caso || ': repetir sin cambios de nadie contesta lo mismo y no escribe';
  perform pg_temp.soy('carla');
  execute mira_vecina into antes;
  execute replace(q_vecina, '$C', c);
  execute mira_vecina into ahora;
  assert antes is distinct from ahora, caso || ': la clave de A no estorba a la vecina';
  perform pg_temp.soy('beto');
  execute cambia;
  execute mira into antes;
  perform pg_temp.soy('ana');
  f := pg_temp.falla(replace(q, '$C', c));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Jefe',
    caso || ': Beto lo cambió y repetir dice que se guardó: ' || coalesce(f::text, 'ok');
  execute mira into ahora;
  assert antes = ahora, caso || ': repetir pisa lo de Beto';
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', false);
  f := pg_temp.falla(replace(q, '$C', c));
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', true);
  execute mira into ahora;
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'conflicto_version' and f -> 'detalle' = 'null' and antes = ahora,
    caso || ': apagado, Beto lo cambió y repetir dice que se guardó: ' || coalesce(f::text, 'ok');
end $$;
do $$
declare
  a ids; b ids; s jsonb;
  kk constant text := '060.899.0818';
  oo constant text := '060.899.0370';
  todo_sistema constant text := 'select concat_ws(''|'', (select x::text from public.sistemas_material x where x.id = %1$L), (select string_agg(x::text, '','' order by x.id) from public.sistema_renglones x where x.sistema_id = %1$L))';
  todo_juego constant text := 'select concat_ws(''|'', (select x::text from public.juegos_material x where x.id = %1$L), (select string_agg(x::text, '','' order by x.id) from public.juego_claves x where x.juego_id = %1$L))';
  clave_de constant text := 'select concat(x::text) from public.claves_material x where x.clave = %L and x.servicio_id = %L union all select ''nada'' limit 1';
  par_de constant text := 'select concat(x::text) from public.claves_equivalentes x where x.clave_a = %L and x.servicio_id = %L union all select ''nada'' limit 1';
  q constant text := 'select app.fn_guardar_sistema_material(%L, ''Repite'', %L, null, %L, %L, 0, %L, $C)';
  g constant text := 'select app.fn_guardar_juego_material(%L, ''Repite'', %L, 0, %L, $C)';
  f constant text := 'select app.fn_editar_clave_material(%L, %L, %L, false, 0, %L, $C)';
  e constant text := 'select app.fn_marcar_equivalencia(%L, %L, %L, %L, $C)';
  fabrica constant jsonb := '{"nombre_corto": null, "otros_nombres": null, "oculta": false}';
  x record;
begin
  if (select count(*) from public.claves_material_nacional n where n.clave in (kk, oo)) <> 2 then
    raise exception 'la prueba usa claves que ya no están en el catálogo';
  end if;
  perform pg_temp.soy('ana');
  a.sistema := app.fn_guardar_sistema_material(null, 'Repite', 'mano', null, pg_temp.piezas('060.725.1642 060.899.0305'), '{79.3}', 0);
  a.juego := app.fn_guardar_juego_material(null, 'Repite', '{060.899.0305,060.899.0370}', 0);
  perform pg_temp.soy('carla');
  b.sistema := app.fn_guardar_sistema_material(null, 'Repite', 'mano', null, pg_temp.piezas('060.725.1642 060.899.0305'), '{79.3}', 0);
  b.juego := app.fn_guardar_juego_material(null, 'Repite', '{060.899.0305,060.899.0370}', 0);
  s := jsonb_build_object('nombre', 'Repite', 'region', 'mano', 'para', null, 'cie9', '["79.3"]'::jsonb,
                          'renglones', pg_temp.piezas('060.725.1642 060.899.0305'));
  -- Cada renglón: lo que Ana manda (piezas, región, CIE-9) y cómo Beto lo regresa a lo que ella vio.
  for x in select * from (values
    ('pieza agregada', 'mano', '060.725.1642 060.899.0305 060.899.0370', '{79.3}'),
    ('pieza quitada', 'mano', '060.725.1642', '{79.3}'),
    ('medida', 'mano', '060.725.1642 060.899.0305@2.5_mm', '{79.3}'),
    ('orden', 'mano', '060.899.0305 060.725.1642', '{79.3}'),
    ('region', 'pie', '060.725.1642 060.899.0305', '{79.3}'),
    ('cie9', 'mano', '060.725.1642 060.899.0305', '{80}')) t (caso, region, piezas, cie9) loop
    perform pg_temp.repetir('sistema, ' || x.caso,
      format(q, a.sistema, x.region, pg_temp.piezas(x.piezas), x.cie9, s),
      replace(format(q, a.sistema, 'mano', pg_temp.piezas('060.725.1642 060.899.0305'), '{79.3}', s || jsonb_build_object(
        'region', x.region, 'cie9', to_jsonb(x.cie9::text[]), 'renglones', pg_temp.piezas(x.piezas))), '$C', 'null'),
      format(todo_sistema, a.sistema),
      format(q, b.sistema, x.region, pg_temp.piezas(x.piezas), x.cie9, s), format(todo_sistema, b.sistema));
    -- La vecina también regresa a lo de antes, para el caso siguiente.
    perform pg_temp.soy('carla');
    execute replace(format(q, b.sistema, 'mano', pg_temp.piezas('060.725.1642 060.899.0305'), '{79.3}', s || jsonb_build_object(
      'region', x.region, 'cie9', to_jsonb(x.cie9::text[]), 'renglones', pg_temp.piezas(x.piezas))), '$C', 'null');
  end loop;

  s := '{"nombre": "Repite", "claves": ["060.899.0305", "060.899.0370"]}';
  for x in select * from (values
    ('pieza agregada', '{060.899.0305,060.899.0370,060.725.1642}'), ('pieza quitada', '{060.899.0305}'),
    ('orden', '{060.899.0370,060.899.0305}')) t (caso, claves) loop
    perform pg_temp.repetir('juego, ' || x.caso, format(g, a.juego, x.claves, s),
      replace(format(g, a.juego, '{060.899.0305,060.899.0370}', s || jsonb_build_object('claves', to_jsonb(x.claves::text[]))), '$C', 'null'),
      format(todo_juego, a.juego), format(g, b.juego, x.claves, s), format(todo_juego, b.juego));
    perform pg_temp.soy('carla');
    execute replace(format(g, b.juego, '{060.899.0305,060.899.0370}', s || jsonb_build_object('claves', to_jsonb(x.claves::text[]))), '$C', 'null');
  end loop;

  perform pg_temp.repetir('nombre corto', format(f, kk, 'De Ana', null, fabrica),
    replace(format(f, kk, null, null, fabrica || '{"nombre_corto": "De Ana"}'), '$C', 'null'), format(clave_de, kk, pg_temp.k('sa')),
    format(f, kk, 'Repite Carla', null, fabrica), format(clave_de, kk, pg_temp.k('sb')));
  perform pg_temp.repetir('otro nombre', format(f, kk, null, '{uno,Ángulo}', fabrica || '{"otros_nombres": ["uno"]}'),
    replace(format(f, kk, null, '{uno}', fabrica || '{"otros_nombres": ["uno", "Ángulo"]}'), '$C', 'null'), format(clave_de, kk, pg_temp.k('sa')),
    format(f, kk, null, '{uno,Ángulo}', fabrica || '{"nombre_corto": "Repite Carla", "otros_nombres": ["uno"]}'), format(clave_de, kk, pg_temp.k('sb')));
  perform pg_temp.repetir('equivalencia', format(e, kk, oo, 'misma', '{"veredicto": null}'),
    replace(format(e, kk, oo, null, '{"veredicto": "misma"}'), '$C', 'null'), format(par_de, least(kk, oo), pg_temp.k('sa')),
    format(e, kk, oo, 'misma', '{"veredicto": null}'), format(par_de, least(kk, oo), pg_temp.k('sb')));

  -- Lo que Beto agrega sin tocar lo de Ana no estorba, aunque su nombre solo cambie en un acento.
  perform pg_temp.soy('beto');
  perform app.fn_editar_clave_material(kk, null, array['uno', 'Clavó'], false, 0, fabrica || '{"otros_nombres": ["uno"]}');
  perform pg_temp.soy('ana');
  execute replace(format(f, kk, null, '{uno,clavo}', fabrica || '{"otros_nombres": ["uno"]}'), '$C', quote_literal(pg_temp.k('acento')));
  execute replace(format(f, kk, null, '{uno,clavo}', fabrica || '{"otros_nombres": ["uno"]}'), '$C', quote_literal(pg_temp.k('acento')));
end $$;

-- 6b. Lo mismo con lo de dos valores (activar o no, quitar o reponer una clave) y con quitar un grupo: repetir deshacía lo
-- que Beto hizo en medio. También al crear.
do $$
declare
  a record; b record;
  u text;
  fila constant text := 'select concat_ws(''|'', (select x::text from public.%1$I x where x.id = %2$L))';
  de_contrato constant text := 'select concat_ws(''|'', (select x::text from public.contratos_material x where x.id = %1$L), (select string_agg(x::text, '','' order by x.id) from public.contrato_grupos x where x.contrato_id = %1$L), (select string_agg(x::text, '','' order by x.id) from public.contrato_claves x where x.contrato_id = %1$L))';
  activar constant text := 'select app.fn_activar_%s(%L, %L, 0, %L, $C)';
  quitar constant text := 'select app.fn_%s_clave_contrato(%L, 0, %L, $C)';
  grupo constant text := 'select app.fn_quitar_grupo_contrato(%L, 0, %L, $C)';
  x record; y record;
  f jsonb; v_id uuid;
begin
  create temp table contratos (de text primary key, sistema_material uuid, juego_material uuid, empresa_proveedora uuid,
    contrato_material uuid, grupo uuid, fila uuid) on commit drop;
  foreach u in array array['a', 'b'] loop
    perform pg_temp.soy(case u when 'a' then 'ana' else 'carla' end);
    insert into public.empresas_proveedoras (id, unidad_id, servicio_id, nombre, creado_por, actualizado_por)
    select pg_temp.k('empresa ' || u || n), pg_temp.k('u' || u), pg_temp.k('s' || u), 'Empresa ' || n, p, p
      from (values (1), (2)) e (n), pg_temp.k(case u when 'a' then 'p-ana' else 'p-carla' end) p;
    insert into public.contratos_material (id, unidad_id, servicio_id, empresa_id, numero, anio, vigente_desde, vigente_hasta,
                                           creado_por, actualizado_por)
    select pg_temp.k('contrato ' || u), pg_temp.k('u' || u), pg_temp.k('s' || u), pg_temp.k('empresa ' || u || 1), 'LP-1',
           extract(year from h)::int, h - 30, h + 30, p, p
      from app.hoy_del_servicio(pg_temp.k('s' || u)) h, pg_temp.k(case u when 'a' then 'p-ana' else 'p-carla' end) p;
    perform app.fn_agregar_grupos_contrato(pg_temp.k('contrato ' || u),
      '[{"nombre": "Grupo 1", "claves": ["060.899.0305", "060.899.0370"], "pasar": false}]', 1);
    insert into contratos
    select u, app.fn_guardar_sistema_material(null, 'Dos valores', 'mano', null, pg_temp.piezas('060.725.1642'), '{}', 0),
           app.fn_guardar_juego_material(null, 'Dos valores', '{060.899.0305}', 0), pg_temp.k('empresa ' || u || 2),
           pg_temp.k('contrato ' || u), k.grupo_id, k.id
      from public.contrato_claves k where k.contrato_id = pg_temp.k('contrato ' || u) and k.clave = '060.899.0370';
  end loop;
  select * into a from contratos where de = 'a';
  select * into b from contratos where de = 'b';
  for x in select * from (values ('sistema_material', 'sistemas_material'), ('juego_material', 'juegos_material'),
                                 ('empresa_proveedora', 'empresas_proveedoras'), ('contrato_material', 'contratos_material')) t (que, tabla),
                         (values (false), (true)) z (nuevo) order by que, nuevo loop
    if x.nuevo then
      perform pg_temp.soy('beto');
      execute replace(format(activar, x.que, to_jsonb(a) ->> x.que, false, null), '$C', 'null');
    end if;
    perform pg_temp.repetir(format('activar %s %s', x.que, x.nuevo),
      format(activar, x.que, to_jsonb(a) ->> x.que, x.nuevo, jsonb_build_object('activo', not x.nuevo)),
      replace(format(activar, x.que, to_jsonb(a) ->> x.que, not x.nuevo, jsonb_build_object('activo', x.nuevo)), '$C', 'null'),
      format(fila, x.tabla, to_jsonb(a) ->> x.que),
      format(activar, x.que, to_jsonb(b) ->> x.que, x.nuevo, jsonb_build_object('activo', not x.nuevo)),
      format(fila, x.tabla, to_jsonb(b) ->> x.que));
    perform pg_temp.soy('ana');
    execute replace(format(activar, x.que, to_jsonb(a) ->> x.que, true, null), '$C', 'null');
  end loop;
  for y in select * from (values ('quitar', true), ('reponer', false)) t (que, estaba) loop
    if y.que = 'reponer' then
      perform pg_temp.soy('beto');
      execute replace(format(quitar, 'quitar', a.fila, null), '$C', 'null');
    end if;
    perform pg_temp.repetir(y.que || ' clave', format(quitar, y.que, a.fila, jsonb_build_object('en_contrato', y.estaba)),
      replace(format(quitar, case y.que when 'quitar' then 'reponer' else 'quitar' end, a.fila, null), '$C', 'null'),
      format(de_contrato, a.contrato_material),
      format(quitar, y.que, b.fila, jsonb_build_object('en_contrato', y.estaba)), format(de_contrato, b.contrato_material));
  end loop;
  perform pg_temp.soy('ana');
  execute replace(format(quitar, 'reponer', a.fila, null), '$C', 'null');
  perform pg_temp.repetir('quitar grupo', format(grupo, a.grupo, '{"claves": ["060.899.0305", "060.899.0370"]}'),
    format($q$select app.fn_agregar_grupos_contrato(%L, '[{"nombre": "Grupo 1", "claves": ["060.899.0305"], "pasar": false}]', 0)$q$,
           a.contrato_material),
    format(de_contrato, a.contrato_material),
    format(grupo, b.grupo, '{"claves": ["060.899.0305", "060.899.0370"]}'), format(de_contrato, b.contrato_material));

  -- «Poner lo mío» después de ver el choque sí quita. Sin clave ni lo visto, la llamada de antes sigue sirviendo.
  perform pg_temp.soy('ana');
  perform app.fn_quitar_grupo_contrato(a.grupo, 0, '{"claves": ["060.899.0305"]}', pg_temp.k('lo mío'));
  assert not (select activo from public.contrato_grupos where id = a.grupo);
  perform app.fn_activar_sistema_material(a.sistema_material, false, 0);
  assert not (select activo from public.sistemas_material where id = a.sistema_material);
  assert (select count(*) = 7 and bool_and(pronargdefaults = 2) from pg_proc p where p.pronamespace = 'app'::regnamespace
     and p.proname in ('fn_activar_sistema_material', 'fn_activar_juego_material', 'fn_activar_empresa_proveedora',
                       'fn_activar_contrato_material', 'fn_quitar_clave_contrato', 'fn_reponer_clave_contrato', 'fn_quitar_grupo_contrato')),
     'una sola firma de cada una';

  -- Crear y repetir después de que Beto lo cambió: no hay nada visto, y tampoco se dice que quedó guardado.
  v_id := app.fn_guardar_juego_material(null, 'Nuevo de Ana', '{060.899.0305}', 0, null, pg_temp.k('nuevo'));
  perform pg_temp.soy('beto');
  perform app.fn_activar_juego_material(v_id, false, 0);
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format($q$select app.fn_guardar_juego_material(null, 'Nuevo de Ana', '{060.899.0305}', 0, null, %L)$q$, pg_temp.k('nuevo')));
  assert f ->> 'pista' = 'conflicto_version', coalesce(f::text, 'ok');

  -- El vecino, con los ids de A.
  perform pg_temp.soy('carla');
  foreach u in array array[
    format(activar, 'empresa_proveedora', a.empresa_proveedora, false, '{"activo": true}'),
    format(activar, 'contrato_material', a.contrato_material, false, '{"activo": true}'),
    format(quitar, 'quitar', a.fila, '{"en_contrato": true}'), format(quitar, 'reponer', a.fila, '{"en_contrato": false}'),
    format(grupo, a.grupo, '{"claves": []}')] loop
    f := pg_temp.falla(replace(u, '$C', quote_literal(gen_random_uuid())));
    assert f ->> 'codigo' = '42501' and f -> 'detalle' = 'null', u || f::text;
  end loop;
end $$;

-- 7. El vecino: lo suyo es aparte, y con los ids de A ni cambia nada ni se entera de quién.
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
