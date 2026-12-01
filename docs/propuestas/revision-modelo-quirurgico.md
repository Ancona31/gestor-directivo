# Revisión crítica del borrador del bloque Quirúrgico y de la Agenda

1-dic-2026 · rama `f2-revision-modelo-quirurgico` (desde `foundation`, migraciones 0001–0220). Solo lectura: no se editaron los tres documentos revisados, no se escribió código, migraciones ni pruebas, no se ejecutó la base ni la aplicación.

Documentos revisados:

- **ESP** = `docs/especificacion/quirurgico.md` (borrador)
- **MOD** = `docs/propuestas/modelo-quirofano-y-agenda.md`
- **PLAN** = `docs/propuestas/plan-de-construccion-quirofano.md`

Contraste: `CLAUDE.md`; `docs/especificacion/origen/` (quirúrgico §1–§20, administrativo §2–§4); `docs/decisiones/` (todas); el cuaderno con su §7; fichas de `docs/indicadores/`; `docs/auditoria/2026-12-01-cierre-piso.md`; `docs/propuestas/multiunidad-auditoria-bd.md`; migraciones y `src/`. Los indicadores ya los auditó la sesión especialista (`docs/indicadores/auditoria-modelo-quirurgico.md`, en adelante **AUD-IND**, 21 hallazgos): aquí no se repite; se revisa si sus correcciones chocan con el resto (§5) y se integran en la lista única de trabajo (§9).

## En corto

- **El diseño general aguanta** (una cirugía con varias fechas, la foto del día, avisos que no impiden, la regla de «mismo día» en la base). **No está listo para aprobarse tal cual**: hay 10 puntos que, construidos como están escritos, darían datos falsos o trabajo que rehacer.
- **Lo más grave está en el encaje con Piso.** El modelo afirma varias veces «no se toca Piso» y no es cierto: al suspender, el paciente se quedaría en «Programado» y nunca volvería a la cola; quien cierra la cirugía quedaría como cirujano y como médico tratante; una cirugía «en sala» desaparecería de «Hoy en el piso»; un cierre sin horas no saldría en «Cirugías realizadas».
- **Faltan caminos enteros:** programar a un condicionado (ya decidido el 1-dic), pedir una segunda cirugía en el mismo internamiento, deshacer una suspensión o un cierre marcado por error, corregir las salas de un día ya congelado.
- **La fidelidad a lo dicho por el dueño es buena** (no encontré omisiones de fondo), con tres reparos: se etiquetan como «Decidido 1-dic» cosas que solo propuso el cuaderno; la lista de «Descartado» incluye dos cosas que él no descartó; el modelo y el plan ya dan por elegido el acceso personal para consulta externa (pregunta 45, abierta).
- **El plan arranca en 0240, rango ya ocupado**; debe empezar en 0260. La lista «trabajo que puede hacerse ya» promete más de lo que de verdad no depende de nada: de 14 renglones, 5 son seguros, 4 a medias y 5 no.
- Hay 15 preguntas nuevas para el dueño (§8) y una sola lista de 49 cambios, con los de AUD-IND incluidos (§9).

## 1. Qué se comprobó y qué no

Leído completo: los tres documentos, los dos de origen y su README, las decisiones del 28-nov al 1-dic, AUD-IND, las fichas CAISN 09/11, CUMAE 11–15 e IN_AAS 02, la auditoría de cierre de Piso, las reglas §8 de la auditoría de varias unidades, y en migraciones: 0013 (cirugías, permisos), 0016 (ausencias), 0041 (estado derivado), 0045 y 0047 (preparación, cambio de estado, salida del operado), 0074 (ingreso), 0094, 0139, 0142 (`hoy_en_el_piso`, fila del censo), 0152 completa, 0171, 0174 (encabezados), 0190.

**No comprobado:** no corrí nada. Del cuaderno leí §1–§3 y las rondas 7–17 con §5–§7; las rondas 1–6 las tomé del archivo de decisiones. De `especificacion-grupo-b.md` solo los encabezados y las reglas de suspensión y oportunidad. No abrí `0219` línea por línea (entrega), ni `asignaciones_semanales`, ni `MODELO-DE-DATOS.md` §5, ni las tres maquetas por dentro (solo sus títulos). `imss-festivos-y-jornada-acumulada.md` no lo releí: los festivos se dan por buenos.

---

## 2. Hallazgos

### Bloqueantes (construir así da datos incorrectos u obliga a rehacer)

**B1. Al suspender, desprogramar o cancelar, el paciente de piso se queda en «Programado» y no vuelve a la cola.**
- Evidencia: MOD §6.4 punto 2 («el disparador de 0152 ve que ya no hay cirugía programada y renace Programar cirugía… No hay estado nuevo en el censo») y §13 (fila de disparadores: «No» se toca). Pero `app.estado_derivado` devuelve el estado tal cual si no es «recién ingresado» o «listo» (`0041_censo_reglas.sql:171-179`), y `app.programar_hecho` da por hecho el pendiente si `e.estado = 'programado'` (`0152_programar_cirugia.sql`, función `programar_hecho`). `fn_programar` deja la estancia en «programado» (MOD §11).
- Por qué importa: la suspendida seguiría viéndose «Programado» en el censo y el pendiente «Programar cirugía» no renacería; la bandeja y Piso dirían cosas distintas.
- Corrección: `fn_suspender`, `fn_desprogramar` y `fn_cancelar_cirugia` devuelven la estancia a estado derivado (como hace `fn_cambiar_estado`) antes de sincronizar. Es un toque a Piso: agregarlo a MOD §13 con su prueba de regresión.

**B2. Quien cierra la cirugía queda como cirujano y como médico tratante.**
- Evidencia: Piso toma `cerrada_por` como «quién operó»: el tratante del ingreso posquirúrgico (`0074_censo_ronda2_operaciones.sql:252`, `v_cirujano := coalesce(v_cx.cerrada_por, …)`), «Cirugías realizadas» del censo (`0075_censo_ronda2_lectura.sql:336`) y las opciones de ingreso (`0075:562`). El modelo separa `cirujano_id` de `cerrada_por` (MOD §3.2) y recomienda que cierre cualquiera que entró (ESP pregunta 32), pero MOD §13 marca «Cirugías realizadas» como «No se toca» y del ingreso solo agrega «exigir la cirugía».
- Por qué importa: con el residente cerrando, el censo impreso diría que operó el residente y un posquirúrgico quedaría a su nombre.
- Corrección: toda lectura y función de Piso que hoy usa `cerrada_por` como cirujano pasa a `cirujano_id` (tres lugares citados; buscar más). `cirujano_id` obligatorio al cerrar como realizada, precargado con el programado.

**B3. El estado nuevo `en_sala` hace desaparecer la cirugía de «Hoy en el piso» y de la entrega.**
- Evidencia: `app.hoy_en_el_piso` solo lista `programada` de hoy, `realizada` y `suspendida` (`0142_pendientes_antiguos_lectura.sql:323-331`); la pantalla filtra por esos tres estados (`src/app/(personal)/hoy/HoyEnElPiso.tsx:315-331`). MOD §13 dice que esas lecturas no se tocan.
- Por qué importa: justo mientras el paciente está en quirófano, el piso dejaría de verlo en las cirugías del día y las cuentas (programadas, realizadas, por operar) no cuadrarían.
- Corrección: la lectura y la pantalla de Piso aprenden `en_sala` en la misma tanda en que el estado empieza a usarse (no «solo el valor» en la tanda 1 y el uso en la 2 sin tocar Piso). Agregar a MOD §13.

**B4. No existe una «fecha de realización» obligatoria; el cierre se puede guardar sin horas.**
- Evidencia: ESP §8 criterios («sí se puede sin horas»); MOD §10.1 (`programada → realizada`, cierre directo sin marcar entrada); `entrada_quirofano` admite nulo. «Cirugías realizadas» ubica la cirugía por `coalesce(entrada, salida)` (`0142:327-328`): con las dos nulas no aparece en ninguna guardia. MOD §14 habla de «fecha de realización» sin decir qué columna es; `cerrada_en` es la hora de captura, que puede ser hasta 72 h después (N7).
- Por qué importa: una cirugía cerrada sin horas no saldría en el censo del día siguiente (criterio de aceptación de ESP §8) ni tendría mes para oportunidad, cirugías por sala o seguimiento de infección.
- Corrección: `realizada_el date not null` al cerrar como realizada (precargada: la fecha programada; en urgencias, hoy), y que Piso e indicadores ordenen por `coalesce(entrada_quirofano, realizada_el)`. Encaja con AUD-IND 13 (marcar si la hora fue confirmada o precargada). Pregunta 6 de §8.

**B5. No hay camino para programar a un condicionado, que ya está decidido.**
- Evidencia: decisión del 1-dic («Se puede programar a un paciente condicionado, con aviso»; ESP §4.1 punto 7). `fn_solicitar` envuelve a `fn_confirmar_programar`, que rechaza al condicionado («Está condicionado: …», 0152) y exige el pendiente «listo» (MOD §11). `fn_programar` solo acepta una cirugía `en_cola` o `suspendida`. Un condicionado no tiene cirugía: no hay qué programar. Tampoco la tiene un «listo» al que nadie le contestó «Sí», aunque el jefe lo ve en su tablero y ESP §5.1 punto 6 dice que al tocarlo se abre Quirófano.
- Por qué importa: una regla decidida no se puede cumplir, y el jefe dependería de que un residente conteste «Sí» antes de poder dar fecha.
- Corrección: una función del jefe que crea la solicitud desde el pendiente en cualquier condición («programar de todos modos»), dejando `con_condicion` y los motivos; el «Sí» del equipo sigue siendo el camino normal.

**B6. Mover o cancelar una cirugía en su propio día la saca del indicador de suspensión.** (AUD-IND 3 y 4, graves; aquí solo lo que choca con el resto)
- La regla de AUD-IND («con fecha de hoy o anterior solo puede terminar realizada, suspendida o cancelada») es correcta pero, aplicada tal cual, rompe cuatro cosas del modelo: (a) cambiar de sala, turno u orden **dentro del mismo día** (MOD `fn_mover` crea programación nueva y cierra la anterior como `movida`): debe ser una edición de la misma programación, no un movimiento; (b) el disparador de egreso de MOD §6.5 cierra como `desprogramada` en un alta: en su día debe ser suspensión o cancelación; (c) «cancelada en su día cuenta como suspendida» no deja renglón en `suspensiones`: no tendría causa, ni grupo, ni mapa de calor; (d) permisos: cancelar es del jefe y suspender del equipo (MOD §11), así que el mismo hecho tendría dos dueños.
- Corrección: una programación de hoy o anterior solo se cierra por `fn_cerrar_cirugia` o `fn_suspender`. Si además ya no se va a operar, `fn_suspender` recibe «y se cancela» con su motivo: queda **una suspensión con causa** y la cirugía pasa a `cancelada` sin entrar a la bandeja. La defunción sigue excluida por causa o por motivo. `fn_mover` con la misma fecha se vuelve `fn_programacion_editar` (tipo `sala_turno`).

**B7. Las salas del día se congelan al publicar (la víspera), no se pueden corregir, y la corrección que propone AUD-IND es imposible.**
- Evidencia: MOD §2.7 (`salas_dia` inmutable; la escribe `fn_publicar_dia`) y §11 (`fn_excepcion_sala` valida «fecha no congelada»). AUD-IND 18 propone: «si un día no hubo anestesiólogo, el jefe puede quitar la sala con una excepción». Ese día ya está congelado.
- Por qué importa: lo normal es enterarse esa misma mañana de que quitaron la sala. El denominador del uso de salas quedaría mal para siempre.
- Corrección: congelar al terminar el día (la tarea diaria), no al publicar; y permitir al jefe corregir un día pasado con motivo, sin borrar (renglón anulado más renglón nuevo, o tabla de correcciones), dentro de un plazo. Pregunta 7.

**B8. No se puede deshacer nada salvo la entrada a sala; un toque equivocado queda como hecho para siempre.**
- Evidencia: MOD §10.1 («No hay regreso desde realizada ni desde cancelada»); solo existe `fn_deshacer_entrada`. `fn_corregir_suspension` cambia la causa, no la quita. Una urgencia creada por error nace `en_sala` sin programación y no tiene estado al cual regresar. No hay `delete` (regla del repositorio) y no hay estado «anulada».
- Por qué importa: con «cualquiera suspende en tres toques» (pregunta 39), una suspensión marcada al paciente equivocado sube el indicador más pesado; un cierre en el paciente equivocado ya disparó Rx de control y cambio de estado; una cancelación por error obliga a solicitar de nuevo y reinicia el reloj de 20 días (riesgo que AUD-IND 10 ya señala).
- Corrección: `fn_deshacer_suspension`, `fn_anular_cierre`, `fn_restituir_cancelada` y `fn_anular_cirugia` (registro inválido, como `estancias.invalidada_en`), con ventana corta para quien lo hizo y después solo el jefe, siempre con rastro y revirtiendo lo disparado en Piso. Pregunta 4.

**B9. `fn_reordenar` no puede funcionar con el índice propuesto.**
- Evidencia: MOD §4.1 (único parcial por `fecha, sala, turno, orden` donde `desenlace = 'pendiente'`, `orden ≥ 1`) y §4.5 («renumera dentro de la transacción»). Un índice único parcial no puede ser diferible: intercambiar 1 y 2 falla en el primer renglón.
- Por qué importa: reordenar es la operación más frecuente de la rejilla.
- Corrección: restricción de exclusión diferible con `where`, o renumerar en dos pasos con valores temporales (quitando `orden ≥ 1` o usando otra columna). Probarlo con el guion de concurrencia.

**B10. Los rangos de migración del plan ya están ocupados.**
- Evidencia: PLAN «En corto» y tanda 0 (0240–0249), tanda 1 (0250–0264). `docs/ESTADO.md:39`: 0221–0229 `f1-cierre-piso-3`, 0230–0239 `f1-rendimiento-censo`, 0240–0249 `f1-cimientos-indicadores`; según el orquestador, hasta 0259 está asignado. El propio plan lo dejó en «no comprobé».
- Corrección: el bloque empieza en **0260**; recorrer todo +20 (tanda 0: 0260–0269; tanda 1: 0270–0284; tanda 2: 0285–0299; tanda 3: 0300–0309; tanda 4: 0310–0319; tanda 5: 0320–0334; tanda 6: 0335–0349; tanda 7: 0350–0364; limpieza: 0365–0369).

### Importantes

**I1. La entrega de guardia pediría respuesta por las cirugías de la mañana.** MOD §5.4: no cierra el relevo si hay una cirugía «con entrada anterior al **corte**» sin salida. El corte es 09:00 (configurable hasta «todo el relevo»); la guardia cambia a las 07:00. Una electiva que entró a las 08:00 obligaría a la guardia saliente a responder por ella. Debe ser «entrada anterior al relevo (07:00)». Además `fn_entregar_guardia` está cambiando en `f1-cierre-piso-3` («No se entregó»): la tanda 2 debe partir de esa versión.

**I2. La Hb de control no nace sola con el cierre.** ESP §8 criterios: «con sangrado de 150 ml o cirugía mayor, también [nace] la Hb de control». Hoy solo existe la sugerencia que devuelve `fn_salida_operado` (`0047:171-178`, `sugerir_hb`) y el pendiente se crea si la pantalla lo pide. MOD §5.7 lo da por resuelto. Decir quién crea el pendiente (el cierre, de forma idempotente) y qué pasa si la salida del paciente se elige después en Piso (pregunta 34).

**I3. `cirugia_preparacion` como «copia» no cuadra con su forma.** `fecha_cirugia` es obligatoria, `estancia_id` es obligatoria y no hay `delete` (`0045:188-211`). (a) Al suspender o desprogramar no hay fecha que poner: el renglón queda con la fecha vieja y el censo la sigue mostrando como «fecha programada» (`0142:281`, sin filtro de estado). (b) Un paciente de consulta externa no tiene estancia: no tiene renglón y **no aparece** en «cirugías de hoy» de Piso (`0142:323`, exige `cp.fecha_cirugia`). (c) El externo que ingresa la víspera necesita que el ingreso le cree el renglón; no está previsto. Durante las tandas 1–3 hay cinco lugares que deben coincidir (estado de la cirugía, programación vigente, desenlace, copia de la fecha, estado de la estancia) mantenidos función por función. Corrección: re-apuntar las lecturas de Piso a la programación **en la tanda 1** (son `create or replace` de dos lecturas) y dejar `cirugia_preparacion` solo para las cuatro tareas, con fecha anulable; una prueba de invariantes que compare los cinco lugares.

**I4. Egreso con cirugía pendiente: no es opcional y está incompleto.** Hoy el egreso no toca las cirugías (solo la anulación del ingreso suelta la estancia, `0074:438`). La cirugía `programada` de un egresado seguiría en «cirugías de hoy» (la lectura une estancias con `left join`). N6 se presenta como pregunta; es necesidad. Y falta: cirugía `en_cola` o `suspendida` de un egresado (se quedaría para siempre en la cola o parpadeando en la bandeja); cirugía `en_sala` con egreso por defunción; y **deshacer el egreso**, que debe devolver la programación. Además el caso real «se va de alta a esperar material y se opera después» no tiene camino: la restricción `origen <> 'piso' or estancia_id is not null` (`0013:317`) impide pasarla a lista de espera. Pregunta 2.

**I5. Retirar `fn_preparar_cirugia` y los permisos antes de que exista la pantalla; datos de staging.** PLAN lista «base de la tanda 1» como adelantable e incluye retirar la única forma que hoy tiene el jefe de poner fecha (`src/lib/datos/censo/operaciones.ts:761`). Si la base se integra antes que la pantalla, staging pierde la función. Y MOD §3.4 resuelve los datos sembrados «en la siembra, no en una migración»: en staging ya hay cirugías `programada` con solo fecha (y las que Ángel haya creado probando). Hace falta decidir qué les pasa: recomendación, una migración de datos que las regrese a `en_cola` conservando su fecha como «fecha deseada», porque no tienen sala ni turno y `sala_id` es obligatoria en la programación.

**I6. Captura «a nombre de nadie».** Todas las funciones nuevas empiezan con `app.exigir_captura()` (MOD §0), que no exige persona declarada (`0013:489-497`; cierre de Piso, hallazgo 3). Entrada, salida, cierre y suspensión podrían quedar con autor nulo. Exigir `app.personal_actual()` no nulo (o jefe) en toda escritura del bloque.

**I7. La computadora de quirófano leería todo.** MOD §12 da `select` en todas las tablas nuevas a los ámbitos `jefe`, `personal` y `quirofano`, y dos renglones abajo dice que `quirofano` solo lee «la programación de hoy y la hoja». Se contradice: tal como está, esa computadora lee infecciones, complicaciones, suspensiones y todas las publicaciones. Además «`programacion_publicaciones.contenido` con la misma regla» no se puede hacer con políticas (son por renglón, no por columna). Escribir la política tabla por tabla; para `quirofano`, una función de lectura acotada a hoy.

**I8. Urgencias: paciente duplicado, cirugía duplicada y pendientes sin dónde colgarse.** (a) `fn_urgencia_entro` busca o crea al paciente por NSS a las 3 a.m.; un NSS mal tecleado crea otra persona, el ingreso posterior exige que la cirugía sea del mismo paciente (`0074:236-239`) y `identidad_fija` impide corregirlo (`0013:440-450`): la urgencia queda huérfana. Falta «corregir paciente de la cirugía» (jefe, con rastro) y qué se pone cuando no hay NSS. (b) Si el paciente ya tenía solicitud en cola o fecha dada y se opera de urgencia, se crea una cirugía nueva y la otra queda viva: debe ofrecerse «es la misma» (pregunta 8). (c) No se guarda el **motivo de la urgencia**, que la decisión del 30-nov pide mostrar en la entrega. (d) La sala de una urgencia puede no ser del servicio: falta la opción «otra sala» (AUD-IND 15; pregunta 12).

**I9. Publicación: concurrencia y «qué es un cambio».** `fn_publicar_dia` no toma candado (MOD §4.5 solo lo define por hueco): una programación que entra mientras se arma la foto puede quedar fuera de la versión y sin marca. Tomar un candado de día al publicar y compartido al programar. No está definido contra qué se compara «si nada cambió»: el `contenido` trae cama, alergias y anticoagulante, que cambian en Piso sin pasar por Quirófano. Y `fn_solicitud_completar` (equipo) puede cambiar procedimiento, lado o material de una cirugía ya publicada sin dejar `programacion_cambios` (sus tipos no incluyen procedimiento, lado ni diagnóstico).

**I10. Cosas que quedan huérfanas al cambiar la configuración.** (a) Programar en una sala-turno que el patrón no da solo avisa (correcto), pero la rejilla y `huecos` salen de `salas_del_dia`: esa cirugía no tendría celda donde verse. La rejilla debe pintar patrón ∪ programaciones vivas, y la Agenda listar el choque «cirugía en sala no asignada». (b) `fn_patron_marcar` y `fn_turno_configurar` no avisan si ya hay programaciones futuras (solo `fn_sala_guardar`). (c) Cambiar el horario de un turno cambia la hora calculada de días pasados no publicados. (d) Dar de baja a un médico con cirugías futuras como cirujano no avisa a nadie.

**I11. «Salas del servicio o del hospital» no es solo un índice.** MOD §2.1 y PLAN (renglón 4 de «ya») dicen que N1 «solo cambia un índice». Si la sala es del hospital, no puede llevar un `servicio_id` propio y la llave `sala_id → salas_quirurgicas (id, servicio_id)` de cinco tablas deja de servir al segundo servicio. Además la auditoría de varias unidades fijó lo contrario como punto de partida (regla 14: «las salas son del hospital… unicidad por unidad»). Decidir N1 **antes** de crear la tabla, o crearla ya con la forma que sirve a los dos casos (sala por unidad + asignación por servicio en el patrón).

**I12. Matrícula del cirujano: hay cirujanos sin matrícula.** Origen §7 la exige en cada programación. La matrícula vive en `medicos_base`; el jefe titular no tiene fila ahí (`0171:17-19`) y la de residentes es opcional. `fn_programar` acepta como cirujano a «cualquier activo del servicio» (MOD §11), residentes incluidos. El médico que cubre vacaciones y no es de plantilla no existe en `personal`. Preguntas 5 y 13.

**I13. Suspender puede fallar por el encadenado con «condicionado».** MOD §6.4: si la causa «deja faltante», se llama a `fn_condicionar_programar`. Esa función necesita un pendiente «Programar» abierto, y el pendiente solo renace si el protocolo cumple (`sincronizar_programar`, 0152): con laboratorios vencidos no renace y la llamada truena. Suspender nunca debe fallar: el faltante debe guardarse en la suspensión y aplicarse cuando el pendiente exista.

**I14. Festivos: «apagar» y «recargar» se pisan; el día hábil tiene dos fuentes.** `fn_cargar_festivos` es idempotente «por `regla_clave`», pero apagar es anular, y el único parcial ignora los anulados: recargar el año revive el festivo que el jefe apagó (ESP §2 criterio: «apagar uno lo vuelve día normal»). Usar un `activo` en vez de anular. Además `salas_dia.es_habil` queda congelado y `es_dia_habil` lee en vivo (y un día sin salas no tiene renglón congelado): tras corregir un festivo, uso de salas y oportunidad usarían calendarios distintos (AUD-IND 19 lo deja al bloque de indicadores; conviene una sola foto del calendario).

**I15. Segunda cirugía en el mismo internamiento.** `fn_solicitar` «crea o reutiliza la cirugía abierta de la estancia» y la entrada es el pendiente «Programar», que solo nace con la estancia en «recién ingresado» o «listo» (`protocolo_para_programar`, 0152). Un operado está «en evolución»: no hay camino para pedir el aseo siguiente, el segundo tiempo o la otra fractura. En ortopedia es de todos los días. Pregunta 1.

**I16. Dos cirugías «en sala» en la misma sala, y cerrar por adelantado.** Nada impide ni avisa que entre una cirugía a una sala donde la anterior no tiene salida (la segunda entrada debe preguntar «¿ya salió la anterior?»). Y `fn_cerrar_cirugia` sobre `programada` no dice de qué fecha: el equipo podría cerrar hoy como realizada una cirugía programada para la próxima semana, que es dar fecha sin el jefe. Limitar el cierre directo a programaciones de hoy o anteriores; lo demás es «fuera de programa».

**I17. Etiquetas de origen que dicen más de lo que hay.** ESP marca **[Decidido 1-dic, vía cuaderno §…]** en 1.1.3, 1.1.6, 1.4.13–14, 2.4.21, 5.2.7, 5.3.22 y 6.2. El archivo de decisiones de las rondas 1–6 no trae: «la Agenda es para ver y programar se hace aparte», las vistas mes/semana/lista, la lista de capturado y calculado, los «días sin quirófano», ni la lista de avisos. Son propuestas del cuaderno razonables, no decisiones. Igual MOD §6.1: «se siembra con las causas dichas en planeación (… no se presentó …)»; «no se presentó» es la pregunta 51, abierta. Re-etiquetar como «Propuesta del cuaderno; se aprueba con la maqueta».

**I18. «Descartado» incluye cosas que el dueño no descartó.** ESP §17 abre con «Lo dijo el Dr. Ancona». Origen §18 solo lista cuatro (devolución de material, consentimiento, lotes, conteo de segunda suspensión con aviso). ESP agrega: 6 «cuentas por cirujano» (origen §17: «en segundo plano… para después»), 7 «portal de proveedor con cuenta» (origen §13, [Ángel]: «idealmente, una parte de la plataforma donde el proveedor entra y palomea»; el enlace único sin cuenta es agregado de Claude sin confirmar, §19.8) y 10 (auditoría). Según `CLAUDE.md`, lo «Descartado» no se construye: meter ahí algo que él pidió es contradecirlo. Separar en «Descartado por él» y «Fuera de alcance por otra razón (confirmar)». Pregunta 15.

**I19. La pregunta 45 ya está contestada en el modelo y el plan.** ESP §11 punto 5 la deja abierta con cuidado, pero MOD §11 (`fn_solicitar_externa`: «médico de base o jefe») y PLAN tanda 4 («un médico de base solicita desde su teléfono») construyen la opción a. Lo dicho por él es enlace público con lista de nombres. Mientras no decida, la tanda 4 no tiene alcance.

**I20. Puntos del origen recogidos a medias.** (a) Adm. §4: el médico dice si usó lo planeado, «**en qué cantidad**», o lo cambia; MOD §3.2 `material_usado` es de tres valores y texto, sin cantidad. (b) Adm. §2 «Expediente del médico» (aceptada): está en ESP §15.8 y en ninguna tanda del plan. (c) Origen §10 «toda la aplicación tiene que tener formatos imprimibles»: solo se definen las hojas; cola, bandeja, lista de espera y Agenda no tienen impreso. (d) Origen §10 «lo necesario para llenar el formulario»: las columnas de la hoja del día salen del cuaderno, nadie le ha preguntado qué datos copia el residente (pregunta 9). (e) Adm. §2 «quién te cubre consultas»: `ausentismos.suplente_id` es un solo suplente, sin distinguir consulta de quirófano.

**I21. La Agenda: lo que «ausente» deja ver y lo que no se midió.** (a) `guardia_suplencias.motivo` es legible por todos con la política general y suele decir por qué falta el otro («incapacidad de…»); la lista de choques de `agenda_rango` («Dr. X ausente con 2 cirugías») debe ir solo al jefe; MOD no lo dice. (b) El rendimiento solo se piensa con «un mes de demostración» (MOD §15): medir con un año sembrado (unas 2,500 programaciones, 365 días de `salas_dia`, lista de espera de cientos), que es la pregunta real. (c) `evaluar_avisos_quirofano` cada 15 minutos recorre seis reglas por servicio: definir índices y que no relea todo el historial.

**I22. El plan: tandas que no se sostienen solas y colisiones.**
- **Tanda 1 no es entregable sola**: sin cierre ni suspensión, una cirugía de hoy que no se hizo queda «programada» y el paciente «Programado» sin salida (el plan lo admite: «se resuelve en la tanda 2–3»). Sirve para que el jefe pruebe, no para usarse. Decirlo, o darle a la tanda 1 una salida mínima («no se operó»: regresa a la cola).
- **Tanda 5 «solo depende de la 0»**: el aviso «médico ausente con cirugías» necesita la tanda 1; y sus escritores C tocan `cobertura_personas` y la entrega, las mismas funciones que la tanda 2 B. Si corren en paralelo «desde la tanda 2», chocan, y habría dos dueños de la guarda 12 y de `bd.ts` a la vez.
- **Archivos con dos manos**: `jefatura/Tablero.tsx` (2 F y 3 D), `jefatura/plantilla/**` (0 F y 5 F), `src/app/(personal)/quirofano/**` (1 D es dueño, pero 1 C y 1 F escriben rutas ahí).
- **Maquetas**: el plan pone «hacer las maquetas 1, 3, 4, 5, 7, 8 y 9» como primer trabajo; ya hay tres publicadas esperando aprobación (Agenda; cola y programación; día y hoja: `docs/maquetas/agenda-servicio.html`, `quirofano-programar.html`, `quirofano-dia.html`; enlaces en `docs/decisiones/2026-12-01-urgencias-sin-cama-y-entrega.md`). Faltan la 3 (configuración), la 6 (solicitud en el «Sí»), la 9 (cierre, si no está dentro de «día») y 10–12.
- **Obras vecinas sin integrar** que tocan lo mismo: `f1-cierre-piso-3` (entrega, egreso), `f1-cimientos-indicadores` (foto diaria, y posiblemente funciones de fecha), y los pendientes de la auditoría de Piso (cerrar la escritura directa en `estancias`). El plan no las menciona.
- **Pruebas que faltan** en el plan: invariantes entre los cinco lugares de I3; cada deshacer de B8; egreso (y deshacer egreso) con la cirugía en cada estado; `en_sala` visible en Piso; cirujano distinto de quien cierra en el ingreso posquirúrgico y en el censo; cierre sin horas; reordenar concurrente; publicar mientras otro programa; lo que lee el ámbito `quirofano`; sesión sin persona declarada; baja de sala, turno o médico con programaciones; migración de los datos de staging; entrega con una electiva de las 08:00 en curso; un año de datos.

### Menores

- **M1.** `app.dia_de_guardia_del_servicio` «por ahora delega» en la función con Mérida escrita: cumple la letra de la regla; dejar anotado que la deuda sigue (cierre de Piso, hallazgo 11).
- **M2.** `incapacidades` «se reutiliza sin cambio» conserva escritura directa de `authenticated` (`0013:803-806`), contra la convención de MOD §0.
- **M3.** `cirugias.clave_idempotencia` es una sola columna para cuatro operaciones distintas (el «Sí», la entrada, el cierre, suspender): cada operación necesita la suya.
- **M4.** Aprobar vacaciones crea una ausencia; si el residente ya tiene otra traslapada, la exclusión de `ausentismos` (`0016:268-269`) hace fallar la aprobación sin mensaje previsto.
- **M5.** `cirugia_abiertas.causa` agrega «otro» y admite nulo; la decisión del 30-nov da tres causas de un toque.
- **M6.** Suplencia en dos lugares: `cirugias.en_suplencia_de_id` y `estancias.suplente_cirujano_id` (ya existe). Decir cuál manda.
- **M7.** Falta la causa «no alcanzó el tiempo / se alargó la anterior» (el faltante `tiempo_quirurgico` ya existe en Piso).
- **M8.** «Día lleno sin margen para urgencias» (decidido) no tiene definición: ¿cuántos huecos libres es «margen»?
- **M9.** El indicador de cadera en 48 h hereda el defecto de la «llegada a urgencias» corregible (cierre de Piso, hallazgo 6).
- **M10.** `salida_tardia` con umbral de 1 h: una salida marcada de memoria 50 minutos después no queda señalada; se resuelve mejor con el origen de la hora de AUD-IND 13.
- **M11.** `infecciones` aparece «en la tanda 2 o 7» y es compartida con Piso e Indicadores: nombrar un dueño.
- **M12.** Adm. §2: «máximo cuatro periodos vacacionales al año» no aparece como aviso.
- **M13.** `sala_patron` no avisa al programar en un turno que cruza la medianoche hacia un festivo; menor mientras el nocturno esté apagado de fábrica.

---

## 3. Tabla de fidelidad

Marca: **R** recogido · **P** parcial · **O** omitido · **C** contradicho.

### Origen quirúrgico

| § | Punto | Marca | Nota |
|---|---|---|---|
| 1 | Programación es lo más importante; base para todo servicio | R | ESP principios |
| 2 | Calendario con agenda, tipo Google, FullCalendar de Spinus, cruce con vacaciones | R | ESP §1 |
| 3 | Adaptable; número de quirófanos por servicio; tiempos muertos; 2 por turno, alta ocupa turno, 3 sencillas; nunca bloquea | R | Turnos: cambió el 1-dic y está dicho. 45 min sigue «por confirmar» |
| 4 | Proceso del jefe; 5 días de antelación; mover de día; colegiación | R / P | El paso 3 («revisa el material disponible») queda en un estado a mano. Condicionado: sin camino (B5) |
| 5 | Formulario de externa: campos, incapacidad y fecha de inicio, material, prioridad | R | «Edad» se deriva; `fn_solicitar_externa` no la recibe ni recibe fecha de nacimiento |
| 5 | Enlace público sin inicio de sesión, lista de nombres, pantalla de inicio | P | ESP lo deja abierto (bien); MOD y PLAN ya construyen lo contrario (I19) |
| 5 | Cola única; piso prioritario; orden en externa | R | |
| 6 | Dos rutas: ambulatoria y con ingreso | R | Cuándo entra al censo: preguntas 49–50 |
| 7 | Paciente, diagnóstico, material, turno; **cirujano con nombre completo y matrícula** | P | Cirujanos sin matrícula (I12) |
| 8 | Cinco grupos de causa; bandeja que recuerda; reprogramar sin recapturar; qué falta; mapa de calor; no avisar al paciente | R | Se agregan causas que él no dijo como si fueran suyas (I17) |
| 8 | Aviso a externa: en pausa | R | No se construye |
| 9 | Reloj de cadera, encendido, se puede apagar | R | Lo vuelve «reloj de metas» configurable: agregado sin confirmar, bien marcado |
| 10 | Hoja del día en PDF para copiar a mano; informes de 5 días y del mes; todo imprimible | P | Informes a la tanda 7; «todo imprimible» y «lo necesario para el formulario» a medias (I20) |
| 11 | Hoja por cirugía con logos, QR y código de barras | R | QR: pregunta 16c recomienda posponer; lo deja claro |
| 12 | Catálogo con claves, plantillas, búsqueda en lenguaje del médico, actualización fácil | R | Tanda 6; espera los Exceles |
| 13 | Borrador al proveedor por correo; el proveedor palomea | P | El «portal» aparece en Descartado (I18) |
| 14 | Aviso al paciente por Telegram o correo, no WhatsApp | R | Diferido |
| 15 | Cirugía lista, lista de espera, tiempos reales, resumen semanal, equipo, urgencias, huecos | R | Equipo: preguntas 25–26 |
| 16 | Estadística por cirujano | R | Depende de B2 |
| 17 | Preferencias de material en el teléfono, segundo plano | R | «Solo si sobra tiempo» en la tanda 4 |
| 18 | Descartado (4 puntos) | R | Ninguno se construye. ESP agrega otros que no son suyos (I18) |
| 19 | Ocho agregados de Claude por confirmar | R | Siguen listados como no confirmados |
| 20 | Once huecos | R | 1, 2, 3, 4 y 8 resueltos por decisiones; el resto convertido en preguntas |

### Origen administrativo §2–§4

| § | Punto | Marca | Nota |
|---|---|---|---|
| 2 | Agregar médico; nombre y matrícula; días quirúrgicos, de consulta y turno | R | Ya construido en Piso |
| 2 | Vacaciones de base (máximo cuatro al año, las da personal) | P | Sin el aviso de «cuatro» (M12) |
| 2 | Aviso «está de vacaciones, ya no lo puedes programar»; buscar suplente | R | Aviso, no candado (coherente con «ningún aviso impide») |
| 2 | Quién cubre consultas y cuándo | P | Un solo suplente por ausencia (I20 e) |
| 2 | Residentes «nomás para saber» | Cambió | Decisión del 1-dic (vacaciones); está dicho |
| 2 | Expediente del médico (aceptada) | P | En ESP §15.8; sin tanda en PLAN |
| 2 | Calendario maestro con COCOIT | R | Evento tipo `cocoit` |
| 3 | Avisos tipo Spinus, por quincenas, también Telegram | R | Telegram al final |
| 4 | Material usado en el cierre, **con cantidad** | P | Sin cantidad hasta el catálogo (I20 a) |
| 4 | Alerta prioritaria de cirugía sin registro | R | 24 h es agregado de Claude, marcado |
| 4 | Foto de la hoja de consumo | R | |
| 4 | Contratos y devengo | — | Bloque Administrativo |

### Decisiones

| Decisión | Marca | Nota |
|---|---|---|
| 28-nov censo: cierre en orden, cuatro obligatorios, complicaciones, sangrado en ml | R | «Quién operó» está en la lista del 28-nov (línea 36) y no figura como paso del cierre ni en el conteo de toques (B2) |
| 28-nov: hora de inicio precargada y hora de término | P | El modelo usa entrada y salida de sala con botones; pregunta 29 abierta; AUD-IND 13 |
| 28-nov: palomitas del día | R | N4 |
| 29-nov: posquirúrgico, el tratante es el cirujano; suplencia | P | Se rompe con B2; dos lugares (M6) |
| 29-nov: preparar para mañana se reinicia al mover | R | |
| 30-nov cirugías sin salida (cinco reglas) | P | I1 (corte contra relevo); falta el motivo de la urgencia (I8 c); causa «otro» (M5) |
| 30-nov: «Programar» automático, condicionado, listos en el tablero | P | B1, B5, I13 |
| 30-nov: residentes y guardias | R | Suplencias: cambió el 1-dic |
| 30-nov: incapacidades fuera del censo | R | Se conservan en la solicitud de externa; pregunta 46 lo expone |
| 1-dic rondas 1–6 | R / P | Todo recogido; «condicionado» sin camino (B5); cosas del cuaderno etiquetadas como decididas (I17) |
| 1-dic indicadores | R | Detalle en AUD-IND |
| 1-dic vacaciones | R | Sorteo y planeador quedan para después, dicho |
| 1-dic entrevista 4: laboratorios que vencen con paciente programado | R | Pregunta 44 |
| 1-dic entrega: de guardia a guardia, corte 09:00 | P | I1 |
| Varias unidades, regla 14 (salas del hospital) | C | N1 recomienda lo contrario sin decir que contradice la regla (I11) |

---

## 4. Encaje con Piso, punto por punto

| Punto de contacto | Qué pasa con el modelo tal como está | Hallazgo |
|---|---|---|
| Estado «Programado» | Se pone bien; **no se quita** al suspender, desprogramar o cancelar | B1 |
| Pendiente «Programar cirugía» | No renace mientras la estancia siga «programado»; no hay camino para el condicionado | B1, B5 |
| Programación condicionada | Suspender con faltante puede fallar | I13 |
| «Preparar para mañana» | Funciona para internados; fecha vieja tras suspender; el externo no existe ahí | I3 |
| «Cirugías de hoy» | Pierde las `en_sala`; no ve externos; ve fantasmas de egresados | B3, I3, I4 |
| «Cirugías realizadas» y censo impreso | Cirujano = quien cerró; sin horas no aparece | B2, B4 |
| Rx de control | Bien: escucha `estado` y `estancia_id` (0139); nace también al ligar la urgencia en el ingreso | — |
| Hb de control | No nace sola | I2 |
| Vigencia de laboratorios | Aviso al programar bien; con paciente ya programado, pregunta 44 | — |
| Reloj de cadera | Sigue corriendo durante `en_sala` (se detiene en `realizada`, `tablero.ts:282`); el indicador mide a la entrada: bien, pero rotular | M9 |
| Cama, fuera de la unidad, sin cama | Solo aviso al programar; nada el día de la cirugía si el paciente salió de la unidad | diseño (§7) |
| Ingreso posquirúrgico | Tratante = quien cerró; paciente duplicado en urgencia | B2, I8 |
| Entrega de guardia | Pide respuesta por electivas de la mañana; función en cambio en otra rama | I1 |
| Egreso | No toca cirugías; falta todo el caso | I4 |
| Ausencias | El cambio de lectura es correcto: las funciones de cobertura y entrega son `security definer` (`0174:49,73`; `0219:288`) y no se rompen | — |
| Doble fuente de verdad | Cinco lugares mantenidos a mano durante las tandas 1–3 | I3 |
| Datos de staging | Sin migración de datos | I5 |

---

## 5. Indicadores

Remito a **AUD-IND** (21 hallazgos) y a `docs/indicadores/especificacion-grupo-b.md`; no repito ese análisis. Lo que agrego es dónde sus correcciones chocan con el resto del modelo y cómo conciliarlas:

| AUD-IND | Choca con | Conciliación |
|---|---|---|
| 3 (no mover en su día) | Cambio de sala o turno el mismo día; disparador de egreso (`desprogramada`); `fn_deshacer_entrada` | B6: el cambio dentro del día es edición; el egreso en su día es suspensión o cancelación |
| 4 (cancelar en su día cuenta) | Sin renglón en `suspensiones` no hay causa ni mapa de calor; permisos distintos para cancelar y suspender | B6: suspensión con causa + cirugía cancelada |
| 18 (quitar la sala sin anestesiólogo con una excepción) y «`salas_dia` inmutable, no tocar» | `fn_excepcion_sala` rechaza fechas congeladas; se congela la víspera | B7 |
| 13 (origen de la hora) | Cierre sin horas | B4: fecha de realización obligatoria; el grupo B debe usarla |
| 15 (sala nula = fuera del uso de salas) | El cierre directo no dice de dónde sale `sala_id`; la urgencia no tiene «otra sala» | Copiar la sala de la programación al cerrar; opción «otra sala» (I8 d) |
| 14 (programaciones sin registrar) | En Piso ese paciente sigue «Programado» | La alerta de 24 h debe llevar a cerrar o suspender; mientras, B1 |
| 9 (catálogo de herida) | Decisión del 1-dic («precargado limpia con implante») y criterio de ESP §8 | Compatible: el botón llena dos columnas; cambiar el criterio de aceptación |
| 19 (festivos editados) | `salas_dia.es_habil` congelado contra `es_dia_habil` en vivo | I14 |
| 8, 11, 12 | Nada | Se adoptan tal cual |

Sin choque y adoptados: 1, 2, 5, 6, 7, 10, 16, 17, 20, 21.

---

## 6. Agenda

- **Qué se guarda y qué se deriva**: la separación de MOD §9.1 es correcta. La única foto es `salas_dia`; falta una foto del calendario hábil (I14).
- **Visibilidad por papel**: el cambio de política de ausencias es correcto y no rompe la entrega. Fugas por otro lado: I21 a.
- **Choques**: médico ausente con cirugía y guardia bajo el mínimo salen de datos existentes. Faltan en la lista: cirugía en sala-turno no asignada (I10 a), cirujano dado de baja (I10 d), dos cirugías en la misma sala (I16), festivo cerrado después con cirugías dentro (MOD §11 solo avisa al cerrar; debe quedar como choque vivo).
- **Rendimiento**: I21 b y c.

---

## 7. Lo que nadie preguntó

| Situación real | Qué hace el diseño hoy | Qué requiere |
|---|---|---|
| La primera cirugía se alarga y tumba la siguiente | Suspender por «recursos»; no hay causa precisa | **Diseño** (causa nueva, M7) y **decisión** sobre pasarla al turno siguiente el mismo día (pregunta 3) |
| Paciente llega sin ayuno | Causa existe; `paciente_preparado` y pendiente de reiniciar dieta | Diseño; pregunta 41 ya abierta |
| Material incompleto con el paciente ya en sala | `en_sala → suspendida` permitido; no dice si ese tiempo cuenta ni si ya estaba anestesiado | **Decisión** (pregunta 10) |
| No llega el anestesiólogo | Causa existe; la sala de ese turno sigue contando | **Decisión** (pregunta 7, B7) |
| Dos urgencias a la vez | Dos `en_sala` en la misma sala sin aviso; la segunda suele ir a otro quirófano | Diseño (I16) y **decisión** de «otra sala» (pregunta 12) |
| Se cierra el quirófano todo el turno (contingencia, falla) | Suspender una por una | **Decisión** pequeña (pregunta 14) |
| Sala compartida con otro servicio | El patrón semanal lo cubre para un servicio; dos servicios en Argus no se verían entre sí | **Decisión** (N1, I11) |
| Cirugía en dos tiempos; aseos seriados | Sin camino para la segunda solicitud | **Decisión** (pregunta 1, I15) |
| Reintervención el mismo día | Sería una urgencia nueva, sin liga con la primera | Diseño: `reintervencion_de_id`; mostrarla junto a complicaciones |
| Paciente fallece en quirófano | El cierre no tiene esa complicación; el egreso por defunción con la cirugía `en_sala` no está previsto | **Decisión** pequeña (pregunta 11) y diseño (I4) |
| Cambio de cirujano a última hora | Editar la programación es del jefe; el cierre guarda al cirujano real | Diseño: el cierre pregunta «¿Operó el Dr. X?» precargado (B2) |
| Residente que cubre una guardia ajena | Suplencias, tanda 5 | Diseño ya previsto |
| Opera un residente mayor sin médico de base | No está definido quién puede ser cirujano | **Decisión** (pregunta 5) |
| Médico suplente que no es de plantilla | No existe en el sistema | **Decisión** (pregunta 13) |
| Internado que se va de alta a esperar material | La solicitud queda viva de un egresado, o se pierde su fecha | **Decisión** (pregunta 2) |
| Programado que el día de la cirugía está fuera de la unidad o pasó a otro servicio | Solo se avisó al programar | Diseño: choque vivo en el tablero del día |
| Urgencia de alguien que ya tenía solicitud | Cirugía duplicada | **Decisión** (pregunta 8) |
| Se adelanta una cirugía porque quedó un hueco hoy | Mover hacia hoy es válido (su fecha era futura) | Diseño: confirmar que no cuenta como cambio tardío en contra |
| Paciente externo que llega sin laboratorios vigentes | Suspensión por «valoración» o «paciente» | Diseño; pregunta 48 ya abierta |

---

## 8. Preguntas nuevas para el dueño

Ninguna está en el cuaderno ni en AUD-IND.

1. **Segunda cirugía en el mismo internamiento** (aseo que se repite, segundo tiempo, otra fractura). ¿Cómo se pide? a) Un botón «Solicitar otra cirugía» en la ficha, que cualquiera del equipo toca y cae en su cola; b) solo usted la agrega; c) vuelve a pasar por todo el protocolo. **Recomendación: a**, sin repetir protocolo, con aviso si los laboratorios ya vencieron.
2. **El internado se va de alta sin operarse y se opera después.** a) Su solicitud pasa a la lista de espera de consulta externa conservando su fecha original; b) se cancela y su médico la vuelve a pedir; c) usted decide en cada caso. **Recomendación: a** (si se vuelve a pedir, el reloj de 20 días empieza de cero y el dato sale mejor de lo que fue).
3. **Una cirugía de hoy pasa del turno de la mañana al de la tarde** porque la anterior se alargó. a) Es un cambio dentro del día y no cuenta como suspensión si se opera hoy; b) cuenta como suspendida y reprogramada. **Recomendación: a.**
4. **Alguien marcó por error** una suspensión, un cierre o una baja. ¿Quién puede deshacerlo? a) Quien lo marcó durante 10 minutos y después solo usted, y siempre queda anotado; b) solo usted; c) no se deshace, se corrige con una nota. **Recomendación: a.**
5. **¿Quién puede aparecer como cirujano?** a) Solo médicos de base y usted; b) también un residente de último grado; c) cualquiera. **Recomendación: a**; el residente queda en «quiénes entraron».
6. **Cierre sin horas.** Si no anotan la hora, ¿aceptamos que al menos quede el **día** en que se operó, precargado, sin costar un toque? **Recomendación: sí**; sin el día la cirugía no sale en el censo de mañana ni en el mes.
7. **Le quitan una sala o no hay anestesiólogo esa misma mañana.** ¿Quiere poder corregir después las salas que de verdad tuvo ese día? a) Sí, usted, hasta una semana después y con motivo; b) no, cuenta lo que estaba asignado. **Recomendación: a.**
8. **Se opera de urgencia a alguien que ya estaba en su cola o tenía fecha.** a) Es la misma cirugía, marcada «fuera de programa»; b) es una urgencia aparte y la otra se cancela. **Recomendación: a.**
9. **Hoja del día.** ¿Qué datos exactos copia el residente al formato del hospital? Díctenos la lista (por ejemplo: edad, sexo, agregado, lado, tiempo estimado, ayudantes). No lo podemos ver nosotros.
10. **Entró a sala y no se operó** (material incompleto, se descompensó). a) Es suspensión y ese tiempo de sala se cuenta aparte; b) es suspensión y el tiempo no se guarda. ¿Quiere anotar si ya estaba anestesiado? **Recomendación: a, sin la pregunta de anestesia.**
11. **Paciente que fallece en quirófano.** ¿Agregamos esa opción a las complicaciones del cierre, y que de ahí se abra el egreso? **Recomendación: sí.**
12. **Urgencia operada en un quirófano que no es suyo** (el de urgencias, el de otro servicio). ¿Agregamos «otra sala» al registrar? **Recomendación: sí**; no cuenta en el uso de sus salas.
13. **Médico suplente que cubre vacaciones y no es de su plantilla.** a) Se da de alta como médico temporal, con matrícula y fecha de fin; b) se anota solo el nombre en la cirugía. **Recomendación: a.**
14. **Se cae todo un turno** (se cierra la sala). ¿Quiere una sola acción «suspender todas las de este turno» con una causa? **Recomendación: sí.**
15. **Dos cosas que el borrador puso como descartadas y usted no descartó:** que el proveedor entre a palomear su lista, y las cuentas por cirujano. ¿Las da por descartadas, o quedan «para después»? También: ¿su matrícula debe salir en las hojas cuando usted opera?

---

## 9. Lista única de cambios a los tres documentos

Los de esta revisión y los de AUD-IND, por gravedad. «Dónde»: ESP, MOD, PLAN.

### Bloqueantes

| # | Cambio | Dónde | Origen |
|---|---|---|---|
| 1 | Suspender, desprogramar y cancelar devuelven la estancia a estado derivado; agregarlo como toque a Piso | MOD §6.4, §13 | B1 |
| 2 | `cirujano_id` obligatorio al cerrar; Piso deja de usar `cerrada_por` como cirujano (ingreso, censo, impreso) | MOD §3.2, §13; ESP §8 | B2 |
| 3 | Piso (lectura y pantalla) conoce `en_sala` en la tanda en que se usa | MOD §13; PLAN tandas 1–2 | B3 |
| 4 | `realizada_el` obligatoria; Piso e indicadores ordenan por ella | MOD §3.2, §14; ESP §8 | B4 |
| 5 | Función del jefe para solicitar y programar desde cualquier condición | MOD §11; ESP §4.1 | B5 |
| 6 | Programación de hoy o anterior: solo realizada o suspendida (con «y se cancela»); mover y desprogramar solo fecha futura; cambio dentro del día = edición | MOD §4, §6, §10, §11; ESP §5.4, §9 | AUD-IND 3 y 4; B6 |
| 7 | `salas_dia` se congela al cerrar el día y admite corrección del jefe con rastro | MOD §2.7, §11 | B7; AUD-IND 18 |
| 8 | Deshacer suspensión, anular cierre, restituir cancelada, anular cirugía | MOD §10, §11; ESP §8–§10 | B8 |
| 9 | Orden dentro del turno con restricción diferible o renumeración en dos pasos | MOD §4.1, §4.5 | B9 |
| 10 | Rangos desde 0260 | PLAN | B10 |
| 11 | Dos fórmulas de recorte 08:00–20:00, una por nivel | MOD §14 | AUD-IND 1 |
| 12 | Tercer nivel: +50 min solo con inicio y fin de cirugía; con horas de sala, +20 | MOD §14; ESP pregunta 29 | AUD-IND 2 |

### Importantes

| # | Cambio | Dónde | Origen |
|---|---|---|---|
| 13 | Entrega: «entrada anterior al relevo», no al corte; partir de la versión de `f1-cierre-piso-3` | MOD §5.4; PLAN tanda 2 | I1 |
| 14 | Decir quién crea el pendiente de Hb de control | MOD §5.7; ESP §8 | I2 |
| 15 | Re-apuntar las lecturas de Piso a la programación en la tanda 1; `cirugia_preparacion` solo tareas; prueba de invariantes | MOD §3.4, §13; PLAN tanda 1 | I3 |
| 16 | Egreso con cirugía en cada estado, y deshacer egreso; N6 deja de ser pregunta | MOD §6.5; ESP §9 | I4 |
| 17 | Retirar `fn_preparar_cirugia` junto con la pantalla; migración de datos de staging | MOD §3.4–3.5; PLAN | I5 |
| 18 | Toda escritura exige persona declarada | MOD §0 | I6 |
| 19 | Políticas tabla por tabla; ámbito `quirofano` acotado a hoy | MOD §12 | I7 |
| 20 | Urgencia: corregir paciente, «es la misma cirugía», motivo de la urgencia, «otra sala» | MOD §7; ESP §10 | I8; AUD-IND 15 |
| 21 | Candado de día al publicar; definir qué se compara; marcar cambios de la solicitud tras publicar | MOD §4.2–4.5 | I9 |
| 22 | Rejilla = patrón ∪ programaciones vivas; avisos al cambiar patrón, turno o dar de baja a un médico | MOD §2, §9, §11 | I10 |
| 23 | Decidir N1 antes de crear la tabla; quitar «solo cambia un índice»; citar la regla 14 | MOD §2.1; ESP N1; PLAN | I11 |
| 24 | Regla de quién puede ser cirujano y de dónde sale su matrícula | MOD §4.1; ESP §4.2 | I12 |
| 25 | El faltante de la suspensión se guarda y se aplica cuando exista el pendiente | MOD §6.4 | I13 |
| 26 | Festivos con `activo`; una sola foto del calendario hábil | MOD §2.5–2.7 | I14; AUD-IND 19 |
| 27 | Camino para la segunda cirugía del internamiento | MOD §11; ESP §4 | I15 |
| 28 | Aviso de sala ocupada al entrar; cierre directo solo de hoy o anterior | MOD §11 | I16 |
| 29 | Re-etiquetar lo «Decidido vía cuaderno»; quitar «no se presentó» de lo dicho en planeación | ESP §1, §2, §5, §6; MOD §6.1 | I17 |
| 30 | Partir «Descartado» en dos listas | ESP §17 | I18 |
| 31 | MOD y PLAN sin dar por elegida la opción a de la pregunta 45 | MOD §8, §11; PLAN tanda 4 | I19 |
| 32 | Cantidad en el material usado; tanda para el expediente del médico; impresos de cola, bandeja y lista de espera; suplente por actividad | ESP §8, §13, §15; MOD §3.2; PLAN | I20 |
| 33 | Motivo de suplencia y choques solo para el jefe; medir con un año de datos | MOD §9, §12, §15 | I21 |
| 34 | Tanda 1 con salida mínima o declarada «solo para probar»; tanda 5 después de la 2 B en lo que toca la entrega; un dueño por archivo compartido; citar las maquetas ya publicadas y las ramas vecinas; pruebas que faltan | PLAN | I22 |
| 35 | Denominador de cirugías por sala: salas equivalentes | MOD §14 | AUD-IND 5 |
| 36 | Definición exacta de «días hábiles entre» | MOD §2.6 | AUD-IND 6 |
| 37 | `tramo` copiado en `salas_dia` | MOD §2.7 | AUD-IND 7 |
| 38 | `cuenta_en_indicador` no editable | MOD §6.1 | AUD-IND 8 |
| 39 | Tipo de herida en cuatro clases y `con_implante` aparte | MOD §3.2; ESP §8 | AUD-IND 9 |
| 40 | Qué cancelaciones salen de la oportunidad | MOD §14 | AUD-IND 10 |
| 41 | Infección de sitio quirúrgico sin cirugía cuando viene de otra unidad | MOD §5.6 | AUD-IND 11 |
| 42 | La tabla de infecciones es solo de adquiridas en la atención | MOD §5.6; ESP §16 | AUD-IND 12 |
| 43 | `entrada_origen` y `salida_origen` | MOD §3.2 | AUD-IND 13 |
| 44 | «N sin registrar» y mes no cerrado | MOD §14 | AUD-IND 14 |

### Menores

| # | Cambio | Origen |
|---|---|---|
| 45 | M1–M6: deuda de zona anotada; escritura de `incapacidades` por función; una clave de idempotencia por operación; traslape al aprobar vacaciones; causas de «en curso»; una sola fuente de suplencia | M1–M6 |
| 46 | M7–M9: causa «no alcanzó el tiempo»; definir «sin margen»; rotular el indicador de cadera | M7–M9 |
| 47 | M10–M13: salida tardía por origen; dueño de `infecciones`; aviso de cuatro periodos; nocturno hacia festivo | M10–M13 |
| 48 | Rotular: más de 100 %, día sin quirófano, sala «efectiva» | AUD-IND 16–18 |
| 49 | Varias infecciones por cirugía; un solo sello de revisión | AUD-IND 20–21 |

---

## 10. «Trabajo que puede hacerse ya», corregido

Criterio: no depende de ninguna pregunta abierta **ni** de ninguno de los cambios de §9, y no quita nada que hoy funcione.

**Sí, ya (5):**

| Trabajo | Nota |
|---|---|
| Funciones de fecha por servicio (`hoy_del_servicio`, `fecha_del_servicio`) | Coordinar el nombre con `f1-cimientos-indicadores`, que puede traer algo parecido. Migraciones desde 0260 |
| Dominio puro con pruebas: festivos de fábrica con Semana Santa, hora calculada con tiempo muerto, avisos de carga del turno, ampliar `ocupacion.ts` | Sin base ni pantallas |
| Ausencias: los demás solo ven «ausente» (política, función `ausentes`, cobertura sin motivo, pantallas de plantilla y guardias) | Decidido el 1-dic; comprobado que no rompe cobertura ni entrega |
| Aceptar nocturno y jornada acumulada en la hoja por cirugía | Cambio menor |
| Maquetas que faltan: 3 (configuración), 6 (solicitud en el «Sí»), 9 (cierre), 10–12 | Las de Agenda, cola y programación, y día y hoja **ya están publicadas**: lo que falta es que el dueño las apruebe |

**A medias (4): se puede empezar la parte que se indica**

| Trabajo | Qué sí | Qué espera |
|---|---|---|
| Tabla de festivos y días sin quirófano con días hábiles | La tabla y la carga de fábrica | «Apagar» contra «recargar» (cambio 26); definición de «días hábiles entre» (cambio 36) |
| Turnos, tramos, patrón y excepciones | Turnos y tramos | Salas: N1 (cambio 23). Foto del día: cuándo se congela y cómo se corrige (cambio 7) y `tramo` (cambio 37) |
| Lectura de la Agenda base | Guardias, ausencias y festivos | La capa de salas espera lo anterior; choques solo al jefe (cambio 33) |
| Plantilla PDF de la hoja del día con datos de demostración | El armazón por sala y turno | Columnas: pregunta 9 y maqueta 7 |

**No todavía (5):**

| Trabajo del plan | Por qué no |
|---|---|
| Base de solicitud y programación (renglón 7) | Depende de los cambios 1, 3, 5, 6, 9, 15, 17 y 24, y de las preguntas 42, 17a y N7. Además retira una función en uso |
| Publicar (renglón 8) | Cambios 7 y 21; preguntas N5, 16b y 17a |
| Reglas de cirugías sin salida en la base (renglón 10) | Cambios 3 y 13; preguntas 29, 30 y 35 (sin urgencia «al entrar» no hay «en sala» que vigilar); la entrega está cambiando en otra rama |
| Núcleo del cierre (renglón 11) | Cambios 2, 4, 14, 39 y 43; preguntas 29, 32 y 34 |
| Catálogo de causas y regla de «mismo día» (renglón 12); siembra ampliada (renglón 13) | Cambios 6 y 38; preguntas 43 y 51. La siembra depende de todo el modelo: va al final de cada tanda |
