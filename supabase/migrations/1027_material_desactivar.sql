-- 1027 · Material de osteosíntesis: desactivar desde la pantalla (proveedor, contrato y una clave).
-- Origen: docs/especificacion/material-de-osteosintesis.md §2 («no se borran»), §3 (fin del
-- contrato y extensión) y §14.3 (pasar o quitar una sola clave); decisión del jefe de servicio
-- (12-dic): desactivar un contrato o quitar una clave cuenta «desde hoy», sin pregunta de fecha;
-- plan técnico docs/propuestas/material-plan-tecnico.md §10 («Cierre de pendientes»).
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · Nada se borra. contratos_material.desactivado_en (fecha; nulo = activo): desde ese día el
--   contrato no trae nada, ni en extensión. Lo que trajo antes se queda en la historia (el precio de
--   una clave en una fecha pasada no cambia y los pedidos con cirugía anterior no se mueven). Si se
--   desactiva antes de empezar (desactivado_en ≤ vigente_desde), nunca trajo nada: no cuenta como
--   «otro contrato de la empresa» que corte la extensión del anterior.
-- · Quitar UNA clave de un grupo: contrato_claves.pasa_en = hoy (la misma columna de «Pasarlo a
--   este proveedor», 1025: desde ese día ya no la trae); si su periodo aún no empezaba, activo =
--   false (como lo que pasa desde el primer día del contrato). En la pantalla se distingue
--   «quitada» de «pasó a otro proveedor» porque nadie la trae desde ese día.
-- · El periodo de cada grupo y clave (app.recalcular_vigencias_contrato) se corta también en
--   desactivado_en; la extensión (app.contratos_de_claves_en) termina en el corte de la fila
--   (pasa_en del grupo o de la clave, o desactivado_en del contrato) aunque caiga después del fin.
-- · Estado de un contrato en una fecha: además de proximo | vigente | extension | anterior,
--   'desactivado' desde desactivado_en (o siempre, si se desactivó antes de empezar).
-- · Proveedor: empresas_proveedoras.activo (1025). Desactivado no recibe contratos nuevos; su
--   historia se queda.
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
-- Todo solo para el jefe titular o el suplente vigente del servicio de la sesión
-- (app.exigir_jefatura_de_material): 42501 si no, o si el id es de otro servicio. 40001 con hint
-- conflicto_version si la versión no es la vigente. 22023 con mensaje llano. «Hoy» =
-- app.hoy_del_servicio(servicio de la sesión).
--
--   app.fn_activar_empresa_proveedora(p_id uuid, p_activo boolean, p_version integer) → integer
--     Desactivar o reactivar un proveedor; devuelve su versión nueva. No se desactiva si tiene un
--     contrato vigente, en extensión o próximo (22023, hint contrato_vivo: «primero desactiva su
--     contrato…»).
--   app.fn_activar_contrato_material(p_id uuid, p_activo boolean, p_version integer) → integer
--     Desactivar: desactivado_en = hoy (sus claves quedan libres desde hoy; el aviso de cambio de
--     proveedor, 1051, sale solo si eso cambia quién trae algo). Reactivar: vuelve a traer lo suyo
--     en su periodo, si nadie lo tomó mientras (22023, hint exclusividad) y si su proveedor está
--     activo (22023). Devuelve la versión nueva del contrato.
--   app.fn_quitar_clave_contrato(p_fila uuid, p_version integer) → integer
--     Quita una clave del grupo desde hoy. p_version: la del CONTRATO. Devuelve la versión nueva
--     del contrato.
--   app.fn_reponer_clave_contrato(p_fila uuid, p_version integer) → integer
--     Deshace «quitar»: la clave vuelve a su contrato si nadie la trae desde entonces (22023,
--     hint exclusividad). p_version: la del contrato.
--   Un contrato desactivado no se cambia (22023: «reactívalo para cambiarlo»): ni datos, ni
--   grupos, ni claves, ni Excel; un proveedor desactivado no recibe contratos nuevos.
--
-- Cambian (misma firma; ver 1026): app.estado_contrato_material, app.contratos_de_claves_en,
-- app.recalcular_vigencias_contrato, app.contrato_para_cambiar, app.empresas_proveedoras (prefiere
-- un contrato no desactivado para el resumen), app.empresa_proveedora (contratos con
-- desactivado_en) y app.grupo_contrato_material (cada clave con «quitada»).
--
-- Varias unidades: cada función obtiene servicio y unidad de la SESIÓN en su primera línea y busca
-- cada id solo dentro de ellos; los disparadores comparan dentro del servicio de la fila.

-- ── 1. Columna ───────────────────────────────────────────────────────────────────────────────────
alter table public.contratos_material add column desactivado_en date;
comment on column public.contratos_material.desactivado_en is
  'Material (1027): desde ese día el contrato no trae nada (desactivado desde la pantalla; nulo = activo). Lo anterior se queda en la historia.';

-- ── 2. Las reglas de la etapa 2, con el corte ────────────────────────────────────────────────────
-- ¿Este contrato llegó a traer algo? (desactivado antes de empezar = nunca).
create or replace function app.estado_contrato_material(c public.contratos_material, p_fecha date)
returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
           when c.desactivado_en is not null and c.desactivado_en <= greatest(p_fecha, c.vigente_desde)
             then 'desactivado'
           when c.vigente_desde > p_fecha then 'proximo'
           when p_fecha <= c.vigente_hasta then 'vigente'
           when not exists (select from public.contratos_material o
                             where o.servicio_id = c.servicio_id and o.empresa_id = c.empresa_id
                               and o.activo and o.id <> c.id
                               and (o.desactivado_en is null or o.desactivado_en > o.vigente_desde)
                               and o.vigente_desde > c.vigente_hasta and o.vigente_desde <= p_fecha)
             then 'extension'
           else 'anterior' end
$$;

create or replace function app.contratos_de_claves_en(p_servicio uuid, p_fecha date)
returns table (clave text, contrato_clave_id uuid, contrato_id uuid, empresa_id uuid,
               en_extension boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with filas as (
    select k.id, k.clave, k.contrato_id, k.vigente_desde, k.vigente_hasta, c.empresa_id,
           c.vigente_hasta as fin_contrato,
           least(coalesce(g.pasa_en, 'infinity'::date), coalesce(k.pasa_en, 'infinity'::date),
                 coalesce(c.desactivado_en, 'infinity'::date)) as corte
      from public.contrato_claves k
      join public.contratos_material c on c.id = k.contrato_id and c.servicio_id = k.servicio_id
      join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = k.servicio_id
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
       and p_fecha < f.corte
       and not exists (select from directas d where d.clave = f.clave)
       and not exists (select from public.contratos_material o
                        where o.servicio_id = p_servicio and o.empresa_id = f.empresa_id and o.activo
                          and o.id <> f.contrato_id
                          and (o.desactivado_en is null or o.desactivado_en > o.vigente_desde)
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

create or replace function app.recalcular_vigencias_contrato(p_contrato uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.contratos_material;
  v_fin date;
begin
  select * into c from public.contratos_material x where x.id = p_contrato;
  v_fin := least(c.vigente_hasta + 1, coalesce(c.desactivado_en, 'infinity'::date));
  update public.contrato_grupos g
     set vigente_desde = c.vigente_desde,
         vigente_hasta = greatest(c.vigente_desde, least(v_fin, coalesce(g.pasa_en, 'infinity')))
   where g.servicio_id = c.servicio_id and g.contrato_id = c.id
     and (g.vigente_desde, g.vigente_hasta) is distinct from
         (c.vigente_desde, greatest(c.vigente_desde, least(v_fin, coalesce(g.pasa_en, 'infinity'))));
  update public.contrato_claves k
     set vigente_desde = c.vigente_desde,
         vigente_hasta = greatest(c.vigente_desde, least(v_fin, coalesce(g.pasa_en, 'infinity'),
                                                         coalesce(k.pasa_en, 'infinity')))
    from public.contrato_grupos g
   where g.id = k.grupo_id and g.servicio_id = c.servicio_id
     and k.servicio_id = c.servicio_id and k.contrato_id = c.id
     and (k.vigente_desde, k.vigente_hasta) is distinct from
         (c.vigente_desde, greatest(c.vigente_desde, least(v_fin, coalesce(g.pasa_en, 'infinity'),
                                                           coalesce(k.pasa_en, 'infinity'))));
end $$;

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
  if c.desactivado_en is not null then
    raise exception 'Este contrato está desactivado: reactívalo para cambiarlo' using errcode = '22023';
  end if;
  return c;
end $$;

-- ── 3. Respaldo en la base: nada entra a un contrato desactivado ni a un proveedor desactivado ──
-- (la carga por Excel, 1042, busca el contrato por su cuenta: este disparador la detiene igual;
-- 1043 lo cuelga también de importaciones_contrato, que nace después).
create or replace function app.material_contrato_desactivado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name = 'contratos_material' then
    if exists (select from public.empresas_proveedoras e
                where e.id = new.empresa_id and e.servicio_id = new.servicio_id and not e.activo) then
      raise exception 'Ese proveedor está desactivado: reactívalo para agregarle un contrato'
        using errcode = '22023';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    -- Solo cuando algo vuelve a quedar activo (grupos y claves).
    if old.activo or not new.activo then
      return new;
    end if;
  end if;
  if exists (select from public.contratos_material c
              where c.id = new.contrato_id and c.servicio_id = new.servicio_id
                and c.desactivado_en is not null) then
    raise exception 'Este contrato está desactivado: reactívalo para cambiarlo' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function app.material_contrato_desactivado() from public, anon, authenticated, service_role;
create trigger contrato_desactivado before insert on public.contratos_material
  for each row execute function app.material_contrato_desactivado();
create trigger contrato_desactivado before insert or update of activo on public.contrato_grupos
  for each row execute function app.material_contrato_desactivado();
create trigger contrato_desactivado before insert or update of activo on public.contrato_claves
  for each row execute function app.material_contrato_desactivado();

-- ── 4. Lecturas que cambian ──────────────────────────────────────────────────────────────────────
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
               and g.vigente_hasta > greatest(v_hoy, a.vigente_desde)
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
                  app.estado_contrato_material(c, v_hoy) <> 'desactivado' desc,
                  c.vigente_desde desc, c.creado_en desc
         limit 1) a on true
     where e.servicio_id = j.servicio_id and e.unidad_id = j.unidad_id
     order by e.activo desc, e.nombre, e.id;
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
                      'desactivado_en', c.desactivado_en,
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

-- Cada clave dice si se quitó a mano (pasa_en y nadie la trae desde ese día) o pasó a otro.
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
                              'version', k.version, 'excluida', n.excluida_en is not null,
                              'quitada', k.pasa_en is not null and not exists (
                                select from public.contrato_claves o
                                  join public.contratos_material oc
                                    on oc.id = o.contrato_id and oc.servicio_id = j.servicio_id
                                 where o.servicio_id = j.servicio_id and o.clave = k.clave
                                   and o.id <> k.id and o.activo and oc.activo
                                   and o.vigente_desde <= k.pasa_en and k.pasa_en < o.vigente_hasta))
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

-- ── 5. Escrituras ────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_activar_empresa_proveedora(p_id uuid, p_activo boolean,
                                                             p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  e public.empresas_proveedoras;
  v record;
  v_version integer;
begin
  if p_activo is null then
    raise exception 'Datos inválidos' using errcode = '22023';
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
  if e.activo = p_activo then
    return e.version;
  end if;
  if not p_activo then
    -- Conservador: primero se desactiva (o termina) su contrato vivo.
    select c.numero, c.anio, app.estado_contrato_material(c, v_hoy) as estado into v
      from public.contratos_material c
     where c.servicio_id = j.servicio_id and c.empresa_id = e.id and c.activo
       and app.estado_contrato_material(c, v_hoy) in ('vigente', 'extension', 'proximo')
     order by c.vigente_desde, c.id
     limit 1;
    if found then
      raise exception 'Primero desactiva su contrato % (%), que está %', v.numero, v.anio,
        case v.estado when 'vigente' then 'vigente' when 'extension' then 'en extensión' else 'por empezar' end
        using errcode = '22023', hint = 'contrato_vivo';
    end if;
  end if;
  update public.empresas_proveedoras x set activo = p_activo, actualizado_por = j.id
   where x.id = e.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_activar_contrato_material(p_id uuid, p_activo boolean,
                                                            p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  c public.contratos_material;
  ch record;
  v_version integer;
begin
  if p_activo is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into c from public.contratos_material x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo
     for update;
  if c.id is null then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or c.version <> p_version then
    raise exception 'Alguien cambió este contrato' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if (c.desactivado_en is null) = p_activo then
    return c.version;
  end if;

  if not p_activo then
    update public.contratos_material x set desactivado_en = v_hoy, actualizado_por = j.id
     where x.id = c.id;
  else
    if exists (select from public.empresas_proveedoras e
                where e.id = c.empresa_id and e.servicio_id = j.servicio_id and not e.activo) then
      raise exception 'Su proveedor está desactivado: reactívalo primero' using errcode = '22023';
    end if;
    -- ¿Alguien tomó mientras alguna de sus claves o grupos en su periodo?
    select o.tipo, o.nombre, o.empresa, o.numero into ch from (
      select 'clave' as tipo, k.clave as nombre, e.nombre as empresa, oc.numero, 1 as orden
        from public.contrato_claves k
        join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = j.servicio_id
        join public.contrato_claves o on o.servicio_id = j.servicio_id and o.clave = k.clave
                                     and o.contrato_id <> c.id and o.activo
        join public.contratos_material oc on oc.id = o.contrato_id and oc.servicio_id = j.servicio_id and oc.activo
        join public.empresas_proveedoras e on e.id = oc.empresa_id and e.servicio_id = j.servicio_id
       where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo
         and daterange(o.vigente_desde, o.vigente_hasta, '[)')
             && daterange(c.vigente_desde, least(c.vigente_hasta + 1, coalesce(g.pasa_en, 'infinity'),
                                                 coalesce(k.pasa_en, 'infinity')), '[)')
      union all
      select 'grupo', g.nombre, e.nombre, oc.numero, 0
        from public.contrato_grupos g
        join public.contrato_grupos o on o.servicio_id = j.servicio_id
                                     and o.nombre_comparable = g.nombre_comparable
                                     and o.contrato_id <> c.id and o.activo
        join public.contratos_material oc on oc.id = o.contrato_id and oc.servicio_id = j.servicio_id and oc.activo
        join public.empresas_proveedoras e on e.id = oc.empresa_id and e.servicio_id = j.servicio_id
       where g.servicio_id = j.servicio_id and g.contrato_id = c.id and g.activo
         and daterange(o.vigente_desde, o.vigente_hasta, '[)')
             && daterange(c.vigente_desde, least(c.vigente_hasta + 1, coalesce(g.pasa_en, 'infinity')), '[)')
    ) o
    order by o.orden, o.nombre
    limit 1;
    if found then
      raise exception 'No se puede reactivar: % «%» ya la trae % (contrato %)',
        case ch.tipo when 'grupo' then 'el grupo' else 'la clave' end, ch.nombre, ch.empresa, ch.numero
        using errcode = '22023', hint = 'exclusividad';
    end if;
    update public.contratos_material x set desactivado_en = null, actualizado_por = j.id
     where x.id = c.id;
  end if;
  begin
    perform app.recalcular_vigencias_contrato(c.id);
  exception when exclusion_violation then
    raise exception 'Una clave o un grupo quedaría con dos proveedores a la vez'
      using errcode = '22023', hint = 'exclusividad';
  end;
  select x.version into v_version from public.contratos_material x where x.id = c.id;
  return v_version;
end $$;

create or replace function app.fn_quitar_clave_contrato(p_fila uuid, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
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
  if k.pasa_en is not null and k.pasa_en <= v_hoy then
    raise exception 'Esa clave ya no está en el contrato desde el %', to_char(k.pasa_en, 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  -- El motivo del aviso de cambio de proveedor (1052).
  perform set_config('app.material_accion', 'clave quitada', true);
  if v_hoy <= k.vigente_desde then
    update public.contrato_claves x set activo = false, actualizado_por = j.id where x.id = k.id;
  else
    update public.contrato_claves x set pasa_en = v_hoy, actualizado_por = j.id where x.id = k.id;
  end if;
  perform app.recalcular_vigencias_contrato(c.id);
  perform set_config('app.material_accion', '', true);
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return v_version;
end $$;

create or replace function app.fn_reponer_clave_contrato(p_fila uuid, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  k public.contrato_claves;
  c public.contratos_material;
  ch record;
  v_version integer;
begin
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  c := app.contrato_para_cambiar(j, k.contrato_id, p_version);
  if k.pasa_en is null then
    return c.version;
  end if;
  select e.nombre as empresa, oc.numero into ch
    from public.contrato_claves o
    join public.contratos_material oc on oc.id = o.contrato_id and oc.servicio_id = j.servicio_id and oc.activo
    join public.empresas_proveedoras e on e.id = oc.empresa_id and e.servicio_id = j.servicio_id
   where o.servicio_id = j.servicio_id and o.clave = k.clave and o.id <> k.id and o.activo
     and o.vigente_hasta > k.pasa_en and o.vigente_desde < c.vigente_hasta + 1
   order by o.vigente_desde
   limit 1;
  if found then
    raise exception 'Esa clave ya la trae % (contrato %): no se puede volver a poner aquí', ch.empresa, ch.numero
      using errcode = '22023', hint = 'exclusividad';
  end if;
  perform set_config('app.material_accion', 'clave vuelta a poner', true);
  begin
    update public.contrato_claves x set pasa_en = null, actualizado_por = j.id where x.id = k.id;
    perform app.recalcular_vigencias_contrato(c.id);
  exception when exclusion_violation then
    raise exception 'Esa clave quedaría con dos proveedores a la vez' using errcode = '22023', hint = 'exclusividad';
  end;
  perform set_config('app.material_accion', '', true);
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  return v_version;
end $$;

-- ── 6. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.fn_activar_empresa_proveedora(uuid, boolean, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_activar_contrato_material(uuid, boolean, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_quitar_clave_contrato(uuid, integer) from public, anon, authenticated, service_role;
revoke all on function app.fn_reponer_clave_contrato(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_activar_empresa_proveedora(uuid, boolean, integer) to authenticated;
grant execute on function app.fn_activar_contrato_material(uuid, boolean, integer) to authenticated;
grant execute on function app.fn_quitar_clave_contrato(uuid, integer) to authenticated;
grant execute on function app.fn_reponer_clave_contrato(uuid, integer) to authenticated;
