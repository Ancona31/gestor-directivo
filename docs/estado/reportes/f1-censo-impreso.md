# Reporte — f1-censo-impreso: botón «Imprimir» y censo impreso real

Rama `f1-censo-impreso` (sobre `foundation` en `3b05039`). Sin migraciones: no hizo falta tocar la base.

## Qué hay ahora

### Botón «Imprimir»

- **Escritorio** (barra de la tabla, entre «Densidad» e «Ingresar»): botón con ícono y la palabra «Imprimir». Atajo **⌘P / Ctrl+P** dentro del censo; no choca con los existentes (⌘F, ⌘A, ⌘C, ⌘1…9). Sustituye, solo en el censo, a imprimir la página web.
- **Teléfono** (menú del encabezado): el botón de ese menú pasó del ícono de persona a «···» (nombre accesible «Opciones del censo», no «Más…», que las pruebas usan para el menú de la ficha), con el título «Censo». Arriba está «Imprimir censo» y, tras un separador, el filtro por médico, igual que antes («Todos los médicos», «Dr. … · n»). El chip del médico elegido sigue bajo la búsqueda.
- **Mientras se genera:**
  - en escritorio, el botón cambia a la ruedita y dice «Generando…» (`aria-busy`), y la pestaña nueva muestra «Generando el censo…»;
  - en el teléfono, sale un aviso «Generando el censo…» y el disparador del menú muestra la ruedita;
  - mientras dura, un segundo toque no hace nada.
- **Si falla:** aparece un aviso rojo «No se pudo imprimir el censo», con el motivo que dio el servidor y el botón «Reintentar». Si la pestaña en blanco ya estaba abierta, se cierra.
- **Cómo se entrega el PDF:**

| Dónde | Qué pasa |
|---|---|
| Escritorio | La pestaña se abre en el mismo toque, antes de pedir el PDF, para que el bloqueador de ventanas no la detenga. Al llegar el PDF, esa pestaña muestra un documento propio con el PDF incrustado, «Imprimir» (también ⌘P) y «Descargar»; sin visor de PDF, solo «Descargar» y un texto que lo explica (ver «Nota: el impreso en el CI»). Si el navegador no dejó abrirla, un aviso ofrece «Abrir». |
| Teléfono con hoja de compartir archivos (Safari iOS, también instalada en la pantalla de inicio, y Chrome Android) | Se abre `navigator.share` con el archivo. Esa hoja trae «Imprimir», «Guardar en Archivos», AirDrop y las apps. Si el permiso del toque venció porque la generación tardó, un aviso ofrece «Abrir» para un segundo toque. |
| Teléfono sin esa hoja | Se descarga el archivo `censo-AAAA-MM-DD.pdf`. |

- **Por qué no se abre una pestaña con el PDF en el teléfono:** en la app instalada de iOS, `window.open` sobre un `blob:` no funciona, y una liga a la ruta abre una vista de Safari que no comparte la sesión de la app.
- **No lo comprobé en un iPhone ni en un Android físicos.** Ver «Lo no probado».

### PDF real (`GET /api/censo/impreso`)

- **Datos:** `src/lib/servidor/censo-impreso.ts` lee con el cliente de la sesión de quien pide. Usa el mismo `app.censo_del_dia()` que la pantalla, así que aplican la misma RLS y los mismos permisos.
  - La unidad se lee de `unidades` (la RLS solo deja ver la propia) y la guardia de `app.guardia_en`.
  - La ruta no acepta parámetros: servicio y unidad salen de la sesión. Probado con `?servicio=<id ajeno>`, que se ignora.
- **Acceso:**
  - sin sesión, 401 con texto;
  - dispositivo sin nombre elegido, 403;
  - si la base niega el permiso, 403.
- **Caché:** `Cache-Control: private, no-store`. No hay caché de ningún tipo ni se usa la clave de servicio.
- **Mapeo:** `src/lib/datos/censo/impreso.ts` (`datosDelImpreso`) traduce de forma pura de `CensoDelDia` a `DatosCenso`:
  - **todo el servicio**, sin importar los filtros de pantalla, ordenado por cama como lo lee una persona (1, 2, 10, 10-B). Los que no tienen cama van al final, por antigüedad;
  - la plantilla agrupa como manda la especificación (§15): Graves, En piso, A cargo en cama de otro servicio y En espera de cama, conservando ese orden;
  - **cama**: incluida la de otro servicio, con su cama real y el servicio bajo el nombre;
  - **nombre**, **NSS** (los 11 dígitos si existen) y **agregado**;
  - **edad y género**, **ingreso** y **días de estancia**;
  - **diagnóstico** como `CÓDIGO - Complemento` (`formatoDiagnostico`, con el lado), y comorbilidades legibles (HAS, DM2…);
  - **médico tratante** y **estado** (en negrita si es «listo para alta» o «programado con fecha»);
  - **GRAVE** con su motivo;
  - **fuera de la unidad**, con la misma marca de la pantalla (`textoFuera`): «Fuera · Estudio en HGZ 1 · desde 10:30». Esto llena el `PacienteCenso.fuera` que anotaba `f1-fuera-de-la-unidad.md`;
  - **cirugía**: «Operado 30/11: …» o «Qx 01/12: …»;
  - **«Programar cirugía (listo)»** o **«(condicionada: Más laboratorios · …)»**;
  - **envío a tercer nivel**, con fecha y folio;
  - **pendientes abiertos**, separados por «/», del más antiguo al más nuevo y, si nacieron juntos, en el orden del catálogo;
  - **laboratorios** (Hb, TP, plaquetas, glucosa, TSH), con la fecha de la toma y la alarma ▲▼;
  - **VPO y VPA**, con resultado, riesgo y fecha;
  - **alergias y anticoagulante** (⚠).
- **Encabezado** en la 1.ª hoja:
  - unidad, servicio y bitácora;
  - **fecha y hora de generación**;
  - **guardia de hoy** («A · Residente … (R4), … · falta: …»);
  - **totales**: pacientes, ocupación (ocupadas de camas, en %), en cama de otro servicio, en espera de cama, graves, ingresos, egresos, por egresar, estancia > 7 días y cirugías.
- **Pie** de cada hoja:
  - bitácora y «Generado el …»;
  - «DATOS DE PRUEBA», igual que el aviso de la pantalla;
  - leyenda de negritas;
  - la marca «**Argus V1 · by Dr. Ancona · TyO**» (`src/lib/marca.ts`, `marcaDePie()`; los metadatos Creator y Producer del PDF también dicen «Argus»);
  - «**Hoja X de Y**».
- **Cirugías realizadas el día previo:** van al final, como pide §12. Las columnas «Complicaciones» y «Material» no se imprimen, porque el modelo aún no las guarda; ver «Requiere decisión».
- **Página:** carta horizontal, densidad compacta y letra Inter de 5.3 pt (la de la plantilla de F0), con rejilla.
  - Ninguna fila se parte entre hojas, y el título de grupo viaja con su primera fila.
  - Los folios o claves sin espacios ya no se salen de su celda: la división silábica solo corta palabras de más de 16 caracteres, tras «-», «/», «.» o «_».
- **Tinta del botón: «ahorro», nueva.** Ningún fondo: el encabezado de columnas va en negritas entre reglas, sin banda oscura, y el membrete sin etiquetas rellenas.
  - El significado va en negritas, ▲▼ y ⚠, con su leyenda.
  - Todo es negro o gris: la prueba unitaria rasteriza la hoja con `pdftoppm` y exige 0 píxeles de color y menos del 6 % de píxeles oscuros.
  - «color» y «monocromo» siguen en la plantilla (los usa la demostración).
- **Espera sin cama (para la rama `f1-fuera-cama`):** `PacienteCenso.espera = { lugar: "URG", detalle, horas }` ya existe en el tipo.
  - La plantilla lo pinta en la celda de cama como «URG / texto libre / 5 h» y manda la fila al grupo «En espera de cama».
  - Hoy el mapeo lo deja en `null`, porque no hay dato en el modelo y no dependo de su código. Al integrar basta con llenarlo en `pacienteImpreso`.

### Bitácora

Ya existía el patrón: `app.registrar_lectura(objeto_tipo, objeto_id, accion)` (0012, H-50 «exportaciones y reimpresiones»). Ese patrón escribe en `auditoria.lecturas` quién (sesión y persona declarada, o el jefe), cuándo, el navegador y la IP.

- Cada impreso se registra **antes** de dibujar, como `('censo_impreso', <servicio de la sesión>, 'exportar')`. Si no se puede registrar, no se entrega el PDF.
- El jefe ya lo ve con `app.lecturas_del_servicio`.
- No inventé ninguna tabla.

## Tiempos (medidos en este contenedor, compartido con otros escritores)

Con la semilla local más 20 pacientes ficticios (**44**, 3 hojas), 5 pedidos seguidos, `Server-Timing` de la ruta:

| Carga del contenedor (load avg, 4 CPU) | Total del pedido | `app.censo_del_dia` | Bitácora | Dibujo del PDF |
|---|---|---|---|---|
| ≈ 6 | 3.0–3.3 s (el 1.º, en frío, 4.1 s) | 1.96–2.24 s | 6–9 ms | 0.99–1.10 s (1.6 s en frío) |
| ≈ 15–25 | 3.7–12.7 s | 2.4–7.7 s | 6–400 ms | 1.1–6.4 s |

- Solo el dibujo de 48 filas en Vitest, con load ≈ 20: 1.4–1.8 s en caliente y 4.3 s en frío.
- **El objetivo de < 2 s no se cumple aquí.** Unos dos tercios del tiempo son `app.censo_del_dia()`: con `psql`, como el residente, tarda 2.1–4.1 s con 44 pacientes y load ≈ 14. Es la misma lectura que ya paga la pantalla del censo en cada carga (`app.censo_fila` por paciente, unos 45 ms cada uno con esta carga).
- Lo propio del impreso son ~1 s de dibujo y menos de 10 ms de bitácora.
- No pude medir con la máquina en reposo: la carga nunca bajó de 5.
- La prueba unitaria del impreso pone un tope holgado (8 s para 45 pacientes, falsos y sin base), que solo sirve contra regresiones graves.

## Pruebas

- **Unitarias** (`src/lib/datos/censo/impreso.test.ts`, 11):
  - orden por cama;
  - fechas: el envío a tercer nivel llega como `timestamptz` y se imprime su día. Este defecto lo encontró la semilla: tumbaba el PDF;
  - mapeo de diagnóstico, comorbilidades, fuera, cirugía, cama ajena, «Programar cirugía» condicionada y guardia;
  - servidor con cliente falso:
    - lee sin parámetros de servicio;
    - registra `censo_impreso / exportar` con el servicio de la sesión;
    - 45 pacientes en varias hojas, cada una con «Hoja X de Y» y la marca, cada paciente una sola vez;
    - con 403, no registra ni dibuja;
    - si la bitácora falla, no hay PDF;
  - «sin fondos», por píxeles.
  - Leen el PDF con `pdftotext` y `pdftoppm`; agregué Poppler al trabajo `verificar` de `ci.yml`, donde corre `npm run pruebas`.
- **E2E** (`e2e/censo-impreso.spec.ts`, 5, con Supabase real):
  1. **Chromium, escritorio 1440:**
     - un clic abre una pestaña que trae el mismo PDF que respondió el servidor (ver «Nota: el impreso en el CI»);
     - respuesta 200, `application/pdf` y `no-store`;
     - el texto (`pdftotext`) trae los pacientes en orden de cama, unidad, servicio, `S52.5 - …`, «Hoja 1 de 1» y «Argus V1», y nada del servicio vecino;
     - +1 en `auditoria.lecturas` con la persona declarada;
     - Ctrl/⌘P imprime otra vez (+1);
     - con el servidor en 500, se ve el error y la pestaña vacía se cierra.
  2. **Chromium con visor y WebKit, escritorio 1440:** lo mismo (el 1 usa el Chromium sin visor del CI).
  3. **WebKit, iPhone 390:** «···» › «Imprimir censo» entrega el archivo. Este WebKit no tiene hoja de compartir, así que se descarga: el nombre es `censo-AAAA-MM-DD.pdf`, el texto trae los pacientes y aparece el aviso «Censo descargado».
  4. **Aislamiento:**
     - la sesión de otra unidad, aun con `?servicio=<ajeno>`, recibe su propio censo y ningún nombre ajeno;
     - la unidad ajena no suma ninguna lectura;
     - sin sesión, 401.
- **Capturas** (`e2e/capturas-censo-impreso.spec.ts`, solo con `CAPTURAS_IMPRESO=1` y la semilla): botón y menú, y PDF de ejemplo a PNG.

## Verificación (una sola corrida al final, sin ajustar pruebas)

Supabase propio `gd-impreso` (carpeta propia en el scratchpad, API 58421, base 58422, `SUPABASE_BD_PUERTO=58422`, `E2E_PUERTO=3488`), detenido por nombre al terminar.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | correcto |
| `npx vitest run --maxWorkers=3` | 67 archivos, 729/729 |
| `npm run build` | compila; `/api/censo/impreso` dinámica |
| `npm run verificar` | migraciones, frontera, secretos y aislamiento limpios |
| `BD_LOCAL=impreso npm run bd:todo` | no aplica: no toqué SQL |
| e2e completo (Chromium y WebKit dentro de los specs) | ver abajo |

`npx playwright test` completo, con el build final: **198 pasan, 63 se omiten y 0 fallan** (13.4 min, 2 trabajadores, sin reintentos). Los omitidos son las capturas y mediciones que solo corren con su variable.

- WebKit corre dentro de los specs que lo lanzan, incluidos los 2 de WebKit de `censo-impreso`.
- Una corrida anterior, con el build previo, mostró 3 fallas en `fuera-de-la-unidad.spec.ts`, causadas por este cambio: el menú nuevo se llamaba «Más opciones del censo» y las pruebas buscan el menú de la ficha con `/^Más/`. Lo renombré a «Opciones del censo», en lugar de cambiar sus pruebas. Esa corrida se detuvo, se recompiló y se corrió todo de nuevo.
- `capturas-censo-impreso` falló una vez con «el elemento no hidrató» (WebKit 390, carga ≈ 20 en 4 CPU) y pasó en las dos corridas siguientes, con carga de 6 a 15. No encontré otra causa que la carga de la máquina.

`formato:verificar` marca `src/lib/pdf/DocumentoPDF.tsx`. Ya estaba sin formato desde F0 (el CI lo trata como informativo) y no lo reformateé entero, para no mezclar ruido con el cambio.

## Capturas (`docs/capturas/f1-censo-impreso/`)

- `boton-1440-claro.png` y `boton-1440-oscuro.png`: barra con «Imprimir».
- `menu-390-claro.png` y `menu-390-oscuro.png`: menú «···» con «Imprimir censo», en WebKit. Este WebKit no pinta el desenfoque del vidrio.
- `censo-ejemplo.pdf` y `censo-ejemplo-1..3.png`: el impreso real de la semilla local más 20 pacientes extra (44), a 110 ppp.
  - Hoja 1: graves y 19 del piso (las filas con muchos pendientes ocupan 3–5 renglones).
  - Hoja 2: 20.
  - Hoja 3: el resto, cama de otro servicio, en espera y cirugías del día previo.

## Nota: el impreso en el CI (rama `f1-impreso-ci`)

El PR 22 se detuvo porque `chromium, escritorio` fallaba en el CI (dos veces) con la pestaña en `about:blank` en lugar del `blob:` del PDF. En local pasaba.

- **Causa, comprobada aquí.** El CI lanza el Chromium «headless shell» de `playwright install`, que no tiene visor de PDF: navegar la pestaña a un `blob:` PDF lo convierte en descarga y la pestaña se queda en `about:blank`. El contenedor usaba el Chromium completo (`/opt/pw-browsers/chromium`), que sí tiene visor. Con el código anterior:
  - `CI=1`: falla igual que en GitHub (`Received string: "about:blank"`);
  - sin `CI`, pero con el headless shell local (`/opt/pw-browsers/chromium_headless_shell`): falla igual;
  - sin `CI`, con el Chromium completo: pasa.
- **El defecto también era del producto.** Con el visor de PDF desactivado en Chrome («Descargar los PDF»), el PDF se bajaba en silencio y la pestaña se quedaba en «Generando el censo…».
- **Arreglo en el producto** (`imprimir.ts`, `mostrarEnPestana`):
  - la pestaña ya no navega al `blob:`; muestra un documento propio con el nombre del archivo, el PDF incrustado, «Imprimir» (y ⌘P/Ctrl+P, que imprimen el PDF y no la página) y «Descargar»;
  - si `navigator.pdfViewerEnabled` es falso, no incrusta nada: solo «Descargar» y el texto «Este navegador no muestra PDF dentro de la página»;
  - la URL del PDF se crea en la propia pestaña, así que sigue sirviendo aunque se cierre el censo;
  - si el navegador bloqueó la pestaña, «Abrir» del aviso abre el mismo documento con el mismo PDF.
  - No cambia nada más: un toque, «Generando…», error con «Reintentar», `no-store`, la bitácora antes de entregar y sin parámetros del cliente. Es una sola petición, así que se registra una sola vez por impresión.
- **Prueba** (`e2e/censo-impreso.spec.ts`):
  - escritorio en tres navegadores: Chromium sin visor (headless shell, como el CI), Chromium con visor (`channel: "chromium"`) y WebKit;
  - en cada uno, lee el PDF desde la pestaña nueva y exige que sea idéntico, byte por byte, al que respondió `/api/censo/impreso`, con el texto del servicio y nada del vecino;
  - comprueba el visor (falso en el headless shell, verdadero en el completo), el iframe o el aviso según el caso, el título, el `download` y que ⌘P entregue otra pestaña con el PDF (+1 en la bitácora, no +2).
  - Sin `skip`, `fixme` ni reintentos.
- **Herramientas.** `playwright.config.ts` usa en local el headless shell, igual que el CI; con `PW_CHROMIUM` se fuerza otro. `ci.yml` aclara que `playwright install chromium` trae los dos Chromium: no cambió el comando.
- **Resultados.**
  - Con `CI=1`, `censo-impreso.spec.ts` completo: 5/5, y 15/15 con `--repeat-each=3`, sin reintentos.
  - En local: 5/5 con el headless shell y 5/5 con `PW_CHROMIUM=/opt/pw-browsers/chromium`.
  - Suites del censo (`censo-pantallas`, `censo-pantallas-2`, `censo-contraido`, `censo-adjuntos`, `muestra-censo` y `fuera-de-la-unidad`): 41 pasan y 1 se omite (por su variable).
  - lint, tipos, vitest (731/731), build y verificar: limpios.
- **No probado:** el iframe con el visor de Chrome, Safari o Edge reales de escritorio, ni la impresión física desde «Imprimir».

## Nota: el impreso en el CI (2) (rama `f1-impreso-ci-2`)

Tras el arreglo anterior, el PR 22 siguió detenido: en GitHub, `chromium` y `chromium con visor de PDF` (no WebKit) fallaban, dos veces cada una, en `expect(pdf.equals(await r.body())).toBe(true)`. En el contenedor pasaba 15/15, también con `CI=1`.

- **Por qué `CI=1` en el contenedor no bastaba.** `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` apunta a Chromium 153 (revisión 1243, la misma versión que pide Playwright 1.63), pero no a la misma compilación: el headless shell del contenedor es otro binario detrás de un guion envoltorio, y el Chromium completo también va envuelto. Los de `playwright install`, los del CI, son otros.
- **Reproducción equivalente al CI.**
  - Navegadores: `PLAYWRIGHT_BROWSERS_PATH=<scratchpad>/pw npx playwright install chromium` baja los dos Chromium del CI.
  - App: igual que el job `e2e`, `npm run build` y luego Playwright arranca `next start`.
  - Pruebas: `CI=1` (reintentos 1 y 2 trabajadores, como en GitHub).
  - Con el código de foundation, falla exactamente como en GitHub: `chromium` y `chromium con visor de PDF` fallan en la línea 171 (con su reintento), y WebKit pasa.
- **Causa demostrada (hipótesis b).** El PDF de la pestaña está bien. Lo que viene vacío es `response.body()`: 0 bytes.
  - **Medido, por clic, en producción:**

    | Navegador | Peticiones a `/api/censo/impreso` | Registros `censo_impreso` en la bitácora | PDF en la pestaña | `response.body()` |
    |---|---|---|---|---|
    | Chromium (shell), del CI | 1 | 1 | ≈27 KB | 0 bytes |
    | Chromium completo, del CI | 1 | 1 | ≈27 KB | 0 bytes |
    | WebKit | 1 | 1 | ≈27 KB | ≈27 KB, idéntico |
    | Chromium del contenedor | 1 | 1 | ≈27 KB | ≈27 KB, idéntico |

  - **Aislado sin la app.** Un servidor mínimo que responde 27 000 bytes y una página que hace `fetch` y lee el cuerpo de tres formas:
    - con `Response.blob()`, `response.body()` devuelve 0 bytes en los dos Chromium de `playwright install`;
    - con `arrayBuffer()` o `text()`, devuelve los 27 000;
    - en WebKit y en los Chromium del contenedor, devuelve los 27 000 en los tres casos.
  - **Conclusión.** En esas compilaciones, un cuerpo que la página consume como `Blob` no queda en el búfer de DevTools del que Playwright lo lee. El censo lo lee con `r.blob()`.
  - **Descartadas:**
    - (a) No hay doble petición, precarga ni doble bitácora: una petición y un registro por impresión, también con ⌘P.
    - (c) El PDF no se regenera al armar la pestaña.
    - No hay compresión: la respuesta llega `chunked`, sin `content-encoding`.
- **No es defecto del producto.** No cambia nada en `src/`.
- **Arreglo de la prueba** (`e2e/censo-impreso.spec.ts`). Ya no depende de `response.body()`:
  - `ctx.route` reenvía la petición tal cual (`route.fetch()` y luego `fulfill({ response })`) y guarda los bytes que generó el servidor;
  - exige que el PDF leído desde la pestaña sea idéntico a esos bytes;
  - exige **exactamente una petición** (contada con `ctx.on("request")`, en todas las pestañas) y **exactamente un registro** en la bitácora por impresión. Con ⌘P: dos peticiones, dos PDF idénticos a lo servido y +2.
  - Siguen las comprobaciones de estado, `content-type` y `no-store` de la respuesta, del texto, del orden, de que no aparezca nada del vecino, del visor y del error 500.
  - Sin `skip`, `fixme` ni reintentos.
- **`playwright.config.ts`:** solo el comentario. Advierte que los navegadores del contenedor no son la compilación del CI y explica cómo correr con los del CI.
- **Resultados.** Supabase propio `gd-impci2`, en una carpeta propia del scratchpad (API 58621, base 58622), con `E2E_PUERTO=3621` y con build de producción.

  | Corrida | Resultado |
  |---|---|
  | Antes del arreglo, navegadores del CI, `CI=1` | 2 fallan (las dos de Chromium, con su reintento) y 3 pasan |
  | Después, navegadores del CI, `CI=1 --retries=0 --repeat-each=3` | 15/15 |
  | Después, navegadores del contenedor, sin `CI` | 5/5 |
  | Suites del censo con los navegadores del CI y `CI=1 --retries=0` (`censo-impreso`, `censo-pantallas`, `censo-pantallas-2`, `censo-contraido`, `censo-adjuntos`, `muestra-censo` y `fuera-de-la-unidad`) | 46 pasan y 1 se omite (por su variable) |
  | `npm run lint`, `npm run tipos`, `npm run build` y `npm run verificar` | limpios |
  | `npx vitest run --maxWorkers=2` | 738/738 |

- **Hora.** Corrió de madrugada en Mérida y ninguna de estas suites falló por usar «las 07:00 de hoy» como hora futura.

## Requiere decisión

1. **Tinta del botón.** La especificación dice «a color de fábrica, degrada a B/N», con banda oscura y fila verde. El pedido de este lote dice «sin fondos de color que gasten tinta». Usé la nueva tinta «ahorro» (sin fondos) para el botón. ¿Queda así, o el botón usa «color» y «ahorro» pasa a ser opción?
2. **Orden.** Dejé las secciones de §15: Graves arriba, En piso, Cama de otro servicio y En espera, cada una por cama. Si Ángel quiere el orden por cama puro, sin sacar a los graves, es un cambio de una línea.
3. **Tiempo.** El cuello de botella es `app.censo_del_dia()`, unos 2 s con 44 pacientes y la máquina con carga 6. Afecta igual a la pantalla del censo. Propongo un lote aparte para perfilar `app.censo_fila`. Con eso el impreso debería quedar cerca de 1.2 s.
4. **Complicaciones y material** de las cirugías del día previo: el modelo no los guarda. Las columnas se ocultan. ¿Se agregan al bloque de Quirófano?
5. **Directivo responsable y membrete editable (logos):** no hay dónde guardar el membrete por servicio. Sale el neutro de fábrica («Censo del servicio»), sin responsable ni logos, como pide la frontera legal. ¿Se configura en Jefatura › Servicio (lote aparte, requiere migración)?
6. **«DATOS DE PRUEBA»** va en cada hoja, igual que el aviso fijo de la pantalla. Se quita junto con ese aviso cuando haya datos reales.
7. **Variantes** (por médico tratante o solo los seleccionados): no las ofrecí, para no agregar fricción al caso común. El contrato ya admite filtrar en `datosDelImpreso` si se piden.
8. **⌘P en el censo** imprime el censo real, no la página. Me parece lo esperado; confirmar.

## Lo no probado

- iPhone y Android físicos: que la hoja de compartir aparezca en el primer toque (permiso de toque de unos 5 s), «Imprimir» desde esa hoja y la app instalada. Ni Safari ni Chrome de macOS/Windows reales: aquí solo hay Chromium y el WebKit de Linux.
- Impresora física en blanco y negro.
- La siembra de demostración de ~35 pacientes que prepara otro escritor; la medición usó la semilla actual más 20.

## Archivos

- Nuevos:
  - `src/app/api/censo/impreso/route.ts`
  - `src/lib/servidor/censo-impreso.ts`
  - `src/lib/datos/censo/impreso.ts` y su `.test.ts`
  - `src/app/(personal)/censo/imprimir.ts`
  - `src/lib/marca.ts`
  - `e2e/censo-impreso.spec.ts`
  - `e2e/capturas-censo-impreso.spec.ts`
- Cambiados:
  - `src/app/(personal)/censo/Censo.tsx`
  - `src/lib/pdf/plantillas/censo.tsx`, `censo-datos.ts`
  - `src/lib/pdf/membrete-censo.ts`, `DocumentoPDF.tsx` (rótulo «Hoja», marca, metadatos Argus) y `tipografia.ts` (cortes de palabras largas)
  - `.github/workflows/ci.yml` (Poppler para las unitarias)
