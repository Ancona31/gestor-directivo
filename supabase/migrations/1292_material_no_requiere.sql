-- 1292 · Material: «No requiere» después de haber contestado «Sí» por error.
-- Origen: revisión de Piso (23-dic). Con «Sí» nace el pendiente «Material de osteosíntesis» (0968) y contestar
-- «No» no lo quita: la ficha seguía en «Falta pedir el material».
--
--  · app.fn_material_no_requiere(p_estancia uuid) → jsonb {estancia_id, estado}: deja la respuesta en «No»
--    (app.fn_contestar_material), quita los pendientes de material abiertos con las operaciones y permisos de
--    Piso (la jefatura lo anula; los demás, «No aplica»: el que nació del «Sí», cualquiera; el escrito a mano
--    por otra persona, solo en sus primeros 10 minutos) y su cirugía viva deja de requerirlo. Todo o nada. Solo mientras no haya pedido: con
--    pedido o vale entregado, P0001 (pista 'estado').
--
-- Varias unidades: servicio y unidad de la sesión en la primera línea; la estancia se busca dentro de ellos.

create or replace function app.fn_material_no_requiere(p_estancia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  d record;
  p public.pendientes;
begin
  perform 1 from public.estancias x
    where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  d := app.material_destino(v_servicio, v_unidad, null, p_estancia);
  if app.material_estado_de(d.c, d.e, d.m) not in ('falta_pedir', 'sin_contestar', 'no_requiere') then
    raise exception 'El material ya se pidió' using errcode = 'P0001', hint = 'estado';
  end if;
  perform app.fn_contestar_material(p_estancia, false);
  begin
    for p in
      select * from public.pendientes x
       where x.estancia_id = p_estancia and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
    loop
      if app.es_jefe() then
        perform app.fn_anular_pendiente(p.id, 'otro', 'No requiere material');
      else
        perform app.fn_decidir_pendiente(p.id, 'no_aplica', 'No requiere material');
      end if;
    end loop;
  exception when insufficient_privilege then
    raise exception 'Ese pendiente de material lo escribió otra persona: lo quita ella o la jefatura' using errcode = 'P0001', hint = 'estado';
  end;
  update public.cirugias set requiere_material = false
   where estancia_id = p_estancia and servicio_id = v_servicio and estado in ('en_cola', 'programada', 'suspendida')
     and requiere_material;
  d := app.material_destino(v_servicio, v_unidad, null, p_estancia);
  return jsonb_build_object('estancia_id', p_estancia, 'estado', app.material_estado_de(d.c, d.e, d.m));
end $$;
revoke all on function app.fn_material_no_requiere(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_material_no_requiere(uuid) to authenticated;
comment on function app.fn_material_no_requiere(uuid) is
  '«No requiere» material, aunque antes se haya contestado «Sí» (1292). Quita su pendiente. Solo mientras no haya pedido.';
