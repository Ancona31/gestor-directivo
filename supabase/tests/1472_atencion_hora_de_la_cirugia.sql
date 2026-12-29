-- 1472 · La fecha probable dice la hora, en la de cada hospital, y el ojito se apaga si cambia. Dos hospitales (a y b) y otro
-- servicio del «a» (e): lo que ve el paciente de uno no enciende ni apaga nada en los demás.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create temp table quien (h text primary key, id uuid);
grant all on quien to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_fechas_vistas;
delete from public.cirugia_suspensiones;
delete from privado.atencion_enlaces;
update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA', nss = '1234567890' where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1];
update public.cirugias set estado = 'programada', programacion_actual_id = id, origen = 'externa', estancia_id = null
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
-- La misma hora de reloj en los dos: 08:00 en cada zona.
update public.programaciones_quirofano g
   set liberada_en = null, liberada_motivo = null, estado = 'programada', autorizacion = null,
       inicio = (current_date + 3 + time '08:00') at time zone app.zona_horaria_servicio(g.servicio_id),
       fin = (current_date + 3 + time '09:00') at time zone app.zona_horaria_servicio(g.servicio_id), fecha = current_date + 3
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
set local session_replication_role = origin;
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into quien
select h, (app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1234567890', x || app.digito_verificador_curp(x), '10.0.0.1', sha256('uno')) ->> 'persona')::uuid
  from unnest(array['a', 'b']) h, (values ('XAAX900101MYNXXX0')) v(x);
update public.atencion_personas set telefono = '5550000014';

create function pg_temp.va(p_h text) returns jsonb language sql as $$
  select app.atencion_inicio(pg_temp.canal(p_h), q.id) -> 'cirugia' from quien q where q.h = p_h $$;
create function pg_temp.vio(p_h text) returns void language sql as $$
  select app.atencion_vio_fecha(pg_temp.canal(p_h), q.id) from quien q where q.h = p_h $$;
create function pg_temp.a_las(p_h text, p_hora time) returns void language sql as $$
  update public.programaciones_quirofano g set inicio = (current_date + 3 + p_hora) at time zone app.zona_horaria_servicio(g.servicio_id),
         fin = (current_date + 3 + p_hora + interval '1 hour') at time zone app.zona_horaria_servicio(g.servicio_id) where g.id = pg_temp.id_de(p_h) $$;
create function pg_temp.ojito(p_h text) returns timestamptz language plpgsql as $$
declare
  v timestamptz;
begin
  perform pg_temp.entrar(p_h, 'residente');
  execute 'set local role authenticated';
  select f.vista_en into v from app.fechas_vistas(array[pg_temp.id_de('a'), pg_temp.id_de('b')]) f;
  execute 'reset role';
  return v;
end $$;

do $$
declare
  primera timestamptz;
begin
  assert (select count(distinct inicio) = 2 from public.programaciones_quirofano where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')])), 'zonas distintas';
  assert pg_temp.va('a') @> '{"estado": "con_fecha", "hora": "08:00"}' and pg_temp.va('b') @> '{"estado": "con_fecha", "hora": "08:00"}', pg_temp.va('a')::text || pg_temp.va('b');

  perform pg_temp.vio('a');
  primera := pg_temp.ojito('a');
  assert primera is not null and pg_temp.ojito('b') is null, 'solo el suyo';
  perform pg_temp.vio('a');
  assert pg_temp.ojito('a') = primera, 'volver a verla no mueve cuándo la vio';
  -- Solo cambia la hora: se apaga, y al verla se enciende.
  perform pg_temp.vio('b');
  perform pg_temp.a_las('a', '10:30');
  assert pg_temp.va('a') ->> 'hora' = '10:30' and pg_temp.va('b') ->> 'hora' = '08:00';
  assert pg_temp.ojito('a') is null and pg_temp.ojito('b') is not null, 'el del vecino sigue';
  -- Regresa a la de antes sin que viera la otra: es la que él sabe.
  perform pg_temp.a_las('a', '08:00');
  assert pg_temp.ojito('a') = primera;
  -- Si sí vio la otra, no.
  perform pg_temp.a_las('a', '10:30');
  perform pg_temp.vio('a');
  assert pg_temp.ojito('a') > primera;
  perform pg_temp.a_las('a', '08:00');
  assert pg_temp.ojito('a') is null, 'lo último que vio fue otra hora';
  perform pg_temp.vio('a');
  assert pg_temp.ojito('a') > primera;
  assert (select count(*) = 2 from public.atencion_fechas_vistas where programacion_id = pg_temp.id_de('a')), 'cada fecha y hora, una vez';
  -- Por la dirección de otro servicio no es nadie.
  assert app.atencion_vio_fecha(pg_temp.canal('e'), (select id from quien where h = 'a')) is null;
end $$;
do $$ begin raise notice '1472: la hora de la cirugía y el ojito ✓'; end $$;
rollback;
