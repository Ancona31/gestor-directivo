-- 1579 · «Mi servicio» lee solo a quien cambió. Tras cada tipo de guardado, lo que se veía más la lectura corta es lo mismo que la
-- lectura completa. Dos hospitales con zonas distintas: Ana (jefa) en A y Carla (jefa) en B. Todo ficticio.
--  1. Permisos y forma. 2. Un solo cuerpo. 3. Cada guardado. 4. La vecina.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/programar_por_hora.sql
\ir lib/egreso_con_cirugia.sql
update public.unidades set zona_horaria = 'America/Tijuana' where id = pg_temp.k('ub');

create function pg_temp.entra(h text) returns void language sql as $$ select pg_temp.soy(case h when 'a' then 'ana' else 'carla' end) $$;
create function pg_temp.lunes(h text) returns date language sql as $$
  select app.lunes_de(case when current_setting('app.esta_semana', true) = h then app.hoy_de_la_unidad(pg_temp.k('u' || h)) else pg_temp.dia('u' || h) end) $$;
create function pg_temp.completa(h text) returns jsonb language sql as $$
  select jsonb_build_object('cola', app.ms_cola(), 'semana', app.ms_semana(pg_temp.lunes(h))) $$;

-- Lo que oye quien mira, como llega a su pantalla: lo de su servicio y lo de todo su hospital, de las clases de Mi servicio
-- (CLASES_DE en src/lib/en-vivo/por-cambios.ts).
create function pg_temp.oye(h text) returns table (clase text, sujeto uuid, dia date) language sql as $$
  select distinct c.clase, nullif(c.sujeto, c.servicio_id), c.dia from privado.registro_cambios c
   where c.unidad_id = pg_temp.k('u' || h) and (c.alcance = 'hospital' or c.alcance = 'servicio' and c.servicio_id = pg_temp.k('s' || h))
     and c.clase = any ('{cirugia,sala,junta,paciente,pendiente,estudio,material,guardia,ajuste,atencion}') $$;

-- Lo que hace la pantalla con lo leído (src/lib/dominio/quirofano/mi-servicio/unos.ts). null: no alcanza, se lee completo.
create function pg_temp.unir(v jsonb, r jsonb) returns jsonb language plpgsql as $$
declare
  ids jsonb := r -> 'ids';
  c jsonb := '{}';
  s jsonb := v -> 'semana';
  n jsonb := r -> 'semana';
  k text;
  lista jsonb;
  d1 text := n #>> '{dias,0}';
  d2 text := n #>> '{dias,-1}';
begin
  if r ->> 'hoy' <> s ->> 'hoy' then
    return null;
  end if;
  foreach k in array array['piso', 'externa', 'suspendidas'] loop
    select coalesce(jsonb_agg(x order by x -> 'ref' ->> 'id'), '[]') into lista from (
      select case k when 'piso' then x || jsonb_build_object('relojHoras', r -> 'relojes' -> (x -> 'ref' ->> 'id')) else x end as x
        from jsonb_array_elements(v -> 'cola' -> k) x where not ids ? (x -> 'ref' ->> 'id')
      union all select x from jsonb_array_elements(r -> 'cola' -> k) x) y;
    if k <> 'piso' then
      if (select coalesce(jsonb_agg(x -> 'ref' -> 'id' order by x -> 'ref' ->> 'id'), '[]') from jsonb_array_elements(lista) x)
         <> (select coalesce(jsonb_agg(o order by o), '[]') from jsonb_array_elements_text(r -> 'orden' -> k) o) then
        return null;
      end if;
      select coalesce(jsonb_agg(x order by o), '[]') into lista
        from jsonb_array_elements(lista) x join jsonb_array_elements_text(r -> 'orden' -> k) with ordinality z (id, o) on z.id = x -> 'ref' ->> 'id';
    end if;
    c := c || jsonb_build_object(k, lista);
  end loop;
  if jsonb_typeof(n) = 'object' then
    foreach k in array array['zona', 'servicio', 'reglas', 'salas', 'faseJunta', 'ciclos', 'puedeProgramar', 'lunes'] loop
      if n -> k is distinct from s -> k then
        return null;
      end if;
    end loop;
    foreach k in array array['turnos', 'franjaColegiada', 'fueraDeTurno'] loop
      select coalesce(jsonb_agg(x order by g, o), '[]') into lista from (
        select x, o, case when x ->> 'fecha' < d1 then 1 else 3 end as g from jsonb_array_elements(s -> k) with ordinality z (x, o) where x ->> 'fecha' not between d1 and d2
        union all select x, o, 2 from jsonb_array_elements(n -> k) with ordinality z (x, o)) y;
      s := s || jsonb_build_object(k, lista);
    end loop;
    foreach k in array array['festivos', 'publicados'] loop
      s := s || jsonb_build_object(k, (select coalesce(jsonb_object_agg(x.key, x.value), '{}') from jsonb_each(s -> k) x where x.key not between d1 and d2) || (n -> k));
    end loop;
  end if;
  return jsonb_build_object('cola', c, 'semana', s);
end $$;
-- La cola de Piso la ordena la pantalla: aquí, por id.
create function pg_temp.normal(v jsonb) returns jsonb language sql as $$
  select jsonb_set(v, '{cola,piso}', (select coalesce(jsonb_agg(x order by x -> 'ref' ->> 'id'), '[]') from jsonb_array_elements(v #> '{cola,piso}') x)) $$;

create temp table visto (h text primary key, v jsonb);
create temp table pasos (h text, que text, como text, dias int);
create function pg_temp.ve(text) returns jsonb language sql as $$ select v from visto where h = $1 $$;
-- Compara y deja lo nuevo como lo que se ve. `cambia`: el guardado debe notarse en la lectura completa.
create function pg_temp.paso(h text, que text, como text default 'corta', cambia boolean default true) returns void language plpgsql as $$
declare
  otra text := case h when 'a' then 'b' else 'a' end;
  antes jsonb := (select v from visto x where x.h = paso.h);
  ahora jsonb;
  ids uuid[];
  dias date[];
  r jsonb;
  junto jsonb;
  salio text := 'corta';
begin
  perform set_config('app.que', h || ': ' || que, true);
  assert not exists (select from pg_temp.oye(otra)), format('%s: %s: lo oye el otro hospital', h, que);
  perform pg_temp.entra(h);
  ahora := pg_temp.normal(pg_temp.completa(h));
  assert not cambia or ahora <> antes, format('%s: %s: no cambió nada de lo que se ve', h, que);
  select array_agg(distinct x.sujeto) filter (where x.sujeto is not null), array_agg(distinct x.dia) filter (where x.dia is not null) into ids, dias from pg_temp.oye(h) x;
  if not exists (select from pg_temp.oye(h)) then
    assert ahora = antes, format('%s: %s: cambió y nadie lo oye', h, que);
    salio := 'nada';
  elsif exists (select from pg_temp.oye(h) x where x.clase in ('sala', 'junta', 'guardia', 'ajuste', 'atencion') or x.sujeto is null
                  -- Una cirugía sin internamiento se anota también como «paciente» sin decir de quién (1551): la cirugía sí lo dice.
                  and not (x.clase = 'paciente' and exists (select from pg_temp.oye(h) y where y.clase = 'cirugia' and y.sujeto is not null))) then
    salio := 'completa';
  else
    r := app.ms_renglones(ids, pg_temp.lunes(h), dias);
    junto := pg_temp.unir(antes, r);
    if junto is null then
      salio := 'completa';
    else
      assert junto = ahora, format(e'%s: %s: la corta no trae lo mismo\n%s', h, que, (
        select string_agg(format(e'%s\n  corta: %s\n  completa: %s', k, x, y), e'\n') from (
          select 'cola.' || j.key as k, left(j.value::text, 3000) as x, left((ahora -> 'cola' -> j.key)::text, 3000) as y from jsonb_each(junto -> 'cola') j where j.value <> ahora -> 'cola' -> j.key
          union all select 'semana.' || j.key, left(j.value::text, 1500), left((ahora -> 'semana' -> j.key)::text, 1500) from jsonb_each(junto -> 'semana') j where j.value is distinct from ahora -> 'semana' -> j.key) z));
    end if;
  end if;
  assert salio = como, format('%s: %s: fue %s y se esperaba %s: %s', h, que, salio, como, (select string_agg(x::text, ' ') from pg_temp.oye(h) x));
  insert into pasos values (h, que, salio, jsonb_array_length(r #> '{semana,dias}'));
  update visto x set v = ahora where x.h = paso.h;
  delete from privado.registro_cambios;
end $$;

-- ── 1. Permisos y forma ──────────────────────────────────────────────────────────
do $$
declare f text; q text; r jsonb;
begin
  foreach f in array array['app.cola_piso_de(uuid[])', 'app.suspendidas_de(uuid, uuid, uuid[])', 'app.ms_cola_de(uuid[])', 'app.ms_renglones(uuid[], date, date[])'] loop
    foreach q in array array['anon', 'authenticated', 'service_role'] loop
      assert has_function_privilege(q, f, 'execute') = (q = 'authenticated' and f like '%renglones%'), q || ' ' || f;
    end loop;
  end loop;
  perform pg_temp.entra('a');
  foreach q in array array['''{}'', ''2027-01-04''', 'null, ''2027-01-04''', 'array[null::uuid], ''2027-01-04''', 'array_fill(gen_random_uuid(), array[51]), ''2027-01-04''',
                           'array[gen_random_uuid()], ''2027-01-05''', 'array[gen_random_uuid()], null', 'array[gen_random_uuid()], ''2027-01-04'', array_fill(''2027-01-04''::date, array[51])'] loop
    assert pg_temp.falla('select app.ms_renglones(' || q || ')') ->> 'codigo' = '22023', q;
  end loop;
  -- Uno que no existe: nada, y sin semana.
  r := app.ms_renglones(array[gen_random_uuid()], '2027-01-04');
  assert r -> 'cola' = '{"piso": [], "externa": [], "suspendidas": []}' and r -> 'semana' = 'null' and r ->> 'cursor' is not null, r::text;
  -- Un día de otra semana no cuenta.
  assert app.ms_renglones(array[gen_random_uuid()], '2027-01-04', '{2027-01-03,2027-01-11}') -> 'semana' = 'null';
  assert app.ms_renglones(array[gen_random_uuid()], '2027-01-04', '{2027-01-09,2027-01-07}') #> '{semana,dias}' = '["2027-01-07", "2027-01-08", "2027-01-09"]';
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
  assert pg_temp.falla('select app.ms_renglones(array[gen_random_uuid()], ''2027-01-04'')') ->> 'codigo' = '42501', 'sin sesión';
end $$;

-- ── 2 y 3. Cada guardado, en los dos hospitales ──────────────────────────────────
insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo)
select pg_temp.k('u' || h), pg_temp.k('s' || h), 'Reloj ficticio', '{T14}', 24, 48 from unnest(array['a', 'b']) h;
do $$
declare
  h text; otra text; s text; u uuid; sv uuid; d date; x uuid; y uuid; v integer; n integer;
begin
  foreach h in array array['a', 'b'] loop
    s := 'propia-' || h; u := pg_temp.k('u' || h); sv := pg_temp.k('s' || h); d := pg_temp.dia('u' || h);
    n := case h when 'a' then 6 else 0 end;
    perform pg_temp.entra(h);
    -- Lo que ya había: dos internados y dos de consulta externa en cola, tres programados en la propia y uno en la colegiada.
    for i in 1..2 loop
      perform pg_temp.interna('cola' || i || h, h), app.fn_programar_directo(pg_temp.t('e-cola' || i || h));
      perform pg_temp.guardar('x' || i || h, pg_temp.externa(h, 6 + i, '47.09', 'De prueba ' || i));
    end loop;
    perform pg_temp.programado('prog' || h, s, 0, 'matutino', 1, h), pg_temp.programado('otro' || h, s, 2, 'matutino', 1, h), pg_temp.programado('col' || h, 'sala-' || h, 1, 'matutino', 1, h),
      pg_temp.programado('oper' || h, s, 0, 'vespertino', 1, h);
    delete from privado.registro_cambios;
    insert into visto values (h, pg_temp.normal(pg_temp.completa(h)));
    assert jsonb_array_length(pg_temp.ve(h) #> '{cola,piso}') = 2;

    -- La cola de Piso
    perform pg_temp.interna('nuevo' || h, h);
    perform pg_temp.paso(h, 'ingresa alguien', cambia => false);
    perform app.fn_programar_directo(pg_temp.t('e-nuevo' || h));
    perform pg_temp.paso(h, 'entra a la cola');
    update public.estancias set cama = 'N-1' where id = pg_temp.t('e-nuevo' || h);
    perform pg_temp.paso(h, 'cambia de cama');
    update public.pacientes set nombre_completo = 'Nombre corregido' where id = (select paciente_id from public.estancias where id = pg_temp.t('e-nuevo' || h));
    perform pg_temp.paso(h, 'le corrigen el nombre');
    update public.estancias set diagnostico_cie10 = 'S82.0', diagnostico_texto = 'Otra fractura' where id = pg_temp.t('e-nuevo' || h);
    perform pg_temp.paso(h, 'le cambian el diagnóstico: ya no lleva reloj');
    update public.estancias set ingreso_en = ingreso_en - interval '3 days' where id = pg_temp.t('e-nuevo' || h);
    perform pg_temp.paso(h, 'le corrigen el ingreso');
    update public.estancias set grave = true, grave_motivo = 'Reservado' where id = pg_temp.t('e-nuevo' || h);
    perform pg_temp.paso(h, 'pasa a grave: detenido');
    update public.estancias set grave = false, grave_motivo = null where id = pg_temp.t('e-nuevo' || h);
    perform pg_temp.paso(h, 'deja de estar grave');
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, estado, descripcion, origen) values (u, sv, pg_temp.t('e-nuevo' || h), 'interconsulta', 'abierto', 'Ficticia', 'manual') returning id into x;
    perform pg_temp.paso(h, 'le piden una interconsulta', cambia => false);
    insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en, contexto, hb, tp_seg, plaquetas, glucosa)
      values (u, sv, pg_temp.t('e-nuevo' || h), now(), (enum_range(null::public.contexto_laboratorio))[1], 13, 12, 200000, 90);
    perform pg_temp.paso(h, 'le ponen laboratorios', cambia => false);
    perform app.fn_ordenar_cola('piso', array[pg_temp.t('e-cola2' || h), pg_temp.t('e-nuevo' || h)]);
    perform pg_temp.paso(h, 'acomodan la cola de Piso');
    perform app.fn_ordenar_cola('piso', '{}');
    perform pg_temp.paso(h, 'vuelven al orden sugerido');

    -- La cola de consulta externa: el orden es de todas.
    perform pg_temp.guardar('x3' || h, pg_temp.externa(h, 9, '47.09', 'Una más'));
    perform pg_temp.paso(h, 'llega una de consulta externa');
    update public.cirugias set prioridad_solicitada = true where id = pg_temp.t('x3' || h);
    perform pg_temp.paso(h, 'la marcan prioritaria: pasa al frente');
    assert pg_temp.ve(h) #>> '{cola,externa,0,ref,id}' = pg_temp.t('x3' || h)::text;
    insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio)
      select u, sv, c.paciente_id, c.id, 'riesgo_trabajo', current_date - 10 from public.cirugias c where c.id = pg_temp.t('x1' || h);
    perform pg_temp.paso(h, 'otra, por riesgo de trabajo');
    update public.solicitudes_externa set prioritaria_en = now(), prioritaria_por = app.personal_actual() where cirugia_id = pg_temp.t('x2' || h);
    perform pg_temp.paso(h, 'la jefatura marca una');
    perform app.fn_ordenar_cola('externa', array[pg_temp.t('x2' || h), pg_temp.t('x1' || h)]);
    perform pg_temp.paso(h, 'acomodan la de consulta externa');
    perform app.fn_ordenar_cola('externa', '{}');
    perform pg_temp.paso(h, 'sin acomodo');
    update public.solicitudes_externa set labs_fecha = current_date - 300 where cirugia_id = pg_temp.t('x2' || h);
    perform pg_temp.paso(h, 'se corrige la fecha de sus laboratorios');
    update public.cirugias set requiere_material = true where id = pg_temp.t('x2' || h);
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
      values (u, sv, 'externa', pg_temp.t('x2' || h), 'Placa', 'solicitado', app.personal_actual()) returning id into x;
    perform pg_temp.paso(h, 'le piden material');
    update public.solicitudes_material set estado = 'confirmado', confirmada_en = now(), confirmada_via = 'jefe' where id = x;
    perform pg_temp.paso(h, 'lo confirman');

    -- Programar, mover y lo demás de la semana
    x := (app.fn_ms_programar('estancia', pg_temp.t('e-cola1' || h), pg_temp.t(s), d, 'matutino', 2::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true,
                              p_codigos => '{"procedimiento_cie9": "79.35", "procedimiento_texto": "Clavo", "diagnostico_cie10": "S72.0"}') ->> 'programacion_id')::uuid;
    perform pg_temp.paso(h, 'programan al de Piso');
    perform app.fn_ms_programar('cirugia', pg_temp.t('x3' || h), pg_temp.t(s), d + 1, 'matutino', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true);
    perform pg_temp.paso(h, 'programan a la de consulta externa');
    select version into v from public.programaciones_quirofano where id = x;
    perform app.fn_ms_mover(x, v, pg_temp.t(s), d + 2, 'vespertino', 1::smallint, p_festivo_ok => true);
    perform pg_temp.paso(h, 'la mueven de día');
    assert exists (select from pasos z where z.que = 'la mueven de día' and z.dias = 3), 'del día de antes al nuevo';
    select version into v from public.programaciones_quirofano where id = x;
    perform app.fn_ms_mover(x, v, pg_temp.t(s), d + 7, 'vespertino', 1::smallint, p_festivo_ok => true);
    perform pg_temp.paso(h, 'la pasan a otra semana');
    select version into v from public.programaciones_quirofano where id = x;
    perform app.fn_ms_mover(x, v, pg_temp.t(s), d + 2, 'matutino', 2::smallint, p_festivo_ok => true);
    perform pg_temp.paso(h, 'la regresan');
    perform app.fn_ms_ordenar_turno(pg_temp.t(s), d + 2, 'matutino', jsonb_build_array(x, pg_temp.t('p-otro' || h)));
    perform pg_temp.paso(h, 'cambian el orden del turno');
    select version into v from public.programaciones_quirofano where id = x;
    perform app.fn_ms_duracion(x, v, 120);
    perform pg_temp.paso(h, 'cambian su duración');
    select version into v from public.programaciones_quirofano where id = x;
    perform app.fn_ms_datos(x, v, null, '{"paquetes": 2, "tipo": "O+"}', 'Nota ficticia');
    perform pg_temp.paso(h, 'cambian sus datos');
    update public.estancias set cama = 'P-1' where id = pg_temp.t('e-cola1' || h);
    perform pg_temp.paso(h, 'el programado cambia de cama');
    update public.estancias set cama = 'P-2' where id = pg_temp.t('e-col' || h);
    perform pg_temp.paso(h, 'el de la colegiada cambia de cama', cambia => false);
    update public.pacientes set nombre_completo = 'De la colegiada' where id = (select paciente_id from public.estancias where id = pg_temp.t('e-col' || h));
    perform pg_temp.paso(h, 'y de nombre');
    -- Otro servicio del hospital, en la sala común.
    insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
      select pg_temp.guardar('ajena' || h, gen_random_uuid()), u, sv, y.id, 'De otro servicio' from public.servicios_hospital y
       where y.unidad_id = u and y.servicio_argus_id is null and y.quitado_en is null order by y.nombre limit 1;
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_otro_id, estado, espacio, origen)
      select u, sv, o.servicio_hospital_id, pg_temp.t('sala-' || h), d + 1, 'matutino', (d + 1 + time '10:00') at time zone z, (d + 1 + time '11:00') at time zone z, o.id, 'propuesta', 2, 'apartado'
        from public.cirugias_otros_servicios o, app.zona_horaria_unidad(u) z where o.id = pg_temp.t('ajena' || h);
    perform pg_temp.paso(h, 'otro servicio aparta en la sala común', cambia => false);
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada' where cirugia_otro_id = pg_temp.t('ajena' || h);
    perform pg_temp.paso(h, 'y lo suelta', cambia => false);
    perform app.fn_ms_desprogramar(x);
    perform pg_temp.paso(h, 'la quitan: regresa a la cola');
    perform app.fn_suspender(pg_temp.t('c-prog' || h), 'suspendida', 'falta_insumos', p_que_falta => 'Una placa');
    perform pg_temp.paso(h, 'suspenden una');
    perform app.fn_suspender(pg_temp.t('c-otro' || h), 'suspendida', 'no_se_presento');
    perform pg_temp.paso(h, 'y otra: en el orden en que se suspendieron');
    perform app.fn_programar_directo(pg_temp.t('e-prog' || h));
    perform pg_temp.paso(h, 'pasa a programarse directo', cambia => false);
    perform app.fn_ms_reprogramar(pg_temp.t('c-prog' || h), pg_temp.t(s), d + 1, 'vespertino', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true);
    perform pg_temp.paso(h, 'reprograman la primera');
    perform app.fn_suspender((select cirugia_id from public.programaciones_quirofano where fecha = d + 1 and turno = 'matutino' and servicio_id = sv and sala_id = pg_temp.t(s) and liberada_en is null), 'cancelada', 'negativa_paciente');
    perform pg_temp.paso(h, 'cancelan la de consulta externa');
    perform pg_temp.egresa(pg_temp.t('e-otro' || h), 'no_necesita');
    perform pg_temp.paso(h, 'egresa la suspendida');
    perform pg_temp.deshace(pg_temp.t('e-otro' || h));
    perform pg_temp.paso(h, 'se deshace el egreso');
    perform pg_temp.egresa(pg_temp.t('e-prog' || h), 'no_necesita');
    perform pg_temp.paso(h, 'egresa la programada: se cancela');
    perform pg_temp.egresa(pg_temp.t('e-nuevo' || h), 'defuncion');
    perform pg_temp.paso(h, 'egresa uno de la cola');

    -- Llega el día de otra: se ve esa semana.
    set local session_replication_role = replica;
    update public.programaciones_quirofano p set fecha = y.hoy, inicio = p.inicio - (p.fecha - y.hoy) * interval '1 day', fin = p.fin - (p.fecha - y.hoy) * interval '1 day'
      from (select app.hoy_de_la_unidad(u) as hoy) y where p.id = pg_temp.t('p-oper' || h);
    set local session_replication_role = origin;
    perform set_config('app.esta_semana', h, true);
    update visto z set v = pg_temp.normal(pg_temp.completa(z.h)) where z.h = right(s, 1);
    perform app.fn_cerrar_cirugia(pg_temp.t('c-oper' || h), jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50, 'entrada', now() - interval '2 hours',
      'salida', now() - interval '1 hour', 'cirujano_id', app.personal_actual(), 'mayor', false, 'herida', 'limpia', 'sale', 'alta'));
    perform pg_temp.paso(h, 'cierran la operada');
    perform set_config('app.esta_semana', '', true);
    update visto z set v = pg_temp.normal(pg_temp.completa(z.h)) where z.h = right(s, 1);

    -- Lo que no es de una sola persona se lee completo
    perform app.fn_ms_prestar(pg_temp.t(s), d + 3, 'matutino', false, null, 1);
    perform pg_temp.paso(h, 'prestan un espacio', 'completa');
    perform app.fn_ms_cerrar_fecha(pg_temp.t(s), d + 4, 'matutino', 'Mantenimiento');
    perform pg_temp.paso(h, 'cierran una sala un día', 'completa');
  end loop;
end $$;

-- ── 4. La vecina ─────────────────────────────────────────────────────────────────
do $$
declare h text; otra text; r jsonb; d date;
begin
  foreach h in array array['a', 'b'] loop
    otra := case h when 'a' then 'b' else 'a' end;
    d := pg_temp.dia('u' || otra);
    perform pg_temp.entra(h);
    -- Pide por los del otro hospital: no trae a nadie, ni dice dónde están.
    r := app.ms_renglones(array[pg_temp.t('e-cola1' || otra), pg_temp.t('e-cola2' || otra), pg_temp.t('x1' || otra), pg_temp.t('c-otro' || otra), pg_temp.t('c-col' || otra)], app.lunes_de(d));
    assert r -> 'cola' = '{"piso": [], "externa": [], "suspendidas": []}' and r -> 'semana' = 'null' and jsonb_array_length(r -> 'ids') = 5, h || ': ' || r::text;
    assert not exists (select from t where n like '%' || otra and n !~ '^(propia|sala|p)-' and strpos((r - 'ids')::text, id::text) > 0), h || ': sale algo de la vecina';
    assert r -> 'relojes' <> '{}' and app.ms_renglones(array[pg_temp.t('c-oper' || h)], pg_temp.lunes(h)) -> 'ids' ? pg_temp.t('e-oper' || h)::text, h || ': la cirugía trae su internamiento';
    -- Y con los suyos en la misma petición, lo mismo que sin ellos.
    assert app.ms_renglones(array[pg_temp.t('e-cola2' || h), pg_temp.t('e-cola2' || otra)], pg_temp.lunes(h)) - '{ids,cursor}'::text[]
         = app.ms_renglones(array[pg_temp.t('e-cola2' || h)], pg_temp.lunes(h)) - '{ids,cursor}'::text[], h;
  end loop;
  assert (select count(*) filter (where como = 'corta') = 90 from pasos), (select count(*) || ' pasos' from pasos);
end $$;
rollback;
