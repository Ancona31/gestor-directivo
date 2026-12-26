-- 1485: la clave contra repetidos de la bandeja de salida vale dentro de su servicio.
begin;

insert into public.unidades (id, nombre) values
  ('14850000-0000-4000-8000-00000000000a', 'Hospital A de prueba'),
  ('14850000-0000-4000-8000-00000000000b', 'Hospital B de prueba');
insert into public.servicios (id, unidad_id, clave, nombre) values
  ('14850000-0000-4000-8000-0000000000a1', '14850000-0000-4000-8000-00000000000a', 'prueba-1485', 'Servicio A'),
  ('14850000-0000-4000-8000-0000000000a2', '14850000-0000-4000-8000-00000000000a', 'prueba-1485-2', 'Otro servicio de A'),
  ('14850000-0000-4000-8000-0000000000b1', '14850000-0000-4000-8000-00000000000b', 'prueba-1485', 'Servicio B');

create function pg_temp.encolar(p_servicio text, p_folio text) returns uuid language sql as $$
  select app.fn_encolar_mensaje(('14850000-0000-4000-8000-0000000000' || p_servicio)::uuid, 'telegram', 'personal',
                                '14850000-0000-4000-8000-000000000001', 'prueba', jsonb_build_object('folio', p_folio), 'recordatorio-1') $$;

do $$
declare
  a uuid := pg_temp.encolar('a1', 'A-1');
  otro uuid := pg_temp.encolar('a2', 'A2-1');
  b uuid := pg_temp.encolar('b1', 'B-1');
begin
  assert (select count(distinct servicio_id) from public.mensajes_salientes where id in (a, otro, b)) = 3,
    'cada servicio encola el suyo, sea de otro hospital o del mismo';
  assert (select servicio_id = '14850000-0000-4000-8000-0000000000b1' and variables ->> 'folio' = 'B-1' from public.mensajes_salientes where id = b),
    'cada quien recibe el id del suyo';
  assert b = pg_temp.encolar('b1', 'B-2') and otro = pg_temp.encolar('a2', 'A2-2') and a = pg_temp.encolar('a1', 'A-2'),
    'repetida en el mismo servicio: el mismo mensaje';
  assert (select count(*) from public.mensajes_salientes where clave_idempotencia = 'recordatorio-1') = 3, 'y no se reencola';
  begin
    perform pg_temp.encolar('ff', 'X');
    raise exception 'debió rechazar un servicio que no existe';
  exception when foreign_key_violation then null;
  end;
end $$;
rollback;
