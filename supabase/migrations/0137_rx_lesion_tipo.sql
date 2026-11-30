-- Radiografía de la lesión como renglón del protocolo prequirúrgico (decisión del dueño, 30 nov,
-- sobre f1-fotos-ajustes). Valor nuevo de enum, solo en su migración: un valor agregado con
-- ALTER TYPE ... ADD VALUE no se usa en la misma transacción (como 0044 y 0100).
--   tipo_pendiente 'rx_lesion'  radiografía de la lesión (grupo "Rayos X"); su foto es un estudio.
alter type public.tipo_pendiente add value if not exists 'rx_lesion';
