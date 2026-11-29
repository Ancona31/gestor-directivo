# f1-lector-cartilla: lector de cartilla del embudo de ingreso

Rama `f1-lector-cartilla` (sale de `foundation`). De una foto de la cartilla saca SOLO nombre, NSS y agregado, con comprobaciones cruzadas, para prellenar el embudo. El usuario siempre revisa y confirma, y "Escribir a mano" está siempre a la vista. No se construyó el embudo de ingreso completo: queda una pieza reutilizable y una muestra en `/muestra/lector-cartilla`.

**Cambio de rumbo a media tarea (por indicación del dueño):** el proveedor por omisión es un **OCR clásico local (Tesseract.js) que corre en el navegador**. La foto no sale del teléfono, no hay clave y no hay costo por lectura. El proveedor de modelo (Gemini) quedó escrito pero **apagado por configuración**, detrás de la misma interfaz. Nada depende de él.

## Qué hay

### Dominio puro (`src/lib/cartilla/`, con Vitest)

- `tipos.ts`: la lectura cruda (`LecturaCruda`, renglón por renglón con `estado` y `obstruccion`) y el resultado (`ResultadoCartilla`). Cada campo trae `valor`, una confianza `segura | dudosa | no_leida`, `motivos` legibles y `correccion`.
- `normalizar.ts`:
  - NSS: `"9900000012 - 7"` → 10 dígitos + verificador.
  - Agregado: 8 caracteres, posición por posición.
  - Nombre: dos renglones, apellidos y nombres, en mayúscula inicial con partículas en minúscula, en el orden de la app: nombres + apellidos, como "Paciente Prueba 07".
  - CURP: posición por posición, solo para comprobar.
  - Nunca completa. Lo que no se distingue queda como `?`.
- `comprobar.ts`:
  - Luhn del NSS.
  - Año del agregado contra la CURP y contra la casilla AÑO.
  - Sexo del agregado (M/F) contra la CURP (H/M).
  - Edad impresa contra el año. Solo se marca incoherente si supera la edad posible hoy: la edad es la que tenía al imprimirse la cartilla.
  - Iniciales del nombre contra las 4 primeras letras de la CURP, con partículas y José/María.
  - Devuelven `coincide | no_coincide | sin_datos`, nunca los datos.
- `procesar.ts` (`procesarLectura`) decide la confianza:
  - `dudosa` si hay un `?`, una corrección no confirmada, un formato inválido, una comprobación en contra, o algo encima (sello, firma, grapa, desenfoque, recorte).
  - Un sello encima solo se da por bueno cuando el dígito verificador del NSS confirma el número completo. Las iniciales de la CURP no confirman un nombre entero.
  - **CURP, edad y fecha de nacimiento no salen de aquí ni se guardan.** Hay una prueba que lo comprueba.
- **Correcciones (O/0, I/1, S/5, B/8)**: solo cuando una comprobación lo determina sin ambigüedad, y se dice en `correccion`:
  - Año del agregado: "Corregido con la CURP…" o "…con la fecha de nacimiento".
  - NSS: lo confirma el verificador.
  - Régimen `0R` → `OR`: se acepta porque OR/ES/PE no dejan otra lectura. Ver "Requiere decisión".
  - El dígito inicial del agregado no tiene con qué comprobarse: queda dudoso.
  - En la CURP, el cambio solo vale si después cumple su dígito verificador. Ojo: en la posición 17 el verificador no distingue O de 0 (25×2 ≡ 0 mod 10). Ahí decide que el año no quede en el futuro y, si ambas lecturas son posibles, la CURP no se usa.

### Proveedores (interfaz `LectorCartilla` en `proveedor.ts`)

1. **Local, por omisión** (`ocr/lector-local.ts`, `ocr/imagen.ts`, `ocr/zonas.ts`, `ocr/recursos.ts`). Pasos:
   - Preprocesado en arreglos de píxeles: grises, iluminación pareja (el fondo se estima por máximos por bloque y se divide entre él, lo que corrige sombra y contraluz), estirado de contraste y enderezado por perfil de proyección (±10°, barato).
   - Se borran los trazos largos y delgados de los recuadros.
   - Una pasada de Tesseract (`spa`, LSTM, PSM 11) sobre la hoja ubica los **rótulos impresos** ("No. SEG SOCIAL", "AGREGADO MEDICO", "NOMBRE:", "CURP:", "EDAD:", "AÑO"), tolerando un error de OCR.
   - Cada **zona de valor** se relee por separado, ampliada, con su **lista blanca de caracteres**: NSS dígitos y guion; agregado dígitos + M F O R E S P; nombre letras.
   - Un carácter con confianza menor a 55 se entrega como `?`.
   - Respaldos:
     - Si no se leyó el encabezado, el NSS o el agregado se ubican por su forma.
     - Si la segunda lectura no cumple su comprobación y la primera sí (Luhn, forma del agregado, verificador de la CURP), vale la primera.
     - Las casillas de edad y año se leen sin las rayas.
   - Qué estorba se detecta por zona: tinta azul o morada, o roja intensa (sello); desenfoque; borde de la foto.
   - Tesseract.js se importa de forma diferida y empieza a bajarse al tocar "Tomar foto".
2. **Gemini, apagado** (`gemini.ts`, `instruccion.ts`, `esquema.ts`):
   - `generateContent` con la foto en línea y salida JSON con esquema, que además se vuelve a validar estrictamente aquí.
   - Clave en la cabecera `x-goog-api-key`, nunca en la URL.
   - 15 s por intento, un solo reintento para fallas transitorias (429, 5xx, red, tiempo, respuesta inválida).
   - Errores tipados (`no_configurado`, `foto_invalida`, `tiempo_agotado`, `cuota`, `servicio`, `respuesta_invalida`, `bloqueado`). Ningún mensaje copia el cuerpo de la respuesta.
   - Se enciende solo con `LECTOR_CARTILLA=gemini` y `GEMINI_API_KEY`.
   - Cambiar de modelo (p. ej. a Claude) se hace en un solo lugar: `lectorDeModelo()` en `src/lib/servidor/cartilla.ts`, más el archivo del proveedor.
3. **Falso** (`falso.ts`): escenarios ficticios limpia, sello en el nombre, dígito mal leído, agregado contra CURP, sin verificador y no es cartilla. Lo usan las pruebas, la muestra y el desarrollo local (`LECTOR_CARTILLA=falso`, nunca en producción).

### Servidor

- `POST /api/cartilla/uso` registra el uso del lector local. No recibe la foto ni lo leído. Pasos:
  1. Exige la sesión de dispositivo del ámbito `personal` o la cuenta del jefe.
  2. Aplica el freno por dispositivo con `app.registrar_intento`: 20 por 10 minutos.
  3. Audita con `app.registrar_lectura('lector_cartilla', <uuid nuevo>, 'ver')`, que deja quién, cuándo y desde qué navegador e IP, **sin contenido**.
  - Si no hay auditoría, el navegador no lee y ofrece escribir a mano.
- `POST /api/cartilla/leer` sirve para el modelo; si está apagado devuelve 503 `no_configurado`.
  - Lee el cuerpo con tope de 3 MB y corta en cuanto lo pasa.
  - Comprueba el tipo real de la imagen por sus primeros bytes y no la guarda.
  - Devuelve solo los tres campos, con `Cache-Control: no-store`.
- Ninguna de las dos rutas usa `export const dynamic/runtime`; las dos usan `await connection()`. La lógica está en `src/lib/servidor/cartilla.ts`, con dependencias inyectadas y probada sin Supabase.

### Interfaz

- `src/componentes/cartilla/LectorCartilla.tsx` usa solo `src/componentes/ui/`:
  - Botón "Tomar foto de la cartilla" con `<input type="file" accept="image/*" capture="environment">`, sin getUserMedia.
  - Estado "Preparando el lector…" la primera vez, luego "Leyendo…".
  - Pantalla "Revisa lo que se leyó" con los tres campos editables. Lo dudoso lleva un ícono y el motivo en ámbar bajo el campo, sin rojo ni animación. Lo corregido lleva una nota neutra.
  - "Usar estos datos" valida NSS (con o sin verificador) y agregado con el dominio existente. Además están "Tomar otra foto" y "Escribir a mano".
  - Recibe `leer` (local, servidor o falso) por props, así el embudo elige.
- Muestra en `/muestra/lector-cartilla`: un selector entre los escenarios falsos y el "Lector local (OCR en este navegador)". No audita, porque es pública y no tiene sesión.
- La foto se comprime con `comprimirFoto` (≤1600 px, JPEG, sin EXIF) antes de leerla.

### Archivos del OCR, frontera y service worker

- `scripts/copiar-ocr.mjs` (corre en `predev` y `prebuild`) copia de `node_modules` a `public/ocr/7.0.0/` el worker, las 3 variantes LSTM del núcleo WebAssembly y el modelo `spa` (best_int). `public/ocr/` está en `.gitignore`: no se versionan binarios de terceros.
- Las rutas que se pasan a Tesseract son absolutas en el propio origen (`workerPath`, `corePath`, `langPath`), así que **nunca se usa un CDN**. El e2e comprueba que la lectura real no hace ninguna petición fuera del sitio.
  - Nota: el paquete trae en su código la URL de jsDelivr como valor por omisión. Nunca se usa porque siempre se pasan las tres rutas.
- `public/sw.js` guarda en caché **solo** `/ocr/<versión>/…`: el worker, el núcleo `.wasm.js` y el `.traineddata.gz`. Primero la caché y, si falta, la red; borra versiones viejas. Nunca guarda imágenes ni resultados. `cacheMethod: "none"` en Tesseract evita que el modelo se guarde también en IndexedDB.
- `scripts/verificar-frontera.mjs`: se **agregó `generativelanguage.googleapis.com`** a la lista blanca porque el verificador lo exigía. El host aparece en `src/lib/cartilla/gemini.ts`, que es el proveedor apagado. El OCR local no necesita ningún host.
- `eslint.config.mjs` ignora `public/ocr/**` (código minificado de terceros).
- `.env.example` documenta `LECTOR_CARTILLA`, `GEMINI_API_KEY` y `GEMINI_MODELO`, vacíos.

### Cartillas de prueba FICTICIAS

- `scripts/generar-cartillas-prueba.mjs` las genera renderizando con Playwright un HTML que imita el layout de `docs/referencias/cartilla-layout.md`. Resultado: 3 personas inventadas × 6 variantes = 18 JPEG (1.5 MB en total) en `src/lib/cartilla/__fixtures__/`, con `esperado.json`.
  - Personas: Paciente Prueba Ficticio, Maria Elena Ejemplo Demostracion y Jose Luis De la Prueba Simulado. Cada una con NSS 99… y Luhn correcto, y una CURP inventada que respeta las reglas y tiene verificador correcto.
  - Variantes: limpia, sello (sello morado y rayón sobre el nombre), girada 6.5°, sombra, borrosa leve y contraluz.
- No se usó ni se buscó ninguna foto real.

## Medición (cartillas sintéticas; la precisión real está por probarse)

`node scripts/medir-lector-cartilla.mjs --url <app> --cpu 4` con `next start` (build de producción), Chromium headless y CPU frenada ×4, en un contenedor de 4 vCPU. Resultado: 18 cartillas.

| Campo | Correcto | Correcto y "segura" | Dudosa | No leída | **Error marcado "segura"** |
|---|---|---|---|---|---|
| Nombre | 15/18 | 15 | 3 (las 3 con sello: lo leído era incorrecto y quedó marcado) | 0 | **0** |
| NSS | 16/18 | 16 | 2 (borrosas: primer dígito y verificador inciertos) | 0 | **0** |
| Agregado | 18/18 | 18 | 0 | 0 | **0** |

- Ningún valor equivocado salió como seguro. Todo error quedó marcado para revisar.
- Tiempo por lectura (desde elegir la foto hasta la pantalla de revisión), con CPU ×4: mediana de **3.8 s**, mínimo 2.4 s y máximo 6.5 s. Lo más lento fueron sombra y contraluz. Sin freno: 1.4–4.0 s.
  - Ojo: es probable que el freno de CPU de Chromium (CDP) no alcance del todo al Web Worker donde corre Tesseract. En un teléfono de gama media real puede tardar más.
- Descarga la primera vez, desde el propio sitio:
  - Worker: 33 KB con gzip.
  - Núcleo WebAssembly: 1.46 MB con gzip (3.9 MB sin comprimir). Se baja una sola de las 3 variantes según el procesador.
  - Modelo `spa` best_int: 2.1 MB, ya comprimido.
  - Código de tesseract.js: unos 7 KB con gzip.
  - **Total: unos 3.6 MB la primera vez.** Después sale de la caché del service worker.
- **Honestidad:** las imágenes son sintéticas, con tipografía limpia, papel liso y sellos simulados. La precisión con fotos reales de celular (papel gastado, enfoque, tipografía real de la cartilla, sellos reales) **no está probada**. Los umbrales y la geometría de zonas (confianza 55, tinta de sello 1.2 %, nitidez, márgenes relativos al rótulo) se ajustaron con estas 18 imágenes y pueden necesitar ajuste con cartillas reales.

## Sin probar contra el servicio real (Gemini)

- No hay clave en este entorno. El proveedor de Gemini se escribió según la documentación pública consultada el 29-nov-2026:
  - Structured output: el REST de `generateContent` muestra `generationConfig.responseFormat.text`. Aquí se usa `responseMimeType` + `responseJsonSchema`, que son los nombres de los SDK oficiales para el mismo REST.
  - Image understanding: tope de 20 MB por petición en línea.
  - Pricing.
- Se probó solo con un `fetch` falso. **Marcado como "sin probar contra el servicio real".**
- Riesgo conocido: Gemini puede cortar con `finishReason: SPII` (datos personales sensibles) al ver un documento de identidad. Está mapeado a `bloqueado` → "Escribe los datos a mano".
- Costo estimado por lectura si algún día se enciende: con `gemini-3.5-flash-lite` (0.30 USD/M de entrada y 2.50 USD/M de salida), unos 1,000 tokens de imagen (1200×1600 = 4 mosaicos de 258), unos 700 de instrucción y esquema, y unos 400 de salida, sale en **unos 0.0015 USD (unos 0.03 MXN) por lectura**. Es una estimación: Gemini 3+ cobra la imagen según `media_resolution`. El lector local cuesta **0**.

## Purga y archivos

- El lector **no usa** el tipo `cartilla` del módulo de archivos (0018, bucket `temporal`, caduca a 30 días): la foto ni siquiera sale del teléfono. Con el modelo, viaja en el cuerpo de la petición y se descarta en memoria.
- La purga de cartillas caducadas (`purgar_cartillas`, MODELO §9) sigue pendiente en el módulo de archivos. Solo hace falta si alguien llega a subir cartillas a Storage.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores |
| `npm run tipos` | Sin errores |
| `npm run pruebas` | 32 archivos y 364 pruebas en verde. Las nuevas: `dominio.test.ts` (28), `ocr/ocr.test.ts` (10), `proveedores.test.ts` (8), `servidor/cartilla.test.ts` (7) |
| `npm run build` | En verde |
| `npm run verificar` | Migraciones, frontera y secretos en verde |
| `npm run e2e -- --trace off` | 21 pasan y 20 se omiten (las de acceso y jefatura no tienen Supabase local). Las 5 nuevas de `e2e/lector-cartilla.spec.ts` pasan, incluida una lectura real con Tesseract sin peticiones fuera del sitio |

- Con prettier solo se formatearon los archivos de esta rama. `formato:verificar` sigue avisando por archivos previos de `worker/` y otros que no se tocaron.
- No se tocó SQL ni se agregaron migraciones.

## Requiere decisión

1. **Orden y formato del nombre**: hoy sale nombres + apellidos en mayúscula inicial ("Paciente Prueba Ficticio"), como en la semilla. Si se prefiere "PRUEBA FICTICIO PACIENTE" (como en la cartilla y en PHEDS), es una sola función: `nombreCompleto` en `normalizar.ts`.
2. **Régimen corregido por el formato** (`0R` → `OR`): se acepta como "segura" con la nota "Corregido por el formato". ¿Lo dejamos así o lo marcamos dudoso? Lo dudoso pasaría en todas las cartillas cuya tipografía confunda O con 0.
3. **Geometría del layout**: se supuso que NSS y agregado van debajo de su encabezado; nombre, CURP y edad a la derecha de su rótulo; y el año debajo de "AÑO". Hace falta confirmarlo con más cartillas, sin guardarlas: basta con medir las posiciones.
4. **Ejemplo del layout**: `docs/referencias/cartilla-layout.md` pone `9900000137 - 4`, pero el Luhn de esos 10 dígitos da 2. Es un ejemplo inventado, pero conviene corregirlo para que nadie lo copie a una prueba.
5. **Verificador del NSS en la cartilla**: "avisa, no bloquea". Si falta o no coincide, el campo queda dudoso. El dueño confirmó Luhn con una sola cartilla; conviene confirmarlo con más.
6. **Auditoría de uso**: se usa `auditoria.lecturas` (objeto `lector_cartilla`, acción `ver`) para no crear una migración. ¿Basta, o se quiere una acción propia (p. ej. `leer_cartilla`) en el enum de `auditoria.accion_lectura`?
7. **Freno**: 20 lecturas por dispositivo cada 10 minutos. ¿Está bien?
8. **Encender un modelo**: si algún día se quiere, hacen falta una clave de nivel de paga (AUDITORIA H-29), la decisión de qué proveedor usar y aceptar que la foto sale a un tercero (E-01).
9. **NSS contra el año de nacimiento**: los dígitos 5–6 del NSS son el año de nacimiento del titular. No se usó como comprobación porque el NSS de un beneficiario es el del titular. ¿Se confirma que el agregado 1 es siempre el titular? Si es así, se puede agregar esa comprobación.
