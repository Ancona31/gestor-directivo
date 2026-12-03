-- 0400 · Pendientes rápidos ligados a un formato (docs/decisiones/2026-12-03-pendientes-con-formato.md,
-- decisión 4): los tipos que faltaban para que cada formato tenga su pendiente rápido. Valores
-- nuevos de enum, solos en su migración: un valor agregado con ALTER TYPE ... ADD VALUE no se usa en
-- la misma transacción (como 0137 y 0150).
--   interconsulta           Valoración o interconsulta dentro de la unidad (4-30-200).
--   otra_unidad             Envío o interconsulta a otra unidad (4-30-8; Ángel: los dos usan el mismo).
--   hoja_quirurgica         Imprimir hoja quirúrgica (solicitud y registro de intervención).
--   consentimiento          Consentimiento informado (carta de consentimiento bajo información).
--   material_osteosintesis  Material de osteosíntesis (vale de material).
alter type public.tipo_pendiente add value if not exists 'interconsulta';
alter type public.tipo_pendiente add value if not exists 'otra_unidad';
alter type public.tipo_pendiente add value if not exists 'hoja_quirurgica';
alter type public.tipo_pendiente add value if not exists 'consentimiento';
alter type public.tipo_pendiente add value if not exists 'material_osteosintesis';
