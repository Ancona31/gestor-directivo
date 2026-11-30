# f1-navegacion-bloques: navegación por bloques y tablero del servicio

Rama `f1-navegacion-bloques` (desde `origin/foundation` 2cf3013). Fuente: maqueta aprobada `docs/maquetas/navegacion-bloques.html` y las respuestas de Ángel en `docs/decisiones/2026-11-30-navegacion-por-bloques.md`. Tokens y acabado: los de `f1-acabado-visual`; no se inventaron estilos nuevos fuera de las medidas de la maqueta.

**Sin SQL.** No hizo falta migración ni función nueva: el tablero reutiliza `app.hoy_en_el_piso()`, `app.censo_del_dia()`, `app.pines_bloqueados()`, la tabla `entregas_guardia` (0093, ya con `grant select` a `authenticated` y RLS por servicio y ámbito) y las lecturas de jefatura. `src/tipos/bd.ts` no cambia.

## Qué se construyó

### Marco por bloques (`src/componentes/navegacion/`)
- `MarcoBloques`: una pieza para todos los tamaños. Escritorio y tableta: barra lateral de vidrio (232 px, radio 22, vidrio al 40 % como `.glass` de esta maqueta) con el servicio arriba, los destinos de la vista activa y, al fondo, el engrane de Configuración (solo el jefe) y la persona. Teléfono: pestañas del bloque y, para el jefe, la píldora de bloque.
- `BarraSuperior` (solo el jefe, ≥ 768 px): "Inicio" aparte a la izquierda, selector de bloques al centro, fecha a la derecha. Es la única barra fija del escritorio del jefe; el borde de desplazamiento aparece detrás al bajar (se anima solo la opacidad).
- `PildoraBloque` (teléfono del jefe): píldora con el bloque actual; abre un menú (Popover de la app) con Inicio, los bloques que existen y Configuración, palomita a la derecha como la maqueta. Teclado: flechas, Inicio/Fin, Escape.
- `src/lib/navegacion/bloques.ts`: **agregar un bloque es declararlo en `BLOQUES`** (etiqueta, ícono, destinos de la barra, pestañas del teléfono y rutas). Hoy solo existe Piso: Hoy en el piso, Censo, Ingresar, Entrega de guardia; pestañas Hoy · Censo · Ingresar · Más.
- `Pantalla` lee un contexto del marco: en escritorio del jefe su barra deja de ser fija (no se apilan dos capas de vidrio) y en el teléfono del jefe la píldora va a la izquierda de su barra.

### Inicio del jefe = Tablero del servicio (`/jefatura`)
Aterrizaje tras entrar, instalar o recuperar el acceso (las redirecciones ya apuntaban a `/jefatura`).
- Protagonista: ocupación (ocupadas / camas censables, barra, sobreocupación, en espera de cama, en otro servicio) y graves (cifra roja, cama y nombre, "Ver en Hoy en el piso").
- Tarjetas: pendientes del piso por tipo (con cifra primero, los fijos en cero atenuados), última entrega de guardia (quién entregó a quién, cuándo, pacientes, secciones; la anterior abajo), carga por tratante (barras, graves por médico, pacientes sin tratante) y avisos de acceso con sus acciones: **Revisar** (dispositivo nuevo → Dispositivos y lo marca leído), **Desbloquear** (PIN bloqueado: `fn_desbloquear_pin`, lo mismo que la ficha) y **Listo** (marca leído). Los PIN bloqueados sin aviso pendiente también salen.
- "Cirugías de hoy" no se muestra (oculta hasta que exista Quirófano). Cada tarjeta enlaza a su destino.
- Estados vacíos: sin camas censables ("Registrar camas" e "Ingresar paciente"), "Ningún paciente grave.", "Aún no se ha entregado ninguna guardia en este servicio.", "Sin pacientes con médico tratante asignado.", "Sin avisos…".
- Teléfono: la versión compacta de la maqueta (ocupación, graves, renglones a Pendientes, Entrega y Avisos).
- Reglas puras en `src/lib/dominio/tablero.ts` con pruebas (`tablero.test.ts`).

### Configuración (engrane al fondo, en cualquier bloque)
- `/jefatura/configuracion` (Resumen): Personas y turnos (Plantilla, Rol, Turnos), Servicio, Seguridad (Accesos, Dispositivos, en naranja si piden atención) y "Salir de la jefatura".
- Barra lateral: "Volver a <bloque>" (recuerda la última pantalla de trabajo de la pestaña, en sessionStorage; si no hay, Piso → /hoy), Resumen, Plantilla, Rol, Turnos, Servicio, Accesos y Dispositivos con sus cifras. El engrane muestra el número de avisos de acceso.
- Plantilla, Rol, Turnos y Servicio son las mismas pantallas; solo cambió el marco.
- **Accesos (nuevo, `/jefatura/accesos`)**: avisos de acceso con sus acciones, el personal con el estado de su acceso (PIN bloqueado, activo, sin entrar, sin enlace; último acceso, fin de rotación) que abre su ficha en la plantilla, y el renglón "Dispositivos con acceso". Los avisos que no son de acceso (alta de un paciente) se ven aquí con "Listo" y ya no van al tablero ni al engrane.
- **Dispositivos (`/jefatura/dispositivos`)**: la pantalla que antes vivía en `/jefatura/accesos`, sin cambios (salvo quitar su botón "Jefatura").

### Médicos y residentes
- Sin selector de bloques, sin Inicio ni Configuración. Escritorio: barra lateral de Piso. Teléfono: Hoy · Censo · Ingresar · Más.
- `/mas` (nueva ruta del personal): Entrega de guardia, Mi acceso (dispositivo propio) y Cerrar sesión.
- Las rutas `/jefatura/*` les responden con la entrada del jefe (proxy, sin cambios); la E2E lo comprueba.

### Un clic al piso desde cualquier pantalla
- Desde Inicio: la barra lateral lleva los destinos de Piso (ver decisión 2) y las tarjetas enlazan a Hoy, Censo y Entrega.
- Desde cualquier pantalla del jefe: el selector "Piso" de la barra superior (→ Hoy en el piso).
- Atajos: **Ctrl/⌘ 1–4** → Hoy, Censo, Ingresar, Entrega de guardia desde cualquier pantalla (antes el 4 era Jefatura); **Ctrl/⌘ ,** → Configuración (jefe). Los atajos van en `aria-keyshortcuts` y en el `title` de cada renglón.

## Decisiones tomadas

1. **Selector con un solo bloque: píldora única "Piso".** Conserva la composición aprobada (Inicio a la izquierda, selector al centro, fecha a la derecha), dice en qué bloque está el jefe y es el clic directo a Hoy en el piso desde Configuración. Omitirlo dejaba la barra con un hueco en el centro.
2. **Barra lateral de Inicio con los destinos de Piso** en lugar de la pista "Elige un bloque arriba…". Con un solo bloque la pista no aporta y así Hoy, Censo e Ingresar quedan a un clic desde el tablero (el defecto original). Con dos bloques o más vuelve la pista de la maqueta (está en el código).
3. **Rutas**: se conservan todas. `/jefatura` cambia de contenido (tablero); `/jefatura/accesos` pasa a ser Accesos y lo que tenía (Dispositivos) se mueve a `/jefatura/dispositivos`, con un renglón directo desde Accesos. Ningún enlace generado (enlaces personales `/e/…`, instalación, recuperación) apunta a esas rutas.
4. **"Cerrar sesión" del teléfono** para el personal = bloquear el dispositivo (como "Bloquear ahora"): se vuelve a entrar con huella, cara o PIN sin gastar el enlace (máximo 2 dispositivos). El jefe sí sale de su cuenta.
5. **Ambiente**: azul en todo (clínico en Piso, administrativo —también azul tras el acabado— en Inicio y Configuración).

## Diferencias deliberadas con la maqueta

- Sin semáforos de ventana (`.lights`): son el marco de macOS de la maqueta, no de la app.
- Bajo el nombre del servicio va "Datos de prueba · Jefatura" (aviso de datos ficticios) en lugar de "Piso 3 · Jefatura"; el nombre del servicio puede ocupar dos líneas.
- Inicio en la barra lateral lleva los destinos de Piso (decisión 2).
- Sin avatar arriba a la derecha en el teléfono: la barra de *Hoy* ya lleva Mi acceso y "Entregar"; no cabía sin apretar el título colapsado.
- Renglones en cero del tablero en gris secundario (AA) y no en `--label3`.
- Títulos de los avisos: los de la base ("X registró un dispositivo nuevo"), no "Dispositivo nuevo".
- En la tarjeta de ocupación no sale "(0 de 3 no censables)": la lectura de ocupación no da las camas no censables.
- *Hoy en el piso* y *Censo* conservan su propia composición (sus maquetas aprobadas): en escritorio, el botón "Entregar guardia" va en la fila de arriba del título y no a su altura.
- La barra lateral en escritorio ya no muestra "Ctrl 1…" a la vista (la maqueta no lo trae); queda en `title` y `aria-keyshortcuts`.
- WebKit de este contenedor no pinta `backdrop-filter` (capturas de 390 px sin desenfoque), igual que en el reporte de acabado.

## Rendimiento y accesibilidad

- Ninguna capa de vidrio nueva por pantalla: barra lateral, barra superior (dos píldoras) y pestañas; en el escritorio del jefe la barra de la Pantalla deja de ser fija, así que hay una sola barra con borde de desplazamiento. Ningún `backdrop-filter` se anima. `resorte-compositor.ts` y `[data-moviendo] .vidrio` intactos.
- La barra de herramientas del censo (pegajosa) se acomoda bajo la barra superior del jefe (`--alto-barra-superior`).
- Foco visible del sistema en todos los controles; `aria-current` en el destino, el bloque y Inicio; menú con roles `menu`/`menuitem`; "Saltar al contenido" se conserva.

## Capturas (`docs/capturas/f1-navegacion-bloques/`)

`app/`, `maqueta/` y `lado-a-lado/` (app a la izquierda, maqueta a la derecha), 1440 (Chromium) y 390 (WebKit, iPhone 15), claro y oscuro: tablero, Piso (Hoy), Configuración; teléfono: médico en Hoy, jefe con el menú de bloque abierto y tablero del jefe. Además `app/` trae censo y Hoy del médico en escritorio y "Más" del médico. Las toma `e2e/capturas-navegacion.spec.ts` (solo con `CAPTURAS_NAVEGACION=1` y la semilla local). Revisadas: la diferencia restante es de contenido (otros datos, sin "Cirugías de hoy", bloques ocultos) y lo listado arriba.

## Verificación

Supabase local propio: proyecto `gd-navegacion`, API 57321, base 57322, carpeta de trabajo fuera del repo; app en `E2E_PUERTO=3188`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni advertencias |
| `npm run tipos` | correcto |
| `npm run pruebas` (`--maxWorkers=3`) | 48 archivos, 529 pruebas, todas pasan |
| `npm run build` | correcto |
| `npm run verificar` | migraciones en orden, frontera limpia, sin secretos |
| `npm run formato:verificar` (base `origin/foundation`) | correcto |
| `npx playwright test` (suite completa, 3 trabajadores) | **114 pasan, 0 fallan, 29 saltadas** (las de capturas y las que piden variables, por diseño). En la primera corrida falló 1 (la E2E nueva de atajos: había dos engranes en el DOM durante la navegación, el de la pantalla anterior oculto); se corrigió el selector y la corrida completa siguiente quedó en verde |
| `npm run e2e:primer-arranque` | 6 pasan, 2 saltadas (las de "sin INSTALACION_CODIGO", por diseño). El jefe recién instalado cae en el tablero con estado vacío (aserciones nuevas) |
| `CAPTURAS_NAVEGACION=1 npx playwright test e2e/capturas-navegacion.spec.ts` | 4 pasan |
| `BD_LOCAL=navegacion npm run bd:todo` | no corrió: no hay cambios de SQL |

E2E nuevas (`e2e/navegacion-bloques.spec.ts`): aterrizaje del jefe con estado vacío; bloques y destinos (solo Piso visible, un clic desde Inicio, atajos Ctrl 1/2/,); engrane → Configuración → Plantilla → "Volver a Piso" → Accesos → Dispositivos; médico sin selector, Inicio ni engrane, y `/jefatura`, `/jefatura/configuracion` y `/jefatura/accesos` lo mandan a la entrada; teléfono del jefe (píldora, menú, pestañas por bloque, sin pestañas en Inicio y Configuración) y del médico (Hoy · Censo · Ingresar · Más, sin píldora). Se ajustaron `jefatura.spec.ts` y `censo-pantallas.spec.ts` al nuevo lugar de las cosas.

No se verificó en Safari ni en un iPhone real.

## Requiere decisión

1. **Desde Configuración, Censo e Ingresar quedan a dos clics** (Piso → destino, o "Volver a Piso") o a un atajo (Ctrl 2/3). Hoy en el piso sí está a un clic. Para dejarlos a uno habría que poner los destinos de Piso también en la barra de Configuración, que la maqueta no trae. ¿Se agregan?
2. **"Cerrar sesión" del personal = bloquear** (decisión 4). ¿O debe cerrar el dispositivo de verdad (hay que volver a abrir el enlace)?
3. **Avisos de alta de paciente** (`egreso_alta`): ya no salen en el tablero ni en el engrane; solo en Accesos. ¿Van en otro lugar (Hoy en el piso, Administrativo)?
4. **Mientras carga una pantalla del piso, el marco aún no sabe que es el jefe** (barra sin engrane ni barra superior por un instante). Se ve como un parpadeo breve en conexiones lentas. Se puede resolver leyendo la cuenta antes del contenido, a costa de una consulta más fuera del streaming.
5. **Avatar del teléfono** de la maqueta (arriba a la derecha): no se puso (ver diferencias). ¿Lo quieres, y que abra "Más"?
