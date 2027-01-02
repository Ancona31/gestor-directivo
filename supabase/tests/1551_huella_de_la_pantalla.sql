-- 1551 · Con qué se pinta la pantalla: la huella de siempre o el cursor, según el interruptor de SU servicio. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql
create function pg_temp.pinta() returns text language plpgsql as $$
declare v text;
begin
  v := app.huella_de_la_pantalla();
  -- El sello y no el cursor entero: otra prueba puede confirmar algo entre las dos consultas.
  return case when split_part(v, '.', 1) = split_part(app.cambios_desde(null) ->> 'cursor', '.', 1) then 'cursor' when v = app.en_vivo_version() then 'huella' else 'otra cosa: ' || v end;
exception when insufficient_privilege then return 'no entra';
end $$;
grant execute on all functions in schema pg_temp to authenticated;
-- Nacen encendidos (1571): aquí se parte de apagado.
delete from privado.lectura_por_cambios;
do $$ begin perform app.leer_por_cambios(pg_temp.id_de('a'), 'piso', true), app.leer_por_cambios(pg_temp.id_de('b'), 'quirofano', true); end $$;
set local role authenticated;
do $$
declare h text; q text;
begin
  foreach q in array array['jefe', 'suplente', 'residente', 'medico_base'] loop
    foreach h in array array['a', 'b', 'e'] loop
      perform pg_temp.entrar(h, q);
      assert pg_temp.pinta() = case h when 'a' then 'cursor' else 'huella' end, format('%s de %s: %s', q, h, pg_temp.pinta());
    end loop;
  end loop;
  -- Quien no es del piso sigue sin entrar.
  foreach q in array array['colegiada', 'proveedor'] loop
    perform pg_temp.entrar('a', q);
    assert pg_temp.pinta() = 'no entra', format('%s: %s', q, pg_temp.pinta());
  end loop;
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
  assert pg_temp.pinta() = 'no entra', 'sin sesión';
end $$;
reset role;
-- En pausa, la de siempre.
do $$
begin
  perform app.pausar_registro(pg_temp.id_de('a')), pg_temp.entrar('a', 'residente');
  assert pg_temp.pinta() = 'huella', 'en pausa: ' || pg_temp.pinta();
  assert not has_function_privilege('anon', 'app.huella_de_la_pantalla()', 'execute') and not has_function_privilege('service_role', 'app.huella_de_la_pantalla()', 'execute');
end $$;
-- Toda tabla que ya avisaba con el camino de antes también se anota en la libreta: ninguna pantalla pierde un aviso al cambiar de camino.
do $$
declare v text;
begin
  select string_agg(distinct t.tgrelid::regclass::text, ', ') into v
    from pg_trigger t join pg_proc p on p.oid = t.tgfoid
   where not t.tgisinternal and p.proname like any (array['en\_vivo\_%', 'quirofano\_avis%'])
     and not exists (select from pg_trigger u join pg_proc q on q.oid = u.tgfoid where u.tgrelid = t.tgrelid and q.proname like 'anotar\_%');
  assert v is null, 'Avisan pero no se anotan: ' || v;
end $$;
-- Solo lo de anotar, como en la 1547: los demás disparadores prohíben o corrigen cambios que aquí no importan.
do $$
declare t record;
begin
  for t in select c.oid::regclass as tabla, array_agg(g.tgname) as anota from pg_class c join pg_trigger g on g.tgrelid = c.oid and g.tgname ~ '^anotar_'
            where c.relnamespace = 'public'::regnamespace group by c.oid loop
    execute format('alter table %s disable trigger all', t.tabla);
    execute (select string_agg(format('alter table %s enable trigger %I', t.tabla, a), '; ') from unnest(t.anota) a);
  end loop;
end $$;

-- Lo que mueve otro servicio del mismo hospital no toca ninguna clase del piso, salvo el acceso a la colegiada. Tabla por tabla.
do $$
declare t text; v text;
begin
  delete from privado.registro_cambios;
  for t in select c.relname from pg_class c join pg_trigger g on g.tgrelid = c.oid and g.tgname = 'anotar_cambiadas' where c.relnamespace = 'public'::regnamespace
            and c.relname not in ('sesiones_dispositivo', 'unidades') order by 1 loop
    execute format('update public.%I set servicio_id = servicio_id where servicio_id = %L', t, pg_temp.id_de('e'));
    select string_agg(distinct clase, ', ') into v from privado.registro_cambios where alcance = 'hospital' and clase not in ('cirugia', 'operado', 'sala', 'junta');
    assert v is null, format('%s anota %s para todo el hospital', t, v);
  end loop;
  assert exists (select from privado.registro_cambios where alcance = 'hospital' and clase in ('cirugia', 'operado') and servicio_id = pg_temp.id_de('e')), 'no movió nada';
  assert not exists (select from privado.registro_cambios where unidad_id <> pg_temp.id_de('a')), 'anotó en el otro hospital';
end $$;

-- Una cirugía propia sin internamiento sí le llega al piso de su servicio, aunque sin decir de quién; y solo a él.
do $$
declare h uuid := pg_temp.id_de('e');
begin
  update public.cirugias set estancia_id = null, origen = 'externa' where servicio_id = h;
  delete from privado.registro_cambios;
  update public.cirugias set servicio_id = servicio_id where servicio_id = h;
  assert (select array_agg(distinct (alcance, servicio_id, sujeto)) from privado.registro_cambios where clase = 'paciente') = array[('servicio'::text, h, h)], 'al piso de su servicio';
end $$;
rollback;
