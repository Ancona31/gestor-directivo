# F0-11 · Rediseño iOS (Liquid Glass) y PWA — reporte de entrega

Rama `f0-11-diseno`. Datos de la muestra: todos ficticios ("Paciente Prueba 07"). Sin cambios en `supabase/`.

## Qué heredé y cómo lo resolví

El escritor anterior dejó:

1. Un commit grande con el lenguaje iOS (tokens, vidrio, `Hoja` con resorte, controles, 3 pantallas, PWA mínima).
2. Un commit "trabajo en curso" sin verificar. Tocaba `globals.css` (perillas de diseño), `Alerta` (ícono), `Boton` (renombre de `Indicador` a `IndicadorActividad`), `Embudo` (el primer paso ya no se desliza), `Hoja` (escalas leídas de tokens), `Indicadores.tsx`, `Notificacion.tsx` y la sección "Alertas del censo" de `/muestra`.

Al integrar `foundation` y correr todo: lint, tipos, 238 pruebas, build y e2e pasaban. El trabajo a medias compilaba. Lo que sí estaba mal:

- **El Liquid Glass de la barra de pestañas del teléfono no desenfocaba nada.** El texto de abajo se veía nítido detrás de las etiquetas. La causa: el `<nav>` tenía `view-transition-name`. Chromium trata a ese elemento como "raíz de fondo", así que el `backdrop-filter` del vidrio de adentro solo veía el `<nav>` vacío. Moví el nombre de transición al mismo elemento de vidrio. Escribí una auditoría automática (busca ancestros que sean raíz de fondo sobre cualquier elemento con `backdrop-filter`) y ya no queda ningún caso roto. Solo queda un caso aceptable: el botón de vidrio dentro de una hoja de vidrio.
- Subí el desenfoque de la barra de pestañas (token nuevo `--pestanas-desenfoque: 28px`). Le añadí un borde inferior difuminado tipo iOS 26 (`.borde-pestanas`), para que el contenido se desvanezca bajo la barra sin línea dura.
- Quité las clases `.tema-claro` y `.tema-oscuro` (unas 150 líneas). Eran del "laboratorio" de variantes que se canceló y nadie las usaba.
- En la galería decía "Lo capturado sigue en el dispositivo". Sonaba a captura sin conexión, que está prohibida, así que lo cambié a "Vuelve a intentarlo cuando regrese la señal".
- Maté dos `next start` huérfanos del escritor anterior que corrían en esta misma copia.
- Pasé Prettier por los archivos del rediseño. El resto del repo (`worker/`, etc.) sigue con 86 archivos sin formato heredados de `foundation`; no los toqué.
- Regeneré todas las capturas. Las heredadas eran de un estado anterior y en ellas no se veía el fallo del vidrio.

API pública: sin cambios para `calendario/`, `(personal)` ni `(publico)`. El único renombre es `Indicador`→`IndicadorActividad` de `Boton.tsx`, que no se exportaba fuera; `Indicador` ahora es el indicador de estado clínico. Las pruebas E2E existentes pasan sin tocarlas.

## Componentes (`src/componentes/ui/`)

**Estructura**
- `MarcoApp`: barra de pestañas de vidrio flotante en el teléfono y barra lateral de vidrio en tableta y escritorio, con áreas seguras.
- `Pantalla`: título grande que se colapsa en una barra translúcida, con animación ligada al desplazamiento (scroll-driven en Chromium; en los demás, IntersectionObserver).
- `navegacion-transicion`: View Transitions con tipos `pestana`, `avanzar`/`volver`, `presentar`/`despedir`.

**Listas**
- `Lista`/`FilaLista`: "inset grouped", con ícono de color, valor, chevrón, acción y fila destructiva.
- `Tarjeta`, `Avatar`.
- `Tabla`: encabezado de vidrio fijo, primera columna fija y orden por columna.
- `EstadoVacio`, `Esqueleto`.

**Controles**
- `ControlSegmentado`: píldora deslizante.
- `Interruptor`, `Stepper`, `BarraBusqueda`.
- `Campo`, `Selector`, `Casilla`, `GrupoOpciones`.
- `Boton`: relleno, tintado, gris, plano, vidrio, peligro y peligro tintado. Responde al presionar (no al soltar) y trae `IndicadorActividad`.

**Capas**
- `Hoja`: asa, detentes media y completa, arrastre 1:1 con proyección de inercia, resorte interrumpible y elástico en el borde. El fondo se oscurece, se desenfoca y se retrae.
- `Modal`, `Alerta` (con ícono opcional), `HojaAcciones`, `Menu` (contextual, nace desde su botón), `Notificacion` (banner con resorte) y `Aviso`.

**Clínico**
- `AlertaClinica`: alergia y anticoagulante, en rojo sólido con símbolo propio, en forma de ícono o de etiqueta.
- `Semaforo`: verde, amarillo, rojo y gris, con forma propia y "le falta: …".
- `Burbuja`, `Insignia`.
- `Indicador`: "Sin actualizar hoy", envío a 3.er nivel, cama en espera (contorno punteado), tiempo en estado con pulso lento.
- `RelojFractura`: anillo verde→amarillo→rojo con horas al centro.
- Embudo y alertas: aviso no bloqueante de "Hb menor de 10 al programar" y "valorar transfusión" (con `Aviso`).
- `Embudo`: asistente a pantalla completa con transición lateral.

**`/muestra`**
- Galería con secciones de tipografía, color, botones, controles, campos, opciones, estado clínico, alertas del censo (cada una en reposo y activa), avisos, capas, tabla y carga.
- 3 pantallas de ejemplo: `/muestra/censo` (lista en teléfono, tabla en escritorio, ficha en hoja), `/muestra/ingreso` (embudo de 4 pasos) y `/muestra/ajustes` (ajustes del jefe).

## Tokens ajustables (para que el dueño elija)

Todos en `src/app/globals.css`, bloque `:root`, comentario **"PERILLAS ESTÉTICAS"**:

| Token | Valor | Qué controla |
|---|---|---|
| `--vidrio-desenfoque` / `--vidrio-saturacion` | 18px / 190% | Radio de desenfoque y saturación del vidrio |
| `--pestanas-desenfoque` | 28px | Desenfoque de la barra de pestañas |
| `--barra-desenfoque`, `--menu-desenfoque`, `--hoja-desenfoque`, `--borde-desenfoque` | — | Desenfoque por superficie |
| `--velo-desenfoque` | 7px | Desenfoque de la pantalla de atrás |
| `--escala-fondo-hoja` / `-hoja-media` / `-ventana` / `-alerta` | 0.935 / 0.98 / 0.965 / 0.97 | Cuánto se retrae el fondo |
| `--resorte-amortiguacion` / `--resorte-respuesta` / `--resorte-inercia-amortiguacion` | 1 / 0.32 s / 0.86 | Resorte; lo lee `resorte.ts` en vivo |
| `--duracion-instante/rapida/media/lenta/resorte` | 100/160/280/420/560 ms | Duraciones |

La opacidad del vidrio y la del velo están en `--color-vidrio` y `--color-velo`, en sus versiones clara y oscura. El documento de cabecera de `globals.css` lo explica.

## Movimiento

- Resorte analítico propio (`resorte.ts`): exacto con cualquier `dt`, igual de fluido a 60 y a 120 Hz, interrumpible desde el valor en pantalla y con traspaso de velocidad.
- Solo se animan `transform`, `opacity` y `filter`.
- CSS: `linear()` para la curva de resorte crítico, View Transitions y scroll-driven animations (no se usaron `@starting-style` ni `allow-discrete`: las capas se animan con el resorte en JS). En Safari y Firefox se degrada a navegación directa y a IntersectionObserver.
- Respeta `prefers-reduced-motion` (fundidos), `prefers-reduced-transparency` (materiales sólidos) y `prefers-contrast`. Sin `backdrop-filter`, los materiales se vuelven casi sólidos.
- No añadí ninguna librería de animación.

## Rendimiento (Playwright + CDP, 390×844 a DPR 3, Chromium sin cabeza con raster por software SwiftShader)

Medí los intervalos de `requestAnimationFrame` (un cuadro perdido es un intervalo de más de 1.5× el nominal de 16.7 ms) y los Long Animation Frames. Tres corridas a CPU normal y una a CPU ×4:

| Interacción | CPU ×1 (perdidos de ~55 cuadros) | CPU ×4 |
|---|---|---|
| Abrir hoja | 3–8 (peor 33–50 ms) | 11 |
| Cerrar hoja | 1–3 | 3 |
| Control segmentado | **0** | 1–2 |
| Cambiar pestaña (View Transition) | 1 (la captura del cuadro inicial) | 8 |

En ninguna corrida hubo Long Animation Frames: el hilo principal nunca se bloquea. Los cuadros perdidos de la hoja salen del raster por software de los **dos desenfoques encimados** (el velo sobre la pantalla que se mueve y el vidrio de la hoja). Con `--velo-desenfoque: 0` y `--hoja-desenfoque: 0` la hoja da **0 cuadros perdidos** al abrir y al cerrar.

Probé `will-change: transform` en la escena y empeoró (5–7 perdidos), así que lo revertí. No se puede medir 120 Hz en este contenedor (no hay GPU ni vsync real). Si en un teléfono real se nota, la palanca es bajar `--velo-desenfoque`.

## PWA

- Elementos:
  - `src/app/manifest.ts`: nombre, nombre corto, `standalone`, colores, íconos 192 y 512 y uno enmascarable propios.
  - `apple-icon.png`.
  - Metadatos `appleWebApp` y `theme-color` por tema.
  - `viewportFit: cover` con áreas seguras.
  - `public/sw.js` mínimo.
  - `public/sin-conexion.html`.
- Comprobación con CDP y perfil persistente (no incógnito):
  - `Page.getInstallabilityErrors` → **[] (instalable)**.
  - Manifiesto sin errores.
  - Service worker activo y controlando, con alcance `/`.
- La única caché es `gestor-sin-conexion-v1` y solo contiene `/sin-conexion.html`. Sin red, una navegación muestra "Sin conexión" y `fetch('/api/salud')` falla, es decir, la API **no** se cachea. No hay captura sin conexión.

## Verificación

- `npm run lint`: sin errores.
- `npm run tipos`: OK.
- `npm run pruebas`: 21 archivos, 238 pruebas OK.
- `npm run build`: OK (incluye `/manifest.webmanifest` y `/muestra/*`).
- `npm run e2e`: 12 pasaron y 10 se omitieron. Las 10 omitidas son las de acceso, que requieren Supabase local (`npm run supabase:local`), y no lo levanté.
- `npm run verificar`: migraciones, frontera y secretos OK.
- `npm run formato:verificar`: falla por 86 archivos heredados fuera de esta tarea. Los del rediseño ya están formateados.

## Capturas

`docs/capturas/f0-11-v2/` contiene:
- galería, censo, ingreso y ajustes, en 390×844, 820×1180 y 1440×900, claro y oscuro;
- galería (secciones de alertas, controles y estado clínico), censo desplazado (título colapsado), censo con ficha en hoja, menú contextual e ingreso en el paso 2;
- 4 cuadros reales de la apertura de la hoja por tema (`hoja-apertura-N-XXms-…`, tomados del screencast de CDP; el tiempo cuenta desde la llamada al clic);
- `pwa-sin-conexion-iphone-claro.png`.

## Qué tomé de Spinus (`app_ortointegra`, solo lectura)

El patrón de modales con velo desenfocado (`blur + saturate`) y la idea de la curva de hoja tipo iOS (`cubic-bezier(0.32, 0.72, 0, 1)`). Aquí se sustituyó por un resorte físico real e interrumpible. No copié código.

## Qué quedó por debajo del nivel nativo

- El Liquid Glass es una aproximación: no hay refracción ni lente real, solo desenfoque, saturación, realce especular y sombras.
- Varias cosas solo existen en Chromium: la superelipse de las esquinas (`corner-shape`), View Transitions con tipos y el título ligado al desplazamiento. En Safari y Firefox se degradan.
- Sin háptica en iOS Safari, porque la web no tiene API para ello.
- Dentro de una hoja, el desplazamiento del contenido y el arrastre para cerrar se reparten con una regla simple: el arrastre solo se activa con el contenido arriba del todo. No es la negociación continua de UIKit.
- El rendimiento de los desenfoques encimados depende de la GPU del equipo (ver arriba).

## Decisiones que tomé por mi cuenta

- Quitar los temas forzados del laboratorio cancelado.
- Mover `view-transition-name` al elemento de vidrio.
- No dejar `will-change` en la escena.
- Formatear solo los archivos del rediseño.
- No empujar la rama: el permiso de `git push` fue denegado en este entorno, así que los commits quedan solo en local.
- No dejé los guiones de medición en el repo. Están fuera, en el espacio temporal de la sesión.
