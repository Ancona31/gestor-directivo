# F1 · Censo contraído: la ficha deja de verse y la tabla queda angosta

Rama local `f1-censo-contraido`. Retomé el trabajo de otro escritor detenido a medias (sin commits, 9 archivos sin confirmar); evalué lo que dejó, conservé el diagnóstico del inspector y las pruebas (ajustadas) y descarté su cambio a `PantallaEmpujada` (ver §6). Fusioné `origin/foundation` al empezar (d7962a2) y antes de entregar (5297400, con `f1-otro-servicio-programar`), sin conflictos. Sin SQL. No hice push.

## 1. Secuencia exacta que lo dispara

Escritorio (≥ 1024 px; probado a 1440, 1920 y 2000 retina), sesión de jefe, `/censo` en tabla:

1. Abrir la ficha de cualquier paciente (clic en la fila, `?paciente=` desde el tablero o desde un enlace) y cerrarla, dejándola salir del todo (~0.5 s).
2. Opcional: ir a otra pantalla (Inicio/tablero) y volver por «Ver en el censo» o por la barra lateral. **La pantalla del censo sobrevive a la navegación** (componentes en caché de Next, `Activity`), así que el paso 1 puede haber ocurrido mucho antes en la misma sesión de la PWA.
3. Clic en la fila de cualquier paciente (en la prueba de Ángel, el de otro servicio).

Resultado, idéntico al reportado: la fila se resalta, el contenido reserva 400 px a la derecha (tabla y pie de totales angostos; la barra de herramientas no, porque no está dentro del contenedor que reserva), el inspector existe pero con `visibility: hidden; opacity: 0`, y ningún clic posterior lo muestra hasta recargar.

Reproducido con Playwright en Chromium contra el código anterior: `e2e/censo-contraido.spec.ts` «la secuencia del defecto…» (2000 px, escala 2) falla en el clic del paso 3 con `inspectores: [{ estado: "abierto", visibilidad: "hidden", opacidad: "0" }]` y `reserva: "si"`; con el arreglo pasa.

## 2. Causa raíz (demostrada)

`src/componentes/ui/Inspector.tsx`. El resorte del panel se crea una vez por componente y su función de pintado **capturaba el `<aside>` de la primera apertura**:

```ts
const el = panel.current;              // primer <aside>
resorte.current ??= new Resorte(0, …, (p) => { el.style.visibility = …; el.style.opacity = …; });
```

Al terminar de salir, el inspector se desmonta (`setMontado(false)`). En la siguiente apertura React crea **otro** `<aside>` que nace con `visibility: hidden; opacity: 0` (estilo inicial) y el resorte sigue animando el primero, ya desconectado del documento. La selección y el ancho de la tabla sí dependen del estado (`elegido`), por eso quedan en modo «con panel» sin panel visible. Como la instancia del censo persiste entre navegaciones, desde la segunda apertura de la sesión ningún clic vuelve a mostrar la ficha; recargar crea un componente nuevo y lo «arregla».

El paciente de otro servicio no tiene nada que ver: es solo el que Ángel tocó después de haber abierto y cerrado otra ficha.

Hipótesis descartadas, con evidencia:

- **(1) La ficha de otro servicio truena o queda suspendida:** su ficha abre sin errores de página (la prueba exige `pageerror` vacío) en 1440/1920/2000 y en WebKit. La ficha no se carga por Suspense: se pinta con los datos del censo y lee historial y fotos con dos acciones.
- **(2) Cliente con build viejo:** no hace falta para reproducir el defecto, y un fallo de acción no deja el panel invisible (deja la ficha sin historial). Aun así quedó la recuperación (§3.4). El service worker (`public/sw.js`) no guarda JavaScript ni páginas: solo `/sin-conexion.html` y el OCR bajo `/ocr/`, así que no sirve un build viejo.
- **(3) Estado que no se limpia por alguna vía de cierre:** botón, Escape, cambio de fila, doble clic, teclado, navegación, `?paciente=`, CPU 6× más lenta y movimiento reducido: todas dejan la geometría de reposo exacta (§4). La única «vía» rota era volver a abrir.

## 3. Arreglo

1. **Inspector** (`Inspector.tsx`): cada cuadro pinta `panel.current`, el `<aside>` montado ahora (el ancho se lee de su estilo). Atributo `data-inspector="abierto|cerrando"` para pruebas.
2. **Un solo estado de verdad:** ancho reservado, fila resaltada e inspector ya derivaban de `elegido`/`elegida`. Lo que fallaba era que el panel no lo obedecía. Se agregó `data-reserva-inspector` en censo, Hoy en el piso, plantilla y muestra para que las pruebas comprueben que reservar sitio implica un inspector visible.
3. **Bucle compartido de resortes** (`resorte.ts`): si el pintado de un resorte lanza un error, se suelta ese resorte, el error se reporta (`reportError`) y los demás siguen. Antes, un solo cuadro con error congelaba **todas** las animaciones de la app y dejaba cualquier panel a medias. Tiene prueba unitaria.
4. **Ficha que falla** (`_piso/LimiteFicha.tsx`, en `PanelFicha` para el inspector y la pantalla empujada): si la ficha truena, el panel sigue vivo con «No se pudo mostrar la ficha», una referencia `F-XXXXXXXX` y «Reintentar». Cambiar de paciente reinicia el límite y cerrar deja la tabla en reposo. A la consola van solo la referencia y el tipo de error, nunca datos del paciente. Antes, un error ahí tumbaba toda la pantalla del censo.
5. **Cliente desactualizado** (`lib/navegacion/version-nueva.ts` y `app/AvisoVersionNueva.tsx`, en el layout raíz): si una acción no existe en el servidor (`UnrecognizedActionError`) o falta un fragmento (`ChunkLoadError`, mensajes de Chrome, Safari y Firefox), aparece el aviso «Hay una versión nueva de la app», con «Recargando para traerla», y la página se recarga a los 1.2 s. Se detecta como error o rechazo sin atrapar, desde `ErrorRuta` o desde `LimiteFicha`. Si ya recargó en los últimos 30 s, no entra en ciclo: deja el aviso con «Recargar».
6. **Clic sobre texto ya seleccionado** (`TablaDatos.tsx`): «arrastrar para seleccionar no abre» ahora solo cuenta si **ese** clic arrastró más de 4 px. Lo encontré al reproducir: tras un doble clic en un nombre, un clic sobre la palabra seleccionada no abría nada.

## 4. Pruebas

`e2e/apoyo/reposo.ts` deja aserciones reutilizables:

- `esperarReposo(contenedor, geometria)`: misma geometría que antes de abrir, `transform: none` (contenedor y escena), sin animaciones de script, sin `data-moviendo` ni `inert`, sin reserva, sin inspector montado y sin fila activa.
- `esperarInspectorVisible`: si hay sitio reservado, el inspector está abierto, visible, opaco, dentro de la ventana y quieto.
- `esperarHidratacion(elemento)`.

`e2e/censo-contraido.spec.ts` (15 pruebas; todas esperan la hidratación antes de actuar):

- La secuencia del defecto a 1440, 1920 y 2000 (escala 2): abrir y cerrar, tablero, volver, otro servicio, más aperturas. Sin `pageerror`.
- Todas las vías desde el tablero (1440, 1920, 2000) y desde la barra lateral con movimiento reducido (1440, 1920): botón, Escape, cambio de fila, doble clic, reabrir a media salida, doble cierre, flechas, Enter, Inicio, atrás y adelante, Ctrl 1 y Ctrl 2, y `?paciente=`.
- CPU 6× más lenta con interrupciones.
- **Ficha que truena:** la respuesta del historial se altera para que la ficha falle al pintarse. Se exige mensaje, referencia y título dentro del panel visible, reposo al cerrar, «Reintentar» que la muestra con el servidor sano y ningún error de página.
- **Cliente desactualizado:** las acciones responden 404 con `x-nextjs-action-not-found: 1`. Se exigen el aviso y la recarga, y después reposo y fichas que abren.
- Hoy en el piso y plantilla (mismo inspector), teléfono (ficha empujada, incluida la navegación con la ficha encima) y WebKit de escritorio.

Unitarias: `version-nueva.test.ts` (detección y anti-ciclo) y el bucle de `resorte.test.ts`.

## 5. Resultados

Con `foundation` fusionada hasta 5297400, en el Supabase local propio (`gd-contraido`, puertos 56320–56322):

- `npm run lint`: limpio. `npm run tipos`: limpio. `npm run formato:verificar`: limpio.
- `npx vitest run --maxWorkers=3`: 55 archivos, 601 pruebas en verde.
- `npm run verificar`: migraciones, frontera y secretos en verde.
- `npm run build`: en verde.
- Suite e2e COMPLETA (`npx playwright test`, Chromium más los proyectos de WebKit que lanzan las propias pruebas): **158 pasaron, 0 fallaron, 45 omitidas**. Las omitidas son opcionales por diseño: capturas (`CAPTURAS_*`), `medicion-embudo` (`MEDIR_EMBUDO`), `primer-arranque` (corre por su script) y la vía lateral a 2000 px, que omito a propósito. `censo-contraido` pasó completa, incluido WebKit de escritorio. `recorte-fotos` iPhone/WebKit también pasó.
- `npm run e2e:primer-arranque`: 6 pasaron, 2 omitidas (las del propio spec).
- No corrí `npm run bd:todo`: no hay SQL nuevo.

Ajustes de pruebas tras fallas, con la suite completa repetida después (la corrida de arriba es la final):

- Escape se probaba con un clic en el título, que no lleva el foco al inspector. Ahora se enfoca un botón del inspector, que es como cierra Escape.
- El «segundo cierre» esperaba un botón que ya no existe hasta agotar el tiempo de la prueba. Ahora tiene un límite de 1 s.
- El error de página de View Transitions (§7) se filtra.
- El doble clic destapó el defecto de selección (§3.6), que se arregló en el código, no en la prueba.

Lo no verificable aquí: la Mac real, Chrome instalado como PWA y el staging tras ~10 despliegues. El desfase de versión se simuló con la respuesta que da Next a una acción desconocida; un fragmento 404 real solo se cubre con la prueba unitaria de detección.

## 6. Lo que descarté del escritor anterior

Su cambio a `PantallaEmpujada` (recordar la escena empujada y soltarla al cambiar de ruta) no corrige este defecto, que es de escritorio. La prueba de teléfono con navegación pasa sin él, y `f1-movimiento-limpio` revisa ese componente. Lo dejé fuera para no chocar.

## 7. Hallazgos fuera de alcance (para otros escritores)

- `navegacion-transicion.tsx`: la promesa de `startViewTransition` queda sin atrapar cuando una transición salta a otra (atajos seguidos) y produce `AbortError: Transition was skipped` como error de página. No tiene efecto visible. La prueba lo filtra con nota; le toca a `f1-movimiento-limpio`.
- `useHistorialPendientes` y `useFotosDePendientes` llaman a su acción con `void …then()` sin `catch`. Si la red falla, el historial se queda «cargando» sin mensaje. Con versión vieja, el rechazo sí llega al aviso de versión nueva.
- En escritorio la ficha se monta dos veces (inspector y pantalla empujada oculta), así que cada apertura lee historial y fotos por duplicado.

## Requiere decisión / preguntas a Ángel

- Saber si en la PWA ya había abierto y cerrado alguna ficha del censo antes del clic (o si llegó por un renglón de «Pendientes más antiguos») confirmaría al 100 % su secuencia. El mecanismo está demostrado y coincide con todos los síntomas.
- ¿Está activa la *Skew Protection* en el proyecto de Vercel de staging? Con ella, Next fija `deploymentId` y recarga solo al navegar con un cliente viejo. El aviso nuevo cubre el resto: acciones y fragmentos.
