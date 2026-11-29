# Mi día y embudos de salida: reporte

Archivo: `embudos-salida.html` (172 KB, un solo archivo, sin recursos externos). Empieza con `<meta name="claude:viewport-fit-sides">`, `<title>Mi día y salidas</title>` y `<style>`. No lleva doctype, `html`, `head` ni `body`. `localStorage` solo recuerda la vista y si "Más" está abierto, siempre dentro de try/catch. Todos los datos son ficticios (Paciente Prueba 01–20, Dr. Prueba Uno/Dos/Tres).

La estética no cambió. El `<style>`, los símbolos SVG, el motor `Spring`, la tarjeta modal centrada (0.8 / 0.40 s, velo y desenfoque), la ficha empujada (1 / 0.40 s), los botones que se hunden (0.95; 0.55 / 0.36 s), el conmutador sobrio y los avisos con fundido se copiaron literalmente de `censo.html`. Lo nuevo se añadió encima (`src-salida/extra.css`). Los fuentes y el script de armado están en `src-salida/`, y `node src-salida/build.js` regenera el archivo.

## Qué hay

- **Mi día (teléfono primero).**
  - Muestra los 14 pacientes del Dr. Prueba Uno en tres bloques: **Ahora** (graves, operados sin salida, por egresar), **Hoy** (con algo que hacer) y **Al corriente** (sin botón: "Cirugía hoy · 3.er turno", "pasa sola a alta mañana 13:30").
  - Cada tarjeta lleva identidad, alergia o anticoagulante en línea junto al nombre, **una** línea secundaria y **un** botón grande con el siguiente paso: "Marcar salida del operado", "Egresar", "Completar protocolo · faltan 2", "Programar cirugía", "Actualizar hoy", "Resolver: Curación".
  - Arriba, lo urgente en una línea de fichas deslizables ("1 grave · 2 operados sin salida · 2 por egresar antes de 10:00 · 2 sin actualizar · 1 protocolo"). Tocar una lleva al paciente.
  - Un conmutador discreto "Mi día / Censo completo". El censo completo usa filas compactas: una línea secundaria y una sola etiqueta neutra.
  - "Egresados hoy" tiene el botón **Regresar**, que deshace el egreso hasta el corte.
- **Ficha simplificada.** Sigue este orden: identidad, alertas en línea, **siguiente paso** (botón sólido, el protagonista), **pendientes** (tocar para resolver, con Deshacer) y **Más** plegado. "Más" contiene:
  - cambiar estado a mano (queda en el registro);
  - marcar o quitar grave;
  - cambiar de cama;
  - alta demorada;
  - envío a tercer nivel;
  - a cargo de otro servicio;
  - egresar;
  - agregar pendiente;
  - laboratorios, valoraciones, datos y registro de cambios.

  Los ocho botones de estado ya no existen: el estado cambia al terminar un embudo.
- **Motor de embudos.** Aplica las mismas reglas en todos:
  - una pregunta por pantalla, opciones de 60 px, y avanza solo al tocar (110 ms para ver la selección);
  - "‹" siempre presente; en el primer paso, cancela;
  - la barra de progreso dice "Paso 2 de 4 · faltan 2";
  - lo opcional tiene "Después" y se vuelve pendiente;
  - lo precargable se precarga y se salta: tipo de egreso Alta si ya estaba listo, hora "Ahora", complejidad Mayor, hora de prealta 24 h después de terminar la cirugía;
  - las sugerencias llevan "Sugerido";
  - al final hay un resumen donde cada fila se puede cambiar, **un** botón de confirmar y un aviso con **Deshacer**.

  En escritorio funcionan las teclas 1–9 para elegir, Retroceso para volver y Escape para cerrar. Con movimiento reducido, los pasos se funden en lugar de deslizarse.
- **Escritorio (≥ 1024 px).** Mi día va a la izquierda como columna de vidrio y la ficha del paciente seleccionado a la derecha. Los embudos abren en tarjeta modal centrada de 520 px.
- **Contador** (solo en la maqueta, abajo a la izquierda; en escritorio abajo a la derecha). Muestra el nombre del recorrido, los toques y los campos escritos. Se congela con ✓ al confirmar y se puede reiniciar con ↺.

## Toques y campos escritos (camino más corto, medido con Playwright)

"Desde Mi día" incluye el toque que abre la ficha y el de "Más" cuando la acción vive allí. Un campo escrito en un teléfono real suma además un toque para enfocarlo.

| Embudo | Camino | Toques | Escritos |
|---|---|---|---|
| 1. Salida del operado: alta, sangrado ≤ 100 ml | Marcar salida → Alta → Guardar | **3** | 0 |
| 1. Salida: alta, sangrado > 100 ml (sugiere Hb) | … → Alta → Sí, Hb → Guardar | 4 | 0 |
| 1. Salida: prealta | … → Prealta → hora sugerida → Hb → Guardar | 5 | 0 |
| 1. Salida: en evolución por complicación | … → Evolución → Complicación → cuál → Hb → Guardar | 6 | 0 |
| 1. Salida: evolución, se agravó y se marca grave | … → Se agravó → Sí → motivo → Guardar | 6 | 0 |
| 1. Salida: evolución a cargo de otro servicio | … → servicio → motivo → ubicación → Guardar | 7 | 0 |
| 1. Salida: evolución con envío a tercer nivel | … → día → hora → folio → Guardar | 7 | 1 |
| 2. Egreso: alta, ya listo y sin pendientes | Egresar → Egresar · Alta | **2** | 0 |
| 2. Egreso: alta con 1 pendiente abierto | Egresar → "Ya se resolvieron" → Egresar | 3 | 0 |
| 2. Egreso: pendientes revisados uno por uno | … → Uno por uno → No aplica → Egresar | 4 | 0 |
| 2. Egreso: alta demorada que por fin sale | Egresar → Egresar | 2 | 0 |
| 2. Egreso: defunción (paciente listo para alta) | Egresar → Cambiar tipo → Defunción → Registrar | 4 | 0 |
| 2. Egreso: defunción desde la ficha (con 1 pendiente) | Ficha → Más → Egresar → Defunción → "Ya no aplican" → Registrar | 6 | 0 |
| 2. Egreso: traslado | Ficha → Más → Egresar → Traslado → unidad → pendientes → Egresar | 7 | 0 |
| 2. Egreso: alta voluntaria (formato "Después") | Ficha → Más → Egresar → Alta voluntaria → Después → Egresar | 6 | 0 |
| 3. Alta demorada | "¿No puede irse aún?" → Sin ambulancia | **2** | 0 |
| 4. Envío a tercer nivel (con folio) | Ficha → Más → Tercer nivel → día → hora → folio → Registrar | 7 (4 dentro del embudo) | 1 |
| 4. Envío a tercer nivel (folio "Después") | igual, con Después | 7 | 0 |
| 5. A cargo de otro servicio | Ficha → Más → Otro servicio → servicio → motivo → ubicación → Pasar | 7 (4 dentro del embudo) | 0 |
| 5. Actualizar hoy (otro servicio) | Actualizar hoy → Sigue igual | **2** | 0 |
| 5. Actualizar hoy, en evolución: "Ya puede irse" | Actualizar hoy → Ya puede irse (pasa a listo para alta) | 2 | 0 |
| 6. Entrega de guardia (13 pacientes: 2 graves, 9 con pendientes, 2 operados) | Entregar → Enterado × 13 → Cerrar entrega | 15 | 0 |
| 7. Marcar grave | Ficha → Más → Marcar grave → motivo | 4 (2 en el microembudo) | 0 |
| 7. Quitar grave | Ficha → Más → Quitar grave | 3 (1 en el microembudo) | 0 |
| 7. Cambio de cama | Ficha → Más → Cambiar de cama → cama | 4 (2 en el microembudo) | 0 |
| Extra: completar protocolo · faltan 2 | Completar → Hecho → Hecho → Guardar (pasa a "Listo para programar") | 4 | 0 |
| Extra: programar cirugía | Programar → cirugía sugerida → Enviar | 3 | 0 |
| Extra: cambiar estado a mano | Ficha → Más → Cambiar estado → estado → razón → Cambiar | 6 | 0 |

## Jerarquía visual (corrección del 29 nov, aplicada)

- **Un protagonista.** En la ficha es el botón sólido del siguiente paso, con los pendientes debajo. Todo lo demás queda en "Más".
- **Alergia y anticoagulante.** Ícono rojo y texto corto en la línea del nombre, sin bloque y sin animación. El bloque `.alc` ya no aparece en reposo.
- **El bloque grande** solo aparece dentro del embudo, en el paso de riesgo, con una sola sacudida al entrar:
  - en "Programar cirugía", alergia a penicilina: verificar la profilaxis;
  - en "Transfundir", la última Hb y el anticoagulante.

  Si hay Hb < 10 al programar, sale el aviso de la especificación.
- **Nada late.** Se anularon `.pulse`, el anillo `.ring` y el brillo `sheen` infinitos.
- **Rojo** solo para lo grave y los laboratorios fuera de corte. Los botones de acción son azul uniforme, y los estados, etiquetas y burbujas de pendientes van en gris. La defunción usa un botón gris y un aviso sin palomita verde.
- **Listas**: una línea secundaria y como máximo una etiqueta.
- **Captura antes y después**:
  - antes: `capturas-embudos-salida/antes-ficha-censo-390.png`, dos bloques rojos, chip de estado y diagnóstico antes que los pendientes;
  - después: `despues-ficha-390.png`.

## Decisiones mías

1. **Las reglas de qué sigue** (función `nextStep`) se aplican en este orden:
   1. operado ayer;
   2. egresar (alta, listo para alta o demorada);
   3. actualizar hoy (a cargo de otro servicio, o en evolución sin nota del día);
   4. protocolo incompleto;
   5. programar (semáforo verde);
   6. pendientes;
   7. al corriente.

   El orden de la lista sale de un peso: grave +1000, operado 900, egreso 800 más los días, actualizar 600–700, protocolo 500, programar 400, pendientes 300.
2. **Embudos de una sola pregunta** (alta demorada, actualizar hoy, marcar grave, cambio de cama) se guardan al tocar la respuesta. El aviso con Deshacer hace el papel del resumen. Así se cumple "en un toque" y "1–2 toques". Los de dos o más preguntas siempre llevan resumen.
3. **Egreso de un paciente ya "listo para alta"**: el tipo Alta y la hora "Ahora" van precargados y se saltan, así que el embudo abre directo en el resumen (2 toques). Cambiar a defunción, traslado o alta voluntaria es una fila del resumen.
4. **Mínimos de egreso por tipo**:
   - alta: hora;
   - defunción: hora de la defunción;
   - traslado: hora y unidad de destino;
   - alta voluntaria: hora y formato firmado (o Después).

   Antes de confirmar se revisan los pendientes abiertos: "Ya se resolvieron", "Ya no aplican" o "Uno por uno" (hecho, no aplica o consulta externa). Lo que se responde queda en el registro.
5. **Defunción con tono sobrio**: el título del embudo es "Egreso por defunción", el botón es gris, el aviso no lleva palomita y no hay ninguna animación de logro.
6. **Deshacer hasta el corte**: el aviso tiene Deshacer y además "Egresados hoy · Regresar", con la leyenda "hasta el corte de mañana 07:00; después solo el jefe".
7. **"Completar protocolo" y "Resolver pendientes"** son un embudo con un pendiente por pantalla: hecho, ya no aplica o Después; VPO y VPA se responden con apto, condicionada o no apto; "Ya se pidieron" encadena "¿ya se tomaron?". Si el protocolo queda completo, el paciente pasa solo a "Listo para programar".
8. **"Programar cirugía" del médico** = enviar la solicitud al jefe (cirugía y complejidad). La fecha y el turno los pone el jefe; mientras tanto la tarjeta dice "Esperando fecha del jefe".
9. **La entrega de guardia** cubre todo el servicio, no solo los pacientes de quien entrega, en este orden: graves, pendientes abiertos y sin actualizar, operados sin salida. Muestra un paciente por pantalla. En cada operado se puede marcar la salida ahí mismo o dejar "Enterado". La entrega cierra con un resumen y Deshacer.
10. **Cambio de estado a mano**: la razón (corrección de captura o cambio clínico) es opcional y se puede omitir. El registro de quién y cuándo es automático.
11. **El contador** cuenta clics en controles; teclear no cuenta como toque. Se reinicia al volver a Mi día, al abrir una ficha o al empezar un embudo desde la lista.

## Requiere decisión del dueño

1. **Qué pacientes son "míos".** Para el médico de base usé los que tiene como médico tratante. Para el residente la especificación no lo define (¿todo el piso?, ¿una asignación por guardia?). La maqueta no tiene selector de usuario.
2. **Mínimos de la defunción**: ¿se capturan causa, certificado o folio, o solo la hora? ¿Se avisa al jefe?
3. **Mínimos del traslado y del alta voluntaria**: ¿hay un catálogo de unidades de destino? ¿El formato de alta voluntaria firmado es obligatorio o puede quedar "después"? ¿Quién lo resuelve una vez egresado el paciente?
4. **Qué pasa con los pendientes abiertos al egresar**: ¿se cierran, pasan a consulta externa o le llegan a alguien?
5. **"En evolución"**: la especificación dice "motivo opcional", pero el encargo pide motivo obligatorio en la salida del operado. Lo dejé obligatorio en la salida y en el cambio manual.
6. **Actualización diaria**: ¿basta un toque ("sigue igual") o se exige una nota escrita? ¿También para cualquier paciente en evolución, no solo los que están a cargo de otro servicio? En la maqueta se pide para ambos.
7. **Alcance de la entrega de guardia**: la especificación (§13) incluye además ingresos, listos para egreso, egresados y cirugías suspendidas; aquí solo van graves, pendientes y operados. ¿Se agregan como pantallas o como resumen? ¿Debe recibirla alguien con nombre?
8. **Hora estimada de la prealta**: ¿24 h desde que termina la cirugía (mi suposición) o desde que llega a piso?
9. **Camas libres**: ¿de dónde sale la lista (camas censables configuradas) y se permite cambiar a una cama de otro servicio escribiendo su número?
10. **Quién puede quitar "grave"**: ¿cualquiera, o solo el médico de base?
11. **Tiempo de "Deshacer"**: el aviso dura 5 s; la regresión del egreso dura hasta el corte. ¿Vale lo mismo para la salida del operado y los demás embudos?

## Verificación

- Playwright (Chromium, deviceScaleFactor 2) sobre un esqueleto HTML mínimo:
  - a **390×844**, todos los embudos y variantes de la tabla, en claro y en oscuro;
  - a **1440×900**, salida del operado y egreso por defunción, en claro y en oscuro.
- **0 errores y 0 advertencias** de consola. Sin desbordamiento horizontal.
- Comprobaciones funcionales:
  - Deshacer restaura al operado;
  - "Ya puede irse" convierte al paciente en "Egresar";
  - el protocolo completo pasa a "Listo para programar";
  - el cambio de cama aplica;
  - la entrega con una salida marcada deja un solo operado pendiente.
- Capturas en `capturas-embudos-salida/` (106): `390-light-*` y `390-dark-*` de cada embudo, `1440-light-*` y `1440-dark-*`, más el antes y después de la ficha.
- Pendiente menor: en tarjetas angostas un anticoagulante de nombre largo se corta junto al nombre ("Enoxaparin…"); en la ficha se ve completo.
