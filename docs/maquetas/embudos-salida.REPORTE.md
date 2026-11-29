# Hoy en el piso, entrega de guardia y salidas: reporte

Archivo: `embudos-salida.html` (199 KB, un solo archivo, sin recursos externos). Empieza con `<meta name="claude:viewport-fit-sides">`, `<title>Mi día y salidas</title>` y `<style>`. No lleva doctype, `html`, `head` ni `body`, ni fetch, `window.open` o diálogos del navegador. `localStorage` solo recuerda la vista y si "Más" está abierto, siempre dentro de try/catch. Todos los datos son ficticios (Paciente Prueba 01–22, Dr. Prueba Uno/Dos/Tres).

La estética no cambió: el `<style>`, los símbolos SVG, el motor `Spring`, la tarjeta modal, la ficha empujada y los botones con resorte se copian literalmente de `censo.html`. Los fuentes están en `src-salida/` (`node src-salida/build.js` regenera el archivo) y las pruebas son `t2.js` (teléfono) y `t3.js` (escritorio, y antes y después de la ficha).

Cambios de esta vuelta: se aplicaron `docs/decisiones/2026-11-29-embudos.md` y las dos decisiones del dueño que llegaron por el coordinador.
- La entrega de guardia se rehízo.
- El egreso ahora pregunta "¿Cómo se va?".
- "Mi día" pasó a ser **"Hoy en el piso"**.

## 1. Hoy en el piso (antes "Mi día")

Es la vista global del piso y de la guardia, para el residente o médico de guardia y también para el jefe. El conmutador ahora dice **Hoy en el piso / Censo**. "Entregar guardia" sigue arriba. La hora de la maqueta pasó a **13:40** para que las cirugías del día tengan estados reales.

Bloques, en este orden; cada uno tiene una sola cosa protagonista:

1. **Prioritarios.** Pacientes graves, con cifra grande (el único rojo de la pantalla). Al tocar se abre la lista.
2. **Cómo va la guardia (desde las 07:00).** Cada cifra se puede tocar para ver los pacientes:
   - Ingresos: "4 ingresos · 4 con pendientes · 1 sin cama".
   - Cirugías de hoy: "5 programadas · 2 realizadas · 1 suspendida · 2 por operar". La suspendida muestra su motivo en la lista.
3. **Pendientes del piso por tipo.** Laboratorios, Rayos X, ECG, VPO, VPA, envíos a tercer nivel, Hb posquirúrgica, curaciones, sin actualizar hoy y otros (transfundir, donadores, libres). Cada renglón lleva ícono, nombre y cifra grande.
   - Los renglones en cero van atenuados al final.
   - Al tocar uno se abre la lista con cama, nombre y qué falta.
   - En esa lista se resuelve con ✓ en un toque, con Deshacer. En "Sin actualizar" el botón es "Actualizar" y abre ese embudo.
   - Tocar el nombre abre la ficha.
4. **Preparar para mañana.**
   - Resumen: "3 se operan mañana · 2 sin ayuno indicado".
   - Cada paciente es una tarjeta con su cirugía y turno, un contador "1/3" y casillas para indicar ayuno, indicaciones prequirúrgicas, suspender el anticoagulante (solo si lo toma) y antibiótico profiláctico.
   - El anticoagulante se ve aquí como franja roja ("Toma apixabán · suspender antes de la cirugía"), porque es el momento de riesgo. La alergia aparece junto al antibiótico.
5. **Salidas.** Por egresar hoy, altas detenidas (con los días-cama perdidos) y prealtas. Cuando hay egresados, aparece además "Egresados hoy" con el botón Regresar.
6. **Ocupación en una línea.** "19/24 camas · 1 en espera · 2 en otro servicio"; las dos últimas cifras se pueden tocar.

Escritorio: un tablero de tres columnas. La ocupación va arriba; a la izquierda prioritarios, guardia y salidas; al centro los pendientes; a la derecha la preparación para mañana. La ficha abre como panel a la derecha (con ✕) y el tablero se reacomoda. En la vista Censo, la columna con la lista va a la izquierda y la ficha a la derecha, como antes.

## 2. Entrega de guardia (rehecha)

Es un embudo de orden fijo. Cada sección empieza con una portada breve: ícono, "Ingresos de la guardia · 4", para qué sirve la sección y las camas que incluye.

1. Ingresos de la guardia.
2. Posoperados (operados ayer).
3. Altas: amanecieron en alta.
4. Prealtas.
5. Egresos detenidos.

Muestra un paciente por pantalla, en una tarjeta limpia que se lee en voz alta y se genera con sus datos. Ejemplos:
- *"Masculino de 34 años. Ingresó por Urgencias a las 08:15 con fractura diafisaria de fémur derecho. Inmovilizado con férula muslopodálica. Requiere manejo quirúrgico. Tiene: Hb 13.5, TP 12.0 s, plaquetas 240 mil, glucosa 95; Rx de fémur. Le falta: ECG, tele de tórax."*
- *"Femenino de 47 años. Se operó ayer: osteosíntesis de clavícula con placa (Dr. Prueba Dos). Sin complicaciones; sangró 80 ml. Salida: alta. Pendiente: Rx de control."*

Funcionamiento:
- Alergia y anticoagulante van en una línea; el rojo solo aparece si el paciente está grave.
- Un solo botón grande: **Siguiente**.
- "‹" está siempre; el progreso se lee "Ingresos · 2 de 4".
- Al final, un resumen por secciones con conteos y **Cerrar entrega**, más un aviso con Deshacer.
- Las eventualidades de la guardia no entran; el resumen lo recuerda.

Para esto se agregaron datos ficticios: hora de ingreso durante la guardia, manejo inicial, tratamiento que requiere, estudios que ya tiene y un ingreso que no requiere protocolo (impregnación antibiótica). Un paciente operado ayer no se repite en "Altas" ni en "Prealtas".

## 3. Egreso: "¿Cómo se va?"

- Dos opciones grandes: **Por sus medios** (auto particular) y **En ambulancia**.
- Se sugiere ambulancia por CIE o diagnóstico: cadera y fémur (S72), pelvis (S32), columna (S12, S13, S22), hernia discal (M51), huesos largos (húmero, diáfisis de radio y cúbito, tibia).
- Si es ambulancia, pregunta "¿Ya está solicitada?":
  - **Sí**;
  - **No, hay que pedirla**: queda "falta solicitar ambulancia";
  - **No hay ambulancia**: en un toque pasa a **Alta demorada · sin ambulancia**, sin resumen y con Deshacer.
- El medio sale en el resumen y en "Egresados hoy". No se pregunta en una defunción.
- Para registrar una defunción desde un paciente ya listo para alta, la pantalla "¿Cómo se va?" tiene el enlace "No es alta: cambiar tipo de egreso".

## Toques y campos escritos (camino más corto, medido con Playwright)

El recorrido empieza en la vista donde se origina; "Fila" = tocar al paciente en Censo para abrir su ficha. Un campo escrito suma en el teléfono real un toque para enfocarlo.

| Recorrido | Camino | Toques | Escritos |
|---|---|---|---|
| Hoy · resolver un laboratorio | Laboratorios → ✓ | **2** | 0 |
| Hoy · "Sin actualizar" | Sin actualizar → Actualizar → Sigue igual | 3 | 0 |
| Hoy · marcar una tarea de mañana | casilla | **1** | 0 |
| Hoy · egresar desde "Por egresar" (con 1 pendiente) | Por egresar → Egresar → Por sus medios → pendientes resueltos → Egresar | 5 | 0 |
| Entrega de guardia (5 portadas, 12 pacientes) | Entregar → Siguiente × 17 → Cerrar entrega | 19 | 0 |
| Egreso por sus medios (ya listo para alta) | Fila → Egresar → Por sus medios → Egresar | 4 | 0 |
| Egreso en ambulancia ya solicitada (cadera) | Fila → Egresar → Ambulancia → Sí → Egresar | 5 | 0 |
| Egreso con ambulancia por pedir | … → Ambulancia → No, hay que pedirla → Egresar | 5 | 0 |
| No hay ambulancia → alta demorada | Fila → Egresar → Ambulancia → No hay | **4** | 0 |
| Egreso con 1 pendiente abierto | … → Por sus medios → Ya se resolvieron → Egresar | 5 | 0 |
| Egreso por defunción | Fila → Egresar → cambiar tipo → Defunción → Registrar | 5 | 0 |
| Traslado en ambulancia | Fila → Más → Egresar → Traslado → unidad → Ambulancia → Sí → pendientes → Egresar | 9 | 0 |
| Alta voluntaria (formato "Después") | Fila → Más → Egresar → Alta voluntaria → Por sus medios → Después → Egresar | 7 | 0 |
| Salida del operado · alta (sangrado ≤ 100 ml) | Fila → Marcar salida → Alta → Guardar | 4 | 0 |
| Salida · alta con Hb sugerida | … → Alta → Sí, Hb → Guardar | 5 | 0 |
| Salida · prealta | … → Prealta → hora sugerida → Hb → Guardar | 6 | 0 |
| Salida · en evolución (complicación) | … → Evolución → Complicación → cuál → Hb → Guardar | 7 | 0 |
| Salida · evolución → tercer nivel | … → día → hora → folio → Guardar | 8 | 1 |
| Salida · evolución → otro servicio | … → servicio → motivo → ubicación → Guardar | 8 | 0 |
| Alta demorada | Fila → "¿No puede irse aún?" → causa | 3 | 0 |
| Envío a tercer nivel | Fila → Más → Tercer nivel → día → hora → folio → Registrar | 7 | 1 |
| A cargo de otro servicio | Fila → Más → servicio → motivo → ubicación → Pasar | 7 | 0 |
| Actualizar hoy | Fila → Actualizar hoy → Sigue igual | 3 | 0 |
| Marcar grave · quitar grave · cambio de cama | Fila → Más → acción (→ opción) | 4 · 3 · 4 | 0 |
| Completar protocolo · faltan 2 | Fila → Completar → Hecho → Hecho → Guardar | 5 | 0 |
| Programar cirugía | Fila → Programar → cirugía → Enviar | 4 | 0 |

## Decisiones mías

1. **"Hoy en el piso" es la vista que abre por omisión**, porque ahora es la pantalla global que pidió el dueño. La vista elegida se recuerda en el navegador.
2. **"Preparar para mañana" va por paciente**, no agrupado por tarea: se lee como se recorre el piso, cama por cama, y deja el anticoagulante pegado a la casilla "suspender". Cada casilla se marca o desmarca en un toque, sin aviso.
3. **Pendientes por tipo**: Rayos X agrupa la tele de tórax y la Rx de control. Laboratorios agrupa pedir, "¿ya se tomaron?", actualizar laboratorios y TSH. Agregué Electrocardiogramas y "Otros pendientes" para que ningún pendiente quede sin contar.
4. **Cirugías de hoy y de mañana** son datos ficticios fijos, porque la programación quirúrgica no está en esta maqueta. Una cirugía realizada hoy deja al paciente "Operado hoy · mañana se marca su salida".
5. **En la entrega, "Posoperados"** son las cirugías del día previo (el apartado "Cirugías realizadas" de la especificación), con la salida que se les marcó. **"Altas"** son los pacientes en "listo para alta" que no se operaron ayer.
6. **Una portada por sección**, aunque la sección esté vacía ("Nada que entregar en esta sección"), para que el orden sea siempre el mismo.
7. Sigue vigente lo de la versión anterior:
   - los embudos de una sola pregunta se guardan al tocar la respuesta, con Deshacer;
   - el tipo y la hora del egreso van precargados;
   - la defunción tiene tono sobrio;
   - los egresos se pueden regresar hasta el corte.

## Requiere decisión del dueño

1. **Qué es "la guardia".** Supuse de 07:00 a 07:00 (el mismo corte de la bitácora). "Ingresos de la guardia" son los que llegaron desde las 07:00. ¿O se cuenta por turno (matutino, vespertino, nocturno)?
2. **Cirugías de hoy**: ¿"por operar" incluye la que está en quirófano, o se separa "en quirófano"?
3. **Preparar para mañana**:
   - ¿Quién marca las casillas (residente de guardia, médico tratante)?
   - ¿Queda registro de quién y cuándo?
   - ¿Se agregan otras tareas (reservar sangre, marcar sitio quirúrgico, consentimiento)?
   - ¿Hasta qué hora se considera "mañana"?
4. **Pendientes por tipo**: ¿ECG y "otros" se quedan como renglones propios? ¿Transfundir y donadores merecen su propio renglón?
5. **La entrega de guardia**:
   - ¿Debe registrar quién recibe?
   - ¿"Posoperados" incluye también los operados hoy cuando la entrega es vespertina?
   - ¿Los ingresos que ya se operaron se repiten en Posoperados?
6. **Medio de egreso**:
   - ¿La lista de diagnósticos que sugieren ambulancia es correcta? ¿Agregar edad (por ejemplo, mayores de 75) o yeso inguinopédico?
   - Con la ambulancia "por solicitar", ¿se permite registrar el egreso o debe quedar como alta demorada hasta que llegue?
7. **Mínimos de la defunción, del traslado y del alta voluntaria** (causa, certificado, unidad de destino, formato firmado). ¿Qué pasa con los pendientes de un egresado?
8. **"En evolución"**: la especificación dice que el motivo es opcional; en la salida del operado lo dejé obligatorio.
9. **Actualización diaria**: ¿basta un toque o se exige nota escrita? ¿Para todo paciente en evolución?
10. **Prealta**: ¿las 24 h cuentan desde que termina la cirugía (mi suposición) o desde que llega a piso?
11. **Quién puede quitar "grave"** y cuánto dura Deshacer fuera del egreso (el aviso dura 5 s).

## Verificación

- Playwright (Chromium, deviceScaleFactor 2) sobre un esqueleto HTML mínimo:
  - a **390×844**, todos los recorridos de la tabla en claro y en oscuro;
  - a **1440×900**, el tablero "Hoy en el piso", una lista, el tablero con la ficha abierta, Censo con ficha, salida del operado y egreso por defunción, en claro y en oscuro.
- **0 errores y 0 advertencias** de consola. Sin desbordamiento horizontal.
- Comprobaciones funcionales:
  - Deshacer restaura al operado;
  - "Ambulancia por pedir" deja el faltante en el egreso;
  - "No hay ambulancia" pasa a alta demorada sin egresar;
  - "‹" en la entrega regresa al paciente anterior;
  - el protocolo completo pasa a "Listo para programar";
  - el cambio de cama aplica.
- 112 capturas en `capturas-embudos-salida/`. Las principales:
  - `390-*-00..03-hoy-*`, `04..11` (listas y acciones desde Hoy);
  - `20..29` (egreso y ambulancia);
  - `60-entrega-*` y `69-entrega-resumen`;
  - `1440-*-00-hoy-en-el-piso`, `1440-*-02-hoy-con-ficha`;
  - `antes-ficha-censo-390` y `despues-ficha-390`.
