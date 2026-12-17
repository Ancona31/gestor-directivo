# E4H · Sin solicitudes duplicadas y enlace apagado (17 dic 2026)

Rama `e4h-duplicados-enlace` desde `origin/develop`. Dos decisiones de Ángel (16-dic-2026) y dos
piezas para el autorregistro de Acceso. Migración `1007_colegiada_duplicados_y_enlace_apagado.sql`.

1. **Sin solicitudes duplicadas.** Índice único parcial `colegiada_solicitudes_agregar_pendiente`
   (`unidad_id`, `propuesta->>'cirugia_id'`) sobre las «agregar» pendientes. `fn_solicitar_cambio`
   no cambia: su `unique_violation` ya responde «Esa cirugía ya tiene una solicitud por resolver».
   Rechazada → se vuelve a pedir; aprobada → sale de la cola. Si en staging hubiera duplicadas
   pendientes, la migración deja la primera y rechaza las demás («otro», «Solicitud repetida») a
   nombre de quien cerró la colegiada. En la lista «¿A quién pides agregar?» la ya pedida sale
   deshabilitada con la píldora «Ya solicitado» (`leerAgregarPendientes`, lectura con la sesión).
2. **Enlace apagado.** El modelo ya lo distinguía (apagar no borra): «apagado» = el ciclo tuvo
   enlace y ninguno sigue vigente. `colegiada_enlace_json` suma `apagado`; `fn_enlace_publico` suma
   la acción `al_cerrar` (crea solo si nunca hubo enlace). `trasCerrarColegiada` la usa y no
   encarga envío si está apagado. «Colegiada cerrada» dice «El enlace está apagado» y ofrece
   «Encender enlace» (`crear`); encendido, «Copiar enlace» y «Compartir».
3. **Autorregistro (para Acceso; sin pantalla).**
   - `app.colegiada_ficha_de_registro(p_unidad uuid, p_personal uuid, p_servicio_hospital_id uuid,
     p_cargo text) returns uuid` (id de la ficha). Sin grant a nadie; excepción documentada a «la
     unidad no viene del cliente» (la llama una definer de Acceso). Reglas de 0991 con sus
     auxiliares. No toca correo, Telegram ni envío, ni lo que sabe Acceso (nombre, grupo, origen).
   - `app.colegiada_servicios_del_hospital(p_unidad uuid) returns table (id uuid, nombre text,
     abreviatura text)`, vivos de la unidad, por nombre. Solo `service_role`.

Especificación anotada en `docs/especificacion/quirofano-colegiada.md` (§5, §5.1, §6.7).
