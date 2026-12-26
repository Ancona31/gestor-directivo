-- Pruebas de 1342 (cierra los pendientes de material de cirugías cerradas antes de la 1318). Dos unidades: A (a1/b1), con jefa f1 y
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001441' || n)::uuid $$;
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

-- Como quedaba al cerrar una cirugía antes de la 1318: hecha, con su pendiente abierto y su pedido sin ligar.
create or replace function pg_temp.cerrada_antes(n text, cx text, p_origen text default 'urgencia') returns void
language plpgsql security definer as $$
begin
  perform pg_temp.programar(n, cx, p_origen);
  update public.cirugias set estado = 'realizada', entrada_quirofano = now() - interval '1 hour',
         salida_quirofano = now() + interval '1 second', cerrada_en = now() + interval '1 second'
   where id = pg_temp.k(cx);
end $$;
create or replace function pg_temp.sin_hora(cx text) returns void
language sql security definer as $$ update public.cirugias set entrada_quirofano = null, salida_quirofano = null where id = pg_temp.k(cx) $$;
create or replace function pg_temp.escrito(n text) returns void
language sql as $$
  select app.fn_crear_pendiente(pg_temp.k(n), 'material_osteosintesis', 'Placa de prueba', '{"escrito": true}', gen_random_uuid())
$$;
-- Lo que dejaría ver cualquier cambio en una unidad.
create or replace function pg_temp.foto(p_unidad text) returns text
language sql security definer as $$
  select md5(concat((select string_agg(p::text, '|' order by p.id) from public.pendientes p where p.unidad_id = pg_temp.u(p_unidad)),
                    (select string_agg(m::text, '|' order by m.id) from public.solicitudes_material m where m.unidad_id = pg_temp.u(p_unidad)),
                    (select string_agg(k::text, '|' order by k.id) from public.solicitud_material_claves k where k.unidad_id = pg_temp.u(p_unidad))))
$$;
grant execute on all functions in schema pg_temp to public;

-- En las dos unidades: operado viejo, con otra por hacer, con lo agregado después de salir, y dos veces operado.
set local role authenticated;
do $$
declare
  u text;
  x text;
  i integer := 0;
begin
  foreach u in array array['d6', 'd8'] loop
    perform pg_temp.como(u);
    foreach x in array array['viejo', 'otra', 'despues', 'dos'] loop
      i := i + 1;
      perform pg_temp.ingresar(x || u, '900000' || lpad(i::text, 4, '0'));
      if x <> 'despues' then
        perform pg_temp.escrito(x || u);
      end if;
      perform pg_temp.cerrada_antes(x || u, 'cx_' || x || u);
    end loop;
    perform pg_temp.programar('otra' || u, 'cx_sigue' || u, 'urgencia');
    perform pg_temp.pasa_una_hora();
    perform pg_temp.cerrada_antes('dos' || u, 'cx_dos2' || u);
    perform pg_temp.pasa_una_hora();
    perform pg_temp.escrito('despues' || u);
  end loop;
end $$;
-- Uno por cada seña de que el paciente va a otra: su pendiente, aunque es de antes de salir, sigue vivo.
do $$
declare
  u text;
  x text;
  i integer := 20;
begin
  foreach u in array array['d6', 'd8'] loop
    perform pg_temp.como(u);
    foreach x in array array['dijo_si', 'protocolo', 'deshecho', 'pedido_luego', 'sin_hora'] loop
      i := i + 1;
      perform pg_temp.ingresar(x || u, '900000' || lpad(i::text, 4, '0'));
      perform pg_temp.escrito(x || u);
      if x = 'pedido_luego' then
        perform pg_temp.escrito(x || u);  -- después de salir se pide uno; el otro sigue abierto
      end if;
      perform pg_temp.cerrada_antes(x || u, 'cx_' || x || u);
    end loop;
    perform pg_temp.pasa_una_hora();
    perform app.fn_contestar_material(pg_temp.k('dijo_si' || u), true);
    perform app.fn_iniciar_protocolo(pg_temp.k('protocolo' || u), '{ecg}');
    perform app.fn_deshacer_inicio_protocolo((app.fn_iniciar_protocolo(pg_temp.k('deshecho' || u), '{ecg}') ->> 'inicio_id')::uuid);
    perform pg_temp.como(case u when 'd6' then 'f1' else 'f2' end);
    perform app.fn_estrenar_quirofano();
    perform app.fn_pedir_material_simple(pg_temp.k('pedido_luego' || u), 'Placa para la siguiente', gen_random_uuid());
    perform pg_temp.como(u);
    perform pg_temp.sin_hora('cx_sin_hora' || u);
  end loop;
end $$;
-- Un pedido viejo que esperaba en Piso, confirmado a mano por la jefatura, y su cirugía con día.
select pg_temp.como('d6');
select pg_temp.ingresar('pedido', '9000000099');
select pg_temp.pedir('pedido');
select pg_temp.como('f1');
select app.fn_marcar_opcion_material((pg_temp.ver('pedido') -> 'opciones' -> 0 ->> 'id')::uuid, 'confirmada',
                                     (pg_temp.ver('pedido') ->> 'version')::integer);
select pg_temp.como('d6');
select pg_temp.escrito('pedido');
select pg_temp.cerrada_antes('pedido', 'cx_pedido');
reset role;
set local role authenticated;
select pg_temp.como('f1');
insert into k select 'sala', (app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
  'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
  'fija', (select x.id from public.servicios_hospital x where x.servicio_argus_id = pg_temp.u('b1') and x.quitado_en is null)), null))::text::uuid;
reset role;
insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno,
                                             inicio, fin, estado, programada_por)
  select c.unidad_id, c.servicio_id, x.id, c.id, pg_temp.k('sala'), ((now() - interval '25 hours') at time zone 'America/Mexico_City')::date, 'matutino', now() - interval '25 hours',
         now() - interval '24 hours', 'programada', pg_temp.u('e1')
    from public.cirugias c join public.servicios_hospital x on x.servicio_argus_id = c.servicio_id and x.quitado_en is null
   where c.id = pg_temp.k('cx_pedido');
create temp table antes as select pg_temp.foto('a2') as vecina, pg_temp.sol('cx_pedido') as ligada,
  (select count(*) from public.notificaciones) + (select count(*) from public.mensajes_salientes) as avisos;

do $$
declare
  j jsonb;
  x text;
begin
  assert pg_temp.pendientes('viejod6') = array['abierto:'] and (select ligada from antes) is null, 'así quedaban';
  assert app.material_cerrar_de_operados(pg_temp.u('b1')) = 3, 'viejo, dos y pedido: ' || pg_temp.pendientes('viejod6')::text;
  assert pg_temp.pendientes('viejod6') = array['cancelado:Ya se operó'], pg_temp.pendientes('viejod6')::text;
  assert pg_temp.pendientes('dosd6') = array['cancelado:Ya se operó'], 'operado dos veces, se cierra una';
  assert pg_temp.pendientes('otrad6') = array['abierto:'], 'el de la cirugía que falta no se toca';
  assert pg_temp.pendientes('despuesd6') = array['abierto:'], 'lo agregado después de salir sigue abierto';
  assert not exists (select from public.pendientes p where p.estancia_id = pg_temp.k('viejod6') and p.cierre_nota = 'Ya se operó'
                       and (p.cerrado_por is not null or p.cierre_decision <> 'no_aplica' or p.cerrado_en is null));
  foreach x in array array['dijo_si', 'protocolo', 'deshecho', 'pedido_luego', 'sin_hora'] loop
    assert 'abierto:' = any (pg_temp.pendientes(x || 'd6')) and not 'cancelado:Ya se operó' = any (pg_temp.pendientes(x || 'd6')), x || ', ante la duda sigue abierto: ' || pg_temp.pendientes(x || 'd6')::text;
  end loop;
  -- El pedido que esperaba queda en su cirugía, con lo que la jefatura confirmó.
  set constraints all immediate;
  assert pg_temp.sol('cx_pedido') is not null, 'ligado';
  assert exists (select from public.solicitudes_material m
                   join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.mano = 'confirmada'
                   join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.dia is not null and p.dia_antes is null
                  where m.id = pg_temp.sol('cx_pedido') and m.estado = 'confirmado'), 'ligar no borra lo confirmado';
  assert (select avisos from antes) = (select count(*) from public.notificaciones) + (select count(*) from public.mensajes_salientes), 'sin avisos';
  assert pg_temp.foto('a2') = (select vecina from antes), 'la vecina, intacta';
  j := to_jsonb(pg_temp.foto('a1'));
  assert app.material_cerrar_de_operados(pg_temp.u('b1')) = 0 and to_jsonb(pg_temp.foto('a1')) = j, 'otra vez no hace nada';
  assert app.material_cerrar_de_operados(pg_temp.u('b2')) = 2 and pg_temp.pendientes('viejod8') = array['cancelado:Ya se operó']
         and to_jsonb(pg_temp.foto('a1')) = j, 'y la vecina, cuando le toca';
  assert pg_temp.pendientes('dijo_sid8') = array['abierto:'] and pg_temp.pendientes('protocolod8') = array['abierto:'], 'también en la vecina';
  assert not has_function_privilege('authenticated', 'app.material_cerrar_de_operados(uuid)', 'EXECUTE');
end $$;

-- Se agregó material después de salir y, con la nota abierta, se pidió: al cerrar pasa a la siguiente cirugía. Es un
-- cambio de día: se borra lo que la jefatura marcó a mano y el proveedor contesta otra vez.
create or replace function pg_temp.lo_pedido(n text) returns text
language sql security definer as $$
  select concat_ws(' ', m.estado, case when m.cirugia_id is null then 'suelto' else 'ligado' end, coalesce(o.mano, 'sin_marca'),
                   k.estado, coalesce(k.estado_anterior, '-'), case when p.dia is null then 'sin_dia' else 'con_dia' end)
    from public.solicitudes_material m
    join public.solicitud_material_pedidos p on p.solicitud_id = m.id
    join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
    join public.solicitud_material_claves k on k.opcion_id = o.id
   where m.estancia_id = pg_temp.k(n) and m.anulada_en is null
$$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  i integer;
  n text;
begin
  for i in 1..2 loop
    n := 'pasa' || i;
    perform pg_temp.como(case i when 1 then 'd6' else 'd8' end);
    perform pg_temp.ingresar(n, '900000020' || i);
    perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
  end loop;
end $$;
reset role;
insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno,
                                             inicio, fin, estado, programada_por)
  select c.unidad_id, c.servicio_id, x.id, c.id, pg_temp.k('sala'), ((now() - interval '3 hours') at time zone 'America/Mexico_City')::date, 'matutino',
         now() - interval '3 hours', now() - interval '2 hours', 'programada', pg_temp.u('e1')
    from public.cirugias c join public.servicios_hospital x on x.servicio_argus_id = c.servicio_id and x.quitado_en is null
   where c.id = pg_temp.k('cx_pasa1');
set local role authenticated;
do $$
declare
  i integer;
begin
  for i in 1..2 loop
    perform pg_temp.como('f' || i);
    perform app.fn_agregar_contrato_material(null, '{"nombre": "Ortomédica Ficticia"}', jsonb_build_object('numero', 'LP-1441',
      'anio', extract(year from now())::integer, 'vigente_desde', now()::date - 60, 'vigente_hasta', now()::date + 300),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
    perform pg_temp.como(case i when 1 then 'd6' else 'd8' end);
    perform pg_temp.escrito('pasa' || i);
    perform pg_temp.pedir('pasa' || i);
    perform pg_temp.como('f' || i);
    perform app.fn_marcar_opcion_material((pg_temp.ver('pasa' || i) -> 'opciones' -> 0 ->> 'id')::uuid, 'confirmada',
                                          (pg_temp.ver('pasa' || i) ->> 'version')::integer);
  end loop;
end $$;
reset role;
-- El reloj no avanza en la prueba: el pendiente, un minuto antes que su pedido. Y lo que ya había contestado el proveedor.
set local session_replication_role = replica;
update public.pendientes set creado_en = creado_en - interval '1 minute', nacio_en = nacio_en - interval '1 minute', proceso_desde = proceso_desde - interval '1 minute' where estancia_id in (pg_temp.k('pasa1'), pg_temp.k('pasa2'));
update public.solicitud_material_claves k set estado = 'confirmada', respondida_en = now(), respondida_por = case m.unidad_id when pg_temp.u('a1') then pg_temp.u('e1') else pg_temp.u('e2') end
  from public.solicitudes_material m where m.id = k.solicitud_id and m.estancia_id in (pg_temp.k('pasa1'), pg_temp.k('pasa2'));
set local session_replication_role = origin;
do $$
declare
  v_vecina text := pg_temp.foto('a2');
begin
  assert pg_temp.lo_pedido('pasa1') = 'confirmado ligado confirmada confirmada - con_dia', pg_temp.lo_pedido('pasa1');
  perform pg_temp.como('d6');
  perform pg_temp.cerrar('cx_pasa1');
  set constraints all immediate;
  assert pg_temp.lo_pedido('pasa1') = 'solicitado suelto sin_marca pendiente confirmada sin_dia', pg_temp.lo_pedido('pasa1');
  assert pg_temp.foto('a2') = v_vecina, 'la vecina, intacta';
  perform pg_temp.como('d8');
  perform pg_temp.cerrar('cx_pasa2');
  assert pg_temp.lo_pedido('pasa2') = 'solicitado suelto sin_marca pendiente confirmada sin_dia', pg_temp.lo_pedido('pasa2');
end $$;
rollback;
