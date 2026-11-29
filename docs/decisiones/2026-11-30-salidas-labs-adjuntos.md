# Maqueta de salidas aprobada; laboratorios personalizados y adjuntos — 30 nov 2026

## Maqueta de salidas (versión 2): aprobada por Ángel

"Hoy en el piso" con el conmutador al censo, la ficha con sus acciones (grave, cama, tercer nivel, otro servicio) y los embudos quedan aprobados. Se construyen los embudos reales de salida del operado, egreso, alta demorada, tercer nivel, otro servicio, actualizar hoy y entrega de guardia.

## Laboratorios personalizados

- Hb, TP, plaquetas, glucosa y TSH son los fijos: siempre presentes.
- Además, en la ficha se puede "Agregar laboratorio": nombre libre (p. ej. NT-proBNP), valor y unidad escritos a mano, con fecha. Quedan como respaldo; no entran al semáforo.

## Estudios y documentos por foto

- Cuando el sistema institucional falla y no se ven las radiografías, se puede tomar una foto y guardarla en el paciente: "Agregar estudio" (radiografía, TAC…) y "Agregar documento" (una valoración escrita a mano, etc.).
- Las fotos deben quedar legibles pero comprimidas, para no saturar el almacenamiento.
- Los documentos se guardan como PDF en lugar de JPG, para poder compartirlos como PDF.

## Notas del orquestador

- Las fotos van al almacenamiento privado que ya existe (módulo de archivos, 0018), no a la base de datos; se abren con enlace firmado de corta duración y cada apertura queda registrada.
- Frontera legal: la foto la toma una persona con su teléfono; no hay conexión con ningún sistema institucional.
- Compartir por Telegram un PDF con datos del paciente saca información clínica de la plataforma: se decide en el módulo de Telegram. Mientras tanto, "Compartir" usaría el menú del propio teléfono y quedaría registrado.

## Compartir adjuntos (decidido por Ángel)

- Las fotos y PDF viven en el bucket privado de la nube; se consultan de forma remota desde cualquier dispositivo con sesión.
- Teléfono: menú normal de compartir del teléfono. Computadora: descargar el PDF.
- Telegram por API (módulo del final): se podrá enviar a cualquier usuario de Telegram, no solo a la plantilla. No debe estorbarle al jefe. Antes de enviar aparece un aviso de privacidad: son datos sensibles de un paciente y quien comparte es responsable. Queda registrado quién envió qué y a quién.

## Dónde se ven (precisión de Ángel)

- En la ficha del paciente, una pestaña propia para laboratorios, estudios de imagen y documentos: agregar y ver.
- En la entrega de guardia, la tarjeta de cada paciente muestra sus estudios de imagen (miniaturas o "Ver imagen"); al tocar se abre la imagen sin salir de la entrega. Sobre todo en los ingresos: se entrega "fractura distal de radio" y hay que poder ver la radiografía ahí mismo.
