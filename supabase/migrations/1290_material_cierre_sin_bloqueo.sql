-- 1290 · Material, etapa C: el cierre ya no exige palomear el material; lo que falte queda pendiente.
-- Origen: origen/material-de-osteosintesis.md (22-dic, Ángel: «No bloquea, queda pendiente»).
--
--  · app.fn_cerrar_cirugia: se quita su «Falta palomear el material usado» (0941). Lo demás, igual: sigue
--    aceptando p_datos.material. Lo usado se guarda aparte, después de cerrar (1288).
--  · app.material_usado_falta: también cuenta la cirugía cuyo material se pidió solo en texto (Piso y
--    urgencias): antes la cubría ese candado. Las cerradas con la lista de antes no se vuelven pendientes.
--
-- Al anular un cierre (1262) lo usado no se borra: deja de estar pendiente mientras la cirugía no esté
-- cerrada y al volver a cerrar viene puesto y se puede corregir.
--
-- Varias unidades: no cambia; ambas reciben o sacan el servicio de la sesión, como antes.

do $$
declare
  f constant regprocedure := 'app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)'::regprocedure;
  viejo constant text := $v$  if jsonb_array_length(v_mat) = 0 and exists (select from public.solicitudes_material x
                                                where x.servicio_id = v_servicio and x.cirugia_id = c.id
                                                  and x.anulada_en is null) then
    raise exception 'Falta palomear el material usado' using errcode = '22023', hint = 'material';
  end if;
$v$;
  def text := pg_get_functiondef(f);
begin
  if position(viejo in def) = 0 then
    raise exception 'app.fn_cerrar_cirugia cambió: revisa el candado del material usado';
  end if;
  execute replace(replace(def, viejo, ''), '  -- Material usado: con material pedido, al menos un renglón palomeado.',
                  '  -- Material usado: opcional (1290); lo que falte queda en app.material_usado_pendiente().');
end $$;

-- Vacío = completo; nulo = a esta cirugía no le toca.
create or replace function app.material_usado_falta(p_cirugia uuid, p_servicio uuid) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u public.material_usado;
begin
  select * into u from public.material_usado x where x.cirugia_id = p_cirugia and x.servicio_id = p_servicio;
  if u.id is null then
    return case when exists (select from public.solicitudes_material m
                              where m.cirugia_id = p_cirugia and m.servicio_id = p_servicio and m.anulada_en is null)
                 and not exists (select from public.cirugia_material_usado v
                                  where v.cirugia_id = p_cirugia and v.servicio_id = p_servicio and v.anulado_en is null)
                then array['qué material se usó'] end;
  end if;
  return coalesce((
    select array_agg(x.texto order by x.orden)
      from (select min(r.orden) as orden,
                   case r.pide when 'mm' then 'longitud de ' else 'orificios de ' end || r.nombre as texto
              from public.material_usado_renglones r
             where r.registro_id = u.id and r.servicio_id = p_servicio and r.anulado_en is null
               and r.pide is not null and r.valor is null
             group by r.pide, r.nombre) x), '{}');
end $$;
revoke all on function app.material_usado_falta(uuid, uuid) from public, anon, authenticated, service_role;
