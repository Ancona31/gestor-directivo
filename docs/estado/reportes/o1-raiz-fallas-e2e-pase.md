# o1 · Causa de raíz de las dos fallas e2e del pase

**Rama:** `o1-raiz-fallas-e2e-pase`, sobre `foundation` (a9c8677, con 0691 y 0700). Sin migraciones.
Sin push ni PR. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

## En una línea

1. «Dar de alta» se desprendía porque **todo el pase del teléfono se desmontaba y se volvía a montar
   justo después de hidratar**: se pintaba en su lugar y en seguida se mudaba al `body` con un
   portal. No era la evidencia, ni el en vivo, ni el cupo de renglones. Ahora el pase vive en su
   lugar desde el servidor y nunca se muda.
2. El «fijo atrapado» era real: el aviso **«Sin conexión en vivo» de l1 vivía dentro de la escena**,
   que la ficha empuja y las alertas retraen. Con la ficha abierta quedaba atrapado siempre; la
   prueba solo lo veía cuando medía a media animación. Ahora va al `body`. Además, la prueba ya no
   espera 700 ms fijos sino a que la escena quede quieta, y no mide «el fondo» mientras la pantalla
   todavía carga.

## 1 · `dar-de-alta.spec.ts:185` («Element is not attached to the DOM»)

### Cómo se encontró

Sonda temporal (ya borrada) con un `MutationObserver` desde el primer byte y un vigía del primer
cuadro en que el botón tiene `__reactProps` (hidratado). Una corrida a 390×560:

```
144ms PONE DIV[data-pase-telefono] en DIV[data-escena]        ← HTML del servidor
402ms HIDRATADO                                               ← el botón ya responde
418ms QUITA DIV[data-pase-telefono] de DIV[data-escena]       ← 16 ms después
418ms PONE  DIV[data-pase-telefono] en BODY                   ← otro nodo, montado de cero
```

Lo mismo a 320×568 (hidrata a 528 ms, se muda a 543 ms) y a 844×390. Después de eso, en 6 s, **nada
más** desmonta el botón: ni la lectura de la evidencia, ni el en vivo, ni el cupo de renglones.

### Causa

`PaseDeVisita.tsx` hacía `montado ? createPortal(pantallaTelefono, document.body) : pantallaTelefono`,
con `montado` de un `useSyncExternalStore` que vale `false` en el servidor y al hidratar. Después
de hidratar, React vuelve a pintar con `true`; un portal es otro padre, así que React desmonta todo
el árbol del teléfono y lo crea de nuevo. `esperarHidratacion` veía el botón del servidor ya
hidratado y, en esa ventana, `scrollIntoViewIfNeeded` tomaba un nodo que estaba por salir. Con más
trabajo entre hidratar y ese segundo pintado (l1 y sobre todo n2: tira de evidencia, `CajaDesplaza`
que mide, lectura de vecinas) la ventana creció y en CI se volvió casi segura. Venía de p2 (así se
diseñó), por eso ya se había visto una vez antes de n2.

El portal existía para que la escena no encogiera ni moviera el pase: si un ancestro tiene
`transform` o `scale`, lo fijo se vuelve relativo a él. Las hojas que retraen, las alertas y menús
(`scale` en `[data-escena]`) y el empuje de la ficha transforman la escena.

### Arreglo

- El pase del teléfono **se queda en su lugar** desde el servidor: sin portal y sin `montado`.
- `globals.css`: mientras el pase del teléfono se ve (fuera de la consulta de mesa), la escena que
  lo contiene no se transforma: `transform: none !important` y `scale: none !important`. Gana al
  estilo en línea de las hojas y del empuje, y a las animaciones del resorte. Van en dos reglas: en
  una sola, el minificador de CSS las fundía en `transform: scale(1) translate(0) rotate(0)`, que
  NO es `none` y sí atrapa lo fijo (se comprobó en el CSS compilado).
- En pantallas de mesa la regla no aplica: las hojas siguen retrayendo la escena como siempre.

### Prueba nueva

`dar-de-alta.spec.ts` › «pase del teléfono: la zona de acciones y la tarjeta no se remontan…».
Guarda el **primer** nodo del botón y de la tarjeta que pone el HTML del servidor (el que React
hidrata) y comprueba que lo que se ve sigue siendo ese nodo:

- al hidratar;
- cuando llega la evidencia: otra persona sube una Rx (aviso en vivo de `archivos`) y aparece la
  tira; luego otra foto (2 miniaturas);
- tras un aviso en vivo de otra cosa (el nombre del paciente cambia por psql y se ve solo);
- a 390×844, 844×390 (acostado: los filtros suben a la barra) y 320×568 (otro cupo de renglones);
- con el menú abierto (`scale` en la escena), con la escena empujada o retraída (`transform` en
  línea), y con la hoja «¿Para cuándo?» encima: el pase mide exactamente la pantalla y ningún
  ancestro suyo está transformado.

Controles negativos: con el build de `foundation` falla en «al hidratar» (el botón no es el del
servidor); sin la regla de `globals.css` falla en «con el menú abierto» (la escena queda
transformada sobre el pase).

## 2 · `barra-pegada-abajo.spec.ts:159` («fijos atrapados tras la ficha», WebKit 744×1133)

### Quién era el fijo

`DIV.pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-ar…` es el contenedor del aviso
flotante «Sin conexión en vivo» de `ProveedorEnVivo` (l1, `_piso/EnVivo.tsx`). `PastillaPase` tiene
las mismas primeras clases, pero vive en el layout, fuera de la escena. El contenedor del aviso
existe siempre (aunque el aviso esté vacío tiene caja), y `ProveedorEnVivo` se monta dentro de los
hijos de `MarcoBloques`, o sea dentro de `[data-escena]`. Es un fijo dentro del contenedor que se
anima con transform: justo lo que b1 quiso impedir.

### ¿Transición en curso o transform pegado?

Transición en curso, sobre un defecto real:

- El valor visto, `-208.32`, es 744 × 0.28: la escena **totalmente empujada**, no a medio regreso.
  Al cerrar, `ResorteCompositor.ir(0)` ya escribe `none` en línea y la animación solo decora con
  `fill: backwards`. Así que `-208.32` 700 ms después solo puede ser el primer cuadro de una
  animación de regreso que en WebKit con carga todavía no arrancaba. El respaldo de `vigilar` la
  termina siempre; no hay un caso en que se quede pegado.
- Aun así el defecto es real: con la ficha abierta, ese fijo queda atrapado el 100 % de las veces.
  La prueba solo lo veía si medía a media animación, de ahí lo intermitente.

Control negativo determinista: se agregó la revisión con la ficha abierta (escena empujada y quieta).
Con el código de `foundation` falla 2 de 2 (Chromium y WebKit, 390×844) con exactamente el mismo
`DIV` que en CI, con `transform: matrix(1, 0, 0, 1, -109.2, 0)`.

### Arreglo

- `ProveedorEnVivo` pinta el aviso con un portal al `body`, fuera de la escena, y solo en el cliente:
  empieza sin aviso y se monta una sola vez, ya en su lugar (no se muda después de hidratar). React
  19.3 oculta también los portales de las rutas que `<Activity>` esconde. De paso lleva
  `data-fijo-abajo` y resta `--desfase-viewport` como los demás fijos de abajo de b1.
- La prueba:
  - con la ficha abierta espera a que la escena esté empujada y quieta, y revisa que ningún fijo
    quede atrapado (antes solo se revisaba en reposo, donde no hay transform);
  - tras cerrar, en vez de 700 ms fijos espera la condición: escena sin transform, sin
    `data-moviendo` y sin animaciones del resorte vivas.

### La otra falla que apareció al reproducir (WebKit, «censo» y «de regreso»)

Al correr la prueba 20 veces con 4 workers falló 6 veces, todas en WebKit y todas en
`alFondoSinTapar` al llegar al Censo o de regreso al Resumen: «el último elemento queda arriba de la
barra» con el fondo del contenido muy por debajo de la pantalla. La sonda de desplazamiento (ya
borrada) mostró la causa: al medir, la página aún tenía el alto del esqueleto (por ejemplo 844 px o
1133 px) y después llegaba el contenido (1205 px). El título «Censo» se ve desde el esqueleto
(`CargandoPiso` pinta `Pantalla` con su título), así que esperar el título no bastaba. No es un
defecto de la app: la prueba medía antes de tiempo. Ahora `alFondoSinTapar` espera primero a que la
escena visible no tenga marcadores de carga (`.animate-brillo` de `Esqueleto`).

## Frecuencia antes y después

Local, build de producción, `--trace off`, Supabase local propio (`gd_o1`).

| Prueba | Antes (`foundation`) | Después |
| --- | --- | --- |
| `dar-de-alta:185`, ×10, 4 workers | 2 de 10 fallan | 0 de 10 |
| `dar-de-alta:185`, ×20, 8 workers | — | 0 de 20 |
| `dar-de-alta.spec.ts` completo, ×10, 4 workers | — | 50 de 50 |
| Prueba nueva de remonte, build de `foundation` | falla 1 de 1 (control) | 10 de 10 (×10, 4 workers) |
| `barra-pegada-abajo:159`, ×10 (Chromium + WebKit), 4 workers | 6 de 20 fallan (WebKit: medía con la página cargando); «fijos atrapados» 0 de 20 en local (en CI, intermitente) | 20 de 20 |
| Guarda con la ficha abierta, build de `foundation` | falla 2 de 2 (control) | pasa |
| `barra-pegada-abajo.spec.ts` completo, ×10, 4 workers | — | 40 de 40 |

En CI, `dar-de-alta:185` fallaba 2 de 2; en local, con 4 workers, 2 de 10. Las dos fallas de CI
quedan explicadas por las causas de arriba y se volvieron deterministas en los controles negativos.

## Qué cambió

- `src/app/(personal)/hoy/pase/PaseDeVisita.tsx`: sin portal ni `montado`; el pase del teléfono en su
  lugar.
- `src/app/globals.css`: la escena que contiene el pase del teléfono visible no se transforma.
- `src/app/(personal)/_piso/EnVivo.tsx`: el aviso flotante, por portal al `body`, solo en el cliente.
- `e2e/dar-de-alta.spec.ts`: prueba nueva de identidad de nodos (y sus ayudas: dibujo ficticio y
  subida de una Rx como lo hace la app).
- `e2e/barra-pegada-abajo.spec.ts`: guarda con la ficha abierta; esperas por condición
  (`escenaEmpujada`, `escenaQuieta`, `contenidoCompleto`) en lugar de 700 ms fijos.

No se subió ningún timeout, no se agregaron reintentos ni se saltó ninguna prueba.

## ¿Le pasaba a personas reales?

- **El remonte del pase, sí.** Al abrir el pase con la página recargada (o la app recién abierta en
  esa pantalla), justo cuando el pase ya respondía, se borraba y se volvía a dibujar entero. En un
  teléfono lento esa ventana es más larga. Un toque en ese momento podía perderse. También se
  perdían el foco, el desplazamiento del carril y el de los recuadros. Entrar al pase desde la app,
  sin recargar, no lo provocaba. Ya no pasa.
- **El aviso atrapado, sí, pero rara vez se notaba.** Solo se ve cuando no hay conexión en vivo. En
  ese caso, al abrir una ficha en el teléfono o el iPad mini, el aviso «Sin conexión en vivo» se iba
  de lado con la lista y quedaba atenuado detrás de la ficha, en vez de quedarse en su lugar. Con
  una alerta o un menú abierto, se encogía con la pantalla. Ya no pasa.
- **La falla de «censo / de regreso», no.** Era la prueba midiendo mientras la pantalla todavía
  cargaba.

## Hallazgos fuera de alcance (no tocados)

- **En vivo: lo que cambia entre que se pinta la pantalla y que el canal queda suscrito no llega.**
  `useEnVivo` solo anota «refresca todo» al reconectar, no en la primera conexión. El sondeo de
  respaldo arranca a los 5 s con la primera lectura como base, y no corre si el canal conecta antes.
  Se vio con la prueba nueva: una Rx subida justo al hidratar no apareció en 20 s. Por eso esa prueba
  espera la respuesta «ok» de Realtime al tema `en-vivo:` antes de mandar avisos. Conviene ponerse
  al día una vez al quedar suscrito si la huella cambió desde el render del servidor.
- **`pase-de-visita.spec.ts:185` (ajena, intermitente).** Falló 1 vez en la corrida de las tres
  specs (y 1 de 12 con 4 workers). Sola pasa 3 de 3. Con el build de `foundation` también falla
  (2 de 24 con 4 workers), así que no la causa este cambio. En la e2e completa pasó. Síntoma: la hoja «Agregar pendiente» se
  pierde porque la página se recarga entera («navigated to /hoy/pase?paciente=…»), o el pendiente no
  se guarda. Causa probable: la misma familia que l1 describió para `:323`. En modo «directo», el pase
  hace `router.refresh()` con una hoja abierta mientras la dirección (`?paciente=`) se cambia con
  `history.replaceState` fuera del router de Next. Con carga, Next termina haciendo una navegación
  dura.

## Verificación

Stack propio: `gd_o1` (API 56621, BD 56622), app en 3171. `supabase/config.toml` restaurado,
`.env.local` borrado y stack detenido al terminar. Las capturas que la e2e completa vuelve a
generar en `docs/` (m1, m2, f1, t1, u1) se devolvieron a su versión.

| Comando | Resultado |
| --- | --- |
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con Prettier |
| `npm run pruebas` | 145 archivos, 1591 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | pasa (migraciones, frontera, secretos, aislamiento) |
| `npm run build` | compila |
| `dar-de-alta.spec.ts` ×10 (4 workers) | 50 de 50 |
| `barra-pegada-abajo.spec.ts` ×10 (4 workers) | 40 de 40 |
| `tarjeta-del-pase`, `pase-de-visita`, `en-vivo-en-toda-la-app` | 21 pasan, 1 se salta (capturas), 1 falla: `pase-de-visita:185`, ajena (ver arriba) |
| e2e completa (`--trace off`, 3 workers, 25 min) | 531 pasan, 139 se saltan por su propia condición, 2 fallan (ajenas, abajo) |

### Las dos fallas ajenas de la e2e completa

Repetidas solas, 3 veces cada una: **3 de 3** las dos.

- `impresion-fiable.spec.ts:514` («censo 390: el modal de impresión abre siempre…»): tras
  `goBack()` a /hoy, `getByRole("link", { name: "Censo" }).first()` resolvió a un enlace «Censo»
  con `aria-current="page"` que no estaba visible: el de la ruta del Censo que Next guarda oculta
  (`<Activity>`). Causa probable: el localizador toma la copia oculta cuando el orden del DOM cambia
  con carga. Es de la prueba y no toca lo de esta rama.
- `modo-pendientes.spec.ts:214` («dos residentes a la vez…»): lee la base con `psql` una sola vez
  (esperaba 2 tomas y había 1) sin esperar a que se guarde la segunda. Es la misma que l1 ya reportó
  como intermitente.
