-- 1043 · Material de osteosíntesis: un Excel no se aplica a un contrato desactivado.
-- Origen: plan técnico docs/propuestas/material-plan-tecnico.md §10 (desactivar desde la pantalla).
-- El respaldo de 1027 (app.material_contrato_desactivado) también en importaciones_contrato, que
-- nace en 1040: app.fn_aplicar_excel_material (1042) busca el contrato por su cuenta y, sin esto,
-- podría dejar el rastro de una carga aunque no cambie ninguna clave. 22023 con mensaje llano.
--
-- Varias unidades: el disparador busca el contrato de la fila dentro del servicio de la fila.
create trigger contrato_desactivado before insert on public.importaciones_contrato
  for each row execute function app.material_contrato_desactivado();
