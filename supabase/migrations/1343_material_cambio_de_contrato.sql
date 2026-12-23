-- 1343 · Material, etapa B: un contrato cambia con pedidos abiertos.
-- Origen: especificación de Material §8; origen/material-de-osteosintesis.md (tanda 1 y 22-dic: «antes
-- de aplicar un contrato se ven los pedidos que cambian»); aviso de 1331.
--
--  · Disparador sobre public.material_cambios_proveedor (1331, que sale solo de cualquier escritura de
--    contratos): cada pedido abierto con alguna de esas claves se vuelve a resolver con el día de su
--    cirugía. Solo pierde su respuesta la clave que de verdad cambia de proveedor, y solo entonces su
--    pedido regresa a «Solicitado». Lo que ya se operó o cuyo día ya pasó no se toca.
--  · app.pedidos_que_cambian(p_accion text, p_datos jsonb) → jsonb. Solo jefatura. Lo mismo ANTES de
--    aplicar: hace el cambio de verdad con la función de siempre, anota qué pedidos cambiaron y lo
--    deshace todo (subtransacción); así lo que se enseña es exactamente lo que va a pasar. Acciones:
--      'excel'    {contrato_id, version, archivo, renglones, decisiones}  app.fn_aplicar_excel_material
--      'contrato' {empresa_id | null, proveedor, contrato, grupos}        app.fn_agregar_contrato_material
--      'grupos'   {contrato_id, version, grupos}                          app.fn_agregar_grupos_contrato
--    → [{solicitud_id, paciente, dia, nombre, estado, despues, piezas: [{clave, nombre, de, a}]}]; `de` y
--    `a` nulos = nadie. Si el cambio no se puede aplicar, el mismo error que daría al aplicarlo.
--
-- Varias unidades: el disparador filtra por el servicio y la unidad de la fila que lo despertó; la
-- lectura, por los de la sesión.

create or replace function app.material_cambio_de_contrato() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.material_resolver(x.id)
     from (select distinct s.id from public.solicitudes_material s
             join public.solicitud_material_claves k on k.solicitud_id = s.id and k.servicio_id = s.servicio_id
             join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
             join public.solicitud_material_pedidos p on p.solicitud_id = s.id and p.servicio_id = s.servicio_id and p.anulado_en is null
             left join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id
            where s.servicio_id = new.servicio_id and s.unidad_id = new.unidad_id and s.anulada_en is null
              and o.anulada_en is null and k.clave = any (new.claves)
              and (c.id is null or c.estado in ('en_cola', 'programada', 'suspendida'))
              and (p.dia is null or p.dia >= app.hoy_del_servicio(new.servicio_id))
            order by s.id) x;
  return null;
end $$;
revoke all on function app.material_cambio_de_contrato() from public, anon, authenticated, service_role;
create trigger pedidos after insert on public.material_cambios_proveedor
  for each row execute function app.material_cambio_de_contrato();

create or replace function app.pedidos_que_cambian(p_accion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_antes jsonb;
  v_estados jsonb;
  v_salida jsonb;
begin
  if coalesce(p_accion, '') not in ('excel', 'contrato', 'grupos') or jsonb_typeof(d) <> 'object' then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select coalesce(jsonb_object_agg(k.id, k.empresa_id), '{}'), coalesce(jsonb_object_agg(s.id, s.estado), '{}')
    into v_antes, v_estados
    from public.solicitud_material_claves k
    join public.solicitudes_material s on s.id = k.solicitud_id and s.servicio_id = k.servicio_id
   where k.servicio_id = j.servicio_id and s.anulada_en is null;
  begin
    if p_accion = 'excel' then
      perform app.fn_aplicar_excel_material((d ->> 'contrato_id')::uuid, (d ->> 'version')::integer, gen_random_uuid(),
                                            d -> 'archivo', d -> 'renglones', coalesce(d -> 'decisiones', '{}'));
    elsif p_accion = 'contrato' then
      perform app.fn_agregar_contrato_material((d ->> 'empresa_id')::uuid, d -> 'proveedor', d -> 'contrato', d -> 'grupos');
    else
      perform app.fn_agregar_grupos_contrato((d ->> 'contrato_id')::uuid, d -> 'grupos', (d ->> 'version')::integer);
    end if;
    -- Lo que saldría al confirmar: el aviso de 1331 y, con él, los pedidos.
    set constraints public.avisar_cambio_proveedor immediate;
    select coalesce(jsonb_agg(x.fila order by x.dia nulls last, x.paciente, x.id), '[]') into v_salida
      from (select s.id, p.dia, pa.nombre_completo as paciente,
                   jsonb_build_object(
                     'solicitud_id', s.id, 'paciente', pa.nombre_completo, 'dia', p.dia, 'nombre', s.nombre,
                     'estado', v_estados ->> s.id::text, 'despues', s.estado,
                     'piezas', jsonb_agg(distinct jsonb_build_object(
                                 'clave', k.clave, 'nombre', app.material_nombre_de(j.servicio_id, k.clave),
                                 'de', ea.nombre, 'a', en.nombre))) as fila
              from public.solicitud_material_claves k
              join public.solicitudes_material s on s.id = k.solicitud_id and s.servicio_id = k.servicio_id
              join public.solicitud_material_pedidos p on p.solicitud_id = s.id and p.servicio_id = s.servicio_id and p.anulado_en is null
              left join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id
              left join public.estancias e on e.id = s.estancia_id and e.servicio_id = s.servicio_id
              left join public.pacientes pa on pa.id = coalesce(c.paciente_id, e.paciente_id) and pa.unidad_id = s.unidad_id
              left join public.empresas_proveedoras ea on ea.id = (v_antes ->> k.id::text)::uuid and ea.servicio_id = j.servicio_id
              left join public.empresas_proveedoras en on en.id = k.empresa_id and en.servicio_id = j.servicio_id
             where k.servicio_id = j.servicio_id and v_antes ? k.id::text
               and k.empresa_id is distinct from (v_antes ->> k.id::text)::uuid
             group by s.id, p.dia, pa.nombre_completo) x;
    raise exception 'ensayo' using errcode = 'MT001';
  exception when sqlstate 'MT001' then
    null; -- Todo lo de arriba quedó deshecho.
  end;
  return v_salida;
end $$;
revoke all on function app.pedidos_que_cambian(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function app.pedidos_que_cambian(text, jsonb) to authenticated;
