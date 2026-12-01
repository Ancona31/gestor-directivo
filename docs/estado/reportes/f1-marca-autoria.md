# f1-marca-autoria: marca de autoría y nombre «Argus»

Rama local `f1-marca-autoria`, creada desde `foundation` (fusión con `--ff-only` hasta 3b05039). No hay migraciones.

Durante el trabajo, el dueño hizo dos ajustes por medio del coordinador:

- la app se llama **Argus**;
- el nombre de producto que ve el usuario pasa a «Argus» en todos lados.

La marca queda así: **«Argus V1 · by Dr. Ancona · TyO»**.

## Un solo lugar: `src/lib/marca.ts`

- `MARCA = { nombre: "Argus", version: "V1", firma: "by Dr. Ancona · TyO" }`.
- `NOMBRE_PRODUCTO` es el nombre que usan los títulos, el manifest, los encabezados y WebAuthn.
- `TEXTO_MARCA` es la marca completa.
- **`pieDocumentoMarca()`** devuelve el renglón listo para el pie del PDF impreso. El escritor del PDF debe tomarlo de aquí; esta rama no toca el PDF.

## Dónde aparece la marca

El componente es `MarcaAutoria` (`src/componentes/ui/MarcaAutoria.tsx`, se exporta desde `@/componentes/ui`). Tiene tres lugares:

| Lugar | Dónde | Cómo |
|---|---|---|
| `lateral` | Escritorio y tableta: al fondo de la barra lateral (`BarraLateralBloques`), debajo de la persona. Sale en el piso del personal, en Inicio del jefe y en Configuración | `<p>` dentro del `nav`, de una línea y truncado |
| `contenido` | Teléfono: al final del contenido de las pantallas con `MarcoBloques` (Hoy, Censo, Más, Tablero y todas las de Configuración), después del último elemento. Se oculta desde 768 px | `<footer>` de 28 px. El marco le cede 28 px de su relleno inferior, así que el alto total no cambia. Los embudos y formularios (`/censo/[estancia]/*`, Ingresar, Entrega) no usan `MarcoBloques` y no la llevan |
| `entrada` | `/entrar` y las pantallas de cuenta que usan `MarcoCuenta` (recuperar, nueva, segundo factor, verificar, instalar, `/instalar/[token]`, recuperar-jefe), `/sin-acceso`, `/elige-nombre` (adonde lleva el canje de un enlace sin nombre), `/desbloquear` y `/proteger` | `<footer>` al pie, centrado, con `pb-[max(0.75rem, safe-area-inset-bottom)]`. Sube 28 px sobre el relleno inferior de la pantalla. En `/entrar` y `MarcoCuenta`, el lienzo con ambiente se pasó a un `div` envolvente para que la marca quede sobre el mismo fondo |

Estilo:

- `text-texto-terciario/70` (token terciario al 70 %), 11/14 px;
- sin caja ni ícono;
- `select-none` y `pointer-events-none`;
- sin `aria-hidden`, así que se lee como texto normal;
- `translate="no"`.

En la barra lateral lleva además `texto-sobre-vidrio`, igual que sus vecinos.

La marca no aparece en el PDF ni en `/muestra`, que usa el `MarcoApp` viejo.

## Nombre de producto «Argus»: qué cambié y qué dejé

Cambié lo siguiente. Todo toma el valor de la constante, salvo lo marcado.

- **Títulos de pestaña.** El layout raíz usa `title: { default: NOMBRE_PRODUCTO, template: "%s · " + NOMBRE_PRODUCTO }`. En las 58 páginas que decían «X · Gestor Directivo» quité el sufijo, y ahora dicen «Censo · Argus», «Accesos · Jefatura · Argus», etc. Eso incluye `/muestra*` y `/dispositivo`.
- **`applicationName` y `appleWebApp.title`** (antes «Gestor»), en el layout.
- **Manifest de la PWA**: `name` y `short_name` pasan a «Argus» (antes «Gestor Directivo» y «Gestor»).
- **Portada `/`**: el `<h1>`.
- **Barra lateral**: el nombre y las iniciales de respaldo cuando aún no se sabe el servicio.
- **`muestra/navegacion.ts`**: `NOMBRE_APP`.
- **`webauthn-config.ts`**: `rpName`, que es el nombre que el sistema muestra al guardar una passkey. Las passkeys existentes no se afectan, porque dependen del `rpID`, no del nombre.
- **`public/sin-conexion.html`**: el título y el texto, a mano, porque es HTML estático. Subí el caché del service worker a `gestor-sin-conexion-v2` (`public/sw.js`) para que los teléfonos ya instalados reciban la página nueva.

Dejé lo siguiente sin cambiar:

- **El repositorio, el paquete npm, las rutas, las tablas, las variables, los nombres de caché `gestor-*` y los iconos**, como se pidió.
- **`src/lib/pdf/DocumentoPDF.tsx`** (`creator` y `producer` = «Gestor Directivo»): es el terreno del escritor del PDF. Debe pasarlo a `NOMBRE_PRODUCTO` cuando ponga el pie con `pieDocumentoMarca()`.
- **Las plantillas de mensajería en `supabase/migrations/0010_mensajeria.sql`** («Mensaje de prueba del Gestor Directivo…», «…en el Gestor Directivo…»): cambiarlas requiere una migración nueva, y este encargo es sin migraciones. La prueba `worker/pruebas/despacho.test.ts` depende de ese texto.
- **Los textos del worker** (`worker/src/telegram-entrada.ts`, «tu ficha del Gestor Directivo»): es otro paquete y no puede importar la constante. Conviene cambiarlo junto con la migración anterior para que sean coherentes.
- **Documentación y comentarios** (`README.md`, `CLAUDE.md`, `AVISOS-DE-TERCEROS.md`, los comentarios de `globals.css`, `ui/index.ts` y `sw.js`): son internos y no los ve el usuario.

Ninguna prueba dependía del nombre.

## Verificación

| Comprobación | Resultado |
|---|---|
| `npm run lint`, `npm run tipos`, `npm run formato:verificar` | ✓ |
| `npx vitest run --maxWorkers=3` | 66 archivos, 718 pruebas ✓ |
| `npm run build` | ✓ |
| `npm run verificar` | ✓ |
| E2E (Chromium, y WebKit dentro de `navegacion-inmediata` y `censo-contraido`): `navegacion-bloques`, `navegacion-inmediata`, `censo-pantallas`, `censo-pantallas-2`, `censo-contraido`, `censo-adjuntos`, `jefatura`, `acceso`, `acceso-seguridad`, `primer-arranque`, `historial-pendientes`, `humo`, `tema-usuario`, `residentes-guardias`, `antiguedad-alerta` | 94 ✓, 11 omitidas, 1 ✘ en la primera corrida |
| La que falló | `acceso-seguridad.spec.ts:116`: esperaba `/desbloquear` tras envejecer la sesión y quedó en `/hoy`, con 3 workers en paralelo. No tiene relación con la marca: no busca texto ni toca el pie. Repetí el archivo completo 3 veces seguidas: **21/21 ✓** |

**Alto sin cambios.** Medí `scrollHeight` en 390×844 con WebKit (`e2e/capturas-marca-autoria.spec.ts`, `MARCA_MEDICION`) en dos versiones: una compilación de `foundation` sin la marca y esta rama. Las pantallas medidas fueron:

- entrar, recuperar, sin-acceso y elige-nombre;
- Hoy, Censo y Más del residente;
- Tablero y Configuración del jefe.

Los resultados:

- Las 18 mediciones dan **el mismo alto** en las dos versiones: las que cabían (844) siguen cabiendo.
- La barra de pestañas fija sigue en el mismo lugar (`top` = 768).
- Una sola diferencia, el tablero del jefe en claro, vino de la corrida de `foundation`: midió antes de que cargara el tablero (844 contra 1483). En oscuro, las dos versiones dan 1483.

**Capturas** en `docs/capturas/f1-marca-autoria/`:

- 390 (WebKit) y 1440 (Chromium), en claro y oscuro;
- las versiones `-final` muestran el fondo de la pantalla ya desplazada;
- `variantes/` tiene el pie de la barra lateral en los 4 temas (Actual, Verde, Acero, Piedra) × los 3 niveles de efectos (completo, ligero, mínimo) × claro y oscuro.

En todas, la marca se lee si se busca y no compite con el contenido. En el teléfono queda justo encima de la barra de pestañas, dentro del desvanecido de la barra.

**Entorno.** Supabase propio `gd-marca` (API 59121, base 59122, carpeta propia en el scratchpad) con la semilla. App en `E2E_PUERTO=3401`. Al terminar, lo detuve por nombre (`--project-id gd-marca`).

**Disco.** El disco del contenedor se llenó una vez durante la medición. Repetí la medición y todas las corridas posteriores, y `git status` no muestra archivos truncados.
