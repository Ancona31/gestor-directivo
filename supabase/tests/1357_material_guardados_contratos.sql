-- 1357 · Los guardados de proveedores y contratos, dato por dato, con dos hospitales. Lo de dos personas a la vez está en
-- guardados_material.sh; aquí: una sola firma, lo que no se escribe, mezclas inválidas, claves y el vecino.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1357-' || n)::uuid $$;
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

create temp table ids (h text primary key, empresa uuid, contrato uuid, fila uuid, grupo uuid) on commit drop;
do $$
declare h text; x record; hoy date;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    hoy := app.hoy_del_servicio(pg_temp.k('s' || h));
    select * into x from app.fn_agregar_contrato_material(null, '{"nombre": "Empresa Ficticia"}', jsonb_build_object(
      'numero', 'LP-1357', 'anio', 2026, 'vigente_desde', hoy - 100, 'vigente_hasta', hoy + 100),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
    insert into ids select h, x.empresa_id, x.contrato_id, k.id, k.grupo_id from public.contrato_claves k where k.contrato_id = x.contrato_id;
  end loop;
end $$;

-- 1. Una sola firma de cada una: dos harían ambigua la llamada de la app.
do $$
begin
  assert not exists (select from pg_proc where pronamespace = 'app'::regnamespace and proname in (
    'fn_anotar_extension_contrato', 'fn_poner_precio_contrato', 'fn_guardar_empresa_proveedora', 'fn_ligar_proveedor_material',
    'fn_guardar_contrato_material', 'fn_mover_clave_contrato') group by proname having count(*) > 1);
end $$;

-- 2. Empresa: se guarda solo lo tocado; si ya está así, no se escribe; sin tocar nada, tampoco.
do $$
declare
  a ids;
  e public.empresas_proveedoras;
  v integer;
  f jsonb;
  vacia constant jsonb := '{"nombre": "Empresa Ficticia", "contacto": null, "telefono": null, "correo": null}';
begin
  select * into a from ids where h = 'a';
  perform pg_temp.soy('beto');
  perform app.fn_guardar_empresa_proveedora(a.empresa, 'Empresa Ficticia', null, '999 111', null, 0, vacia);
  perform pg_temp.soy('ana');
  v := app.fn_guardar_empresa_proveedora(a.empresa, 'Empresa  Ficticia', 'Contacto', null, null, 0, vacia);
  select * into e from public.empresas_proveedoras where id = a.empresa;
  assert (e.contacto, e.telefono, e.version) = ('Contacto', '999 111', v), 'los dos quedan';
  assert app.fn_guardar_empresa_proveedora(a.empresa, 'Empresa Ficticia', null, '999 111', null, 0, vacia) = v, 'ya está así: no se escribe';
  assert app.fn_guardar_empresa_proveedora(a.empresa, 'Empresa Ficticia', null, null, null, 0, vacia) = v, 'sin tocar nada, no se escribe';
  f := pg_temp.falla(format($q$select app.fn_guardar_empresa_proveedora(%L, 'Empresa Ficticia', 'Otro', '888', null, 0, %L)$q$, a.empresa, vacia));
  assert f ->> 'codigo' = 'PT409' and jsonb_array_length(f #> '{detalle,datos}') = 2, 'dos datos a la vez: ' || f::text;
  assert f #> '{detalle,datos,0,por,tu}' = 'true' and f #>> '{detalle,datos,1,por,nombre}' = 'Beto Jefe', f::text;
  assert (select telefono from public.empresas_proveedoras where id = a.empresa) = '999 111', 'nada a medias';
  f := pg_temp.falla(format($q$select app.fn_guardar_empresa_proveedora(%L, 'Empresa Ficticia', 'Otro', null, null, 0, '{}')$q$, a.empresa));
  assert f ->> 'pista' = 'falta_visto', f::text;
end $$;

-- 3. Contrato: lo mezclado se vuelve a validar. Beto lo acorta; Ana, sin verlo, lo empieza después de ese fin.
do $$
declare
  a ids;
  c public.contratos_material;
  visto jsonb;
  f jsonb;
  q constant text := 'select app.fn_guardar_contrato_material(%L, ''LP-1357'', 2026, %L, %L, null, null, null, 0, %L)';
begin
  select * into a from ids where h = 'a';
  select * into c from public.contratos_material where id = a.contrato;
  visto := jsonb_build_object('numero', c.numero, 'anio', c.anio, 'vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta,
                              'partida', null, 'monto_minimo', null, 'monto_maximo', null);
  perform pg_temp.soy('beto');
  execute format(q, c.id, c.vigente_desde, c.vigente_desde + 10, visto);
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format(q, c.id, c.vigente_desde + 20, c.vigente_hasta, visto));
  assert f ->> 'codigo' = '22023', 'la vigencia terminaría antes de empezar: ' || f::text;
  execute format(q, c.id, c.vigente_desde + 5, c.vigente_hasta, visto);
  assert (select (x.vigente_desde, x.vigente_hasta) = (c.vigente_desde + 5, c.vigente_desde + 10) from public.contratos_material x
           where x.id = c.id), 'cada quien, su fecha';
  assert (select k.vigente_desde = c.vigente_desde + 5 from public.contrato_claves k where k.id = a.fila), 'las claves siguen al contrato';
end $$;

-- 4. Clave contra repetidos: con otros datos no vale; la misma en otro hospital es otra.
do $$
declare
  a ids; b ids; x uuid;
  hoy date := app.hoy_del_servicio(pg_temp.k('sa'));
begin
  select * into a from ids where h = 'a';
  select * into b from ids where h = 'b';
  perform pg_temp.soy('ana');
  x := app.fn_anotar_extension_contrato(a.contrato, hoy, 400000, 'Oficio', pg_temp.k('clave'));
  assert app.fn_anotar_extension_contrato(a.contrato, hoy, 400000, ' Oficio ', pg_temp.k('clave')) = x, 'contesta lo mismo';
  assert pg_temp.falla(format('select app.fn_anotar_extension_contrato(%L, %L, 1, null, %L)', a.contrato, hoy, pg_temp.k('clave')))
         ->> 'pista' = 'clave_usada';
  perform pg_temp.soy('carla');
  assert app.fn_anotar_extension_contrato(b.contrato, hoy, 5, null, pg_temp.k('clave')) <> x;
  assert (select count(*) = 1 and sum(monto) = 400000 from public.contrato_extensiones where contrato_id = a.contrato);
  assert (select count(*) = 1 and sum(monto) = 5 from public.contrato_extensiones where contrato_id = b.contrato);
end $$;

-- 5. Ligar: por la regla y sin salir del hospital. Quitar es dejarla sin empresa.
do $$
declare
  a ids; b ids; f jsonb;
  q constant text := 'select app.fn_ligar_proveedor_material(%L, %L, %L)';
begin
  select * into a from ids where h = 'a';
  select * into b from ids where h = 'b';
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format(q, pg_temp.k('prov-a'), b.empresa, '{"empresa": null}')) ->> 'codigo' = '42501', 'empresa del vecino';
  assert pg_temp.falla(format(q, pg_temp.k('prov-b'), a.empresa, '{"empresa": null}')) ->> 'codigo' = '42501', 'persona del vecino';
  perform app.fn_ligar_proveedor_material(pg_temp.k('prov-a'), a.empresa, '{"empresa": null}');
  assert (select (m.referencia_externa, m.empresa_nombre) = (a.empresa, 'Empresa') from public.proveedores_miembros m
           where m.personal_id = pg_temp.k('prov-a')), 'solo cambia a qué empresa está ligada';
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format(q, pg_temp.k('prov-a'), null, '{"empresa": null}'));
  assert f is not null and f #>> '{detalle,datos,0,ahora}' = a.empresa::text and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Jefa', f::text;
  perform app.fn_ligar_proveedor_material(pg_temp.k('prov-a'), null, jsonb_build_object('empresa', a.empresa));
  assert (select m.referencia_externa is null from public.proveedores_miembros m where m.personal_id = pg_temp.k('prov-a'));
end $$;

-- 6. Se perdió la respuesta y se repite: sin cambios de nadie contesta lo mismo y no escribe; si Beto lo cambió (aunque sea
-- para regresarlo a como Ana lo vio), choca con su nombre y no dice «ok». La vecina, con la misma clave y lo suyo, guarda.
-- Con el interruptor apagado tampoco dice «ok»: se rechaza como una versión vieja (más en 1357_material_repetir_apagado.sql).
-- $C = la clave.
create function pg_temp.repetir(caso text, q text, cambia text, mira text, q_vecina text, mira_vecina text) returns void
language plpgsql as $$
declare
  c constant text := quote_literal(pg_temp.k('repetir ' || caso));
  uno text; dos text; antes text; ahora text; f jsonb;
begin
  perform pg_temp.soy('ana');
  execute replace(q, '$C', c) into uno;
  execute mira into antes;
  execute replace(q, '$C', c) into dos;
  execute mira into ahora;
  assert uno is not distinct from dos and antes = ahora, caso || ': repetir sin cambios de nadie contesta lo mismo y no escribe';
  perform pg_temp.soy('carla');
  execute mira_vecina into antes;
  execute replace(q_vecina, '$C', c);
  execute mira_vecina into ahora;
  assert antes is distinct from ahora, caso || ': la clave de A no estorba a la vecina';
  perform pg_temp.soy('beto');
  execute cambia;
  execute mira into antes;
  perform pg_temp.soy('ana');
  f := pg_temp.falla(replace(q, '$C', c));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Jefe',
    caso || ': Beto lo cambió y repetir dice que se guardó: ' || coalesce(f::text, 'ok');
  execute mira into ahora;
  assert antes = ahora, caso || ': repetir pisa lo de Beto';
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', false);
  f := pg_temp.falla(replace(q, '$C', c));
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', true);
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'conflicto_version', caso || ': apagado, repetir dice que se guardó: ' || coalesce(f::text, 'ok');
  execute mira into ahora;
  assert antes = ahora, caso || ': apagado, repetir pisa lo de Beto';
end $$;
do $$
declare
  a ids; b ids; c public.contratos_material; d public.contratos_material; e public.empresas_proveedoras;
  fila constant text := 'select x::text from public.contrato_claves x where x.id = %L';
begin
  select * into a from ids where h = 'a';
  select * into b from ids where h = 'b';
  select * into c from public.contratos_material where id = a.contrato;
  select * into d from public.contratos_material where id = b.contrato;
  select * into e from public.empresas_proveedoras where id = a.empresa;
  insert into public.contrato_grupos (id, unidad_id, servicio_id, contrato_id, nombre, orden, vigente_desde, vigente_hasta, creado_por, actualizado_por)
  select pg_temp.k('dos-' || i.h), g.unidad_id, g.servicio_id, g.contrato_id, 'Grupo dos', 9, g.vigente_desde, g.vigente_hasta, g.creado_por, g.creado_por
    from ids i join public.contrato_grupos g on g.id = i.grupo;

  perform pg_temp.repetir('precio',
    format('select app.fn_poner_precio_contrato(%L, 100, 0, ''{"precio": null}'', $C)', a.fila),
    format('select app.fn_poner_precio_contrato(%L, null, 0, ''{"precio": 100}'')', a.fila), format(fila, a.fila),
    format('select app.fn_poner_precio_contrato(%L, 7, 0, ''{"precio": null}'', $C)', b.fila), format(fila, b.fila));
  perform pg_temp.repetir('mover',
    format('select app.fn_mover_clave_contrato(%L, %L, 0, %L, $C)', a.fila, pg_temp.k('dos-a'), jsonb_build_object('grupo', a.grupo)),
    format('select app.fn_mover_clave_contrato(%L, %L, 0, %L)', a.fila, a.grupo, jsonb_build_object('grupo', pg_temp.k('dos-a'))), format(fila, a.fila),
    format('select app.fn_mover_clave_contrato(%L, %L, 0, %L, $C)', b.fila, pg_temp.k('dos-b'), jsonb_build_object('grupo', b.grupo)), format(fila, b.fila));
  perform pg_temp.repetir('empresa',
    format('select app.fn_guardar_empresa_proveedora(%L, %L, %L, ''999 333'', null, 0, %L, $C)', a.empresa, e.nombre, e.contacto,
      jsonb_build_object('nombre', e.nombre, 'contacto', e.contacto, 'telefono', e.telefono, 'correo', e.correo)),
    format('select app.fn_guardar_empresa_proveedora(%L, %L, %L, ''999 444'', null, 0, %L)', a.empresa, e.nombre, e.contacto,
      jsonb_build_object('nombre', e.nombre, 'contacto', e.contacto, 'telefono', '999 333', 'correo', e.correo)),
    format('select x::text from public.empresas_proveedoras x where x.id = %L', a.empresa),
    format('select app.fn_guardar_empresa_proveedora(%L, ''Empresa Ficticia'', null, ''1'', null, 0,
      ''{"nombre": "Empresa Ficticia", "contacto": null, "telefono": null, "correo": null}'', $C)', b.empresa),
    format('select x::text from public.empresas_proveedoras x where x.id = %L', b.empresa));
  -- Un dato que Ana no tocó sí puede cambiar: repetir sigue siendo «ok».
  perform pg_temp.soy('ana');
  perform app.fn_guardar_empresa_proveedora(a.empresa, e.nombre, e.contacto, '999 555', null, 0,
    jsonb_build_object('nombre', e.nombre, 'contacto', e.contacto, 'telefono', '999 444', 'correo', null), pg_temp.k('otro dato'));
  perform pg_temp.soy('beto');
  perform app.fn_guardar_empresa_proveedora(a.empresa, e.nombre, 'Contacto de Beto', '999 555', null, 0,
    jsonb_build_object('nombre', e.nombre, 'contacto', e.contacto, 'telefono', '999 555', 'correo', null));
  perform pg_temp.soy('ana');
  perform app.fn_guardar_empresa_proveedora(a.empresa, e.nombre, e.contacto, '999 555', null, 0,
    jsonb_build_object('nombre', e.nombre, 'contacto', e.contacto, 'telefono', '999 444', 'correo', null), pg_temp.k('otro dato'));
  assert (select x.contacto = 'Contacto de Beto' from public.empresas_proveedoras x where x.id = a.empresa);
  -- La misma clave con otro visto no pasa como repetida.
  assert pg_temp.falla(format('select app.fn_poner_precio_contrato(%L, 100, 0, ''{"precio": 5}'', %L)', a.fila, pg_temp.k('repetir precio')))
         ->> 'pista' = 'clave_usada';
  perform pg_temp.repetir('ligar',
    format('select app.fn_ligar_proveedor_material(%L, %L, ''{"empresa": null}'', $C)', pg_temp.k('prov-a'), a.empresa),
    format('select app.fn_ligar_proveedor_material(%L, null, %L)', pg_temp.k('prov-a'), jsonb_build_object('empresa', a.empresa)),
    format('select x::text from public.proveedores_miembros x where x.personal_id = %L', pg_temp.k('prov-a')),
    format('select app.fn_ligar_proveedor_material(%L, %L, ''{"empresa": null}'', $C)', pg_temp.k('prov-b'), b.empresa),
    format('select x::text from public.proveedores_miembros x where x.personal_id = %L', pg_temp.k('prov-b')));
  perform pg_temp.repetir('contrato',
    format('select app.fn_guardar_contrato_material(%L, ''LP-1357'', 2026, %L, %L, ''Partida 1'', null, null, 0, %L, $C)', c.id, c.vigente_desde, c.vigente_hasta,
      jsonb_build_object('numero', 'LP-1357', 'anio', 2026, 'vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta, 'partida', null, 'monto_minimo', null, 'monto_maximo', null)),
    format('select app.fn_guardar_contrato_material(%L, ''LP-1357'', 2026, %L, %L, null, null, null, 0, %L)', c.id, c.vigente_desde, c.vigente_hasta,
      jsonb_build_object('numero', 'LP-1357', 'anio', 2026, 'vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta, 'partida', 'Partida 1', 'monto_minimo', null, 'monto_maximo', null)),
    format('select x::text from public.contratos_material x where x.id = %L', c.id),
    format('select app.fn_guardar_contrato_material(%L, ''LP-1357'', 2026, %L, %L, ''Partida 1'', null, null, 0, %L, $C)', d.id, d.vigente_desde, d.vigente_hasta,
      jsonb_build_object('numero', 'LP-1357', 'anio', 2026, 'vigente_desde', d.vigente_desde, 'vigente_hasta', d.vigente_hasta, 'partida', null, 'monto_minimo', null, 'monto_maximo', null)),
    format('select x::text from public.contratos_material x where x.id = %L', d.id));
  -- La extensión que otra persona quitó: repetirla no la anotó.
  perform pg_temp.repetir('extension',
    format('select app.fn_anotar_extension_contrato(%L, %L, 900, null, $C)', c.id, c.vigente_desde),
    format('select app.fn_anular_extension_contrato(x.id, x.version) from public.contrato_extensiones x where x.contrato_id = %L and x.monto = 900', c.id),
    format('select coalesce(string_agg(x::text, '','' order by x.id), '''') from public.contrato_extensiones x where x.contrato_id = %L', c.id),
    format('select app.fn_anotar_extension_contrato(%L, %L, 900, null, $C)', d.id, d.vigente_desde),
    format('select coalesce(string_agg(x::text, '','' order by x.id), '''') from public.contrato_extensiones x where x.contrato_id = %L', d.id));
  -- Como estaban, para lo que sigue.
  perform pg_temp.soy('carla');
  perform app.fn_poner_precio_contrato(b.fila, null, 0, '{"precio": 7}');
  perform app.fn_mover_clave_contrato(b.fila, b.grupo, 0, jsonb_build_object('grupo', pg_temp.k('dos-b')));
end $$;

-- 7. El vecino, con la regla encendida y los ids de A: ni cambia nada ni se entera de quién.
do $$
declare
  a ids; b ids; q text; f jsonb;
begin
  select * into a from ids where h = 'a';
  select * into b from ids where h = 'b';
  perform pg_temp.soy('carla');
  foreach q in array array[
    format('select app.fn_poner_precio_contrato(%L, 1, 1, ''{"precio": 2}'')', a.fila),
    format('select app.fn_mover_clave_contrato(%L, %L, 1, ''{"grupo": null}'')', a.fila, b.grupo),
    format('select app.fn_anotar_extension_contrato(%L, date ''2026-01-01'', 1, null, gen_random_uuid())', a.contrato),
    format('select app.fn_guardar_empresa_proveedora(%L, ''Otra'', null, null, null, 1, ''{}'')', a.empresa),
    format('select app.fn_guardar_contrato_material(%L, ''Otro'', 2026, date ''2026-01-01'', date ''2026-01-01'', null, null, null, 1, ''{}'')', a.contrato)] loop
    f := pg_temp.falla(q);
    assert f ->> 'codigo' = '42501' and f -> 'detalle' = 'null', q || f::text;
  end loop;
  -- Su clave a un grupo de A: tampoco.
  assert pg_temp.falla(format('select app.fn_mover_clave_contrato(%L, %L, 1, %L)', b.fila, a.grupo,
                              jsonb_build_object('grupo', b.grupo))) ->> 'codigo' = '22023';
  assert (select precio_unitario is null and activo from public.contrato_claves where id = a.fila);
end $$;

rollback;
