# C4 · Configuración y navegación: correcciones del 2 de diciembre

Rama `c4-configuracion-correcciones` (desde `origin/foundation` 2d68183). Puntos 31, 32, 33, 34 y 36 de
`docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md`. Sin migraciones ni SQL.

## 31 · Residentes: sin scroll interno en las tablas de guardia

- **Causa real:** cada tabla por guardia (`TablaDatos` con `altoMaximo="none"`) seguía siendo un
  contenedor `overflow-auto overscroll-contain`. La tabla mide 1 px más que su caja (bordes de la
  última fila), así que cada tabla tenía 1 px de scroll vertical propio: la rueda se lo comía y, con
  `overscroll-contain`, no pasaba a la página. Medido con la demo: `scrollHeight` 203 / `clientHeight`
  202 en las cuatro tablas; con la rueda encima, `window.scrollY` se quedaba en 0.
- **Cambio:** `TablaDatos` con `altoMaximo="none"` usa `overflow-x-auto overflow-y-hidden
  overscroll-x-contain` y no pone `maxHeight`: solo el scroll de la página; si no cabe a lo ancho,
  se desplaza en horizontal sin capturar el vertical. Las tablas con alto máximo (censo, médicos de
  base, egresos) no cambian.
- **Prueba:** e2e `31: las tablas de residentes por guardia no tienen scroll vertical propio`
  (`overflowY = hidden`, la rueda sobre la tabla mueve la página y la tabla queda en `scrollTop 0`).

## 32 · «Agregar ausencia» traba la aplicación

- **Reproducción** (build de producción + Supabase local con la demo): desde la ficha del residente
  (enlace «Registrar ausencia…») el flujo funciona. Desde **Configuración → Guardias → «Registrar
  ausencia…»** → «¿Quién se ausenta?» → elegir un residente, la página del embudo aparece pero **no
  responde a ningún toque**: queda un `<dialog>` modal abierto (vacío y oculto) y toda la página
  está inerte.
- **Causa real:** elegir a la persona cierra la tarjeta (`Pregunta` → `Modal` → `TarjetaModal`) y
  navega en el mismo instante. Next 16 conserva la ruta anterior oculta con `<Activity>` y al
  ocultarla corre las limpiezas de los efectos: el resorte de salida se detiene y su `alReposo`,
  que era lo único que llamaba `dialog.close()`, nunca llega. Un `<dialog>` abierto con
  `showModal()` deja inerte el resto del documento, aunque esté dentro de un subárbol oculto.
  `EmbudoGuiado` ya tenía la defensa; `TarjetaModal`, `Hoja` y `useDialogo` (HojaAcciones,
  recorte de documentos) no: en `useDialogo` la limpieza cancelaba el temporizador que cerraba.
- **Cambio:** en los tres, una limpieza de `useLayoutEffect` que cierra el `<dialog>` si sigue
  abierto (al ocultarse la ruta o desmontarse a media salida); si la ruta vuelve a mostrarse con el
  diálogo abierto, el efecto de apertura lo reabre. De paso, el botón final del embudo dice «Volver a
  Residentes» / «Volver a Médicos de base» (antes «Volver a la plantilla» para ambos).
- **Médicos de base:** su flujo (ficha → enlace) no pasaba por la tarjeta y no tenía el defecto;
  queda cubierto por la misma prueba. El arreglo es del componente compartido, así que cubre cualquier
  otra tarjeta u hoja que se cierre a la vez que se navega.
- **Pruebas:** e2e `32: «Registrar ausencia…» desde Guardias no traba la app` (elige, comprueba que
  no queda ningún `<dialog>` abierto, recorre el embudo con clics reales, guarda, vuelve a Guardias y
  la tarjeta se abre otra vez) y `32: la ausencia desde la ficha de un residente y de un médico de
  base`. Contra el build anterior al arreglo, la primera falla (diálogo abierto).

## 33 · «Alta de un paciente… egresó por alta» en Accesos

- **Causa real:** no es un componente que se cuela: es el aviso automático `egreso_alta` (0083, lo
  pidió Ángel el 30-nov en `2026-11-30-acceso.md`). Al hacer la navegación por bloques se sacó del
  tablero y del engrane y se dejó, como pregunta abierta, en «Otros avisos» de Accesos
  (`f1-navegacion-bloques.md`, pregunta 3).
- **Cambio:** es un aviso legítimo del servicio, así que vive en el **tablero del jefe** (`/jefatura`),
  tarjeta «Altas recientes» con su número, enlace al Censo y «Listo» por aviso; solo aparece si hay
  altas sin leer, en escritorio y en teléfono. Accesos ya no lo muestra. No cuenta en el número del
  engrane (sigue siendo solo de acceso).
- **Prueba:** e2e `33: el aviso de alta de un paciente va en el tablero, no en Accesos` (crea el aviso
  con `app.fn_notificar`, lo ve en el tablero, no en Accesos, y «Listo» lo marca leído). Se ajustó el
  simulacro de `datos-tablero.test.tsx` (le faltaba `otros`).

## 34 · Botón de regresar en la app instalada

- **Cambio:** `padreDeRuta(ruta)` en `src/lib/navegacion/bloques.ts` da el padre lógico por la ruta
  (no por el historial, así funciona con un enlace directo o tras recargar). `MarcoBloques` lo pone en
  su contexto y `Pantalla` lo pinta como «‹ Padre» (flecha + nombre, el botón de vidrio que ya
  existía, 36 px con área táctil de 44 px) cuando la pantalla no trae su propio `volver`.
  - Destinos de Configuración (Médicos de base, Residentes, Guardias, Rol, Turnos, Servicio,
    Accesos, Dispositivos) → «‹ Configuración». Solo en teléfono/ventana angosta: en escritorio la
    barra lateral ya los lista con «Volver a Inicio» y no hay migas como patrón en la app.
  - Lo que cuelga de un destino (p. ej. `/jefatura/residentes/alta`) → ese destino, en todos los
    tamaños. Pendientes más antiguos → «‹ Inicio» (ya lo tenía).
  - Raíces sin volver: Inicio, Configuración (tienen la píldora de bloque), Hoy, Censo y Más (tienen
    sus pestañas). Los embudos conservan su «Cancelar».
- En el teléfono del jefe, en las pantallas interiores el botón de volver ocupa el lugar de la
  píldora de bloque (como iOS); la píldora sigue en Configuración e Inicio.
- No se tocó el contenido de Hoy, Censo, Ingreso ni Entrega.
- **Pruebas:** vitest de `padreDeRuta` (raíces, cada destino, subrutas, consulta y barra final) y e2e
  `34: las pantallas interiores tienen «‹ Configuración», también por enlace directo` + comprobación de
  escritorio en la prueba 31.

## 36 · La portada

- **Causa real:** `/` era una página fija («Plataforma en construcción») y es el `start_url` de la
  PWA, así que la app instalada abría ahí sin forma de entrar.
- **Cambio:** el proxy resuelve `/` con `destinoDePortada` (`src/lib/acceso/canje.ts`): jefe vigente
  → `/jefatura`; cuenta a la que le falta el segundo factor → ese paso; dispositivo con sesión usable →
  lo mismo que tras canjear su enlace (`/hoy` el personal; si está bloqueado, el proxy lo manda después
  a desbloquear); sin sesión → `/entrar` (que ya explica que el personal usa su enlace). Solo lee: no
  marca actividad. Sin Supabase configurado, también a `/entrar`. `page.tsx` queda como respaldo con
  `redirect("/entrar")`. El `start_url` del manifiesto se deja en `/` (el destino depende del rol);
  el service worker no guarda navegaciones, así que no sirve una portada vieja.
- **Pruebas:** vitest de `destinoDePortada`; e2e `36: la portada` (anónimo → entrar, jefe → tablero,
  residente con su enlace → Hoy). `humo.spec.ts` y `scripts/humo.mjs` esperan ahora 303 → `/entrar`.

## Decisiones tomadas sin preguntar

1. Altas de pacientes en el tablero del jefe (tarjeta propia, sin contar en el engrane).
2. En escritorio, los destinos de Configuración no repiten el botón de volver (barra lateral visible);
   en teléfono y ventanas angostas, sí. No se inventaron migas.
3. Configuración (resumen) no lleva volver: es raíz de su vista y tiene la píldora.
4. Sin sesión, la portada va a `/entrar` (como pide el encargo), no a `/sin-acceso`.

## Verificación (resultados reales)

Supabase propio: proyecto `gd-c4config` (API 56421, base 56422) con su carpeta en mi scratchpad;
app de e2e en `E2E_PUERTO=3412`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=3` | 79 archivos, 838 pruebas, todas pasan |
| `BASE_REF=origin/foundation npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `bd:todo` | no aplica (no se tocó SQL) |
| e2e: configuracion-correcciones, humo, navegacion-bloques, jefatura, residentes-guardias, acceso, acceso-seguridad, encabezado-telefono, navegacion-inmediata, tema-usuario | 65 pasan, 1 omitida (por diseño) |
| e2e de diálogos/tarjetas: censo-cambiar-estado, salidas, censo-pantallas, opciones-un-toque, movimiento-limpio | 30 pasan, 4 omitidas (por diseño) |
| configuracion-correcciones contra el build ANTERIOR al arreglo | las 6 fallan (confirma que detectan los defectos) |

## Capturas

`docs/capturas/c4-configuracion-correcciones/` (`CAPTURAS_C4=1`, demo sembrada): 390 px de
Residentes, Accesos, Guardias con «‹ Configuración», «¿Quién se ausenta?», el embudo de la ausencia,
la revisión, «Ausencia guardada», Guardias tras guardar y el tablero con «Altas recientes»; 1440 px de
Residentes, Accesos y el tablero. Revisadas.
