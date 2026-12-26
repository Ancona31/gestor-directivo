-- Pruebas de 1443 (ningún pedido vivo se queda sin verse; lo elegido desde una cirugía es de ella). Dos unidades: A (a1/b1), con jefa f1 y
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001443' || n)::uuid $$;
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

-- El reloj no avanza dentro de la prueba: lo agregado queda un minuto antes de lo que sigue.
create or replace function pg_temp.agregar(n text, texto text) returns void
language plpgsql as $$
begin
  perform app.fn_crear_pendiente(pg_temp.k(n), 'material_osteosintesis', texto, '{"escrito": true}', gen_random_uuid());
  perform pg_temp.un_minuto_antes(n, texto);
end $$;
create or replace function pg_temp.un_minuto_antes(n text, texto text) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.pendientes
     set creado_en = creado_en - interval '1 minute', nacio_en = nacio_en - interval '1 minute', proceso_desde = proceso_desde - interval '1 minute'
   where estancia_id = pg_temp.k(n) and descripcion = texto and estado = 'abierto';
  set local session_replication_role = origin;
end $$;
-- Junta todas las fallas y las dice juntas al final.
create temp table fallas (texto text);
grant select, insert on fallas to authenticated;
-- Elegir o cambiar desde la cirugía.
create or replace function pg_temp.pedir_de(cx text, clave text default '060.725.1642') returns uuid
language sql as $$
  select (app.fn_pedir_material(pg_temp.k(cx), null,
            jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', clave)))),
            null, (app.pedido_material(pg_temp.k(cx), null) ->> 'version')::integer)
          ->> 'solicitud_id')::uuid
$$;
create or replace function pg_temp.pedir_si_deja(n text, clave text) returns uuid
language plpgsql as $$
begin
  return pg_temp.pedir(n, clave);
exception when others then
  insert into fallas values (n || ': ' || sqlerrm);
  return gen_random_uuid();
end $$;
create or replace function pg_temp.guardar(nombre text, id uuid) returns void language sql as $$ insert into k values (nombre, id) $$;
-- La cirugía, con su lugar y su hora en quirófano.
create or replace function pg_temp.con_hora(cx text, p_hace interval) returns void
language sql security definer as $$
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno, inicio, fin, estado)
  select c.unidad_id, c.servicio_id, x.id, c.id, pg_temp.k('sala' || right(cx, 1)), ((now() - p_hace) at time zone app.zona_horaria_unidad(c.unidad_id))::date,
         'matutino', now() - p_hace, now() - p_hace + interval '1 minute', 'programada'
    from public.cirugias c join public.servicios_hospital x on x.servicio_argus_id = c.servicio_id and x.quitado_en is null
   where c.id = pg_temp.k(cx)
$$;
create or replace function pg_temp.poner_estado(cx text, p_estado text) returns void
language sql security definer as $$ update public.cirugias set estado = p_estado::public.estado_cirugia where id = pg_temp.k(cx) $$;
create or replace function pg_temp.reprogramar(cx text) returns void
language plpgsql security definer as $$
declare
  c public.cirugias;
begin
  update public.cirugias set estado = 'programada' where id = pg_temp.k(cx) returning * into c;
  perform pg_temp.con_hora(cx, interval '-50 hours');
  perform app.quirofano_material_de_cirugia(c, true);
end $$;
create or replace function pg_temp.cambiar_dia(cx text) returns void
language sql security definer as $$
  update public.programaciones_quirofano set fecha = fecha + 1, inicio = inicio + interval '1 day', fin = fin + interval '1 day'
   where cirugia_id = pg_temp.k(cx) and liberada_en is null
$$;
create or replace function pg_temp.a_la_misma_hora(n text) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.solicitudes_material set creado_en = now() where estancia_id = pg_temp.k(n) and cirugia_id is null;
  set local session_replication_role = origin;
end $$;
-- Lo que contestó el proveedor.
create or replace function pg_temp.contesta(n text, quien text) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.solicitud_material_claves k set estado = 'confirmada', respondida_en = now(), respondida_por = pg_temp.u(quien)
    from public.solicitudes_material m where m.id = k.solicitud_id and m.estancia_id = pg_temp.k(n);
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.lo_pedido(n text) returns text
language sql security definer as $$
  select concat_ws(' ', m.estado, coalesce(o.mano, '-'), k.estado, coalesce(k.estado_anterior, '-'))
    from public.solicitudes_material m
    join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
    join public.solicitud_material_claves k on k.opcion_id = o.id
   where m.estancia_id = pg_temp.k(n) and m.anulada_en is null
$$;
-- Los pedidos vivos de quien no se ha operado con ellos.
create or replace function pg_temp.vivos(n text) returns uuid[]
language sql security definer as $$
  select coalesce(array_agg(m.id order by m.id), '{}') from public.solicitudes_material m
    left join public.cirugias c on c.id = m.cirugia_id
   where m.estancia_id = pg_temp.k(n) and m.anulada_en is null and c.estado is distinct from 'realizada'
$$;
-- Los que se ven, en la ficha o en la cirugía, y cuál va de principal.
create or replace function pg_temp.a_la_vista(j jsonb) returns uuid[]
language sql as $$
  select coalesce(array_agg(x order by x), '{}')
    from (select (j ->> 'solicitud_id')::uuid as x where j ->> 'solicitud_id' is not null and not (j ->> 'operada')::boolean
          union all select (o ->> 'solicitud_id')::uuid from jsonb_array_elements(j -> 'otros') o) t
$$;
create or replace function pg_temp.todos(n text, cuantos integer, cuando text) returns void
language plpgsql as $$
begin
  perform pg_temp.revisa(cardinality(pg_temp.vivos(n)) = cuantos, cuando || ': vivos ' || cardinality(pg_temp.vivos(n)));
  perform pg_temp.revisa(pg_temp.a_la_vista(pg_temp.ver(n)) = pg_temp.vivos(n),
    cuando || ': en la ficha se ven ' || cardinality(pg_temp.a_la_vista(pg_temp.ver(n))) || ' de ' || cardinality(pg_temp.vivos(n)));
end $$;
create or replace function pg_temp.principal(n text) returns uuid
language sql as $$ select (pg_temp.ver(n) ->> 'solicitud_id')::uuid $$;
create or replace function pg_temp.dueno(p uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_material where id = p $$;
-- «texto:estado», con * los que regresaron.
create or replace function pg_temp.cadena(n text) returns text
language sql security definer as $$
  select string_agg(p.descripcion || ':' || p.estado || case when p.anterior_id is null then '' else '*' end, ' ' order by p.creado_en, p.anterior_id nulls first)
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis' and p.datos ? 'escrito'
$$;
-- Lo que cambiaría en una unidad si alguien la tocara (sin las horas, que la prueba atrasa en las dos).
create or replace function pg_temp.foto(p_unidad text) returns text
language sql security definer as $$
  select md5(concat((select string_agg(concat_ws(',', p.id, p.estado, p.version), '|' order by p.id) from public.pendientes p where p.unidad_id = pg_temp.u(p_unidad)),
                    (select string_agg(concat_ws(',', m.id, m.estado, m.version, m.cirugia_id), '|' order by m.id) from public.solicitudes_material m where m.unidad_id = pg_temp.u(p_unidad)),
                    (select string_agg(concat_ws(',', c.id, c.estado, c.version, c.requiere_material), '|' order by c.id) from public.cirugias c where c.unidad_id = pg_temp.u(p_unidad))))
$$;
create or replace function pg_temp.revisa(ok boolean, texto text) returns void
language sql as $$ insert into fallas select texto where ok is not true $$;
grant execute on all functions in schema pg_temp to public;

do $$
declare
  u text;
begin
  foreach u in array array['1', '2'] loop
    perform pg_temp.como('f' || u);
    perform app.fn_estrenar_quirofano();
    insert into k values ('sala' || u, (app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || u,
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
      'fija', (select x.id from public.servicios_hospital x where x.servicio_argus_id = pg_temp.u('b' || u) and x.quitado_en is null)), null))::text::uuid);
  end loop;
end $$;

-- Todo se hace en las dos unidades; el sufijo 1 es de A y el 2, de B. Cada paso de una deja a la otra como estaba.
set local role authenticated;
do $$
declare
  u text;
  r text;
  v_vecina text;
  v_primero uuid;
  x text;
  n text;
begin
  foreach u in array array['1', '2'] loop
    r := case u when '1' then 'd6' else 'd8' end;
    v_vecina := pg_temp.foto(case u when '1' then 'a2' else 'a1' end);
    perform pg_temp.como(r);

    -- 1) Ya salió, con la nota abierta: «Uno» se elige y queda en ella; «Dos», aparte. Al cerrar, los dos esperan.
    perform pg_temp.ingresar('uno' || u, '9100000' || u || '01');
    perform pg_temp.programar('uno' || u, 'cx_uno' || u, 'urgencia');
    for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
    perform pg_temp.agregar('uno' || u, 'Uno');
    perform pg_temp.guardar('m_uno' || u, pg_temp.pedir('uno' || u));
    perform pg_temp.pasa_una_hora();
    perform pg_temp.agregar('uno' || u, 'Dos');
    perform pg_temp.guardar('m_dos' || u, pg_temp.pedir('uno' || u, '060.725.1212'));
    perform pg_temp.revisa(pg_temp.k('m_uno' || u) <> pg_temp.k('m_dos' || u), 'el segundo es aparte');
    perform pg_temp.todos('uno' || u, 2, '1 con la nota abierta');
    perform pg_temp.cerrar('cx_uno' || u, '2 hours');
    set constraints all immediate;
    perform pg_temp.todos('uno' || u, 2, '1 ya cerrada');
    perform pg_temp.revisa(pg_temp.principal('uno' || u) = pg_temp.k('m_uno' || u), '1 ya cerrada: el principal es el primero');
    -- La siguiente toma el primero; el otro se sigue viendo, en la ficha y en ella.
    perform pg_temp.programar('uno' || u, 'cx_sigue' || u);
    perform pg_temp.revisa(pg_temp.sol('cx_sigue' || u) = pg_temp.k('m_uno' || u), 'la siguiente toma el primero que se pidió');
    perform pg_temp.todos('uno' || u, 2, '1 con la siguiente programada');
    perform pg_temp.revisa(pg_temp.a_la_vista(app.pedido_material(pg_temp.k('cx_sigue' || u), null)) = pg_temp.vivos('uno' || u), '1 desde la siguiente cirugía');
    -- Tres vivos: a la siguiente ya le tocaba y se agrega para otra más.
    perform pg_temp.pasa_una_hora();
    perform pg_temp.poner_estado('cx_sigue' || u, 'programada');
    perform pg_temp.con_hora('cx_sigue' || u, interval '30 seconds');
    perform app.fn_crear_pendiente(pg_temp.k('uno' || u), 'material_osteosintesis', 'Tres', '{"escrito": true}', gen_random_uuid());
    perform pg_temp.guardar('m_tres' || u, pg_temp.pedir('uno' || u, '060.725.1337'));
    perform pg_temp.todos('uno' || u, 3, 'tres vivos');
    perform pg_temp.guardar('m_sigue' || u, pg_temp.sol('cx_sigue' || u));
    -- 3) Se suspende y se vuelve a programar: el suyo sigue siendo suyo y los demás se ven.
    perform pg_temp.como('f' || u);
    perform app.fn_suspender(pg_temp.k('cx_sigue' || u), 'suspendida', (app.causas_de('suspendida'))[1]);
    set constraints all immediate;
    perform pg_temp.como(r);
    perform pg_temp.todos('uno' || u, 3, 'tres y suspendida');
    perform pg_temp.revisa(pg_temp.principal('uno' || u) = pg_temp.k('m_sigue' || u), 'suspendida: el principal es el suyo');
    perform pg_temp.revisa(jsonb_path_query_array(pg_temp.ver('uno' || u), '$.otros[*].opciones[*].renglones[*].nombre') <> '[]', 'de los otros se ven sus piezas');
    perform pg_temp.poner_estado('cx_sigue' || u, 'programada');
    perform pg_temp.con_hora('cx_sigue' || u, interval '-48 hours');
    perform pg_temp.todos('uno' || u, 3, 'tres y reprogramada');
    perform pg_temp.revisa(pg_temp.sol('cx_sigue' || u) = pg_temp.k('m_sigue' || u), 'reprogramada: con el mismo pedido');

    -- 3 bis) La urgencia que esperaba el de Piso, sin ligar: suspendida y reprogramada, no toma el que era para otra.
    perform pg_temp.ingresar('piso' || u, '9100000' || u || '02');
    perform pg_temp.agregar('piso' || u, 'Para la urgencia');
    perform pg_temp.guardar('m_urg' || u, pg_temp.pedir('piso' || u));
    perform pg_temp.pasa_una_hora();
    perform pg_temp.programar('piso' || u, 'cx_piso' || u, 'urgencia');
    perform pg_temp.pasa_una_hora();
    perform pg_temp.agregar('piso' || u, 'Para otra');
    perform pg_temp.guardar('m_otra' || u, pg_temp.pedir('piso' || u, '060.725.1212'));
    perform pg_temp.todos('piso' || u, 2, '3 bis con la nota abierta');
    perform pg_temp.como('f' || u);
    perform app.fn_suspender(pg_temp.k('cx_piso' || u), 'suspendida', (app.causas_de('suspendida'))[1]);
    perform pg_temp.como(r);
    perform pg_temp.todos('piso' || u, 2, '3 bis suspendida');
    perform pg_temp.revisa(pg_temp.principal('piso' || u) = pg_temp.k('m_urg' || u), '3 bis suspendida: el principal es el suyo');
    perform pg_temp.reprogramar('cx_piso' || u);
    perform pg_temp.revisa(pg_temp.sol('cx_piso' || u) = pg_temp.k('m_urg' || u), '3 bis reprogramada: toma el suyo');
    perform pg_temp.todos('piso' || u, 2, '3 bis reprogramada');

    -- 2) Desde la cirugía hecha, con «Para la reintervención» abierta: su pedido es suyo y el pendiente sigue.
    perform pg_temp.ingresar('jefe' || u, '9100000' || u || '03');
    perform pg_temp.programar('jefe' || u, 'cx_jefe' || u, 'urgencia');
    perform pg_temp.con_hora('cx_jefe' || u, interval '4 hours');
    perform pg_temp.agregar('jefe' || u, 'Para la reintervención');
    perform pg_temp.como('f' || u);
    perform pg_temp.guardar('m_hecha' || u, pg_temp.pedir_de('cx_jefe' || u));
    perform pg_temp.revisa(pg_temp.cadena('jefe' || u) = 'Para la reintervención:abierto', '2 no lo resuelve: ' || pg_temp.cadena('jefe' || u));
    perform pg_temp.revisa(pg_temp.estado('jefe' || u) = 'falta_pedir', '2 la ficha pide el de la siguiente');
    perform pg_temp.como(r);
    perform pg_temp.cerrar('cx_jefe' || u, '1 hour');
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.sol('cx_jefe' || u) = pg_temp.k('m_hecha' || u), '2 al cerrar sigue en la hecha');
    perform pg_temp.revisa(pg_temp.cadena('jefe' || u) = 'Para la reintervención:abierto', '2 cerrada: ' || pg_temp.cadena('jefe' || u));
    perform pg_temp.revisa(pg_temp.estado('jefe' || u) = 'falta_pedir', '2 cerrada: falta el de la siguiente, ' || pg_temp.estado('jefe' || u));

    -- 2 bis) La urgencia sin hora: no se sabe de cuál es hasta cerrar; ahí el pendiente regresa, una sola vez.
    perform pg_temp.ingresar('urg' || u, '9100000' || u || '04');
    perform pg_temp.programar('urg' || u, 'cx_urg' || u, 'urgencia');
    for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
    perform pg_temp.agregar('urg' || u, 'Para la reintervención');
    perform pg_temp.como('f' || u);
    perform pg_temp.guardar('m_urgh' || u, pg_temp.pedir_de('cx_urg' || u));
    perform pg_temp.pasa_una_hora();
    perform pg_temp.como(r);
    perform pg_temp.cerrar('cx_urg' || u, '2 hours');
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.sol('cx_urg' || u) = pg_temp.k('m_urgh' || u), '2 bis al cerrar sigue en la hecha');
    perform pg_temp.revisa(pg_temp.cadena('urg' || u) = 'Para la reintervención:resuelto Para la reintervención:abierto*', '2 bis: ' || pg_temp.cadena('urg' || u));
    perform pg_temp.revisa(pg_temp.estado('urg' || u) = 'falta_pedir', '2 bis: falta el de la siguiente, ' || pg_temp.estado('urg' || u));
    perform pg_temp.como('f' || u);
    perform app.fn_anular_cierre(pg_temp.k('cx_urg' || u), 'Se capturó mal la hora');
    perform pg_temp.como(r);
    perform pg_temp.cerrar('cx_urg' || u, '2 hours');
    perform pg_temp.revisa(pg_temp.cadena('urg' || u) = 'Para la reintervención:resuelto Para la reintervención:abierto*', '2 bis otra vez: ' || pg_temp.cadena('urg' || u));

    -- 2 ter) La urgencia en cola: su pedido espera sin ligar, pero lo elegido desde ella es de ella, aun después de salir.
    perform pg_temp.ingresar('cola' || u, '9100000' || u || '05');
    perform pg_temp.programar('cola' || u, 'cx_cola' || u, 'urgencia');
    perform pg_temp.poner_estado('cx_cola' || u, 'en_cola');
    for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
    perform pg_temp.como('f' || u);
    perform pg_temp.guardar('m_cola' || u, pg_temp.pedir_de('cx_cola' || u));
    perform pg_temp.como(r);
    perform pg_temp.pasa_una_hora();
    perform pg_temp.agregar('cola' || u, 'Para la reintervención');
    perform pg_temp.guardar('m_cola_otra' || u, pg_temp.pedir_si_deja('cola' || u, '060.725.1212'));
    perform pg_temp.revisa(pg_temp.k('m_cola' || u) <> pg_temp.k('m_cola_otra' || u), '2 ter: el segundo es aparte');
    perform pg_temp.todos('cola' || u, 2, '2 ter con la nota abierta');
    perform pg_temp.poner_estado('cx_cola' || u, 'programada');
    perform pg_temp.cerrar('cx_cola' || u, '2 hours');
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.dueno(pg_temp.k('m_cola' || u)) = pg_temp.k('cx_cola' || u), '2 ter: el de la hecha');
    perform pg_temp.revisa(pg_temp.dueno(pg_temp.k('m_cola_otra' || u)) is null and pg_temp.principal('cola' || u) = pg_temp.k('m_cola_otra' || u), '2 ter: el de la siguiente');

    -- Orden inverso: primero el de la siguiente (queda en ella porque aún no tenía) y luego lo cambia el jefe DESDE la
    -- cirugía: ya es de ella, y el pendiente regresa al cerrar.
    perform pg_temp.ingresar('inv' || u, '9100000' || u || '06');
    perform pg_temp.programar('inv' || u, 'cx_inv' || u, 'urgencia');
    for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
    perform pg_temp.agregar('inv' || u, 'Para la reintervención');
    perform pg_temp.guardar('m_inv' || u, pg_temp.pedir('inv' || u));
    perform pg_temp.como('f' || u);
    perform pg_temp.pedir_de('cx_inv' || u, '060.725.1212');
    perform pg_temp.pasa_una_hora();
    perform pg_temp.como(r);
    perform pg_temp.cerrar('cx_inv' || u, '2 hours');
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.sol('cx_inv' || u) = pg_temp.k('m_inv' || u), 'inverso: es de la hecha');
    perform pg_temp.revisa(pg_temp.cadena('inv' || u) like '%:abierto*', 'inverso: ' || pg_temp.cadena('inv' || u));

    -- Dos que esperan, pedidos a la misma hora: siempre el mismo, en la ficha, desde la urgencia, al programar y al cerrar.
    foreach x in array array['emp', 'emu'] loop
      n := x || u;
      perform pg_temp.ingresar(n, '9100000' || u || case x when 'emp' then '07' else '08' end);
      perform pg_temp.programar(n, 'cx1_' || n, 'urgencia');
      for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
      perform pg_temp.agregar(n, 'Uno');
      perform pg_temp.guardar('a_' || n, pg_temp.pedir(n));
      perform pg_temp.pasa_una_hora();
      perform pg_temp.agregar(n, 'Dos');
      perform pg_temp.guardar('b_' || n, pg_temp.pedir(n, '060.725.1212'));
      perform pg_temp.cerrar('cx1_' || n, '2 hours');
      set constraints all immediate;
      perform pg_temp.a_la_misma_hora(n);
      v_primero := least(pg_temp.k('a_' || n), pg_temp.k('b_' || n));
      perform pg_temp.revisa(pg_temp.principal(n) = v_primero, 'misma hora, en la ficha');
      if x = 'emp' then
        perform pg_temp.programar(n, 'cx2_' || n);
      else
        perform pg_temp.pasa_una_hora();
        perform pg_temp.programar(n, 'cx2_' || n, 'urgencia');
        perform pg_temp.revisa((app.pedido_material(pg_temp.k('cx2_' || n), null) ->> 'solicitud_id')::uuid = v_primero, 'misma hora, desde la urgencia');
        for i in 1..2 loop perform pg_temp.pasa_una_hora(); end loop;
        perform pg_temp.cerrar('cx2_' || n, '1 hour');
      end if;
      perform pg_temp.revisa(pg_temp.sol('cx2_' || n) = v_primero, 'misma hora, ' || x);
      perform pg_temp.todos(n, case x when 'emp' then 2 else 1 end, 'misma hora, ' || x);
    end loop;

    -- Lo marcado a mano sigue cuando la siguiente ya tiene día, y el proveedor contesta otra vez; otro cambio de día, sí la borra.
    perform pg_temp.como('f' || u);
    perform app.fn_agregar_contrato_material(null, '{"nombre": "Ortomédica Ficticia"}', jsonb_build_object('numero', 'LP-1443',
      'anio', extract(year from now())::integer, 'vigente_desde', now()::date - 60, 'vigente_hasta', now()::date + 300),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
    perform pg_temp.como(r);
    perform pg_temp.ingresar('mano' || u, '9100000' || u || '09');
    perform pg_temp.programar('mano' || u, 'cx_mano' || u, 'urgencia');
    for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
    perform pg_temp.agregar('mano' || u, 'Para la siguiente');
    perform pg_temp.pedir('mano' || u);
    perform pg_temp.como('f' || u);
    perform app.fn_marcar_opcion_material((pg_temp.ver('mano' || u) -> 'opciones' -> 0 ->> 'id')::uuid, 'confirmada', (pg_temp.ver('mano' || u) ->> 'version')::integer);
    perform pg_temp.contesta('mano' || u, 'e' || u);
    perform pg_temp.como(r);
    perform pg_temp.pasa_una_hora();
    perform pg_temp.cerrar('cx_mano' || u, '2 hours');
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.lo_pedido('mano' || u) = 'confirmado confirmada pendiente confirmada', 'a mano, al pasar: ' || pg_temp.lo_pedido('mano' || u));
    perform pg_temp.programar('mano' || u, 'cx_mano_s' || u);
    perform pg_temp.con_hora('cx_mano_s' || u, interval '-72 hours');
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.ver('mano' || u) -> 'dia' <> 'null', 'a mano: ya tiene día');
    perform pg_temp.revisa(pg_temp.lo_pedido('mano' || u) = 'confirmado confirmada pendiente confirmada', 'a mano, ya con día: ' || pg_temp.lo_pedido('mano' || u));
    perform pg_temp.cambiar_dia('cx_mano_s' || u);
    set constraints all immediate;
    perform pg_temp.revisa(pg_temp.lo_pedido('mano' || u) = 'solicitado - pendiente confirmada', 'a mano, otro día: ' || pg_temp.lo_pedido('mano' || u));

    -- La vecina no ve ni toca nada.
    perform pg_temp.como(case u when '1' then 'd8' else 'd6' end);
    perform pg_temp.revisa(pg_temp.pista_de(format('select app.pedido_material(null, %L)', pg_temp.k('uno' || u))) like 'P0002:%', 'no ve al ajeno');
    perform pg_temp.revisa(pg_temp.pista_de(format('select app.pedido_material(%L, null)', pg_temp.k('cx_sigue' || u))) like 'P0002:%', 'ni su cirugía');
    perform pg_temp.revisa(pg_temp.pista_de(format('select pg_temp.pedir(%L)', 'uno' || u)) like 'P0002:%', 'ni pide para él');
    perform pg_temp.revisa(pg_temp.foto(case u when '1' then 'a2' else 'a1' end) = v_vecina, 'la vecina, intacta');
  end loop;
end $$;
reset role;
do $$
declare
  t text := (select string_agg(texto, E'\n' order by texto) from fallas);
begin
  assert t is null, E'\n' || t;
  assert not has_function_privilege('authenticated', 'app.material_otros(public.cirugias, public.estancias, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.material_esperan(public.estancias)', 'EXECUTE');
end $$;
rollback;
