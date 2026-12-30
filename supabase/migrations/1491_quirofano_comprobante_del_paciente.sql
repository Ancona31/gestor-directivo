-- 1491 · El comprobante que se lleva el paciente al solicitarse su cirugía (pedido 2026-12-29-128; número provisional;
-- docs/especificacion/quirofano-servicio.md). El código QR lo pone el servidor con la dirección de la 1483.
--
--  · app.fn_comprobante_externa(solicitud): lo que dice el papel —paciente, cirugía, quién la solicitó y qué día—. Sin número de
--    afiliación ni diagnóstico. Lo imprimen quien la mandó y la jefatura, cuantas veces haga falta, mientras la cirugía siga
--    pendiente. Cada impresión queda en la bitácora de lecturas.
--
-- Varias unidades: el servicio y la unidad salen de la sesión; una solicitud de otro servicio contesta lo mismo que una que no existe.

create function app.fn_comprobante_externa(p_solicitud uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  r record;
begin
  select se.id, se.declarado_por, se.enviada_el, se.retirada_en, c.estado, p.nombre_completo as paciente, m.nombre_completo as medico,
         app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9) as cirugia
    into r
    from public.solicitudes_externa se
    join public.cirugias c on c.id = se.cirugia_id and c.servicio_id = v_servicio and c.unidad_id = v_unidad
    join public.pacientes p on p.id = c.paciente_id and p.unidad_id = v_unidad
    left join public.personal m on m.id = se.declarado_por and m.servicio_id = v_servicio
   where se.id = p_solicitud and se.servicio_id = v_servicio and se.unidad_id = v_unidad;
  if r.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if not coalesce(app.es_jefe(), false) and app.personal_actual() is distinct from r.declarado_por then
    raise exception 'Solo quien la mandó o la jefatura imprimen su comprobante' using errcode = '42501';
  end if;
  if r.retirada_en is not null or r.estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esta cirugía ya no está pendiente: no lleva comprobante' using errcode = 'P0001';
  end if;
  perform app.registrar_lectura('comprobante_externa', r.id, 'exportar');
  return jsonb_build_object('paciente', r.paciente, 'cirugia', r.cirugia, 'medico', r.medico, 'solicitada_el', r.enviada_el,
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio));
end $$;
comment on function app.fn_comprobante_externa(uuid) is
  'Lo que dice el comprobante de cirugía solicitada que se lleva el paciente. Quien la mandó y la jefatura, mientras siga pendiente.';
revoke all on function app.fn_comprobante_externa(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_comprobante_externa(uuid) to authenticated;
