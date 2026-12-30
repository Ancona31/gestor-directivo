-- 1437 · Cambiar el periodo completo de la rotación desde la ficha: primer y último día o de planta; la guardia que espera
-- se mueve con el primer día; «Deshacer», choque y repetido con la regla común; sin ver ni tocar al vecino.
begin;
\ir lib/acceso_dos_hospitales.sql
create function pg_temp.hoy() returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.hoy_del_servicio(pg_temp.k('sa')) $$;
create function pg_temp.dia() returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.dia_de_guardia_de(pg_temp.k('sa'), now()) $$;
create function pg_temp.r(rot boolean, ini date, fin date) returns jsonb language sql as $$
  select jsonb_build_object('rotacion', jsonb_build_object('rotante', rot, 'inicio', ini, 'fin', fin)) $$;
create function pg_temp.esta(r text) returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select app.rotacion_como_esta(x) - 'guardia' from public.residentes x where x.personal_id = pg_temp.k(r) $$;
-- Desde cuándo lo espera su guardia.
create function pg_temp.desde(r text) returns date language sql stable security definer set search_path = pg_catalog as $$
  select min(desde) from public.guardia_asignaciones where residente_id = pg_temp.k(r) and anulado_en is null $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare
  h constant date := pg_temp.hoy();
  m constant date := pg_temp.dia() + 1;
  c constant uuid := gen_random_uuid();
  a1 constant uuid := pg_temp.k('res-a1');
  q constant text := 'select app.fn_cambiar_periodo(%L, %L, %L, %L, %L)';
  de_planta constant jsonb := pg_temp.r(false, null, null);
  v jsonb;
  f jsonb;
begin
  perform pg_temp.proteger(true);
  perform pg_temp.soy('ana');
  -- De planta a rotante, con su periodo; la misma clave contesta lo mismo y pedir lo mismo no choca.
  v := app.fn_cambiar_periodo(a1, true, h, h + 30, de_planta, c);
  assert v = de_planta -> 'rotacion' || '{"igual": false}' and pg_temp.esta('res-a1') = pg_temp.r(true, h, h + 30), v::text;
  assert app.fn_cambiar_periodo(a1, true, h, h + 30, de_planta, c) = v;
  perform pg_temp.soy('beto');
  assert app.fn_cambiar_periodo(a1, true, h, h + 30, de_planta) ->> 'igual' = 'true';
  -- Otra persona, con lo de antes en pantalla: se le enseña lo que hay y quién lo puso.
  f := pg_temp.falla(format(q, a1, true, h, h + 60, de_planta));
  assert f ->> 'pista' = 'dato_cambio' and f #> '{detalle,datos,0,ahora}' = pg_temp.r(true, h, h + 30) -> 'rotacion'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia', f::text;
  assert pg_temp.falla(format(q, a1, true, h, h + 60, '{}')) ->> 'pista' = 'falta_visto';

  -- Su guardia lo espera a su primer día: se recorre con él y regresa al deshacer.
  perform app.fn_cambiar_guardia(a1, pg_temp.k('g-aC'), '{"guardia": null}');
  assert pg_temp.desde('res-a1') = m;
  perform app.fn_cambiar_periodo(a1, true, h + 10, h + 40, pg_temp.r(true, h, h + 30));
  assert pg_temp.desde('res-a1') = h + 10;
  perform app.fn_cambiar_periodo(a1, true, h + 5, h + 40, pg_temp.r(true, h + 10, h + 40));
  assert pg_temp.desde('res-a1') = h + 5;
  perform app.fn_cambiar_periodo(a1, true, h, h + 30, pg_temp.r(true, h + 5, h + 40));
  assert pg_temp.desde('res-a1') = m;
  -- A planta, sin fechas; y de regreso.
  perform app.fn_cambiar_periodo(a1, false, null, null, pg_temp.r(true, h, h + 30));
  assert pg_temp.esta('res-a1') = de_planta and pg_temp.desde('res-a1') = m;
  -- Rotante de antes, sin primer día o sin fechas: se puede regresar a como estaba.
  perform app.fn_cambiar_periodo(a1, true, null, h + 3, de_planta);
  perform app.fn_cambiar_periodo(a1, true, null, null, pg_temp.r(true, null, h + 3));
  assert pg_temp.esta('res-a1') = pg_temp.r(true, null, null);
  -- Un día puede ser el primero y el último; al revés, pasado o sin último día, no.
  v := pg_temp.r(true, null, null);
  assert pg_temp.falla(format(q, a1, true, h + 5, h + 4, v)) ->> 'pista' = 'periodo';
  assert pg_temp.falla(format(q, a1, true, h - 9, h - 1, v)) ->> 'pista' = 'periodo';
  assert pg_temp.falla(format(q, a1, true, h, null, v)) ->> 'pista' = 'periodo';
  assert pg_temp.falla(format(q, a1, false, h, h + 9, v)) ->> 'pista' = 'periodo';
  perform app.fn_cambiar_periodo(a1, true, h, h, v);

  -- La vecina y quien no tiene jefatura.
  perform pg_temp.soy('vera');
  assert pg_temp.falla(format(q, a1, true, h, h + 9, pg_temp.r(true, h, h))) ->> 'codigo' = 'P0002';
  perform pg_temp.soy('caro');
  assert pg_temp.falla(format(q, a1, true, h, h + 9, pg_temp.r(true, h, h))) ->> 'codigo' = '42501';
  assert pg_temp.esta('res-a1') = pg_temp.r(true, h, h);
end $$;
reset role;

-- Quien hoy ya está en una guardia no empieza después; quien ya terminó, se reactiva.
do $$
declare
  h constant date := pg_temp.hoy();
  a1 constant uuid := pg_temp.k('res-a1');
  a2 constant uuid := pg_temp.k('res-a2');
  q constant text := 'select app.fn_cambiar_periodo(%L, true, %L, %L)';
  v_inicio date;
begin
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('ua'), pg_temp.k('sa'), a2, pg_temp.k('g-aA'), h - 30);
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format(q, a2, h + 1, h + 9)) ->> 'pista' = 'ya_en_guardia';
  perform app.fn_cambiar_periodo(a2, true, h - 3, h + 9);
  assert pg_temp.desde('res-a2') = h - 30, 'la de hoy no se toca';
  reset role;
  -- Con su primer día ya futuro y una guardia de anoche, el último día sí se mueve.
  update public.residentes set inicio_rotacion = h + 2 where personal_id = a2;
  set local role authenticated;
  perform app.fn_cambiar_periodo(a2, true, h + 2, h + 12);
  assert pg_temp.falla(format(q, a2, h + 3, h + 12)) ->> 'pista' = 'ya_en_guardia';
  reset role;
  -- Sin guardia propia, pero suple la de hoy o una de antes de su primer día: tampoco empieza después. El mismo día, sí.
  update public.guardia_asignaciones set anulado_en = now() where residente_id = a2;
  update public.residentes set inicio_rotacion = h - 3 where personal_id = a2;
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.dia(), a2), (pg_temp.k('ua'), pg_temp.k('sa'), h + 5, a2);
  -- Falta Uno esos dos días.
  update public.residentes set rotante = false, inicio_rotacion = null, fin_rotacion = null where personal_id = a1;
  update public.guardia_asignaciones set anulado_en = now() where residente_id = a1 and anulado_en is null;
  perform app.guardar_rotacion(pg_temp.k('sa'), h - 9, array[pg_temp.k('g-aB')], null);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('ua'), pg_temp.k('sa'), a1, pg_temp.k('g-aB'), h - 3);
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), a1, 'vacaciones', h - 3, h + 5);
  set local role authenticated;
  assert pg_temp.falla(format(q, a2, h + 4, h + 12)) ->> 'pista' = 'suple_antes';
  reset role;
  delete from public.suplencias_guardia where residente_id = a2 and dia = pg_temp.dia();
  -- La de anoche lo detiene mientras la entrega.
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.dia() - 1, a2);
  if now() < app.limite_entrega(pg_temp.k('sa'), pg_temp.dia()) then
    set local role authenticated;
    assert pg_temp.falla(format(q, a2, h + 4, h + 12)) ->> 'pista' = 'suple_antes';
  else
    set local role authenticated;
    perform app.fn_cambiar_periodo(a2, true, h + 4, h + 12);
  end if;
  reset role;
  delete from public.suplencias_guardia where residente_id = a2 and dia = pg_temp.dia() - 1;
  set local role authenticated;
  assert pg_temp.falla(format(q, a2, h + 6, h + 12)) ->> 'pista' = 'suple_antes';
  perform app.fn_cambiar_periodo(a2, true, h + 5, h + 12);
  -- Si a quien suplía lo dieron de baja, la agenda ya no enseña esa suplencia y no lo detiene.
  reset role;
  update public.personal set activo = false where id = a1;
  -- La de hoy ya empezó: esa sí la termina.
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.dia(), a2);
  -- Solo suple dentro de su rotación (1450): la de ahora empezó ayer.
  select inicio_rotacion into v_inicio from public.residentes where personal_id = a2;
  update public.residentes set inicio_rotacion = pg_temp.dia() - 1 where personal_id = a2;
  set local role authenticated;
  assert pg_temp.falla(format(q, a2, h + 6, h + 12)) ->> 'pista' = 'suple_antes';
  reset role;
  update public.residentes set inicio_rotacion = v_inicio where personal_id = a2;
  delete from public.suplencias_guardia where residente_id = a2 and dia = pg_temp.dia();
  set local role authenticated;
  perform app.fn_cambiar_periodo(a2, true, h + 6, h + 12);
  perform app.fn_cambiar_periodo(a2, true, h + 5, h + 12);
  -- No se encima con una rotación anterior, tampoco al volver de planta.
  reset role;
  insert into public.rotaciones_residente (unidad_id, servicio_id, residente_id, inicio, fin)
  values (pg_temp.k('ua'), pg_temp.k('sa'), a2, h - 60, h - 10);
  set local role authenticated;
  assert pg_temp.falla(format(q, a2, h - 10, h + 12)) ->> 'pista' = 'encimada';
  assert pg_temp.falla(format(q, a2, null, h + 12)) ->> 'pista' = 'encimada';
  perform app.fn_cambiar_periodo(a2, true, h - 9, h + 12);
  perform app.fn_cambiar_periodo(a2, false, null, null);
  assert pg_temp.falla(format(q, a2, null, h + 12)) ->> 'pista' = 'encimada';
  -- Sin ninguna fecha no se encima: «Deshacer» regresa a quien no las tenía.
  perform app.fn_cambiar_periodo(a2, true, null, null);
  perform app.fn_cambiar_periodo(a2, true, h - 9, h + 12);
  perform app.fn_cambiar_periodo(a2, true, null, null, pg_temp.r(true, h - 9, h + 12));
  reset role;
  update public.residentes set inicio_rotacion = h - 9, fin_rotacion = h - 1 where personal_id = a2;
  set local role authenticated;
  assert pg_temp.falla(format(q, a2, h - 9, h + 9)) ->> 'pista' = 'ya_termino';
  reset role;
  assert not has_function_privilege('anon', 'app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid)', 'execute');
end $$;
rollback;
