-- Otro servicio y "Programar cirugía" automático (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-
-- labs-programar.md, secciones 1, 3, 4 y 5). Solo los valores de enum: se usan en 0151–0152
-- (Postgres no deja usar un valor de enum nuevo en la misma transacción que lo agrega).
--
--   preguntar_cirugia — ingreso por otro servicio con "¿Va a requerir cirugía?" = "No se sabe":
--                       queda como pregunta pendiente; al responderse aplica la rama (Sí → protocolo
--                       prequirúrgico; No → seguimiento con actualización diaria).
--   anotar_cama       — paciente en cama de otro servicio sin cama conocida ("Sin cama"): nace y
--                       se cierra solo con la cama (disparador en estancias).
--   programar_cirugia — nace solo cuando el protocolo prequirúrgico está completo y no hay cirugía
--                       programada; se cierra solo al programarse; "condicionado" mientras falte algo.

alter type public.tipo_pendiente add value if not exists 'preguntar_cirugia';
alter type public.tipo_pendiente add value if not exists 'anotar_cama';
alter type public.tipo_pendiente add value if not exists 'programar_cirugia';
