-- 1320 · Rotación y fin de acceso con la regla común: apagada, queda lo último; encendida, choca con quién y cuándo, lo
-- igual y lo de otro dato no chocan, «Deshacer» respeta lo de otra persona y la clave no guarda dos veces. Titular y
-- suplente, sí; nadie más, y la vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
create function pg_temp.rota(r text, rotante boolean, fin date, visto jsonb default null, clave uuid default null) returns jsonb
language sql as $$ select app.fn_cambiar_rotacion(pg_temp.k(r), rotante, fin, visto, clave) $$;
create function pg_temp.vi(rotante boolean, fin date) returns jsonb language sql as
  $$ select jsonb_build_object('rotacion', jsonb_build_object('rotante', rotante, 'fin', fin)) $$;
create function pg_temp.esta(r text) returns jsonb language sql as
  $$ select pg_temp.fila('public.residentes', format('x.personal_id = %L', pg_temp.k(r))) -> 0 $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare f jsonb; v jsonb; h constant date := current_date; c constant uuid := gen_random_uuid(); n integer;
begin
  -- Apagada, con o sin lo visto: queda lo último. Con fecha siempre es rotante. Contesta lo que había.
  perform pg_temp.soy('ana');
  v := pg_temp.rota('res-a1', false, h + 30);
  assert v = '{"rotante": false, "fin": null, "igual": false}', v::text;
  assert (pg_temp.esta('res-a1') ->> 'rotante')::boolean and pg_temp.esta('res-a1') ->> 'fin_rotacion' = (h + 30)::text;
  perform pg_temp.soy('beto');
  v := pg_temp.rota('res-a1', false, null, pg_temp.vi(false, null));
  assert v ->> 'fin' = (h + 30)::text and pg_temp.esta('res-a1') ->> 'fin_rotacion' is null, 'apagada: queda lo último';

  perform pg_temp.proteger(true);
  -- Encendida: se guarda lo que sigue como se vio.
  perform pg_temp.soy('ana');
  perform pg_temp.rota('res-a1', true, h + 60, pg_temp.vi(false, null));
  -- Otra persona, con lo de antes: choca, dice qué hay, quién y cuándo, y no guarda.
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format('select pg_temp.rota(%L, true, %L, %L)', 'res-a1', h + 30, pg_temp.vi(false, null)));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
  assert f #> '{detalle,datos,0,ahora}' = jsonb_build_object('rotante', true, 'fin', h + 60), f::text;
  assert f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia' and f #> '{detalle,datos,0,por,tu}' = 'false'
     and f #>> '{detalle,datos,0,en}' is not null, f::text;
  assert pg_temp.esta('res-a1') ->> 'fin_rotacion' = (h + 60)::text;
  -- Lo mismo que ya está: contesta bien y no escribe.
  n := (pg_temp.esta('res-a1') ->> 'version')::integer;
  v := pg_temp.rota('res-a1', true, h + 60, pg_temp.vi(false, null));
  assert v -> 'igual' = 'true' and (pg_temp.esta('res-a1') ->> 'version')::integer = n, v::text;
  -- «Poner lo mío»: lo visto es lo que se acaba de enseñar.
  v := pg_temp.rota('res-a1', true, h + 30, pg_temp.vi(true, h + 60));
  assert pg_temp.esta('res-a1') ->> 'fin_rotacion' = (h + 30)::text;
  -- «Deshacer» de Ana ya no puede quitar lo de Beto; el de Beto sí regresa lo que había.
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format('select pg_temp.rota(%L, false, null, %L)', 'res-a1', pg_temp.vi(true, h + 60)));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio', f::text;
  perform pg_temp.soy('beto');
  perform pg_temp.rota('res-a1', (v ->> 'rotante')::boolean, (v ->> 'fin')::date, pg_temp.vi(true, h + 30));
  assert pg_temp.esta('res-a1') ->> 'fin_rotacion' = (h + 60)::text, 'deshizo lo suyo';
  -- Otro dato de la misma fila no choca.
  update public.residentes set grado = 'R2' where personal_id = pg_temp.k('res-a1');
  perform pg_temp.soy('ana');
  perform pg_temp.rota('res-a1', false, null, pg_temp.vi(true, h + 60));
  assert pg_temp.esta('res-a1') ->> 'grado' = 'R2' and not (pg_temp.esta('res-a1') ->> 'rotante')::boolean;
  -- La pantalla que solo enseña la fecha solo compara la fecha.
  perform pg_temp.rota('res-a1', true, h + 10, '{"rotacion": {"fin": null}}');
  f := pg_temp.falla(format('select pg_temp.rota(%L, true, %L, %L)', 'res-a1', h + 20, '{"rotacion": {"fin": null}}'));
  assert f #> '{detalle,datos,0,ahora}' = jsonb_build_object('fin', h + 10), f::text;
  perform pg_temp.rota('res-a1', false, null);
  perform pg_temp.rota('res-a1', true, null, '{"rotacion": {"fin": null}}');
  assert (pg_temp.esta('res-a1') ->> 'rotante')::boolean, 'la fecha es la misma, pero cambia lo demás';
  -- Lo visto a medias se nota.
  assert pg_temp.falla(format('select pg_temp.rota(%L, true, null, %L)', 'res-a1', '{"otra": 1}')) ->> 'pista' = 'falta_visto';
  assert pg_temp.falla(format('select pg_temp.rota(%L, true, null, %L)', 'res-a1', '{"rotacion": {}}')) ->> 'pista' = 'falta_visto';

  -- La clave: repetir contesta lo mismo, y si otra persona lo cambió mientras tanto, choca (1385); con otros datos no sirve.
  v := pg_temp.rota('res-a2', true, h + 5, pg_temp.vi(false, null), c);
  assert pg_temp.rota('res-a2', true, h + 5, pg_temp.vi(false, null), c) = v, 'misma respuesta';
  perform pg_temp.rota('res-a2', true, h + 6, pg_temp.vi(true, h + 5));
  f := pg_temp.falla(format('select pg_temp.rota(%L, true, %L, %L, %L)', 'res-a2', h + 5, pg_temp.vi(false, null), c));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,ahora,fin}' = (h + 6)::text, f::text;
  assert pg_temp.esta('res-a2') ->> 'fin_rotacion' = (h + 6)::text, 'sin guardar otra vez';
  assert pg_temp.falla(format('select pg_temp.rota(%L, true, %L, null, %L)', 'res-a2', h + 7, c)) ->> 'pista' = 'clave_usada';
end $$;

-- Quién puede.
do $$
declare antes jsonb := pg_temp.esta('res-a1'); f jsonb;
begin
  perform pg_temp.soy('caro');
  assert pg_temp.falla($q$select pg_temp.rota('res-a1', false, null)$q$) ->> 'codigo' = '42501', 'sin jefatura';
  perform set_config('request.jwt.claim.sub', '', true);
  assert pg_temp.falla($q$select pg_temp.rota('res-a1', false, null)$q$) ->> 'codigo' = '42501', 'sin sesión';
  perform pg_temp.soy('vera');
  f := pg_temp.falla($q$select pg_temp.rota('res-a1', false, null, '{"rotacion": {"rotante": false, "fin": null}}')$q$);
  assert f ->> 'codigo' = 'P0002' and f -> 'detalle' = 'null', 'la vecina no toca ni se entera: ' || f::text;
  assert pg_temp.esta('res-a1') = antes;
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.rota('beto', true, null)$q$) ->> 'codigo' = 'P0002', 'solo residentes';
  assert not has_function_privilege('anon', 'app.fn_cambiar_rotacion(uuid, boolean, date, jsonb, uuid)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_cambiar_rotacion(uuid, boolean, date, jsonb, uuid)', 'execute');
end $$;
rollback;
