# k1 · «Espera cama» con su lugar (urgencias, recuperación, otro)

Rama local `k1-espera-cama`, rebasada sobre `origin/foundation` (e5f13e7, ya con i1 pendientes con
ciclo integrado). Fuente: `docs/decisiones/2026-12-03-impresion-y-espera-de-cama.md`, sección
«Espera cama», puntos 4–10 (palabras de Ángel). Migración **0410** (rango 0410–0419). Sin push ni
PR. Solo datos ficticios. No se tocó Quirófano, el modal de impresión ni el bloque de agrupación de
la plantilla del censo (solo el título del grupo y el texto de la celda de cama).

## Qué quedó, por punto

| # | Punto | Estado |
|---|---|---|
| 1 | Se llama «Espera cama» y siempre dice dónde | Hecho en todas las superficies (tabla abajo). Corto: «URG», «REC», «URG · Camilla 4», o lo escrito en «otro». |
| 2 | Lugar estructurado | `esperas_de_cama.lugar` (`urgencias` \| `recuperacion` \| `otro`, de fábrica urgencias) y `detalle` (antes `ubicacion`). Chips de un toque «Camilla», «Pasillo», «Choque» + número; «Otro» exige el texto. Migración de datos segura (regla abajo). Cambiar el lugar después: tramo nuevo (decisión abajo). |
| 3 | Ingreso | Paso de la cama: «Espera cama en urgencias / en recuperación / en otro lugar» (un toque elige el lugar) → «¿Desde qué hora está en urgencias / en recuperación?». Posquirúrgico: recuperación va primero («Espera cama en recuperación», con su descripción). Caso común: **2 toques como hoy** (lugar + «Acaba de llegar»). |
| 4 | Reloj e indicador | Urgencias: desde la llegada (como hoy). Recuperación: desde que entró (ingreso o cambio de lugar). Indicador, `en_espera_cama`, foto diaria `esperando_cama` y `app.llegada_urgencias`: **solo urgencias**. Recuperación y otro lugar aparte. Mismo umbral del aviso para todos. |
| 5 | Empujar a resolver | «Asignar cama» visible en la ficha (ya lo estaba) y, nuevo, en el renglón de «Requiere atención» de **cada** paciente (hasta 3 y «Ver los N»), también recuperación. |
| 6 | Orden y grupos | `valorOrden("cama")` devuelve vacío para quien no tiene cama: **siempre al final**, en ascendente y en descendente (antes "~", que el colador ponía antes de los dígitos). Lo heredan la tabla, «Mi vista», el teléfono y el impreso. Grupo «Esperando cama» (teléfono e impreso). No ocupan cama de piso; sí la carga real (sin cambios). |

## Textos antes → después, por superficie

| Superficie | Antes | Después |
|---|---|---|
| Ingreso · paso de cama | «Sin cama, se queda en urgencias» (un botón) | «Espera cama en urgencias» · «Espera cama en recuperación» · «Espera cama en otro lugar» (posquirúrgico: recuperación primero) |
| Ingreso · paso de la hora | «¿Desde qué hora está en urgencias?» + «¿Dónde espera? (opcional)» texto libre | «¿Desde qué hora está en urgencias / en recuperación?» (otro: «¿Desde qué hora espera cama ahí?» con el lugar escrito primero); «Dónde en urgencias (opcional)»: chips Camilla / Pasillo / Choque + número |
| Ingreso · resumen | «Sin cama · URG · Pasillo 1» | «Espera cama · Urgencias · Pasillo 1» / «Espera cama · Recuperación» |
| Ingreso · aterrizaje | «· en espera de cama» | «· espera cama · Recuperación» |
| Censo · celda de cama (tabla) | «Pasillo 1» o «URG» + horas | «URG · Pasillo 1» / «REC» + horas (título: «Espera cama · Urgencias · Pasillo 1») |
| Censo · recuadro de cama (teléfono, ficha, listas) | «URG» | «URG» / «REC» / lo escrito |
| Censo · burbuja / voz | «En espera de cama» | «Espera cama · Urgencias» (fuera sin cama: «Fuera de la unidad, sin cama») |
| Censo · filtro Estado | «En espera de cama · N» | «Espera cama · N» |
| Censo · filtro de la columna Cama | «Sin cama» | «Espera cama · URG», «Espera cama · REC» (al final de la lista); «Sin cama» queda para fuera sin cama |
| Censo · grupos del teléfono | «En espera de cama» | «Esperando cama» |
| Ficha · tarjeta | «Esperando cama» · «URG · desde…» · campo libre | «Espera cama · Urgencias» / «Espera cama · Recuperación» · «URG · desde…» · «Cambiar dónde espera»: Urgencias \| Recuperación \| Otro + detalle + hora (del cambio, si cambia de lugar) · «Asignar cama» |
| Resumen de piso · Requiere atención | «N esperando cama más de X h» + «URG · Nombre» (renglón tocable) | mismo título + desglose si hay de dos lugares («1 en urgencias · 1 en recuperación») + por paciente «URG · 19 h · Nombre» con **«Asignar cama»** |
| Resumen de piso · El piso ahora | «N esperando cama» | igual con un solo lugar; con dos: «4 en urgencias», «1 en recuperación» |
| Resumen de piso · listas | «En espera de cama», «Ingresos sin cama», cifra «sin cama» | «Esperando cama», «Ingresos que esperan cama», «esperan cama»; «URG» fijo en caderas, graves y mañana → «URG»/«REC» real |
| Tablero del jefe | barra «en urgencias»; «Esperan cama: N · M pasan de X h» | barra «en urgencias» + «en recuperación» (+ «esperan cama en otro lugar»); detalle «1 en urgencias · 1 en recuperación · M pasan de X h»; graves sin cama: «espera cama» |
| Configuración › Servicio | «…sin cama espera en Urgencias…», carga «esperando cama en urgencias» | «…espera cama (en urgencias, en recuperación u otro lugar)…» |
| Entrega · tarjeta | recuadro «—»; «Espera cama · URG · Camilla 4 · 19 h» | recuadro «URG»/«REC»; «Espera cama · Urgencias · Camilla 4 · 19 h» |
| Entrega · párrafos | «Espera cama en URG · Camilla 4 desde…» | «Espera cama en urgencias (Camilla 4) desde…» |
| Entrega · egresos / Egresos de hoy | «Sin cama» | «URG» / «REC» si egresó esperando cama (lo dice la base); «Sin cama» si no |
| Salidas (cambio de cama, regresa, regreso de fuera) | «En espera», «En espera de cama», «Sin cama · espera en Urgencias», «Sigue en espera de cama», «esperó 19 h en URG · Camilla 4» | «Espera cama», «Espera cama en urgencias», «Sigue esperando cama», «esperó 19 h en urgencias (Camilla 4)» |
| Impreso del censo · grupo | «En espera de cama · N» | «Esperando cama · N» |
| Impreso del censo · celda | «URG» / detalle / horas (o «Sin cama») | «URG» o «REC» / detalle / horas (o «Espera cama») |
| Impreso · membrete | «En espera de cama» (solo urgencias) | «Espera cama» (todos los lugares) |
| Los siete formatos · casilla Cama | «URG» fijo; «Paciente externo: Sí» sin cama | «URG» / «REC» / lo escrito; quien espera cama es **hospitalizado** (no externo) |

No se tocó: «Sin cama» de cama de otro servicio («Sin cama (otro servicio)», «No sé la cama») y de
fuera de la unidad («Fuera · sin cama»), que conservan sus textos. Tampoco la línea del concentrado
de pendientes de la entrega (`lineaDeGrupo`, «Sin cama Nombre»), que es de i1; queda anotado.

## Base (0410)

- **Columnas.** `lugar text not null default 'urgencias'` (check en lista), `ubicacion` →
  `detalle` (nullable, sin «URG» guardado; en «otro», obligatorio). `cierre` admite `'lugar'`;
  `origen` admite `'cambio_de_lugar'` (con `continua_de` obligatorio). Lo de solo-disparador, RLS
  forzada por servicio, auditoría y «sin delete» no cambian.
- **Regla de migración.** Todo lo existente es urgencias con su texto como detalle (sin el «URG»
  del principio; «URG» solo → sin detalle), salvo que el texto diga la palabra «recuperación»
  (`\mrecuperaci[oó]n\M`): entonces recuperación y, como detalle, lo que quede. Probado sobre una base
  con 0001–0391 y la demo sembrada: 4 abiertas urgencias con su detalle, 1 «Recuperación, cubículo 3»
  → recuperación «cubículo 3»; la cerrada «URG» → urgencias sin detalle.
- **Cambiar de lugar = tramo nuevo** (decisión): el tramo en curso se cierra a la hora del cambio
  (`cierre = 'lugar'`) y empieza otro (`origen = 'cambio_de_lugar'`, `continua_de` = el anterior)
  desde esa hora (la que anote quien lo cambia; no antes de que empezara la espera, no futura). Así
  el indicador (espera del ingreso EN URGENCIAS) termina cuando salió de urgencias, y el reloj de
  recuperación corre desde que entró (`app.espera_inicio` no cruza un cambio de lugar). Corregir no
  es cambiar: si el tramo en curso se registró hace menos de 10 min (p. ej. el ingreso capturado en
  urgencias que era recuperación, o la corrección que hace el propio ingreso), se corrige en el
  mismo tramo; volver al lugar anterior dentro de esos 10 min deshace el cambio (el tramo nuevo
  queda en cero y el anterior se reabre). El detalle solo nunca abre tramo. Corregir la hora de un
  cambio mueve el fin del tramo anterior.
- **`app.fn_espera_cama(estancia, detalle, desde, aproximada, lugar)`**: nueva firma (la vieja se
  quita; mismo orden de los primeros parámetros, así las llamadas posicionales siguen valiendo). El
  servicio sale de la sesión (`app.exigir_captura`), la estancia se busca en él.
- **Lecturas.** `espera_cama_json` trae `lugar` y `detalle` (ya no `ubicacion`); `censo_filas` y
  `censo_fila` lo heredan sin tocarse. `app.llegada_urgencias(_aproximada)`: solo la espera del
  ingreso en urgencias. `app.ultimo_hecho_de_estancia`: un cambio de lugar se dice «cambió de lugar
  de espera». `app.fn_datos_formato`: `espera_lugar`/`espera_detalle`. `app.egresos_entre`: `espera`
  del tramo cerrado por egreso.

## Cómo cuenta cada cifra e indicador

| Cifra | Cuenta |
|---|---|
| Indicador CAISN 01 / CUMAE 02 (espera en urgencias) | Solo `origen = 'ingreso' and lugar = 'urgencias'`; salida de urgencias = fin de ese tramo (cama, otro servicio, egreso, salida de la unidad **o pase a recuperación**). `docs/indicadores/especificacion-grupo-a.md` §6 actualizado. |
| `app.umbral_indicador_espera_urgencias` | Sin cambio (12 h / 8 h por tipo); solo se aplica a urgencias. |
| `app.ocupacion_en` / `ocupacion_servicio` | Categorías excluyentes: `esperando_cama` (= `en_espera_cama`) **solo urgencias**; nuevas `esperando_recuperacion` y `esperando_otro_lugar` (`en_espera_recuperacion`, `en_espera_otro_lugar`). Las tres cuentan en la carga real y ninguna en camas propias. En un instante pasado, el lugar de ese momento. |
| Foto diaria (`fotos_ocupacion`) | `esperando_cama` = urgencias; columnas nuevas `esperando_recuperacion`, `esperando_otro_lugar` (0 en las fotos viejas, donde todo era urgencias); la suma de pacientes las incluye. |
| Resumen de piso «El piso ahora», tablero, encabezado e impreso | Total que espera = urgencias + recuperación + otro; se muestra el desglose cuando hay de más de un lugar. El membrete del impreso dice el total. |
| Aviso «lleva mucho esperando» (Requiere atención, naranja) | Mismo umbral del servicio (`app.umbral_espera_cama`) para urgencias y recuperación; no encontré decisión que diga otra cosa. |

## Demo

Dos pacientes en recuperación (7a', `escenario = 'rec'`): uno de 2 h y uno de 14 h (pasa el umbral
de 12 h del HGR, con detalle «Cubículo 2»), por la misma función de la app. `retirar.sql` los retira
con el resto (comprueba que no quede abierta ninguna espera de la demo). `probar-demo.sh`: 3 detalles
escritos en urgencias, 2 en recuperación (uno pasado del umbral), `en_espera_cama` = solo urgencias,
`en_espera_recuperacion` = 2. **`corrida=6`** en `supabase/demo/EJECUTAR` (foundation ya traía 5 de
i1).

## Verificación (resultados reales, tras rebasar sobre e5f13e7)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | ok |
| `npm run pruebas` | 100 archivos, **1036 pasan** |
| `BASE_REF=origin/develop npm run verificar` | ok (solo el aviso de huecos de siempre) |
| `BASE_REF=origin/develop npm run formato:verificar` | ok |
| `npm run build` | ok |
| `BD_LOCAL=k1_espera npm run bd:todo` (Postgres propio `/tmp/pg-k1espera`) | **88/88** |
| `npm run supabase:probar` (stack propio `k1-espera`, puertos 55840–55842, `SUPABASE_WORKDIR` en el scratchpad) | **88/88** |
| `src/tipos/bd.ts` (`supabase gen types`, CLI 3.4.0, public y app) | regenerado; `tipos:bd:verificar` al día |
| Migración sobre 0001–0391 + demo sembrada | ok (regla de arriba); resiembra de la demo encima, ok |
| `bd:demo` + `bd:demo:probar` | ok (lecturas: censo 232 ms, Hoy 89 ms) |
| `bd-reloj` demo a 07:02, 07:47 y 00:10 | las tres ✓ |
| e2e completa Chromium (`--trace off`, 441 pruebas, 2 workers) | **312 pasan, 128 omitidas** (las de capturas, por su variable), 1 falló: la nueva de orden por cama, porque sus dos clics al encabezado caían en la ventana de doble clic (colapsaba la columna); corregida con una espera de 900 ms y repetida 3 veces: 9/9 |

Pruebas nuevas: `supabase/tests/410_espera_cama_con_lugar.sql` (dos unidades: corrección vs tramo
nuevo, deshacer, hora del cambio, «otro» con texto, ocupación por lugar y en un instante pasado,
foto diaria, regreso de fuera, cama, formatos, la vecina no ve ni toca), unitarias en
`espera.test.ts`, `flujo-ingreso.test.ts`, `tablero.test.ts`, e2e `e2e/espera-cama-lugar.spec.ts`.
Ajustadas con justificación: 182/242/250 (la columna se llama `detalle` y «URG» ya no se guarda),
243 (la fixture de `ocupacion_servicio` trae las dos columnas nuevas en 0), 999 (firma nueva de
`fn_espera_cama`), `censo-estilos.test.tsx` (cuenta «Espera»/«REC» como palabra de cama),
`impreso.test.ts`, `ocupacion.test.ts` y e2e que tocaban «Sin cama, se queda en urgencias».

## Capturas (`docs/capturas/k1-espera-cama/`, con `CAPTURAS_K1=1`)

390 y 1280: paso de la cama en urgencias (`01`) y su hora con el chip «Camilla 4» (`02`), paso de la
cama posquirúrgico con «Espera cama en recuperación» primero (`03`) y su hora (`04`); censo ordenado
por cama con URG/REC al final (`1280-05`); Requiere atención con «Asignar cama» y la cifra separada
(`06`); ficha en recuperación (`390-07`).

## Preguntas para Ángel

1. ¿El aviso «lleva mucho esperando» de recuperación usa el mismo umbral que urgencias (12 h/8 h o el
   del jefe)? Hoy sí; recuperación suele resolverse en horas, quizá quiera uno más corto.
2. Al regresar de fuera sin cama, ¿pregunto dónde espera (urgencias/recuperación) o basta con que se
   cambie en la ficha? Hoy conserva el lugar que tenía y, si no esperaba, urgencias.
3. Si un paciente espera en urgencias y lo pasan a recuperación, su espera de urgencias termina ahí
   para el indicador. ¿De acuerdo, o el manual lo cuenta hasta que tiene cama?
