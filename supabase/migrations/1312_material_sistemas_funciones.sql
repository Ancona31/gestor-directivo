-- 1312 · Material de osteosíntesis, etapa de sistemas: lecturas y escrituras de sistemas y juegos.
-- Origen: docs/especificacion/material-de-osteosintesis.md §6, §7 y §10 («Para el pedido
-- (Quirófano): … listar sistemas con sus renglones»); plan técnico
-- docs/propuestas/material-plan-tecnico.md §5; maqueta docs/maquetas/material-configuracion.html
-- («Sistemas de osteosíntesis»).
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
-- Lecturas: sesión con servicio y unidad y ámbito jefe, personal o quirófano (app.lector_de_material,
-- 1302). El proveedor, la colegiada, el kiosko y la pantalla reciben 42501. Nada de precios ni de
-- proveedor. Lo inactivo (sistemas desactivados, renglones y claves quitados) y las claves que el
-- servicio ocultó solo los ve la jefatura. El nombre corto de cada pieza es el EFECTIVO del servicio
-- (el suyo si lo puso; si no, el de fábrica).
--
--   app.sistemas_material(p_texto text default null, p_region text default null)    [authenticated]
--     → table (id uuid, nombre text, region text, para text, origen text, por_revisar boolean,
--              activo boolean, piezas integer, juegos integer, cie9_prefijos text[],
--              version integer)
--     Los sistemas del servicio por región y nombre. piezas / juegos: renglones activos de cada
--     tipo. Con p_texto, los que tienen TODAS las palabras (inicio de palabra, sin acentos ni
--     mayúsculas, «3.5» como una sola) en su nombre, región, «para qué se usa» o el nombre de sus
--     piezas y juegos; primero los que las tienen en el nombre. Una clave tecleada (con o sin
--     puntos, completa o parcial, tres dígitos o más) da los que llevan esa pieza. Con p_region,
--     solo esa región
--     (exacta). La jefatura ve también los inactivos.
--   app.sistema_material(p_id uuid)                                                 [authenticated]
--     → table (id uuid, nombre text, region text, para text, origen text, por_revisar boolean,
--              activo boolean, cie9_prefijos text[], version integer, renglones jsonb)
--     Un sistema con sus renglones activos en su orden. renglones es un arreglo de:
--       pieza: {"tipo": "pieza", "clave": "060.046.1263", "nombre_corto": "Clavillo de Kirschner…",
--               "medida": "2.0 mm" | null, "opcional": false, "tipo_clave": "clavillo o alambre",
--               "descripcion": "<la del catálogo nacional>", "nota": null | "texto",
--               "excluida": false}
--       juego: {"tipo": "juego", "juego_id": "<uuid>", "nombre": "Tornillería 3.5 completa",
--               "claves": [{"clave": "060.899.0305", "nombre_corto": "Tornillo cortical 3.5"}, …],
--               "opcional": false, "nota": null | "texto"}
--     Al pedir, los renglones con opcional = false entran de golpe y los opcionales quedan a un
--     toque. medida: solo la trae la pieza a la que la medida define; la misma clave puede venir
--     varias veces con distinta medida (cada una, su renglón también en el pedido). descripcion: de
--     ahí salen los rangos del catálogo (src/lib/material/rangos.ts).
--     tipo_clave es el tipo de la clave en el catálogo nacional («placa», «clavo intramedular»,
--     «tornillo», «prótesis de cadera»…; nulo si no lo trae): de ahí salen las sugerencias de
--     llenado del complemento de medidas. Cero filas si no existe en el servicio de la sesión o
--     está inactivo y quien mira no es jefatura.
--   app.regiones_sistemas_material() → table (region text, sistemas integer)        [authenticated]
--     Las regiones con su conteo (activos; la jefatura cuenta también los inactivos), por nombre.
--   app.juegos_material() → table (id uuid, nombre text, activo boolean, version integer,
--                                  claves jsonb, sistemas integer)                  [authenticated]
--     Los juegos completos del servicio por nombre; claves: [{clave, nombre_corto, tipo_clave}] en
--     su orden; sistemas: cuántos sistemas activos lo llevan.
--
-- Escrituras: solo el jefe titular o el suplente vigente del servicio de la sesión
-- (app.exigir_jefatura_de_material, 1302); cualquier otro, 42501. Un id que no es del servicio de
-- la sesión también es 42501. Nada se borra: lo quitado queda activo = false.
--   app.fn_guardar_sistema_material(p_id uuid, p_nombre text, p_region text, p_para text,
--                                   p_renglones jsonb, p_cie9_prefijos text[], p_version integer)
--     → uuid (el id del sistema)                                                    [authenticated]
--     p_id nulo: crea un sistema propio (p_version se ignora). Si no: reemplaza su estado COMPLETO
--     con p_version (la de app.sistema_material); 40001 (hint conflicto_version) si alguien lo cambió
--     antes. Guardarlo lo da por revisado (por_revisar = false).
--     p_renglones: arreglo en el orden en que se ven, de 1 a 80, cada uno
--       {"tipo": "pieza", "clave": "060.046.1263", "medida": "2.0 mm" | nulo, "opcional": bool,
--        "nota": texto o nulo} o {"tipo": "juego", "juego_id": "<uuid>", "opcional": bool, "nota"}.
--     opcional ausente = viene puesta. La medida fuera del rango del catálogo NO se rechaza: solo
--     avisa la pantalla.
--     Los renglones que ya no vienen quedan activo = false; los que vuelven, se reactivan.
--     p_cie9_prefijos: «79.3», «81.5»… (se quitan los espacios; hasta 20, sin repetir).
--     22023 con mensaje llano: nombre (2 a 40 letras) o región (2 a 40) o «para» (hasta 120)
--     inválidos, nombre que ya usa otro sistema del servicio, sin renglones, sin nada que venga
--     puesto, misma clave con la misma medida, juego repetido o con medida, medida de más de 20
--     letras, clave inexistente, juego desconocido o desactivado (salvo que el sistema ya lo lleve),
--     prefijo CIE-9 inválido o repetido.
--     Es también la función del atajo «Guardar como sistema» del panel de pedir (etapa B): con p_id
--     nulo y los renglones del pedido; médicos y residentes reciben 42501 aquí, no en la pantalla.
--   app.fn_activar_sistema_material(p_id uuid, p_activo boolean, p_version integer) → integer
--     [authenticated] Desactivar (los médicos dejan de verlo) o reactivar. Devuelve la versión
--     nueva (la misma si no cambió nada). 40001 si p_version no es la vigente.
--   app.fn_guardar_juego_material(p_id uuid, p_nombre text, p_claves text[], p_version integer)
--     → uuid [authenticated] Crea (p_id nulo) o reemplaza nombre y claves (en ese orden) de un
--     juego. Las claves que ya no vienen quedan activo = false. 22023: nombre (2 a 60 letras) o ya
--     usado por otro juego, juego vacío, más de 60 claves, clave inexistente o repetida.
--
-- Varias unidades: cada función obtiene el servicio y la unidad de la SESIÓN en su primera línea
-- (nunca de un parámetro) y filtra por ellos en cada lectura y escritura; los ids que llegan solo
-- se buscan dentro de ese servicio.

-- ── 1. Lecturas ──────────────────────────────────────────────────────────────────────────────────
create or replace function app.sistemas_material(p_texto text default null, p_region text default null)
returns table (id uuid, nombre text, region text, para text, origen text, por_revisar boolean,
               activo boolean, piezas integer, juegos integer, cie9_prefijos text[],
               version integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
  q text;
  palabras text[];
  v_digitos text := regexp_replace(left(coalesce(p_texto, ''), 200), '\D', '', 'g');
begin
  select * into l from app.lector_de_material();
  q := app.texto_material(left(coalesce(p_texto, ''), 200));
  palabras := case when q = '' then '{}'::text[] else string_to_array(q, ' ') end;
  -- Una clave tecleada (con o sin puntos, completa o parcial): los sistemas que la llevan.
  if left(coalesce(p_texto, ''), 200) ~ '^[\s\d.\-]+$' and length(v_digitos) >= 3 then
    palabras := '{}';
  else
    v_digitos := null;
  end if;
  return query
    select s.id, s.nombre, s.region, s.para, s.origen, s.por_revisar, s.activo,
           (select count(*) from public.sistema_renglones r
             where r.servicio_id = l.servicio and r.sistema_id = s.id and r.activo
               and r.tipo = 'pieza')::integer,
           (select count(*) from public.sistema_renglones r
             where r.servicio_id = l.servicio and r.sistema_id = s.id and r.activo
               and r.tipo = 'juego')::integer,
           s.cie9_prefijos, s.version
      from public.sistemas_material s
      cross join lateral (
        select case when cardinality(palabras) > 0 then ' ' || app.texto_material(s.nombre) end as t_nombre,
               case when cardinality(palabras) > 0 then
                 ' ' || s.texto_busqueda || ' ' || coalesce((
                   select string_agg(case when r.tipo = 'pieza'
                                          then coalesce(m.texto_nombre, n.texto_nombre) || ' '
                                               || n.clave_digitos
                                          else app.texto_material(j.nombre) end, ' ')
                     from public.sistema_renglones r
                     left join public.claves_material_nacional n on n.clave = r.clave
                     left join public.claves_material m
                       on m.clave = r.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
                     left join public.juegos_material j
                       on j.id = r.juego_id and j.servicio_id = l.servicio
                    where r.servicio_id = l.servicio and r.sistema_id = s.id and r.activo
                      and (l.es_jefe or not coalesce(m.oculta, false))), '') end as t_todo
      ) t
     where s.servicio_id = l.servicio and s.unidad_id = l.unidad
       and (l.es_jefe or s.activo)
       and (p_region is null or s.region = p_region)
       and (v_digitos is null or exists (
              select from public.sistema_renglones r
                join public.claves_material_nacional n on n.clave = r.clave
                left join public.claves_material m
                  on m.clave = r.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
               where r.servicio_id = l.servicio and r.sistema_id = s.id and r.activo
                 and n.clave_digitos like '%' || v_digitos || '%'
                 and (l.es_jefe or not coalesce(m.oculta, false))))
       and (cardinality(palabras) = 0
            or (select bool_and(position(' ' || w in t.t_todo) > 0) from unnest(palabras) w))
     order by case when cardinality(palabras) > 0
                    and (select bool_and(position(' ' || w in t.t_nombre) > 0) from unnest(palabras) w)
                   then 0 else 1 end,
              s.region, s.nombre, s.id;
end $$;

create or replace function app.sistema_material(p_id uuid)
returns table (id uuid, nombre text, region text, para text, origen text, por_revisar boolean,
               activo boolean, cie9_prefijos text[], version integer, renglones jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
begin
  select * into l from app.lector_de_material();
  return query
    select s.id, s.nombre, s.region, s.para, s.origen, s.por_revisar, s.activo, s.cie9_prefijos,
           s.version,
           coalesce((
             select jsonb_agg(x.renglon order by x.orden, x.id)
               from (
                 select r.orden, r.id,
                        case r.tipo when 'pieza' then jsonb_build_object(
                          'tipo', 'pieza', 'clave', r.clave,
                          'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                          'medida', r.medida, 'opcional', r.opcional,
                          'tipo_clave', n.tipo, 'descripcion', n.descripcion_completa,
                          'nota', r.nota, 'excluida', n.excluida_en is not null)
                        else jsonb_build_object(
                          'tipo', 'juego', 'juego_id', r.juego_id, 'nombre', j.nombre,
                          'claves', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'clave', jc.clave,
                                     'nombre_corto', coalesce(jm.nombre_corto, jn.nombre_corto))
                                   order by jc.orden, jc.clave)
                              from public.juego_claves jc
                              join public.claves_material_nacional jn on jn.clave = jc.clave
                              left join public.claves_material jm
                                on jm.clave = jc.clave and jm.servicio_id = l.servicio
                               and jm.unidad_id = l.unidad
                             where jc.servicio_id = l.servicio and jc.juego_id = r.juego_id
                               and jc.activo
                               and (l.es_jefe or not coalesce(jm.oculta, false))), '[]'::jsonb),
                          'opcional', r.opcional, 'nota', r.nota) end as renglon
                   from public.sistema_renglones r
                   left join public.claves_material_nacional n on n.clave = r.clave
                   left join public.claves_material m
                     on m.clave = r.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
                   left join public.juegos_material j
                     on j.id = r.juego_id and j.servicio_id = l.servicio
                  where r.servicio_id = l.servicio and r.sistema_id = s.id and r.activo
                    and (l.es_jefe or not coalesce(m.oculta, false))
                    and (r.tipo = 'pieza' or j.id is not null)
               ) x), '[]'::jsonb)
      from public.sistemas_material s
     where s.id = p_id and s.servicio_id = l.servicio and s.unidad_id = l.unidad
       and (l.es_jefe or s.activo);
end $$;

create or replace function app.regiones_sistemas_material()
returns table (region text, sistemas integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
begin
  select * into l from app.lector_de_material();
  return query
    select s.region, count(*)::integer
      from public.sistemas_material s
     where s.servicio_id = l.servicio and s.unidad_id = l.unidad and (l.es_jefe or s.activo)
     group by s.region
     order by s.region;
end $$;

create or replace function app.juegos_material()
returns table (id uuid, nombre text, activo boolean, version integer, claves jsonb, sistemas integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
begin
  select * into l from app.lector_de_material();
  return query
    select j.id, j.nombre, j.activo, j.version,
           coalesce((select jsonb_agg(jsonb_build_object(
                              'clave', jc.clave,
                              'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                              'tipo_clave', n.tipo)
                            order by jc.orden, jc.clave)
                       from public.juego_claves jc
                       join public.claves_material_nacional n on n.clave = jc.clave
                       left join public.claves_material m
                         on m.clave = jc.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
                      where jc.servicio_id = l.servicio and jc.juego_id = j.id and jc.activo
                        and (l.es_jefe or not coalesce(m.oculta, false))), '[]'::jsonb),
           (select count(distinct r.sistema_id)::integer
              from public.sistema_renglones r
              join public.sistemas_material s on s.id = r.sistema_id and s.servicio_id = l.servicio
             where r.servicio_id = l.servicio and r.juego_id = j.id and r.activo and s.activo)
      from public.juegos_material j
     where j.servicio_id = l.servicio and j.unidad_id = l.unidad and (l.es_jefe or j.activo)
     order by j.nombre, j.id;
end $$;

-- ── 2. Piezas internas de las escrituras ─────────────────────────────────────────────────────────
-- Texto de una sola línea: sin orillas ni espacios dobles; nulo si queda vacío.
create or replace function app.renglon_de_texto(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select nullif(btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')), '')
$$;

-- Prefijos CIE-9 tal como llegan → sin espacios, validados. 22023 con mensaje llano.
create or replace function app.prefijos_cie9_de(p text[]) returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text;
  r text[] := '{}';
begin
  if p is null then
    return r;
  end if;
  foreach v in array p loop
    v := regexp_replace(coalesce(v, ''), '\s+', '', 'g');
    continue when v = '';
    if v !~ '^\d{2}(\.\d{1,2})?$' then
      raise exception 'El prefijo CIE-9 «%» no es válido: van dos dígitos y, si acaso, un punto y uno o dos más (79.3)', v
        using errcode = '22023';
    end if;
    if v = any (r) then
      raise exception 'El prefijo CIE-9 % está repetido', v using errcode = '22023';
    end if;
    r := r || v;
  end loop;
  if cardinality(r) > 20 then
    raise exception 'Caben hasta 20 prefijos CIE-9' using errcode = '22023';
  end if;
  return r;
end $$;

-- ── 3. Escrituras de la jefatura ─────────────────────────────────────────────────────────────────
create or replace function app.fn_guardar_sistema_material(p_id uuid, p_nombre text, p_region text,
                                                           p_para text, p_renglones jsonb,
                                                           p_cie9_prefijos text[], p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_nombre text := app.renglon_de_texto(p_nombre);
  v_region text := app.renglon_de_texto(p_region);
  v_para text := app.renglon_de_texto(p_para);
  v_cie9 text[] := app.prefijos_cie9_de(p_cie9_prefijos);
  s public.sistemas_material;
  v_id uuid;
  v_choca text;
  e jsonb;
  i integer;
  v_tipo text;
  v_clave text;
  v_juego uuid;
  v_medida text;
  v_opcional boolean;
  v_nota text;
  v_hay_puesta boolean := false;
  -- Los renglones ya validados: [{orden, tipo, clave, medida, comparable, juego_id, opcional, nota}].
  v_filas jsonb := '[]';
begin
  -- Cabecera.
  if v_nombre is null or length(v_nombre) not between 2 and 40 then
    raise exception 'El nombre corto del sistema lleva de 2 a 40 letras' using errcode = '22023';
  end if;
  if v_region is null or length(v_region) not between 2 and 40 then
    raise exception 'La región lleva de 2 a 40 letras' using errcode = '22023';
  end if;
  if v_para is not null and length(v_para) not between 2 and 120 then
    raise exception '«Para qué se usa» lleva hasta 120 letras' using errcode = '22023';
  end if;

  -- Renglones, validados antes de tocar nada.
  if p_renglones is null or jsonb_typeof(p_renglones) <> 'array'
     or jsonb_array_length(p_renglones) = 0 then
    raise exception 'El sistema necesita al menos una pieza o un juego' using errcode = '22023';
  end if;
  if jsonb_array_length(p_renglones) > 80 then
    raise exception 'Caben hasta 80 renglones por sistema' using errcode = '22023';
  end if;
  for e, i in select x, o - 1 from jsonb_array_elements(p_renglones) with ordinality r (x, o) loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Renglón inválido' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(e -> 'opcional'), 'null') not in ('boolean', 'null')
       or coalesce(jsonb_typeof(e -> 'medida'), 'null') not in ('string', 'null')
       or coalesce(jsonb_typeof(e -> 'nota'), 'null') not in ('string', 'null') then
      raise exception 'Renglón inválido' using errcode = '22023';
    end if;
    v_tipo := e ->> 'tipo';
    v_opcional := coalesce((e ->> 'opcional')::boolean, false);
    v_medida := app.renglon_de_texto(e ->> 'medida');
    v_nota := app.renglon_de_texto(e ->> 'nota');
    v_clave := null;
    v_juego := null;
    if v_nota is not null and length(v_nota) > 300 then
      raise exception 'La nota de un renglón lleva hasta 300 letras' using errcode = '22023';
    end if;
    if v_medida is not null and (length(v_medida) > 20
                                 or app.medida_material_comparable(v_medida) = '') then
      raise exception 'La medida de una pieza lleva hasta 20 letras: «2.0 mm»' using errcode = '22023';
    end if;
    if v_tipo = 'pieza' then
      v_clave := app.clave_material_canonica(e ->> 'clave');
      if v_clave is null or not exists (select from public.claves_material_nacional n
                                         where n.clave = v_clave) then
        raise exception 'Esa clave no está en el catálogo: %', coalesce(e ->> 'clave', 'vacía')
          using errcode = '22023';
      end if;
      -- La misma pieza cabe varias veces, cada una con su medida.
      if exists (select from jsonb_array_elements(v_filas) x
                  where x ->> 'clave' = v_clave
                    and x ->> 'comparable' = app.medida_material_comparable(v_medida)) then
        raise exception 'La clave % está dos veces con la misma medida: ponle otra', v_clave
          using errcode = '22023';
      end if;
    elsif v_tipo = 'juego' then
      if v_medida is not null then
        raise exception 'Un juego completo va con todas sus medidas' using errcode = '22023';
      end if;
      begin
        v_juego := (e ->> 'juego_id')::uuid;
      exception when invalid_text_representation then
        v_juego := null;
      end;
      if v_juego is null or not exists (select from public.juegos_material x
                                         where x.id = v_juego and x.servicio_id = v_servicio
                                           and x.unidad_id = v_unidad) then
        raise exception 'Ese juego completo no existe en tu servicio' using errcode = '22023';
      end if;
      -- Un juego desactivado ya no se ofrece para sistemas nuevos, pero el sistema que ya lo
      -- lleva se sigue guardando con él (1314).
      if not exists (select from public.juegos_material x
                      where x.id = v_juego and x.servicio_id = v_servicio and x.activo)
         and not exists (select from public.sistema_renglones r
                          where r.servicio_id = v_servicio and r.sistema_id = p_id
                            and r.juego_id = v_juego and r.activo) then
        raise exception 'Ese juego completo está desactivado: reactívalo para agregarlo' using errcode = '22023';
      end if;
      if exists (select from jsonb_array_elements(v_filas) x where (x ->> 'juego_id')::uuid = v_juego) then
        raise exception 'Un juego está dos veces en el sistema' using errcode = '22023';
      end if;
    else
      raise exception 'Renglón inválido: va una pieza o un juego' using errcode = '22023';
    end if;
    v_hay_puesta := v_hay_puesta or not v_opcional;
    v_filas := v_filas || jsonb_build_object('orden', i, 'tipo', v_tipo, 'clave', v_clave,
                                             'medida', v_medida,
                                             'comparable', app.medida_material_comparable(v_medida),
                                             'juego_id', v_juego, 'opcional', v_opcional,
                                             'nota', v_nota);
  end loop;
  if not v_hay_puesta then
    raise exception 'Al menos una pieza o un juego tiene que venir puesto'
      using errcode = '22023';
  end if;

  -- Un nombre, un sistema (dentro del servicio).
  select x.nombre into v_choca from public.sistemas_material x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.nombre_comparable = app.nombre_material_comparable(v_nombre)
     and x.id is distinct from p_id
   limit 1;
  if v_choca is not null then
    raise exception 'Ya hay un sistema con ese nombre: «%». Ponle otro', v_choca using errcode = '22023';
  end if;

  if p_id is null then
    begin
      insert into public.sistemas_material (unidad_id, servicio_id, nombre, region, para, origen,
                                            cie9_prefijos, creado_por, actualizado_por)
      values (v_unidad, v_servicio, v_nombre, v_region, v_para, 'propio', v_cie9, j.id, j.id)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'Ya hay un sistema con ese nombre. Ponle otro' using errcode = '22023';
    end;
  else
    select * into s from public.sistemas_material x
     where x.id = p_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       for update;
    if s.id is null then
      raise exception 'Ese sistema no es de tu servicio' using errcode = '42501';
    end if;
    if p_version is null or s.version <> p_version then
      raise exception 'Alguien cambió este sistema' using errcode = '40001', hint = 'conflicto_version';
    end if;
    v_id := s.id;
    begin
      update public.sistemas_material x
         set nombre = v_nombre, region = v_region, para = v_para, cie9_prefijos = v_cie9,
             por_revisar = false, actualizado_por = j.id
       where x.id = v_id;
    exception when unique_violation then
      raise exception 'Ya hay un sistema con ese nombre. Ponle otro' using errcode = '22023';
    end;
  end if;

  -- Renglones: los que vienen quedan activos y en su orden; los demás, quitados. Una pieza se
  -- reconoce por su clave Y su medida; un juego, por su id.
  update public.sistema_renglones r
     set medida = n.medida, opcional = n.opcional, orden = n.orden, nota = n.nota, activo = true,
         actualizado_por = j.id
    from jsonb_to_recordset(v_filas) n (orden integer, clave text, medida text, comparable text,
                                        juego_id uuid, opcional boolean, nota text)
   where r.servicio_id = v_servicio and r.sistema_id = v_id
     and ((r.clave = n.clave and r.medida_comparable = n.comparable) or r.juego_id = n.juego_id)
     and (r.medida, r.opcional, r.orden, r.nota, r.activo)
         is distinct from (n.medida, n.opcional, n.orden, n.nota, true);
  insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, clave, medida,
                                        juego_id, opcional, orden, nota, creado_por,
                                        actualizado_por)
  select v_unidad, v_servicio, v_id, n.tipo, n.clave, n.medida, n.juego_id, n.opcional, n.orden,
         n.nota, j.id, j.id
    from jsonb_to_recordset(v_filas) n (orden integer, tipo text, clave text, medida text,
                                        comparable text, juego_id uuid, opcional boolean, nota text)
   where not exists (select from public.sistema_renglones r
                      where r.servicio_id = v_servicio and r.sistema_id = v_id
                        and ((r.clave = n.clave and r.medida_comparable = n.comparable)
                             or r.juego_id = n.juego_id));
  update public.sistema_renglones r
     set activo = false, actualizado_por = j.id
   where r.servicio_id = v_servicio and r.sistema_id = v_id and r.activo
     and not exists (select from jsonb_to_recordset(v_filas) n (clave text, comparable text, juego_id uuid)
                      where (r.clave = n.clave and r.medida_comparable = n.comparable)
                         or r.juego_id = n.juego_id);
  return v_id;
end $$;

create or replace function app.fn_activar_sistema_material(p_id uuid, p_activo boolean, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  s public.sistemas_material;
  v_version integer;
begin
  if p_activo is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into s from public.sistemas_material x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for update;
  if s.id is null then
    raise exception 'Ese sistema no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or s.version <> p_version then
    raise exception 'Alguien cambió este sistema' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if s.activo = p_activo then
    return s.version;
  end if;
  if p_activo and exists (
       select from public.sistemas_material x
        where x.servicio_id = j.servicio_id and x.id <> s.id
          and x.nombre_comparable = s.nombre_comparable) then
    raise exception 'Ya hay un sistema con ese nombre. Ponle otro' using errcode = '22023';
  end if;
  update public.sistemas_material x
     set activo = p_activo, actualizado_por = j.id
   where x.id = s.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_guardar_juego_material(p_id uuid, p_nombre text, p_claves text[],
                                                         p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_nombre text := app.renglon_de_texto(p_nombre);
  g public.juegos_material;
  v_id uuid;
  v_claves text[] := '{}';
  v text;
  c text;
  v_choca text;
begin
  if v_nombre is null or length(v_nombre) not between 2 and 60 then
    raise exception 'El nombre del juego lleva de 2 a 60 letras' using errcode = '22023';
  end if;
  if p_claves is null or cardinality(p_claves) = 0 then
    raise exception 'Un juego completo no puede quedar vacío: agrégale al menos una pieza'
      using errcode = '22023';
  end if;
  if cardinality(p_claves) > 60 then
    raise exception 'Caben hasta 60 piezas por juego' using errcode = '22023';
  end if;
  foreach v in array p_claves loop
    c := app.clave_material_canonica(v);
    if c is null or not exists (select from public.claves_material_nacional n where n.clave = c) then
      raise exception 'Esa clave no está en el catálogo: %', coalesce(v, 'vacía') using errcode = '22023';
    end if;
    if c = any (v_claves) then
      raise exception 'La clave % está dos veces en el juego', c using errcode = '22023';
    end if;
    v_claves := v_claves || c;
  end loop;

  select x.nombre into v_choca from public.juegos_material x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.nombre_comparable = app.nombre_material_comparable(v_nombre)
     and x.id is distinct from p_id
   limit 1;
  if v_choca is not null then
    raise exception 'Ya hay un juego con ese nombre: «%». Ponle otro', v_choca using errcode = '22023';
  end if;

  if p_id is null then
    begin
      insert into public.juegos_material (unidad_id, servicio_id, nombre, creado_por, actualizado_por)
      values (v_unidad, v_servicio, v_nombre, j.id, j.id)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'Ya hay un juego con ese nombre. Ponle otro' using errcode = '22023';
    end;
  else
    select * into g from public.juegos_material x
     where x.id = p_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       for update;
    if g.id is null then
      raise exception 'Ese juego no es de tu servicio' using errcode = '42501';
    end if;
    if p_version is null or g.version <> p_version then
      raise exception 'Alguien cambió este juego' using errcode = '40001', hint = 'conflicto_version';
    end if;
    v_id := g.id;
    begin
      update public.juegos_material x set nombre = v_nombre, actualizado_por = j.id where x.id = v_id;
    exception when unique_violation then
      raise exception 'Ya hay un juego con ese nombre. Ponle otro' using errcode = '22023';
    end;
  end if;

  update public.juego_claves jc
     set orden = n.o - 1, activo = true, actualizado_por = j.id
    from unnest(v_claves) with ordinality n (clave, o)
   where jc.servicio_id = v_servicio and jc.juego_id = v_id and jc.clave = n.clave
     and (jc.orden, jc.activo) is distinct from ((n.o - 1)::smallint, true);
  insert into public.juego_claves (unidad_id, servicio_id, juego_id, clave, orden, creado_por,
                                   actualizado_por)
  select v_unidad, v_servicio, v_id, n.clave, n.o - 1, j.id, j.id
    from unnest(v_claves) with ordinality n (clave, o)
   where not exists (select from public.juego_claves jc
                      where jc.servicio_id = v_servicio and jc.juego_id = v_id and jc.clave = n.clave);
  update public.juego_claves jc
     set activo = false, actualizado_por = j.id
   where jc.servicio_id = v_servicio and jc.juego_id = v_id and jc.activo
     and not (jc.clave = any (v_claves));
  return v_id;
end $$;

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.renglon_de_texto(text) from public, anon, authenticated, service_role;
revoke all on function app.prefijos_cie9_de(text[]) from public, anon, authenticated, service_role;
revoke all on function app.sistemas_material(text, text) from public, anon, authenticated, service_role;
revoke all on function app.sistema_material(uuid) from public, anon, authenticated, service_role;
revoke all on function app.regiones_sistemas_material() from public, anon, authenticated, service_role;
revoke all on function app.juegos_material() from public, anon, authenticated, service_role;
revoke all on function app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_activar_sistema_material(uuid, boolean, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_guardar_juego_material(uuid, text, text[], integer) from public, anon, authenticated, service_role;
grant execute on function app.sistemas_material(text, text) to authenticated;
grant execute on function app.sistema_material(uuid) to authenticated;
grant execute on function app.regiones_sistemas_material() to authenticated;
grant execute on function app.juegos_material() to authenticated;
grant execute on function app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer) to authenticated;
grant execute on function app.fn_activar_sistema_material(uuid, boolean, integer) to authenticated;
grant execute on function app.fn_guardar_juego_material(uuid, text, text[], integer) to authenticated;
