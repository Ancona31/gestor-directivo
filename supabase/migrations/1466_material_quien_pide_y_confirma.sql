-- 1466 · Material: quien pide y quien confirma, siempre de su hospital.
-- En solicitudes_material, las dos personas se apuntaban solo por su id. Ahora la llave lleva también de dónde son:
-- · confirmada_por, del mismo servicio: confirma su jefatura o su proveedor (igual que en las opciones y las claves del pedido).
-- · solicitada_por, del mismo hospital: en la colegiada, quien captura puede ser de otro servicio.
-- No cambia ningún renglón ni lo que se ve. Si alguno no cumpliera, la migración se detiene y no queda nada a medias.
alter table public.solicitudes_material
  drop constraint solicitudes_material_confirmada_por_fkey,
  drop constraint solicitudes_material_solicitada_por_fkey,
  add constraint solicitudes_material_confirmada_por_servicio_id_fkey
    foreign key (confirmada_por, servicio_id) references public.personal (id, servicio_id),
  add constraint solicitudes_material_solicitada_por_unidad_id_fkey
    foreign key (solicitada_por, unidad_id) references public.personal (id, unidad_id);
