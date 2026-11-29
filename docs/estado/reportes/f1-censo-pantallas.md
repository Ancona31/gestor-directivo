# f1-censo-pantallas: Hoy en el piso, censo y ficha simplificada (pantallas reales)

Rama `f1-censo-pantallas`, creada desde `foundation` (ba3e44c). Las pantallas leen y escriben contra Supabase con la lógica de servidor que ya existía (`app.hoy_en_el_piso()`, `app.censo_del_dia()` y los envoltorios de `src/lib/datos/censo/`). Ninguna regla se reescribió. Solo hay datos ficticios. Commits locales; no hice push ni merge.

## Qué se entregó

### 1. Hoy en el piso (`/hoy`)

Es la pantalla de entrada del personal: `/inicio` redirige ahí al dispositivo "personal" que ya tiene nombre. El jefe también la ve.

- **Prioritarios:** los graves, con la única cifra roja de la pantalla.
- **Cómo va la guardia (desde las 07:00):**
  - ingresos: total, con pendientes y sin cama;
  - cirugías de hoy: programadas, realizadas, suspendidas y por operar, con lo que el servidor ya da.
  - Cada cifra se toca y abre su lista.
- **Pendientes del piso por tipo:**
  - un renglón por grupo, con su cifra; los que están en cero van atenuados al final;
  - al tocar un grupo se abre una tarjeta modal con los pacientes;
  - **✓ resuelve el pendiente con un toque** y aparece un aviso con **Deshacer**;
  - tocar el nombre abre la ficha;
  - "Sin actualizar hoy" no se resuelve aquí: ofrece "Actualizar", que lleva al embudo.
- **Preparar para mañana:** una tarjeta por paciente.
  - casillas marcables (ayuno, indicaciones, suspender anticoagulante solo si lo toma, antibiótico) y contador "1/3";
  - la franja roja del anticoagulante es el momento de riesgo;
  - junto al antibiótico se muestra la alergia.
- **Salidas:** por egresar (con "Egresar"), altas detenidas (con los días-cama perdidos) y prealtas.
- **Ocupación** en una línea: "23/24 camas · 2 en espera · 1 en otro servicio". Las dos últimas cifras se tocan.
- **Escritorio:** tablero de tres columnas como la maqueta. Con la ficha abierta en el inspector, el tablero pasa a dos columnas.

### 2. Censo (`/censo`)

- **Teléfono:**
  - lista agrupada: graves arriba y luego los grupos por estado, en el orden del recorrido;
  - cada fila lleva la caja de cama con el semáforo prequirúrgico solo cuando aplica, el nombre, la alergia y el anticoagulante como íconos quietos, **una** línea de datos y **una** burbuja neutra con los pendientes;
  - búsqueda (nombre, NSS, cama, diagnóstico), filtros rápidos (Todos, Pendientes, +7 días, Sin actualizar) y filtro por médico tratante.
- **Escritorio:**
  - `TablaDatos` en la que **solo la cama queda fija**; nombre y NSS con botón de copiar y sin poder ocultarse;
  - "Copiar datos" por fila, selección de filas con ⌘C en TSV y ⌘F para buscar;
  - filtros por estado (con conteos) y por médico, columnas, densidad, contadores al pie e inspector a la derecha;
  - el orden inicial es por grupo de estado (graves primero).
- **Fuera de este lote:** las vistas Tarjetas (pase de visita) y Tablero de la maqueta.

### 3. Ficha simplificada

En el teléfono entra empujada (`PantallaEmpujada`); en escritorio es el inspector. El orden de arriba abajo:

1. Identidad.
2. Alergia y anticoagulante **en una línea**, o "Sin alergias conocidas · sin anticoagulante" en gris.
3. Grave con su motivo.
4. El **siguiente paso** que calcula el dominio (`siguientePaso`), como botón principal.
5. **Pendientes**: se resuelven con un toque y tienen Deshacer.
6. Diagnóstico y médico, en gris.
7. **"Más"** plegado:
   - acciones: cambiar estado, marcar o quitar grave, cama, tercer nivel, otro servicio y egresar;
   - agregar pendientes rápidos;
   - laboratorios en tarjetas, con el nivel del dominio;
   - valoraciones VPO y VPA;
   - reloj de la meta (cadera);
   - datos, con el NSS copiable;
   - registro de cambios: estados y pendientes cerrados, que se leen al abrir;
   - "Copiar datos".

**Qué hace cada botón de siguiente paso:**

| Acción | Destino | Estado |
|---|---|---|
| Completar protocolo, resolver impedimento | `/censo/[estancia]/protocolo` | Lo construye otro escritor |
| Ingresar | `/censo/ingresar` | Lo construye otro escritor |
| Marcar salida | `/censo/[estancia]/salida` | Lote posterior |
| Egresar | `/censo/[estancia]/egreso` | Lote posterior |
| Actualizar hoy | `/censo/[estancia]/actualizar` | Lote posterior |
| Programar | `/censo/[estancia]/programar` | Lote posterior |
| Cambiar estado, cama, tercer nivel, otro servicio | sus rutas | Lote posterior |
| Resolver pendientes | aquí mismo: si hay uno, un toque con Deshacer; si hay varios, lleva a la lista | Hecho |
| Marcar o quitar grave | aquí mismo: marcar pide motivo en una tarjeta; quitar tiene Deshacer | Hecho |

Las rutas que aún no existen caen en `censo/[estancia]/[embudo]` y `censo/[estancia]` y muestran **"Próximamente"** con "Regresar": no se rompe nada. Las rutas fijas que traiga el otro escritor (`censo/ingresar`, `censo/[estancia]/protocolo`) tienen prioridad sobre estas dinámicas, así que no hay choque de archivos. `/censo/<uuid>` abre el censo con esa ficha.

### 4. Jerarquía visual en los componentes (`2026-11-29-jerarquia-visual.md`)

- **`AlertaClinica`:**
  - forma nueva **`linea`** por omisión: ícono y texto corto en rojo, quieta;
  - `icono` y `etiqueta` ya no tienen pulso;
  - forma nueva **`franja`**: el momento de riesgo en versión compacta;
  - `bloque` queda como variante explícita y se anima **una vez**;
  - `quieta` queda obsoleta y no hace nada.
- **CSS (`globals.css`):** el brillo `alerta-lustre` y el anillo `alerta-pulso` corren una sola vez. Nada late ni brilla de forma continua.
- **`Aviso llamativo` e `Indicador latido`:** quedan como un solo destello al aparecer, documentado.
- **`Burbuja`:** tono nuevo `neutro` para los contadores de lista. El rojo queda para lo que exige acción.
- **Galería y censo de muestra:**
  - la ficha de muestra usa la alergia en línea y avisos normales;
  - sin latidos;
  - burbujas y pendientes en tono neutro;
  - la galería rotula "Momento de riesgo (dentro del embudo)".
- **Otros componentes:**
  - `Notificacion` acepta `accion` (el botón Deshacer);
  - `PantallaEmpujada` toma la escena visible, porque Activity de Next conserva ocultas varias `[data-escena]`;
  - íconos nuevos: matraz, radiografía, electro, estetoscopio, vendaje, entrar, salir, pausa, ambulancia, edificio, pregunta, tijeras y deshacer.
- **No toqué `Embudo` ni sus piezas.**

### 5. Estados, frescura y accesibilidad

- **Carga:** esqueletos sobrios con la forma de la pantalla mientras llegan los datos (Suspense).
- **Vacío:**
  - censo vacío, con "Ingresar paciente";
  - sin resultados, con "Quitar filtros";
  - "Nadie se opera mañana";
  - lista resuelta.
- **Error:**
  - si la lectura falla, `ErrorCarga` ofrece "Reintentar" (`router.refresh`);
  - una falla inesperada cae en `error.tsx` con `retry`.
- **Sesión vencida a media acción:** un aviso claro con "Volver a entrar" (`/entrar` para el jefe, `/sin-acceso` para el dispositivo).
- **Datos frescos:** al volver a la pestaña, recuperar la red o recibir foco se hace `router.refresh()`, como mucho una vez cada 20 s. Cada acción del servidor también hace `refresh()`. El service worker no cambió: no guarda ningún dato de pacientes.
- **Teclado:**
  - filas y cifras son botones o enlaces;
  - la tabla se recorre con ↑ ↓ ↵ y Espacio, ⌘A, ⌘C y Esc;
  - Escape cierra el inspector y la ficha.
- **Lectores de pantalla:** etiquetas en cifras ("Laboratorios: 7"), en los ✓ ("Resolver: … de …") y en las alertas.
- **Movimiento reducido:** se respeta `prefers-reduced-motion` con los componentes existentes.
- **Aviso con Deshacer sobre una tarjeta modal:** el modal deja inerte el resto de la página. Por eso el aviso se pinta dentro del `<dialog>` abierto. Lo encontró la E2E.

### 6. Navegación y acceso

- **Pestañas en el teléfono y barra lateral en escritorio:** Hoy, Censo e Ingresar (⌘1…⌘3). El jefe tiene además Jefatura.
- **Pie lateral:** nombre, rol y servicio, más la insignia DATOS DE PRUEBA.
- **`exigirCaptura()`** (archivo nuevo, `src/lib/datos/censo/exigir-captura.ts`):
  - usa `sesionDeCaptura`: dispositivo "personal" con nombre, o jefe con su cuenta;
  - deja entrar al jefe a `/hoy` y `/censo` sin mandarlo a `/jefatura`;
  - no cambia el modelo de acceso: la barrera sigue siendo `app.exigir_captura` y la RLS.

**Cambios mínimos en archivos compartidos, para fusionar fácil con quien cambia el enlace por persona:**

- `src/lib/acceso/canje.ts`: `/hoy` y `/censo` se agregaron a `RUTAS_PERSONAL` (con prueba en `canje.test.ts`). Es lo único que toqué ahí.
- `src/proxy.ts`, `src/lib/datos/sesion.ts` y `src/lib/datos/exigir-sesion.ts`: **sin cambios**.
- `src/app/(personal)/inicio/page.tsx`: el dispositivo personal con nombre se redirige a `/hoy`; quirófano sigue viendo el saludo.
- `e2e/acceso.spec.ts` y `e2e/jefatura.spec.ts`: donde esperaban "Hola, X" en `/inicio`, ahora esperan `/hoy` con el nombre visible. "Sin sesión" también revisa `/hoy` y `/censo`.

### 7. Servidor (lo mínimo, migración 0070)

**`app.fn_deshacer_pendiente(p_pendiente)`** hace el "Deshacer" tras resolver con un toque:

- un pendiente cerrado no se reabre (regla de 0040); en su lugar se abre **uno nuevo igual**, encadenado (`origen 'cadena'`, `anterior_id`, `datos.deshace`);
- cancela el "¿ya se tomaron?" que haya abierto ese cierre, si sigue abierto;
- es idempotente;
- solo lo hace quien lo cerró, y dentro de 10 minutos;
- no aplica a "a cargo de otro servicio" ni a "tercer nivel", que tienen operación propia.

Lo acompañan:

- pruebas en `supabase/tests/070_censo_pantallas.sql` (propio, otra persona, otro servicio, sin sesión, anónimo, fuera de tiempo, jefe);
- la lista blanca de `999` al día;
- el envoltorio `deshacerPendiente`;
- `leerRegistroEstancia` (lectura con RLS de `estancia_estados` y pendientes cerrados);
- `src/tipos/bd.ts` regenerado con la CLI.

## Verificación

| Paso | Resultado |
|---|---|
| `npm run lint` | ✓ 0 errores y 0 avisos |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 377 |
| `npm run build` | ✓ |
| `npm run verificar` | ✓ migraciones, frontera y secretos |
| `npm run e2e -- --trace off` | ✓ 45. Las 4 nuevas están en `e2e/censo-pantallas.spec.ts` (detalle abajo) |
| `BD_LOCAL=f1_censo_ui npm run bd:todo` (×2) | ✓ 26/26 las dos veces, incluida `070_censo_pantallas.sql` |
| Supabase propio (`gestor-f1-censo`, 54621/54622) | Semilla y E2E corrieron contra él; ya está detenido |

Las 4 pruebas E2E nuevas:

1. "Hoy en el piso" muestra las cifras de la semilla. La prueba la siembra y compara con `app.hoy_en_el_piso()`.
2. Resolver un pendiente con ✓, Deshacer, y resolver desde la ficha del teléfono. El siguiente paso lleva a su ruta sin romper.
3. Solo la cama queda fija; nombre y NSS tienen botón de copiar.
4. El jefe entra a `/hoy` y `/censo` y ve "Jefatura" en la navegación.

`supabase:probar` contra el stack propio después de la E2E: dos baterías previas (`016`, `020`) fallaron por **conteos globales**: la auditoría de `configuracion_servicio` y `select … from rol_tratante` con varias filas. Los provocan los servicios que dejan las E2E de jefatura en la misma base. No se debe a 0070. Sobre una base limpia (`bd:todo`) pasan.

**Capturas** en `docs/capturas/f1-censo/` (17 JPG, 1.2 MB), a 390×844 y 1440×900, en claro y oscuro:

- Hoy, Hoy con ficha, lista de laboratorios;
- censo con inspector, censo en el teléfono;
- ficha, ficha con "Más";
- Próximamente;
- tres comparaciones lado a lado contra las maquetas: `comparacion-hoy-1440`, `comparacion-ficha-390` y `comparacion-lista-390`.

## Diferencias con la maqueta (a propósito)

- **La ficha usa el siguiente paso del dominio.** La maqueta mostraba "Resolver pendientes · 3"; el dominio da, por ejemplo, "Completar protocolo".
- **El nombre del servicio va bajo el título**, no como antetítulo. Lo pone el componente `Pantalla`.
- **No hay conmutador "Hoy en el piso / Censo":** la navegación es por pestañas.
- **"Sin actualizar hoy" cuenta solo a los que están a cargo de otro servicio.** Así lo da el servidor; la maqueta contaba también a los que están en evolución.
- **En la lista del teléfono la alergia va como ícono quieto, no como texto.** Por el ancho, el nombre se truncaba. En las listas de Hoy y en la ficha va con texto.

## Requiere decisión del dueño (tomé el supuesto conservador)

1. **Ventana de Deshacer**: 10 minutos y solo quien lo marcó. Después se agrega el pendiente de nuevo.
2. **Ocupación**: muestro lo del servidor (`estancias_activas / camas`). Incluye a los que esperan cama. ¿Un paciente en espera ocupa cama?
3. **La entrada del jefe sigue en `/jefatura`**: `/inicio` lo manda ahí. Desde la navegación llega a Hoy y Censo. ¿Prefiere entrar a Hoy?
4. **Quién marca las tareas de "Preparar para mañana"**: cualquier sesión de captura (la base lo permite), y queda auditado.
5. **"Marcar grave"** pide motivo en una tarjeta. "Listo para alta" ya no es un paso principal: llega con la actualización diaria ("Ya puede irse") del lote de salidas.
6. **Registro de cambios en la ficha**: solo estados y pendientes cerrados. La bitácora completa (`app.historial_de`) es solo del jefe.
7. **Color de los pendientes por tipo**: decorativo, en tonos de sistema. El rojo de ícono queda para grave.

## Incidente con otro escritor (importante)

Al detener mi stack usé `supabase stop --workdir` sobre una carpeta del scratchpad. **Ese scratchpad es compartido**, y otro escritor había sobrescrito ahí `config.toml` con su proyecto, así que el comando **detuvo `gestor-f1-ingreso`** (el stack del escritor de ingreso, puertos 54521/54522). La CLI lo detuvo con respaldo, y de inmediato lo **volví a levantar** desde ese respaldo ("Starting database from backup…"); quedó arriba con sus datos. Si ese escritor tenía pruebas corriendo en ese momento, pudo ver un corte de uno o dos minutos. Mi stack lo detuve después con `--project-id gestor-f1-censo`.

## Para integrar

- **Otro escritor de ingreso y protocolo:** sus rutas fijas ganan sobre mis `[estancia]` y `[estancia]/[embudo]`. Para el "ingresar" de la navegación, nada que hacer.
- **Otro escritor de acceso:** mira la lista de archivos compartidos en la sección 6.
- **`src/tipos/bd.ts`:** regenerarlo con todas las migraciones al integrar (0070 agrega `fn_deshacer_pendiente`).

## Segunda vuelta (tras auditoría)

### Merge de `foundation` (enlace por persona, 0050)

- Resolví `inicio/page.tsx` conservando las dos intenciones: `nombre_fijo` de 0050 y que el dispositivo personal aterrice en `/hoy`. Quirófano conserva el saludo y sigue eligiendo nombre.
- `canje.ts` se combinó solo. En las E2E de acceso y de jefatura tomé las de `foundation` y adapté "Hola, X" en `/inicio` a "/hoy con el nombre visible". La prueba de quirófano sigue esperando el saludo.
- Mi E2E entra ahora con `crearEnlacePersona`.
- `999` tiene todas las listas. `bd.ts` coincide byte a byte con lo que genera la CLI con 0001–0070.
- Mi Supabase usa una carpeta propia (`scratchpad/f1-censo-pantallas-supabase/`) y se detiene con `--project-id gestor-f1-censo`.

### Corrección del siguiente paso (`src/lib/dominio/censo/siguiente-paso.ts`)

El error salía del dominio: a todo paciente "en evolución" le ofrecía "Marcar listo para alta" (`valorar_alta`), aunque estuviera grave. El orden ahora es el de `nextStep` de la maqueta:

1. operado sin salida → marcar salida;
2. listo para alta o alta demorada → egresar;
3. a cargo de otro servicio sin actualizar hoy → actualizar hoy;
4. en evolución sin actualizar hoy → actualizar hoy;
5. prequirúrgico:
   - en rojo → resolver lo que impide operar;
   - con protocolo incompleto → "Completar protocolo · faltan n";
   - listo para programar en verde → programar;
6. con pendientes → "Resolver: X" o "Resolver pendientes · n";
7. si no hay nada: cirugía programada, prealta o **"Al corriente"**.

**Paciente grave:** nunca se le ofrece egresar, marcar salida ni programar. Solo actualizar hoy o resolver pendientes; si no hay nada, "Al corriente".

Desaparecen `valorar_alta` y su acción de un toque. Entran `resolver_pendientes` y `al_corriente`. Los pendientes "a cargo de otro servicio" y "tercer nivel" no cuentan como "por resolver", porque tienen operación propia.

Hay pruebas nuevas en `contadores.test.ts`, entre ellas el grave en cada estado. La captura corregida está en `comparacion-ficha-390.jpg`, `ficha-390-*.jpg` y `hoy-ficha-1440-claro.jpg`: el paciente grave con TEP ahora muestra "Actualizar hoy".

**Pendiente del servidor:** el grupo "Sin actualizar hoy" de `app.hoy_en_el_piso()` solo cuenta a los que están a cargo de otro servicio, no a los que están en evolución sin actualizar. Con esta regla la cifra queda por debajo de lo real. No lo cambié en esta rama.

### Verificación de la segunda vuelta

| Paso | Resultado |
|---|---|
| lint, tipos, build | ✓ |
| pruebas | ✓ 382 |
| `BASE_REF=foundation npm run verificar` | ✓ |
| `e2e --trace off` | ✓ 48 |
| `BD_LOCAL=f1_censo_ui npm run bd:todo` (×2) | ✓ 27/27 |
