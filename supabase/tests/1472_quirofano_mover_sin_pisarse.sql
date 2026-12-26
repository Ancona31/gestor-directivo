-- 1472 · Mover, quitar la fecha, ordenar, tiempo, programar y prestar en «Mi servicio» sin pisarse, con dos hospitales y dos
-- servicios (lib/quirofano_mover.sql). Se compara el lugar, no la versión; tiempo y lugar no chocan entre sí; «Deshacer»
-- regresa a lo que ese guardado reemplazó y no pisa a otro; repetir contesta lo mismo; apagado, como antes.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
insert into t select 'cx' || n, pg_temp.externa('a', n, '47.09', 'De prueba ' || n) from generate_series(1, 7) n;
insert into t select 'cxb' || n, pg_temp.externa('b', n, '47.09', 'De prueba ' || n) from generate_series(1, 2) n;
create function pg_temp.pon(c text, d integer, turno text, e integer, visto text, clave text, h text default 'a') returns text
language sql stable as $$
  select format('select app.fn_ms_programar(''cirugia'', %L, %L, %L, %L, %s::smallint, false, 60, p_festivo_ok => true, p_clave => %L, p_visto => %L)',
    pg_temp.t(c), pg_temp.t('propia-' || h), pg_temp.dia('u' || h) + d, turno, e, pg_temp.k(clave), visto) $$;
create function pg_temp.mueve(p uuid, d integer, turno text, e integer, visto jsonb, clave uuid default null, ver integer default null,
                              h text default 'a') returns text
language sql stable as $$
  select format('select app.fn_ms_mover(%L, %L, %L, %L, %L, %s::smallint, false, true, %L, %L)',
    p, ver, pg_temp.t('propia-' || h), pg_temp.dia('u' || h) + d, turno, e, visto, clave) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  cola constant text := '{"lugar": null}';
  r jsonb; r2 jsonb; a uuid; b uuid; v0 jsonb; v1 jsonb;
begin
  -- Programar: contesta lo que reemplazó (nada) y dónde quedó. Repetido, lo mismo y sin otra; la misma clave con otro lugar, no.
  perform pg_temp.soy('ana');
  execute pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'c1') into r;
  a := (r ->> 'programacion_id')::uuid;
  assert (r ->> 'cambio')::boolean and r -> 'antes' = 'null' and r -> 'quedo' = pg_temp.v(a) || '{"tiempo": 60}', r::text;
  execute pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'c1') into r;
  assert r ->> 'programacion_id' = a::text and (r ->> 'repetido')::boolean and (r ->> 'cambio')::boolean and pg_temp.vivas(pg_temp.t('cx1')) = 1, r::text;
  assert pg_temp.choca(pg_temp.pon('cx1', 0, 'vespertino', 1, cola, 'c1')) = '22023|clave_usada';
  -- Beto la veía en la cola: dónde está y quién. En ese mismo lugar, ya estaba.
  perform pg_temp.soy('beto');
  assert pg_temp.choca(pg_temp.pon('cx1', 1, 'matutino', 1, cola, 'c2')) = '+0 matutino 1|Ana';
  execute pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'c3') into r;
  assert not (r ->> 'cambio')::boolean and pg_temp.vivas(pg_temp.t('cx1')) = 1, r::text;
  -- «Poner el mío», con lo que se le enseñó como visto: la mueve, y «antes» es donde Ana la tenía.
  r2 := pg_temp.falla(pg_temp.pon('cx1', 1, 'matutino', 1, cola, 'c2')) #> '{detalle,datos,0,ahora}';
  assert r2 ->> 'programacion_id' = a::text, r2::text;
  execute pg_temp.pon('cx1', 1, 'matutino', 1, jsonb_build_object('lugar', r2)::text, 'c4') into r;
  assert pg_temp.esta(a) = '+1 matutino 1' and pg_temp.lugar(r #> '{antes,lugar}') = '+0 matutino 1' and pg_temp.vivas(pg_temp.t('cx1')) = 1, r::text;
  -- Ana deshace haberla programado (la dejó en +0): no la quita. El «guardado» repetido tampoco la regresa.
  perform pg_temp.soy('ana');
  execute pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'c1') into r;
  assert pg_temp.lugar(r #> '{quedo,lugar}') = '+0 matutino 1' and pg_temp.esta(a) = '+1 matutino 1', r::text;
  assert pg_temp.choca(format('select app.fn_ms_desprogramar(%L, null, %L)', a, (r -> 'quedo') - 'tiempo')) = '+1 matutino 1|Beto';

  -- Mover: Ana la mueve; Beto, que la veía donde estaba, choca; y Ana deshace a lo que ella reemplazó.
  v0 := pg_temp.v(a);
  execute pg_temp.mueve(a, 1, 'vespertino', 2, v0, pg_temp.k('m1')) into r;
  assert (r ->> 'cambio')::boolean and pg_temp.lugar(r #> '{antes,lugar}') = '+1 matutino 1' and pg_temp.lugar(r #> '{quedo,lugar}') = '+1 vespertino 2', r::text;
  perform pg_temp.soy('beto');
  assert pg_temp.choca(pg_temp.mueve(a, 2, 'matutino', 1, v0)) = '+1 vespertino 2|Ana';
  assert pg_temp.choca(pg_temp.mueve(a, 1, 'vespertino', 2, v0)) = 'guardó', 'ya estaba donde la quería';
  perform pg_temp.soy('ana');
  execute pg_temp.mueve(a, 1, 'matutino', 1, (r -> 'quedo') - 'tiempo', pg_temp.k('m2')) into r;
  assert pg_temp.esta(a) = '+1 matutino 1' and pg_temp.lugar(r #> '{antes,lugar}') = '+1 vespertino 2', r::text;
  -- Beto la mueve; el movimiento repetido de Ana contesta lo suyo sin tocarla y su «Deshacer» no pisa.
  perform pg_temp.soy('beto');
  execute pg_temp.mueve(a, 2, 'matutino', 1, pg_temp.v(a));
  perform pg_temp.soy('ana');
  execute pg_temp.mueve(a, 1, 'vespertino', 2, v0, pg_temp.k('m1')) into r;
  assert pg_temp.lugar(r #> '{quedo,lugar}') = '+1 vespertino 2' and pg_temp.esta(a) = '+2 matutino 1', r::text;
  assert pg_temp.choca(pg_temp.mueve(a, 1, 'matutino', 1, (r -> 'quedo') - 'tiempo')) = '+2 matutino 1|Beto';
  assert pg_temp.choca(pg_temp.mueve(a, 2, 'vespertino', 1, v0, pg_temp.k('m1'))) = '22023|clave_usada';
  -- Un lugar que ya no se puede se dice antes que el choque, con su mensaje de hoy.
  execute pg_temp.pon('cx2', 1, 'matutino', 1, cola, 'c5') into r;
  b := (r ->> 'programacion_id')::uuid;
  assert pg_temp.choca(pg_temp.mueve(a, 1, 'matutino', 1, v0)) = 'P0001|ocupado';
  assert pg_temp.choca(pg_temp.mueve(a, 5, 'nocturno', 1, v0)) = 'P0001|cerrada';
  -- Tiempo y lugar: Beto cambia el tiempo (la versión y la hora suben) y Ana la mueve con lo que veía.
  v1 := pg_temp.v(a);
  perform pg_temp.soy('beto');
  perform app.fn_ms_duracion(a, null, 90, '{"tiempo": 60}', pg_temp.k('t1'));
  perform pg_temp.soy('ana');
  execute pg_temp.mueve(a, 1, 'matutino', 2, v1, null, 1);
  assert pg_temp.esta(a) = '+1 matutino 2' and pg_temp.min(a) = 90;
  -- Recorrerse por otra no choca: b se alarga y a, que va después, cambia de hora y de versión.
  v1 := pg_temp.v(a);
  perform app.fn_ms_duracion(b, null, 75, '{"tiempo": 60}');
  perform pg_temp.soy('beto');
  execute pg_temp.mueve(a, 1, 'vespertino', 1, v1, null, 1);
  assert pg_temp.esta(a) = '+1 vespertino 1';
  -- Tiempo: mismo dato, choca con quién; deshacer regresa lo que reemplazó y no pisa; repetido, lo mismo.
  assert pg_temp.choca(format('select app.fn_ms_duracion(%L, null, 120, ''{"tiempo": 60}'')', b)) = 'tiempo 75|Ana';
  execute format('select app.fn_ms_duracion(%L, null, 75, ''{"tiempo": 60}'')', b) into r;
  assert not (r ->> 'cambio')::boolean, r::text;
  execute format('select app.fn_ms_duracion(%L, null, 100, ''{"tiempo": 75}'', %L)', b, pg_temp.k('t2')) into r;
  assert (r #>> '{antes,tiempo}')::integer = 75 and (r #>> '{quedo,tiempo}')::integer = 100, r::text;
  perform pg_temp.soy('ana');
  perform app.fn_ms_duracion(b, null, 110, '{"tiempo": 100}');
  perform pg_temp.soy('beto');
  assert pg_temp.choca(format('select app.fn_ms_duracion(%L, null, 75, ''{"tiempo": 100}'')', b)) = 'tiempo 110|Ana';
  execute format('select app.fn_ms_duracion(%L, null, 100, ''{"tiempo": 75}'', %L)', b, pg_temp.k('t2'));
  assert pg_temp.min(b) = 110, 'repetido no vuelve a guardar';
  assert pg_temp.choca(format('select app.fn_ms_duracion(%L, null, 700, ''{"tiempo": 1}'')', b)) = 'P0001|no_cabe';

  -- Quitar la fecha: con lo visto viejo choca; bien, y deshacerlo la regresa a su mismo lugar y tiempo.
  assert pg_temp.choca(format('select app.fn_ms_desprogramar(%L, null, %L)', a, v1)) = '+1 vespertino 1|Beto';
  execute format('select app.fn_ms_desprogramar(%L, null, %L, %L)', a, pg_temp.v(a), pg_temp.k('q1')) into r;
  assert pg_temp.esta(a) = 'cola' and pg_temp.lugar(r #> '{antes,lugar}') = '+1 vespertino 1' and (r #>> '{antes,tiempo}')::integer = 90, r::text;
  assert pg_temp.choca(format('select app.fn_ms_desprogramar(%L, null, %L)', a, v1)) = 'P0001|liberada';
  -- Mientras, Ana la programa: Beto deshace y se le dice dónde está.
  perform pg_temp.soy('ana');
  execute pg_temp.pon('cx1', 2, 'vespertino', 2, cola, 'c6') into r2;
  perform pg_temp.soy('beto');
  assert pg_temp.choca(pg_temp.pon('cx1', 1, 'vespertino', 1, cola, 'c7')) = '+2 vespertino 2|Ana';
  assert pg_temp.falla(pg_temp.mueve(b, 0, 'matutino', 1, '{"lugar": 1}')) ->> 'pista' = 'visto';
  assert pg_temp.falla(pg_temp.mueve(b, 0, 'matutino', 1, '{"lugar": {"sala_id": "x"}}')) ->> 'pista' = 'visto';
  assert pg_temp.falla(pg_temp.mueve(b, 0, 'matutino', 1, '{"cama": null}')) ->> 'pista' = 'visto';
  -- Ni Dani, de otro servicio, ni la vecina la encuentran.
  perform pg_temp.soy('dani');
  assert pg_temp.no_la_ve(pg_temp.mueve(b, 0, 'matutino', 1, v1)) and pg_temp.no_la_ve(pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'cd'))
         is not true, 'la sala ni siquiera es suya';
  assert pg_temp.falla(pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'cd')) ->> 'pista' = 'no_propia';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.mueve(b, 0, 'matutino', 1, v1)) and pg_temp.no_la_ve(format('select app.fn_ms_duracion(%L, null, 60, ''{"tiempo": 1}'')', b))
     and pg_temp.no_la_ve(format('select app.fn_ms_desprogramar(%L, null, %L)', b, v1)) and pg_temp.no_la_ve(pg_temp.pon('cx1', 0, 'matutino', 1, cola, 'cc'));
  assert pg_temp.no_la_ve(format('select app.fn_ms_programar(''cirugia'', %L, %L, %L, ''matutino'', 1::smallint, p_festivo_ok => true, p_visto => %L)',
    pg_temp.t('cx1'), pg_temp.t('propia-b'), pg_temp.dia('ub'), cola)), 'desde su sala tampoco sabe que existe';
end $$;

-- Ordenar el turno: 3, 4 y 5 en +3 matutino.
create function pg_temp.ids(variadic c text[]) returns jsonb language sql stable as $$ select jsonb_agg(pg_temp.t('p-' || x) order by n) from unnest(c) with ordinality z (x, n) $$;
create function pg_temp.ordena(nuevo jsonb, visto jsonb, toma text default null, clave uuid default null) returns text language sql stable as $$
  select format('select app.fn_ms_ordenar_turno(%L, %L, ''matutino'', %L, null, %L, %L)', pg_temp.t('propia-a'), pg_temp.dia('ua') + 3,
    (select jsonb_agg(case when toma is not null and x #>> '{}' = pg_temp.t('p-' || toma)::text then jsonb_build_object('id', x, 'arrastrada', true) else x end order by n)
       from jsonb_array_elements(nuevo) with ordinality z (x, n)), jsonb_build_object('orden', visto), clave) $$;
create function pg_temp.turno() returns text language sql security definer as $$
  select string_agg(right(t.n, 1) || '@' || p.espacio, ' ' order by p.espacio) from public.programaciones_quirofano p join t on t.id = p.id and t.n like 'p-%'
   where p.sala_id = pg_temp.t('propia-a') and p.fecha = pg_temp.dia('ua') + 3 and p.turno = 'matutino' and p.liberada_en is null $$;
do $$
declare
  cola constant text := '{"lugar": null}';
  r jsonb; v jsonb; d jsonb;
begin
  perform pg_temp.soy('ana');
  for i in 3..5 loop
    execute pg_temp.pon('cx' || i, 3, 'matutino', i - 2, cola, 'o' || i) into r;
    perform pg_temp.guardar('p-' || i, (r ->> 'programacion_id')::uuid);
  end loop;
  v := pg_temp.v(pg_temp.t('p-3'));
  execute pg_temp.ordena(pg_temp.ids('5', '3', '4'), pg_temp.ids('3', '4', '5'), '5', pg_temp.k('or1')) into r;
  assert pg_temp.turno() = '5@1 3@2 4@3' and (r ->> 'cambio')::boolean and r #>> '{antes,0,espacio}' = '1', r::text;
  -- Beto toma la 3, a la que nadie tocó aunque ya va en otro espacio: se mueve.
  perform pg_temp.soy('beto');
  assert pg_temp.choca(pg_temp.ordena(pg_temp.ids('4', '3', '5'), pg_temp.ids('3', '4', '5'), '4')) like 'orden %|Ana';
  execute pg_temp.ordena(pg_temp.ids('5', '3', '4'), pg_temp.ids('3', '4', '5'), '5') into d;
  assert not (d ->> 'cambio')::boolean and pg_temp.turno() = '5@1 3@2 4@3', d::text;
  execute pg_temp.mueve(pg_temp.t('p-3'), 3, 'vespertino', 1, v);
  assert pg_temp.turno() = '5@1 4@3';
  -- La 3 ya no está: Ana acomoda las otras dos con lo que veía. Si la que toma es la 3, se le dice dónde quedó.
  perform pg_temp.soy('ana');
  assert pg_temp.choca(pg_temp.ordena(pg_temp.ids('3', '5', '4'), pg_temp.ids('5', '3', '4'), '3')) = '+3 vespertino 1|Beto';
  execute pg_temp.ordena(pg_temp.ids('4', '5', '3'), pg_temp.ids('5', '3', '4'), '4') into d;
  assert pg_temp.turno() = '4@1 5@2', pg_temp.turno();
  -- Deshacer: al espacio exacto que tenía cada una.
  execute pg_temp.ordena(d -> 'antes', pg_temp.ids('4', '5')) into d;
  assert pg_temp.turno() = '5@1 4@3', pg_temp.turno();
  -- Beto agrega la 3 en el hueco; Ana, que no la veía, acomoda las suyas y la 3 se queda donde la puso.
  v := pg_temp.ids('5', '4');
  perform pg_temp.soy('beto');
  execute pg_temp.mueve(pg_temp.t('p-3'), 3, 'matutino', 2, pg_temp.v(pg_temp.t('p-3')));
  perform pg_temp.soy('ana');
  execute pg_temp.ordena(pg_temp.ids('4', '5'), v, '4', pg_temp.k('or2')) into r;
  assert pg_temp.turno() = '4@1 3@2 5@3' and jsonb_array_length(r -> 'turno') = 3, pg_temp.turno();
  -- Beto lo cambia: ni repetir ni deshacer lo de Ana lo pisa.
  perform pg_temp.soy('beto');
  execute pg_temp.ordena(pg_temp.ids('5', '4', '3'), pg_temp.ids('4', '3', '5'), '5');
  perform pg_temp.soy('ana');
  execute pg_temp.ordena(pg_temp.ids('4', '5'), v, '4', pg_temp.k('or2')) into r;
  assert (r ->> 'cambio')::boolean and pg_temp.turno() = '5@1 4@2 3@3', pg_temp.turno();
  assert pg_temp.choca(pg_temp.ordena(r -> 'antes', pg_temp.ids('4', '3', '5'))) like 'orden %|Beto' and pg_temp.turno() = '5@1 4@2 3@3';
  -- Sin lo visto, como antes: un turno que cambió se rechaza y la versión cuenta.
  assert pg_temp.choca(format('select app.fn_ms_ordenar_turno(%L, %L, ''matutino'', %L)', pg_temp.t('propia-a'), pg_temp.dia('ua') + 3, v)) = 'PT409|conflicto_version';
  assert pg_temp.choca(format('select app.fn_ms_mover(%L, 1, %L, %L, ''nocturno'', 1::smallint)', pg_temp.t('p-3'), pg_temp.t('propia-a'), pg_temp.dia('ua'))) = 'PT409|conflicto_version';
end $$;

-- Prestar y recuperar, en +1 vespertino.
do $$
declare
  q text := format('select app.fn_ms_prestar(%L, %L, ''vespertino'', false, %%L, 1, ''{"prestado": false}'')', pg_temp.t('propia-a'), pg_temp.dia('ua') + 4);
  rec constant text := 'select app.fn_ms_recuperar(%L, null, %L, %L)';
  r jsonb; a uuid; b uuid;
begin
  perform pg_temp.soy('ana');
  execute format(q, pg_temp.k('pr1')) into r;
  a := (r ->> 'prestamo_id')::uuid;
  assert (r ->> 'cambio')::boolean, r::text;
  execute format(q, pg_temp.k('pr1')) into r;
  assert r ->> 'prestamo_id' = a::text and (r ->> 'cambio')::boolean and (r ->> 'repetido')::boolean, r::text;
  perform pg_temp.soy('beto');
  execute format(q, null) into r;
  assert r ->> 'prestamo_id' = a::text and not (r ->> 'cambio')::boolean, 'ya estaba prestado';
  execute format(rec, a, jsonb_build_object('prestado', a), pg_temp.k('re1')) into r;
  assert (r ->> 'cambio')::boolean and (r ->> 'recuperado')::boolean, r::text;
  perform pg_temp.soy('ana');
  execute format(rec, a, jsonb_build_object('prestado', a), null) into r;
  assert not (r ->> 'cambio')::boolean, 'ya se había recuperado';
  -- Beto lo vuelve a prestar: Ana deshace el suyo y no quita el de él.
  perform pg_temp.soy('beto');
  execute format(q, null) into r;
  b := (r ->> 'prestamo_id')::uuid;
  assert b <> a and (r ->> 'cambio')::boolean, r::text;
  perform pg_temp.soy('ana');
  assert pg_temp.choca(format(rec, a, jsonb_build_object('prestado', a), null)) = 'prestado ' || b || '|Beto';
  assert pg_temp.falla(format('select app.fn_ms_recuperar(%L)', a)) ->> 'pista' = 'recuperado', 'sin lo visto, como antes';
  assert pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''vespertino'', false, null, 1)', pg_temp.t('propia-a'), pg_temp.dia('ua') + 4)) ->> 'pista' = 'ocupado';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(rec, b, jsonb_build_object('prestado', b), null)) and pg_temp.no_la_ve(format(q, null));
  perform pg_temp.soy('dani');
  assert pg_temp.no_la_ve(format(rec, b, jsonb_build_object('prestado', b), null));
end $$;

-- Reprogramar una suspendida: la segunda persona no la duplica y se entera de dónde quedó.
do $$
declare r jsonb;
begin
  perform pg_temp.soy('ana');
  execute pg_temp.pon('cx6', 4, 'matutino', 1, '{"lugar": null}', 's1') into r;
  perform pg_temp.guardar('susp', (r ->> 'programacion_id')::uuid);
end $$;
reset role;
update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida' where id = pg_temp.t('susp');
update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = pg_temp.t('cx6');
insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa, registrada_por, via)
  select pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.t('cx6'), pg_temp.t('susp'), 'suspendida', app.causa_grupo(c), c, pg_temp.k('p-ana'), 'mano'
    from (select (app.causas_de('suspendida'))[1]) x (c);
set local role authenticated;
do $$
declare
  q text := format('select app.fn_ms_reprogramar(%L, %L, %%L, ''matutino'', %%s::smallint, false, null, %%L, false, true, %%L)', pg_temp.t('cx6'), pg_temp.t('propia-a'));
  d date := pg_temp.dia('ua');
  cola constant text := '{"lugar": null}';
  r jsonb; a uuid;
begin
  perform pg_temp.soy('ana');
  execute format(q, d + 4, 1, pg_temp.k('s2'), cola) into r;
  a := (r ->> 'programacion_id')::uuid;
  assert (r ->> 'reprogramada')::boolean and (r ->> 'cambio')::boolean and pg_temp.esta(a) = '+4 matutino 1', r::text;
  execute format(q, d + 4, 1, pg_temp.k('s2'), cola) into r;
  assert r ->> 'programacion_id' = a::text and (r ->> 'cambio')::boolean and pg_temp.lugar(r #> '{quedo,lugar}') = '+4 matutino 1', r::text;
  perform pg_temp.soy('beto');
  assert pg_temp.choca(format(q, d + 4, 2, null, cola)) = '+4 matutino 1|Ana';
  execute format(q, d + 4, 1, null, cola) into r;
  assert not (r ->> 'cambio')::boolean and pg_temp.vivas(pg_temp.t('cx6')) = 1, r::text;
  r := pg_temp.falla(format(q, d + 4, 2, null, cola)) #> '{detalle,datos,0,ahora}';
  execute format(q, d + 4, 2, pg_temp.k('s3'), jsonb_build_object('lugar', r)) into r;
  assert pg_temp.esta(a) = '+4 matutino 2' and pg_temp.lugar(r #> '{antes,lugar}') = '+4 matutino 1', r::text;
  assert pg_temp.choca(format(q, d + 3, 1, null, null)) = 'P0001|estado', 'sin lo visto, como antes';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, d + 4, 1, null, cola));
end $$;

-- En B, apagado: queda el último aunque se mande lo visto, y la versión sigue contando. A sigue igual.
do $$
declare
  a constant text := (select string_agg(pg_temp.esta(x.id), ',' order by n) from t x where n like 'p-%');
  r jsonb; p uuid; p2 uuid; v jsonb;
begin
  perform pg_temp.soy('carla');
  execute pg_temp.pon('cxb1', 0, 'matutino', 1, '{"lugar": null}', 'b1', 'b') into r;
  p := (r ->> 'programacion_id')::uuid;
  v := pg_temp.v(p);
  assert pg_temp.choca(pg_temp.pon('cxb1', 1, 'matutino', 1, '{"lugar": null}', 'b2', 'b')) = 'P0001|estado';
  execute pg_temp.mueve(p, 0, 'vespertino', 1, v, null, null, 'b');
  execute pg_temp.mueve(p, 1, 'matutino', 1, v, null, null, 'b');
  assert pg_temp.esta(p, 'ub') = '+1 matutino 1';
  assert pg_temp.choca(pg_temp.mueve(p, 0, 'matutino', 1, v, null, 1, 'b')) = 'PT409|conflicto_version';
  perform app.fn_ms_duracion(p, null, 90, '{"tiempo": 1}');
  assert pg_temp.min(p) = 90;
  perform app.fn_ms_desprogramar(p, null, v);
  assert pg_temp.esta(p, 'ub') = 'cola';
  execute format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 1, ''{"prestado": false}'')', pg_temp.t('propia-b'), pg_temp.dia('ub')) into r;
  assert pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 1, ''{"prestado": false}'')', pg_temp.t('propia-b'), pg_temp.dia('ub'))) ->> 'pista' = 'ocupado';
  perform app.fn_ms_recuperar((r ->> 'prestamo_id')::uuid, null, '{"prestado": null}');
  assert pg_temp.falla(format('select app.fn_ms_recuperar(%L, null, ''{"prestado": null}'')', r ->> 'prestamo_id')) ->> 'pista' = 'recuperado';
  assert (select string_agg(pg_temp.esta(x.id), ',' order by n) from t x where n like 'p-%') = a, 'A no cambió';
end $$;
reset role;

rollback;
