-- Pruebas de 1344 (ningún pedido vivo se queda sin verse; lo elegido desde una cirugía es de ella). Dos unidades: A (a1/b1), con jefa f1 y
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
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%' from unnest(array['f1', 'f2', 'd6', 'd8', 'd3', 'd4']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedora A', null),
  (pg_temp.u('c4'), pg_temp.u('a2'), pg_temp.u('b2'), 'proveedor', 'Proveedor B', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['6', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select id, unidad_id, servicio_id, 'Ortomédica Ficticia' from public.personal where id in (pg_temp.u('c3'), pg_temp.u('c4'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'proveedor', p.id, true, false, 'pin', true
    from unnest(array['3', '4']) n join public.personal p on p.id = pg_temp.u('c' || n);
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
-- Su día, tantos antes de hoy en la hora de su hospital.
create or replace function pg_temp.otro_dia(cx text, p_hace integer) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.programaciones_quirofano set fecha = app.hoy_del_servicio(servicio_id) - p_hace, espacio = null where cirugia_id = pg_temp.k(cx);
  set local session_replication_role = origin;
end $$;
-- La urgencia, de la guardia en curso (0) o de hace tantas.
create or replace function pg_temp.de_la_guardia(cx text, p_hace integer) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  insert into public.cirugia_urgencias (cirugia_id, unidad_id, servicio_id, guardia, entrada_en, motivo, solicitada_por, folio_texto, clave_idempotencia)
  select c.id, c.unidad_id, c.servicio_id, app.dia_de_guardia_de(c.servicio_id, now()) - p_hace, now(), 'fractura_expuesta', c.cirujano_id, 'UR-261226-901', gen_random_uuid()
    from public.cirugias c where c.id = pg_temp.k(cx)
  on conflict (cirugia_id) do update set guardia = excluded.guardia;
  set local session_replication_role = origin;
end $$;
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
create or replace function pg_temp.a_la_misma_hora(n text) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.solicitudes_material set creado_en = now() where estancia_id = pg_temp.k(n) and cirugia_id is null;
  set local session_replication_role = origin;
end $$;
-- La jefatura confirma a mano la opción de un pedido, y el proveedor ya había dicho que lo tiene.
create or replace function pg_temp.a_mano(j jsonb) returns void
language sql as $$
  select app.fn_marcar_opcion_material((j -> 'opciones' -> 0 ->> 'id')::uuid, 'confirmada', (j ->> 'version')::integer)
$$;
create or replace function pg_temp.contesta(p_solicitud uuid, quien text) returns void
language plpgsql security definer as $$
begin
  update public.solicitud_material_claves k set estado = 'confirmada', respondida_en = now(), respondida_por = pg_temp.u(quien)
   where k.solicitud_id = p_solicitud and k.empresa_id is not null;
  perform app.material_recalcular(p_solicitud);
end $$;
create or replace function pg_temp.ligar_empresa(u text) returns void
language sql security definer as $$
  update public.proveedores_miembros m set referencia_externa = (select x.id from public.empresas_proveedoras x where x.servicio_id = m.servicio_id)
   where m.servicio_id = pg_temp.u('b' || u)
$$;
-- «estado mano clave respuesta_anterior día ligado» de un pedido; el que va en texto, sin lo suyo.
create or replace function pg_temp.lo_pedido(p_solicitud uuid) returns text
language sql security definer as $$
  select concat_ws(' ', m.estado, coalesce(o.mano, '-'), coalesce(k.estado, '-'), coalesce(k.estado_anterior, '-'),
                   case when p.dia is null then 'sin_dia' else 'con_dia' end, case when m.cirugia_id is null then 'suelto' else 'ligado' end)
    from public.solicitudes_material m
    left join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.anulado_en is null
    left join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
    left join public.solicitud_material_claves k on k.opcion_id = o.id
   where m.id = p_solicitud
$$;
-- La misma palabra en todas las lecturas: la ficha, la insignia de las colas, lo que lee la cola de Piso y la mesa.
create or replace function pg_temp.en_la_mesa(n text) returns text
language sql security definer as $$
  select app.mesa_protocolo(e.unidad_id, 'estancia', e.id) ->> 'material' from public.estancias e where e.id = pg_temp.k(n)
$$;
-- La cola de Piso, de quien vuelve al protocolo y ya se puede programar. No deja nada: se deshace al salir.
create or replace function pg_temp.en_la_cola(n text, jefe text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform pg_temp.como(jefe);
    perform app.fn_iniciar_protocolo(pg_temp.k(n), '{ecg}');
    perform app.fn_programar_sin_protocolo(pg_temp.k(n), 'indicacion');
    select x -> 'material' ->> 'estado' into v from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = pg_temp.k(n);
    raise exception using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then
    return v;
  end;
end $$;
create or replace function pg_temp.leen(n text, p_estado text, cuando text, cx text default null) returns void
language plpgsql as $$
declare
  v text := concat_ws(' ', pg_temp.estado(n),
                      (select x.estado from app.estados_material('{}', array[pg_temp.k(n)]) x),
                      pg_temp.para_programar(n) ->> 'estado', pg_temp.en_la_mesa(n),
                      case when cx is not null then app.pedido_material(pg_temp.k(cx), null) ->> 'estado' end,
                      case when cx is not null then (select x.estado from app.estados_material(array[pg_temp.k(cx)]) x) end);
begin
  perform pg_temp.revisa(v = concat_ws(' ', p_estado, p_estado, p_estado, case p_estado when 'confirmado' then 'confirmado' else 'sin_confirmar' end,
                                       case when cx is not null then p_estado || ' ' || p_estado end), cuando || ', leen: ' || v);
  if p_estado <> 'confirmado' then
    perform pg_temp.revisa(pg_temp.ver(n) -> 'opcion_confirmada' = 'null' and not jsonb_path_exists(pg_temp.ver(n), '$.opciones[*] ? (@.estado == "confirmada" || @.a_mano != null)'),
      cuando || ': la ficha no enseña nada confirmado');
  end if;
end $$;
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
create or replace function pg_temp.requiere(cx text) returns boolean
language sql security definer as $$ select requiere_material from public.cirugias where id = pg_temp.k(cx) $$;
-- Lo que contesta la base, sin dejar nada: «guardado» o su rechazo.
create or replace function pg_temp.como_queda(consulta text) returns text
language plpgsql as $$
declare
  h text;
begin
  execute consulta;
  raise exception using errcode = 'ZZ001';
exception when sqlstate 'ZZ001' then
  return 'guardado';
when others then
  get stacked diagnostics h = pg_exception_hint;
  return sqlstate || ':' || coalesce(h, '');
end $$;
-- Lo que hace Quirófano con el material al programar.
create or replace function pg_temp.con_material(cx text) returns void
language sql security definer as $$ select app.quirofano_material_de_cirugia(c, true) from public.cirugias c where c.id = pg_temp.k(cx) $$;
-- Todo lo de un pedido y sus opciones: si nadie lo toca, no cambia.
create or replace function pg_temp.fila(p uuid) returns text
language sql security definer as $$
  select concat(to_jsonb(m) - 'creado_en', (select jsonb_agg(to_jsonb(o) order by o.id) from public.solicitud_material_opciones o where o.solicitud_id = m.id))
    from public.solicitudes_material m where m.id = p
$$;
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
  v_minuto integer;
  v_pasado text;
  v_ve jsonb;
  x text;
  n text;
  v_cual text;
  v_si boolean;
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

    -- Lo confirmado, a mano y por el proveedor, se borra al pasar de una cirugía hecha a la siguiente, desde ese momento.
    perform pg_temp.como('f' || u);
    perform app.fn_agregar_contrato_material(null, '{"nombre": "Ortomédica Ficticia"}', jsonb_build_object('numero', 'LP-1443',
      'anio', extract(year from now())::integer, 'vigente_desde', now()::date - 60, 'vigente_hasta', now()::date + 300),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
    perform pg_temp.ligar_empresa(u);
    -- «mano» y «prov» pasan; «texto», igual, sin opciones; «otro» pasa y la siguiente ya tiene el suyo.
    v_minuto := 0;
    foreach x in array array['mano', 'prov', 'texto', 'otro'] loop
      n := x || u;
      v_minuto := v_minuto + 2;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9100000' || u || (18 + v_minuto));
      perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
      for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
      perform pg_temp.con_hora('cx_' || n, make_interval(hours => 4, mins => v_minuto));
      perform pg_temp.agregar(n, 'Para la siguiente');
      perform pg_temp.como('f' || u);
      if x = 'texto' then
        perform pg_temp.guardar('m_' || n, (app.fn_pedir_material_simple(pg_temp.k(n), 'Placa en texto', gen_random_uuid()) ->> 'solicitud_id')::uuid);
        perform app.fn_marcar_material(null, pg_temp.k(n), 'confirmado');
      else
        perform pg_temp.guardar('m_' || n, pg_temp.pedir(n));
        perform pg_temp.contesta(pg_temp.k('m_' || n), 'c' || case u when '1' then '3' else '4' end);
        if x <> 'prov' then
          perform pg_temp.a_mano(pg_temp.ver(n));
        end if;
      end if;
      set constraints all immediate;
      perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = case x when 'prov' then 'confirmado - confirmada - con_dia ligado'
        when 'texto' then 'confirmado - - - sin_dia ligado' else 'confirmado confirmada confirmada - con_dia ligado' end, x || ' antes: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
      perform pg_temp.leen(n, 'confirmado', x || ' antes', 'cx_' || n);
      perform pg_temp.pasa_una_hora();
      if x = 'otro' then
        perform pg_temp.programar(n, 'cx_s_' || n, 'urgencia');
        perform pg_temp.guardar('m_s_' || n, pg_temp.pedir_de('cx_s_' || n, '060.725.1212'));
      end if;
      perform pg_temp.como(r);
      perform pg_temp.cerrar('cx_' || n, '2 hours');
      set constraints all immediate;
      v_pasado := case x when 'texto' then 'solicitado - - - sin_dia suelto' else 'solicitado - pendiente confirmada sin_dia suelto' end;
      perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = v_pasado, x || ' al pasar: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
      perform pg_temp.revisa(app.pedido_material(pg_temp.k('cx_' || n), null) -> 'solicitud_id' = 'null'
                             and app.pedido_material(pg_temp.k('cx_' || n), null) ->> 'estado' <> 'confirmado', x || ': la hecha ya no lo enseña');
      if x = 'otro' then
        perform pg_temp.revisa(pg_temp.principal(n) = pg_temp.k('m_s_' || n), 'otro: el principal es el de la siguiente');
        perform pg_temp.revisa(jsonb_path_query_array(pg_temp.ver(n), '$.otros[*].estado') = '["solicitado"]'
                               and jsonb_path_query_array(pg_temp.ver(n), '$.otros[*].opciones[*].estado') = '["pendiente"]'
                               and jsonb_path_query_array(pg_temp.ver(n), '$.otros[*].opcion_confirmada') = '[null]'
                               and pg_temp.ver(n) -> 'otros' -> 0 ->> 'solicitud_id' = pg_temp.k('m_' || n)::text, 'otro: ' || (pg_temp.ver(n) -> 'otros')::text);
        perform pg_temp.revisa(app.pedido_material(pg_temp.k('cx_s_' || n), null) -> 'otros' = pg_temp.ver(n) -> 'otros', 'otro: lo mismo desde la siguiente');
        continue;
      end if;
      perform pg_temp.leen(n, 'solicitado', x || ' al pasar');
      perform pg_temp.revisa(pg_temp.en_la_cola(n, 'f' || u) = 'solicitado', x || ', en la cola: ' || coalesce(pg_temp.en_la_cola(n, 'f' || u), 'no sale'));

      if x = 'mano' then
        -- Anular el cierre y cerrar igual: sigue en la siguiente, y lo que ahí se marque a mano es de ella.
        perform pg_temp.como('f' || u);
        perform app.fn_anular_cierre(pg_temp.k('cx_' || n), 'Se capturó mal la hora');
        set constraints all immediate;
        perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = v_pasado, 'mano, anulado: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
        perform pg_temp.leen(n, 'solicitado', 'mano, anulado');
        perform pg_temp.a_mano(pg_temp.ver(n));
        perform pg_temp.como(r);
        perform pg_temp.cerrar('cx_' || n, '2 hours');
        set constraints all immediate;
        perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = 'confirmado confirmada pendiente confirmada sin_dia suelto', 'mano, cerrado igual: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
        perform pg_temp.leen(n, 'confirmado', 'mano, cerrado igual');
        -- Con una salida más tarde resulta de la hecha: se queda como está. Corregida otra vez, vuelve a pasar.
        perform pg_temp.como('f' || u);
        perform app.fn_anular_cierre(pg_temp.k('cx_' || n), 'Se capturó mal la hora');
        perform pg_temp.como(r);
        perform pg_temp.cerrar('cx_' || n, '30 minutes');
        set constraints all immediate;
        perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = 'confirmado confirmada pendiente confirmada con_dia ligado', 'mano, salida tarde: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
        perform pg_temp.como('f' || u);
        perform app.fn_anular_cierre(pg_temp.k('cx_' || n), 'Se capturó mal la hora');
        perform pg_temp.como(r);
        perform pg_temp.cerrar('cx_' || n, '2 hours');
        set constraints all immediate;
        perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = v_pasado, 'mano, salida corregida: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
        perform pg_temp.leen(n, 'solicitado', 'mano, salida corregida');
      end if;

      -- La siguiente ya tiene día: sigue «Solicitado» y el proveedor lo ve para contestar otra vez.
      perform pg_temp.programar(n, 'cx_s_' || n);
      perform pg_temp.con_hora('cx_s_' || n, make_interval(hours => -72, mins => v_minuto));
      set constraints all immediate;
      perform pg_temp.revisa(pg_temp.ver(n) -> 'dia' <> 'null', x || ': ya tiene día');
      perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) = case x when 'texto' then 'solicitado - - - sin_dia ligado' else 'solicitado - pendiente confirmada con_dia ligado' end,
        x || ' con día: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
      perform pg_temp.leen(n, 'solicitado', x || ' con día', 'cx_s_' || n);
      continue when x = 'texto';
      perform pg_temp.como('d' || case u when '1' then '3' else '4' end);
      select y into v_ve from jsonb_array_elements(app.solicitudes_del_proveedor()) y where (y ->> 'solicitud_id')::uuid = pg_temp.k('m_' || n);
      perform pg_temp.revisa(v_ve ->> 'estado' = 'otra_vez' and (v_ve ->> 'respondible')::boolean, x || ': el proveedor lo ve, ' || coalesce(v_ve ->> 'estado', 'no'));
      perform app.fn_responder_material(pg_temp.k('m_' || n), (v_ve ->> 'fecha')::date,
        array(select (z ->> 'id')::uuid from jsonb_path_query(v_ve, '$.opciones[*].renglones[*].claves[*]') z), '{}');
      perform pg_temp.como(r);
      perform pg_temp.leen(n, 'confirmado', x || ' contestado otra vez', 'cx_s_' || n);
    end loop;

    -- Nada de eso toca al que no cambió de cirugía: «queda», el de la hecha; «espera», la urgencia que tomó el que
    -- esperaba en Piso; «aparte», el que se pidió para la siguiente con la nota abierta y nunca fue de otra.
    foreach x in array array['queda', 'espera', 'aparte'] loop
      n := x || u;
      v_minuto := v_minuto + 2;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9100000' || u || (18 + v_minuto));
      if x <> 'espera' then
        perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
        for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
        perform pg_temp.con_hora('cx_' || n, make_interval(hours => 4, mins => v_minuto));
      end if;
      perform pg_temp.guardar('m_' || n, case x when 'espera' then pg_temp.pedir(n) else pg_temp.pedir_de('cx_' || n) end);
      perform pg_temp.contesta(pg_temp.k('m_' || n), 'c' || case u when '1' then '3' else '4' end);
      perform pg_temp.como('f' || u);
      perform pg_temp.a_mano(case x when 'espera' then pg_temp.ver(n) else app.pedido_material(pg_temp.k('cx_' || n), null) end);
      perform pg_temp.como(r);
      if x = 'espera' then
        perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
        for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
      elsif x = 'aparte' then
        perform pg_temp.agregar(n, 'Para la siguiente');
        perform pg_temp.guardar('m2_' || n, pg_temp.pedir(n));
        perform pg_temp.revisa(pg_temp.k('m2_' || n) <> pg_temp.k('m_' || n), 'aparte: es otro');
        perform pg_temp.como('f' || u);
        perform pg_temp.a_mano(pg_temp.ver(n));
        perform pg_temp.como(r);
      end if;
      perform pg_temp.pasa_una_hora();
      perform pg_temp.cerrar('cx_' || n, '2 hours');
      set constraints all immediate;
      perform pg_temp.revisa(pg_temp.sol('cx_' || n) = pg_temp.k('m_' || n), x || ': sigue en la hecha');
      perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m_' || n)) like 'confirmado confirmada confirmada - % ligado', x || ' hecha: ' || pg_temp.lo_pedido(pg_temp.k('m_' || n)));
      perform pg_temp.revisa(app.pedido_material(pg_temp.k('cx_' || n), null) ->> 'estado' = 'confirmado', x || ': la hecha lo enseña confirmado');
      if x = 'aparte' then
        perform pg_temp.revisa(pg_temp.lo_pedido(pg_temp.k('m2_' || n)) = 'confirmado confirmada pendiente - sin_dia suelto', 'aparte: ' || pg_temp.lo_pedido(pg_temp.k('m2_' || n)));
        perform pg_temp.leen(n, 'confirmado', 'aparte');
      end if;
    end loop;

    -- «Es para hoy» solo si es hoy: ayer y anteayer ya no, aunque siga sin pedirse confirmación.
    perform pg_temp.como(r);
    perform pg_temp.ingresar('dia' || u, '9100000' || u || '60');
    perform pg_temp.programar('dia' || u, 'cx_dia' || u);
    perform pg_temp.con_hora('cx_dia' || u, interval '1 minute');
    perform pg_temp.pedir('dia' || u);
    foreach v_minuto in array array[0, 1, 2, -1] loop
      perform pg_temp.otro_dia('cx_dia' || u, v_minuto);
      foreach v_ve in array array[pg_temp.ver('dia' || u), app.pedido_material(pg_temp.k('cx_dia' || u), null)] loop
        perform pg_temp.revisa((v_ve ->> 'para_hoy')::boolean = (v_minuto = 0) and (v_ve ->> 'sin_confirmar')::boolean = (v_minuto >= 0),
          format('hace %s días: para_hoy %s, sin_confirmar %s', v_minuto, v_ve ->> 'para_hoy', v_ve ->> 'sin_confirmar'));
      end loop;
    end loop;

    -- Una urgencia abierta es de hoy toda su guardia, también de madrugada (la guardia empezó ayer); la de antes, no.
    perform pg_temp.ingresar('guar' || u, '9100000' || u || '61');
    perform pg_temp.programar('guar' || u, 'cx_guar' || u, 'urgencia');
    perform pg_temp.pedir_de('cx_guar' || u);
    foreach v_minuto in array array[0, 1, 2] loop
      perform pg_temp.de_la_guardia('cx_guar' || u, v_minuto);
      v_ve := app.pedido_material(pg_temp.k('cx_guar' || u), null);
      perform pg_temp.revisa((v_ve ->> 'para_hoy')::boolean = (v_minuto = 0) and (v_ve ->> 'sin_confirmar')::boolean,
        format('urgencia de hace %s guardias: para_hoy %s, sin_confirmar %s', v_minuto, v_ve ->> 'para_hoy', v_ve ->> 'sin_confirmar'));
    end loop;

    -- Dos cirugías por hacer: A, con su pedido, y una urgencia B. «desde»: se eligió desde A, que sigue en cola; «previo»: el
    -- de Piso ya la esperaba. A conserva el suyo por todos los caminos y B tiene el propio.
    foreach x in array array['desde', 'previo'] loop
      n := x || u;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9100000' || u || case x when 'desde' then '70' else '71' end);
      if x = 'previo' then
        perform pg_temp.guardar('ma_' || n, pg_temp.pedir(n));
      end if;
      perform pg_temp.programar(n, 'cxa_' || n, 'urgencia');
      if x = 'desde' then
        perform pg_temp.poner_estado('cxa_' || n, 'en_cola');
        perform pg_temp.guardar('ma_' || n, pg_temp.pedir_de('cxa_' || n));
      end if;
      perform pg_temp.pasa_una_hora();
      perform pg_temp.programar(n, 'cxb_' || n, 'urgencia');
      v_pasado := pg_temp.fila(pg_temp.k('ma_' || n));
      v_si := pg_temp.requiere('cxa_' || n);
      perform pg_temp.revisa((app.pedido_material(pg_temp.k('cxa_' || n), null) ->> 'solicitud_id')::uuid = pg_temp.k('ma_' || n), x || ': A enseña el suyo');
      perform pg_temp.revisa(app.pedido_material(pg_temp.k('cxb_' || n), null) -> 'solicitud_id' = 'null', x || ': B no enseña el de A');
      perform pg_temp.revisa(app.pedido_material(pg_temp.k('cxb_' || n), null) ->> 'estado' = 'falta_pedir' and pg_temp.estado(n) = 'falta_pedir',
        x || ': a B le falta el suyo, ' || pg_temp.estado(n));
      perform pg_temp.revisa(not (pg_temp.para_programar(n) ->> 'solicitado')::boolean, x || ': el de A no cuenta como pedido de B');
      perform pg_temp.todos(n, 1, x || ' con B sin pedido');
      -- Marcar a mano y programar B, sin pedido: no toman el de A ni nace uno en su nombre.
      perform pg_temp.como('f' || u);
      perform pg_temp.revisa(pg_temp.como_queda(format('select app.fn_marcar_material(null, %L, ''confirmado'')', pg_temp.k(n))) = 'P0001:material', x || ': marcar desde la ficha');
      perform pg_temp.revisa(pg_temp.como_queda(format('select app.fn_marcar_material(%L, null, ''confirmado'')', pg_temp.k('cxb_' || n))) = 'P0001:material', x || ': marcar desde B');
      perform pg_temp.con_material('cxb_' || n);
      perform pg_temp.revisa(pg_temp.sol('cxb_' || n) is null and pg_temp.fila(pg_temp.k('ma_' || n)) = v_pasado, x || ': programar B no toma el de A');
      -- «No requiere» es de B: el «Sí» de A y su pedido se quedan.
      perform app.fn_material_no_requiere(pg_temp.k(n));
      perform pg_temp.revisa(pg_temp.estado(n) = 'no_requiere', x || ': B no requiere, ' || pg_temp.estado(n));
      perform pg_temp.revisa(pg_temp.requiere('cxa_' || n) = v_si and pg_temp.fila(pg_temp.k('ma_' || n)) = v_pasado, x || ': A conserva su «Sí»');
      -- Elegir para B, desde la ficha o desde ella, y cambiarlo.
      perform pg_temp.guardar('mb_' || n, case x when 'desde' then pg_temp.pedir(n, '060.725.1212') else pg_temp.pedir_de('cxb_' || n, '060.725.1212') end);
      perform pg_temp.revisa(pg_temp.k('mb_' || n) <> pg_temp.k('ma_' || n) and pg_temp.dueno(pg_temp.k('mb_' || n)) = pg_temp.k('cxb_' || n), x || ': B tiene el propio');
      perform pg_temp.revisa(pg_temp.pedir_de('cxb_' || n) = pg_temp.k('mb_' || n), x || ': cambiarlo desde B cambia el de B');
      perform pg_temp.a_mano(app.pedido_material(pg_temp.k('cxb_' || n), null));
      perform pg_temp.contesta(pg_temp.k('mb_' || n), 'c' || case u when '1' then '3' else '4' end);
      perform pg_temp.revisa(pg_temp.fila(pg_temp.k('ma_' || n)) = v_pasado, x || ': A, igual después de elegir, cambiar, marcar y contestar');
      perform pg_temp.revisa(pg_temp.principal(n) = pg_temp.k('mb_' || n), x || ': en la ficha, el de B y aparte el de A');
      perform pg_temp.todos(n, 2, x || ' con los dos');
      -- Suspender B, programarla otra vez y cerrar su nota.
      perform app.fn_suspender(pg_temp.k('cxb_' || n), 'suspendida', (app.causas_de('suspendida'))[1]);
      perform pg_temp.poner_estado('cxb_' || n, 'programada');
      perform pg_temp.revisa(pg_temp.sol('cxb_' || n) = pg_temp.k('mb_' || n) and pg_temp.fila(pg_temp.k('ma_' || n)) = v_pasado, x || ': reprogramar B');
      -- En «previo» se cierra primero A, con B por hacer.
      foreach v_cual in array case x when 'desde' then array['b', 'a'] else array['a', 'b'] end loop
        perform pg_temp.pasa_una_hora();
        perform pg_temp.pasa_una_hora();
        perform pg_temp.como(r);
        if v_cual = 'a' then
          perform pg_temp.poner_estado('cxa_' || n, 'programada');
        end if;
        perform pg_temp.cerrar('cx' || v_cual || '_' || n, '30 minutes');
        set constraints all immediate;
        perform pg_temp.revisa(pg_temp.sol('cx' || v_cual || '_' || n) = pg_temp.k('m' || v_cual || '_' || n), x || ': al cerrar ' || v_cual || ' sigue siendo el suyo');
        if x = 'desde' and v_cual = 'b' then
          perform pg_temp.revisa(pg_temp.fila(pg_temp.k('ma_' || n)) = v_pasado, x || ': cerrar B no toca el de A');
          perform pg_temp.revisa((app.pedido_material(pg_temp.k('cxa_' || n), null) ->> 'solicitud_id')::uuid = pg_temp.k('ma_' || n), x || ': A lo sigue enseñando');
        end if;
      end loop;
    end loop;

    -- Elegido desde la ficha para B cuando A todavía no tiene: es de B, no de A.
    perform pg_temp.ingresar('sin' || u, '9100000' || u || '72');
    perform pg_temp.programar('sin' || u, 'cxa_sin' || u, 'urgencia');
    perform pg_temp.poner_estado('cxa_sin' || u, 'en_cola');
    perform pg_temp.pasa_una_hora();
    perform pg_temp.programar('sin' || u, 'cxb_sin' || u, 'urgencia');
    perform pg_temp.poner_estado('cxb_sin' || u, 'en_cola');
    perform pg_temp.pasa_una_hora();
    perform pg_temp.guardar('m_sin' || u, pg_temp.pedir('sin' || u));
    perform pg_temp.revisa(pg_temp.principal('sin' || u) = pg_temp.k('m_sin' || u), 'el que se acaba de pedir es el principal');
    perform pg_temp.todos('sin' || u, 1, 'dos en cola');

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
