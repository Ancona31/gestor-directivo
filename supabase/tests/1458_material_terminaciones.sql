-- 1458 · La misma clave con distinta terminación son piezas distintas: cada una con su renglón y su precio en el contrato, y
-- su terminación en el pedido y en lo usado. Empresa, contrato y precios inventados; las claves son del catálogo público.
-- 1. Un contrato de antes, con las dos juntas, lo avisa y no cambia solo; al volver a subir su Excel quedan separadas, el
--    renglón de antes conserva su id, lo pedido sigue igual, y subirlo otra vez no duplica. Deshacer lo regresa.
-- 2. Se pide y se usa cada una; el precio es el suyo, y sin elegir no se inventa.
-- 3. La vecina, con lo mismo, no ve ni cambia nada de A.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1458-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('sesion-' || n)), true) $$;
create function pg_temp.error_de(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'pasó';
exception when others then
  return sqlstate;
end $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 'ortopedia'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k(x), false from unnest(array['ana', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Ana Jefa', pg_temp.k('ana')),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'jefe', 'Carla Vecina', pg_temp.k('carla'));

create temp table ids (h text primary key, contrato uuid, estancia uuid, cirugia uuid) on commit drop;
grant select on ids to public;
do $$
declare h text; x record; hoy date; v_e uuid; v_c uuid;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    hoy := app.hoy_del_servicio(pg_temp.k('s' || h));
    select * into x from app.fn_agregar_contrato_material(null, '{"nombre": "Empresa Ficticia"}', jsonb_build_object(
      'numero', 'LP-1458', 'anio', extract(year from hoy)::integer, 'vigente_desde', hoy - 100, 'vigente_hasta', hoy + 100),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642", "060.725.1741"]}]');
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

create function pg_temp.id_contrato(h text) returns uuid language sql as $$ select contrato from ids where ids.h = $1 $$;
-- Los renglones de un contrato: clave con terminación = precio.
create function pg_temp.renglones(h text) returns text language sql as $$
  select string_agg(clave || terminacion || '=' || coalesce(precio_unitario::numeric(9, 0)::text, '-'), ' ' order by clave, terminacion)
    from public.contrato_claves where contrato_id = pg_temp.id_contrato(h) and activo $$;
create function pg_temp.excel() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('fila', f, 'clave_excel', k || t, 'clave', k, 'grupo', 'Grupo uno', 'precio', p,
                                      'descripcion', (select descripcion_completa from public.claves_material_nacional where clave = k)) order by f)
    from (values (8, '060.725.1642', '.00.01', 100), (9, '060.725.1642', '.00.02', 120), (10, '060.725.1741', '', 50)) x (f, k, t, p) $$;
create function pg_temp.subir(h text, que jsonb, decide jsonb default '{}') returns record language sql as $$
  select x from app.fn_aplicar_excel_material(pg_temp.id_contrato(h),
    (select version from public.contratos_material where id = pg_temp.id_contrato(h)), gen_random_uuid(),
    '{"nombre": "prueba.xlsx", "hoja": "Hoja", "fila_encabezado": 1, "acomodo": {"clave": "A"}}', que, decide) x $$;
create function pg_temp.vecina() returns text language sql as $$
  select md5(string_agg(x, ',' order by x)) from (
    select k::text as x from public.contrato_claves k where servicio_id = pg_temp.k('sb')
    union all select r::text from public.solicitud_material_renglones r where servicio_id = pg_temp.k('sb')
    union all select r::text from public.material_usado_renglones r where servicio_id = pg_temp.k('sb')
    union all select c::text from public.material_usado_costos c where servicio_id = pg_temp.k('sb')) y $$;

-- ── 0. Cómo se lee ───────────────────────────────────────────────────────────────────────────────
do $$ begin
  assert (select array_agg(app.terminacion_de_clave(x) order by o) from unnest(array['060.725.5338.00.01', '60 · 725 · 5338', '060-725-5338-01',
            '060 725 5338 00 02', '060.725.5338', '', null]) with ordinality z (x, o)) = array['.00.01', '', '.01', '.00.02', '', '', ''];
end $$;

-- ── 1. El contrato ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  antes uuid; p jsonb; foto text; fotos text;
  c constant text := '060.725.1642';
begin
  perform pg_temp.soy('ana');
  -- Lo pedido antes de separar.
  p := app.fn_pedir_material((select cirugia from ids where h = 'a'), null,
         '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1642", "medida": "", "cantidad": 1}]}]');
  -- Como quedaba antes: se subió con las dos y se guardó una.
  perform pg_temp.subir('a', pg_temp.excel());
  update public.contrato_claves set activo = false where contrato_id = pg_temp.id_contrato('a') and terminacion = '.00.02';
  set local session_replication_role = replica;
  delete from public.contrato_claves where contrato_id = pg_temp.id_contrato('a') and terminacion = '.00.02';
  update public.contrato_claves set terminacion = '' where contrato_id = pg_temp.id_contrato('a');
  update public.contratos_material set version = version + 1 where id = pg_temp.id_contrato('a');
  set local session_replication_role = origin;
  select id into antes from public.contrato_claves where contrato_id = pg_temp.id_contrato('a') and clave = c;
  assert (select to_jsonb(e) #>> '{contratos,0,juntadas}' from app.empresa_proveedora((select empresa_id from public.contratos_material
            where id = pg_temp.id_contrato('a'))) e) = '1', 'no avisa que conviene volver a subirlo';
  select md5(string_agg(r::text, ',' order by r.id)) into foto from public.solicitud_material_renglones r where servicio_id = pg_temp.k('sa');

  -- El cotejo no las da por repetidas.
  assert not exists (select from app.cotejo_excel_material(pg_temp.id_contrato('a'), pg_temp.excel(), '{}') where tipo = 'repetida' or pendiente),
    (select string_agg(e::text, E'\n') from app.cotejo_excel_material(pg_temp.id_contrato('a'), pg_temp.excel(), '{}') e where pendiente);
  perform pg_temp.subir('a', pg_temp.excel());
  assert pg_temp.renglones('a') = '060.725.1642.00.01=100 060.725.1642.00.02=120 060.725.1741=50', pg_temp.renglones('a');
  assert (select terminacion from public.contrato_claves where id = antes) = '.00.01', 'el renglón de antes toma la primera';
  assert app.terminaciones_juntadas(pg_temp.k('sa'), pg_temp.id_contrato('a')) = 0;
  assert foto = (select md5(string_agg(r::text, ',' order by r.id)) from public.solicitud_material_renglones r where servicio_id = pg_temp.k('sa')),
    'cambió lo pedido';

  -- Otra vez, y con otro precio en una sola.
  select md5(string_agg(id::text, ',' order by id)) into fotos from public.contrato_claves where contrato_id = pg_temp.id_contrato('a');
  perform pg_temp.subir('a', jsonb_set(pg_temp.excel(), '{1,precio}', '125'));
  assert pg_temp.renglones('a') = '060.725.1642.00.01=100 060.725.1642.00.02=125 060.725.1741=50', pg_temp.renglones('a');
  assert fotos = (select md5(string_agg(id::text, ',' order by id)) from public.contrato_claves where contrato_id = pg_temp.id_contrato('a')),
    'se duplicó o cambió de renglón';

  assert (select count(*) from app.claves_contratadas_material()) = 2, 'quién la trae sigue siendo por clave';
  assert (select claves from app.empresas_proveedoras() where contrato_id = pg_temp.id_contrato('a')) = 3, 'la lista cuenta cada pieza';

  -- El contrato que sigue se arma con el mismo grupo y conserva las terminaciones.
  p := (select jsonb_agg((y ->> 'clave') || (y ->> 'terminacion') order by y ->> 'clave', y ->> 'terminacion') from app.grupos_material_disponibles() g cross join jsonb_array_elements(to_jsonb(g) -> 'claves') y);
  assert p = '["060.725.1642.00.01", "060.725.1642.00.02", "060.725.1741"]', p::text;
  perform app.fn_agregar_contrato_material((select empresa_id from public.contratos_material where id = pg_temp.id_contrato('a')), null,
    jsonb_build_object('numero', 'LP-1458-B', 'anio', extract(year from current_date)::integer + 1,
                       'vigente_desde', app.hoy_del_servicio(pg_temp.k('sa')) + 101, 'vigente_hasta', app.hoy_del_servicio(pg_temp.k('sa')) + 400),
    jsonb_build_array(jsonb_build_object('nombre', 'Grupo uno', 'claves', p)));
  assert (select string_agg(k.clave || k.terminacion, ' ' order by k.clave, k.terminacion) from public.contrato_claves k
            join public.contratos_material c on c.id = k.contrato_id where c.numero = 'LP-1458-B')
         = '060.725.1642.00.01 060.725.1642.00.02 060.725.1741', 'el contrato que sigue';

  -- La misma clave y la misma terminación, con otro precio, sí está repetida.
  assert exists (select from app.cotejo_excel_material(pg_temp.id_contrato('a'),
                   jsonb_set(jsonb_set(pg_temp.excel(), '{1,clave_excel}', '"060.725.1642.00.01"'), '{1,precio}', '130'), '{}') where tipo = 'repetida' and pendiente);
end $$;

-- ── 1b. Deshacer la que separó ───────────────────────────────────────────────────────────────────
do $$
declare carga uuid; antes uuid;
begin
  perform pg_temp.soy('carla');
  select id into antes from public.contrato_claves where contrato_id = pg_temp.id_contrato('b') and clave = '060.725.1642';
  perform pg_temp.subir('b', pg_temp.excel());
  assert pg_temp.renglones('b') = '060.725.1642.00.01=100 060.725.1642.00.02=120 060.725.1741=50', pg_temp.renglones('b');
  select id into carga from public.importaciones_contrato where contrato_id = pg_temp.id_contrato('b');
  perform app.fn_deshacer_excel_material(carga, (select version from public.contratos_material where id = pg_temp.id_contrato('b')));
  assert pg_temp.renglones('b') = '060.725.1642=- 060.725.1741=-', pg_temp.renglones('b');
  assert exists (select from public.contrato_claves where id = antes and terminacion = '' and activo);
  perform pg_temp.subir('b', pg_temp.excel());
  assert pg_temp.renglones('b') = '060.725.1642.00.01=100 060.725.1642.00.02=120 060.725.1741=50', 'después de deshacer: ' || pg_temp.renglones('b');
end $$;

-- ── 2. Pedir y usar ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  cir constant uuid := (select cirugia from ids where h = 'a');
  p jsonb; u jsonb; vecina constant text := pg_temp.vecina();
begin
  perform pg_temp.soy('ana');
  assert (select string_agg(clave || terminacion, ' ' order by clave, terminacion) from app.terminaciones_material())
         = '060.725.1642.00.01 060.725.1642.00.02';
  assert (select bool_and(descripcion <> '') from app.terminaciones_material());
  p := app.pedido_material(cir, null);
  p := app.fn_pedir_material(cir, null, '[{"renglones": [
         {"tipo": "pieza", "clave": "060.725.1642", "terminacion": ".00.01", "medida": "", "cantidad": 1},
         {"tipo": "pieza", "clave": "060.725.1642", "terminacion": ".00.02", "medida": "", "cantidad": 2}]}]', null, (p ->> 'version')::integer);
  p := app.pedido_material(cir, null);
  assert (select string_agg(y #>> '{}', ' ' order by y #>> '{}') from jsonb_path_query(p, '$.opciones[*].renglones[*].terminacion') y) = '.00.01 .00.02', p::text;
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1642", "terminacion": "1", "medida": "", "cantidad": 1}]}]', null, %s)$q$, cir, p ->> 'version')) = '22023';

  update public.cirugias set entrada_quirofano = now() - interval '1 hour' where id = cir;
  u := app.fn_guardar_material_usado(cir, '{"renglones": [
         {"clave": "060.725.1642", "terminacion": ".00.01", "medida": "", "cantidad": 1, "medidas": [{"valor": 8, "cantidad": 1}]},
         {"clave": "060.725.1642", "terminacion": ".00.02", "medida": "", "cantidad": 2, "medidas": [{"valor": 8, "cantidad": 2}]}]}');
  assert (select string_agg(r.terminacion || '=' || c.precio_unitario::integer, ' ' order by r.terminacion)
            from public.material_usado_renglones r join public.material_usado_costos c on c.renglon_id = r.id
           where r.servicio_id = pg_temp.k('sa') and r.anulado_en is null) = '.00.01=100 .00.02=125', 'cada una, su precio';
  assert (select string_agg(y #>> '{}', ' ' order by y #>> '{}') from jsonb_path_query(u, '$.renglones[*].terminacion') y) = '.00.01 .00.02', u::text;
  assert jsonb_array_length(u -> 'terminaciones') = 2 and u::text not like '%terminación de%';

  -- Sin elegir cuál: se guarda, el precio queda vacío y lo que falta se dice.
  u := app.fn_guardar_material_usado(cir, '{"renglones": [
         {"clave": "060.725.1642", "medida": "", "cantidad": 1, "medidas": [{"valor": 8, "cantidad": 1}]},
         {"clave": "060.725.1741", "medida": "", "cantidad": 1, "medidas": [{"valor": 8, "cantidad": 1}]}]}', (u ->> 'version')::integer);
  assert (select string_agg(r.clave || '=' || coalesce(c.precio_unitario::integer::text, '-'), ' ' order by r.clave)
            from public.material_usado_renglones r join public.material_usado_costos c on c.renglon_id = r.id
           where r.servicio_id = pg_temp.k('sa') and r.anulado_en is null) = '060.725.1642=- 060.725.1741=50', 'sin elegir';
  assert u::text like '%terminación de%', u::text;

  -- ── 3. La vecina ──
  assert vecina = pg_temp.vecina(), 'lo de A cambió algo de la vecina';
  perform pg_temp.soy('carla');
  assert pg_temp.error_de(format('select app.pedido_material(%L, null)', cir)) = 'P0002', pg_temp.error_de(format('select app.pedido_material(%L, null)', cir));
  assert app.precios_contrato_material(pg_temp.id_contrato('a')) = '{}';
  assert (select count(*) from app.terminaciones_material()) = 2, 'la vecina ve solo las suyas';
end $$;
rollback;
