# f1-censo-decisiones: el censo con las decisiones del 29-nov-2026 (servidor, sin pantallas)

Rama `f1-censo-decisiones` (desde `foundation` 63f122f). Fuentes:

- `docs/decisiones/2026-11-29-embudos.md`, incluidas la entrevista y la viñeta de suplencia;
- `docs/maquetas/embudos-ingreso.REPORTE.md`;
- `docs/maquetas/embudos-salida.REPORTE.md`.

Las migraciones nuevas son 0044–0048. Solo hay datos ficticios.

## Qué cambió, punto por punto

| # | Decisión | Dónde |
|---|---|---|
| 1 | **¿Requiere protocolo prequirúrgico?** Es una bandera por estancia (`estancias.requiere_protocolo`). La sugerencia por vía es: urgencias sí; consulta externa no; de otro servicio se pregunta y, sin respuesta, vale sí; posquirúrgico nunca. Sin protocolo no se crea ningún pendiente de protocolo, y el paciente entra "En evolución" con motivo "Manejo médico" (posquirúrgico: "Vigilancia posquirúrgica"). Se puede cambiar después con `app.fn_requiere_protocolo`. El catálogo de motivos está en `app.motivos_en_evolucion()` y `MOTIVOS_EN_EVOLUCION`. | 0045, 0046, 0047 · `protocoloSugerido`, `requiereProtocolo` |
| 2 | **Posquirúrgico.** El tratante es el cirujano: el que cerró la cirugía (`p_cirugia_id`, que queda ligada a la estancia) o el indicado (`p_cirujano_id`, para una urgencia sin registro). El rol no avanza. El cambio manual se hace con `p_medico_tratante_id` o con la reasignación del jefe. **Suplencia:** `p_tratante_suplido` más el titular en `p_medico_tratante_id`; el tratante pasa a ser el titular y la estancia guarda `suplente_cirujano_id` y `suplente_de_id` (auditado). Se valida que sean distintos y que el titular sea médico de base activo; puede estar ausente. La lectura lo muestra como "Operó X en suplencia de Y". **Labs de control:** la Hb se sugiere con cirugía mayor (bandera editable `cat_procedimientos.hb_control`, o el CIE-10 en `banderas.censo.hb_control_cie10`) **o** con sangrado > 100 ml. Laboratorios especiales: pendiente `lab_especial` con texto (tiempos de coagulación, enzimas hepáticas u otro). | 0045, 0046, 0047 · `tratantePosquirurgico`, `textoSuplencia`, `sugerirHbPosquirurgica`, `LABS_ESPECIALES` |
| 3 | **Semáforo.** Hb < 10, TP > 15 s y plaquetas < 150,000 dan amarillo. El rojo queda solo para grave, glucosa > 200, TSH > 10 y "no apto". TSH entre 0.4 y 4.5 es normal; entre 4.5 y 10, o por debajo de 0.4, es amarillo. Los cortes `tsh_baja`, `tsh_alta` y `tsh_critica` se configuran en `banderas.censo`. La valoración condicionada cuenta como hecha, y su condición viaja en `avisosProgramacion`. La regla SQL y la TS son idénticas, con pruebas espejo (044 ↔ `semaforo.test.ts`, `reglas.test.ts`). | 0046 · `semaforo.ts`, `reglas.ts` |
| 4 | **Lado** (`estancias.lado`). Es obligatorio cuando `cat_diagnosticos.admite_lado`; el texto libre no lo exige. **Ir al resumen:** basta con los obligatorios, y lo no contestado (`p_sin_contestar`; el envoltorio lo deduce de los campos ausentes) queda como pendiente "preguntar crónicas / alergias / anticoagulante". El ingreso acepta además **manejo inicial** y **tratamiento que requiere**, para la entrega. | 0045, 0046 · `sinContestar()` |
| 5 | **"En evolución" exige motivo**: en el cambio manual y en la salida del operado. | 0047 · `motivoRequerido` |
| 6 | **Actualización diaria de un toque**: sigue igual / mejoró / empeoró / ya puede irse (pasa a listo para alta) / regresa a Ortopedia (solo si está a cargo de otro servicio; resuelve ese pendiente). La nota es opcional. Vale para quien está a cargo de otro servicio, donde es obligatoria, y para cualquier paciente en evolución. | 0045, 0047 · `registrarActualizacionDiaria(estancia, valor, {nota})` |
| 7 | **Egreso**, con `app.fn_egresar_censo`: <ul><li>Pendientes abiertos: un toque "resueltos" o "ya no aplican", o "uno por uno" (hecho, no aplica o se resuelve en consulta externa); queda en `pendientes.cierre_decision`. Nunca bloquea; sin respuesta, quedan abiertos.</li><li>Medio: por sus medios o ambulancia. La ambulancia se sugiere por diagnóstico (`banderas.censo.ambulancia_cie10`: cadera, fémur, huesos largos, pelvis, columna, hernia discal).</li><li>Con ambulancia "solicitada" o "no solicitada" no egresa: pasa directo a alta demorada "Sin ambulancia", y si no se ha pedido abre el pendiente "Solicitar ambulancia".</li><li>No aplica en defunción. Deshacer el egreso borra el medio.</li></ul> | 0045, 0047 · `egresar(cliente, id, {tipo, medio, ambulancia, pendientes, decisiones})`, `decidirPendiente` |
| 8 | **Cama única**: ya era obligatoria y sigue igual. **Quitar grave**: cualquier médico (base o residente); queda auditado a su nombre. | sin cambios · 044 |
| 9 | **Guardia de 07:00 a 07:00** (Mérida), con `app.guardia_desde()`.<br><br>**`app.hoy_en_el_piso()`**, una llamada con RLS:<ul><li>graves;</li><li>ingresos de la guardia (total, con pendientes, sin cama);</li><li>cirugías de hoy (programadas, realizadas, suspendidas, por operar);</li><li>pendientes por grupo, con conteo y pacientes: laboratorios, Hb posquirúrgica, rayos X, ECG, VPO, VPA, tercer nivel, curaciones, sangre, preguntas, ambulancia, otro servicio y "sin actualizar hoy";</li><li>salidas (por egresar, altas detenidas con días-cama perdidos, prealtas);</li><li>preparación para mañana;</li><li>ocupación.</li></ul>**`app.entrega_de_guardia()`**, en su orden fijo: ingresos, posoperados, amanecieron en alta, prealtas, egresos detenidos y traslados. Cada paciente lleva su fila completa (`app.censo_fila`). | 0048 · `leerHoyEnElPiso`, `leerEntregaDeGuardia` |
| 10 | **Preparación prequirúrgica** (`cirugia_preparacion`): la fecha de la cirugía la fija el jefe (`fn_preparar_cirugia`), y eso pasa la estancia a "Programado". Las tareas marcables y auditadas son ayuno, indicaciones, suspender anticoagulante (solo si lo toma) y antibiótico profiláctico (`fn_marcar_preparacion`; se pueden desmarcar). | 0045, 0047 · `prepararCirugia`, `marcarPreparacion` |

### Firmas nuevas o cambiadas (`app.*`, security definer salvo las lecturas)

- `fn_ingresar_paciente(...30 de antes..., p_lado, p_requiere_protocolo, p_cirugia_id, p_cirujano_id, p_tratante_suplido, p_manejo_inicial, p_tratamiento_requerido, p_sin_contestar text[]) → jsonb`. Ahora devuelve también `requiere_protocolo` y `estado`. Se borró la firma anterior.
- `fn_completar_ingreso(..., p_pedir_hb_posquirurgica boolean, p_labs_especiales text[])`
- `fn_requiere_protocolo(p_estancia, p_requiere) → estancias`
- `fn_cambiar_estado` y `fn_salida_operado`: misma firma, con motivo obligatorio en "en evolución"; la salida devuelve `cirugia_mayor`.
- `fn_crear_pendiente`: acepta `lab_especial` (con texto, uno por texto), `preguntar_*` y `solicitar_ambulancia`.
- `fn_decidir_pendiente(p_pendiente, p_decision, p_nota) → {pendiente, siguiente}`. `fn_resolver_pendiente` y `fn_cancelar_pendiente` quedan como atajos.
- `fn_actualizacion_diaria(p_estancia, p_valor, p_nota, p_clave) → jsonb`. Reemplaza la firma `(pendiente, texto, clave)`.
- `fn_egresar_censo(p_estancia, p_tipo, p_medio, p_ambulancia, p_pendientes, p_decisiones jsonb) → jsonb`
- `fn_preparar_cirugia(p_cirugia, p_fecha)` (solo el jefe) y `fn_marcar_preparacion(p_cirugia, p_tarea, p_hecho)`
- Lecturas invoker: `censo_fila(estancia)`, `censo_del_dia()` (rehecha sobre `censo_fila`), `hoy_en_el_piso()`, `entrega_de_guardia()`.
- Auxiliares puras: `cie10_en_lista`, `motivos_en_evolucion`, `protocolo_sugerido`, `cirugia_hb_control`, `grupo_pendiente`, `guardia_desde`.

En el catálogo, `cat_diagnosticos.admite_lado` es global y se fija en la migración; `cat_procedimientos.hb_control` la edita el jefe y la llena un disparador al dar de alta un procedimiento. Las tablas nuevas o cambiadas están con RLS forzado, auditadas y sin escritura directa desde la app. La lista blanca de `999` está al día.

### Semilla

Sigue idempotente. Ahora incluye:

- lado en todo diagnóstico que lo admite;
- la consulta externa que se va a operar, con protocolo;
- el posquirúrgico 20, que operó Dr. Prueba Cinco **en suplencia** de la Dra. Prueba Cuatro (titular);
- las preguntas saltadas del paciente 23;
- un laboratorio especial;
- la actualización diaria "sigue igual";
- la preparación para mañana de dos programados (uno con el ayuno indicado);
- el medio de los dos egresos.

`020_semilla` lo verifica y compara versiones en la segunda corrida.

### Pruebas

- `supabase/tests/044_censo_decisiones.sql` cubre cada punto y cada perfil: propio sí, otro servicio no, sin sesión no, anónimo no.
- Ajusté `013`, `016` y `040` a las reglas nuevas:
  - el lado en los ingresos con S72.0;
  - la consulta externa ahora sin protocolo por omisión;
  - la actualización diaria de un toque;
  - el posquirúrgico de 040 pasó a urgencias para seguir probando el protocolo.
- Vitest: pruebas espejo del semáforo y la TSH, protocolo sugerido, listas CIE-10, avisos a la programación, tratante del posquirúrgico, suplencia, sinContestar, egreso y lecturas nuevas.

## Verificación

Hice la verificación completa después de `git merge foundation` (con el lector de cartilla) y de correr `npm ci`:

- lint: 0 errores;
- tipos: pasa;
- pruebas: 376;
- build: pasa;
- verificar: los tres en verde;
- `BD_LOCAL=f1_censo npm run bd:todo`, dos veces seguidas: 25 de 25 baterías;
- `npm run bd:semilla`, dos veces: auditoría íntegra;
- `probar` sobre la base sembrada: 25 de 25.

En la primera de las dos corridas de `bd:todo`, `concurrencia_turnos.sh` (de jefatura) falló una vez. Tres corridas sueltas pasaron, igual que la segunda corrida completa y `probar`. `bd-local.sh` escribe su bitácora en `/tmp/bd-prueba.log`, compartido con otros escritores que corrían al mismo tiempo, así que el detalle salió mezclado y no se pudo leer la causa. Lo dejo anotado como posible intermitencia bajo carga.

Al reproducir antes de la fusión, `044` mostró conteos globales que fallaban con otra semilla en la base: los acoté a su servicio.

`src/tipos/bd.ts` se regeneró con el mismo procedimiento; sobre 0001–0043 reproduce exacto el de `foundation`.

**Semilla y hora del día, corregido.** `020_semilla` fallaba entre las 00:00 y las 00:10 de Mérida: los días del reingreso daban 11 y no 12. La causa estaba en `pg_temp.semilla_hora`, que acota cada hora a "ahora − 10 min" para no sembrar ingresos futuros; pasada la medianoche, esa resta caía en el día anterior. Ahora el tope nunca baja de la medianoche de hoy en Mérida, así que todas las fechas salen del mismo reloj y la misma zona. La nota está en la propia semilla.

## Supuestos (conservadores) y "Requiere decisión"

1. **TCE sin resolver y derrame pleural ahora son amarillo.** La entrevista deja el rojo "solo" para grave, glucosa > 200, TSH > 10 y no apto. Siguen impidiendo "listo para programar". ¿Deben ser rojos?
2. **Motivo del posquirúrgico sin protocolo**: "Vigilancia posquirúrgica" en lugar de "Manejo médico". Lo fija enseguida la salida del operado.
3. **Posquirúrgico frente a reingreso**: si un posquirúrgico es además reingreso, manda el cirujano (o el titular suplido), no el médico de la estancia anterior.
4. **El cirujano de una cirugía es `cirugias.cerrada_por`** hasta que exista `cirugia_equipo` (equipo B). Si el cirujano no es médico de base y no hay suplencia, el posquirúrgico queda sin tratante; el jefe lo asigna, o se usa `fn_asignar_tratante_rol`.
5. **Rx de control posquirúrgica automática**: la maqueta la proponía, pero no está decidida. No se crea sola; está disponible como pendiente rápido.
6. **Lista de cirugía mayor por CIE-10**: fémur y cadera (S72, M16), tibia (S82.1, S82.2, S82.3, S82.7), húmero proximal (S42.2), acetábulo y pelvis (S32.3, S32.4, S32.5, S32.7). Por procedimiento: región fémur, cadera, tibia o pelvis, o húmero con "proximal" en el nombre. ¿Entra la columna?
7. **Ambulancia sugerida**: S72, M16, S73; diáfisis y epífisis de húmero (S42.2–S42.4); diáfisis de antebrazo (S52.2–S52.4); tibia (S82.1–S82.3, S82.7); pelvis y columna (S32, S33, S12, S13, S22.0, S22.1, M41, M43, M48); hernia discal (M50, M51). Se edita en `banderas.censo`.
8. **Lateralidad del catálogo** (global): S4x–S9x, S32.4, G56.0, T79.6, T84, y M00, M16, M17, M19, M20, M65, M67, M71, M72, M75, M77, M84, M86 y M87. ¿Algún código sobra o falta?
9. **Medio de egreso obligatorio** salvo defunción. ¿También para el traslado a otra unidad?
10. **"Se resuelve en consulta externa"** cierra el pendiente como resuelto, con su decisión. ¿Debe llegarle a alguien?
11. **Fecha de la cirugía**: `cirugia_preparacion.fecha_cirugia`, la fija el jefe y pasa la estancia a "Programado". Es lo mínimo hasta que exista `cirugia_programaciones` (equipo B), que debería escribirla.
12. **"Cirugías de hoy"**:
    - programadas = con preparación para hoy;
    - realizadas = entrada a quirófano en la guardia;
    - suspendidas = estado "suspendida" y actualizadas en la guardia (no hay tabla de suspensiones);
    - por operar = programadas para hoy que siguen "programada".
13. **Amanecieron en alta** = "listo para alta", incluidas las prealtas cumplidas. No se distingue "con mejoría".
14. **Presión de la actualización diaria**: sigue como aviso ("sin actualizar hoy" en Hoy en el piso y en el siguiente paso); no hay notificación a hora fija.
15. **Laboratorio especial "otro"**: se escribe el texto. No hay catálogo.
16. **Enlaces de acceso uno por persona** (entrevista): no es del censo. Lo dejo para jefatura y acceso.
17. **Conflicto posible**: `fn_ingresar_paciente` se rehízo con firma nueva en 0046. Si otro escritor (0032–0039) también la redefine, gana el número mayor y hay que fusionar a mano.

## Sin probar contra Supabase real

- Las RPC desde Next: los envoltorios se probaron con un cliente falso.
- `ALTER TYPE … ADD VALUE` en su propia migración (0044). En Supabase cada archivo corre en su transacción, pero no lo probé allí.
- `tipos:bd:verificar` contra el stack: lo hará CI.
