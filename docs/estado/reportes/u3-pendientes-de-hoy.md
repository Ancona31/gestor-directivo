# u3 · Pendientes de hoy

Rama `u3-pendientes-de-hoy` (desde `foundation`). Origen y puntos: `docs/especificacion/origen/pendientes-de-hoy.md`.

## Qué se hizo

Ángel, 4 dic: «Regularmente el jefe va anotando en su bitácora impresa qué pendientes salieron [en el pase] … para que al final del día o al otro día con esa misma hoja haga el checklist de lo que se hizo y lo que no se hizo». Lo pidió sin sobrecargar la app.

Resultado: una vista «Pendientes de hoy» dentro de `/pendientes`. No es una pantalla nueva.

- **La lista.** Muestra lo pedido hoy, agrupado por paciente y cama, y dice quién lo pidió y a qué hora.
- **Lo hecho.** Se queda en la lista con palomita, quién lo hizo, la hora y la nota.
- **Orden.** Lo que falta va arriba, tanto entre pacientes como dentro de cada uno.
- **Cancelado o anulado.** Se ve tachado con «Ya no aplica» o «Anulado», distinto de lo hecho.
- **«Quedó de ayer».** Es una sección aparte con lo de ayer que sigue abierto.
- **Pendientes de dos pasos.** Muestran en qué paso van en un solo renglón: «Falta la solicitud» o «Solicitud impresa · 10:40 · falta recabar».
- **Deshacer.** No duplica renglones: se muestra el último eslabón de la cadena.
- **Desde cada renglón:**
  - «Ficha ›» abre la ficha del paciente.
  - El botón de siempre del censo (Hecho, Imprimir, Recabar, Asignar o el embudo) usa el mismo `piso.resolver`. Por ejemplo, «Otro» abre la hoja de «¿Cómo se cumplió?». No hay cierres nuevos.
- **«Mis pacientes».** Es el filtro de siempre. El médico de base que tiene pacientes abre en él.
- **Imprimir.** Hoja carta vertical en blanco y negro, sin logos. Columnas: cama · paciente (como grupo), pendiente, quién lo pidió y la casilla de hecho. Usa la infraestructura del censo impreso (VisorPDF, imprimirHojas/compartir, PanelEntrega, DocumentoPDF/TablaPDF) y queda en la bitácora de lecturas como exportación.
- **Sin nada.** Si hoy no se pidió nada, muestra «Hoy no se ha pedido nada» con «Ir al pase de visita».

## Accesos (un toque)

- **Final del pase de visita.** Enlace «Pendientes de hoy» bajo «Pase completo» o «Faltan N de ver» (`FinDelPase`; 12 líneas añadidas en `PaseDeVisita.tsx`).
- **Resumen de piso (`/hoy`).**
  - Botón de la barra junto a «Pase».
  - En 390 y 1280 es solo el ícono de lista (con nombre accesible y `title`); el nombre completo aparece desde 2xl.
  - Con el nombre completo, «Entrega de guardia» se salía de la pantalla.
- **`/pendientes`.**
  - Para el médico de base y el jefe es esta vista. Antes decía «solo residentes».
  - El residente sigue entrando a su modo y llega a esta vista por los dos accesos de arriba (`/pendientes?vista=hoy`). Desde ella vuelve con «Modo».

## Decisiones

- **«Hoy» es el día de guardia de la unidad:**
  - Va de 07:00 a 07:00 en la zona del servicio: `app.fecha_local(t − 7 h, app.zona_horaria_servicio(...))`.
  - Es el mismo día que usan el pase y «vistos hoy».
  - Ejemplos: 23:55 y 00:05 caen en la misma hoja; 06:59 todavía es la hoja de ayer; 07:02 abre una nueva.
- **«Pedido» = pendiente con `origen = 'manual'`:**
  - No entran los que crea el sistema: el protocolo al ingresar y las cadenas.
  - Su estado es el del último eslabón de la cadena de Deshacer (mismo tipo, `anterior_id`).
- **«Quedó de ayer»:** solo el día de guardia anterior y solo lo abierto.
- **Lectura:**
  - Es una sola: `app.pendientes_de_hoy()` (0575, `security definer`, el servicio sale de la sesión en su primera línea).
  - Devuelve los pedidos y sus pacientes en un JSON, sin N+1.
  - Se apoya en dos índices parciales: `(servicio_id, creado_en) where origen='manual'` y `(anterior_id)`.
  - Para pruebas existe la variante `pendientes_de_hoy_en(ahora)`, sin permisos para nadie.
  - La pantalla y el PDF usan la misma lectura (`src/lib/datos/pendientes-de-hoy.ts` y `src/lib/dominio/pendientes-de-hoy.ts`). Así queda lista para que el pase la reutilice en tiempo real.
- **El servicio y la unidad nunca vienen del cliente.** El PDF solo recibe `?filtro=mios`, que es presentación; quién es «yo» sale de la sesión.

## Preguntas abiertas

1. ¿La hoja debe incluir también los pendientes que crea el sistema (el protocolo al ingresar)? Hoy solo entra lo pedido a mano.
2. ¿El jefe quiere la hoja de un día pasado? Hoy solo existe hoy más lo abierto de ayer.
3. En la barra de Resumen, el acceso es solo un ícono de lista por falta de espacio. ¿Basta así, o se quiere también en el menú lateral o en «Más»?
4. Pie de los commits: el encargo pedía «Claude Fable 5.2» y el arnés pide «Claude Opus 5.5». Usé el del arnés.

## Archivos

- SQL:
  - `supabase/migrations/0575_pendientes_de_hoy.sql`
  - `supabase/tests/575_pendientes_de_hoy.sql`
  - `supabase/tests/999_guardas_globales.sql` (lista de permisos)
- Dominio y datos:
  - `src/lib/dominio/pendientes-de-hoy.ts` (y `.test.ts`)
  - `src/lib/datos/pendientes-de-hoy.ts`
  - `src/tipos/bd.ts`
- Pantalla:
  - `src/app/(personal)/pendientes/page.tsx`
  - `src/app/(personal)/pendientes/PendientesDeHoy.tsx`
  - `src/app/(personal)/pendientes/ImprimirPendientesDeHoy.tsx`
- Papel:
  - `src/app/api/pendientes-de-hoy/impreso/route.ts`
  - `src/lib/servidor/pendientes-de-hoy-impreso.ts`
  - `src/lib/pdf/plantillas/pendientes-de-hoy.tsx`
- Accesos:
  - `src/app/(personal)/hoy/pase/PaseDeVisita.tsx` (solo `FinDelPase`)
  - `src/app/(personal)/hoy/pase/AccesoPase.tsx`
  - `src/app/(personal)/hoy/page.tsx`
  - `src/lib/navegacion/bloques.ts` (`RUTA_PENDIENTES_DE_HOY`)
- e2e:
  - `e2e/pendientes-de-hoy.spec.ts` (nuevo)
  - `e2e/modo-pendientes.spec.ts`: el médico de base ahora ve «Pendientes de hoy» en lugar del aviso «solo residentes».
- Capturas: `docs/capturas/u3-pendientes-de-hoy/` (390 y 1280, más la hoja en PDF).

No se tocaron:

- los flujos de agregar pendiente
- `HojaSolicitud.tsx`
- `impresion/entrega.ts` (solo se importa)
- `TarjetaPase.tsx`
- `supabase/demo/sembrar.sql`

## Verificación real

Todo corrió en este contenedor, con mi propio Supabase local (`gd-u3-hoy`) y mi propio Postgres 16 (`BD_LOCAL=u3_hoy`).

Antes del merge con `foundation`:

- `npm ci`: hecho.
- `npm run lint`, `npm run tipos` y `npm run formato:verificar`: en verde.
- `npm run pruebas`: 1286 de 1286. Incluye las 17 nuevas de `pendientes-de-hoy.test.ts`, que cubren los bordes 06:55, 07:00, 07:02, 23:55 y 00:05, otra zona (Tijuana), el orden y «Mis pacientes».
- `npm run build`: en verde.
- `BASE_REF=origin/develop npm run verificar`: en verde. Al principio marcó un `"America/Merida"` literal en la prueba nueva; ahora usa `ZONA_HORARIA`.
- `npm run bd:todo`: en verde, incluida `575_pendientes_de_hoy.sql`. Esa prueba siembra dos unidades en zonas distintas y cubre:
  - lecturas a las 12:00, 00:05, 06:59 y 07:02;
  - Deshacer sin duplicar;
  - los dos tiempos;
  - «quedó de ayer»;
  - que la unidad vecina no ve nada y que sin sesión responde 42501.
- `scripts/probar-demo.sh`: en verde.
- `scripts/bd-reloj.sh "07:02" "23:55"`: las dos horas en verde.
- e2e completo con `--trace off`: 410 pasaron, 130 se saltaron (las de capturas y las que piden banderas) y 0 fallaron, en 40 min.
- Modo CI (`CI=1`, build y `next start`, 2 workers) con `pendientes-de-hoy`, `modo-pendientes` y `pase-de-visita`: 19 de 19.

Merge de `origin/foundation` (u1, impresión en iPad), sin conflictos:

- El botón «Imprimir» de esta vista ahora decide igual que el censo impreso (`camino.ts`): en el teléfono y el iPad usa la hoja de compartir; en Mac y PC, el diálogo de impresión.
- Después del merge se repitió:
  - `lint`, `tipos`, `formato:verificar` y `verificar`: en verde.
  - `pruebas`: 1297 de 1298 en la corrida completa. La que faltó fue `pdf.test.tsx`, por un límite de tiempo de 30 s con el contenedor muy cargado (carga 10–16 en 4 núcleos); sola pasa 18 de 18.
  - `build` (CI): en verde.
  - `bd:todo`: en verde.
  - Los tres e2e en modo CI: 19 de 19.

Las capturas de `docs/capturas/u3-pendientes-de-hoy/` las revisé una por una:

- Resumen de piso a 390 y 1280: la barra cabe.
- Fin del pase.
- La lista con lo hecho, lo cancelado y «Quedó de ayer».
- El médico de base.
- El jefe.
- La vista previa al imprimir.
- La hoja PDF (`hoja-pdf-1.jpg`).

