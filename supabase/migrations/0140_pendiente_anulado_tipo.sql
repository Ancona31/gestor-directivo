-- Antigüedad sin falseo (docs/decisiones/2026-11-30-historial-de-pendientes.md, última sección):
-- un pendiente agregado por error se ANULA (no se borra). La anulación es un cierre con su propia
-- decisión, distinta de "no aplica". Solo el valor de enum: se usa en 0141 (Postgres no deja usar
-- un valor de enum nuevo en la misma transacción que lo agrega).
alter type public.decision_pendiente add value if not exists 'anulado';
