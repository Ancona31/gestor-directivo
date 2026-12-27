-- 1567 · «Reprogramar» desde la mesa de la colegiada, con dos hospitales y dos servicios (lib/quirofano_mover.sql): Ana
-- (Ortopedia) modera y es jefa; Dani es jefe de Cirugía General, sin moderar; Carla, la vecina. La cola de la mesa trae las
-- suspendidas de la misma lista; de otro servicio, solo las subidas y sin la causa; apartarla la reprograma y deshacer la
-- regresa a suspendida; si algo la detiene se dice qué. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(pg_temp.dia('u' || h))) y (l);

-- De Ortopedia: o1 (en su sala propia) y o2 (en la de la colegiada). De la vecina: v1. De Cirugía General: g1 (subida) y g2.
insert into t select 'o' || n, pg_temp.externa('a', n, '47.09', 'De prueba') from generate_series(1, 2) n;
insert into t values ('v1', pg_temp.externa('b', 1, '47.09', 'De prueba'));
do $$
declare v_pa uuid; v_cx uuid; u uuid := pg_temp.k('ua'); s uuid := pg_temp.k('sc'); p record; e uuid;
begin
  for n in 1..2 loop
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
  -- Una internada de Ortopedia con su protocolo completo.
  perform pg_temp.soy('ana');
  e := (app.fn_ingresar_paciente(gen_random_uuid(), 'Internada Ficticia', 'urgencias', p_nss => '9801472001', p_agregado => '1M1990OR',
         p_diagnostico_cie10 => 'S52.5', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo', p_sin_alergias_conocidas => true,
         p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  perform app.fn_capturar_laboratorios(p_estancia => e, p_hb => 13.1, p_tp_seg => 12, p_plaquetas => 240000, p_tomado_en => now());
  perform app.fn_capturar_valoracion(p_estancia => e, p_tipo => 'vpa', p_resultado => 'apto');
  for p in select id from public.pendientes where estancia_id = e and estado = 'abierto' and tipo in ('ecg', 'rx_lesion', 'rx_torax') loop
    perform app.fn_decidir_pendiente(p.id, 'hecho');
  end loop;
  perform pg_temp.guardar('e1', e);
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto)
    select x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'piso', '47.09', 'De prueba' from public.estancias x where x.id = e returning id into e;
  perform pg_temp.guardar('p1', e);
end $$;

create function pg_temp.pon(c text, d integer, turno text, e integer, visto text default '{"lugar": null}', clave text default null,
                            h text default 'a', minutos text default 'null') returns text language sql stable as $$
  select format('select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, %L, %s::smallint, false, %s, false, %L, %L)',
    pg_temp.t(c), pg_temp.t('sala-' || h), pg_temp.dia('u' || h) + d, turno, e, minutos, pg_temp.k(clave), visto) $$;
create function pg_temp.quita(r jsonb, deshacer jsonb default null, clave text default null) returns text language sql stable as $$
  select format('select app.fn_mesa_liberar(%L, null, %L, %L, %L)', r ->> 'programacion_id', (r -> 'quedo') - 'tiempo', pg_temp.k(clave), deshacer) $$;
-- Su renglón en la cola de la mesa de quien la abre.
create function pg_temp.fila(c text) returns jsonb language sql as $$
  select x from jsonb_array_elements(app.mesa_cola(null)) x where x #>> '{ref,id}' = pg_temp.t(c)::text $$;
create function pg_temp.como_esta(c text) returns jsonb language sql security definer as $$
  select jsonb_build_object('cirugia', to_jsonb(x) - '{version,actualizado_en}'::text[],
    'suspension', (select jsonb_agg(to_jsonb(s) - '{version,actualizado_en}'::text[] order by s.id) from public.cirugia_suspensiones s where s.cirugia_id = x.id),
    'paciente', (select jsonb_build_array(e.estado, (select count(*) from public.cirugias y where y.estancia_id = e.id)) from public.estancias e where e.id = x.estancia_id),
    'pendientes', (select jsonb_agg(jsonb_build_array(p.tipo, p.descripcion, p.datos) order by p.tipo, p.descripcion) from public.pendientes p
                    where p.estancia_id = x.estancia_id and p.estado = 'abierto'))
    from public.cirugias x where x.id = pg_temp.t(c) $$;
create function pg_temp.suspende(c text) returns jsonb language plpgsql as $$
begin
  perform app.fn_suspender(pg_temp.t(c), 'suspendida', 'falta_insumos', 'Detalle ficticio', 'Conseguir la placa');
  return pg_temp.como_esta(c);
end $$;
create function pg_temp.hoy() returns date language sql security definer as $$ select app.hoy_de_la_unidad(pg_temp.k('ua')) $$;
create function pg_temp.causa() returns text language sql security definer as $$ select app.causa_texto('falta_insumos') $$;
create function pg_temp.suya(c text) returns text language sql as $$
  select x ->> 'colegiada' from jsonb_array_elements(app.cola_suspendidas()) x where x ->> 'cirugia_id' = pg_temp.t(c)::text $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  r jsonb; r1 jsonb; f jsonb; h jsonb; c text; a uuid;
begin
  -- Se les da lugar y se suspenden.
  perform pg_temp.soy('dani');
  perform app.fn_mesa_subir('cirugia', pg_temp.t('g1'), true);
  execute pg_temp.pon('g1', 0, 'matutino', 1, minutos => '75');
  execute pg_temp.pon('g2', 0, 'matutino', 2);
  perform pg_temp.suspende('g' || n) from generate_series(1, 2) n;
  perform pg_temp.soy('ana');
  perform app.fn_ms_programar('cirugia', pg_temp.t('o1'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint, p_festivo_ok => true);
  execute pg_temp.pon('o2', 0, 'vespertino', 1);
  execute pg_temp.pon('p1', 0, 'vespertino', 2);
  perform pg_temp.suspende(x) from unnest(array['o1', 'o2', 'p1']) x;
  perform pg_temp.soy('carla');
  execute pg_temp.pon('v1', 0, 'matutino', 1, h => 'b');
  perform pg_temp.suspende('v1');

  -- Dónde se reprograma: la que estaba en la sala propia, ahí; las otras, en la mesa.
  assert pg_temp.suya('v1') = 'true' and pg_temp.suya('g1') is null;
  perform pg_temp.soy('ana');
  assert pg_temp.suya('o1') = 'false' and pg_temp.suya('o2') = 'true' and pg_temp.suya('p1') = 'true' and pg_temp.suya('g1') is null;

  -- La cola del jefe: las dos suyas, con la causa, lo que falta y el tiempo que tenía.
  perform pg_temp.soy('dani');
  f := pg_temp.fila('g1');
  assert f #>> '{ref,tipo}' = 'cirugia' and f ->> 'duracionMin' = '75' and (f #>> '{protocolo,completo}')::boolean and f ->> 'codigo' = '47.09'
     and f #>> '{suspendida,causa}' ilike '%' || pg_temp.causa() and f #>> '{suspendida,falta}' = 'Conseguir la placa'
     and f #>> '{suspendida,fecha}' = pg_temp.hoy()::text, f::text;
  assert pg_temp.fila('g2') is not null and pg_temp.fila('o2') is null and pg_temp.fila('v1') is null;
  -- Quien modera: de otro servicio, solo la subida y sin la causa; las de su servicio, completas.
  perform pg_temp.soy('ana');
  f := pg_temp.fila('g1');
  assert f -> 'suspendida' = jsonb_build_object('fecha', pg_temp.hoy(), 'causa', null, 'falta', null)
     and f::text not like '%Conseguir%' and f::text not like '%Detalle%', f::text;
  assert pg_temp.fila('g2') is null and pg_temp.fila('v1') is null and pg_temp.no_la_ve(pg_temp.pon('g2', 1, 'matutino', 1));
  f := pg_temp.fila('p1');
  assert f #>> '{ref,tipo}' = 'cirugia' and f #>> '{suspendida,falta}' = 'Conseguir la placa' and (f #>> '{protocolo,completo}')::boolean, f::text;
  assert pg_temp.fila('e1') is null and (select count(*) from jsonb_array_elements(app.mesa_cola(null)) x where x ? 'suspendida') = 4;
  -- La lista del servicio no cambió para nadie más.
  assert (select count(*) from jsonb_array_elements(app.cola_suspendidas())) = 3;

  -- Apartarla la reprograma: la misma cirugía, su suspensión resuelta con el lugar nuevo y el tiempo que tenía. Repetido, igual.
  h := pg_temp.como_esta('g1');
  execute pg_temp.pon('g1', 1, 'matutino', 1, clave => 'r1') into r;
  r1 := r;
  a := (r ->> 'programacion_id')::uuid;
  f := pg_temp.como_esta('g1');
  assert r -> 'antes' = jsonb_build_object('lugar', null, 'suspension_id', h #> '{suspension,0,id}') and pg_temp.min(a) = 75
     and pg_temp.esta(a) = '+1 matutino 1' and pg_temp.vivas(pg_temp.t('g1')) = 1, r::text;
  assert f #>> '{cirugia,estado}' = 'programada' and f #>> '{suspension,0,reprogramada_en_id}' = a::text and f #>> '{suspension,0,resuelta_en}' is not null, f::text;
  assert pg_temp.fila('g1') is null;
  execute pg_temp.pon('g1', 1, 'matutino', 1, clave => 'r1') into r;
  assert (r ->> 'repetido')::boolean and r ->> 'programacion_id' = a::text and r -> 'antes' = r1 -> 'antes' and pg_temp.vivas(pg_temp.t('g1')) = 1, r::text;
  -- Dani la veía suspendida: se le dice dónde está y quién, y no se duplica.
  perform pg_temp.soy('dani');
  assert pg_temp.choca(pg_temp.pon('g1', 2, 'matutino', 1)) = '+1 matutino 1|Ana' and pg_temp.vivas(pg_temp.t('g1')) = 1;
  -- Dani la mueve: Ana ya no la deshace. Con lo que hay ahora, sí: queda suspendida como estaba, y otra vez en la lista.
  execute format('select app.fn_mesa_mover(%L, null, %L, %L, ''vespertino'', 1::smallint, false, false, %L)', a, pg_temp.t('sala-a'),
                 pg_temp.dia('ua') + 1, (r1 -> 'quedo') - 'tiempo') into r;
  perform pg_temp.soy('ana');
  assert pg_temp.choca(pg_temp.quita(r1, r1 -> 'antes')) = '+1 vespertino 1|Dani', pg_temp.choca(pg_temp.quita(r1, r1 -> 'antes'));
  execute pg_temp.quita(r, r1 -> 'antes', 'd1') into f;
  assert pg_temp.como_esta('g1') = h and pg_temp.fila('g1') is not null and pg_temp.esta(a) = 'cola', pg_temp.como_esta('g1')::text;
  -- Volverla a la cola sin deshacer la deja en la cola, no suspendida.
  execute pg_temp.pon('g1', 1, 'matutino', 1) into r;
  execute pg_temp.quita(r);
  assert pg_temp.como_esta('g1') #>> '{cirugia,estado}' = 'en_cola' and not pg_temp.fila('g1') ? 'suspendida';
  -- Aquella suspensión ya no se regresa con el «antes» de otro guardado.
  execute pg_temp.pon('g1', 1, 'matutino', 1) into r;
  assert r -> 'antes' = '{"lugar": null}', r::text;

  -- La internada: la misma cirugía, no otra; deshacer la deja como estaba.
  h := pg_temp.como_esta('p1');
  execute pg_temp.pon('p1', 2, 'matutino', 1) into r;
  assert pg_temp.vivas(pg_temp.t('p1')) = 1 and pg_temp.como_esta('p1') #>> '{paciente,1}' = '1', pg_temp.como_esta('p1')::text;
  execute pg_temp.quita(r, r -> 'antes');
  assert pg_temp.como_esta('p1') = h, h || E'\n' || pg_temp.como_esta('p1');
  -- Al proponer espacios también se reprograma.
  r := app.fn_mesa_apartar_lote(jsonb_build_array(jsonb_build_object('ref_tipo', 'cirugia', 'ref_id', pg_temp.t('o2'), 'sala_id', pg_temp.t('sala-a'),
         'fecha', pg_temp.dia('ua') + 2, 'turno', 'vespertino', 'espacio', 1, 'visto', '{"lugar": null}'::jsonb)), pg_temp.k('l1'));
  assert pg_temp.como_esta('o2') #>> '{suspension,0,reprogramada_en_id}' = r #>> '{programaciones,0,programacion_id}', r::text;
end $$;

-- Si algo la detiene: sale con lo que falta, no se aparta y sigue suspendida.
reset role;
update public.solicitudes_externa set vpo_fecha = current_date - 900 where cirugia_id = pg_temp.t('o1');
update public.estancias set egreso_en = now(), egreso_tipo = 'alta', egreso_medio = 'propios_medios' where id = pg_temp.t('e1');
set local role authenticated;
do $$
declare f jsonb; h jsonb;
begin
  perform pg_temp.soy('ana');
  f := pg_temp.fila('o1');
  assert f #> '{protocolo,falta}' = '["Valoración preoperatoria"]' and not (f #>> '{protocolo,completo}')::boolean, f::text;
  h := pg_temp.como_esta('o1');
  assert pg_temp.choca(pg_temp.pon('o1', 3, 'matutino', 1)) = 'P0001|protocolo' and pg_temp.como_esta('o1') = h;
  f := pg_temp.fila('p1');
  assert f #> '{protocolo,falta}' = '["Ya salió del censo"]' and not (f #>> '{protocolo,completo}')::boolean, f::text;
  assert pg_temp.choca(pg_temp.pon('p1', 3, 'matutino', 1)) like 'P000%', pg_temp.choca(pg_temp.pon('p1', 3, 'matutino', 1));
end $$;

-- La vecina: ni la ve ni la toca; la suya la reprograma y la deshace, con la protección apagada. Con la suspensión de otra, no.
do $$
declare r jsonb; h jsonb; o uuid;
begin
  perform pg_temp.soy('ana');
  assert pg_temp.no_la_ve(pg_temp.pon('v1', 3, 'matutino', 1));
  perform pg_temp.soy('carla');
  assert (select jsonb_agg(x #>> '{ref,id}') from jsonb_array_elements(app.mesa_cola(null)) x) = jsonb_build_array(pg_temp.t('v1'));
  assert pg_temp.no_la_ve(pg_temp.pon('o1', 3, 'matutino', 1, h => 'b')) and pg_temp.no_la_ve(pg_temp.pon('p1', 3, 'matutino', 1, h => 'b'));
  h := pg_temp.como_esta('v1');
  execute pg_temp.pon('v1', 1, 'matutino', 1, null, h => 'b') into r;
  assert pg_temp.como_esta('v1') #>> '{suspension,0,reprogramada_en_id}' = r ->> 'programacion_id', r::text;
  o := (pg_temp.como_esta('o1') #>> '{suspension,0,id}')::uuid;
  assert o is not null and pg_temp.choca(pg_temp.quita(r, jsonb_build_object('suspension_id', o))) = 'P0001|estado', 'la suspensión de la vecina';
  assert not (r ->> 'protegido')::boolean, r::text;
  execute pg_temp.quita(r, r -> 'antes');
  assert pg_temp.como_esta('v1') = h, h || E'\n' || pg_temp.como_esta('v1');
end $$;
rollback;
