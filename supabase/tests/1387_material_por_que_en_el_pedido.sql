-- Pruebas de 1387 (por qué está así el pedido, `vuelve_por` y `sin_hora`; el pedido en texto que ya tiene fecha, y el pendiente que
-- no se cancela al cerrar tarde la nota). Dos unidades: A (a1/b1), con jefa f1, residente
-- d6 y proveedora d3; B (a2/b2), la vecina, con jefe f2, residente d8 y proveedor d4. Todo inventado.
-- Todo corre en una transacción (now() no avanza): pg_temp.pasa_una_hora() atrasa lo ya guardado.
begin;
\ir lib/sin_pantalla.sql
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001383' || n)::uuid $$;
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
  update public.solicitud_material_opciones set creado_en = creado_en - h, anulada_en = anulada_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.solicitudes_material set creado_en = creado_en - h, desconfirmada_en = desconfirmada_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.protocolo_inicios set iniciado_en = iniciado_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.estancias set requiere_material_en = requiere_material_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.ver(n text) returns jsonb
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) $$;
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
-- La cirugía, con su lugar y su hora en quirófano.
create or replace function pg_temp.con_hora(cx text, p_hace interval) returns void
language sql security definer as $$
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno, inicio, fin, estado)
  select c.unidad_id, c.servicio_id, x.id, c.id, pg_temp.k('sala' || right(cx, 1)), ((now() - p_hace) at time zone app.zona_horaria_unidad(c.unidad_id))::date,
         'matutino', now() - p_hace, now() - p_hace + interval '1 minute', 'programada'
    from public.cirugias c join public.servicios_hospital x on x.servicio_argus_id = c.servicio_id and x.quitado_en is null
   where c.id = pg_temp.k(cx)
$$;
-- La jefatura confirma a mano la opción de un pedido, y el proveedor ya había dicho que lo tiene.
create or replace function pg_temp.a_mano(j jsonb) returns void
language sql as $$
  select app.fn_marcar_opcion_material((j -> 'opciones' -> 0 ->> 'id')::uuid, 'confirmada', (j ->> 'version')::integer)
$$;
-- El proveedor contesta lo de una opción.
create or replace function pg_temp.contesta(p_solicitud uuid, p_orden integer, p_estado text, quien text) returns void
language plpgsql security definer as $$
begin
  update public.solicitud_material_claves k set estado = p_estado, respondida_en = now(), respondida_por = pg_temp.u(quien)
    from public.solicitud_material_opciones o where o.id = k.opcion_id and o.orden = p_orden and o.anulada_en is null and k.solicitud_id = p_solicitud;
  perform app.material_recalcular(p_solicitud);
end $$;
-- «estado por_qué» como se lee en la ficha (o en su cirugía): con «cirugia», «fecha» y «sin_hora» si lo dice.
create or replace function pg_temp.dice(j jsonb) returns text
language sql as $$
  select concat_ws(' ', j ->> 'estado', j ->> 'vuelve_por', case when (j ->> 'sin_hora')::boolean then 'sin_hora' end)
$$;
create or replace function pg_temp.pedir_dos(n text, una text default '060.725.1642', otra text default '060.725.1212') returns uuid
language sql as $$
  select (app.fn_pedir_material(null, pg_temp.k(n), (select jsonb_agg(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', c))) order by i)
            from unnest(array[una, otra]) with ordinality t (c, i)), null, (pg_temp.ver(n) ->> 'version')::integer) ->> 'solicitud_id')::uuid
$$;
create or replace function pg_temp.guardar(nombre text, id uuid) returns void language sql as $$ insert into k values (nombre, id) $$;
-- Lo que cambiaría en una unidad si alguien la tocara.
create or replace function pg_temp.foto(p_unidad text) returns text
language sql security definer as $$
  select coalesce(md5(string_agg(concat_ws(',', m.id, m.estado, m.version, m.cirugia_id, m.desconfirmada_por), '|' order by m.id)), 'nada')
    from public.solicitudes_material m where m.unidad_id = pg_temp.u(p_unidad)
$$;
-- Quién, cuándo y cómo se confirmó lo de un paciente («nada», si no).
create or replace function pg_temp.confirmada(n text) returns text
language sql security definer as $$
  select coalesce(nullif(concat_ws(',', m.confirmada_por, m.confirmada_en, m.confirmada_via, m.opcion_confirmada), ''), 'nada')
    from public.solicitudes_material m where m.estancia_id = pg_temp.k(n) and m.anulada_en is null
$$;
-- Los pendientes de material de un paciente.
create or replace function pg_temp.pendientes(n text) returns text
language sql security definer as $$
  select string_agg(p.estado::text, ' ' order by p.estado::text) from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis'
$$;
create or replace function pg_temp.abiertos(n text) returns text
language sql security definer as $$
  select count(*)::text from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis' and p.estado = 'abierto'
$$;
create temp table fallas (texto text);
grant select, insert on fallas to authenticated;
create or replace function pg_temp.es(hay text, quiere text, cuando text) returns void
language sql as $$ insert into fallas select cuando || ': «' || coalesce(hay, 'nulo') || '», y no «' || quiere || '»' where hay is distinct from quiere $$;
grant execute on all functions in schema pg_temp to public;

do $$
declare
  u text;
begin
  foreach u in array array['1', '2'] loop
    perform pg_temp.como('f' || u);
    perform app.fn_estrenar_quirofano();
    perform app.fn_agregar_contrato_material(null, '{"nombre": "Ortomédica Ficticia"}', jsonb_build_object('numero', 'LP-1457',
      'anio', extract(year from now())::integer, 'vigente_desde', now()::date - 60, 'vigente_hasta', now()::date + 300),
      '[{"nombre": "Grupo uno", "claves": ["060.725.1642", "060.725.1212", "060.725.1337"]}]');
    insert into k values ('sala' || u, (app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || u,
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
      'fija', (select x.id from public.servicios_hospital x where x.servicio_argus_id = pg_temp.u('b' || u) and x.quitado_en is null)), null))::text::uuid);
  end loop;
end $$;

update public.proveedores_miembros m set referencia_externa = (select x.id from public.empresas_proveedoras x where x.servicio_id = m.servicio_id)
 where m.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));

-- Mediodía de su hospital, dentro de tantos días: mover la hora no cambia el día.
create or replace function pg_temp.mediodia(u text, dias integer) returns timestamptz
language sql security definer as $$
  select ((now() at time zone zona_horaria)::date + dias + time '12:00') at time zone zona_horaria from public.unidades where id = pg_temp.u('a' || u)
$$;
create or replace function pg_temp.prog(cx text) returns uuid
language sql security definer as $$ select id from public.programaciones_quirofano where cirugia_id = pg_temp.k(cx) and liberada_en is null $$;
grant execute on all functions in schema pg_temp to public;

-- La sala es propia de su servicio: Mi servicio programa ahí.
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
-- Todo se hace en las dos unidades; el sufijo 1 es de A y el 2, de B.
set local role authenticated;
do $$
declare
  u text;
  r text;
  v_prov text;
  v_vecina text;
  v_i integer := 0;
  v_codigos constant jsonb := '{"procedimiento_cie9": "81.54", "procedimiento_texto": "Placa derecha de prueba"}';
  x text;
  n text;
begin
  foreach u in array array['1', '2'] loop
    r := case u when '1' then 'd6' else 'd8' end;
    v_prov := case u when '1' then 'c3' else 'c4' end;
    v_vecina := pg_temp.foto(case u when '1' then 'a2' else 'a1' end);

    -- 1) Pasa a la siguiente cirugía: ya había salido, se agregó y se pidió con la nota abierta. Confirmado a mano, por el
    -- proveedor, en texto o sin confirmar.
    foreach x in array array['mano', 'dos', 'cambia', 'otro', 'regresa', 'prov', 'nada', 'texto'] loop
      n := x || u;
      v_i := v_i + 1;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9200000' || (100 + v_i));
      perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
      for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
      perform pg_temp.con_hora('cx_' || n, make_interval(hours => 4, mins => v_i * 2));
      perform pg_temp.agregar(n, 'Para la siguiente');
      perform pg_temp.como('f' || u);
      if x = 'texto' then
        perform pg_temp.guardar('m_' || n, (app.fn_pedir_material_simple(pg_temp.k(n), 'Placa en texto', gen_random_uuid()) ->> 'solicitud_id')::uuid);
        perform app.fn_marcar_material(null, pg_temp.k(n), 'confirmado');
      else
        perform pg_temp.guardar('m_' || n, pg_temp.pedir_dos(n));
        if x = 'prov' then
          perform pg_temp.contesta(pg_temp.k('m_' || n), 1, 'confirmada', v_prov);
        elsif x <> 'nada' then
          perform pg_temp.a_mano(pg_temp.ver(n));
        end if;
      end if;
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case x when 'nada' then 'solicitado' else 'confirmado' end, x || ' antes');
      perform pg_temp.pasa_una_hora();
      if x = 'otro' then
        perform pg_temp.programar(n, 'cx_s_' || n, 'urgencia');
        perform app.fn_pedir_material(pg_temp.k('cx_s_' || n), null, '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1212"}]}]');
      end if;
      perform pg_temp.como(r);
      perform pg_temp.cerrar('cx_' || n, '2 hours');
      set constraints all immediate;
      if x = 'otro' then
        -- El que pasó va aparte: el por qué, en él y no en el de la siguiente.
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'otro: el de la siguiente');
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n) -> 'otros' -> 0), 'solicitado cirugia', 'otro: el que pasó');
        perform pg_temp.como('f' || u);
        perform pg_temp.a_mano(pg_temp.ver(n) -> 'otros' -> 0);
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n) -> 'otros' -> 0), 'confirmado', 'otro: confirmado otra vez');
        continue;
      end if;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case when x in ('prov', 'nada') then 'solicitado' else 'solicitado cirugia' end, x || ' al pasar');
      continue when x in ('prov', 'nada', 'texto');
      perform pg_temp.como('f' || u);
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado cirugia', x || ' al pasar, la jefatura');
      perform pg_temp.pasa_una_hora();

      if x = 'mano' then
        -- Sigue al darle día a la siguiente y se va al confirmar; quitar la marca no lo regresa.
        perform pg_temp.programar(n, 'cx_s_' || n);
        perform pg_temp.con_hora('cx_s_' || n, make_interval(hours => -72, mins => v_i * 2));
        set constraints all immediate;
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado cirugia', 'mano, con día');
        perform pg_temp.es(pg_temp.dice(app.pedido_material(pg_temp.k('cx_s_' || n), null)), 'solicitado cirugia', 'mano, desde la siguiente');
        perform pg_temp.a_mano(pg_temp.ver(n));
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'confirmado', 'mano, confirmado otra vez');
        -- Los dos motivos: manda el último.
        perform pg_temp.pasa_una_hora();
        set constraints all deferred;
        perform app.fn_mover_programacion(pg_temp.prog('cx_s_' || n), pg_temp.k('sala' || u), pg_temp.mediodia(u, 60 + v_i));
        set constraints all immediate;
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado fecha', 'mano, y luego otro día');
        perform pg_temp.a_mano(pg_temp.ver(n));
        perform app.fn_marcar_opcion_material((pg_temp.ver(n) -> 'opciones' -> 0 ->> 'id')::uuid, 'pendiente', (pg_temp.ver(n) ->> 'version')::integer);
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'mano, sin la marca');
      elsif x = 'dos' then
        -- Contestó la segunda opción: sigue «Solicitado», pero ya no por el cambio.
        perform pg_temp.contesta(pg_temp.k('m_' || n), 2, 'confirmada', v_prov);
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'contestado');
      elsif x = 'cambia' then
        perform pg_temp.pedir_dos(n);
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado cirugia', 'guardado igual');
        perform pg_temp.pedir_dos(n, '060.725.1337');
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'se pidió otro material');
      else
        -- Con la salida corregida resulta de la hecha: ya no cambió de cirugía.
        perform app.fn_anular_cierre(pg_temp.k('cx_' || n), 'Se capturó mal la hora');
        perform pg_temp.como(r);
        perform pg_temp.cerrar('cx_' || n, '30 minutes');
        set constraints all immediate;
        perform pg_temp.es(pg_temp.ver(n) ->> 'operada', 'true', 'regresa: es el de la hecha');
        perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'regresa');
      end if;
    end loop;

    -- 1 bis) Cambia el día, con las funciones de Quirófano. Confirmado a mano mientras esperaba, por el proveedor o sin confirmar.
    foreach x in array array['fecha', 'fprov', 'fnada'] loop
      n := x || u;
      v_i := v_i + 1;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9200000' || (100 + v_i));
      perform pg_temp.guardar('m_' || n, pg_temp.pedir_dos(n));
      perform pg_temp.como('f' || u);
      if x = 'fecha' then
        perform pg_temp.a_mano(pg_temp.ver(n));
      end if;
      perform pg_temp.pasa_una_hora();
      set constraints all deferred;
      perform pg_temp.programar(n, 'cx_' || n);
      perform pg_temp.con_hora('cx_' || n, now() - pg_temp.mediodia(u, v_i));
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case x when 'fecha' then 'solicitado fecha' else 'solicitado' end, x || ' al darle día');
      -- Otra vez confirmado, y se mueve de día. La hora no cuenta.
      if x = 'fecha' then
        perform pg_temp.a_mano(pg_temp.ver(n));
      elsif x = 'fprov' then
        perform pg_temp.contesta(pg_temp.k('m_' || n), 1, 'confirmada', v_prov);
      end if;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case x when 'fnada' then 'solicitado' else 'confirmado' end, x || ' con día');
      perform pg_temp.pasa_una_hora();
      set constraints all deferred;
      perform app.fn_mover_programacion(pg_temp.prog('cx_' || n), pg_temp.k('sala' || u), pg_temp.mediodia(u, v_i) + interval '5 minutes');
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case x when 'fnada' then 'solicitado' else 'confirmado' end, x || ', otra hora');
      set constraints all deferred;
      perform app.fn_mover_programacion(pg_temp.prog('cx_' || n), pg_temp.k('sala' || u), pg_temp.mediodia(u, 30 + v_i));
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case x when 'fecha' then 'solicitado fecha' else 'solicitado' end, x || ', otro día');
      perform pg_temp.es(pg_temp.dice(app.pedido_material(pg_temp.k('cx_' || n), null)), case x when 'fecha' then 'solicitado fecha' else 'solicitado' end, x || ', desde su cirugía');
      if x = 'fprov' then
        perform pg_temp.es(pg_temp.ver(n) ->> 'reconfirmar', 'true', 'fprov: el proveedor contesta otra vez');
      end if;
      continue when x <> 'fecha';
      perform pg_temp.como(r);
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado fecha', 'otro día, el residente');
      perform pg_temp.como('f' || u);
      -- Se queda sin día, y sigue siendo por la fecha; confirmar lo quita.
      set constraints all deferred;
      perform app.fn_desprogramar(pg_temp.prog('cx_' || n));
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado fecha', 'sin día');
      perform pg_temp.a_mano(pg_temp.ver(n));
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'confirmado', 'fecha, confirmado otra vez');
      perform app.fn_marcar_opcion_material((pg_temp.ver(n) -> 'opciones' -> 0 ->> 'id')::uuid, 'pendiente', (pg_temp.ver(n) ->> 'version')::integer);
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'fecha, sin la marca');
    end loop;

    -- 2) La urgencia sin hora de quirófano. Normal, con un solo pedido o con ninguno, no dice nada.
    perform pg_temp.como(r);
    n := 'urg' || u;
    perform pg_temp.ingresar(n, '9200000' || u || '80');
    perform pg_temp.agregar(n, 'Para la urgencia');
    perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'falta_pedir', 'urgencia sin pedido');
    perform pg_temp.guardar('m_' || n, pg_temp.pedir(n));
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'urgencia con su pedido');
    perform pg_temp.pasa_una_hora();
    perform pg_temp.pasa_una_hora();
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'urgencia con su pedido, horas después');
    -- Se agrega otro: puede ser de ella o de la siguiente. La ficha pide ese, y luego enseña ese pedido.
    perform pg_temp.agregar(n, 'Otro material');
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'falta_pedir sin_hora', 'se agregó otro');
    perform pg_temp.es(pg_temp.dice(app.pedido_material(pg_temp.k('cx_' || n), null)), 'solicitado', 'desde la urgencia, el suyo');
    perform pg_temp.guardar('m2_' || n, pg_temp.pedir(n, '060.725.1212'));
    perform pg_temp.es(pg_temp.ver(n) ->> 'solicitud_id', pg_temp.k('m2_' || n)::text, 'la ficha enseña el otro');
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado sin_hora', 'ya pedido');
    perform pg_temp.como('f' || u);
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado sin_hora', 'ya pedido, la jefatura');
    perform pg_temp.como(r);
    -- Al cerrar, con sus horas, ya se sabe.
    perform pg_temp.pasa_una_hora();
    perform pg_temp.cerrar('cx_' || n, '2 hours');
    set constraints all immediate;
    perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', 'ya cerrada');

    -- Lo mismo con hora: la urgencia con su lugar en quirófano, y la programada que no es urgencia.
    foreach x in array array['urgencia', 'piso'] loop
      n := 'hora_' || x || u;
      v_i := v_i + 1;
      perform pg_temp.ingresar(n, '9200000' || (100 + v_i));
      perform pg_temp.pedir(n);
      perform pg_temp.pasa_una_hora();
      perform pg_temp.programar(n, 'cx_' || n, x);
      for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
      perform pg_temp.con_hora('cx_' || n, make_interval(hours => 2, mins => v_i * 2));
      perform pg_temp.agregar(n, 'Otro material');
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'falta_pedir', x || ' con hora');
    end loop;

    -- 3) El pedido en texto confirmado sin fecha, al programarse por primera vez con la función de Quirófano. Sin confirmar, no
    -- dice nada; confirmado ya con su fecha, sigue así; y otra vez sin fecha, confirmado y programado.
    foreach x in array array['tmano', 'tnada'] loop
      n := x || u;
      v_i := v_i + 1;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9200000' || (100 + v_i));
      perform app.fn_iniciar_protocolo(pg_temp.k(n), '{ecg}');
      perform pg_temp.como('f' || u);
      perform app.fn_programar_sin_protocolo(pg_temp.k(n), 'indicacion');
      perform app.fn_pedir_material_simple(pg_temp.k(n), 'Placa', gen_random_uuid());
      if x = 'tmano' then
        perform app.fn_marcar_material(null, pg_temp.k(n), 'confirmado');
      end if;
      set constraints all deferred;
      perform app.fn_ms_programar('estancia', pg_temp.k(n), pg_temp.k('sala' || u), (pg_temp.mediodia(u, 80 + v_i))::date, 'matutino', 1::smallint, false, 60,
                                  p_sin_protocolo => true, p_festivo_ok => true, p_codigos => v_codigos);
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), case x when 'tmano' then 'solicitado fecha' else 'solicitado' end, x || ', ya con fecha');
      perform pg_temp.es(((pg_temp.ver(n) ->> 'dia') is not null and pg_temp.ver(n) ->> 'dia_antes' is null)::text, 'true', x || ': la pantalla dice «ya tiene fecha»');
      perform pg_temp.es(pg_temp.confirmada(n), 'nada', x || ', sin quién lo confirmó');
      set constraints all deferred;
      perform app.fn_marcar_material(null, pg_temp.k(n), 'confirmado');
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'confirmado', x || ', confirmado con fecha');
      perform app.fn_marcar_material(null, pg_temp.k(n), 'solicitado');
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado', x || ', sin la marca');
      set constraints all deferred;
      perform app.fn_ms_desprogramar((select p.id from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
                                       where c.estancia_id = pg_temp.k(n) and p.liberada_en is null));
      set constraints all immediate;
      perform app.fn_marcar_material(null, pg_temp.k(n), 'confirmado');
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'confirmado', x || ', confirmado otra vez sin fecha');
      set constraints all deferred;
      perform app.fn_ms_programar('cirugia', (select c.id from public.cirugias c where c.estancia_id = pg_temp.k(n)), pg_temp.k('sala' || u),
                                  (pg_temp.mediodia(u, 140 + v_i))::date, 'matutino', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true, p_codigos => v_codigos);
      set constraints all immediate;
      perform pg_temp.es(pg_temp.dice(pg_temp.ver(n)), 'solicitado fecha', x || ', la que esperaba ya tiene fecha');
      perform pg_temp.es(pg_temp.confirmada(n), 'nada', x || ', la que esperaba, sin quién lo confirmó');
    end loop;

    -- 4) La nota se cierra tarde. El pendiente es de antes de salir, pero después alguien repitió «Sí», inició el protocolo o pidió
    -- otro material: es de la siguiente y se queda. Si nadie hizo nada, o fue antes de salir, se cancela como siempre.
    foreach x in array array['repite', 'protocolo', 'pide', 'solo', 'antes'] loop
      n := 'tarde_' || x || u;
      v_i := v_i + 1;
      perform pg_temp.como(r);
      perform pg_temp.ingresar(n, '9200000' || (100 + v_i));
      perform pg_temp.agregar(n, 'Material de antes');
      if x = 'pide' then
        perform pg_temp.agregar(n, 'Otro de antes');
      end if;
      perform pg_temp.programar(n, 'cx_' || n, 'urgencia');
      if x = 'antes' then
        perform app.fn_contestar_material(pg_temp.k(n), true);
      end if;
      for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
      -- Salió hace dos horas; esto, hace una.
      if x = 'repite' then
        perform app.fn_contestar_material(pg_temp.k(n), true);
      elsif x = 'protocolo' then
        perform app.fn_iniciar_protocolo(pg_temp.k(n), '{ecg}');
      elsif x = 'pide' then
        perform pg_temp.como('f' || u);
        perform app.fn_pedir_material_simple(pg_temp.k(n), 'Placa para la siguiente', gen_random_uuid());
        perform pg_temp.como(r);
      end if;
      perform pg_temp.pasa_una_hora();
      perform pg_temp.cerrar('cx_' || n, '2 hours');
      set constraints all immediate;
      perform pg_temp.es(pg_temp.pendientes(n), case x when 'pide' then 'abierto resuelto' when 'solo' then 'cancelado' when 'antes' then 'cancelado' else 'abierto' end, x || ', al cerrar tarde');
      -- Anular el cierre y volver a cerrar deja lo mismo: uno abierto, o ninguno.
      perform pg_temp.como('f' || u);
      perform app.fn_anular_cierre(pg_temp.k('cx_' || n), 'Se capturó mal');
      set constraints all immediate;
      perform pg_temp.es(pg_temp.abiertos(n), '1', x || ', al anular');
      perform pg_temp.como(r);
      perform pg_temp.cerrar('cx_' || n, '2 hours');
      set constraints all immediate;
      perform pg_temp.es(pg_temp.abiertos(n), case when x in ('solo', 'antes') then '0' else '1' end, x || ', al cerrar otra vez');
    end loop;

    -- La vecina no ve ni toca nada, y el proveedor de aquí no recibe ninguno de los dos.
    perform pg_temp.como(case u when '1' then 'd8' else 'd6' end);
    perform pg_temp.es(pg_temp.pista_de(format('select app.pedido_material(null, %L)', pg_temp.k('urg' || u))), 'P0002:', 'no ve al ajeno');
    perform pg_temp.es((select count(*)::text from public.solicitudes_material where id = pg_temp.k('m_texto' || u)), '0', 'ni su fila');
    perform pg_temp.es(pg_temp.foto(case u when '1' then 'a2' else 'a1' end), v_vecina, 'la vecina, intacta');
    perform pg_temp.como(case u when '1' then 'd3' else 'd4' end);
    perform pg_temp.es(pg_temp.pista_de(format('select app.pedido_material(null, %L)', pg_temp.k('urg' || u))), '42501:', 'el proveedor no lee el pedido');
    perform pg_temp.es((select count(*)::text from public.solicitudes_material), '0', 'ni su fila');
    perform pg_temp.es((app.solicitudes_del_proveedor()::text ~ 'vuelve_por|sin_hora|desconfirmada')::text, 'false', 'ni en lo suyo');
  end loop;
end $$;
reset role;
do $$
declare
  t text := (select string_agg(texto, E'\n' order by texto) from fallas);
begin
  assert t is null, E'\n' || t;
end $$;
rollback;
