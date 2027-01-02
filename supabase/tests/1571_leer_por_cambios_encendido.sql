-- 1571 · El registro de cambios nace encendido, servicio por servicio, y se apaga sin tocar al vecino. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql
create function pg_temp.encendidos(p_unidad uuid) returns text language sql as $$
  select string_agg(l.modulo || ' ' || l.activo || ' ' || l.n, ', ' order by l.modulo, l.activo)
    from (select modulo, activo, count(*) as n from privado.lectura_por_cambios where unidad_id = p_unidad group by 1, 2) l
$$;
create function pg_temp.nuevo(p_unidad uuid) returns uuid language sql as $$
  insert into public.servicios (unidad_id, nombre, clave) values (p_unidad, 'Servicio nuevo', 'nuevo') returning id
$$;
do $$
declare
  a uuid := (select unidad_id from public.servicios where id = pg_temp.id_de('a'));
  b uuid := (select unidad_id from public.servicios where id = pg_temp.id_de('b'));
  n_b bigint;
  antes_b text;
  nuevo uuid;
  h text;
begin
  assert a <> b, 'dos hospitales';
  -- La siembra común entra sin disparadores: se encienden uno por uno, como en la migración.
  perform app.leer_por_cambios(s.id, m, true) from public.servicios s, unnest(array['piso', 'quirofano']) m;
  foreach h in array array['a', 'b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    assert app.cambios_de_la_sesion() -> 'modulos' = '["piso", "quirofano"]', h || ': su sesión lee por cambios: ' || (app.cambios_de_la_sesion() ->> 'modulos');
  end loop;

  -- Apagar: el piso, en su servicio; Quirófano, en su hospital. El vecino no se entera.
  antes_b := pg_temp.encendidos(b);
  perform app.leer_por_cambios(pg_temp.id_de('a'), 'piso', false), app.leer_por_cambios(pg_temp.id_de('a'), 'quirofano', false);
  assert pg_temp.encendidos(b) = antes_b, 'el otro hospital sigue igual';
  perform pg_temp.entrar('a', 'jefe');
  assert app.cambios_de_la_sesion() -> 'modulos' = '[]', 'apagado, la sesión lee como antes';
  perform pg_temp.entrar('b', 'jefe');
  assert app.cambios_de_la_sesion() -> 'modulos' = '["piso", "quirofano"]', 'la del otro hospital, no';

  -- Un servicio nuevo nace encendido; en el hospital que apagó Quirófano, sin Quirófano.
  nuevo := pg_temp.nuevo(a);
  assert (select string_agg(modulo || ' ' || activo, ', ' order by modulo) from privado.lectura_por_cambios where servicio_id = nuevo) = 'piso true, quirofano false', 'el nuevo de A';
  nuevo := pg_temp.nuevo(b);
  assert (select string_agg(modulo || ' ' || activo, ', ' order by modulo) from privado.lectura_por_cambios where servicio_id = nuevo) = 'piso true, quirofano true', 'el nuevo de B';
  perform app.leer_por_cambios(pg_temp.id_de('a'), 'quirofano', true);
  assert not exists (select from privado.lectura_por_cambios where unidad_id = a and modulo = 'quirofano' and not activo), 'al encenderlo, todo el hospital otra vez';
end $$;
rollback;
