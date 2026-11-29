# f1-lector-paddle: evaluación de PaddleOCR en el navegador y "Configurando el lector"

Rama `f1-lector-paddle` (sale de `foundation`). Dos encargos:

1. Evaluar PaddleOCR (PP-OCR) como siguiente escalón gratuito del lector de cartilla, corriendo en el navegador. La foto no sale del teléfono y no hay claves ni servicios externos.
2. Mostrar "Configurando el lector" con porcentaje real la primera vez que el teléfono baja el lector, para Tesseract y para PaddleOCR.

**Tesseract sigue siendo el motor por omisión.** PaddleOCR queda como un proveedor más, seleccionable por configuración. Al final está la recomendación.

## Qué se hizo

### PaddleOCR en el navegador

- **Modelos**: PP-OCRv5 móvil, detección (`PaddlePaddle/PP-OCRv5_mobile_det_onnx`) y reconocimiento latino (`PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx`). Los publica el equipo de PaddlePaddle en Hugging Face ya en formato ONNX, con **licencia Apache-2.0**, que permite uso comercial y redistribución con aviso de licencia.
  - El reconocimiento latino trae Ñ, acentos y Ü.
  - Diccionario de 836 caracteres más blanco y espacio, que dan las 838 clases de salida.
- **Runtime**: `onnxruntime-web` 1.31.1 (licencia MIT) en WebAssembly SIMD de un hilo, dentro de un Web Worker (`src/lib/cartilla/ocr/paddle/trabajador.ts`) para no congelar la página.
  - Un solo hilo porque el sitio no está aislado entre orígenes (sin COOP/COEP no hay SharedArrayBuffer).
  - El worker recibe los bytes ya descargados (runtime y modelos) y no hace ninguna petición.
- **Pre y posproceso en TypeScript puro**, probado con Vitest (`paddle/posproceso.ts`):
  - Detección DB: lado mayor 960, umbral 0.3, caja con promedio 0.6 y expansión 1.5.
  - Reconocimiento CTC voraz con **lista blanca por campo**: los caracteres no permitidos se enmascaran al decodificar.
  - Posición de cada carácter por su paso CTC, que da palabras con su caja.
  - Reposición del espacio entre palabras cuando el modelo lo pierde, por el salto entre caracteres.
- **Mismo canal que Tesseract.** `src/lib/cartilla/ocr/canal.ts` separa el motor (primera pasada de la hoja y relectura de cada renglón) de todo lo demás. Los dos motores comparten:
  - el preprocesado y el enderezado;
  - el anclaje por rótulos;
  - las zonas;
  - las listas blancas;
  - el Luhn;
  - las comprobaciones con la CURP;
  - la confianza por campo.
  - Cambiar de motor es un archivo (`motor-tesseract.ts` o `paddle/motor-paddle.ts`).
- **Selección**: `NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR=tesseract|paddle`. Por omisión es Tesseract. La muestra `/muestra/lector-cartilla` permite elegir "Lector local: Tesseract" o "Lector local: PaddleOCR (evaluación)".
- **WebGPU: no se implementó.** Su runtime (`ort-wasm-simd-threaded.jsep.wasm`) pesa 6.6 MB con gzip, contra 3.7 MB del de WebAssembly, y Chromium sin interfaz de este contenedor no tiene GPU para medirlo. Queda anotado.

### Archivos servidos desde el sitio (nunca desde un CDN)

- `scripts/copiar-ocr.mjs` (corre en predev y prebuild) deja todo en `public/ocr/`, que está en `.gitignore`.
- **Con Tesseract (por omisión) no hace ninguna petición externa**: solo copia de `node_modules` el worker, el núcleo y el modelo `spa` a `/ocr/7.0.0/`. El build de Vercel y el CI quedan como estaban.
- **Solo si se pide PaddleOCR** agrega:
  - el runtime de onnxruntime-web (`.wasm` y su pegamento `.mjs`, de `node_modules`) en `/ocr/ort/1.31.1/`;
  - los dos ONNX (`/ocr/paddle/ppocrv5-…/det.onnx` y `rec-latin.onnx`), que se bajan **al compilar** de la página oficial de PaddlePaddle en Hugging Face, **a una revisión fija y comprobando su SHA-256**, con caché en `node_modules/.cache/ocr-paddle/`.
  - Se pide con `NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR=paddle` (motor de la app) o `OCR_PADDLE_EN_BUILD=1` (solo para evaluarlo en la muestra o medirlo).
  - **Si se pide y la descarga falla, el build falla** con un mensaje claro (comprobado con la red cortada): no se publica un lector roto.
- **Hugging Face es solo de compilación.** Su dirección vive únicamente en `scripts/copiar-ocr.mjs`. No está en ninguna lista blanca de la app en ejecución: `scripts/verificar-frontera.mjs` revisa `src/` y `worker/`, no `scripts/`, y sigue en verde.
- `next.config.ts` hace que onnxruntime-web se empaquete sin su runtime: así el build ya no copia un `.wasm` de 15 MB a `.next/static` en cada despliegue. El worker recibe el `.wasm` descargado y carga su pegamento `.mjs` (24 KB) de `/ocr/ort/`.
- **Avisos de terceros**: `AVISOS-DE-TERCEROS.md`, en la raíz del repositorio, trae la tabla de componentes con titular y licencia (tesseract.js y tesseract.js-core, Apache-2.0; datos `spa` de tessdata_best, Apache-2.0; onnxruntime-web, MIT; modelos PP-OCRv5, Apache-2.0), el texto completo de la licencia MIT y el de Apache-2.0. El script lo publica también como `/ocr/AVISOS-DE-TERCEROS.txt`.
- El script también escribe `public/ocr/manifiesto.json` con el tamaño de cada archivo. Sirve para el progreso real y para limpiar versiones viejas de la caché.
- Las rutas que se pasan a los motores son absolutas en el propio origen. El e2e de la lectura real comprueba que no hay peticiones fuera del sitio.
- **Service worker**: guarda en caché, primero la caché y luego la red, **solo** los estáticos de `/ocr/` (`.js`, `.wasm`, `.onnx`, `.gz`). Nunca el manifiesto, fotos ni resultados. La página borra de esa caché lo que ya no está en el manifiesto.
- Carga diferida: el código del motor se importa solo al tocar "Tomar foto" (`precargarLectorLocal`).

### "Configurando el lector" (los dos motores)

- `src/lib/cartilla/ocr/preparacion.ts` descarga con `fetch` y streams **contando bytes reales**, contra los tamaños del manifiesto. Guarda en la caché del lector y entrega los bytes al motor. Después la barra avanza estimada mientras el motor arranca (compilar WebAssembly, cargar los modelos):
  - **nunca retrocede**;
  - **no se queda quieta más de ~2 s**: si el avance real no se mueve 1.5 s, sube un poco cada 0.4 s;
  - **se detiene en 95 %**;
  - **solo marca 100 % cuando el motor está listo**.
  - Es la función pura `avanzarPorcentaje`, con pruebas.
- **Sin pantalla falsa:** solo aparece si de verdad se baja algo de la red, es decir, si los archivos no estaban en la caché. Las veces siguientes no aparece (lo comprueba el e2e) y se ve directo "Leyendo…".
- **Interfaz**:
  - Una línea: "Solo la primera vez · unos segundos".
  - La barra nueva `BarraProgreso` en `src/componentes/ui/`: pista fina, sin animaciones continuas. Con `prefers-reduced-motion` la regla global apaga la transición.
  - "Escribir a mano" siempre visible.
  - Si falla, "No se pudo descargar el lector" con **Reintentar**, que vuelve a bajar y lee la misma foto, y **Escribir a mano**.
- **En la pieza** `LectorCartilla` y **en el embudo de ingreso real** (vía `useLecturaDeCartilla`): la capa oscura `CapaProceso` ahora acepta `progreso` y `acciones`.
  - El e2e del embudo está escrito (`e2e/lector-configurando.spec.ts`), pero se omite sin Supabase local, como el resto de esas pruebas. **No lo vi correr.**

### Cambios en el dominio por la medición

Con los casos duros aparecieron errores marcados como "segura" (dos con Tesseract y varios nombres con PaddleOCR). Se corrigieron con reglas que aplican a los dos motores:

1. **"Segura" exige una comprobación a favor.**
   - NSS: el Luhn, como ya era.
   - Agregado: el año tiene que coincidir con la CURP o con la casilla AÑO.
   - Nombre: las iniciales tienen que coincidir con la CURP.
   - Sin comprobación posible, el campo queda dudoso con el motivo "No se pudo comprobar con la CURP…".
2. **El nombre necesita dos lecturas iguales**: la de la hoja y la de la zona. Si no coinciden, queda dudoso. Si la de la zona salió con huecos y la de la hoja completa, se prellena con la de la hoja y sigue dudoso.
3. **Signos sueltos** en el nombre ("-" o "." de pliegues y rayas) se quitan y el nombre queda dudoso.
4. **Verificador de la CURP leído como letra parecida** ("S" por 8): vale el dígito que calcula el algoritmo **solo si esa letra puede ser ese dígito**. Solo afecta a la CURP, que solo sirve para comprobar.
5. **Zonas**:
   - Un rótulo pegado a su valor ("EDAD:021", como lo entrega PaddleOCR) se separa.
   - Los valores a la derecha toman solo palabras del mismo renglón que el rótulo y no empiezan antes de que termine el rótulo.
   - Más aire a los lados, porque la última letra se cortaba.
   - Con PaddleOCR, la caja reportada quita el aire de la detección.

Costo de estas reglas: Tesseract marca "segura" menos nombres que en la primera entrega (10 de 18 en las cartillas básicas, antes 15). Lo vale: **ningún error sale como seguro**.

## Medición

- 48 cartillas **sintéticas y ficticias**: 3 personas inventadas, cada una con 6 variantes básicas y 10 duras.
- Las duras: sello grande sobre el nombre, sello sobre el NSS, firma cruzada, inclinada 12° con perspectiva, sombra de mano, papel arrugado, baja luz con ruido, desenfoque de movimiento, reflejo y resolución baja.
- Se generan con `scripts/generar-cartillas-prueba.mjs`. Las básicas salen idénticas a las anteriores.
- Medido con `scripts/medir-lector-cartilla.mjs` sobre `next start` (build de producción), en Chromium sin interfaz, en un contenedor de 4 vCPU.

### Aciertos por campo: "correcto y segura" / "para revisar" (dudosa o no leída) / **error marcado segura**

| | Tesseract, básicas (18) | Tesseract, duras (30) | PaddleOCR, básicas (18) | PaddleOCR, duras (30) |
|---|---|---|---|---|
| Nombre | 10 / 8 / **0** | 6 / 24 / **0** | 8 / 10 / **0** | 3 / 27 / **0** |
| NSS | 17 / 1 / **0** | 10 / 20 / **0** | 18 / 0 / **0** | 15 / 15 / **0** |
| Agregado | 13 / 5 / **0** | 3 / 27 / **0** | 18 / 0 / **0** | 13 / 17 / **0** |
| Total seguro y correcto | **40 / 54** | **19 / 90** | **44 / 54** | **31 / 90** |

- **Valor correcto prellenado** (aunque se marque para revisar, el usuario solo confirma):
  - Tesseract en duras: nombre 9, NSS 12, agregado 12 de 30.
  - PaddleOCR en duras: nombre 19, NSS 21, agregado 27 de 30.
- Por variante (campos seguros y correctos de 9; Tesseract / PaddleOCR):

| Variante | Tesseract | PaddleOCR |
|---|---|---|
| Limpia | 9 | 7 |
| Girada | 9 | 6 |
| Contraluz | 9 | 9 |
| Sombra | 6 | 9 |
| Borrosa | 2 | 7 |
| Sello | 5 | 6 |
| Sello grande sobre el nombre | 0 | 3 |
| Sello sobre el NSS | 0 | 0 |
| Firma | 3 | 3 |
| Perspectiva | 2 | 4 |
| Sombra de mano | 8 | 7 |
| Arrugado | 0 | 3 |
| Baja luz con ruido | 0 (8 sin leer) | 2 |
| Movimiento | 0 | 0 (los dos no leen nada) |
| Reflejo | 5 | 3 |
| Resolución baja | 1 | 6 |

### Tiempo, memoria y descarga

| | Tesseract | PaddleOCR |
|---|---|---|
| Tiempo por lectura, CPU sin freno (mediana; mín.–máx.) | **1.5 s** (0.8–3.5) | **4.0 s** (2.0–4.8) |
| Tiempo por lectura, CPU ×4 (mediana; mín.–máx.) | **2.3 s** (0.9–4.4) | **5.6 s** (2.9–6.9) |
| Primera lectura, con la descarga desde localhost | 2.4 s | 5.4 s |
| Memoria pico (RSS del navegador por encima de la base) | **~265 MB** | **~475 MB** |
| Descarga la primera vez (gzip, como sirve `next start`) | **3.4 MB** | **15.9 MB** |
| Descarga estimada con brotli (Vercel) | ~3.3 MB | ~13.5 MB |

- Desglose de la primera descarga:
  - **Tesseract**: worker 34 KB, núcleo 1.46 MB y modelo `spa` 2.10 MB.
  - **PaddleOCR**: runtime `.wasm` 3.84 MB con gzip (2.34 MB con brotli), detección 4.83 MB y reconocimiento 8.04 MB. Los ONNX casi no se comprimen.
  - Más unos 25 KB del código de cada motor.
- Con una red real la diferencia pesa más. A 10 Mb/s (un 4G regular), Tesseract tarda unos 3 s y PaddleOCR unos 13 s. A 1.5 Mb/s, unos 18 s contra más de 80 s.
- Ojo: el freno de CPU de Chromium (CDP) probablemente no alcanza del todo a los Web Workers donde corren los motores, así que en un teléfono modesto los tiempos serán mayores. La proporción entre motores (PaddleOCR unas 2.4 veces más lento) sí es representativa.

### Segundo intento (calculado con los mismos datos, no implementado)

Se probó la regla "Tesseract primero; si queda algún campo dudoso, PaddleOCR; de cada campo se queda el resultado que salga seguro":

- Seguros y correctos: **49 / 54** en las básicas (NSS 18, agregado 18, nombre 13) y **36 / 90** en las duras.
- **Cero errores marcados seguros.**
- **El segundo intento hizo falta en 36 de 48 cartillas**, sobre todo por el nombre. Tiempo con CPU ×4: mediana de 7.0 s y máximo de 11.1 s.
- En la práctica, el teléfono bajaría los 16 MB de PaddleOCR casi siempre.

## Teléfonos modestos y iPhone/Safari

- **Memoria**: PaddleOCR usa casi el doble (~475 MB contra ~265 MB del navegador entero en escritorio).
  - En teléfonos de 2–3 GB de RAM y en **iOS Safari**, que cierra pestañas por memoria de forma agresiva, hay riesgo real de que la pestaña se recargue a media lectura.
  - Hay reportes de fallas de onnxruntime-web en iOS desde la 1.18 (ya no publica variantes sin SIMD ni sin hilos; el arreglo comunitario fue bajar el tope de memoria de WebAssembly) y de memoria de WebAssembly que crece en Safari 26.2 en iOS.
  - **No se probó en un iPhone real.** Tesseract.js tiene un historial largo en Safari móvil y pesa la mitad en memoria.
- **SIMD**: el runtime de onnxruntime-web 1.31 exige WebAssembly SIMD (Safari 16.4 en adelante, Chrome 91 en adelante). Tesseract tiene variante sin SIMD.
- **Datos**: 16 MB la primera vez es mucho para datos móviles prepagados. 3.4 MB es razonable.

## Recomendación

**Quedarse con Tesseract como motor por omisión. No cambiar a PaddleOCR. Tampoco activar todavía el segundo intento automático.**

1. Con estas imágenes los dos son **igual de seguros**: cero errores marcados seguros, gracias a las comprobaciones cruzadas del dominio, que son las que de verdad protegen.
2. PaddleOCR **acierta más en fotos difíciles**: prellena el valor correcto bastante más veces, sobre todo con desenfoque, resolución baja, sombra, ruido y arrugas, y en NSS y agregado. Pero cuesta **4.6 veces la descarga, 1.8 veces la memoria y 2.4 veces el tiempo**, y es riesgoso en iPhone.
3. El segundo intento automático da el mejor resultado (49/54 seguros y correctos en las básicas), pero se dispararía en 3 de cada 4 cartillas. Saldría el mismo costo que cambiar de motor.
4. Siguiente paso sugerido, antes de decidir:
   - Un **piloto con fotos reales** de cartillas tomadas con los teléfonos del servicio, sin guardarlas: basta con anotar aciertos y "para revisar".
   - Si con fotos reales Tesseract deja demasiados campos para revisar, entonces ofrecer PaddleOCR como **botón opcional "Intentar lectura mejorada"**, con aviso de descarga (~14 MB) y solo con Wi-Fi.
   - Y antes, intentar **cuantizar a int8** el modelo de reconocimiento, que podría bajar de 8 MB a 2–3 MB. No se hizo aquí.

## Honestidad sobre los límites

- **Todas las imágenes son sintéticas**: tipografía monoespaciada limpia, sellos y daños simulados con CSS y canvas. Los umbrales y la geometría se ajustaron con ellas.
- La tipografía real de la cartilla, el papel gastado y las fotos reales de celular pueden cambiar los resultados en cualquier dirección.
- El desenfoque de movimiento simulado (horizontal, fuerte) no lo lee ninguno de los dos motores. La interfaz lo dice y ofrece escribir a mano.
- Los tiempos y la memoria son de escritorio (contenedor de 4 vCPU, Chromium sin interfaz).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores |
| `npm run tipos` | Sin errores |
| `npm run pruebas` | 37 archivos y 421 pruebas en verde (después de integrar `foundation`). Las nuevas: posproceso de PaddleOCR, preparación y progreso, reglas de "segura", zonas |
| `npm run build` | En verde |
| `BASE_REF=foundation npm run verificar` | Migraciones, frontera y secretos en verde |
| `npm run e2e -- --trace off` | 23 pasan y 43 se omiten (sin Supabase local). Tras integrar `foundation` se repitieron las del lector: 7 pasan y 1 se omite |

Las 7 pruebas del lector pasan:

- Las 4 del proveedor falso.
- La lectura real con Tesseract sin peticiones fuera del sitio.
- **Red lenta**: el porcentaje avanza en varios pasos sin retroceder y luego se lee; la segunda vez no aparece la configuración.
- **Descarga bloqueada**: aparecen "Reintentar" y "Escribir a mano", y al reintentar se lee.

Nota: Playwright no intercepta ni frena lo que pide el service worker, así que esas pruebas y la medición corren con el service worker bloqueado. La caché del lector la escribe la página igualmente.

- No se tocó SQL.
- Se agregó `onnxruntime-web@1.31.1` (MIT).
- `.env.example` documenta `NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR`.

## Requiere decisión

1. **Motor**: quedarse con Tesseract (recomendado), cambiar a PaddleOCR, o PaddleOCR como segundo intento (automático u opcional con botón).
2. **Piloto con fotos reales** (sin guardarlas) antes de decidir el motor.
3. **De dónde salen los modelos de PaddleOCR al compilar**, si algún día se elige PaddleOCR: hoy se bajan de Hugging Face (revisión y SHA-256 fijos) solo cuando se pide ese motor. Alternativas: versionarlos en el repo (13 MB de binarios) o subirlos a un bucket propio.
4. **Reglas nuevas de "segura"** (comprobación a favor obligatoria y dos lecturas iguales para el nombre): más seguras, pero con más campos para revisar.
5. **Avisos de licencia**: ya están en `AVISOS-DE-TERCEROS.md` y en `/ocr/AVISOS-DE-TERCEROS.txt`. Falta decidir si además se enlazan desde la app (p. ej. "Acerca de").
6. **WebGPU**: no se evaluó. Su runtime pesa 2.9 MB más con gzip, y aquí no hay GPU para medirlo.
7. **Cuantización int8** del reconocimiento de PaddleOCR para bajar su peso. Pendiente si se elige PaddleOCR.

## Fuentes consultadas

- Modelos oficiales: [PP-OCRv5_mobile_det_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx) y [latin_PP-OCRv5_mobile_rec_onnx](https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx), licencia Apache-2.0 en su ficha.
- onnxruntime-web en iOS: [microsoft/onnxruntime#22086](https://github.com/microsoft/onnxruntime/issues/22086).
- Memoria de WebAssembly en Safari iOS: [WebKit 304810](https://bugs.webkit.org/show_bug.cgi?id=304810) y la [discusión de Emscripten sobre WebAssembly en iPhone](https://groups.google.com/g/emscripten-discuss/c/SlmrsE9hpwE).
- Referencia de PaddleOCR con onnxruntime-web en navegador: [ppu-paddle-ocr](https://github.com/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr).
