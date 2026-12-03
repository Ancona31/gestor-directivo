# Impresión del censo y «Espera cama» — 3 de diciembre de 2026

Dictado por Ángel al imprimir el censo en papel desde staging.

## Impresión
1. **Hoja corrida:** la causa fue el tamaño de papel A4 en el diálogo del navegador sobre papel carta (confirmado por él: con Carta sale completa). Quiere **márgenes lo más cortos posible**; no ensanchar para tolerar A4. Tamaño de papel como opción del modal/configuración y aviso antes de imprimir (rama `j1-censo-impreso-centrado`).
2. El sello «DATOS DE PRUEBA» no debe encimarse al nombre de la unidad; la celda «Guardia de hoy» no corta a media palabra.
3. **«Mi vista» no se imprimía en el orden de la pantalla:** la plantilla siempre reagrupa (Graves / En piso / …). Propuesta de Ángel, aceptada: **un control más en el modal de impresión**, separado de «Columnas»: **Filas: «Como en pantalla» | «Por grupos»**. En Mi vista abre en «Como en pantalla» (una sola lista en el orden exacto de la pantalla, numerada de corrido; graves con su marca); en la Oficial abre en «Por grupos»; se recuerda la última elección por persona. Investigación: informe del 3-dic (causa en `src/lib/pdf/plantillas/censo.tsx`, bloque de grupos; el orden sí viaja y el servidor lo aplica).

## «Espera cama» (antes «Sin cama»)
Palabras de Ángel: «no puede haber un paciente sin cama oficialmente en el hospital»; es «un estado intermedio entre no tiene y sí tiene». Ocurre en **urgencias** (no hay cama en piso) y en **recuperación** (operado de urgencia que nunca tuvo cama, u operado desde consulta externa sin ingreso previo); eventualmente se le asigna cama. Es muy raro que un paciente que ya tenía cama se quede sin ella.

4. Se llama **«Espera cama»** y siempre dice dónde: «Espera cama · Urgencias» / «Espera cama · Recuperación».
5. Lugar con opciones de un toque: **Urgencias** (detalle opcional: camilla, pasillo, choque), **Recuperación**, **Otro** (texto).
6. La app empuja a resolverlo: **«Asignar cama»** a la vista en cada paciente en espera; aparece en «Requiere atención» con su contador (también recuperación).
7. **Al ordenar por cama van hasta abajo** (pantalla e impreso). En la vista por grupos tienen su grupo «Esperando cama», separado de piso. No cuentan como cama de piso ocupada; sí en la carga real.
8. Reloj: en urgencias desde la llegada a urgencias (como hoy); en recuperación desde que entró a recuperación. **El indicador institucional de espera en urgencias cuenta solo a los de urgencias**; recuperación se cuenta aparte.
9. Ingreso «Posquirúrgico» (operado desde consulta externa): en el paso de cama, «Espera cama en recuperación».
10. No cambia cómo se guarda la espera ni su historial.

## Estados automáticos (3 de diciembre)
11. **Se quita «Cambiar estado a mano» para todos.** Todos los estados cambian solos: Recién ingresado (< 12 h), Completar protocolo (≥ 12 h y protocolo incompleto), Listo para programar (protocolo completo sin fecha), Programado (con fecha), En evolución (operado o manejo conservador), Prealta (como hoy), Listo para alta (alguien contestó «Ya puede irse» en Actualizar hoy), **Alta demorada (listo para alta por más de 24 h sin egresar)**.
12. **Candado de alta:** marcar «Ya puede irse» a un paciente con protocolo pendiente y sin operar exige elegir por qué se va sin operarse (manejo conservador, alta voluntaria, traslado); cierra el protocolo como «ya no aplica». Candado en la base.
13. **Alta voluntaria** también como entrada directa en «Más» de la ficha.
14. El motivo de la alta demorada se sigue anotando aparte (no es lo que cambia el estado), para conservar los días-cama perdidos.
