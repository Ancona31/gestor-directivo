-- 1626 · «Mi paciente está en piso»: quién lo ve, qué dice y qué no, y su turno con el jefe.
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
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.turnos;
delete from privado.atencion_enlaces;
update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA', nss = '1234567890', agregado = '1F1990OR', curp = null, fecha_nacimiento = null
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
delete from public.valoraciones;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":1}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into visto
select que, (app.atencion_entrar(pg_temp.canal(left(que, 1)), nombre, '1234567890', pg_temp.curp(x), '10.0.0.1') ->> 'persona')::uuid
  from (values ('a', 'María Gaviota Luna', 'XAAX900101MYNXXX0'), ('b', 'María Gaviota Luna', 'XAAX900101MYNXXX0'), ('e', 'María Gaviota Luna', 'XAAX900101MYNXXX0'),
               ('a otro', 'Mario Gaviota Luna', 'XAAX900101MYNXXX0')) v(que, nombre, x);

do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'a');
  a uuid := pg_temp.id_de('a');
  r jsonb;
begin
  assert pg_temp.piso('a') = 'null', 'primero, el teléfono';
  assert pg_temp.error_de(format('select app.atencion_turno_piso(%L, %L)', k, m)) = '22023', 'tampoco turno';
  update public.atencion_personas set telefono = '5550000014';
  r := pg_temp.piso('a');
  assert (select array_agg(x order by x) from jsonb_object_keys(r) x) = '{actualizado,estado,faltan,fecha,ya}', r::text;
  assert r ->> 'estado' = 'espera' and r -> 'fecha' = 'null' and r -> 'faltan' = '[]' and r -> 'ya' = '[]', 'con excepción del jefe no le falta, pero tampoco está: ' || r;
  set local session_replication_role = replica;
  delete from public.protocolo_excepciones;
  set local session_replication_role = origin;
  r := pg_temp.piso('a');
  assert r -> 'faltan' = '["lab", "val"]', r::text;
  assert r -> 'ya' = '[]', 'lo que nadie anotó no se da por hecho: ni la radiografía ni el material';
  assert pg_temp.piso('e') = 'null', 'en el otro servicio no está internada';
  assert pg_temp.piso('a otro') = 'null';
  -- La del otro hospital no espera cirugía: solo que está en piso.
  r := pg_temp.piso('b');
  assert r -> 'estado' = 'null' and r -> 'ya' = '[]' and r -> 'faltan' = '[]' and r -> 'fecha' = 'null', r::text;

  -- La hora del último cambio, con la del hospital, y su material.
  update public.estancias set requiere_material = true, actualizado_en = '2026-12-01 13:40+00' where id = a;
  update public.estancias set actualizado_en = now() where id = pg_temp.id_de('b');
  r := pg_temp.piso('a');
  assert r -> 'faltan' ? 'mat' and r ->> 'actualizado' = to_char((select actualizado_en from public.estancias where id = a) at time zone 'America/Mexico_City', 'YYYY-MM-DD HH24:MI'), r::text;
  assert not pg_temp.piso('b') -> 'faltan' ? 'mat';
  update public.estancias set estudios_imagen = '{radiografia}' where id = any (array[a, pg_temp.id_de('b')]);
  assert pg_temp.piso('a') -> 'ya' = '["rx"]' and pg_temp.piso('b') -> 'ya' = '[]';
  insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha) select unidad_id, servicio_id, id, 'vpa', 'apto', current_date from public.estancias where id = a;
  assert pg_temp.piso('a') -> 'ya' = '["rx", "val"]', pg_temp.piso('a')::text;
  insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, nota) select unidad_id, servicio_id, id, 'vpo', 'no_apto', current_date, 'Reservado' from public.estancias where id = a;
  r := pg_temp.piso('a');
  assert r -> 'ya' = '["rx"]' and not r -> 'faltan' ? 'val' and r::text not like '%apto%' and r::text not like '%Reservado%', 'un «no apto» lo dice el médico: ' || r;

  -- El turno: con su paciente en piso; uno solo.
  assert pg_temp.error_de(format('select app.atencion_turno_piso(%L, %L)', pg_temp.canal('e'), (select id from visto where que = 'e'))) = '22023', 'sin paciente en piso, no';
  assert app.atencion_turno_piso(pg_temp.canal('b'), m) is null, 'por la dirección de otro servicio no es nadie';
  assert app.atencion_turno_piso(k, m) ->> 'turno' = '1' and app.atencion_turno_piso(k, m) ->> 'turno' = '1';
  assert (select count(*) = 1 and bool_and(motivo = 'piso' and turno_id is not null and servicio_id = a) from public.atencion_casos), 'dos toques, un caso';

  -- De alta ya no aparece.
  set local session_replication_role = replica;
  update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1] where id = a;
  set local session_replication_role = origin;
  assert pg_temp.piso('a') = 'null' and pg_temp.piso('b') <> 'null';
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
