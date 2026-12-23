-- Quirófano · Q2C: orden de app.buscar_diagnosticos con la CIE-10 completa (plan técnico §6).
--
-- Función de Piso (0007): misma firma, mismos candidatos y misma columna relevancia (se calcula
-- igual); solo cambia el ORDEN. Va aparte para poder retirarla sin tocar la carga del catálogo.
--
-- Por qué: con 126 diagnósticos todo lo que salía era de ortopedia. Con 14 497, la búsqueda por
-- parecido trae palabras vecinas («colles» ≈ «calles» de los accidentes de tránsito, capítulo XX
-- de causas externas) y categorías de tres caracteres que la DGIS no admite como diagnóstico
-- («S72 Fractura del fémur» antes que «S72.0»). Nada se excluye: el catálogo completo sigue
-- saliendo; solo se ordena en grupos, y dentro de cada grupo por la relevancia de siempre:
--   0. el código tecleado (los válidos primero, en orden de código);
--   1. ortopedia (los 126 con sinónimos del servicio) que trae todas las palabras;
--   2. el resto que trae todas las palabras;
--   3. ortopedia que solo se parece (errores de tecleo);
--   4. el resto que solo se parece.
-- En los grupos 2 y 4 van primero los válidos y al final las causas externas (V a Y).
-- Probado en supabase/tests/880_catalogos_cie.sql: el primer resultado de las búsquedas de
-- ortopedia es el mismo que con el catálogo de 126.
create or replace function app.buscar_diagnosticos(texto text, limite integer default 10)
returns table (cie10 text, descripcion text, region_anatomica public.region_anatomica, relevancia real)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
set enable_seqscan = off
as $$
declare
  q text := app.normalizar_busqueda(left(texto, 200));
  tsq tsquery := app.tsquery_prefijos(q);
  codigo text := case when trim(coalesce(texto, '')) ~* '^[a-z][0-9]' then
                   app.normalizar_cie10(split_part(trim(texto), ' ', 1)) end;
begin
  if q = '' then return; end if;
  return query
    select r.cie10, r.descripcion, r.region_anatomica, r.relevancia
      from (
        select d.cie10, d.descripcion, d.region_anatomica, d.valido,
               (codigo is not null and d.cie10 like codigo || '%') as por_codigo,
               d.busqueda @@ tsq as completas,
               cardinality(d.sinonimos) > 0 as ortopedia,
               d.cie10 ~ '^[V-Y]' as causa_externa,
               (case when codigo is not null and d.cie10 like codigo || '%' then 2
                else strict_word_similarity(q, d.busqueda_texto)
                   + case when d.busqueda @@ tsq then 0.5 else 0 end
                   + 0.2 * similarity(q, lower(app.sin_acentos(d.descripcion))) end)::real as relevancia
          from public.cat_diagnosticos d
         where d.cie10 in (
                 select c.cie10 from public.cat_diagnosticos c where c.busqueda @@ tsq
                 union
                 select c.cie10 from public.cat_diagnosticos c where q <% c.busqueda_texto
                 union
                 select c.cie10 from public.cat_diagnosticos c where codigo is not null and c.cie10 like codigo || '%')
      ) r
     order by r.por_codigo desc,
              case when r.por_codigo then 0
                   when r.completas and r.ortopedia then 1
                   when r.completas then 2
                   when r.ortopedia then 3
                   else 4 end,
              r.valido desc,
              r.causa_externa,
              case when r.por_codigo then null else r.relevancia end desc nulls last,
              r.cie10
     limit greatest(1, least(coalesce(limite, 10), 50));
end $$;
