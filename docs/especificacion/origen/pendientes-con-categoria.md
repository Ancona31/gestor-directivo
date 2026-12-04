# Pendientes con categoría, interconsulta con su servicio y solicitud de donación

Ángel lo dijo el 4 de diciembre de 2026, al probar los pendientes. Sus palabras llegaron por el
orquestador y van **entre comillas tal como llegaron**. Lo construido está en la rama
`u2-pendientes-con-categoria` (migraciones 0565 y 0566). Las etiquetas dicen de dónde sale cada
punto:

- **[Ángel]**: lo dijo él (cita literal).
- **[Aceptada]**: lo propuso el orquestador al encargarlo y no contradice a Ángel.
- **[Claude]**: lo decidió el escritor (valor de fábrica o cómo encaja con lo que ya existía).
- **[No se habló]**: queda abierto.

## Lo que dijo Ángel

1. [Ángel] Sobre el pendiente rápido «Valoración o interconsulta»: «debe agregarse a qué servicio
   se está solicitando, ya que actualmente solo dice valoración o interconsulta y el que realice
   dicho pendiente no sabrá qué hacer; al igual que dicho pendiente tiene que poder elegir qué
   formato va a imprimir, 4-30-8 o 4-30-200».
2. [Ángel] «La interconsulta debe preguntar así: dentro de la unidad → 4-30-200; fuera de la
   unidad → 4-30-8. Ese es el flujo».
3. [Ángel] «En el caso que el usuario quiera asignar un pendiente que no esté en la lista de acceso
   rápido, el pendiente se debe poder linkear a un formato imprimible; si el jefe desea poner
   “Solicitar PCR de tuberculosis”, para que salga con dicho nombre debe poder asignar la categoría
   del pendiente: laboratorio, interconsulta, estudio de imagen… porque actualmente los pendientes
   escritos nacen solo con texto y no pueden evolucionar a la segunda fase de recabar o revisar si
   ya se cumplieron».
4. [Ángel] «La hoja de donación para el familiar va con los datos del paciente y con la cantidad de
   paquetes globulares que se solicitan para donar». «Debe ser el mismo documento prácticamente,
   pero debe decir: “Se requieren 2 paquetes globulares, gestionar donación de sangre”, y eso se le
   entrega al familiar para que vaya a trabajo social, banco de sangre… Es un recordatorio de
   cuántos paquetes globulares se le están pidiendo; hay cirugías que piden 3 o 4, de un tipo de
   sangre en específico».
5. [Ángel] «Operado por ortopedia ya es de ortopedia: siempre es manejo conjunto hasta que el
   paciente deje el hospital».
6. [Ángel] «Si pasa a cargo de ortopedia y se queda con su cama del otro servicio, pasa a ser de
   ortopedia; ellos no la cuentan en su censo y nosotros sí la debemos contar; se necesita ese
   conteo para calcular la sobreocupación».

## A. «Valoración o interconsulta» con su servicio (puntos 1 y 2)

- [Aceptada] Al tocar el rápido «Valoración o interconsulta» se pregunta **«¿Dentro o fuera de la
  unidad?»** (dentro por omisión, como dice el flujo de Ángel) y **«¿A qué servicio?»**: la lista
  del catálogo de interconsultas del servicio (la misma de «Otro servicio»; si está vacía, la de
  fábrica), un toque cada uno, y «Otro» con texto.
- [Claude] Tocar el servicio ya agrega el pendiente: **dos toques** (el rápido y el servicio) para
  la de dentro de la unidad; tres para la de fuera (el segmento «Fuera · 4-30-8»).
- [Aceptada] El pendiente se llama con el servicio: **«Interconsulta a Medicina Interna»** (y
  «· fuera de la unidad» si es la 4-30-8). Así sale en la ficha, el pase, el modo pendientes, el
  censo y el censo impreso.
- [Aceptada] Primer tiempo: imprimir la 4-30-200 (dentro) o la 4-30-8 (fuera) con el servicio ya
  escrito («Para» en la 4-30-200; «Especialidad» en la 4-30-8). Solo esa hoja cumple el primer
  tiempo (la base lo decide por el ámbito, 0565). Segundo tiempo: «Revisar si ya contestó la
  interconsulta a Medicina Interna», como los demás pendientes de pedir.
- [Claude] Se puede pedir a varios servicios a la vez: el rápido no se esconde aunque ya haya una
  interconsulta abierta; la misma interconsulta al mismo servicio no se duplica.
- [Claude] **Sin caminos duplicados**:
  - la interconsulta fuera de la unidad es el mismo tipo «interconsulta» con la 4-30-8; el rápido
    «Envío o interconsulta a otra unidad» queda como **«Envío a otra unidad»** (el envío, también
    con la 4-30-8);
  - «Traslado a otra unidad» (tercer nivel) sigue con su embudo propio (fecha y folio);
  - las interconsultas que nacen de una VPO/VPA (el hilo de valoración) siguen igual: se leen por
    su fase y su 4-30-200 sale ya redactada.
- [Claude] Las interconsultas de antes (solo texto) siguen siendo de la 4-30-200.

## B. Pendiente escrito con su categoría (punto 3)

- [Aceptada] Al escribir un pendiente aparece **«¿Qué es?»** con cinco opciones de un toque:
  **Pendiente simple · Laboratorio · Estudio de imagen · Interconsulta o valoración · Envío a otra
  unidad**. No se llama «sin formato».
- [Claude] Va elegida **«Pendiente simple»**: escribir y «Agregar» cuesta lo mismo que antes; un
  toque más le da su categoría. No se adivina la categoría por el texto (ver abiertos). Si se elige
  «Interconsulta o valoración» y el texto ya nombra un servicio de la lista («… a Hematología»),
  queda elegido.
- [Aceptada] Con categoría de formato conserva el texto como nombre («Solicitar PCR de
  tuberculosis») y nace en dos tiempos: imprimir la solicitud de su categoría con el texto ya en el
  campo correcto, después recabar o revisar:
  - Laboratorio → solicitud de laboratorio (el texto en «Otros»); «Recabar resultado: …»;
  - Estudio de imagen → solicitud de rayos X (el texto en los datos clínicos); «Recabar
    estudio: …»;
  - Interconsulta o valoración → pregunta servicio y dentro/fuera como en A; el texto va en el
    motivo de la 4-30-200 o en el resumen de la 4-30-8; «Revisar si ya contestó: …»;
  - Envío a otra unidad → 4-30-8 con el texto en el resumen; «Esperar respuesta: …».
- [Aceptada] Pendiente simple: un solo paso. Al cerrarlo se **permite** (no se exige) una nota
  corta del resultado: se reutiliza el cierre de «Otro», ahora «¿Quedó hecho?», con sus frases de
  un toque y la foto opcional. Antes exigía nota o foto (0401, decisión 2); ver abiertos.
- [Aceptada] Vale en **todos** los caminos de texto libre: la ficha, «＋ Pendiente» del pase, el
  jefe (asignado o prioritario en el mismo paso), el médico de base («Solicitado por») y «Agregar
  pendiente prioritario». Convive con «¿Se difiere el alta?» (t5): se pregunta después de agregar,
  como con cualquier pendiente.
- [Claude] Ningún tipo nuevo: cada categoría usa el tipo que ya tenía su ciclo, su hoja y su clase
  en el modo pendientes (lab_especial, rx_control, interconsulta, otra_unidad; simple = otro). Lo
  escrito se marca en `datos.escrito`.
- [Aceptada] Los pendientes escritos que ya existían quedan como «pendiente simple» (nada se
  migra).

## C. Solicitud de donación (punto 4)

- [Aceptada] «Donadores» pregunta **«¿Cuántos paquetes globulares?»**: 1 · 2 · 3 · 4 de un toque
  (el toque agrega el pendiente) y «Otro» hasta 10.
- [Aceptada] El tipo de sangre solo se pregunta si el expediente no lo trae; es opcional y va
  antes de los paquetes. El del expediente manda.
- [Aceptada] Su hoja es la de hemoderivados titulada **«Solicitud de donación»**, con los datos
  del paciente y la línea **«Se requieren N paquetes globulares · gestionar donación de sangre»**
  (y «· tipo O+» si se sabe). [Claude] Sus tres tantos dicen «Para el familiar», «Para trabajo
  social» y «Para banco de sangre».
- [Aceptada] Ya no comparte la hoja de «Transfundir» (t5 la compartía): son documentos distintos.
  [Claude] Se quitaron los dos disparadores que la compartían (0566); lo ya compartido se queda
  como está y «Deshacer» la impresión de «Transfundir» sigue deshaciendo lo compartido entonces.
- [Claude] El pendiente se llama «Donadores de sangre · 3 paquetes globulares · O+»; en su segundo
  tiempo, «Confirmar donadores · 3 paquetes globulares». En el modo pendientes, «Imprimir solicitud
  de donación».

## D. Otro servicio (puntos 5 y 6; t6)

- [Ángel] Punto 5: la salida del operado «en evolución · a cargo de otro servicio» crea manejo
  conjunto **directo, sin preguntar** «¿Manejo conjunto o pasa a su cargo?». [Claude] Ya era así
  en t6; queda fijado con una prueba de la interfaz y una de la base (sin egreso).
- [Ángel] Punto 6: el paciente que llega «De otro servicio → pasa a cargo de Ortopedia → se queda
  en su cama» **cuenta** en la carga real y en la sobreocupación de Ortopedia (barra del censo y
  jefatura), no en sus camas propias. [Claude] Ya lo contaba: está en «en cama prestada» y la carga
  real cuenta a todos los pacientes a cargo menos los que salieron y liberaron su cama. Queda
  fijado con una prueba de la base (dos camas, tres en camas propias y uno en cama ajena: 200 %,
  sobreocupación 100 %, camas propias sin cambio).
- [Claude] Interconsulta o manejo conjunto en cama ajena: con la regla vigente
  (`app.ocupacion_cuenta_a_cargo_de_otro()` = sí) también cuenta en la carga real. Ver abiertos.
- [Aceptada] «Actualizar hoy» del manejo conjunto sigue como estaba.

## Lo que no se habló (queda abierto)

- [No se habló] ¿Adivinar la categoría por el texto («Solicitar PCR…» → Laboratorio) y dejarla
  elegida? Hoy no: va «Pendiente simple» y un toque la cambia.
- [No se habló] El pendiente simple ya no exige nota ni foto al cerrarse (antes, decisión 2 de
  0401). ¿Está bien, o solo los escritos nuevos?
- [No se habló] El paciente en interconsulta o manejo conjunto en cama de otro servicio (sigue a
  cargo del otro): ¿cuenta en la carga real de Ortopedia? Hoy sí (regla de 0243).
- [No se habló] ¿La solicitud de donación debe marcar producto y prioridad? Hoy sale «concentrado»
  y «ordinaria», como la de antes.
- [No se habló] ¿Más de 10 paquetes?
