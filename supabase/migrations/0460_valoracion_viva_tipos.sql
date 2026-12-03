-- 0460 · La valoración que no se suelta (entregas 3 y 4 de docs/propuestas/flujo-valoraciones-preoperatorias.md;
-- respuestas de Ángel en docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md). Valores nuevos de
-- enum, solos en su migración: un valor agregado con ALTER TYPE ... ADD VALUE no se usa en la misma
-- transacción (como 0400).
--   estudio_gabinete  Estudio de gabinete o especial (ecocardiograma: 4-30-200 a electrodiagnóstico de
--                     fábrica; los demás, el usuario elige 4-30-200 o 4-30-8; decisión 6 del 3 dic).
--   en_condiciones    «Revisar si ya está en condiciones»: lo que pidió el valorador es esperar a que el
--                     paciente mejore. Sin formato; se cumple con «Ya está en condiciones de revalorar».
alter type public.tipo_pendiente add value if not exists 'estudio_gabinete';
alter type public.tipo_pendiente add value if not exists 'en_condiciones';
