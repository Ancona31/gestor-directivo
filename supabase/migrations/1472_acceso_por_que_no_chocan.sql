-- Las 13 funciones de Acceso que faltaban por revisar con la regla de guardado (scripts/verificar-guardados.mjs). Ninguna
-- la necesita; aquí queda escrito por qué. No cambia lo que hacen.

-- El PIN: es de una sola persona y nunca se enseña, así que no hay un valor visto que comparar.
comment on function app.fn_definir_pin(text) is 'guardado: solo cambia el PIN de quien lo escribe, desde su propio equipo; vale el último que escribió';
comment on function app.fn_cambiar_pin(text, text) is 'guardado: solo cambia el PIN de quien lo escribe y pide el actual; si ya cambió, no entra';
comment on function app.fn_olvide_con_passkey(text) is 'guardado: solo cambia el PIN de quien lo escribe, con un permiso de un solo uso; vale el último que escribió';
comment on function app.fn_restablecer_pin(uuid) is 'guardado: solo borra el PIN, sea cual sea, para que la persona cree otro; no pone un valor encima de otro';
comment on function app.fn_desbloquear_con_pin(text, text) is 'guardado: solo abre la sesión de quien escribe su PIN; no cambia datos de otra persona';
comment on function app.fn_desbloquear_piso(uuid, text, text) is 'guardado: solo pone en la computadora del piso a quien escribe su PIN; no cambia datos de otra persona';
comment on function app.fn_desbloquear_pin(uuid) is 'guardado: solo quita la espera; hacerlo dos veces deja lo mismo';
comment on function app.fn_quitar_espera_colegiada(uuid) is 'guardado: solo quita la espera; hacerlo dos veces deja lo mismo';

-- Lo propio y lo que contesta Telegram.
comment on function app.fn_guardar_apariencia(text, integer, text) is 'guardado: solo cambia la apariencia de quien la elige; vale la última que eligió';
comment on function app.fn_actualizar_envio(uuid, text) is 'guardado: solo anota lo que Telegram contestó de ese envío; nadie lo escribe a mano';

-- Logo y foto: decisión del Project Manager, 26-dic-2026.
comment on function app.fn_registrar_logo(text, text) is 'guardado: decidido el 26-dic-2026, si dos titulares cambian el logo a la vez queda el último';
comment on function app.fn_quitar_logo(text) is 'guardado: decidido el 26-dic-2026, si dos titulares cambian el logo a la vez queda el último';
comment on function app.fn_quitar_foto(uuid) is 'guardado: decidido el 26-dic-2026, quita la foto que haya, aunque la persona acabe de cambiarla';
