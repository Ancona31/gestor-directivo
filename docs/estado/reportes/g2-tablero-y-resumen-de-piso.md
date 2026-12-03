# g2 · Tablero del servicio (visión global) y Resumen de piso

Rama local `g2-tablero-y-resumen-de-piso`, desde `origin/foundation` (e647fcc). Fuente: entrevista
del 2 dic, puntos 28–31 (`docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md`) y la maqueta v2
aprobada `docs/maquetas/tablero-del-servicio.html` (acomodo 1 «Cuatro bloques», estado «Hoy: solo
Piso»). Sin push ni PR. Solo datos ficticios. No se tocó el censo ni su impreso, el flujo de la
entrega, los embudos (salvo un texto de ayuda, ver «Decisiones») ni Quirófano.

## Qué quedó, por punto

### 1. Tablero del servicio, acomodo 1 (`src/app/(personal)/jefatura/Tablero.tsx`)

| Pieza | Estado |
|---|---|
| Franja «Solo tú lo resuelves» (`_componentes/ZonaJefe.tsx`) | Hecha. Celdas: avisos de acceso (PIN bloqueado / dispositivo nuevo), altas recientes, entrega de guardia. Cada celda resume y al tocarla abre debajo su lista con los botones de siempre (`AvisosAcceso`: «Desbloquear», «Revisar», «Listo»): dos toques. La celda de la entrega aparece si hoy «No se entregó» o hubo entregas no hechas en el mes; su lista trae el texto del día, la cuenta del mes por guardia, la última entrega con su acuse («Recibida por… / Sin acuse»), la anterior y «Entregas anteriores ›». Celda en cero no se pinta; sin nada, una línea «Nada por resolver…». |
| «Mis prioritarios» | No se pinta. Punto de extensión en código: `ClaveCelda` incluye `"prioritarios"` y el comentario marca dónde entra como primera celda. |
| Bloque Piso | Carga real (cifra, barra y desglose en piso / cama prestada / urgencias; los fuera sin cama se dicen aparte), camas propias, esperan cama con cuántos pasan del umbral del servicio (`umbralEsperaCama` de la configuración, el mismo de 0193/0217, no fijo), graves como cifra con sus camas, «Listos para programar N de M» (ver decisión 1), carga por médico tratante (6 a la vista y «y N más en el censo», «N sin tratante»). Una sola puerta: «Resumen de piso ›». Sin listas de pacientes ni pendientes. |
| Bloque Administrativo | Guardia de hoy (letra, quién la cubre, «Falta: Nombre (R2) · motivo»; el motivo lo manda la base solo al jefe, 0270), puerta «Guardias ›», y bajo «EN CONSTRUCCIÓN» los cuatro renglones de la maqueta sin cifras. |
| Quirófano e Indicadores | Tarjetas punteadas «En construcción», con el nombre de lo que traerán, sin una sola cifra ni dato de ejemplo (la prueba e2e lo comprueba: ningún dígito). |
| Menú | Los bloques que no existen se ven atenuados con «pronto» y no navegan: barra superior del escritorio (junto a «Piso»), barra lateral en Inicio («Otros bloques») y la píldora del teléfono (`aria-disabled`). `BLOQUES_PRONTO` en `src/lib/navegacion/bloques.ts` sustituye la decisión del 30-nov. |
| Fallas | Cada bloque falla solo con «No se pudo leer · Reintentar»: censo (carga, camas, espera, por programar, tratantes), hoy (graves), avisos de acceso (antes tumbaban todo el tablero), guardia de hoy (nuevo parámetro `lanzar` de `leerGuardiaYVentana`), entregas. |
| Teléfono | Una columna como la maqueta: encabezado, «Solo tú lo resuelves» en renglones, Piso, Administrativo, Quirófano, Indicadores. |

Lecturas del tablero: ya **no** llama `app.programacion_servicio()` ni `app.pendientes_antiguos()`.
Las entregas se leen con `src/lib/datos/entregas-recientes.ts` (compartida con la pantalla nueva).

### 2. «Hoy en el piso» → «Resumen de piso»

Menú (destino «Resumen de piso», pestaña del teléfono «Resumen»), título y metadatos, «‹ Resumen» en
Mi acceso, Tema y la ficha en panel, «Volver a Resumen» de la barra «Sigue», textos de ayuda de
Configuración › Servicio (umbral de pendientes y de fuera de la unidad, que además ya no dicen «tu
tablero»), la ayuda del embudo de salidas, el selector del escritorio y pruebas (unitarias y e2e). La
ruta `/hoy` y los nombres de archivo internos se quedan.

### 3. Mudanza a Resumen de piso (para todo el personal)

| Qué | Dónde y cómo |
|---|---|
| «Les falta algo» | Sección propia inmediatamente bajo «Listos para programar» (teléfono: orden 3; escritorio: misma columna que Listos, antes de Programados). Renglón: cama, paciente, «Falta: …», «Lo pidió …», desde cuándo, naranja si un faltante pasa del umbral de pendientes antiguos del servicio. 4 y «y N más». En escritorio empieza **plegada en un renglón** («5 pacientes · 2 pasan del límite · Ver») para que la primera vista a 1280 × 800 conserve El piso ahora, Requiere atención, Preparar para mañana, Listos y Programados (medido: `docs/capturas/g2-tablero-y-resumen-de-piso/primera-vista.json`). Se arma del censo con `lesFaltaAlgo` (`src/lib/dominio/hoy/programacion.ts`), sin lectura nueva. |
| «Pendientes más antiguos» | Renglón al pie de «Pendientes del piso» (por tipo): «N con más de 72 h» (naranja solo si N > 0), «El más viejo, hace …», «Ver todos ›». La lista completa se mudó a `/hoy/pendientes` (bloque Piso, «‹ Resumen»); `/jefatura/pendientes` redirige ahí con su filtro (`next.config.ts`). |
| Lectura segura | Migración **0370**: `app.pendientes_antiguos()` abre su puerta al personal del piso (jefe o ámbito `personal`); quirófano y sin sesión siguen con 42501. Sigue SECURITY INVOKER (decide la RLS de pendientes, estancias, pacientes y personal, que ya restringen al servicio de la sesión) y toma el servicio de la sesión en su primera línea. Cuerpo idéntico a 0230. Prueba `supabase/tests/370_pendientes_antiguos_personal.sql` con dos unidades: la vecina no ve nada. Ajustadas 141 (el residente ahora la ve) y la copia de 230 (misma puerta). `bd.ts` regenerado: idéntico. |
| Entrega anterior y su detalle | Pantalla nueva `/hoy/entregas` («Entregas anteriores»): las últimas 20, de guardia a guardia, cuándo, pacientes, secciones, si la cerró quien recibía y el acuse. Enlace «Entregas anteriores ›» en la celda de la entrega de «El piso ahora» (o en la de la guardia si la de la entrega no se muestra) y en la lista de la celda de entrega del tablero. La pantalla de la Entrega fuera de horario enseña solo la última (no se tocó el flujo). |

### Antes en el tablero → ahora en… (verificado tocando la app: e2e y capturas)

| Antes en el tablero | Ahora |
|---|---|
| Ocupación: camas propias, sobreocupación, carga real y desglose | Bloque Piso (cifra principal con barra y desglose; camas propias). La sobreocupación como chip sigue en «El piso ahora». |
| Esperan cama: cuántos, cuántos pasan del umbral, el más antiguo con enlace | Cifra y cuántos pasan en el bloque Piso. Nombre, lugar y horas: Resumen de piso → «Requiere atención» y la lista «En espera de cama». |
| Graves: número y hasta cinco con cama y nombre | Cifra con sus camas en el bloque Piso; nombres y motivos en Requiere atención de Resumen de piso. |
| Carga por médico tratante y sin tratante | Bloque Piso. |
| Programación: listos para programar | Resumen de piso → «Listos para programar» (ya estaba); en el tablero, «Listos para programar N de M». |
| Programación condicionada | Resumen de piso → «Les falta algo» (nuevo). |
| Pendientes más antiguos (tarjeta, «Ver todos») | Resumen de piso → renglón junto a los pendientes por tipo; lista en `/hoy/pendientes` (todo el personal). |
| Pendientes del piso por tipo | Resumen de piso (ya estaba). |
| Fuera de la unidad, caderas con reloj | Resumen de piso (El piso ahora / Requiere atención; ya estaban). |
| Entrega: última y anterior con pacientes, secciones, quién la cerró, acuse | Resumen de piso (celda de la entrega de hoy) → «Entregas anteriores» `/hoy/entregas`; el jefe además en la celda de entrega de «Solo tú lo resuelves» cuando hay algo que resolver. |
| «No se entregó» y cuenta del mes por guardia | «Solo tú lo resuelves», celda de la entrega. |
| Guardia de hoy y quién falta con motivo | Bloque Administrativo (con motivo). Resumen de piso también la muestra (sin motivo). |
| Línea «Entrega de hoy: pendiente / cerrada» del encabezado | Resumen de piso, celda de la entrega. |
| Avisos de acceso («Desbloquear», «Revisar») | «Solo tú lo resuelves», celda de avisos (dos toques). |
| Altas recientes («Listo») | «Solo tú lo resuelves», celda de altas. |
| «No se pudo leer · Reintentar» | Por bloque (y ahora también avisos y guardia). |
| Enlaces «Ver en Hoy en el piso», «Censo», «Piso › entrega» | Una puerta por bloque (Piso → Resumen de piso, Administrativo → Guardias); el censo y la entrega, desde la barra lateral de Inicio. |

## Diferencias con la maqueta (comparadas con las capturas)

- **Encabezado de escritorio**: lleva la barra superior de la app (Inicio · bloques · fecha) que la
  maqueta no dibuja; por eso las tres tarjetas de abajo empiezan ~40 px más abajo y se cortan en la
  línea de 1280 × 800 (en la maqueta, sin esa barra, caben). El chip «Datos de prueba» del
  encabezado vive en la barra lateral (escritorio) y como ícono en el teléfono, como en el resto de
  la app. La fecha lleva la hora («Miércoles 2 dic · 18:29»), como antes.
- **«Solo tú lo resuelves»** pinta solo las celdas que tienen algo (la maqueta dibuja cuatro fijas):
  sin «Mis prioritarios» (no existe) y sin celdas en cero. La celda de la entrega solo existe si hoy
  no se entregó o hubo no hechas en el mes.
- **«Listos para cirugía 14 de 23 · 9 no listos»** se llama aquí **«Listos para programar N de M ·
  K les falta algo»**: es la misma definición de «listo» de Resumen de piso (ver decisión 1).
- **Indicadores** sin las metas («meta 80–90 %»…) que la maqueta pone a la derecha: el encargo pide
  cero cifras en lo que está en construcción. «Espera de cama más de 12 h» quedó «Espera de cama»
  por lo mismo.
- **Carga por tratante**: nombres completos de la demo (la maqueta, cortos) y 6 a la vista.
- **Graves**: «camas 322, UCI-4 y 2 más» (la maqueta, dos camas).
- **Teléfono**: la píldora del bloque («Inicio ⌄») arriba del título, como en el resto de la app.

## Decisiones tomadas (sin preguntar, como se pidió)

1. **«Listos para cirugía N de M»**: sí se puede calcular hoy con la misma definición que usa
   Resumen de piso (`listosParaProgramar` y `lesFaltaAlgo` sobre el censo; `armarTablero` →
   `porProgramar`). Como esa definición es «listo para programar», la cifra se rotula así para no
   prometer algo que aún no existe (la maqueta dice que «listos para cirugía» de la pendientera falta).
2. **«Les falta algo» sin lectura nueva**: se arma en TypeScript con el censo que el personal ya
   recibe (faltantes, motivos vivos e historial del linaje), como e1 hizo con «listo desde». Así Listos
   y Les falta algo se reparten exactamente lo que espera fecha. Diferencias conocidas con
   `app.programacion_servicio` (que sigue siendo del jefe y ya no se usa en pantalla): si la base aún
   guarda «listo» pero vencieron los labs, «desde» es la hora de la lectura (la base usa el día del
   vencimiento); el naranja usa `creado_en` del faltante (igual a su nacimiento salvo que se haya
   deshecho y vuelto a pedir).
3. **Pendientes antiguos** sí necesitaron base: se abrió la puerta de la función existente (0370) en
   vez de crear otra, porque su RLS ya filtra por servicio y así lista y renglón dicen lo mismo. Se
   lee en paralelo con lo demás de Resumen de piso (45.8 ms con la demo, contra 223 ms del censo).
4. **`/jefatura/pendientes`** redirige con `redirects()` de `next.config.ts` (una página con
   `searchParams` no prerenderiza con `cacheComponents`).
5. **«Entregas anteriores»** como pantalla propia de solo lectura (`/hoy/entregas`), porque la
   Entrega fuera de horario solo enseña la última y su flujo no se toca.
6. **Pestaña del teléfono «Resumen»** y «‹ Resumen» en los volver (el nombre completo no cabe en la
   barra de pestañas).
7. **Texto de ayuda del embudo de salidas** («Sale arriba en Resumen de piso…»): único cambio en
   embudos, solo el nombre visible.
8. `LineaGuardia`, `LineaEntrega` y `_componentes/Programacion.tsx` se borraron (solo los usaba el
   tablero anterior); `PendientesAntiguos.tsx` pasó a `_piso/` con lo que usa la lista.
9. Las pantallas nuevas de Piso (`/hoy/pendientes`, `/hoy/entregas`) no pasan el nombre del
   servicio a la barra lateral (dice «Argus»), igual que «Más» y la Entrega.

## Pruebas nuevas o ajustadas

- `supabase/tests/370_pendientes_antiguos_personal.sql` (nueva, dos unidades); 141 y 230 ajustadas.
- `src/lib/dominio/hoy/hoy.test.ts`: «les falta algo» (qué falta, quién, desde cuándo, alerta, umbral,
  reparto sin repetir con Listos).
- `src/lib/navegacion/bloques.test.ts`: nombres, `BLOQUES_PRONTO`, rutas nuevas y su padre.
- `src/app/(personal)/jefatura/datos-tablero.test.tsx`: cuatro bloques, sin listas, punteados sin
  cifras, cada bloque falla solo (también avisos y guardia), celda de entrega.
- e2e ajustadas: `navegacion-bloques` (tablero v2, «pronto» en barra, lateral y píldora),
  `antiguedad-alerta` (renglón y lista en Resumen; el residente ya la ve), `vigencia-listos` (cifra del
  tablero, Listos y Les falta algo en Resumen; teléfono del residente), `residentes-guardias` (entrega y
  acuse en Resumen → Entregas anteriores; falta con motivo en Administrativo), `configuracion-correcciones`
  (altas en «Solo tú lo resuelves»), `censo-contraido` (del tablero al censo por la barra lateral),
  `censo-pantallas`, `entrega-correcciones`, `embudos-cortos` (nombres).
- `e2e/capturas-g2-tablero.spec.ts` (solo con `CAPTURAS_G2=1` y la demo).

## Verificación (resultados reales)

Entorno: Supabase propio `gd-g2tab` (API 59941, base 59942; carpeta del scratchpad `g2/sb`) con la
demo sembrada; app de e2e en `E2E_PUERTO=3941`; Postgres 16 desechable en `/tmp/pg-g2tab` (puerto
59752) para `bd:todo` y `bd:demo:probar`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 91 archivos, 957 pruebas, todas pasan (segunda vuelta) |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run build` | compila |
| `BD_LOCAL=g2_tablero npm run bd:todo` | 82 ✓, 0 ✗ (incluye 370, 141, 230 y 999) |
| `bd:demo:probar` (`BD_LOCAL=g2_demo_prueba`) | todo ✓; lecturas como el jefe: censo 222.8 ms, hoy 104.4 ms, pendientes_antiguos 45.8 ms (Resumen de piso la lee en paralelo con el censo: no alarga la pantalla) |
| `src/tipos/bd.ts` regenerado (`supabase gen types` 3.4.0 contra 0001–0370) | idéntico (0370 no cambia firmas) |
| e2e completa, Chromium, `--workers=3 --trace off`, demo sembrada | **287 pasan, 1 falla, 121 omitidas** (13.1 min, tercera corrida completa) |

Las corridas completas:

1. Primera: 280 pasan, 14 fallan: 12 de `censo-contraido` y 2 de `navegacion-inmediata` usaban el
   enlace «Ver en el censo» del tablero anterior (ajustadas: el censo desde la barra lateral de
   Inicio); repetidas solas, pasan.
2. Segunda: 281 pasan, 13 fallan con `fetch failed`: **el demonio de Docker de la máquina se cayó a
   media corrida** (todos los Supabase locales dejaron de responder; no fue un `pkill` de esta rama).
   Se volvió a levantar `dockerd` y mi Supabase (la base volvió con la demo intacta); los 23 de
   `salidas` y `vigencia-listos` repetidos: 22 pasan, 1 omitida.
3. Tercera: 287 pasan, 1 falla: `residentes-guardias.spec.ts:293`. Tenía dos cosas: (a) mi enlace
   nuevo «Entregas anteriores» se ganaba el `getByRole("link", { name: /Entrega/ }).first()` antes de
   que el destino de la barra hidratara — **corregido** (filtro `hasNotText`); (b) después falla en la
   pantalla de la Entrega (`EntregaGuardia.tsx`, sin cambios en esta rama) porque esperaba «La cierra
   la Guardia A ·» y la base, con la **hora real** (pasadas las 19:00 de Mérida; el reloj fijo es solo
   del navegador), dice «Se entrega de las 05:00 a las 19:00 · la cierra…» (`antes_de_hora`). Es
   dependiente de la hora y ajeno a g2: la misma prueba pasó en mis corridas dirigidas antes de las
   19:00 (19 de 19 de `navegacion-bloques` + `residentes-guardias`). Sus otras 8 pruebas pasan.

## Segunda vuelta (coordinador)

1. **`residentes-guardias.spec.ts:293` ya no depende de la hora real.** Causa: el texto de la
   revisión final de la Entrega lo decide la base con SU hora (el navegador tiene el reloj fijo; la
   base no). El relevo «más cercano» es el del día de `now() + 5 h` en la zona de la unidad: pasadas
   las 19:00 ya es el de mañana, cuya ventana de cierre (05:00 → corte) aún no empieza, y
   `app.estado_entrega` marca `antes_de_hora`; `EntregaGuardia.tsx` dice entonces «Se entrega de las
   05:00 a las HH:MM · la cierra la Guardia X · …» en vez de «La cierra la Guardia X · …». La prueba
   ahora pregunta a la base en qué franja está (`cierreAbiertoEnBD`, el mecanismo de
   `e2e/apoyo/entrega.ts`) y afirma, con la misma estrictez, el texto exacto de esa franja. Corrida
   5 de 5 con la base en la franja nocturna (19:20 de Mérida, `antes_de_hora`) y 5 de 5 con la base en
   la franja de cierre: como Postgres corre dentro de Docker y libfaketime no se le puede precargar,
   la franja se movió cambiando, solo para esa demostración y sin dejarlo en el código, la zona de la
   unidad del servicio de prueba a `Asia/Tokyo` (10:20 allá, dentro de 05:00–19:00; mismo día del
   relevo, así que las guardias A/B no cambian): `cierreAbiertoEnBD` dio `true` y la rama «La cierra»
   pasó. Además: el filtro `hasNotText: "Entregas anteriores"` del enlace a la Entrega.
2. **Encabezado de Resumen de piso a 1280 px:** el subtítulo queda en un renglón (en escritorio sin
   el servicio, que ya encabeza la barra lateral, ni «en el servicio»: «Miércoles 2 dic · 19:27 · 42
   pacientes»); el título y el subtítulo no ceden y el buscador se angosta (de 23 rem a 12 rem). La
   ayuda del buscador se mide con la fuente real: completa («Buscar paciente: nombre, NSS o cama»)
   si cabe, «Buscar paciente» si no; nunca cortada. Medido en `primera-vista.json`: día normal, un
   renglón y ayuda completa; ventana de entrega (con «Entrega de guardia» en la línea), un renglón y
   «Buscar paciente». `Pantalla` con `compactoEscritorio` solo la usa Resumen de piso.
3. **Tarjeta «Ahora» del médico de base:** el detalle es una frase llana por paciente
   (`fraseDeMiPaciente`, `src/lib/dominio/hoy/ahora.ts`): «A la 220 le falta valoración por otro
   servicio para programar», «A la 221 le falta electrocardiograma y Rx de tórax», «La 308 puede
   egresar»… Lo que falta para programar usa los mismos textos que «Les falta algo»
   (`faltaParaProgramar`, compartida con `lesFaltaAlgo`); el protocolo, los de `textoPendiente`. Nunca
   la etiqueta cruda del siguiente paso. Pruebas en `hoy.test.ts`.

E2E completa de la segunda vuelta (Chromium, `--workers=3 --trace off`, demo sembrada, corrida pasadas las 19:00 de Mérida): **288 pasan, 0 fallan, 121 omitidas** (11.3 min). Lint, tipos, 957 pruebas unitarias, formato y build en verde.

## Capturas

`docs/capturas/g2-tablero-y-resumen-de-piso/` (demo, reloj del navegador a las 14:30 del relevo):
`tablero-1280`, `tablero-1280-completa`, `tablero-1280-celda-abierta`, `tablero-390`,
`tablero-390-completa`, `tablero-390-celda-abierta`, `tablero-390-oscuro`, `resumen-1280`,
`resumen-1280-completa`, `resumen-1280-les-falta-abierta`, `resumen-390`, `resumen-390-completa`,
`resumen-390-oscuro`, `pendientes-antiguos-1280`/`-390`, `entregas-anteriores-1280`/`-390` y
`primera-vista.json` (con la medida del encabezado); segunda vuelta: `resumen-1280-ventana`. La demo no trae entregas cerradas: «Entregas anteriores» sale vacía en las
capturas; la lista con datos la cubre `residentes-guardias`.
