# f1-tema-usuario: tema del modo claro por persona

Rama `f1-tema-usuario`, creada desde `origin/foundation` (7a8cca8). Manda `docs/decisiones/2026-11-30-tema-por-usuario.md` con la corrección del dueño que llegó por el orquestador: **el de fábrica es "Actual" al 100 %**, no el Verde institucional. Paletas tomadas de `docs/maquetas/modo-claro-color.html` y su `.REPORTE.md`.

## Qué se construyó

1. **Cuatro temas del modo claro**, como tokens en `src/app/globals.css`: Actual (azul tenue), Verde institucional, Azul acero y Piedra y grafito. Siguen la arquitectura de la maqueta en dos pisos:
   - **Crudos por tema** (`--t-papel`, `--t-tinte`, `--t-a1…`, tintas, separadores, rellenos, sombra de tarjeta, selección, semánticos de texto) en `:root, [data-tema="actual"]` y `[data-tema="verde|acero|piedra"]`.
   - **Derivados** (`--t-fondo`, `--t-hundida`, `--t-vidrio-base`, `--t-amb1/2/3`, `--t-seleccion-fondo`, `--t-material-barra`) en `:root, [data-tema]`. Multiplican el tinte y los alfas por `--k`, la intensidad.
   - Los tokens de la app (`--color-fondo`, `--color-texto*`, `--color-separador`, `--color-relleno*`, `--color-seleccion`, `--color-acento-seleccion`, `--color-acento`, `--color-{verde,naranja,rojo}-texto`, `--vidrio-base`, `--vidrio-saturacion`, `--vidrio-brillo-filtro`, `--vidrio-canto`, `--texto-secundario-vidrio`, `--resplandor-clinico-*`, `--linea-tarjeta`, `--shadow-tarjeta`, `--color-material-barra`, cabecera de la tabla) apuntan a los derivados **solo en claro**.
   - Toda la app los hereda sin tocar ninguna pantalla. Los únicos componentes que se tocaron son `BarraLateral` y `BarraLateralBloques` (la de foundation): la fila elegida usa el nuevo `bg-seleccion` en vez de un azul en crudo.
2. **Reglas de la decisión.** Las tarjetas siguen blancas. El rojo es el único que grita: los rellenos semánticos no cambian; los textos rojo, naranja y verde se oscurecen por tema para cumplir AA. Botones y enlaces siguen en azul en todos los temas: el relleno `--color-acento-solido` no cambia y el texto `--color-acento` es un azul un punto más oscuro en los temas de color (ver contraste).
3. **"Actual" corregido para AA.** El secundario pasa de `#6c6c70` a `#58585d`, el secundario sobre vidrio de `#58585d` a `#4c4c51` y el terciario a `#616166`. Los rojo, naranja y verde de texto se quedan como estaban.
4. **Intensidad.** Deslizador nativo de 40 a 140 % en pasos de 5, aplicado en vivo: pone `--k` en `<html>`, sin transición, cuadro a cuadro.
5. **Apariencia.** Claro, Oscuro o Automático, con `data-apariencia` en `<html>`.
   - El oscuro de los tokens y las utilidades `dark:` pasan a una `@custom-variant dark` con dos ramas: forzado con `data-apariencia="oscura"`, o el del sistema si no es `"clara"`.
   - `color-scheme` sigue a la elección.
   - **El oscuro no cambia de aspecto.** La prueba "el oscuro no cambia con el tema" compara píxel a píxel la barra lateral y el lienzo en Actual y en Verde al 140 %, y salen iguales. La captura `app/1440-oscuro-verde-hoy.jpg` es idéntica a `f1-acabado-visual/despues/1440-oscuro-hoy.jpg`.
6. **Oscuro preparado para variantes futuras** (pedido del dueño, todavía sin construir). El oscuro ya está separado en crudos `--o-*`, con un solo tema, `actual`, en `:root, [data-tema-oscuro="actual"]`, que el bloque oscuro mapea a los tokens de la app. Agregar una variante de oscuro es:
   - un bloque `[data-tema-oscuro="x"] { --o-… }`;
   - una columna `tema_oscuro` en la base, que se deja fuera a propósito y se agregaría con su propio catálogo;
   - una sección en la pantalla.

   No hay que rehacer nada de lo existente.
7. **Pantalla `/tema`.** Es una pantalla empujada con "volver", sin pestañas, sobre el ambiente clínico.
   - Arriba, el control segmentado Claro / Oscuro / Automático.
   - Luego, las cuatro **muestras grandes tocables**. Cada una es la interfaz en miniatura: ambiente, barra lateral de vidrio con la fila elegida, tarjeta blanca con su sombra, número, "2 graves" en rojo, "3 hoy" en verde y botón azul. Se pinta con los tokens de **su** tema (`data-tema` en la caja) y a la intensidad actual. Al mismo tiempo, toda la pantalla de atrás cambia en vivo.
   - Después, la tarjeta de intensidad y el botón "Volver al de fábrica".
   - Se guarda solo, sin botón Guardar. El deshacer es implícito: basta tocar otra vez la opción anterior.
   - Al tocar una muestra o la apariencia, la pantalla se funde en 200 ms con View Transitions (tipo `tema`). Es una captura del compositor y no anima `backdrop-filter`. Con movimiento reducido el cambio es instantáneo.
   - **Accesos** (tras fusionar foundation con `f1-navegacion-bloques`, sin reestructurar la navegación):
     - **Más** (cuarta pestaña del piso en el teléfono): fila "Tema", para médicos y residentes.
     - **Mi acceso**, sección Apariencia › Tema (dispositivo propio; en escritorio, desde el bloque de usuario de la barra lateral).
     - **Configuración** del jefe (el engrane): grupo "Tu cuenta" › Tema. Su "volver" regresa a Configuración.
   - En la computadora del piso la pantalla avisa que ahí se usa el de fábrica y no deja cambiarlo.
8. **Persistencia por persona** (migración `0130_preferencias_apariencia.sql`):
   - `public.preferencias_apariencia` tiene una fila por persona (`tema_claro`, `intensidad`, `apariencia`), RLS activo y forzado, y `select` solo de la propia mediante una política con `app.personal_declarado()` o `app.jefe()`, nunca en la computadora compartida.
   - No hay escritura directa ni `delete`. La tabla está auditada (`auditoria.activar`, sin `version`).
   - `app.fn_mi_apariencia()` devuelve siempre una fila: la de la persona o la de fábrica, con `de_fabrica` y `editable`.
   - `app.fn_guardar_apariencia(tema, intensidad, apariencia)` valida y hace upsert. Si nada cambió, no hay versión nueva ni fila de auditoría.
   - `app.persona_apariencia()` es la regla interna y no la ejecuta nadie. Da null en la computadora compartida aunque esté desbloqueada con PIN, sin sesión y con sesión revocada. Un dispositivo propio bloqueado por inactividad sí conserva el tema de su persona, para que la pantalla de desbloqueo no cambie de color.
   - **Grants explícitos mínimos:** `authenticated` tiene `select` y `execute` de las dos funciones; `service_role`, nada. La lista blanca de `999_guardas_globales.sql` suma esas tres funciones.
   - `src/tipos/bd.ts` se regeneró con la CLI.
9. **PDF e impresos** no cambian: no leen estos tokens.

## Cómo se resuelve sin parpadeo

Next 16 con `cacheComponents`: leer `cookies()` en el layout raíz vuelve dinámica toda la app y obliga a bloquear cada segmento. Lo dice `node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md`, sección "Storing the theme in a cookie". Por eso se usa lo que esa guía recomienda, más un proxy que mantiene la cookie al día:

1. **Cookie espejo** `gd_apariencia`, con valor `"verde.120.automatica"`. No es httpOnly ni sensible. No lleva Secure, para que servidor y navegador escriban la misma cookie también en `http://localhost`.
2. **El proxy** (`src/proxy.ts`, `conApariencia`) actúa en cada **carga completa de página** con sesión usable: GET que acepta `text/html`, sin `RSC` y sin precarga.
   - Pregunta a la base con `app.fn_mi_apariencia()` y, si la cookie del navegador no coincide, la reescribe **en esa misma respuesta HTML**.
   - Así un dispositivo recoge la preferencia que se cambió en otro, y la computadora del piso vuelve siempre a la de fábrica.
   - No usa `Sec-Fetch-Dest`: cuando el service worker reenvía la navegación, llega vacío. Lo encontré en las capturas y está corregido y probado.
3. **Guion en línea en el `<head>`** (`guionApariencia()`, en el layout raíz). Corre al analizar el HTML: antes del primer pintado y antes de React.
   - Lee la cookie y pone `data-tema`, `data-apariencia` y `--k` en `<html>`, y el color de la barra del sistema (`meta theme-color`).
   - En `/entrar`, `/sin-acceso`, `/instalar`, `/recuperar-jefe` y `/e/…` ignora la cookie: siempre la de fábrica.
   - `<html>` sigue siendo estático. Lleva `suppressHydrationWarning` porque React acepta los atributos que puso el guion.
4. **`AplicadorApariencia`** (cliente, `useLayoutEffect`) reaplica al navegar sin recargar, por ejemplo al salir hacia `/entrar`, y en el remontaje de desarrollo que borra atributos.
5. Al elegir, la cookie se escribe en el navegador **y** la acción del servidor la vuelve a escribir con lo que guardó la base. Los guardados van en fila, para que el último gane. Si el deslizador se mueve mientras corre el fundido de un toque, el fundido aplica lo más reciente (era una carrera que hacía fallar a veces el E2E del jefe; corregida).

`src/lib/apariencia/apariencia.test.ts` comprueba que el guion del `<head>` y el aplicador de cliente producen lo mismo en 7 casos. El E2E "sin parpadeo" comprueba en el **HTML servido** que:

- la respuesta de `/hoy` trae `Set-Cookie: gd_apariencia=piedra.70.clara` cuando la cookie estaba vieja;
- el guion va antes de `<body>`;
- con **todo el JavaScript de `/_next/static` bloqueado** (React nunca hidrata), `/hoy` y `/censo` ya tienen el tema;
- no hay errores de hidratación.

## Contraste AA (medido sobre píxeles reales)

Lo mide `e2e/capturas-tema.spec.ts`, con `CAPTURAS_TEMA=1` y la semilla local, igual que la maqueta:

- recorre todos los textos visibles de `/hoy`, `/censo` y la ficha, a 1440 y a 390 px (Chromium; a 390 emula un iPhone 15);
- los clasifica por token de color (principal, secundario, terciario, selección, acento, rojo, naranja, verde) y por lugar (sobre fondo, sobre vidrio o sobre tarjeta);
- oculta el texto, toma la captura y busca, dentro del rectángulo **visible** de cada texto (recortado por sus ancestros y por lo que lo tapa), el píxel de fondo que da la peor razón, componiendo el alfa del texto.

Resultado completo en `docs/capturas/f1-tema-usuario/contraste.json`: **0 fallas** en 4 temas × 40/100/140 % × 3 pantallas × 2 anchos.

Peor razón por categoría, juntando los dos anchos y las tres pantallas. AA pide 4.5, o 3 para texto grande.

| Texto | Actual 40 % | Actual 100 % | Actual 140 % | Verde 40 % | Verde 100 % | Verde 140 % | Acero 40 % | Acero 100 % | Acero 140 % | Piedra 40 % | Piedra 100 % | Piedra 140 % |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Principal sobre fondo | 15.78 | 14.81 | 13.51 | 12.41 | 10.43 | 8.56 | 12.38 | 10.50 | 8.61 | 12.17 | 10.79 | 9.61 |
| Principal sobre vidrio | 15.79 | 15.76 | 15.76 | 12.54 | 11.65 | 11.09 | 12.75 | 11.84 | 11.25 | 12.34 | 11.61 | 11.19 |
| Principal sobre tarjeta | 15.92 | 15.92 | 15.92 | 13.72 | 13.72 | 13.72 | 14.04 | 14.04 | 14.04 | 13.47 | 13.47 | 13.47 |
| Secundario sobre fondo | 5.87 | 5.26 | 4.80 | 6.77 | 5.45 | 4.74 | 6.72 | 5.39 | 4.68 | 6.85 | 5.67 | 4.94 |
| Secundario sobre vidrio | 6.60 | 6.26 | 5.93 | 6.71 | 5.46 | 4.63 | 6.64 | 5.38 | 4.57 | 6.65 | 5.44 | 4.72 |
| Secundario sobre tarjeta | 5.36 | 5.36 | 5.36 | 6.94 | 6.94 | 6.94 | 7.05 | 7.05 | 7.05 | 7.00 | 7.00 | 7.00 |
| Selección de la barra lateral | 5.28 | 4.85 | 4.61 | 6.27 | 5.34 | 4.80 | 6.26 | 5.33 | 4.77 | 9.21 | 8.11 | 7.43 |
| Enlace (acento) sobre fondo | 5.16 | 4.92 | 4.74 | 6.19 | 5.32 | 4.82 | 6.12 | 5.24 | 4.74 | 6.24 | 5.49 | 5.09 |
| Enlace sobre vidrio | 5.74 | 5.50 | 5.37 | 6.63 | 5.72 | 5.23 | 6.64 | 5.69 | 5.15 | 6.67 | 5.81 | 5.26 |
| Enlace sobre tarjeta | 5.77 | 5.77 | 5.77 | 7.14 | 7.01 | 6.89 | 7.09 | 6.97 | 6.90 | 7.11 | 6.99 | 6.92 |
| Rojo sobre fondo (alergia en línea) | 5.36 | 5.33 | 5.29 | 6.23 | 5.63 | 5.34 | 6.12 | 5.58 | 5.22 | 6.15 | 5.65 | 5.30 |
| Rojo sobre tarjeta | 6.08 | 6.08 | 6.08 | 7.18 | 7.18 | 7.18 | 7.18 | 7.18 | 7.18 | 7.18 | 7.18 | 7.18 |
| Naranja sobre tarjeta | 4.87 | 4.87 | 4.87 | 4.67 | 4.67 | 4.67 | 4.67 | 4.67 | 4.67 | 4.67 | 4.67 | 4.67 |

El verde de texto no apareció en estas tres pantallas con la semilla. Calculado con los tokens:

| Tema | Verde sobre blanco | Verde sobre verde suave | Naranja sobre naranja suave |
|---|---|---|---|
| Actual | 5.41 | 4.75 | 5.65 |
| Verde institucional | 5.62 | 4.94 | 5.41 |
| Azul acero | 5.41 | 4.75 | 5.41 |
| Piedra y grafito | 5.41 | 4.75 | 5.41 |

**Qué fallaba y se corrigió durante la medición:**

- El secundario de "Actual" daba 4.32 sobre el fondo del teléfono y 3.82 al 140 %. Se oscureció a `#58585d`.
- La cabecera de la tabla daba 4.48 al 140 %. Ahora usa el secundario de vidrio (`#4c4c51`), como `.vidrio`.
- El acento sobre el resplandor caía hasta 3.8. Ahora es un azul más oscuro: `#0060c9` en Actual y `#0052b0` en los temas de color. Sigue siendo azul y el relleno de los botones no cambia.
- El resplandor del teléfono, al 140 %, quedaba detrás del encabezado: secundario 3.8, enlaces 3.9. Se adoptó la geometría del teléfono de la maqueta (`.screen .mac-amb`, al 80 %), llevada a la capa de 520 px. Ahora el resplandor fuerte vive en la esquina.

Las primeras pasadas también daban falsos bajos: tomaban el rectángulo de un texto truncado con puntos suspensivos, que pisa al vecino. La medición ahora recorta al área visible.

**Preferencias del sistema:**

- `prefers-reduced-transparency` y `prefers-contrast: more` siguen como estaban: vidrio sólido y, con más contraste, secundario igual al principal.
- Ambas reglas mandan sobre los tokens del tema: son posteriores o tienen `!important`.
- Las muestras de la pantalla Tema no llevan `backdrop-filter`.
- `prefers-reduced-motion` apaga el fundido del cambio de tema.

## Capturas (`docs/capturas/f1-tema-usuario/`)

- `app/`: `<ancho>-<tema>-<hoy|censo|ficha>.jpg` a 1440 y 390 en los 4 temas al 100 %. Además, `1440-pantalla-tema.jpg`, `390-pantalla-tema.jpg`, `1440-oscuro-actual-hoy.jpg` y `1440-oscuro-verde-hoy.jpg`.
- `maqueta/`: la escena equivalente de `modo-claro-color.html` en la misma dirección. Actual es "A" con el interruptor "Actual". Equivalencias:
  - tablero → hoy;
  - censo en tabla → censo;
  - embudo y ficha → ficha;
  - a 390, la escena "Teléfono: Hoy".
- `lado/`: app y maqueta lado a lado, 24 combinaciones.
- `contraste.json`: la medición.

Las miré todas. Fondo, resplandores, vidrio de la barra lateral, selección y sombra de tarjeta coinciden en color con la maqueta en los cuatro temas.

Lo que queda distinto es estructura de pantalla y no color:

- la maqueta enseña el tablero del jefe y la navegación por bloques;
- la tabla tiene otras columnas;
- el teléfono de la maqueta va dentro de un marco a escala.

## Diferencias deliberadas con la maqueta

- **De fábrica "Actual"**, no A: corrección del dueño.
- **Texto de enlaces más oscuro** en los temas de color (`#0052b0`) y en Actual (`#0060c9`). La maqueta usa `#0062CC` y mide sobre otras composiciones. Con las de la app, a 140 % sobre el resplandor, no pasaba. El relleno de botones sigue siendo `#0071e3`.
- **Gris secundario de Actual** sólido, `#58585d`. La maqueta deja el translúcido de iOS, que no pasa AA (3.5–4.0), y el pedido era corregirlo.
- **Teléfono:** la capa de resplandor sigue siendo de 520 px y se desplaza con la página, como en f1-acabado-visual: no hay capa fija a pantalla completa en iOS. Dentro de ella va la geometría de la maqueta.
- **Escritorio:** se adoptó la geometría de `.mac-amb`, con cuatro resplandores y uno abajo a la derecha. Solo en claro: el oscuro conserva la de antes.
- **Zona quirúrgica y neutra** (`data-ambiente="quirurgico|neutro"`): solo las usan las muestras de `/muestra`. No toman el tema y conservan su verde militar o su gris. Clínica y administrativa, que son las que usa la app, sí lo toman.
- **Miniaturas sin desenfoque:** son cuatro en pantalla y su vidrio es la base teñida.
- **Acento de la dirección** (pregunta 3 de la maqueta): no se construyó. La decisión dice "botones y enlaces siguen en azul".

## Verificación

Supabase local propio: proyecto `gd-tema`, API 59421, base 59422, carpeta de trabajo en el scratchpad con enlaces a `supabase/migrations`, `seed` y `local`. App en `E2E_PUERTO=3191`.

Todo lo de esta tabla corrió **después** de fusionar `origin/foundation` (6b1077d: navegación por bloques, recorte de fotos, 0120) en la rama.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni advertencias |
| `npm run tipos` | correcto |
| `npm run pruebas` (`vitest run --maxWorkers=3`) | 50 archivos, 563 pruebas, todas pasan (18 nuevas en `src/lib/apariencia/apariencia.test.ts`) |
| `npm run build` | correcto; `/tema`, `/mas` y las demás siguen ◐ (Partial Prerender): el cascarón estático no se perdió |
| `npm run verificar` | migraciones en orden, frontera limpia, sin secretos |
| `npm run formato:verificar` | correcto |
| `BD_LOCAL=tema npm run bd:todo` | las 37 pruebas .sql y .sh pasan, incluidas `120_adjunto_de_pendiente.sql`, `130_preferencias_apariencia.sql` y `999_guardas_globales.sql` |
| `npx playwright test e2e/tema-usuario.spec.ts --repeat-each=3` | 12/12. Antes de fusionar hubo una falla intermitente en "el jefe elige el suyo": era una carrera real (el fundido del toque pisaba el deslizador), corregida en `cliente.ts` |
| `CAPTURAS_TEMA=1 npx playwright test e2e/capturas-tema.spec.ts` | 4 pasan: capturas 1440, capturas 390, contraste (0 fallas) y "el oscuro no cambia con el tema" |
| Suite E2E completa (`npx playwright test`) | **128 pasan, 0 fallan, 33 saltadas** (las de capturas y medición, que piden su variable; `primer-arranque`, que pide base vacía; y las que ya se saltaban por diseño) |
| `npm run e2e:primer-arranque` (con `SUPABASE_WORKDIR` del stack propio) | **6 pasan, 2 saltadas**. En el registro del servidor aparecieron dos líneas `[adjuntos] falló confirmacion (42501): permission denied for table archivos` durante "piso sin semilla… agrega un estudio", que aun así pasó. No toqué `archivos` ni sus grants: `service_role` tiene `select (id, bucket, ruta)` en la base después de la corrida. Sospecho la caché de esquema de PostgREST justo tras el `db reset`; no aparece en la suite completa. Lo dejo anotado |

No verificado:

- Safari e iOS reales, donde `color-mix()` con `calc()`, View Transitions y el desenfoque pueden verse distinto.
- Firefox.
- WebKit de este contenedor, que no pinta `backdrop-filter`. Por eso el teléfono se capturó con Chromium emulando un iPhone.

## Requiere decisión

1. **Acento de enlaces más oscuro** en los temas de color y en Actual, para AA sobre el resplandor a 140 %. Si Ángel prefiere el azul de siempre, hay dos salidas: bajar el tope de intensidad a ~120 % o dejar el enlace igual que antes en Actual.
2. **Zona quirúrgica:** cuando existan sus pantallas, ¿toma el tema de la persona o conserva su verde militar?
3. **Dónde vive "Tema" para el jefe:** quedó en Configuración › "Tu cuenta". No se agregó a la lista de la barra lateral de Configuración, porque `/tema` es del piso (sirve a todos) y la barra marcaría mal la sección activa.
4. **Un cambio hecho en otro dispositivo** se ve en la siguiente carga completa: abrir la app o recargar. No llega en vivo a una pestaña ya abierta. Si se quiere en vivo, el vigilante de sesión podría consultarlo.
5. **Los avisos de la computadora del piso** siguen sin tema propio: de fábrica para todos, como pide la decisión.
