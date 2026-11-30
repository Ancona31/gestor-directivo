# Cirugías sin hora de salida y cambio de guardia (30 nov)

Decidido con Ángel. **No se construye todavía:** se toma en cuenta al estandarizar y construir el bloque de Quirófano.

Problema: una cirugía con hora de entrada y sin hora de salida puede ser (a) una que sigue en quirófano de verdad (urgencia de madrugada o nocturna que entró tarde y cruza las 07:00) o (b) una que ya terminó y nadie cerró (omisión del residente). Si no se distinguen, el reporte de guardia y las estadísticas se ensucian.

Contexto que dio Ángel: las nocturnas son una o dos; la primera suele ir de 20:00–20:30 a 23:30 y la segunda empieza hacia las 00:00 y, por tarde que salga, sale hacia las 06:00. Una cirugía de ortopedia no dura 10 horas.

Reglas:

1. **La cirugía pertenece a la guardia en la que entró**, salga cuando salga. Se cuenta una sola vez.
2. **Tope de duración creíble: 6 horas** de fábrica, configurable por el jefe. Sin salida y dentro del tope: "En quirófano" (hora de entrada y tiempo transcurrido). Sin salida y pasado el tope: "Sin cierre registrado", se trata como omisión probable y genera el pendiente "Registrar término de cirugía".
3. **En la entrega de guardia cada cirugía sin salida exige una respuesta de un toque.** Dentro del tope se entrega como en curso ("Entró 04:00 · sin salida reportada", cirugía planeada, motivo de la urgencia) y se elige por qué sigue abierta (entró tarde, urgencia, complicación). Pasado el tope se pregunta "¿Ya terminó?": "Sí" pide la hora de salida; "Sigue en quirófano" obliga a escribir el motivo.
4. **El sistema nunca inventa una hora de salida.** Sin cierre automático. La salida capturada después queda marcada como tardía, con quién y cuándo. Las que sigan sin cierre aparecen en el tablero del jefe.
5. **Estadísticas:** conteo por guardia de entrada; duraciones solo con salida real; las de captura tardía se distinguen.

Hoy `app.hoy_en_el_piso()` ya cuenta las cirugías por guardia de entrada (0090), coherente con la regla 1.

## Radiografía de control

No es parte del protocolo prequirúrgico, pero es el resultado de la cirugía: va siempre a la vista en la ficha, como cierre del protocolo, con su foto. La foto de un pendiente se toma desde dos lugares (renglón del protocolo y "Estudios y labs"); se quita el de la tarjeta de valoraciones.
