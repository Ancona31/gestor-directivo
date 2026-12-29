-- 1459 · Egreso, otro servicio, actualizar y valoración no guardan encima de lo que no se vio: dicen qué hay y quién lo puso, y
-- no cambian nada. Lo propio no se pregunta, lo repetido con su clave se contesta y sin lo visto se guarda como antes. Dos
-- hospitales y otro servicio del mismo hospital. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1459-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true) $$;
-- Corre algo y lo regresa: qué contestó, o por qué no; nunca deja nada guardado.
create function pg_temp.prueba(q text) returns jsonb language plpgsql as $$
declare s text; h text; m text; d text; r jsonb;
begin
  begin
    execute q into r;
    raise exception 'listo' using errcode = 'ZZ001';
  exception when others then
    get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, m = message_text, d = pg_exception_detail;
  end;
  if s = 'ZZ001' then
    return jsonb_build_object('codigo', 'guardó', 'valor', r);
  end if;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m, 'detalle', d);
end $$;

-- ua: Ortopedia (Ana y Beto) y Cirugía (Dora). ub: Ortopedia (Carla).
insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'v1459-a'), (pg_temp.k('sd'), pg_temp.k('ua'), 'Cirugía', 'v1459-d'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'v1459-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'v1459-%';
insert into public.camas (unidad_id, servicio_id, identificador)
  select unidad_id, id, 'V' || n from public.servicios, generate_series(1, 9) n where clave like 'v1459-%';
create temp table gente (n text, u text, s text);
insert into gente values ('ana', 'ua', 'sa'), ('beto', 'ua', 'sa'), ('dora', 'ua', 'sd'), ('carla', 'ub', 'sb');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'residente', initcap(n) || ' Ficticia' from gente;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'R2' from gente;
do $$
declare x record; v text; s text := '';
begin
  for x in select g.* from gente g order by g.s, g.n loop
    if s <> x.s then
      v := app.crear_enlace(pg_temp.k(x.s), 'personal');
      s := x.s;
    end if;
    perform app.canjear_enlace(v, pg_temp.k(x.n), 'prueba', null);
    update public.sesiones_dispositivo set personal_declarado_id = pg_temp.k('p-' || x.n) where id = pg_temp.k(x.n);
  end loop;
end $$;

insert into auth.users (id, is_anonymous) values (pg_temp.k('jefa'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-jefa'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Jefa Ficticia', pg_temp.k('jefa'));

create temp table e (n text primary key, id uuid);
create function pg_temp.e(p text) returns uuid language sql as $$ select id from e where n = p $$;
create function pg_temp.ingresa(p text, i int, protocolo boolean, cama text) returns void language plpgsql as $$
begin
  insert into e select p, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || p, 'urgencias',
    p_nss => '94460000' || to_char(i, 'FM00'), p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => protocolo, p_cama => cama,
    p_ingreso_en => now() - interval '1 day') ->> 'estancia_id')::uuid;
  if not protocolo then
    perform app.fn_cambiar_estado(pg_temp.e(p), 'en_evolucion', 'Vigilancia');
  end if;
end $$;
create function pg_temp.vpo(p text) returns uuid language plpgsql as $$
declare v uuid;
begin
  select id into v from public.pendientes where estancia_id = pg_temp.e(p) and tipo = 'vpo' and estado = 'abierto';
  return coalesce(v, (app.crear_pendiente_manual(pg_temp.e(p), 'vpo', null, '{}')).id);
end $$;
-- Lo que enseña la pantalla en este momento (src/lib/datos/censo/vigente.ts).
create function pg_temp.visto(p text, datos text[], valoracion uuid default null) returns jsonb language sql volatile as $$
  select jsonb_object_agg(d, case d
    when 'cama' then jsonb_build_object('cama', x.cama, 'ajena', x.cama_ajena)
    when 'estado' then jsonb_build_object('estado', x.estado, 'motivo', x.estado_motivo)
    when 'pendientes' then (select coalesce(jsonb_agg(y.id), '[]') from public.pendientes y where y.estancia_id = x.id and y.estado = 'abierto')
    when 'hoy' then (select jsonb_build_object('id', a.id) from public.pendiente_actualizaciones a
                      where a.estancia_id = x.id and a.anulada_en is null order by a.secuencia desc limit 1)
    when 'valoracion' then (select jsonb_build_object('id', u.id) from public.valoracion_vueltas u
                             where $3 in (u.madre_id, u.nodo_id) and u.anulada_en is null order by u.orden desc limit 1)
    end) from public.estancias x, unnest(datos) d where x.id = pg_temp.e(p)
$$;
create function pg_temp.foto(p text) returns text language sql volatile as $$
  select md5(concat(x, (select string_agg(y::text, '' order by y.id) from public.pendientes y where y.estancia_id = x.id),
    (select string_agg(m::text, '' order by m.id) from public.manejos_conjuntos m where m.estancia_id = x.id),
    (select count(*) from public.pendiente_actualizaciones a where a.estancia_id = x.id),
    (select count(*) from public.valoraciones a where a.estancia_id = x.id),
    (select count(*) from public.cambios_de_servicio a where a.estancia_id = x.id))) from public.estancias x where x.id = pg_temp.e(p)
$$;

do $$
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('uno', 1, false, 'V1');
  perform pg_temp.ingresa('dos', 2, true, 'V2');
  perform pg_temp.ingresa('tres', 3, true, 'V3');
  perform app.fn_crear_pendiente(pg_temp.e('uno'), 'otro', 'Curación');
  -- «tres» espera a mejorar: tiene abierto «en condiciones».
  perform app.fn_valoracion_no_apta(pg_temp.vpo('tres'), 'Anemia', 'revalora', null, '[{"que": "esperar"}]');
  perform pg_temp.soy('dora');
  perform pg_temp.ingresa('cirugia', 4, false, 'V1');
  perform pg_temp.soy('carla');
  perform pg_temp.ingresa('vecino', 5, false, 'V1');
  perform app.fn_crear_pendiente(pg_temp.e('vecino'), 'otro', 'Curación');
end $$;

-- Cada función: a quién, qué se ve en su pantalla y cómo se llama. %1$L: el paciente o su valoración; %2$L: lo visto.
create temp table casos (fn text, p text, datos text[], q text, de_la_valoracion boolean default false);
insert into casos values
  ('egreso, ya no aplican', 'uno', '{cama,estado,pendientes}',
   $q$app.fn_egresar_censo(%1$L, 'alta', 'propios_medios', null, 'no_aplican', p_visto => %2$L)$q$, false),
  ('egreso, ya se resolvieron', 'uno', '{cama,estado,pendientes}',
   $q$app.fn_egresar_censo(%1$L, 'alta_voluntaria', 'propios_medios', null, 'resueltos', p_visto => %2$L)$q$, false),
  ('egreso por cambio de servicio', 'uno', '{cama,estado,pendientes}',
   $q$app.fn_egresar_cambio_servicio(%1$L, 'Medicina interna', p_pendientes => 'no_aplican', p_visto => %2$L)$q$, false),
  ('a cargo de otro servicio', 'uno', '{cama,estado,pendientes}',
   $q$app.fn_a_cargo_otro_servicio(%1$L, 'Neumonía', 'Medicina interna', p_visto => %2$L)$q$, false),
  ('manejo conjunto', 'uno', '{cama,estado,pendientes}',
   $q$app.fn_manejo_conjunto(%1$L, 'Medicina interna', 'Neumonía', p_visto => %2$L)$q$, false),
  ('pasa a otro servicio', 'uno', '{cama,estado,pendientes}',
   $q$app.fn_pasa_a_otro_servicio(%1$L, 'Medicina interna', 'Neumonía', p_visto => %2$L)$q$, false),
  ('actualizar', 'uno', '{estado,pendientes,hoy}', $q$app.fn_actualizacion_diaria(%1$L, 'mejoro', p_visto => %2$L)$q$, false),
  ('ya en condiciones', 'tres', '{estado,pendientes,hoy}', $q$app.fn_ya_en_condiciones(%1$L, p_visto => %2$L)$q$, false),
  ('no apta', 'dos', '{valoracion,pendientes}',
   $q$app.fn_valoracion_no_apta(%1$L, 'Anemia', 'revalora', null, '[{"que": "esperar"}]', p_visto => %2$L)$q$, true),
  ('agregar', 'dos', '{valoracion,pendientes}',
   $q$app.fn_agregar_pedido(%1$L, '[{"que": "otro", "texto": "Tele de tórax"}]', p_visto => %2$L)$q$, true);
-- Lo que otra persona cambia mientras tanto, por cada dato.
create temp table cambios (dato text, q text);
insert into cambios values
  ('cama', $q$app.fn_cambiar_cama(%1$L, 'V9')$q$),
  ('estado', $q$app.fn_cambiar_estado(%1$L, 'en_evolucion', 'Fiebre')$q$),
  ('pendientes', $q$app.fn_crear_pendiente(%1$L, 'otro', 'Avisar resultado')$q$),
  ('hoy', $q$app.fn_actualizacion_diaria(%1$L, 'sigue_igual')$q$),
  ('valoracion', $q$app.fn_valoracion_no_apta(%2$L, 'Neumonía', 'revalora', null, '[{"que": "esperar"}]')$q$);
grant select on casos, cambios, e to authenticated;

-- Cambio de alguien y, enseguida, el guardado con lo de antes. Todo se regresa al terminar.
create function pg_temp.tras(quien text, cambio text, guardado text, p text) returns jsonb language plpgsql as $$
declare r jsonb; v_antes text; v_texto text;
begin
  begin
    perform pg_temp.soy(quien);
    execute 'select ' || cambio;
    v_antes := pg_temp.foto(p);
    perform pg_temp.soy('ana');
    r := pg_temp.prueba('select ' || guardado) || jsonb_build_object('intacto', pg_temp.foto(p) = v_antes);
    raise exception '%', r using errcode = 'ZZ002';
  exception when sqlstate 'ZZ002' then
    get stacked diagnostics v_texto = message_text;
  end;
  return v_texto::jsonb;
end $$;

do $$
declare
  c record; m record; r jsonb; v jsonb; v_dato jsonb;
  v_id uuid; v_vpo uuid := pg_temp.vpo('dos');
  n integer := 0;
begin
  for c in select * from casos loop
    v_id := case when c.de_la_valoracion then v_vpo else pg_temp.e(c.p) end;
    v := pg_temp.visto(c.p, c.datos, v_vpo);
    perform pg_temp.soy('ana');
    r := pg_temp.prueba('select ' || format(c.q, v_id, v));
    assert r ->> 'codigo' = 'guardó', format('%s: con lo de ahora no guarda: %s', c.fn, r);
    r := pg_temp.prueba('select ' || format(c.q, v_id, null));
    assert r ->> 'codigo' = 'guardó', format('%s: sin lo visto no guarda como antes: %s', c.fn, r);
    for m in select x.* from cambios x where x.dato = any (c.datos) loop
      r := pg_temp.tras('beto', format(m.q, pg_temp.e(c.p), v_vpo), format(c.q, v_id, v), c.p);
      assert r ->> 'codigo' = 'PT409' and r ->> 'pista' = 'dato_cambio', format('%s: no avisa que cambió %s: %s', c.fn, m.dato, r);
      v_dato := (r ->> 'detalle')::jsonb #> '{datos,0}';
      assert v_dato ->> 'dato' = m.dato or m.dato = 'valoracion' and v_dato ->> 'dato' in ('pendientes', 'valoracion'),
        format('%s: avisa otro dato que %s: %s', c.fn, m.dato, r);
      assert v_dato #>> '{por,nombre}' = 'Beto Ficticia' and v_dato ->> 'en' is not null and v_dato ->> 'ahora' is not null,
        format('%s, %s: no dice quién, cuándo o qué hay: %s', c.fn, m.dato, r);
      assert (r ->> 'intacto')::boolean, format('%s, %s: rechazó y aun así cambió algo', c.fn, m.dato);
      -- Lo mismo sin lo visto (una versión anterior): como hasta ahora.
      if m.dato <> 'valoracion' then
        r := pg_temp.tras('beto', format(m.q, pg_temp.e(c.p), v_vpo), format(c.q, v_id, null), c.p);
        assert r ->> 'codigo' = 'guardó', format('%s, %s: sin lo visto dejó de guardar: %s', c.fn, m.dato, r);
      end if;
      -- Lo cambió la misma persona, en este equipo o en otro: no se le pregunta.
      if m.dato <> 'valoracion' then
        r := pg_temp.tras('ana', format(m.q, pg_temp.e(c.p), v_vpo), format(c.q, v_id, v), c.p);
        assert r ->> 'codigo' = 'guardó', format('%s, %s: pregunta por lo propio: %s', c.fn, m.dato, r);
      end if;
      n := n + 1;
    end loop;
  end loop;
  assert n = 28, format('se probaron %s cambios', n);
  raise notice '1459: diez guardados con % cambios de otra persona: avisan y no guardan', n;
end $$;

-- El egreso y sus pendientes.
do $$
declare
  v_uno uuid := pg_temp.e('uno');
  v jsonb := pg_temp.visto('uno', '{cama,estado,pendientes}');
  v_cur uuid := (select id from public.pendientes where estancia_id = pg_temp.e('uno') and descripcion = 'Curación');
  r jsonb;
  v_nuevo text := format('app.fn_crear_pendiente(%L, ''otro'', ''Avisar resultado'')', pg_temp.e('uno'));
  v_uno_por_uno text;
begin
  r := pg_temp.tras('beto', v_nuevo, format('app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', null, ''no_aplican'', p_visto => %L)', v_uno, v), 'uno');
  assert (r ->> 'detalle')::jsonb #>> '{datos,0,ahora}' like '%Avisar resultado%' and r ->> 'detalle' not like '%Curación%',
    'dice el que no se vio, y solo ese: ' || r;
  v_uno_por_uno := format('app.fn_egresar_censo(%L, %%L, %%s, null, ''uno_por_uno'', %%L, p_visto => %L)', v_uno, v);
  r := pg_temp.tras('beto', v_nuevo, format(v_uno_por_uno, 'alta', '''propios_medios''',
    jsonb_build_array(jsonb_build_object('pendiente_id', v_cur, 'decision', 'hecho'))), 'uno');
  assert r ->> 'pista' = 'pendientes_abiertos' and r ->> 'mensaje' like '%Avisar resultado%', 'uno por uno: dice cuál falta, como siempre: ' || r;
  -- Uno prioritario se cierra solo en la defunción: si no se vio, tampoco pasa.
  r := pg_temp.tras('jefa', format('app.fn_prioridad_marcar((app.fn_crear_pendiente(%L, ''otro'', ''Prioritario nuevo'')).id)', v_uno),
    format(v_uno_por_uno, 'defuncion', 'null', jsonb_build_array(jsonb_build_object('pendiente_id', v_cur, 'decision', 'hecho'))), 'uno');
  assert r ->> 'pista' = 'dato_cambio' and r ->> 'detalle' like '%Prioritario nuevo%' and (r ->> 'intacto')::boolean, 'prioritario sin ver: ' || r;
  -- Que otra persona ya haya cerrado uno no estorba.
  r := pg_temp.tras('beto', format('app.fn_decidir_pendiente(%L, ''hecho'')', v_cur),
    format('app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', null, ''no_aplican'', p_visto => %L)', v_uno, v), 'uno');
  assert r ->> 'codigo' = 'guardó', 'uno que ya cerraron no estorba: ' || r;
  -- El que ya se va a decidir está visto aunque la lista de antes no lo traiga.
  perform pg_temp.soy('beto');
  r := pg_temp.prueba('select ' || format(replace(v_uno_por_uno, v::text, (v || '{"pendientes": []}')::text), 'alta', '''propios_medios''',
    jsonb_build_array(jsonb_build_object('pendiente_id', v_cur, 'decision', 'hecho'))));
  assert r ->> 'codigo' = 'guardó', 'el que se decide está visto: ' || r;
end $$;

-- Una actualización o una respuesta que se vio y otra persona anuló también es un cambio.
do $$
declare
  v_act uuid; v jsonb; r jsonb;
begin
  perform pg_temp.soy('beto');
  v_act := (app.fn_actualizacion_diaria(pg_temp.e('uno'), 'mejoro') #>> '{actualizacion,id}')::uuid;
  v := pg_temp.visto('uno', '{hoy}');
  assert v #>> '{hoy,id}' = v_act::text;
  r := pg_temp.tras('beto', format('app.fn_anular_actualizacion(%L)', v_act),
    format('app.fn_actualizacion_diaria(%L, ''sigue_igual'', p_visto => %L)', pg_temp.e('uno'), v), 'uno');
  assert r ->> 'pista' = 'dato_cambio' and (r ->> 'detalle')::jsonb #>> '{datos,0,por,nombre}' = 'Beto Ficticia', 'la anularon: ' || r;
end $$;

-- Repetir con la misma clave lo que ya quedó, aunque después otra persona haya cambiado algo: se contesta, no es un choque.
do $$
declare
  v jsonb; v_vpo uuid := pg_temp.vpo('dos'); r jsonb; q text;
begin
  perform pg_temp.soy('ana');
  v := pg_temp.visto('uno', '{estado,pendientes,hoy}');
  q := format('app.fn_actualizacion_diaria(%L, ''sigue_igual'', null, %L, p_visto => %L)', pg_temp.e('uno'), pg_temp.k('c-act'), v);
  execute 'select ' || q;
  r := pg_temp.tras('beto', format('app.fn_crear_pendiente(%L, ''otro'', ''Avisar resultado'')', pg_temp.e('uno')), q, 'uno');
  assert r #>> '{valor,repetida}' = 'true' and (r ->> 'intacto')::boolean, 'actualizar repetido: ' || r;

  v := pg_temp.visto('uno', '{cama,estado,pendientes}');
  q := format('app.fn_manejo_conjunto(%L, ''Medicina interna'', ''Neumonía'', p_clave => %L, p_visto => %L)', pg_temp.e('uno'), pg_temp.k('c-mc'), v);
  execute 'select ' || q;
  r := pg_temp.tras('beto', format('app.fn_cambiar_estado(%L, ''alta_demorada'', ''Papeleo'')', pg_temp.e('uno')), q, 'uno');
  assert r ->> 'codigo' = 'guardó' and (r ->> 'intacto')::boolean, 'manejo conjunto repetido: ' || r;

  v := pg_temp.visto('dos', '{valoracion,pendientes}', v_vpo);
  q := format('app.fn_valoracion_no_apta(%L, ''Anemia'', ''revalora'', null, ''[{"que": "esperar"}]'', %L, %L)', v_vpo, pg_temp.k('c-na'), v);
  execute 'select ' || q;
  r := pg_temp.tras('beto', format('app.fn_crear_pendiente(%L, ''otro'', ''Avisar resultado'')', pg_temp.e('dos')), q, 'dos');
  assert r #>> '{valor,repetida}' = 'true' and (r ->> 'intacto')::boolean, 'no apta repetida: ' || r;

  v := pg_temp.visto('tres', '{estado,pendientes,hoy}');
  q := format('app.fn_ya_en_condiciones(%L, null, %L, p_visto => %L)', pg_temp.e('tres'), pg_temp.k('c-ec'), v);
  execute 'select ' || q;
  r := pg_temp.tras('beto', format('app.fn_crear_pendiente(%L, ''otro'', ''Avisar resultado'')', pg_temp.e('tres')), q, 'tres');
  assert r #>> '{valor,repetida}' = 'true' and (r ->> 'intacto')::boolean, 'ya en condiciones repetido: ' || r;

  v := pg_temp.visto('uno', '{cama,estado,pendientes}');
  q := format('app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', null, ''no_aplican'', p_clave => %L, p_visto => %L)', pg_temp.e('uno'), pg_temp.k('c-eg'), v);
  execute 'select ' || q;
  r := pg_temp.prueba('select ' || q);
  assert r #>> '{valor,repetido}' = 'true', 'egreso repetido: ' || r;
end $$;

-- Con dos estudios que no se pudieron, solo se decide el que se vio. Se arma y se regresa todo.
do $$
declare
  v_vpo uuid := pg_temp.vpo('dos'); d uuid[]; h uuid; r jsonb; v_nc uuid; v_dec uuid; q text; quien text;
begin
  perform pg_temp.soy('ana');
  perform app.fn_pendiente_solicitar(v_vpo);
  perform app.fn_valoracion_no_apta(v_vpo, 'Anemia', 'revalora', null, '[{"que": "otro", "texto": "Ecocardiograma"}, {"que": "otro", "texto": "Espirometría"}]');
  for h in select id from public.pendientes where estancia_id = pg_temp.e('dos') and estado = 'abierto'
              and descripcion in ('Ecocardiograma', 'Espirometría') loop
    perform app.fn_decidir_pendiente(h, 'no_aplica', 'El equipo no sirve');
  end loop;
  d := array(select id from public.valoracion_decisiones where madre_id = v_vpo and decision is null and anulada_en is null order by orden);
  assert cardinality(d) = 2, 'dos por decidir: ' || d::text;
  q := 'app.fn_decidir_no_se_pudo(%L, ''revalorar_asi'', %L, %L)';
  -- La primera, sí; la segunda antes que la primera, no: la base tomaría la primera.
  r := pg_temp.prueba('select ' || format(q, v_vpo, null, d[1]));
  assert r #>> '{valor,decision_id}' = d[1]::text, 'la que se vio: ' || r;
  r := pg_temp.prueba('select ' || format(q, v_vpo, null, d[2]));
  assert r ->> 'pista' = 'dato_cambio' and (r ->> 'detalle')::jsonb #>> '{datos,0,ahora,id}' = d[1]::text, 'tomaría otra: ' || r;
  -- Ya la decidió otra persona, o uno mismo en otro equipo: dice qué y quién, y la segunda queda sin decidir.
  foreach quien in array array['beto', 'ana'] loop
    r := pg_temp.tras(quien, format(q, v_vpo, null, d[1]), format(q, v_vpo, null, d[1]), 'dos');
    assert r ->> 'codigo' = 'PT409' and r ->> 'pista' = 'dato_cambio' and (r ->> 'intacto')::boolean, 'ya se decidió: ' || r;
    assert (r ->> 'detalle')::jsonb #>> '{datos,0,ahora,decision}' = 'revalorar_asi'
       and (r ->> 'detalle')::jsonb #>> '{datos,0,por,nombre}' = initcap(quien) || ' Ficticia', 'dice qué y quién: ' || r;
  end loop;
  -- Sin la que se vio, como antes: toma la que sigue.
  r := pg_temp.tras('beto', format(q, v_vpo, null, d[1]), format(q, v_vpo, null, null), 'dos');
  assert r #>> '{valor,decision_id}' = d[2]::text, 'sin la que se vio: ' || r;
  -- La misma clave otra vez contesta lo que ya quedó.
  r := pg_temp.tras('ana', format(q, v_vpo, pg_temp.k('c-nsp'), d[1]), format(q, v_vpo, pg_temp.k('c-nsp'), d[1]), 'dos');
  assert r #>> '{valor,repetida}' = 'true' and r #>> '{valor,decision_id}' = d[1]::text, 'repetida: ' || r;
  -- Deshecha: la que se vio ya no vale.
  r := pg_temp.tras('beto', format('app.fn_deshacer_decision((%s ->> ''decision_id'')::uuid)', format(q, v_vpo, null, d[1])),
    format(q, v_vpo, null, d[1]), 'dos');
  assert r ->> 'pista' = 'dato_cambio', 'deshecha: ' || r;
  -- La decisión de otro hospital no se encuentra, ni con la valoración propia.
  foreach quien in array array['carla', 'dora'] loop
    perform pg_temp.soy(quien);
    r := pg_temp.prueba('select ' || format(q, v_vpo, null, d[1]));
    assert r ->> 'codigo' = 'P0002', quien || ': ' || r;
  end loop;

  -- «No es candidato»: la jefatura.
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('cuatro', 6, true, 'V4');
  v_nc := pg_temp.vpo('cuatro');
  perform app.fn_pendiente_solicitar(v_nc);
  perform app.fn_valoracion_no_apta(v_nc, 'Riesgo cardiovascular', 'no_candidato');
  select id into v_dec from public.valoracion_decisiones where madre_id = v_nc and anulada_en is null;
  perform pg_temp.soy('jefa');
  q := 'app.fn_decidir_no_candidato(%L, %L, null, ''Cardiología'', %L, %L)';
  foreach quien in array array['otra_opinion', 'se_va_sin_operarse'] loop
    r := pg_temp.prueba('select ' || format(q, v_nc, quien, null, v_dec));
    assert r #>> '{valor,decision}' = quien, 'no es candidato: ' || r;
    r := pg_temp.prueba(format('with x as materialized (select %s as a) select %s from x where a is not null',
      format(q, v_nc, quien, pg_temp.k('c-nc'), v_dec), format(q, v_nc, 'otra_opinion', null, v_dec)));
    assert r ->> 'pista' = 'dato_cambio' and (r ->> 'detalle')::jsonb #>> '{datos,0,ahora,decision}' = quien, 'ya se decidió: ' || r;
  end loop;
  r := pg_temp.prueba('select ' || format(q, v_nc, 'otra_opinion', null, d[1]));
  assert r ->> 'pista' = 'dato_cambio', 'la de otra valoración: ' || r;
  raise notice '1459: solo se decide la que se vio';
end $$;

-- La vecina (otro hospital y otro servicio) no ve ni toca, y lo suyo no cuenta como visto ni como cambio.
do $$
declare
  c record; r jsonb; p text; quien text; v_dos uuid := pg_temp.vpo('dos');
begin
  foreach quien in array array['carla', 'dora'] loop
    perform pg_temp.soy(quien);
    for c in select * from casos loop
      p := pg_temp.foto('dos') || pg_temp.foto('tres');
      r := pg_temp.prueba('select ' || format(c.q, case when c.de_la_valoracion then v_dos else pg_temp.e('dos') end, '{"pendientes": []}'));
      assert r ->> 'codigo' = 'P0002', format('%s, %s: la vecina llega: %s', c.fn, quien, r);
      assert p = pg_temp.foto('dos') || pg_temp.foto('tres');
    end loop;
  end loop;
  perform pg_temp.soy('carla');
  r := pg_temp.prueba(format('select app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', null, ''no_aplican'', p_visto => %L)',
    pg_temp.e('vecino'), pg_temp.visto('dos', '{pendientes}')));
  assert r ->> 'codigo' = 'guardó', 'su propio pendiente, que ella puso, no es un cambio: ' || r;
  raise notice '1459: la vecina no ve ni toca nada';
end $$;

-- Lo que llega mal formado se dice, y las firmas de antes ya no están.
do $$
declare r jsonb; f text;
begin
  perform pg_temp.soy('ana');
  foreach f in array array['{"pendientes": "todos"}', '{"hoy": 3}', '{"estado": {}}'] loop
    r := pg_temp.prueba(format('select app.fn_actualizacion_diaria(%L, ''mejoro'', p_visto => %L)', pg_temp.e('tres'), f));
    assert r ->> 'pista' = 'falta_visto', f || ': ' || r;
  end loop;
  for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app' and p.proname = any ('{fn_egresar_censo,fn_egresar_cambio_servicio,fn_a_cargo_otro_servicio,
              fn_manejo_conjunto,fn_pasa_a_otro_servicio,fn_actualizacion_diaria,fn_ya_en_condiciones,fn_valoracion_no_apta,fn_agregar_pedido,
              fn_decidir_no_candidato,fn_decidir_no_se_pudo}')
            group by p.proname
           having count(*) <> 1 or not bool_and(has_function_privilege('authenticated', p.oid, 'execute'))
                  or bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')) loop
    raise exception '%: dos versiones, o cambiaron sus permisos', f;
  end loop;
  assert not has_function_privilege('authenticated', 'app.revisar_lo_visto(public.estancias, jsonb, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.revisar_decision(text, uuid, uuid)', 'execute');
end $$;
rollback;
