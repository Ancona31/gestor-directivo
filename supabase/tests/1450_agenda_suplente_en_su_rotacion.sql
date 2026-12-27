-- 1450 · El suplente de guardia cuenta solo dentro de su rotación, y quien ya hizo la guardia la entrega aunque quiten la ausencia.
-- Dos hospitales con el mismo caso: lo que pasa en uno no toca al vecino.
begin;
\ir lib/acceso_dos_hospitales.sql
alter table public.unidades disable trigger zona_de_mexico;
alter table public.unidades disable trigger zona_fija;
-- Pone el reloj de un hospital a esa hora (now() no se mueve: se mueve su huso).
create function pg_temp.son_las(h text, hora integer) returns void language sql as $$
  update public.unidades u set zona_horaria = case when o < 0 then 'Etc/GMT+' || -o else 'Etc/GMT-' || o end
    from (select (hora - extract(hour from now() at time zone 'UTC')::integer + 36) % 24 - 12 as o) x
   where u.id = pg_temp.k('u' || h) $$;
create function pg_temp.hoy(h text) returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.hoy_del_servicio(pg_temp.k('s' || h)) $$;
-- El residente Uno de cada hospital, rotante hasta p_fin, en la guardia que cubre ese día o en otra.
create function pg_temp.rota(h text, p_fin date, p_de_guardia boolean) returns void language plpgsql security definer
  set search_path = pg_catalog as $$
declare v_quien uuid := pg_temp.k('res-' || h || '1');
begin
  update public.guardia_asignaciones set anulado_en = now() where residente_id = v_quien and anulado_en is null;
  update public.guardia_rotaciones set anulado_en = now() where servicio_id = pg_temp.k('s' || h) and anulado_en is null;
  insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
  values (pg_temp.k('u' || h), pg_temp.k('s' || h), p_fin - 60, p_fin, array[pg_temp.k('g-' || h || 'A'), pg_temp.k('g-' || h || 'B')]);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('u' || h), pg_temp.k('s' || h), v_quien, pg_temp.k('g-' || h || case when p_de_guardia then 'A' else 'B' end), p_fin - 40);
  update public.residentes set rotante = true, inicio_rotacion = p_fin - 40, fin_rotacion = p_fin where personal_id = v_quien;
end $$;
-- ¿Entra? Lo que dicen su sesión, la lista para elegir nombre y su último día.
create function pg_temp.entra(h text) returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_quien uuid := pg_temp.k('res-' || h || '1');
  v boolean := app.fin_de_acceso(v_quien) >= app.hoy_del_servicio(pg_temp.k('s' || h));
  v_sesion text := (select app.estado_de_sesion(s) from public.sesiones_dispositivo s where s.personal_declarado_id = v_quien);
begin
  assert v_sesion is null or (v_sesion <> 'cerrada') = v, 'la sesión y la fecha dicen lo mismo';
  return v;
end $$;
-- La guardia de ese día como la ve la jefatura, con uno como mínimo.
create function pg_temp.guardia(h text, dia date) returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select app.agenda_guardia(pg_temp.k('s' || h), dia, '{"minimo_guardia": 1, "grado_alto": null}', true) $$;
create function pg_temp.suplente(h text, dia date) returns uuid language sql stable security definer set search_path = pg_catalog as $$
  select residente_id from public.suplencias_guardia s where s.servicio_id = pg_temp.k('s' || h) and s.dia = suplente.dia $$;
-- El Dos, de la guardia A, falta de p_desde a p_hasta y el Uno lo suple esos días.
create function pg_temp.falta(h text, p_desde date, p_hasta date, suple date[]) returns uuid language sql as $$
  select (app.fn_guardar_ausencia(null, pg_temp.k('res-' || h || '2'), jsonb_build_object('tipo', 'vacaciones', 'desde', p_desde, 'hasta', p_hasta, 'suplente', null),
    (select jsonb_object_agg(d, pg_temp.k('res-' || h || '1')) from unnest(suple) d)) ->> 'id')::uuid $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.telefono_de_residente();
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
values (pg_temp.k('res-a3'), pg_temp.k('ua'), pg_temp.k('sa'), 'residente', 'Residente Tres');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values (pg_temp.k('res-a3'), pg_temp.k('ua'), pg_temp.k('sa'), 'R2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
values (pg_temp.k('res-b2'), pg_temp.k('ub'), pg_temp.k('sb'), 'residente', 'Residente Vecino Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values (pg_temp.k('res-b2'), pg_temp.k('ub'), pg_temp.k('sb'), 'R1');

-- ── La guardia de anoche se entrega ───────────────────────────────────────────
do $$
declare
  h date;
  b date;
  x uuid;
  v jsonb;
begin
  perform pg_temp.son_las('a', 8), pg_temp.son_las('b', 8);
  h := pg_temp.hoy('a');
  b := pg_temp.hoy('b');
  -- El Uno de cada hospital termina su rotación ayer, sin guardia propia: solo suplía.
  perform pg_temp.rota('a', h - 1, false), pg_temp.rota('b', b - 1, false);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  select pg_temp.k('u' || s), pg_temp.k('s' || s), pg_temp.k('res-' || s || '2'), pg_temp.k('g-' || s || 'A'), h - 20 from unnest(array['a', 'b']) s;
  assert not pg_temp.entra('a') and not pg_temp.entra('b');
  perform pg_temp.soy('vera');
  perform pg_temp.falta('b', b - 3, b - 1, array[b - 1]);
  perform pg_temp.soy('ana');
  x := pg_temp.falta('a', h - 3, h + 1, array[h - 1]);
  assert pg_temp.entra('a') and pg_temp.entra('b');
  -- La jefatura quita la ausencia en la mañana: la termina y la entrega hasta la hora de corte, y nada más.
  v := app.fn_quitar_ausencia(x);
  assert v -> 'guardias' = '{}' and pg_temp.suplente('a', h - 1) = pg_temp.k('res-a1'), v::text;
  assert pg_temp.entra('a'), 'conserva su acceso';
  assert pg_temp.guardia('a', h - 1) -> 'suplente' = 'null' and pg_temp.guardia('a', h - 1) #>> '{cubren,0,id}' = pg_temp.k('res-a2')::text, 'la agenda dice lo de ahora';
  perform pg_temp.son_las('a', 10);
  assert pg_temp.hoy('a') <> h or not pg_temp.entra('a'), 'pasó la hora de corte';
  perform pg_temp.son_las('a', 8);
  -- Si solo la acorta, igual.
  x := pg_temp.falta('a', h - 3, h + 1, array[h - 1]);
  perform app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), jsonb_build_object('hasta', h - 2));
  assert pg_temp.entra('a'), 'acortada';
  perform app.fn_quitar_ausencia(x);
  -- Si la cambia dos veces en la mañana, también: primero solo el primer día y luego las dos fechas.
  x := pg_temp.falta('a', h - 1, h + 1, array[h - 1]);
  perform app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), jsonb_build_object('desde', h));
  assert pg_temp.entra('a'), 'el primer cambio';
  perform app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), jsonb_build_object('desde', h - 9, 'hasta', h - 7));
  assert pg_temp.entra('a') and pg_temp.suplente('a', h - 1) = pg_temp.k('res-a1'), 'el segundo';
  assert not app.falto_ese_dia(pg_temp.k('sa'), pg_temp.k('res-a2'), h - 5), 'ni uno de más';
  perform app.fn_quitar_ausencia(x);
  -- Si ese día sí vino («la cubre»), no suplió a nadie.
  delete from public.ausentismos where personal_id = pg_temp.k('res-a2');
  x := pg_temp.falta('a', h - 3, h + 1, array[h - 1]);
  perform app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), jsonb_build_object('cubre', jsonb_build_array(h - 1)));
  assert not pg_temp.entra('a') and pg_temp.suplente('a', h - 1) is null, 'ese día sí vino';
  perform app.fn_quitar_ausencia(x);
  -- La que todavía no empieza se suelta como siempre.
  update public.residentes set fin_rotacion = h + 5 where personal_id = pg_temp.k('res-a1');
  x := pg_temp.falta('a', h + 1, h + 1, array[h + 1]);
  v := app.fn_quitar_ausencia(x);
  assert v -> 'guardias' = jsonb_build_object(h + 1, pg_temp.k('res-a1')) and pg_temp.suplente('a', h + 1) is null, v::text;
  assert not app.falto_ese_dia(pg_temp.k('sa'), pg_temp.k('res-a2'), h + 1), 'se quitó antes de esa guardia';
  -- Lo del vecino sigue igual, y desde aquí no se le pregunta.
  assert pg_temp.entra('b') and pg_temp.suplente('b', b - 1) = pg_temp.k('res-b1');
  assert not app.falto_ese_dia(pg_temp.k('sa'), pg_temp.k('res-b2'), b - 1) and app.falto_ese_dia(pg_temp.k('sb'), pg_temp.k('res-b2'), b - 1);
end $$;

-- ── Al que ya no cuenta se le puede cambiar, con los guardados protegidos ─────
do $$
declare
  h date := pg_temp.hoy('a');
  uno uuid := pg_temp.k('res-a1');
  tres uuid := pg_temp.k('res-a3');
  nadie constant jsonb := '{"residente": null}';
  q text := 'select app.fn_suplente_de_guardia(%L, %L, %L)';
  x uuid;
begin
  delete from public.ausentismos where servicio_id = pg_temp.k('sa');
  update public.suplencias_guardia set residente_id = null where servicio_id = pg_temp.k('sa');
  update public.residentes set inicio_rotacion = h - 9, fin_rotacion = h + 9 where personal_id = uno;
  perform app.proteger_guardados(pg_temp.k('sa'), 'acceso', true);
  perform pg_temp.soy('ana');
  x := pg_temp.falta('a', h + 1, h + 4, array[h + 1, h + 3]);
  -- Lo que se ve choca, como siempre: quien vio «nadie» y hay uno que sí cuenta.
  assert pg_temp.falla(format(q, h + 1, tres, nadie)) ->> 'codigo' = 'PT409', 'el que cuenta sí choca';
  update public.residentes set fin_rotacion = h where personal_id = uno;
  assert pg_temp.guardia('a', h + 1) -> 'suplente' = 'null' and pg_temp.suplente('a', h + 1) = uno;
  assert pg_temp.falla(format(q, h + 1, tres, jsonb_build_object('residente', pg_temp.k('res-a2')))) ->> 'codigo' = 'PT409', 'quien vio a otro sí choca';
  -- Desde la guardia y desde la ausencia. El otro servicio no se entera.
  perform app.fn_suplente_de_guardia(h + 1, tres, nadie);
  assert pg_temp.guardia('a', h + 1) #>> '{suplente,id}' = tres::text;
  perform app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), jsonb_build_object('hasta', h + 5), jsonb_build_object(h + 3, tres),
    jsonb_build_object('hasta', h + 4, 'guardias', jsonb_build_object(h + 3, null)));
  assert pg_temp.guardia('a', h + 3) #>> '{suplente,id}' = tres::text;
  -- Solo el suplente, sin tocar la ausencia; repetido, igual, y deshecho. Sin nada que cambiar, no.
  for i in 1..2 loop
    assert app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), '{}', jsonb_build_object(h + 3, null), jsonb_build_object('guardias', jsonb_build_object(h + 3, tres)), pg_temp.k('solo-suplente')) ->> 'id' = x::text;
    assert pg_temp.guardia('a', h + 3) -> 'suplente' = 'null';
  end loop;
  perform app.fn_guardar_ausencia(x, pg_temp.k('res-a2'), '{}', jsonb_build_object(h + 3, tres), jsonb_build_object('guardias', jsonb_build_object(h + 3, null)));
  assert pg_temp.guardia('a', h + 3) #>> '{suplente,id}' = tres::text and exists (select from public.ausentismos where id = x and hasta = h + 5);
  assert pg_temp.falla(format('select app.fn_guardar_ausencia(%L, %L, ''{}'', %L, %L)', x, pg_temp.k('res-a2'), jsonb_build_object(h + 3, null), '{"guardias": {}}')) ->> 'codigo' = '22023', 'falta lo que se vio';
  assert pg_temp.falla(format('select app.fn_guardar_ausencia(%L, %L, ''{}'')', x, pg_temp.k('res-a2'))) ->> 'codigo' = '22023', 'nada que cambiar';
  assert pg_temp.falla(format('select app.fn_guardar_ausencia(null, %L, ''{}'', %L)', pg_temp.k('res-a2'), jsonb_build_object(h + 3, tres))) ->> 'codigo' = '22023', 'nueva, sin sus datos';
  -- La suplencia que ya no cuenta no detiene que se recorra su inicio; la que sí cuenta, sí.
  update public.guardia_asignaciones set anulado_en = now() where residente_id in (uno, tres) and anulado_en is null;
  update public.residentes set rotante = true, inicio_rotacion = h - 2, fin_rotacion = h + 9 where personal_id = tres;
  assert pg_temp.falla(format('select app.fn_cambiar_periodo(%L, true, %L, %L)', tres, h + 5, h + 30)) ->> 'pista' = 'suple_antes', 'la que cuenta';
  update public.residentes set inicio_rotacion = h + 4, fin_rotacion = h + 9 where personal_id = tres;
  assert pg_temp.guardia('a', h + 1) -> 'suplente' = 'null';
  perform app.fn_cambiar_periodo(tres, true, h + 5, h + 30);
  update public.residentes set rotante = false, inicio_rotacion = null, fin_rotacion = null where personal_id = tres;
  assert pg_temp.guardia('a', h + 1) #>> '{suplente,id}' = tres::text;
  -- Dado de baja, igual.
  update public.personal set activo = false where id = tres;
  update public.residentes set fin_rotacion = h + 9 where personal_id = uno;
  assert pg_temp.guardia('a', h + 1) -> 'suplente' = 'null';
  perform app.fn_suplente_de_guardia(h + 1, uno, nadie);
  assert pg_temp.guardia('a', h + 1) #>> '{suplente,id}' = uno::text;
  assert app.agenda_visto_de_guardia(pg_temp.k('sb'), h + 1, 'null') = 'null', 'lo de un servicio no se mezcla con el de otro';
  delete from public.ausentismos where servicio_id = pg_temp.k('sa');
  update public.suplencias_guardia set residente_id = null where servicio_id = pg_temp.k('sa');
  perform app.proteger_guardados(pg_temp.k('sa'), 'acceso', false);
end $$;

-- ── Solo dentro de su rotación ────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a');
  b date := pg_temp.hoy('b');
  uno uuid := pg_temp.k('res-a1');
  q text := 'select app.fn_suplente_de_guardia(%L, %L)';
begin
  perform pg_temp.soy('ana');
  update public.residentes set inicio_rotacion = h - 9, fin_rotacion = h + 2 where personal_id = uno;
  perform pg_temp.falta('a', h + 1, h + 5, array[h + 1]);
  assert pg_temp.guardia('a', h + 1) #>> '{suplente,id}' = uno::text and pg_temp.guardia('a', h + 1) -> 'corta' = 'false';
  assert pg_temp.falla(format(q, h + 3, uno)) ->> 'pista' = 'fuera_de_su_rotacion', 'ya habrá terminado';
  assert pg_temp.guardia('a', h + 3) -> 'suplente' = 'null' and pg_temp.guardia('a', h + 3) -> 'corta' = 'true';
  -- Le acortan la rotación: deja de contar y se ve que falta gente. Si se la regresan, vuelve.
  update public.residentes set fin_rotacion = h where personal_id = uno;
  assert pg_temp.guardia('a', h + 1) -> 'suplente' = 'null' and pg_temp.guardia('a', h + 1) -> 'corta' = 'true', pg_temp.guardia('a', h + 1)::text;
  update public.residentes set fin_rotacion = h + 2 where personal_id = uno;
  assert pg_temp.guardia('a', h + 1) #>> '{suplente,id}' = uno::text and pg_temp.guardia('a', h + 1) -> 'corta' = 'false';
  -- Antes de su primer día tampoco; con una rotación anterior que sí cubre ese día, sí; anulada, no.
  update public.residentes set inicio_rotacion = h + 2, fin_rotacion = h + 30 where personal_id = uno;
  assert pg_temp.guardia('a', h + 1) -> 'suplente' = 'null';
  insert into public.rotaciones_residente (unidad_id, servicio_id, residente_id, inicio, fin) values (pg_temp.k('ua'), pg_temp.k('sa'), uno, h - 9, h + 1);
  assert pg_temp.guardia('a', h + 1) #>> '{suplente,id}' = uno::text;
  update public.rotaciones_residente set anulado_en = now() where residente_id = uno;
  assert pg_temp.guardia('a', h + 1) -> 'suplente' = 'null';
  -- De planta, sin fechas: cualquier día.
  update public.residentes set rotante = false, inicio_rotacion = null, fin_rotacion = null where personal_id = uno;
  perform app.fn_suplente_de_guardia(h + 3, uno);
  assert pg_temp.guardia('a', h + 3) #>> '{suplente,id}' = uno::text;
  -- Quitarlo siempre se puede. Lo del vecino, ni se ve ni se toca.
  update public.residentes set rotante = true, inicio_rotacion = h - 9, fin_rotacion = h where personal_id = uno;
  perform app.fn_suplente_de_guardia(h + 3, null);
  perform pg_temp.soy('vera');
  assert pg_temp.falla(format(q, b + 1, uno)) ->> 'codigo' = 'P0002';
  assert pg_temp.suplente('b', b - 1) = pg_temp.k('res-b1') and pg_temp.suplente('a', h + 1) = uno;
  assert not app.rota_ese_dia(pg_temp.k('sb'), uno, h);
end $$;
do $$ begin raise notice '1450: el suplente, en su rotación ✓'; end $$;
rollback;
