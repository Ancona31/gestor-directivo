-- 1042 · Material de osteosíntesis, etapa 4: aplicar el Excel cotejado, deshacerlo y su registro.
-- Origen: docs/especificacion/material-de-osteosintesis.md §4.4 («Aplicar, todo o nada, solo
-- cuando no queda ninguna por decidir. Muestra el resumen… y qué sistemas quedaron completos o con
-- piezas no contratadas. Se puede deshacer. Las decisiones quedan en "Discrepancias resueltas" del
-- contrato, como respaldo de jefatura») y §2 («Una clave (y un grupo) solo puede estar con un
-- proveedor en un mismo periodo… "Pasarlo a este proveedor" o "Dejarlo donde está"»); §4.2 («El
-- acomodo se recuerda por proveedor»). Maqueta aprobada: docs/maquetas/material-configuracion.html
-- (pasos «Cotejo» y «Listo»; «Discrepancias resueltas»).
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
-- Todo solo para el jefe titular o el suplente vigente del servicio de la sesión (42501 si no, o
-- si el id es de otro servicio). Aquí hay precios.
--
--   app.fn_aplicar_excel_material(p_contrato uuid, p_version integer, p_idempotencia uuid,
--                                 p_archivo jsonb, p_renglones jsonb, p_decisiones jsonb)
--     → table (importacion_id uuid, contrato_version integer, repetido boolean)
--     Vuelve a cotejar en la base (no confía en la pantalla) con app.cotejar_excel_material
--     (1041). Si falta alguna decisión: 22023 hint 'faltan_decisiones' y nada cambia. Si no, todo
--     o nada: crea o completa los grupos del contrato con sus claves (app.poner_grupos_contrato_
--     material, 1026: «Pasarlo a este proveedor» corta al otro desde el inicio de este contrato),
--     pone precio unitario sin IVA y lo opcional (cantidad máxima, marca, fabricante, registro
--     sanitario) a cada clave, y deja el rastro: la carga, sus renglones y cada decisión.
--     p_archivo {nombre, hoja, fila_encabezado, acomodo}. p_version: la del contrato (40001 con
--     hint conflicto_version si cambió). p_idempotencia: la misma clave (por servicio) devuelve la
--     carga ya hecha con repetido = true, sin volver a aplicar ni pedir la versión.
--   app.fn_deshacer_excel_material(p_importacion uuid, p_version integer) → integer
--     Deja el contrato, y los de otros proveedores que se tocaron, como estaban antes de la carga
--     (lo que nació con ella queda activo = false; nada se borra). Si alguna de esas filas cambió
--     después: 40001 (hint conflicto_version) y nada cambia. Ya deshecha: no hace nada. Devuelve
--     la versión nueva del contrato. p_version: la de la carga.
--   app.carga_excel_material(p_id uuid)
--     → table (id uuid, contrato_id uuid, empresa_id uuid, estado text, version integer,
--              archivo text, creado_en timestamptz, quien text, renglones integer,
--              claves integer, grupos integer, fuera integer, discrepancias integer,
--              sistemas jsonb)
--     El «Listo»: sistemas de osteosíntesis activos que usan alguna clave de la carga,
--     [{id, nombre, origen, sin_contrato}] (sin_contrato: renglones con alguna clave que nadie
--     trae en una fecha dentro del contrato), primero los que quedaron incompletos.
--   app.cargas_excel_material(p_empresa uuid)
--     → table (id uuid, contrato_id uuid, estado text, version integer, archivo text,
--              creado_en timestamptz, quien text, claves integer, grupos integer, fuera integer,
--              discrepancias integer, decisiones jsonb)
--     Las cargas de los contratos de una empresa (la más reciente primero) con sus «Discrepancias
--     resueltas»: [{tipo, fila, clave, grupo, descripcion_contrato, descripcion_catalogo,
--     precio_contrato, precio_referencia, referencia, decision, clave_corregida,
--     nombre_corregida, nota, quien, cuando}].
--   app.acomodo_excel_material(p_empresa uuid) → jsonb
--     El acomodo de columnas de la última carga aplicada de esa empresa (nulo si no hay).
--
-- Varias unidades: cada función obtiene servicio y unidad de la SESIÓN en su primera línea
-- (nunca de un parámetro) y busca cada id solo dentro de ellos. La idempotencia es única por
-- servicio.

-- ── 1. Aplicar ───────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_aplicar_excel_material(p_contrato uuid, p_version integer,
                                                         p_idempotencia uuid, p_archivo jsonb,
                                                         p_renglones jsonb, p_decisiones jsonb)
returns table (importacion_id uuid, contrato_version integer, repetido boolean)
language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_variable
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material;
  imp public.importaciones_contrato;
  v_archivo text;
  v_hoja text;
  v_fila integer;
  v_faltan integer;
  v_claves text[];
  v_comps text[];
  v_antes jsonb;
  v_grupos jsonb;
  v_id uuid;
  v_version integer;
  v_discrepancias integer;
begin
  if p_idempotencia is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  select * into c from public.contratos_material x
   where x.id = p_contrato and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo
     for update;
  if c.id is null then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  -- Doble envío: la carga ya hecha (después del candado, para ver la que acaba de terminar).
  select * into imp from public.importaciones_contrato x
   where x.servicio_id = j.servicio_id and x.idempotencia = p_idempotencia;
  if imp.id is not null then
    if imp.contrato_id <> c.id then
      raise exception 'Esa clave de envío ya se usó en otro contrato' using errcode = '22023';
    end if;
    return query select imp.id, c.version, true;
    return;
  end if;
  if p_version is null or c.version <> p_version then
    raise exception 'Alguien cambió este contrato' using errcode = '40001', hint = 'conflicto_version';
  end if;

  if p_archivo is null or jsonb_typeof(p_archivo) <> 'object'
     or coalesce(jsonb_typeof(p_archivo -> 'acomodo'), 'null') <> 'object' then
    raise exception 'Datos del archivo inválidos' using errcode = '22023';
  end if;
  v_archivo := left(app.renglon_de_texto(p_archivo ->> 'nombre'), 200);
  v_hoja := left(app.renglon_de_texto(p_archivo ->> 'hoja'), 120);
  begin
    v_fila := (p_archivo ->> 'fila_encabezado')::integer;
  exception when others then
    v_fila := null;
  end;
  if v_archivo is null or v_hoja is null or v_fila is null or v_fila not between 1 and 100000
     or length((p_archivo -> 'acomodo')::text) > 4000 then
    raise exception 'Datos del archivo inválidos' using errcode = '22023';
  end if;

  -- Cotejar otra vez, aquí.
  perform app.cotejar_excel_material(j, c, p_renglones, p_decisiones);
  select count(*) into v_faltan from app.elementos_cotejo_excel(c) e where e.pendiente;
  if v_faltan > 0 then
    raise exception '%', case when v_faltan = 1 then 'Falta 1 diferencia por decidir'
                              else format('Faltan %s diferencias por decidir', v_faltan) end
      using errcode = '22023', hint = 'faltan_decisiones';
  end if;

  -- Foto para deshacer: las filas de este contrato y las de otros con estas claves o grupos.
  select coalesce(array_agg(distinct r.k), '{}'), coalesce(array_agg(distinct r.grupo_comp), '{}')
    into v_claves, v_comps
    from pg_temp.cotejo_excel r where r.principal;
  select coalesce(jsonb_agg(x), '[]') into v_antes from (
    select jsonb_build_object('t', 'k', 'id', k.id, 'contrato_id', k.contrato_id, 'activo', k.activo,
                              'pasa_en', k.pasa_en, 'precio_unitario', k.precio_unitario,
                              'grupo_id', k.grupo_id, 'cantidad_maxima', k.cantidad_maxima,
                              'marca', k.marca, 'fabricante', k.fabricante,
                              'registro_sanitario', k.registro_sanitario, 'orden', k.orden) as x
      from public.contrato_claves k
     where k.servicio_id = j.servicio_id and (k.contrato_id = c.id or k.clave = any (v_claves))
    union all
    select jsonb_build_object('t', 'g', 'id', g.id, 'contrato_id', g.contrato_id, 'activo', g.activo,
                              'pasa_en', g.pasa_en, 'orden', g.orden)
      from public.contrato_grupos g
     where g.servicio_id = j.servicio_id and (g.contrato_id = c.id or g.nombre_comparable = any (v_comps))) y;

  insert into public.importaciones_contrato (unidad_id, servicio_id, contrato_id, empresa_id,
                                             idempotencia, archivo, hoja, fila_encabezado, acomodo,
                                             renglones, claves, grupos, fuera, discrepancias, antes,
                                             creado_por, actualizado_por)
  values (j.unidad_id, j.servicio_id, c.id, c.empresa_id, p_idempotencia, v_archivo, v_hoja, v_fila,
          p_archivo -> 'acomodo', (select count(*) from pg_temp.cotejo_excel), 0, 0, 0, 0, v_antes,
          j.id, j.id)
  returning id into v_id;

  -- Grupos y claves (en el orden del Excel), con «Pasarlo a este proveedor» donde se decidió.
  select coalesce(jsonb_agg(jsonb_build_object('nombre', z.nombre, 'claves', z.claves, 'pasar', z.pasar)
                            order by z.orden), '[]')
    into v_grupos
    from (select (array_agg(r.grupo order by r.orden))[1] as nombre,
                 to_jsonb(array_agg(r.k order by r.orden)) as claves,
                 min(r.orden) as orden,
                 coalesce(bool_or(g.decision ->> 'decision' = 'pasar'), false)
                   or exists (select from pg_temp.cotejo_excel_claves k
                               where k.decision ->> 'decision' = 'pasar'
                                 and k.clave = any (array_agg(r.k))) as pasar
            from pg_temp.cotejo_excel r
            left join pg_temp.cotejo_excel_grupos g on g.comp = r.grupo_comp
           where r.principal
           group by r.grupo_comp) z;
  if jsonb_array_length(v_grupos) > 0 then
    perform app.poner_grupos_contrato_material(j, c.id, v_grupos);
  end if;

  -- Precio y lo opcional de cada clave (lo que el Excel no trae se queda como estaba).
  update public.contrato_claves k
     set precio_unitario = coalesce(r.precio, k.precio_unitario),
         cantidad_maxima = coalesce(r.cantidad_maxima, k.cantidad_maxima),
         marca = coalesce(r.marca, k.marca),
         fabricante = coalesce(r.fabricante, k.fabricante),
         registro_sanitario = coalesce(r.registro, k.registro_sanitario),
         actualizado_por = j.id
    from pg_temp.cotejo_excel r
   where r.principal and k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.clave = r.k
     and k.activo
     and (k.precio_unitario, k.cantidad_maxima, k.marca, k.fabricante, k.registro_sanitario)
         is distinct from (coalesce(r.precio, k.precio_unitario), coalesce(r.cantidad_maxima, k.cantidad_maxima),
                           coalesce(r.marca, k.marca), coalesce(r.fabricante, k.fabricante),
                           coalesce(r.registro, k.registro_sanitario));

  -- El rastro: cada renglón y cada decisión.
  insert into public.importacion_renglones (unidad_id, servicio_id, importacion_id, fila, clave_excel,
                                            clave, descripcion, grupo, region, precio, cantidad_maxima,
                                            marca, fabricante, registro_sanitario, cotejo, resultado,
                                            clave_aplicada, contrato_clave_id, creado_por,
                                            actualizado_por)
  select j.unidad_id, j.servicio_id, v_id, r.fila, r.clave_excel, r.clave, r.descripcion, r.grupo,
         r.region, r.precio, r.cantidad_maxima, r.marca, r.fabricante, r.registro, r.tipo,
         case when r.k is not null and not r.fuera then 'aplicada' else 'fuera' end,
         case when not r.fuera then r.k end,
         (select k.id from public.contrato_claves k
           where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.clave = r.k and not r.fuera),
         j.id, j.id
    from pg_temp.cotejo_excel r;

  insert into public.contrato_discrepancias (unidad_id, servicio_id, contrato_id, importacion_id,
                                             renglon_id, tipo, fila, clave, grupo,
                                             descripcion_contrato, descripcion_catalogo,
                                             precio_contrato, precio_referencia, referencia,
                                             decision, clave_corregida, nota, decidido_por,
                                             creado_por, actualizado_por)
  select j.unidad_id, j.servicio_id, c.id, v_id,
         case when e.tipo in ('otra', 'noesta', 'precio', 'repetida')
              then (select x.id from public.importacion_renglones x
                     where x.servicio_id = j.servicio_id and x.importacion_id = v_id and x.fila = e.fila) end,
         e.tipo, e.fila, coalesce(nullif(e.clave_excel, ''), e.clave), e.grupo, e.descripcion,
         e.catalogo ->> 'descripcion', e.precio,
         case when e.tipo in ('precio', 'repetida') then (e.referencia ->> 'precio')::numeric end,
         case
           when e.tipo = 'precio' then format('%s · %s', e.referencia ->> 'anio', e.referencia ->> 'empresa')
           when e.tipo = 'repetida' then format('Renglón %s', e.referencia ->> 'fila')
           when e.tipo in ('grupo', 'clave') then format('%s · contrato %s (%s)', e.dueno ->> 'empresa',
                                                          e.dueno ->> 'numero', e.dueno ->> 'anio')
         end,
         e.decision ->> 'decision', e.decision ->> 'clave', e.decision ->> 'nota', j.id, j.id, j.id
    from app.elementos_cotejo_excel(c) e
   where e.tipo <> 'cuadra' and e.decision is not null;
  get diagnostics v_discrepancias = row_count;

  update public.importaciones_contrato x
     set claves = (select count(distinct r.k) from pg_temp.cotejo_excel r where r.principal),
         grupos = jsonb_array_length(v_grupos),
         fuera = (select count(*) from pg_temp.cotejo_excel r where r.fuera or r.k is null),
         discrepancias = v_discrepancias,
         despues = (select coalesce(jsonb_object_agg(y.id, y.version), '{}')
                      from (select k.id, k.version from public.contrato_claves k
                             where k.servicio_id = j.servicio_id
                               and (k.contrato_id = c.id
                                    or k.id in (select (a ->> 'id')::uuid from jsonb_array_elements(v_antes) a))
                            union all
                            select g.id, g.version from public.contrato_grupos g
                             where g.servicio_id = j.servicio_id
                               and (g.contrato_id = c.id
                                    or g.id in (select (a ->> 'id')::uuid from jsonb_array_elements(v_antes) a))) y)
   where x.id = v_id;

  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return query select v_id, v_version, false;
exception when exclusion_violation then
  raise exception 'Una clave o un grupo quedaría con dos proveedores a la vez. Revisa las fechas'
    using errcode = '22023', hint = 'exclusividad';
end $$;

-- ── 2. Deshacer ──────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_deshacer_excel_material(p_importacion uuid, p_version integer)
returns integer
language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_variable
declare
  j public.personal := app.exigir_jefatura_de_material();
  imp public.importaciones_contrato;
  c public.contratos_material;
  v_cambio integer;
  v_ids uuid[];
  v_otro uuid;
  v_version integer;
begin
  select * into imp from public.importaciones_contrato x
   where x.id = p_importacion and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for update;
  if imp.id is null then
    raise exception 'Esa carga no es de tu servicio' using errcode = '42501';
  end if;
  select * into c from public.contratos_material x
   where x.id = imp.contrato_id and x.servicio_id = j.servicio_id
     for update;
  if imp.estado = 'deshecha' then
    return c.version;
  end if;
  if p_version is null or imp.version <> p_version then
    raise exception 'Alguien cambió esta carga' using errcode = '40001', hint = 'conflicto_version';
  end if;

  -- Nada de lo que tocó cambió después.
  select count(*) into v_cambio
    from jsonb_each_text(imp.despues) d
   where not exists (select from public.contrato_claves k
                      where k.id = d.key::uuid and k.servicio_id = j.servicio_id and k.version = d.value::integer)
     and not exists (select from public.contrato_grupos g
                      where g.id = d.key::uuid and g.servicio_id = j.servicio_id and g.version = d.value::integer);
  if v_cambio > 0 or exists (
       select from public.contrato_claves k
        where k.servicio_id = j.servicio_id and k.contrato_id = c.id and not imp.despues ? k.id::text)
     or exists (
       select from public.contrato_grupos g
        where g.servicio_id = j.servicio_id and g.contrato_id = c.id and not imp.despues ? g.id::text) then
    raise exception 'Este contrato cambió después de subir el Excel: ya no se puede deshacer de un golpe'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  select coalesce(array_agg((a ->> 'id')::uuid), '{}') into v_ids from jsonb_array_elements(imp.antes) a;

  -- 1. Este contrato: lo que nació con la carga se apaga; lo demás vuelve a como estaba.
  update public.contrato_claves k set activo = false, actualizado_por = j.id
   where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo and not k.id = any (v_ids);
  update public.contrato_grupos g set activo = false, actualizado_por = j.id
   where g.servicio_id = j.servicio_id and g.contrato_id = c.id and g.activo and not g.id = any (v_ids);
  update public.contrato_grupos g
     set activo = (a ->> 'activo')::boolean, pasa_en = (a ->> 'pasa_en')::date,
         orden = (a ->> 'orden')::smallint, actualizado_por = j.id
    from jsonb_array_elements(imp.antes) a
   where a ->> 't' = 'g' and g.id = (a ->> 'id')::uuid and g.servicio_id = j.servicio_id
     and g.contrato_id = c.id
     and (g.activo, g.pasa_en, g.orden) is distinct from
         ((a ->> 'activo')::boolean, (a ->> 'pasa_en')::date, (a ->> 'orden')::smallint);
  update public.contrato_claves k
     set activo = (a ->> 'activo')::boolean, pasa_en = (a ->> 'pasa_en')::date,
         precio_unitario = (a ->> 'precio_unitario')::numeric, grupo_id = (a ->> 'grupo_id')::uuid,
         cantidad_maxima = (a ->> 'cantidad_maxima')::integer, marca = a ->> 'marca',
         fabricante = a ->> 'fabricante', registro_sanitario = a ->> 'registro_sanitario',
         orden = (a ->> 'orden')::smallint, actualizado_por = j.id
    from jsonb_array_elements(imp.antes) a
   where a ->> 't' = 'k' and k.id = (a ->> 'id')::uuid and k.servicio_id = j.servicio_id
     and k.contrato_id = c.id
     and (k.activo, k.pasa_en, k.precio_unitario, k.grupo_id, k.cantidad_maxima, k.marca, k.fabricante,
          k.registro_sanitario, k.orden) is distinct from
         ((a ->> 'activo')::boolean, (a ->> 'pasa_en')::date, (a ->> 'precio_unitario')::numeric,
          (a ->> 'grupo_id')::uuid, (a ->> 'cantidad_maxima')::integer, a ->> 'marca', a ->> 'fabricante',
          a ->> 'registro_sanitario', (a ->> 'orden')::smallint);
  perform app.recalcular_vigencias_contrato(c.id);

  -- 2. Los contratos de otros proveedores que se cortaron: vuelven a como estaban.
  update public.contrato_grupos g
     set activo = (a ->> 'activo')::boolean, pasa_en = (a ->> 'pasa_en')::date, actualizado_por = j.id
    from jsonb_array_elements(imp.antes) a
   where a ->> 't' = 'g' and g.id = (a ->> 'id')::uuid and g.servicio_id = j.servicio_id
     and g.contrato_id <> c.id
     and (g.activo, g.pasa_en) is distinct from ((a ->> 'activo')::boolean, (a ->> 'pasa_en')::date);
  update public.contrato_claves k
     set activo = (a ->> 'activo')::boolean, pasa_en = (a ->> 'pasa_en')::date, actualizado_por = j.id
    from jsonb_array_elements(imp.antes) a
   where a ->> 't' = 'k' and k.id = (a ->> 'id')::uuid and k.servicio_id = j.servicio_id
     and k.contrato_id <> c.id
     and (k.activo, k.pasa_en) is distinct from ((a ->> 'activo')::boolean, (a ->> 'pasa_en')::date);
  for v_otro in select distinct (a ->> 'contrato_id')::uuid from jsonb_array_elements(imp.antes) a
                 where (a ->> 'contrato_id')::uuid <> c.id loop
    perform app.recalcular_vigencias_contrato(v_otro);
    update public.contratos_material x set actualizado_por = j.id
     where x.id = v_otro and x.servicio_id = j.servicio_id;
  end loop;

  update public.importaciones_contrato x
     set estado = 'deshecha', deshecha_en = now(), deshecha_por = j.id, actualizado_por = j.id
   where x.id = imp.id;
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return v_version;
exception when exclusion_violation then
  raise exception 'Al deshacer, una clave o un grupo quedaría con dos proveedores a la vez'
    using errcode = '22023', hint = 'exclusividad';
end $$;

-- ── 3. Lecturas ──────────────────────────────────────────────────────────────────────────────────
create or replace function app.carga_excel_material(p_id uuid)
returns table (id uuid, contrato_id uuid, empresa_id uuid, estado text, version integer,
               archivo text, creado_en timestamptz, quien text, renglones integer, claves integer,
               grupos integer, fuera integer, discrepancias integer, sistemas jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
begin
  return query
    with imp as (
      select i.*, c.vigente_desde, c.vigente_hasta
        from public.importaciones_contrato i
        join public.contratos_material c on c.id = i.contrato_id and c.servicio_id = j.servicio_id
       where i.id = p_id and i.servicio_id = j.servicio_id and i.unidad_id = j.unidad_id
    ), aplicadas as (
      select distinct r.clave_aplicada as clave
        from public.importacion_renglones r, imp
       where r.servicio_id = j.servicio_id and r.importacion_id = imp.id and r.clave_aplicada is not null
    ), cc as (
      select x.clave
        from imp, app.contratos_de_claves_en(j.servicio_id, greatest(imp.vigente_desde, least(v_hoy, imp.vigente_hasta))) x
    ), renglones as (
      select r.sistema_id, r.id,
             case r.tipo when 'pieza' then array[r.clave]
                  else coalesce((select array_agg(jc.clave) from public.juego_claves jc
                                  where jc.servicio_id = j.servicio_id and jc.juego_id = r.juego_id
                                    and jc.activo), '{}') end as claves
        from public.sistema_renglones r
       where r.servicio_id = j.servicio_id and r.unidad_id = j.unidad_id and r.activo
    ), usan as (
      select s.id, s.nombre, s.origen,
             count(*) filter (where exists (select from unnest(r.claves) k
                                             where not exists (select from cc where cc.clave = k)))::integer as sin_contrato
        from public.sistemas_material s
        join renglones r on r.sistema_id = s.id
       where s.servicio_id = j.servicio_id and s.unidad_id = j.unidad_id and s.activo
         and exists (select from renglones r2, unnest(r2.claves) k2
                      where r2.sistema_id = s.id and k2 in (select a.clave from aplicadas a))
       group by s.id, s.nombre, s.origen
    )
    select imp.id, imp.contrato_id, imp.empresa_id, imp.estado, imp.version, imp.archivo, imp.creado_en,
           p.nombre_completo, imp.renglones, imp.claves, imp.grupos, imp.fuera, imp.discrepancias,
           coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.nombre, 'origen', u.origen,
                                                         'sin_contrato', u.sin_contrato)
                                      order by u.sin_contrato > 0 desc, u.nombre)
                       from usan u), '[]')
      from imp
      join public.personal p on p.id = imp.creado_por and p.servicio_id = j.servicio_id;
end $$;

create or replace function app.cargas_excel_material(p_empresa uuid)
returns table (id uuid, contrato_id uuid, estado text, version integer, archivo text,
               creado_en timestamptz, quien text, claves integer, grupos integer, fuera integer,
               discrepancias integer, decisiones jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return query
    select i.id, i.contrato_id, i.estado, i.version, i.archivo, i.creado_en, p.nombre_completo,
           i.claves, i.grupos, i.fuera, i.discrepancias,
           coalesce((select jsonb_agg(jsonb_build_object(
                              'tipo', d.tipo, 'fila', d.fila, 'clave', d.clave, 'grupo', d.grupo,
                              'descripcion_contrato', d.descripcion_contrato,
                              'descripcion_catalogo', d.descripcion_catalogo,
                              'precio_contrato', d.precio_contrato,
                              'precio_referencia', d.precio_referencia, 'referencia', d.referencia,
                              'decision', d.decision, 'clave_corregida', d.clave_corregida,
                              'nombre_corregida', (select coalesce(m.nombre_corto, n.nombre_corto)
                                                     from public.claves_material_nacional n
                                                     left join public.claves_material m
                                                       on m.clave = n.clave and m.servicio_id = j.servicio_id
                                                      and m.unidad_id = j.unidad_id
                                                    where n.clave = d.clave_corregida),
                              'nota', d.nota, 'quien', q.nombre_completo, 'cuando', d.decidido_en)
                            order by d.fila nulls last, d.tipo)
                       from public.contrato_discrepancias d
                       join public.personal q on q.id = d.decidido_por and q.servicio_id = j.servicio_id
                      where d.servicio_id = j.servicio_id and d.importacion_id = i.id), '[]')
      from public.importaciones_contrato i
      join public.personal p on p.id = i.creado_por and p.servicio_id = j.servicio_id
     where i.servicio_id = j.servicio_id and i.unidad_id = j.unidad_id and i.empresa_id = p_empresa
     order by i.creado_en desc, i.id;
end $$;

create or replace function app.acomodo_excel_material(p_empresa uuid)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return (select i.acomodo from public.importaciones_contrato i
           where i.servicio_id = j.servicio_id and i.unidad_id = j.unidad_id and i.empresa_id = p_empresa
             and i.estado = 'aplicada'
           order by i.creado_en desc, i.id desc
           limit 1);
end $$;

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.fn_deshacer_excel_material(uuid, integer) from public, anon, authenticated, service_role;
revoke all on function app.carga_excel_material(uuid) from public, anon, authenticated, service_role;
revoke all on function app.cargas_excel_material(uuid) from public, anon, authenticated, service_role;
revoke all on function app.acomodo_excel_material(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function app.fn_deshacer_excel_material(uuid, integer) to authenticated;
grant execute on function app.carga_excel_material(uuid) to authenticated;
grant execute on function app.cargas_excel_material(uuid) to authenticated;
grant execute on function app.acomodo_excel_material(uuid) to authenticated;
