-- 1510 · «Programar sin protocolo quirúrgico» (1509, de Piso) llega a «Mi servicio»: a la cola, con quién y qué faltaba; se programa,
-- se desprograma, se suspende y se reprograma. También a quien ya se operó y sigue «En evolución», sin tocar su primera cirugía.
-- Con dos hospitales (lib/quirofano_dos_personas.sql): Ana, jefa en A, y Carla, la vecina, en B. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql
\ir lib/egreso_con_cirugia.sql
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ua'), pg_temp.k('sa'),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('ua') and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from app.lunes_de(pg_temp.dia('ua')) l;

create function pg_temp.item(n text, pestana text default 'piso') returns jsonb language sql as $$
  select i from jsonb_array_elements(app.ms_cola() -> pestana) i
   where coalesce(i ->> 'estanciaId', i #>> '{ref,id}')::uuid = pg_temp.t('e-' || n) $$;
create function pg_temp.pon(n text, d integer, h text default 'a', e integer default 1) returns jsonb language sql as $$
  select app.fn_ms_programar('estancia', pg_temp.t('e-' || n), pg_temp.t('propia-' || h), pg_temp.dia('u' || h) + d, 'matutino', e::smallint,
    p_codigos => '{"procedimiento_cie9": "79.35", "procedimiento_texto": "Segunda ficticia", "diagnostico_cie10": "S72.0"}') $$;
create function pg_temp.textos(r jsonb) returns text language sql as $$
  select coalesce(string_agg(x ->> 'texto', ' / '), '') from jsonb_array_elements(r -> 'avisos') x $$;
create function pg_temp.insignia(n text) returns text language sql as $$
  select string_agg(estado, ',') from app.estados_material('{}', array[pg_temp.t('e-' || n)]) $$;
create function pg_temp.viva(n text) returns uuid language sql security definer as $$
  select p.id from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
   where c.estancia_id = pg_temp.t('e-' || n) and p.liberada_en is null and c.estado = 'programada' $$;
create function pg_temp.como_esta(n text) returns text language sql security definer as $$
  select e.estado || '|' || (select string_agg(c.estado || ':' || coalesce(c.procedimiento_planeado_texto, '-'), ' ' order by c.creado_en, c.id)
                               from public.cirugias c where c.estancia_id = e.id)
    from public.estancias e where e.id = pg_temp.t('e-' || n) $$;
-- «op» ya se operó y sigue en evolución; «nuevo» apenas ingresó; «w» es de la vecina.
select pg_temp.interna('op'), pg_temp.interna('nuevo'), pg_temp.interna('piel'), pg_temp.interna('grave'), pg_temp.interna('w', 'b');
reset role;
set local session_replication_role = replica;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_cie9,
                             procedimiento_planeado_texto, diagnostico_cie10, creado_en)
  select pg_temp.k('cx-' || n), e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada', '79.35', 'Primera ficticia', 'S72.0', now() - interval '1 day'
    from unnest(array['op', 'w']) n join public.estancias e on e.id = pg_temp.t('e-' || n);
update public.estancias set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Vigilancia posquirúrgica',
                            requiere_material = false, requiere_material_en = now() - interval '2 days'
 where id in (pg_temp.t('e-op'), pg_temp.t('e-w'));
set local session_replication_role = origin;
grant execute on all functions in schema pg_temp to public;
grant all on t to public;

set local role authenticated;
do $$
declare
  i jsonb;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  -- 1. Sin el permiso, como antes: no sale en la cola ni se programa.
  assert pg_temp.item('op') is null and pg_temp.item('nuevo') is null;
  assert pg_temp.falla($q$select pg_temp.pon('op', 1)$q$) ->> 'pista' = 'protocolo', pg_temp.falla($q$select pg_temp.pon('op', 1)$q$)::text;

  -- 2. El operado, con el permiso: en la cola dice quién y qué faltaba, sin motivo, y que ya lleva una.
  perform app.fn_programar_directo(pg_temp.t('e-op'), gen_random_uuid());
  i := pg_temp.item('op');
  assert i #>> '{sinProtocolo,quien}' = 'Ana' and i #> '{sinProtocolo,motivo}' = 'null'
         and jsonb_array_length(i #> '{sinProtocolo,falta}') > 0 and i -> 'detenido' = 'null', coalesce(i::text, 'no está');
  assert i -> 'cirugiasPrevias' = '1' and (i ->> 'subidaEn')::timestamptz > now() - interval '1 minute', i::text;
  assert (i #> '{protocolo,completo}') = 'false' and (i #> '{protocolo,falta}') @> (i #> '{sinProtocolo,falta}'), i::text;
  -- Lo contestado para la primera no contesta por la segunda: se dice, en la cola, en la insignia y al programar, sin detener.
  assert i ->> 'material' = 'sin_contestar' and pg_temp.insignia('op') = 'sin_contestar', pg_temp.insignia('op') || i::text;
  -- Se programa sin volver a confirmar; la primera no se toca y sigue «En evolución».
  r := pg_temp.pon('op', 1);
  assert pg_temp.textos(r) like '%Falta decir si lleva material.%', r::text;
  assert pg_temp.como_esta('op') = 'en_evolucion|realizada:Primera ficticia programada:Segunda ficticia', pg_temp.como_esta('op');
  assert pg_temp.item('op') is null, 'programada ya no está en la cola';
  -- Desprogramarla la regresa a la cola, y se puede volver a poner.
  perform app.fn_ms_desprogramar(pg_temp.viva('op'));
  i := pg_temp.item('op');
  assert i #>> '{sinProtocolo,quien}' = 'Ana', coalesce(i::text, 'no está');
  -- Elegido o contestado que no lleva, ya no se dice.
  perform app.fn_material_no_requiere(pg_temp.t('e-op'));
  assert pg_temp.item('op') ->> 'material' = 'no_requiere' and pg_temp.insignia('op') = 'no_requiere', pg_temp.insignia('op');
  r := pg_temp.pon('op', 2);
  assert pg_temp.textos(r) not like '%material%', r::text;
  assert (select count(*) from public.solicitudes_material m where m.estancia_id = pg_temp.t('e-op')) = 0, 'nada se pide solo';
  assert pg_temp.como_esta('op') = 'en_evolucion|realizada:Primera ficticia programada:Segunda ficticia', pg_temp.como_esta('op');

  -- 3. Quien apenas ingresó. Sin material elegido se programa y se avisa.
  perform app.fn_requiere_material(pg_temp.t('e-nuevo'), true, '{"material": null}', gen_random_uuid());
  perform app.fn_programar_directo(pg_temp.t('e-nuevo'), gen_random_uuid());
  i := pg_temp.item('nuevo');
  assert i ->> 'material' = 'falta_pedir' and i -> 'detenido' = 'null' and i -> 'cirugiasPrevias' = '0', coalesce(i::text, 'no está');
  -- En la colegiada se sigue exigiendo completo.
  r := pg_temp.falla(format('select app.fn_mesa_apartar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint)',
         pg_temp.t('e-nuevo'), pg_temp.t('sala-a'), pg_temp.dia('ua') + 1));
  assert r ->> 'pista' = 'protocolo', r::text;
  r := pg_temp.pon('nuevo', 1, 'a', 2);
  assert pg_temp.textos(r) like '%Falta elegir el material.%', r::text;
  assert pg_temp.como_esta('nuevo') = 'programado|programada:Segunda ficticia', pg_temp.como_esta('nuevo');

  -- 4. La vecina no los ve ni los programa; con lo suyo, igual.
  perform pg_temp.soy('carla');
  assert pg_temp.item('op') is null and pg_temp.item('nuevo') is null and pg_temp.item('w') is null;
  assert pg_temp.no_la_ve(format('select app.fn_ms_programar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint)',
           pg_temp.t('e-piel'), pg_temp.t('propia-b'), pg_temp.dia('ub') + 1));
  perform app.fn_programar_directo(pg_temp.t('e-w'), gen_random_uuid());
  assert pg_temp.item('w') #>> '{sinProtocolo,quien}' = 'Carla' and pg_temp.item('w') -> 'cirugiasPrevias' = '1';
  perform pg_temp.pon('w', 1, 'b');
  assert pg_temp.como_esta('w') = 'en_evolucion|realizada:Primera ficticia programada:Segunda ficticia', pg_temp.como_esta('w');
end $$;
reset role;

-- 5. Suspendida: sale en «Suspendidas» con su paciente, sin que la detenga el protocolo, y se reprograma.
-- 5 y 6. Suspendida, sale en «Suspendidas» con su paciente y se reprograma. Una detención de Piso puesta después del permiso sí detiene.
insert into public.pendientes (id, unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
  select pg_temp.k('prog'), e.unidad_id, e.servicio_id, e.id, 'programar_cirugia', 'regla', 'prog_prueba', '{"condicion": "listo", "motivos": []}'
    from public.estancias e where e.id = pg_temp.t('e-piel');
set local role authenticated;
do $$
declare i jsonb;
begin
  perform pg_temp.soy('ana');
  perform app.fn_suspender((select p.cirugia_id from public.programaciones_quirofano p where p.id = pg_temp.viva('op')), 'suspendida', 'falta_insumos');
  assert pg_temp.item('op') is null;
  i := pg_temp.item('op', 'suspendidas');
  assert i -> 'detenido' = 'null' and i #>> '{sinProtocolo,quien}' = 'Ana', coalesce(i::text, 'no está');
  perform app.fn_ms_reprogramar((i #>> '{ref,id}')::uuid, pg_temp.t('propia-a'), pg_temp.dia('ua') + 3, 'matutino', 1::smallint);
  assert pg_temp.como_esta('op') = 'en_evolucion|realizada:Primera ficticia programada:Segunda ficticia', pg_temp.como_esta('op');

  perform app.fn_programar_directo(pg_temp.t('e-piel'), gen_random_uuid());
  assert pg_temp.item('piel') -> 'detenido' = 'null';
  perform app.fn_detener_programar(pg_temp.k('prog'), 'piel_infeccion', 'Herida ficticia', gen_random_uuid());
  assert pg_temp.item('piel') #>> '{detenido,titulo}' = 'Detenido'
         and pg_temp.item('piel') #>> '{detenido,detalle}' = 'Piel o infección en el sitio: Herida ficticia', coalesce(pg_temp.item('piel')::text, 'no está');
  assert pg_temp.falla($q$select pg_temp.pon('piel', 4)$q$) ->> 'pista' = 'protocolo';

  -- 7. Quien se pone grave después del permiso tampoco se programa con fecha: se dice y se pide como urgencia. Si mejora, sigue igual.
  perform app.fn_programar_directo(pg_temp.t('e-grave'), gen_random_uuid());
  perform app.fn_marcar_grave(pg_temp.t('e-grave'), true, 'Choque ficticio');
  assert pg_temp.item('grave') #>> '{detenido,detalle}' = 'Está grave: su cirugía se pide como urgencia', coalesce(pg_temp.item('grave')::text, 'no está');
  assert pg_temp.falla($q$select pg_temp.pon('grave', 4)$q$) ->> 'pista' = 'protocolo';
  perform app.fn_marcar_grave(pg_temp.t('e-grave'), false);
  assert pg_temp.item('grave') -> 'detenido' = 'null', coalesce(pg_temp.item('grave')::text, 'no está');
end $$;
reset role;

do $$
begin
  assert not has_function_privilege('authenticated', 'app.juicio_para_programar(public.estancias)', 'execute')
         and not has_function_privilege('authenticated', 'app.cirugias_previas(public.estancias)', 'execute'), 'son piezas internas';
end $$;
rollback;
