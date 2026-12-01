-- Fuera de la unidad (entrevista 4): si un paciente que está fuera pasa a cama de otro servicio, la
-- salida se cierra sola. Cierre propio, distinguible en el historial: "otro_servicio". Valor nuevo
-- del tipo en su propia migración, antes de usarlo (0179). Idempotente.
alter type public.cierre_salida_unidad add value if not exists 'otro_servicio' after 'egreso';
