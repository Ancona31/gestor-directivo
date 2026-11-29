-- Ronda 3 del censo (docs/decisiones/2026-11-30-salidas-labs-adjuntos.md): valores nuevos de
-- enum, solos en su migración porque un valor agregado con ALTER TYPE ... ADD VALUE no se puede
-- usar en la misma transacción (0077–0079 ya los usan).
--   tipo_archivo 'estudio'    foto de un estudio de imagen (Rx, TAC, RM…) del paciente
--   tipo_archivo 'documento'  PDF del paciente (una valoración escrita a mano, etc.)
--   accion_lectura 'compartir' el adjunto salió de la plataforma por el menú del teléfono
alter type public.tipo_archivo add value if not exists 'estudio';
alter type public.tipo_archivo add value if not exists 'documento';
alter type auditoria.accion_lectura add value if not exists 'compartir';
