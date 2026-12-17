-- 1005 · Buscador de diagnósticos CIE-10, etapa 1: más permisivo y mejor ordenado, para todo el
-- catálogo (cualquier especialidad), sin curar palabras a mano.
--
-- Qué cambia (la firma y las columnas de app.buscar_diagnosticos y de
-- app.buscar_diagnosticos_ingreso NO cambian; Quirófano usa la primera tal cual):
--
--  1. Raíz española. Cada palabra escrita se reduce a su raíz (diccionario «spanish» de Postgres,
--     sobre el texto ya sin acentos) y se busca también así:
--       · «todas las palabras» ahora acepta, por palabra, el inicio de palabra de siempre O la misma
--         raíz: «fracturas» = «fractura», «no especificada» = «no especificado», «luxaciones» =
--         «luxación»;
--       · grupo nuevo «trae todas las raíces» (la raíz como inicio de palabra): «apéndice» →
--         «apendicitis». Va después de «todas las palabras» y antes de «solo se parece», y tiene
--         reservados hasta 3 de los 8 lugares para que no lo tape un grupo anterior largo. Solo
--         con raíces de 5 letras o más (las cortas, «man» de «mano», traerían ruido).
--     Columna nueva cat_diagnosticos.busqueda_raices (palabras + raíces) con su índice GIN.
--     Las palabras de una o dos letras que no son la última se buscan enteras («no», «de»), no
--     como inicio: el inicio de «no» toca miles de palabras y era lo más lento.
--  2. Orden:
--       a. dentro de cada grupo bajan «congénit…», «con gangrena» y lo que empieza con «Otros/
--          Otras…», y las descripciones cortas (más genéricas) van antes que las largas; la
--          relevancia se mide con las raíces, así «fracturas» ordena igual que «fractura»;
--       b. si ya hay coincidencias con todas las palabras o todas las raíces, no se rellena con
--          «solo se parece» (fuera colon/colesteatoma de «colles», calcáneo/cóccix de «fx cadera»);
--          la vía de parecido ni se consulta;
--       c. solo en Piso (app.buscar_diagnosticos_ingreso): dentro de cada grupo suben los más usados
--          por el servicio de la sesión en 180 días (el mismo conteo de «Frecuentes»); el servicio
--          sale de app.exigir_captura(), nunca del cliente;
--       d. el envoltorio de Piso ordena explícitamente (antes dependía del plan).
--  3. «Frecuentes» también en «Corregir diagnóstico»: app.diagnosticos_frecuentes_ingreso(), la
--     misma lista que trae app.datos_para_ingreso (que ahora la toma de la misma función interna).
--
-- Varias unidades: el catálogo es global; lo único por servicio es el conteo de frecuencia, que
-- sale de la sesión en la primera línea de cada función expuesta. Probado en
-- supabase/tests/1005_buscador_diagnosticos_raices.sql (dos unidades).

-- pg_trgm cargado antes de crear funciones con «set pg_trgm.…» (Supabase alojado; ver 0989).
do $$
begin
  execute format('select %I.word_similarity(%L, %L)',
                 (select n.nspname from pg_extension x join pg_namespace n on n.oid = x.extnamespace
                   where x.extname = 'pg_trgm'), 'a', 'a');
end $$;

-- ── Raíz de una palabra ya normalizada (minúsculas, sin acentos) ────────────────
-- Las palabras vacías del diccionario («no», «con») no tienen raíz: queda la palabra.
create or replace function app.raiz_busqueda(p text) returns text
language sql immutable parallel safe strict set search_path = pg_catalog, pg_temp as $$
  select coalesce((select min(t.lexeme) from unnest(to_tsvector('spanish'::regconfig, p)) t), p)
$$;

-- ── Columna de palabras + raíces ───────────────────────────────────────────────
alter table public.cat_diagnosticos
  add column busqueda_raices tsvector generated always as (
    to_tsvector('simple'::regconfig, app.texto_de_busqueda(descripcion, sinonimos))
    || to_tsvector('spanish'::regconfig, app.texto_de_busqueda(descripcion, sinonimos))
  ) stored;
create index cat_diagnosticos_busqueda_raices on public.cat_diagnosticos using gin (busqueda_raices);

-- ── Consultas de texto ──────────────────────────────────────────────────────────
-- p_raices = false: «todas las palabras» (por palabra: inicio de la palabra o su misma raíz).
-- p_raices = true:  «todas las raíces» (por palabra: la raíz como inicio, si tiene 5 letras o más).
create or replace function app.tsquery_diagnosticos(q text, p_raices boolean) returns tsquery
language sql immutable parallel safe strict set search_path = pg_catalog, public, pg_temp as $$
  select case when q = '' then null else to_tsquery('simple'::regconfig, string_agg(
    case
      when length(w) <= 2 and o < n then quote_literal(w)
      when p_raices and r <> w and length(r) >= 5 then quote_literal(r) || ':*'
      when r <> w then '(' || quote_literal(w) || ':* | ' || quote_literal(r) || ')'
      else quote_literal(w) || ':*'
    end, ' & ' order by o)) end
    from (select x.w, x.o, count(*) over () as n, app.raiz_busqueda(x.w) as r
            from unnest(string_to_array(q, ' ')) with ordinality x (w, o)
           where x.w <> '') p
$$;

-- Lo que se mide para la relevancia: cada palabra por su raíz (si tiene 5 letras o más).
create or replace function app.texto_raices(q text) returns text
language sql immutable parallel safe strict set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(string_agg(case when length(r) >= 5 then r else w end, ' ' order by o), '')
    from (select x.w, x.o, app.raiz_busqueda(x.w) as r
            from unnest(string_to_array(q, ' ')) with ordinality x (w, o) where x.w <> '') p
$$;

-- ── Conteo de uso del servicio (interna) ────────────────────────────────────────
-- Diagnósticos de las estancias del servicio en 180 días (sin las invalidadas): lo que alimenta
-- «Frecuentes» y el empujón de Piso en la búsqueda. Recibe el servicio de quien la llama, que lo
-- sacó de la sesión; nadie fuera de la base la puede llamar.
create or replace function app.uso_diagnosticos_servicio(p_servicio uuid)
returns table (cie10 text, n bigint)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select e.diagnostico_cie10, count(*)
    from public.estancias e
   where e.servicio_id = p_servicio and e.diagnostico_cie10 is not null
     and e.invalidada_en is null and e.ingreso_en > now() - interval '180 days'
   group by 1
$$;

-- «Frecuentes» (interna): los 7 más usados por el servicio, completados con los de fábrica.
-- Es la regla de app.datos_para_ingreso (0071/0075), ahora en un solo lugar.
create or replace function app.lista_diagnosticos_frecuentes(p_servicio uuid)
returns table (cie10 text, orden bigint)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select t.cie10, min(t.orden) as orden from (
    select u.cie10, row_number() over (order by u.n desc, u.cie10) as orden
      from (select f.cie10, f.n from app.uso_diagnosticos_servicio(p_servicio) f
             order by f.n desc, f.cie10 limit 7) u
    union all
    select f.c, 100 + f.o from unnest(array['S72.0', 'S72.1', 'S52.5', 'S82.8', 'S72.3', 'S82.2', 'S42.2'])
      with ordinality f (c, o)) t
   group by t.cie10 order by min(t.orden) limit 7
$$;

-- ── La búsqueda (interna) ───────────────────────────────────────────────────────
-- p_servicio: el de la sesión (lo pone el envoltorio de Piso) para subir lo más usado; null en
-- la búsqueda general. Grupos, en orden:
--   0. el código tecleado (los válidos primero, en orden de código);
--   1. ortopedia (sinónimos del servicio) con todas las palabras;  2. el resto con todas;
--   3. todas las raíces (ortopedia primero);
--   4. ortopedia que solo se parece;  5. el resto que solo se parece (solo si no hubo 1–3).
-- Dentro de cada grupo: válidos, sin causas externas (V–Y), más usados por el servicio, sin
-- «congénito / con gangrena / Otros…», y por relevancia con un pequeño castigo por largo.
create or replace function app.buscar_diagnosticos_orden(texto text, limite integer, p_servicio uuid)
returns table (cie10 text, descripcion text, region_anatomica public.region_anatomica, relevancia real)
language plpgsql stable
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
set enable_seqscan = off
as $$
declare
  q text := app.normalizar_busqueda(left(texto, 200));
  qr text := app.texto_raices(q);
  tsq_a tsquery := app.tsquery_diagnosticos(q, false);
  tsq_b tsquery := app.tsquery_diagnosticos(q, true);
  codigo text := case when trim(coalesce(texto, '')) ~* '^[a-z][0-9]' then
                   app.normalizar_cie10(split_part(trim(texto), ' ', 1)) end;
  v_lim integer := greatest(1, least(coalesce(limite, 10), 50));
  v_reserva integer := least(3, (greatest(1, least(coalesce(limite, 10), 50)) + 1) / 3);
  v_texto boolean;
begin
  if q = '' then return; end if;
  -- ¿Hay algo con todas las palabras o todas las raíces? Entonces el parecido ni se consulta.
  v_texto := exists (select from public.cat_diagnosticos c where c.busqueda_raices @@ tsq_b)
          or exists (select from public.cat_diagnosticos c where c.busqueda_raices @@ tsq_a);
  return query
    with cand as (
      select x.*,
             (case when x.por_codigo then 2
              else strict_word_similarity(qr, x.busqueda_texto)
                 + case when x.completas then 0.5 else 0 end
                 + 0.2 * similarity(q, x.desc_n) end)::real as relevancia
        from (
      select d.cie10, d.descripcion, d.region_anatomica, d.valido, d.busqueda_texto,
             (codigo is not null and d.cie10 like codigo || '%') as por_codigo,
             d.busqueda_raices @@ tsq_a as completas,
             d.busqueda_raices @@ tsq_b as raices,
             cardinality(d.sinonimos) > 0 as ortopedia,
             d.cie10 ~ '^[V-Y]' as causa_externa,
             lower(app.sin_acentos(d.descripcion)) as desc_n
        from public.cat_diagnosticos d
       where d.cie10 in (
               select c.cie10 from public.cat_diagnosticos c where c.busqueda_raices @@ tsq_a
               union
               select c.cie10 from public.cat_diagnosticos c where c.busqueda_raices @@ tsq_b
               union
               select c.cie10 from public.cat_diagnosticos c where not v_texto and q <% c.busqueda_texto
               union
               select c.cie10 from public.cat_diagnosticos c where codigo is not null and c.cie10 like codigo || '%')
        offset 0) x
    ),
    uso as (
      select u.cie10, u.n from app.uso_diagnosticos_servicio(p_servicio) u where p_servicio is not null
    ),
    ordenado as (
      select c.*,
             case when c.por_codigo then 0
                  when c.completas and c.ortopedia then 1
                  when c.completas then 2
                  when c.raices then 3
                  when c.ortopedia then 4
                  else 5 end as grupo,
             row_number() over (order by
               c.por_codigo desc,
               case when c.por_codigo then 0
                    when c.completas and c.ortopedia then 1
                    when c.completas then 2
                    when c.raices then 3
                    when c.ortopedia then 4
                    else 5 end,
               case when c.raices and not c.completas and not c.por_codigo then not c.ortopedia end,
               c.valido desc,
               c.causa_externa,
               coalesce(u.n, 0) desc,
               case when c.por_codigo or c.ortopedia then false
                    else c.desc_n ~ 'congenit' or c.desc_n ~ '\mcon gangrena' or c.desc_n ~ '^otr[oa]s\M' end,
               case when c.por_codigo then null
                    when c.ortopedia then c.relevancia
                    else c.relevancia - 0.003 * length(c.descripcion) end desc nulls last,
               c.cie10) as pos
        from cand c left join uso u on u.cie10 = c.cie10
    ),
    contado as (
      select o.*,
             count(*) filter (where o.grupo = 0) over () as n_codigo,
             count(*) filter (where o.grupo in (1, 2)) over () as n_completas,
             count(*) filter (where o.grupo = 3) over () as n_raices,
             row_number() over (partition by case when o.grupo in (1, 2) then 1 else o.grupo end
                                order by o.pos) as rn
        from ordenado o
    )
    select k.cie10, k.descripcion, k.region_anatomica, k.relevancia
      from contado k
     where case
             when k.grupo = 0 then true
             -- Todas las palabras: dejan lugar (hasta 3) a las raíces si las hay.
             when k.grupo in (1, 2) then k.rn <= v_lim - least(k.n_raices, v_reserva)
             when k.grupo = 3 then k.rn <= greatest(v_reserva, v_lim - k.n_codigo - k.n_completas)
             -- «Solo se parece» únicamente si no hubo nada mejor.
             else k.n_codigo + k.n_completas + k.n_raices = 0
           end
     order by k.pos
     limit v_lim;
end $$;

-- ── La búsqueda general (Piso y Quirófano): misma firma de siempre ──────────────
create or replace function app.buscar_diagnosticos(texto text, limite integer default 10)
returns table (cie10 text, descripcion text, region_anatomica public.region_anatomica, relevancia real)
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select b.cie10, b.descripcion, b.region_anatomica, b.relevancia
    from app.buscar_diagnosticos_orden(texto, limite, null) with ordinality b (cie10, descripcion, region_anatomica, relevancia, orden)
   order by b.orden
$$;

-- ── Piso: con lateralidad, cirugía mayor y lo más usado por el servicio arriba ──
create or replace function app.buscar_diagnosticos_ingreso(texto text, limite integer default 8)
returns table (cie10 text, descripcion text, admite_lado boolean, mayor boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cfg jsonb := app.config_censo(v_servicio);
begin
  return query
    select b.cie10, b.descripcion, coalesce(d.admite_lado, false),
           app.cie10_en_lista(b.cie10, v_cfg -> 'hb_control_cie10')
      from app.buscar_diagnosticos_orden(texto, limite, v_servicio)
           with ordinality b (cie10, descripcion, region_anatomica, relevancia, orden)
      join public.cat_diagnosticos d on d.cie10 = b.cie10
     order by b.orden;
end $$;

-- ── «Frecuentes» sin escribir (Corregir diagnóstico) ────────────────────────────
create or replace function app.diagnosticos_frecuentes_ingreso()
returns table (cie10 text, descripcion text, admite_lado boolean, mayor boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cfg jsonb := app.config_censo(v_servicio);
begin
  return query
    select d.cie10, d.descripcion, d.admite_lado, app.cie10_en_lista(d.cie10, v_cfg -> 'hb_control_cie10')
      from app.lista_diagnosticos_frecuentes(v_servicio) f
      join public.cat_diagnosticos d on d.cie10 = f.cie10
     order by f.orden;
end $$;

-- ── app.datos_para_ingreso toma «Frecuentes» de la misma función (parche en sitio) ──
do $$
declare
  d text := pg_get_functiondef('app.datos_para_ingreso()'::regprocedure);
  viejo text := $p$'diagnosticos_frecuentes', coalesce\(\(.*?join public\.cat_diagnosticos d on d\.cie10 = f\.cie10\), '\[\]'::jsonb\)$p$;
begin
  if regexp_count(d, viejo) <> 1 then
    raise exception '1005: app.datos_para_ingreso cambió; revisa dónde arma los frecuentes';
  end if;
  execute regexp_replace(d, viejo,
    $n$'diagnosticos_frecuentes', coalesce((
      select jsonb_agg(jsonb_build_object('cie10', d.cie10, 'descripcion', d.descripcion,
                                          'admite_lado', d.admite_lado,
                                          'mayor', app.cie10_en_lista(d.cie10, v_cfg -> 'hb_control_cie10'))
                       order by f.orden)
        from app.lista_diagnosticos_frecuentes(v_servicio) f
        join public.cat_diagnosticos d on d.cie10 = f.cie10), '[]'::jsonb)$n$);
end $$;

-- ── Permisos ────────────────────────────────────────────────────────────────────
-- Internas: solo desde las funciones de la base.
revoke all on function app.raiz_busqueda(text) from public, anon, authenticated, service_role;
revoke all on function app.tsquery_diagnosticos(text, boolean) from public, anon, authenticated, service_role;
revoke all on function app.texto_raices(text) from public, anon, authenticated, service_role;
revoke all on function app.uso_diagnosticos_servicio(uuid) from public, anon, authenticated, service_role;
revoke all on function app.lista_diagnosticos_frecuentes(uuid) from public, anon, authenticated, service_role;
revoke all on function app.buscar_diagnosticos_orden(text, integer, uuid) from public, anon, authenticated, service_role;
-- Expuestas: las de siempre conservan sus permisos (create or replace no los toca).
revoke all on function app.diagnosticos_frecuentes_ingreso() from public, anon, authenticated, service_role;
grant execute on function app.diagnosticos_frecuentes_ingreso() to authenticated;
