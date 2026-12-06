# v1 · Versión nueva: la app se recarga sola, en momento seguro

Rama local `v1-version-nueva-sola`, sale de `foundation` (c4f360a). Sin push ni PR. Sin SQL.
Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

**Origen:** `docs/especificacion/origen/fallas-de-fondo-6-dic.md`, punto 4 del diagnóstico y la
decisión de Ángel: «Se recarga sola en momento seguro (nunca con diálogo abierto o texto a
medias)». No tiene que reinstalar ni recargar a mano. Sin aviso obligatorio.

## Qué había

- `public/sw.js` no guarda JavaScript ni páginas (bien; **no se tocó**: sigue prohibido guardar
  páginas o datos).
- `next.config.ts` sin `deploymentId`: Next no sabía que el cliente era de otro despliegue.
- Sin sondeo de versión. `AvisoVersionNueva.tsx` y `version-nueva.ts` solo reaccionaban cuando algo
  ya había fallado (acción inexistente, fragmento que ya no está), y entonces recargaban a los
  1.2 s **aunque hubiera una hoja abierta o texto escrito**.
- ~46 `.catch(() => null)` (y equivalentes) sobre acciones de servidor en el cliente: el error de
  «cliente desactualizado» se tragaba y la interfaz fallaba en silencio (p. ej.
  `residentesParaAsignarAccion` en la hoja «Asignar» dejaba la lista vacía).

## Qué cambió

1. **Versión de compilación** (`next.config.ts`).
   - `deploymentId` = `NEXT_DEPLOYMENT_ID` (si Vercel ya lo da, con Skew Protection) o
     `VERCEL_DEPLOYMENT_ID`. Fuera de Vercel (local, CI) queda sin definir, como antes.
     Se pone primero `NEXT_DEPLOYMENT_ID` porque Next 16, en Vercel, **truena el build** si el
     `deploymentId` del config no coincide con esa variable
     (`node_modules/next/dist/server/config.js`).
   - `env.VERSION_APP` = el mismo id (o el commit, o `"local"`), incrustado en el JavaScript del
     cliente y del servidor. Sin secretos.
   - Con `deploymentId`, según la documentación de Next 16 del repo (`deploymentId.md`,
     `self-hosting.md` § Version Skew): los fragmentos llevan `?dpl=`, las navegaciones y las
     acciones mandan `x-deployment-id`, el `<html>` trae `data-dpl-id`, y si el servidor es de
     otro despliegue Next hace **navegación completa** en vez de una del cliente (es un «cambio de
     pantalla»: momento seguro por definición del jefe).
   - Comprobado: `VERCEL_DEPLOYMENT_ID=dpl_prueba123 npm run build` compila, el `<html>` sale con
     `data-dpl-id="dpl_prueba123"` y `/api/version` responde `{"version":"dpl_prueba123"}`. Sin la
     variable (local, CI) compila igual que antes.
2. **`/api/version`** (`src/app/api/version/route.ts`): `{ version }`, `Cache-Control: no-store`,
   `connection()` (sin prerender ni `"use cache"`), sin Supabase ni datos. No se reutilizó
   `/api/salud` porque consulta Supabase en cada llamada (y el sondeo es frecuente).
3. **Detección** (`src/app/AvisoVersionNueva.tsx`, montado en la raíz; `VigiaRuta` dentro del
   `<Suspense>` del layout): pregunta `/api/version` al montar, al volver a primer plano
   (`visibilitychange`, `focus`, `pageshow`), al cambiar de ruta y cada 5 min con la app a la
   vista (mínimo 15 s entre preguntas). Si la del servidor es otra (`hayVersionNueva`), deja una
   recarga pendiente. Sigue escuchando los errores de cliente desactualizado.
4. **Recarga en momento seguro** (definición abajo). Momentos en que se intenta: al volver a la
   app, al cambiar de pantalla, al cerrar una hoja (`close` de un `<dialog>`) y, si ya se intentó y
   no era seguro, cada segundo hasta que lo sea (o en cuanto se suelta un envío/captura). Se usa
   `location.reload()`: **conserva la ruta**. La detección por sondeo de fondo no recarga sola en
   mitad de una pantalla quieta: espera a uno de esos momentos.
   - Lo que vino del sondeo es **silencioso** (sin aviso).
   - Lo que vino de un error (algo que la persona tocó no funcionó) muestra el aviso «Hay una
     versión nueva de la app»; si no es seguro: «Se actualizará sola al cerrar lo que tienes
     abierto…» con «Recargar ahora» (opcional, no obligatorio).
5. **Sin bucles** (`version-nueva.ts`): se guarda en `sessionStorage` hacia qué versión se recargó.
   Si tras recargar el servidor sigue diciendo esa misma versión (caché intermedia, despliegue a
   medias), **no** se vuelve a recargar hacia ella en 30 min; una versión distinta sí. Por error se
   conserva la regla anterior (no dos recargas automáticas en 30 s; entonces «Recargar»).
6. **Errores mudos** (`src/lib/navegacion/acciones.ts`, ayudante único):
   - `fallaDeAccion` (para `.catch`): cliente desactualizado → recarga segura; otro error → aviso
     visible «No se pudo completar · Revisa la conexión e intenta de nuevo» (6 s, arriba, no
     bloquea) en vez de un vacío mudo.
   - `fallaDeAccionCallada`: sondeos y latidos de fondo (no avisa fallos pasajeros; sí atiende la
     versión).
   - `siFallaLaAccion(() => respaldo)`: donde la pantalla ya muestra su propio mensaje («No hubo
     conexión…»); atiende la versión sin duplicar el aviso.
   - `llamarAccion(promesa)`: además cuenta el envío en curso (no recarga mientras dura).
   - Sustituidos 35 sitios directos + 6 que reciben la acción por parámetro (deshacer, «sin
     imprimir», guardar de tarjeta, prioritarios del jefe) en `src/app/(personal)` y
     `src/componentes` (lista en el diff). Los que ya pasaban el error por `sinRespuesta(e)` o
     `detalles-personal.ts` ya lo atendían y no se tocaron.
   - En los archivos del otro escritor (`_piso/CicloPendiente.tsx`, `_piso/MarcarPrioritario.tsx`)
     el cambio es **solo** la línea del `.catch` más una línea de `import`. `Ficha.tsx`,
     `AnularPendiente.tsx`, `censo/[estancia]/protocolo/page.tsx` y `flujo-ingreso.ts` **no se
     tocaron** (no tenían el patrón: Ficha ya usa `sinRespuesta(e)`).
   - **Guarda:** `src/lib/navegacion/sin-errores-mudos.test.ts` recorre `src/` con el compilador de
     TypeScript y falla si una función importada de un módulo `"use server"` se encadena con
     `.catch(h)` / `.then(_, h)` donde `h` ignora el error (sin parámetro o sin usarlo). Corre en
     `npm run pruebas`. Incluye un caso sembrado para comprobar que detecta.
7. **Captura del lector de cartilla** (`LectorCartilla.tsx`): `useOcupacion("captura", …)` mientras
   lee la foto o baja el lector.

## Definición de «momento seguro»

Una sola, en `src/lib/navegacion/momento-seguro.ts` (`motivosNoSeguro` / `esMomentoSeguro`, puras
y probadas; `leerSenales()` las junta con la página real). Es seguro recargar **si y solo si no
hay**:

| Motivo | Qué cuenta |
|---|---|
| `dialogo` | `<dialog open>` (Hoja, Modal, Alerta, HojaAcciones, embudos, recorte de foto), `role="dialog"`/`alertdialog`/`menu` (popovers, menús, ficha del pase), `aria-modal="true"`, el inspector lateral del censo abierto (`data-inspector="abierto"`). |
| `texto` | Un campo (`input` de texto, `textarea`, `contenteditable`) en el que **la persona tecleó** desde que cargó la página y que todavía tiene texto. No cuentan: buscadores (`type=search` o dentro de `role="search"`), casillas, opciones, archivos, lo marcado `data-version-ignorar`, ni lo que quedó dentro de una hoja ya cerrada. |
| `envio` | Una acción en curso por `llamarAccion`, o un botón «cargando» (`<button aria-busy="true">`, lo que pone `Boton cargando`). |
| `captura` | Cámara o selector de archivo abierto (clic en `input[type=file]` hasta `change`/`cancel`, tope 5 min), el lector de cartilla trabajando, o `[data-captura-en-curso]`. |

Si no es seguro, no recarga: espera y vuelve a mirar cada segundo y en cuanto se suelta algo.

## Pruebas

- Unitarias: `momento-seguro.test.ts` (criterio, campos, ocupaciones), `version-nueva.test.ts`
  (comparación de versiones, sin bucle, lectura de lo guardado), `acciones.test.ts` (ayudante),
  `sin-errores-mudos.test.ts` (guarda).
- E2E nueva `e2e/version-nueva-sola.spec.ts` (galería `/muestra`, sin Supabase; intercepta
  `/api/version` con otra versión): recarga sola sin nada abierto y conserva la ruta; **no**
  recarga con la Hoja abierta y texto escrito, **sí** al cerrarla; no recarga con texto a medio
  escribir fuera de una hoja, sí al borrarlo; sin bucle (una sola recarga aunque el servidor siga
  con otra versión); `/api/version` sin caché y sin datos.
- E2E ajustada `e2e/censo-contraido.spec.ts` («cliente de un despliegue anterior»): antes
  recargaba con el inspector abierto; ahora espera («Se actualizará sola…») y recarga al cerrarlo.

## Qué configurar en Vercel (panel)

- **Skew Protection** (Project → Settings → Advanced → Skew Protection): **encenderla** en el
  proyecto (Producción y Preview). Sin ella, el `deploymentId` igual detecta el desfase y Next
  recarga al navegar, pero los fragmentos viejos ya no existen en el despliegue nuevo y una acción
  de una pantalla vieja puede dar «acción no encontrada» (la app entonces espera al momento seguro
  y se recarga). Con ella, Vercel sirve al cliente viejo sus fragmentos y acciones del despliegue
  anterior hasta que se recarga solo: menos fallos visibles. Requiere plan Pro o superior; si no
  está disponible, lo construido funciona igual, solo con más avisos «No se pudo completar» / «Hay
  una versión nueva» en el intervalo.
- Nada más: `VERCEL_DEPLOYMENT_ID` y `VERCEL_GIT_COMMIT_SHA` son variables de sistema de Vercel
  (activadas por omisión, «Automatically expose System Environment Variables»). Si alguien las
  apagó, hay que volver a encender esa opción.

## Lo no verificado

- No se probó en Vercel real ni en iPad/Safari como PWA instalada: que `VERCEL_DEPLOYMENT_ID`
  exista en el momento del build (la documentación de Vercel dice que sí) y que la PWA de iOS
  dispare `visibilitychange`/`pageshow` al volver. Si `VERCEL_DEPLOYMENT_ID` no estuviera en el
  build, la versión cae al commit (`VERCEL_GIT_COMMIT_SHA`) y `deploymentId` queda sin definir
  (como antes): el sondeo sigue funcionando.
- Con Skew Protection, `/api/version` se pide sin `x-deployment-id` a propósito (para preguntarle
  al despliegue actual); no se probó contra Vercel que no lo fije al anterior por cookie.
- El texto «a medio escribir» se detecta por campo tecleado y no vacío; un campo que se guarda
  solo y conserva su texto (si lo hubiera fuera de una hoja) retrasa la recarga hasta salir de esa
  pantalla. Es lo conservador.
- Rutas ocultas que Next conserva (hasta tres pantallas visitadas) cuentan si dejaron texto
  tecleado: retrasa la recarga, nunca pierde texto.
- `src/lib/en-vivo/conexion.ts` (`pedirCanal().catch(() => null)`, reintento del canal en vivo)
  recibe la función por parámetro y se dejó igual: es un reintento de fondo.
