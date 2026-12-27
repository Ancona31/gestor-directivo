-- 1388 · Ninguna función de la app cambia o borra filas sin `where`. La API de Supabase lo rechaza (carga `safeupdate`), y
-- estas pruebas no se enteran al llamar a la función: se conectan directo, sin pasar por la API. Por eso se lee el código.
-- La llamada de verdad, por la API, está en e2e/material-excel-api.spec.ts. Si de verdad son todas las filas: `where true`.
begin;

-- Mira cada nivel de paréntesis por separado (ahí van las órdenes de un `with`) y lo que ejecuta un `execute` con el texto
-- escrito ahí mismo, solo o dentro de `format`. No ve el `execute` de una variable ni el texto unido con variables: qué orden
-- resulta solo se sabe al correrla. Tampoco juzga un `format` con %s sin `where`: ahí podría venir.
create function pg_temp.sin_where(p_codigo text) returns setof text language plpgsql as $$
declare
  cambia constant text := '\y(update\s+(only\s+)?[\w."]+(\s+(as\s+)?\w+)?\s+set|delete\s+from)\y';
  t text;
  textos text[];
  niveles text[] := '{}';
  antes text;
  orden text;
  m text[];
  hecho text;
begin
  -- Los comentarios se quitan y cada texto entre comillas queda como su número: '1', '2'…
  select string_agg(case when x.pieza ~ '^(--|/\*)' then ' ' when x.pieza like '''%' then '''' || x.n || '''' else x.pieza end, '' order by x.o),
         array_agg(replace(substr(x.pieza, 2, greatest(length(x.pieza) - 2, 0)), '''''', '''') order by x.o) filter (where x.pieza like '''%')
    into t, textos
    from (select r.y[1] as pieza, r.o, count(*) filter (where r.y[1] like '''%') over (order by r.o) as n
            from regexp_matches(p_codigo, '(--[^\n]*|/\*([^*]|\*+[^*/])*\*+/|''([^'']|'''')*''|[^-/'']+|.)', 'g') with ordinality r (y, o)) x;

  for m in select regexp_matches(t, '\yexecute\s+(format\s*\(\s*)?(''\d+''(\s*\|\|\s*''\d+'')*)(\s*\|\|)?', 'gi') loop
    select string_agg(textos[k[1]::integer], '' order by o) into hecho from regexp_matches(m[2], '\d+', 'g') with ordinality q (k, o);
    if m[4] is null and not (m[1] is not null and hecho ~ '%(\d+\$)?s' and hecho !~* '\ywhere\y') then
      return query select pg_temp.sin_where(case when m[1] is null then hecho else regexp_replace(hecho, '%(\d+\$)?[ILs]', 'x', 'g') end);
    end if;
  end loop;

  loop -- de adentro hacia afuera: el where de una subconsulta no es el de la orden
    antes := t;
    niveles := niveles || array(select y[1] from regexp_matches(t, '\(([^()]*)\)', 'g') y);
    t := regexp_replace(t, '\([^()]*\)', ' ', 'g');
    exit when t = antes;
  end loop;
  foreach orden in array string_to_array(array_to_string(niveles || t, ';'), ';') loop
    if orden ~* cambia and regexp_replace(orden, '^.*?' || cambia, '', 'i') !~* '\ywhere\y' then
      return next btrim(regexp_replace(orden, '\s+', ' ', 'g'));
    end if;
  end loop;
end $$;

-- Las nuestras que la API rechazaría, con su orden.
create function pg_temp.malas(p_esquemas regnamespace[]) returns text language sql as $$
  select string_agg(p.oid::regprocedure || ': ' || left(x, 100), E'\n' order by p.oid::regprocedure::text, x)
    from pg_proc p
    join pg_language l on l.oid = p.prolang and l.lanname in ('plpgsql', 'sql')
    cross join lateral pg_temp.sin_where(p.prosrc) x
   where p.pronamespace = any (p_esquemas) and p.prokind in ('f', 'p')
     and not exists (select from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')
$$;

-- 1. La guarda sí ve lo que busca, y no se confunde.
do $$
declare
  c record;
begin
  for c in select * from (values
      (1, 'update', 'begin update public.x r set a = 1; end'),
      (1, 'delete', 'begin delete from public.x; end'),
      (1, 'where de adentro', 'begin update x set a = (select b from y where y.id = 1); end'),
      (1, 'where en un comentario', E'begin update x set a = 1 -- where\n; end'),
      (1, 'where en un comentario de bloque', E'begin update x set a = 1 /* where\n * id = 1 */; end'),
      (1, 'update en un with', 'with q as (update x set a = 1 returning id) select 1 from q where true'),
      (1, 'delete en un with, con where afuera', 'with q as (delete from x returning id) update y set b = 1 where b = 2'),
      (1, 'el de afuera del with', 'with q as (select 1 from y where true) update x set a = 1'),
      (1, 'execute', 'begin execute ''delete from x''; end'),
      (1, 'execute con el where en un comentario', 'begin execute ''update x set a = 1 /* where */''; end'),
      (1, 'execute en varios renglones', E'begin execute ''update x '' ||\n ''set a = ''''b''''''; end'),
      (1, 'execute de un format', 'begin execute format(''update app.%I set %I = 1'', t, c); end'),
      (1, 'execute con el texto entre signos de pesos', 'begin execute $q$delete from x$q$; end'),
      (0, 'con where', 'begin update x set a = 1 where true; end'),
      (0, 'with con where', 'with q as (update x set a = 1 where id = 2 returning id) select 1 from q'),
      (0, 'execute con where', 'begin execute ''delete from x'' || '' where id = $1'' using v; end'),
      (0, 'format con where', 'begin execute format(''delete from %I where id = $1'', t) using v; end'),
      (0, 'el where puede venir en %s', 'begin execute format(''delete from %I %s'', t, donde); end'),
      (0, 'el where puede venir en una variable', 'begin execute ''delete from x'' || donde; end'),
      (0, 'solo se menciona', E'begin /* delete from x */ raise notice ''delete from x''; -- update x set a = 1\nend'),
      (0, 'comillas en un comentario', E'begin -- it''s\n update x set a = 1 where b = ''--''; end'),
      (0, 'on conflict', 'begin insert into x values (1) on conflict (a) do update set a = 2; end')
    ) v (cuantas, que, codigo) loop
    assert (select count(*) from pg_temp.sin_where(c.codigo)) = c.cuantas, c.que;
  end loop;
end $$;

-- Y con funciones de verdad: nombra a las tres que la API rechazaría y no a la que tiene su where.
create schema prueba_1388;
create function prueba_1388.con_with() returns void language sql as
  'with q as (update public.cirugias set version = version returning id) select from q where true';
create function prueba_1388.con_execute() returns void language plpgsql as
  $f$ begin execute 'delete from public.cirugias'; end $f$;
create function prueba_1388.con_comentario() returns void language plpgsql as
  $f$ begin delete from public.cirugias /* where id is null */; end $f$;
create function prueba_1388.buena() returns void language plpgsql as
  $f$ begin execute 'delete from public.cirugias where false'; end $f$;
do $$
declare
  v text := pg_temp.malas(array['prueba_1388'::regnamespace]);
begin
  assert (select array_agg(split_part(x, '(', 1)) from regexp_split_to_table(v, E'\n') x)
         = '{prueba_1388.con_comentario,prueba_1388.con_execute,prueba_1388.con_with}', v;
end $$;

-- 2. Ninguna función nuestra.
do $$
declare
  malas text := pg_temp.malas(array['app', 'public']::regnamespace[]);
begin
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
