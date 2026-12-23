-- 1306 · Material de osteosíntesis, etapa 2: lecturas y escrituras de proveedores y contratos.
-- Origen: docs/especificacion/material-de-osteosintesis.md §2 («una clave, y un grupo, solo puede
-- estar con un proveedor en un mismo periodo… "Pasarlo a este proveedor" o "Dejarlo donde
-- está". El cambio cuenta desde la fecha de inicio del contrato nuevo»), §3 (embudo y extensión:
-- «la app nunca impide pedir material») y §10; plan técnico docs/propuestas/material-plan-tecnico.md
-- §2; maqueta docs/maquetas/material-configuracion.html («Proveedores y contratos»).
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
-- Todo, lecturas incluidas, solo para el jefe titular o el suplente vigente del servicio de la
-- sesión (app.exigir_jefatura_de_material, 1302): aquí hay precios. Cualquier otro, 42501. Un id
-- que no es del servicio de la sesión, 42501. «Hoy» = app.hoy_del_servicio(servicio).
--
-- Estado de un contrato en una fecha (app.estado_contrato_material): 'proximo' (empieza después),
-- 'vigente' (dentro de su vigencia), 'extension' (ya venció y su empresa no ha empezado otro
-- contrato después: sigue solo, mismos precios) o 'anterior'.
--
-- Lecturas:
--   app.empresas_proveedoras()                                                       [authenticated]
--     → table (id uuid, nombre text, contacto text, telefono text, correo text, activo boolean,
--              version integer, contratos integer, contrato_id uuid, numero text, anio smallint,
--              estado text, extension_desde date, grupos integer, claves integer)
--     Las empresas del servicio por nombre. contrato_*: el contrato que se resume en la lista (el
--     vigente o en extensión; si no hay, el más reciente; nulos sin contrato). grupos y claves:
--     los que trae hoy (sin lo que ya pasó a otro proveedor).
--   app.empresa_proveedora(p_id uuid)                                                [authenticated]
--     → table (id uuid, nombre text, contacto text, telefono text, correo text, activo boolean,
--              version integer, contratos jsonb, personas jsonb)
--     contratos, del más reciente al más viejo: {id, numero, anio, vigente_desde, vigente_hasta,
--       partida, monto_minimo, monto_maximo, estado, extension_desde, version,
--       extensiones: [{id, desde, monto, nota, version}],
--       grupos: [{id, nombre, claves, sin_precio, pasa_en, version}]}.
--     personas (solo lectura; las administra Acceso): [{nombre, activo}] de
--     proveedores_miembros cuya referencia_externa es esta empresa. Cero filas si no es del
--     servicio.
--   app.grupo_contrato_material(p_id uuid)                                           [authenticated]
--     → table (id uuid, nombre text, pasa_en date, version integer, contrato_id uuid,
--              contrato_numero text, contrato_anio smallint, contrato_version integer,
--              empresa_id uuid, empresa text, otros_grupos jsonb, claves jsonb)
--     claves: [{id, clave, nombre_corto, precio_unitario, pasa_en, version, excluida}] en orden;
--     otros_grupos: [{id, nombre}] del mismo contrato (para «Mover a otro grupo»).
--   app.grupos_material_disponibles(p_desde date default null, p_hasta date default null,
--                                   p_contrato uuid default null)                     [authenticated]
--     → table (nombre text, claves jsonb, de_empresa text, en_contrato boolean, duenos jsonb)
--     Los grupos que ya existen en algún contrato del servicio (uno por nombre: el del contrato más
--     reciente; sin los que se quedaron sin claves), con sus claves [{clave, nombre_corto, tipo_clave}]. en_contrato: ya está activo en p_contrato.
--     duenos: quién los trae en [p_desde, p_hasta] (fuera de p_contrato), por nombre del grupo o
--     por alguna de sus claves: [{tipo: 'grupo'|'clave', clave, empresa, contrato_id, numero, anio,
--     desde_cambio}] (desde_cambio = desde cuándo pasaría si se pasa). Fechas nulas: las de
--     p_contrato, o hoy.
--   app.claves_contratadas_material(p_fecha date default null)                       [authenticated]
--     → table (clave text, contrato_clave_id uuid, contrato_id uuid, numero text, anio smallint,
--              empresa_id uuid, empresa text, en_extension boolean, precio_unitario numeric)
--     Quién trae cada clave en esa fecha (hoy si es nula); las no contratadas no salen.
--   app.reparto_sistemas_material(p_fecha date default null)                         [authenticated]
--     → table (sistema_id uuid, empresas jsonb, sin_contrato integer)
--     Por sistema: [{empresa_id, empresa, renglones}] (de más a menos renglones) y cuántos
--     renglones tienen alguna clave sin contrato en esa fecha.
--
-- Escrituras (40001 con hint conflicto_version si la versión no es la vigente; 22023 con mensaje
-- llano; 22023 con hint exclusividad cuando una clave o un grupo quedaría con dos proveedores):
--   app.fn_agregar_contrato_material(p_empresa uuid, p_proveedor jsonb, p_contrato jsonb,
--                                    p_grupos jsonb) → table (empresa_id uuid, contrato_id uuid)
--     El embudo completo en un solo paso, todo o nada. p_empresa nulo: crea la empresa de
--     p_proveedor {nombre, contacto, telefono, correo}. p_contrato {numero, anio, vigente_desde,
--     vigente_hasta, partida, monto_minimo, monto_maximo} (partida y montos opcionales). p_grupos:
--     como en fn_agregar_grupos_contrato ('[]' = sin grupos todavía).
--   app.fn_guardar_empresa_proveedora(p_id uuid, p_nombre text, p_contacto text, p_telefono text,
--                                     p_correo text, p_version integer) → integer (versión nueva)
--   app.fn_guardar_contrato_material(p_id uuid, p_numero text, p_anio integer, p_desde date,
--                                    p_hasta date, p_partida text, p_monto_minimo numeric,
--                                    p_monto_maximo numeric, p_version integer) → integer
--     Cambiar la vigencia recalcula el periodo de sus grupos y claves; si choca con otro contrato,
--     22023 (exclusividad) y no cambia nada.
--   app.fn_agregar_grupos_contrato(p_contrato uuid, p_grupos jsonb, p_version integer) → integer
--     p_grupos: [{"nombre": "Grupo 3 · Placas…", "claves": ["060.725.1642", …], "pasar": bool}].
--     Un nombre que ya está en el contrato le agrega las claves que le falten (así se agregan
--     piezas a un grupo); si no, crea el grupo. Las claves llegan sin precio. Una clave que ya
--     está en otro grupo del contrato se queda donde está. Si el grupo o alguna clave ya la trae
--     otro contrato en esas fechas: sin "pasar", 22023 (exclusividad); con "pasar", el otro deja
--     de traerla desde el inicio de este contrato (o queda fuera si empieza el mismo día o
--     después). Devuelve la versión nueva del contrato.
--   app.fn_quitar_grupo_contrato(p_grupo uuid, p_version integer) → integer
--   app.fn_mover_clave_contrato(p_fila uuid, p_grupo uuid, p_version integer) → integer
--     p_version: la del CONTRATO. Devuelven la versión nueva del contrato.
--   app.fn_poner_precio_contrato(p_fila uuid, p_precio numeric, p_version integer) → integer
--     Precio unitario sin IVA (nulo = sin precio; $1.00 vale). p_version: la de la fila.
--   app.fn_anotar_extension_contrato(p_contrato uuid, p_desde date, p_monto numeric,
--                                    p_nota text) → uuid
--   app.fn_anular_extension_contrato(p_id uuid, p_version integer) → void
--
-- Varias unidades: cada función obtiene el servicio y la unidad de la SESIÓN en su primera línea
-- (nunca de un parámetro) y filtra por ellos en cada lectura y escritura; los ids que llegan solo
-- se buscan dentro de ese servicio.

-- ── 1. Piezas internas ───────────────────────────────────────────────────────────────────────────
-- Texto de una sola línea (MISMA definición de 1312, que corre después en el orden de archivos).
create or replace function app.renglon_de_texto(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select nullif(btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')), '')
$$;
revoke all on function app.renglon_de_texto(text) from public, anon, authenticated, service_role;

create or replace function app.estado_contrato_material(c public.contratos_material, p_fecha date)
returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
           when c.vigente_desde > p_fecha then 'proximo'
           when p_fecha <= c.vigente_hasta then 'vigente'
           when not exists (select from public.contratos_material o
                             where o.servicio_id = c.servicio_id and o.empresa_id = c.empresa_id
                               and o.activo and o.id <> c.id
                               and o.vigente_desde > c.vigente_hasta and o.vigente_desde <= p_fecha)
             then 'extension'
           else 'anterior' end
$$;

-- Quién trae cada clave en una fecha. Primero el periodo nominal (único por la exclusión); si no,
-- el contrato en extensión que la traía hasta su fin natural, mientras nadie la haya tomado
-- después y su empresa no haya empezado otro contrato.
create or replace function app.contratos_de_claves_en(p_servicio uuid, p_fecha date)
returns table (clave text, contrato_clave_id uuid, contrato_id uuid, empresa_id uuid,
               en_extension boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with filas as (
    select k.id, k.clave, k.contrato_id, k.vigente_desde, k.vigente_hasta, c.empresa_id,
           c.vigente_hasta as fin_contrato
      from public.contrato_claves k
      join public.contratos_material c on c.id = k.contrato_id and c.servicio_id = k.servicio_id
     where k.servicio_id = p_servicio and k.activo and c.activo
       and k.vigente_desde < k.vigente_hasta
  ), directas as (
    select distinct on (f.clave) f.clave, f.id, f.contrato_id, f.empresa_id, false as en_extension
      from filas f
     where f.vigente_desde <= p_fecha and p_fecha < f.vigente_hasta
     order by f.clave, f.vigente_desde desc
  ), extension as (
    select distinct on (f.clave) f.clave, f.id, f.contrato_id, f.empresa_id, true as en_extension
      from filas f
     where f.vigente_hasta = f.fin_contrato + 1 and f.fin_contrato < p_fecha
       and not exists (select from directas d where d.clave = f.clave)
       and not exists (select from public.contratos_material o
                        where o.servicio_id = p_servicio and o.empresa_id = f.empresa_id and o.activo
                          and o.id <> f.contrato_id
                          and o.vigente_desde > f.fin_contrato and o.vigente_desde <= p_fecha)
       and not exists (select from filas g
                        where g.clave = f.clave and g.id <> f.id
                          and g.vigente_desde >= f.vigente_hasta and g.vigente_desde <= p_fecha)
     order by f.clave, f.vigente_hasta desc
  )
  select clave, id, contrato_id, empresa_id, en_extension from directas
  union all
  select clave, id, contrato_id, empresa_id, en_extension from extension
$$;

-- El periodo de cada grupo y clave de un contrato: [inicio, mínimo de (fin + 1, pasa_en)).
create or replace function app.recalcular_vigencias_contrato(p_contrato uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.contratos_material;
begin
  select * into c from public.contratos_material x where x.id = p_contrato;
  update public.contrato_grupos g
     set vigente_desde = c.vigente_desde,
         vigente_hasta = greatest(c.vigente_desde, least(c.vigente_hasta + 1, coalesce(g.pasa_en, 'infinity')))
   where g.servicio_id = c.servicio_id and g.contrato_id = c.id
     and (g.vigente_desde, g.vigente_hasta) is distinct from
         (c.vigente_desde, greatest(c.vigente_desde, least(c.vigente_hasta + 1, coalesce(g.pasa_en, 'infinity'))));
  update public.contrato_claves k
     set vigente_desde = c.vigente_desde,
         vigente_hasta = greatest(c.vigente_desde, least(c.vigente_hasta + 1,
                                  coalesce(g.pasa_en, 'infinity'), coalesce(k.pasa_en, 'infinity')))
    from public.contrato_grupos g
   where g.id = k.grupo_id and g.servicio_id = c.servicio_id
     and k.servicio_id = c.servicio_id and k.contrato_id = c.id
     and (k.vigente_desde, k.vigente_hasta) is distinct from
         (c.vigente_desde, greatest(c.vigente_desde, least(c.vigente_hasta + 1,
                                    coalesce(g.pasa_en, 'infinity'), coalesce(k.pasa_en, 'infinity'))));
end $$;

-- Lo que otro contrato del servicio trae en [p_desde, p_hasta] (hasta incluido): grupos por nombre
-- comparable y claves. Fuera p_contrato.
create or replace function app.choques_contrato_material(p_servicio uuid, p_unidad uuid,
                                                         p_contrato uuid, p_desde date,
                                                         p_hasta date, p_nombres text[],
                                                         p_claves text[])
returns table (tipo text, nombre text, clave text, grupo_id uuid, fila_id uuid, contrato_id uuid,
               numero text, anio smallint, empresa text, otro_desde date)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select 'grupo', g.nombre, null::text, g.id, null::uuid, c.id, c.numero, c.anio, e.nombre,
         g.vigente_desde
    from public.contrato_grupos g
    join public.contratos_material c on c.id = g.contrato_id and c.servicio_id = p_servicio
    join public.empresas_proveedoras e on e.id = c.empresa_id and e.servicio_id = p_servicio
   where g.servicio_id = p_servicio and g.activo and c.activo
     and g.contrato_id is distinct from p_contrato
     and g.nombre_comparable = any (p_nombres)
     and daterange(g.vigente_desde, g.vigente_hasta, '[)') && daterange(p_desde, p_hasta + 1, '[)')
  union all
  select 'clave', coalesce(m.nombre_corto, n.nombre_corto), k.clave, k.grupo_id, k.id, c.id,
         c.numero, c.anio, e.nombre, k.vigente_desde
    from public.contrato_claves k
    join public.contratos_material c on c.id = k.contrato_id and c.servicio_id = p_servicio
    join public.empresas_proveedoras e on e.id = c.empresa_id and e.servicio_id = p_servicio
    join public.claves_material_nacional n on n.clave = k.clave
    left join public.claves_material m
      on m.clave = k.clave and m.servicio_id = p_servicio and m.unidad_id = p_unidad
   where k.servicio_id = p_servicio and k.activo and c.activo
     and k.contrato_id is distinct from p_contrato
     and k.clave = any (p_claves)
     and daterange(k.vigente_desde, k.vigente_hasta, '[)') && daterange(p_desde, p_hasta + 1, '[)')
$$;

-- Datos del contrato tal como llegan → normalizados y validados. 22023 con mensaje llano.
create or replace function app.validar_contrato_material(
  p_servicio uuid, p_id uuid, p_numero text, p_anio integer, p_desde date, p_hasta date,
  p_partida text, p_monto_minimo numeric, p_monto_maximo numeric,
  out numero text, out partida text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_variable
declare
  v_choca text;
begin
  numero := app.renglon_de_texto(p_numero);
  partida := app.renglon_de_texto(p_partida);
  if numero is null or length(numero) > 60 or app.nombre_material_comparable(numero) = '' then
    raise exception 'Escribe el número de contrato (hasta 60 letras)' using errcode = '22023';
  end if;
  if p_anio is null or p_anio not between 2000 and 2100 then
    raise exception 'El año del contrato no es válido' using errcode = '22023';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'Pon desde cuándo y hasta cuándo es vigente' using errcode = '22023';
  end if;
  if p_desde > p_hasta then
    raise exception 'La vigencia termina antes de empezar' using errcode = '22023';
  end if;
  if partida is not null and length(partida) > 120 then
    raise exception 'La partida lleva hasta 120 letras' using errcode = '22023';
  end if;
  if (p_monto_minimo is not null and p_monto_minimo < 0) or (p_monto_maximo is not null and p_monto_maximo < 0)
     or p_monto_minimo >= 1e12 or p_monto_maximo >= 1e12 then
    raise exception 'Los montos no son válidos' using errcode = '22023';
  end if;
  if p_monto_minimo > p_monto_maximo then
    raise exception 'El monto mínimo es mayor que el máximo' using errcode = '22023';
  end if;
  select x.numero into v_choca from public.contratos_material x
   where x.servicio_id = p_servicio and x.numero_comparable = app.nombre_material_comparable(numero)
     and x.id is distinct from p_id;
  if v_choca is not null then
    raise exception 'Ya hay un contrato con ese número: %', v_choca using errcode = '22023';
  end if;
end $$;

-- Pone grupos y claves en un contrato (ver fn_agregar_grupos_contrato). Interna: la llama quien ya
-- exigió la jefatura y bloqueó el contrato.
create or replace function app.poner_grupos_contrato_material(j public.personal, p_contrato uuid,
                                                              p_grupos jsonb)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  c public.contratos_material;
  e jsonb;
  x jsonb;
  v_nombre text;
  v_claves text[];
  v_clave text;
  v_pasar boolean;
  v_grupo uuid;
  v_fila public.contrato_claves;
  ch record;
  v_desde date;
  v_otros uuid[] := '{}';
  v_vistos text[] := '{}';
  v_orden integer;
begin
  select * into c from public.contratos_material k where k.id = p_contrato and k.servicio_id = v_servicio;
  if p_grupos is null or jsonb_typeof(p_grupos) <> 'array' then
    raise exception 'Grupos inválidos' using errcode = '22023';
  end if;
  if jsonb_array_length(p_grupos) > 80 then
    raise exception 'Caben hasta 80 grupos a la vez' using errcode = '22023';
  end if;
  -- Validar todo antes de tocar nada.
  for e in select y from jsonb_array_elements(p_grupos) y loop
    if jsonb_typeof(e) <> 'object' or coalesce(jsonb_typeof(e -> 'claves'), 'array') <> 'array'
       or coalesce(jsonb_typeof(e -> 'pasar'), 'null') not in ('boolean', 'null')
       or coalesce(jsonb_typeof(e -> 'nombre'), 'null') <> 'string' then
      raise exception 'Grupo inválido' using errcode = '22023';
    end if;
    v_nombre := app.renglon_de_texto(e ->> 'nombre');
    if v_nombre is null or length(v_nombre) not between 2 and 120
       or app.nombre_material_comparable(v_nombre) = '' then
      raise exception 'El nombre del grupo lleva de 2 a 120 letras' using errcode = '22023';
    end if;
    if app.nombre_material_comparable(v_nombre) = any (v_vistos) then
      raise exception 'El grupo «%» viene dos veces', v_nombre using errcode = '22023';
    end if;
    v_vistos := v_vistos || app.nombre_material_comparable(v_nombre);
    if jsonb_array_length(coalesce(e -> 'claves', '[]')) > 300 then
      raise exception 'Caben hasta 300 claves por grupo' using errcode = '22023';
    end if;
    v_claves := '{}';
    for x in select y from jsonb_array_elements(coalesce(e -> 'claves', '[]')) y loop
      v_clave := app.clave_material_canonica(x #>> '{}');
      if jsonb_typeof(x) <> 'string' or v_clave is null
         or not exists (select from public.claves_material_nacional n where n.clave = v_clave) then
        raise exception 'Esa clave no está en el catálogo: %', coalesce(x #>> '{}', 'vacía')
          using errcode = '22023';
      end if;
      if v_clave = any (v_claves) then
        raise exception 'La clave % está dos veces en el grupo', v_clave using errcode = '22023';
      end if;
      v_claves := v_claves || v_clave;
    end loop;
    -- ¿Ya lo trae otro contrato en estas fechas?
    if not coalesce((e ->> 'pasar')::boolean, false) then
      select * into ch from app.choques_contrato_material(v_servicio, v_unidad, c.id, c.vigente_desde,
                                                          c.vigente_hasta,
                                                          array[app.nombre_material_comparable(v_nombre)],
                                                          v_claves)
       order by tipo desc, nombre limit 1;
      if found then
        raise exception '%', case ch.tipo
            when 'grupo' then format('Ese grupo ya lo trae %s (contrato %s): «%s». Pásalo a este proveedor o déjalo donde está',
                                     ch.empresa, ch.numero, ch.nombre)
            else format('La clave %s (%s) ya la trae %s (contrato %s) en esas fechas. Pásala a este proveedor o déjala donde está',
                        ch.clave, ch.nombre, ch.empresa, ch.numero) end
          using errcode = '22023', hint = 'exclusividad';
      end if;
    end if;
  end loop;

  -- Aplicar.
  for e in select y from jsonb_array_elements(p_grupos) y loop
    v_nombre := app.renglon_de_texto(e ->> 'nombre');
    v_pasar := coalesce((e ->> 'pasar')::boolean, false);
    select coalesce(array_agg(app.clave_material_canonica(y #>> '{}') order by o), '{}') into v_claves
      from jsonb_array_elements(coalesce(e -> 'claves', '[]')) with ordinality z (y, o);

    -- «Pasarlo a este proveedor»: el otro deja de traerlo desde el inicio de este contrato.
    if v_pasar then
      for ch in select * from app.choques_contrato_material(v_servicio, v_unidad, c.id, c.vigente_desde,
                                                            c.vigente_hasta,
                                                            array[app.nombre_material_comparable(v_nombre)],
                                                            v_claves) loop
        v_desde := greatest(c.vigente_desde, ch.otro_desde);
        if ch.tipo = 'grupo' then
          if v_desde <= ch.otro_desde then
            update public.contrato_grupos g set activo = false, actualizado_por = j.id
             where g.id = ch.grupo_id and g.servicio_id = v_servicio;
            update public.contrato_claves k set activo = false, actualizado_por = j.id
             where k.grupo_id = ch.grupo_id and k.servicio_id = v_servicio and k.activo;
          else
            update public.contrato_grupos g
               set pasa_en = least(coalesce(g.pasa_en, 'infinity'), v_desde), actualizado_por = j.id
             where g.id = ch.grupo_id and g.servicio_id = v_servicio;
          end if;
        else
          if v_desde <= ch.otro_desde then
            update public.contrato_claves k set activo = false, actualizado_por = j.id
             where k.id = ch.fila_id and k.servicio_id = v_servicio;
          else
            update public.contrato_claves k
               set pasa_en = least(coalesce(k.pasa_en, 'infinity'), v_desde), actualizado_por = j.id
             where k.id = ch.fila_id and k.servicio_id = v_servicio;
          end if;
        end if;
        if not ch.contrato_id = any (v_otros) then
          v_otros := v_otros || ch.contrato_id;
        end if;
      end loop;
      for v_grupo in select unnest(v_otros) loop
        perform app.recalcular_vigencias_contrato(v_grupo);
        update public.contratos_material k set actualizado_por = j.id
         where k.id = v_grupo and k.servicio_id = v_servicio;
      end loop;
      v_otros := '{}';
    end if;

    -- El grupo: el que ya tiene ese nombre en el contrato (se reactiva) o uno nuevo.
    select g.id into v_grupo from public.contrato_grupos g
     where g.servicio_id = v_servicio and g.contrato_id = c.id
       and g.nombre_comparable = app.nombre_material_comparable(v_nombre);
    if v_grupo is null then
      select coalesce(max(g.orden) + 1, 0) into v_orden from public.contrato_grupos g
       where g.servicio_id = v_servicio and g.contrato_id = c.id;
      insert into public.contrato_grupos (unidad_id, servicio_id, contrato_id, nombre, orden,
                                          vigente_desde, vigente_hasta, creado_por, actualizado_por)
      values (v_unidad, v_servicio, c.id, v_nombre, v_orden, c.vigente_desde, c.vigente_hasta + 1,
              j.id, j.id)
      returning id into v_grupo;
    else
      update public.contrato_grupos g
         set activo = true, pasa_en = case when v_pasar or not g.activo then null else g.pasa_en end,
             actualizado_por = j.id
       where g.id = v_grupo and (not g.activo or (v_pasar and g.pasa_en is not null));
    end if;

    -- Sus claves (sin precio las nuevas).
    select coalesce(max(k.orden) + 1, 0) into v_orden from public.contrato_claves k
     where k.servicio_id = v_servicio and k.grupo_id = v_grupo;
    foreach v_clave in array v_claves loop
      select * into v_fila from public.contrato_claves k
       where k.servicio_id = v_servicio and k.contrato_id = c.id and k.clave = v_clave;
      if v_fila.id is null then
        insert into public.contrato_claves (unidad_id, servicio_id, contrato_id, grupo_id, clave,
                                            orden, vigente_desde, vigente_hasta, creado_por,
                                            actualizado_por)
        values (v_unidad, v_servicio, c.id, v_grupo, v_clave, v_orden, c.vigente_desde,
                c.vigente_desde, j.id, j.id);
        v_orden := v_orden + 1;
      elsif not v_fila.activo then
        update public.contrato_claves k
           set activo = true, grupo_id = v_grupo, pasa_en = null, orden = v_orden,
               vigente_hasta = k.vigente_desde, actualizado_por = j.id
         where k.id = v_fila.id;
        v_orden := v_orden + 1;
      elsif v_pasar and v_fila.pasa_en is not null then
        update public.contrato_claves k set pasa_en = null, actualizado_por = j.id where k.id = v_fila.id;
      end if;
      v_fila := null;
    end loop;
  end loop;

  perform app.recalcular_vigencias_contrato(c.id);
exception when exclusion_violation then
  raise exception 'Una clave o un grupo quedaría con dos proveedores a la vez. Revisa las fechas'
    using errcode = '22023', hint = 'exclusividad';
end $$;

-- El contrato del servicio de la sesión, bloqueado, con su versión revisada. 42501 / 40001.
create or replace function app.contrato_para_cambiar(j public.personal, p_id uuid, p_version integer)
returns public.contratos_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.contratos_material;
begin
  select * into c from public.contratos_material x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo
     for update;
  if c.id is null then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or c.version <> p_version then
    raise exception 'Alguien cambió este contrato' using errcode = '40001', hint = 'conflicto_version';
  end if;
  return c;
end $$;

-- ── 2. Lecturas ──────────────────────────────────────────────────────────────────────────────────
create or replace function app.empresas_proveedoras()
returns table (id uuid, nombre text, contacto text, telefono text, correo text, activo boolean,
               version integer, contratos integer, contrato_id uuid, numero text, anio smallint,
               estado text, extension_desde date, grupos integer, claves integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
begin
  return query
    with hoy as (select x.contrato_id from app.contratos_de_claves_en(j.servicio_id, v_hoy) x)
    select e.id, e.nombre, e.contacto, e.telefono, e.correo, e.activo, e.version,
           (select count(*)::integer from public.contratos_material c
             where c.servicio_id = j.servicio_id and c.empresa_id = e.id and c.activo),
           a.id, a.numero, a.anio, a.estado,
           case when a.estado = 'extension' then a.vigente_hasta + 1 end,
           (select count(*)::integer from public.contrato_grupos g
             where g.servicio_id = j.servicio_id and g.contrato_id = a.id and g.activo
               and (g.pasa_en is null or g.pasa_en > greatest(v_hoy, a.vigente_desde))),
           case when a.estado in ('vigente', 'extension')
                then (select count(*)::integer from hoy h where h.contrato_id = a.id)
                else (select count(*)::integer from public.contrato_claves k
                       where k.servicio_id = j.servicio_id and k.contrato_id = a.id and k.activo
                         and k.vigente_hasta > greatest(v_hoy, a.vigente_desde)) end
      from public.empresas_proveedoras e
      left join lateral (
        select c.id, c.numero, c.anio, c.vigente_desde, c.vigente_hasta,
               app.estado_contrato_material(c, v_hoy) as estado
          from public.contratos_material c
         where c.servicio_id = j.servicio_id and c.empresa_id = e.id and c.activo
         order by app.estado_contrato_material(c, v_hoy) in ('vigente', 'extension') desc,
                  c.vigente_desde desc, c.creado_en desc
         limit 1) a on true
     where e.servicio_id = j.servicio_id and e.unidad_id = j.unidad_id
     order by e.nombre, e.id;
end $$;

create or replace function app.empresa_proveedora(p_id uuid)
returns table (id uuid, nombre text, contacto text, telefono text, correo text, activo boolean,
               version integer, contratos jsonb, personas jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
begin
  return query
    select e.id, e.nombre, e.contacto, e.telefono, e.correo, e.activo, e.version,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', c.id, 'numero', c.numero, 'anio', c.anio,
                      'vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta,
                      'partida', c.partida, 'monto_minimo', c.monto_minimo,
                      'monto_maximo', c.monto_maximo, 'estado', c.estado,
                      'extension_desde', case when c.estado = 'extension' then c.vigente_hasta + 1 end,
                      'version', c.version,
                      'extensiones', coalesce((
                        select jsonb_agg(jsonb_build_object('id', x.id, 'desde', x.desde,
                                                            'monto', x.monto, 'nota', x.nota,
                                                            'version', x.version)
                                         order by x.desde, x.creado_en)
                          from public.contrato_extensiones x
                         where x.servicio_id = j.servicio_id and x.contrato_id = c.id and x.activo), '[]'),
                      'grupos', coalesce((
                        select jsonb_agg(jsonb_build_object(
                                 'id', g.id, 'nombre', g.nombre, 'pasa_en', g.pasa_en,
                                 'version', g.version,
                                 'claves', (select count(*) from public.contrato_claves k
                                             where k.servicio_id = j.servicio_id and k.grupo_id = g.id and k.activo),
                                 'sin_precio', (select count(*) from public.contrato_claves k
                                                 where k.servicio_id = j.servicio_id and k.grupo_id = g.id
                                                   and k.activo and k.precio_unitario is null))
                               order by g.orden, g.nombre)
                          from public.contrato_grupos g
                         where g.servicio_id = j.servicio_id and g.contrato_id = c.id and g.activo), '[]'))
                    order by c.vigente_desde desc, c.creado_en desc)
               from (select c0.*, app.estado_contrato_material(c0, v_hoy) as estado
                       from public.contratos_material c0
                      where c0.servicio_id = j.servicio_id and c0.empresa_id = e.id and c0.activo) c), '[]'),
           -- Personas con acceso (solo lectura; las administra Acceso). Sin llave hacia Acceso.
           coalesce((
             select jsonb_agg(jsonb_build_object('nombre', p.nombre_completo, 'activo', p.activo)
                              order by p.activo desc, p.nombre_completo)
               from public.proveedores_miembros m
               join public.personal p on p.id = m.personal_id and p.servicio_id = m.servicio_id
              where m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id
                and m.referencia_externa = e.id), '[]')
      from public.empresas_proveedoras e
     where e.id = p_id and e.servicio_id = j.servicio_id and e.unidad_id = j.unidad_id;
end $$;

create or replace function app.grupo_contrato_material(p_id uuid)
returns table (id uuid, nombre text, pasa_en date, version integer, contrato_id uuid,
               contrato_numero text, contrato_anio smallint, contrato_version integer,
               empresa_id uuid, empresa text, otros_grupos jsonb, claves jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return query
    select g.id, g.nombre, g.pasa_en, g.version, c.id, c.numero, c.anio, c.version, e.id, e.nombre,
           coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre)
                                      order by o.orden, o.nombre)
                       from public.contrato_grupos o
                      where o.servicio_id = j.servicio_id and o.contrato_id = c.id and o.activo
                        and o.id <> g.id), '[]'),
           coalesce((select jsonb_agg(jsonb_build_object(
                              'id', k.id, 'clave', k.clave,
                              'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                              'precio_unitario', k.precio_unitario, 'pasa_en', k.pasa_en,
                              'version', k.version, 'excluida', n.excluida_en is not null)
                            order by k.orden, k.clave)
                       from public.contrato_claves k
                       join public.claves_material_nacional n on n.clave = k.clave
                       left join public.claves_material m
                         on m.clave = k.clave and m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id
                      where k.servicio_id = j.servicio_id and k.grupo_id = g.id and k.activo), '[]')
      from public.contrato_grupos g
      join public.contratos_material c on c.id = g.contrato_id and c.servicio_id = j.servicio_id
      join public.empresas_proveedoras e on e.id = c.empresa_id and e.servicio_id = j.servicio_id
     where g.id = p_id and g.servicio_id = j.servicio_id and g.unidad_id = j.unidad_id
       and g.activo and c.activo;
end $$;

create or replace function app.grupos_material_disponibles(p_desde date default null,
                                                           p_hasta date default null,
                                                           p_contrato uuid default null)
returns table (nombre text, claves jsonb, de_empresa text, en_contrato boolean, duenos jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  c public.contratos_material;
  v_desde date;
  v_hasta date;
begin
  if p_contrato is not null then
    select * into c from public.contratos_material x
     where x.id = p_contrato and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
    if c.id is null then
      raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
    end if;
  end if;
  v_desde := coalesce(p_desde, c.vigente_desde, v_hoy);
  v_hasta := coalesce(p_hasta, c.vigente_hasta, v_desde);
  if v_desde > v_hasta then
    raise exception 'La vigencia termina antes de empezar' using errcode = '22023';
  end if;
  return query
    with ultimos as (
      select distinct on (g.nombre_comparable) g.id, g.nombre, g.nombre_comparable, e.nombre as empresa
        from public.contrato_grupos g
        join public.contratos_material k on k.id = g.contrato_id and k.servicio_id = j.servicio_id
        join public.empresas_proveedoras e on e.id = k.empresa_id and e.servicio_id = j.servicio_id
       where g.servicio_id = j.servicio_id and g.unidad_id = j.unidad_id and g.activo and k.activo
       order by g.nombre_comparable, (g.contrato_id = p_contrato) desc, k.vigente_desde desc, g.creado_en desc
    ), con_claves as (
      select u.*, coalesce((select array_agg(x.clave order by x.orden, x.clave)
                              from public.contrato_claves x
                             where x.servicio_id = j.servicio_id and x.grupo_id = u.id and x.activo), '{}') as lista
        from ultimos u
    )
    select u.nombre,
           coalesce((select jsonb_agg(jsonb_build_object('clave', l.clave,
                                                         'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                                                         'tipo_clave', n.tipo,
                                                         'descripcion', n.descripcion_completa)
                                      order by l.o)
                       from unnest(u.lista) with ordinality l (clave, o)
                       join public.claves_material_nacional n on n.clave = l.clave
                       left join public.claves_material m
                         on m.clave = l.clave and m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id), '[]'),
           u.empresa,
           p_contrato is not null and exists (
             select from public.contrato_grupos g
              where g.servicio_id = j.servicio_id and g.contrato_id = p_contrato and g.activo
                and g.nombre_comparable = u.nombre_comparable),
           coalesce((select jsonb_agg(jsonb_build_object(
                              'tipo', ch.tipo, 'clave', ch.clave, 'nombre', ch.nombre,
                              'empresa', ch.empresa, 'contrato_id', ch.contrato_id,
                              'numero', ch.numero, 'anio', ch.anio,
                              'desde_cambio', greatest(v_desde, ch.otro_desde))
                            order by ch.tipo desc, ch.clave)
                       from app.choques_contrato_material(j.servicio_id, j.unidad_id, p_contrato,
                                                          v_desde, v_hasta,
                                                          array[u.nombre_comparable], u.lista) ch), '[]')
      from con_claves u
     where cardinality(u.lista) > 0
     order by u.nombre;
end $$;

create or replace function app.claves_contratadas_material(p_fecha date default null)
returns table (clave text, contrato_clave_id uuid, contrato_id uuid, numero text, anio smallint,
               empresa_id uuid, empresa text, en_extension boolean, precio_unitario numeric)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return query
    select x.clave, x.contrato_clave_id, x.contrato_id, c.numero, c.anio, e.id, e.nombre,
           x.en_extension, k.precio_unitario
      from app.contratos_de_claves_en(j.servicio_id, coalesce(p_fecha, app.hoy_del_servicio(j.servicio_id))) x
      join public.contrato_claves k on k.id = x.contrato_clave_id and k.servicio_id = j.servicio_id
      join public.contratos_material c on c.id = x.contrato_id and c.servicio_id = j.servicio_id
      join public.empresas_proveedoras e on e.id = x.empresa_id and e.servicio_id = j.servicio_id
     where k.unidad_id = j.unidad_id
     order by x.clave;
end $$;

create or replace function app.reparto_sistemas_material(p_fecha date default null)
returns table (sistema_id uuid, empresas jsonb, sin_contrato integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return query
    with cc as (
      select x.clave, x.empresa_id, e.nombre as empresa
        from app.contratos_de_claves_en(j.servicio_id, coalesce(p_fecha, app.hoy_del_servicio(j.servicio_id))) x
        join public.empresas_proveedoras e on e.id = x.empresa_id and e.servicio_id = j.servicio_id
    ), renglones as (
      select r.sistema_id, r.id,
             case r.tipo when 'pieza' then array[r.clave]
                  else coalesce((select array_agg(jc.clave) from public.juego_claves jc
                                  where jc.servicio_id = j.servicio_id and jc.juego_id = r.juego_id
                                    and jc.activo), '{}') end as claves
        from public.sistema_renglones r
       where r.servicio_id = j.servicio_id and r.unidad_id = j.unidad_id and r.activo
    ), por_renglon as (
      select r.sistema_id, r.id, cc.empresa_id, cc.empresa,
             exists (select from unnest(r.claves) k where not exists (select from cc c2 where c2.clave = k)) as falta
        from renglones r
        left join lateral (select distinct c.empresa_id, c.empresa from cc c where c.clave = any (r.claves)) cc on true
    )
    select s.id,
           coalesce((select jsonb_agg(jsonb_build_object('empresa_id', t.empresa_id, 'empresa', t.empresa,
                                                         'renglones', t.n)
                                      order by t.n desc, t.empresa)
                       from (select p.empresa_id, p.empresa, count(distinct p.id)::integer as n
                               from por_renglon p
                              where p.sistema_id = s.id and p.empresa_id is not null
                              group by p.empresa_id, p.empresa) t), '[]'),
           (select count(distinct p.id)::integer from por_renglon p where p.sistema_id = s.id and p.falta)
      from public.sistemas_material s
     where s.servicio_id = j.servicio_id and s.unidad_id = j.unidad_id
     order by s.id;
end $$;

-- ── 3. Escrituras ────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_agregar_contrato_material(p_empresa uuid, p_proveedor jsonb,
                                                            p_contrato jsonb, p_grupos jsonb)
returns table (empresa_id uuid, contrato_id uuid)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_empresa uuid;
  v_contrato uuid;
  v_nombre text;
  v record;
  v_anio integer;
  v_desde date;
  v_hasta date;
  v_min numeric;
  v_max numeric;
begin
  if p_contrato is null or jsonb_typeof(p_contrato) <> 'object' then
    raise exception 'Datos del contrato inválidos' using errcode = '22023';
  end if;
  begin
    v_anio := (p_contrato ->> 'anio')::integer;
    v_desde := (p_contrato ->> 'vigente_desde')::date;
    v_hasta := (p_contrato ->> 'vigente_hasta')::date;
    v_min := (p_contrato ->> 'monto_minimo')::numeric;
    v_max := (p_contrato ->> 'monto_maximo')::numeric;
  exception when others then
    raise exception 'Datos del contrato inválidos' using errcode = '22023';
  end;

  if p_empresa is null then
    if p_proveedor is null or jsonb_typeof(p_proveedor) <> 'object' then
      raise exception 'Datos del proveedor inválidos' using errcode = '22023';
    end if;
    v_empresa := app.guardar_empresa_material(j, null, p_proveedor ->> 'nombre', p_proveedor ->> 'contacto',
                                              p_proveedor ->> 'telefono', p_proveedor ->> 'correo', null);
  else
    select x.id into v_empresa from public.empresas_proveedoras x
     where x.id = p_empresa and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       for update;
    if v_empresa is null then
      raise exception 'Ese proveedor no es de tu servicio' using errcode = '42501';
    end if;
  end if;

  select * into v from app.validar_contrato_material(v_servicio, null, p_contrato ->> 'numero', v_anio,
                                                     v_desde, v_hasta, p_contrato ->> 'partida',
                                                     v_min, v_max);
  begin
    insert into public.contratos_material (unidad_id, servicio_id, empresa_id, numero, anio,
                                           vigente_desde, vigente_hasta, partida, monto_minimo,
                                           monto_maximo, creado_por, actualizado_por)
    values (v_unidad, v_servicio, v_empresa, v.numero, v_anio, v_desde, v_hasta, v.partida, v_min,
            v_max, j.id, j.id)
    returning id into v_contrato;
  exception when unique_violation then
    raise exception 'Ya hay un contrato con ese número' using errcode = '22023';
  end;
  perform app.poner_grupos_contrato_material(j, v_contrato, coalesce(p_grupos, '[]'));
  return query select v_empresa, v_contrato;
end $$;

-- Crea (p_id nulo) o cambia una empresa. Interna (la usan el alta y fn_guardar_empresa_proveedora).
create or replace function app.guardar_empresa_material(j public.personal, p_id uuid, p_nombre text,
                                                        p_contacto text, p_telefono text,
                                                        p_correo text, p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nombre text := app.renglon_de_texto(p_nombre);
  v_contacto text := app.renglon_de_texto(p_contacto);
  v_telefono text := app.renglon_de_texto(p_telefono);
  v_correo text := app.renglon_de_texto(p_correo);
  e public.empresas_proveedoras;
  v_choca text;
  v_id uuid;
begin
  if v_nombre is null or length(v_nombre) not between 2 and 120
     or app.nombre_material_comparable(v_nombre) = '' then
    raise exception 'El nombre de la empresa lleva de 2 a 120 letras' using errcode = '22023';
  end if;
  if length(v_contacto) > 120 then
    raise exception 'La persona de contacto lleva hasta 120 letras' using errcode = '22023';
  end if;
  if length(v_telefono) > 40 then
    raise exception 'El teléfono lleva hasta 40 caracteres' using errcode = '22023';
  end if;
  if v_correo is not null and (length(v_correo) > 120 or v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'El correo no es válido' using errcode = '22023';
  end if;
  select x.nombre into v_choca from public.empresas_proveedoras x
   where x.servicio_id = j.servicio_id
     and x.nombre_comparable = app.nombre_material_comparable(v_nombre)
     and x.id is distinct from p_id;
  if v_choca is not null then
    raise exception 'Ya hay un proveedor con ese nombre: «%»', v_choca using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.empresas_proveedoras (unidad_id, servicio_id, nombre, contacto, telefono,
                                             correo, creado_por, actualizado_por)
    values (j.unidad_id, j.servicio_id, v_nombre, v_contacto, v_telefono, v_correo, j.id, j.id)
    returning id into v_id;
    return v_id;
  end if;
  select * into e from public.empresas_proveedoras x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for update;
  if e.id is null then
    raise exception 'Ese proveedor no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or e.version <> p_version then
    raise exception 'Alguien cambió este proveedor' using errcode = '40001', hint = 'conflicto_version';
  end if;
  update public.empresas_proveedoras x
     set nombre = v_nombre, contacto = v_contacto, telefono = v_telefono, correo = v_correo,
         actualizado_por = j.id
   where x.id = e.id
     and (x.nombre, x.contacto, x.telefono, x.correo) is distinct from (v_nombre, v_contacto, v_telefono, v_correo);
  return e.id;
exception when unique_violation then
  raise exception 'Ya hay un proveedor con ese nombre' using errcode = '22023';
end $$;

create or replace function app.fn_guardar_empresa_proveedora(p_id uuid, p_nombre text,
                                                             p_contacto text, p_telefono text,
                                                             p_correo text, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_id uuid;
begin
  if p_id is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  v_id := app.guardar_empresa_material(j, p_id, p_nombre, p_contacto, p_telefono, p_correo, p_version);
  return (select x.version from public.empresas_proveedoras x where x.id = v_id and x.servicio_id = j.servicio_id);
end $$;

create or replace function app.fn_guardar_contrato_material(p_id uuid, p_numero text, p_anio integer,
                                                            p_desde date, p_hasta date,
                                                            p_partida text, p_monto_minimo numeric,
                                                            p_monto_maximo numeric,
                                                            p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material := app.contrato_para_cambiar(j, p_id, p_version);
  v record;
  ch record;
  v_version integer;
begin
  select * into v from app.validar_contrato_material(j.servicio_id, c.id, p_numero, p_anio, p_desde,
                                                     p_hasta, p_partida, p_monto_minimo, p_monto_maximo);
  -- Con la vigencia nueva, ¿algo de este contrato chocaría con otro?
  select ch0.* into ch
    from app.choques_contrato_material(
           j.servicio_id, j.unidad_id, c.id, p_desde, p_hasta,
           coalesce((select array_agg(g.nombre_comparable) from public.contrato_grupos g
                      where g.servicio_id = j.servicio_id and g.contrato_id = c.id and g.activo
                        and (g.pasa_en is null or g.pasa_en > p_desde)), '{}'),
           coalesce((select array_agg(k.clave) from public.contrato_claves k
                      join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = j.servicio_id
                      where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo
                        and least(coalesce(g.pasa_en, 'infinity'), coalesce(k.pasa_en, 'infinity')) > p_desde), '{}')) ch0
   where ch0.otro_desde < least(p_hasta + 1, coalesce((
           select least(coalesce(g.pasa_en, 'infinity'), coalesce(k.pasa_en, 'infinity'))
             from public.contrato_claves k
             join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = j.servicio_id
            where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.clave = ch0.clave), 'infinity'))
   order by ch0.tipo desc, ch0.nombre
   limit 1;
  if found then
    raise exception 'Con esas fechas, % la traería también % (contrato %). Cambia las fechas',
      case ch.tipo when 'grupo' then format('el grupo «%s»', ch.nombre)
                   else format('la clave %s (%s)', ch.clave, ch.nombre) end,
      ch.empresa, ch.numero
      using errcode = '22023', hint = 'exclusividad';
  end if;
  begin
    update public.contratos_material x
       set numero = v.numero, anio = p_anio, vigente_desde = p_desde, vigente_hasta = p_hasta,
           partida = v.partida, monto_minimo = p_monto_minimo, monto_maximo = p_monto_maximo,
           actualizado_por = j.id
     where x.id = c.id
    returning x.version into v_version;
    perform app.recalcular_vigencias_contrato(c.id);
  exception
    when unique_violation then
      raise exception 'Ya hay un contrato con ese número' using errcode = '22023';
    when exclusion_violation then
      raise exception 'Con esas fechas, una clave o un grupo quedaría con dos proveedores a la vez. Cambia las fechas'
        using errcode = '22023', hint = 'exclusividad';
  end;
  return v_version;
end $$;

create or replace function app.fn_agregar_grupos_contrato(p_contrato uuid, p_grupos jsonb,
                                                          p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material := app.contrato_para_cambiar(j, p_contrato, p_version);
  v_version integer;
begin
  if p_grupos is null or jsonb_typeof(p_grupos) <> 'array' or jsonb_array_length(p_grupos) = 0 then
    raise exception 'Elige al menos un grupo' using errcode = '22023';
  end if;
  perform app.poner_grupos_contrato_material(j, c.id, p_grupos);
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_quitar_grupo_contrato(p_grupo uuid, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  g public.contrato_grupos;
  c public.contratos_material;
  v_version integer;
begin
  select * into g from public.contrato_grupos x
   where x.id = p_grupo and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if g.id is null then
    raise exception 'Ese grupo no es de tu servicio' using errcode = '42501';
  end if;
  c := app.contrato_para_cambiar(j, g.contrato_id, p_version);
  update public.contrato_claves k set activo = false, actualizado_por = j.id
   where k.servicio_id = j.servicio_id and k.grupo_id = g.id and k.activo;
  update public.contrato_grupos x set activo = false, actualizado_por = j.id where x.id = g.id;
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_mover_clave_contrato(p_fila uuid, p_grupo uuid, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  k public.contrato_claves;
  c public.contratos_material;
  v_version integer;
begin
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  c := app.contrato_para_cambiar(j, k.contrato_id, p_version);
  if not exists (select from public.contrato_grupos g
                  where g.id = p_grupo and g.servicio_id = j.servicio_id and g.contrato_id = c.id
                    and g.activo) then
    raise exception 'Ese grupo no es de este contrato' using errcode = '22023';
  end if;
  if p_grupo = k.grupo_id then
    return c.version;
  end if;
  begin
    update public.contrato_claves x
       set grupo_id = p_grupo, actualizado_por = j.id,
           orden = (select coalesce(max(y.orden) + 1, 0) from public.contrato_claves y
                     where y.servicio_id = j.servicio_id and y.grupo_id = p_grupo)
     where x.id = k.id;
    perform app.recalcular_vigencias_contrato(c.id);
  exception when exclusion_violation then
    raise exception 'En ese grupo, la clave quedaría con dos proveedores a la vez'
      using errcode = '22023', hint = 'exclusividad';
  end;
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_poner_precio_contrato(p_fila uuid, p_precio numeric, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  k public.contrato_claves;
  v_version integer;
begin
  if p_precio is not null and (p_precio < 0 or p_precio >= 1e12) then
    raise exception 'El precio no es válido' using errcode = '22023';
  end if;
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo
     for update;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or k.version <> p_version then
    raise exception 'Alguien cambió este precio' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if k.precio_unitario is not distinct from round(p_precio, 2) then
    return k.version;
  end if;
  update public.contrato_claves x set precio_unitario = round(p_precio, 2), actualizado_por = j.id
   where x.id = k.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_anotar_extension_contrato(p_contrato uuid, p_desde date,
                                                            p_monto numeric, p_nota text)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material;
  v_nota text := app.renglon_de_texto(p_nota);
  v_id uuid;
begin
  select * into c from public.contratos_material x
   where x.id = p_contrato and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if c.id is null then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  if p_desde is null or p_desde < c.vigente_desde then
    raise exception 'La extensión empieza dentro o después del contrato' using errcode = '22023';
  end if;
  if p_monto is not null and (p_monto <= 0 or p_monto >= 1e12) then
    raise exception 'El dinero autorizado no es válido' using errcode = '22023';
  end if;
  if length(v_nota) > 200 then
    raise exception 'La nota lleva hasta 200 letras' using errcode = '22023';
  end if;
  insert into public.contrato_extensiones (unidad_id, servicio_id, contrato_id, desde, monto, nota,
                                           creado_por, actualizado_por)
  values (j.unidad_id, j.servicio_id, c.id, p_desde, round(p_monto, 2), v_nota, j.id, j.id)
  returning id into v_id;
  return v_id;
end $$;

create or replace function app.fn_anular_extension_contrato(p_id uuid, p_version integer)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  x public.contrato_extensiones;
begin
  select * into x from public.contrato_extensiones y
   where y.id = p_id and y.servicio_id = j.servicio_id and y.unidad_id = j.unidad_id and y.activo
     for update;
  if x.id is null then
    raise exception 'Esa extensión no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or x.version <> p_version then
    raise exception 'Alguien cambió esta extensión' using errcode = '40001', hint = 'conflicto_version';
  end if;
  update public.contrato_extensiones y set activo = false, actualizado_por = j.id where y.id = x.id;
end $$;

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.estado_contrato_material(public.contratos_material, date) from public, anon, authenticated, service_role;
revoke all on function app.contratos_de_claves_en(uuid, date) from public, anon, authenticated, service_role;
revoke all on function app.recalcular_vigencias_contrato(uuid) from public, anon, authenticated, service_role;
revoke all on function app.choques_contrato_material(uuid, uuid, uuid, date, date, text[], text[]) from public, anon, authenticated, service_role;
revoke all on function app.validar_contrato_material(uuid, uuid, text, integer, date, date, text, numeric, numeric) from public, anon, authenticated, service_role;
revoke all on function app.poner_grupos_contrato_material(public.personal, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.contrato_para_cambiar(public.personal, uuid, integer) from public, anon, authenticated, service_role;
revoke all on function app.guardar_empresa_material(public.personal, uuid, text, text, text, text, integer) from public, anon, authenticated, service_role;
revoke all on function app.empresas_proveedoras() from public, anon, authenticated, service_role;
revoke all on function app.empresa_proveedora(uuid) from public, anon, authenticated, service_role;
revoke all on function app.grupo_contrato_material(uuid) from public, anon, authenticated, service_role;
revoke all on function app.grupos_material_disponibles(date, date, uuid) from public, anon, authenticated, service_role;
revoke all on function app.claves_contratadas_material(date) from public, anon, authenticated, service_role;
revoke all on function app.reparto_sistemas_material(date) from public, anon, authenticated, service_role;
revoke all on function app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.fn_guardar_empresa_proveedora(uuid, text, text, text, text, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_guardar_contrato_material(uuid, text, integer, date, date, text, numeric, numeric, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_agregar_grupos_contrato(uuid, jsonb, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_quitar_grupo_contrato(uuid, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_mover_clave_contrato(uuid, uuid, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_poner_precio_contrato(uuid, numeric, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_anotar_extension_contrato(uuid, date, numeric, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_anular_extension_contrato(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.empresas_proveedoras() to authenticated;
grant execute on function app.empresa_proveedora(uuid) to authenticated;
grant execute on function app.grupo_contrato_material(uuid) to authenticated;
grant execute on function app.grupos_material_disponibles(date, date, uuid) to authenticated;
grant execute on function app.claves_contratadas_material(date) to authenticated;
grant execute on function app.reparto_sistemas_material(date) to authenticated;
grant execute on function app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function app.fn_guardar_empresa_proveedora(uuid, text, text, text, text, integer) to authenticated;
grant execute on function app.fn_guardar_contrato_material(uuid, text, integer, date, date, text, numeric, numeric, integer) to authenticated;
grant execute on function app.fn_agregar_grupos_contrato(uuid, jsonb, integer) to authenticated;
grant execute on function app.fn_quitar_grupo_contrato(uuid, integer) to authenticated;
grant execute on function app.fn_mover_clave_contrato(uuid, uuid, integer) to authenticated;
grant execute on function app.fn_poner_precio_contrato(uuid, numeric, integer) to authenticated;
grant execute on function app.fn_anotar_extension_contrato(uuid, date, numeric, text) to authenticated;
grant execute on function app.fn_anular_extension_contrato(uuid, integer) to authenticated;
