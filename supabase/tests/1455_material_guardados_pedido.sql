-- 1455 · Repetir por mala señal el pedido, la marca a mano, el material usado, el Excel y los grupos de un contrato, con dos
-- hospitales. Lo de dos personas a la vez está en guardados_material.sh; las cuentas, en 1456_material_cuentas_que_guardan, y el por qué, en 1457_material_por_que_en_el_pedido.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1455-' || n)::uuid $$;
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

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 'ortopedia'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k(x), false from unnest(array['ana', 'beto', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Ana Jefa', pg_temp.k('ana')),
  (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Beto Jefe', pg_temp.k('beto')),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'jefe', 'Carla Vecina', pg_temp.k('carla')),
  (pg_temp.k('prov-a'), pg_temp.k('ua'), pg_temp.k('sa'), 'proveedor', 'Proveedor A', null),
  (pg_temp.k('prov-b'), pg_temp.k('ub'), pg_temp.k('sb'), 'proveedor', 'Proveedor B', null);
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre) values
  (pg_temp.k('prov-a'), pg_temp.k('ua'), pg_temp.k('sa'), 'Empresa'), (pg_temp.k('prov-b'), pg_temp.k('ub'), pg_temp.k('sb'), 'Empresa');
select app.proteger_guardados(pg_temp.k(x), 'material', true) from unnest(array['sa', 'sb']) x;

create temp table ids (h text primary key, contrato uuid, estancia uuid, cirugia uuid) on commit drop;
grant select on ids to public;
do $$
declare h text; x record; hoy date; v_e uuid; v_c uuid;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    hoy := app.hoy_del_servicio(pg_temp.k('s' || h));
    select * into x from app.fn_agregar_contrato_material(null, '{"nombre": "Empresa Ficticia"}', jsonb_build_object(
      'numero', 'LP-1455', 'anio', extract(year from hoy)::integer, 'vigente_desde', hoy - 100, 'vigente_hasta', hoy + 100),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
    v_e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
      p_nombre_completo => 'Paciente ' || h, p_via_ingreso => 'urgencias', p_nss => '910000000' || case h when 'a' then '1' else '2' end,
      p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '3 days',
      p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
    insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                                 procedimiento_planeado_texto, requiere_material, cirujano_id)
      select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura', 'Osteosíntesis', false,
             pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end)
        from public.estancias e where e.id = v_e returning id into v_c;
    insert into ids values (h, x.contrato_id, v_e, v_c);
  end loop;
end $$;

-- Se perdió la respuesta y se repite: sin cambios de nadie contesta lo mismo y no escribe; si Beto lo cambió, choca (con su
-- nombre, si hay un dato que elegir), no contesta «ok» y no lo pisa. La vecina, con la misma clave y lo suyo, guarda. Con el
-- interruptor apagado es igual, pero el rechazo es el de siempre: vuelve a abrirlo. $C = la clave.
create function pg_temp.repetir(caso text, q text, cambia text, mira text, q_vecina text, mira_vecina text, pista text default 'dato_cambio')
returns void language plpgsql as $$
declare
  c constant text := quote_literal(pg_temp.k('repetir ' || caso));
  uno text; dos text; antes text; ahora text; f jsonb;
begin
  perform pg_temp.soy('ana');
  execute replace(q, '$C', c) into uno;
  execute mira into antes;
  execute replace(q, '$C', c) into dos;
  execute mira into ahora;
  assert uno is not null and uno is not distinct from dos, format('%s: repetir contesta otra cosa: %s y %s', caso, uno, dos);
  assert antes = ahora, format('%s: repetir escribe otra vez: %s y %s', caso, antes, ahora);
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', false);
  execute replace(q, '$C', c) into dos;
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', true);
  execute mira into ahora;
  assert uno is not distinct from dos and antes = ahora, format('%s: apagado, repetir contesta otra cosa: %s', caso, dos);
  perform pg_temp.soy('carla');
  execute mira_vecina into antes;
  execute replace(q_vecina, '$C', c);
  execute mira_vecina into ahora;
  assert antes is distinct from ahora, caso || ': la clave de A no estorba a la vecina';
  -- El reloj no avanza dentro de la prueba: lo de Ana fue hace una hora.
  set local session_replication_role = replica;
  update public.solicitudes_material set solicitada_en = solicitada_en - interval '1 hour';
  set local session_replication_role = origin;
  perform pg_temp.soy('beto');
  execute cambia;
  execute mira into antes;
  perform pg_temp.soy('ana');
  f := pg_temp.falla(replace(q, '$C', c));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = pista
     and (pista <> 'dato_cambio' or f #>> '{detalle,datos,0,por,nombre}' = 'Beto Jefe'),
    caso || ': Beto lo cambió y repetir dice que se guardó: ' || coalesce(f::text, 'ok');
  execute mira into ahora;
  assert antes = ahora, caso || ': repetir pisa lo de Beto';
  perform app.proteger_guardados(pg_temp.k(x), 'material', false) from unnest(array['sa', 'sb']) x;
  f := pg_temp.falla(replace(q, '$C', c));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'conflicto_version',
    caso || ': apagado, Beto lo cambió y repetir dice que se guardó: ' || coalesce(f::text, 'ok');
  execute mira into ahora;
  assert antes = ahora, caso || ': apagado, repetir pisa lo de Beto';
  -- Lo de Beto no cuenta para la vecina: lo suyo sigue como lo dejó.
  perform pg_temp.soy('carla');
  execute mira_vecina into antes;
  f := pg_temp.falla(replace(q_vecina, '$C', c));
  execute mira_vecina into ahora;
  assert f is null and antes = ahora, format('%s: apagado, la vecina repite lo suyo: %s', caso, f);
  perform app.proteger_guardados(pg_temp.k(x), 'material', true) from unnest(array['sa', 'sb']) x;
  perform pg_temp.soy('ana');
end $$;

-- Lo guardado, con lo que cambia al escribir.
create function pg_temp.pedido(p_h text) returns text language sql as $$
  select concat_ws(' ', m.id, m.version, p.observaciones, (select string_agg(o.id || ':' || r.clave || ':' || coalesce(o.mano, '-'), ',' order by o.orden)
           from public.solicitud_material_opciones o join public.solicitud_material_renglones r on r.opcion_id = o.id
          where o.solicitud_id = m.id and o.anulada_en is null))
    from ids i left join public.solicitudes_material m on m.estancia_id = i.estancia and m.anulada_en is null
    left join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.anulado_en is null where i.h = p_h
$$;
create function pg_temp.usado(p_h text) returns text language sql as $$
  select concat_ws(' ', count(u.id), max(u.version), max(u.no_se_uso::text), string_agg(r.id || ':' || r.clave || ':' || coalesce(r.valor, r.cantidad), ',' order by r.clave, r.valor))
    from ids i left join public.material_usado u on u.cirugia_id = i.cirugia
    left join public.material_usado_renglones r on r.registro_id = u.id and r.anulado_en is null where i.h = p_h
$$;
create function pg_temp.del_contrato(p_h text) returns text language sql as $$
  select concat_ws(' ', (select version from public.contratos_material where id = i.contrato), (select count(*) from public.importaciones_contrato where contrato_id = i.contrato),
           (select string_agg(k.clave || ':' || coalesce(k.precio_unitario::text, '-') || ':' || k.version || ':' || k.activo, ',' order by k.clave)
              from public.contrato_claves k where k.contrato_id = i.contrato)) from ids i where i.h = p_h
$$;
create function pg_temp.pide(p_h text, p_claves text[], p_obs text, p_visto text, p_clave text) returns text language sql as $$
  select format('select app.fn_pedir_material(null, %L, %L, %L, null, %s, %s) ->> ''solicitud_id''', i.estancia,
    (select jsonb_agg(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', c))) order by n)
       from unnest(p_claves) with ordinality x (c, n)), p_obs, p_clave, p_visto) from ids i where i.h = p_h
$$;
-- Lo que tiene enfrente quien abre el pedido en ese momento.
create function pg_temp.visto(p_h text) returns jsonb language sql as $$
  select jsonb_build_object('observaciones', j -> 'observaciones',
           'opciones', (select coalesce(jsonb_agg(jsonb_build_object('id', o -> 'id')), '[]') from jsonb_array_elements(j -> 'opciones') o),
           'confirmadas', (select coalesce(jsonb_agg(jsonb_build_object('id', o -> 'id')), '[]') from jsonb_array_elements(j -> 'opciones') o where o ->> 'estado' = 'confirmada'))
    from (select app.pedido_material(null, i.estancia) as j from ids i where i.h = p_h) x
$$;
create function pg_temp.opcion(p_h text) returns uuid language sql as $$
  select o.id from ids i join public.solicitudes_material m on m.estancia_id = i.estancia and m.anulada_en is null
    join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null where i.h = p_h order by o.orden limit 1
$$;

-- 1. El pedido: pedir, y cambiar solo la observación.
do $$
declare
  vacio constant text := $v$'{"opciones": [], "observaciones": null, "confirmadas": []}'$v$;
  v text;
  f jsonb;
begin
  perform pg_temp.repetir('pedir', pg_temp.pide('a', '{060.725.1642}', 'Traer motor', vacio, '$C'),
    pg_temp.pide('a', '{060.725.1212}', 'Traer motor', 'pg_temp.visto(''a'')', 'null'),
    'select pg_temp.pedido(''a'')', pg_temp.pide('b', '{060.725.1212}', null, vacio, '$C'), 'select pg_temp.pedido(''b'')');
  -- La misma clave con otra cosa, o habiendo visto otra, no pasa por repetida.
  f := pg_temp.falla(replace(pg_temp.pide('a', '{060.725.1642}', 'Traer motor', 'pg_temp.visto(''a'')', '$C'), '$C', quote_literal(pg_temp.k('repetir pedir'))));
  assert f ->> 'pista' = 'clave_usada', 'pedir, con otro visto: ' || coalesce(f::text, 'ok');
  perform pg_temp.soy('ana');
  v := quote_literal(pg_temp.visto('a'));
  perform pg_temp.repetir('observación', pg_temp.pide('a', '{060.725.1212}', 'Sin motor', v, '$C'),
    pg_temp.pide('a', '{060.725.1212}', 'Traer motor', 'pg_temp.visto(''a'')', 'null'), 'select pg_temp.pedido(''a'')',
    pg_temp.pide('b', '{060.725.1212}', 'Sin motor', 'pg_temp.visto(''b'')', '$C'), 'select pg_temp.pedido(''b'')');
  -- Lo que Ana no tocó sí puede cambiar: su observación sigue, y las piezas las cambió Beto.
  perform pg_temp.soy('ana');
  v := pg_temp.pide('a', '{060.725.1212}', 'Urge', quote_literal(pg_temp.visto('a')), quote_literal(pg_temp.k('urge')));
  execute v;
  perform pg_temp.soy('beto');
  execute pg_temp.pide('a', '{060.725.1337}', 'Urge', 'pg_temp.visto(''a'')', 'null');
  perform pg_temp.soy('ana');
  f := pg_temp.falla(v);
  assert f is null and pg_temp.pedido('a') like '%Urge%060.725.1337%', 'lo que no tocó: ' || f::text;
end $$;

-- 2. La marca a mano.
do $$
begin
  perform pg_temp.repetir('marca',
    format('select app.fn_marcar_opcion_material(%L, ''confirmada'', null, %L, $C) ->> ''solicitud_id''', pg_temp.opcion('a'), jsonb_build_object(pg_temp.opcion('a'), null)),
    format('select app.fn_marcar_opcion_material(%L, ''pendiente'', null, %L)', pg_temp.opcion('a'), jsonb_build_object(pg_temp.opcion('a'), 'confirmada')),
    'select pg_temp.pedido(''a'')',
    format('select app.fn_marcar_opcion_material(%L, ''confirmada'', null, %L, $C)', pg_temp.opcion('b'), jsonb_build_object(pg_temp.opcion('b'), null)),
    'select pg_temp.pedido(''b'')');
end $$;

-- 3. El material usado: una pieza, y «No se usó».
do $$
declare
  q constant text := 'select app.fn_guardar_material_usado(%L, %L, null, %s, %L) is not null';
  a uuid := (select cirugia from ids where h = 'a');
  b uuid := (select cirugia from ids where h = 'b');
  nada constant text := '{"opcion": null, "no_se_uso": null}';
  una constant text := '{"renglones": [{"clave": "060.046.0315", "cantidad": 2}]}';
  tres constant text := '{"renglones": [{"clave": "060.046.0315", "cantidad": 3}]}';
begin
  perform pg_temp.repetir('usado', format(q, a, una, '$C', nada),
    format(q, a, tres, 'null', '{"opcion": null, "no_se_uso": false, "060.046.0315|": {"cantidad": 2}}'),
    'select pg_temp.usado(''a'')', format(q, b, una, '$C', nada), 'select pg_temp.usado(''b'')');
  perform pg_temp.repetir('no se usó', format(q, a, '{"no_se_uso": true}', '$C', '{"opcion": null, "no_se_uso": false, "060.046.0315|": {"cantidad": 3}}'),
    format(q, a, una, 'null', '{"opcion": null, "no_se_uso": true}'),
    'select pg_temp.usado(''a'')', format(q, b, tres, '$C', '{"opcion": null, "no_se_uso": false, "060.046.0315|": {"cantidad": 2}}'), 'select pg_temp.usado(''b'')');
end $$;

-- 4. El Excel: cambia un precio de los suyos, o se deshace la carga. Lo que no es del Excel no cuenta.
do $$
declare
  excel constant jsonb := jsonb_build_array(jsonb_build_object('fila', 8, 'clave_excel', '060.725.1642', 'clave', '060.725.1642', 'grupo', 'Grupo uno',
    'descripcion', (select descripcion_completa from public.claves_material_nacional where clave = '060.725.1642'), 'precio', 1100));
  archivo constant jsonb := '{"nombre": "prueba.xlsx", "hoja": "Hoja", "fila_encabezado": 7, "acomodo": {"clave": ["E"], "precio": "K"}}';
  a uuid := (select contrato from ids where h = 'a');
  b uuid := (select contrato from ids where h = 'b');
  cambia text;
  visto jsonb;
  caso text;
  q constant text := 'select x.importacion_id from app.fn_aplicar_excel_material(%L, %s, $C, %L, %L, ''{}'', %L) x';
begin
  foreach caso in array array['excel', 'excel deshecho'] loop
    perform pg_temp.soy('ana');
    cambia := case caso when 'excel' then format('select app.fn_poner_precio_contrato(k.id, 1200, k.version) from public.contrato_claves k where k.contrato_id = %L', a)
                else format('select app.fn_deshacer_excel_material(i.id, i.version) from public.importaciones_contrato i where i.contrato_id = %L and i.idempotencia = %L', a, pg_temp.k('repetir ' || caso)) end;
    select jsonb_object_agg(k.clave, k.precio_unitario) into visto from public.contrato_claves k where k.contrato_id = a;
    perform pg_temp.repetir(caso,
      format(q, a, (select version from public.contratos_material where id = a), archivo, excel, visto), cambia, 'select pg_temp.del_contrato(''a'')',
      format(q, b, (select version from public.contratos_material where id = b), archivo, jsonb_set(excel, '{0,precio}', to_jsonb(case caso when 'excel' then 900 else 950 end)),
        (select jsonb_object_agg(k.clave, k.precio_unitario) from public.contrato_claves k where k.contrato_id = b)),
      'select pg_temp.del_contrato(''b'')', 'conflicto_version');
  end loop;
end $$;

-- 5. Grupos y contrato nuevos: si alguien quitó lo que se agregó, repetir no contesta que está.
do $$
declare
  q constant text := 'select app.fn_agregar_grupos_contrato(%L, ''[{"nombre": "Grupo dos", "claves": ["060.725.1212"]}]'', %s, $C)';
  a uuid := (select contrato from ids where h = 'a');
  b uuid := (select contrato from ids where h = 'b');
  nuevo constant text := $q$select x.contrato_id from app.fn_agregar_contrato_material(null, '{"nombre": "Otra Ficticia"}',
    '{"numero": "LP-NUEVO", "anio": 2031, "vigente_desde": "2031-01-01", "vigente_hasta": "2031-12-31"}', '[{"nombre": "Grupo tres", "claves": ["060.725.1337"]}]', $C) x$q$;
  cuantos constant text := 'select concat_ws('' '', count(*), sum(version), count(desactivado_en)) from public.contratos_material where numero = ''LP-NUEVO'' and servicio_id = %L';
begin
  perform pg_temp.repetir('grupos', format(q, a, (select version from public.contratos_material where id = a)),
    format('update public.contrato_claves set activo = false where contrato_id = %L and clave = ''060.725.1212''', a), 'select pg_temp.del_contrato(''a'')',
    format(q, b, (select version from public.contratos_material where id = b)), 'select pg_temp.del_contrato(''b'')', 'conflicto_version');
  perform pg_temp.repetir('contrato', nuevo,
    'update public.contratos_material set desactivado_en = now() where numero = ''LP-NUEVO'' and servicio_id = ' || quote_literal(pg_temp.k('sa')),
    format(cuantos, pg_temp.k('sa')), nuevo, format(cuantos, pg_temp.k('sb')), 'conflicto_version');
end $$;

rollback;
