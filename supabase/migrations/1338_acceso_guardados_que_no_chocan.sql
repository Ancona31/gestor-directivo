-- 1338 · Acceso: por qué estas funciones no necesitan la regla «esto es lo que vi» (docs/propuestas/fase-1-guardados.md
-- §3). Solo comentarios: ninguna cambia. Los lee scripts/verificar-guardados.mjs --bd.

-- Altas en bloque: en fila por servicio.
comment on function app.fn_agregar_personas(text[], bytea[], text, date, text[]) is
  'guardado: solo da de alta; en fila por servicio, y a quien ya está no lo repite ni lo cambia';
comment on function app.fn_alta_colegiada_en_bloque(jsonb) is
  'guardado: solo da de alta; en fila por colegiada, y la misma referencia contesta a la persona que ya existe';
comment on function app.fn_alta_proveedores_en_bloque(jsonb) is
  'guardado: solo da de alta; en fila por servicio, y a quien ya está no lo repite ni lo cambia';

-- Códigos y sus envíos.
comment on function app.fn_nuevo_codigo_alta(uuid, bytea) is
  'guardado: un código nuevo siempre sustituye al anterior; no cambia ningún dato que alguien haya escrito';
comment on function app.fn_dar_codigo_pin(uuid, bytea) is
  'guardado: un código nuevo siempre sustituye al anterior; no cambia ningún dato que alguien haya escrito';
comment on function app.fn_anular_codigo(uuid) is
  'guardado: anular es definitivo; repetirlo, o que lo hagan dos personas, deja lo mismo';
comment on function app.fn_registrar_envio(uuid, text, text, text, text) is
  'guardado: solo agrega el renglón de un envío; cada envío lleva el suyo';

-- Enlaces y direcciones.
comment on function app.fn_crear_enlace_persona(uuid) is
  'guardado: un enlace nuevo siempre sustituye al anterior, en fila por persona; no cambia ningún dato escrito';
comment on function app.fn_crear_enlace_piso() is
  'guardado: un enlace nuevo siempre sustituye al anterior, en fila por servicio; no cambia ningún dato escrito';
comment on function app.fn_revocar_enlace_persona(uuid) is
  'guardado: revocar es definitivo; repetirlo, o que lo hagan dos personas, deja lo mismo';
comment on function app.fn_cambiar_direccion_hospital() is
  'guardado: en fila por hospital y una vez cada 24 horas; el segundo recibe el aviso y no la cambia otra vez';
comment on function app.fn_cambiar_invitacion() is
  'guardado: en fila por servicio y una vez cada 24 horas; el segundo recibe el aviso y no lo cambia otra vez';
comment on function app.fn_invitacion_recibir(boolean) is
  'guardado: recibir o no recibir no choca; queda lo que se pidió y repetirlo no escribe';

-- Bajas y moderadores.
comment on function app.fn_baja_colegiada(uuid) is
  'guardado: dar de baja no choca; si ya estaba de baja no escribe, y no toca ningún otro dato';
comment on function app.fn_baja_proveedor(uuid) is
  'guardado: dar de baja no choca; si ya estaba de baja no escribe, y no toca ningún otro dato';
comment on function app.fn_nombrar_moderador(uuid, uuid) is
  'guardado: en fila por persona; si ya es moderador contesta el nombramiento que hay, sin otro';
comment on function app.fn_quitar_moderador(uuid) is
  'guardado: quitar un nombramiento es definitivo; el segundo no cambia nada';
comment on function app.fn_estrenar_colegiada() is
  'guardado: en fila por hospital y una sola vez; repetirlo contesta lo mismo';

-- Equipos, sesión y huella: cada quien los suyos, o cerrarlos.
comment on function app.fn_cerrar_equipos_de(uuid) is
  'guardado: cerrar es definitivo; repetirlo, o que lo hagan dos personas, deja lo mismo';
comment on function app.fn_cerrar_mi_dispositivo(uuid) is
  'guardado: cada quien cierra lo suyo y cerrar es definitivo; repetirlo deja lo mismo';
comment on function app.fn_cerrar_mi_equipo(uuid) is
  'guardado: cada quien cierra lo suyo y cerrar es definitivo; repetirlo deja lo mismo';
comment on function app.fn_cerrar_todos_mis_accesos() is
  'guardado: cada quien cierra lo suyo y cerrar es definitivo; repetirlo deja lo mismo';
comment on function app.fn_bloquear_ahora() is
  'guardado: bloquea solo el equipo que lo pide; repetirlo deja lo mismo';
comment on function app.fn_estado_sesion(boolean) is
  'guardado: solo anota que ese equipo se está usando; no lo escribe una persona';
comment on function app.fn_segundo_factor_uso(boolean) is
  'guardado: solo anota que esa sesión se está usando; no lo escribe una persona';
comment on function app.fn_migrar_mi_equipo() is
  'guardado: solo el equipo que lo pide, en fila por persona y una sola vez; repetirlo contesta lo mismo';
comment on function app.fn_recordar_este_equipo() is
  'guardado: solo el equipo que lo pide, en fila por persona; repetirlo contesta lo mismo';
comment on function app.fn_quitar_huella_aqui() is
  'guardado: cada quien quita la suya, en ese equipo; quitar es definitivo y repetirlo deja lo mismo';

-- Avisos, foto propia y turnos del kiosko.
comment on function app.fn_marcar_aviso_colegiada(uuid) is
  'guardado: cada quien marca leídos los suyos; repetirlo no escribe';
comment on function app.fn_marcar_aviso_proveedor(uuid) is
  'guardado: cada quien marca leídos los suyos; repetirlo no escribe';
comment on function app.fn_reservar_foto() is
  'guardado: solo agrega una reserva; no cambia la foto vigente';
comment on function app.fn_confirmar_foto(uuid) is
  'guardado: cada quien pone la suya, en fila por persona; repetir la misma contesta lo mismo';
comment on function app.fn_quitar_mi_foto() is
  'guardado: cada quien quita la suya; repetirlo deja lo mismo';
comment on function app.fn_tomar_turno(text, text, text, public.motivo_turno, public.canal_turno) is
  'guardado: solo agrega un turno, en fila por día; al mismo paciente le contesta el que ya tiene abierto';
