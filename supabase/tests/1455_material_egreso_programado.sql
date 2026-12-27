-- Pruebas de 1455: el pedido de una cirugía que se quita al egresar al paciente. Todo se hace en los dos hospitales: A (a1/b1)
-- y B (a2/b2). En cada uno: jefa f, residente d y las personas de tres empresas: p (Primera), s (Segunda) y t (Tercera, sin
-- material en los pedidos). pg_temp.egresa y pg_temp.deshace hacen lo de Quirófano alrededor de las dos piezas, en su orden y
-- con las comprobaciones del final del guardado. Todo inventado.
--  1. Permisos y forma. 2. Misma fecha: todo igual. 3. Otra hora, otra fecha y sin fecha. 4. En texto. 5. En medio: cambiar,
--  confirmar, contestar, repetir y pedir otro. 6. Contrato que cambia. 7. Pendiente que renace. 8. El aviso. 9. Urgencia.
--  10. El hospital vecino. 11. Alguien ya la movió y el egreso no se deshizo. 12. Ya estaba suspendida antes del egreso.
--  13. Un laboratorio pedido no es material.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create function pg_temp.u(n text) returns uuid language sql immutable as $$ select md5('1455-' || n)::uuid $$;
create temp table k (nombre text primary key, id uuid not null);
create function pg_temp.k(n text) returns uuid language sql security definer as $$ select id from k where nombre = n $$;
create function pg_temp.guarda(n text, i uuid) returns void language sql security definer as $$
  insert into k values (n, i) on conflict (nombre) do update set id = i $$;
create function pg_temp.pista_de(consulta text) returns text language plpgsql as $$
declare h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ':' || coalesce(h, '');
  end;
  return 'pasó';
end $$;
create function pg_temp.como(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'), (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.u('b' || h), pg_temp.u('a' || h), 'Ortopedia ' || h, 'ortopedia' from unnest(array['1', '2']) h;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x || h), x <> 'f' from unnest(array['f', 'd', 'p', 's', 't']) x, unnest(array['1', '2']) h;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.u('e-' || x.n || h), pg_temp.u('a' || h), pg_temp.u('b' || h), x.tipo::public.tipo_personal, x.nombre || ' ' || h,
         case when x.n = 'f' then pg_temp.u('f' || h) end
    from (values ('f', 'jefe', 'Jefa Ficticia'), ('d', 'residente', 'Residente Ficticio'), ('p', 'proveedor', 'Proveedora Primera'),
                 ('s', 'proveedor', 'Proveedor Segundo'), ('t', 'proveedor', 'Proveedora Tercera')) x (n, tipo, nombre), unnest(array['1', '2']) h;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where id in (pg_temp.u('e-d1'), pg_temp.u('e-d2'));
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select id, unidad_id, servicio_id, 'Ficticia' from public.personal
   where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2')) and tipo = 'proveedor';
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.u(x || h), p.servicio_id, p.unidad_id, case x when 'd' then 'personal' else 'proveedor' end::public.ambito_acceso, p.id,
         true, false, 'pin', true
    from unnest(array['d', 'p', 's', 't']) x, unnest(array['1', '2']) h, public.personal p where p.id = pg_temp.u('e-' || x || h);

do $$
declare h text; r record; x text;
begin
  foreach h in array array['1', '2'] loop
    perform pg_temp.como('f' || h);
    perform app.fn_estrenar_quirofano();
    foreach x in array array['p:Primera:060.725.1642', 's:Segunda:060.899.0305', 't:Tercera:060.211.1718'] loop
      select * into r from app.fn_agregar_contrato_material(null, jsonb_build_object('nombre', split_part(x, ':', 2) || ' Ficticia'),
        jsonb_build_object('numero', 'LP-' || split_part(x, ':', 2), 'anio', extract(year from now())::integer,
                           'vigente_desde', now()::date - 60, 'vigente_hasta', now()::date + 300),
        jsonb_build_array(jsonb_build_object('nombre', 'Grupo ' || split_part(x, ':', 2), 'claves', jsonb_build_array(split_part(x, ':', 3)))));
      insert into k values ('contrato-' || left(x, 1) || h, r.contrato_id);
      update public.proveedores_miembros set referencia_externa = r.empresa_id where personal_id = pg_temp.u('e-' || left(x, 1) || h);
    end loop;
    insert into k values ('sala' || h, (app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || h,
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
      'fija', (select y.id from public.servicios_hospital y where y.servicio_argus_id = pg_temp.u('b' || h) and y.quitado_en is null)), null))::text::uuid);
    perform app.proteger_guardados(pg_temp.u('b' || h), 'material', true);
  end loop;
end $$;

-- ── Lo de Quirófano y de Piso ───────────────────────────────────────────────────────────────────
-- El nombre de cada caso termina con su hospital: 'uno1' es de A y 'uno2', de B.
create function pg_temp.ingresa(n text) returns void language plpgsql as $$
begin
  perform pg_temp.como('d' || right(n, 1));
  perform pg_temp.guarda(n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => (select (9100000000 + count(*))::text from k), p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '3 days', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid);
end $$;
create function pg_temp.fecha(n text, p_dias integer) returns date language sql security definer as $$
  select app.hoy_del_servicio(pg_temp.u('b' || right(n, 1))) + p_dias $$;
create function pg_temp.lugar(n text, p_dias integer, p_minuto integer) returns void language sql security definer as $$
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno, inicio, fin, estado)
  select c.unidad_id, c.servicio_id, x.id, c.id, pg_temp.k('sala' || right(n, 1)), pg_temp.fecha(n, p_dias), 'matutino', i.en, i.en + interval '1 minute', 'programada'
    from public.cirugias c
    join public.servicios_hospital x on x.servicio_argus_id = c.servicio_id and x.quitado_en is null
   cross join lateral (select (pg_temp.fecha(n, p_dias) + time '08:00' + make_interval(mins => p_minuto))
                              at time zone app.zona_horaria_unidad(c.unidad_id) as en) i
   where c.id = pg_temp.k('c-' || n) $$;
-- La cirugía nace programada, con el pedido que ya esperaba en Piso. Un minuto distinto para cada una.
create sequence pg_temp.minuto;
create function pg_temp.programa(n text, p_dias integer default 5) returns void language plpgsql security definer as $$
declare c public.cirugias;
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                               procedimiento_planeado_texto, requiere_material, cirujano_id)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura', 'Osteosíntesis', true, pg_temp.u('e-f' || right(n, 1))
    from public.estancias e where e.id = pg_temp.k(n)
  returning * into c;
  perform pg_temp.guarda('c-' || n, c.id);
  perform pg_temp.lugar(n, p_dias, nextval('pg_temp.minuto')::integer);
  perform app.quirofano_material_de_cirugia(c, true);
  perform pg_temp.guarda('m-' || n, m.id) from public.solicitudes_material m where m.cirugia_id = c.id and m.anulada_en is null;
end $$;
create function pg_temp.quitar(n text) returns uuid language sql security definer as $$ select app.material_al_quitar_cirugia(pg_temp.k('c-' || n)) $$;
create function pg_temp.regresar(n text) returns text language sql security definer as $$ select app.material_al_regresar_cirugia(pg_temp.k('c-' || n)) $$;
create function pg_temp.sale(n text, p_en timestamptz) returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.estancias set egreso_en = p_en, egreso_tipo = case when p_en is not null then 'alta'::public.tipo_egreso end where id = pg_temp.k(n);
  set local session_replication_role = origin;
end $$;
-- Egresa: aparta el pedido, suelta la fecha y suspende. Lo del final del guardado corre al terminar.
create function pg_temp.egresa(n text, p_estado text default 'suspendida') returns uuid language plpgsql security definer as $$
declare v uuid;
begin
  perform pg_temp.sale(n, now());
  set constraints all deferred;
  v := app.material_al_quitar_cirugia(pg_temp.k('c-' || n));
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = p_estado::public.fin_programacion
   where cirugia_id = pg_temp.k('c-' || n) and liberada_en is null;
  update public.cirugias set estado = p_estado::public.estado_cirugia where id = pg_temp.k('c-' || n);
  set constraints all immediate;
  set constraints public.datos_propios deferred;
  return v;
end $$;
-- Deshace: vuelve a su día (o a otro, u otra hora), o queda por programar, y al final regresa el pedido.
create function pg_temp.deshace(n text, p_dias integer, p_mueve integer default 0) returns text language plpgsql security definer as $$
declare v text; v_minuto integer;
begin
  perform pg_temp.sale(n, null);
  set constraints all deferred;
  if p_dias is not null then
    select extract(epoch from (p.inicio at time zone app.zona_horaria_unidad(p.unidad_id))::time - time '08:00') / 60 into v_minuto
      from public.programaciones_quirofano p where p.cirugia_id = pg_temp.k('c-' || n) order by p.liberada_en desc nulls first limit 1;
    perform pg_temp.lugar(n, p_dias, v_minuto + p_mueve);
  end if;
  update public.cirugias set estado = case when p_dias is null then 'en_cola' else 'programada' end::public.estado_cirugia
   where id = pg_temp.k('c-' || n);
  v := app.material_al_regresar_cirugia(pg_temp.k('c-' || n));
  set constraints all immediate;
  set constraints public.datos_propios deferred;
  return v;
end $$;

-- ── Lo del pedido ───────────────────────────────────────────────────────────────────────────────
create function pg_temp.opciones(variadic p_claves text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', c, 'cantidad', 2))) order by i)
    from unnest(p_claves) with ordinality t (c, i) $$;
create function pg_temp.pide(n text, p_version integer default null, p_clave uuid default null, p_visto jsonb default null, p_claves text[] default '{060.725.1642,060.899.0305}')
returns uuid language sql as $$
  select (app.fn_pedir_material(null, pg_temp.k(n), pg_temp.opciones(variadic p_claves), 'Traer motor', p_version, p_clave, p_visto) ->> 'solicitud_id')::uuid $$;
create function pg_temp.pedido(n text) returns public.solicitudes_material language sql security definer as $$
  select * from public.solicitudes_material where id = pg_temp.k('m-' || n) $$;
-- Todo lo que importa del pedido, tal cual, menos su versión: renglones, respuestas, marcas, quién y cuándo.
create function pg_temp.foto(n text) returns jsonb language sql security definer as $$
  select jsonb_build_object(
    'solicitud', to_jsonb(m) - array['version', 'actualizado_en', 'regresada_en'],
    'pedido', (select jsonb_agg(to_jsonb(p) - array['version', 'actualizado_en'] order by p.id) from public.solicitud_material_pedidos p where p.solicitud_id = m.id),
    'opciones', (select jsonb_agg(to_jsonb(o) - array['version', 'actualizado_en'] order by o.id) from public.solicitud_material_opciones o where o.solicitud_id = m.id),
    'renglones', (select jsonb_agg(to_jsonb(r) order by r.id) from public.solicitud_material_renglones r
                    join public.solicitud_material_opciones o on o.id = r.opcion_id where o.solicitud_id = m.id),
    'claves', (select jsonb_agg(to_jsonb(c) - array['version', 'actualizado_en'] order by c.id) from public.solicitud_material_claves c where c.solicitud_id = m.id))
    from public.solicitudes_material m where m.id = pg_temp.k('m-' || n) $$;
-- La jefatura marca la opción p_orden; el proveedor dice que tiene todo lo suyo. La sesión queda como estaba.
create function pg_temp.marca(n text, p_orden integer, p_estado text, p_visto jsonb default null) returns void language sql as $$
  select app.fn_marcar_opcion_material((select id from public.solicitud_material_opciones where solicitud_id = pg_temp.k('m-' || n) and orden = p_orden),
                                       p_estado, null, p_visto) $$;
create function pg_temp.claves(n text, quien text) returns uuid[] language sql security definer as $$
  select array_agg(c.id order by c.id) from public.solicitud_material_claves c
    join public.proveedores_miembros y on y.referencia_externa = c.empresa_id and y.personal_id = pg_temp.u('e-' || quien || right(n, 1))
   where c.solicitud_id = pg_temp.k('m-' || n) $$;
create function pg_temp.contesta(n text, quien text, p_dias integer default 5, p_clave uuid default null) returns text language plpgsql as $$
declare r text; antes text := current_setting('request.jwt.claim.sub', true);
begin
  perform pg_temp.como(quien || right(n, 1));
  r := app.fn_responder_material(pg_temp.k('m-' || n), pg_temp.fecha(n, p_dias), pg_temp.claves(n, quien), '{}', 'Nota ficticia', null, p_clave) ->> 'estado';
  perform set_config('request.jwt.claim.sub', antes, true);
  return r;
end $$;
-- Lo que ve una empresa: «con fecha | por programar | concentrado | canceladas» de ese paciente.
create function pg_temp.ve(n text, quien text) returns text language plpgsql as $$
declare r text; antes text := current_setting('request.jwt.claim.sub', true);
begin
  perform pg_temp.como(quien || right(n, 1));
  select concat_ws('|',
    (select count(*) from jsonb_array_elements(app.solicitudes_del_proveedor()) x where x ->> 'solicitud_id' = pg_temp.k('m-' || n)::text),
    (select count(*) from jsonb_array_elements(app.proximos_por_programar()) x where x ->> 'solicitud_id' = pg_temp.k('m-' || n)::text),
    (select coalesce(sum(x.cirugias), 0) from app.concentrado_material_proveedor() x),
    (select count(*) from app.cirugias_canceladas_del_proveedor() x where x.solicitud_id = pg_temp.k('m-' || n))) into r;
  perform set_config('request.jwt.claim.sub', antes, true);
  return r;
end $$;
grant execute on all functions in schema pg_temp to public;
grant usage on all sequences in schema pg_temp to public;

-- Con el pedido listo: dos opciones, la primera de una empresa y la segunda de otra; las dos contestaron y la jefa marcó la 2.
create function pg_temp.listo(n text, p_dias integer default 5) returns void language plpgsql as $$
begin
  perform pg_temp.ingresa(n);
  perform pg_temp.pide(n);
  perform pg_temp.programa(n, p_dias);
  perform pg_temp.contesta(n, 'p', p_dias);
  perform pg_temp.contesta(n, 's', p_dias);
  perform pg_temp.como('f' || right(n, 1));
  perform pg_temp.marca(n, 2, 'confirmada');
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. Permisos y forma ─────────────────────────────────────────────────────────────────────────
do $$
declare f text; quien text;
begin
  foreach f in array array['app.material_al_quitar_cirugia(uuid)', 'app.material_al_regresar_cirugia(uuid)', 'app.material_tomar_cirugia(uuid, uuid, uuid)',
                           'app.material_respuestas_de(uuid, uuid)'] loop
    foreach quien in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(quien, f, 'execute'), quien || ' ' || f;
    end loop;
    assert (select p.prosecdef from pg_proc p where p.oid = f::regprocedure), f;
  end loop;
  assert has_function_privilege('authenticated', 'app.cirugias_canceladas_del_proveedor()', 'execute')
     and not has_function_privilege('anon', 'app.cirugias_canceladas_del_proveedor()', 'execute');
  assert (select prorettype = 'uuid'::regtype from pg_proc where oid = 'app.material_al_quitar_cirugia(uuid)'::regprocedure)
     and (select prorettype = 'text'::regtype from pg_proc where oid = 'app.material_al_regresar_cirugia(uuid)'::regprocedure);
end $$;

do $$
declare h text; n text; antes jsonb; r text; m public.solicitudes_material; v integer; i integer; c uuid; x record;
begin
  foreach h in array array['1', '2'] loop
    -- ── 2. Misma fecha: todo igual ──────────────────────────────────────────────────────────────
    n := 'igual' || h;
    perform pg_temp.listo(n);
    antes := pg_temp.foto(n);
    assert antes #>> '{solicitud,estado}' = 'confirmado' and antes #>> '{solicitud,confirmada_via}' = 'jefe'
       and (antes #>> '{solicitud,opcion_confirmada}')::int = 2, antes::text;
    assert pg_temp.ve(n, 'p') = '1|0|1|0' and pg_temp.ve(n, 's') = '1|0|1|0' and pg_temp.ve(n, 't') = '0|0|0|0', pg_temp.ve(n, 'p');
    -- La hace un residente: no hace falta la jefatura.
    perform pg_temp.como('d' || h);
    assert pg_temp.egresa(n) = pg_temp.k('m-' || n), 'contesta qué pedido apartó';
    m := pg_temp.pedido(n);
    assert m.anulada_en is not null and m.apartada_en is not null and m.apartada_dia = pg_temp.fecha(n, 5) and m.estado = 'confirmado';
    -- Sus renglones, respuestas y marcas no se tocan.
    assert pg_temp.foto(n) - 'solicitud' = antes - 'solicitud', pg_temp.foto(n)::text;
    assert pg_temp.ve(n, 'p') = '0|0|0|1' and pg_temp.ve(n, 's') = '0|0|0|1' and pg_temp.ve(n, 't') = '0|0|0|0', pg_temp.ve(n, 'p') || pg_temp.ve(n, 't');
    perform pg_temp.como('f' || h);
    assert app.pedido_material(pg_temp.k('c-' || n), null) ->> 'solicitud_id' is null;
    -- Repetir no hace nada.
    v := m.version;
    assert pg_temp.quitar(n) is null and (pg_temp.pedido(n)).version = v;
    perform pg_temp.como('d' || h);
    r := pg_temp.deshace(n, 5);
    assert r = 'igual', coalesce(r, 'nulo');
    assert pg_temp.foto(n) = antes, pg_temp.foto(n)::text || ' <> ' || antes::text;
    assert pg_temp.ve(n, 'p') = '1|0|1|0' and pg_temp.ve(n, 's') = '1|0|1|0', pg_temp.ve(n, 'p');
    v := (pg_temp.pedido(n)).version;
    perform pg_temp.como('d' || h);
    assert pg_temp.regresar(n) is null and (pg_temp.pedido(n)).version = v and pg_temp.foto(n) = antes;
    -- Lo que alguien cambia después de regresar tampoco se pisa al repetir.
    perform pg_temp.como('f' || h);
    perform pg_temp.marca(n, 2, 'sin_existencia');
    antes := pg_temp.foto(n);
    assert pg_temp.regresar(n) is null and pg_temp.foto(n) = antes;
    -- Otra vuelta completa, y ahora por defunción (la cirugía queda cancelada).
    perform pg_temp.egresa(n, 'cancelada');
    assert pg_temp.ve(n, 'p') = '0|0|0|1', pg_temp.ve(n, 'p');
    perform pg_temp.como('d' || h);
    -- Mientras siga cancelada no regresa.
    v := (pg_temp.pedido(n)).version;
    assert pg_temp.regresar(n) is null and (pg_temp.pedido(n)).version = v;
    assert pg_temp.deshace(n, 5) = 'igual' and pg_temp.foto(n) = antes;

    -- ── 3. Otra hora, otra fecha y sin fecha ────────────────────────────────────────────────────
    n := 'hora' || h;
    perform pg_temp.listo(n, 6);
    antes := pg_temp.foto(n);
    perform pg_temp.egresa(n);
    r := pg_temp.deshace(n, 6, 120);
    assert r = 'igual' and pg_temp.foto(n) -> 'claves' = antes -> 'claves' and pg_temp.foto(n) -> 'opciones' = antes -> 'opciones'
       and (pg_temp.pedido(n)).estado = 'confirmado', 'el mismo día, a otra hora: sigue confirmado';
    assert (select p.hora_cambio_en is not null and p.inicio_antes = (antes #>> '{pedido,0,inicio}')::timestamptz
              from public.solicitud_material_pedidos p where p.solicitud_id = pg_temp.k('m-' || n)), 'se señala la hora nueva';

    foreach i in array array[8, null] loop
      n := case when i is null then 'sin' else 'otra' end || h;
      perform pg_temp.listo(n, 7);
      antes := pg_temp.foto(n);
      perform pg_temp.egresa(n);
      r := pg_temp.deshace(n, i);
      m := pg_temp.pedido(n);
      assert r = 'solicitado' and m.estado = 'solicitado' and m.anulada_en is null and m.apartada_en is null and m.confirmada_en is null
         and m.desconfirmada_por = 'fecha', n || coalesce(r, 'nulo') || m::text;
      assert pg_temp.foto(n) -> 'renglones' = antes -> 'renglones', 'sus renglones siguen';
      assert (select bool_and(y.estado = 'pendiente' and y.estado_anterior = 'confirmada') from public.solicitud_material_claves y where y.solicitud_id = m.id),
             'lo contestado se vuelve a pedir, y se enseña lo que habían dicho';
      assert (select p.dia is not distinct from case when i is not null then pg_temp.fecha(n, i) end and p.dia_antes = pg_temp.fecha(n, 7)
                from public.solicitud_material_pedidos p where p.solicitud_id = m.id);
      assert pg_temp.ve(n, 'p') like case when i is null then '0|1|%|0' else '1|0|%|0' end, pg_temp.ve(n, 'p');
      perform pg_temp.como('d' || h);
      assert pg_temp.regresar(n) is null;
    end loop;

    -- ── 4. En texto (sin opciones): confirmado a mano, sin renglón de pedido ────────────────────
    foreach i in array array[9, 10, null] loop
      n := 'texto' || coalesce(i, 0) || h;
      perform pg_temp.ingresa(n);
      perform pg_temp.programa(n, 9);
      insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por,
                                               confirmada_por, confirmada_en, confirmada_via)
        select y.unidad_id, y.servicio_id, 'piso', y.id, y.estancia_id, 'Placa ficticia', 'confirmado', pg_temp.u('e-d' || h),
               pg_temp.u('e-f' || h), now(), 'jefe' from public.cirugias y where y.id = pg_temp.k('c-' || n);
      perform pg_temp.guarda('m-' || n, (select id from public.solicitudes_material where cirugia_id = pg_temp.k('c-' || n)));
      antes := pg_temp.foto(n);
      assert pg_temp.egresa(n) = pg_temp.k('m-' || n);
      r := pg_temp.deshace(n, i);
      if i = 9 then
        assert r = 'igual' and pg_temp.foto(n) = antes, r || pg_temp.foto(n)::text;
      else
        m := pg_temp.pedido(n);
        assert r = 'solicitado' and m.estado = 'solicitado' and m.confirmada_en is null and m.nombre = 'Placa ficticia', r || m::text;
      end if;
    end loop;

    -- Sin pedido no hay nada que apartar; una ya realizada no se toca.
    n := 'nada' || h;
    perform pg_temp.ingresa(n);
    perform pg_temp.programa(n, 9);
    assert pg_temp.egresa(n) is null and pg_temp.deshace(n, 9) is null;
  end loop;
end $$;

-- ── 5. En medio, otra persona ───────────────────────────────────────────────────────────────────
do $$
declare h text; n text; antes jsonb; r text; v integer; v_visto jsonb; v_opcion uuid; v_clave uuid; v_resp uuid; v_otro uuid; encendido boolean;
begin
  foreach h in array array['1', '2'] loop
    foreach encendido in array array[true, false] loop
      perform app.proteger_guardados(pg_temp.u('b' || h), 'material', encendido);
      n := case when encendido then 'medio' else 'medioff' end || h;
      v_clave := gen_random_uuid();
      v_resp := gen_random_uuid();
      perform pg_temp.ingresa(n);
      perform pg_temp.pide(n, null, v_clave);
      perform pg_temp.programa(n);
      perform pg_temp.contesta(n, 'p', 5, v_resp);
      antes := pg_temp.foto(n);
      v := (pg_temp.pedido(n)).version;
      select id into v_opcion from public.solicitud_material_opciones where solicitud_id = pg_temp.k('m-' || n) and orden = 2;
      v_visto := jsonb_build_object('observaciones', 'Traer motor', 'confirmadas', '[]'::jsonb, 'opciones',
        (select jsonb_agg(jsonb_build_object('id', o.id) order by o.orden) from public.solicitud_material_opciones o where o.solicitud_id = pg_temp.k('m-' || n)));
      perform pg_temp.egresa(n);

      -- La jefa, con el pedido abierto desde antes: lo cambia, lo marca. Nada se guarda, y se le dice.
      perform pg_temp.como('f' || h);
      r := pg_temp.pista_de(format('select pg_temp.pide(%L, %s, null, null, ''{060.725.1642}'')', n, v));
      assert r = 'PT409:conflicto_version', n || ' cambiar: ' || r;
      r := pg_temp.pista_de(format('select pg_temp.pide(%L, %s, null, %L, ''{060.725.1642}'')', n, v, v_visto));
      assert r in ('PT409:conflicto_version', 'PT409:dato_cambio'), n || ' cambiar con lo visto: ' || r;
      r := pg_temp.pista_de(format('select app.fn_marcar_opcion_material(%L, ''confirmada'', %s)', v_opcion, v));
      assert r = 'PT409:conflicto_version', n || ' marcar: ' || r;
      r := pg_temp.pista_de(format('select app.fn_marcar_opcion_material(%L, ''confirmada'', %s, ''{}'')', v_opcion, v));
      assert r = 'PT409:conflicto_version', n || ' marcar con lo visto: ' || r;
      -- El residente repite, por mala señal, el pedido que ya había guardado.
      perform pg_temp.como('d' || h);
      r := pg_temp.pista_de(format('select pg_temp.pide(%L, null, %L)', n, v_clave));
      assert r = 'PT409:conflicto_version', n || ' repetir: ' || r;
      -- Los proveedores contestan, o repiten lo que ya habían contestado.
      r := pg_temp.pista_de(format('select pg_temp.contesta(%L, ''s'')', n));
      assert r = 'P0002:', n || ' contestar: ' || r;
      r := pg_temp.pista_de(format('select pg_temp.contesta(%L, ''p'', 5, %L)', n, v_resp));
      assert r = 'P0002:', n || ' repetir respuesta: ' || r;
      assert pg_temp.foto(n) - 'solicitud' = antes - 'solicitud' and (select count(*) = 1 from public.solicitudes_material where cirugia_id = pg_temp.k('c-' || n));
      -- Regresa como estaba, y entonces sí se puede.
      perform pg_temp.como('d' || h);
      assert pg_temp.deshace(n, 5) = 'igual' and pg_temp.foto(n) = antes;
      assert pg_temp.contesta(n, 'p', 5, v_resp) = 'confirmado' and pg_temp.foto(n) = antes, 'repetir su respuesta contesta lo mismo';
      assert pg_temp.contesta(n, 's') = 'confirmado';

      -- Otra persona pide otro para esa cirugía: ese vale y no se pisa.
      perform pg_temp.egresa(n);
      perform pg_temp.como('f' || h);
      v_otro := pg_temp.pide(n, null, null, case when encendido then '{"opciones": [], "observaciones": null, "confirmadas": []}'::jsonb end, '{060.211.1718}');
      assert v_otro <> pg_temp.k('m-' || n);
      assert pg_temp.ve(n, 'p') like '0|0|%|1', pg_temp.ve(n, 'p');
      antes := pg_temp.foto(n);
      perform pg_temp.como('d' || h);
      r := (select to_jsonb(m)::text from public.solicitudes_material m where m.id = v_otro);
      perform pg_temp.guarda('c2-' || n, v_otro);
      assert pg_temp.deshace(n, 5) is null;
      assert (select m.anulada_en is null and m.estado = 'solicitado' from public.solicitudes_material m where m.id = v_otro), 'el nuevo sigue vivo';
      assert (pg_temp.pedido(n)).anulada_en is not null and (pg_temp.pedido(n)).apartada_en is null and pg_temp.foto(n) - 'solicitud' = antes - 'solicitud';
      assert pg_temp.ve(n, 'p') like '0|0|%|0', 'sin su pedido y sin el aviso: la cirugía sigue';
      -- Ya no regresa nunca, ni cambia.
      perform pg_temp.como('d' || h);
      assert pg_temp.regresar(n) is null;
      assert pg_temp.pista_de(format('update public.solicitudes_material set nombre = ''x'' where id = %L', pg_temp.k('m-' || n))) = 'P0001:';
      -- Un segundo egreso aparta el que vale ahora.
      assert pg_temp.egresa(n) = v_otro and pg_temp.deshace(n, 5) = 'igual';
      assert (pg_temp.pedido(n)).anulada_en is not null;
    end loop;
    perform app.proteger_guardados(pg_temp.u('b' || h), 'material', true);

    -- Mientras está apartado no se cambia, ni con un update directo que no sea soltarlo.
    n := 'fijo' || h;
    perform pg_temp.listo(n);
    perform pg_temp.egresa(n);
    assert pg_temp.pista_de(format('update public.solicitudes_material set estado = ''solicitado'' where id = %L', pg_temp.k('m-' || n))) = 'P0001:';

    -- El que quedó apartado de un egreso que nadie deshizo cede su lugar al siguiente.
    perform pg_temp.como('f' || h);
    v_otro := pg_temp.pide(n);
    assert pg_temp.quitar(n) = v_otro and (pg_temp.pedido(n)).apartada_en is null;

    -- ── 6. Cambió quién lo provee ───────────────────────────────────────────────────────────────
    n := 'contrato' || h;
    perform pg_temp.listo(n);
    perform pg_temp.egresa(n);
    perform pg_temp.como('f' || h);
    perform app.fn_activar_contrato_material(pg_temp.k('contrato-s' || h), false,
              (select c.version from public.contratos_material c where c.id = pg_temp.k('contrato-s' || h)));
    -- Quien lo tenía cuando se canceló sigue viendo su aviso.
    assert (select count(*) = 1 from public.solicitud_material_claves c where c.solicitud_id = pg_temp.k('m-' || n) and c.clave = '060.899.0305' and c.empresa_id is not null);
    perform pg_temp.como('d' || h);
    r := pg_temp.deshace(n, 5);
    assert r = 'solicitado' and (select c.empresa_id is null and c.estado = 'pendiente' from public.solicitud_material_claves c
                                  where c.solicitud_id = pg_temp.k('m-' || n) and c.clave = '060.899.0305'), r;
    assert (select c.estado = 'confirmada' from public.solicitud_material_claves c where c.solicitud_id = pg_temp.k('m-' || n) and c.clave = '060.725.1642');
    perform pg_temp.como('f' || h);
    perform app.fn_activar_contrato_material(pg_temp.k('contrato-s' || h), true,
              (select c.version from public.contratos_material c where c.id = pg_temp.k('contrato-s' || h)));

    -- ── 7. Su pendiente, si el egreso lo cerró y al deshacerlo nació otro ───────────────────────
    n := 'pendiente' || h;
    perform pg_temp.listo(n);
    v_clave := (pg_temp.pedido(n)).pendiente_id;
    assert v_clave is not null;
    perform pg_temp.egresa(n);
    v_otro := (select app.pendiente_reabrir_del_egreso(p) from public.pendientes p where p.id = v_clave);
    assert v_otro is not null and pg_temp.deshace(n, 5) = 'igual' and (pg_temp.pedido(n)).pendiente_id = v_otro;
  end loop;
end $$;

-- ── 8 y 9. El aviso, y la urgencia ──────────────────────────────────────────────────────────────
do $$
declare h text; n text; x record; i integer; antes jsonb;
begin
  foreach h in array array['1', '2'] loop
    n := 'aviso' || h;
    perform pg_temp.listo(n);
    perform pg_temp.egresa(n);
    perform pg_temp.como('p' || h);
    select * into x from app.cirugias_canceladas_del_proveedor() y where y.solicitud_id = pg_temp.k('m-' || n);
    -- Qué cirugía y nada más: ni el motivo ni que egresó.
    assert to_jsonb(x) = jsonb_build_object('solicitud_id', pg_temp.k('m-' || n), 'paciente', 'Paciente ' || n, 'fecha', pg_temp.fecha(n, 5),
                                            'turno', 'matutino', 'urgencia', false), to_jsonb(x)::text;
    -- Solo la empresa, desde su sesión.
    perform pg_temp.como('d' || h);
    assert pg_temp.pista_de('select * from app.cirugias_canceladas_del_proveedor()') = '42501:';
    -- Pasado el día, se quita. (Se atrasa lo guardado: el reloj no avanza aquí.)
    foreach i in array array[0, -1] loop
      set local session_replication_role = replica;
      update public.solicitud_material_pedidos set dia = pg_temp.fecha(n, i) where solicitud_id = pg_temp.k('m-' || n);
      set local session_replication_role = origin;
      assert pg_temp.ve(n, 'p') like '0|0|%|' || (i + 1), i || pg_temp.ve(n, 'p');
    end loop;

    -- La que faltaba más de un mes no la veía: tampoco se le avisa.
    n := 'lejos' || h;
    perform pg_temp.ingresa(n);
    perform pg_temp.pide(n);
    perform pg_temp.programa(n, 45);
    assert pg_temp.ve(n, 'p') like '0|0|%|0', pg_temp.ve(n, 'p');
    perform pg_temp.como('d' || h);
    assert pg_temp.egresa(n) is not null and pg_temp.ve(n, 'p') like '0|0|%|0', pg_temp.ve(n, 'p');

    -- Las demás suspensiones dejan vivo el pedido y no avisan.
    n := 'otras' || h;
    perform pg_temp.listo(n);
    perform pg_temp.como('f' || h);
    perform app.fn_suspender(pg_temp.k('c-' || n), 'suspendida', 'falta_insumos');
    assert (pg_temp.pedido(n)).anulada_en is null and (pg_temp.pedido(n)).estado = 'solicitado' and pg_temp.ve(n, 'p') like '0|1|%|0', pg_temp.ve(n, 'p');
    perform pg_temp.como('d' || h);
    assert pg_temp.regresar(n) is null;

    -- Urgencia sin sala: su día es el de su guardia y vuelve igual, aunque quede en la cola.
    foreach i in array array[0, -1] loop
      n := 'urgencia' || abs(i) || h;
      perform pg_temp.ingresa(n);
      insert into k select 'c-' || n, gen_random_uuid();
      insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                                   procedimiento_planeado_texto, requiere_material, cirujano_id)
        select pg_temp.k('c-' || n), e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'urgencia', 'en_cola', 'Fractura', 'Osteosíntesis', true, pg_temp.u('e-f' || h)
          from public.estancias e where e.id = pg_temp.k(n);
      insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por, folio_texto, clave_idempotencia)
        values (pg_temp.u('a' || h), pg_temp.u('b' || h), pg_temp.k('c-' || n), 'fractura_expuesta', now(), pg_temp.fecha(n, i), pg_temp.u('e-d' || h),
                'UR-260101-0' || abs(i), gen_random_uuid());
      perform pg_temp.guarda('m-' || n, (app.fn_pedir_material(pg_temp.k('c-' || n), null, pg_temp.opciones('060.725.1642')) ->> 'solicitud_id')::uuid);
      update public.solicitudes_material set cirugia_id = pg_temp.k('c-' || n) where id = pg_temp.k('m-' || n);
      antes := pg_temp.foto(n);
      assert pg_temp.ve(n, 'p') like '1|0|%|0', n || pg_temp.ve(n, 'p');
      perform pg_temp.como('d' || h);
      perform pg_temp.egresa(n);
      perform pg_temp.como('p' || h);
      select * into x from app.cirugias_canceladas_del_proveedor() y where y.solicitud_id = pg_temp.k('m-' || n);
      assert x.urgencia and x.fecha = pg_temp.fecha(n, 0), n || to_jsonb(x)::text;
      perform pg_temp.como('d' || h);
      assert pg_temp.deshace(n, null) = 'igual' and pg_temp.foto(n) = antes, pg_temp.foto(n)::text;
      assert pg_temp.ve(n, 'p') like '1|0|%|0', n || pg_temp.ve(n, 'p');
    end loop;
  end loop;
end $$;

-- ── 10. El hospital vecino, y quien no captura ──────────────────────────────────────────────────
do $$
declare h text; otro text; n text; antes jsonb; q text;
begin
  foreach h in array array['1', '2'] loop
    otro := case h when '1' then '2' else '1' end;
    n := 'vecino' || h;
    perform pg_temp.listo(n);
    antes := pg_temp.foto(n);
    foreach q in array array['f', 'd'] loop
      perform pg_temp.como(q || otro);
      assert pg_temp.quitar(n) is null and pg_temp.foto(n) = antes;
      -- Ni aparta su cirugía, que dejaría esperando a los de aquí.
      assert (app.material_tomar_cirugia(pg_temp.u('b' || otro), pg_temp.u('a' || otro), pg_temp.k('c-' || n))).id is null;
    end loop;
    foreach q in array array['p' || h, 'nadie'] loop
      perform pg_temp.como(q);
      assert pg_temp.pista_de(format('select pg_temp.quitar(%L)', n)) = '42501:' and pg_temp.pista_de(format('select pg_temp.regresar(%L)', n)) = '42501:';
    end loop;
    perform pg_temp.como('d' || h);
    perform pg_temp.egresa(n);
    antes := pg_temp.foto(n);
    -- La cirugía ya en su lugar: solo falta que alguien lo regrese.
    update public.cirugias set estado = 'programada' where id = pg_temp.k('c-' || n);
    perform pg_temp.como('d' || otro);
    assert pg_temp.regresar(n) is null and pg_temp.foto(n) = antes;
    update public.cirugias set estado = 'suspendida' where id = pg_temp.k('c-' || n);
    foreach q in array array['p', 's', 't'] loop
      perform pg_temp.como(q || otro);
      assert not exists (select from app.cirugias_canceladas_del_proveedor() x where x.solicitud_id = pg_temp.k('m-' || n));
    end loop;
  end loop;
end $$;

-- ── 11. Alguien ya la movió: Quirófano contesta «sin_cambio» y el apartado se queda ─────────────
do $$
declare h text; n text; c public.cirugias; m public.solicitudes_material;
begin
  foreach h in array array['1', '2'] loop
    n := 'reprograma' || h;
    perform pg_temp.listo(n);
    perform pg_temp.egresa(n);
    assert pg_temp.ve(n, 'p') like '0|0|%|1';
    perform pg_temp.lugar(n, 12, nextval('pg_temp.minuto')::integer);
    update public.cirugias set estado = 'programada' where id = pg_temp.k('c-' || n) returning * into c;
    -- app.fn_programar pone uno en texto, sin opciones ni proveedor, porque Piso ya había dicho que lo solicitó.
    select * into m from app.quirofano_material_de_cirugia(c, true);
    assert m.id <> pg_temp.k('m-' || n) and m.nombre = 'Material a medida' and m.estado = 'solicitado'
       and (app.material_pedido_de(m.id, m.servicio_id)).id is null, to_jsonb(m)::text;
    -- El apartado no regresa solo; el proveedor deja de leer que se canceló, porque ya no es cierto.
    assert (pg_temp.pedido(n)).apartada_en is not null and pg_temp.ve(n, 'p') like '0|0|%|0', pg_temp.ve(n, 'p');
  end loop;
end $$;

-- ── 12. Ya estaba suspendida antes del egreso: se aparta y, al deshacer, regresa aunque siga suspendida ──
do $$
declare h text; n text; antes jsonb; v integer; v_otro uuid; q text;
begin
  foreach h in array array['1', '2'] loop
    foreach n in array array['ya' || h, 'yaotro' || h, 'yacontrato' || h] loop
      perform pg_temp.listo(n);
      perform pg_temp.como('f' || h);
      perform app.fn_suspender(pg_temp.k('c-' || n), 'suspendida', 'falta_insumos');
      -- Sin fecha, la jefa la vuelve a marcar.
      perform pg_temp.marca(n, 2, 'confirmada');
      antes := pg_temp.foto(n);
      assert antes #>> '{solicitud,estado}' = 'confirmado' and antes #>> '{pedido,0,dia}' is null
         and pg_temp.ve(n, 'p') like '0|1|%|0', antes::text || pg_temp.ve(n, 'p');
      perform pg_temp.como('d' || h);
      perform pg_temp.sale(n, now());
      assert pg_temp.quitar(n) = pg_temp.k('m-' || n) and (pg_temp.pedido(n)).apartada_dia is null;
      assert pg_temp.foto(n) - 'solicitud' = antes - 'solicitud';
      -- Ya no tenía día: el proveedor deja de verlo y no se le dice uno.
      foreach q in array array['p', 's', 't'] loop
        assert pg_temp.ve(n, q) like '0|0|%|0', q || pg_temp.ve(n, q);
      end loop;
      if n like 'yaotro%' then
        -- La estancia tiene que seguir para pedirlo: es lo de otra persona, justo al deshacerse.
        perform pg_temp.sale(n, null);
        perform pg_temp.como('f' || h);
        v_otro := pg_temp.pide(n, null, null, '{"opciones": [], "observaciones": null, "confirmadas": []}', '{060.211.1718}');
        assert v_otro <> pg_temp.k('m-' || n);
        perform pg_temp.guarda('m-otro' || h, v_otro);
        antes := pg_temp.foto('otro' || h);
        perform pg_temp.como('d' || h);
        assert pg_temp.regresar(n) is null and pg_temp.foto('otro' || h) = antes, 'vale el que pidió la otra persona';
        assert (pg_temp.pedido(n)).anulada_en is not null and (pg_temp.pedido(n)).apartada_en is null;
        continue;
      end if;
      perform pg_temp.sale(n, null);
      if n like 'yacontrato%' then
        perform pg_temp.como('f' || h);
        perform app.fn_activar_contrato_material(pg_temp.k('contrato-s' || h), false,
                  (select c.version from public.contratos_material c where c.id = pg_temp.k('contrato-s' || h)));
        assert pg_temp.regresar(n) = 'solicitado', 'cambió quién lo trae';
        perform app.fn_activar_contrato_material(pg_temp.k('contrato-s' || h), true,
                  (select c.version from public.contratos_material c where c.id = pg_temp.k('contrato-s' || h)));
        continue;
      end if;
      -- El vecino no lo regresa.
      perform pg_temp.como('d' || case h when '1' then '2' else '1' end);
      assert pg_temp.regresar(n) is null and (pg_temp.pedido(n)).apartada_en is not null;
      perform pg_temp.como('d' || h);
      assert pg_temp.regresar(n) = 'igual';
      assert pg_temp.foto(n) = antes, pg_temp.foto(n)::text || ' <> ' || antes::text;
      assert (select c.estado = 'suspendida' from public.cirugias c where c.id = pg_temp.k('c-' || n));
      assert pg_temp.ve(n, 'p') like '0|1|%|0', pg_temp.ve(n, 'p');
      v := (pg_temp.pedido(n)).version;
      assert pg_temp.regresar(n) is null and (pg_temp.pedido(n)).version = v;
    end loop;

    -- En texto, sin opciones, y marcado a mano ya sin fecha.
    n := 'yatexto' || h;
    perform pg_temp.ingresa(n);
    perform pg_temp.programa(n, 9);
    perform pg_temp.como('f' || h);
    perform app.fn_suspender(pg_temp.k('c-' || n), 'suspendida', 'falta_insumos');
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por,
                                             confirmada_por, confirmada_en, confirmada_via)
      select y.unidad_id, y.servicio_id, 'piso', y.id, y.estancia_id, 'Placa ficticia', 'confirmado', pg_temp.u('e-d' || h),
             pg_temp.u('e-f' || h), now(), 'jefe' from public.cirugias y where y.id = pg_temp.k('c-' || n);
    perform pg_temp.guarda('m-' || n, (select id from public.solicitudes_material where cirugia_id = pg_temp.k('c-' || n)));
    antes := pg_temp.foto(n);
    assert pg_temp.quitar(n) = pg_temp.k('m-' || n) and pg_temp.regresar(n) = 'igual' and pg_temp.foto(n) = antes, pg_temp.foto(n)::text;

    -- Urgencia sin sala: al suspenderse nadie actualiza el día guardado (el de su guardia). Ni se avisa con él ni por él se
    -- pierde lo marcado al regresar.
    n := 'yaurgencia' || h;
    perform pg_temp.ingresa(n);
    insert into k select 'c-' || n, gen_random_uuid();
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                                 procedimiento_planeado_texto, requiere_material, cirujano_id)
      select pg_temp.k('c-' || n), e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'urgencia', 'en_cola', 'Fractura', 'Osteosíntesis', true, pg_temp.u('e-f' || h)
        from public.estancias e where e.id = pg_temp.k(n);
    insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por, folio_texto, clave_idempotencia)
      values (pg_temp.u('a' || h), pg_temp.u('b' || h), pg_temp.k('c-' || n), 'fractura_expuesta', now(), pg_temp.fecha(n, 0), pg_temp.u('e-d' || h),
              'UR-260101-09', gen_random_uuid());
    perform pg_temp.guarda('m-' || n, (app.fn_pedir_material(pg_temp.k('c-' || n), null, pg_temp.opciones('060.725.1642')) ->> 'solicitud_id')::uuid);
    update public.solicitudes_material set cirugia_id = pg_temp.k('c-' || n) where id = pg_temp.k('m-' || n);
    perform pg_temp.como('f' || h);
    perform app.fn_suspender(pg_temp.k('c-' || n), 'suspendida', 'falta_insumos');
    perform pg_temp.marca(n, 1, 'confirmada');
    antes := pg_temp.foto(n);
    assert antes #>> '{solicitud,estado}' = 'confirmado' and antes #>> '{pedido,0,dia}' is not null, antes::text;
    assert pg_temp.quitar(n) = pg_temp.k('m-' || n) and pg_temp.ve(n, 'p') like '0|0|%|0', pg_temp.ve(n, 'p');
    assert pg_temp.regresar(n) = 'igual' and pg_temp.foto(n) = antes, pg_temp.foto(n)::text || ' <> ' || antes::text;
  end loop;
end $$;

-- ── 13. Un laboratorio pedido no es material solicitado (0642; la 1318 lo soltó) ─────────────────
create function pg_temp.solicitado(n text) returns jsonb language sql security definer as $$
  select app.material_de_estancia(e) from public.estancias e where e.id = pg_temp.k(n) $$;
create function pg_temp.pide_pendiente(n text, tipo public.tipo_pendiente, que text) returns uuid language plpgsql as $$
declare v uuid := (app.fn_crear_pendiente(pg_temp.k(n), tipo, que, '{"escrito": true}', gen_random_uuid())).id;
begin
  perform app.fn_pendiente_solicitar(v, gen_random_uuid());
  return v;
end $$;
do $$
declare h text; n text; v uuid;
begin
  foreach h in array array['1', '2'] loop
    n := 'lab' || h;
    perform pg_temp.ingresa(n);
    v := pg_temp.pide_pendiente(n, 'lab_especial', 'Urocultivo');
    assert exists (select from public.pendiente_solicitudes s where s.pendiente_id = v and s.deshecha_en is null), 'sí se pidió';
    assert pg_temp.solicitado(n) @> '{"requiere": false, "solicitado": false, "pendiente_id": null}', pg_temp.solicitado(n)::text;
    -- El material que se pidió antes sigue siendo el suyo, aunque el laboratorio sea más nuevo.
    n := 'labymat' || h;
    perform pg_temp.ingresa(n);
    v := pg_temp.pide_pendiente(n, 'material_osteosintesis', 'Placa ficticia');
    perform pg_temp.pide_pendiente(n, 'lab_especial', 'Urocultivo');
    assert pg_temp.solicitado(n) @> jsonb_build_object('solicitado', true, 'nombre', 'Placa ficticia', 'pendiente_id', v), pg_temp.solicitado(n)::text;
    -- Al programarlo no nace un pedido de material con el nombre del laboratorio.
    perform pg_temp.programa('lab' || h, 9);
    assert not exists (select from public.solicitudes_material m where m.cirugia_id = pg_temp.k('c-lab' || h)), 'sin pedido';
    perform pg_temp.programa('labymat' || h, 9);
    assert (select m.nombre = 'Placa ficticia' from public.solicitudes_material m where m.cirugia_id = pg_temp.k('c-labymat' || h));
  end loop;
  -- El vecino: lo suyo es lo suyo.
  assert pg_temp.solicitado('lab1') @> '{"solicitado": false}' and pg_temp.solicitado('labymat2') @> '{"solicitado": true}';
  assert (select count(distinct servicio_id) = 2 from public.solicitudes_material where cirugia_id in (pg_temp.k('c-labymat1'), pg_temp.k('c-labymat2')));
  perform pg_temp.como('d2');
  assert pg_temp.pista_de(format('select app.pedido_material(null, %L)', pg_temp.k('labymat1'))) <> 'pasó', 'el vecino no lo abre';
end $$;
rollback;
