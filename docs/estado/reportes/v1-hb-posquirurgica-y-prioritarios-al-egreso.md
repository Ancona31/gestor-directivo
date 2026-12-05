# v1 · Hb posquirúrgica que no se cerraba y prioritarios al egreso

Rama local `diag-pendiente-no-se-quita`, desde `origin/develop`. Migración **0593**
(`supabase/migrations/0593_hb_posquirurgica_y_prioritarios_al_egreso.sql`); no se editó ninguna
anterior. Decisiones de Ángel (5 dic, noche) y su origen en
`docs/especificacion/origen/hb-posquirurgica-y-prioritarios-al-egreso.md`. Sin push. Solo datos
ficticios.

## Defecto 1 · «Recabar Hb posquirúrgica» seguía en /pendientes después de capturar

**Causa.** `CapturarLabs` (piso) llamaba a `fn_capturar_bateria` sin decir qué pendiente recababa.
La base decidía si la toma era posquirúrgica buscando una cirugía realizada de la estancia; el
operado de urgencia sin fila de cirugía no tenía, la toma quedaba «prequirúrgica» y
`censo_capturar_fijos` solo cierra `hb_posquirurgica` con una toma posquirúrgica. La pantalla decía
«Laboratorios guardados» en verde y la tarjeta seguía.

**Arreglo.**

| Pieza | Qué cambió |
|---|---|
| Base | `fn_capturar_bateria` recibe `p_pendiente` (firma de 9 argumentos; la de 8 se quitó). Busca el pendiente en el servicio de la sesión y en esa estancia (otro paciente → P0002; tipo que no es de laboratorio → 22023) y cierra **ese** pendiente: Hb → «Hb posquirúrgica» (la toma queda posquirúrgica), TSH → «Tomar TSH», cualquier valor → «Actualizar laboratorios», Hb+TP+plaquetas vigentes → prequirúrgicos. Responde `pendiente {id, tipo, cerrado, falta, ya}` y `labs_abiertos`. Idempotente por clave. |
| Base | Contexto de la toma (`censo_contexto_de_toma`): la vía posquirúrgica cuenta como posquirúrgica sin fila de cirugía; una toma con hora anterior a la salida de quirófano registrada se liga igual a esa cirugía. |
| Pantalla | «Capturar resultados» desde el modo o la ficha manda el pendiente. Si quedó abierto: «Guardados, pero sigue pendiente · Laboratorios prequirúrgicos: falta TP y plaquetas» en naranja, y la tarjeta se queda. Si ya lo había cerrado otro: «… ya lo había cerrado Fulano». Una captura suelta avisa qué laboratorios pendientes siguen abiertos. |
| VPO/VPA «No apto» | El pendiente sigue abierto a propósito (hay que revalorar); antes la tarjeta se escondía con «Listo» en verde, ahora se queda con «Guardada; sigue pendiente». |
| Reparación | Las «Hb posquirúrgica» abiertas con una Hb capturada después de creadas se resuelven («Resultados capturados (corrección del 5 dic)»). |

Revisión de todos los tipos que se cierran capturando o en su segundo tiempo, uno por uno en el
modo pendientes (`e2e/cerrar-al-recabar.spec.ts`): Hb posquirúrgica (con y sin cirugía, vía
posquirúrgica, toma antes de la salida), prequirúrgicos (parcial y completo), actualizar
laboratorios, TSH, los 12 tipos de «Ya está» (radiografías, estudio de imagen, laboratorio especial,
ECG, gabinete, interconsulta, envío a otra unidad, hoja quirúrgica, consentimiento, material,
donadores…), transfusión y pendiente simple. VPO/VPA en su segundo tiempo no son tarea del modo
(la pelota es del valorador); su cierre lo cubren las pruebas SQL 467 y 591.

## Defecto 2 · Prioritario del jefe de un paciente egresado, para siempre en la banda

**Causa.** `fn_egresar_censo` aceptaba egresar con pendientes sin decidir y no tocaba los
prioritarios; `prioritarios_en` no filtraba egresados. El pendiente quedaba abierto, el prioritario
activo, y «No se pudo» respondía «El paciente ya egresó del censo».

**Arreglo** (Ángel: «que bloquee alta y cambio de servicio, defunción no»).

| Pieza | Qué cambió |
|---|---|
| Base | Con un prioritario activo, `fn_egresar_censo` rechaza alta, traslado, alta voluntaria y cambio de servicio (P0001, `hint = prioritario_abierto`, detalle con el pendiente). Defunción: cierra los prioritarios con «Al egreso: ya no aplica (defunción)», suelta tomas, atiende el «no se pudo». |
| Base | Después de aplicar las decisiones, si queda algo abierto: «Todavía tiene pendientes abiertos: X · Y. Di qué pasa con cada uno antes de egresar.» (`hint = pendientes_abiertos`). |
| Base | `fn_retirar_por_error` y `fn_anular_ingreso` limpian los prioritarios igual que la defunción; «Devolver al censo» (`fn_restituir_estancia`) reabre también lo cancelado por «Registro retirado por error» y el trigger `prioridad_sigue_al_reabierto` lleva la prioridad a la fila reabierta. |
| Base | `prioritarios_en` ya no muestra egresados; «hoy» del jefe trae `egreso_tipo` → «Ya no aplica: falleció» / «Ya no aplica: registro retirado». |
| Pantalla | Antes del embudo de egreso: «No puede salir del censo» con el prioritario, «Ir a sus pendientes» y «Fue defunción». En defunción, el resumen avisa que el prioritario se cierra y el jefe lo ve. Si el guardado falla por regla, la pantalla se vuelve a leer y muestra lo nuevo para decidirlo. |
| Reparación | Pendientes abiertos de pacientes ya egresados → cancelados con «Al egreso: sin decidir»; tomas sueltas y «no se pudo» atendidos. |

## Pruebas

- SQL nueva `supabase/tests/593_hb_posquirurgica_y_prioritarios_al_egreso.sql`, con dos unidades
  (la vecina recibe P0002 y no ve prioritarios). Ajustadas por la regla nueva (egresos con
  `p_pendientes => 'no_aplican'`, firma de 9 argumentos, lista blanca de 999): 013, 014, 016, 040,
  044, 071, 080, 093, 145, 165, 180, 182, 250, 467, 999 y `concurrencia_clinico.sh`.
- Unitarias: `bateria.test.ts` (aviso de la captura), `flujo-salidas.test.ts` (prioritarios del
  egreso), `prioritarios.test.ts` (cerrados por defunción o retiro).
- e2e: los dos specs de diagnóstico se volvieron regresión: `e2e/cerrar-al-recabar.spec.ts` y
  `e2e/prioritarios-al-egreso.spec.ts` (bloqueo, defunción, pendiente que llega a media pantalla).
  Ninguna depende de la hora. Los egresos por API de otros specs mandan `p_pendientes`.

## Verificación

Todo en un stack Supabase propio (puertos 55420-55422), 5 dic 2026.

| Paso | Resultado |
|---|---|
| `npm run lint`, `npm run tipos`, `npm run formato:verificar` | En verde |
| `BASE_REF=origin/develop npm run verificar` | En verde (migraciones, frontera, secretos, aislamiento) |
| `npm run pruebas` | 121 archivos, 1354 pruebas en verde |
| `npm run build` | En verde |
| `npm run bd:todo` (`BD_LOCAL=gd_diag`) | 113 en verde; solo falla `017_tareas_programadas`, del entorno: pg_cron solo se instala en la base `postgres`. En `bd-reloj` (base propia) pasa. |
| `scripts/bd-reloj.sh "2026-12-05 07:05" "2026-12-05 00:10" "2026-12-31 23:50"` | Las tres horas en verde, 017 incluida |
| probar-demo (`BD_RELOJ_ACCION=demo scripts/bd-reloj.sh "2026-12-05 07:05"`) | En verde. Directo sobre el stack tropieza con el mismo pg_cron de 017. |
| e2e completo, modo CI (`CI=1`) | 462 en verde, 130 omitidas (las de siempre en CI), 1 inestable que pasó al reintento: `pase-de-visita.spec.ts:493` (568×320, medida de la tarjeta del pase; ajena a este cambio) |

## Preguntas abiertas para Ángel

1. **Alta voluntaria** y **traslado** quedaron bloqueados con un prioritario abierto (son formas de
   alta). El paciente se va aunque no queramos: ¿bloquear, o tratarlos como la defunción?
2. «Ya se resolvieron» / «Ya no aplican» en bloque cierran también un pendiente que alguien agregó
   un segundo antes y que la pantalla no mostró; solo «Uno por uno» lo detecta y vuelve a preguntar.
   ¿Se quiere que el bloque también vuelva a preguntar?
3. **Retirar por error y anular** no se bloquean y limpian los prioritarios (es un registro que no
   debió existir); al devolver al censo la prioridad regresa. ¿De acuerdo?
4. La prioridad no se marca «retirada» (eso es del jefe): deja de estar activa porque su pendiente
   se cerró y el jefe la ve en «hoy» con lo que pasó. ¿Basta, o quiere un aviso aparte?
