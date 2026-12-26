-- 1388 · Ninguna función de la app cambia o borra filas sin `where`. La API de Supabase lo rechaza (carga `safeupdate`), y
-- estas pruebas no se enteran al llamar a la función: se conectan directo, sin pasar por la API. Por eso se lee el código.
-- La llamada de verdad, por la API, está en e2e/material-excel-api.spec.ts. Si de verdad son todas las filas: `where true`.
begin;

create function pg_temp.sin_where(p_codigo text) returns setof text language plpgsql as $$
declare
  cambia constant text := '\y(update\s+(only\s+)?[\w."]+(\s+(as\s+)?\w+)?\s+set|delete\s+from)\y';
  t text := regexp_replace(p_codigo, '--[^\n]*', '', 'g');
  antes text;
  orden text;
begin
  t := regexp_replace(t, '''([^'']|'''')*''', '''''', 'g');
  loop -- de adentro hacia afuera: el where de una subconsulta no es el de la orden
    antes := t;
    t := regexp_replace(t, '\([^()]*\)', ' ', 'g');
    exit when t = antes;
  end loop;
  foreach orden in array string_to_array(t, ';') loop
    if orden ~* cambia and regexp_replace(orden, '^.*?' || cambia, '', 'i') !~* '\ywhere\y' then
      return next btrim(regexp_replace(orden, '\s+', ' ', 'g'));
    end if;
  end loop;
end $$;

-- 1. La guarda sí ve lo que busca, y no se confunde.
do $$
begin
  assert (select count(*) from pg_temp.sin_where('begin update public.x r set a = 1; end')) = 1, 'update';
  assert (select count(*) from pg_temp.sin_where('begin delete from public.x; end')) = 1, 'delete';
  assert (select count(*) from pg_temp.sin_where('begin update x set a = (select b from y where y.id = 1); end')) = 1, 'where de adentro';
  assert (select count(*) from pg_temp.sin_where('begin update x set a = 1 -- where' || E'\n' || '; end')) = 1, 'where en un comentario';
  assert (select count(*) from pg_temp.sin_where('begin update x set a = 1 where true; end')) = 0, 'con where';
  assert (select count(*) from pg_temp.sin_where('begin insert into x values (1) on conflict (a) do update set a = 2; end')) = 0, 'on conflict';
end $$;

-- 2. Ninguna función nuestra.
do $$
declare
  malas text;
begin
  select string_agg(p.oid::regprocedure || ': ' || left(x, 100), E'\n') into malas
    from pg_proc p
    join pg_language l on l.oid = p.prolang and l.lanname in ('plpgsql', 'sql')
    cross join lateral pg_temp.sin_where(p.prosrc) x
   where p.pronamespace in ('app'::regnamespace, 'public'::regnamespace) and p.prokind in ('f', 'p')
     and not exists (select from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e');
  assert malas is null, E'La API de Supabase las rechaza; ponles where:\n' || malas;
end $$;

-- 3. Sigue siendo interna.
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    assert not has_function_privilege(r, 'app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)', 'execute'), r;
  end loop;
end $$;

rollback;
