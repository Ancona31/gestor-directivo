# a1 · «Ver y asignar» del jefe y «Agregar pendiente» en un paso

Rama local `a1-ver-y-asignar`, desde `origin/foundation` (`36397bc`). Sin push ni PR. Es un arreglo:
sin migraciones, sin SQL, sin pantallas nuevas grandes. Solo datos ficticios.

## A) «Lo atorado · Ver y asignar» no hacía nada

### Lo que reporta el dueño

«Tengo "Lo atorado · 4 solicitudes sin recabar hace más de 12 horas · 8 prioritarios sin tomar", le
pico "Ver y asignar" y no hace nada. Desde Censo → ficha → pendiente sí me deja asignar.» Espera VER
la lista de lo atorado, no solo saltar al primero.

### Qué se probó para reproducirlo (honesto: el «no hace nada» literal NO se reprodujo)

Supabase local propio (`a1-asignar`, API 56721, base 56722), app compilada (`next start`, puerto
3741), como jefe con cuenta, entrando a Resumen de piso **dentro de la app** (Jefatura → Resumen, sin
recargar):

| Escenario | Chromium 390 táctil | Chromium 1280 | WebKit 390 | WebKit 1280 |
|---|---|---|---|---|
| Datos sembrados: 2 solicitudes impresas hace 14 h sin recabar | abre la ficha | abre la ficha | abre la ficha | abre la ficha |
| Lo anterior, luego ficha → «Actualizar hoy» → atrás → cerrar ficha → Censo → Resumen → «Ver y asignar» | abre la ficha | abre la ficha | abre la ficha | abre la ficha |
| La demo de staging (`demo.sh simular` + `sembrar`, 44 internados): «2 solicitudes sin recabar · 3 prioritarios sin tomar» | abre la ficha del primer prioritario (cama 214) | abre la ficha | — | — |

En todos: sin errores de consola ni de página, sin peticiones fallidas, y `elementFromPoint` en el
centro del botón devuelve el propio botón (nada lo tapa). Se revisaron también: `soloLectura` (solo
cambia el color), estado conservado por `cacheComponents` (la ficha se cierra y se vuelve a abrir
bien tras ir y volver), el service worker (no toca navegaciones ni JS; solo la página sin conexión y
el OCR) y que staging corre `develop`, cuyo código de este botón es igual al de `foundation`.

### Causa raíz (lo que sí estaba mal)

1. **El botón no llevaba a lo que promete.** `tarjetaDelJefe` mandaba a la ficha del PRIMER paciente
   (`pri[0]?.estanciaId ?? sol[0]?.estanciaId`) y nada más: la ficha abría arriba, en «Actualizar
   hoy»/«Completar protocolo», con los renglones diciendo «Toca para resolver»; el pendiente atorado
   quedaba abajo, sin señal ni «Asignar» a la vista, y **las otras 11 cosas atoradas no tenían camino
   desde ahí**. Con 4 solicitudes y 8 prioritarios, «Ver y asignar» lleva a un solo paciente
   cualquiera: en la práctica, «no hace nada» de lo que dice. Es la explicación más probable de lo
   que vio el dueño; la pantalla del jefe no se pudo ver en su teléfono.
2. **Un regreso en silencio.** `abrirFicha` hacía `if (!porId.has(id)) return;`: si el paciente del
   botón no está en el censo leído (el id viene de `prioritarios.activos`, una lectura distinta del
   censo; p. ej. si egresó entre lecturas), el toque no hace nada y no lo dice. No se pudo provocar
   con datos coherentes (la lectura de prioritarios exige pendiente abierto y el egreso cierra los
   pendientes), pero es justo el síntoma y la misma guarda dejaba **deshabilitados** los renglones
   de las listas de Resumen cuyo paciente no estaba en el censo.
3. **El mismo hueco en el tablero.** «Mis prioritarios» → renglón lleva a
   `/censo?paciente=…&pendiente=…`, y el censo ignoraba `pendiente`: la ficha abría arriba.

### Arreglo

- **«Ver y asignar» abre la lista «Lo atorado»** (la misma hoja de listas de Resumen, `ListaModal`):
  primero los prioritarios sin tomar, luego las solicitudes sin recabar (la más vieja arriba),
  «3 pendientes de 2 pacientes». Cada renglón dice por qué («Sin tomar · …», «Sin recabar hace 14 h ·
  …») y trae **«Asignar» a la derecha** (la hoja de asignar de siempre: residente → «Asignar»; tres
  toques desde la lista, y la lista se queda para seguir con los demás). Tocar el nombre abre la
  **ficha EN ese pendiente** (se desplaza al renglón y lo tiñe un momento con el acento).
  `ahora.ts`: destino nuevo `{ tipo: "lista", clave: "atorado" }`; `Atorados` lleva `pendienteId`,
  `tipo` y `nombre`. Si no hay quién abra la lista, el botón no se pinta.
- **Nunca un toque sin respuesta:** si el paciente ya no está en lo leído, aviso «Ese paciente ya no
  está en el censo de hoy» y datos frescos (`router.refresh`); los renglones de las listas solo se
  deshabilitan si no hay paciente al que ir.
- **Las listas de Resumen llevan al pendiente** (todas las de pendientes, no solo lo atorado), y el
  **censo atiende `?pendiente=`** (el «Abrir» de «Mis prioritarios»): `useLlevarAlPendiente`
  (`_piso/llevar-al-pendiente.ts`), compartido.
- En la ficha, para jefe y médico de base el encabezado dice «Toca para asignar».
- De paso: el aviso «Asignado a …» repetía el nombre del paciente cuando se asignaba desde una lista.

### Revisión de punta a punta: ¿el jefe puede asignar?

| Camino | Resultado |
|---|---|
| Ficha → pendiente → hoja «Asignar» → residente → «Asignar» | ✓ funciona (e2e nueva y `pendientes-con-ciclo`) |
| Resumen → «Ver y asignar» → lista → «Asignar» | ✓ arreglado (antes no existía) |
| Resumen → listas por tipo → botón «Asignar» del renglón | ✓ funciona |
| Tablero «Solo tú lo resuelves» → «Mis prioritarios» → «Dirigir» → residente | ✓ funciona (e2e nueva); su renglón ahora abre la ficha en el pendiente |
| Franja de prioritarios de Resumen → ficha | ✓ abre (misma `abrirFicha`, ya sin regreso en silencio) |

Otros botones de Resumen con la misma causa: la franja de prioritarios y los renglones de todas las
listas pasaban por la misma `abrirFicha`/`disabled={!p}`; quedan cubiertos por el arreglo.

## B) «Agregar pendiente» del jefe en un solo paso (añadido)

Antes: Agregar pendiente → elegir → se agrega → volver a tocarlo → Asignar o marcar prioritario.
Ahora, en el mismo diálogo, para el jefe (o su suplente):

- «¿Para un residente? (opcional)» con «Sin asignar» y la lista corta (la guardia de ahora; «Otros
  residentes» abre el resto) y un interruptor **«Prioritario»**.
- Lo que se elija ahí se aplica al guardar: el rápido de un toque o el de texto con «Agregar».
  **Sin elegir nada, un toque lo guarda como siempre** (mismo camino de antes, sin asignar).
- Prioritario (con o sin residente): `fn_pendiente_prioritario_crear` (0380) — crea, marca y dirige
  en una operación, con la clave del toque. Solo asignado: `fn_crear_pendiente` + `fn_asignar_pendiente`
  (origen «jefe») con la clave del toque; si la asignación fallara, el pendiente ya quedó y el aviso
  lo dice («Pendiente agregado, sin asignar · motivo»), sin repetir nada.
- Cada apertura empieza sin nada elegido desde el primer toque (antes de que llegue la lista de
  residentes): una e2e lo atrapó (un rápido tocado al instante guardaba el residente de la vez
  anterior).
- Médico de base: sin cambio (ya agregaba y asignaba en un paso desde 0352; no marca prioritario ni
  completa). Residentes: sin cambio.

Archivos: `_piso/PedirDelJefe.tsx` (gancho y opciones), `_piso/acciones-pedir-jefe.ts` (acción de
servidor), y unas líneas en `Ficha.tsx` (`AgregarPendiente`, que también usa el Censo).

## Archivos

Nuevos: `src/app/(personal)/_piso/PedirDelJefe.tsx`, `_piso/acciones-pedir-jefe.ts`,
`_piso/llevar-al-pendiente.ts`, `e2e/ver-y-asignar.spec.ts`, capturas.
Tocados (lo mínimo, por la fusión con valoraciones): `hoy/HoyEnElPiso.tsx` (atorados con ids, lista
«atorado», `abrirFicha`), `hoy/piezas-hoy.tsx` (destino «lista»), `_piso/Ficha.tsx` (texto del
encabezado y opciones del jefe en `AgregarPendiente`), `_piso/contexto.tsx` (texto del aviso),
`censo/page.tsx` y `censo/Censo.tsx` (`?pendiente=`), `lib/dominio/hoy/ahora.ts` y su prueba,
`globals.css` (tinte `data-enfocado`). Sin SQL ni `bd.ts`.

## Pruebas

`e2e/ver-y-asignar.spec.ts` (7, más la de WebKit cuando hay WebKit en la máquina):
- «Ver y asignar» a 390 táctil (Chromium y **WebKit**) y a 1280, entrando por la navegación de la app
  e yendo a Censo y de vuelta: abre «Lo atorado» con los 3, «Asignar» desde el renglón asigna
  (origen `jefe` en la base), el nombre abre la ficha con el renglón a la vista y su «Asignar».
- Tablero «Mis prioritarios»: «Dirigir» asigna y el renglón abre la ficha en el pendiente (390/1280).
- «Agregar pendiente» del jefe: residente + rápido (asignado), prioritario + residente + texto
  (prioridad y asignación), y sin elegir nada (ni asignación ni prioridad) (390/1280).

**Sin el arreglo falla** (corrida contra la compilación anterior): las de «Ver y asignar» en
`expect(lista).toBeVisible()` (no existe la lista: el botón abre una ficha) y las de «Agregar» en
`[data-opciones-jefe]`. Con el arreglo pasan (10 de 10 con `--repeat-each 2`). La antigüedad se
mueve en la base: no dependen de la hora.

## Verificación

Entorno: Supabase local propio `a1-asignar` (carpeta del scratchpad `a1/`, API 56721, base 56722,
`SUPABASE_BD_PUERTO=56722`), app de e2e en `E2E_PUERTO=3741`. `supabase/config.toml` del repo no se
tocó (se usó una copia en el scratchpad).

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 102 archivos, **1080 pruebas, todas pasan** |
| `npm run build` | compila |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `bd:todo` | no aplica: no se tocó SQL |
| E2E completa, Chromium, `--trace off`, `--workers 3`, base recién reiniciada | **339 pasan, 0 fallan**, 126 omitidas por diseño (capturas y las que piden su variable); 14.9 min |
| Después de la corrida completa: `useLlevarAlPendiente` compartido, `?pendiente=` del censo y la prueba del tablero. Recompilado y corridas `ver-y-asignar`, `prioritarios-jefe`, `hoy-en-el-piso`, `pendientes-con-ciclo`, `censo-pantallas`, `censo-pantallas-2`, `censo-vistas`, `defectos-piso`, `navegacion-bloques`, `jefatura` | **59 pasan, 0 fallan**, 1 omitida |

## Capturas

`docs/capturas/a1-ver-y-asignar/` (`CAPTURAS_A1=1 npx playwright test e2e/ver-y-asignar.spec.ts`):
390, 390 WebKit y 1280: tarjeta, lista «Lo atorado», hoja de asignar desde la lista, ficha en el
pendiente; 390 y 1280: «Agregar pendiente» con residente y con prioritario.

## Dudas

1. El «no hace nada» literal no se reprodujo; si después del arreglo el dueño aún ve un toque sin
   respuesta, haría falta una grabación o el `id` del botón en su teléfono (el aviso nuevo «ya no
   está en el censo de hoy» lo delataría si fuera la causa 2).
2. Asignar un prioritario desde la lista usa la asignación de siempre (queda «para R2»); sigue «sin
   tomar» hasta que el residente diga «Voy yo», así que se queda en lo atorado. Si el dueño prefiere
   que dirigirlo lo saque de lo atorado, es una regla a decidir.
