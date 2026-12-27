-- 1457 · «Suspendidos»: cómo va cada uno, a quién se le puede escribir y que lo escrito le llegue solo a él.
-- Con dos hospitales (a y b) y otro servicio del «a» (e), con la misma paciente en los tres.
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
create temp table visto (que text primary key, id uuid);
grant all on visto to public;
create function pg_temp.entra(h text) returns uuid language sql as $$
  select (app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1234567890',
            'XAAX900101MYNXXX0' || app.digito_verificador_curp('XAAX900101MYNXXX0'), '10.0.0.1') ->> 'persona')::uuid $$;
create function pg_temp.de(h text) returns jsonb language sql as $$
  select app.atencion_inicio(pg_temp.canal(h), id) from visto where que = h $$;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.atencion_fechas_vistas;
delete from public.solicitud_externa_estudios;
delete from privado.atencion_enlaces;
update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA', nss = '1234567890', agregado = '1F1990OR', curp = null, fecha_nacimiento = '1990-01-01'
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.cirugias set paciente_id = pg_temp.id_de('a') where id = pg_temp.id_de('e');
update public.cirugias set estado = 'suspendida', programacion_actual_id = null, origen = 'externa', estancia_id = null, requiere_material = false, prioridad_solicitada = false;
update public.cirugia_suspensiones set tipo = 'suspendida', resuelta_en = null, reprogramada_en_id = null, anulada_en = null, registrada_en = now() - interval '1 hour', faltan = '{laboratorios}';
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1];
update public.solicitudes_externa set labs_fecha = current_date - 5, vpo_fecha = current_date - 5, vpa_fecha = current_date - 5, enviada_el = current_date - 40, retirada_en = null;
set local session_replication_role = origin;
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);

-- ── Sin haber entrado: se ve cómo va, pero no hay a quién escribirle ─────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  x jsonb := app.atencion_suspendidas();
begin
  assert jsonb_array_length(x) = 1 and x -> 0 ->> 'id' = pg_temp.id_de('a')::text, x::text;
  assert (select array_agg(r ->> 'cirugia_id') from jsonb_array_elements(app.cola_suspendidas()) r) = array[x -> 0 ->> 'id'], 'las mismas que Quirófano';
  assert x -> 0 -> 'persona' = 'null' and x -> 0 -> 'telefono' is null, x::text;
  assert x -> 0 -> 'cirugia' ->> 'estado' = 'suspendida' and x -> 0 -> 'cirugia' -> 'faltan' = '["lab"]' and x -> 0 -> 'cirugia' ->> 'medico' is not null
     and x -> 0 -> 'cirugia' ->> 'desde' = (current_date - 40)::text, x::text;
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), null, 'Le llamamos hoy') = '{"otro": true}' and x -> 0 -> 'varios' = 'false';
end $$;
reset role;

-- ── Ya entró ──────────────────────────────────────────────────────────────────
insert into visto select h, pg_temp.entra(h) from unnest(array['a', 'b', 'e']) h;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
begin
  assert app.atencion_suspendidas() -> 0 -> 'persona' = 'null', 'sin teléfono todavía no termina de entrar';
end $$;
reset role;
update public.atencion_personas set telefono = case id when (select id from visto where que = 'a') then '5550000014' else '5550000099' end;

select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  x jsonb := app.atencion_suspendidas() -> 0;
  s text := format('select app.fn_contestar_suspendida(%L, %L, ', pg_temp.id_de('a'), (select id from visto where que = 'a'));
begin
  assert x ->> 'persona' = (select id::text from visto where que = 'a') and x ->> 'telefono' = '5550000014' and x ->> 'id' = pg_temp.id_de('a')::text
     and x -> 'respuesta' = 'null', x::text;
  assert pg_temp.error_de(s || '''no'')') = '22023' and pg_temp.error_de(s || quote_literal(repeat('x', 401)) || ')') = '22023';
  assert pg_temp.error_de(format('select app.fn_contestar_suspendida(%L, null, ''Le llamamos hoy'')', pg_temp.id_de('b'))) = 'P0002', 'la del otro hospital';
  assert pg_temp.error_de(format('select app.fn_contestar_suspendida(%L, null, ''Le llamamos hoy'')', pg_temp.id_de('e'))) = 'P0002', 'la de otro servicio';
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), (select id from visto where que = 'a'), ' Le llamamos hoy ', null, pg_temp.id_de('a', 77)) = '{"listo": true}';
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), (select id from visto where que = 'a'), ' Le llamamos hoy ', null, pg_temp.id_de('a', 77)) -> 'listo' = 'true', 'repetida, no escribe otra';
  x := app.atencion_suspendidas() -> 0;
  assert x ->> 'respuesta' = 'Le llamamos hoy' and x -> 'antes' -> 0 ->> 'acuerdo' = 'Le llamamos hoy', x::text;
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), (select id from visto where que = 'a'), 'Venga mañana', null) = '{"choque": true}', 'ya se le había dicho otra cosa';
end $$;
reset role;
do $$
begin
  assert (select count(*) = 1 and bool_and(servicio_id = pg_temp.id_de('a') and motivo = 'suspendida' and respondido_en is not null) from public.atencion_casos);
  assert pg_temp.de('a') -> 'respuesta' ->> 'texto' = 'Le llamamos hoy' and pg_temp.de('a') -> 'cirugia' ->> 'estado' = 'suspendida';
  assert pg_temp.de('b') -> 'respuesta' = 'null' and pg_temp.de('e') -> 'respuesta' = 'null', 'solo le llega donde se le escribió';
end $$;

-- ── Si coincide más de una persona, no se elige a nadie ───────────────────────
do $$
declare
  v uuid := (app.atencion_entrar(pg_temp.canal('a'), 'Luna María Gaviota', '1234567890', 'XAAX900101MYNXXX1' || app.digito_verificador_curp('XAAX900101MYNXXX1'), '10.0.0.9') ->> 'persona')::uuid;
begin
  insert into visto values ('otra', v);
  assert v <> (select id from visto where que = 'a');
  update public.atencion_personas set telefono = '5550000066' where id = v;
end $$;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  x jsonb := app.atencion_suspendidas() -> 0;
begin
  assert x -> 'persona' = 'null' and x -> 'varios' = 'true' and x -> 'telefono' is null and x -> 'respuesta' = 'null', x::text;
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), (select id from visto where que = 'a'), 'Venga mañana', 'Le llamamos hoy') = '{"otro": true}';
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), (select id from visto where que = 'otra'), 'Venga mañana') = '{"otro": true}';
end $$;
select pg_temp.entrar('b', 'jefe');
do $$ begin assert app.atencion_suspendidas() -> 0 -> 'varios' = 'false', 'en el otro hospital solo entró una'; end $$;
reset role;
do $$
begin
  assert app.atencion_inicio(pg_temp.canal('a'), (select id from visto where que = 'otra')) -> 'respuesta' = 'null' and pg_temp.de('a') -> 'respuesta' ->> 'texto' = 'Le llamamos hoy';
  delete from public.atencion_personas where id = (select id from visto where que = 'otra');
end $$;

-- Lo que se dijo de otra cirugía suya no cuenta para esta.
update public.atencion_casos set cirugia_id = null;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$ begin assert app.atencion_suspendidas() -> 0 -> 'respuesta' = 'null' and app.atencion_suspendidas() -> 0 ->> 'telefono' = '5550000014'; end $$;
reset role;
update public.atencion_casos set cirugia_id = pg_temp.id_de('a');

-- ── La estancia de esa cirugía terminó en traslado y volvió a internarse: de esa no se contesta lo de la nueva ──
savepoint traslado;
set local session_replication_role = replica;
update public.estancias set paciente_id = pg_temp.id_de('a'), egreso_tipo = 'traslado', invalidada_en = null where id = pg_temp.id_de('a');
update public.cirugias set estancia_id = pg_temp.id_de('a') where id = pg_temp.id_de('a');
update public.estancias set servicio_id = pg_temp.id_de('a'), paciente_id = pg_temp.id_de('a'), egreso_en = null, egreso_tipo = null, invalidada_en = null, estado = 'recien_ingresado' where id = pg_temp.id_de('e');
set local session_replication_role = origin;
do $$
declare
  p public.atencion_personas;
begin
  select x.* into p from public.atencion_personas x where x.id = (select id from visto where que = 'a');
  assert app.atencion_cirugia_de(p) ->> 'id' = pg_temp.id_de('e')::text, app.atencion_cirugia_de(p)::text;
  assert app.atencion_cirugia_de(p, pg_temp.id_de('a')) is null, app.atencion_cirugia_de(p, pg_temp.id_de('a'))::text;
end $$;
rollback to traslado;

-- ── Falleció con otro expediente suyo: ni cómo va, ni su contacto, ni se le escribe ──
savepoint defuncion;
set local session_replication_role = replica;
update public.pacientes o set unidad_id = x.unidad_id, nombre_completo = x.nombre_completo, nss = x.nss, agregado = '1F1990PE', curp = null, fecha_nacimiento = '1990-01-01', fusionado_en_id = null
  from public.pacientes x where x.id = pg_temp.id_de('a') and o.id = pg_temp.id_de('e');
set local session_replication_role = origin;
select pg_temp.entrar('a', 'jefe');
do $$
declare x jsonb := app.atencion_suspendidas() -> 0;
begin
  assert x -> 'cirugia' ->> 'estado' = 'suspendida' and x ->> 'telefono' = '5550000014', 'con dos expedientes y vivo, igual que antes: ' || x;
  set local session_replication_role = replica;
  update public.estancias set unidad_id = pg_temp.id_de('a'), paciente_id = pg_temp.id_de('e'), invalidada_en = null, egreso_en = now(), egreso_tipo = 'defuncion' where id = pg_temp.id_de('e');
  set local session_replication_role = origin;
  x := app.atencion_suspendidas() -> 0;
  assert x -> 'cirugia' = 'null' and x -> 'persona' = 'null' and x -> 'telefono' is null, x::text;
  assert app.fn_contestar_suspendida(pg_temp.id_de('a'), (select id from visto where que = 'a'), 'Venga mañana', 'Le llamamos hoy') = '{"cerrado": true}', 'no se le escribe';
end $$;
reset role;
rollback to defuncion;

-- ── Falleció: su página no enseña lo de antes, no se le escribe ni saca turno; si se corrige, todo vuelve ──
savepoint cerrada;
set local session_replication_role = replica;
update public.configuracion_servicio set turnos_atencion = '{"dias": [1, 2, 3, 4, 5, 6, 7], "abre": "00:00", "cierra": "24:00", "cupo": 20}';
delete from public.turnos;
delete from public.turnos_jornadas;
set local session_replication_role = origin;
create function pg_temp.escribe(h text) returns jsonb language sql as $$
  select app.atencion_escribir(pg_temp.canal(h), id, 'otro', 'Quiero hablar con el jefe', true) from visto where que = h $$;
create function pg_temp.egresa(tipo text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.estancias set unidad_id = pg_temp.id_de('a'), servicio_id = pg_temp.id_de('a'), paciente_id = pg_temp.id_de('a'), invalidada_en = null, egreso_en = now(), egreso_tipo = tipo::public.tipo_egreso
   where id = pg_temp.id_de('a');
  set local session_replication_role = origin;
end $$;
do $$ begin assert pg_temp.escribe('a') -> 'turno' = '1' and pg_temp.escribe('b') -> 'turno' = '1'; end $$;
insert into visto select 'caso ' || h, c.id from unnest(array['a', 'b']) h join public.atencion_casos c on c.servicio_id = pg_temp.id_de(h) and c.motivo = 'otro';
do $$
declare x jsonb := pg_temp.de('a');
begin
  assert x -> 'turno' ->> 'numero' = '1' and x -> 'respuesta' ->> 'texto' = 'Le llamamos hoy' and x -> 'cirugia' ->> 'estado' = 'suspendida' and x -> 'general' is null, x::text;
  perform pg_temp.egresa('defuncion');
end $$;
do $$
declare x jsonb := pg_temp.de('a');
begin
  assert x -> 'turno' = 'null' and x -> 'respuesta' = 'null' and x -> 'cirugia' = 'null' and x -> 'general' = 'true' and x ->> 'nombre' is not null, x::text;
  x := pg_temp.de('b');
  assert x -> 'turno' ->> 'numero' = '1' and x -> 'cirugia' ->> 'estado' = 'suspendida' and x -> 'general' is null, 'la del otro hospital sigue igual';
  assert pg_temp.error_de('select pg_temp.escribe(''a'')') = '22023', 'ni un asunto nuevo, que el jefe no podría contestar';
  assert app.atencion_turno_incapacidad(pg_temp.canal('a'), (select id from visto where que = 'a'), 'pago') = '{"estado": "listo", "turno": null}';
  assert pg_temp.error_de(format('select app.atencion_quiere_fecha(%L, %L)', pg_temp.canal('a'), (select id from visto where que = 'a'))) = '22023';
end $$;
do $$ begin assert (select count(*) = 1 from public.turnos where servicio_id = pg_temp.id_de('a')); end $$;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
begin
  assert app.fn_contestar_caso((select id from visto where que = 'caso a'), 'Venga mañana') = '{"cerrado": true}';
  assert (select c -> 'caso' -> 'cerrado' = 'true' from jsonb_array_elements(app.atencion_del_dia() -> 'turnos') c) and app.atencion_del_dia() -> 'casa' = '[]';
  assert pg_temp.error_de(format('select app.fn_contestar_caso(%L, ''Venga mañana'')', (select id from visto where que = 'caso b'))) = 'P0002', 'la del otro hospital';
end $$;
reset role;
savepoint ayer;
update public.atencion_casos set turno_id = null where motivo = 'otro';
set local role authenticated;
do $$ begin assert app.atencion_del_dia() -> 'casa' = '[]', 'lo que ya no se puede contestar no se queda en la lista'; end $$;
reset role;
select pg_temp.egresa('alta');
set local role authenticated;
do $$ begin assert jsonb_array_length(app.atencion_del_dia() -> 'casa') = 1, 'corregido, vuelve'; end $$;
reset role;
rollback to ayer;
do $$ begin assert (select count(*) = 1 and min(respuesta) = 'Le llamamos hoy' from public.atencion_casos where respondido_en is not null); end $$;
-- Era un error de captura.
select pg_temp.egresa('alta');
do $$
declare x jsonb := pg_temp.de('a');
begin
  assert x -> 'turno' ->> 'numero' = '1' and x -> 'respuesta' ->> 'texto' = 'Le llamamos hoy' and x -> 'cirugia' ->> 'estado' = 'suspendida' and x -> 'general' is null, x::text;
end $$;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$ begin assert app.fn_contestar_caso((select id from visto where que = 'caso a'), 'Venga mañana') = '{"listo": true}'; end $$;
reset role;
-- Sin CURP ni fecha de nacimiento en el expediente, que es lo de casi todos: también se cierra, si nada lo contradice.
select pg_temp.egresa('defuncion');
create function pg_temp.con_expediente(p_curp text, p_nacio date, p_agregado text) returns boolean language plpgsql as $$
declare p public.atencion_personas;
begin
  set local session_replication_role = replica;
  update public.pacientes set curp = p_curp, fecha_nacimiento = p_nacio, agregado = p_agregado where id = pg_temp.id_de('a');
  set local session_replication_role = origin;
  select * into p from public.atencion_personas where id = (select id from visto where que = 'a');
  return app.atencion_fallecio(p);
end $$;
do $$
declare v_curp text := (select curp from public.atencion_personas where id = (select id from visto where que = 'a'));
begin
  assert pg_temp.con_expediente(null, null, '1F1990OR') and pg_temp.con_expediente(v_curp, null, '1F1960OR');
  assert not pg_temp.con_expediente(null, null, '1F1960OR'), 'se llama igual, pero nació otro año';
  assert not pg_temp.con_expediente(null, null, '1M1990OR'), 'se llama igual, pero es hombre';
  assert not pg_temp.con_expediente(null, '1990-01-02', '1F1990OR'), 'nació otro día';
  assert not pg_temp.con_expediente('XBBX900101MYNXXX0' || app.digito_verificador_curp('XBBX900101MYNXXX0'), '1990-01-01', '1F1990OR'), 'tiene otra CURP';
  perform pg_temp.con_expediente(null, null, '1F1990OR');
end $$;
do $$
declare x jsonb := pg_temp.de('a');
begin
  assert x -> 'turno' = 'null' and x -> 'respuesta' = 'null' and x -> 'cirugia' = 'null' and x -> 'general' = 'true', x::text;
  assert pg_temp.de('b') -> 'general' is null, 'la del otro hospital sigue igual';
  assert pg_temp.error_de('select pg_temp.escribe(''a'')') = '22023';
end $$;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$ begin assert app.fn_contestar_caso((select id from visto where que = 'caso a'), 'Regrese mañana') = '{"cerrado": true}'; end $$;
reset role;
rollback to cerrada;

-- ── Ni el vecino ni quien no es jefe ──────────────────────────────────────────
select pg_temp.entrar('b', 'jefe');
set local role authenticated;
do $$
declare
  x jsonb := app.atencion_suspendidas();
begin
  assert jsonb_array_length(x) = 1 and x -> 0 ->> 'id' = pg_temp.id_de('b')::text and x -> 0 ->> 'telefono' = '5550000099' and x -> 0 -> 'respuesta' = 'null', x::text;
end $$;
reset role;
select pg_temp.entrar('a', 'residente');
set local role authenticated;
do $$
begin
  assert pg_temp.error_de('select app.atencion_suspendidas()') = '42501';
  assert pg_temp.error_de(format('select app.fn_contestar_suspendida(%L, null, ''Le llamamos hoy'')', pg_temp.id_de('a'))) = '42501';
end $$;
reset role;

-- ── Se vuelve a suspender: lo dicho antes ya no cuenta; reprogramada, sale ───
set local session_replication_role = replica;
update public.atencion_casos set respondido_en = now() - interval '2 hours';
set local session_replication_role = origin;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$ begin assert app.atencion_suspendidas() -> 0 -> 'respuesta' = 'null'; end $$;
reset role;
set local session_replication_role = replica;
update public.cirugias set estado = 'en_cola' where id = pg_temp.id_de('a');
set local session_replication_role = origin;
set local role authenticated;
do $$
begin
  assert app.atencion_suspendidas() = '[]';
  assert pg_temp.error_de(format('select app.fn_contestar_suspendida(%L, null, ''Le llamamos hoy'')', pg_temp.id_de('a'))) = 'P0002';
end $$;
reset role;
rollback;
