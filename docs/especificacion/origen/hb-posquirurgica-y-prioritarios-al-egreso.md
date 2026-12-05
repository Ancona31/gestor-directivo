# Capturar cierra lo que se recaba, y prioritarios al egreso (5 dic 2026, noche)

Dos defectos que Ángel vio en staging el 5 de diciembre y lo que decidió esa noche. Construido en
la migración 0593 (`supabase/migrations/0593_hb_posquirurgica_y_prioritarios_al_egreso.sql`).
Reporte: `docs/estado/reportes/v1-hb-posquirurgica-y-prioritarios-al-egreso.md`.

## 1. «Recabar Hb posquirúrgica» no se quitaba al capturar

**Lo que vio**
- [Ángel] Residente en computadora, /pendientes, tarjeta «Lo mío, en curso · Recabar Hb
  posquirúrgica 1 de 1» de un paciente de urgencias en espera de cama (operado de urgencia).
  «Capturar resultados», capturó todos los valores, «Guardar»: dijo «Laboratorios guardados» y la
  tarjeta se quedó.

**Por qué** (diagnóstico)
- [Claude] La captura del piso no decía qué pendiente se recababa. La base deduce si la toma es
  posquirúrgica por una cirugía realizada de esa estancia; el operado de urgencia sin registro no
  tiene fila de cirugía, así que la toma quedó «prequirúrgica» y la Hb posquirúrgica solo se cierra
  con una toma posquirúrgica. La cama no tenía nada que ver.

**Lo que se construyó**
- [Aceptada] «Capturar resultados» manda el pendiente; la base lo busca en el servicio de la sesión
  (nunca del cliente) y cierra **ese** pendiente con lo suyo: la Hb cierra «Hb posquirúrgica» (y la
  toma queda posquirúrgica), la TSH cierra «Tomar TSH», cualquier valor cierra «Actualizar
  laboratorios»; los prequirúrgicos, con Hb, TP y plaquetas vigentes, como siempre.
- [Aceptada] El paciente que entró por vía posquirúrgica cuenta como posquirúrgico aunque no haya
  fila de cirugía. Si la hora de toma es anterior a la salida de quirófano registrada, la Hb se liga
  a esa cirugía de todos modos.
- [Aceptada] Si el pendiente sigue abierto, la pantalla lo dice en naranja y qué falta («Guardados,
  pero sigue pendiente · Laboratorios prequirúrgicos: falta TP y plaquetas»); nunca solo
  «Laboratorios guardados» en verde. Una captura suelta (desde la ficha) también avisa qué pendientes
  de laboratorio siguen abiertos.
- [Aceptada] Revisión de todos los tipos que se cierran en el segundo tiempo: laboratorios (Hb
  posquirúrgica, prequirúrgicos, actualizar, TSH), «Ya está» (radiografías, estudio de imagen,
  laboratorio especial, ECG, estudio de gabinete, interconsulta, envío a otra unidad, hoja
  quirúrgica, consentimiento, material, donadores), transfusión y pendiente simple: cada uno tiene su
  prueba de punta a punta en el modo pendientes (`e2e/cerrar-al-recabar.spec.ts`).
- [Claude] VPO/VPA «No apto»: el pendiente sigue abierto a propósito (Ángel, 3 dic: «el pendiente
  principal de la valoración no desaparece»). Antes la tarjeta se escondía y el aviso decía «Listo»
  en verde; ahora se queda y dice «Guardada; sigue pendiente: hay que revalorar».
- [Claude] Reparación de datos: las «Hb posquirúrgica» abiertas con una Hb capturada después de
  creadas quedan resueltas («Resultados capturados (corrección del 5 dic)»).

## 2. Un prioritario del jefe de un paciente que ya egresó

**Lo que vio**
- [Ángel] Un prioritario se quedaba para siempre en «Prioritarios del jefe» aunque el paciente ya
  había egresado, y «No se pudo» respondía «El paciente ya egresó del censo».

**Lo que decidió** (manda sobre «el egreso siempre se puede» del 4 dic, en
`dar-de-alta-al-corriente.md`)
- [Ángel] «No debería poderse sacar del censo si tiene un pendiente prioritario.»
- [Ángel] «Que bloquee alta y cambio de servicio, defunción no.»

**Lo que se construyó**
- [Aceptada] Con un prioritario del jefe activo, la base rechaza el egreso por alta, traslado, alta
  voluntaria y cambio de servicio («Pasa a su cargo»): «No puede salir del censo: el jefe marcó
  como prioritario «…». Hay que resolverlo, o que el jefe le quite la prioridad.» La pantalla lo
  dice antes de entrar al embudo, con «Ir a sus pendientes» y «Fue defunción».
- [Aceptada] La defunción no se bloquea: sus prioritarios se cierran solos como «Al egreso: ya no
  aplica (defunción)», se sueltan las tomas y se atiende el «no se pudo». El jefe lo ve en «Mis
  prioritarios · hoy» como «Ya no aplica: falleció» (el mecanismo de siempre).
- [Aceptada] Ningún egreso deja pendientes sin decidir: si queda alguno abierto (por ejemplo, uno
  que otra persona agregó mientras se egresaba), la base responde «Todavía tiene pendientes
  abiertos: …» y la pantalla los vuelve a mostrar para decidirlos.
- [Aceptada] La banda de prioritarios ya no muestra pacientes egresados.
- [Aceptada] Reparación de datos: los pendientes que quedaron abiertos de pacientes ya egresados se
  cancelan con la nota «Al egreso: sin decidir»; sus tomas se sueltan y sus «no se pudo» se atienden.
- [Claude] «Dar de alta» ya no aparece con un prioritario abierto: un prioritario es un pendiente
  vivo, y desde el 4 dic «Dar de alta» solo sale sin pendientes vivos (`app.alta_bloqueos`). No
  cambió nada ahí.

**Lo que decidió Claude sin preguntar** (para confirmar con Ángel)
- [Claude] **Retirar por error** (solo el jefe) se trata como la defunción: no se bloquea, cancela
  lo abierto con «Registro retirado por error» y limpia los prioritarios. «Devolver al censo» lo
  reabre y la prioridad vuelve con él. Igual al anular el ingreso en sus primeros minutos. Razón: es
  un registro que no debió existir; bloquearlo dejaría al jefe sin forma de corregir.
- [Claude] La prioridad no se «retira» (eso es del jefe): deja de estar activa porque su pendiente
  se cerró, para que el jefe la vea en «hoy» con lo que pasó.

## Preguntas abiertas para Ángel
1. **Alta voluntaria**: se bloqueó con un prioritario abierto, como el alta (lo dicho, literal).
   Pero el paciente se va aunque no queramos: ¿debe bloquearse, o tratarse como la defunción (se va
   y el prioritario se cierra solo, con aviso al jefe)?
2. **Traslado a otra unidad**: igual que la anterior; se bloqueó porque es una forma de alta.
3. Al elegir «Ya se resolvieron» o «Ya no aplican» en el egreso, se cierran **todos** los
   pendientes abiertos, también uno que alguien agregó un segundo antes y que la pantalla no
   mostró. ¿Se quiere que en ese caso también vuelva a preguntar?
4. **Retirar por error / anular**: ¿de acuerdo con que no se bloqueen?
