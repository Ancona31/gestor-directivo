-- 1052 · Material de osteosíntesis: el aviso de cambio de proveedor, a la vista de la jefatura.
-- Origen: docs/especificacion/material-de-osteosintesis.md §4.4 y §8 («la lista se ve antes de
-- aplicar»); plan técnico docs/propuestas/material-plan-tecnico.md §8 («Pendiente: el aviso visible
-- para la jefatura, "N claves cambian de proveedor"… La tabla ya la puede leer la jefatura») y §10.
-- Los pedidos que cambian NO se cuentan aquí: son de Quirófano (cuelga su disparador de la tabla).
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
--   app.cambios_proveedor_material(p_contrato uuid default null)
--     → table (vigente_desde date, vigente_hasta date, empresa_anterior uuid, anterior text,
--              empresa_nueva uuid, nueva text, claves jsonb, motivo text, creado_en timestamptz,
--              quien text)
--     Solo el jefe o el suplente vigente del servicio de la sesión (42501 si no). Una fila por
--     cambio: desde cuándo (hasta, exclusivo; nulo = sin fin), de quién a quién (nulos = nadie) y
--     sus claves [{clave, nombre_corto}] en orden. Sin precios ni pedidos.
--     · Con p_contrato: lo que causó la ÚLTIMA escritura de ese contrato (el «Listo» de aplicar un
--       Excel o de «Pasarlo a este proveedor», un contrato desactivado…). Los avisos llevan la hora
--       de su transacción (now()) y la escritura toca el contrato en la misma transacción
--       (actualizado_en = now()): se juntan por esa hora. 42501 si el contrato es de otro servicio.
--     · Sin p_contrato: lo que la pantalla de proveedores avisa. Los cambios que aún valen hoy o
--       después (vigente_hasta nulo o posterior a hoy) y que empiezan hoy o después o se hicieron en
--       los últimos 30 días; NETOS: por clave y fecha, de quién la traía antes del primero de esos
--       cambios a quién la trae HOY en esa fecha (app.contratos_de_claves_en); si quedó igual (se
--       quitó y se volvió a poner) no sale.
--
-- Cambian (ver 1051): app.reparto_claves_material corta también en pasa_en y desactivado_en (la
-- extensión termina ahí, 1027); app.material_reparto_antes nombra «contrato desactivado» /
-- «reactivado» y acepta el motivo que deja la función que escribe (app.material_accion); los
-- disparadores de contratos_material miran también desactivado_en.
--
-- Varias unidades: la lectura saca servicio y unidad de la sesión en su primera línea y filtra
-- por ellos; los disparadores, por el servicio de la fila.

-- ── 0. Orden de llegada de los avisos (dos en la misma transacción llevan la misma hora) ─────────
alter table public.material_cambios_proveedor add column orden bigint generated always as identity;
comment on column public.material_cambios_proveedor.orden is
  'Material (1052): orden de llegada; desempata los avisos de una misma transacción (misma creado_en).';

-- ── 1. El reparto corta también donde termina una extensión ──────────────────────────────────────
create or replace function app.reparto_claves_material(p_servicio uuid)
returns table (clave text, desde date, hasta date, empresa_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with cortes as (
    select k.vigente_desde as d from public.contrato_claves k
     where k.servicio_id = p_servicio and k.activo
    union
    select k.vigente_hasta from public.contrato_claves k
     where k.servicio_id = p_servicio and k.activo
    union
    select k.pasa_en from public.contrato_claves k
     where k.servicio_id = p_servicio and k.activo and k.pasa_en is not null
    union
    select g.pasa_en from public.contrato_grupos g
     where g.servicio_id = p_servicio and g.activo and g.pasa_en is not null
    union
    select c.vigente_desde from public.contratos_material c
     where c.servicio_id = p_servicio and c.activo
    union
    select c.vigente_hasta + 1 from public.contratos_material c
     where c.servicio_id = p_servicio and c.activo
    union
    select c.desactivado_en from public.contratos_material c
     where c.servicio_id = p_servicio and c.activo and c.desactivado_en is not null
  ), tramos as (
    select t.d as desde, lead(t.d) over (order by t.d) as hasta from cortes t
  ), quien as (
    select x.clave, t.desde, t.hasta, x.empresa_id
      from tramos t
     cross join lateral app.contratos_de_claves_en(p_servicio, t.desde) x
  ), marcas as (
    select q.*, case when lag(q.hasta) over w = q.desde and lag(q.empresa_id) over w = q.empresa_id
                     then 0 else 1 end as nueva
      from quien q
    window w as (partition by q.clave order by q.desde)
  ), islas as (
    select m.*, sum(m.nueva) over (partition by m.clave order by m.desde) as isla from marcas m
  )
  select i.clave, min(i.desde), (array_agg(i.hasta order by i.desde desc))[1], i.empresa_id
    from islas i
   group by i.clave, i.isla, i.empresa_id
$$;

-- ── 2. El motivo ─────────────────────────────────────────────────────────────────────────────────
create or replace function app.material_reparto_antes()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_llave text := replace(new.servicio_id::text, '-', '');
  v_hechos text;
  v_hecho text;
  v_lista text[] := '{}';
  -- Una función que sabe qué hizo lo dice (1027: «clave quitada», «clave vuelta a poner»).
  v_accion text := nullif(current_setting('app.material_accion', true), '');
begin
  if coalesce(current_setting('app.material_reparto_' || v_llave, true), '') = '' then
    perform pg_advisory_xact_lock(hashtextextended('material_reparto:' || new.servicio_id::text, 0));
    perform set_config('app.material_reparto_' || v_llave,
                       jsonb_build_object('unidad', new.unidad_id, 'por', new.actualizado_por,
                                          'reparto', app.reparto_material_json(new.servicio_id))::text,
                       true);
    perform set_config('app.material_motivo_' || v_llave, ',', true);
  end if;

  if tg_table_name = 'contratos_material' then
    if tg_op = 'INSERT' then
      v_lista := array['contrato nuevo'];
    else
      if (old.vigente_desde, old.vigente_hasta) is distinct from (new.vigente_desde, new.vigente_hasta) then
        v_lista := array_append(v_lista, 'cambio de vigencia');
      end if;
      if old.activo and not new.activo then v_lista := array_append(v_lista, 'contrato dado de baja'); end if;
      if not old.activo and new.activo then v_lista := array_append(v_lista, 'contrato reactivado'); end if;
      if old.empresa_id is distinct from new.empresa_id then v_lista := array_append(v_lista, 'contrato de otro proveedor'); end if;
      if old.desactivado_en is null and new.desactivado_en is not null then v_lista := array_append(v_lista, 'contrato desactivado'); end if;
      if old.desactivado_en is not null and new.desactivado_en is null then v_lista := array_append(v_lista, 'contrato reactivado'); end if;
    end if;
  elsif tg_table_name = 'contrato_grupos' then
    if tg_op = 'INSERT' or (not old.activo and new.activo) then
      v_lista := array['grupo agregado'];
    else
      if old.activo and not new.activo then v_lista := array_append(v_lista, 'grupo quitado'); end if;
      if old.pasa_en is distinct from new.pasa_en then
        v_lista := array_append(v_lista, case when new.pasa_en is null then 'grupo recuperado' else 'pasado a otro proveedor' end);
      end if;
    end if;
  elsif tg_table_name = 'contrato_claves' then
    if tg_op = 'INSERT' or (not old.activo and new.activo) then
      v_lista := array['clave agregada'];
    else
      if old.activo and not new.activo then v_lista := array_append(v_lista, 'clave quitada'); end if;
      if old.grupo_id is distinct from new.grupo_id then v_lista := array_append(v_lista, 'clave movida de grupo'); end if;
      if old.pasa_en is distinct from new.pasa_en then
        v_lista := array_append(v_lista, case when new.pasa_en is null then 'clave recuperada' else 'pasado a otro proveedor' end);
      end if;
    end if;
  elsif tg_table_name = 'contrato_extensiones' then
    if tg_op = 'INSERT' then
      v_lista := array['extensión anotada'];
    elsif old.activo and not new.activo then
      v_lista := array['extensión anulada'];
    end if;
  end if;

  if v_accion is not null and cardinality(v_lista) > 0 then
    v_lista := array[v_accion];
  end if;
  if cardinality(v_lista) > 0 then
    v_hechos := coalesce(nullif(current_setting('app.material_motivo_' || v_llave, true), ''), ',');
    foreach v_hecho in array v_lista loop
      if position(',' || v_hecho || ',' in v_hechos) = 0 then
        v_hechos := v_hechos || v_hecho || ',';
      end if;
    end loop;
    perform set_config('app.material_motivo_' || v_llave, v_hechos, true);
  end if;
  return new;
end $$;

-- ── 3. Los disparadores de contratos_material miran también desactivado_en ───────────────────────
drop trigger reparto_antes on public.contratos_material;
drop trigger avisar_cambio_proveedor on public.contratos_material;
create trigger reparto_antes before insert or update of vigente_desde, vigente_hasta, activo, empresa_id, desactivado_en
  on public.contratos_material for each row execute function app.material_reparto_antes();
create constraint trigger avisar_cambio_proveedor after insert or update of vigente_desde, vigente_hasta, activo, empresa_id, desactivado_en
  on public.contratos_material deferrable initially deferred
  for each row execute function app.material_avisar_cambio();

-- ── 4. Lectura para la jefatura ──────────────────────────────────────────────────────────────────
create or replace function app.cambios_proveedor_material(p_contrato uuid default null)
returns table (vigente_desde date, vigente_hasta date, empresa_anterior uuid, anterior text,
               empresa_nueva uuid, nueva text, claves jsonb, motivo text, creado_en timestamptz,
               quien text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  v_cuando timestamptz;
begin
  if p_contrato is not null then
    select c.actualizado_en into v_cuando from public.contratos_material c
     where c.id = p_contrato and c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id;
    if v_cuando is null then
      raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
    end if;
    return query
      select m.vigente_desde, m.vigente_hasta, m.empresa_anterior, ea.nombre, m.empresa_nueva,
             en.nombre,
             (select jsonb_agg(jsonb_build_object('clave', x.clave,
                                                  'nombre_corto', coalesce(cm.nombre_corto, cn.nombre_corto))
                               order by x.clave)
                from unnest(m.claves) x (clave)
                join public.claves_material_nacional cn on cn.clave = x.clave
                left join public.claves_material cm
                  on cm.clave = x.clave and cm.servicio_id = j.servicio_id and cm.unidad_id = j.unidad_id),
             m.motivo, m.creado_en, p.nombre_completo
        from public.material_cambios_proveedor m
        left join public.empresas_proveedoras ea
          on ea.id = m.empresa_anterior and ea.servicio_id = j.servicio_id
        left join public.empresas_proveedoras en
          on en.id = m.empresa_nueva and en.servicio_id = j.servicio_id
        left join public.personal p on p.id = m.creado_por and p.servicio_id = j.servicio_id
       where m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id and m.creado_en = v_cuando
       order by m.orden;
    return;
  end if;

  return query
    with ventana as (
      select m.* from public.material_cambios_proveedor m
       where m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id
         and (m.vigente_hasta is null or m.vigente_hasta > v_hoy)
         and (m.vigente_desde >= v_hoy or m.creado_en >= now() - interval '30 days')
    ), por_clave as (
      select x.clave, w.vigente_desde,
             (array_agg(w.empresa_anterior order by w.orden))[1] as antes,
             (array_agg(w.vigente_hasta order by w.orden desc))[1] as hasta,
             (array_agg(w.motivo order by w.orden desc))[1] as motivo,
             (array_agg(w.creado_por order by w.orden desc))[1] as por,
             max(w.creado_en) as cuando, max(w.orden) as ultimo
        from ventana w
       cross join unnest(w.claves) x (clave)
       group by x.clave, w.vigente_desde
    ), ahora as (
      select f.vigente_desde, q.clave, q.empresa_id
        from (select distinct p.vigente_desde from por_clave p) f
       cross join lateral app.contratos_de_claves_en(j.servicio_id, f.vigente_desde) q
    ), netos as (
      select p.*, a.empresa_id as despues
        from por_clave p
        left join ahora a on a.vigente_desde = p.vigente_desde and a.clave = p.clave
       where p.antes is distinct from a.empresa_id
    )
    select n.vigente_desde, n.hasta, n.antes, ea.nombre, n.despues, en.nombre,
           jsonb_agg(jsonb_build_object('clave', n.clave,
                                        'nombre_corto', coalesce(cm.nombre_corto, cn.nombre_corto))
                     order by n.clave),
           (array_agg(n.motivo order by n.ultimo desc))[1], max(n.cuando),
           (array_agg(p.nombre_completo order by n.ultimo desc))[1]
      from netos n
      join public.claves_material_nacional cn on cn.clave = n.clave
      left join public.claves_material cm
        on cm.clave = n.clave and cm.servicio_id = j.servicio_id and cm.unidad_id = j.unidad_id
      left join public.empresas_proveedoras ea on ea.id = n.antes and ea.servicio_id = j.servicio_id
      left join public.empresas_proveedoras en on en.id = n.despues and en.servicio_id = j.servicio_id
      left join public.personal p on p.id = n.por and p.servicio_id = j.servicio_id
     group by n.vigente_desde, n.hasta, n.antes, ea.nombre, n.despues, en.nombre
     order by n.vigente_desde, n.hasta nulls last, ea.nombre nulls first, en.nombre nulls first;
end $$;

revoke all on function app.reparto_claves_material(uuid) from public, anon, authenticated, service_role;
revoke all on function app.material_reparto_antes() from public, anon, authenticated, service_role;
revoke all on function app.cambios_proveedor_material(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cambios_proveedor_material(uuid) to authenticated;
