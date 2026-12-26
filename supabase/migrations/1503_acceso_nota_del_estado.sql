-- 1503 · Acceso: vuelve la nota de app.fn_estado_sesion que lee la revisión de guardados (1337). La 1484 la borró y la
-- creó de nuevo para sumar la zona, y con eso se perdió su comentario. No cambia nada más.

comment on function app.fn_estado_sesion(boolean) is
  'guardado: solo anota que ese equipo se está usando; no lo escribe una persona';
