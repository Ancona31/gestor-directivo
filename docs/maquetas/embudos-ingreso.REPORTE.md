# Maqueta de embudos de ingreso: reporte

Archivo: `embudos-ingreso.html` (158 KB, un solo archivo). Empieza con `<meta name="claude:viewport-fit-sides">`, `<title>Embudos de ingreso</title>` y `<style>`. No lleva `<!doctype>`, `<html>`, `<head>` ni `<body>`.

Todo va inline. No hay URLs externas, `fetch`, `window.open` ni `alert`/`confirm`/`prompt`. `localStorage` solo guarda borradores y siempre dentro de try/catch. Los datos son ficticios ("Paciente Prueba NN", "Dr. Prueba Uno/Dos/Tres"). No se tocó el repositorio.

**Cómo se construye.** `embudos-src/build.js` copia literalmente de `censo.html` el `<style>` completo y los símbolos SVG. Encima agrega `extra.css`, seis íconos nuevos, `body.html` y `app.js`. El motor `Spring`, la tarjeta modal centrada, el arrastre para cerrar, los botones que se hunden con resorte y el aviso con Deshacer son copias del censo. Para regenerar: `node embudos-src/build.js`.

## Qué hay

- **Portada (solo demo):**
  - selector de los 5 embudos;
  - lista "En el censo" con Paciente Prueba 04 (recién ingresada) y 05 (lista para programar);
  - borradores pendientes con Retomar y Descartar;
  - botón **+** flotante. Abre una tarjeta centrada que pregunta "¿Por dónde llega?" con 4 opciones grandes.
- **Teléfono:** el embudo entra de lado a pantalla completa (resorte 1 / 0.40 s).
- **Escritorio (≥ 1024 px):** el embudo es una tarjeta centrada de 520 px que se materializa (0.8 / 0.40 s) sobre el fondo oscurecido al 22 % y desenfocado 7 px, como en la decisión 2C/3B.
- **Cromo fijo del embudo:**
  - "‹ Atrás" siempre. En el primer paso cierra y guarda el borrador.
  - ✕ cierra y guarda el borrador.
  - "Pregunta N de M" con "Faltan K" y barra de progreso con resorte.
  - Una línea de "ya resuelto": vía · hora · médico tratante y su origen (por rol, quien lo ingresa, reingreso o cambio manual).
- **Contador de la maqueta:** toques y campos escritos del recorrido actual. Va arriba al centro en el teléfono y en la esquina superior izquierda en escritorio. Arranca en el + o en la fila del selector y se congela al confirmar.
- **Pantallas de opción:** al tocar, la opción se marca y avanza sola a los 170 ms. Hay botón Continuar o Listo solo en pantallas de texto, en el teclado numérico y en las de opción múltiple.
- **Resumen editable:** cada renglón regresa a su paso. Al contestar, vuelve al resumen, pasando antes solo por los pasos que el cambio vuelva necesarios (p. ej. labs → capturar). Tiene UN botón de confirmar y después un aviso con **Deshacer**.

### Embudos

1. **Urgencias:**
   - foto de cartilla, que lee sola y obliga a revisar (el NSS sale marcado: "compara el 7.º dígito"), o captura a mano;
   - diagnóstico CIE-10 (7 frecuentes de ortopedia + búsqueda + texto libre) → lado → cama (o "en espera") → crónicas → alergias → anticoagulante → laboratorios (capturar, pedir o "ya se tomaron") → Hb, TP, plaquetas y glucosa (+ TSH si hay tiroides) en teclado numérico grande → estudios (Rx/TAC/RM + ECG/tele) → valoraciones VPO/VPA solo si tiene más de 45 años o alguna comorbilidad.
2. **Posquirúrgico:**
   - "¿De qué cirugía viene?" lista las cirugías terminadas hoy. Al elegir una ya vienen identidad, diagnóstico, antecedentes y sangrado, que se muestran como resueltos y no se preguntan.
   - Luego cama → Hb posquirúrgica (si la cirugía es mayor o sangró más de 100 ml) → laboratorio especial → salida (alta, prealta o evolución).
   - "Cirugía de urgencia sin programar" lleva el embudo completo más el sangrado.
3. **De otro servicio:** identificación → diagnóstico → servicio → cama escrita o «No sé la cama» → motivo por el que sigue a su cargo (crea "Actualización diaria") → antecedentes y protocolo.
4. **Consulta externa:**
   - médico tratante = quien lo ingresa (no avanza el rol);
   - "¿Para qué ingresa?" (cirugía programada o toma de estudios);
   - lo demás como en Urgencias.
5. **Completar protocolo:**
   - Desde Paciente Prueba 04, o desde cualquier recién ingresado creado en la sesión con su botón "Protocolo N".
   - Recorre solo lo que falta: labs faltantes (TP, plaquetas y TSH; Hb y glucosa ya estaban) → ECG → tele → VPO → VPA.
   - El resumen dice cómo queda, con su semáforo.

**Además:**
- NSS de 10 u 11 dígitos, con revisión del verificador en vivo.
- Agregado validado por segmentos (1–6 · M/F · año · OR/ES/PE) que deduce sexo y edad mientras se escribe.
- Reingreso detectado por NSS (prueba: 3301874459 conserva a Dr. Prueba Tres y no avanza el rol).
- El rol avanza solo cuando se confirma un ingreso asignado por rol.
- Tecla Escape cierra con borrador; Alt+← es Atrás; en el teclado numérico se aceptan dígitos y Enter.

### Jerarquía visual (corrección del 29-nov aplicada)

- Un protagonista por pantalla: la pregunta y sus opciones. Lo resuelto va en una línea de 13 px.
- Alergia y anticoagulante se ven en una línea compacta (ícono rojo + texto) en el resumen y en la lista. No hay bloques.
- **Laboratorio fuera de rango no crítico** (Hb < 10, TP > 15, plaquetas < 150 mil, sangrado > 100 ml):
  - el número se pone rojo y aparece una nota discreta junto al campo;
  - en umbrales "menor que" la nota espera 650 ms a que se deje de teclear, para no alarmar con "1" de "12.1".
- **Riesgo real** (glucosa > 200 "no operable", TSH > 10, Hb posquirúrgica < 8 "valorar transfusión"):
  - bloque rojo grande, una sola vez, con una sola sacudida al aparecer;
  - sigue solo a los 1.5 s; no bloquea.
- Sin `.pulse`, sin anillo infinito y sin brillo `sheen` (se anularon dentro del embudo).
- Resumen: lista limpia con máximo una etiqueta por renglón. Las etiquetas son "Pendiente" (neutra) u "Obligatorio" (roja, la única que exige acción). El estado resultante va como un punto de color con texto.
- Las casillas de opción múltiple no llevan ícono de color, solo la casilla y el texto.

## Correcciones del dueño (29-nov, `docs/decisiones/2026-11-29-embudos.md`)

1. **"¿Requiere protocolo prequirúrgico?"** con el subtítulo "Protocolo para programar cirugía". Va después de anticoagulante y antes de laboratorios, estudios y valoraciones.
   - Dos opciones grandes: "Sí, se va a operar" y "No" ("Ingresa para impregnación antibiótica, monitorización u otro manejo").
   - La sugerencia es una etiqueta neutra "Sugerido" junto a la opción: Urgencias = Sí; Consulta externa = No; De otro servicio = sin sugerencia; Posquirúrgico = nunca se pregunta (verificado en cada recorrido).
   - **No:**
     - se saltan labs, ECG/tele y valoraciones; queda solo "¿Qué estudios de imagen ya tiene?" de la lesión, sin pendiente;
     - no se crea ningún pendiente de protocolo (verificado);
     - el resumen dice "Sin protocolo prequirúrgico" y "Entrará como: En evolución". **Supuesto:** el estado neutro es "En evolución".
   - **Sin respuesta** (por "Ir al resumen"): vale la sugerencia. Sin sugerencia (De otro servicio) vale Sí, que es lo seguro porque crea pendientes. El resumen lo marca "Sugerido; no se confirmó". **Supuesto.**
2. **Posquirúrgico, "Laboratorios de control":**
   - La Hb posquirúrgica se sugiere si la cirugía es mayor **o** si el sangrado pasa de 100 ml.
   - Cirugía mayor = huesos largos o grandes: fémur, cadera, tibia, húmero o pelvis. Va como `mayor` en los datos de cirugías del día (q2 cadera y q4 fémur) y como `m` en el catálogo CIE para la cirugía no programada.
   - Paso opcional "¿Pidieron algún laboratorio especial?": Tiempos de coagulación, Enzimas hepáticas, Otro laboratorio o "Ninguno". Cada uno crea el pendiente "Laboratorio especial: …"; "Después" crea "¿Pidieron laboratorio especial?".
3. **"¿En qué servicio está internado?"** aparece solo en "De otro servicio" (verificado en todos los recorridos). Ortopedia no es opción.
4. **Cama de otro servicio:** ya no hay rejilla inventada. Es un campo de texto corto en mayúsculas (máximo 10) con Continuar, y la opción grande "No sé la cama" (se anota después). Esa cama sí usa teclado, por pedido del dueño.
5. **TSH con corte**, en un solo lugar del código (`TSH_CORTE = {min:0.4, max:4.5, crit:10}`, en mUI/L; la unidad ya está corregida):
   - entre 0.4 y 4.5: normal;
   - entre 4.5 y 10: nota discreta "TSH elevada" y amarillo;
   - mayor de 10: bloque rojo una sola vez, "TSH elevada · Probable hipotiroidismo sin control · Valorar antes de programar", y semáforo en rojo (no operable por ahora), sin bloquear el ingreso;
   - menor de 0.4: nota "TSH baja" y amarillo.

## Fricción medida (contador de la maqueta, Playwright)

Se cuenta desde el toque que abre el embudo. Los embudos por vía arrancan en el **+** e incluyen el toque de la vía; el protocolo arranca en su botón. Las cifras son iguales en claro y oscuro y en 390 y 1440.

| Embudo | Camino | Toques | Campos escritos |
|---|---|---|---|
| Urgencias | **Más corto:** +, vía, foto, "están correctos", diagnóstico frecuente, lado, *Ir al resumen*, Ingresar (el protocolo queda en "Sí" por la sugerencia) | **8** | **0** |
| Urgencias | Un toque por pantalla, con protocolo (cama en espera, "ninguna", "sin alergias", "no toma", **Sí, se va a operar**, pedir labs, ningún estudio) | 14 | 0 |
| Urgencias | **Sin protocolo** (impregnación o monitorización): un toque por pantalla con **No** | 13 | 0 |
| Urgencias | Completo a mano: nombre, NSS (reingreso), agregado, búsqueda de diagnóstico, 5 labs en teclado (TSH 6.2), estudios, VPO/VPA y un cambio desde el resumen | 50 | 4 |
| Posquirúrgico | **Más corto:** +, vía, cirugía de la lista, cama, "Pedir Hb", **laboratorio especial "Ninguno"**, salida, Ingresar | **8** | **0** |
| Posquirúrgico | Fémur con sangrado de 90 ml: la Hb se sugiere igual por cirugía mayor | 8 | 0 |
| Posquirúrgico | Con Hb posquirúrgica 7.6 capturada (aviso de transfusión) y "Tiempos de coagulación" | 12 | 0 |
| De otro servicio | Un toque por pantalla, con **cama escrita** (214-B) y protocolo Sí (sin sugerencia) | 17 | 1 |
| De otro servicio | Más corto con *Ir al resumen* después del lado | 8 | 0 |
| Consulta externa | Un toque por pantalla con protocolo **No (sugerido)**; gonartrosis buscada con teclado | 15 | 1 |
| Protocolo (P04) | **Más corto:** pedir labs, ECG aún no, tele aún no, VPO aún no, VPA aún no, Guardar | **7** | **0** |
| Protocolo (P04) | Capturando TP, plaquetas y TSH 12 (bloque rojo), con ECG, tele, VPO y VPA | 19 | 0 |

"Ir al resumen" aparece en cuanto los cuatro obligatorios están completos. Todo lo que se salta queda como pendiente visible en el resumen.

## Verificación (Playwright y Chromium sin interfaz, sin instalar nada)

- Script: `test-embudos/run.js`, que envuelve el archivo en un esqueleto HTML mínimo (`test-embudos/wrap.html`).
- **Recorridos a 390×844 en claro y oscuro (dsf 2):**
  - los 5 embudos de punta a punta, con 9 recorridos por tema;
  - borrador: cerrar, Retomar, continuar y confirmar;
  - Atrás;
  - Deshacer tras confirmar;
  - Descartar limpia el borrador.
- **Recorridos a 1440×900 en claro y oscuro:**
  - Urgencias completo;
  - Posquirúrgico completo;
  - inicio del protocolo.
- **Con `prefers-reduced-motion: reduce`:** el embudo avanza sin animación.
- **Por cada recorrido se registran los pasos visitados:**
  - "servicio" solo aparece en De otro servicio;
  - el protocolo nunca se pregunta en Posquirúrgico y siempre en las otras vías;
  - fémur con 90 ml sí pide Hb;
  - sin protocolo no hay pendientes de protocolo y el estado es En evolución;
  - consulta externa guarda "No".
- **Resultado:**
  - **0 errores de consola** y 0 `pageerror`;
  - ningún elemento del embudo se sale del borde;
  - ningún blanco táctil de opción, cama, tecla o botón inferior mide menos de 56 px;
  - editar desde el resumen regresa al resumen;
  - el reingreso conserva al médico anterior;
  - consulta externa conserva a Dr. Prueba Uno.
- **Capturas:** 126 en `capturas-embudos-ingreso/`, con nombre `<ancho>-<tema>-<NN>-<pantalla>.png`. Las clave:
  - `390-*-00-via`: tarjeta del +;
  - `03-urg-revisar`: OCR que obliga a revisar;
  - `13-urg-agregado`: segmentos y deducción;
  - `14-urg-dx-busqueda`;
  - `18-urg-hb-baja`: nota discreta;
  - `19-urg-glucosa-critica`: bloque único;
  - `23` a `25`: resumen;
  - `16b-urg-protocolo`;
  - `19b-urg-tsh-elevada`;
  - `26` y `27`: sin protocolo;
  - `30-posqx-cirugia`;
  - `32b-posqx-lab-especial`;
  - `41b-otro-cama-escrita`;
  - `42b-otro-protocolo`;
  - `50b-ce-protocolo-sugerido-no`;
  - `61b-proto-tsh-critica`;
  - `37-posqx-transfusion`;
  - `63-proto-resumen`;
  - `70-borrador-guardado`;
  - `1440-*-01-via`, `1440-*-32-posqx-hb` y `1440-*-34-posqx-resumen`: tarjeta en escritorio.

## Decisiones mías

1. Crónicas, alergias y estudios van en **una pantalla** con una opción grande de un toque ("No, ninguna", "Sin alergias conocidas", "Ninguno todavía") y casillas + "Listo" para el sí. Sustituye el "¿Sí/No?" seguido de otra pantalla y ahorra un toque en el caso común.
2. **Lado** (derecho, izquierdo, bilateral) es una pantalla aparte después del diagnóstico, solo si el CIE lo admite. Cuenta como parte del diagnóstico obligatorio.
3. **Laboratorios por teclado numérico propio** (teclas de 56 px): son toques, no teclado del sistema.
   - Plaquetas se captura en miles (182 = 182,000).
   - La glucosa del diabético se pide dentro de labs y no se duplica en crónicas.
4. **"Después" no aparece donde una opción ya significa "queda pendiente"**: cama ("En espera de cama"), labs ("No, pedirlos"), valoraciones ("Pedir VPO y VPA"), VPO/VPA, ECG/tele ("Aún no") y cada laboratorio ("No hay dato · pedir"). Así no hay dos botones que hacen lo mismo.
5. **"Ir al resumen"** está disponible en cuanto están los obligatorios. Lo saltado se vuelve pendiente.
6. **OCR simulado:** se lee solo al tomar la foto (un toque, como captura automática). La revisión exige un "Sí, están correctos" y marca el dígito dudoso. Los tres datos son editables en la misma pantalla.
7. **Semáforo:**
   - **rojo:** glucosa > 200, TSH > 10 o VPO/VPA "no apto";
   - **amarillo:** falta algo, otro valor fuera de rango o valoración condicionada;
   - **verde:** listo para programar.
8. **Posquirúrgico:**
   - entra con su salida (alta, prealta o evolución; por omisión "en evolución");
   - no pregunta protocolo prequirúrgico;
   - agrega solo el pendiente "Rx de control posquirúrgica";
   - la Hb posquirúrgica se pide si la cirugía es mayor o el sangrado pasa de 100 ml.
9. **De otro servicio:** el motivo es opcional en el embudo. Si se da, crea "Actualización diaria"; si no, crea "Anotar por qué está en otro servicio".
10. **Fecha y hora** vienen precargadas con la hora actual. Se cambian con toques (ahora o hace 1, 2, 4 u 8 h); no se teclean.
11. **Alergia "Otra"** no abre teclado: queda el pendiente "Especificar la alergia «otra»".
12. **Borradores:** uno por recorrido, en `localStorage` con try/catch. El contador se reanuda sumando lo previo.
13. **Validación del verificador del NSS (11.º dígito) con Luhn:** si no coincide, avisa en ámbar, no bloquea.

## Requiere decisión del dueño

1. **Estado sin protocolo.** ¿Es "En evolución" o hace falta un estado propio ("En manejo médico" o "Impregnación")? (Supuesto actual: En evolución.)
2. **Protocolo sin respuesta.** Si se salta la pregunta, ¿vale la sugerencia, y "Sí" cuando no hay sugerencia (De otro servicio)? ¿O la pregunta debe ser obligatoria?
3. **Cortes de TSH** (0.4 / 4.5 / 10 mUI/L, propuestos por el orquestador). Hay que confirmarlos y decidir dónde se configuran por servicio.
4. **Cirugía mayor.** ¿La lista (fémur, cadera, tibia, húmero, pelvis) es la correcta? ¿Columna y acetábulo entran? (Acetábulo y pelvis ya están marcados.)
5. **Laboratorio especial "Otro".** ¿Basta con el pendiente genérico o se escribe cuál?
6. **Saltar al resumen.** ¿Se permite ir al resumen con solo los 4 obligatorios (8 toques), o se pasa por cada pantalla con su "Después" (14 toques)?
7. **Verificador del NSS.** ¿El 11.º dígito se valida con Luhn? Si sí, ¿avisa o bloquea?
8. **Lateralidad.** ¿Es parte obligatoria del diagnóstico o va como detalle opcional?
9. **Texto libre del diagnóstico.** ¿Basta "CIE-10 **o** texto libre" más un "Detalle" opcional?
10. **Semáforo.** ¿Hb < 10, TP > 15 y plaquetas < 150 mil son amarillo o rojo? ¿La valoración "condicionada" cuenta como lista?
11. **Posquirúrgico.** ¿El médico tratante sale por rol o es el cirujano? ¿"Rx de control" es automática? ¿Existirá la lista de cirugías del día desde Quirófano para precargar? La maqueta la supone.
12. **Motivo de Urgencias.** ¿Se registra la causa (lesión quirúrgica, complicación o antibiótico IV)? Parte de esto lo cubre ahora la pregunta de protocolo.
13. **De otro servicio.** ¿Todo paciente de otro servicio queda con actualización diaria, o solo cuando hay un motivo clínico?
14. **Antiagregantes** (aspirina, clopidogrel). ¿Cuentan como "anticoagulante" en el ícono rojo?
15. **Clase de riesgo** (ASA/Goldman) de VPO/VPA y **tipo de sangre.** ¿Se piden en el embudo?
16. **Cámara real.** ¿Captura automática al enfocar (1 toque) o con botón de disparo (2 toques)? El lector será OCR local, según la decisión del 29-nov.

## Límites

- `backdrop-filter`, `color-mix()` y `inert` dependen de Chromium o navegadores recientes.
- No hay háptica real: se usa `navigator.vibrate` donde existe.
- La hora precargada es la del equipo, así que las capturas muestran la hora de la prueba.
