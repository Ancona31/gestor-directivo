-- 1041 · Material de osteosíntesis, etapa 4: cotejo del Excel del contrato contra el catálogo.
-- Origen: docs/especificacion/material-de-osteosintesis.md §4.3 («Cotejo contra el catálogo
-- nacional, por clave y por descripción (palabras y medidas en común)… Nada se aplica solo: tú
-- decides cada diferencia») y §2 («Sin inteligencia artificial dentro de la app… el cotejo es por
-- código»); docs/especificacion/origen/material-de-osteosintesis.md («cotejar las claves junto con
-- las descripciones para ver que sea el mismo material»; «cobran una clave con otra
-- descripción»; «se homologa con la misma clave o si hace una excepción»). Maqueta aprobada:
-- docs/maquetas/material-configuracion.html (paso «Cotejo»).
--
-- ═══ Cómo compara (determinista, sin IA) ═══════════════════════════════════════════════════════
-- · Fichas de un texto (app.fichas_material): minúsculas sin acentos, «3,5» → «3.5», palabras y
--   medidas sueltas, sin palabras vacías («de», «incluye», «medidas intermedias»…), plural a
--   singular («placas» → «placa») y números sin ceros de sobra («2.50» → «2.5», «100.0» → «100»).
--   La pantalla resalta con la misma regla (src/lib/material/cotejo.ts).
-- · Parecido = cuántas fichas de la descripción del contrato están en la del catálogo, entre
--   cuántas trae el contrato (0 a 1).
-- · Un renglón:
--     'noesta' — su clave no está en el catálogo (de ortopedia). Si una clave del catálogo
--               difiere en un dígito (o dos dígitos vecinos cambiados) se avisa «parece error de un
--               dígito».
--     'otra'   — la clave existe pero la descripción es de otra pieza: parecido < 0.75, o el
--               contrato trae una medida con punto («4.5») que el catálogo no trae, o no trae
--               descripción.
--     'precio' — cuadra, pero el precio es más de 3 veces o menos de un tercio del que se pagó
--               antes en este servicio (el contrato anterior más reciente que la trajo).
--     'cuadra' — lo demás.
--   Para 'otra' y 'noesta' se sugiere la clave cuya descripción se parece más (≥ 0.6 y mejor que
--   la propia), prefiriendo la de un dígito de distancia.
-- · Además: 'grupo' (un grupo del Excel ya lo trae otro proveedor en esas fechas), 'clave' (una
--   clave de un grupo libre ya la trae otro) y 'repetida' (la misma clave dos veces con distinto
--   precio: se queda la primera).
--
-- ═══ Decisiones (p_decisiones: {"<id>": {"decision": …, "clave": …, "nota": …}}) ══════════════
--   'otra'     → homologar · otra_clave (clave del catálogo) · excepcion (con nota) · fuera
--   'noesta'   → otra_clave · fuera   (una clave que no está en el catálogo no puede entrar: no
--                existe la pieza «sin clave»)
--   'precio'   → excepcion · fuera
--   'repetida' → fuera
--   'grupo', 'clave' → pasar · dejar («Dejarlo donde está»: sus renglones quedan fuera)
--   Una decisión que no corresponde se ignora (queda por decidir).
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
--   app.cotejo_excel_material(p_contrato uuid, p_renglones jsonb, p_decisiones jsonb default '{}')
--     → table (id text, tipo text, fila integer, grupo text, region text, clave_excel text,
--              clave text, descripcion text, precio numeric, catalogo jsonb, parecido numeric,
--              sugerencia jsonb, referencia jsonb, dueno jsonb, filas integer, decision jsonb,
--              clave_final text, pendiente boolean, fuera boolean)          [authenticated]
--     Solo jefe o suplente vigente; el contrato, del servicio de la sesión (si no, 42501). No
--     escribe nada en las tablas. Un elemento por renglón (id 'r<fila>', tipo cuadra/otra/noesta/
--     precio), uno por grupo con dueño ('g:<nombre comparable>'), por clave con dueño
--     ('k:<clave>') y por renglón repetido ('d<fila>'). catalogo {clave, nombre_corto,
--     descripcion}; sugerencia {clave, nombre_corto, descripcion, parecido, digito, precio,
--     empresa}; referencia {precio, anio, empresa, numero} (precio de antes) o {precio, fila}
--     (repetida); dueno {empresa, contrato_id, numero, anio, desde_cambio, grupo}; filas: cuántos
--     renglones trae el grupo (grupo) o el renglón que se queda (repetida). decision: la decisión
--     válida que llegó; clave_final: la clave con que entraría el renglón; pendiente: le falta
--     decisión; fuera: se dejó fuera.
--     p_renglones: [{fila, clave_excel, clave, descripcion, grupo, region, precio,
--     cantidad_maxima, marca, fabricante, registro_sanitario}] (hasta 2000; fila única; grupo
--     obligatorio). Datos malos: 22023 con mensaje llano.
--   Internas (sin conceder): app.ficha_material, app.fichas_material, app.parecido_material,
--   app.medidas_faltantes_material, app.un_digito_material, app.cotejar_excel_material (deja el
--   resultado en tablas temporales de la transacción para que 1042 lo aplique).
--
-- Varias unidades: la función pública obtiene servicio y unidad de la SESIÓN en su primera línea;
-- el cotejo lee solo contratos, claves y nombres de ese servicio y unidad (el catálogo nacional es
-- global).

-- ── 1. Comparar textos ───────────────────────────────────────────────────────────────────────────
create or replace function app.ficha_material(w text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
           when w ~ '^\d+\.\d+$' then rtrim(rtrim(w, '0'), '.')
           when length(w) > 4 and w ~ 'es$' and w !~ '\d' then left(w, -2)
           when length(w) > 3 and w ~ 's$' and w !~ '\d' then left(w, -1)
           else w end
$$;

create or replace function app.fichas_material(t text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  with vacias as (
    select array_agg(app.ficha_material(s)) as a
      from unnest(string_to_array(
             'de la el los las y o a en con para por del al que sin un una se su sus mm incluye '
             'medidas intermedias entre especificadas ademas comprende dimensiones equivalentes '
             'sistemas lo requieran', ' ')) s
  ), palabras as (
    select app.ficha_material(btrim(w, './')) as f
      from regexp_split_to_table(
             regexp_replace(lower(app.sin_acentos(replace(coalesce(t, ''), '°', ' grados '))),
                            '(\d),(\d)', '\1.\2', 'g'),
             '[^a-z0-9./]+') w
  )
  select coalesce(array_agg(distinct p.f order by p.f), '{}')
    from palabras p, vacias v
   where p.f <> '' and p.f <> all (v.a)
$$;

-- Cuántas fichas de a están en b, entre cuántas trae a (0 si a no trae ninguna).
create or replace function app.parecido_material(a text[], b text[]) returns numeric
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when coalesce(cardinality(a), 0) = 0 then 0
              else round((select count(*) from unnest(a) x where x = any (coalesce(b, '{}')))::numeric
                         / cardinality(a), 3) end
$$;

-- Medidas con punto («4.5», «2.7») de a que b no trae.
create or replace function app.medidas_faltantes_material(a text[], b text[]) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(x order by x), '{}')
    from unnest(coalesce(a, '{}')) x
   where x ~ '^\d+\.\d+$' and not x = any (coalesce(b, '{}'))
$$;

-- ¿Dos claves de 10 dígitos difieren en un solo dígito, o en dos vecinos cambiados de lugar?
create or replace function app.un_digito_material(a text, b text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(
    length(x) = 10 and length(y) = 10 and x <> y and (
      (select count(*) from generate_series(1, 10) i where substr(x, i, 1) <> substr(y, i, 1)) = 1
      or exists (select from generate_series(1, 9) i
                  where substr(x, i, 1) = substr(y, i + 1, 1) and substr(x, i + 1, 1) = substr(y, i, 1)
                    and left(x, i - 1) = left(y, i - 1) and substr(x, i + 2) = substr(y, i + 2))),
    false)
    from (select regexp_replace(coalesce(a, ''), '\D', '', 'g') as x,
                 regexp_replace(coalesce(b, ''), '\D', '', 'g') as y) z
$$;

-- ── 2. El cotejo (interno) ───────────────────────────────────────────────────────────────────────
-- Deja el resultado en pg_temp.cotejo_excel (renglones), pg_temp.cotejo_excel_grupos y
-- pg_temp.cotejo_excel_claves, que viven hasta el fin de la transacción. Quien llama ya exigió la
-- jefatura y trae el contrato de su servicio.
create or replace function app.cotejar_excel_material(j public.personal, c public.contratos_material,
                                                      p_renglones jsonb, p_decisiones jsonb)
returns void
language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_dec jsonb := coalesce(p_decisiones, '{}');
  e jsonb;
  v_fila integer;
  v_orden integer := 0;
  v_grupo text;
  v_precio numeric;
  v_cant integer;
  v_texto text;
  v_vistas integer[] := '{}';
begin
  if v_dec is null or jsonb_typeof(v_dec) <> 'object' then
    raise exception 'Decisiones inválidas' using errcode = '22023';
  end if;
  if p_renglones is null or jsonb_typeof(p_renglones) <> 'array' or jsonb_array_length(p_renglones) = 0 then
    raise exception 'El Excel no trae renglones' using errcode = '22023';
  end if;
  if jsonb_array_length(p_renglones) > 2000 then
    raise exception 'Caben hasta 2000 renglones por Excel' using errcode = '22023';
  end if;

  create temp table if not exists cotejo_excel (
    fila integer primary key, orden integer not null, clave_excel text not null, clave text,
    descripcion text, grupo text not null, grupo_comp text not null, region text, precio numeric,
    cantidad_maxima integer, marca text, fabricante text, registro text,
    existe boolean not null default false, nombre_corto text, desc_cat text, fx text[], fc text[],
    parecido numeric, faltan text[], tipo text, referencia jsonb, sugerencia jsonb, decision jsonb,
    k text, fuera boolean not null default false, motivo text, repetida_de integer,
    rep_decision jsonb, principal boolean not null default false
  ) on commit drop;
  create temp table if not exists cotejo_excel_grupos (
    comp text primary key, nombre text not null, primera integer not null, filas integer not null,
    dueno jsonb, decision jsonb
  ) on commit drop;
  create temp table if not exists cotejo_excel_claves (
    clave text primary key, fila integer not null, grupo text not null, dueno jsonb, decision jsonb
  ) on commit drop;
  truncate pg_temp.cotejo_excel, pg_temp.cotejo_excel_grupos, pg_temp.cotejo_excel_claves;

  -- Renglones: validar y cargar.
  for e in select y from jsonb_array_elements(p_renglones) y loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Renglón inválido' using errcode = '22023';
    end if;
    begin
      v_fila := (e ->> 'fila')::integer;
      v_precio := (e ->> 'precio')::numeric;
      v_cant := (e ->> 'cantidad_maxima')::integer;
    exception when others then
      raise exception 'Renglón inválido (fila, precio o cantidad)' using errcode = '22023';
    end;
    if v_fila is null or v_fila not between 1 and 1000000 or v_fila = any (v_vistas) then
      raise exception 'Renglón inválido: fila %', coalesce(v_fila::text, 'vacía') using errcode = '22023';
    end if;
    v_vistas := v_vistas || v_fila;
    if v_precio is not null and (v_precio < 0 or v_precio >= 1e12) then
      raise exception 'Fila %: el precio no es válido', v_fila using errcode = '22023';
    end if;
    if v_cant is not null and v_cant < 0 then
      raise exception 'Fila %: la cantidad no es válida', v_fila using errcode = '22023';
    end if;
    v_grupo := left(app.renglon_de_texto(e ->> 'grupo'), 120);
    if v_grupo is null or app.nombre_material_comparable(v_grupo) = '' then
      raise exception 'Fila %: falta el grupo del contrato', v_fila using errcode = '22023';
    end if;
    if length(v_grupo) < 2 then
      v_grupo := 'Grupo ' || v_grupo;
    end if;
    v_texto := app.renglon_de_texto(e ->> 'descripcion');
    v_orden := v_orden + 1;
    insert into pg_temp.cotejo_excel (fila, orden, clave_excel, clave, descripcion, grupo, grupo_comp,
                                      region, precio, cantidad_maxima, marca, fabricante, registro)
    values (v_fila, v_orden, coalesce(left(app.renglon_de_texto(e ->> 'clave_excel'), 60), ''),
            app.clave_material_canonica(e ->> 'clave'), left(v_texto, 4000), v_grupo,
            app.nombre_material_comparable(v_grupo), left(app.renglon_de_texto(e ->> 'region'), 120),
            round(v_precio, 2), v_cant, left(app.renglon_de_texto(e ->> 'marca'), 120),
            left(app.renglon_de_texto(e ->> 'fabricante'), 120),
            left(app.renglon_de_texto(e ->> 'registro_sanitario'), 60));
  end loop;

  -- Contra el catálogo: clave y descripción.
  update pg_temp.cotejo_excel r
     set existe = true, nombre_corto = coalesce(m.nombre_corto, n.nombre_corto), desc_cat = n.descripcion,
         fc = app.fichas_material(n.descripcion_completa)
    from public.claves_material_nacional n
    left join public.claves_material m
      on m.clave = n.clave and m.servicio_id = v_servicio and m.unidad_id = v_unidad
   where n.clave = r.clave;
  update pg_temp.cotejo_excel r
     set fx = app.fichas_material(r.descripcion);
  update pg_temp.cotejo_excel r
     set parecido = app.parecido_material(r.fx, r.fc),
         faltan = app.medidas_faltantes_material(r.fx, r.fc)
   where r.existe;

  -- Precio de antes: el contrato más reciente de este servicio (anterior a este, si hay) que la trajo.
  update pg_temp.cotejo_excel r
     set referencia = x.ref
    from (select distinct on (k.clave) k.clave,
                 jsonb_build_object('precio', k.precio_unitario, 'anio', ct.anio, 'empresa', em.nombre,
                                    'numero', ct.numero) as ref
            from public.contrato_claves k
            join public.contratos_material ct on ct.id = k.contrato_id and ct.servicio_id = v_servicio
            join public.empresas_proveedoras em on em.id = ct.empresa_id and em.servicio_id = v_servicio
           where k.servicio_id = v_servicio and k.unidad_id = v_unidad and k.contrato_id <> c.id
             and ct.activo and k.precio_unitario is not null
             and k.clave in (select y.clave from pg_temp.cotejo_excel y where y.existe)
           order by k.clave, (ct.vigente_desde < c.vigente_desde) desc, ct.vigente_desde desc,
                    k.actualizado_en desc) x
   where x.clave = r.clave;

  update pg_temp.cotejo_excel r
     set tipo = case
                  when not r.existe then 'noesta'
                  when cardinality(r.fx) = 0 or r.parecido < 0.75 or cardinality(r.faltan) > 0 then 'otra'
                  when r.precio is not null and (r.referencia ->> 'precio')::numeric > 0
                       and (r.precio > 3 * (r.referencia ->> 'precio')::numeric
                            or r.precio * 3 < (r.referencia ->> 'precio')::numeric) then 'precio'
                  else 'cuadra' end;

  -- Sugerencia para 'otra' y 'noesta': la descripción más parecida; mejor si está a un dígito.
  -- Las fichas del catálogo se calculan una vez por transacción.
  create temp table if not exists cotejo_excel_catalogo (
    clave text primary key, nombre_corto text not null, descripcion text not null, f text[] not null
  ) on commit drop;
  if exists (select from pg_temp.cotejo_excel y where y.tipo in ('otra', 'noesta'))
     and not exists (select from pg_temp.cotejo_excel_catalogo) then
    insert into pg_temp.cotejo_excel_catalogo (clave, nombre_corto, descripcion, f)
    select n.clave, n.nombre_corto, n.descripcion, app.fichas_material(n.descripcion_completa)
      from public.claves_material_nacional n;
  end if;
  update pg_temp.cotejo_excel r
     set sugerencia = s.sug
    from (select y.fila,
                 (select jsonb_build_object('clave', n.clave, 'nombre_corto', n.nombre_corto,
                                            'descripcion', n.descripcion, 'parecido', n.p,
                                            'digito', n.digito)
                    from (select x.clave, coalesce(m.nombre_corto, x.nombre_corto) as nombre_corto,
                                 x.descripcion,
                                 app.parecido_material(y.fx, x.f) as p,
                                 cardinality(app.medidas_faltantes_material(y.fx, x.f)) = 0 as medidas,
                                 y.tipo = 'noesta' and app.un_digito_material(y.clave, x.clave) as digito
                            from pg_temp.cotejo_excel_catalogo x
                            left join public.claves_material m
                              on m.clave = x.clave and m.servicio_id = v_servicio and m.unidad_id = v_unidad
                           where x.clave is distinct from y.clave) n
                   where (n.p >= 0.6 and n.p > coalesce(y.parecido, 0) and n.medidas)
                      or (n.digito and (cardinality(y.fx) = 0 or n.p >= 0.3))
                   order by (n.digito and n.p >= 0.5) desc, (n.p >= 0.6 and n.medidas) desc, n.p desc,
                            n.digito desc, n.clave
                   limit 1) as sug
            from pg_temp.cotejo_excel y
           where y.tipo in ('otra', 'noesta')) s
   where s.fila = r.fila and s.sug is not null;
  -- Quién trae la sugerida en el inicio de este contrato, y a qué precio.
  update pg_temp.cotejo_excel r
     set sugerencia = r.sugerencia || jsonb_build_object('precio', k.precio_unitario, 'empresa', em.nombre)
    from app.contratos_de_claves_en(v_servicio, c.vigente_desde) q
    join public.contrato_claves k on k.id = q.contrato_clave_id and k.servicio_id = v_servicio
    join public.empresas_proveedoras em on em.id = q.empresa_id and em.servicio_id = v_servicio
   where r.sugerencia is not null and q.clave = r.sugerencia ->> 'clave';

  -- Decisiones válidas por renglón.
  update pg_temp.cotejo_excel r
     set decision = d.dec
    from (select y.fila,
                 case
                   when y.tipo = 'otra' and x ->> 'decision' in ('homologar', 'fuera')
                     then jsonb_build_object('decision', x ->> 'decision')
                   when y.tipo = 'precio' and x ->> 'decision' = 'fuera'
                     then jsonb_build_object('decision', 'fuera')
                   when y.tipo = 'noesta' and x ->> 'decision' = 'fuera'
                     then jsonb_build_object('decision', 'fuera')
                   when y.tipo in ('otra', 'precio') and x ->> 'decision' = 'excepcion'
                        and length(app.renglon_de_texto(x ->> 'nota')) between 1 and 200
                     then jsonb_build_object('decision', 'excepcion', 'nota', app.renglon_de_texto(x ->> 'nota'))
                   when y.tipo in ('otra', 'noesta') and x ->> 'decision' = 'otra_clave'
                        and app.clave_material_canonica(x ->> 'clave') is distinct from y.clave
                        and exists (select from public.claves_material_nacional n
                                     where n.clave = app.clave_material_canonica(x ->> 'clave'))
                     then jsonb_build_object('decision', 'otra_clave',
                                             'clave', app.clave_material_canonica(x ->> 'clave'))
                 end as dec
            from pg_temp.cotejo_excel y
            cross join lateral (select v_dec -> ('r' || y.fila) as x) z
           where y.tipo <> 'cuadra' and jsonb_typeof(z.x) = 'object') d
   where d.fila = r.fila;

  -- Clave con que entraría (tentativa mientras no se decide) y lo que ya se dejó fuera.
  update pg_temp.cotejo_excel r
     set k = case
               when r.decision ->> 'decision' = 'otra_clave' then r.decision ->> 'clave'
               when r.decision ->> 'decision' = 'fuera' then null
               when r.tipo = 'noesta' then null
               else r.clave end,
         fuera = coalesce(r.decision ->> 'decision' = 'fuera', false),
         motivo = case when r.decision ->> 'decision' = 'fuera' then 'decision' end;

  -- Grupos que ya trae otro proveedor en las fechas de este contrato.
  insert into pg_temp.cotejo_excel_grupos (comp, nombre, primera, filas)
  select r.grupo_comp, (array_agg(r.grupo order by r.orden))[1], min(r.fila), count(*)
    from pg_temp.cotejo_excel r
   where not r.fuera
   group by r.grupo_comp;
  update pg_temp.cotejo_excel_grupos g
     set dueno = ch.dueno
    from (select distinct on (app.nombre_material_comparable(x.nombre)) app.nombre_material_comparable(x.nombre) as comp,
                 jsonb_build_object('empresa', x.empresa, 'contrato_id', x.contrato_id, 'numero', x.numero,
                                    'anio', x.anio, 'desde_cambio', greatest(c.vigente_desde, x.otro_desde),
                                    'grupo', x.nombre) as dueno
            from app.choques_contrato_material(v_servicio, v_unidad, c.id, c.vigente_desde, c.vigente_hasta,
                                               (select array_agg(y.comp) from pg_temp.cotejo_excel_grupos y),
                                               '{}') x
           where x.tipo = 'grupo'
           order by app.nombre_material_comparable(x.nombre), x.otro_desde) ch
   where ch.comp = g.comp;
  update pg_temp.cotejo_excel_grupos g
     set decision = jsonb_build_object('decision', v_dec -> ('g:' || g.comp) ->> 'decision')
   where g.dueno is not null and v_dec -> ('g:' || g.comp) ->> 'decision' in ('pasar', 'dejar');
  update pg_temp.cotejo_excel r
     set fuera = true, motivo = 'grupo'
    from pg_temp.cotejo_excel_grupos g
   where g.comp = r.grupo_comp and g.decision ->> 'decision' = 'dejar' and not r.fuera;

  -- Claves (de grupos sin dueño) que ya trae otro proveedor.
  insert into pg_temp.cotejo_excel_claves (clave, fila, grupo, dueno)
  select distinct on (x.clave) x.clave, r.fila, r.grupo,
         jsonb_build_object('empresa', x.empresa, 'contrato_id', x.contrato_id, 'numero', x.numero,
                            'anio', x.anio, 'desde_cambio', greatest(c.vigente_desde, x.otro_desde),
                            'grupo', (select og.nombre from public.contrato_grupos og
                                       where og.id = x.grupo_id and og.servicio_id = v_servicio))
    from app.choques_contrato_material(
           v_servicio, v_unidad, c.id, c.vigente_desde, c.vigente_hasta, '{}',
           coalesce((select array_agg(distinct y.k) from pg_temp.cotejo_excel y
                      join pg_temp.cotejo_excel_grupos g on g.comp = y.grupo_comp
                     where not y.fuera and y.k is not null and g.dueno is null), '{}')) x
    join lateral (select y.fila, y.grupo from pg_temp.cotejo_excel y
                   join pg_temp.cotejo_excel_grupos g on g.comp = y.grupo_comp
                  where y.k = x.clave and not y.fuera and g.dueno is null
                  order by y.orden limit 1) r on true
   where x.tipo = 'clave'
   order by x.clave, x.otro_desde;
  update pg_temp.cotejo_excel_claves k
     set decision = jsonb_build_object('decision', v_dec -> ('k:' || k.clave) ->> 'decision')
   where v_dec -> ('k:' || k.clave) ->> 'decision' in ('pasar', 'dejar');
  update pg_temp.cotejo_excel r
     set fuera = true, motivo = 'clave'
    from pg_temp.cotejo_excel_claves k
   where k.clave = r.k and k.decision ->> 'decision' = 'dejar' and not r.fuera;

  -- Repetidas: la misma clave en otro renglón. Se queda la primera; con otro precio, se pregunta.
  update pg_temp.cotejo_excel r
     set repetida_de = p.fila
    from pg_temp.cotejo_excel p
   where r.k is not null and not r.fuera and p.k = r.k and not p.fuera and p.orden < r.orden
     and not exists (select from pg_temp.cotejo_excel q
                      where q.k = r.k and not q.fuera and q.orden < p.orden);
  update pg_temp.cotejo_excel r
     set rep_decision = jsonb_build_object('decision', 'fuera'), fuera = true, motivo = 'repetida'
    from pg_temp.cotejo_excel p
   where p.fila = r.repetida_de and r.precio is distinct from p.precio
     and v_dec -> ('d' || r.fila) ->> 'decision' = 'fuera';
  update pg_temp.cotejo_excel r
     set principal = true
   where not r.fuera and r.k is not null and r.repetida_de is null;
end $$;

-- ── 3. Lectura para la pantalla ──────────────────────────────────────────────────────────────────
-- Los elementos del cotejo ya hecho en esta transacción (interna: la usan 3 y 1042).
create or replace function app.elementos_cotejo_excel(c public.contratos_material)
returns table (id text, tipo text, fila integer, grupo text, region text, clave_excel text,
               clave text, descripcion text, precio numeric, catalogo jsonb, parecido numeric,
               sugerencia jsonb, referencia jsonb, dueno jsonb, filas integer, decision jsonb,
               clave_final text, pendiente boolean, fuera boolean, orden integer)
language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  -- Renglones.
  select 'r' || r.fila, r.tipo, r.fila, r.grupo, r.region, r.clave_excel, r.clave, r.descripcion,
         r.precio,
         case when r.existe then jsonb_build_object('clave', r.clave, 'nombre_corto', r.nombre_corto,
                                                    'descripcion', r.desc_cat) end,
         r.parecido,
         case when r.tipo in ('otra', 'noesta') then r.sugerencia end,
         r.referencia, null::jsonb, null::integer, r.decision,
         case when not r.fuera and (r.tipo = 'cuadra' or r.decision is not null) then r.k end,
         r.tipo <> 'cuadra' and r.decision is null and not r.fuera,
         r.fuera, r.orden
    from pg_temp.cotejo_excel r
  union all
  -- Grupos con dueño.
  select 'g:' || g.comp, 'grupo', g.primera, g.nombre, null, null, null, null, null, null, null,
         null, null, g.dueno, g.filas, g.decision, null, g.decision is null, g.decision ->> 'decision' = 'dejar',
         100000000 + (select r.orden from pg_temp.cotejo_excel r where r.fila = g.primera)
    from pg_temp.cotejo_excel_grupos g
   where g.dueno is not null
  union all
  -- Claves con dueño.
  select 'k:' || k.clave, 'clave', k.fila, k.grupo, null, null, k.clave, null, null,
         (select jsonb_build_object('clave', n.clave, 'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                                    'descripcion', n.descripcion)
            from public.claves_material_nacional n
            left join public.claves_material m
              on m.clave = n.clave and m.servicio_id = c.servicio_id and m.unidad_id = c.unidad_id
           where n.clave = k.clave),
         null, null, null, k.dueno, null, k.decision, null,
         k.decision is null and exists (select from pg_temp.cotejo_excel r where r.k = k.clave and not r.fuera
                                          and r.motivo is distinct from 'clave'),
         k.decision ->> 'decision' = 'dejar',
         200000000 + (select r.orden from pg_temp.cotejo_excel r where r.fila = k.fila)
    from pg_temp.cotejo_excel_claves k
  union all
  -- Repetidas con otro precio.
  select 'd' || r.fila, 'repetida', r.fila, r.grupo, r.region, r.clave_excel, r.k, r.descripcion,
         r.precio,
         (select jsonb_build_object('clave', n.clave, 'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                                    'descripcion', n.descripcion)
            from public.claves_material_nacional n
            left join public.claves_material m
              on m.clave = n.clave and m.servicio_id = c.servicio_id and m.unidad_id = c.unidad_id
           where n.clave = r.k),
         null, null, jsonb_build_object('precio', p.precio, 'fila', p.fila), null, p.fila,
         r.rep_decision, null, r.rep_decision is null and r.motivo is distinct from 'grupo'
                                and r.motivo is distinct from 'clave',
         r.rep_decision is not null, 300000000 + r.orden
    from pg_temp.cotejo_excel r
    join pg_temp.cotejo_excel p on p.fila = r.repetida_de
   where r.precio is distinct from p.precio;
end $$;

create or replace function app.cotejo_excel_material(p_contrato uuid, p_renglones jsonb,
                                                     p_decisiones jsonb default '{}')
returns table (id text, tipo text, fila integer, grupo text, region text, clave_excel text,
               clave text, descripcion text, precio numeric, catalogo jsonb, parecido numeric,
               sugerencia jsonb, referencia jsonb, dueno jsonb, filas integer, decision jsonb,
               clave_final text, pendiente boolean, fuera boolean)
language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material;
begin
  select * into c from public.contratos_material x
   where x.id = p_contrato and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if c.id is null then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  perform app.cotejar_excel_material(j, c, p_renglones, p_decisiones);
  return query
    select e.id, e.tipo, e.fila, e.grupo, e.region, e.clave_excel, e.clave, e.descripcion, e.precio,
           e.catalogo, e.parecido, e.sugerencia, e.referencia, e.dueno, e.filas, e.decision,
           e.clave_final, e.pendiente, e.fuera
      from app.elementos_cotejo_excel(c) e
     order by e.orden;
end $$;

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.ficha_material(text) from public, anon, authenticated, service_role;
revoke all on function app.fichas_material(text) from public, anon, authenticated, service_role;
revoke all on function app.parecido_material(text[], text[]) from public, anon, authenticated, service_role;
revoke all on function app.medidas_faltantes_material(text[], text[]) from public, anon, authenticated, service_role;
revoke all on function app.un_digito_material(text, text) from public, anon, authenticated, service_role;
revoke all on function app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.elementos_cotejo_excel(public.contratos_material) from public, anon, authenticated, service_role;
revoke all on function app.cotejo_excel_material(uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function app.cotejo_excel_material(uuid, jsonb, jsonb) to authenticated;
