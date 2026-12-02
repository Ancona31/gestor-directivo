# e1 · Hoy en el piso, opción B «Lo urgente primero»

Rama `e1-hoy-en-el-piso-b`, desde `origin/foundation` en c55e530. Fuente: entrevista del 2 dic
(puntos 1–5, 13–14, 17), respuestas de la mañana del 2 dic, maqueta v2 aprobada
(`docs/maquetas/hoy-en-el-piso.html`, acomodo 1), mesa 00 (paquete 3) y 03 (§2, entrada única).
Sin migraciones, sin SQL nuevo, sin tocar entrega, embudos, censo ni Configuración.

## Qué quedó, por punto

| Punto | Estado | Dónde |
|---|---|---|
| Teléfono como la maqueta v2: Requiere atención → Listos para programar → El piso ahora → Pendientes por tipo → Cómo va la guardia → Salidas → Preparar para mañana → Programados | Hecho | `src/app/(personal)/hoy/HoyEnElPiso.tsx` |
| Escritorio, acomodo 1: franja «El piso ahora» a todo lo ancho y tres columnas (Requiere atención + Pendientes · Preparar + Guardia · Listos + Programados + Salidas) | Hecho (≥ 1280 px) | mismo archivo; cada bloque existe una vez (columnas `display: contents` y `order-*`) |
| 1024 px: dos columnas, «Listos para programar» arriba a la derecha y «Preparar para mañana» baja | Hecho | idem (orden lg: Listos, Preparar, Programados, Guardia, Salidas) |
| Pendientes por tipo sin los tipos en cero | Hecho; `GRUPOS_FIJOS` eliminado | `gruposConPendientes` (`src/lib/dominio/hoy/piso.ts`) |
| «Listos para programar» con cama, paciente, diagnóstico corto, «Completo y apto» / «Falta confirmar que es apto» y días que lleva listo; sin rojo; vacío «Nadie espera fecha» en un renglón; un toque abre la ficha en ese pendiente | Hecho | `listosParaProgramar` (`src/lib/dominio/hoy/programacion.ts`), armado en el servidor (`hoy/page.tsx`) |
| «Programados» por día: hoy (por operar), mañana (remite a «Preparar para mañana»), días posteriores; sin hora/sala/cirujano | Hecho | `programadosPorDia`, armado en el servidor |
| Tarjeta «Ahora»: una tarjeta, un botón, escalera fija en dominio puro con pruebas | Hecho | `src/lib/dominio/hoy/ahora.ts`, vista `TarjetaAhoraVista` (`hoy/piezas-hoy.tsx`) |
| ↳ 1 prioritario del jefe | Reservado solo en el código: `EntradaAhora.prioritario` (hoy siempre `null`) y un comentario en el lugar de la franja (debajo de la tarjeta). El marcador «Próximamente» de la maqueta no se pinta (ajuste 1) | |
| ↳ 2 lo dejado a medias | Borrador del ingreso o de un embudo de salida de ESTE aparato y esta persona (sessionStorage); «Continuar» reanuda (`?retomar=` en el ingreso, `anotarReanudar` en las salidas) | `useBorradorAMedias` |
| ↳ 3 entrega | En la ventana (05:00–corte), sin cerrar y si me toca: «Entregar guardia» (puedo cerrarla) o «Ver la entrega» (mi guardia recibe) | `miPapelEnLaEntrega` |
| ↳ 4 sugerencia | Principio quirúrgico sobre `siguientePaso`: lo que deja listo a un paciente («A la 312 solo le falta X para estar lista») > egresar (libera cama) > confirmar «completo y apto» > marcar salida > completar protocolo > resolver impedimento > actualizar hoy > pendientes. Empate: quien espera en urgencias, luego más días de estancia. «Empezar» abre la ficha. Quien ya espera fecha del jefe no se sugiere. | `sugerencia` |
| ↳ 5 al corriente | «Piso al corriente», sin botón | |
| Médico de base: «Tus pacientes» (N, cuántos necesitan algo y qué) | Hecho; «Ver mis pacientes» abre la lista de los suyos con lo que le falta a cada uno (ver decisiones) | `misPacientes` |
| Requiere atención baja un lugar; una sola acción primaria por pantalla | Hecho: el único botón relleno es el de la tarjeta; los botones de las listas son tintados (prueba e2e cuenta uno) | |
| Caderas esperando cirugía (horas y nombres) dentro de Requiere atención | Hecho, con la definición ya existente (`relojMeta` + `inicioRelojMeta` de `armarCenso`); rojo solo si alguna pasó la meta | `caderasEsperando` |
| «No se entregó» solo para el jefe y la guardia a la que le tocaba | Hecho (presentes y ausentes de esa guardia; si la cerraba la que recibe, esa) | `veNoSeEntrego` |
| Buscador de paciente (nombre sin acentos, NSS ≥ 4 dígitos, cama) que lleva a la ficha, resultados bajo el campo, arriba de la pantalla | Hecho | `buscarPacientes`, `BuscadorPaciente` |
| Renombrar «Prioritarios» (graves) | La sección desaparece: los graves son el primer renglón de «Requiere atención» («N pacientes graves»), como la maqueta | |
| Presupuesto de color | Título en color solo para lo que pide acción: graves y caderas pasadas de la meta (rojo), espera de cama y fuera de la unidad por arriba del umbral (naranja). Lo demás en negro; los mosaicos conservan su tono como en la maqueta | |

## Decisiones tomadas (sin preguntar, como se pidió)

1. **«Listo desde» sin migración.** El censo que ya recibe todo el personal (RLS, `app.censo_del_dia`) trae
   en `programar.historial` el linaje del pendiente con los eventos deshechos marcados (mismo filtro que
   `app.programacion_servicio`). `listoDesde` aplica la misma regla en TypeScript: último «nace»/«listo» no
   deshecho, si no su nacimiento. Así no se amplía ninguna función `security definer`, no se toca el JSON
   del censo (la prueba 230 lo compara byte a byte) y la lectura de Hoy no hace una consulta más. Lo arma
   el servidor (`hoy/page.tsx`) y lo pasa a la vista. Diferencia conocida: la condición viva de la app
   (`condicionProgramar`, la misma que usa la ficha) no da por listo un «Programar» guardado como
   condicionado aunque ya cumpla; la base lo daría listo «desde ahora». Se queda la de la ficha para que
   Hoy y la ficha digan lo mismo; la sincronización de cada hora lo pone listo.
2. **Días listo**: días de calendario en la zona de la unidad (`paredEnZona`, zona de fábrica), 0 = «Hoy ·
   quedó listo», como la maqueta.
3. **«Ver mis pacientes»** abre, dentro de Hoy, la lista de sus pacientes con el siguiente paso de cada uno
   (toque → ficha). No enlaza al censo porque el censo aún no filtra por médico desde la URL y lo trabaja
   otro escritor (paquete 6, «Mis pacientes»); cuando exista, basta cambiar el destino `mis_pacientes`.
4. **Renglón de Listos** abre `/censo?paciente=…&pendiente=…` (`rutaProgramar`, el mismo enganche que el
   tablero del jefe y el futuro bloque de Quirófano): la ficha en ese pendiente.
5. **El jefe** ve la tarjeta «Ahora» con el botón tintado (lectura, propuesta 03 §2.4); su acción principal
   vive en el tablero.
6. **Entrega**: el acceso de vidrio del encabezado («Entregar guardia» / «Entrega de guardia») se conserva en
   la ventana (lo usan el flujo y sus pruebas; no es un botón relleno). El renglón «Toca entregar la
   guardia» de la maqueta sale en Requiere atención solo si la tarjeta «Ahora» no lo está mostrando ya
   (p. ej. hay un borrador a medias), con botón tintado.
7. **«Falta en la Guardia X»** pasa de la línea de la guardia a un renglón de Requiere atención (como la
   maqueta); `LineaGuardia` y `LineaEntrega` siguen igual para el tablero del jefe.
8. **Ocupación** de «El piso ahora»: carga real / camas · % y la barra con lo que la forma, todo de la base
   (`app.ocupacion_servicio`, 0243): en piso = camas propias ocupadas, esperando cama = `en_espera_cama`,
   en otro servicio = el resto de la carga real (prestadas, de otro servicio o fuera del catálogo). Antes el
   encabezado decía camas propias/camas; la maqueta y la sobreocupación hablan de carga real.

## Ajustes del coordinador (segunda vuelta)

1. **Fuera la franja punteada «Prioritarios del jefe · Próximamente».** El personal no la ve. Quedan el
   escalón 1 de `tarjetaAhora` y un comentario en `HoyEnElPiso.tsx` donde irá la franja.
2. **Encabezado compacto en escritorio (≥ 1024 px).** `Pantalla` tiene dos props nuevas y opcionales:
   `compactoEscritorio` (título, subtítulo, `aLaDerecha` y acciones en una línea, sin la barra de arriba) y
   `aLaDerecha` (aquí, el buscador; en el teléfono va debajo del subtítulo). Por omisión todo sigue igual en
   las demás pantallas. Las acciones se pintan una sola vez: en la barra (teléfono) o al final de la línea
   (escritorio, tras hidratar con `matchMedia`), para no duplicar el acceso a la entrega. En el teléfono el
   título grande se queda.
3. **«Listos para programar»: los 4 que más días llevan** y una línea «y N más» que despliega el resto
   («Ver menos» lo vuelve a plegar), en teléfono y en escritorio.
4. **«y N más» de Requiere atención abre la lista completa** al tocar el renglón: graves («Pacientes
   graves»), caderas («Caderas esperando cirugía», captura `1280-caderas-lista.png` con las 8), espera de
   cama («En espera de cama»), fuera de la unidad con más de uno («Fuera de la unidad»); «sin ayuno» lleva a
   «Preparar para mañana», que los tiene todos.

### Primera vista medida con Playwright (demo sembrada, encabezado del bloque completo dentro de la ventana, sin desplazar)

`docs/capturas/e1-hoy-en-el-piso/primera-vista.json` (lo escribe la spec de capturas):

| Ventana | Dentro | Fuera |
|---|---|---|
| 1280 × 800, día normal y ventana de entrega | El piso ahora, Requiere atención, Preparar para mañana, Listos para programar, **Programados**, Cómo va la guardia | Pendientes del piso, Salidas |
| 1440 × 900, día normal y ventana | los cinco más Cómo va la guardia y Salidas | Pendientes del piso |
| 1024 × 768, día normal y ventana | El piso ahora, Requiere atención, Listos para programar | Preparar para mañana, Programados, Pendientes, Guardia, Salidas |

Meta cumplida: los cinco a 1280 × 800 y El piso ahora, Requiere atención y Listos a 1024.

## Diferencias con la maqueta (comparadas con las capturas)

- **Encabezado en escritorio**: una sola línea (título, servicio, fecha/hora y pacientes, buscador y
  acciones a la derecha), con la opción nueva `compactoEscritorio` de `Pantalla` (ajuste 2). En la ventana
  de entrega, con la píldora «Entrega de guardia» en esa línea, la fecha se parte en dos renglones a 1280.
- **Listos para programar en escritorio**: el diagnóstico va en un renglón (completo en `title` y en la
  ficha) para que «Programados» asome a 1280 × 800.
- **Programados** en escritorio muestra el nombre completo (la maqueta, solo apellidos).
- **Preparar para mañana**: el aviso de anticoagulante es la `AlertaClinica` de siempre (más alta que la
  franja compacta de la maqueta). Las casillas son píldoras en escritorio y renglones en el teléfono, como
  la maqueta.
- **Entrega en «El piso ahora»**: cuando la entrega «no se entregó» y quien mira no es el jefe ni esa
  guardia, la celda no sale y la de la guardia ocupa su lugar.
- **Ventana de entrega**: en las capturas la tarjeta dice «Tu guardia recibe el piso · Ver la entrega»
  (la residente es de la guardia que recibe). «Toca entregar la guardia» no se pudo capturar con la demo:
  quién puede cerrarla lo calcula la base con la hora real y solo el reloj del navegador se fija. Lo cubren
  las pruebas de dominio.
- Los textos de la demo (graves con motivos largos, «Otros 10 nuevos») hacen los renglones más altos que
  en la maqueta.

## Pruebas nuevas

- `src/lib/dominio/hoy/hoy.test.ts` (27, reloj fijo): escalera de la tarjeta «Ahora» (los cinco escalones,
  orden, médico de base, empates), listos con días y regla de «listo desde», programados por día, tipos en
  cero ocultos, caderas, visibilidad de «No se entregó», papel en la entrega y buscador.
- `e2e/hoy-en-el-piso.spec.ts`: servicio propio, reloj del aparato fijo fuera de la ventana; tarjeta con un
  solo botón relleno en la pantalla, sin el marcador «Próximamente», ningún tipo en cero, listos vacío en un renglón,
  buscador → ficha, «Empezar» → ficha.
- `e2e/capturas-hoy-en-el-piso.spec.ts` (solo con `CAPTURAS_E1_HOY=1` y la demo).
- Ajustadas a la opción B: `censo-pantallas` (cifras de Hoy), `espera-cama` (renglón de espera y
  ocupación), `fuera-de-la-unidad` (renglón y lista desde «El piso ahora»), `residentes-guardias` (textos
  de la celda de entrega y «Falta en la Guardia A» en Requiere atención).

## Verificación (resultados reales)

Entorno: Supabase propio `gd-e1hoy` (API 59821, base 59822; carpeta propia del scratchpad `e1hoy/`), app de
e2e en `E2E_PUERTO=3791`, Postgres 16 desechable en `/tmp/pg-e1hoy` (puerto 59732; el usuario postgres no
puede escribir en el scratchpad) para `bd:todo`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 87 archivos, 922 pruebas, todas pasan (con la máquina cargada por otros escritores, dos del PDF y una de egresos agotaron su tiempo; repetidas sin carga, todas pasan) |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run build` | compila |
| `BD_LOCAL=e1_hoy npm run bd:todo` | 75 ✓, 0 ✗ (sin SQL nuevo) |
| `bd:demo:probar` | no corrido: no toqué la demo ni nada que siembre o lea |
| e2e completa, Chromium, `--workers=3 --trace off`, árbol final (segunda vuelta) con la demo sembrada | **272 pasan, 2 fallan, 107 omitidas** (26.5 min, con otros escritores corriendo en la misma máquina: carga ~30). Las dos (`campos-fecha-hora.spec.ts:129`, WebKit, y `ficha-lecturas.spec.ts:53`, teléfono) fueron tiempos agotados y pasan al repetirlas solas (7 de 7). Omitidas: capturas y mediciones que piden su variable de entorno |
| e2e de Hoy (segunda vuelta): `hoy-en-el-piso`, `censo-pantallas`, `espera-cama`, `fuera-de-la-unidad`, `residentes-guardias`, `entrega-correcciones`, `censo-contraido` | **54 pasan, 0 fallan** |
| Primera corrida completa (primera vuelta) | 273 pasan, 1 falla intermitente ajena (`defectos-piso.spec.ts:333`, sola 3 de 3) |

Una corrida completa anterior (antes de ajustar las pruebas a la opción B) dio 11 fallas: 9 eran textos y
selectores de Hoy que cambiaron con la opción B (ajustados arriba), 1 la casilla de «Preparar para mañana»
sin `id` (corregida: casilla real con `id`, como `Casilla`) y 2 intermitentes ajenas a Hoy.

**Preexistente, no de esta rama:** `configuracion-correcciones.spec.ts:101` (teléfono, «‹ Configuración»)
falla de forma intermitente: `boundingBox()` nulo justo después de `toBeVisible()`. En un worktree de
c55e530 sin mis cambios falló 2 de 5 (`--repeat-each 5`); en esta rama, 3 de 5. Son pantallas de
Configuración, que no toqué.

## Capturas

`docs/capturas/e1-hoy-en-el-piso/` (demo sembrada; `CAPTURAS_E1_HOY=1 npx playwright test
e2e/capturas-hoy-en-el-piso.spec.ts`): `390`, `1024`, `1280`, `1440` × `normal` (14:30) y `ventana`
(06:40), claro; `390-oscuro-*`; `390-buscador`; y la página completa de `390-normal`, `1280-normal` y
`1024-ventana` (`-completa`). La spec también escribe las demás páginas completas; no se suben para no
engordar el repo.

## Notas

- En el scratchpad compartido, al crear mi carpeta de Supabase sobrescribí por error `config.toml`,
  `demo/`, `local/` y `tests/` de `sb/supabase/`, que eran de un escritor anterior (su worktree ya no
  existe). Mi entorno quedó en `e1hoy/`.
- Lo que falta para la etapa siguiente: el prioritario del jefe (escalón 1 y la franja fija), «Recibido» de la
  guardia que entra (lo hace el escritor de la entrega) y el filtro «Mis pacientes» del censo.
