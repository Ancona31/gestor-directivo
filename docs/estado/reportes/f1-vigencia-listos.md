# f1-vigencia-listos — vigencia de laboratorios, programación en el tablero y hoja con valores

Rama local `f1-vigencia-listos`, desde `origin/foundation` c176d31; fusionada después con
`origin/foundation` d9ffffd (solo documentos de decisiones, sin conflictos). Sin push.
Manda `docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md`, «Respuestas de
Ángel tras verlo construido» y «Programación condicionada, foto de la hoja y "Fuera de la
unidad"», más los dos agregados del dueño que llegaron a media tarea (programación condicionada en
el tablero; la foto de la hoja nunca sustituye la captura). Migraciones **0155–0157**.

No construí (por instrucción): «fecha no confirmada» en laboratorios viejos, «Fuera de la unidad».
La foto de la hoja en el embudo de ingreso sí se construyó, porque el segundo agregado del dueño
la pidió (con la regla de que nunca sustituye la captura).

## Qué construí

### 1. Vigencia de los laboratorios prequirúrgicos (0155)

**La regla, en un solo lugar.** `app.lab_dias_restantes(toma, días, ahora)` =
(día de la toma en Mérida + días) − día de hoy en Mérida. `≥ 0` vigente (0 = «vence hoy»),
`< 0` vencido. Es decir: una toma es vigente mientras no hayan pasado **más** de 30 días de
calendario (Mérida) desde el día de la toma; la hora no cuenta (un «Hoy» sin hora guarda la hora
de captura, y aquí manda el día). Espejo de dominio con las mismas pruebas:
`src/lib/dominio/censo/vigencia.ts` (`diasRestantesLab`, `vigenciaDeLabs`, `textoVigencia`,
`vigenciaEnAtencion`, `vigenciaDeToma`).

- `app.vigencia_labs(estancia)`: vigencia de los laboratorios **requeridos** (Hb, TP y plaquetas
  siempre; glucosa del diabético; TSH del tiroideo, los mismos del semáforo). Solo cuentan los
  **valores**. `aplica` mientras el paciente está en su protocolo (requiere protocolo, sin egreso,
  sin cirugía realizada, estado previo a la cirugía).
- **Plazo configurable**: `banderas.censo.vigencia_labs_dias` (ya existía desde 0152, 30 de
  fábrica). Nuevo `app.fn_configurar_vigencia_labs(días)` (solo el jefe, 1 a 180) y la lista
  «Vigencia de laboratorios prequirúrgicos» en Configuración › Servicio junto a «Pendientes
  antiguos» (15, 21, 30 de fábrica, 45, 60 días; aviso con Deshacer como el resto).

**Efectos, todos calculados al leer** (ninguno depende de una tarea en segundo plano para verse):

- **Semáforo**: con requeridos vencidos, amarillo «Laboratorios vencidos: Hb, TP, plaquetas (más
  de 30 días)» (se insertó sobre la definición vigente de 0138, con comprobación). El protocolo
  deja de estar completo, el estado deducido vuelve a «recién ingresado» y «Programar cirugía»
  pasa a **condicionado** con ese motivo (mecanismo de 0152: nunca se borra, conserva su
  nacimiento). `app.protocolo_para_programar` ya no repite el motivo (antes calculaba su propio
  vencimiento por horas; ahora todo sale de la regla única).
- **Renglón de laboratorios del protocolo** (`app.historial_pendientes`): el renglón hecho con los
  laboratorios ya vencidos llega con `vencido`; la ficha lo pinta con la casilla vacía, «Los
  laboratorios vencieron · tomarlos de nuevo» en el tono de atención, y no cuenta en «N de M
  hechos».
- **Estado en la lectura**: `estadoEfectivo` (dominio) muestra «recién ingresado» si el estado
  guardado es «listo para programar» deducido y el semáforo ya no está en verde (mismo criterio que
  `app.estado_derivado`), para el rato entre el vencimiento y la sincronización.
- **«Completar protocolo»** cuenta los requeridos vencidos como faltantes.
- **Renace «Pedir laboratorios prequirúrgicos»** (`app.vencer_laboratorios`): de regla, con clave
  del día de vencimiento (`labs_vencidos_AAAAMMDD`, idempotente: uno por vencimiento), descripción
  «Los anteriores vencieron» y `datos.vencimiento`. Se ve como «Pedir laboratorios prequirúrgicos ·
  los anteriores vencieron». No nace si ya hay uno de laboratorios abierto (pedir, «¿ya se
  tomaron?», actualizar). Si deja de estar vencido sin capturar (p. ej. el jefe alarga el plazo) se
  cancela como «Los laboratorios ya no están vencidos». Los renglones de laboratorios anteriores
  pasan a «Otros pendientes completados».
- **Capturar solo cierra «Pedir laboratorios» con los requeridos completos y vigentes** (antes
  bastaba con que existieran): una recaptura parcial (solo Hb) lo deja abierto con «Laboratorios
  vencidos: TP, plaquetas».
- **Cuándo nace el pendiente**: al recalcular el estado (cualquier captura; `recalcular_estado`
  ahora llama a `vencer_laboratorios` primero) y con pg_cron: tarea nueva `vencer_laboratorios` a
  las 06:02 UTC (00:02 de Mérida, justo después del cambio de día) y la de cada hora
  (`sincronizar_programar`, minuto 7), que ahora recalcula el estado completo en vez de solo
  «Programar».

**Decisión: el pendiente que renace NO hereda el nacimiento.** Vencer es un hecho nuevo: se
pidió, se tomó y se cumplió; ahora hay que tomarlos otra vez. Su antigüedad cuenta desde que
vencieron (origen regla, sin `anterior_id`, `nacio_de` nulo) y entra a la alerta de pendientes
antiguos como cualquier otro. Lo que sí conserva su nacimiento es «Programar cirugía» (no se cierra
al vencer: se condiciona).

**Dónde se ve la vigencia** (sobrio: texto; tono de atención solo vencidos o por vencer en ≤ 3
días; nada se anima):

- Ficha › Estudios y labs, rejilla de los fijos: bajo la fecha de cada valor requerido, «Vence en
  12 días» / «Vence mañana» / «Vence hoy» / «Vencidos».
- Cada toma: «hace 28 días · vence en 2 días» junto a su antigüedad (solo la toma que tiene el
  valor vigente de un requerido; lo reemplazado no dice nada).
- `app.censo_fila` trae `vigencia_labs`.

### 2. Programación en el tablero del jefe (0156)

- `app.programar_condicion_viva(pendiente, estancia)`: la condición de «Programar» calculada al
  leer (misma regla que `sincronizar_programar`).
- `app.programacion_servicio()`: una lectura, solo el jefe (42501 a los demás), security invoker:
  cada «Programar» abierto con cama, cama ajena, paciente, diagnóstico, condición viva, motivos,
  `listo_desde`, `condicionado_desde`, nacimiento original, faltantes (con su nacimiento y quién lo
  pidió) y quién lo pidió.
- **Tarjeta «Programación»** (`_componentes/Programacion.tsx`, dominio
  `src/lib/dominio/censo/programacion.ts` con pruebas) con dos secciones:
  - **Listos para programar · N**: cama, paciente, `CÓDIGO - Complemento`, «Listo hace 2 días»
    (y «completo y apto» si ya se contestó «Sí»). Solo LISTO; los condicionados no van aquí.
  - **Programación condicionada · N condicionados**: cama, paciente, diagnóstico, «Falta:
    Valoración por otro servicio · Laboratorios vencidos… · pidió Anestesiología», «Condicionado
    hace 3 días · por programar desde hace 6 días» (el nacimiento original). Del más antiguo al más
    nuevo. Si un faltante pasa del umbral de pendientes antiguos, «Condicionado hace…» va en
    negritas con el tono de atención existente (`text-naranja-texto`, como la tarjeta de
    pendientes antiguos).
  - Cada renglón abre la ficha en ese pendiente (`/censo?paciente=…&pendiente=…`). Arreglé el
    enfoque de la ficha para renglones que son enlace (el de «Programar» lleva a su embudo): antes
    solo buscaba botones.
  - 5 renglones por sección; el resto «y N más en Por programar».
- **Composición**: ocupación y graves siguen arriba como protagonista. La tarjeta va arriba de la
  columna central, en el lugar de «Cirugías de hoy» de la maqueta (que sigue oculta): primero la
  puse bajo «Pendientes del piso» y quedaba debajo del pliegue a 1440. **Teléfono**: una tarjeta
  compacta después de Graves, «2 listos · 4 condicionados» y hasta 3 renglones por sección.
- **Alerta de 72 h**: `app.pendientes_antiguos` trae `condicion` de cada «Programar»; el
  condicionado no se pinta como alerta por sí mismo (`sinAlertaPropia` en el dominio; tampoco en
  la ficha ni en Hoy en el piso, con `TextoAntiguedad sinAlerta`). Lo detenido son sus faltantes,
  que alertan por su propia antigüedad. El «Programar» listo sí sigue alertando.
- **Enganche para Quirófano**: `rutaProgramar()` en `programacion.ts` es el único lugar que decide
  adónde lleva un renglón; hoy, la ficha en ese pendiente. Cuando exista el bloque, el renglón
  listo abrirá ahí la solicitud de quirófano (material, sala) con el mismo `pendienteId`.

### 3. La foto de la hoja nunca sustituye la captura (0157)

- **Base**: `app.bateria_tiene_valores(batería)` (algún valor fijo o agregado no anulado).
  `app.fn_reservar_hoja_laboratorio` responde 22023 «La hoja va junto a los valores: captura al
  menos un valor de esta toma» (hint `hoja_sin_valores`), y un disparador antes de insertar en
  `adjuntos` exige lo mismo por cualquier camino (también como dueño). Una batería sin valores ya
  no existía por función (0154). La vigencia, el cierre del pendiente y el protocolo solo leen
  valores. Subir la hoja como documento suelto (sin batería) sigue igual y no toca nada.
- **Interfaz**: renglón compartido `FotoHoja` (ficha e ingreso): «Tomar foto» deshabilitado hasta
  que la batería tenga un valor, con «Opcional · escribe al menos un valor para adjuntar la hoja».
- **Embudo de ingreso**: el mismo renglón bajo la batería (también en la Hb posquirúrgica). La
  foto vive en memoria (el borrador no guarda fotos); al «Ingresar al censo» se guarda la batería
  y luego la hoja ligada a ella (`confirmarIngreso` devuelve `bateriaId`; `useFotoComoPdf` acepta
  la estancia por foto). Si la foto falla, el paciente y los laboratorios ya quedaron: capa
  «No se guardó la foto de la hoja» con «Reintentar la foto» o «Seguir sin la foto». El resumen
  dice «· con foto de la hoja».
- **Toques**: sin la foto el camino no cambia (Hoy · ⏎ · ⏎ · Siguiente = 4 para Hb, TP y
  plaquetas, medido en el e2e). Con foto: +1 «Tomar foto» + cámara + «Usar así».

## Base de datos

- 0155 `vigencia_laboratorios`, 0156 `programacion_tablero`, 0157 `hoja_requiere_valores`.
  Ninguna tabla nueva; RLS sin cambios; sin `delete`. Grants explícitos mínimos: lecturas y
  funciones puras a `authenticated` (y `service_role` donde el semáforo ya lo tenía, guarda 13),
  configuración y lectura del jefe solo a `authenticated`, internas a nadie. Lista blanca de 999
  actualizada.
- `censo_fila`, `semaforo_prequirurgico`, `censo_capturar_fijos`, `pendientes_antiguos` y
  `fn_reservar_hoja_laboratorio` se modifican **sobre la definición vigente** (reemplazo de texto
  con comprobación que falla si cambió). `historial_pendientes`, `protocolo_para_programar`,
  `recalcular_estado` y `sincronizar_programar_todos` se redefinen completas (ninguna migración
  posterior a 0152 las tocaba).
- **Rendimiento**: la primera versión de `programacion_servicio` tardaba 7 s y PostgREST la cortaba
  por `statement_timeout` (la tarjeta no salía). Causa: el planificador sustituía las expresiones de
  subconsultas y CTE en cada uso y recalculaba el semáforo varias veces por renglón. Con
  `offset 0` y CTE `materialized` (también en `vigencia_labs`) baja a ~0.4 s con el contenedor
  cargado.
- `src/tipos/bd.ts` regenerado con la CLI (supabase 3.4.0) sobre 0001–0157.
- Pruebas SQL nuevas `supabase/tests/155_vigencia_laboratorios.sql`: regla pura con día 30,
  medianoche de Mérida ≠ UTC, cambio de mes, fin de año y febrero; toma de hace 30 días vigente
  («vence hoy») y de hace 31 vencida; vencimiento EN LA LECTURA sin sincronizar (semáforo,
  «Programar» en vivo, renglón `vencido`); sincronización que renace el pendiente sin heredar,
  idempotente, sin borrar «Programar»; recaptura parcial y completa; tablero (condicionado, listo,
  faltantes, quién lo pidió, otro jefe no ve nada, residente 42501); condición en pendientes
  antiguos; plazo del jefe (rango y 42501); hoja sin valores (función y disparador), foto que no
  cierra ni completa nada. Las tomas se fijan por día de Mérida relativo a hoy.

## Resultados (exactos)

Supabase local propio `gd-vigencia` (API 58721, base 58722, carpeta en el scratchpad con enlaces a
`supabase/migrations`, `seed`, `local` y `tests`), app en `E2E_PUERTO=3277`; Postgres simple del
contenedor para `bd:todo`. Detenido por nombre al terminar. Todo sobre el árbol final (con la
fusión de `origin/foundation` d9ffffd).

| Verificación | Resultado |
| --- | --- |
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=3` | 61 archivos, **660 pruebas pasan** (nuevas: `vigencia.test.ts`, `programacion.test.ts`, casos en `semaforo`, `antiguos`, `bateria`) |
| `npm run build` | compila |
| `npm run verificar` | migraciones en orden (solo el aviso de huecos de siempre), frontera y secretos limpios |
| `npm run formato:verificar` | todo con formato |
| `BD_LOCAL=vigencia npm run bd:todo` | 0001–0157 aplican; **46 ✓, 0 ✗** (incluye `155_vigencia_laboratorios.sql`, `150_…`, `145_…`, `999_guardas_globales.sql`) |
| `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"` (paralelo) | las tres horas ✓, 0 ✗ |
| `src/tipos/bd.ts` | regenerado con la CLI 3.4.0; idéntico a lo que genera la base reiniciada (0001–0157) |
| Suite e2e completa, corrida 1 (`--workers=3`, incluye WebKit) | 175 pasan, 54 omitidas, **4 fallan**: `censo-contraido:293` (1920, movimiento reducido), `censo-pantallas:36` (cifras de la semilla), `ingreso:314` (completar protocolo, 8 toques) y `jefatura:196` («cada persona tiene su enlace», intermitente conocida). El contenedor tenía carga ~11 en 4 núcleos (otro escritor con su e2e). Las cuatro, solas: **5/5 pasan**. No ajusté ninguna prueba ajena |
| Suite e2e completa, corrida 2 (tras el último cambio de interfaz, con `CAPTURAS_VIGENCIA=1`) | **180 pasan, 53 omitidas, 0 fallan** (11.6 min; incluye los WebKit de `campos-fecha-hora`, `labs-bateria` y `recorte-fotos`) |
| `npm run e2e:primer-arranque` (con `SUPABASE_WORKDIR` propio) | 6 pasan, 2 omitidas, como siempre |

E2E nuevas (`e2e/vigencia-listos.spec.ts`): vigencia en la ficha (por vencer con atención, vencidos
EN LA LECTURA sin sincronizar, el pendiente que renace sin heredar, vigente sin atención); tablero
del jefe (listos, condicionados con faltante, quién lo pidió, desde cuándo y nacimiento, señal de
umbral; «Programar» condicionado sin alerta en pendientes antiguos; el renglón abre la ficha con el
foco en ese pendiente; Configuración › Servicio cambia el plazo y el vencido vuelve a listo);
teléfono del jefe; ingreso con foto (deshabilitada sin valores, ligada a la batería, 4 toques sin
contar la foto opcional); adversaria (hoja sin valores rechazada por la base, sin batería vacía,
pendiente abierto, protocolo incompleto). Esperan la hidratación antes de actuar.

**Capturas** (`docs/capturas/f1-vigencia-listos/`, `CAPTURAS_VIGENCIA=1`, revisadas): tablero y su
tarjeta de programación a 390 y 1440 en claro y oscuro (01, 02); ficha con el renglón de
laboratorios vencido en el protocolo (03); «Estudios y labs» con labs vigentes, por vencer y
vencidos (04), todo a 390 y 1440 en claro y oscuro; embudo de ingreso con la foto opcional (05,
390 claro).

**Herramientas de sistema**: ninguna nueva (las e2e usan `psql`, ya declarado en el CI).

**No corrí**: `npm run supabase:probar` (corre lo mismo que `bd:todo`), el `humo` contra staging,
nada en un iPhone real ni en Safari de escritorio.

## Decisiones tomadas (por confirmar con Ángel)

1. «30 días desde la toma» = vigente hasta el día 30 inclusive (por día de Mérida, sin hora). Una
   toma del 1 nov vence al terminar el 1 dic.
2. El vencimiento pinta el semáforo en amarillo (el protocolo deja de estar completo) y regresa el
   estado deducido a «recién ingresado»; antes solo condicionaba «Programar».
3. El «Pedir laboratorios» que renace no hereda el nacimiento (vencer es un hecho nuevo).
4. La vigencia aplica mientras el paciente está en su protocolo (incluye «programado» y «en
   evolución» sin cirugía realizada); después de operarse ya no se muestra.
5. Opciones del plazo: 15, 21, 30, 45 y 60 días (la base acepta 1 a 180).
6. Una sola tarjeta «Programación» con dos secciones, arriba de la columna central (el lugar de
   «Cirugías de hoy»).
7. El renglón condicionado señala el umbral solo por la antigüedad de sus faltantes; un
   condicionado solo por motivos automáticos (labs vencidos) no se señala, porque su faltante es el
   «Pedir laboratorios» que ya alerta por su cuenta en pendientes antiguos.

## Requiere decisión

1. **Vigencia de la TSH**: hoy vence a los 30 días como los demás requeridos del tiroideo. ¿La TSH
   debería durar más (p. ej. 3 meses)?
2. **Programado con labs vencidos antes de la fecha**: con el paciente ya «programado», el
   vencimiento se muestra («Vencidos») pero no condiciona nada (el «Programar» ya se cerró). ¿Debe
   avisar al jefe si la cirugía cae después del vencimiento? Depende del bloque de Quirófano.
3. **«Tarjeta fija» de condicionados**: la decisión dice «su tarjeta fija»; construí una tarjeta
   con dos secciones (opción que permitió el orquestador). ¿Ángel la quiere separada?
4. **Foto en el borrador del ingreso**: si se cierra el embudo y se retoma el borrador, la foto se
   pierde (el borrador no guarda fotos); se puede agregar después desde la ficha. ¿Suficiente?
5. **Estado guardado vs. leído**: entre el vencimiento (00:00) y la tarea de las 00:02 el estado
   guardado sigue «listo para programar»; las pantallas lo muestran ya como «recién ingresado»,
   pero el PDF del censo y los conteos que leen la columna directa pueden diferir esos 2 minutos.
