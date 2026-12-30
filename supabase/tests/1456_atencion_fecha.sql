-- 1456 · «Mi fecha de cirugía»: quién la ve, qué dice en cada paso, «Quiero mi fecha» una vez al día y el ojito de Quirófano.
-- Con dos hospitales (a y b) y otro servicio del «a» (e), con la misma paciente en los tres: en el «e» la registró el «a».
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
create function pg_temp.va(que text) returns jsonb language sql as $$
  select app.atencion_inicio(pg_temp.canal(left(v.que, 1)), v.id) -> 'cirugia' from visto v where v.que = va.que $$;
create function pg_temp.quiere(que text) returns jsonb language sql as $$
  select app.atencion_quiere_fecha(pg_temp.canal(left(v.que, 1)), v.id) from visto v where v.que = quiere.que $$;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.atencion_fechas_vistas;
delete from public.cirugia_suspensiones;
delete from public.solicitud_externa_estudios;
delete from privado.atencion_enlaces;
-- De consulta externa, con sus estudios al corriente y en espera.
update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA', nss = '1234567890', agregado = '1F1990OR', curp = null, fecha_nacimiento = '1990-01-01'
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.cirugias set paciente_id = pg_temp.id_de('a') where id = pg_temp.id_de('e');
update public.cirugias set estado = 'en_cola', programacion_actual_id = null, origen = 'externa', estancia_id = null, requiere_material = false, prioridad_solicitada = false;
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1];
update public.solicitudes_externa set labs_fecha = current_date - 5, vpo_fecha = current_date - 5, vpa_fecha = current_date - 5, enviada_el = current_date - 40, retirada_en = null;
set local session_replication_role = origin;
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into visto
select que, (app.atencion_entrar(pg_temp.canal(left(que, 1)), nombre, nss, pg_temp.curp(x), '10.0.' || length(que) || '.1', sha256('uno')) ->> 'persona')::uuid
  from (values ('a', 'María Gaviota Luna', '1234567890', 'XAAX900101MYNXXX0'), ('b', 'María Gaviota Luna', '1234567890', 'XAAX900101MYNXXX0'),
               ('e', 'María Gaviota Luna', '1234567890', 'XAAX900101MYNXXX0'),
               ('a nombre', 'Mario Gaviota Luna', '1234567890', 'XAAX900101MYNXXX0'), ('a afiliacion', 'María Gaviota Luna', '1234567891', 'XAAX900101MYNXXX0'),
               ('a inicial', 'María G', '1234567890', 'XAAX900101MYNXXX0'),
               ('a repetido', 'María María', '1234567890', 'XAAX900101MYNXXX0'), ('a partícula', 'María de la', '1234567890', 'XAAX900101MYNXXX0'),
               ('a otro', 'María Gaviota Sol', '1234567890', 'XAAX900101MYNXXX0'),
               ('ab orden', 'luna   maria gaviota', '1234567890', 'XAAX910101HYNXXX1'), ('ab corto', 'Gaviota, María', '1234567890', 'XAAX900101MYNXXX0'),
               ('ab largo', 'María de la Gaviota Luna Sol', '1234567890', 'XAAX900101MYNXXX0')) v(que, nombre, nss, x);


-- ── Quién la ve ───────────────────────────────────────────────────────────────
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'a');
  q text;
  v_otro uuid := gen_random_uuid();
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado)
  select v_otro, unidad_id, servicio_id, 'Otra Persona Distinta', '1234567899', '2F1990OR' from public.pacientes where id = pg_temp.id_de('a');
  assert pg_temp.va('a') is null or pg_temp.va('a') = 'null', 'primero, el teléfono';
  assert pg_temp.error_de('select pg_temp.quiere(''a'')') = '22023';
  update public.atencion_personas set telefono = '5550000014';
  for q in select que from visto where que like 'a %' loop
    assert pg_temp.va(q) = 'null', q;
    assert pg_temp.error_de(format('select pg_temp.quiere(%L)', q)) = '22023', q;
  end loop;
  assert pg_temp.va('a') = '{"estado": "espera", "fecha": null, "hora": null, "llamar": false, "faltan": [], "pidio": false, "pide": true, "vencidos": []}', pg_temp.va('a')::text;
  update public.pacientes set fecha_nacimiento = null, curp = null where id = pg_temp.id_de('a');
  for q in select que from visto where que = 'a' or que like 'ab %' loop
    assert pg_temp.va(q) ->> 'estado' = 'espera', q;
  end loop;
  update public.pacientes set fecha_nacimiento = '1980-05-05', curp = pg_temp.curp('XAAX900101MYNXXX1') where id = pg_temp.id_de('a');
  assert pg_temp.va('a') ->> 'estado' = 'espera';
  update public.pacientes set nss = '1234567890', agregado = '2F1990OR', nombre_completo = 'Gaviota Luna Sol María' where id = v_otro;
  for q in select que from visto where que = 'a' or que like 'ab %' loop
    assert pg_temp.va(q) = 'null', q;
  end loop;
  update public.pacientes set nombre_completo = 'Gaviota Luna Pedro' where id = v_otro;
  assert pg_temp.va('a') ->> 'estado' = 'espera', 'otra persona con la misma afiliación';
  update public.pacientes set nombre_completo = 'Gaviota Luna Sol María', fusionado_en_id = pg_temp.id_de('a') where id = v_otro;
  assert pg_temp.va('a') ->> 'estado' = 'espera', 'fusionado';
  delete from public.pacientes where id = v_otro;
  assert app.atencion_quiere_fecha(pg_temp.canal('b'), m) is null and app.atencion_vio_fecha(pg_temp.canal('e'), m) is null, 'por la dirección de otro servicio no es nadie';

  -- Lo que se venció, y su material.
  update public.solicitudes_externa set labs_fecha = current_date - 400 where servicio_id = pg_temp.id_de('a');
  update public.solicitudes_material set anulada_en = now() where servicio_id = pg_temp.id_de('a');
  update public.cirugias set requiere_material = true where id = pg_temp.id_de('a');
  assert pg_temp.va('a') -> 'faltan' = '["mat"]' and pg_temp.va('a') -> 'vencidos' = '["laboratorios"]', pg_temp.va('a')::text;
  assert pg_temp.va('b') -> 'faltan' = '[]' and pg_temp.va('b') -> 'vencidos' = '[]' and pg_temp.va('e') -> 'faltan' = '[]';
  update public.solicitudes_externa set vpa_fecha = current_date - 400 where servicio_id = pg_temp.id_de('a');
  assert pg_temp.va('a') -> 'faltan' = '["mat"]' and pg_temp.va('a') -> 'vencidos' = '["laboratorios", "vpa"]', pg_temp.va('a')::text;
  update public.solicitudes_externa set vpa_fecha = current_date - 5 where servicio_id = pg_temp.id_de('a');
  update public.solicitudes_externa set labs_fecha = current_date - 5 where servicio_id = pg_temp.id_de('a');
  update public.cirugias set requiere_material = false where id = pg_temp.id_de('a');

  -- «Quiero mi fecha»: una vez al día, y cuenta cuántas.
  assert pg_temp.quiere('a') = '{"estado": "listo"}' and pg_temp.quiere('a') = '{"estado": "listo"}';
  assert (select count(*) = 1 and min(veces) = 1 and bool_and(servicio_id = pg_temp.id_de('a')) from public.atencion_casos where motivo = 'fecha_cirugia');
  assert pg_temp.va('a') -> 'pidio' = 'true' and pg_temp.va('e') -> 'pidio' = 'false';
  update public.atencion_casos set escrito_en = escrito_en - interval '1 day';
  assert pg_temp.va('a') -> 'pidio' = 'false';
  perform pg_temp.quiere('a');
  assert (select count(*) = 1 and min(veces) = 2 from public.atencion_casos where motivo = 'fecha_cirugia');
end $$;

-- ── El jefe ───────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  c jsonb := app.atencion_del_dia() -> 'casa' -> 0;
begin
  assert c ->> 'motivo' = 'fecha_cirugia' and c ->> 'veces' = '2' and c -> 'cirugia' ->> 'id' = pg_temp.id_de('a')::text
     and c -> 'cirugia' ->> 'desde' = (current_date - 40)::text and c -> 'cirugia' ->> 'medico' is not null, c::text;
  assert pg_temp.error_de('select app.atencion_vio_fecha(''\x00'', null)') = '42501' and pg_temp.error_de('select app.atencion_quiere_fecha(''\x00'', null)') = '42501',
    'lo público solo lo llama el servidor';
  assert pg_temp.error_de('insert into public.atencion_fechas_vistas default values') = '42501';
end $$;
reset role;

-- ── Con fecha, y el ojito ─────────────────────────────────────────────────────
set local session_replication_role = replica;
update public.cirugias set estado = 'programada', programacion_actual_id = id where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b'), pg_temp.id_de('e')]);
update public.programaciones_quirofano set liberada_en = null, liberada_motivo = null, estado = 'programada', autorizacion = null;
set local session_replication_role = origin;
create function pg_temp.vistas(h text, quien text) returns bigint language plpgsql as $$
declare
  n bigint;
begin
  perform pg_temp.entrar(h, quien);
  execute 'set local role authenticated';
  select count(*) into n from app.fechas_vistas(array[pg_temp.id_de('a'), pg_temp.id_de('b'), pg_temp.id_de('e')]);
  assert n = (select count(*) from public.atencion_fechas_vistas) or h = 'a', 'la tabla enseña lo mismo';
  execute 'reset role';
  return n;
end $$;
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'a');
  r jsonb := pg_temp.va('a');
  cuando timestamptz;
begin
  assert r ->> 'estado' = 'con_fecha' and r ->> 'fecha' = (select (inicio at time zone 'America/Mexico_City')::date::text from public.programaciones_quirofano where id = pg_temp.id_de('a'))
     and (select array_agg(x order by x) from jsonb_object_keys(r) x) = '{estado,faltan,fecha,hora,llamar,pide,pidio,vencidos}', 'ni sala, ni operación: ' || r;
  assert pg_temp.error_de('select pg_temp.quiere(''a'')') = '22023', 'con fecha ya no la pide';
  perform pg_temp.entrar('a', 'jefe');
  assert jsonb_array_length(app.atencion_del_dia() -> 'casa') = 0, 'con fecha sale de la lista';

  assert pg_temp.vistas('a', 'residente') = 0, 'entrar no es verla';
  assert app.atencion_vio_fecha(k, m) = '{"estado": "listo"}';
  select vista_en into cuando from public.atencion_fechas_vistas;
  perform app.atencion_vio_fecha(k, m);
  assert (select count(*) = 1 and min(vista_en) = cuando from public.atencion_fechas_vistas), 'cuenta la primera vez';
  assert pg_temp.vistas('a', 'residente') = 1 and pg_temp.vistas('a', 'jefe') = 1 and pg_temp.vistas('b', 'jefe') = 0 and pg_temp.vistas('e', 'jefe') = 0;
  -- Al moverla se apaga.
  update public.programaciones_quirofano set inicio = inicio + interval '3 days', fin = fin + interval '3 days', fecha = fecha + 3 where id = pg_temp.id_de('a');
  assert pg_temp.vistas('a', 'residente') = 0;
  perform app.atencion_vio_fecha(k, m);
  assert pg_temp.vistas('a', 'residente') = 1;
  -- Con fecha también se dice lo que falta.
  update public.solicitudes_externa set labs_fecha = current_date - 400 where servicio_id = pg_temp.id_de('a');
  assert pg_temp.va('a') ->> 'estado' = 'con_fecha' and pg_temp.va('a') -> 'vencidos' = '["laboratorios"]', pg_temp.va('a')::text;
  update public.solicitudes_externa set labs_fecha = current_date - 5 where servicio_id = pg_temp.id_de('a');
  -- Con dos puestas, la más próxima. La de hoy cuenta; la que ya pasó, no.
  set local session_replication_role = replica;
  update public.cirugias set paciente_id = pg_temp.id_de('a'), servicio_id = pg_temp.id_de('a'), solicitada_en = now() + interval '1 hour' where id = pg_temp.id_de('e');
  update public.programaciones_quirofano set servicio_id = pg_temp.id_de('a'), inicio = now() + interval '20 days', fin = now() + interval '20 days 1 hour' where id = pg_temp.id_de('e');
  assert pg_temp.va('a') ->> 'fecha' = (select (inicio at time zone 'America/Mexico_City')::date::text from public.programaciones_quirofano where id = pg_temp.id_de('a')), 'la más próxima';
  update public.programaciones_quirofano set inicio = now(), fin = now() + interval '1 hour' where id = pg_temp.id_de('a');
  assert pg_temp.va('a') ->> 'fecha' = (now() at time zone 'America/Mexico_City')::date::text, 'la de hoy cuenta todo el día';
  update public.programaciones_quirofano set inicio = now() - interval '2 days', fin = now() - interval '47 hours' where id = pg_temp.id_de('a');
  assert pg_temp.va('a') ->> 'fecha' = ((now() + interval '20 days') at time zone 'America/Mexico_City')::date::text, 'la que ya pasó no estorba';
  update public.cirugias set servicio_id = pg_temp.id_de('e') where id = pg_temp.id_de('e');
  update public.programaciones_quirofano set servicio_id = pg_temp.id_de('e') where id = pg_temp.id_de('e');
  assert pg_temp.va('a') ->> 'estado' = 'pasada' and pg_temp.va('a') ->> 'fecha' = ((now() - interval '2 days') at time zone 'America/Mexico_City')::date::text, pg_temp.va('a')::text;
  delete from public.atencion_fechas_vistas;
  perform app.atencion_vio_fecha(k, m);
  assert (select count(*) from public.atencion_fechas_vistas) = 0, 'la que ya pasó no cuenta como vista';
  assert pg_temp.quiere('a') = '{"estado": "listo"}', 'puede pedir la nueva';
  -- La pidió: el jefe la busca. Ya operada, no.
  update public.atencion_casos set atendido_en = null, respondido_en = null where persona_id = m and motivo = 'fecha_cirugia';
  perform pg_temp.entrar('a', 'jefe');
  assert app.atencion_del_dia() -> 'casa' -> 0 -> 'cirugia' ->> 'estado' = 'pasada', app.atencion_del_dia()::text;
  update public.cirugias set estado = 'realizada' where id = pg_temp.id_de('a');
  assert app.atencion_del_dia() -> 'casa' = '[]' and pg_temp.va('a') = 'null', 'ya operado no la busca';
  update public.cirugias set estado = 'programada' where id = pg_temp.id_de('a');
  update public.pacientes set nombre_completo = 'GAVIOTA SOL MARÍA' where id = pg_temp.id_de('a');
  assert jsonb_array_length(app.atencion_del_dia() -> 'casa') = 1 and app.atencion_del_dia() -> 'casa' -> 0 -> 'cirugia' = 'null',
    'le corrigieron el nombre: la petición sigue en la lista';
  update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA' where id = pg_temp.id_de('a');
  update public.cirugias set estado = 'programada' where id = pg_temp.id_de('a');
  update public.programaciones_quirofano set inicio = now() + interval '3 days', fin = now() + interval '73 hours' where id = pg_temp.id_de('a');
  -- Tras una defunción, aquí o en otro servicio del hospital, no se le anuncia la cirugía, y al jefe no le sale que la busca.
  assert pg_temp.va('a') ->> 'estado' = 'con_fecha' and jsonb_array_length(app.atencion_del_dia() -> 'casa') = 0;
  update public.estancias set egreso_tipo = 'defuncion', paciente_id = pg_temp.id_de('a') where id = pg_temp.id_de('e');
  assert pg_temp.va('a') = 'null' and pg_temp.va('b') <> 'null' and app.atencion_del_dia() -> 'casa' = '[]', pg_temp.va('a')::text;
  assert pg_temp.error_de('select pg_temp.quiere(''a'')') = '22023';
  update public.estancias set egreso_tipo = 'traslado' where id = pg_temp.id_de('e');
  assert pg_temp.va('a') ->> 'estado' = 'con_fecha', 'el traslado de otra estancia no cuenta';
  -- Falleció en quirófano, en otra cirugía.
  update public.cirugias set paciente_id = pg_temp.id_de('a'), estado = 'realizada', cerrada_en = now(), programacion_actual_id = null, destino_tras_cirugia = 'defuncion', defuncion_en = now() where id = pg_temp.id_de('e');
  assert pg_temp.va('a') = 'null', pg_temp.va('a')::text;
  -- Se trasladó con una programada y volvió: la nueva, que está en espera, es la que se anuncia.
  update public.cirugias set destino_tras_cirugia = null, defuncion_en = null, estado = 'en_cola', cerrada_en = null, origen = 'externa', estancia_id = null, servicio_id = pg_temp.id_de('a') where id = pg_temp.id_de('e');
  update public.cirugias set estancia_id = pg_temp.id_de('a') where id = pg_temp.id_de('a');
  update public.estancias set egreso_tipo = 'traslado', egreso_en = now(), invalidada_en = null where id = pg_temp.id_de('a');
  update public.cirugias set solicitada_en = now() - interval '1 day' where id = pg_temp.id_de('e');
  assert pg_temp.va('a') = 'null', 'la que le pidieron antes de irse, no: ' || pg_temp.va('a')::text;
  update public.cirugias set solicitada_en = now() + interval '1 minute' where id = pg_temp.id_de('e');
  assert pg_temp.va('a') ->> 'estado' = 'espera', pg_temp.va('a')::text;
  update public.cirugias set estado = 'realizada', cerrada_en = now(), servicio_id = pg_temp.id_de('e') where id = pg_temp.id_de('e');
  assert pg_temp.va('a') = 'null', 'la del traslado no: ' || pg_temp.va('a')::text;
  update public.cirugias set estancia_id = null where id = pg_temp.id_de('a');
  update public.estancias set egreso_tipo = 'alta' where id = pg_temp.id_de('a');
  set local session_replication_role = origin;
  update public.programaciones_quirofano set autorizacion = 'por_autorizar' where id = pg_temp.id_de('a');
  assert pg_temp.va('a') ->> 'estado' = 'en_programacion' and pg_temp.va('a') -> 'fecha' = 'null', 'sin autorizar todavía no es su fecha';
end $$;
select pg_temp.entrar('a', 'proveedor');
set local role authenticated;
select pg_temp.error_de('select * from app.fechas_vistas(null)') = '42501' as quien_no_es_del_servicio \gset
reset role;
\if :quien_no_es_del_servicio
\else
  \echo 'El proveedor no debe leer las fechas vistas'
  select 1/0;
\endif

-- ── Suspendida: qué traer, nunca por qué ──────────────────────────────────────
set local session_replication_role = replica;
update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = pg_temp.id_de('a');
select pg_temp.agregar('a', 'cirugia_suspensiones', '{"egreso_estancia_id": null, "salida_estancia_id": null, "tipo": "suspendida", "faltan": ["laboratorios", "vpa"], "causa": "protocolo_incompleto", "grupo": "valoracion", "via": "mano", "detalle": "Causa interna", "que_falta": null, "resuelta_en": null, "reprogramada_en_id": null, "operada_en_id": null, "programacion_id": null, "anulada_en": null, "anulada_motivo": null}');
set local session_replication_role = origin;
do $$
begin
  assert pg_temp.va('a') = '{"estado": "suspendida", "fecha": null, "hora": null, "llamar": false, "faltan": ["lab", "val"], "pidio": true, "pide": true, "vencidos": []}', pg_temp.va('a')::text;
  assert pg_temp.error_de('select pg_temp.quiere(''a'')') = '22023', 'la suspendida ya la está viendo jefatura';
  -- Se venció la preoperatoria y no ha traído la preanestésica: cada una en su lugar.
  update public.solicitudes_externa set labs_fecha = current_date - 400, vpo_fecha = current_date - 400 where servicio_id = pg_temp.id_de('a');
  assert pg_temp.va('a') -> 'faltan' = '["val"]' and pg_temp.va('a') -> 'vencidos' = '["laboratorios", "vpo"]', pg_temp.va('a')::text;
  update public.solicitudes_externa set labs_fecha = current_date - 5, vpo_fecha = current_date - 5 where servicio_id = pg_temp.id_de('a');
end $$;
-- La que quitó un egreso, o la que ya estaba suspendida al egresar, no espera fecha: no se le anuncia otra.
do $$
declare
  k text;
begin
  foreach k in array array['egreso_estancia_id', 'salida_estancia_id'] loop
    set local session_replication_role = replica;
    execute format('update public.cirugia_suspensiones set %I = %L, causa = %L, grupo = app.causa_grupo(%3$L) where cirugia_id = %2$L', k, pg_temp.id_de('a'),
                   case when k = 'egreso_estancia_id' then 'egreso_no_necesita' else 'protocolo_incompleto' end);
    assert coalesce(pg_temp.va('a'), 'null') = 'null', k || ': ' || pg_temp.va('a')::text;
    execute format('update public.cirugia_suspensiones set %I = null, causa = ''protocolo_incompleto'', grupo = ''valoracion'' where cirugia_id = %L', k, pg_temp.id_de('a'));
    set local session_replication_role = origin;
  end loop;
  assert pg_temp.va('a') ->> 'estado' = 'suspendida', 'al deshacer el egreso, vuelve';
end $$;

-- ── Dos aparatos ─────────────────────────────────
set local session_replication_role = replica;
delete from public.turnos;
delete from public.turnos_jornadas;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":20}';
do $$
declare
  k bytea := pg_temp.canal('a');
  c text := pg_temp.curp('XAAX900101MYNXXX0');
  c2 text := pg_temp.curp('XAAX900101MYNXXX1');
  uno uuid := (app.atencion_entrar(k, 'Rosa Nube Alta', '2345678901', c, '10.9.0.1', sha256('uno')) ->> 'persona')::uuid;
  otro uuid := (app.atencion_entrar(k, 'Nube Alta Rosa', '2345678901', c, '10.9.0.2', sha256('otro')) ->> 'persona')::uuid;
  nadie uuid;
  d uuid := (select id from public.personal where servicio_id = pg_temp.id_de('a') and tipo = 'medico_base' and activo limit 1);
  r jsonb;
  j jsonb;
  hoy date;
  baja uuid;
  kb bytea;
begin
  assert uno <> otro and (app.atencion_entrar(k, 'alta nube  ROSA', '2345678901', c2, '10.9.0.3', sha256('uno')) ->> 'persona')::uuid = uno, 'en el mismo aparato es la misma';
  assert (select curp = c2 from public.atencion_personas where id = uno), 'la última que escribió';
  assert (app.atencion_entrar(k, 'Rosa Nube Alta', '2345678901', c, '10.9.0.4') ->> 'persona')::uuid not in (uno, otro), 'sin aparato, aparte';
  assert app.atencion_entrar(k, 'Rosa Nube Alta', '2345678901', c, '10.9.0.1', sha256('uno')) = jsonb_build_object('persona', uno);
  perform app.atencion_contacto(k, uno, '5550000014', null);
  perform app.atencion_escribir(k, uno, 'otro', 'Lo del primero', false);
  perform app.atencion_comprobante(k, uno, 'st2', d, null, null, null, null, gen_random_uuid(), sha256('hoja uno'), 1);
  perform pg_temp.entrar('a', 'jefe');
  perform app.fn_contestar_caso((select id from public.atencion_casos where persona_id = uno), 'Venga el lunes.');
  r := app.atencion_inicio(k, uno);
  assert r -> 'respuesta' ->> 'texto' = 'Venga el lunes.' and r ->> 'telefono' = '0014' and jsonb_array_length(r -> 'comprobantes') = 1, r::text;
  nadie := (app.atencion_entrar(k, 'Rosa Nube Baja', '2345678901', c, '10.9.0.2', sha256('otro')) ->> 'persona')::uuid;
  assert app.atencion_inicio(k, otro) - 'nombre' = app.atencion_inicio(k, nadie) - 'nombre', app.atencion_inicio(k, otro)::text;
  assert pg_temp.error_de(format('select app.atencion_escribir(%L, %L, ''otro'', ''Una duda'', false)', k, otro)) = '22023', 'deja el suyo';
  -- Lo que escribe queda aparte: ni pisa lo del primero ni cambia su teléfono, y el jefe ve los dos.
  perform app.atencion_escribir(k, uno, 'otro', 'Otra del primero', false);
  perform app.atencion_contacto(k, otro, '5550000099', null);
  perform app.atencion_escribir(k, otro, 'otro', 'Lo del segundo', false);
  assert (select telefono = '5550000014' and telefono_antes is null from public.atencion_personas where id = uno);
  assert app.atencion_inicio(k, otro) -> 'respuesta' = 'null' and app.atencion_inicio(k, uno) ->> 'telefono' = '0014';
  j := app.atencion_del_dia() -> 'casa';
  assert (select array_agg(x ->> 'texto' order by x ->> 'texto') from jsonb_array_elements(j) x where x ->> 'nss' = '2345678901') = '{"Lo del segundo","Otra del primero"}', j::text;
  select x into r from jsonb_array_elements(j) x where x ->> 'texto' = 'Lo del segundo';
  assert r ->> 'telefono' = '5550000099' and r ->> 'telefono_otro' = '5550000014' and r -> 'telefono_antes' = 'null' and r -> 'antes' -> 0 ->> 'acuerdo' = 'Venga el lunes.', r::text;
  -- Un turno abierto por paciente, y una queja al día.
  r := app.atencion_escribir(k, uno, 'otro', 'Otra del primero', true);
  assert r ->> 'turno' is not null and app.atencion_inicio(k, otro) -> 'turno' = 'null', 'no lo sabe hasta que lo pide';
  assert app.atencion_escribir(k, otro, 'otro', 'Lo del segundo', true) = r, 'el mismo turno';
  assert exists (select from jsonb_array_elements(app.atencion_del_dia() -> 'casa') x where x ->> 'texto' = 'Lo del segundo'), 'y lo que escribió sigue a la vista';
  -- Una queja al día por paciente, desde cualquier teléfono y aunque escriba otra CURP, y una por teléfono, aunque ponga a otro paciente.
  hoy := (app.atencion_inicio(k, uno) ->> 'hoy')::date;
  baja := (app.atencion_entrar(k, 'Luis Nube Mar', '3456789012', c, '10.9.0.1', sha256('uno')) ->> 'persona')::uuid;
  perform app.atencion_contacto(k, baja, '5550000014', null);
  assert app.atencion_queja(k, uno, d, 'No me recibió', hoy) ->> 'estado' = 'listo';
  assert app.atencion_queja(k, uno, d, 'Tampoco hoy', hoy) = '{"estado": "ya"}'
     and app.atencion_queja(k, otro, d, 'No me recibió', hoy) = '{"estado": "ya"}'
     and app.atencion_queja(k, baja, d, 'Tampoco hoy', hoy) = '{"estado": "ya"}';
  assert (select count(*) from public.atencion_quejas) = 1 and app.atencion_quejas_del_mes() ->> 'total' = '1';
  update public.atencion_quejas set descartada_en = now(), descartada_por = (select id from public.personal where servicio_id = pg_temp.id_de('a') limit 1);
  assert app.atencion_queja(k, otro, d, 'Otra', hoy) = '{"estado": "ya"}', 'la descartada también cuenta';
  -- El mismo teléfono con otro nombre de la misma afiliación, tampoco; otro paciente en otro teléfono, sí, y al otro día también.
  nadie := (app.atencion_entrar(k, 'Luis Nube Mar', '3456789012', c, '10.9.0.7', sha256('tercero')) ->> 'persona')::uuid;
  perform app.atencion_contacto(k, nadie, '5550000077', null);
  assert app.atencion_queja(k, nadie, d, 'La mía', hoy) ->> 'estado' = 'listo';
  update public.atencion_quejas set fecha = fecha - 1;
  assert app.atencion_queja(k, otro, d, 'La de hoy', hoy) ->> 'estado' = 'listo';
  -- El mismo teléfono en el otro hospital no estorba.
  kb := pg_temp.canal('b');
  baja := (app.atencion_entrar(kb, 'Rosa Nube Alta', '2345678901', c, '10.9.0.1', sha256('otro')) ->> 'persona')::uuid;
  perform app.atencion_contacto(kb, baja, '5550000014', null);
  assert app.atencion_queja(kb, baja, (select id from public.personal where servicio_id = pg_temp.id_de('b') and tipo = 'medico_base' and activo limit 1),
                            'Aquí también', (app.atencion_inicio(kb, baja) ->> 'hoy')::date) ->> 'estado' = 'listo';
  r := jsonb_build_object('turno', app.atencion_inicio(k, uno) #> '{turno,numero}');
  assert (app.fn_turno_jefe('ROSA nube alta', 'otro', '2345678901')).numero = (r ->> 'turno')::integer;
  assert (app.fn_turno_jefe('Rosa Nube', 'otro', '2345678901')).numero <> (r ->> 'turno')::integer;
end $$;
rollback;
