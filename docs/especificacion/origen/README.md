# Especificaciones de origen

Documentos tal como salieron del chat de planeación (27-nov-2026), con el origen de cada punto: [Ángel], [Aceptada], [Decidido 27-nov], [Claude], [No se habló].

- `quirurgico.md`: bloque quirúrgico.
- `administrativo.md`: bloque administrativo, reportes, tablero e indicadores.

No son todavía la fuente única del bloque. Antes de construir cada uno se estandariza con Ángel (como se hizo con el censo) y el resultado queda en `docs/especificacion/<bloque>.md`, que es lo que mandan a seguir los escritores.

## Puntos de estos documentos que ya quedaron resueltos el 28-nov-2026

Ver `docs/decisiones/2026-11-28-censo.md` y `docs/especificacion/censo.md`.

| Documento | Punto abierto | Resolución |
|---|---|---|
| Quirúrgico §3 y §20.3 | ¿Duración estimada por cirugía? | Sí: se pone al programar; de fábrica menor 60, mayor 150, alta 360 min |
| Quirúrgico §7 y §20.2 | "Turno autorizado" | Turno y cirujano se asignan al programar; "programado" = tiene fecha en el calendario |
| Quirúrgico §9 y §20.8 | Cómo se detecta la fractura de cadera | Por CIE-10 (S72.0, S72.1, S72.2); el reloj cuenta desde el ingreso a piso |
| Quirúrgico §15 y §20.9 | Hora de entrada y salida | Se capturan en el cierre: inicio precargado con la hora programada, editable; y término |
| Quirúrgico §8 | Aviso de suspensión en autoconsulta | Sin motivo: suspendida, pendiente de reprogramación, acuda con su médico tratante |
| Quirúrgico §11 | Hoja por cirugía | Plantilla construida, con QR y código de barras |
| Censo §15 (cierre) | Campos obligatorios y sangrado | Se operó, cirugía realizada, complicaciones y sangrado en ml son obligatorios; sugerir Hb si > 100 ml |
| Administrativo §6.2 | Qué responde la autoconsulta | Tercera persona; programado muestra fecha tentativa con leyenda de sujeta a cambios |
| Administrativo §6.4 y §12.8 | Tele: nombre o número | Solo número de fábrica (decisión del orquestador, pendiente de confirmar) |
| Administrativo §2 | Otros ausentismos | Existe la tabla mínima de ausentismos (vacaciones y otros tipos); el médico ausente sale del rol |
| Administrativo §11.3 | Conflictos por médico | Solo los ve el jefe |
