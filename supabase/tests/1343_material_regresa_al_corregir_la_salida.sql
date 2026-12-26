-- Pruebas de 1343 (al anular un cierre o corregir la salida, regresa el pendiente de material que canceló). Dos unidades: A (a1/b1), con jefa f1 y
-- residente d6; B (a2/b2), la vecina, con jefe f2 y residente d8. Todo inventado.
-- Todo corre en una transacción (now() no avanza): pg_temp.pasa_una_hora() atrasa lo ya guardado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare
  h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ':' || coalesce(h, '');
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001442' || n)::uuid $$;
create or replace function pg_temp.como(n text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(n text, nss text) returns uuid
language sql as $$
  insert into k values (n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '3 days', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid)
  returning id
$$;
create or replace function pg_temp.pedir(n text, clave text default '060.725.1642') returns uuid
language sql as $$
  select (app.fn_pedir_material(null, pg_temp.k(n),
            jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', clave)))))
          ->> 'solicitud_id')::uuid
$$;
-- La cirugía de un paciente, como queda al programarla (con el material que esperaba en Piso).
create or replace function pg_temp.programar(n text, cx text, p_origen text default 'piso') returns void
language plpgsql security definer as $$
declare
  c public.cirugias;
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                               procedimiento_planeado_texto, requiere_material, cirujano_id)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, p_origen::public.origen_cirugia, 'programada', 'Fractura', 'Osteosíntesis',
         p_origen = 'piso' and (app.material_de_estancia(e) ->> 'requiere')::boolean,
         (select x.id from public.personal x where x.servicio_id = e.servicio_id and x.tipo = 'jefe')
    from public.estancias e where e.id = pg_temp.k(n)
  returning * into c;
  if p_origen = 'piso' then
    perform app.quirofano_material_de_cirugia(c, true);
  end if;
  insert into k values (cx, c.id);
end $$;
-- p_salio: hace cuánto salió de quirófano.
create or replace function pg_temp.cerrar(cx text, p_salio interval default '1 hour') returns void
language sql as $$
  select app.fn_cerrar_cirugia(pg_temp.k(cx), jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50, 'entrada', now() - p_salio - interval '1 hour',
    'salida', now() - p_salio, 'mayor', true, 'herida', 'limpia', 'sale', 'en_evolucion', 'razon', 'se_agravo'),
    'mano', gen_random_uuid())
$$;
-- Lo guardado hasta aquí pasó hace una hora más.
create or replace function pg_temp.pasa_una_hora() returns void
language plpgsql security definer as $$
declare
  h constant interval := interval '1 hour';
begin
  set local session_replication_role = replica;
  update public.cirugias set creado_en = creado_en - h, solicitada_en = solicitada_en - h, cerrada_en = cerrada_en - h, entrada_quirofano = entrada_quirofano - h, salida_quirofano = salida_quirofano - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.cirugia_cierres_anulados set cierre = cierre || jsonb_build_object('cerrada_en', (cierre ->> 'cerrada_en')::timestamptz - h);
  update public.pendientes set creado_en = creado_en - h, nacio_en = nacio_en - h, proceso_desde = proceso_desde - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.pendiente_solicitudes set creado_en = creado_en - h, desde = desde - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.solicitudes_material set creado_en = creado_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.protocolo_inicios set iniciado_en = iniciado_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.estancias set requiere_material_en = requiere_material_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  set local session_replication_role = origin;
end $$;
-- Lo que deja app.fn_ligar_cirugia: la de consulta externa, en su internamiento.
create or replace function pg_temp.internar(n text, cx text) returns void
language sql security definer as $$ update public.cirugias set estancia_id = pg_temp.k(n) where id = pg_temp.k(cx) $$;
create or replace function pg_temp.ver(n text) returns jsonb
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) $$;
create or replace function pg_temp.estado(n text) returns text
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) ->> 'estado' $$;
-- Lo que lee la programación de Quirófano, sin RLS.
create or replace function pg_temp.para_programar(n text) returns jsonb
language sql security definer as $$ select app.material_de_estancia(e) from public.estancias e where e.id = pg_temp.k(n) $$;
-- «estado:nota» de sus pendientes de material, en orden, sin RLS.
create or replace function pg_temp.pendientes(n text) returns text[]
language sql security definer as $$
  select array_agg(p.estado || ':' || coalesce(p.cierre_nota, '') order by p.creado_en, p.id)
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis'
$$;
create or replace function pg_temp.sol(cx text) returns uuid
language sql security definer as $$
  select id from public.solicitudes_material where cirugia_id = pg_temp.k(cx) and anulada_en is null
$$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%' from unnest(array['f1', 'f2', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['6', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

-- Sus pendientes de material: texto, estado, si van encadenados y cuántas horas tienen.
create or replace function pg_temp.cadena(n text) returns text
language sql security definer as $$
  select string_agg(p.descripcion || ':' || p.estado || case when p.anterior_id is null then '' else ':encadenado' end || ':'
                    || round(extract(epoch from now() - p.creado_en) / 3600), ' ' order by p.creado_en, p.anterior_id nulls first, p.estado)
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis'
$$;
create or replace function pg_temp.abiertos(n text) returns text
language sql security definer as $$
  select string_agg(p.descripcion || ':' || round(extract(epoch from now() - p.creado_en) / 3600), ' ' order by p.creado_en, p.id)
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis' and p.estado = 'abierto'
$$;
create or replace function pg_temp.agregar(n text, texto text) returns void
language sql as $$
  select app.fn_crear_pendiente(pg_temp.k(n), 'material_osteosintesis', texto, '{"escrito": true}', gen_random_uuid())
$$;
-- El reloj no avanza dentro de la prueba: lo agregado queda un minuto antes de lo que sigue.
create or replace function pg_temp.un_minuto_antes(n text, texto text) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.pendientes set creado_en = creado_en - interval '1 minute', nacio_en = nacio_en - interval '1 minute', proceso_desde = proceso_desde - interval '1 minute' where estancia_id = pg_temp.k(n) and descripcion = texto;
  set local session_replication_role = origin;
end $$;
-- Anula el cierre (la jefatura) y vuelve a cerrar con otra salida.
create or replace function pg_temp.recerrar(cx text, p_salio interval, p_jefe text, p_residente text) returns void
language plpgsql as $$
begin
  perform pg_temp.como(p_jefe);
  perform app.fn_anular_cierre(pg_temp.k(cx), 'Se capturó mal la hora');
  perform pg_temp.como(p_residente);
  perform pg_temp.cerrar(cx, p_salio);
end $$;
grant execute on all functions in schema pg_temp to public;

-- En las dos unidades. Se pide la placa A, se opera, y 2 horas después se agrega la B para la siguiente. La nota dice,
-- por error, que salió hace una hora: la real fue hace 3.
set local role authenticated;
do $$
declare
  u text;
  x text;
  i integer := 0;
begin
  foreach u in array array['d6', 'd8'] loop
    perform pg_temp.como(u);
    foreach x in array array['mal', 'bien', 'ya_agregado', 'ya_pedido', 'con_otra', 'solo_anular'] loop
      i := i + 1;
      perform pg_temp.ingresar(x || u, '900000' || lpad(i::text, 4, '0'));
      perform pg_temp.programar(x || u, 'cx_' || x || u, 'urgencia');
      perform pg_temp.agregar(x || u, 'A');
    end loop;
    perform pg_temp.agregar('solo_anular' || u, 'N');
    perform app.fn_decidir_pendiente(p.id, 'no_aplica', 'Ya no se necesita') from public.pendientes p
     where p.estancia_id = pg_temp.k('solo_anular' || u) and p.descripcion = 'N';
  end loop;
  for i in 1..4 loop perform pg_temp.pasa_una_hora(); end loop;
  foreach u in array array['d6', 'd8'] loop
    perform pg_temp.como(u);
    foreach x in array array['mal', 'bien', 'ya_agregado', 'ya_pedido', 'con_otra', 'solo_anular'] loop
      perform pg_temp.agregar(x || u, 'B');
    end loop;
  end loop;
  for i in 1..2 loop perform pg_temp.pasa_una_hora(); end loop;
end $$;

do $$
declare
  v_vecina text := pg_temp.cadena('mald8');
begin
  perform pg_temp.como('d6');
  -- Se anula el cierre y no se vuelve a cerrar: regresa lo que ese cierre canceló, y solo eso. Lo que alguien canceló antes
  -- (N) no regresa, y lo que se agregó después de salir (B) sigue como estaba. Al cerrar otra vez se cancela de nuevo.
  perform pg_temp.cerrar('cx_solo_anulard6', '3 hours');
  assert pg_temp.cadena('solo_anulard6') = 'N:cancelado:6 A:cancelado:6 B:abierto:2', pg_temp.cadena('solo_anulard6');
  for i in 1..2 loop
    perform pg_temp.como('f1');
    perform app.fn_anular_cierre(pg_temp.k('cx_solo_anulard6'), 'No era esta cirugía');
    assert pg_temp.abiertos('solo_anulard6') = 'A:6 B:2', 'anulado, vez ' || i || ': ' || pg_temp.cadena('solo_anulard6');
    assert pg_temp.estado('solo_anulard6') <> 'no_requiere', 'la ficha la vuelve a pedir';
    perform pg_temp.como('d6');
    perform pg_temp.cerrar('cx_solo_anulard6', '3 hours');
    assert pg_temp.abiertos('solo_anulard6') = 'B:2', 'cerrado otra vez, vez ' || i || ': ' || pg_temp.cadena('solo_anulard6');
  end loop;
  -- Con otra cirugía ya creada, igual.
  perform pg_temp.programar('solo_anulard6', 'cx_solo_otra', 'urgencia');
  perform pg_temp.como('f1');
  perform app.fn_anular_cierre(pg_temp.k('cx_solo_anulard6'), 'No era esta cirugía');
  assert pg_temp.abiertos('solo_anulard6') = 'A:6 B:2', 'con otra: ' || pg_temp.cadena('solo_anulard6');
  perform pg_temp.como('d6');
  perform pg_temp.cerrar('cx_solo_anulard6', '3 hours');
  assert pg_temp.abiertos('solo_anulard6') = 'B:2', 'con otra, cerrado: ' || pg_temp.cadena('solo_anulard6');
  -- Anular otra cirugía del mismo paciente no regresa lo que canceló la primera.
  perform pg_temp.cerrar('cx_solo_otra', '1 hour');
  assert pg_temp.abiertos('solo_anulard6') is null, 'la segunda canceló la B: ' || pg_temp.cadena('solo_anulard6');
  perform pg_temp.como('f1');
  perform app.fn_anular_cierre(pg_temp.k('cx_solo_otra'), 'No era esta cirugía');
  assert pg_temp.abiertos('solo_anulard6') = 'B:2', 'solo lo de la segunda: ' || pg_temp.cadena('solo_anulard6');
  perform pg_temp.como('d6');

  -- Bien a la primera: se cancela la de antes y queda la de la siguiente, sin nada encadenado.
  perform pg_temp.cerrar('cx_biend6', '3 hours');
  assert pg_temp.cadena('biend6') = 'A:cancelado:6 B:abierto:2', pg_temp.cadena('biend6');

  perform pg_temp.cerrar('cx_mald6', '1 hour');
  assert pg_temp.cadena('mald6') = 'A:cancelado:6 B:cancelado:2', 'la hora equivocada se lleva las dos: ' || pg_temp.cadena('mald6');
  perform pg_temp.recerrar('cx_mald6', '3 hours', 'f1', 'd6');
  assert pg_temp.cadena('mald6') = 'A:cancelado:6 A:cancelado:encadenado:6 B:cancelado:2 B:abierto:encadenado:2', 'regresa la B, con su hora: ' || pg_temp.cadena('mald6');
  assert pg_temp.estado('mald6') = 'falta_pedir', 'y la ficha la pide';
  -- Repetir el cierre no lo duplica.
  perform pg_temp.recerrar('cx_mald6', '3 hours', 'f1', 'd6');
  assert pg_temp.cadena('mald6') = 'A:cancelado:6 A:cancelado:encadenado:6 A:cancelado:encadenado:6 B:cancelado:2 B:abierto:encadenado:2', 'una sola vez: ' || pg_temp.cadena('mald6');
  -- Corregida otra vez, conserva de qué cirugía es: se cancela y vuelve a regresar, siempre una.
  perform pg_temp.recerrar('cx_mald6', '1 hour', 'f1', 'd6');
  assert pg_temp.cadena('mald6') !~ 'abierto' and pg_temp.cadena('mald6') ~ 'B:cancelado:2 B:cancelado:encadenado:2$', pg_temp.cadena('mald6');
  perform pg_temp.recerrar('cx_mald6', '3 hours', 'f1', 'd6');
  assert (select count(*) from regexp_matches(pg_temp.cadena('mald6'), 'abierto', 'g')) = 1, pg_temp.cadena('mald6');

  -- Con el cierre anulado, lo suyo ya regresó. Si alguien agrega otro, sigue también; si lo pide, se resuelven los dos.
  perform pg_temp.cerrar('cx_ya_agregadod6', '1 hour');
  perform pg_temp.como('f1');
  perform app.fn_anular_cierre(pg_temp.k('cx_ya_agregadod6'), 'Se capturó mal la hora');
  perform pg_temp.como('d6');
  perform pg_temp.agregar('ya_agregadod6', 'C');
  perform pg_temp.cerrar('cx_ya_agregadod6', '3 hours');
  assert pg_temp.cadena('ya_agregadod6') = 'A:cancelado:6 A:cancelado:encadenado:6 B:cancelado:2 B:abierto:encadenado:2 C:abierto:0', pg_temp.cadena('ya_agregadod6');
  perform pg_temp.cerrar('cx_ya_pedidod6', '1 hour');
  perform pg_temp.como('f1');
  perform app.fn_anular_cierre(pg_temp.k('cx_ya_pedidod6'), 'Se capturó mal la hora');
  perform pg_temp.como('d6');
  perform pg_temp.agregar('ya_pedidod6', 'C');
  perform pg_temp.un_minuto_antes('ya_pedidod6', 'C');  -- se agrega y luego se pide
  perform pg_temp.pedir('ya_pedidod6');
  perform pg_temp.cerrar('cx_ya_pedidod6', '3 hours');
  assert pg_temp.cadena('ya_pedidod6') !~ 'abierto', pg_temp.cadena('ya_pedidod6');

  -- Aunque ya tenga otra cirugía por hacer: lo cancelado de más era para ella.
  perform pg_temp.cerrar('cx_con_otrad6', '1 hour');
  perform pg_temp.programar('con_otrad6', 'cx_siguiente', 'urgencia');
  perform pg_temp.recerrar('cx_con_otrad6', '3 hours', 'f1', 'd6');
  assert pg_temp.cadena('con_otrad6') = 'A:cancelado:6 A:cancelado:encadenado:6 B:cancelado:2 B:abierto:encadenado:2', pg_temp.cadena('con_otrad6');

  -- La vecina: nada de lo anterior la tocó, no alcanza lo ajeno, y le funciona igual.
  assert pg_temp.cadena('mald8') = v_vecina and v_vecina = 'A:abierto:6 B:abierto:2', 'la vecina, intacta: ' || pg_temp.cadena('mald8');
  v_vecina := pg_temp.cadena('mald6');
  perform pg_temp.como('f2');
  assert pg_temp.pista_de($q$select app.fn_anular_cierre(pg_temp.k('cx_mald6'), 'Se capturó mal la hora')$q$) like 'P0002:%';
  perform pg_temp.como('d8');
  perform pg_temp.cerrar('cx_mald8', '1 hour');
  perform pg_temp.recerrar('cx_mald8', '3 hours', 'f2', 'd8');
  assert pg_temp.cadena('mald8') = 'A:cancelado:6 A:cancelado:encadenado:6 B:cancelado:2 B:abierto:encadenado:2', pg_temp.cadena('mald8');
  assert pg_temp.cadena('mald6') = v_vecina, 'y sin tocar a la primera';
  -- También sin volver a cerrar.
  perform pg_temp.cerrar('cx_solo_anulard8', '3 hours');
  perform pg_temp.como('f2');
  perform app.fn_anular_cierre(pg_temp.k('cx_solo_anulard8'), 'No era esta cirugía');
  assert pg_temp.abiertos('solo_anulard8') = 'A:6 B:2', 'en la vecina: ' || pg_temp.cadena('solo_anulard8');
  assert not has_function_privilege('authenticated', 'app.material_revivir(public.cirugias)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.material_al_anular_cierre(uuid, uuid, uuid)', 'EXECUTE');
end $$;
reset role;
rollback;
