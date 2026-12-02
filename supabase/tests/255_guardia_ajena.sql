-- Pruebas de 0255 (f1-endurecer-piso, hallazgos 13 y 15): app.fn_guardia_activa con una guardia
-- que no es del servicio responde P0002 (antes, «bien» sin hacer nada); la propia sigue
-- funcionando e idempotente. Dos unidades: la guardia de B no cambia. Restos de la entrega
-- documentados.
begin;
-- El cierre se acepta desde las 05:00 del día del relevo (0330). Para cerrar a cualquier hora en
-- esta prueba, la ventana abre «desde siempre» solo dentro de esta transacción (se deshace con el
-- rollback); el horario se prueba en 330_entrega_clinica.sql.
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select '-infinity'::timestamptz
$$;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000255a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000255a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000255b1', '00000000-0000-0000-0000-0000000255a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000255b2', '00000000-0000-0000-0000-0000000255a2', 'Ortopedia B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000255b3', '00000000-0000-0000-0000-0000000255a1', 'Cirugía A', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000255b1', '00000000-0000-0000-0000-0000000255a1'),
  ('00000000-0000-0000-0000-0000000255b2', '00000000-0000-0000-0000-0000000255a2'),
  ('00000000-0000-0000-0000-0000000255b3', '00000000-0000-0000-0000-0000000255a1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000255f1', false), ('00000000-0000-0000-0000-0000000255f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000255e1', '00000000-0000-0000-0000-0000000255a1',
   '00000000-0000-0000-0000-0000000255b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000255f1'),
  ('00000000-0000-0000-0000-0000000255e2', '00000000-0000-0000-0000-0000000255a2',
   '00000000-0000-0000-0000-0000000255b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000255f2');
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000255f2');
select app.fn_guardias_iniciar(array['A', 'B']) is not null;
select pg_temp.como('00000000-0000-0000-0000-0000000255f1');
select app.fn_guardias_iniciar(array['A', 'B', 'C']) is not null;
reset role;
-- Una guardia del otro servicio de la misma unidad (b3), creada como dueño.
insert into public.guardias (unidad_id, servicio_id, nombre)
values ('00000000-0000-0000-0000-0000000255a1', '00000000-0000-0000-0000-0000000255b3', 'X');
create temp table g as
  select (select id from public.guardias where servicio_id = '00000000-0000-0000-0000-0000000255b1' and nombre = 'C') as propia,
         (select id from public.guardias where servicio_id = '00000000-0000-0000-0000-0000000255b2' and nombre = 'B') as de_b,
         (select id from public.guardias where servicio_id = '00000000-0000-0000-0000-0000000255b3') as otro_servicio;
grant select on g to authenticated;
create temp table huella as
  select md5(string_agg(x::text, ',' order by x.id)) as h from public.guardias x
   where x.servicio_id <> '00000000-0000-0000-0000-0000000255b1';
grant select on huella to authenticated;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000255f1');
do $$
begin
  -- Ajenas: P0002 (otra unidad y otro servicio de la misma unidad), activar o desactivar.
  assert pg_temp.error_de(format('select app.fn_guardia_activa(%L, false)', (select de_b from g))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_guardia_activa(%L, true)', (select de_b from g))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_guardia_activa(%L, false)', (select otro_servicio from g))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_guardia_activa(%L, false)', gen_random_uuid())) like 'P0002:%';
  -- La propia: se desactiva, repetir no falla, y se reactiva.
  perform app.fn_guardia_activa((select propia from g), false);
  perform app.fn_guardia_activa((select propia from g), false);
  assert not (select activa from public.guardias where id = (select propia from g));
  perform app.fn_guardia_activa((select propia from g), true);
  assert (select activa from public.guardias where id = (select propia from g));
end $$;
-- Sin papel de jefe: 42501 antes de mirar el id.
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format('select app.fn_guardia_activa(%L, false)', (select de_b from g))) like '42501:%';
end $$;
reset role;
do $$
begin
  assert (select md5(string_agg(x::text, ',' order by x.id)) from public.guardias x
           where x.servicio_id <> '00000000-0000-0000-0000-0000000255b1') = (select h from huella), 'ajenas intactas';
  -- 15: los restos quedan documentados en el catálogo.
  assert col_description('public.entregas_guardia'::regclass,
           (select attnum from pg_attribute where attrelid = 'public.entregas_guardia'::regclass and attname = 'recibe_id'))
         like 'Obsoleta desde 0185%(0255).';
  assert col_description('public.entregas_guardia'::regclass,
           (select attnum from pg_attribute where attrelid = 'public.entregas_guardia'::regclass and attname = 'cierre_fuera_del_relevo'))
         like 'Histórico (0185–0186)%(0255).';
  assert obj_description('app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)'::regprocedure, 'pg_proc')
         like '%solo detectan que el relevo cambió%';
end $$;

rollback;
