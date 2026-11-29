# Jerarquía visual y ruido — 29 nov 2026

Origen: Ángel revisó la maqueta del censo. Estética 10/10, experiencia de uso 6/10. Se sintió perdido al abrirla: demasiadas tarjetas, rojo parpadeando y elementos llamativos a la vez. Ejemplo que dio: la alergia sale demasiado grande y le quita espacio a lo más importante, como los pendientes. La estética iOS/macOS no cambia; cambia cuánto pesa cada cosa.

Esto ajusta la elección 8B ("alertas llamativas") de `2026-11-28-diseno.md`: el bloque llamativo deja de ser el estado por omisión.

## Reglas (propuestas por el orquestador; pendientes de confirmar por Ángel en maqueta)

1. Un protagonista por pantalla. En la ficha del paciente: el siguiente paso y los pendientes. Todo lo demás pesa menos o va plegado.
2. Alertas permanentes (alergia, anticoagulante): compactas, en una sola línea junto al nombre (ícono rojo + texto corto), siempre visibles, sin bloque, sin animación.
3. El bloque grande se reserva para el momento de riesgo: aparece dentro del embudo en el paso donde importa (programar cirugía, indicar, transfundir), no en reposo.
4. Nada parpadea ni late de forma continua. Un elemento nuevo puede animarse una sola vez al aparecer.
5. Presupuesto de rojo: rojo solo para lo que exige acción hoy (grave, laboratorio crítico, plazo vencido). Estados, etiquetas y contadores en tonos neutros o apagados.
6. Listas: una línea de datos secundarios y como máximo una etiqueta por paciente; el resto se ve al abrir.
7. Orden de la ficha: identidad + alertas en línea → siguiente paso → pendientes → lo demás plegado en "Más".
