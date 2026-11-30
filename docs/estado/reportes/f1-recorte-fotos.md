# F1 · Recorte del documento tras la foto y foto al completar VPO, VPA y ECG

Rama local `f1-recorte-fotos`, desde `origin/foundation` (cce2ca1). A mitad del trabajo `foundation` avanzó a 28db91d (integración de `f1-adjuntos-staging`, con 0102) y lo fusioné en la rama sin conflictos. Al final volví a fusionar `foundation` (d5d30c9, navegación por bloques), también sin conflictos, y repetí lint, tipos, pruebas, build, bd:todo y la suite E2E. Sin push.

Decisión de origen: `docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md`.

## Qué construí

### A. Paso de recorte, un solo componente para todos los flujos

`src/componentes/fotos/RecorteDocumento.tsx`. Es un `<dialog>` modal a pantalla completa, con los tokens del sistema de diseño en claro y en oscuro. El escenario de la foto siempre es negro. Contiene:

- **Barra superior:** «Cancelar», el título y «Toda la foto» (alterna con «Ajustar a la hoja»).
- **La foto:** cuatro esquinas arrastrables y un velo sobre lo que queda fuera del cuadrilátero.
- **Pie:** una línea de ayuda, **«Usar así»** (un toque) y **«Tomar otra»**, que abre la cámara desde el mismo paso.

Cómo se comporta:

- **Arrastre:** usa Pointer Events con `setPointerCapture`. La esquina sigue al dedo 1:1 y conserva el desfase de donde se tomó, así que no salta bajo el dedo. El radio de toma es de 48 px.
- **Sin desplazamiento ni cruces:** el escenario tiene `touch-action: none`, sin selección ni callout de iOS, para que la página no se mueva. Las esquinas no pueden cruzarse: si un movimiento haría el cuadrilátero no convexo, se ignora.
- **Lupa:** mientras se arrastra aparece un círculo de 116 px con aumento ×3 y mira, en la esquina superior contraria al dedo. Dibuja los bordes del cuadrilátero.
- **Teclado:** cada esquina es un botón («Esquina superior izquierda»…). Las flechas la mueven en pasos de 0.4 %, o de 2 % con Mayús.
- **Gestos aislados:** el paso de recorte no deja pasar sus gestos a la hoja o al embudo de atrás.
- **Sin animación de `backdrop-filter`:** no se anima ninguno.
- **Si falla el enderezado:** el mensaje lleva referencia (`ref.: recorte · memoria|decodificar|lienzo|codificar`), la foto se conserva y se ofrece «Usar sin recortar».

La lógica vive en dos archivos:

- **`src/lib/archivos/recorte.ts`, puro y con pruebas:** detección de la hoja, homografía de 4 puntos (sistema 8×8 con pivoteo), enderezado con muestreo bilineal y geometría (orden de esquinas, convexidad, envolvente, cuadrilátero máximo).
- **`src/lib/archivos/recortar.ts`, para el navegador:** prepara las versiones reducidas y aplica el recorte.

Memoria en el iPhone:

- La foto completa se decodifica con `fotoOrientada()`, que respeta el EXIF. Solo se decodifica dos veces y se suelta enseguida.
  - **Al abrir:** se pinta una versión de pantalla de ≤ 1440 px y otra de detección de ≤ 320 px.
  - **Con «Usar así»:** se lee la fuente a la escala justa para el lado de salida (≈ 1.25× la salida, tope de 3200 px de lado) y se endereza a ≤ 2000 px (estudio) o ≤ 1600 px (página de documento).
- Arrastrar y la lupa solo usan la versión de pantalla.
- Cada lienzo temporal se vacía con `width = 0`.
- El JPEG recortado (calidad 0.92) entra a la compresión de siempre: `comprimirEstudio` o `comprimirFoto`. Lo que entra al PDF es eso: solo el documento.

**Sin dependencias nuevas.** Todo es canvas y TypeScript propio, así que no hay nada que anotar en `AVISOS-DE-TERCEROS.md`.

Dónde se usa:

| Flujo | Archivo | Lado de salida |
|---|---|---|
| Agregar estudio (ficha → Estudios y labs) | `_piso/Adjuntos.tsx` (`SubirEstudio`) | 2000 |
| Agregar documento: **cada página** se recorta al tomarla; varias de la galería se recortan en cola («Recortar la página 2»…) | `_piso/Adjuntos.tsx` (`SubirDocumento`) | 1600 |
| Foto del formato de alta voluntaria | `censo/salidas/FotoFormato.tsx` | 1600 |
| Foto de VPO, VPA o ECG (punto B) | `_piso/FotoDePendiente.tsx` | 1600 |

**Lector de cartilla: decidí no aplicarlo.** Las razones:

- La foto de la cartilla no se guarda ni sale en un PDF: solo alimenta el OCR local, que ya localiza el texto.
- Está dentro del embudo de ingreso, el flujo más sensible a toques.
- Un paso más ahí cuesta en cada ingreso y no mejora ningún archivo guardado.

Queda en «Requiere decisión».

### B. Foto al completar VPO, VPA y electrocardiograma

**Interfaz.** Al palomear uno de esos pendientes, el aviso «Resuelto» ofrece **«Foto»** junto a «Deshacer». Pasa en la ficha (lista de pendientes y botón de siguiente paso) y en Hoy en el piso (lista en diálogo).

- El aviso dura 9 s en lugar de 6 cuando ofrece la foto. Con dos botones, el mensaje va en una línea.
- **«Foto»** abre la cámara dentro del mismo toque. La entrada vive en el `<dialog>` abierto si lo hay, porque fuera queda inerte.
- Después vienen el recorte y «Usar así». Luego se arma un PDF de una página y se guarda por el camino de adjuntos de siempre: reserva → subida directa a Storage con URL firmada → confirmación del servidor.
- Queda como documento del paciente con título igual al pendiente: «Valoración preanestésica (VPA)», «Valoración preoperatoria (VPO)» o «Electrocardiograma».
- Se ve como cualquier otro documento: en «Estudios y labs», en la tira de la ficha y en la entrega de guardia («Ver estudios y documentos»). Tiene ver, descargar y compartir, y el compartido queda registrado con `fn_registrar_compartido`; no cambió nada ahí.
- **No bloquea:** el pendiente ya quedó resuelto con el ✓. La foto es opcional, y si el aviso se va solo no pasa nada.
- **Convive con el comentario de la valoración:** el comentario sigue en el embudo del protocolo o del ingreso, y la foto es un documento aparte.
- **Si el guardado falla:** se abre la tarjeta «No se guardó la foto» con el motivo y la referencia (`ref.: subida · red`, `ref.: reserva`, `ref.: confirmacion · 42501`…).
  - La foto se conserva y «Reintentar» sigue desde el paso donde quedó.
  - «Descartar la foto» la tira.
  - Nunca se queda mudo.

**Gancho compartido.** `src/componentes/fotos/useFotoComoPdf.ts` hace foto recortada → PDF → documento, conservando cada paso. Lo usan la foto del pendiente y la del formato de alta voluntaria.

- `FotoFormato` antes perdía la foto si fallaba la subida: «Intentar de nuevo» volvía a abrir la cámara.
- Ahora la conserva, ofrece «Reintentar» y muestra la referencia.

**Base de datos: `0120_adjunto_de_pendiente.sql`.** No hay tipo de archivo nuevo: es un `documento`. Lo nuevo es el vínculo.

- **Columna:** `public.adjuntos.pendiente_id` (nula), solo en documentos (`check`).
- **Mismo internamiento:** lo obliga una llave foránea compuesta `(pendiente_id, estancia_id)` → `pendientes (id, estancia_id)`. Para eso se agregó la restricción única `pendientes_id_estancia`, que las filas existentes ya cumplen.
- **Identidad:** `pendiente_id` es parte de la identidad del adjunto (disparador `app.adjunto_antes`).
- **Reserva:** `app.fn_reservar_adjunto` recibe `p_pendiente`. Solo acepta VPO, VPA o ECG de esa estancia, en cualquier estado.
  - La firma anterior se elimina.
  - `revoke` a `public` y `grant execute` solo a `authenticated`.
  - Lista blanca de 999 actualizada.
- **Lectura:** `app.adjunto_json` devuelve `pendiente_id` y `pendiente_tipo`.
- **Sin privilegios de tabla nuevos:** la columna queda bajo el `grant select` existente de `adjuntos`, y la escritura sigue solo por la función *security definer*.
  - La lección de staging se cumple: `service_role` no necesita nada nuevo.
  - La guarda 16 de 999 pasa en Postgres simple y en Supabase local.
- **Tipos:** `src/tipos/bd.ts` regenerado con la CLI; coincide byte a byte con la base.
- **Pruebas:** `supabase/tests/120_adjunto_de_pendiente.sql` cubre:
  - privilegios: anon y authenticated, sin escritura de tabla, y que la firma vieja ya no existe;
  - reserva con VPA resuelta y con ECG abierto;
  - rechazos: estudio con pendiente, pendiente «otro», pendiente de otra estancia, pendiente inexistente, otro servicio y quirófano (42501);
  - subida y confirmación del servidor, lectura con `pendiente_tipo`, compartido, conteo del censo y RLS de otro servicio;
  - identidad fija y las llaves foráneas.

Cambios mínimos en archivos de adjuntos que tocaba otro escritor: `acciones-adjuntos.ts` (+`pendienteId` en `DatosAdjunto`) y `servidor/adjuntos.ts` (+`pendienteId` → `p_pendiente`). No toqué `archivos.ts`.

### Arreglos que salieron en el camino

- **El aviso del piso quedaba debajo de la ficha en el teléfono, sin poder tocarse.** Lo demostró el e2e en WebKit/iPhone: la hoja de la ficha (`z-[22]`, fija) tapa al aviso porque este vive dentro de la escena, que tiene su propio contexto de apilamiento. Esto afectaba también a «Deshacer». Ahora, sin diálogo abierto, el aviso se pinta en `<body>` mediante un portal.
- **El `<dialog>` del recorte se veía estando cerrado.** La clase `flex` le ganaba al `display: none` del navegador. Ahora usa `hidden … open:flex`.

## Cómo detecta la hoja y cuándo falla

Trabaja sobre una versión reducida de ≤ 320 px de lado, en gris, con desenfoque de caja 3×3. Los pasos:

1. Umbral de Otsu.
2. Región conexa más grande de la máscara clara, con los agujeros rellenos (el texto, la cuadrícula y los sellos de la hoja). También prueba la máscara oscura, para una placa oscura sobre una pantalla clara.
3. Envolvente convexa del contorno.
4. Cuadrilátero de **área máxima** inscrito, que arranca en las puntas x ± y y mejora cada esquina hasta que ninguna cambia.
5. Cada esquina entra ~1 px de detección hacia el centro, para no arrastrar la franja mezclada con la mesa. Sin esto, el PDF salía con una línea oscura de 1 px en un borde.

La detección es **«confiable»** solo si se cumplen todas estas condiciones:

- la región ocupa entre 10 % y 97 % de la foto;
- toca como máximo dos bordes de la imagen;
- el contraste dentro contra fuera es ≥ 28 niveles;
- tiene forma de hoja: el cuadrilátero cubre ≥ 90 % de la envolvente y entre 85 % y 115 % de la región;
- es convexo y tiene ángulos entre 35° y 145°.

Si algo no se cumple, las esquinas arrancan en un margen del 8 % y el texto lo dice: «No se encontró la hoja con certeza: lleva cada esquina al borde del documento». Se queda con la región confiable más grande de las dos polaridades.

**Cuándo falla o cae al margen** (probado con imágenes sintéticas, salvo donde se dice):

- **Ya probado:**
  - hoja blanca sobre mesa clara (poco contraste);
  - hoja que llena toda la foto, que toca 3 o 4 bordes;
  - figura que no es hoja, como un disco;
  - foto pareja.
- **Previsto por las reglas, sin probar:**
  - hoja < 10 % de la foto;
  - **inferido:** sombra fuerte o brillo que parte la hoja en dos regiones, una mano o un dedo que tapa una esquina (forma no convexa), hoja doblada, y fondo con objetos más claros que el papel;
  - en una pantalla con radiografía, el recuadro puede salir del monitor completo y no de la imagen: hay que ajustar a mano (sin obligar, «Toda la foto» existe).

## Toques por flujo (antes → después)

«Cámara» es el disparador y el «Usar foto» del propio teléfono; no cambian.

| Flujo | Antes | Después |
|---|---|---|
| Agregar estudio | Agregar estudio · Tomar foto · cámara · Guardar = **3 + cámara** | + Usar así = **4 + cámara** |
| Agregar documento (1 página) | Agregar documento · Tomar foto · cámara · título · Guardar = **3 + cámara + título** | + Usar así por página = **4 + cámara + título** |
| Formato de alta voluntaria | Tomar foto del formato · cámara = **1 + cámara** | + Usar así = **2 + cámara** |
| Completar VPO/VPA/ECG sin foto | ✓ = **1** | ✓ = **1** (igual) |
| Completar VPO/VPA/ECG con foto | ✓ · pestaña Estudios y labs · Agregar documento · Tomar foto · cámara · escribir título · Guardar = **5 + cámara + título** (y sin vínculo al pendiente) | ✓ · Foto · cámara · Usar así = **3 + cámara**, sin escribir nada |

## Verificaciones (resultados exactos)

| Verificación | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas -- --maxWorkers=3` | tras fusionar la última `foundation` (d5d30c9): 49 archivos, **545 pruebas pasan**, contando las **16 nuevas** de `src/lib/archivos/recorte.test.ts` (homografía, geometría, detección con hojas sintéticas en perspectiva, girada 28°, polaridad inversa, sin hoja, hoja que llena la foto, poco contraste, disco, enderezado de una cuadrícula, y de punta a punta: detectar en la versión reducida y enderezar la grande sin fondo en el contorno) |
| `npm run build` | compila (Next 16.4.6) |
| `npm run verificar` | migraciones en orden · frontera sin hosts fuera de la lista · sin secretos |
| `BD_LOCAL=recorte npm run bd:todo` | todas las baterías ✓, incluidas `120_adjunto_de_pendiente.sql` y `999_guardas_globales.sql` |
| `supabase:probar` contra mi Supabase local (`SUPABASE_BD_PUERTO=58322`) | todas ✓ (077, 120, 999 incluidas) |
| `src/tipos/bd.ts` | regenerado con la CLI 3.4.0; idéntico a lo que genera la base |
| E2E nuevo `e2e/recorte-fotos.spec.ts` | **8/8 pasan** (ver abajo) |
| Suite E2E completa (Chromium, `--workers=3`) | **118 pasan, 0 fallan, 25 omitidas** (las de capturas, que piden su variable, y las de primer arranque, que corren con su propio guion), en 5.7 min. Tras fusionar la última `foundation` (d5d30c9, navegación por bloques), otra vez: **124 pasan, 0 fallan, 29 omitidas** (6.0 min) |
| `npm run e2e:primer-arranque` (reinicia mi base) | **6 pasan, 2 omitidas** (las de «sin INSTALACION_CODIGO», como siempre). Incluye el piso del médico en Chromium Pixel 7 y en WebKit iPhone 15: estudio con recorte («Toda la foto») sin giro ni espejo, y documento con recorte |

Qué cubre `e2e/recorte-fotos.spec.ts`. Usa Storage real del Supabase local, fotos sintéticas en perspectiva y, en cada caso, **descarga el archivo de Storage y revisa** que el contorno no tenga la mesa (0 píxeles oscuros a 1.5 % del borde) y que las 12 celdas de la cuadrícula estén en su lugar, es decir, enderezado.

1. **Estudio (escritorio):** las esquinas propuestas quedan a < 2.5 % de las reales; el JPEG guardado es solo el documento, ≤ 2000 px y vertical.
2. **Gestos:**
   - arrastre con desfase (+40, +30 px exactos) y lupa visible solo mientras se arrastra;
   - las demás esquinas no se mueven;
   - flechas del teclado;
   - «Toda la foto» y «Ajustar a la hoja»;
   - «Tomar otra» por el selector real de archivos: una foto sin hoja arranca en el margen del 8 %;
   - «Cancelar» no guarda nada.
3. **Documento de 2 páginas:** cada una pasa por su recorte en cola y el PDF lleva 2 páginas limpias.
4. **VPA desde la ficha:** ✓ → «Foto» (selector real) → recorte → «Foto guardada».
   - Queda `pendiente_id` = la VPA, con título y 1 página.
   - El PDF está limpio y el pendiente quedó resuelto.
   - Aparece en «Estudios y labs» (visor con Descargar) y en la **entrega de guardia** (Ver estudios y documentos → visor).
5. **ECG desde Hoy en el piso (lista en diálogo) con la primera subida cortada:**
   - aparece la tarjeta «No se guardó la foto» con `ref.: subida · red` a la vista;
   - «Reintentar» guarda y queda ligado al ECG.
6. **VPO sin foto:** sigue siendo 1 toque, el aviso ofrece la foto, se va solo y no se crea nada.
7. **Teléfono Chromium (Pixel 7) con toque real por CDP:** el arrastre mueve la esquina 1:1, la lupa aparece y la página no se desplaza (`scrollY` igual).
8. **iPhone 13 en WebKit (390 px), claro y oscuro:**
   - estudio, documento y VPA con foto: la foto pasa por el recorte, se guarda, se descarga de Storage y es solo el documento enderezado;
   - de aquí salen las capturas.

Además ajusté los e2e existentes que fotografían papel para que pasen por el paso de recorte («Usar así»): `censo-adjuntos.spec.ts`, `salidas.spec.ts` (alta voluntaria) y `apoyo/primer-arranque-piso.ts` (ahí con «Toda la foto», porque esa prueba revisa la orientación de cada esquina de la foto).

**Capturas:** `docs/capturas/f1-recorte-fotos/`, generadas con `CAPTURAS_RECORTE=1` en WebKit a 390 px. Las revisé todas.

- `00-foto-sintetica.jpg`: la foto de entrada.
- `01-recorte-estudio-{claro,oscuro}.png`: el paso con la hoja detectada.
- `02-recorte-lupa-{claro,oscuro}.png`: la lupa al arrastrar.
- `03-vista-previa-estudio-{claro,oscuro}.png`: el recorte enderezado en «Agregar estudio».
- `04-estudio-guardado.jpg`: lo que quedó en Storage.
- `05-pdf-documento.png` y `08-pdf-vpa.png`: el PDF de Storage convertido con `pdftoppm`. Solo la hoja, recta, en página carta.
- `06-aviso-foto-vpa-claro.png`: el aviso con «Foto» y «Deshacer».
- `07-foto-vpa-guardada-claro.png`: la confirmación.

**Supabase local propio:**

- proyecto `gd-recorte`, puertos 58320–58322, con carpeta de trabajo en mi scratchpad y migraciones enlazadas;
- se detuvo por nombre (`supabase stop --workdir <la mía>`);
- app de pruebas en `E2E_PUERTO=3187`.

## Lo que no se puede verificar sin un iPhone real

- **Memoria real** con fotos de 12 MP (y de 48 MP si la cámara está en ese modo). El diseño reduce todo, pero el tope de lienzo de WebKit y la presión de memoria solo se ven en el teléfono. Si falla, el aviso lleva `ref.: recorte · memoria` y ofrece «Usar sin recortar».
- **Tiempo del enderezado** en JS en el A-series: inferido, menos de 1 s para 2000 px. En el contenedor, el flujo completo tarda < 2 s.
- **Gestos con el dedo real en Safari:** el arrastre, que la página no rebote y la lupa. En WebKit emulado se probó con puntero; el toque real solo en Chromium por CDP.
- **Cámara real:** la foto HEIC/JPEG con EXIF que entrega iOS. Se reutiliza `fotoOrientada()`, ya probada con EXIF 6. Falta comprobar que «Foto» desde el aviso abra la cámara en iOS (la activación del gesto pasa por un botón del aviso y una entrada fuera del diálogo).
- **Detección con hojas y mesas reales:** luz, sombras, papel arrugado, pantallas con radiografías. Las pruebas son sintéticas.

## Requiere decisión

1. **Lector de cartilla:** no lleva recorte (razones arriba). ¿Lo quiere Ángel también ahí, como opcional?
2. **Dónde vive «Foto» de VPO/VPA/ECG.** Hoy solo aparece en el aviso de «Resuelto», que dura 9 s. Si se va, la foto se puede agregar como documento normal desde «Estudios y labs», pero sin el vínculo al pendiente. ¿Hace falta una entrada permanente, por ejemplo en la tarjeta de Valoraciones de la ficha?
3. **Título del documento:** es el nombre del pendiente («Valoración preanestésica (VPA)»). ¿Prefiere algo como «VPA · foto» o con fecha?
4. **Recortes de radiografías en pantalla:** el recorte se propone igual y nunca obliga («Toda la foto» en un toque). ¿Quiere que en «Agregar estudio» la opción por omisión sea la foto completa?
5. **Rojo en el aviso:** no hay rojo; la tarjeta de error es «atención» (naranja) si se puede reintentar. Coherente con el presupuesto de rojo, pero por confirmar.
