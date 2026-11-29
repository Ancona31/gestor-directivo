-- Decisiones del 29-nov-2026 (docs/decisiones/2026-11-29-embudos.md): tipos nuevos.
-- Va sola en su archivo: un valor agregado con ALTER TYPE ... ADD VALUE no puede usarse en la
-- misma transacción en que se agrega, y las migraciones siguientes ya lo usan.

-- Pendientes nuevos:
--   preguntar_cronicas / preguntar_alergias / preguntar_anticoagulante: lo que el ingreso saltó
--     con "Ir al resumen" (queda visible para contestarlo después);
--   lab_especial: laboratorio pedido por interna o anestesia (tiempos de coagulación, enzimas
--     hepáticas u otro, con texto);
--   solicitar_ambulancia: egreso que necesita ambulancia y aún no se pidió.
alter type public.tipo_pendiente add value if not exists 'preguntar_cronicas';
alter type public.tipo_pendiente add value if not exists 'preguntar_alergias';
alter type public.tipo_pendiente add value if not exists 'preguntar_anticoagulante';
alter type public.tipo_pendiente add value if not exists 'lab_especial';
alter type public.tipo_pendiente add value if not exists 'solicitar_ambulancia';

create type public.lado_diagnostico as enum ('derecho', 'izquierdo', 'bilateral');
create type public.medio_egreso as enum ('propios_medios', 'ambulancia');
-- Valor de un toque de la actualización diaria. regresa_ortopedia: solo a cargo de otro servicio.
create type public.valor_actualizacion as enum ('sigue_igual', 'mejoro', 'empeoro', 'puede_irse', 'regresa_ortopedia');
-- Cómo se cerró un pendiente (en el egreso o uno por uno).
create type public.decision_pendiente as enum ('hecho', 'no_aplica', 'consulta_externa');
-- Preparación prequirúrgica del día previo.
create type public.tarea_preparacion as enum ('ayuno', 'indicaciones', 'suspender_anticoagulante', 'antibiotico');
