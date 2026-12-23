-- 1302 · Material de osteosíntesis, etapa 1: búsqueda, ficha y edición del catálogo de claves.
-- Origen: docs/especificacion/material-de-osteosintesis.md §1, §5 y §10 («Para el pedido
-- (Quirófano): buscar claves por texto (sin precios)»); plan técnico
-- docs/propuestas/material-plan-tecnico.md §3; maqueta docs/maquetas/material-configuracion.html.
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
-- Lecturas: sesión con servicio y unidad y ámbito jefe, personal o quirófano (médicos de base y
-- residentes buscan y piden). El proveedor, la colegiada, el kiosko y la pantalla reciben 42501.
-- Nada de precios. El nombre corto y los otros nombres EFECTIVOS son los del servicio de la sesión
-- (public.claves_material) si los puso; si no, los de fábrica. Las claves ocultas por el servicio
-- solo las ve la jefatura.
--
--   app.buscar_claves_material(p_texto text, p_categoria text default null,
--                              p_limite integer default 30)                       [authenticated]
--     → table (clave text, nombre_corto text, otros_nombres text[], descripcion text,
--              categoria text, seccion text, region text, tipo text, por_revisar boolean,
--              excluida boolean, oculta boolean, relevancia real)
--     Busca en el lenguaje del médico: nombre corto, otros nombres, descripción oficial y sección
--     del cuadro básico («prótesis de cadera»), sin
--     acentos ni mayúsculas, cada palabra como inicio de palabra («cort» encuentra «cortical») y
--     con un error de dedo (trigramas: «tornilo» encuentra «tornillo»); «4.5» es una sola palabra.
--     Clave con o sin puntos, completa o parcial («899.1808», «0608991808», «1808»). Orden: la clave
--     tecleada primero; luego las que tienen TODAS las palabras en el nombre corto, en el nombre y
--     sus otros nombres, en cualquier parte (con un plus si todas están en su sección); dentro de
--     cada grupo, la que más se parece y el nombre más corto. «tornillo cortical» → los tornillos corticales antes que cualquier otra cosa;
--     «cortical 4.5» → el cortical 4.5 primero. Con p_categoria (una de
--     app.categorias_claves_material) busca solo ahí; sin texto, lista la categoría por nombre.
--     Sin texto ni categoría: nada. p_limite entre 1 y 100 (una categoría cabe entera: la mayor
--     tiene 84). 22023 si la categoría no existe.
--   app.categorias_claves_material() → table (categoria text, orden integer, claves integer)
--     Las 14 categorías en el orden de la maqueta, con su conteo (sin las ocultas, salvo jefatura).
--   app.clave_material(p_clave text)                                                [authenticated]
--     → table (clave text, nombre_corto text, nombre_corto_fabrica text, otros_nombres text[],
--              otros_nombres_fabrica text[], nombre_propio boolean, otros_propios boolean,
--              descripcion text, descripcion_completa text, categoria text, seccion text,
--              subgrupo text, unidad_medida text, pagina integer, region text, tipo text,
--              tornilleria text, por_revisar boolean, nota_nombre text, edicion date,
--              excluida_en date, oculta boolean, version integer, equivalentes jsonb)
--     La ficha de una clave (con o sin puntos). version: la de la fila del servicio, 0 si nunca la
--     tocó (es la que se manda a app.fn_editar_clave_material). equivalentes: arreglo de
--     {clave, nombre_corto} declaradas «la misma pieza» por el servicio, en orden de clave. Cero
--     filas si la clave no existe o está oculta y quien mira no es jefatura.
--
-- Escrituras: solo el jefe titular o el suplente vigente del servicio de la sesión
-- (app.exigir_jefatura_de_material); cualquier otro, 42501.
--   app.fn_editar_clave_material(p_clave text, p_nombre_corto text, p_otros_nombres text[],
--                                p_oculta boolean, p_version integer) → integer   [authenticated]
--     Pone el estado COMPLETO de la clave en el servicio y devuelve su versión nueva.
--     p_nombre_corto nulo o vacío = el de fábrica (2 a 80 letras); p_otros_nombres nulo = los de
--     fábrica, '{}' = ninguno (hasta 20, de 2 a 60 letras, sin repetir sin acentos ni mayúsculas).
--     Lo que queda igual al de fábrica se guarda nulo (así le llegan las correcciones de una
--     edición nueva del catálogo). p_version: la que dio app.clave_material (0 sin fila).
--     Errores: 42501 sin jefatura; 22023 clave inexistente, datos inválidos o nombre corto que ya
--     usa otra clave del servicio («Ese nombre corto ya es de la clave 060.899.0305»); 40001
--     (hint conflicto_version) si alguien la cambió antes.
--   app.fn_marcar_equivalencia(p_clave_a text, p_clave_b text, p_veredicto text) → void
--     [authenticated] 'misma' («Es la misma pieza que…») o 'distinta' (quitarla). Idempotente; el
--     par se guarda ordenado. 42501 sin jefatura; 22023 clave inexistente, la misma clave dos veces
--     o veredicto desconocido.
--
-- Varias unidades: cada función obtiene el servicio y la unidad de la SESIÓN en su primera línea
-- (nunca de un parámetro) y filtra por ellos en cada lectura y escritura de la capa del servicio.

-- ── 1. Piezas internas ───────────────────────────────────────────────────────────────────────────
-- Clave canónica «060.899.1808» desde lo que se teclee con o sin puntos; nula si no son 10 dígitos.
create or replace function app.clave_material_canonica(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when d ~ '^\d{10}$' then substr(d, 1, 3) || '.' || substr(d, 4, 3) || '.' || substr(d, 7, 4) end
    from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') as d) x
$$;

-- Quién puede leer el catálogo: servicio y unidad de la sesión, y si es jefatura. 42501 si no.
create or replace function app.lector_de_material(out servicio uuid, out unidad uuid, out es_jefe boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ambito text := app.ambito();
begin
  servicio := app.servicio_id();
  unidad := app.unidad_id();
  if servicio is null or unidad is null or v_ambito is null
     or v_ambito not in ('jefe', 'personal', 'quirofano') then
    raise exception 'Sin acceso al catálogo de material' using errcode = '42501';
  end if;
  es_jefe := v_ambito = 'jefe';
end $$;

-- El jefe titular o el suplente vigente del servicio de la sesión, o 42501.
create or replace function app.exigir_jefatura_de_material() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefe();
begin
  if v_servicio is null or j.id is null or j.servicio_id <> v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return j;
end $$;

-- ── 2. Lecturas ──────────────────────────────────────────────────────────────────────────────────
create or replace function app.categorias_claves_material()
returns table (categoria text, orden integer, claves integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
begin
  select * into l from app.lector_de_material();
  return query
    select c.nombre, c.n::integer,
           (select count(*)::integer
              from public.claves_material_nacional n
              left join public.claves_material m
                on m.clave = n.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
             where n.categoria = c.nombre and (l.es_jefe or not coalesce(m.oculta, false)))
      from unnest(array[
        'Placas', 'Tornillos y rondanas', 'Clavos intramedulares', 'Agujas, alambres y cable',
        'Fijadores externos', 'Columna', 'Prótesis de cadera', 'Prótesis de rodilla',
        'Prótesis de hombro, codo y pie', 'Prótesis tumoral', 'Cirugía de pie', 'Artroscopia',
        'Injerto y cemento', 'Brocas, fresas y guías']) with ordinality c (nombre, n)
     order by c.n;
end $$;

-- La búsqueda trae «set pg_trgm.word_similarity_threshold»: en el Supabase alojado (sin superusuario)
-- ese parámetro solo se puede fijar con la biblioteca ya cargada en la sesión, así que primero se
-- llama una función de pg_trgm en su esquema (igual que 0989).
do $$
begin
  execute format('select %I.word_similarity(%L, %L)',
                 (select n.nspname from pg_extension x join pg_namespace n on n.oid = x.extnamespace
                   where x.extname = 'pg_trgm'), 'a', 'a');
end $$;

create or replace function app.buscar_claves_material(p_texto text, p_categoria text default null,
                                                      p_limite integer default 30)
returns table (clave text, nombre_corto text, otros_nombres text[], descripcion text,
               categoria text, seccion text, region text, tipo text, por_revisar boolean,
               excluida boolean, oculta boolean, relevancia real)
language plpgsql stable security definer
set search_path = pg_catalog, public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.6
as $$
#variable_conflict use_column
declare
  l record;
  v_texto text := left(coalesce(p_texto, ''), 200);
  q text := app.texto_material(left(coalesce(p_texto, ''), 200));
  palabras text[];
  v_digitos text := regexp_replace(left(coalesce(p_texto, ''), 200), '\D', '', 'g');
  v_es_clave boolean;
  v_limite integer := greatest(1, least(coalesce(p_limite, 30), 100));
begin
  select * into l from app.lector_de_material();
  if p_categoria is not null and not exists (
       select from app.categorias_claves_material() c where c.categoria = p_categoria) then
    raise exception 'Categoría desconocida' using errcode = '22023';
  end if;
  -- Clave tecleada: solo dígitos, puntos, guiones o espacios, y al menos tres dígitos.
  v_es_clave := v_texto ~ '^[\s\d.\-]+$' and length(v_digitos) >= 3;
  palabras := case when q = '' then '{}'::text[] else string_to_array(q, ' ') end;
  if cardinality(palabras) = 0 and not v_es_clave and p_categoria is null then
    return;
  end if;
  return query
    with filas as (
      select n.clave, coalesce(m.nombre_corto, n.nombre_corto) as nombre,
             coalesce(m.otros_nombres, n.otros_nombres) as otros, n.descripcion, n.categoria,
             n.seccion, n.region, n.tipo, n.por_revisar, n.excluida_en is not null as excluida,
             coalesce(m.oculta, false) as oculta,
             case when m.nombre_corto is null then n.texto_nombre else m.texto_nombre end as t_nombre,
             case when m.otros_nombres is null then n.texto_otros else m.texto_otros end as t_otros,
             n.texto_descripcion || ' ' || n.texto_seccion as t_desc, n.texto_seccion as t_seccion,
             v_es_clave and n.clave_digitos like '%' || v_digitos || '%' as por_clave,
             v_es_clave and n.clave_digitos like v_digitos || '%' as clave_inicia
        from public.claves_material_nacional n
        left join public.claves_material m
          on m.clave = n.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
       where (p_categoria is null or n.categoria = p_categoria)
         and (l.es_jefe or not coalesce(m.oculta, false))
    ),
    puntos as (
      select f.*, p.cubre, p.en_nombre, p.en_nombre_u_otros, p.en_todo, p.en_seccion
        from filas f
        cross join lateral (
          select coalesce(avg(greatest(x.mn, 0.9 * x.mo, 0.6 * x.md)), 0)::real as cubre,
                 coalesce(bool_and(x.mn > 0), false) as en_nombre,
                 coalesce(bool_and(greatest(x.mn, x.mo) > 0), false) as en_nombre_u_otros,
                 coalesce(bool_and(greatest(x.mn, x.mo, x.md) > 0), false) as en_todo,
                 coalesce(bool_and(x.ms > 0), false) as en_seccion
            -- Por palabra: 1 si inicia una palabra del texto; 0.7 si se le parece con un error de
            -- dedo (cuatro letras o más, sin números; solo en el nombre y los otros nombres).
            from (select case when position(' ' || w in ' ' || f.t_nombre) > 0 then 1
                              when length(w) >= 4 and w !~ '\d' and w <% f.t_nombre then 0.7
                              else 0 end as mn,
                         case when position(' ' || w in ' ' || f.t_otros) > 0 then 1
                              when length(w) >= 4 and w !~ '\d' and w <% f.t_otros then 0.7
                              else 0 end as mo,
                         case when position(' ' || w in ' ' || f.t_desc) > 0 then 1 else 0 end as md,
                         case when position(' ' || w in ' ' || f.t_seccion) > 0 then 1 else 0 end as ms
                    from unnest(palabras) w) x) p
    )
    select p.clave, p.nombre, p.otros, p.descripcion, p.categoria, p.seccion, p.region, p.tipo,
           p.por_revisar, p.excluida, p.oculta,
           (case when p.por_clave then 10 + case when p.clave_inicia then 1 else 0 end
                 when cardinality(palabras) = 0 then 0
                 else case when p.en_nombre then 3 when p.en_nombre_u_otros then 2
                           when p.en_todo then 1 else 0 end
                      + p.cubre
                      + case when p.en_seccion then 0.5 else 0 end
                      + case when p.t_nombre like palabras[1] || '%' then 0.3 else 0 end
                      + 0.5 * similarity(q, p.t_nombre) end)::real as relevancia
      from puntos p
     where p.por_clave
        or (cardinality(palabras) = 0 and p_categoria is not null and not v_es_clave)
        or (cardinality(palabras) > 0 and (p.en_todo or p.cubre >= 0.5))
     order by relevancia desc, length(p.nombre), p.nombre, p.clave
     limit v_limite;
end $$;

create or replace function app.clave_material(p_clave text)
returns table (clave text, nombre_corto text, nombre_corto_fabrica text, otros_nombres text[],
               otros_nombres_fabrica text[], nombre_propio boolean, otros_propios boolean,
               descripcion text, descripcion_completa text, categoria text, seccion text,
               subgrupo text, unidad_medida text, pagina integer, region text, tipo text,
               tornilleria text, por_revisar boolean, nota_nombre text, edicion date,
               excluida_en date, oculta boolean, version integer, equivalentes jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
  v_clave text := app.clave_material_canonica(p_clave);
begin
  select * into l from app.lector_de_material();
  return query
    select n.clave, coalesce(m.nombre_corto, n.nombre_corto), n.nombre_corto,
           coalesce(m.otros_nombres, n.otros_nombres), n.otros_nombres,
           m.nombre_corto is not null, m.otros_nombres is not null,
           n.descripcion, n.descripcion_completa, n.categoria, n.seccion, n.subgrupo,
           n.unidad_medida, n.pagina::integer, n.region, n.tipo, n.tornilleria, n.por_revisar,
           n.nota_nombre, n.edicion, n.excluida_en, coalesce(m.oculta, false),
           coalesce(m.version, 0),
           coalesce((select jsonb_agg(jsonb_build_object(
                               'clave', o.clave,
                               'nombre_corto', coalesce(om.nombre_corto, o.nombre_corto))
                             order by o.clave)
                       from public.claves_equivalentes e
                       join public.claves_material_nacional o
                         on o.clave = case when e.clave_a = n.clave then e.clave_b else e.clave_a end
                       left join public.claves_material om
                         on om.clave = o.clave and om.servicio_id = l.servicio and om.unidad_id = l.unidad
                      where e.servicio_id = l.servicio and e.unidad_id = l.unidad
                        and e.veredicto = 'misma' and n.clave in (e.clave_a, e.clave_b)
                        and (l.es_jefe or not coalesce(om.oculta, false))), '[]'::jsonb)
      from public.claves_material_nacional n
      left join public.claves_material m
        on m.clave = n.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
     where n.clave = v_clave and (l.es_jefe or not coalesce(m.oculta, false));
end $$;

-- ── 3. Escrituras de la jefatura ─────────────────────────────────────────────────────────────────
create or replace function app.fn_editar_clave_material(p_clave text, p_nombre_corto text,
                                                        p_otros_nombres text[], p_oculta boolean,
                                                        p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_clave text := app.clave_material_canonica(p_clave);
  n public.claves_material_nacional;
  r public.claves_material;
  v_nombre text := nullif(btrim(regexp_replace(coalesce(p_nombre_corto, ''), '\s+', ' ', 'g')), '');
  v_otros text[];
  v_otro text;
  v_choca text;
  v_version integer;
begin
  select * into n from public.claves_material_nacional x where x.clave = v_clave;
  if n.clave is null then
    raise exception 'Esa clave no está en el catálogo' using errcode = '22023';
  end if;
  if p_version is null or p_version < 0 or p_oculta is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  if v_nombre is not null and length(v_nombre) not between 2 and 80 then
    raise exception 'El nombre corto lleva de 2 a 80 letras' using errcode = '22023';
  end if;
  if p_otros_nombres is not null then
    v_otros := '{}';
    if cardinality(p_otros_nombres) > 20 then
      raise exception 'Hasta 20 otros nombres' using errcode = '22023';
    end if;
    foreach v_otro in array p_otros_nombres loop
      v_otro := btrim(regexp_replace(coalesce(v_otro, ''), '\s+', ' ', 'g'));
      if length(v_otro) not between 2 and 60 then
        raise exception 'Cada otro nombre lleva de 2 a 60 letras' using errcode = '22023';
      end if;
      if exists (select from unnest(v_otros) o
                  where lower(app.sin_acentos(o)) = lower(app.sin_acentos(v_otro))) then
        raise exception 'Otro nombre repetido: %', v_otro using errcode = '22023';
      end if;
      v_otros := v_otros || v_otro;
    end loop;
  end if;
  -- Lo igual a lo de fábrica se guarda nulo (le llegan las correcciones del catálogo).
  if v_nombre = n.nombre_corto then v_nombre := null; end if;
  if v_otros = n.otros_nombres then v_otros := null; end if;
  -- Un nombre corto, una clave (dentro del servicio): sin acentos ni mayúsculas.
  select x.clave into v_choca
    from public.claves_material_nacional x
    left join public.claves_material m
      on m.clave = x.clave and m.servicio_id = v_servicio and m.unidad_id = v_unidad
   where x.clave <> v_clave
     and lower(app.sin_acentos(coalesce(m.nombre_corto, x.nombre_corto)))
         = lower(app.sin_acentos(coalesce(v_nombre, n.nombre_corto)))
   order by x.clave limit 1;
  if v_choca is not null then
    raise exception 'Ese nombre corto ya es de la clave %', v_choca using errcode = '22023';
  end if;

  select * into r from public.claves_material x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.clave = v_clave
     for update;
  if r.id is null then
    if p_version <> 0 then
      raise exception 'Alguien cambió esta clave' using errcode = '40001', hint = 'conflicto_version';
    end if;
    begin
      insert into public.claves_material (unidad_id, servicio_id, clave, nombre_corto, otros_nombres,
                                          oculta, creado_por, actualizado_por)
      values (v_unidad, v_servicio, v_clave, v_nombre, v_otros, p_oculta, j.id, j.id)
      returning version into v_version;
    exception when unique_violation then
      raise exception 'Alguien cambió esta clave' using errcode = '40001', hint = 'conflicto_version';
    end;
    return v_version;
  end if;
  if r.version <> p_version then
    raise exception 'Alguien cambió esta clave' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if r.nombre_corto is not distinct from v_nombre and r.otros_nombres is not distinct from v_otros
     and r.oculta = p_oculta then
    return r.version;
  end if;
  update public.claves_material x
     set nombre_corto = v_nombre, otros_nombres = v_otros, oculta = p_oculta, actualizado_por = j.id
   where x.id = r.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_marcar_equivalencia(p_clave_a text, p_clave_b text, p_veredicto text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_a text := app.clave_material_canonica(p_clave_a);
  v_b text := app.clave_material_canonica(p_clave_b);
  v_menor text;
  v_mayor text;
begin
  if p_veredicto is null or p_veredicto not in ('misma', 'distinta') then
    raise exception 'Veredicto desconocido' using errcode = '22023';
  end if;
  if v_a is null or v_b is null
     or (select count(*) from public.claves_material_nacional x where x.clave in (v_a, v_b))
        <> (case when v_a = v_b then 1 else 2 end) then
    raise exception 'Esa clave no está en el catálogo' using errcode = '22023';
  end if;
  if v_a = v_b then
    raise exception 'Una clave no es equivalente de sí misma' using errcode = '22023';
  end if;
  v_menor := least(v_a, v_b);
  v_mayor := greatest(v_a, v_b);
  insert into public.claves_equivalentes (unidad_id, servicio_id, clave_a, clave_b, veredicto,
                                          creado_por, actualizado_por)
  values (j.unidad_id, j.servicio_id, v_menor, v_mayor, p_veredicto, j.id, j.id)
  on conflict (servicio_id, clave_a, clave_b) do update
     set veredicto = excluded.veredicto, actualizado_por = excluded.actualizado_por
   where claves_equivalentes.veredicto is distinct from excluded.veredicto
     and claves_equivalentes.unidad_id = excluded.unidad_id;
end $$;

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.clave_material_canonica(text) from public, anon, authenticated, service_role;
revoke all on function app.lector_de_material() from public, anon, authenticated, service_role;
revoke all on function app.exigir_jefatura_de_material() from public, anon, authenticated, service_role;
revoke all on function app.categorias_claves_material() from public, anon, authenticated, service_role;
revoke all on function app.buscar_claves_material(text, text, integer) from public, anon, authenticated, service_role;
revoke all on function app.clave_material(text) from public, anon, authenticated, service_role;
revoke all on function app.fn_editar_clave_material(text, text, text[], boolean, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_marcar_equivalencia(text, text, text) from public, anon, authenticated, service_role;
grant execute on function app.categorias_claves_material() to authenticated;
grant execute on function app.buscar_claves_material(text, text, integer) to authenticated;
grant execute on function app.clave_material(text) to authenticated;
grant execute on function app.fn_editar_clave_material(text, text, text[], boolean, integer) to authenticated;
grant execute on function app.fn_marcar_equivalencia(text, text, text) to authenticated;
