-- 1520 (pedido 151) · «Mi paciente está en piso» dice que ya está programada. Dos hospitales con horas distintas, y todo se repite.
-- 1. Sin lugar. 2. Apartada y por autorizar, sin decir el día. 3. Con lugar confirmado. 4. La valoración que siga abierta.
-- 5. Su día ya pasó. 6. La urgencia; la de otra estancia, no. En todos, «Mi fecha» dice lo mismo. 7. Qué no es una especialidad.
-- 8. Grave: solo que está delicado, en las dos pantallas, y el jefe ve todo. Quien falleció, antes que nada.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1520-' || n)::uuid $$;
create function pg_temp.canal(h text) returns bytea language sql immutable as $$ select sha256(convert_to('1520 ' || h, 'UTF8')) $$;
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
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1520 ' || h, zona);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'p1520-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, turnos_atencion)
  values (s, u, 40, '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":5}');
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefe' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefe' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefe' || h)), (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('p-base' || h), u, s, '81520001');
  insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave) values (gen_random_uuid(), u, s, pg_temp.canal(h), 1);
  insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
    select u, s, x from unnest(array['Cardiología', 'Medicina interna']) x
  on conflict do nothing;
  perform pg_temp.soy('jefe' || h);
  e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'María Gaviota Luna',
    p_via_ingreso => 'urgencias', p_nss => '1520000001', p_agregado => '1F1990OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '1 day', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true, p_lado => 'derecho', p_cama => '412', p_medico_tratante_id => pg_temp.k('p-base' || h)) ->> 'estancia_id')::uuid;
  perform app.fn_capturar_laboratorios(e, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
    where p.estancia_id = e and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid());
  insert into visto values (h, (app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1520000001',
    'XAAX900101MYNXXX0' || app.digito_verificador_curp('XAAX900101MYNXXX0'), '10.0.0.1') ->> 'persona')::uuid, e);
  update public.atencion_personas set telefono = '5550000015' where servicio_id = s;
end $$;
select pg_temp.sembrar('a', 'America/Mexico_City'), pg_temp.sembrar('b', 'America/Tijuana');
create function pg_temp.inicio(p_h text) returns jsonb language sql as $$ select app.atencion_inicio(pg_temp.canal(h), persona) from visto where h = p_h $$;

-- «estado | día | paso el | falta | de quién | listo»
create function pg_temp.dice(h text) returns text language plpgsql as $$
declare i jsonb := pg_temp.inicio(h); x jsonb := i -> 'piso'; c jsonb := i -> 'cirugia';
begin
  assert c ->> 'estado' = x ->> 'estado' and c -> 'faltan' = x -> 'faltan' and c -> 'hora' = x -> 'hora'
     and c ->> 'fecha' is not distinct from coalesce(x ->> 'fecha', x ->> 'paso_el'), 'las dos pantallas: ' || i::text;
  return concat_ws(' | ', x ->> 'estado', coalesce(x ->> 'fecha', '-'), coalesce(x ->> 'paso_el', '-'), x ->> 'faltan', x ->> 'valoraciones', x ->> 'listo');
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
  sin_dia constant text := 'en_programacion | - | - | [] | [] | false';
begin
  perform pg_temp.soy('jefe' || h);
  select y.* into x from public.estancias y join visto v on v.estancia = y.id where v.h = probar.h;
  assert pg_temp.dice(h) = 'espera | - | - | [] | [] | true', pg_temp.dice(h);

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

  assert not (pg_temp.inicio(h) -> 'cirugia' ->> 'urgencia')::boolean and pg_temp.quiere(h) = 'listo', 'mientras se confirma, puede pedirla';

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
  assert pg_temp.dice(h) = 'con_fecha | ' || d || ' | - | [] | [] | false', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'piso' ->> 'hora' = '08:00' and pg_temp.inicio(h) -> 'piso' ->> 'actualizado' = ahora, (pg_temp.inicio(h) -> 'piso')::text;

  -- 4. Falta una valoración, ya con fecha: se dice, aquí y en «Mi fecha». Nunca lo escrito.
  i := pg_temp.pedir(x.id, 'Neumología', 'Reservado');
  assert pg_temp.dice(h) = 'con_fecha | ' || d || ' | - | ["int"] | ["Neumología"] | false', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'cirugia' -> 'faltan' = '["int"]' and pg_temp.inicio(h)::text not like '%Reservado%';
  assert (select app.atencion_cirugia_de(p) -> 'faltan' from public.atencion_personas p join visto v on v.persona = p.id where v.h = probar.h) = '["int"]', 'y el jefe lee lo mismo';
  perform app.fn_resolver_pendiente(i, 'Ya está');
  assert pg_temp.dice(h) = 'con_fecha | ' || d || ' | - | [] | [] | false', pg_temp.dice(h);

  -- 8. Grave: solo que está delicado. Al quitárselo regresa todo.
  perform app.fn_marcar_grave(x.id, true, 'Motivo reservado');
  r := pg_temp.inicio(h);
  assert r -> 'piso' = '{"estado": null, "delicado": true}' and r -> 'cirugia' = 'null'
     and r::text not like '%reservado%' and r::text not like '%' || d || '%', r::text;
  assert (select app.atencion_cirugia_de(p) ->> 'estado' from public.atencion_personas p join visto v on v.persona = p.id where v.h = probar.h) = 'con_fecha', 'el jefe ve todo';
  assert pg_temp.quiere(h) = '22023', 'grave: no pide fecha';
  -- Sin dejar su teléfono, o con otro número, lo mismo que hoy.
  update public.atencion_personas set telefono = null where servicio_id = s;
  assert pg_temp.inicio(h) -> 'piso' = 'null', 'sin su teléfono no se le dice';
  update public.atencion_personas set telefono = '5550000015', nss = '1520000099' where servicio_id = s;
  assert pg_temp.inicio(h) -> 'piso' = 'null' and pg_temp.inicio(h)::text not like '%delicado%', 'con otro número, el mensaje general';
  update public.atencion_personas set nss = '1520000001' where servicio_id = s;
  perform app.fn_marcar_grave(x.id, false);
  assert pg_temp.dice(h) = 'con_fecha | ' || d || ' | - | [] | [] | false', pg_temp.dice(h);

  -- 5. Su día ya pasó y Quirófano no la ha cerrado ni movido.
  set local session_replication_role = replica;
  update public.programaciones_quirofano set fecha = d - 5, inicio = inicio - interval '5 days', fin = fin - interval '5 days' where id = g;
  assert pg_temp.dice(h) = 'pasada | - | ' || d - 5 || ' | [] | [] | false', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'cirugia' ->> 'fecha' = (d - 5)::text, 'el mismo día que «Mi fecha»';

  -- 6. La urgencia: sin lugar, y con lugar. También si Piso todavía lo tenía listo para programar.
  update public.cirugias set origen = 'urgencia', programacion_actual_id = null where id = c;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  assert (pg_temp.inicio(h) -> 'cirugia' ->> 'urgencia')::boolean and pg_temp.quiere(h) = '22023', 'una urgencia no pide fecha';
  update public.estancias set estado = 'listo_para_programar' where id = x.id;
  assert pg_temp.dice(h) = sin_dia, pg_temp.dice(h);
  update public.programaciones_quirofano set fecha = d, inicio = ini, fin = ini + interval '90 minutes' where id = g;
  update public.cirugias set programacion_actual_id = g where id = c;
  assert pg_temp.dice(h) = 'con_fecha | ' || d || ' | - | [] | [] | false', pg_temp.dice(h);
  -- Ya operado, o de otra estancia, no.
  update public.cirugias set estado = 'realizada' where id = c;
  assert pg_temp.dice(h) not like 'con_fecha%' and pg_temp.dice(h) not like 'en_programacion%', pg_temp.dice(h);
  update public.cirugias set estado = 'programada', estancia_id = null where id = c;
  assert pg_temp.dice(h) not like 'con_fecha%' and pg_temp.dice(h) not like 'en_programacion%', pg_temp.dice(h);
  update public.cirugias set estancia_id = x.id where id = c;
  set local session_replication_role = origin;
end $$;
select pg_temp.probar('a');
-- La del «b» todavía no se programa: lo del vecino no se le pega.
do $$ begin assert pg_temp.dice('b') = 'espera | - | - | [] | [] | true', pg_temp.dice('b'); end $$;
select pg_temp.probar('b');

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
     and not has_function_privilege('authenticated', 'app.atencion_motivos(public.estancias, jsonb, boolean)', 'execute'), 'son piezas internas';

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
