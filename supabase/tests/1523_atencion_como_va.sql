-- 1523 (pedido 151) · Lo que lee la familia de quien está internado, en las dos pantallas. Dos hospitales con horas distintas, y todo se repite.
-- 1. Sin lugar. 2. Apartada y por autorizar, sin decir el día. 3. Con lugar confirmado. 4. La valoración que siga abierta.
-- 5. Su día ya pasó. 6. La urgencia; la de otra estancia, no. En todos, «Mi fecha» dice lo mismo. 7. Qué no es una especialidad.
-- 8. Grave: solo que está delicado, en las dos pantallas, y el jefe ve todo. Quien falleció, antes que nada.
-- 9. Su estado: lo que lo detiene sin decir qué, en evolución, su alta, traslado, otro servicio y egreso. 10. Su médico o quien lo suple.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1523-' || n)::uuid $$;
create function pg_temp.canal(h text) returns bytea language sql immutable as $$ select sha256(convert_to('1523 ' || h, 'UTF8')) $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.pedir(e uuid, servicio text, nota text default null) returns uuid language sql as $$
  select (app.fn_crear_pendiente(e, 'interconsulta', coalesce(nota, servicio), jsonb_build_object('servicio', servicio, 'ambito', 'dentro'), gen_random_uuid())).id $$;

create temp table visto (h text primary key, persona uuid, estancia uuid);
create function pg_temp.sembrar(h text, zona text) returns void language plpgsql as $$
declare
  u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h); e uuid;
begin
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1523 ' || h, zona);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'p1523-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, turnos_atencion)
  values (s, u, 40, '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":5}');
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefe' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefe' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefe' || h)), (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('p-base' || h), u, s, '81523001');
  insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave) values (gen_random_uuid(), u, s, pg_temp.canal(h), 1);
  insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
    select u, s, x from unnest(array['Cardiología', 'Medicina interna']) x
  on conflict do nothing;
  perform pg_temp.soy('jefe' || h);
  e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'María Gaviota Luna',
    p_via_ingreso => 'urgencias', p_nss => '1523000001', p_agregado => '1F1990OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '1 day', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true, p_lado => 'derecho', p_cama => '412', p_medico_tratante_id => pg_temp.k('p-base' || h)) ->> 'estancia_id')::uuid;
  update public.estancias set medico_tratante_id = pg_temp.k('p-base' || h) where id = e;
  perform app.fn_capturar_laboratorios(e, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
    where p.estancia_id = e and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid());
  insert into visto values (h, (app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1523000001',
    'XAAX900101MYNXXX0' || app.digito_verificador_curp('XAAX900101MYNXXX0'), '10.0.0.1') ->> 'persona')::uuid, e);
  update public.atencion_personas set telefono = '5550000015' where servicio_id = s;
end $$;
select pg_temp.sembrar('a', 'America/Mexico_City'), pg_temp.sembrar('b', 'America/Tijuana');
create function pg_temp.inicio(p_h text) returns jsonb language sql as $$ select app.atencion_inicio(pg_temp.canal(h), persona) from visto where h = p_h $$;

-- «aviso | estado | día | falta | de quién | listo o incompleto». Si no se dice su cirugía, «Mi fecha» no la trae.
create function pg_temp.dice(h text) returns text language plpgsql as $$
declare i jsonb := pg_temp.inicio(h); x jsonb := i -> 'piso'; c jsonb := i -> 'cirugia';
begin
  assert c = 'null' or (x ->> 'estado' is not null and c -> 'faltan' = x -> 'faltan'), 'las dos pantallas: ' || i::text;
  assert i::text !~* 'reservad|sin protocolo', 'nunca lo escrito: ' || i::text;
  return concat_ws(' | ', coalesce(x ->> 'aviso', '-'), coalesce(x ->> 'estado', '-'), coalesce(x ->> 'fecha', '-'), x ->> 'faltan', x ->> 'valoraciones',
                   case when (x ->> 'listo')::boolean and (x ->> 'completo')::boolean then 'listo' when (x ->> 'listo')::boolean then 'listo sin completar' when (x ->> 'completo')::boolean then 'completo' when (x ->> 'incompleto')::boolean then 'incompleto' else '-' end);
end $$;
create function pg_temp.quiere(p_h text) returns text language plpgsql as $$
begin return (select app.atencion_quiere_fecha(pg_temp.canal(v.h), v.persona) ->> 'estado' from visto v where v.h = p_h);
exception when others then return sqlstate; end $$;
-- Todo lo de hasta ahora pasó hace un rato: lo que siga sí mueve la hora.
create function pg_temp.antes(p_e uuid) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.pendientes set proceso_desde = '2026-12-01 13:00+00', creado_en = '2026-12-01 13:00+00', nacio_en = '2026-12-01 13:00+00', cerrado_en = cerrado_en - cerrado_en + '2026-12-01 13:00+00'::timestamptz where estancia_id = p_e;
  update public.laboratorios set creado_en = '2026-12-01 13:00+00' where estancia_id = p_e;
  update public.valoraciones set creado_en = '2026-12-01 13:00+00' where estancia_id = p_e;
  update public.estancias set ingreso_en = '2026-12-01 13:00+00', requiere_material_en = null where id = p_e;
  update public.cirugia_preparacion set creado_en = '2026-12-01 13:00+00' where estancia_id = p_e;
  set local session_replication_role = origin;
end $$;

create function pg_temp.probar(h text) returns void language plpgsql as $$
declare
  x public.estancias; u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h);
  sh uuid; sala uuid; c uuid; g uuid; i uuid; r jsonb; d date := app.hoy_de_la_unidad(pg_temp.k('u' || h)) + 3; ini timestamptz;
  ahora text := to_char(now() at time zone app.zona_horaria_unidad(pg_temp.k('u' || h)), 'YYYY-MM-DD HH24:MI');
  viejo text := to_char(timestamptz '2026-12-01 13:00+00' at time zone app.zona_horaria_unidad(pg_temp.k('u' || h)), 'YYYY-MM-DD HH24:MI');
  zona text := app.zona_horaria_unidad(pg_temp.k('u' || h));
  sin_dia constant text := '- | en_programacion | - | [] | [] | completo';
begin
  perform pg_temp.soy('jefe' || h);
  select y.* into x from public.estancias y join visto v on v.estancia = y.id where v.h = probar.h;
  assert pg_temp.dice(h) = '- | espera | - | [] | [] | listo', pg_temp.dice(h);

  -- 1. Programada en Piso y todavía sin lugar en Quirófano.
  perform app.quirofano_sembrar(u, s);
  select y.id into sh from public.servicios_hospital y where y.unidad_id = u and y.servicio_argus_id = s;
  insert into public.salas (unidad_id, servicio_id, nombre) values (u, s, 'Sala 1') returning id into sala;
  ini := app.instante_en_unidad(u, d, 480);
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto, estado)
    values (u, s, x.paciente_id, x.id, 'piso', '79.35', 'Clavo', 'S72.0', 'Fractura ficticia', 'programada') returning id into c;
  perform app.fn_preparar_cirugia(c, d);
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  r := pg_temp.inicio(h);
  assert r::text not like '%' || d || '%', 'el día no sale: ' || r::text;
  delete from privado.atencion_piso_dicho where servicio_id = s;
  perform pg_temp.antes(x.id);
  assert pg_temp.inicio(h) -> 'piso' ->> 'actualizado' = viejo, 'desde que se programó: ' || (pg_temp.inicio(h) -> 'piso')::text;

  assert (pg_temp.inicio(h) -> 'cirugia' ->> 'pide')::boolean and pg_temp.quiere(h) = 'listo', 'mientras se confirma, puede pedirla';

  -- 2. Apartada en la mesa, y por autorizar: tampoco dice el día.
  perform set_config('app.mesa_escribe', '1', true);
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, inicio, fin, cirugia_id, estado, hora_fija, programada_por)
    values (u, s, sh, sala, d, 'matutino', 1, ini, ini + interval '90 minutes', c, 'propuesta', false, app.personal_actual()) returning id into g;
  update public.cirugias set programacion_actual_id = g where id = c;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  update public.programaciones_quirofano set estado = 'programada', autorizacion = 'por_autorizar' where id = g;
  assert pg_temp.dice(h) = sin_dia and pg_temp.inicio(h)::text not like '%' || d || '%', pg_temp.dice(h);

  -- 3. Confirmada: el día y la hora de su hospital. Se apartó hace días y se autoriza ahora: la hora es la de ahora.
  set local session_replication_role = replica;
  update public.programaciones_quirofano set programada_en = '2026-12-01 13:00+00', colocada_en = null where id = g;
  set local session_replication_role = origin;
  delete from privado.atencion_piso_dicho where servicio_id = s;
  perform pg_temp.antes(x.id);
  assert pg_temp.inicio(h) -> 'piso' ->> 'actualizado' = viejo, (pg_temp.inicio(h) -> 'piso')::text;
  update public.programaciones_quirofano set autorizacion = 'autorizada' where id = g;
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | [] | [] | -', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'piso' ->> 'hora' = '08:00' and pg_temp.inicio(h) -> 'piso' ->> 'actualizado' = ahora, (pg_temp.inicio(h) -> 'piso')::text;

  -- 4. Falta una valoración, ya con fecha: se dice, aquí y en «Mi fecha». Nunca lo escrito.
  i := pg_temp.pedir(x.id, 'Neumología', 'Reservado');
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | ["int"] | ["Neumología"] | -', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'cirugia' -> 'faltan' = '["int"]' and pg_temp.inicio(h)::text not like '%Reservado%';
  assert (select app.atencion_cirugia_de(p) -> 'faltan' from public.atencion_personas p join visto v on v.persona = p.id where v.h = probar.h) = '["int"]', 'y el jefe lee lo mismo';
  perform app.fn_resolver_pendiente(i, 'Ya está');
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | [] | [] | -', pg_temp.dice(h);

  -- 8. Grave: solo que está delicado. Al quitárselo regresa todo.
  perform app.fn_marcar_grave(x.id, true, 'Motivo reservado');
  r := pg_temp.inicio(h);
  assert r -> 'piso' ->> 'aviso' = 'delicado' and r -> 'piso' ->> 'medico' = 'Base ' || h and (r -> 'piso') - 'aviso' - 'medico' = '{"estado": null}' and r -> 'cirugia' = 'null'
     and r::text not like '%reservado%' and r::text not like '%' || d || '%', r::text;
  assert (select app.atencion_cirugia_de(p) ->> 'estado' from public.atencion_personas p join visto v on v.persona = p.id where v.h = probar.h) = 'con_fecha', 'el jefe ve todo';
  assert pg_temp.quiere(h) = '22023', 'grave: no pide fecha';
  -- Ni con su cirugía en espera, que es la que sí se pide.
  set local session_replication_role = replica;
  update public.cirugias set estado = 'en_cola', programacion_actual_id = null where id = c;
  assert (select app.atencion_cirugia_de(p) ->> 'estado' from public.atencion_personas p join visto v on v.persona = p.id where v.h = probar.h) = 'espera'
     and pg_temp.quiere(h) = '22023', 'grave y en espera';
  update public.cirugias set estado = 'programada', programacion_actual_id = g where id = c;
  set local session_replication_role = origin;
  -- Sin dejar su teléfono, o con otro número, lo mismo que hoy.
  update public.atencion_personas set telefono = null where servicio_id = s;
  assert pg_temp.inicio(h) -> 'piso' = 'null', 'sin su teléfono no se le dice';
  update public.atencion_personas set telefono = '5550000015', nss = '1523000099' where servicio_id = s;
  assert pg_temp.inicio(h) -> 'piso' = 'null' and pg_temp.inicio(h)::text not like '%delicado%', 'con otro número, el mensaje general';
  update public.atencion_personas set nss = '1523000001' where servicio_id = s;
  perform app.fn_marcar_grave(x.id, false);
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | [] | [] | -', pg_temp.dice(h);

  -- 5. Su día ya pasó y Quirófano no la ha cerrado ni movido.
  set local session_replication_role = replica;
  update public.programaciones_quirofano set fecha = d - 5, inicio = inicio - interval '5 days', fin = fin - interval '5 days' where id = g;
  assert pg_temp.dice(h) = '- | pasada | - | [] | [] | -', pg_temp.dice(h);

  -- Sin cerrar: la urgencia, hasta las 7 del día siguiente sigue igual; después, como la que ya pasó.
  update public.cirugias set origen = 'urgencia' where id = c;
  assert pg_temp.dice(h) = '- | pasada | - | [] | [] | -', pg_temp.dice(h);
  update public.cirugias set programacion_actual_id = null, solicitada_en = ((now() at time zone zona)::date - 2) at time zone zona where id = c;
  assert pg_temp.dice(h) = '- | pasada | - | [] | [] | -', pg_temp.dice(h);
  update public.cirugias set solicitada_en = case when (now() at time zone zona)::time < '07:00' then now() - interval '1 day' else now() end where id = c;

  -- 6. La urgencia: sin lugar, y con lugar. También si Piso todavía lo tenía listo para programar.
  update public.cirugias set origen = 'urgencia', programacion_actual_id = null where id = c;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  assert not (pg_temp.inicio(h) -> 'cirugia' ->> 'pide')::boolean and pg_temp.inicio(h)::text not like '%urgencia%' and pg_temp.quiere(h) = '22023', 'una urgencia no pide fecha';
  update public.estancias set estado = 'listo_para_programar' where id = x.id;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  update public.programaciones_quirofano set fecha = d, inicio = ini, fin = ini + interval '90 minutes' where id = g;
  update public.cirugias set programacion_actual_id = g where id = c;
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | [] | [] | -', pg_temp.dice(h);
  -- Suspendida y vuelta a programar, pedida hace días: apartada o por autorizar no ha pasado.
  update public.cirugias set solicitada_en = now() - interval '5 days' where id = c;
  update public.programaciones_quirofano set autorizacion = 'por_autorizar' where id = g;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  update public.programaciones_quirofano set autorizacion = 'autorizada' where id = g;
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | [] | [] | -', pg_temp.dice(h);
  -- La que nadie cerró no tapa a la que sí espera.
  update public.cirugias set programacion_actual_id = null where id = c;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto, estado, solicitada_en, folio)
    values (u, s, x.paciente_id, x.id, 'piso', '79.35', 'Clavo', 'S72.0', 'Fractura ficticia', 'programada', now() - interval '6 days', 900) returning id into i;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  update public.cirugias set estado = 'suspendida' where id = i;
  assert pg_temp.dice(h) like '- | suspendida | %', pg_temp.dice(h);
  update public.cirugias set estado = 'en_cola' where id = i;
  assert pg_temp.dice(h) like '- | espera | %', pg_temp.dice(h);
  delete from public.cirugias where id = i;
  update public.cirugias set solicitada_en = now(), programacion_actual_id = g where id = c;
  -- Ya operado, o de otra estancia, no.
  update public.cirugias set estado = 'realizada' where id = c;
  assert pg_temp.dice(h) not like '%con_fecha%' and pg_temp.dice(h) not like '%en_programacion%', pg_temp.dice(h);
  update public.cirugias set estado = 'programada', estancia_id = null where id = c;
  assert pg_temp.dice(h) not like '%con_fecha%' and pg_temp.dice(h) not like '%en_programacion%', pg_temp.dice(h);
  update public.cirugias set estancia_id = x.id where id = c;
  set local session_replication_role = origin;
end $$;

create function pg_temp.pone(q text) returns void language plpgsql as $$
begin set local session_replication_role = replica; execute q; set local session_replication_role = origin; end $$;
-- 9 y 10. Su estado, y a quién se acude.
create function pg_temp.su_estado(h text) returns void language plpgsql as $$
declare
  e uuid := (select v.estancia from visto v where v.h = su_estado.h); s uuid := pg_temp.k('s' || h); u uuid := pg_temp.k('u' || h);
  b uuid := pg_temp.k('p-base' || h); z uuid := pg_temp.k('p-otro' || h); c uuid := (select id from public.cirugias where servicio_id = pg_temp.k('s' || h));
  hoy date := app.hoy_del_servicio(s); d date := app.hoy_del_servicio(s) + 3; i uuid; r jsonb; dias int;
  est constant text := 'update public.estancias set estado = %1$L, estado_manual = true, estado_motivo = %2$L,
    prealta_hasta = case when %1$L = ''prealta'' then now() + interval ''1 day'' end where id = %3$L';
begin
  perform pg_temp.soy('jefe' || h);
  -- Lo detiene algo que no se nombra: incompleto, sin decir qué; nunca listo.
  perform pg_temp.pone(format('update public.cirugias set estado = ''cancelada'', programacion_actual_id = null where id = %L', c));
  perform pg_temp.pone(format(est, 'listo_para_programar', null, e));
  assert pg_temp.dice(h) = '- | espera | - | [] | [] | listo', pg_temp.dice(h);
  foreach r in array array['{"t": "transfundir"}', '{"t": "estudio_gabinete", "d": {"estudio": "tac"}}', '{"t": "rx_control"}']::jsonb[] loop
    i := (app.fn_crear_pendiente(e, (r ->> 't')::public.tipo_pendiente, 'Reservado', coalesce(r -> 'd', '{}'), gen_random_uuid())).id;
    assert pg_temp.dice(h) = '- | espera | - | [] | [] | incompleto', r || pg_temp.dice(h);
    assert pg_temp.inicio(h)::text !~ (r ->> 't'), 'sin decir qué';
    perform app.fn_cancelar_pendiente(i, 'Ya no');
  end loop;
  -- Los donadores sí se nombran; con fecha también, y lo que no se nombra ya no sale.
  i := (app.fn_crear_pendiente(e, 'donadores', null, '{"paquetes": 2, "donadores": 2}', gen_random_uuid())).id;
  assert pg_temp.dice(h) = '- | espera | - | ["don"] | [] | incompleto', pg_temp.dice(h);
  perform pg_temp.pone(format('update public.cirugias set estado = ''programada'', origen = ''piso'', programacion_actual_id = (select id from public.programaciones_quirofano where cirugia_id = %1$L) where id = %1$L', c));
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | ["don"] | [] | -', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'piso' -> 'ya' = '["lab", "rx", "val"]', (pg_temp.inicio(h) -> 'piso')::text;
  -- Sin su valoración: la fecha y ya; no se nota que le falta.
  perform pg_temp.pone(format('update public.valoraciones set anulado_en = now() where estancia_id = %L', e));
  assert pg_temp.dice(h) = '- | con_fecha | ' || d || ' | ["don"] | [] | -' and pg_temp.inicio(h) -> 'piso' -> 'ya' = '[]', (pg_temp.inicio(h) -> 'piso')::text;
  perform pg_temp.pone(format('update public.valoraciones set anulado_en = null where estancia_id = %L', e));

  -- En evolución: solo eso, con su fecha si la tiene, la interconsulta y los donadores.
  perform pg_temp.pone(format(est, 'en_evolucion', 'Antibiótico reservado', e));
  assert pg_temp.dice(h) = 'evolucion | con_fecha | ' || d || ' | ["don"] | [] | -' and pg_temp.inicio(h) -> 'piso' -> 'ya' = '[]', (pg_temp.inicio(h) -> 'piso')::text;
  delete from public.atencion_fechas_vistas where servicio_id = s;
  perform app.atencion_vio_fecha(pg_temp.canal(h), (select persona from visto v where v.h = su_estado.h));
  assert (select count(*) from public.atencion_fechas_vistas where servicio_id = s) = 1, 'sí la vio';
  -- Se decidió que no se opera: tampoco su fecha, ni cuenta que la vio.
  delete from public.atencion_fechas_vistas where servicio_id = s;
  -- Sin protocolo quirúrgico pero con su fecha: se dice y puede pedirla (así llega el de consulta externa que se interna).
  perform pg_temp.pone(format('update public.estancias set requiere_protocolo = false where id = %L', e));
  assert pg_temp.dice(h) = 'evolucion | con_fecha | ' || d || ' | ["don"] | [] | -', 'no llevar protocolo no es que no se opere: ' || pg_temp.dice(h);
  perform pg_temp.pone(format('update public.estancias set requiere_protocolo = true where id = %L', e));
  perform app.fn_crear_pendiente(e, 'rx_torax', null, '{}', gen_random_uuid());
  perform app.fn_se_va_sin_operarse(e, 'manejo_conservador');
  assert not (select requiere_protocolo from public.estancias where id = e) and pg_temp.dice(h) = 'evolucion | - | - | ["don"] | [] | -', pg_temp.dice(h);
  perform app.atencion_vio_fecha(pg_temp.canal(h), (select persona from visto v where v.h = su_estado.h));
  assert not exists (select from public.atencion_fechas_vistas where servicio_id = s) and pg_temp.quiere(h) = '22023', 'no vio lo que no se le enseñó';
  -- La que se pidió después de decidirlo sí.
  perform pg_temp.pone(format('update public.cirugias set creado_en = now() + interval ''1 minute'' where id = %L', c));
  assert pg_temp.dice(h) = 'evolucion | con_fecha | ' || d || ' | ["don"] | [] | -', pg_temp.dice(h);
  perform pg_temp.pone(format('update public.cirugias set creado_en = now() where id = %L', c));
  perform pg_temp.pone(format(est, 'programado', null, e));
  assert pg_temp.dice(h) = '- | - | - | ["don"] | [] | -', pg_temp.dice(h);
  -- Se deshace, y luego se decide que va sin protocolo: su fecha regresa.
  assert app.fn_deshacer_sin_operarse(e) ->> 'reabiertos' = '1';
  perform pg_temp.pone(format(est, 'en_evolucion', 'Reservado', e));
  perform pg_temp.pone(format('update public.pendientes set estado = ''cancelado'', cierre_decision = ''no_aplica'', cerrado_en = now() where estancia_id = %L and tipo = ''rx_torax'' and estado = ''abierto''', e));
  perform pg_temp.pone(format('update public.estancias set requiere_protocolo = false where id = %L', e));
  assert pg_temp.dice(h) = 'evolucion | con_fecha | ' || d || ' | ["don"] | [] | -', pg_temp.dice(h);
  perform pg_temp.pone(format('update public.estancias set requiere_protocolo = true where id = %L', e));
  perform pg_temp.pone(format(est, 'programado', null, e));
  -- Ya operado: su estado, sin decir que se operó.
  perform pg_temp.pone(format('update public.cirugias set estado = ''realizada'' where id = %L', c));
  assert pg_temp.dice(h) = '- | - | - | ["don"] | [] | -', pg_temp.dice(h);
  perform app.fn_cancelar_pendiente(i, 'Ya no');
  perform pg_temp.pone(format(est, 'en_evolucion', 'Reservado', e));
  i := pg_temp.pedir(e, 'Cardiología');
  assert pg_temp.dice(h) = 'evolucion | - | - | ["int"] | ["Cardiología"] | -', pg_temp.dice(h);
  perform app.fn_resolver_pendiente(i, 'Ya está');

  -- Su alta: la fecha de otra cirugía sí; que espera una, no.
  for r in select * from jsonb_array_elements('[{"e": "prealta", "a": "prealta"}, {"e": "listo_para_alta", "a": "alta"}, {"e": "alta_demorada", "m": "Papeleo reservado", "a": "tramite"}, {"e": "alta_demorada", "m": "Familiar no llega", "a": "alta"}, {"e": "alta_demorada", "m": "Sin ambulancia", "a": "ambulancia"}]') loop
    perform pg_temp.pone(format(est, r ->> 'e', r ->> 'm', e));
    assert pg_temp.dice(h) = (r ->> 'a') || ' | - | - | [] | [] | -', pg_temp.dice(h);
    perform pg_temp.pone(format('update public.cirugias set estado = ''programada'', programacion_actual_id = (select id from public.programaciones_quirofano where cirugia_id = %1$L) where id = %1$L', c));
    assert pg_temp.dice(h) = (r ->> 'a') || ' | con_fecha | ' || d || ' | [] | [] | -', pg_temp.dice(h);
    perform pg_temp.pone(format('update public.cirugias set estado = ''en_cola'', programacion_actual_id = null where id = %L', c));
    assert pg_temp.dice(h) = (r ->> 'a') || ' | - | - | [] | [] | -', pg_temp.dice(h);
    perform pg_temp.pone(format('update public.cirugias set estado = ''realizada'' where id = %L', c));
  end loop;
  -- La prealta que ya venció: ya se puede ir.
  perform pg_temp.pone(format(est, 'prealta', null, e));
  perform pg_temp.pone(format('update public.estancias set prealta_hasta = now() - interval ''3 days'' where id = %L', e));
  assert pg_temp.dice(h) = 'alta | - | - | [] | [] | -', pg_temp.dice(h);
  perform pg_temp.pone(format(est, 'en_evolucion', 'Reservado', e));
  -- Ya operado, su radiografía de control no deja incompleto ningún protocolo.
  perform app.fn_crear_pendiente(e, 'rx_control', null, '{}', gen_random_uuid());
  assert pg_temp.dice(h) = 'evolucion | - | - | [] | [] | -', pg_temp.dice(h);
  perform pg_temp.pone(format('update public.pendientes set estado = ''cancelado'', cierre_decision = ''no_aplica'', cerrado_en = now() where estancia_id = %L and tipo = ''rx_control''', e));

  -- Se va a otro hospital: solo que espera su traslado.
  perform pg_temp.pone(format('update public.cirugias set estado = ''programada'', programacion_actual_id = (select id from public.programaciones_quirofano where cirugia_id = %1$L) where id = %1$L', c));
  perform app.fn_envio_tercer_nivel(e, true);
  assert pg_temp.dice(h) = 'traslado | - | - | -' and pg_temp.inicio(h)::text not like '%' || d || '%', pg_temp.dice(h);
  perform app.fn_envio_tercer_nivel(e, false);
  -- Lo mismo si solo lo dice la razón de su estado; y en espera de fecha, tampoco la pide.
  foreach r in array array['"Espera de traslado a otra unidad"', '"Traslado a otra unidad"', '"Espera de envío a tercer nivel"']::jsonb[] loop
    perform pg_temp.pone(format(est, 'en_evolucion', r #>> '{}', e));
    assert pg_temp.dice(h) = 'traslado | - | - | -' and pg_temp.inicio(h)::text not like '%' || d || '%', r || pg_temp.dice(h);
  end loop;
  perform pg_temp.pone(format('update public.cirugias set estado = ''en_cola'', programacion_actual_id = null where id = %L', c));
  assert pg_temp.dice(h) = 'traslado | - | - | -' and pg_temp.quiere(h) = '22023', 'no se le enseña ninguna: ' || pg_temp.quiere(h);
  perform pg_temp.pone(format(est, 'en_evolucion', 'Reservado', e));

  -- En manejo conjunto siguen sus pendientes de aquí.
  perform pg_temp.pone(format('update public.cirugias set estado = ''cancelada'', programacion_actual_id = null where id = %L', c));
  perform app.fn_crear_pendiente(e, 'rx_torax', 'Reservado', '{}', gen_random_uuid());
  perform app.fn_manejo_conjunto(e, 'Medicina interna', 'Reservado', p_clave => gen_random_uuid());
  assert pg_temp.dice(h) = '- | espera | - | ["rx"] | [] | incompleto', pg_temp.dice(h);
  -- Pasó a otro servicio: solo eso, ni su médico de aquí.
  perform app.fn_pasa_a_otro_servicio(e, 'Medicina interna', 'Reservado', true);
  assert pg_temp.inicio(h) -> 'piso' = '{"estado": null, "aviso": "otro_servicio"}' and pg_temp.inicio(h) -> 'cirugia' = 'null', (pg_temp.inicio(h) -> 'piso')::text;
  assert not exists (select from privado.atencion_piso_dicho where servicio_id = s), 'ni se conserva lo que se le decía';
  perform pg_temp.pone(format('update public.cirugias set estado = ''en_cola'' where id = %L', c));
  assert pg_temp.quiere(h) = '22023', 'con otro servicio no pide fecha aquí';
  perform pg_temp.pone(format('update public.cirugias set estado = ''cancelada'' where id = %L', c));
  perform app.fn_concluir_manejo_conjunto(e);

  -- 10. Su médico; ausente, quien lo suple si hoy sí está. De baja, nadie.
  assert pg_temp.inicio(h) -> 'piso' ->> 'medico' = 'Base ' || h;
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values (z, u, s, 'medico_base', 'Suplente ' || h);
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id) values (u, s, b, 'vacaciones', hoy, hoy, z);
  assert pg_temp.inicio(h) -> 'piso' ->> 'medico' = 'Suplente ' || h, (pg_temp.inicio(h) -> 'piso')::text;
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta) values (u, s, z, 'permiso', hoy, hoy);
  assert pg_temp.inicio(h) -> 'piso' ->> 'medico' = 'Base ' || h, 'el suplente tampoco está';
  perform pg_temp.pone(format('update public.personal set activo = false where id = %L', b));
  assert pg_temp.inicio(h) -> 'piso' -> 'medico' = 'null', 'de baja no se nombra';
  perform pg_temp.pone(format('update public.personal set activo = true where id = %L', b));

  -- Egresó: que ya no está y el día, hasta 30 días después. A otro servicio, eso. Trasladado o grave, lo mismo, y ninguna cirugía.
  perform pg_temp.pone(format('update public.cirugias set estado = ''programada'', programacion_actual_id = (select id from public.programaciones_quirofano where cirugia_id = %1$L) where id = %1$L', c));
  perform pg_temp.pone(format('update public.estancias set ingreso_en = now() - interval ''40 days'', egreso_en = now() - interval ''30 days'', egreso_tipo = ''alta_voluntaria'' where id = %L', e));
  assert pg_temp.inicio(h) -> 'piso' = jsonb_build_object('estado', null, 'aviso', 'egreso', 'egreso', hoy - 30, 'solo', false), (pg_temp.inicio(h) -> 'piso')::text;
  perform pg_temp.pone(format('update public.estancias set egreso_en = now() - interval ''31 days'' where id = %L', e));
  assert pg_temp.inicio(h) -> 'piso' = 'null' and (pg_temp.inicio(h) -> 'conocido')::boolean, 'se encontró, y ya no hay nada que decir';
  perform pg_temp.pone(format('update public.estancias set egreso_en = now(), egreso_tipo = ''traslado'' where id = %L', e));
  assert pg_temp.inicio(h) -> 'piso' = jsonb_build_object('estado', null, 'aviso', 'egreso', 'egreso', hoy, 'solo', true)
     and pg_temp.inicio(h) -> 'cirugia' = 'null', (pg_temp.inicio(h) -> 'piso')::text;
  -- Pasados los 30 días tampoco regresa la que tenía; la que le pidieron después, sí.
  perform pg_temp.pone(format('update public.cirugias set estancia_id = null, origen = ''externa'', solicitada_en = now() - interval ''50 days'' where id = %L', c));
  perform pg_temp.pone(format('update public.programaciones_quirofano set programada_en = now() - interval ''45 days'' where cirugia_id = %L', c));
  foreach r in array array['{"t": "traslado", "g": false}', '{"t": "cambio_servicio", "g": false}', '{"t": "alta", "g": true}']::jsonb[] loop
    perform pg_temp.pone(format('update public.estancias set egreso_en = now() - interval ''31 days'', egreso_tipo = %L, grave = %L, grave_motivo = %L where id = %L', r ->> 't', r ->> 'g', case when r ->> 'g' = 'true' then 'Reservado' end, e));
    assert pg_temp.inicio(h) -> 'piso' = 'null' and pg_temp.inicio(h) -> 'cirugia' = 'null' and (pg_temp.inicio(h) -> 'conocido')::boolean, (pg_temp.inicio(h) -> 'cirugia')::text;
  end loop;
  -- Pedida antes, y con fecha puesta después de irse: sí, los 30 días y luego.
  perform pg_temp.pone(format('update public.programaciones_quirofano set programada_en = now() where cirugia_id = %L', c));
  foreach r in array array['{"t": "traslado"}', '{"t": "cambio_servicio"}']::jsonb[] loop
    foreach dias in array array[31, 2] loop
      perform pg_temp.pone(format('update public.estancias set egreso_en = now() - make_interval(days => %s), egreso_tipo = %L, grave = false, grave_motivo = null where id = %L', dias, r ->> 't', e));
      assert pg_temp.inicio(h) -> 'cirugia' ->> 'estado' = 'con_fecha' and pg_temp.inicio(h) -> 'cirugia' ->> 'fecha' = d::text, r || (pg_temp.inicio(h) -> 'piso')::text;
    end loop;
  end loop;
  perform pg_temp.pone(format('update public.estancias set egreso_en = now() - interval ''31 days'', egreso_tipo = ''traslado'' where id = %L', e));
  perform pg_temp.pone(format('update public.cirugias set solicitada_en = now() where id = %L', c));
  assert pg_temp.inicio(h) -> 'cirugia' ->> 'estado' = 'con_fecha', (pg_temp.inicio(h) -> 'cirugia')::text;
  perform pg_temp.pone(format('update public.cirugias set estancia_id = %L, origen = ''piso'' where id = %L', e, c));
  perform pg_temp.pone(format('update public.estancias set egreso_en = now(), egreso_tipo = ''cambio_servicio'', grave = false, grave_motivo = null where id = %L', e));
  assert pg_temp.inicio(h) -> 'piso' ->> 'aviso' = 'otro_servicio' and pg_temp.inicio(h) -> 'cirugia' = 'null', (pg_temp.inicio(h) -> 'piso')::text;
  perform pg_temp.pone(format('update public.estancias set grave = true, grave_motivo = ''Reservado'', egreso_tipo = ''alta'' where id = %L', e));
  assert pg_temp.inicio(h) -> 'piso' = jsonb_build_object('estado', null, 'aviso', 'egreso', 'egreso', hoy, 'solo', true) and pg_temp.inicio(h) -> 'cirugia' = 'null', (pg_temp.inicio(h) -> 'piso')::text;
  perform pg_temp.pone(format('update public.estancias set grave = false, grave_motivo = null, egreso_en = null, egreso_tipo = null where id = %L', e));
  perform pg_temp.pone(format(est, 'programado', null, e));
end $$;

select pg_temp.probar('a');
-- La del «b» todavía no se programa: lo del vecino no se le pega.
do $$ begin assert pg_temp.dice('b') = '- | espera | - | [] | [] | listo', pg_temp.dice('b'); end $$;
select pg_temp.su_estado('a');
select pg_temp.probar('b'), pg_temp.su_estado('b');

-- Sin internarse: la urgencia, sin decir que lo es. Quien ya no tiene nada pendiente se encontró; el que falleció, o solo está en otro servicio, no se dice.
do $$
declare
  x jsonb;
  k uuid := (select p.paciente_id from public.estancias p where p.id = (select estancia from visto where h = 'a'));
begin
  set local session_replication_role = replica;
  update public.estancias set ingreso_en = now() - interval '40 days', egreso_en = now() - interval '31 days', egreso_tipo = 'alta' where paciente_id = k;
  update public.cirugias set estado = 'cancelada', programacion_actual_id = null where paciente_id = k;
  assert pg_temp.inicio('a') -> 'piso' = 'null' and pg_temp.inicio('a') -> 'cirugia' = 'null' and (pg_temp.inicio('a') -> 'conocido')::boolean;
  update public.cirugias set estado = 'programada', origen = 'urgencia', estancia_id = null, solicitada_en = now() where id = (select id from public.cirugias where paciente_id = k limit 1);
  x := pg_temp.inicio('a') -> 'cirugia';
  assert x ->> 'estado' = 'en_programacion' and not (x ->> 'pide')::boolean, x::text;
  update public.cirugias set solicitada_en = now() - interval '3 days' where paciente_id = k;
  assert pg_temp.inicio('a') -> 'cirugia' ->> 'estado' = 'pasada' and pg_temp.inicio('a') -> 'cirugia' -> 'fecha' = 'null';
  update public.estancias set egreso_tipo = 'defuncion' where paciente_id = k;
  assert not (pg_temp.inicio('a') -> 'conocido')::boolean, 'el mensaje general';
  update public.cirugias set servicio_id = pg_temp.k('sb'), folio = folio + 100 where paciente_id = k;
  update public.estancias set egreso_tipo = 'alta', servicio_id = pg_temp.k('sb') where paciente_id = k;
  assert not (pg_temp.inicio('a') -> 'conocido')::boolean, 'aquí no tiene nada';
  raise exception 'deshace' using errcode = 'GT999';
exception when sqlstate 'GT999' then null;
end $$;

-- La defunción registrada por error: no cuenta si el mismo expediente ingresó después y sigue internado. En cada hospital, sin tocar al otro.
create function pg_temp.mete(t regclass, x jsonb) returns void language plpgsql as $$
begin
  execute (select format('insert into %s (%s) select %2$s from jsonb_populate_record(null::%1$s, $1)', t, string_agg(quote_ident(attname), ', '))
             from pg_attribute where attrelid = t and attnum > 0 and not attisdropped and attgenerated = '') using x;
end $$;
create function pg_temp.por_error(h text, vecina text) returns void language plpgsql as $$
declare
  e public.estancias; k public.pacientes; otra uuid := gen_random_uuid(); antes jsonb := pg_temp.inicio(vecina);
begin
  select y.* into e from public.estancias y join visto v on v.estancia = y.id where v.h = por_error.h;
  select y.* into k from public.pacientes y where y.id = e.paciente_id;
  set local session_replication_role = replica;
  assert pg_temp.inicio(h) -> 'general' is null;
  update public.estancias set ingreso_en = now() - interval '9 days', egreso_en = now() - interval '5 days', egreso_tipo = 'defuncion' where id = e.id;
  assert pg_temp.inicio(h) -> 'general' = 'true' and pg_temp.inicio(h) -> 'piso' = 'null', 'sin estancia abierta';
  -- Volvió a ingresar: se le dice cómo va.
  e.id := otra; e.ingreso_en := now() - interval '1 day'; e.egreso_en := null; e.egreso_tipo := null; e.clave_idempotencia := gen_random_uuid();
  perform pg_temp.mete('public.estancias', to_jsonb(e));
  assert pg_temp.inicio(h) -> 'general' is null and pg_temp.inicio(h) -> 'piso' <> 'null', (pg_temp.inicio(h))::text;
  -- Abierta pero de antes, ya cerrada o anulada: no.
  update public.estancias set ingreso_en = now() - interval '6 days' where id = otra;
  assert pg_temp.inicio(h) -> 'general' = 'true', 'no es posterior';
  update public.estancias set ingreso_en = now() - interval '1 day', egreso_en = now(), egreso_tipo = 'alta' where id = otra;
  assert pg_temp.inicio(h) -> 'general' = 'true', 'ya no está abierta';
  update public.estancias set egreso_en = null, egreso_tipo = null where id = otra;
  assert pg_temp.inicio(h) -> 'general' is null;
  -- Quien falleció en quirófano, igual: solo cuenta la que es de después.
  update public.cirugias set estado = 'realizada', destino_tras_cirugia = 'defuncion', defuncion_en = now() where paciente_id = k.id;
  assert pg_temp.inicio(h) -> 'general' = 'true', 'falleció en esta';
  update public.cirugias set estado = 'programada', destino_tras_cirugia = null, defuncion_en = null where paciente_id = k.id;
  -- Otro expediente fallecido que también coincide: sigue callando.
  k.id := gen_random_uuid(); k.agregado := '2F1990OR';
  perform pg_temp.mete('public.pacientes', to_jsonb(k));
  e.id := gen_random_uuid(); e.paciente_id := k.id; e.ingreso_en := now() - interval '9 days'; e.egreso_en := now() - interval '5 days'; e.egreso_tipo := 'defuncion'; e.clave_idempotencia := gen_random_uuid();
  perform pg_temp.mete('public.estancias', to_jsonb(e));
  assert pg_temp.inicio(h) -> 'general' = 'true' and pg_temp.inicio(h) -> 'piso' = 'null', 'es otro expediente';
  assert pg_temp.inicio(vecina) = antes, 'la vecina, igual';
  raise exception 'deshace' using errcode = 'GT999';
exception when sqlstate 'GT999' then null;
end $$;
select pg_temp.por_error('a', 'b'), pg_temp.por_error('b', 'a');

do $$
declare r record;
begin
  -- Falleció, y Piso lo había marcado grave: no aparece, con la cirugía todavía en la programación.
  set local session_replication_role = replica;
  update public.estancias set grave = true, grave_motivo = 'Reservado' where id = (select estancia from visto where h = 'a');
  update public.estancias set egreso_en = now(), egreso_tipo = 'defuncion' where id = (select estancia from visto where h = 'a');
  set local session_replication_role = origin;
  assert pg_temp.inicio('a') -> 'piso' = 'null' and pg_temp.inicio('a')::text not like '%delicado%' and pg_temp.inicio('b') -> 'piso' ->> 'estado' = 'con_fecha', 'cada quien lo suyo';
  -- La vecina no la abre por su dirección.
  assert app.atencion_inicio(pg_temp.canal('b'), (select persona from visto where h = 'a')) is null;
  assert not has_function_privilege('authenticated', 'app.atencion_cirugia_de(public.atencion_personas, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.atencion_motivos(public.estancias, jsonb, boolean)', 'execute')
     and not has_function_privilege('authenticated', 'app.atencion_tratante(public.estancias)', 'execute'), 'son piezas internas';

  -- 7. Un antecedente, o cómo está, no es a quién se le pide.
  for r in select * from (values
    ('Interconsulta por cirugía cardiaca hace 2 años', null), ('Interconsulta por cirugía cardiaca previa', null), ('Interconsulta por cirugía bariátrica en 2019', null),
    ('Interconsulta por cirugía plástica anterior', null), ('Interconsulta por radioterapia reciente', null), ('Radioterapia en curso', null),
    ('Interconsulta por nutrición deficiente', null), ('Interconsulta por UCI prolongada', null),
    ('Cirugía cardiaca', 'Cirugía cardiovascular'), ('Nutrición', 'Nutrición'), ('Neumología cama 2019', 'Neumología'), ('Medicina interna, urgente', 'Medicina interna')) v (escrito, dice) loop
    assert app.especialidad_de(pg_temp.k('sa'), r.escrito) is not distinct from r.dice, format('%s: %s', r.escrito, app.especialidad_de(pg_temp.k('sa'), r.escrito));
  end loop;
end $$;

rollback;
