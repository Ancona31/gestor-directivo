# q2 · En vivo al suscribir

Rama local `q2-en-vivo-al-suscribir`, sale de `origin/foundation` (2fb5a09, trae 0700). Sin push ni
PR. Migración 0701. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS. El canal sigue
llevando solo ids.

**Referencias:** decisión en `docs/especificacion/origen/tiempo-real-pase.md` («Al quedar
suscrito»).

## La causa

1. **El hueco al abrir.** El servidor pinta la pantalla y unos cientos de milisegundos (o segundos,
   con red lenta) después el navegador queda suscrito al canal `en-vivo:<servicio>`. Lo que otra
   persona cambiaba en ese intervalo avisaba a nadie: el aviso salía antes de que la pantalla
   escuchara. El sondeo de respaldo tampoco lo veía, porque su primera huella la leía él mismo, ya
   con el cambio, y la tomaba como punto de partida. La pantalla se quedaba vieja hasta el
   siguiente cambio de cualquiera.
2. **La huella tenía huecos.** `app.en_vivo_version()` se armaba con máximos (`actualizado_en`,
   `xmin`). No se movía con un cambio que no tocara `actualizado_en`, con uno de sello más viejo
   que el máximo, con el de una fila que no era la más reciente (`estancias`, `pendientes`), ni
   cuando un archivo quedaba listo (`archivos`, 0700). Comprobado con la prueba SQL nueva corrida
   contra la función de 0700: esos cinco casos salen INVISIBLES.

## El arreglo

- **Cada pantalla sabe con qué huella se pintó.** El servidor la lee antes que cualquier dato de
  la petición (`capturaDeLaPeticion` en `src/app/(personal)/_piso/datos.ts`; el tablero en
  `leerTablero`) y la pasa a `ProveedorEnVivo`. Leída antes, lo que la pantalla no alcanzó a
  enseñar mueve la huella después: lo peor es una lectura de más, nunca una de menos.
- **Un solo lugar decide:** `src/lib/en-vivo/al-dia.ts` (`crearPuestaAlDia`). Al quedar suscrito,
  al reconectar, al volver de una pestaña oculta y en el sondeo de respaldo hace lo mismo: lee la
  huella y la compara con la de la pantalla. Si cambió, se pone al día UNA vez por el camino normal
  (`router.refresh`, respetando «que no estorbe»); si es igual, no pide nada. `useEnVivo` lo usa,
  así que censo, ficha, pase, modo pendientes, Pendientes de hoy, Resumen y tablero quedan
  cubiertos a la vez. Las series de la ficha (`Series.tsx`) también releen al suscribirse.
- **Sin carrera nueva.** Un aviso que llega mientras se compara se junta con lo que esté por
  hacerse (una sola lectura: «todos» si la huella cambió, solo su paciente si no). Una comparación
  pedida con una recarga en vuelo se hace cuando ésta aterriza (`isPending` de `useTransition`),
  no antes ni dos veces.
- **Huella sin huecos (0701).** Por cada tabla que avisa, cuenta las filas y suma `hashtext(xmin)`;
  en adjuntos suma también el `xmin` de su archivo y cuántos están listos. No depende del orden de
  confirmación ni de los sellos. Alcance igual que lo que enseñan las pantallas: internamientos
  vivos o de hoy, pendientes abiertos, y lo que no es de un paciente (camas, configuración,
  entregas, guardias…) del servicio entero. `security definer`, el servicio sale de la sesión en
  la primera línea.

## Pruebas nuevas

- **Unitarias** (`src/lib/en-vivo/al-dia.test.ts`, 14): pintado A → suscrito → B se pone al día
  una vez; huella igual no pide nada; lectura fallida no hace nada; aviso durante la comparación
  (con y sin cambio de huella) da una sola lectura; comparación con recarga en vuelo espera;
  reconexión; pestaña oculta; sondeo; modo cuidadoso; cancelar.
- **e2e deterministas** (`e2e/en-vivo-en-toda-la-app.spec.ts`, censo, ficha y pase): el segundo
  navegador abre la pantalla con su `phx_join` retenido (`routeWebSocket`), la otra persona agrega
  un pendiente, se espera a verlo en la base, se suelta la suscripción y el texto aparece sin
  recargar. **Control negativo:** con el `src/` de foundation los tres fallan (3/3).
- **SQL** (`supabase/tests/701_huella_en_vivo_sin_huecos.sql`, dos unidades): cada tabla con
  disparador `en_vivo` está en la huella (una tabla nueva sin su renglón la hace fallar); un cambio
  sin efecto en cada una mueve la huella de A y no la de la vecina; cambio sin tocar
  `actualizado_en`, con sello más viejo y archivo listo la mueven; la vecina no ve el pendiente
  de A. **Control negativo:** contra la función de 0700 salen invisibles archivos, estancias,
  pendientes, el cambio sin `actualizado_en` y el sello más viejo.
- `e2e/dar-de-alta.spec.ts`: se quitó la espera de la suscripción; la comparación al suscribir la
  hace innecesaria.

## Intermitentes

- **modo-pendientes:214** (arreglado): la lectura final de la base era inmediata y a veces llegaba
  antes de que la toma se guardara; ahora espera con `expect.poll` (15 s). 5/5.
- **impresion-fiable:514** (arreglado): con la ficha abierta encima el enlace «Censo» estaba dos
  veces (pantalla oculta por `<Activity>` y visible) y el clic podía caer en el oculto. Ahora
  espera estar en `/hoy` y toca el «Censo» visible. 16/16 × 8 con 4 trabajadores.
- **pase-de-visita:185 / :327** (investigado, sin cambio en la app): con una recarga en vivo del
  pase en vuelo, Esc navega a `/hoy` y Next a veces hace una navegación dura de vuelta a la URL
  del pase (traza: GET del pase en vuelo, GET `/hoy`, luego GET HTML del pase). Encaja con la
  regla de Next que tras dos respuestas que no cuadran navega en duro. Tres sondas (RSC retrasado,
  `replaceState`) no la reprodujeron de forma determinista, así que la causa no quedó confirmada y
  no toqué la app. Frecuencia: :327 falló 3/10 con esta rama y 2/10 con el `src/` de foundation;
  ya estaba. En la suite completa pasó.
- **tarjeta-del-pase:504** (ajeno): falló 1 vez en la corrida ×5 (una rueda que no desplazó); solo,
  15/15 y 5/5.

## Verificación

| Paso | Resultado |
| --- | --- |
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | sin diferencias |
| `npm run pruebas` | 146 archivos, 1605 pruebas, todas pasan (14 nuevas de `al-dia`) |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento ✓ |
| `npm run build` | ✓ |
| `BD_LOCAL=gd_q2 npm run bd:todo` | 137/137 |
| `scripts/bd-reloj.sh "07:02" "23:55"` | 137/137 a cada hora (274) |
| `supabase:probar` en base reiniciada | 137/137 + 4 guiones de concurrencia ✓ |
| e2e en vivo y pase × 5 (en-vivo-en-toda-la-app, dar-de-alta, tarjeta-del-pase, pase-de-visita) | 148 pasan, 5 omitidas, 2 fallan (pase-de-visita:327 y tarjeta-del-pase:504, ver arriba) |
| pase-en-vivo × 5 + tarjeta-del-pase:504 × 5 | 20/20 |
| e2e nuevas al suscribir, control negativo con `src/` de foundation | 3/3 fallan (con la rama, 3/3 pasan) |
| e2e completa, `--trace off`, 3 trabajadores, sin reintentos | 536 pasan, 139 omitidas, 0 fallan (32.3 min) |
| en-vivo-en-toda-la-app + dar-de-alta tras el último ajuste de 0701 | 16/16 |

Nota: el último ajuste de 0701 (contar archivos listos además de su `xmin`) salió porque la prueba
700 reserva y confirma el archivo en la misma transacción, donde el `xmin` no se mueve; en la app
cada paso es su propia transacción.

## Lo que notará una persona

Si abre el censo, una ficha o el pase justo cuando un compañero agrega o cierra algo, ya lo ve en
uno o dos segundos sin tocar nada, igual que cualquier otro cambio en vivo. Antes se quedaba sin
verlo hasta que alguien más moviera algo o recargara. Si nada cambió, la pantalla no hace nada
extra. Lo mismo al volver a la pestaña o cuando regresa la red. Si está escribiendo o tiene un
diálogo abierto, se pone al día al terminar, como siempre.
