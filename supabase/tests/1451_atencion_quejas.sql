-- 1451 · Quejas: solo con el QR de hoy y una por paciente al día; su turno, la solicitud de cambio de médico con su código, lo que ve
-- el jefe y descartarla.
-- Con dos hospitales (a y b) y otro servicio del «a» (e): por la dirección de uno no se lee ni se toca nada de los demás.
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
create function pg_temp.medico(h text) returns uuid language sql as $$
  select id from public.personal where servicio_id = pg_temp.id_de(h) and tipo = 'medico_base' and activo order by id limit 1 $$;
-- El día del hospital, y no el del servidor: es con el que se compara el QR.
create function pg_temp.hoy(h text) returns date language sql security definer as $$ select (now() at time zone app.zona_horaria_servicio(pg_temp.id_de(h)))::date $$;
-- Como si las de ese servicio fueran de ayer.
create function pg_temp.ya_es_otro_dia(h text) returns void language sql as $$
  update public.atencion_quejas set fecha = fecha - 1, creado_en = creado_en - interval '1 day' where servicio_id = pg_temp.id_de(h) $$;
create temp table visto (que text primary key, id uuid);
grant all on visto to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.atencion_enlaces;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":1}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into visto
select que, (app.atencion_entrar(pg_temp.canal(h), nombre, '1234567890', x || app.digito_verificador_curp(x), '10.0.0.1') ->> 'persona')::uuid
  from (values ('maria', 'a', 'María Gaviota Luna', 'XAAX900101HYNXXX0'), ('hijo', 'a', 'Beto Gaviota Luna', 'XABX900101HYNXXX0'),
               ('maria_otro_nombre', 'a', 'Mari Gaviota', 'XAAX900101HYNXXX0'), ('maria_e', 'e', 'María Gaviota Luna', 'XAAX900101HYNXXX0'), ('maria_b', 'b', 'María Gaviota Luna', 'XAAX900101HYNXXX0')) v(que, h, nombre, x);

-- ── El paciente ────────────────────────────────────────────────────────────────
do $$
declare
  k bytea := pg_temp.canal('a');
  kb bytea := pg_temp.canal('b');
  m uuid := (select id from visto where que = 'maria');
  m2 uuid := (select id from visto where que = 'maria_otro_nombre');
  h uuid := (select id from visto where que = 'hijo');
  mb uuid := (select id from visto where que = 'maria_b');
  me uuid := (select id from visto where que = 'maria_e');
  d uuid := pg_temp.medico('a');
  hoy date := pg_temp.hoy('a');
  x bytea := sha256('solicitud');
  q uuid;
  qh uuid;
  r jsonb;
  malo text;
begin
  assert pg_temp.error_de(format('select app.atencion_queja(%L, %L, %L, ''No me recibió'', %L)', k, m, d, hoy)) = '22023', 'primero, el teléfono';
  perform app.atencion_contacto(k, m, '5550000014', null);
  perform app.atencion_contacto(k, m2, '5550000014', null);
  perform app.atencion_contacto(k, h, '5550000077', null);
  perform app.atencion_contacto(kb, mb, '5550000014', null);
  perform app.atencion_contacto(pg_temp.canal('e'), me, '5550000014', null);
  foreach malo in array array[format('%L, ''''', d), format('%L, %L', d, repeat('x', 601)), 'null, ''No me recibió''', format('%L, ''No me recibió''', pg_temp.medico('b')),
    format('%L, ''No me recibió''', (select id from public.personal where servicio_id = pg_temp.id_de('a') and tipo = 'residente' limit 1))] loop
    assert pg_temp.error_de(format('select app.atencion_queja(%L, %L, %s, %L)', k, m, malo, hoy)) = '22023', malo;
  end loop;
  assert pg_temp.error_de(format('select app.atencion_turno_queja(%L, %L, null)', k, m)) = '22023', 'sin queja no hay turno por una queja';

  -- Solo con el QR de hoy: ni la dirección fija, ni el de ayer, ni uno de mañana.
  assert app.atencion_queja(k, m, d, 'No me recibió', null) = '{"estado": "qr"}' and app.atencion_queja(k, m, d, 'No me recibió', hoy - 1) = '{"estado": "qr"}'
     and app.atencion_queja(k, m, d, 'No me recibió', hoy + 1) = '{"estado": "qr"}' and not exists (select from public.atencion_quejas), 'sin el QR de hoy no queda nada';
  r := app.atencion_queja(k, m, d, ' No me recibió ', hoy);
  assert r ->> 'estado' = 'listo' and r = app.atencion_queja(k, m, d, 'No me recibió', hoy) and r ->> 'id' = (select id::text from public.atencion_quejas), r::text;
  assert (select count(*) = 1 and min(numero) = 1 and min(texto) = 'No me recibió' and min(fecha) = hoy from public.atencion_quejas), 'mandarla dos veces es una sola';
  -- Una página que se quedó abierta desde ayer: el reloj del hospital manda, aunque sea la misma queja.
  assert app.atencion_queja(k, m, d, 'No me recibió', hoy - 1) = '{"estado": "qr"}';

  -- Una por paciente al día: ni otra, ni escribiendo su nombre de otro modo.
  assert app.atencion_queja(k, m, d, 'Y otra cosa', hoy) = '{"estado": "ya"}' and app.atencion_queja(k, m2, d, 'No me recibió', hoy) = '{"estado": "ya"}';
  assert (select count(*) from public.atencion_quejas) = 1;
  -- La de otro paciente, la de otro servicio y la de otro hospital no estorban, y cada servicio lleva su cuenta.
  assert app.atencion_queja(k, h, d, 'Esperé cuatro horas', hoy) ->> 'estado' = 'listo';
  assert app.atencion_queja(kb, mb, pg_temp.medico('b'), 'No me recibió', pg_temp.hoy('b')) ->> 'estado' = 'listo';
  assert app.atencion_queja(kb, m, d, 'Una queja', hoy) is null and app.atencion_queja(pg_temp.canal('e'), m, d, 'Una queja', hoy) is null, 'por la dirección de otro servicio no es nadie';
  assert (select array_agg(servicio_id::text || numero order by servicio_id, numero) = (select array_agg(v order by v) from unnest(array[pg_temp.id_de('a')::text || 1, pg_temp.id_de('a')::text || 2, pg_temp.id_de('b')::text || 1]) v)
            from public.atencion_quejas), 'cada servicio cuenta las suyas';
  assert not exists (select from public.atencion_casos), 'sin turno no entran a la lista de pacientes';

  -- Al otro día ya puede mandar otra.
  perform pg_temp.ya_es_otro_dia('a');
  r := app.atencion_queja(k, m, d, 'Tampoco hoy', hoy);
  assert r ->> 'estado' = 'listo', r::text;
  q := (r ->> 'id')::uuid;
  qh := (select id from public.atencion_quejas where persona_id = h);

  -- Lo que lee el paciente: al entrar, nada; de la que mandó, ni su folio.
  r := app.atencion_inicio(k, m);
  assert (select array_agg(y order by y) from jsonb_object_keys(r) y)
    = '{abre,cerrados,cirugia,comprobantes,config,conocido,cupo,dados,hoy,medicos,mensaje,nombre,paso,piso,quedan,quitado,respuesta,telefono,textos,turno}', 'nada de su queja: ' || r;
  r := app.atencion_su_queja(k, m, q);
  assert (select array_agg(y order by y) from jsonb_object_keys(r) y) = '{cambio,id,medico,version_clave}' and r -> 'cambio' = 'false' and r -> 'version_clave' = 'null', r::text;
  assert app.atencion_su_queja(k, h, q) is null and app.atencion_su_queja(kb, m, q) is null and app.atencion_su_queja(kb, mb, q) is null
    and app.atencion_su_queja(pg_temp.canal('e'), m, q) is null, 'la de otro, no';

  -- La solicitud de cambio: solo de una queja suya, y ya hecha no cambia.
  assert pg_temp.error_de(format('select app.atencion_cambio_de_medico(%L, %L, %L, '''', %L, 1)', k, m, q, x)) = '22023';
  assert pg_temp.error_de(format('select app.atencion_cambio_de_medico(%L, %L, %L, ''Otra opinión'', %L, 1)', k, h, q, x)) = '22023', 'la queja de otro, no';
  assert pg_temp.error_de(format('select app.atencion_cambio_de_medico(%L, %L, %L, ''Otra opinión'', %L, 1)', kb, mb, q, x)) = '22023', 'ni la de otro hospital';
  assert app.atencion_cambio_de_medico(kb, m, q, 'Otra opinión', x, 1) is null and app.atencion_turno_queja(kb, m, q) is null;
  assert app.atencion_cambio_de_medico(k, m, q, ' Quiero otra opinión ', x, 1) = '{"estado": "listo"}';
  assert app.atencion_cambio_de_medico(k, m, q, 'Otra cosa', sha256('otra'), 1) = '{"estado": "listo"}';
  r := app.atencion_su_queja(k, m, q);
  assert r -> 'cambio' = 'true' and r -> 'version_clave' = '1', r::text;
  r := app.atencion_documento(x, '10.0.0.1');
  assert (select array_agg(y order by y) from jsonb_object_keys(r -> 'documento') y) = '{a,agregado,anio,de,detalle,empresa,fecha,medico,nss,numero,paciente,tipo,vence}', r::text;
  assert r -> 'documento' ->> 'tipo' = 'cambio' and r -> 'documento' ->> 'detalle' = 'Quiero otra opinión' and r -> 'documento' ->> 'numero' = '3'
     and r::text not like '%Tampoco hoy%', 'la solicitud no enseña la queja: ' || r;
  assert app.atencion_documento(sha256('otra'), '10.0.0.1') = '{"estado": "no_disponible"}';

  -- Hablar con el jefe: un solo turno, y no hay para el que sigue.
  assert pg_temp.error_de(format('select app.atencion_turno_queja(%L, %L, %L)', k, h, q)) = '22023', 'por la queja de otro, no';
  assert app.atencion_turno_queja(k, m, q) ->> 'turno' = '1' and app.atencion_turno_queja(k, m, q) ->> 'turno' = '1';
  assert app.atencion_turno_queja(k, h, qh) = '{"estado": "listo", "turno": null}';
  assert (select array_agg(c.queja_id) = array[q] and bool_and(c.turno_id is not null) from public.atencion_casos c), 'solo la que sacó turno';

  -- El folio empieza cada año.
  update public.atencion_quejas set anio = anio + 1, fecha = fecha - 100 where servicio_id = pg_temp.id_de('b');
  assert app.atencion_queja(kb, mb, pg_temp.medico('b'), 'Otra', pg_temp.hoy('b')) ->> 'estado' = 'listo';
  assert (select array_agg(numero) = '{1,1}' from public.atencion_quejas where servicio_id = pg_temp.id_de('b'));
end $$;

-- ── El jefe ────────────────────────────────────────────────────────────────────
-- Las tres del «a», de este mes: la prueba también corre el día 1.
update public.atencion_quejas set fecha = pg_temp.hoy('a') where servicio_id = pg_temp.id_de('a');
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  r jsonb := app.atencion_del_dia();
  c jsonb := r -> 'turnos' -> 0 -> 'caso';
  q uuid := (r -> 'quejas' -> 'mes' -> 0 ->> 'id')::uuid;
  clave uuid := gen_random_uuid();
  si constant jsonb := '{"descartada": true}';
  no constant jsonb := '{"descartada": false}';
  h text;
begin
  assert c ->> 'motivo' = 'conflicto' and c -> 'queja' ->> 'medico' is not null and c -> 'queja' -> 'cambio' = 'true' and c -> 'queja' ->> 'version_clave' = '1', c::text;
  assert r -> 'casa' = '[]', 'las quejas no se mezclan con los pacientes: ' || (r -> 'casa');
  assert r -> 'quejas' ->> 'total' = '3' and jsonb_array_length(r -> 'quejas' -> 'mes') = 3 and r -> 'quejas' -> 'mes' -> 0 ->> 'motivo' = 'Quiero otra opinión', r::text;
  assert pg_temp.error_de(format('select app.fn_contestar_caso(%L, ''Ya lo vi'')', c ->> 'id')) = '22023', 'una queja no se contesta por escrito';
  assert (select count(*) from public.atencion_quejas) = 3;
  assert pg_temp.error_de('insert into public.atencion_quejas default values') = '42501' and pg_temp.error_de('update public.atencion_quejas set descartada_en = now()') = '42501';
  assert pg_temp.error_de('select app.atencion_queja(''\x00'', null, null, null, null)') = '42501', 'lo público solo lo llama el servidor';

  -- Descartar: sale de la lista y de las cuentas, y no se borra. Repetido, igual.
  assert pg_temp.error_de(format('select app.fn_descartar_queja(%L, null)', q)) = '22023';
  assert app.fn_descartar_queja(q, true, no, clave) = jsonb_build_object('antes', no) and app.fn_descartar_queja(q, true, no, clave) = jsonb_build_object('antes', no);
  r := app.atencion_quejas_del_mes();
  assert r ->> 'total' = '2' and jsonb_array_length(r -> 'mes') = 2 and r::text not like '%' || q || '%', r::text;
  assert (select count(*) = 3 and count(*) filter (where descartada_en is not null and descartada_por is not null) = 1 from public.atencion_quejas);
  -- Deshacer: regresa como estaba.
  assert app.fn_descartar_queja(q, false, si) = jsonb_build_object('antes', si);
  assert app.atencion_quejas_del_mes() -> 'mes' -> 0 ->> 'id' = q::text;
  assert (select descartada_en is null and descartada_por is null from public.atencion_quejas where id = q);
  perform app.fn_descartar_queja(q, true, no);
  -- Ni el otro hospital, ni el otro servicio, ni quien no es jefe.
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    assert pg_temp.error_de(format('select app.fn_descartar_queja(%L, false)', q)) = 'P0002', 'la de otro servicio no existe';
  end loop;
  perform pg_temp.entrar('a', 'residente');
  assert pg_temp.error_de(format('select app.fn_descartar_queja(%L, false)', q)) = '42501', 'solo el jefe';
end $$;
reset role;
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
begin
  -- La descartada sí cuenta para su única del día, su número no se repite y su solicitud sigue abriendo.
  assert (select count(*) from public.atencion_quejas where persona_id = m and descartada_en is not null) = 1;
  update public.atencion_quejas set fecha = fecha - 1 where persona_id = m and descartada_en is null;
  assert app.atencion_queja(k, m, pg_temp.medico('a'), 'Una más', pg_temp.hoy('a')) = '{"estado": "ya"}';
  assert app.atencion_documento(sha256('solicitud'), '10.0.0.1') ->> 'estado' = 'abierta';
  perform pg_temp.ya_es_otro_dia('a');
  assert app.atencion_queja(k, m, pg_temp.medico('a'), 'Una más', pg_temp.hoy('a')) ->> 'estado' = 'listo';
  assert (select max(numero) from public.atencion_quejas where servicio_id = pg_temp.id_de('a')) = 4;
  update public.atencion_quejas set descartada_en = null, descartada_por = null;
end $$;

-- Vencida: ni el código ni el jefe la abren; la queja sigue.
update public.atencion_quejas set fecha = pg_temp.hoy('a') where servicio_id = pg_temp.id_de('a');
update public.atencion_quejas set cambio_fecha = cambio_fecha - 40, cambio_vence = cambio_vence - 40, fecha = fecha - 40 where cambio_motivo is not null;
do $$
declare
  h text;
  r jsonb;
begin
  assert app.atencion_documento(sha256('solicitud'), '10.0.0.1') = '{"estado": "no_disponible"}';
  assert (select bool_and(app.atencion_su_queja(pg_temp.canal('a'), q.persona_id, q.id) -> 'version_clave' = 'null') from public.atencion_quejas q where q.servicio_id = pg_temp.id_de('a'));
  perform pg_temp.entrar('a', 'jefe');
  r := app.atencion_del_dia();
  assert r -> 'turnos' -> 0 -> 'caso' -> 'queja' -> 'version_clave' = 'null' and r -> 'quejas' ->> 'total' = '4' and jsonb_array_length(r -> 'quejas' -> 'mes') = 3, 'solo las del mes: ' || r;
  -- Otro mes: solo las suyas. El que no llega es el de hoy.
  assert r -> 'quejas' = app.atencion_quejas_del_mes() and app.atencion_quejas_del_mes('2200-01-01') = r -> 'quejas';
  r := app.atencion_quejas_del_mes((r -> 'quejas' ->> 'primera')::date);
  assert jsonb_array_length(r -> 'mes') = 1 and r -> 'mes' -> 0 ->> 'motivo' = 'Quiero otra opinión' and r -> 'mes' -> 0 -> 'version_clave' = 'null'
     and left(r ->> 'desde', 7) = left(r -> 'mes' -> 0 ->> 'fecha', 7) and r ->> 'anio' = left(r ->> 'desde', 4), 'las de ese mes: ' || r;
  assert (app.atencion_quejas_del_mes('-infinity') -> 'mes') = '[]';
  -- El otro hospital, el otro servicio y quien no es jefe.
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    execute 'set local role authenticated';
    assert (select count(*) from public.atencion_quejas) = case h when 'b' then 2 else 0 end;
    assert (select count(*) from jsonb_array_elements(app.atencion_del_dia() -> 'quejas' -> 'mes')) = case h when 'b' then 1 else 0 end;
    assert app.atencion_quejas_del_mes((r ->> 'desde')::date) -> 'mes' = '[]', 'las de otro mes de un servicio no las ve otro';
    execute 'reset role';
  end loop;
  perform pg_temp.entrar('a', 'residente');
  execute 'set local role authenticated';
  assert (select count(*) from public.atencion_quejas) = 0, 'solo el jefe';
  assert pg_temp.error_de('select app.atencion_quejas_del_mes()') = '42501';
  execute 'reset role';
end $$;

-- Con turno por otra cosa es el mismo turno, y su queja se queda en Quejas. Si su turno se quedó sin pasar, tampoco se mezcla.
update public.configuracion_servicio set turnos_atencion = turnos_atencion || '{"cupo": 5}';
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
  h uuid := (select id from visto where que = 'hijo');
  q uuid := (select id from public.atencion_quejas where persona_id = m order by numero desc limit 1);
  v_turno text;
  r jsonb;
begin
  perform pg_temp.entrar('a', 'jefe');
  update public.turnos set cerrado_en = now() where servicio_id = pg_temp.id_de('a');
  assert app.atencion_del_dia() -> 'casa' = '[]' and exists (select from public.atencion_casos where persona_id = m and motivo = 'conflicto' and atendido_en is null);
  -- Vuelve otro día por la que mandó después: es su mismo caso, con lo de la nueva.
  v_turno := app.atencion_turno_queja(k, m, q) ->> 'turno';
  assert v_turno = '2' and (select count(*) = 1 and bool_and(queja_id = q and texto = 'Una más') from public.atencion_casos where persona_id = m);
  assert app.atencion_inicio(k, m) -> 'turno' ->> 'numero' = v_turno;

  v_turno := app.atencion_turno_incapacidad(k, h, 'pago') ->> 'turno';
  assert v_turno = '3' and app.atencion_turno_queja(k, h, (select id from public.atencion_quejas where persona_id = h)) ->> 'turno' = v_turno;
  assert (select array_agg(motivo::text) = '{incapacidad}' from public.atencion_casos where persona_id = h);
  r := app.atencion_del_dia();
  assert r -> 'turnos' -> 1 -> 'caso' ->> 'motivo' = 'incapacidad' and r -> 'casa' = '[]' and r -> 'quejas' ->> 'total' = '4', 'la queja no se pierde ni se mezcla: ' || r;
  -- Lo demás sigue igual: uno abierto por motivo, y se contesta por escrito.
  assert app.atencion_escribir(k, h, 'otro', 'Una duda', false) ->> 'estado' = 'listo' and app.atencion_escribir(k, h, 'otro', 'Otra duda', false) ->> 'estado' = 'listo';
  r := app.atencion_del_dia() -> 'casa';
  assert jsonb_array_length(r) = 1 and app.fn_contestar_caso((r -> 0 ->> 'id')::uuid, 'Venga el lunes') = '{"listo": true}';
  assert app.atencion_inicio(k, h) -> 'respuesta' ->> 'texto' = 'Venga el lunes';
end $$;
rollback;
