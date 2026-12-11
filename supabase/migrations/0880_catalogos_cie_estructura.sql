-- Quirófano · Q2C: catálogos CIE-10 y CIE-9 completos (plan técnico §6). Estructura.
--
-- Un solo catálogo para toda la app (decisión de Ángel, 9-dic): la CIE-10 completa entra en el
-- mismo public.cat_diagnosticos que usa Piso, conservando intactos los 126 diagnósticos de
-- ortopedia de 0008 con sus sinónimos; la CIE-9-MC completa entra en una tabla global nueva,
-- public.cat_cie9. Los datos llegan en 0881–0883 (generadas por scripts/cie/generar-migracion.py
-- a partir de los archivos públicos de la DGIS); el orden de app.buscar_diagnosticos se ajusta
-- aparte, en 0885.

-- ── CIE-10: texto oficial y vigencia ─────────────────────────────────────────────
-- descripcion sigue siendo lo que se muestra (la de ortopedia, como la escribió el servicio);
-- descripcion_oficial es el texto de la DGIS; valido = la DGIS lo admite como diagnóstico
-- (las categorías de tres caracteres con subdivisiones no). Los de ortopedia toman el valor de la
-- DGIS al cargarse; el default solo vale para filas que la DGIS no traiga.
alter table public.cat_diagnosticos
  add column descripcion_oficial text,
  add column valido boolean not null default true;

-- ── CIE-9-MC (global) ────────────────────────────────────────────────────────────
-- Código canónico CIE-9: dos posiciones, punto y el resto ("7935" → "79.35", "00A1" → "00.A1").
create or replace function app.normalizar_cie9(t text) returns text
language sql immutable parallel safe strict as $$
  select case when length(c) > 2 then left(c, 2) || '.' || substr(c, 3) else nullif(c, '') end
    from (select upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g')) as c) x
$$;

create table public.cat_cie9 (
  codigo text primary key
    check (codigo = app.normalizar_cie9(codigo) and codigo ~ '^[0-9]{2}(\.[0-9A-Z]{1,2})?$'),
  descripcion text not null check (length(trim(descripcion)) > 0),
  descripcion_oficial text,
  -- Procedimiento de cuatro posiciones con tipo; secciones y categorías son títulos.
  valido boolean not null default true,
  -- Tipo de la DGIS: Q quirúrgico, D diagnóstico, T terapéutico (nulo en los títulos).
  tipo text check (tipo in ('Q', 'D', 'T')),
  -- Solo para un sexo (SEX_TYPE de la DGIS); nulo = ambos. No se usa aún.
  sexo text check (sexo in ('hombre', 'mujer')),
  sinonimos text[] not null default '{}',
  busqueda_texto text generated always as (
    app.texto_de_busqueda(descripcion, sinonimos)
  ) stored,
  busqueda tsvector generated always as (
    to_tsvector('simple'::regconfig, app.texto_de_busqueda(descripcion, sinonimos))
  ) stored,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index cat_cie9_busqueda on public.cat_cie9 using gin (busqueda);
create index cat_cie9_trgm on public.cat_cie9 using gin (busqueda_texto gin_trgm_ops);
create index cat_cie9_codigo on public.cat_cie9 (codigo text_pattern_ops);

create trigger tocar before update on public.cat_cie9
  for each row execute function app.tocar_fila();

-- Como cat_diagnosticos (0009): lo leen el jefe y los ámbitos personal/quirófano; nadie escribe
-- desde la app (solo cambia por migración). Sin auditoría: catálogo global de referencia.
alter table public.cat_cie9 enable row level security;
alter table public.cat_cie9 force row level security;
revoke all on public.cat_cie9 from anon, authenticated, service_role;
grant select on public.cat_cie9 to authenticated;
create policy cie9_leer on public.cat_cie9 for select to authenticated
  using ((select app.ambito()) in ('jefe', 'personal', 'quirofano'));

-- ── Búsqueda de procedimientos CIE-9 ─────────────────────────────────────────────
-- Igual que el buscador de diagnósticos de Piso: todas las palabras como prefijo, sin importar
-- acentos ni orden (tsvector), parecido por trigramas para errores de tecleo, o el código
-- tecleado ("79.35", "7935", "79.3"). Une dos fuentes: primero el catálogo del servicio de la
-- sesión (cat_procedimientos, con el nombre y los sinónimos del servicio y su cie9mc), luego el
-- catálogo global (los del servicio sin cie9mc no salen: aquí se elige un código). Los títulos
-- (no válidos) solo salen si se teclea su código.
-- El servicio sale de la sesión, nunca del cliente. La colegiada (sin servicio) busca solo en el
-- catálogo global; kiosko, pantalla, proveedor y sin sesión no reciben nada.
create or replace function app.buscar_cie9(texto text, limite integer default 8)
returns table (codigo text, descripcion text, procedimiento_id uuid, del_servicio boolean,
               relevancia real)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
set enable_seqscan = off
as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_ambito text := app.ambito();
  q text := app.normalizar_busqueda(left(texto, 200));
  tsq tsquery := app.tsquery_prefijos(q);
  v_codigo text := case when trim(coalesce(texto, '')) ~ '^[0-9]{2}' then
                     app.normalizar_cie9(split_part(trim(texto), ' ', 1)) end;
  v_limite integer := greatest(1, least(coalesce(limite, 8), 50));
begin
  if q = '' or v_ambito is null or v_ambito not in ('jefe', 'personal', 'quirofano', 'colegiada') then
    return;
  end if;
  return query
    with propios as (
      select p.cie9mc as codigo, p.nombre as descripcion, p.id as procedimiento_id, true as del_servicio,
             (case when v_codigo is not null and p.cie9mc like v_codigo || '%' then 2
              else strict_word_similarity(q, p.busqueda_texto)
                 + case when p.busqueda @@ tsq then 0.5 else 0 end
                 + 0.2 * similarity(q, lower(app.sin_acentos(p.nombre))) end)::real as relevancia,
             p.busqueda @@ tsq as completas, true as valido
        from public.cat_procedimientos p
       where p.servicio_id = v_servicio and p.activo and p.cie9mc is not null
         and p.id in (
               select c.id from public.cat_procedimientos c
                where c.servicio_id = v_servicio and c.activo and c.busqueda @@ tsq
               union
               select c.id from public.cat_procedimientos c
                where c.servicio_id = v_servicio and c.activo and q <% c.busqueda_texto
               union
               select c.id from public.cat_procedimientos c
                where c.servicio_id = v_servicio and c.activo and v_codigo is not null
                  and c.cie9mc like v_codigo || '%')
       ),
    globales as (
      select g.codigo, g.descripcion, null::uuid as procedimiento_id, false as del_servicio,
             (case when v_codigo is not null and g.codigo like v_codigo || '%' then 2
              else strict_word_similarity(q, g.busqueda_texto)
                 + case when g.busqueda @@ tsq then 0.5 else 0 end
                 + 0.2 * similarity(q, lower(app.sin_acentos(g.descripcion))) end)::real as relevancia,
             g.busqueda @@ tsq as completas, g.valido
        from public.cat_cie9 g
       where g.codigo in (
               select c.codigo from public.cat_cie9 c where c.valido and c.busqueda @@ tsq
               union
               select c.codigo from public.cat_cie9 c where c.valido and q <% c.busqueda_texto
               union
               select c.codigo from public.cat_cie9 c
                where v_codigo is not null and c.codigo like v_codigo || '%'))
    -- Primero los del servicio; en cada fuente, el código tecleado (válidos primero), luego las
    -- que traen todas las palabras y al final las que solo se parecen.
    select t.codigo, t.descripcion, t.procedimiento_id, t.del_servicio, t.relevancia
      from (select * from propios union all select * from globales) t
     order by t.del_servicio desc,
              (v_codigo is not null and t.codigo like v_codigo || '%') desc,
              t.valido desc, t.completas desc, t.relevancia desc, t.codigo, t.descripcion
     limit v_limite;
end $$;

revoke all on function app.normalizar_cie9(text) from public, anon;
revoke all on function app.buscar_cie9(text, integer) from public, anon;
grant execute on function app.normalizar_cie9(text) to authenticated, service_role;
grant execute on function app.buscar_cie9(text, integer) to authenticated;
