-- Separación entre hospitales, reglas que se leen del catálogo y del código de cada función. Lo que hoy no cumple va contado, sin
-- decir cuál es: el repositorio es público. Cada número solo baja, salvo lo que de verdad es de todo el hospital o solo del servidor.
-- Si falla, la lista se ve en tu máquina y no se copia a GitHub:
--   PRUEBAS_LISTA=1 psql -d <tu base> -f supabase/tests/1487_separacion_reglas.sql
-- Las que ya vigila 999: columnas de unidad y servicio (17), únicos y claves contra repetidos (18) y políticas (19).
-- La fila de tabla como parámetro, 1317. Las tareas programadas, 1488. Lo que cada función contesta, 1486.
begin;

create temp table esperado (regla text primary key, veces int, dice text not null) on commit drop;
insert into esperado values
  ('sesion', 11, 'una función con permisos propios que la app puede llamar obtiene el servicio de la sesión, ella o una que llama'),
  ('recibe', 10, 'una función con permisos propios que alguien de fuera de la base puede llamar no recibe el servicio ni la unidad'),
  ('llave', 82, 'una llave entre tablas con unidad o servicio los incluye, para que nada apunte a un renglón de otro hospital'),
  ('servicio', 4, 'una tabla con servicio apunta a servicios (servicio_id, unidad_id): el servicio es de esa unidad'),
  ('sin_servicio', null, 'una función compara el servicio de cada tabla que lee o cambia, aunque la busque por su id'),
  ('sin_nada', null, 'y, si es de todo el hospital, compara al menos la unidad');
-- Las dos últimas van por grupo de funciones, no por total: así, arreglar una no tapa que otra nueva falle.
\ir lib/separacion_por_grupo.sql

create function pg_temp.sin_filtro(cuerpo text, out sin_servicio int, out sin_nada int) language sql stable as $f$
  with limpio as (
    select regexp_replace(regexp_replace(lower(cuerpo), '--[^\n]*', '', 'g'), '''[^'']*''', '''''', 'g') as c),
  s as (select n, x from limpio, regexp_split_to_table(c, ';') with ordinality u (x, n)),
  -- Cada mención de una tabla con servicio y cómo se le llama en esa consulta ('' si no tiene alias).
  tablas as (
    select s.n, m.o, case when m.r[2] is null or m.r[2] in ('where', 'set', 'on', 'join', 'left', 'right', 'inner', 'cross', 'full', 'order', 'group', 'limit',
                                            'union', 'for', 'loop', 'then', 'having', 'returning', 'using', 'except', 'window') then '' else m.r[2] end as alias
      from s, regexp_matches(s.x, '(?:\m(?:from|join|update|using|only)\s+|,\s*)(?:public|privado|auditoria)\.(\w+)\M(?!\s*[(%.])(?:\s+(?:as\s+)?(\w+))?', 'g') with ordinality m (r, o)
     where m.r[1] in (select t.relname::text from pg_attribute a join pg_class t on t.oid = a.attrelid
                       where a.attname in ('servicio_id', 'unidad_id') and t.relname <> 'servicios' and not a.attisdropped and t.relkind in ('r', 'p') and t.relnamespace in ('public'::regnamespace, 'privado'::regnamespace, 'auditoria'::regnamespace))),
  -- Cada comparación por servicio o unidad: de qué alias y contra cuál.
  lados as (
    select s.n, case when m.r[3] is null then m.r[2] else 'servicio' end as columna, coalesce(rtrim(m.r[1], '.'), '') as de,
           coalesce(rtrim(m.r[4], '.'), case when m.r[5] is null then '~' else '' end) as con
      from s, regexp_matches(s.x, '(?<![\w.])(\w+\.)?(servicio|unidad)_id\s*(,\s*(?:\w+\.)?(?:servicio|unidad)_id\s*\)\s*)?(?:=|is\s+not\s+distinct\s+from|in\M)\s*\(?\s*(?:(\w+\.)?((?:servicio|unidad)_id\M))?', 'g') m (r)
    union all
    select s.n, m.r[3], coalesce(rtrim(m.r[2], '.'), ''), '~'
      from s, regexp_matches(s.x, '([\w.]+|\))\s*=\s*(\w+\.)?(servicio|unidad)_id\M(?!\s*=)', 'g') m (r)
     where m.r[1] !~ '(^|\.)(servicio|unidad)_id$'),
  pares as (
    select l.n, l.columna, least(l.de, l.con) as menor, greatest(l.de, l.con) as mayor, count(*) as veces from lados l
     where exists (select from tablas t where t.n = l.n and t.alias in (l.de, l.con)) group by 1, 2, 3, 4),
  -- Se cuenta dos veces, por consulta completa y por tabla: una sola no ve el filtro que falta si otra tabla de la consulta tiene uno de más.
  suelta as (
    select n, null::text as alias, count(*) as tablas from tablas group by n
    union all select n, alias, count(*) from tablas group by n, alias),
  atan as (
    select s.n, s.alias, s.tablas, coalesce(sum(x.servicio), 0) as servicio, coalesce(sum(greatest(x.servicio, x.unidad)), 0) as alguna
      from suelta s left join (
        select n, menor, mayor, coalesce(sum(veces) filter (where columna = 'servicio'), 0) as servicio, coalesce(sum(veces) filter (where columna = 'unidad'), 0) as unidad
          from pares group by n, menor, mayor) x on x.n = s.n and (s.alias is null or s.alias in (x.menor, x.mayor))
     group by 1, 2, 3)
  select coalesce(sum(greatest(tablas - servicio, 0)), 0)::int, coalesce(sum(greatest(tablas - alguna, 0)), 0)::int from atan $f$;

create temp view incumplen as
with recursive f as (
  select p.oid, p.proname::text collate "default" as nombre, p.oid::regprocedure::text as firma, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as cuerpo,
         has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute') as de_la_app,
         has_function_privilege('service_role', p.oid, 'execute') as del_servidor,
         exists (select from unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) a (nombre, tipo)
                  where a.nombre ~ '(servicio|unidad|hospital)' and a.nombre !~ 'servicio_hospital' and a.tipo in ('uuid'::regtype, 'uuid[]'::regtype)) as recibe
    from pg_proc p
   where p.pronamespace = 'app'::regnamespace and p.prosecdef and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype),
llama as (
  select distinct f.nombre as quien, m[1] collate "default" as a from f, regexp_matches(f.cuerpo, '\mapp\.(\w+)\s*\(', 'g') m),
de_la_sesion as (
  select unnest(array['servicio_id', 'unidad_id', 'sesion', 'jefe', 'moderador', 'contexto_acceso']) as nombre
  union select l.quien from llama l join de_la_sesion s on s.nombre = l.a),
t as (
  select c.oid, c.relname::text as nombre
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.oid <> all (array['public.servicios', 'public.unidades']::regclass[])
     and exists (select from pg_attribute a where a.attrelid = c.oid and a.attname in ('servicio_id', 'unidad_id') and not a.attisdropped)),
k as (
  select k.oid, k.conrelid, k.confrelid,
         array(select a.attname::text from unnest(k.conkey) with ordinality u (n, o) join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.n order by u.o) as columnas
    from pg_constraint k where k.contype = 'f')
select 'sesion' as regla, firma as objeto, 1 as veces from f where de_la_app and nombre not in (select nombre from de_la_sesion)
union all
select 'recibe', firma, 1 from f where recibe and (de_la_app or del_servidor)
union all
select 'llave', h.nombre || '.' || array_to_string(k.columnas, '+'), 1
  from k join t h on h.oid = k.conrelid join t p on p.oid = k.confrelid
 where array_to_string(k.columnas, ' ') !~ '(servicio|unidad)_id'
   -- Si otra llave a la misma tabla ya une esas columnas con el servicio o la unidad, esta sobra y no estorba.
   and not exists (select from k o where o.conrelid = k.conrelid and o.confrelid = k.confrelid and o.columnas @> k.columnas
                      and o.columnas && array['servicio_id', 'unidad_id'])
union all
select 'servicio', t.nombre, 1 from t
 where not exists (select from k where k.conrelid = t.oid and k.confrelid = 'public.servicios'::regclass and k.columnas @> array['servicio_id', 'unidad_id'])
union all
select z.regla, p.oid::regprocedure::text, z.veces
  from pg_proc p, pg_temp.sin_filtro(coalesce(p.prosrc, '')) f, lateral (values ('sin_servicio', f.sin_servicio), ('sin_nada', f.sin_nada)) z (regla, veces)
 where p.pronamespace = 'app'::regnamespace and p.prokind = 'f' and z.veces > 0;

\getenv lista PRUEBAS_LISTA
\if :{?lista}
select regla, objeto, veces from incumplen order by 1, 2;
\endif

create function pg_temp.contar() returns table (regla text, veces int) language sql as $$
  select e.regla, coalesce(sum(i.veces), 0)::int from esperado e left join incumplen i on i.regla = e.regla group by 1 $$;

-- Cada función cae siempre en el mismo de 64 grupos, según su nombre. `huella` cambia si en el grupo cambia cuál o cuánto.
create temp view por_grupo as
  select lpad(to_hex(get_byte(decode(md5(objeto), 'hex'), 0) % 64), 2, '0') as grupo,
         coalesce(sum(veces) filter (where regla = 'sin_servicio'), 0)::int as sin_servicio, coalesce(sum(veces) filter (where regla = 'sin_nada'), 0)::int as sin_nada,
         left(md5(string_agg(concat_ws(' ', regla, objeto, veces), ',' order by regla collate "C", objeto collate "C")), 6) as huella
    from incumplen where regla in ('sin_servicio', 'sin_nada') group by 1;

do $$
declare v text;
begin
  select string_agg(format('[%s] eran %s y son %s: %s', e.regla, e.veces, c.veces, e.dice), E'\n  ' order by e.regla) into v
    from esperado e join pg_temp.contar() c using (regla) where c.veces > e.veces;
  assert v is null, E'Algo nuevo no cumple una regla de separación:\n  ' || v || E'\nQué hacer: 1) trae develop. 2) En tu máquina, compara la lista con tu migración y sin ella: PRUEBAS_LISTA=1 psql -d <tu base> -f supabase/tests/1487_separacion_reglas.sql (no la copies a GitHub). 3) Si a tu función le falta comparar el servicio, corrígela. Si es de todo el hospital, solo del servidor, o busca por un id ya comprobado del servicio, sube el número en `esperado` y dilo en tu PR.';
  select string_agg(format('[%s] eran %s y son %s', e.regla, e.veces, c.veces), E'\n  ' order by e.regla) into v
    from esperado e join pg_temp.contar() c using (regla) where c.veces < e.veces;
  assert v is null, E'Hay menos por corregir:\n  ' || v || E'\nQué hacer: trae develop y pon el número nuevo en `esperado`, en supabase/tests/1487_separacion_reglas.sql, para que no vuelva a subir.';
  select string_agg(format('  (''%s'', %s, %s, ''%s''),%s', grupo, coalesce(h.sin_servicio, 0), coalesce(h.sin_nada, 0), h.huella,
                           case when h.sin_servicio > e.sin_servicio or h.sin_nada > e.sin_nada then format('  -- eran %s y %s', e.sin_servicio, e.sin_nada) end), E'\n' order by grupo) into v
    from esperado_grupo e full join por_grupo h using (grupo) where (e.sin_servicio, e.sin_nada, e.huella) is distinct from (h.sin_servicio, h.sin_nada, h.huella);
  assert v is null, E'Cambió qué funciones no comparan el servicio (primer número) o ni siquiera la unidad (segundo) de cada tabla que leen o cambian.\nQué hacer: 1) trae develop. 2) En tu máquina, compara la lista con tu migración y sin ella: PRUEBAS_LISTA=1 psql -d <tu base> -f supabase/tests/1487_separacion_reglas.sql (no la copies a GitHub). 3) Si a tu función le falta comparar el servicio, corrígela. Si es de todo el hospital, solo del servidor, o busca por un id ya comprobado del servicio, o si ahora hay menos, pon estos renglones en supabase/tests/lib/separacion_por_grupo.sql; si suben, dilo en tu PR:\n' || v;
end $$;

-- ───────────── Las reglas siguen detectando ─────────────
-- Uno que incumple cada una.
create temp table antes on commit drop as select * from pg_temp.contar();
create function app.zz_sin_sesion() returns int language sql security definer as $$ select 1 $$;
create function app.zz_recibe(p_servicio uuid) returns uuid language sql security definer as $$ select app.servicio_id() $$;
create function app.zz_cumple() returns uuid language sql security definer as $$ select app.exigir_captura() $$;
create function app.zz_sin_filtro(p_cama uuid) returns text language sql security definer as $$
  select c.identificador from public.camas c where c.id = p_cama and app.servicio_id() is not null $$;
grant execute on function app.zz_sin_sesion(), app.zz_recibe(uuid), app.zz_cumple(), app.zz_sin_filtro(uuid) to authenticated;
create table public.zz_suelta (id uuid primary key, unidad_id uuid not null, servicio_id uuid not null, cama_id uuid references public.camas (id));
do $$
declare v text;
begin
  select string_agg(format('%s +%s', a.regla, c.veces - a.veces), ', ' order by a.regla) into v from antes a join pg_temp.contar() c using (regla);
  assert v = 'llave +1, recibe +1, servicio +1, sesion +1, sin_nada +2, sin_servicio +2', 'Las reglas dejaron de detectar lo que incumple a propósito: ' || v;
end $$;

-- Que una deje de incumplir y otra empiece, con el mismo total, también se nota.
do $$
declare
  total int[] := array[(select sum(sin_servicio)::int from por_grupo), (select sum(sin_nada)::int from por_grupo)];
begin
  create temp table grupos_antes on commit drop as select * from por_grupo;
  alter function app.zz_sin_filtro(uuid) rename to zz_la_cambiada;
  assert total = array[(select sum(sin_servicio)::int from por_grupo), (select sum(sin_nada)::int from por_grupo)], 'El total no debía cambiar';
  assert exists (select * from por_grupo except select * from grupos_antes), 'No nota que cambió cuál incumple';
end $$;

-- Quitar un filtro sube la cuenta, esté donde esté: cada consulta, completa y sin el que va entre «».
do $$
declare
  c text;
  completa record;
  sin record;
begin
  foreach c in array array[
    'select 1 from public.camas c where c.id = p and «c.servicio_id = v_servicio»',
    'select 1 from public.camas where id = p and «servicio_id = app.servicio_id()»',
    'select 1 from public.camas c where c.id = p and «(c.servicio_id, c.unidad_id) = (v_servicio, v_unidad)»',
    'select 1 from public.camas c where c.unidad_id = v_unidad and «c.servicio_id = v_servicio»',
    'select 1 from public.salas s where s.id = p and «s.unidad_id = v_unidad»',
    'select 1 from public.camas c where «v_servicio = c.servicio_id»',
    'select 1 from privado.codigos_hospital h where h.revocado_en is null and «h.unidad_id = v_unidad»',
    'update public.camas set orden = 1 where id = p and «servicio_id = v_servicio»',
    'delete from public.camas c using public.estancias e where c.servicio_id = v_servicio and e.id = p and «e.servicio_id = c.servicio_id»',
    'select 1 from public.estancias e join public.pacientes p on p.id = e.paciente_id and p.servicio_id = e.servicio_id where «e.servicio_id = v_servicio»',
    'select 1 from public.estancias e join public.pacientes p on p.id = e.paciente_id and p.servicio_id = v_servicio and p.servicio_id = e.servicio_id
      where e.servicio_id = v_servicio and exists (select from public.camas c where c.id = p and «c.servicio_id = e.servicio_id»)',
    'select (select count(*) from public.camas x where x.servicio_id = v_servicio), (select count(*) from public.estancias x where «x.servicio_id = v_servicio»)'] loop
    completa := pg_temp.sin_filtro(translate(c, '«»', ''));
    sin := pg_temp.sin_filtro(regexp_replace(c, '«.*»', 'true'));
    assert sin.sin_servicio > completa.sin_servicio or sin.sin_nada > completa.sin_nada, 'No nota que falta el filtro en: ' || c;
  end loop;
end $$;
rollback;
