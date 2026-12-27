-- 1448 · Quejas: el folio de cada una, su caso y su turno, la solicitud de cambio de médico con su código y lo que ve el jefe.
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
create function pg_temp.folio(q uuid) returns text language sql security definer as $$ select anio || '-' || numero || '-' || clave from public.atencion_quejas where id = q $$;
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
               ('nadie_e', 'e', 'María Gaviota Luna', 'XAAX900101HYNXXX0'), ('maria_b', 'b', 'María Gaviota Luna', 'XAAX900101HYNXXX0')) v(que, h, nombre, x);

-- ── El paciente ────────────────────────────────────────────────────────────────
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
  h uuid := (select id from visto where que = 'hijo');
  mb uuid := (select id from visto where que = 'maria_b');
  nadie uuid := (select id from visto where que = 'nadie_e');
  d uuid := pg_temp.medico('a');
  x bytea := sha256('solicitud');
  q uuid;
  r jsonb;
  malo text;
begin
  assert pg_temp.error_de(format('select app.atencion_queja(%L, %L, %L, ''No me recibió'')', k, m, d)) = '22023', 'primero, el teléfono';
  perform app.atencion_contacto(k, m, '5550000014', null);
  perform app.atencion_contacto(k, h, '5550000077', null);
  perform app.atencion_contacto(pg_temp.canal('b'), mb, '5550000014', null);
  foreach malo in array array[format('%L, ''''', d), format('%L, %L', d, repeat('x', 601)), 'null, ''No me recibió''', format('%L, ''No me recibió''', pg_temp.medico('b')),
    format('%L, ''No me recibió''', (select id from public.personal where servicio_id = pg_temp.id_de('a') and tipo = 'residente' limit 1))] loop
    assert pg_temp.error_de(format('select app.atencion_queja(%L, %L, %s)', k, m, malo)) = '22023', malo;
  end loop;
  assert pg_temp.error_de(format('select app.atencion_turno_queja(%L, %L, null)', k, m)) = '22023', 'sin queja no hay turno por una queja';
  r := app.atencion_queja(k, m, d, ' No me recibió ');
  assert r ->> 'estado' = 'listo' and r = app.atencion_queja(k, m, d, 'No me recibió') and r ->> 'id' = (select id::text from public.atencion_quejas), r::text;
  assert (select count(*) = 1 and min(numero) = 1 and min(texto) = 'No me recibió' from public.atencion_quejas), 'mandarla dos veces es una sola';
  assert app.atencion_queja(k, h, d, 'Esperé cuatro horas') ->> 'estado' = 'listo';
  assert app.atencion_queja(pg_temp.canal('b'), mb, pg_temp.medico('b'), 'No me recibió') ->> 'estado' = 'listo';
  assert (select array_agg(servicio_id::text || numero order by servicio_id, numero) = (select array_agg(v order by v) from unnest(array[pg_temp.id_de('a')::text || 1, pg_temp.id_de('a')::text || 2, pg_temp.id_de('b')::text || 1]) v)
            from public.atencion_quejas), 'cada servicio cuenta las suyas';
  assert (select count(*) = 2 and bool_and(queja_id is not null and turno_id is null) from public.atencion_casos where motivo = 'conflicto' and servicio_id = pg_temp.id_de('a'));

  -- Otra más: cada una con su caso, y las dos en la cuenta.
  r := app.atencion_queja(k, m, d, 'Tampoco hoy');
  assert r ->> 'estado' = 'listo', r::text;
  q := (r ->> 'id')::uuid;
  assert (select count(*) from public.atencion_quejas where persona_id = m) = 2;
  assert (select array_agg(c.texto order by c.texto) = '{No me recibió,Tampoco hoy}' and count(distinct c.queja_id) = 2 from public.atencion_casos c where persona_id = m);

  -- Lo que lee el paciente.
  r := app.atencion_inicio(k, m);
  assert (select array_agg(y order by y) from jsonb_object_keys(r) y)
    = '{abre,cerrados,cirugia,comprobantes,config,cupo,dados,hoy,medicos,mensaje,nombre,piso,quedan,respuesta,telefono,textos,turno}', 'nada de su queja: ' || r;
  r := app.atencion_su_queja(k, m, q);
  assert (select array_agg(y order by y) from jsonb_object_keys(r) y) = '{anio,cambio,clave,id,medico,numero,respuesta,version_clave}';
  assert r ->> 'numero' = '3' and r -> 'cambio' = 'false' and r -> 'version_clave' = 'null' and r -> 'respuesta' = 'null', r::text;
  assert app.atencion_su_queja(k, h, q) is null and app.atencion_su_queja(pg_temp.canal('b'), m, q) is null and app.atencion_su_queja(pg_temp.canal('b'), mb, q) is null
    and app.atencion_su_queja(pg_temp.canal('e'), m, q) is null, 'la de otro, no';

  -- Volver a verla: con su folio o lo último de él, en mayúsculas o no. El que acierta no gasta intento.
  for i in 1..6 loop
    assert app.atencion_ver_queja(k, m, lower(replace(pg_temp.folio(q), '-', ' '))) ->> 'id' = q::text and app.atencion_ver_queja(k, m, right(pg_temp.folio(q), 4)) ->> 'id' = q::text;
  end loop;
  assert app.atencion_ver_queja(pg_temp.canal('b'), m, pg_temp.folio(q)) is null and app.atencion_ver_queja(pg_temp.canal('e'), m, pg_temp.folio(q)) is null;
  -- Lo que se adivina no alcanza, y a quien no tiene ninguna se le contesta igual. Al sexto intento, ni el bueno.
  foreach malo in array array['2026-3', '', left(pg_temp.folio(q), -1), null, pg_temp.folio((select id from public.atencion_quejas where persona_id = h))] loop
    assert app.atencion_ver_queja(k, m, malo) = '{"estado": "no"}' and app.atencion_ver_queja(pg_temp.canal('e'), nadie, malo) = '{"estado": "no"}', malo;
  end loop;
  assert app.atencion_ver_queja(k, m, pg_temp.folio(q)) = '{"estado": "espera"}' and app.atencion_ver_queja(pg_temp.canal('e'), nadie, 'BBBB') = '{"estado": "espera"}';
  assert app.atencion_ver_queja(k, h, right(pg_temp.folio((select id from public.atencion_quejas where persona_id = h)), 4)) ->> 'estado' = 'listo', 'los intentos de uno no son de otro';

  -- La solicitud de cambio: solo de una queja suya, y ya hecha no cambia.
  assert pg_temp.error_de(format('select app.atencion_cambio_de_medico(%L, %L, %L, '''', %L, 1)', k, m, q, x)) = '22023';
  assert pg_temp.error_de(format('select app.atencion_cambio_de_medico(%L, %L, %L, ''Otra opinión'', %L, 1)', k, h, q, x)) = '22023', 'la queja de otro, no';
  assert pg_temp.error_de(format('select app.atencion_cambio_de_medico(%L, %L, %L, ''Otra opinión'', %L, 1)', pg_temp.canal('b'), mb, q, x)) = '22023', 'ni la de otro hospital';
  assert app.atencion_cambio_de_medico(pg_temp.canal('b'), m, q, 'Otra opinión', x, 1) is null and app.atencion_queja(pg_temp.canal('e'), m, d, 'Una queja') is null
    and app.atencion_turno_queja(pg_temp.canal('b'), m, q) is null, 'por la dirección de otro servicio no es nadie';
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
  assert app.atencion_turno_queja(k, h, (select id from public.atencion_quejas where persona_id = h)) = '{"estado": "listo", "turno": null}';
  assert (select array_agg(c.queja_id) = array[q] from public.atencion_casos c where persona_id = m and turno_id is not null);
  -- Otra queja con ese turno: es el mismo, y queda sin él en la lista del jefe.
  assert app.atencion_turno_queja(k, m, (select id from public.atencion_quejas where persona_id = m and id <> q)) ->> 'turno' = '1';
  assert (select count(*) = 2 and array_agg(c.queja_id) filter (where c.turno_id is not null) = array[q] from public.atencion_casos c where persona_id = m);

  -- El folio empieza cada año.
  update public.atencion_quejas set anio = anio + 1 where servicio_id = pg_temp.id_de('b');
  assert app.atencion_queja(pg_temp.canal('b'), mb, pg_temp.medico('b'), 'Otra') ->> 'estado' = 'listo';
  assert (select array_agg(numero) = '{1,1}' from public.atencion_quejas where servicio_id = pg_temp.id_de('b'));
end $$;

-- ── El jefe ────────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  r jsonb := app.atencion_del_dia();
  c jsonb := r -> 'turnos' -> 0 -> 'caso';
begin
  assert c ->> 'motivo' = 'conflicto' and c -> 'queja' ->> 'medico' is not null and c -> 'queja' -> 'cambio' = 'true' and c -> 'queja' ->> 'version_clave' = '1', c::text;
  assert jsonb_array_length(r -> 'casa') = 2 and r -> 'casa' -> 0 -> 'queja' -> 'cambio' = 'false' and r -> 'casa' -> 1 -> 'queja' -> 'cambio' = 'false';
  assert r -> 'quejas' ->> 'total' = '3' and jsonb_array_length(r -> 'quejas' -> 'mes') = 3 and r -> 'quejas' -> 'mes' -> 0 ->> 'motivo' = 'Quiero otra opinión', r::text;
  assert (select count(*) from public.atencion_quejas) = 3;
  assert pg_temp.error_de('insert into public.atencion_quejas default values') = '42501';
  assert pg_temp.error_de('select app.atencion_ver_queja(''\x00'', null, null)') = '42501', 'lo público solo lo llama el servidor';
end $$;
reset role;

-- Vencida: ni el código ni el jefe la abren; la queja sigue.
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
  assert r -> 'turnos' -> 0 -> 'caso' -> 'queja' -> 'version_clave' = 'null' and r -> 'quejas' ->> 'total' = '3' and jsonb_array_length(r -> 'quejas' -> 'mes') = 2, 'solo las del mes: ' || r;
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
    assert (select count(*) from jsonb_array_elements(app.atencion_del_dia() -> 'quejas' -> 'mes')) = case h when 'b' then 2 else 0 end;
    assert app.atencion_quejas_del_mes((r ->> 'desde')::date) -> 'mes' = '[]', 'las de otro mes de un servicio no las ve otro';
    execute 'reset role';
  end loop;
  perform pg_temp.entrar('a', 'residente');
  execute 'set local role authenticated';
  assert (select count(*) from public.atencion_quejas) = 0, 'solo el jefe';
  assert pg_temp.error_de('select app.atencion_quejas_del_mes()') = '42501';
  execute 'reset role';
end $$;

-- Quien ya tiene turno por otra cosa: es el mismo turno, y su queja sigue en la lista del jefe.
set local session_replication_role = replica;
delete from public.atencion_casos where servicio_id = pg_temp.id_de('a');
delete from public.turnos where servicio_id = pg_temp.id_de('a');
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = turnos_atencion || '{"cupo": 5}';
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
  q uuid := (select id from public.atencion_quejas where persona_id = m order by numero desc limit 1);
  v_turno text := app.atencion_turno_incapacidad(k, m, 'pago') ->> 'turno';
  v1 uuid;
  v2 uuid;
  r jsonb;
begin
  assert v_turno is not null and app.atencion_turno_queja(k, m, q) ->> 'turno' = v_turno and app.atencion_turno_queja(k, m, q) ->> 'turno' = v_turno;
  assert app.atencion_inicio(k, m) -> 'turno' ->> 'numero' = v_turno;
  perform pg_temp.entrar('a', 'jefe');
  r := app.atencion_del_dia();
  assert r -> 'turnos' -> 0 -> 'caso' ->> 'motivo' = 'incapacidad' and jsonb_array_length(r -> 'casa') = 1
     and r -> 'casa' -> 0 ->> 'motivo' = 'conflicto', 'la queja no se esconde: ' || r;
  -- Lo que se le contesta de una queja sale con ella, no al entrar.
  update public.atencion_casos set respuesta = 'Ya hablé con él', respondido_en = now(), respondido_por = (select id from public.personal where servicio_id = pg_temp.id_de('a') limit 1)
   where persona_id = m and motivo = 'conflicto';
  assert app.atencion_inicio(k, m) -> 'respuesta' = 'null' and app.atencion_su_queja(k, m, q) -> 'respuesta' ->> 'texto' = 'Ya hablé con él';
  -- Con dos, cada folio enseña solo lo suyo, se contesten en el orden que sea; y con la primera contestada, se puede volver a pedir turno por ella.
  v1 := (app.atencion_queja(k, m, pg_temp.medico('a'), 'La primera') ->> 'id')::uuid;
  v2 := (app.atencion_queja(k, m, pg_temp.medico('a'), 'La segunda') ->> 'id')::uuid;
  update public.atencion_casos set respuesta = 'A la segunda', respondido_en = now(), respondido_por = (select id from public.personal where servicio_id = pg_temp.id_de('a') limit 1)
   where queja_id = v2;
  assert app.atencion_su_queja(k, m, v1) -> 'respuesta' = 'null' and app.atencion_su_queja(k, m, v2) -> 'respuesta' ->> 'texto' = 'A la segunda'
     and app.atencion_su_queja(k, m, q) -> 'respuesta' ->> 'texto' = 'Ya hablé con él', 'la de otra queja, no';
  update public.atencion_casos set respuesta = 'A la primera', respondido_en = now() + interval '1 day', respondido_por = (select id from public.personal where servicio_id = pg_temp.id_de('a') limit 1)
   where queja_id = v1;
  assert app.atencion_su_queja(k, m, v1) -> 'respuesta' ->> 'texto' = 'A la primera' and app.atencion_su_queja(k, m, v2) -> 'respuesta' ->> 'texto' = 'A la segunda';
  assert app.atencion_turno_queja(k, m, v1) ->> 'turno' = v_turno and app.atencion_su_queja(k, m, v1) -> 'respuesta' ->> 'texto' = 'A la primera';
  -- De lo demás sigue uno abierto por motivo, y los intentos no guardan de quién son.
  assert app.atencion_turno_incapacidad(k, m, 'st2') ->> 'turno' = v_turno and app.atencion_escribir(k, m, 'otro', 'Una duda', false) ->> 'estado' = 'listo'
     and app.atencion_escribir(k, m, 'otro', 'Otra duda', false) ->> 'estado' = 'listo';
  assert (select count(*) filter (where motivo = 'otro') = 1 and count(*) filter (where motivo = 'incapacidad') = 1 from public.atencion_casos where persona_id = m);
  assert not exists (select from privado.limites_intentos where clave like 'atencion:%' and clave !~ '^atencion:[0-9a-f]{64}$');
end $$;
rollback;
