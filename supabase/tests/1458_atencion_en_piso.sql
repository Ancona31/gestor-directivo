-- 1458 · «Mi paciente está en piso»: quién lo ve, qué dice y qué no, y su turno con el jefe.
-- Con dos hospitales (a y b) y otro servicio del «a» (e), con la misma paciente en los tres: internada solo en el «a» y en el «b».
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  return 'bien';
end $$;
create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create function pg_temp.curp(x text) returns text language sql as $$ select x || app.digito_verificador_curp(x) $$;
create temp table visto (que text primary key, id uuid);
grant all on visto to public;
create function pg_temp.piso(que text) returns jsonb language sql as $$
  select app.atencion_inicio(pg_temp.canal(left(v.que, 1)), v.id) -> 'piso' from visto v where v.que = piso.que $$;
-- Lo que se anota en Piso.
create function pg_temp.hecho(p_estancia uuid, p_tipo text) returns uuid language sql as $$
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, estado, cierre_decision, cerrado_en)
  select unidad_id, servicio_id, id, p_tipo::public.tipo_pendiente, 'manual', 'resuelto', 'hecho', now() from public.estancias where id = p_estancia returning id $$;
create function pg_temp.valorado(p_estancia uuid, p_tipo text, p_resultado text) returns uuid language sql as $$
  insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, nota)
  select unidad_id, servicio_id, id, p_tipo::public.tipo_valoracion, p_resultado::public.resultado_valoracion, current_date, case when p_resultado = 'no_apto' then 'Reservado' end from public.estancias where id = p_estancia returning id $$;
create function pg_temp.laboratorio(p_estancia uuid, p_hb numeric) returns uuid language sql as $$
  insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en, contexto, hb, tp_seg, plaquetas, glucosa, tsh)
  select unidad_id, servicio_id, id, now(), (enum_range(null::public.contexto_laboratorio))[1], p_hb, 12, 250000, 90, 2 from public.estancias where id = p_estancia returning id $$;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.turnos;
delete from privado.atencion_enlaces;
update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA', nss = '1234567890', agregado = '1F1990OR', curp = null, fecha_nacimiento = '1990-01-01'
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1], actualizado_en = '2026-01-01 00:00+00';
update public.estancias set paciente_id = id, egreso_en = null, egreso_tipo = null, invalidada_en = null, ingreso_en = now() - interval '2 days', requiere_material = false, requiere_material_en = now(), requiere_protocolo = true, estudios_imagen = '{}',
       estado = case when id = pg_temp.id_de('a') then 'recien_ingresado' else 'en_evolucion' end::public.estado_estancia
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.cirugias set estado = 'realizada', programacion_actual_id = null, origen = 'externa', estancia_id = null, paciente_id = pg_temp.id_de('a') where id <> pg_temp.id_de('b');
update public.cirugias set estado = 'realizada', programacion_actual_id = null, origen = 'piso', estancia_id = id where id = pg_temp.id_de('b');
delete from public.laboratorios;
delete from public.pendientes;
delete from public.solicitudes_material;
delete from public.cirugia_suspensiones;
update public.programaciones_quirofano set liberada_en = null;
delete from public.valoraciones;
delete from public.cambios_de_servicio;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":1}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into visto
select que, (app.atencion_entrar(pg_temp.canal(left(que, 1)), nombre, '1234567890', pg_temp.curp(x), '10.0.0.1') ->> 'persona')::uuid
  from (values ('a', 'María Gaviota Luna', 'XAAX900101MYNXXX0'), ('b', 'María Gaviota Luna', 'XAAX900101MYNXXX0'), ('e', 'María Gaviota Luna', 'XAAX900101MYNXXX0'),
               ('a otro', 'Mario Gaviota Luna', 'XAAX900101MYNXXX0')) v(que, nombre, x);

create temp table excepcion as select to_jsonb(z) as dato from public.protocolo_excepciones z where z.estancia_id = pg_temp.id_de('a') limit 1;
-- Como si nadie hubiera entrado antes, o con una hora ya enseñada.
create function pg_temp.no_se_guarda() returns trigger language plpgsql as $$ begin raise exception 'ocupado' using errcode = '55P03'; end $$;
create trigger no_se_guarda before insert or update on privado.atencion_piso_dicho for each row execute function pg_temp.no_se_guarda();
alter table privado.atencion_piso_dicho disable trigger no_se_guarda;
create function pg_temp.sin_ver() returns void language sql as $$ delete from privado.atencion_piso_dicho $$;

do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'a');
  a uuid := pg_temp.id_de('a');
  r jsonb;
  v uuid;
  l uuid;
  h text;
  ahora text;
  -- 13:00, en la hora del hospital.
  u text := to_char(timestamptz '2026-12-01 13:00+00' at time zone app.zona_horaria_servicio(pg_temp.id_de('a')), 'YYYY-MM-DD HH24:MI');
begin
  assert pg_temp.piso('a') = 'null', 'primero, el teléfono';
  assert pg_temp.error_de(format('select app.atencion_turno_piso(%L, %L)', k, m)) = '22023', 'tampoco turno';
  update public.atencion_personas set telefono = '5550000014';
  -- Fuera de la unidad, en espera de cama o en cama de otro servicio: lo mismo que en su cama (1523).
  assert pg_temp.piso('a') ->> 'estado' = 'espera', 'fuera de la unidad: ' || pg_temp.piso('a')::text;
  set local session_replication_role = replica;
  delete from public.salidas_de_unidad;
  delete from public.esperas_de_cama;
  insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde, origen) select unidad_id, servicio_id, id, now(), 'ingreso' from public.estancias where id = a;
  assert pg_temp.piso('a') ->> 'estado' = 'espera', 'en espera de cama';
  delete from public.esperas_de_cama;
  update public.estancias set cama_ajena = true where id = a;
  assert pg_temp.piso('a') ->> 'estado' = 'espera', 'en cama de otro servicio';
  update public.estancias set cama_ajena = false where id = a;
  r := pg_temp.piso('a');
  assert (select array_agg(x order by x) from jsonb_object_keys(r) x) = '{actualizado,aviso,completo,estado,faltan,fecha,hora,incompleto,listo,medico,valoraciones,ya}', r::text;
  assert r ->> 'estado' = 'espera' and r -> 'fecha' = 'null' and r -> 'faltan' = '[]' and r -> 'ya' = '[]' and r -> 'completo' = 'false', 'con excepción del jefe no le falta, pero tampoco está: ' || r::text;
  -- Con la excepción y algo a medias: lo que el jefe dejó pasar no es «ya está».
  perform pg_temp.hecho(a, 'rx_lesion');
  perform pg_temp.valorado(a, 'vpa', 'apto');
  assert pg_temp.piso('a') -> 'ya' = '[]' and pg_temp.piso('a') -> 'faltan' = '[]', pg_temp.piso('a')::text;
  delete from public.valoraciones;
  delete from public.pendientes;
  delete from public.protocolo_excepciones;
  r := pg_temp.piso('a');
  assert r -> 'faltan' = '["lab", "val"]', r::text;
  assert r -> 'ya' = '[]', 'lo que nadie anotó no se da por hecho: ni la radiografía ni el material';
  assert pg_temp.piso('e') = 'null', 'en el otro servicio no está internada';
  assert pg_temp.piso('a otro') = 'null';
  -- La del otro hospital no espera cirugía: solo su estado.
  assert pg_temp.piso('b') ->> 'aviso' = 'evolucion' and pg_temp.piso('b') -> 'estado' = 'null' and app.atencion_inicio(pg_temp.canal('b'), (select id from visto where que = 'b')) -> 'cirugia' = 'null', pg_temp.piso('b')::text;

  -- Radiografías: las dos; lo que se deshizo, o se cerró con «No aplica», no está.
  update public.estancias set estudios_imagen = '{radiografia}' where id = a;
  perform pg_temp.hecho(a, 'rx_lesion');
  assert pg_temp.piso('a') -> 'ya' = '[]', 'falta la de tórax';
  v := pg_temp.hecho(a, 'rx_torax');
  assert pg_temp.piso('a') -> 'ya' = '["rx"]', pg_temp.piso('a')::text;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, estado, cierre_decision, cerrado_en, anterior_id, datos)
  select unidad_id, servicio_id, estancia_id, tipo, 'cadena', 'abierto', null, null, id, jsonb_build_object('deshace', id) from public.pendientes where id = v;
  assert pg_temp.piso('a') -> 'ya' = '[]' and pg_temp.piso('a') -> 'faltan' ? 'rx', pg_temp.piso('a')::text;
  update public.pendientes set estado = 'cancelado', cierre_decision = 'no_aplica', cerrado_en = now() where anterior_id = v;
  assert pg_temp.piso('a') -> 'ya' = '[]' and not pg_temp.piso('a') -> 'faltan' ? 'rx', 'una hecha y otra que no aplica: ni está ni falta: ' || pg_temp.piso('a')::text;
  -- Ni con la excepción del jefe encima.
  insert into public.protocolo_excepciones select (jsonb_populate_record(null::public.protocolo_excepciones, (select dato from excepcion))).*;
  assert pg_temp.piso('a') -> 'ya' = '[]' and pg_temp.piso('a') -> 'faltan' = '[]', '«No aplica» y excepción no son «ya está»: ' || pg_temp.piso('a')::text;
  delete from public.protocolo_excepciones;
  update public.pendientes set estado = 'cancelado', cierre_decision = 'no_aplica' where tipo in ('rx_lesion', 'rx_torax') and estancia_id = a;
  assert pg_temp.piso('a') -> 'ya' = '[]' and not pg_temp.piso('a') -> 'faltan' ? 'rx', 'si ninguna aplica, ni está ni falta';

  -- Valoración: con todo lo que Piso pide. Un «no apto» lo dice el médico.
  perform pg_temp.hecho(a, 'ecg');
  perform pg_temp.valorado(a, 'vpa', 'apto');
  assert pg_temp.piso('a') -> 'ya' = '[]', 'también le toca la preoperatoria';
  perform pg_temp.valorado(a, 'vpo', 'apto');
  assert pg_temp.piso('a') -> 'ya' = '["val"]', pg_temp.piso('a')::text;
  delete from public.valoraciones where tipo = 'vpo';
  perform pg_temp.valorado(a, 'vpo', 'no_apto');
  r := pg_temp.piso('a');
  assert not r -> 'ya' ? 'val' and r::text not like '%apto%' and r::text not like '%Reservado%', r::text;

  -- A quien no le tocaba la preoperatoria pero se la hicieron, tampoco.
  update public.estancias set edad_al_ingreso = 30, comorbilidades = '{}' where id = a;
  assert not pg_temp.piso('a') -> 'ya' ? 'val', pg_temp.piso('a')::text;
  delete from public.valoraciones where tipo = 'vpo';
  assert pg_temp.piso('a') -> 'ya' ? 'val', pg_temp.piso('a')::text;

  -- Laboratorio: completo, ya está. Con un valor que detiene no sale en ninguna lista, aunque haya otro pedido.
  l := pg_temp.laboratorio(a, 14);
  assert pg_temp.piso('a') -> 'ya' ? 'lab' and not pg_temp.piso('a') -> 'faltan' ? 'lab', pg_temp.piso('a')::text;
  update public.laboratorios set hb = 7 where id = l;
  assert not pg_temp.piso('a') -> 'ya' ? 'lab' and not pg_temp.piso('a') -> 'faltan' ? 'lab', pg_temp.piso('a')::text;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen) select unidad_id, servicio_id, id, 'labs_prequirurgicos', 'manual' from public.estancias where id = a;
  r := pg_temp.piso('a');
  assert not r -> 'ya' ? 'lab' and not r -> 'faltan' ? 'lab', r::text;
  assert app.atencion_inicio(k, m) -> 'cirugia' -> 'faltan' = r -> 'faltan', '«Mi fecha» dice lo mismo';
  update public.laboratorios set hb = 14 where id = l;
  assert not pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') -> 'faltan' ? 'lab', 'con unos por tomar no está: ' || pg_temp.piso('a')::text;

  -- En cama de otro servicio, «Mi fecha» también dice qué falta (1523).
  update public.estancias set cama_ajena = true where id = a;
  assert app.atencion_inicio(k, m) -> 'cirugia' -> 'faltan' ? 'lab' and app.atencion_inicio(k, m) -> 'cirugia' ->> 'estado' = 'espera', (app.atencion_inicio(k, m) -> 'cirugia')::text;
  update public.estancias set cama_ajena = false where id = a;

  -- Material: el confirmado de la cirugía que ya se hizo no es el de la siguiente.
  update public.estancias set requiere_material = true, requiere_material_en = now() where id = a;
  r := pg_temp.piso('a');
  assert r -> 'faltan' ? 'mat' and app.atencion_inicio(k, m) -> 'cirugia' -> 'faltan' = r -> 'faltan', r::text;
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, estancia_id, nombre, estado, confirmada_en, confirmada_via)
  select unidad_id, servicio_id, (enum_range(null::public.origen_material))[1], id, 'Ficticio', 'confirmado', now(), 'jefe' from public.estancias where id = a;
  assert pg_temp.piso('a') -> 'ya' ? 'mat' and not pg_temp.piso('a') -> 'faltan' ? 'mat', pg_temp.piso('a')::text;
  update public.cirugias set estancia_id = a, origen = 'piso', estado = 'realizada', cerrada_en = now() - interval '1 hour', salida_quirofano = now() - interval '1 hour' where id = a;
  update public.solicitudes_material set cirugia_id = a, estancia_id = a, creado_en = now() - interval '1 day' where estancia_id = a;
  update public.estancias set requiere_material_en = now() where id = a;
  assert pg_temp.piso('a') ->> 'estado' = 'espera' and not pg_temp.piso('a') -> 'ya' ? 'mat', 'era de la primera: ' || pg_temp.piso('a')::text;

  -- Internado con una solicitud de consulta externa que no es de su estancia: lo que falta es lo de Piso.
  update public.cirugias set estancia_id = null, origen = 'externa', estado = 'en_cola', cerrada_en = null, salida_quirofano = null, requiere_material = false where id = a;
  r := pg_temp.piso('a');
  assert r -> 'faltan' ? 'lab' and app.atencion_inicio(k, m) -> 'cirugia' -> 'faltan' = r -> 'faltan', r::text;
  update public.cirugias set estado = 'realizada', cerrada_en = now() where id = a;

  -- La hora es la de lo que aquí se dice, en la del hospital: ni la cama, ni un pendiente ajeno, ni que alguien lo vea.
  update public.pendientes set proceso_desde = '2026-12-01 13:00+00', nacio_en = '2026-12-01 13:00+00', creado_en = '2026-12-01 13:00+00', cerrado_en = case when cerrado_en is not null then '2026-12-01 13:00+00'::timestamptz end;
  update public.laboratorios set creado_en = '2026-12-01 13:00+00';
  update public.valoraciones set creado_en = '2026-12-01 13:40+00';
  update public.solicitudes_material set actualizado_en = '2026-12-01 13:00+00';
  update public.estancias set ingreso_en = '2026-11-30 13:00+00', requiere_material_en = '2026-12-01 13:00+00', actualizado_en = now(), cama = 'C-9' where id = a;
  update public.pendientes set visto_en = now(), actualizado_en = now();
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, descripcion) select unidad_id, servicio_id, id, 'otro', 'manual', 'Ficticio' from public.estancias where id = a;
  perform pg_temp.sin_ver();
  h := to_char(timestamptz '2026-12-01 13:40+00' at time zone app.zona_horaria_servicio(a), 'YYYY-MM-DD HH24:MI');
  assert pg_temp.piso('a') ->> 'actualizado' = h, pg_temp.piso('a')::text;
  -- Otro igual, sin cambiar lo que ve, tampoco.
  update public.pendientes set estado = 'resuelto', cierre_decision = 'hecho', cerrado_en = '2026-12-01 13:00+00' where tipo = 'labs_prequirurgicos';
  perform pg_temp.sin_ver();
  assert pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') ->> 'actualizado' = h, pg_temp.piso('a')::text;
  update public.laboratorios set creado_en = now();
  assert pg_temp.piso('a') ->> 'actualizado' = h, 've lo mismo: ' || pg_temp.piso('a')::text;
  -- El que detiene quita el renglón y no mueve la hora: ni cuando llega, ni al cerrar su pendiente, ni al terminar la excepción del jefe.
  update public.laboratorios set hb = 7;
  perform pg_temp.hecho(a, 'labs_prequirurgicos');
  insert into public.protocolo_excepciones select (jsonb_populate_record(null::public.protocolo_excepciones, (select dato from excepcion) || jsonb_build_object('puesta_en', '2026-12-01 13:00+00', 'terminada_en', now()))).*;
  assert not pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') ->> 'actualizado' = h, pg_temp.piso('a')::text;
  perform pg_temp.sin_ver();
  assert pg_temp.piso('a') ->> 'actualizado' = h, 'a quien entra por primera vez, tampoco: ' || pg_temp.piso('a')::text;
  delete from public.protocolo_excepciones;
  -- Con el bueno, el renglón vuelve y la hora avanza; si otra vez se calla, no retrocede.
  update public.laboratorios set hb = 14;
  ahora := to_char(now() at time zone app.zona_horaria_servicio(a), 'YYYY-MM-DD HH24:MI');
  assert pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') ->> 'actualizado' = ahora, pg_temp.piso('a')::text;
  update public.laboratorios set hb = 7;
  assert not pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') ->> 'actualizado' = ahora, 'nunca retrocede: ' || pg_temp.piso('a')::text;
  delete from public.laboratorios;
  l := pg_temp.laboratorio(a, 14);
  -- Llega otra valoración igual: no cambia nada de lo que ve.
  update public.estancias set edad_al_ingreso = 30, comorbilidades = '{}' where id = a;
  delete from public.valoraciones;
  perform pg_temp.valorado(a, 'vpa', 'apto');
  update public.valoraciones set creado_en = '2026-12-01 13:00+00';
  update public.laboratorios set creado_en = '2026-12-01 13:00+00';
  update public.pendientes set proceso_desde = '2026-12-01 13:00+00', nacio_en = '2026-12-01 13:00+00', creado_en = '2026-12-01 13:00+00', cerrado_en = case when cerrado_en is not null then '2026-12-01 13:00+00'::timestamptz end;
  perform pg_temp.sin_ver();
  assert pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') -> 'ya' ? 'val' and pg_temp.piso('a') ->> 'actualizado' = u, pg_temp.piso('a')::text;
  v := pg_temp.valorado(a, 'vpa', 'apto');
  update public.valoraciones set creado_en = '2026-12-01 15:00+00' where id = v;
  assert pg_temp.piso('a') ->> 'actualizado' = u, 've lo mismo: ' || pg_temp.piso('a')::text;
  -- Lo que se calla después no hace saltar la hora a la de esa valoración.
  update public.laboratorios set hb = 7;
  assert not pg_temp.piso('a') -> 'ya' ? 'lab' and pg_temp.piso('a') ->> 'actualizado' = u, 'se calla el laboratorio: ' || pg_temp.piso('a')::text;
  -- Con algo callado, lo demás que sí ve mueve la hora: el jefe deja pasar lo que falta.
  delete from public.valoraciones;
  assert pg_temp.piso('a') -> 'faltan' = '["val", "mat"]' and pg_temp.piso('a') ->> 'actualizado' = u, pg_temp.piso('a')::text;
  insert into public.protocolo_excepciones select (jsonb_populate_record(null::public.protocolo_excepciones, (select dato from excepcion) || '{"puesta_en": "2026-12-01 16:00+00", "terminada_en": null, "deshecha_en": null}')).*;
  assert pg_temp.piso('a') -> 'faltan' = '["mat"]' and pg_temp.piso('a') ->> 'actualizado' = to_char(timestamptz '2026-12-01 16:00+00' at time zone app.zona_horaria_servicio(a), 'YYYY-MM-DD HH24:MI'), pg_temp.piso('a')::text;
  delete from public.protocolo_excepciones;
  perform pg_temp.valorado(a, 'vpa', 'apto');
  -- Igual con la valoración: con un buen laboratorio a medias, el «no apto» solo quita su renglón.
  update public.valoraciones set creado_en = '2026-12-01 13:00+00';
  update public.laboratorios set hb = 14;
  perform pg_temp.sin_ver();
  assert pg_temp.piso('a') -> 'ya' ? 'val' and pg_temp.piso('a') ->> 'actualizado' = u, pg_temp.piso('a')::text;
  update public.laboratorios set creado_en = '2026-12-01 15:00+00';
  assert pg_temp.piso('a') ->> 'actualizado' = u;
  v := pg_temp.valorado(a, 'vpa', 'no_apto');
  assert not pg_temp.piso('a') -> 'ya' ? 'val' and pg_temp.piso('a') ->> 'actualizado' = u, 'se calla la valoración: ' || pg_temp.piso('a')::text;
  delete from public.valoraciones where id = v;
  update public.laboratorios set hb = 7;

  -- Si no se puede guardar lo enseñado, la página contesta igual.
  perform pg_temp.sin_ver();
  alter table privado.atencion_piso_dicho enable always trigger no_se_guarda;
  r := app.atencion_inicio(k, m) -> 'piso';
  assert r ->> 'estado' = 'espera' and r ->> 'actualizado' is not null and not exists (select from privado.atencion_piso_dicho), r::text;
  alter table privado.atencion_piso_dicho disable trigger no_se_guarda;

  -- Reingresa: es otra estancia y no hereda la hora de la anterior, aunque su ingreso se haya anotado hacia atrás.
  r := pg_temp.piso('a');
  update privado.atencion_piso_dicho set actualizado = now() + interval '1 day', estancia_id = pg_temp.id_de('e');
  assert pg_temp.piso('a') = r, 'otra estancia: ' || pg_temp.piso('a')::text;

  -- Ya no requiere material: deja de faltar, y eso sí mueve la hora.
  update public.valoraciones set creado_en = '2026-12-01 13:40+00';
  update public.laboratorios set creado_en = '2026-12-01 13:00+00';
  update public.pendientes set proceso_desde = '2026-12-01 13:00+00', nacio_en = '2026-12-01 13:00+00', creado_en = '2026-12-01 13:00+00', cerrado_en = case when cerrado_en is not null then '2026-12-01 13:00+00'::timestamptz end;
  update public.estancias set requiere_material = true where id = a;
  perform pg_temp.sin_ver();
  assert pg_temp.piso('a') -> 'faltan' ? 'mat' and pg_temp.piso('a') ->> 'actualizado' = h, pg_temp.piso('a')::text;
  update public.estancias set requiere_material = false, requiere_material_en = now() where id = a;
  assert not pg_temp.piso('a') -> 'faltan' ? 'mat' and pg_temp.piso('a') ->> 'actualizado' = ahora, pg_temp.piso('a')::text;
  update public.estancias set requiere_material_en = '2026-12-01 13:00+00' where id = a;
  assert (select count(*) from privado.atencion_piso_dicho) = 1 and (select servicio_id = a from privado.atencion_piso_dicho), 'de su servicio, y nada de quien no lo ve';

  -- Con dos cirugías, la misma en las dos pantallas.
  update public.cirugias set servicio_id = a, paciente_id = a, estancia_id = a, origen = 'piso', estado = 'programada', cerrada_en = null, salida_quirofano = null, programacion_actual_id = id where id = any (array[a, pg_temp.id_de('e')]);
  update public.programaciones_quirofano set servicio_id = a, cirugia_id = id, estado = 'programada', liberada_en = null, autorizacion = null,
         inicio = now() + case when id = a then interval '9 days' else interval '3 days' end, fin = now() + case when id = a then interval '217 hours' else interval '73 hours' end
   where id = any (array[a, pg_temp.id_de('e')]);
  assert pg_temp.piso('a') -> 'fecha' = app.atencion_inicio(k, m) -> 'cirugia' -> 'fecha' and (pg_temp.piso('a') ->> 'fecha')::date < (now() + interval '5 days')::date, pg_temp.piso('a')::text;

  -- Se suspende: lo que ve cambia, y la hora con él.
  update public.programaciones_quirofano set liberada_en = null, programada_en = '2026-12-01 13:00+00', colocada_en = null where servicio_id = a;
  update public.cirugias set solicitada_en = '2026-12-01 13:00+00' where id = a;
  update public.cirugias set estado = 'realizada' where id = pg_temp.id_de('e');
  perform pg_temp.sin_ver();
  assert pg_temp.piso('a') ->> 'estado' = 'con_fecha' and pg_temp.piso('a') ->> 'actualizado' = u, pg_temp.piso('a')::text;
  update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = a;
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo, causa, grupo, registrada_por, via)
  select unidad_id, servicio_id, id, 'suspendida', (app.causas_de('suspendida'))[1], app.causa_grupo((app.causas_de('suspendida'))[1]), pg_temp.id_de('a'), 'qr' from public.cirugias where id = a;
  assert pg_temp.piso('a') ->> 'estado' = 'suspendida' and pg_temp.piso('a') ->> 'actualizado' = ahora, pg_temp.piso('a')::text;

  -- Con dos expedientes que coinciden no aparece.
  update public.pacientes o set unidad_id = x.unidad_id, nombre_completo = x.nombre_completo, nss = x.nss, agregado = '1F1990PE', fusionado_en_id = null from public.pacientes x where x.id = a and o.id = pg_temp.id_de('e');
  assert pg_temp.piso('a') = 'null', pg_temp.piso('a')::text;
  update public.pacientes set nombre_completo = 'PINTO PEÑA ROSA' where id = pg_temp.id_de('e');
  assert pg_temp.piso('a') <> 'null';

  -- Falleció en otro servicio del hospital y aquí nadie ha cerrado su estancia: no aparece.
  update public.estancias set paciente_id = a, egreso_en = now(), egreso_tipo = 'defuncion' where id = pg_temp.id_de('e');
  assert pg_temp.piso('a') = 'null', pg_temp.piso('a')::text;
  update public.estancias set egreso_tipo = 'alta' where id = pg_temp.id_de('e');
  set local session_replication_role = origin;

  -- El turno: con su paciente en piso; uno solo.
  assert pg_temp.error_de(format('select app.atencion_turno_piso(%L, %L)', pg_temp.canal('e'), (select id from visto where que = 'e'))) = '22023', 'sin paciente en piso, no';
  assert app.atencion_turno_piso(pg_temp.canal('b'), m) is null, 'por la dirección de otro servicio no es nadie';
  assert app.atencion_turno_piso(k, m) ->> 'turno' = '1' and app.atencion_turno_piso(k, m) ->> 'turno' = '1';
  assert (select count(*) = 1 and bool_and(motivo = 'piso' and turno_id is not null and servicio_id = a) from public.atencion_casos), 'dos toques, un caso';

  -- De alta: que ya no está en piso y el día (1523).
  set local session_replication_role = replica;
  update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1] where id = a;
  set local session_replication_role = origin;
  assert pg_temp.piso('a') = jsonb_build_object('estado', null, 'aviso', 'egreso', 'egreso', app.hoy_del_servicio(a), 'solo', false) and pg_temp.piso('b') ->> 'aviso' = 'evolucion', pg_temp.piso('a')::text;
  assert not exists (select from privado.atencion_piso_dicho), 'ni se conserva lo que se le decía';
end $$;

-- ── El jefe ───────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
begin
  assert app.atencion_del_dia() -> 'turnos' -> 0 -> 'caso' ->> 'motivo' = 'piso', app.atencion_del_dia()::text;
  assert pg_temp.error_de('select app.atencion_turno_piso(''\x00'', null)') = '42501', 'lo público solo lo llama el servidor';
end $$;
reset role;
select pg_temp.entrar('b', 'jefe');
set local role authenticated;
do $$
begin
  assert app.atencion_del_dia() -> 'turnos' = '[]' and app.atencion_del_dia() -> 'casa' = '[]', 'el otro hospital no ve nada';
end $$;
rollback;
