-- Barrido final de los guiones de concurrencia (f1-endurecer-piso, hallazgo 12 de
-- docs/auditoria/2026-12-01-cierre-piso.md). No es una prueba: bd-local.sh solo corre
-- supabase/tests/*.sql del primer nivel; los guiones .sh lo llaman al limpiar con
--   psql -v unidades='<uuid>,<uuid>' -f supabase/tests/lib/barrer_unidades.sql
--
-- Antes cada guion borraba una lista de tablas escrita a mano (con session_replication_role =
-- replica, sin disparadores ni llaves) y la lista no conocía las tablas nuevas: tras bd:todo
-- quedaban 856 filas de esperas_de_cama (0193) de estancias que ya no existían. Ahora, después de
-- la lista de cada guion, se borra de TODA tabla de public y privado que tenga unidad_id lo que
-- sea de esas unidades, y se comprueba que no quedó nada (si queda, el guion falla).
-- La bitácora (auditoria) la sigue borrando cada guion por cadena de sus servicios.
\set ON_ERROR_STOP 1
select set_config('pruebas.unidades', :'unidades', false);
set session_replication_role = replica;
do $$
declare
  u uuid[] := string_to_array(current_setting('pruebas.unidades'), ',')::uuid[];
  t record;
  quedan text;
  n bigint;
begin
  for t in
    select n.nspname as esquema, c.relname as tabla
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'unidad_id' and not a.attisdropped
     where n.nspname in ('public', 'privado') and c.relkind in ('r', 'p') and c.relname <> 'unidades'
  loop
    execute format('delete from %I.%I where unidad_id = any ($1)', t.esquema, t.tabla) using u;
  end loop;
  delete from public.unidades where id = any (u);

  -- Comprobación: ninguna fila de esas unidades en ninguna tabla.
  for t in
    select n.nspname as esquema, c.relname as tabla
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'unidad_id' and not a.attisdropped
     where n.nspname in ('public', 'privado') and c.relkind in ('r', 'p')
  loop
    execute format('select count(*) from %I.%I where unidad_id = any ($1)', t.esquema, t.tabla) into n using u;
    if n > 0 then
      quedan := concat_ws(', ', quedan, format('%s.%s (%s)', t.esquema, t.tabla, n));
    end if;
  end loop;
  if exists (select from public.unidades where id = any (u)) then
    quedan := concat_ws(', ', quedan, 'public.unidades');
  end if;
  if quedan is not null then
    raise exception 'Quedaron filas de las unidades de la prueba: %', quedan;
  end if;
end $$;
set session_replication_role = origin;
