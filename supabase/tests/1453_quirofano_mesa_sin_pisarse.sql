-- 1453 · Apartar, mover, regresar a la cola, tiempo, subir y adelantar en la mesa sin pisarse, con dos hospitales y dos
-- servicios (lib/quirofano_mover.sql): Ana y Beto (Ortopedia) y Dora moderan; Dani es jefe de Cirugía General, sin moderar.
-- Se compara el lugar, no la versión; lo de hoy se dice antes; quien modera sin ser jefe se compara igual; apagado, como antes.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
\ir lib/quirofano_dora.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(pg_temp.dia('u' || h))) y (l);
-- De Ortopedia (o1…), de Cirugía General (g1…), de Urología, que no usa Argus (u1), y de la vecina (v1).
insert into t select 'o' || n, pg_temp.externa('a', n, '47.09', 'De prueba') from generate_series(1, 4) n;
insert into t values ('v1', pg_temp.externa('b', 1, '47.09', 'De prueba'));
do $$
declare v_pa uuid; v_cx uuid; u uuid := pg_temp.k('ua'); s uuid := pg_temp.k('sc');
begin
  for n in 1..3 loop
    insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
      values (u, s, '980147300' || n, '1M1990OR', 'Paciente Reservado') returning id into v_pa;
    insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                                 diagnostico_cie10, diagnostico_texto)
      values (u, s, v_pa, 'externa', '47.09', 'De prueba', 'S72.0', 'Fractura ficticia') returning id into v_cx;
    insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por,
        declarado_en, enviada_el, clave_idempotencia)
      values (u, s, v_cx, 40, current_date - 3, current_date - 3, current_date - 3, pg_temp.k('p-dani'), now(), current_date - 2, gen_random_uuid());
    insert into t values ('g' || n, v_cx);
  end loop;
end $$;
create function pg_temp.pon(c text, d integer, turno text, e integer, visto text, clave text default null, h text default 'a', sala text default 'sala-') returns text
language sql stable as $$
  select format('select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, %L, %s::smallint, false, 60, false, %L, %L)',
    pg_temp.t(c), pg_temp.t(sala || h), pg_temp.dia('u' || h) + d, turno, e, pg_temp.k(clave), visto) $$;
create function pg_temp.mueve(p uuid, d integer, turno text, e integer, visto jsonb, clave text default null, ver integer default null,
                              h text default 'a') returns text
language sql stable as $$
  select format('select app.fn_mesa_mover(%L, %L, %L, %L, %L, %s::smallint, false, false, %L, %L)',
    p, ver, pg_temp.t('sala-' || h), pg_temp.dia('u' || h) + d, turno, e, visto, pg_temp.k(clave)) $$;
create function pg_temp.quita(p uuid, visto jsonb, clave text default null) returns text language sql stable as $$
  select format('select app.fn_mesa_liberar(%L, null, %L, %L)', p, visto, pg_temp.k(clave)) $$;
create function pg_temp.tiempo(p uuid, m integer, visto integer, clave text default null) returns text language sql stable as $$
  select format('select app.fn_mesa_duracion(%L, null, %s, false, %L, %L)', p, m, jsonb_build_object('tiempo', visto), pg_temp.k(clave)) $$;
create function pg_temp.id(r jsonb) returns uuid language sql immutable as $$ select (r ->> 'programacion_id')::uuid $$;
create function pg_temp.lote(visto jsonb, variadic c text[]) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('ref_tipo', 'cirugia', 'ref_id', pg_temp.t(split_part(x, '@', 1)), 'sala_id', pg_temp.t('sala-a'),
      'fecha', pg_temp.dia('ua') + split_part(x, '@', 2)::integer, 'turno', 'matutino', 'espacio', split_part(x, '@', 3)::integer,
      'duracion_min', 60, 'visto', visto) order by n) from unnest(c) with ordinality z (x, n) $$;
create function pg_temp.dato(c text, d text) returns text language sql security definer as $$
  select coalesce(p.nombre_completo, '-') from public.mesa_cirugia_datos m
    left join public.personal p on p.id = case d when 'subida' then m.subida_por else m.adelantada_por end where m.ref_id = pg_temp.t(c) $$;
create function pg_temp.adelantos() returns integer language sql security definer as
  $$ select count(*)::integer from public.mesa_registro where unidad_id = pg_temp.k('ua') and tipo = 'adelantado' $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  cola constant text := '{"lugar": null}';
  r jsonb; r1 jsonb; f jsonb; a uuid; b uuid; v0 jsonb; n integer;
begin
  -- Subir: ya estaba así, no se vuelve a escribir; repetirlo después de que alguien la bajó no la sube y lo dice.
  perform pg_temp.soy('dani');
  r := app.fn_mesa_subir('cirugia', pg_temp.t('g1'), true, '{"subida": false}', pg_temp.k('su1'));
  assert (r ->> 'cambio')::boolean and (r ->> 'subida')::boolean, r::text;
  r := app.fn_mesa_subir('cirugia', pg_temp.t('g1'), true, '{"subida": false}');
  assert not (r ->> 'cambio')::boolean and pg_temp.dato('g1', 'subida') = 'Dani', r::text;
  perform app.fn_mesa_subir('cirugia', pg_temp.t('g1'), false, '{"subida": true}');
  assert pg_temp.choca(format('select app.fn_mesa_subir(''cirugia'', %L, true, ''{"subida": false}'', %L)', pg_temp.t('g1'), pg_temp.k('su1'))) = 'subida false|Dani'
     and pg_temp.dato('g1', 'subida') = '-', 'repetido no la sube otra vez';
  assert pg_temp.falla(format('select app.fn_mesa_subir(''cirugia'', %L, true, ''{"x": 1}'')', pg_temp.t('g1'))) ->> 'pista' = 'visto';
  perform app.fn_mesa_subir('cirugia', pg_temp.t('g' || x), true, '{"subida": false}') from generate_series(1, 3) x;

  -- Apartar: Dani; repetido contesta lo mismo; la misma clave con otro lugar, no.
  execute pg_temp.pon('g1', 0, 'matutino', 1, cola, 'c1') into r;
  a := pg_temp.id(r);
  r1 := r;
  assert (r ->> 'cambio')::boolean and r -> 'antes' = '{"lugar": null}' and pg_temp.lugar(r #> '{quedo,lugar}') = '+0 matutino 1', r::text;
  execute pg_temp.pon('g1', 0, 'matutino', 1, cola, 'c1') into r;
  assert pg_temp.id(r) = a and (r ->> 'repetido')::boolean and (r ->> 'cambio')::boolean and pg_temp.vivas(pg_temp.t('g1')) = 1, r::text;
  assert pg_temp.choca(pg_temp.pon('g1', 0, 'vespertino', 1, cola, 'c1')) = '22023|clave_usada';
  -- Ana modera: la tenía en la cola del servicio. Se le dice dónde está y quién; en el mismo lugar, ya estaba.
  perform pg_temp.soy('ana');
  assert pg_temp.choca(pg_temp.pon('g1', 1, 'matutino', 1, cola)) = '+0 matutino 1|Dani';
  execute pg_temp.pon('g1', 0, 'matutino', 1, cola) into r;
  assert not (r ->> 'cambio')::boolean and pg_temp.id(r) = a, r::text;
  -- «Poner el mío»: la mueve.
  f := pg_temp.falla(pg_temp.pon('g1', 1, 'matutino', 1, cola)) #> '{detalle,datos,0,ahora}';
  execute pg_temp.pon('g1', 1, 'matutino', 1, jsonb_build_object('lugar', f)::text, 'c2') into r;
  assert pg_temp.esta(a) = '+1 matutino 1' and pg_temp.lugar(r #> '{antes,lugar}') = '+0 matutino 1' and pg_temp.vivas(pg_temp.t('g1')) = 1, r::text;
  assert r -> 'avisos' = '[]', 'mandó el mismo tiempo: ' || r;
  -- En ese mismo lugar o en otro, con otro tiempo: se queda el que tenía, y se dice.
  execute replace(pg_temp.pon('g1', 1, 'matutino', 1, cola), 'false, 60', 'false, 90') into r;
  assert r #>> '{avisos,0,clave}' = 'se_queda' and not (r ->> 'cambio')::boolean and pg_temp.min(a) = 60, r::text;
  execute replace(pg_temp.pon('g1', 1, 'vespertino', 1, jsonb_build_object('lugar', pg_temp.v(a) -> 'lugar')::text), 'false, 60', 'false, 90') into r;
  assert r #>> '{avisos,0,texto}' = 'Se queda el tiempo de sala que ya tenía.' and pg_temp.min(a) = 60, r::text;
  execute pg_temp.mueve(a, 1, 'matutino', 1, pg_temp.v(a)) into r;
  -- Dani deshace haberla apartado: no la quita; de Ana solo se dice el nombre, y nada del paciente.
  perform pg_temp.soy('dani');
  assert pg_temp.choca(pg_temp.pon('g1', 0, 'matutino', 1, cola, 'c1')) = '+1 matutino 1|Ana' and pg_temp.esta(a) = '+1 matutino 1', 'ni al repetir';
  assert pg_temp.choca(pg_temp.quita(a, (r1 -> 'quedo') - 'tiempo')) = '+1 matutino 1|Ana';
  f := pg_temp.falla(pg_temp.quita(a, (r1 -> 'quedo') - 'tiempo')) -> 'detalle';
  assert f::text not like '%Reservado%' and f::text not like '%Ortopedia%' and f #> '{datos,0,ahora}' = pg_temp.v(a) -> 'lugar', f::text;

  -- Mover: deshace Dani lo suyo a su mismo lugar; Dora, que modera sin ser jefa, también se compara.
  execute pg_temp.mueve(a, 1, 'vespertino', 2, pg_temp.v(a), 'm1') into r;
  assert pg_temp.lugar(r #> '{antes,lugar}') = '+1 matutino 1' and pg_temp.esta(a) = '+1 vespertino 2', r::text;
  v0 := (r -> 'quedo') - 'tiempo';
  execute pg_temp.mueve(a, 1, 'vespertino', 2, pg_temp.v(a)) into r;
  assert not (r ->> 'cambio')::boolean, r::text;
  execute pg_temp.mueve(a, 1, 'matutino', 1, v0) into r;
  assert pg_temp.esta(a) = '+1 matutino 1', r::text;
  perform pg_temp.soy('dora');
  assert pg_temp.choca(pg_temp.mueve(a, 2, 'matutino', 1, v0)) = '+1 matutino 1|Dani';
  execute pg_temp.mueve(a, 2, 'matutino', 1, pg_temp.v(a)) into r;
  perform pg_temp.soy('dani');
  v0 := (r -> 'antes') - 'tiempo';
  assert pg_temp.choca(pg_temp.mueve(a, 1, 'vespertino', 2, v0)) = '+2 matutino 1|Dora';
  assert pg_temp.choca(pg_temp.quita(a, v0)) = '+2 matutino 1|Dora';
  perform pg_temp.soy('dora');
  assert pg_temp.choca(pg_temp.pon('g1', 0, 'matutino', 2, cola)) = '+2 matutino 1|Dora';
  assert pg_temp.choca(pg_temp.mueve(a, 2, 'matutino', 1, v0, 'md')) = 'guardó', 'ya estaba ahí';

  -- Tiempo y lugar no chocan: Ana cambia el tiempo de g1 (y recorre a g2) y Dani mueve g2, y luego g1, con lo que veía.
  perform pg_temp.soy('dani');
  execute pg_temp.pon('g2', 2, 'matutino', 2, cola) into r;
  b := pg_temp.id(r);
  v0 := pg_temp.v(a);
  f := pg_temp.v(b);
  perform pg_temp.soy('ana');
  execute pg_temp.tiempo(a, 90, 60, 't1') into r;
  assert (r #>> '{antes,tiempo}')::integer = 60 and (r #>> '{quedo,tiempo}')::integer = 90, r::text;
  perform pg_temp.soy('dani');
  execute pg_temp.mueve(b, 0, 'matutino', 2, f, null, 1);
  execute pg_temp.mueve(a, 0, 'matutino', 1, v0, null, 1);
  assert pg_temp.esta(b) = '+0 matutino 2' and pg_temp.esta(a) = '+0 matutino 1' and pg_temp.min(a) = 90;
  -- El tiempo: quién lo puso, aunque después otra persona la haya recorrido; deshacer no pisa; repetir tampoco.
  assert pg_temp.choca(pg_temp.tiempo(a, 45, 60)) = 'tiempo 90|Ana';
  execute pg_temp.tiempo(a, 45, 90) into r;
  perform pg_temp.soy('ana');
  assert pg_temp.choca(pg_temp.tiempo(a, 60, 90)) = 'tiempo 45|Dani';
  assert pg_temp.choca(pg_temp.tiempo(a, 90, 60, 't1')) = 'tiempo 45|Dani';
  assert pg_temp.min(a) = 45, 'repetido no vuelve a guardar';
  execute pg_temp.tiempo(a, 45, 60) into r;
  assert not (r ->> 'cambio')::boolean, r::text;

  -- Lo de hoy se dice antes: ese espacio se ocupó, la sala no abre, ya tiene un lugar que no es suyo.
  assert pg_temp.choca(pg_temp.mueve(a, 0, 'matutino', 2, v0)) = 'P0001|ocupado';
  assert pg_temp.choca(pg_temp.pon('g1', 0, 'matutino', 2, cola)) = 'P0001|ocupado';
  assert pg_temp.choca(pg_temp.pon('g1', 0, 'matutino', 1, '{"lugar": 1}')) = '22023|visto';
  -- Dani no toca lo de Ortopedia ni lo encuentra para apartarlo; la vecina, nada.
  execute pg_temp.pon('o1', 1, 'vespertino', 1, cola) into r;
  perform pg_temp.soy('dani');
  assert pg_temp.choca(pg_temp.mueve(pg_temp.id(r), 2, 'matutino', 1, v0)) = 'P0002' and pg_temp.choca(pg_temp.quita(pg_temp.id(r), v0)) = 'P0002';
  assert pg_temp.no_la_ve(pg_temp.pon('o1', 2, 'matutino', 1, cola));
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.mueve(a, 2, 'matutino', 1, v0)) and pg_temp.no_la_ve(pg_temp.quita(a, v0)) and pg_temp.no_la_ve(pg_temp.tiempo(a, 60, 1))
     and pg_temp.no_la_ve(pg_temp.pon('g1', 2, 'matutino', 1, cola));
  assert pg_temp.no_la_ve(format('select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, ''matutino'', 1::smallint, p_visto => %L)',
    pg_temp.t('g1'), pg_temp.t('sala-b'), pg_temp.dia('ub'), cola));
  assert pg_temp.no_la_ve(format('select app.fn_mesa_adelantar(''cirugia'', %L, true, ''{"adelantada": false}'')', pg_temp.t('g1')));

  -- Regresar a la cola y deshacerlo: a su mismo lugar y tiempo. Ya quitada, su mensaje de hoy.
  perform pg_temp.soy('ana');
  v0 := pg_temp.v(a);
  execute pg_temp.quita(a, v0, 'q1') into r;
  assert (r ->> 'liberada')::boolean and pg_temp.lugar(r #> '{antes,lugar}') = '+0 matutino 1' and (r #>> '{antes,tiempo}')::integer = 45, r::text;
  execute pg_temp.quita(a, v0, 'q1') into f;
  assert f = r, f::text;
  assert pg_temp.choca(pg_temp.quita(a, v0)) = 'P0001|liberada';

  -- Adelantar: una sola vez en el registro.
  n := pg_temp.adelantos();
  perform app.fn_mesa_adelantar('cirugia', pg_temp.t('g3'), true, '{"adelantada": false}', pg_temp.k('ad1'));
  perform pg_temp.soy('dora');
  r := app.fn_mesa_adelantar('cirugia', pg_temp.t('g3'), true, '{"adelantada": false}');
  assert not (r ->> 'cambio')::boolean and pg_temp.dato('g3', 'adelantada') = 'Ana' and pg_temp.adelantos() = n + 1, r::text;

  -- «Proponer espacios»: si una ya tiene lugar no se aparta ninguna, y se dice cuál; sin ella, las demás; repetido, lo mismo.
  assert pg_temp.choca(format('select app.fn_mesa_apartar_lote(%L, %L)', pg_temp.lote(null, 'g1@2@1'), pg_temp.k('l0'))) = '22023|visto';
  f := pg_temp.falla(format('select app.fn_mesa_apartar_lote(%L)', pg_temp.lote(cola::jsonb, 'g1@2@1', 'g2@2@2'))) #> '{detalle,datos,0,ahora}';
  assert f ->> 'ref_id' = pg_temp.t('g2')::text and pg_temp.lugar(f) = '+0 matutino 2' and pg_temp.vivas(pg_temp.t('g1')) = 0, f::text;
  r := app.fn_mesa_apartar_lote(pg_temp.lote(cola::jsonb, 'g1@2@1', 'g3@2@2'), pg_temp.k('l1'));
  assert jsonb_array_length(r -> 'programaciones') = 2 and pg_temp.vivas(pg_temp.t('g1')) + pg_temp.vivas(pg_temp.t('g3')) = 2, r::text;
  r := app.fn_mesa_apartar_lote(pg_temp.lote(cola::jsonb, 'g1@2@1', 'g3@2@2'), pg_temp.k('l1'));
  assert (r ->> 'repetido')::boolean and r #>> '{programaciones,1,programacion_id}' is not null and pg_temp.vivas(pg_temp.t('g1')) = 1, r::text;
  -- «Poner el mío» en una del lote: esa se mueve.
  r := app.fn_mesa_apartar_lote(pg_temp.lote(jsonb_build_object('lugar', f), 'g2@1@1'));
  assert pg_temp.esta(b) = '+1 matutino 1', r::text;
end $$;

-- «Poner el mío» en un espacio prestado: lo toma. Y la que está en la sala propia de otro servicio se cambia en su pantalla.
do $$
declare r jsonb; f jsonb; b uuid;
begin
  perform pg_temp.soy('ana');
  execute format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 1)', pg_temp.t('propia-a'), pg_temp.dia('ua') + 1);
  perform pg_temp.soy('dani');
  f := pg_temp.falla(pg_temp.pon('g2', 1, 'matutino', 1, '{"lugar": null}', sala => 'propia-')) #> '{detalle,datos,0,ahora}';
  assert pg_temp.lugar(f) = '+1 matutino 1', f::text;
  execute pg_temp.pon('g2', 1, 'matutino', 1, jsonb_build_object('lugar', f)::text, sala => 'propia-') into r;
  assert r ->> 'sala_id' = pg_temp.t('propia-a')::text and r #>> '{antes,lugar,sala_id}' = pg_temp.t('sala-a')::text, r::text;
end $$;
reset role;

-- Después del cierre: lo de un jefe queda por autorizar, y también se compara.
update public.colegiada_ciclos set junta_en = now() - interval '3 hours', limite_en = now() - interval '1 hour', carga_desde = now() - interval '1 day',
       cerrada_en = now() - interval '2 hours', cerrada_por = pg_temp.k('p-ana') where id = pg_temp.k('ciclo-a');
insert into t select 'pg1', id from public.programaciones_quirofano where cirugia_id = pg_temp.t('g1') and liberada_en is null;
insert into t select 'pg3', id from public.programaciones_quirofano where cirugia_id = pg_temp.t('g3') and liberada_en is null;
set local role authenticated;
do $$
declare r jsonb; v jsonb := pg_temp.v(pg_temp.t('pg1')); v3 jsonb := pg_temp.v(pg_temp.t('pg3'));
begin
  perform pg_temp.soy('ana');
  execute pg_temp.mueve(pg_temp.t('pg1'), 2, 'vespertino', 1, v) into r;
  assert not (r ->> 'por_autorizar')::boolean, r::text;
  perform pg_temp.soy('dani');
  assert pg_temp.choca(pg_temp.mueve(pg_temp.t('pg1'), 3, 'matutino', 1, v)) = '+2 vespertino 1|Ana';
  assert pg_temp.choca(pg_temp.quita(pg_temp.t('pg1'), v)) = '+2 vespertino 1|Ana';
  execute pg_temp.mueve(pg_temp.t('pg1'), 3, 'matutino', 1, pg_temp.v(pg_temp.t('pg1')), 'ex1') into r;
  assert (r ->> 'por_autorizar')::boolean and (r ->> 'cambio')::boolean, r::text;
  execute pg_temp.mueve(pg_temp.t('pg1'), 3, 'matutino', 1, jsonb_set(v, '{lugar}', r #> '{antes,lugar}') || jsonb_build_object('colocada_en', r #> '{antes,colocada_en}'), 'ex1') into r;
  assert (r ->> 'por_autorizar')::boolean and (r ->> 'repetido')::boolean, r::text;
  assert pg_temp.choca(pg_temp.mueve(pg_temp.t('pg1'), 2, 'matutino', 1, v)) = 'P0001|por_autorizar';
  execute pg_temp.quita(pg_temp.t('pg3'), v3, 'ex3') into r;
  assert (r ->> 'por_autorizar')::boolean and not (r ->> 'liberada')::boolean, r::text;
end $$;
reset role;

-- La que tenía hora fija la recupera al deshacer un movimiento, y también al deshacer haberla regresado a la cola.
insert into t select 'po1', id from public.programaciones_quirofano where cirugia_id = pg_temp.t('o1') and liberada_en is null;
select set_config('app.mesa_escribe', '1', true);
update public.programaciones_quirofano set hora_fija = true, inicio = inicio + interval '20 minutes', fin = fin + interval '20 minutes' where id = pg_temp.t('po1');
select set_config('app.mesa_escribe', '', true);
create function pg_temp.hora(p uuid) returns text language sql security definer as $$
  select to_char(x.inicio at time zone app.zona_horaria_unidad(x.unidad_id), 'HH24:MI') || case when x.hora_fija then ' fija' else '' end
    from public.programaciones_quirofano x where x.id = p $$;
create function pg_temp.con(q text, d jsonb) returns text language sql immutable as $$ select left(q, -1) || format(', p_deshacer => %L)', d) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare r jsonb; a uuid := pg_temp.t('po1');
begin
  perform pg_temp.soy('ana');
  assert pg_temp.hora(a) = '15:20 fija' and pg_temp.esta(a) = '+1 vespertino 1', pg_temp.hora(a);
  execute pg_temp.mueve(a, 0, 'vespertino', 1, pg_temp.v(a)) into r;
  assert pg_temp.hora(a) = '15:00', pg_temp.hora(a);
  execute pg_temp.con(pg_temp.mueve(a, 1, 'vespertino', 1, r -> 'quedo'), r -> 'antes') into r;
  assert pg_temp.hora(a) = '15:20 fija' and r #>> '{quedo,hora_fija}' = r ->> 'inicio', r::text;
  execute pg_temp.quita(a, r -> 'quedo') into r;
  execute pg_temp.con(pg_temp.pon('o1', 1, 'vespertino', 1, '{"lugar": null}'), r -> 'antes') into r;
  assert pg_temp.hora(pg_temp.id(r)) = '15:20 fija' and r #>> '{quedo,hora_fija}' = r ->> 'inicio', r::text;
end $$;
reset role;

-- En B, apagado: queda el último aunque se mande lo visto, y la versión sigue contando. A sigue igual.
create function pg_temp.huella_a() returns text language sql security definer as
  $$ select md5(string_agg(p::text, '' order by p.id)) from public.programaciones_quirofano p where unidad_id = pg_temp.k('ua') $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  h constant text := pg_temp.huella_a();
  r jsonb; p uuid; v jsonb;
begin
  perform pg_temp.soy('carla');
  execute pg_temp.pon('v1', 0, 'matutino', 1, '{"lugar": null}', 'b1', 'b') into r;
  p := pg_temp.id(r);
  v := pg_temp.v(p);
  assert pg_temp.choca(pg_temp.pon('v1', 1, 'matutino', 1, '{"lugar": null}', 'b2', 'b')) = 'P0001|estado';
  execute pg_temp.mueve(p, 1, 'matutino', 1, v, null, null, 'b');
  execute pg_temp.mueve(p, 0, 'vespertino', 1, v, null, null, 'b');
  assert pg_temp.esta(p, 'ub') = '+0 vespertino 1';
  assert pg_temp.choca(pg_temp.mueve(p, 0, 'matutino', 1, v, null, 1, 'b')) = 'PT409|conflicto_version';
  execute pg_temp.tiempo(p, 90, 1);
  execute pg_temp.tiempo(p, 75, 1);
  assert pg_temp.min(p) = 75;
  r := app.fn_mesa_adelantar('cirugia', pg_temp.t('v1'), true, '{"adelantada": true}');
  assert (r ->> 'cambio')::boolean, r::text;
  execute pg_temp.quita(p, v);
  assert pg_temp.esta(p, 'ub') = 'cola';
  perform app.fn_mesa_apartar_lote(jsonb_build_array(jsonb_build_object('ref_tipo', 'cirugia', 'ref_id', pg_temp.t('v1'), 'sala_id', pg_temp.t('sala-b'),
    'fecha', pg_temp.dia('ub'), 'turno', 'matutino', 'espacio', 1, 'duracion_min', 60)));
  assert pg_temp.vivas(pg_temp.t('v1')) = 1 and pg_temp.huella_a() = h, 'A no cambió';
end $$;
reset role;

-- Dora, con A apagado, guarda como antes.
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
do $$
declare r jsonb; v jsonb;
begin
  perform pg_temp.soy('ana');
  execute pg_temp.pon('o2', 3, 'vespertino', 1, '{"lugar": null}') into r;
  v := pg_temp.v(pg_temp.id(r));
  perform pg_temp.soy('dora');
  execute pg_temp.mueve(pg_temp.id(r), 3, 'vespertino', 2, v);
  execute pg_temp.mueve(pg_temp.id(r), 2, 'vespertino', 2, v);
  assert pg_temp.esta(pg_temp.id(r)) = '+2 vespertino 2';
end $$;
reset role;

rollback;
