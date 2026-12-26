-- 1357 · Con la protección APAGADA (o sin lo visto), se perdió la respuesta de un guardado y se repite con su misma clave: si nadie
-- cambió nada contesta lo mismo y no escribe; si otra persona ya lo cambió, se rechaza como una versión vieja y no dice «guardado».
-- Proveedores y contratos, y los tres de la 1341: respuesta del proveedor, «¿requiere material?» y «No requiere». Dos hospitales,
-- A y B: la vecina usa las mismas claves, y ni estorba ni se entera. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1357-apagado-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('sesion-' || n)), true) $$;
create function pg_temp.falla(q text) returns text language plpgsql as $$
declare s text; h text; d text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail;
  return concat_ws(':', s, nullif(h, ''), nullif(d, ''));
end $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.k('ua'), 'Hospital A', 'America/Mexico_City'), (pg_temp.k('ub'), 'Hospital B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) select pg_temp.k('s' || h), pg_temp.k('u' || h), 'Servicio ' || h, 'ortopedia' from unnest(array['a', 'b']) h;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select pg_temp.k('s' || h), pg_temp.k('u' || h), 40, '{}' from unnest(array['a', 'b']) h;
-- En cada hospital: Ana y Beto de jefatura, Ana y Beto residentes, y Ana y Beto de la misma empresa.
create temp table gente on commit drop as
  select p || '-' || t || '-' || h as quien, p, t, h from unnest(array['ana', 'beto']) p, unnest(array['jefe', 'residente', 'proveedor']) t, unnest(array['a', 'b']) h;
insert into auth.users (id, is_anonymous) select pg_temp.k(quien), t <> 'jefe' from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.k('p-' || quien), pg_temp.k('u' || h), pg_temp.k('s' || h), t::public.tipo_personal, 'Ficticia ' || quien,
         case when t = 'jefe' then pg_temp.k(quien) end from gente;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || quien), pg_temp.k('u' || h), pg_temp.k('s' || h), 'R2' from gente where t = 'residente';
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select pg_temp.k('p-' || quien), pg_temp.k('u' || h), pg_temp.k('s' || h), 'Empresa' from gente where t = 'proveedor';
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.k(quien), pg_temp.k('s' || h), pg_temp.k('u' || h), (case t when 'residente' then 'personal' else t end)::public.ambito_acceso,
         pg_temp.k('p-' || quien), true, false, 'pin', true from gente where t <> 'jefe';

-- El contrato, su fila y sus dos grupos.
create temp table ids (h text primary key, empresa uuid, contrato uuid, fila uuid, grupo uuid, dos uuid) on commit drop;
do $$
declare x text; r record; hoy date;
begin
  foreach x in array array['a', 'b'] loop
    perform pg_temp.soy('ana-jefe-' || x);
    hoy := app.hoy_del_servicio(pg_temp.k('s' || x));
    select * into r from app.fn_agregar_contrato_material(null, '{"nombre": "Empresa Ficticia"}', jsonb_build_object(
      'numero', 'LP-1357', 'anio', 2026, 'vigente_desde', hoy - 100, 'vigente_hasta', hoy + 100),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
    insert into public.contrato_grupos (id, unidad_id, servicio_id, contrato_id, nombre, orden, vigente_desde, vigente_hasta, creado_por, actualizado_por)
      select pg_temp.k('dos-' || x), g.unidad_id, g.servicio_id, g.contrato_id, 'Grupo dos', 9, g.vigente_desde, g.vigente_hasta, g.creado_por, g.creado_por
        from public.contrato_grupos g where g.contrato_id = r.contrato_id;
    insert into ids select x, r.empresa_id, r.contrato_id, k.id, k.grupo_id, pg_temp.k('dos-' || x)
      from public.contrato_claves k where k.contrato_id = r.contrato_id;
  end loop;
end $$;
do $$ begin
  assert not exists (select from public.proteccion_guardados p where p.servicio_id in (pg_temp.k('sa'), pg_temp.k('sb')) and p.modulo = 'material' and p.activo),
    'aquí todo va apagado';
end $$;

-- «q» guarda con la clave $C lo de Ana; «cambia», lo de Beto; «mira», lo que hay. Las tres llevan $H, el hospital, y van con cada tipo de cuenta.
-- «q» manda siempre la versión recién leída: lo que cuenta al repetir es la que dejó Ana, no la que traiga la pantalla.
create function pg_temp.repetir(caso text, cuenta text, q text, cambia text, mira text) returns void language plpgsql as $$
declare
  q_a constant text := replace(replace(q, '$C', quote_literal(pg_temp.k('clave ' || caso))), '$H', 'a');
  q_b constant text := replace(replace(q, '$C', quote_literal(pg_temp.k('clave ' || caso))), '$H', 'b');
  mira_a constant text := replace(mira, '$H', 'a');
  mira_b constant text := replace(mira, '$H', 'b');
  uno text; dos text; de_b text; antes text; ahora text;
begin
  perform pg_temp.soy('ana-' || cuenta || '-a');
  execute q_a into uno;
  execute mira_a into antes;
  -- La vecina, con la misma clave: la suya se guarda.
  perform pg_temp.soy('ana-' || cuenta || '-b');
  execute mira_b into ahora;
  execute q_b into de_b;
  execute mira_b into dos;
  assert ahora is distinct from dos, caso || ': la clave de A no estorba a la vecina';
  perform pg_temp.soy('ana-' || cuenta || '-a');
  execute q_a into dos;
  execute mira_a into ahora;
  assert uno is not distinct from dos and antes = ahora, caso || ': repetir sin cambios de nadie contesta lo mismo y no escribe';
  -- Lo de Beto va después, aunque aquí todo sea la misma transacción.
  update privado.guardados_recibidos set creado_en = creado_en - interval '1 hour' where clave = pg_temp.k('clave ' || caso);
  perform pg_temp.soy('beto-' || cuenta || '-a');
  execute replace(cambia, '$H', 'a');
  execute mira_a into antes;
  perform pg_temp.soy('ana-' || cuenta || '-a');
  assert pg_temp.falla(q_a) = 'PT409:conflicto_version', caso || ': Beto lo cambió y repetir contesta ' || pg_temp.falla(q_a);
  execute mira_a into ahora;
  assert antes = ahora, caso || ': repetir pisa lo de Beto';
  -- En el otro hospital nadie cambió nada.
  perform pg_temp.soy('ana-' || cuenta || '-b');
  execute q_b into dos;
  assert de_b is not distinct from dos, caso || ': lo de A estorba a la vecina';
end $$;

-- ── 1. Proveedores y contratos ──────────────────────────────────────────────────────────────────
create function pg_temp.version(tabla text, i uuid) returns integer language plpgsql as $$
declare v integer;
begin
  execute format('select version from public.%I where id = %L', tabla, i) into v;
  return v;
end $$;
create function pg_temp.partida(x text, p text, p_clave uuid default null) returns integer language sql as $$
  select app.fn_guardar_contrato_material(c.id, c.numero, c.anio, c.vigente_desde, c.vigente_hasta, p, null, null, c.version,
           jsonb_build_object('numero', c.numero, 'anio', c.anio, 'vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta,
                              'partida', null, 'monto_minimo', null, 'monto_maximo', null), p_clave)
    from public.contratos_material c join ids i on i.contrato = c.id where i.h = x $$;
select pg_temp.repetir('precio', 'jefe',
  $$ select app.fn_poner_precio_contrato(i.fila, 100, pg_temp.version('contrato_claves', i.fila), '{"precio": null}', $C) from ids i where i.h = '$H' $$,
  $$ select app.fn_poner_precio_contrato(i.fila, 250, pg_temp.version('contrato_claves', i.fila), '{"precio": 100}') from ids i where i.h = '$H' $$,
  $$ select x::text from public.contrato_claves x join ids i on i.fila = x.id where i.h = '$H' $$);
-- Sin lo visto (pantalla vieja), también encendido.
select app.proteger_guardados(pg_temp.k(x), 'material', true) from unnest(array['sa', 'sb']) x;
select pg_temp.repetir('precio sin lo visto', 'jefe',
  $$ select app.fn_poner_precio_contrato(i.fila, 300, pg_temp.version('contrato_claves', i.fila), null, $C) from ids i where i.h = '$H' $$,
  $$ select app.fn_poner_precio_contrato(i.fila, 350, pg_temp.version('contrato_claves', i.fila)) from ids i where i.h = '$H' $$,
  $$ select x::text from public.contrato_claves x join ids i on i.fila = x.id where i.h = '$H' $$);
select app.proteger_guardados(pg_temp.k(x), 'material', false) from unnest(array['sa', 'sb']) x;
-- Otro dato de la misma fila también cuenta: apagado, la versión es de la fila entera, como antes de la 1357.
select pg_temp.repetir('empresa', 'jefe',
  $$ select app.fn_guardar_empresa_proveedora(i.empresa, 'Empresa Ficticia', null, '999 111', null, pg_temp.version('empresas_proveedoras', i.empresa),
       '{"nombre": "Empresa Ficticia", "contacto": null, "telefono": null, "correo": null}', $C) from ids i where i.h = '$H' $$,
  $$ select app.fn_guardar_empresa_proveedora(i.empresa, 'Empresa Ficticia', 'Contacto de Beto', '999 111', null, pg_temp.version('empresas_proveedoras', i.empresa))
       from ids i where i.h = '$H' $$,
  $$ select x::text from public.empresas_proveedoras x join ids i on i.empresa = x.id where i.h = '$H' $$);
select pg_temp.repetir('contrato', 'jefe', $$ select pg_temp.partida('$H', 'Partida 1', $C) $$, $$ select pg_temp.partida('$H', 'Partida 2') $$,
  $$ select x::text from public.contratos_material x join ids i on i.contrato = x.id where i.h = '$H' $$);
select pg_temp.repetir('mover', 'jefe',
  $$ select app.fn_mover_clave_contrato(i.fila, i.dos, pg_temp.version('contratos_material', i.contrato), jsonb_build_object('grupo', i.grupo), $C) from ids i where i.h = '$H' $$,
  $$ select app.fn_mover_clave_contrato(i.fila, i.grupo, pg_temp.version('contratos_material', i.contrato), jsonb_build_object('grupo', i.dos)) from ids i where i.h = '$H' $$,
  $$ select x::text from public.contrato_claves x join ids i on i.fila = x.id where i.h = '$H' $$);
select pg_temp.repetir('ligar', 'jefe',
  $$ select app.fn_ligar_proveedor_material(pg_temp.k('p-ana-proveedor-$H'), i.empresa, '{"empresa": null}', $C) from ids i where i.h = '$H' $$,
  $$ select app.fn_ligar_proveedor_material(pg_temp.k('p-ana-proveedor-$H'), null) $$,
  $$ select x::text from public.proveedores_miembros x where x.personal_id = pg_temp.k('p-ana-proveedor-$H') $$);
-- La extensión: el dinero se suma una sola vez. Aunque cambie otra cosa del contrato sigue anotada, y repetir contesta lo mismo;
-- si Beto la quitó, se rechaza y no vuelve a anotarse sola.
select pg_temp.repetir('extensión', 'jefe',
  $$ select app.fn_anotar_extension_contrato(i.contrato, app.hoy_del_servicio(pg_temp.k('s$H')), 900, null, $C) from ids i where i.h = '$H' $$,
  $$ select app.fn_anular_extension_contrato(x.id, x.version) from public.contrato_extensiones x join ids i on i.contrato = x.contrato_id where i.h = '$H' $$,
  $$ select coalesce(string_agg(x::text, ',' order by x.id), '') from public.contrato_extensiones x join ids i on i.contrato = x.contrato_id where i.h = '$H' $$);
do $$
declare
  i ids; uno uuid;
  q text;
begin
  select * into i from ids where h = 'a';
  perform pg_temp.soy('ana-jefe-a');
  assert (select coalesce(sum(x.monto), 0) = 0 from public.contrato_extensiones x where x.contrato_id = i.contrato and x.activo);
  q := format('select app.fn_anotar_extension_contrato(%L, %L, 700, null, %L)', i.contrato, app.hoy_del_servicio(pg_temp.k('sa')), pg_temp.k('otra'));
  execute q into uno;
  perform pg_temp.soy('beto-jefe-a');
  perform pg_temp.partida('a', 'Partida 3');
  perform app.fn_anotar_extension_contrato(i.contrato, app.hoy_del_servicio(pg_temp.k('sa')), 50, 'De Beto');
  perform pg_temp.soy('ana-jefe-a');
  execute q into strict i.fila;
  assert i.fila = uno, 'sigue anotada: contesta lo mismo';
  assert (select sum(x.monto) = 750 from public.contrato_extensiones x where x.contrato_id = i.contrato and x.activo), 'el dinero, una sola vez';
end $$;

-- ── 2. Los de la 1341 ───────────────────────────────────────────────────────────────────────────
-- Tres pacientes en cada hospital: uno para contestar, otro para «No requiere» y otro con su cirugía dentro de tres días.
create temp table pac (h text, n text, id uuid, primary key (h, n)) on commit drop;
do $$
declare x text; y text; i integer := 0; c public.cirugias; v_sala uuid; v_serv uuid;
begin
  foreach x in array array['a', 'b'] loop
    perform pg_temp.soy('beto-residente-' || x);
    foreach y in array array['si', 'no', 'ficha', 'pedido'] loop
      i := i + 1;
      insert into pac values (x, y, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || i, 'urgencias', '91000000' || lpad(i::text, 2, '0'), '1M2000OR',
        'T14.2', 'Fractura', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
        p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid);
    end loop;
    perform app.fn_pedir_material(null, p.id, '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1642"}]}]') from pac p where p.h = x and p.n = 'pedido';
    perform pg_temp.soy('beto-jefe-' || x);
    perform app.fn_estrenar_quirofano();
    select s.id into v_serv from public.servicios_hospital s where s.servicio_argus_id = pg_temp.k('s' || x) and s.quitado_en is null;
    v_sala := app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino'), 'opera_fin_de_semana', true, 'fija', v_serv), null);
    insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto, procedimiento_planeado_texto, requiere_material, cirujano_id)
      select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura', 'Osteosíntesis', true, pg_temp.k('p-beto-jefe-' || x)
        from public.estancias e join pac p on p.id = e.id where p.h = x and p.n = 'pedido' returning * into c;
    perform app.quirofano_material_de_cirugia(c, true);
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno, inicio, fin, estado)
      select c.unidad_id, c.servicio_id, v_serv, c.id, v_sala, app.hoy_del_servicio(c.servicio_id) + 3, 'matutino',
             now() + interval '3 days', now() + interval '3 days 1 hour', 'programada';
    -- Las dos personas de la empresa.
    perform app.fn_ligar_proveedor_material(pg_temp.k('p-' || q || '-proveedor-' || x), i2.empresa) from ids i2, unnest(array['ana', 'beto']) q where i2.h = x;
  end loop;
end $$;
create function pg_temp.pac(x text, y text) returns uuid language sql as $$ select id from pac where h = x and n = y $$;
create function pg_temp.requiere(x text, y text) returns text language sql as $$
  select concat_ws('|', e::text, (select string_agg(p::text, ',' order by p.id) from public.pendientes p
                                   where p.estancia_id = e.id and p.tipo = 'material_osteosintesis'))
    from public.estancias e where e.id = pg_temp.pac(x, y) $$;
select pg_temp.repetir('contestar sí', 'residente',
  $$ select app.fn_contestar_material(pg_temp.pac('$H', 'si'), true, null, '{"requiere_material": null}', $C) $$,
  $$ select app.fn_contestar_material(pg_temp.pac('$H', 'si'), false) $$, $$ select pg_temp.requiere('$H', 'si') $$);
select pg_temp.repetir('contestar no', 'residente',
  $$ select app.fn_contestar_material(pg_temp.pac('$H', 'no'), false, null, '{"requiere_material": null}', $C) $$,
  $$ select app.fn_contestar_material(pg_temp.pac('$H', 'no'), true) $$, $$ select pg_temp.requiere('$H', 'no') $$);
-- Un pendiente de material que Beto abre después también es un «Sí»; el que ya estaba cuando Ana contestó «No», no la estorba.
select pg_temp.repetir('no, y luego un pendiente', 'residente',
  $$ select app.fn_contestar_material(pg_temp.pac('$H', 'ficha'), false, null, '{"requiere_material": null}', $C) $$,
  $$ select app.fn_crear_pendiente(pg_temp.pac('$H', 'ficha'), 'material_osteosintesis', 'Placa de prueba', '{"escrito": true}', gen_random_uuid()) $$,
  $$ select pg_temp.requiere('$H', 'ficha') $$);
do $$
begin
  perform pg_temp.soy('ana-residente-a');
  perform app.fn_contestar_material(pg_temp.pac('a', 'ficha'), false, null, null, pg_temp.k('ya estaba'));
  assert pg_temp.falla(format('select app.fn_contestar_material(%L, false, null, null, %L)', pg_temp.pac('a', 'ficha'), pg_temp.k('ya estaba'))) = 'ok';
end $$;
select pg_temp.repetir('no requiere', 'jefe',
  $$ select app.fn_material_no_requiere(pg_temp.pac('$H', 'si'), '{"requiere_material": null}', $C) $$,
  $$ select app.fn_contestar_material(pg_temp.pac('$H', 'si'), true) $$, $$ select pg_temp.requiere('$H', 'si') $$);
-- La respuesta del proveedor: sus claves y su nota.
create function pg_temp.contesta(x text, tengo boolean, p_nota text, p_clave uuid default null) returns jsonb language sql as $$
  select app.fn_responder_material(m.id, app.hoy_del_servicio(m.servicio_id) + 3, case when tengo then array[k.id] else '{}' end,
           case when tengo then '{}' else array[k.id] end, p_nota, jsonb_build_object(k.id::text, 'pendiente', 'nota', null), p_clave)
    from public.solicitudes_material m join public.solicitud_material_claves k on k.solicitud_id = m.id
   where m.estancia_id = pg_temp.pac(x, 'pedido') $$;
create function pg_temp.dicho(x text) returns text language sql as $$
  select string_agg(k::text, ',') from public.solicitudes_material m join public.solicitud_material_claves k on k.solicitud_id = m.id
   where m.estancia_id = pg_temp.pac(x, 'pedido') $$;
select pg_temp.repetir('proveedor', 'proveedor', $$ select pg_temp.contesta('$H', true, 'Llega el lunes', $C) $$,
  $$ select pg_temp.contesta('$H', false, 'Llega el lunes') $$, $$ select pg_temp.dicho('$H') $$);
select pg_temp.repetir('proveedor, la nota', 'proveedor', $$ select pg_temp.contesta('$H', true, 'Entrego a las 7', $C) $$,
  $$ select pg_temp.contesta('$H', true, 'Entrego a las 9') $$, $$ select pg_temp.dicho('$H') $$);

rollback;
