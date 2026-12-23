-- 1285 · Material, etapa B: lo que leerá y escribirá la página del proveedor (la pantalla es la etapa D).
-- Origen: docs/especificacion/origen/proveedor-de-material.md y material-de-osteosintesis.md (22-dic).
--
-- Quién: la sesión de ámbito 'proveedor' (Acceso, 0819). Servicio y unidad salen de la sesión; su
-- empresa, de proveedores_miembros.referencia_externa (empresas_proveedoras.id del mismo servicio). Sin
-- empresa ligada: 42501 con pista 'sin_empresa'. Cualquier otra sesión: 42501. Ve solo las piezas que
-- le tocan a SU empresa: nunca precios, ni piezas de otro, ni que haya otro.
--
--  · app.solicitudes_del_proveedor(p_desde date, p_hasta date) → jsonb. Cirugías con fecha de hoy a un
--      mes (lo que se pida fuera de ahí se recorta) y las urgencias abiertas de la guardia, en orden:
--      [{solicitud_id, fecha, urgencia, turno, inicio, fin, paciente, nss, agregado, diagnostico, medico,
--        observaciones, estado ('por_confirmar'|'otra_vez'|'confirmado'|'sin_existencia'|
--        'no_se_confirma'), respondible, contesta_hasta, dia_antes, turno_antes, inicio_antes, nota,
--        opciones_en_total, opciones:[{opcion_id, orden, nombre, renglones:[{tipo, clave, nombre, medida,
--        cantidad, complemento, claves:[{id, clave, nombre, estado, marcada}]}]}]}].
--      `marcada`: lo que contestó o, si cambió el día, lo que había marcado antes (viene puesto).
--      `turno_antes`/`inicio_antes`: cambió la hora el mismo día después de contestar; solo se avisa.
--  · app.proximos_por_programar() → jsonb. Lo pedido que todavía no tiene fecha, solo informativo, con
--      los textos exactos de Ángel.
--  · app.fn_responder_material(p_solicitud uuid, p_fecha date, p_tengo uuid[], p_no_tengo uuid[],
--      p_nota text) → jsonb {solicitud_id, estado}. Clave por clave (y medida), por el id de cada una:
--      entre las dos listas van TODAS las suyas, y p_fecha es el día que tenía a la vista; si el pedido
--      o el día cambiaron mientras tanto, 40001 y no se guarda nada. Hasta el día anterior; ni urgencias
--      ni lo de hoy (P0001, pista 'fuera_de_plazo'). Puede cambiar su respuesta en ese plazo.
--  · app.concentrado_material_proveedor(p_hasta date) → table. Suma TODAS las opciones, por pieza y
--      medida, y cuenta aparte los renglones que van sin número. Los juegos completos, un renglón por
--      juego.
--
-- Varias unidades: servicio, unidad y empresa salen de la sesión en la primera línea; cada búsqueda
-- filtra por ellos. «Hoy» con app.hoy_del_servicio.

create or replace function app.proveedor_de_la_sesion(out servicio uuid, out unidad uuid, out persona uuid,
                                                      out empresa uuid, out hoy date, out tope date)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.id is null or s.ambito is distinct from 'proveedor' or s.personal_declarado_id is null then
    raise exception 'Solo desde la sesión de un proveedor' using errcode = '42501';
  end if;
  select e.id into empresa
    from public.proveedores_miembros m
    join public.personal p on p.id = m.personal_id and p.servicio_id = m.servicio_id
    join public.empresas_proveedoras e on e.id = m.referencia_externa and e.servicio_id = m.servicio_id
                                      and e.unidad_id = m.unidad_id
   where m.personal_id = s.personal_declarado_id and m.servicio_id = s.servicio_id and m.unidad_id = s.unidad_id
     and p.activo and p.tipo = 'proveedor';
  if empresa is null then
    raise exception 'Tu acceso todavía no está ligado a tu empresa: avisa a la jefatura del servicio'
      using errcode = '42501', hint = 'sin_empresa';
  end if;
  servicio := s.servicio_id;
  unidad := s.unidad_id;
  persona := s.personal_declarado_id;
  hoy := app.hoy_del_servicio(servicio);
  tope := (hoy + interval '1 month')::date;
end $$;
revoke all on function app.proveedor_de_la_sesion() from public, anon, authenticated, service_role;

-- Sus claves vivas de una solicitud.
create or replace function app.material_claves_de_empresa(p_solicitud uuid, p_servicio uuid, p_empresa uuid)
returns setof public.solicitud_material_claves
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select k.* from public.solicitud_material_claves k
    join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
   where k.solicitud_id = p_solicitud and k.servicio_id = p_servicio and k.empresa_id = p_empresa and o.anulada_en is null
$$;
revoke all on function app.material_claves_de_empresa(uuid, uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.material_opciones_de_empresa(p_solicitud uuid, p_servicio uuid, p_empresa uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with ren as (
    select r.opcion_id, r.orden,
           jsonb_build_object(
             'tipo', r.tipo, 'clave', r.clave, 'nombre', r.nombre, 'medida', r.medida, 'cantidad', r.cantidad,
             'complemento', r.complemento,
             'claves', jsonb_agg(jsonb_build_object(
                         'id', k.id, 'clave', k.clave,
                         'nombre', case when r.tipo = 'pieza' then r.nombre else app.material_nombre_de(p_servicio, k.clave) end,
                         'estado', k.estado,
                         'marcada', coalesce(nullif(k.estado, 'pendiente'), k.estado_anterior) is not distinct from 'confirmada')
                       order by k.clave)) as fila
      from app.material_claves_de_empresa(p_solicitud, p_servicio, p_empresa) k
      join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
     group by r.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('opcion_id', o.id, 'orden', o.orden, 'nombre', o.nombre,
                                               'renglones', x.filas) order by o.orden), '[]'::jsonb)
    from (select ren.opcion_id, jsonb_agg(ren.fila order by ren.orden) as filas from ren group by ren.opcion_id) x
    join public.solicitud_material_opciones o on o.id = x.opcion_id and o.servicio_id = p_servicio
$$;
revoke all on function app.material_opciones_de_empresa(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Lo que tiene fecha y le toca: programadas de hoy a un mes y urgencias abiertas de la guardia.
create or replace function app.material_con_fecha_de_empresa(p_servicio uuid, p_unidad uuid, p_empresa uuid, p_hoy date,
                                                             p_desde date, p_hasta date)
returns table (solicitud_id uuid, cirugia_id uuid, fecha date, turno public.turno_quirurgico, inicio timestamptz,
               fin timestamptz, urgencia boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.* from (
    select m.id, c.id, coalesce(p.fecha, p_hoy) as fecha, p.turno, p.inicio, p.fin, c.origen = 'urgencia'
      from public.solicitudes_material m
      join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
      left join public.programaciones_quirofano p on p.cirugia_id = c.id and p.servicio_id = c.servicio_id and p.liberada_en is null
      left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id and u.anulada_en is null
     where m.servicio_id = p_servicio and m.unidad_id = p_unidad and m.anulada_en is null
       and app.cirugia_abierta(c)
       and case when p.id is null then c.origen = 'urgencia' and u.guardia >= p_hoy - 1 else c.estado = 'programada' end
       and exists (select from app.material_claves_de_empresa(m.id, p_servicio, p_empresa))) x
   where x.fecha between p_desde and p_hasta
$$;
revoke all on function app.material_con_fecha_de_empresa(uuid, uuid, uuid, date, date, date) from public, anon, authenticated, service_role;

-- Lo que el proveedor necesita de la cirugía: nombre, afiliación, diagnóstico y quién opera.
create or replace function app.material_paciente_para_proveedor(p_solicitud uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'solicitud_id', m.id, 'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
           'diagnostico', coalesce(app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10),
                                   app.diagnostico_de_cirugia(e.diagnostico_texto, e.diagnostico_cie10), ''),
           'medico', (select x.nombre_completo from public.personal x
                       where x.id = coalesce(c.cirujano_id, e.medico_tratante_id, c.solicitante_id) and x.servicio_id = p_servicio),
           'observaciones', (app.material_pedido_de(m.id, p_servicio)).observaciones)
    from public.solicitudes_material m
    left join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
    left join public.estancias e on e.id = coalesce(c.estancia_id, m.estancia_id) and e.servicio_id = m.servicio_id
    join public.pacientes pa on pa.id = coalesce(c.paciente_id, e.paciente_id) and pa.unidad_id = m.unidad_id
   where m.id = p_solicitud and m.servicio_id = p_servicio
$$;
revoke all on function app.material_paciente_para_proveedor(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.solicitudes_del_proveedor(p_desde date default null, p_hasta date default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
begin
  v := app.proveedor_de_la_sesion();
  return coalesce((
    select jsonb_agg(
             app.material_paciente_para_proveedor(f.solicitud_id, v.servicio)
             || jsonb_build_object(
                  'fecha', f.fecha, 'urgencia', f.urgencia, 'turno', f.turno, 'inicio', f.inicio, 'fin', f.fin,
                  'respondible', r.respondible,
                  'contesta_hasta', case when r.respondible then f.fecha - 1 end,
                  'estado', case when not r.respondible and k.pendientes > 0 then 'no_se_confirma'
                                 when k.pendientes > 0 and k.previas > 0 then 'otra_vez'
                                 when k.pendientes > 0 then 'por_confirmar'
                                 when k.completas > 0 then 'confirmado' else 'sin_existencia' end,
                  'dia_antes', case when k.previas > 0 and p.dia_antes is distinct from f.fecha then p.dia_antes end,
                  'turno_antes', case when p.hora_cambio_en > coalesce(k.contesto, '-infinity') then p.turno_antes end,
                  'inicio_antes', case when p.hora_cambio_en > coalesce(k.contesto, '-infinity') then p.inicio_antes end,
                  'nota', k.nota,
                  'opciones_en_total', (select count(*) from public.solicitud_material_opciones o
                                         where o.solicitud_id = f.solicitud_id and o.servicio_id = v.servicio and o.anulada_en is null),
                  'opciones', app.material_opciones_de_empresa(f.solicitud_id, v.servicio, v.empresa))
             order by f.fecha, f.inicio nulls first, f.solicitud_id)
      from app.material_con_fecha_de_empresa(v.servicio, v.unidad, v.empresa, v.hoy,
             greatest(coalesce(p_desde, v.hoy), v.hoy), least(coalesce(p_hasta, v.tope), v.tope)) f
     cross join lateral (select not f.urgencia and f.fecha > v.hoy as respondible) r
     cross join lateral app.material_pedido_de(f.solicitud_id, v.servicio) p
     cross join lateral (
       select sum(y.pendientes) as pendientes, sum(y.previas) as previas, max(y.contesto) as contesto,
              max(y.nota) as nota, count(*) filter (where y.toda) as completas
         from (select count(*) filter (where x.estado = 'pendiente') as pendientes,
                      count(*) filter (where x.estado = 'pendiente' and x.estado_anterior is not null) as previas,
                      max(x.respondida_en) as contesto, max(coalesce(x.nota, x.nota_anterior)) as nota,
                      bool_and(x.estado = 'confirmada') as toda
                 from app.material_claves_de_empresa(f.solicitud_id, v.servicio, v.empresa) x
                group by x.opcion_id) y) k), '[]'::jsonb);
end $$;
revoke all on function app.solicitudes_del_proveedor(date, date) from public, anon, authenticated, service_role;
grant execute on function app.solicitudes_del_proveedor(date, date) to authenticated;

create or replace function app.proximos_por_programar() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
begin
  v := app.proveedor_de_la_sesion();
  return coalesce((
    select jsonb_agg(
             app.material_paciente_para_proveedor(m.id, v.servicio)
             || jsonb_build_object(
                  'tipo', case when e.id is not null then 'hospitalizado' else 'externa' end,
                  'texto', case when e.id is not null
                                then 'Paciente hospitalizado, esperando cirugía. Todavía no está programado. Solo informativo.'
                                else 'Paciente de consulta externa. Todavía no está programado. Solo informativo.' end,
                  -- Sin estado ni id: todavía no hay nada que contestar.
                  'opciones', (select coalesce(jsonb_agg(op || jsonb_build_object('renglones',
                                 (select jsonb_agg(r || jsonb_build_object('claves',
                                           (select jsonb_agg(k - 'id' - 'estado' - 'marcada') from jsonb_array_elements(r -> 'claves') k)))
                                    from jsonb_array_elements(op -> 'renglones') r))), '[]')
                                 from jsonb_array_elements(app.material_opciones_de_empresa(m.id, v.servicio, v.empresa)) op))
             order by m.solicitada_en, m.id)
      from public.solicitudes_material m
      left join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
      left join public.estancias e on e.id = coalesce(c.estancia_id, m.estancia_id) and e.servicio_id = m.servicio_id
                                  and e.egreso_en is null and e.invalidada_en is null
     where m.servicio_id = v.servicio and m.unidad_id = v.unidad and m.anulada_en is null
       -- Consulta externa, o internado que sigue en el piso.
       and case when c.id is null then e.id is not null
                else c.estado in ('en_cola', 'suspendida') and (c.estancia_id is null or e.id is not null) end
       and not exists (select from app.material_con_fecha_de_empresa(v.servicio, v.unidad, v.empresa, v.hoy, v.hoy, v.hoy) f
                        where f.solicitud_id = m.id)
       and exists (select from app.material_claves_de_empresa(m.id, v.servicio, v.empresa))), '[]'::jsonb);
end $$;
revoke all on function app.proximos_por_programar() from public, anon, authenticated, service_role;
grant execute on function app.proximos_por_programar() to authenticated;

create or replace function app.fn_responder_material(p_solicitud uuid, p_fecha date, p_tengo uuid[], p_no_tengo uuid[],
                                                     p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  m public.solicitudes_material;
  f record;
  v_tengo uuid[] := array(select distinct x from unnest(p_tengo) x where x is not null);
  v_no uuid[] := array(select distinct x from unnest(p_no_tengo) x where x is not null);
  v_mias uuid[];
  v_dichas uuid[];
  v_cambian uuid[];
  v_nota text := app.material_texto_corto(p_nota);
begin
  v := app.proveedor_de_la_sesion();
  select * into m from public.solicitudes_material x
   where x.id = p_solicitud and x.servicio_id = v.servicio and x.unidad_id = v.unidad and x.anulada_en is null for update;
  v_mias := array(select k.id from app.material_claves_de_empresa(m.id, v.servicio, v.empresa) k order by k.id);
  if m.id is null or cardinality(v_mias) = 0 then
    raise exception 'Esa solicitud ya no tiene material tuyo' using errcode = 'P0002';
  end if;
  select * into f from app.material_con_fecha_de_empresa(v.servicio, v.unidad, v.empresa, v.hoy, '-infinity', 'infinity') x
   where x.solicitud_id = m.id;
  if f.solicitud_id is null then
    raise exception 'Esta cirugía todavía no tiene fecha: es solo informativa' using errcode = 'P0001', hint = 'fuera_de_plazo';
  end if;
  if f.urgencia or f.fecha = v.hoy then
    raise exception 'Es para hoy: no se confirma' using errcode = 'P0001', hint = 'fuera_de_plazo';
  end if;
  if f.fecha < v.hoy or f.fecha > v.tope then
    raise exception 'Se contesta desde un mes antes y hasta el día anterior a la cirugía' using errcode = 'P0001', hint = 'fuera_de_plazo';
  end if;
  v_dichas := array(select x from unnest(v_tengo || v_no) x order by x);
  if p_fecha is distinct from f.fecha or v_dichas <> v_mias then
    raise exception 'El pedido cambió: revísalo y vuelve a confirmar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if length(v_nota) > 300 then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  with antes as (
    select k.id, k.opcion_id, k.estado from public.solicitud_material_claves k where k.id = any (v_mias) and k.servicio_id = v.servicio
  ), hecho as (
    update public.solicitud_material_claves k
       set estado = case when k.id = any (v_tengo) then 'confirmada' else 'sin_existencia' end,
           respondida_por = v.persona, respondida_en = clock_timestamp(), nota = v_nota, estado_anterior = null, nota_anterior = null
     where k.id = any (v_mias) and k.servicio_id = v.servicio
    returning k.id, k.estado
  )
  select array_agg(distinct a.opcion_id) into v_cambian from antes a join hecho h on h.id = a.id where h.estado <> a.estado;
  -- Lo último que se sabe manda: si contradice lo que la jefatura marcó a mano, esa marca se quita.
  update public.solicitud_material_opciones o
     set mano = null, mano_por = null, mano_en = null
    from (select k.opcion_id, bool_or(k.estado = 'sin_existencia') as falta
            from public.solicitud_material_claves k where k.id = any (v_mias) and k.servicio_id = v.servicio
           group by k.opcion_id) x
   where o.id = x.opcion_id and o.id = any (v_cambian) and o.servicio_id = v.servicio
     and o.mano = case when x.falta then 'confirmada' else 'sin_existencia' end;
  m := app.material_recalcular(m.id);
  return jsonb_build_object('solicitud_id', m.id, 'estado',
    case when exists (select from public.solicitud_material_claves k where k.id = any (v_mias) and k.servicio_id = v.servicio
                       group by k.opcion_id having bool_and(k.estado = 'confirmada')) then 'confirmado' else 'sin_existencia' end);
end $$;
revoke all on function app.fn_responder_material(uuid, date, uuid[], uuid[], text) from public, anon, authenticated, service_role;
grant execute on function app.fn_responder_material(uuid, date, uuid[], uuid[], text) to authenticated;

create or replace function app.concentrado_material_proveedor(p_hasta date default null)
returns table (tipo text, clave text, nombre text, claves text[], complementos text[], cantidad integer,
               sin_numero integer, cirugias integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v record;
begin
  v := app.proveedor_de_la_sesion();
  return query
    with ren as (
      select r.*, f.solicitud_id as sol, array_agg(k.clave order by k.clave) as suyas
        from app.material_con_fecha_de_empresa(v.servicio, v.unidad, v.empresa, v.hoy, v.hoy,
                                               least(coalesce(p_hasta, v.tope), v.tope)) f
       cross join lateral app.material_claves_de_empresa(f.solicitud_id, v.servicio, v.empresa) k
        join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
       group by r.id, f.solicitud_id
    )
    select r.tipo, r.clave, max(r.nombre),
           array(select distinct y from ren z cross join unnest(z.suyas) y
                  where z.juego_id is not distinct from r.juego_id and z.clave is not distinct from r.clave order by y),
           coalesce(array_agg(distinct r.complemento) filter (where r.complemento is not null), '{}'),
           -- Un juego completo cuenta como uno; una pieza sin número va aparte.
           sum(case when r.tipo = 'juego' then 1 else coalesce(r.cantidad, 0) end)::integer,
           (count(*) filter (where r.tipo = 'pieza' and r.cantidad is null))::integer,
           count(distinct r.sol)::integer
      from ren r
     group by r.tipo, r.clave, r.juego_id, app.medida_material_comparable(r.medida)
     order by r.tipo desc, max(r.nombre), r.clave;
end $$;
revoke all on function app.concentrado_material_proveedor(date) from public, anon, authenticated, service_role;
grant execute on function app.concentrado_material_proveedor(date) to authenticated;
