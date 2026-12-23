-- 1289 · Material, etapa D: lo que le faltaba a la página del proveedor.
-- Origen: docs/especificacion/origen/proveedor-de-material.md y material-de-osteosintesis.md (22-dic:
-- «al reconfirmar, sus marcas anteriores vienen puestas»).
--
--  · app.dia_del_proveedor() → una fila (hoy, tope, zona): el día de hoy de SU hospital, hasta dónde ve
--      (un mes) y la zona con que se escriben las horas. Sin esto la pantalla usaría la zona de fábrica.
--  · Cada clave de app.solicitudes_del_proveedor trae además `contestada`: ya la había contestado (lo
--      de ahora o lo de antes de cambiar el día). Así «No la tengo» también viene puesto, y se
--      distingue de lo que nunca se le había preguntado.
--
-- Varias unidades: servicio, unidad y empresa salen de la sesión (app.proveedor_de_la_sesion); con otra
-- sesión, 42501; sin empresa ligada, 42501 con pista 'sin_empresa'.

create or replace function app.dia_del_proveedor()
returns table (hoy date, tope date, zona text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
begin
  v := app.proveedor_de_la_sesion();
  return query select v.hoy, v.tope, app.zona_horaria_servicio(v.servicio);
end $$;
revoke all on function app.dia_del_proveedor() from public, anon, authenticated, service_role;
grant execute on function app.dia_del_proveedor() to authenticated;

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
                         'contestada', k.estado <> 'pendiente' or k.estado_anterior is not null,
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
