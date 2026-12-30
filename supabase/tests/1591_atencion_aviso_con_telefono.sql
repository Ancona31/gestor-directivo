-- 1591 · El aviso del teléfono, solo si la solicitud trae uno. Dos hospitales: el teléfono de uno no cuenta en el otro.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create temp table quien (h text primary key, id uuid);
set local session_replication_role = replica;
delete from privado.atencion_enlaces;
update public.pacientes set nombre_completo = 'GAVIOTA LUNA MARÍA', nss = '1234567890' where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1];
update public.cirugias set estado = 'en_cola', programacion_actual_id = null, origen = 'externa', estancia_id = null
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.solicitudes_externa set retirada_en = null, telefono_contacto = null, telefono_contacto_2 = null;
set local session_replication_role = origin;
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into quien
select h, (app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1234567890', x || app.digito_verificador_curp(x), '10.0.0.1', sha256('uno')) ->> 'persona')::uuid
  from unnest(array['a', 'b']) h, (values ('XAAX900101MYNXXX0')) v(x);
update public.atencion_personas set telefono = '5550000014';
create function pg_temp.va(p_h text) returns jsonb language sql as $$
  select app.atencion_inicio(pg_temp.canal(p_h), q.id) -> 'cirugia' from quien q where q.h = p_h $$;

do $$
begin
  assert pg_temp.va('a') -> 'llamar' = 'false' and pg_temp.va('b') -> 'llamar' = 'false', 'el que dejó en la página no cuenta: ' || pg_temp.va('a')::text;
  update public.solicitudes_externa set telefono_contacto = '5550000015' where servicio_id = pg_temp.id_de('a');
  assert pg_temp.va('a') -> 'llamar' = 'true' and pg_temp.va('b') -> 'llamar' = 'false', 'solo la suya';
  assert pg_temp.va('a')::text !~ '555000001', 'no dice cuál: ' || pg_temp.va('a')::text;
end $$;
do $$ begin raise notice '1591: aviso con teléfono ✓'; end $$;
rollback;
