-- 1516 · Material: el papel del vale y su folio llevan siempre a la misma persona (menor del pedido 130).
-- Necesita la 1514.
--
--  · app.fn_marcar_vale_impreso recibe `p_visto`: {"persona": a nombre de quién salía el papel, o null si salía sin nadie}.
--    Si ya no es quien toca (cambió el tratante, o el folio ya salió con otra persona), no se anota: hay que imprimirlo otra
--    vez. Sin `p_visto` (una pantalla anterior a esta), como antes. Repetir la misma impresión no vuelve a comparar.
--
-- Varias unidades: sin tablas nuevas; el servicio sale de la sesión en la primera línea y con él se busca todo.

drop function app.fn_marcar_vale_impreso(uuid, uuid, uuid);
create function app.fn_marcar_vale_impreso(p_cirugia uuid, p_estancia uuid, p_clave uuid default null, p_visto jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  v_clave uuid := coalesce(p_clave, gen_random_uuid());
  d record;
  p public.solicitud_material_pedidos;
  v_firma jsonb;
begin
  d := app.material_destino(v_servicio, v_unidad, p_cirugia, p_estancia);
  select * into p from public.solicitud_material_pedidos x
   where x.solicitud_id = (d.m).id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulado_en is null
     for update;
  if p.id is null then
    raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
  end if;
  -- No toca la solicitud: imprimir no le quita la versión a quien la está cambiando.
  if not p.impresiones @> jsonb_build_array(jsonb_build_object('id', v_clave)) then
    v_firma := app.material_firma_del_vale(v_servicio, p.firma, (d.e).id, (d.c).id);
    -- Lo que mandó la pantalla solo se compara; nunca se guarda.
    if p_visto ? 'persona' and p_visto ->> 'persona' is distinct from v_firma ->> 'persona' then
      raise exception 'El vale ya sale a nombre de otra persona' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    update public.solicitud_material_pedidos
       set impreso_en = now(), impreso_por = v_quien,
           firma = v_firma,
           impresiones = impresiones || jsonb_build_object('id', v_clave, 'en', now(), 'por', v_quien)
     where id = p.id and servicio_id = v_servicio
    returning * into p;
  end if;
  update public.pendientes
     set cierre_nota = cierre_nota || ', impreso'
   where estancia_id = (d.e).id and servicio_id = v_servicio and tipo = 'material_osteosintesis' and estado = 'resuelto'
     and cierre_nota = app.material_nota_de_vale(p.folio);
  return jsonb_build_object('folio', p.folio, 'impreso_en', p.impreso_en, 'impresion', app.material_impresion_mia(p));
end $$;
revoke all on function app.fn_marcar_vale_impreso(uuid, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_vale_impreso(uuid, uuid, uuid, jsonb) to authenticated;
comment on function app.fn_marcar_vale_impreso(uuid, uuid, uuid, jsonb) is
  'guardado: solo agrega una impresión, con su clave; no cambia nada de otra persona. El vale de material salió (1291, 1414): queda cuándo y quién en su pedido, y en la nota del pendiente de Piso. No se anota si el papel llevaba a otra persona (1516).';
