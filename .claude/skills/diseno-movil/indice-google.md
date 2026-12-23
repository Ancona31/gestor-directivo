# Índice de Google (Android y Material Design 3)

Verificado el 22-dic-2026. Hay dos sitios oficiales y se complementan:

- **Android** dice cómo se comporta una app en el teléfono. Se lee siempre: `node scripts/leer-guia.mjs android <ruta>`.
- **Material 3** detalla cada componente. Su página se arma con JavaScript, así que el guion la abre con el Playwright del repo: `node scripts/leer-guia.mjs material <ruta>`. Necesita las dependencias instaladas (`node_modules`). Si no abre por eso o porque la red de la sesión bloquea el sitio, usa la página de Android del mismo componente y di que Material no se consultó.

## Android: `design/ui/mobile/guides/…`

**Siempre, al diseñar una pantalla entera:** `foundations/translate-designs` · `layout-and-content/edge-to-edge` · `foundations/accessibility` · `patterns/predictive-back`

| Vas a hacer | Abre |
| --- | --- |
| Acomodo propio | `layout-and-content/layout-basics`, `layout-and-content/app-anatomy` |
| Color y estilo de las barras del sistema | `foundations/system-bars` |
| Navegación principal | `layout-and-content/layout-and-nav-patterns` |
| Otros anchos, plegables, tableta | `layout-and-content/adapt-layout`, `layout-and-content/postures-and-orientation`, `layout-and-content/canonical-layouts` |
| Orden, márgenes y medidas | `layout-and-content/content-structure`, `layout-and-content/grids-and-units` |
| Color y tema | `styles/color`, `styles/themes` |
| Notificaciones | `home-screen/notifications` |
| Widgets | `widgets`, `widgets/layouts`, `widgets/sizing`, `widgets/style` |
| Ajustes, ayuda, entrada con huella | `patterns/settings`, `patterns/help-content`, `patterns/passkeys` |
| Revisión final | `docs/quality-guidelines/core-app-quality`, `docs/quality-guidelines/adaptive-app-quality` (rutas completas, sin el prefijo de arriba) |

## Componentes

La página de Android está en `develop/ui/compose/components/<android>`; el guion le quita el código, que es de Compose y aquí no se usa. La de Material, en `components/<material>/guidelines`; también hay `overview`, `specs` y `accessibility`.

| Componente | `<android>` | `<material>` |
| --- | --- | --- |
| Barra de navegación (abajo) | `navigation-bar` | `navigation-bar` |
| Riel de navegación (a un lado) | `navigation-rail` | `navigation-rail` |
| Barra superior | `app-bars` | `app-bars` |
| Barra de herramientas | `floating-toolbar` | `toolbars` |
| Pestañas | `tabs` | `tabs` |
| Botones | `button`, `icon-button`, `button-group` | `buttons`, `icon-buttons`, `button-groups` |
| Botón flotante | `fab` | `floating-action-button` |
| Lista | sin página propia | `lists` |
| Tarjeta | `card` | `cards` |
| Hoja inferior | `bottom-sheets` | `bottom-sheets` |
| Diálogo | `dialog` | `dialogs` |
| Menú | `menu` | `menus` |
| Campo de texto | sin página propia | `text-fields` |
| Casilla, opción, interruptor | `checkbox`, `radio-button`, `switch` | `checkbox`, `radio-button`, `switch` |
| Chip | `chip` | `chips` |
| Fecha y hora | `datepickers`, `time-pickers` | `date-pickers`, `time-pickers` |
| Búsqueda | `search-bar` | `search` |
| Aviso breve | `snackbar` | `snackbar` |
| Progreso | `progress`, `loading-indicator` | `progress-indicators`, `loading-indicator` |
| Contador sobre un ícono | `badges` | `badges` |

## Material: bases

`foundations/designing/structure` (tamaños al tacto) · `foundations/designing/color-contrast` · `foundations/designing/flow` · `foundations/layout/layout-overview/overview` · `foundations/layout/layout-overview/adaptive-design` · `foundations/layout/scaffold/panes` · `foundations/interaction/states/overview` · `foundations/content-design/overview` · `styles/color/system/overview` · `styles/typography/overview` · `styles/elevation/overview` · `styles/motion/overview/how-it-works` · `styles/icons/overview`
