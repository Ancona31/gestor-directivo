-- Entrevista 3 con Ángel (docs/decisiones/2026-11-30-entrevista-3.md): valor nuevo de enum, solo
-- en su migración porque un valor agregado con ALTER TYPE ... ADD VALUE no se puede usar en la
-- misma transacción (0093–0095 ya lo usan).
--   lado_diagnostico 'no_aplica'  el diagnóstico admite lado pero en este paciente no aplica
--                                 (la lateralidad queda: Derecho, Izquierdo, Bilateral, No aplica)
alter type public.lado_diagnostico add value if not exists 'no_aplica';
