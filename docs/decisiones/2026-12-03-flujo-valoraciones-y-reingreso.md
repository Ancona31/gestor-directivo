# Flujo de valoraciones y reingreso: respuestas de Ángel — 3 de diciembre de 2026

Ángel dio el **visto bueno para construir** la propuesta `docs/propuestas/flujo-valoraciones-preoperatorias.md` (opción A, hilo vivo), con estas respuestas. Donde contradigan a la propuesta, mandan estas.

## Valoraciones

1. **«No apto» → el paciente pasa a «En evolución · no apto»** siempre, y vuelve solo a su estado cuando sale apto.
2. **La revaloración aparece sola** cuando ya está todo lo pedido: «Solicitar revaloración a …». En teoría ya está listo porque ya se tiene lo que se pidió. En lugar de la salida «Todavía no está en condiciones», el texto debe decir algo como **«Con todo lo pedido · a la espera de revaloración»**.
3. **«No es candidato a cirugía»**: la jefatura puede decidir «Se va sin operarse», «Pedir otra opinión» o **«Se opera aceptando el riesgo»**; en ese caso la cirugía entra **como urgencia**. Una cirugía de urgencia real no requiere valoración por medicina interna y puede entrar incluso sin laboratorios. Solo en ese caso.
4. **La valoración no caduca.** A los 30 días avisa y deja «Pedir revaloración» a un toque. Si el paciente se opera y hay que operarlo otra vez pronto, la misma valoración le sirve, salvo evento adverso.
5. **Material no disponible o sin tiempo quirúrgico:** el paciente sigue en «Listos para programar» con su leyenda.
6. **Estudios de gabinete:** el ecocardiograma se pide con 4-30-200 al servicio de electrodiagnóstico. Los demás estudios especiales, 4-30-200 de fábrica, pero **el usuario elige el formato** (4-30-200 o 4-30-8), porque en unidades que no tienen el estudio se pide con 4-30-8 a otra unidad. Si un estudio lleva formato especial, Ángel lo sube, se maqueta y se agrega después.
7. **Quién da la valoración preoperatoria** (riesgo cardiaco: Lee, Detsky, Goldman): solo medicina interna o cardiología. Cualquier otro servicio que interna pida deja recomendaciones y la valoración regresa a medicina interna. (Detalle en `docs/especificacion/origen/valoraciones-preoperatorias.md`.)
8. Recomendaciones: siempre texto libre.

## Reingreso

- **El número de afiliación es por familia** (pueden ser 5 a 8 personas con el mismo número); no es como la CURP. «Es otro paciente con este número» es un camino normal (otro familiar).
- **Avisar** cuando el número ya tiene pacientes con otro agregado, para reducir el error de teclear mal el agregado.
- **Cambio de régimen** (muy raro): preguntar «¿Es la misma persona?» y, si lo es, actualizar sus datos en lugar de crear otra.
- Capturar con la cámara (cartilla, CURP) es lo preferible.
- Un paciente que entra por nuestro servicio se ingresa, haya estado donde haya estado.

## Respuestas sobre las entregas 1 y 2 (3 dic, tarde)

- **Anexo de recomendaciones del censo impreso:** encendido de fábrica.
- **«Sin tiempo quirúrgico» no va pegado a un paciente.** No es algo del paciente sino del servicio: si no hay tiempo para uno, no lo hay para los demás. El paciente listo sigue siempre en «Listos para programar» y el jefe le asigna tiempo. Se quita de los motivos de «Algo lo detiene»; si algún día se registra, será a nivel del servicio.
- **Laboratorios por vencer:** avisar 3 días antes está bien.
- **«Se operan hoy» en la entrega:** van **todos** los programados para hoy (los de la agenda quirúrgica). Si alguno tiene recomendaciones, se muestran ahí mismo («se opera con recomendación de tener 2 paquetes globulares…»). Siempre visible.

## Jefe: lo atorado y agregar con asignación (3 dic, tarde)

- **Defecto:** en Resumen de piso, «Ver y asignar» de la tarjeta «Lo atorado» («4 solicitudes sin recabar hace más de 12 horas · 8 prioritarios sin tomar») no abre nada. Asignar desde la ficha sí funciona.
- Ángel espera **ver la lista de lo atorado** y asignar desde ahí.
- **Agregar pendiente en un solo flujo para el jefe:** elegir el pendiente y, en el mismo paso, asignarlo a alguien o marcarlo prioritario. No en flujos separados (hoy hay que agregarlo, volver a tocarlo, abrir «⋯» y entonces asignar).
