-- Diagnóstico en dos partes: código CIE-10 más complemento diagnóstico (decisión del 30-nov,
-- docs/decisiones/2026-11-30-entrevista-3.md). Valores nuevos de enum, solos en su migración
-- porque un valor agregado con ALTER TYPE ... ADD VALUE no se usa en la misma transacción.
--   tipo_pendiente 'codigo_cie10'             el ingreso dejó el código CIE-10 para "Después"
--   tipo_pendiente 'complemento_diagnostico'  paciente de antes con código y sin complemento
alter type public.tipo_pendiente add value if not exists 'codigo_cie10';
alter type public.tipo_pendiente add value if not exists 'complemento_diagnostico';
