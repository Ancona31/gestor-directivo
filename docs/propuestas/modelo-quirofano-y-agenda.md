# Modelo de datos y reglas: Quirófano y Agenda del servicio

**Versión 2 · pendiente de aprobación del dueño (Dr. Ancona) · 1-dic-2026.** Es propuesta, no construcción: no hay aquí migraciones ni código. Acompaña a `docs/especificacion/quirurgico.md` (versión 2), que manda si algo choca. Las preguntas abiertas se citan por su número del cuestionario único de esa especificación (§19): **P1 a P80**.

## Qué cambió respecto a la versión 1 y por qué

Dos revisiones encontraron que el modelo anterior no estaba listo (`docs/propuestas/revision-modelo-quirurgico.md` y `docs/indicadores/auditoria-modelo-quirurgico.md`). Esta versión aplica los 49 cambios que pidieron; la tabla de control vive en la especificación (§20). En llano:

- **Se acabó el «no se toca Piso».** El modelo viejo lo repetía y no era cierto. Ahora §13 lista cada función y lectura de Piso que cambia, por qué y en qué tanda: soltar el estado «Programado» al suspender, leer la programación en vez de la fecha suelta, enseñar «en quirófano», y sacar «quién operó» del cirujano y no de quien cerró.
- **Datos nuevos y obligatorios al cerrar:** el cirujano y el día en que se operó. Los dos salen precargados; ninguno cuesta un toque.
- **La regla del día vive en la base:** una fecha de hoy o pasada solo termina realizada o suspendida. Cambiar de sala o turno el mismo día es editar, no mover. Suspender admite «y ya no se va a operar».
- **Cada acción tiene su deshacer** (§10.4), con ventana y con lo que revierte.
- **La foto de las salas del día** se toma al terminar el día (no al publicar) y el jefe la puede corregir con rastro. Hay además una foto del calendario para que «día hábil» tenga una sola fuente.
- **Reordenar un turno** ya no depende de un índice que lo impedía.
- **Las salas** se guardan de una forma que sirve tanto si son del servicio como si son del hospital (P1 sigue abierta; no se decidió por el dueño).
- **Permisos escritos tabla por tabla**; la computadora de quirófano solo recibe la programación de hoy; toda captura exige persona declarada.
- **Indicadores:** dos fórmulas del uso de quirófano (segundo y tercer nivel), definición exacta de días hábiles, salas equivalentes, cuatro clases de herida, infecciones solo las adquiridas en la atención, y «N sin registrar».
- **Ya no se da por elegida** la forma en que solicita el médico de consulta externa (P54): el modelo describe las dos.

Lo que se conserva porque las revisiones lo dieron por bueno: una cirugía con varias fechas, cada fecha con su desenlace, los avisos que no impiden, la separación entre festivo y día sin quirófano, y que la oportunidad nunca reinicia al reprogramar.

Revisado contra `foundation` (migraciones 0001–0220), `docs/auditoria/MODELO-DE-DATOS.md` §5–§6, `docs/propuestas/multiunidad-auditoria-bd.md` §8 y `docs/auditoria/2026-12-01-cierre-piso.md`. **No se ejecutó nada.**

## 0. Convenciones (las del repositorio; valen para toda tabla de este documento)

| Elemento | Regla |
|---|---|
| Pertenencia | `unidad_id` y `servicio_id` `not null`, con `foreign key (servicio_id, unidad_id) references servicios (id, unidad_id)`. Toda llave a un padre incluye `servicio_id` (el padre expone `unique (id, servicio_id)`). |
| RLS | Activo y forzado. Toda política filtra por `app.servicio_id()` (o por `app.unidad_id()` en la única tabla de unidad, §2.1). Nunca `using (true)`. Detalle tabla por tabla en §12. |
| Escritura | Solo por funciones `app.fn_*` (`security definer`, `search_path` fijo). Sin `insert` ni `update` directo. Sin `delete`: lo que se quita lleva `anulado_en` o un desenlace. |
| **Quién escribe** | Primera línea de toda función que escribe: `v_servicio := app.exigir_captura()` **y además** `v_persona := app.personal_actual()`; si `v_persona` es nulo y no es jefe, se rechaza (42501). Hoy `exigir_captura` no exige persona declarada (0013:489; auditoría de cierre de Piso, hallazgo 3): en este bloque ninguna entrada, salida, cierre o suspensión puede quedar «a nombre de nadie». Se propone un envoltorio único `app.exigir_persona()` que devuelve servicio y persona. |
| Identificadores | Toda búsqueda por identificador lleva `and servicio_id = v_servicio`. **Ninguna función recibe servicio ni unidad del cliente.** |
| Únicos | Todo único del mundo real incluye `servicio_id` (o `unidad_id`). |
| **Idempotencia** | **Una clave por operación**, no una por cirugía: cada operación con reintentos guarda su clave en el renglón que crea (`cirugias.clave_solicitud`, `cirugias.clave_entrada`, `cirugias.clave_cierre`, `cirugia_programaciones.clave`, `suspensiones.clave`), cada una con `unique (servicio_id, clave)`. |
| Tiempo | `timestamptz` para instantes; `date` para días del servicio. **Ni un `'America/Merida'` nuevo**: `app.hoy_del_servicio(servicio)` y `app.fecha_del_servicio(servicio, instante)`. |
| Auditoría | `call auditoria.activar(...)` en cada tabla (guarda 8). |
| Autoría | `creado_en`, `creado_por → personal (id, servicio_id)`; `version` en lo editable. |
| Guardas | Cada función nueva en la lista blanca de la guarda 12; tablas bajo las guardas 17, 18 y 19. |
| Pruebas | Cada archivo nuevo de `supabase/tests/` siembra **dos unidades** y comprueba que la vecina no ve ni toca nada. |

Notación: `?` admite nulo · `→` llave foránea · **U** único · **I** índice · **X** exclusión.

Nombres ocupados: `turnos` y `turnos_jornadas` (fichas de atención de Jefatura). Por eso `turnos_quirurgicos`.

---

## 1. Mapa de tablas

| Tabla | Estado | Para qué | Tanda |
|---|---|---|---|
| `salas_quirurgicas` | nueva (de la unidad) | La sala física | 0 |
| `sala_servicio` | nueva | El uso que un servicio hace de una sala (nombre, orden, activa) | 0 |
| `turnos_quirurgicos` | nueva | Turnos y tramos programables | 0 |
| `sala_patron` | nueva | Qué sala y turno tiene el servicio cada día de la semana | 0 |
| `sala_excepciones` | nueva | Se agrega o se quita una sala-turno en una fecha | 0 |
| `dias_especiales` | nueva | Festivos y días sin quirófano | 0 |
| `salas_dia` | nueva | Foto de las salas-turno de cada día ya terminado | 0 |
| `dias_cerrados` | nueva | Foto del calendario de cada día ya terminado | 0 |
| `configuracion_servicio.quirofano` | se amplía | Tiempos, topes, plazos | 0 |
| `cirugias` | **se reutiliza y amplía** | Solicitud, vida y cierre de cada cirugía | 1–4 |
| `cirugia_programaciones` | nueva | Cada vez que se le dio fecha | 1 |
| `programacion_cambios` | nueva | Historial de dominio | 1 |
| `programacion_publicaciones` | nueva | Versiones publicadas de cada día | 1 |
| `cirugia_preparacion` | se reutiliza; **solo las cuatro tareas** | Preparar para mañana | 1 |
| `programar_eventos`, pendiente `programar_cirugia` | se reutilizan | Entrada de piso a la cola | 1 |
| `cat_causas_suspension`, `suspensiones` | nuevas | Causa de cada fecha caída | 3 (la base, con la 2) |
| `cirugia_equipo`, `cirugia_complicaciones`, `cirugia_abiertas` | nuevas | Quiénes entraron; complicaciones; respuestas de la entrega | 2 |
| `infecciones` | nueva. **Dueño: este bloque, escritor «Infecciones» de la tanda 2.** Piso solo la lee; Indicadores la consume y revisa su definición | Registro de infección adquirida en la atención | 2 |
| `salidas_operado` | se reutiliza | Alta, prealta, en evolución | 2 |
| `incapacidades` | se reutiliza; su escritura pasa a función | Tipo y fecha de inicio en la solicitud de externa | 4 |
| `eventos_servicio`, `evento_omisiones` | nuevas | Sesiones, juntas, cursos | 5 |
| `ausentismos` | se amplía | Lectura sin motivo; «sigue cubriendo su guardia» | 0 y 5 |
| `ausencia_suplentes` | nueva | Quién cubre, por actividad | 5 |
| `guardia_suplencias` | nueva | Un residente cubre una guardia ajena un día | 5 |
| `vacaciones_planeadas`, `vacaciones_bloqueos` | nuevas | Periodos propuestos y aprobados; fechas sin vacaciones | 5 |
| `cirujano_datos` | nueva, **solo si P18 = a** | Matrícula de quien opera y no tiene ficha de médico de base (el jefe titular) | 1 |
| `cirugia_material`, catálogo, proveedor | diseñadas en `MODELO-DE-DATOS.md` §5 | Material con claves | 6 |

---

## 2. Calendario y capacidad

### 2.1 Salas: `salas_quirurgicas` y `sala_servicio`

**P1 está abierta** (¿las salas son del servicio o del hospital?). La auditoría de varias unidades partió de que **son del hospital** y pidió unicidad por unidad (regla 14); la versión 1 recomendaba lo contrario y decía que cambiarlo era «solo un índice». No lo es: si la sala es del hospital, la llave `sala → (id, servicio_id)` de cinco tablas deja de servirle al segundo servicio. Para no decidir por el dueño ni rehacer después, la sala se guarda en dos piezas:

- **`salas_quirurgicas`** — la sala física, **de la unidad**. `nombre text` (1–40) · `compartida bool default false` · `activa bool` · `servicio_id` (el servicio que la dio de alta; cumple la regla de pertenencia) · `version`. **U**(`unidad_id`, `lower(nombre)`) · **U**(`id`, `unidad_id`). Política de lectura: `unidad_id = app.unidad_id() and (compartida or servicio_id = app.servicio_id())`.
- **`sala_servicio`** — el uso que **un servicio** hace de una sala. `sala_id → salas_quirurgicas (id, unidad_id)` · `orden smallint` · `etiqueta text?` (cómo la llama el servicio, si difiere) · `activa bool` · `version`. **U**(`servicio_id`, `sala_id`) · **U**(`id`, `servicio_id`).

Todas las tablas del bloque apuntan a **`sala_servicio (id, servicio_id)`** (en este documento, «`sala_id`» quiere decir eso salvo que se diga otra cosa).

| Si P1 se contesta | Qué pasa | Qué cambia en la base |
|---|---|---|
| «Del servicio» | Cada jefe captura sus salas; `fn_sala_guardar` crea las dos filas a la vez con `compartida = false`. Nadie más las ve | Nada |
| «Del hospital» | El segundo servicio no crea una sala nueva: liga la existente (`compartida = true`) con su propio `sala_servicio`. Un choque entre servicios en la misma sala física se puede calcular por `salas_quirurgicas.id` con una función que devuelve solo conteos, nunca pacientes | Nada |

Se desactiva, no se borra.

### 2.2 `turnos_quirurgicos`

Un renglón por **bloque programable**. De fábrica, seis por servicio:

| `turno` | `tramo` | Horario de fábrica | Activo de fábrica |
|---|---|---|---|
| matutino | matutino | 08:00–14:00 | sí |
| vespertino | vespertino | 14:00–20:00 | sí |
| nocturno | nocturno | 20:00–07:00 (+1) *(P2)* | no |
| jornada_acumulada | matutino | 07:00–14:00 *(P2)* | no |
| jornada_acumulada | vespertino | 14:00–20:00 *(P2)* | no |
| jornada_acumulada | nocturno | 20:00–23:00 *(P2)* | no |

Columnas: `turno public.turno_laboral` (ya existe) · `tramo text check in ('matutino','vespertino','nocturno')` · `hora_inicio time` · `hora_fin time` · `cruza_medianoche bool` generada · `activo bool` · `orden` · `version`. **U**(`servicio_id`, `turno`, `tramo`) · **U**(`id`, `servicio_id`).

Un turno que cruza la medianoche **pertenece al día en que empieza**. Los horarios que hoy viven en `configuracion_servicio.quirofano.turnos` se migran aquí.

### 2.3 `sala_patron`

`sala_id` · `turno_id` · `dia_semana smallint` (1 = lunes … 7 = domingo) · `vigente_desde date` · `vigente_hasta date?` · `anulado_en?`. **X** (GiST): sin dos renglones vigentes traslapados para la misma (`sala_id`, `turno_id`, `dia_semana`). **I**(`servicio_id`, `dia_semana`).

Única fuente de «qué días se programa». Un tramo de jornada acumulada solo admite sábado y domingo. *Pendiente menor anotado (M13):* un nocturno que empieza en día hábil y termina en festivo no avisa; irrelevante mientras el nocturno esté apagado de fábrica.

### 2.4 `sala_excepciones`

`fecha date` · `sala_id` · `turno_id` · `tipo text check in ('se_agrega','se_quita')` · `motivo text?` · `anulado_en?`. **U** parcial (`servicio_id`, `fecha`, `sala_id`, `turno_id`) donde `anulado_en is null`. Vale para **hoy y fechas futuras** (hoy incluido: es el caso «me quitaron la sala esta mañana»). Para un día ya cerrado se usa la corrección de §2.7.

### 2.5 `dias_especiales`

`fecha date` · `tipo text check in ('festivo','sin_quirofano')` · `nombre text` · `origen text check in ('fabrica','jefe')` · `regla_clave text?` · **`activo bool default true`** · `se_programa bool default false` (el jefe «abre el día») · `version`. **U**(`servicio_id`, `fecha`, `tipo`) (total, no parcial).

- **Apagar** un festivo es `activo = false`; ya no se anula. `fn_cargar_festivos(anio)` inserta solo las `regla_clave` que **no existen** para ese año y **nunca toca** una existente: recargar no revive lo que el jefe apagó (el defecto de la versión 1, donde apagar era anular y el único parcial ignoraba lo anulado).
- **Festivo activo:** el día no es hábil y no se ofrece para programar salvo `se_programa`. **Sin quirófano:** sigue siendo hábil, capacidad cero.
- Los de fábrica los calcula `app.festivos_de_fabrica(anio)` (lista del contrato colectivo, Domingo de Pascua por el cálculo gregoriano). La jornada electoral no se carga sola. Argus no consulta ningún calendario institucional.
- Cerrar un festivo con cirugías ya programadas dentro **avisa** y queda como choque vivo en la Agenda (§9.6).

### 2.6 Funciones de calendario (todas reciben el servicio)

| Función | Devuelve |
|---|---|
| `app.hoy_del_servicio(servicio)`, `app.fecha_del_servicio(servicio, instante)` | Fecha en la zona del servicio. *Coordinar el nombre con `f1-cimientos-indicadores`, que trae funciones parecidas (0240).* |
| `app.es_dia_habil(servicio, fecha)` | Para un día **ya cerrado**, lo que diga `dias_cerrados` (§2.7); para hoy y el futuro, lunes a viernes y sin festivo activo |
| `app.dias_habiles_entre(servicio, desde, hasta)` | **Definición exacta (CAISN 11):** el día de la solicitud es el día 0; se cuentan los días hábiles **posteriores** a `desde` hasta `hasta`, **inclusive**. Operado el mismo día = 0. Si `desde` no es hábil, se cuenta desde el siguiente hábil (ese es el día 0); si `hasta` no es hábil, hasta el último hábil anterior. Nunca negativo. «20 o menos» cumple |
| `app.sumar_dias_habiles(servicio, fecha, n)` | Fecha límite de oportunidad; inversa de la anterior (prueba de ida y vuelta) |
| `app.salas_del_dia(servicio, fecha)` | Salas-turno con su instante de inicio y fin: de `salas_dia` (sin anuladas) si el día ya cerró; si no, patrón + excepciones − festivos activos |
| `app.rejilla(servicio, desde, hasta)` | **`salas_del_dia` ∪ los huecos que tienen programaciones vivas** aunque el patrón ya no los dé, marcados `fuera_de_patron`. Así una cirugía programada en una sala que después se quitó sigue teniendo celda |
| `app.horario_del_turno(servicio, fecha, sala, turno)` | Las cirugías del hueco con su hora calculada (§4.4) y los avisos de carga |
| `app.huecos(servicio, desde, hasta)` | Por sala-turno: cuántas cirugías, minutos ocupados y libres, nivel de aviso; y por día, si está «sin margen» (§2.8) |

### 2.7 Las dos fotos del día: `salas_dia` y `dias_cerrados`

**`dias_cerrados`** — un renglón por servicio y fecha ya terminada, **haya o no salas**: `fecha` · `es_habil bool` · `es_festivo bool` · `es_fin_de_semana bool` · `sin_quirofano bool` · `cerrado_en` · `corregido_en?`, `corregido_por?`, `corregido_motivo?`. **U**(`servicio_id`, `fecha`). Es la **única fuente** de «fue día hábil» para todo lo pasado: uso de salas y oportunidad leen de aquí, así un festivo corregido después no deja dos calendarios distintos. (Los resultados de un mes ya cerrado los guarda el bloque de Indicadores; aquí solo la foto.)

**`salas_dia`** — `fecha` · `sala_id` · `turno_id` · **`tramo text`** (copiado del turno: el denominador cuenta solo matutino y vespertino, a 6 horas, aunque el tramo de jornada acumulada dure 7) · `inicio timestamptz` · `fin timestamptz` · `origen text check in ('patron','excepcion','correccion')` · `congelado_en` · `anulado_en?`, `anulado_por?`, `anulado_motivo?` · `corrige_a_id?`. **U** parcial (`servicio_id`, `fecha`, `sala_id`, `turno_id`) donde `anulado_en is null`. Ya no lleva `es_habil` (se lee de `dias_cerrados`).

- **Cuándo se escriben:** `app.cerrar_dia_quirurgico(servicio, fecha)`, idempotente, en la tarea diaria, **cuando el día terminó** en la zona del servicio (con nocturno activo, cuando terminó el nocturno que empezó ese día). **Publicar ya no congela nada.**
- **Inmutables salvo corrección:** el disparador impide editar o borrar; lo único permitido es **anular** un renglón (llenar `anulado_*`) y **agregar** otro con `origen = 'correccion'`. Lo hace `app.fn_corregir_salas_dia(fecha, sala, turno, accion, motivo)`, solo el jefe, dentro de `salas_dia_corregir_dias` (7 de fábrica; P5). Igual `app.fn_corregir_dia_cerrado(fecha, es_habil, motivo)` para un festivo mal puesto.
- Los indicadores leen solo lo no anulado. Si el mes ya está cerrado en Indicadores, la corrección pide reabrirlo allá (no se hace aquí).

### 2.8 Ampliación de `configuracion_servicio.quirofano`

Llaves nuevas, leídas por **una sola función** (`app.config_quirofano(servicio)`), validadas al leer (lección del hallazgo 10 del cierre de Piso) y escritas solo por `fn_configurar_quirofano`:
`tiempo_muerto_min` 45 (30–60; P7) · `cirugias_por_turno_sin_aviso` 2 · `duracion_por_complejidad` {menor 60, mayor 150, alta 360} · `tope_cirugia_horas` 6 (P44) · `colegia` false · `antelacion_programar_dias` 5 · `bandeja_marca_dias` 7 (P53) · `sin_cierre_alerta_horas` 24 · `labs_por_vencer_dias` 3 (P49) · `material_recordar_dias` 3 (P71) · `publicar_aviso_hora` '13:00' · `captura_atras_horas` 72 (P20) · `deshacer_min` 10 (P21) · `salas_dia_corregir_dias` 7 (P5) · `oportunidad_dias_habiles` 20 · `oportunidad_amarillo_dias` 15 · `margen_urgencias` (definición de «sin margen»: de fábrica, «ninguna sala-turno diurna con menos cirugías que `cirugias_por_turno_sin_aviso`»; P6) · `cola_edad_menor` 12, `cola_edad_mayor` 65 (P23) · `cirujano_residente_desde_grado` nulo (P16) · `segunda_cirugia_quien` 'equipo' (P19) · `hb_control_automatica` (P33).

`configuracion_servicio` es una fila **por servicio**.

---

## 3. `cirugias`: qué se reutiliza, qué se agrega, qué se migra y qué se retira

### 3.1 Se reutiliza tal cual

Identidad y solicitud: `paciente_id`, `estancia_id?`, `origen`, `solicitada_en`, `solicitante_id`, `diagnostico_*`, `procedimiento_planeado_*`, `requiere_material`, `valoracion_preop`, `prioridad_solicitada`, `prioridad_manual`, `notas`. Estado: `estado`, `programacion_actual_id`. Cierre: `cerrada_en`, **`cerrada_por` (quién llenó el cierre, y nada más)**, `fue_la_planeada`, `procedimiento_realizado_*`, `sangrado_ml`, `entrada_quirofano`, `salida_quirofano` (**entrada y salida de SALA**), `modalidad`, `consumo_por_enfermeria`, `mayor_medico`.

### 3.2 Se agrega

| Columna | Tipo | Para qué | Tanda |
|---|---|---|---|
| `lado` | `text check in ('derecho','izquierdo','bilateral','no_aplica')?` | Lado | 1 |
| `concertada` | `bool not null default false` | Piso entra `false` sin preguntar | 1 |
| `material_texto`, `material_estado` | `text?`; `text check in ('sin_pedir','pedido','confirmado','no_hay')?` | Material hasta que haya catálogo | 1 |
| `equipo_especial`, `notas_quirofano`, `duracion_estimada_min` | `text[]`, `text?`, `int?` | Al programar *(P15)* | 1 |
| `solicitud_origen` | `text check in ('si_del_equipo','jefe','otra_cirugia','externa','urgencia')` | Por dónde nació | 1 |
| `motivo_otra` , `reintervencion_de_id` | `text check in ('aseo','segundo_tiempo','otra_lesion','reintervencion')?`, `→ cirugias?` | Segunda cirugía del internamiento *(P19)* | 1 |
| `clave_solicitud`, `clave_entrada`, `clave_cierre` | `text?`, cada una **U**(`servicio_id`, clave) | Una clave por operación | 1–2 |
| `invalidada_en`, `invalidada_por`, `invalidada_motivo` | sello + texto | Registro inválido (creada por error). Toda lectura filtra `invalidada_en is null` | 1 |
| `cancelada_en`, `cancelada_por`, `cancelada_motivo`, `cancelada_nota`, `cancelada_desde_estado` | sello + `text check in ('alta_voluntaria','manejo_conservador','operado_en_otro_lado','defuncion','ya_no_desea','ya_no_la_requiere','no_localizable','traslado','alta_sin_operar','operado_de_urgencia','registro_invalido','otro')` + estado previo | Cancelación, baja y restitución *(P48, P61, P80)* | 3 |
| `espera_fuera_desde` | `timestamptz?` | Internado que se fue de alta a esperar: sigue en la lista con su `solicitada_en` *(P50)* | 3 |
| `sala_id` | `→ sala_servicio?` | Sala en la que **de verdad** entró. Se copia de la programación al marcar entrada o al cerrar; se puede corregir | 2 |
| `sala_externa`, `sala_externa_texto` | `bool`, `text?` | «Otra sala» (no es del servicio): fuera del uso de salas *(P40)* | 2 |
| **`cirujano_id`** | `→ personal?`; `check (estado <> 'realizada' or cirujano_id is not null or cirujano_externo_nombre is not null)` | **Quién operó.** Obligatorio al cerrar; precargado con el de la programación | 2 |
| `cirujano_matricula` | `text?` | Copia de la matrícula al cerrar | 2 |
| `cirujano_externo_nombre`, `cirujano_externo_matricula` | `text?` | **Solo si P17 = b** (suplente que no se da de alta) | 2 |
| `en_suplencia_de_id` | `→ personal?` | Titular al que suplió. **Es la única fuente de la suplencia**: `estancias.suplente_cirujano_id` (ya existe) se llena desde aquí al ligar el ingreso posquirúrgico | 2 |
| **`realizada_el`** | `date?`; `check (estado <> 'realizada' or realizada_el is not null)` | **El día en que se operó.** Lo pone la función: la fecha (zona del servicio) de `entrada_quirofano` si existe; si no, la de la programación; en urgencias, hoy. Nunca futura | 2 |
| `entrada_origen`, `salida_origen` | `text check in ('boton','escrita_despues','precargada')?` | Cómo se obtuvo cada hora | 2 |
| `guardia_entrada_id`, `dia_guardia_entrada` | `→ guardias?`, `date?` | Guardia en la que entró; se sella y no cambia | 2 |
| `entrada_capturada_en`, `salida_capturada_en`, `salida_capturada_por` | sellos | Cuándo se registró cada una | 2 |
| `salida_tardia` | `bool` generada: `salida_origen = 'escrita_despues'` | Ya no depende de un umbral de una hora | 2 |
| `inicio_cirugia`, `fin_cirugia` | `timestamptz?` | Opcionales *(P24)* | 2 |
| `sin_complicaciones` | `bool?` | Respuesta obligatoria | 2 |
| `tipo_herida` | `text check in ('limpia','limpia_contaminada','contaminada','sucia')?` *(P31)* | Denominador de infección. El botón «limpia con implante» llena esta columna y la siguiente | 2 |
| `con_implante` | `bool?` | Seguimiento de 30 o 90 días | 2 |
| `anestesia` | `text check in ('regional','general','local','sedacion')?` *(P30)* | Un toque | 2 |
| `material_usado`, `material_usado_texto`, `material_usado_cantidad` | `text check in ('lo_planeado','cambio','no_se_uso')?`, `text?`, `text?` | Confirmación sencilla **con cantidad** *(P34)* | 2 |
| `urgencia_motivo` | `text?`; obligatorio si `origen = 'urgencia'` | Lo muestra la entrega | 2 |
| `fuera_de_programa_en` | `timestamptz?` | Cirugía de la cola o con fecha que se operó de urgencia *(P39)* | 2 |
| `cierre_origen` | `text check in ('app','qr')?` | Por dónde se cerró | 2 / 7 |
| `ruta_prevista`, `fecha_deseada`, `labs_fecha`, `telefono_contacto` | externa *(P55–P57)* | — | 4 (`fecha_deseada` desde la 1, por la migración de §3.4) |
| `isq_revisada_en`, `isq_revisada_por` | sellos | «Sin infección» al cierre del seguimiento. Un solo sello basta para el indicador | 7 |

Si P31 se contesta «b» (el catálogo del borrador), cambia solo el `check` de `tipo_herida`; `con_implante` se queda aparte en cualquier caso.

Además: `unique (id, servicio_id)` y la llave `programacion_actual_id → cirugia_programaciones`. Se relaja «una cirugía abierta por estancia»: puede haber varias (segunda cirugía).

Índices: (`servicio_id`, `estado`, `solicitada_en`); (`servicio_id`, `entrada_quirofano`); (`servicio_id`, `realizada_el`); (`servicio_id`, `cirujano_id`, `realizada_el`); parcial (`servicio_id`) donde `estado = 'en_sala'`; parcial (`servicio_id`, `paciente_id`) donde `estado in ('en_cola','programada','suspendida')` (para «¿es la misma cirugía?»).

### 3.3 Estados

Al tipo `estado_cirugia` (`en_cola`, `programada`, `realizada`, `suspendida`, `cancelada`) se le agrega **`en_sala`**, **en la tanda 2**, y en este orden dentro de ella: (1) migración que agrega el valor; (2) migración que enseña `en_sala` a las lecturas de Piso (§13); (3) las funciones que lo escriben. Nunca queda un estado que alguna pantalla no entiende.

- `suspendida` = «su última fecha se cayó y está en la bandeja».
- «Tentativa», «publicada», «propuesta» y «con condición» son datos de cada programación.
- No hay estado «anulada»: el registro inválido es `invalidada_en` (como `estancias.invalidada_en`) y además `estado = 'cancelada'` con motivo `registro_invalido`, para que las lecturas viejas de Piso (que filtran `estado <> 'cancelada'`) lo dejen fuera sin tocarlas.
- Restricciones: `programacion_actual_id` no nulo solo en `programada` o `en_sala`; `cerrada_en` solo en `realizada`; `entrada_quirofano` no nula en `en_sala`; las dos de §3.2.

### 3.4 Se migra

| Qué | De | A | Cuándo |
|---|---|---|---|
| Horarios de turno | `configuracion_servicio.quirofano.turnos` | `turnos_quirurgicos` | Tanda 0 |
| **Lecturas de Piso de la fecha de cirugía** | `cirugia_preparacion.fecha_cirugia` | La programación vigente (`cirugia_programaciones`), **desde la tanda 1** (son `create or replace` de `hoy_en_el_piso` y de la fila del censo) | Tanda 1 |
| `cirugia_preparacion` | Fecha obligatoria + cuatro tareas, ligada a la estancia | **Solo las cuatro tareas**, ligada a la **programación** (`programacion_id`); `fecha_cirugia` y `estancia_id` pasan a admitir nulo y dejan de leerse. Al cerrarse una programación su renglón queda como historia; la programación nueva estrena renglón (así «se reinicia al mover», sin borrar). El paciente externo tiene renglón aunque no tenga estancia | Tanda 1 |
| **Cirugías `programada` que ya existen en staging** (con solo fecha: las sembradas y las que el dueño haya creado probando) | `estado = 'programada'` sin sala ni turno | **Migración de datos** (no la siembra): regresan a `en_cola` conservando su fecha como `fecha_deseada`, y su estancia suelta «Programado» con la misma función de §6.4. No tienen sala ni turno y `sala_id` es obligatoria en la programación; inventárselos sería falsear | Tanda 1 |
| `cirujano_id` de las ya realizadas | `cerrada_por` | `cirujano_id` (una vez; datos de demostración) | Tanda 2 |
| Conteo de suspensiones | `cirugias.veces_suspendida` | `count(*)` de `suspensiones` no anuladas | Tanda 3 |

**Prueba de invariantes** (obligatoria desde la tanda 1): después de cada operación del bloque coinciden (1) `cirugias.estado`, (2) `programacion_actual_id`, (3) el `desenlace` de esa programación, (4) el renglón de preparación de esa programación y (5) `estancias.estado`. Una función `app.comprobar_invariantes_quirofano(servicio)` devuelve las filas que no cuadran; las pruebas exigen cero.

### 3.5 Se retira

| Qué | Por qué | Cómo y cuándo |
|---|---|---|
| Permisos `insert` y `update` directos sobre `cirugias` (0013) y sus políticas | Hoy cualquier sesión escribe horas o sangrado sin reglas | `revoke` en la tanda 1. *No encontré escrituras directas en `src/`; que el escritor lo confirme* |
| `app.fn_preparar_cirugia` | Parche mientras no existía la programación | **En la misma integración que la pantalla de programar**, no antes: hoy es la única forma que tiene el jefe de poner fecha (`src/lib/datos/censo/operaciones.ts:761`). La migración que la retira va al final del rango de la tanda 1 y se integra junto con el escritor de pantalla |
| `veces_suspendida`, `prioridad_calculada`, `sangrado` (tres niveles), `paciente_estable` | Se cuentan o se sustituyeron | Dejan de leerse; se borran en la limpieza final |
| `cirugia_preparacion.fecha_cirugia` y `estancia_id` | Ya no se leen desde la tanda 1 | Se borran en la limpieza final |
| Escritura directa de `incapacidades` (0013:803-806) | Contra la convención de §0 | `app.fn_incapacidad_guardar` y `revoke` en la tanda 4 |

---

## 4. Programación y publicación

### 4.1 `cirugia_programaciones` — cada vez que se le dio fecha

`cirugia_id` · `fecha date` (el día en que **empieza** el turno) · `sala_id` · `turno_id` · `orden smallint` (≥ 1) · `hora_manual time?` · `duracion_min int` · `cirujano_id → personal (id, servicio_id)` · **`cirujano_matricula text?`** (copiada al programar y al cambiar de cirujano; nula = «sin matrícula capturada», y se avisa) · `fase text check in ('propuesta','tentativa','publicada')` · `con_condicion bool` + `condicion_motivos text[]` · `avisos_mostrados jsonb` · `estado_estancia_previo public.estado_estancia?` (para devolver al paciente a donde estaba) · `programada_en`, `programada_por` · `publicada_en?`, `publicacion_id?` · `desenlace text check in ('pendiente','realizada','suspendida','movida','desprogramada','cancelada','anulada')` · `desenlace_en?`, `desenlace_por?` · `cambio_tardio bool` · `viene_de_id?` · `fuera_de_programa bool default false` · `clave text?` · `version`.

- **U** parcial (`servicio_id`, `cirugia_id`) donde `desenlace = 'pendiente'`: una fecha viva por cirugía.
- **X diferible** en lugar del índice único de la versión 1: `exclude using btree (servicio_id with =, fecha with =, sala_id with =, turno_id with =, orden with =) where (desenlace = 'pendiente') deferrable initially deferred`. Un índice único parcial no puede diferirse y hacía fallar el intercambio 1 ↔ 2 en el primer renglón; la exclusión con condición sí se difiere al final de la transacción. **Plan B**, si la prueba de concurrencia mostrara un problema: renumerar en dos pasos con valores temporales negativos (cambiando `orden ≥ 1` por `orden <> 0`). *No lo ejecuté: es la primera prueba de la tanda 1.*
- **Regla del día, en la base** (disparador de restricción): los desenlaces `movida`, `desprogramada` y `cancelada` solo se aceptan si `fecha` es **posterior** al día del servicio en que ocurre el desenlace. Con `fecha` de hoy o anterior, solo `realizada`, `suspendida` o `anulada` (esta última, por un deshacer o un registro inválido; no entra a ningún indicador).
- **I**(`servicio_id`, `fecha`) · **I**(`servicio_id`, `cirujano_id`, `fecha`).

**Quién puede ser cirujano:** `app.puede_ser_cirujano(personal)`, un solo lugar. De fábrica: personal activo del servicio de tipo médico de base o jefe (la misma regla que `fn_ingresar_paciente` ya aplica, 0074). Con `cirujano_residente_desde_grado` (P16) admite residentes de ese grado en adelante. La matrícula sale de `medicos_base`, de `residentes`, o de `cirujano_datos` para el jefe titular (P18), que no tiene ficha propia (0171).

Colegiación: con `colegia = true` nace `propuesta`; `fn_confirmar_propuestas(fecha)` las pasa a `tentativa`.

### 4.2 `programacion_cambios` — historial de dominio (solo inserción)

`cirugia_id` · `programacion_id` · `tipo text check in ('programada','movida','desprogramada','reordenada','cirujano','sala_turno','duracion','hora','material','equipo','procedimiento','lado','diagnostico','notas','deshecho')` · `antes jsonb` · `despues jsonb` · `posterior_a_publicacion bool` · `publicacion_version int?` · `sentido text check in ('adelantada','pospuesta')?` (en `movida`) · `motivo text?` · `creado_en`, `creado_por`. Inmutable.

- `sala_turno` es el cambio **dentro del mismo día**: misma programación, mismo renglón. No es reprogramación.
- `procedimiento`, `lado`, `diagnostico`, `material`, `notas`: los escribe **también `fn_solicitud_completar`** cuando la cirugía tiene una programación publicada; antes ese cambio no dejaba marca.

### 4.3 `programacion_publicaciones` — versiones de cada día (inmutable)

`fecha date` · `version int` · `publicada_en`, `publicada_por` · `nucleo jsonb` · `contenido jsonb` · `cambios jsonb` · `hash bytea` · `pdf_archivo_id?`. **U**(`servicio_id`, `fecha`, `version`).

- **`nucleo`** = lo quirúrgico por sala, turno y orden: hora calculada, cirugía, paciente, procedimiento, lado, diagnóstico, cirujano con nombre completo **y matrícula**, duración, material y su estado, equipo especial y notas; más las salas-turno de ese día tal como estaban. **`hash` se calcula solo sobre `nucleo`**: es lo que decide «si nada cambió, no hay versión nueva».
- **`contenido`** = `nucleo` más lo que viene de Piso al momento de publicar (cama, alergias, anticoagulante). Cambia solo y **no** cuenta como cambio de la programación; la hoja lo imprime como esté al imprimir y lo dice.
- No es un formato de intercambio y no se expone como exportación.

### 4.4 Hora calculada

Sin cambio: la primera a la hora de inicio del turno; cada siguiente, al terminar la anterior más `tiempo_muerto_min`; `hora_manual` corta la cadena. Avisos (nunca impiden): desde la 3.ª (leve si todas son menores; fuerte si alguna no o si ya son 4); una de alta complejidad con cualquier otra; la última termina después del turno o entra en el tiempo muerto previo al cambio. Para días ya cerrados, el inicio del turno sale de `salas_dia.inicio`, no del catálogo editable. Regla en SQL y espejo en TypeScript (`ocupacion.ts`, que hoy solo conoce dos turnos), con las mismas pruebas.

### 4.5 Concurrencia

- **Candado de día:** `fn_publicar_dia` toma un candado **exclusivo** sobre (`servicio`, `fecha`); toda función que crea, mueve, edita o cierra una programación de esa fecha toma primero el mismo candado en modo **compartido** (`pg_advisory_xact_lock_shared`). Así nada entra a medio armar la foto.
- **Candado de hueco:** exclusivo sobre (`servicio`, `fecha`, `sala`, `turno`) para programar, reordenar y editar; `fn_mover` toma los dos huecos en orden fijo para no trabarse.
- Reordenar renumera dentro de la transacción y la exclusión diferida comprueba al final.
- Programar la misma cirugía dos veces lo impide el único parcial por cirugía. Las operaciones aceptan `p_version`.

---

## 5. El día, el cierre y lo que cuelga de la cirugía

### 5.1 `cirugia_equipo`

`cirugia_id` · `personal_id` · `rol text check in ('cirujano','ayudante','residente')` · `anulado_en?`. **U** parcial (`servicio_id`, `cirugia_id`, `personal_id`) donde `anulado_en is null`. *(P28, P29.)* El cirujano además va en `cirugias.cirujano_id`, que es lo que leen Piso y la estadística.

### 5.2 `cirugia_complicaciones`

`cirugia_id` · `tipo text check in ('cardiopulmonar','sangrado_mayor','lesion_neurovascular','falla_material','anestesica','defuncion_en_quirofano','otra')` · `detalle text?` (obligatorio en `otra`) · `anulado_en?`. **U** parcial (`servicio_id`, `cirugia_id`, `tipo`). `defuncion_en_quirofano` solo si P42 = a; al guardarse, el cierre ofrece abrir el egreso por defunción. `sin_complicaciones = true` exige cero renglones vivos; `false`, al menos uno.

### 5.3 `cirugia_abiertas` — respuestas de la entrega de guardia (solo inserción)

`cirugia_id` · `relevo date` (el de `entregas_guardia`) · `respuesta text check in ('en_curso','ya_termino','sigue_en_quirofano')` · `causa text check in ('entro_tarde','urgencia','complicacion')?` (**obligatoria en `en_curso`; las tres decididas el 30-nov, sin «otro»**) · `motivo text?` (obligatorio en `sigue_en_quirofano`) · `creado_en`, `creado_por`. **U**(`servicio_id`, `cirugia_id`, `relevo`).

### 5.4 Reglas de cirugías sin salida (decisión del 30-nov)

- Estado visible, calculado al leer: con entrada y sin salida, dentro del tope → «En quirófano»; pasado → «Sin cierre registrado».
- Pasado el tope nace el pendiente **«Registrar término de cirugía»** (valor nuevo de `tipo_pendiente`, de regla, uno por cirugía). Sin estancia (ambulatorio o urgencia sin ingreso) se muestra por `app.cirugias_sin_cierre()` en el tablero de Quirófano y en el del jefe.
- **La entrega pregunta por lo que entró antes del relevo, no antes del corte.** `app.fn_entregar_guardia` no cierra el relevo si alguna cirugía con `entrada_quirofano` **anterior al instante del relevo (07:00 del día que se entrega)** y sin salida no tiene su renglón en `cirugia_abiertas`. La versión 1 decía «anterior al corte» (09:00, configurable hasta el fin del relevo): una electiva de las 08:00 habría obligado a responder a la guardia saliente. **Base de la que se parte:** la versión de `fn_entregar_guardia` y `estado_entrega` de `f1-cierre-piso-3` (0222, «No se entregó»), no la de 0219–0220.
- La entrega muestra de cada una: hora de entrada, cirugía planeada y, si es urgencia, su **motivo**.
- **Nunca** hay cierre automático ni hora inventada.
- La guardia de entrada se sella en `fn_entro_a_sala` y no se recalcula. Para la guardia se usa `app.dia_de_guardia_del_servicio(servicio, instante)`, que por ahora delega en la función existente con la hora de Mérida escrita: **cumple la letra de la regla, pero la deuda sigue** (cierre de Piso, hallazgo 11) y se paga cuando se arregle la zona de las guardias.
- **Sala ocupada:** si al marcar entrada hay otra cirugía `en_sala` en la misma `sala_id` sin salida, la función devuelve el aviso `sala_ocupada` con esa cirugía; la pantalla pregunta «¿ya salió la anterior?». No impide.

### 5.5 Material planeado y usado (antes del catálogo)

Plan: `material_texto` + `material_estado`. Uso: `material_usado` + `material_usado_texto` + `material_usado_cantidad` (texto corto: «placa 1, tornillos 6»). Foto de la hoja de consumo: `archivos` de tipo `hoja_consumo` (ya existe desde 0018). Con el catálogo (tanda 6) entra `cirugia_material` (`MODELO-DE-DATOS.md` §5) con cantidad numérica por renglón, con `unidad_id`/`servicio_id` y renglones **fuera de catálogo**; el texto de antes se convierte en renglón fuera de catálogo sin recaptura.

### 5.6 `infecciones`

**Es un registro de infecciones adquiridas durante la atención** (el botón dice «infección nosocomial»). Una infección que el paciente ya traía no va aquí.

`paciente_id` · `estancia_id?` · `cirugia_id?` · `tipo text check in ('sitio_quirurgico','urinaria','neumonia','cateter','otra')` · `profundidad text check in ('superficial','profunda')?` · `detectada_el date` · `adquirida_en_otra_unidad bool` · `nota?` · `registrada_por`, `registrada_en` · `anulada_en?`, `anulada_motivo?`. **I**(`servicio_id`, `detectada_el`) · **I**(`cirugia_id`).

- `check`: `sitio_quirurgico` exige `cirugia_id` **salvo** `adquirida_en_otra_unidad` (el operado en otro hospital que llega con la herida infectada se registra, marcado, y no cuenta en el indicador).
- Al registrar, **aviso sin impedir** si `detectada_el` es de menos de 48 horas tras el ingreso.
- Se puede registrar sobre la cirugía de un paciente **ya egresado**.
- **Varias infecciones de la misma cirugía** (superficial y luego profunda) son varios renglones: la cirugía cuenta **una vez** en sitio quirúrgico; cada episodio cuenta en infecciones por 1,000 días.
- Fin de seguimiento, calculado: `realizada_el` + 30 días, o + 90 si `con_implante`.

### 5.7 Lo que el cierre dispara en Piso

- **Rx de control:** `estado = 'realizada'` dispara el de 0139 (también al ligar la urgencia en el ingreso). Sin cambio.
- **Hb de control:** hoy solo existe como sugerencia que devuelve `fn_salida_operado` (`sugerir_hb`, 0047:171-178) y el pendiente se crea si la pantalla lo pide: si la salida del paciente se elige después, o nunca, la Hb se pierde. Ahora la produce **el cierre**: `fn_cerrar_cirugia` calcula la misma regla (`app.cirugia_hb_control` o sangrado mayor del umbral, y que no haya ya una Hb posterior) y, con `hb_control_automatica`, crea el pendiente de regla **una sola vez** (`regla_clave = 'hbc_' + id`); sin ella, devuelve la sugerencia. `fn_salida_operado` deja de sugerir cuando el pendiente ya existe. Cuál de las dos, P33.
- **Salida del operado:** si se elige en el cierre (P32), el cierre llama a `fn_salida_operado`. Si no, Piso como hoy.
- **Quién operó:** §13.

---

## 6. Suspensión, reprogramación y cancelación

### 6.1 `cat_causas_suspension`

`grupo text check in ('material','paciente','valoracion','recursos','fuerza_mayor')` · `clave text` · `texto text` · `orden` · `activa bool` · `de_fabrica bool` · `cuenta_en_indicador bool` · `deja_faltante text?` (uno de los de `programar_eventos`) · `version`. **U**(`servicio_id`, `clave`) · **U**(`id`, `servicio_id`).

- **`cuenta_en_indicador` no es editable**: verdadero en todas, falso solo en la de fábrica `defuncion`. El manual solo excluye la defunción; para ver «las que no fueron culpa del servicio» está el desglose por grupo. `fn_causa_suspension_guardar` no recibe esa columna; las causas de fábrica no cambian de grupo ni de clave.
- **Siembra por servicio, con su origen:**
  - *Dichas en planeación (origen §8):* material: no llegó, el proveedor falló, llegó incompleto; paciente: no llegó en ayuno, se descompensó, no suspendió la anticoagulación, le subió la presión, se arrepintió; valoración: faltó la prequirúrgica, interna lo rechazó a última hora; recursos: no hubo quirófano, no hubo anestesiólogo, no hubo cama de recuperación, faltaron insumos; fuerza mayor: una urgencia la desplazó.
  - *Exigida por el indicador:* `defuncion` (paciente; no cuenta).
  - *Agregadas, por confirmar (P52):* «no alcanzó el tiempo (se alargó la anterior)» (recursos; deja `tiempo_quirurgico`), «egresó antes de operarse» (paciente). **«No se presentó» no fue dicha en planeación** (la versión 1 la listaba como si lo fuera): es la pregunta P60 y se siembra con la tanda 4 si se aprueba.

### 6.2 `suspensiones`

`cirugia_id` · `programacion_id` · `causa_id` · `grupo` (copiado) · `detalle text?` · `faltantes text[]` · `faltante_aplicado_en?` · `desplazada_por_id → cirugias?` · `paciente_preparado bool` · **`y_se_cancelo bool`** + `cancelada_motivo?` · `entro_a_sala bool` (se cayó ya dentro; con sus horas quedan en la cirugía, P41) · `registrada_en`, `registrada_por` · `corregida_en?`, `corregida_por?` · `resuelta_en?`, `resolucion text check in ('reprogramada','cancelada')?` · **`anulada_en?`, `anulada_por?`, `anulada_motivo?`** (deshecha) · `lote_id?` (suspensión de todo un turno, P51) · `clave?` · `version`.
**U** parcial (`servicio_id`, `programacion_id`) donde `anulada_en is null`. **I**(`servicio_id`, `registrada_en`) · **I** parcial donde `resuelta_en is null and anulada_en is null` (bandeja).

### 6.3 Regla de «mismo día»

`fn_suspender` solo acepta una programación con `fecha` **de hoy o anterior** en la zona del servicio (el nocturno de ayer que se cae a las 02:00 sigue siendo «su día»). Para una fecha futura rechaza y la pantalla ofrece mover o desprogramar. Y al revés (§4.1): mover, desprogramar y cancelar rechazan una fecha de hoy o anterior y la pantalla ofrece suspender. Las dos mitades viven en la base.

### 6.4 Efectos de suspender (y de todo lo que le quita la fecha a una cirugía)

Pieza común, **`app.soltar_programado(estancia, programacion)`**, que usan `fn_suspender`, `fn_desprogramar`, `fn_cancelar_cirugia`, el egreso y la migración de staging:

1. Si la estancia está en `programado` y **no le queda** otra cirugía `programada` o `en_sala`: si `estado_estancia_previo` era «recién ingresado» o «listo», la estancia vuelve a estado **derivado** (como hace `fn_cambiar_estado`: `estado_manual = false` y `app.recalcular_estado`); si era otro (segunda cirugía de un operado «en evolución»), se restituye ese.
2. Después llama a la sincronización de «Programar cirugía» (0152): con el estado ya suelto, `programar_hecho` deja de dar por hecho el pendiente y **renace** encadenado al anterior con su antigüedad original.

*Por qué hace falta:* `app.estado_derivado` devuelve el estado tal cual si no es «recién ingresado» o «listo» (0041:171-179) y `app.programar_hecho` da por hecho el pendiente si `e.estado = 'programado'` (0152:98-106). Sin el paso 1, la suspendida seguiría «Programado» en el censo y nada renacería. **Es un toque a Piso** (§13).

Además, al **suspender**:

3. Programación: `desenlace = 'suspendida'`. Cirugía: `estado = 'suspendida'`, `programacion_actual_id = null`. Con «ya no se va a operar»: `y_se_cancelo = true`, la cirugía pasa a `cancelada` con su motivo y la suspensión nace resuelta (`resolucion = 'cancelada'`); **hay renglón de suspensión con causa**, que es lo que la versión 1 perdía.
4. **El faltante se guarda siempre en `suspensiones.faltantes`** (de `deja_faltante` de la causa) y la bandeja lo lee de ahí. Reflejarlo en Piso como «condicionado» es oportunista: si el pendiente «Programar» existe en ese momento, se condiciona ahí mismo; si no existe (no renace mientras el protocolo no cumpla, por ejemplo con laboratorios vencidos), queda `faltante_aplicado_en` nulo y lo aplica un disparador **nuevo** al nacer un pendiente `programar_cirugia` de esa estancia. **Suspender nunca falla por esto** (en la versión 1 la llamada a `fn_condicionar_programar` tronaba).
5. El renglón de preparación de esa programación queda como historia. Si `paciente_preparado`, nace «Reiniciar dieta y medicamentos suspendidos» *(P47; valor nuevo de `tipo_pendiente`)*.
6. Reprogramar: `fn_programar` sobre la misma cirugía; programación nueva con `viene_de_id`; la suspensión queda `resuelta` como `reprogramada`. No se vuelve a llenar nada.

`fn_suspender_turno(fecha, sala, turno, causa)` (P51): llama a `fn_suspender` por cada programación pendiente del hueco, con un `lote_id` común.

### 6.5 Egreso con cirugía pendiente (necesidad, no pregunta)

Hoy el egreso no toca las cirugías (solo la anulación del ingreso suelta la estancia, 0074:438), y «cirugías de hoy» une estancias con `left join`: la programada de un egresado seguiría ahí. Se agrega a `fn_egresar_censo` una llamada a **`app.cirugias_al_egresar(estancia, tipo_egreso)`** (toque a Piso), que por cada cirugía viva de la estancia hace:

| Estado de la cirugía | Fecha | Qué hace |
|---|---|---|
| `programada` | futura | Programación `cancelada` (defunción, alta voluntaria, traslado) o `desprogramada` (alta para operarse después); aviso al jefe |
| `programada` | hoy o anterior | **Suspensión** con causa de fábrica («egresó antes de operarse», o `defuncion`) y `y_se_cancelo` salvo P50 |
| `en_cola`, `suspendida` | — | No puede quedar como internado: según P50, pasa a lista de espera (`espera_fuera_desde = now()`, conserva `solicitada_en` y su `estancia_id` como historia, así no choca con `check (origen <> 'piso' or estancia_id is not null)`, 0013:317) **o** se cancela con motivo `alta_sin_operar`. Por defunción, siempre `cancelada` |
| `en_sala` | — | El egreso se rechaza con un mensaje que lleva a cerrar la cirugía primero (la defunción en quirófano, P42, abre el egreso desde el cierre) |

Todo lo hecho por el egreso queda marcado con el identificador del egreso; **deshacer el egreso** (función existente) llama a `app.cirugias_al_deshacer_egreso(estancia)`, que lo revierte renglón por renglón (reabre la programación si su fecha sigue vigente; si ya pasó, la deja «sin registrar»). Cuando el que esperaba fuera reingresa, el ingreso liga la cirugía a la estancia nueva (`fn_ingresar_paciente` hoy lo rechaza con «ya pertenece a otro internamiento»: se admite cuando `espera_fuera_desde` no es nulo).

---

## 7. Urgencias

No llevan programación previa. `origen = 'urgencia'`, `concertada = false`, `urgencia_motivo` obligatorio.

- `fn_urgencia_entro(paciente | datos mínimos, procedimiento, cirujano, sala | otra_sala, motivo, entrada?, es_la_misma?, reintervencion_de?, desplazo?, clave)`: crea la cirugía ya `en_sala`.
- **Paciente:** si no está en el censo, se busca por NSS y agregado en la unidad; **si no hay NSS, se crea sin él** (`pacientes.nss` admite nulo, 0013) con nombre y diagnóstico, marcado para completarse *(P37)*. **`fn_cirugia_corregir_paciente(cirugia, paciente)`**, solo el jefe y con rastro, para el NSS mal tecleado: el disparador `identidad_fija` (0013:440-450) lo impide hoy; la función lo permite con una bandera local de la transacción que el disparador reconoce, solo si la cirugía no está ligada a una estancia de otro paciente. Es un toque al disparador de 0013 (§13).
- **«¿Es la misma cirugía?»** Si el paciente tiene una cirugía `en_cola`, `programada` o `suspendida`, la lectura previa la devuelve. Con `es_la_misma` *(P39 = a)*: no se crea otra; la existente conserva su origen y su `solicitada_en` (sigue contando en oportunidad), recibe `fuera_de_programa_en`, y si tenía fecha futura esa programación se cierra `movida` y nace una de hoy con `fuera_de_programa = true`. Sin `es_la_misma` *(P39 = b)*: urgencia aparte y la otra se cancela con motivo `operado_de_urgencia`. El modelo sirve a las dos.
- **Sala:** una `sala_servicio` del servicio, o `sala_externa = true` con texto *(P40)*.
- `fn_urgencia_registrar(...)`: la crea y la cierra en un paso *(P36)*.
- `desplazo uuid[]`: programaciones de hoy que tumbó; por cada una, `fn_suspender` con la causa de fuerza mayor y `desplazada_por_id` *(P38)*.
- `reintervencion_de`: liga con la primera cirugía.
- **Ingreso posquirúrgico:** `fn_ingresar_paciente` exige la cirugía cuando la vía es posquirúrgica (o crea una de urgencia ya realizada con el cirujano indicado), y toma como tratante a `cirujano_id`. Toque a Piso (§13).

---

## 8. Consulta externa y lista de espera

- La solicitud es una `cirugias` con `origen = 'externa'`, `estancia_id` nulo y `solicitante_id` = el médico que la pide. El paciente se busca o se crea en `pacientes`.
- Campos de planeación y dónde viven: afiliación y nombre → `pacientes`; **edad → se deriva de la fecha de nacimiento, que la solicitud sí recibe** (la versión 1 no la recibía); diagnóstico → `diagnostico_*`; valoración preoperatoria → `valoracion_preop`; prioritario o puede esperar → `prioridad_solicitada`; tipo de incapacidad y fecha de inicio → `incapacidades` (por `fn_incapacidad_guardar`; «prolongada» se calcula con días naturales); material → `material_texto`.
- **Quién la crea: P54 está abierta y este modelo no la da por contestada.** Hay un núcleo común, `app.solicitud_externa_crear(servicio, solicitante, datos)` (interna, sin permiso de ejecución para nadie), y dos puertas posibles:
  - **(a) Acceso personal:** `app.fn_solicitar_externa(datos, clave)`; servicio y solicitante salen de la sesión.
  - **(b) Enlace público con lista de nombres, como se dijo en planeación:** ámbito de acceso nuevo; función servida desde `src/lib/servidor/privilegiado/` que **primero comprueba el enlace y deduce de él el servicio** (nunca lo recibe del cliente), con límite de intentos; el médico elegido de la lista se valida contra el personal activo de ese servicio; la lista que se enseña trae solo nombres. Es más superficie y más pruebas de aislamiento.
  - El resto de la tanda (cola, orden, semáforo, ingreso del externo, ambulatorio) es igual con cualquiera de las dos.
- Orden sugerido (`app.cola_quirurgica()`, al leer): suspendidas por reprogramar → piso (cadera con reloj, luego estancia, luego menores de `cola_edad_menor` y mayores de `cola_edad_mayor`, P23) → externa (riesgo de trabajo, enfermedad general, sin incapacidad) y los que esperan fuera tras un alta (`espera_fuera_desde`); `prioridad_manual` del jefe manda. Que piso vaya arriba de externa es agregado sin confirmar (P62).
- Días de espera: naturales y hábiles desde `solicitada_en`. Semáforo: amarillo desde `oportunidad_amarillo_dias`, rojo desde `oportunidad_dias_habiles`.
- El día de la cirugía: «Ingresó» abre `fn_ingresar_paciente` por la vía de consulta externa con la cirugía ligada; el ingreso encuentra la programación y por eso el paciente ya sale en «cirugías de hoy» y en «Preparar para mañana» (antes, sin estancia, no existía ahí). El ambulatorio nunca tiene estancia *(P58, P59, P63)*.
- Baja de la lista: `fn_cancelar_cirugia` con motivo *(P61)*; se restituye con `fn_restituir_cancelada`.

---

## 9. Agenda del servicio

### 9.1 Eventos capturados y eventos derivados

| Lo que se ve | Capturado en | Derivado de |
|---|---|---|
| Cirugía programada | `cirugia_programaciones` | — |
| Hora de cada cirugía, hueco libre, turno sobrecargado, día sin margen | — | `horario_del_turno`, `huecos` |
| Festivo, día sin quirófano | `dias_especiales` (activos) | — |
| Salas del día | `sala_patron`, `sala_excepciones` | `rejilla` (patrón ∪ programaciones vivas) |
| Día hábil | — | `es_dia_habil` (foto para lo pasado) |
| Ausencia | `ausentismos` | — |
| «Cirujano ausente», «no es su día», «cirujano dado de baja» | — | programación × `ausentismos` × `asignaciones_semanales` × `personal.activo` |
| Guardia del día y quién la integra; bajo el mínimo | tablas de guardias | `guardia_del_dia`, cobertura − ausencias + suplencias |
| Suplencia de guardia | `guardia_suplencias` | — |
| Vacaciones planeadas | `vacaciones_planeadas` | — |
| Sesión, junta, curso | `eventos_servicio` | repetición expandida al leer |
| Preparar para mañana, sin cierre, Rx y Hb pendientes | — | cirugías y pendientes |
| Fecha límite de oportunidad; fin de seguimiento de infección; fin de rotación | — | calculados |

Nada derivado se guarda, salvo las dos fotos de §2.7.

### 9.2 Ausencias: cambios a lo construido

- **Motivo oculto a los demás** (decidido el 1-dic). La política `ausentismos_leer` (0016) pasa a «el jefe, o la propia persona»; para los demás, `app.ausentes(desde, hasta)` devuelve solo persona y fechas; `cobertura_personas` omite el motivo cuando quien pregunta no es jefe. *La revisión comprobó que cobertura y entrega son `security definer` (0174:49,73; 0219:288) y no se rompen.*
- `sigue_cubriendo_guardia bool` *(P68)*; tipo `curso` *(P64)*.
- **`ausencia_suplentes`**: `ausentismo_id` · `actividad text check in ('consulta','quirofano','todo')` · `suplente_id → personal?` · `suplente_externo_texto?` · `desde?`, `hasta?` · `anulado_en?`. **U** parcial (`servicio_id`, `ausentismo_id`, `actividad`). Sustituye al `suplente_id` único de la versión 1: lo dicho en planeación es «quién te cubre consultas y cuándo». Si P64 = b, se usa solo `actividad = 'todo'`.
- La exclusión de dos ausencias traslapadas se conserva. `fn_vacaciones_aprobar` comprueba el traslape **antes** y devuelve un mensaje claro («ya tiene una ausencia del … al …») en vez de fallar por la exclusión (0016:268-269).
- Aviso (no impide) al capturar el **quinto periodo vacacional del año** de un médico de base.

### 9.3 `eventos_servicio` y `evento_omisiones`

Sin cambio: `tipo text check in ('sesion','junta','cocoit','curso','rotacion','otro')` · `titulo` · `inicia_en`, `termina_en` · `todo_el_dia` · `repite text check in ('no','semanal')` · `repite_hasta?` · `visible_para text check in ('todos','jefe')` · `personal_id?` · `anulado_en?` · `version`. `evento_omisiones` (`evento_id`, `fecha`), **U**(`servicio_id`, `evento_id`, `fecha`).

### 9.4 `guardia_suplencias`

`dia date` · `guardia_id` · `suplente_id → residentes` · `suple_a_id → residentes?` · `motivo text` · `autorizada_por` · `anulado_en?`. **U** parcial (`servicio_id`, `dia`, `suplente_id`). `cobertura_personas` (0174) la consulta antes de la rotación; el suplente cuenta para cubrir y para cerrar la entrega. **El `motivo` suele decir por qué falta el otro**: la tabla la leen solo el jefe y los dos implicados (§12); los demás ven la suplencia sin motivo por la función de cobertura.

### 9.5 `vacaciones_planeadas` y `vacaciones_bloqueos`

Sin cambio respecto a la versión 1 (propuesto → aprobado → cancelado; parámetros en `configuracion_servicio.banderas.guardias`; el mínimo por guardia **solo avisa**).

### 9.6 Lectura por capas y por papel

- **`app.agenda_rango(desde, hasta, capas text[])`** (máximo 93 días): un renglón por día con lo mínimo para pintar. **La lista de choques con nombres va solo al jefe**; a los demás, los choques que les tocan (sus cirugías, su guardia) y sin el porqué de una ausencia ajena.
- **`app.agenda_dia(fecha)`**: el detalle.
- **Choques vivos** (se calculan al leer y siguen ahí hasta resolverse): médico ausente con cirugías; guardia bajo el mínimo; festivo activo o día sin sala con cirugías (también si el festivo se cerró después); día sin margen; material sin confirmar; laboratorios por vencer; **cirugía en sala-turno no asignada** (`fuera_de_patron`); **cirujano dado de baja**; **dos cirugías `en_sala` en la misma sala**; **programado para hoy fuera de la unidad, sin cama o a cargo de otro servicio**; programación pasada sin registrar.

| Papel | Cirugías | Guardias | Ausencias de otros | Las suyas | Eventos | Vacaciones planeadas | Escribe |
|---|---|---|---|---|---|---|---|
| Jefe (o suplente vigente) | todo | todo, con motivo de suplencias | tipo, nota, suplentes | — | todos | todas | todo |
| Médico de base | todo *(lo tentativo, P10)* | todo, sin motivos | solo «ausente» | completas | `visible_para = 'todos'` | no | solicitar, cerrar, orden del día *(P8)* |
| Residente | igual | igual | solo «ausente» | completas | igual | las suyas | preparación, entrada y salida, cierre, suspender *(P25, P27, P45)* |
| Computadora de quirófano | las de hoy, por función | no | no | — | no | no | consumo de enfermería (bloque Administrativo) |

El papel se decide **dentro de la función**, no con un parámetro.

---

## 10. Estados y transiciones

### 10.1 La cirugía

```mermaid
stateDiagram-v2
    [*] --> en_cola: fn_solicitar (el Sí) / fn_solicitar_jefe / fn_solicitar_otra / solicitud de externa
    [*] --> en_sala: fn_urgencia_entro
    [*] --> realizada: fn_urgencia_registrar
    en_cola --> programada: fn_programar (jefe)
    programada --> programada: fn_mover (solo fecha futura) / fn_programacion_editar / fn_reordenar
    programada --> en_cola: fn_desprogramar (solo fecha futura)
    programada --> en_sala: fn_entro_a_sala
    en_sala --> programada: fn_deshacer_entrada
    en_sala --> realizada: fn_cerrar_cirugia
    programada --> realizada: fn_cerrar_cirugia (cierre directo, fecha de hoy o anterior)
    programada --> suspendida: fn_suspender (fecha de hoy o anterior)
    en_sala --> suspendida: fn_suspender (entró y no se operó)
    programada --> cancelada: fn_suspender con «ya no se va a operar» (hoy o anterior) / fn_cancelar_cirugia (futura)
    suspendida --> programada: fn_programar (reprogramar)
    suspendida --> programada: fn_deshacer_suspension
    en_cola --> cancelada: fn_cancelar_cirugia
    suspendida --> cancelada: fn_cancelar_cirugia
    cancelada --> en_cola: fn_restituir_cancelada
    cancelada --> suspendida: fn_restituir_cancelada
    realizada --> en_sala: fn_anular_cierre
    realizada --> programada: fn_anular_cierre (cierre directo)
```

Cualquier estado → registro inválido por `fn_anular_cirugia` (`invalidada_en`).

### 10.2 Cada programación

```mermaid
stateDiagram-v2
    [*] --> propuesta: fn_programar (servicio que colegia)
    [*] --> tentativa: fn_programar
    propuesta --> tentativa: fn_confirmar_propuestas
    tentativa --> publicada: fn_publicar_dia
    publicada --> publicada: cambio posterior (marcado; versión nueva al publicar)
    tentativa --> [*]: desenlace
    publicada --> [*]: desenlace
```

| Desenlace | Cuándo se permite | Indicador de suspensión |
|---|---|---|
| `realizada` | cualquier fecha hasta hoy | denominador |
| `suspendida` (lleva su `suspensiones`) | fecha de hoy o anterior | denominador y, si la causa cuenta, numerador |
| `movida` (la nueva apunta con `viene_de_id`) | **solo fecha futura** | fuera; se reporta como reprogramación (adelantada o pospuesta), y «cambio tardío» si ya estaba publicada |
| `desprogramada` | **solo fecha futura** | igual |
| `cancelada` | **solo fecha futura** | fuera |
| `anulada` | deshacer dentro de la ventana, o registro inválido | fuera de todo |
| `pendiente` con fecha ya pasada | no debería existir | se muestra «N sin registrar»; el mes no cierra |

### 10.3 Otros

Suspensión: abierta → resuelta (`reprogramada` o `cancelada`) | anulada. Vacaciones planeadas: propuesto → aprobado → cancelado. Material (texto): cambios libres, cada uno en `programacion_cambios`.

### 10.4 Deshacer: una función por acción

Ventana corta = `deshacer_min` (10 de fábrica; P21) para quien hizo la acción; después, solo el jefe. Toda función de deshacer deja rastro y revierte lo disparado.

| Función | Deshace | Qué revierte |
|---|---|---|
| `fn_deshacer_programar(programacion)` | Dar fecha | Programación `anulada`; cirugía `en_cola`; `soltar_programado` |
| `fn_deshacer_movimiento(programacion_nueva)` | Mover | La nueva `anulada`; la anterior vuelve a `pendiente`; sin conteo de reprogramación |
| `fn_deshacer_entrada(cirugia)`, `fn_deshacer_salida(cirugia)` | Entrada o salida de sala | Limpia la hora y sus sellos; el estado vuelve atrás |
| `fn_anular_cierre(cirugia, motivo)` | Cierre como realizada | Estado a `en_sala` (si había entrada) o `programada`; programación a `pendiente`; complicaciones y equipo `anulado_en`; pendientes de Rx y Hb de control **anulados** (valor `anulado` de la decisión del pendiente, 0140) si no se han resuelto; salida del operado revertida (renglón nuevo en `salidas_operado` que restituye el estado previo de la estancia). **Rechaza** si ya hay un ingreso posquirúrgico ligado: primero se anula ese ingreso (camino existente de Piso) |
| `fn_corregir_cierre(cirugia, …)` | (no deshace) un dato | Rastro en auditoría; quien cerró 24 h, después el jefe |
| `fn_deshacer_suspension(suspension, motivo)` | Suspensión | `anulada_en`; programación a `pendiente`; cirugía a `programada` (o `en_sala`); estancia de vuelta a «Programado»; el «Programar» renacido se cierra solo; condición aplicada deshecha (`fn_deshacer_condicion`, interna); pendiente de reiniciar dieta anulado; si llevaba `y_se_cancelo`, restituye la cirugía. No se permite si ya se reprogramó |
| `fn_restituir_cancelada(cirugia, motivo)` | Cancelación o baja | Vuelve a `cancelada_desde_estado` (`en_cola` o `suspendida`) **con su `solicitada_en`** |
| `fn_anular_cirugia(cirugia, motivo)` | Registro por error (urgencia inventada, solicitud al paciente equivocado) | `invalidada_en`; fuera de toda lectura e indicador |
| `fn_cirugia_corregir_paciente` | Paciente equivocado | §7 |
| `fn_corregir_salas_dia`, `fn_corregir_dia_cerrado` | Foto del día | §2.7 |

---

## 11. Funciones principales

`Jefe` = titular o suplente vigente (`app.es_jefe()`). `Equipo` = jefe, médicos de base y residentes **con persona declarada** (§0). Todas son `security definer`, toman el servicio de la sesión en su primera línea y **ninguna recibe servicio ni unidad**.

### Configuración (tanda 0)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_sala_guardar(id?, nombre, orden, activa)` | Jefe | Nombre único en la unidad; al desactivar, **devuelve** las programaciones futuras afectadas |
| `fn_turno_configurar(turno_id, inicio, fin, activo)` | Jefe | Horas válidas; tramos de jornada acumulada sin traslape; **devuelve** las programaciones futuras de ese turno (cambia su hora calculada) |
| `fn_patron_marcar(sala, turno, dia_semana, prendido, desde)` | Jefe | Jornada acumulada solo en sábado y domingo; al apagar, **devuelve** las programaciones futuras que quedan fuera de patrón (siguen en la rejilla, §2.6) |
| `fn_excepcion_sala(fecha, sala, turno, tipo, motivo)` | Jefe | Fecha de hoy o futura; mismo aviso |
| `fn_corregir_salas_dia(...)`, `fn_corregir_dia_cerrado(...)` | Jefe | Día ya cerrado, dentro del plazo; motivo obligatorio |
| `fn_dia_especial_guardar(...)`, `fn_dia_especial_activar(id, activo)`, `fn_dia_especial_abrir(fecha, se_programa)` | Jefe | Avisa si ya hay cirugías ese día |
| `fn_cargar_festivos(anio)` | Jefe | Año actual −1 a +2; solo inserta lo que falta |
| `fn_configurar_quirofano(cambios jsonb)` | Jefe | Solo llaves conocidas y en rango |

Los avisos de configuración **no impiden**; además generan una notificación al jefe (§14 de la especificación).

### Solicitud y programación (tanda 1)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_solicitar(pendiente_programar, procedimiento?, lado?, material?, clave)` | Equipo | Envuelve a `fn_confirmar_programar` (0152): pendiente «listo». Crea la cirugía `en_cola`; `concertada = false`; idempotente |
| **`fn_solicitar_jefe(estancia, procedimiento?, lado?, material?, clave)`** | **Jefe** | Estancia activa del servicio que requiere protocolo, en **cualquier condición** (lista sin «Sí», condicionada o aún sin cumplir). No pasa por `fn_confirmar_programar` (que rechaza al condicionado, 0152:349). Crea la cirugía `en_cola`; si hay pendiente «Programar» abierto, lo liga. Al programarla, `fn_programar` calcula `con_condicion` y `condicion_motivos` |
| **`fn_solicitar_otra(estancia, procedimiento, lado?, material?, motivo, reintervencion_de?, clave)`** | Equipo o Jefe *(P19)* | Estancia activa con al menos una cirugía previa o en estado posterior a «listo». No toca el estado del censo ni el protocolo; avisa si los laboratorios vencieron |
| `fn_solicitud_completar(cirugia, ...)` | Equipo | No cerrada ni cancelada; si hay programación publicada, escribe `programacion_cambios` |
| `fn_programar(cirugia, fecha, sala, turno, orden?, cirujano, duracion?, avisos_vistos, version, clave)` | **Jefe** | Cirugía `en_cola` o `suspendida`; sala y turno del servicio; `puede_ser_cirujano`; fecha desde hoy. **No valida** festivo, ausencia, sobrecarga, laboratorios, condición ni matrícula faltante: los devuelve como avisos y guarda los mostrados. Candados de día y de hueco; crea la programación (con `estado_estancia_previo` y `cirujano_matricula`); estancia a «Programado»; estrena el renglón de preparación |
| `fn_mover(programacion, fecha, sala, turno, orden?)` | Jefe | Programación `pendiente` **con fecha futura** y destino de fecha distinta (hoy incluido, para adelantar). Cierra la anterior `movida`, crea la nueva; `cambio_tardio` si ya estaba publicada. **Con la misma fecha se rechaza** y remite a editar |
| `fn_programacion_editar(programacion, sala?, turno?, cirujano?, duracion?, hora_manual?)` | Jefe | **Mismo día, mismo renglón**: cambio de sala, turno, cirujano, duración u hora. Vale también para hoy *(P9)* |
| `fn_reordenar(fecha, sala, turno, orden uuid[])` | Jefe, o Equipo en el día *(P8)* | Todas las del hueco y solo ellas |
| `fn_desprogramar(programacion, motivo)` | Jefe | **Solo fecha futura**; cirugía a `en_cola`; `soltar_programado` |
| `fn_deshacer_programar`, `fn_deshacer_movimiento` | §10.4 | — |
| `fn_material_estado(cirugia, estado, texto?)` | Jefe | Estado válido |
| `fn_confirmar_propuestas(fecha)` | Jefe | Servicio con `colegia` |
| `fn_publicar_dia(fecha)` | Jefe | Fecha desde hoy; candado exclusivo de día; arma `nucleo` y `contenido`; compara el `hash` del `nucleo` con el de la última versión y **si es igual no crea otra**; marca `publicada`. **No congela salas** |
| Lecturas: `cola_quirurgica()`, `rejilla(desde, hasta)`, `avisos_de_programar(...)`, `hoja_del_dia(fecha, version?)`, `cirugias_del_paciente(paciente)` | Equipo | Servicio de la sesión; rango con tope |

### El día y el cierre (tanda 2)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_entro_a_sala(cirugia, sala?, entrada?, clave)` | Equipo *(P25)* | `programada` de hoy (o de ayer en nocturno); entrada no futura y dentro de `captura_atras_horas`; sella guardia, sala real y `entrada_origen`; devuelve `sala_ocupada` si aplica |
| `fn_salio_de_sala(cirugia, salida?)` | Equipo | `en_sala`; salida ≥ entrada, no futura; `salida_origen` |
| `fn_cerrar_cirugia(cirugia, realizada, fue_la_planeada, procedimiento_realizado?, complicaciones[], sangrado_ml, cirujano?, en_suplencia_de?, realizada_el?, entrada?, salida?, inicio?, fin?, tipo_herida?, con_implante?, mayor?, anestesia?, material_usado?, cantidad?, equipo[]?, salida_operado?, clave)` | Equipo *(P27)* | Los cuatro obligatorios; `cirujano` precargado con el programado y **obligatorio**; `realizada_el` calculado si no viene; **sobre `programada`, solo si su fecha es hoy o anterior** (para una futura: «pide al jefe moverla a hoy, o regístrala fuera de programa»); horas coherentes y su origen. Idempotente por `clave_cierre`. Si `realizada = false`, deriva a `fn_suspender`. Produce la Hb de control (§5.7) |
| `fn_corregir_cierre`, `fn_anular_cierre`, `fn_deshacer_entrada`, `fn_deshacer_salida` | §10.4 | — |
| `fn_responder_cirugia_abierta(cirugia, relevo, respuesta, causa?, motivo?, salida?)` | Residentes de la guardia que entrega (regla vigente de la entrega) | Causa obligatoria en «en curso»; motivo en «sigue en quirófano»; hora en «ya terminó» |
| `fn_urgencia_entro`, `fn_urgencia_registrar`, `fn_cirugia_corregir_paciente`, `fn_anular_cirugia` | Equipo; jefe las dos últimas (y quien la creó, en la ventana) | §7 |
| `fn_registrar_infeccion(...)`, `fn_infeccion_anular(...)`, `fn_isq_sin_infeccion(cirugia)` | Médico tratante o jefe | Fecha no futura; aviso de 48 h |
| Lecturas: `tablero_quirofano(fecha?)`, `cirugias_sin_cierre()`, `mis_operados_en_seguimiento()`, **`quirofano_hoy()`** (la única que puede llamar el ámbito `quirofano`) | Equipo / computadora de sala | — |

### Suspender y cancelar (tanda 3; la base, junto con la 2)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_suspender(programacion, causa, detalle?, ya_no_se_opera?, cancelada_motivo?, paciente_preparado?, desplazada_por?, clave)` | Equipo *(P45)* | Fecha de hoy o anterior; causa activa; una viva por programación; **nunca falla por el faltante** |
| `fn_suspender_turno(fecha, sala, turno, causa)` | Equipo o Jefe *(P51)* | Hueco del servicio, fecha de hoy o anterior |
| `fn_corregir_suspension`, `fn_deshacer_suspension` | Jefe; quien suspendió en la ventana | §10.4 |
| `fn_cancelar_cirugia(cirugia, motivo, nota?)` | Jefe, o el solicitante en externa *(P61)* | No realizada; **si tiene programación de hoy o anterior se rechaza y remite a suspender** |
| `fn_restituir_cancelada` | §10.4 | — |
| `fn_causa_suspension_guardar(...)` | Jefe | No recibe `cuenta_en_indicador`; las de fábrica no cambian de grupo |
| Lectura: `bandeja_suspendidas()` | Equipo | — |

### Consulta externa (tanda 4) y Agenda (tandas 0 y 5)

| Función | Quién | Qué valida |
|---|---|---|
| Solicitud de externa | **Según P54** (§8): `fn_solicitar_externa` con sesión personal, o función privilegiada tras el enlace | NSS con verificador; fecha de nacimiento; busca o crea al paciente; inicio de incapacidad no futuro |
| `fn_incapacidad_guardar(...)` | Solicitante o jefe | Sustituye la escritura directa |
| `agenda_rango(...)`, `agenda_dia(...)`, `ausentes(...)` | Equipo | §9.6 |
| `fn_ausencia_guardar(...)`, `fn_ausencia_suplente(...)` | Jefe | Sin traslape (mensaje claro); **avisa** si deja una guardia bajo el mínimo, si el médico tiene cirugías en el periodo o si es el quinto periodo vacacional del año |
| `fn_evento_guardar(...)`, `fn_evento_omitir(...)` | Jefe o delegado *(P67)* | Fin ≥ inicio |
| `fn_guardia_suplencia(...)` | Jefe | El suplente es residente activo de otra guardia ese día y no está ausente |
| `fn_vacaciones_proponer / aprobar / cancelar` | Jefe | Bloqueos (avisa); traslape comprobado antes; al aprobar crea la ausencia |
| `cobertura_resumen(desde, hasta)` | Jefe | Tope de 400 días |

### Tareas programadas (servicio por servicio, atrapando el error de cada uno)

- `cerrar_dias_quirurgicos` (diaria): escribe `dias_cerrados` y `salas_dia` de los días terminados que falten.
- `evaluar_avisos_quirofano` (cada 15 min): sin cierre a 24 h; bandeja vieja; laboratorios por vencer con paciente programado; material sin confirmar; mañana sin publicar; ausencia a una quincena; cirujano dado de baja con cirugías; programado para hoy fuera de la unidad. **Cada regla mira solo una ventana acotada** (programaciones de los últimos 7 días y los próximos 30; suspensiones sin resolver) y se apoya en los índices parciales de §3.2, §4.1 y §6.2; no relee el historial. Usa `notificaciones` con `clave_dedupe` por servicio.

---

## 12. Políticas, privilegios y guardas

**Escritura:** ningún `insert`, `update` ni `delete` para `authenticated` en ninguna tabla de este documento; solo funciones. `service_role` no borra (guarda 11) y no recibe funciones nuevas hasta el enlace del proveedor y, si se elige, el enlace público o el QR.

**Lectura, tabla por tabla** (todas con `servicio_id = (select app.servicio_id())` además de lo que se indica; la columna «quirófano» es el ámbito de la computadora de sala):

| Tabla | Jefe | Personal (base y residentes) | Quirófano |
|---|---|---|---|
| `salas_quirurgicas` | por unidad: propias o compartidas | igual | no |
| `sala_servicio`, `turnos_quirurgicos`, `sala_patron`, `sala_excepciones`, `dias_especiales`, `salas_dia`, `dias_cerrados` | sí | sí | no |
| `cirugias` (ya existe) | sí | sí | **no** (hoy la política lo permite: se retira) |
| `cirugia_programaciones` | sí | sí; si P10 = b, solo `fase = 'publicada'` o donde es el cirujano | no |
| `programacion_cambios` | sí | sí | no |
| `programacion_publicaciones` | sí | sí (el renglón entero: una política no puede ocultar una columna, y `contenido` no trae nada que la programación no enseñe ya) | no |
| `cirugia_preparacion`, `cirugia_equipo` | sí | sí | no |
| `cirugia_complicaciones`, `cirugia_abiertas` | sí | sí | no |
| `suspensiones`, `cat_causas_suspension` | sí | sí | no |
| `infecciones` | sí | sí | no |
| `eventos_servicio`, `evento_omisiones` | sí | `visible_para = 'todos'` | no |
| `ausentismos` | sí | solo las propias | no |
| `ausencia_suplentes` | sí | la propia ausencia, o donde es el suplente | no |
| `guardia_suplencias` | sí | solo donde es suplente o suplido | no |
| `vacaciones_planeadas` | sí | las propias | no |
| `vacaciones_bloqueos` | sí | sí | no |
| `cirujano_datos` | sí | sí (es la matrícula que sale en la hoja) | no |

- **Ámbito `quirofano`:** no lee **ninguna** tabla del bloque. Solo ejecuta `app.quirofano_hoy()`, que devuelve la programación **de hoy** del servicio con lo mínimo (sala, turno, orden, hora, paciente, procedimiento, cirujano). La versión 1 le daba `select` en todas las tablas nuevas, infecciones y suspensiones incluidas, y dos renglones después decía lo contrario.
- **QR y enlace de proveedor** (tandas 7 y 6): por `privado.tokens_recurso` (ya existe). La función del servidor va en `src/lib/servidor/privilegiado/`, **sin identificadores libres**: recibe solo el token, comprueba vigencia e intentos y de él deduce cirugía y servicio.
- **Política restrictiva por unidad:** si para entonces existe la que propone la auditoría de varias unidades, las tablas nuevas la llevan desde su migración.
- **Realtime:** no hace falta; la rejilla y el tablero se revalidan al escribir.
- **Nada de `"use cache"`, `cacheTag` ni `unstable_cache`.**

---

## 13. Encaje con Piso, punto por punto

La versión 1 marcaba casi todo como «No se toca». La columna de la derecha dice ahora la verdad. **Cada «Sí» va en migración propia, con prueba de regresión, y lo revisa quien cuida Piso.** El escritor parte de la **definición vigente** de cada función (puede haber una más nueva que la citada).

| Punto de contacto | Qué pasa hoy | Qué hace este modelo | ¿Se toca Piso? | Tanda |
|---|---|---|---|---|
| Estado «Programado» | `fn_programar` lo pone; **nada lo quita**; `estado_derivado` lo devuelve tal cual (0041:171-179) | `app.soltar_programado` en suspender, desprogramar, cancelar, egreso y deshacer (§6.4) | **Sí**: función nueva que escribe `estancias.estado`; prueba propia | 1 |
| Pendiente «Programar cirugía» | `programar_hecho` lo da por hecho con `estado = 'programado'` o cirugía `programada` (0152:98) | Renace al soltar el estado; cuenta también `en_sala` | **Sí**: `create or replace` de `programar_hecho` | 1 (y `en_sala`, 2) |
| Programación condicionada | `fn_confirmar_programar` rechaza al condicionado | `fn_solicitar_jefe`; el faltante de la suspensión se aplica al nacer el pendiente | **Sí**: disparador nuevo sobre `pendientes` (no cambia funciones existentes) | 1 y 3 |
| «Cirugías de hoy» y «Preparar para mañana» (`hoy_en_el_piso`, 0142:323) | Exige `cirugia_preparacion.fecha_cirugia`; no ve externos; ve a egresados | Lee la programación vigente; excluye estancias egresadas e inválidas | **Sí**: `create or replace` de la lectura | 1 |
| Fecha programada en la fila del censo (0142:281) | Fecha suelta, sin filtro de estado (queda la vieja tras suspender) | De la programación `pendiente` | **Sí**: `create or replace` | 1 |
| `fn_preparar_cirugia` | Única forma del jefe de poner fecha | Se retira **con** la pantalla | **Sí**: `operaciones.ts:761` | 1 |
| `en_sala` en Hoy en el piso, en la entrega y en las cuentas | La lectura solo lista `programada`, `realizada`, `suspendida` (0142:323-331) y la pantalla filtra esos tres (`HoyEnElPiso.tsx:315-331`) | Cuarto grupo «En quirófano»; programadas = por operar + en quirófano + realizadas + suspendidas | **Sí**: lectura y pantalla, **antes** de la función que escribe el estado | 2 |
| «Quién operó» | Piso usa `cerrada_por`: tratante del posquirúrgico (0074:252), «Cirugías realizadas» (0075:336), opciones de ingreso (0075:562), ficha (0079:168) y las versiones anteriores (0046:425, 0048:183 y 349, 0071:107) | Todas pasan a `cirujano_id`. *Buscar más con `grep cerrada_por` sobre la definición vigente* | **Sí**: cuatro `create or replace` como mínimo, y el censo impreso | 2 |
| Realizadas sin horas | «Hoy en el piso» las ubica por `coalesce(entrada, salida)`: sin horas no aparecen. El censo del día cae a `cerrada_en` (hora de captura, hasta 72 h después) | Ubicar por `coalesce(entrada_quirofano, salida_quirofano, mediodía de realizada_el)` y marcar «sin hora»; la guardia sin hora es la del día `realizada_el` | **Sí**: mismas lecturas | 2 |
| Suspendidas de hoy | `estado = 'suspendida'` con `actualizado_en` de la guardia (cambia con cualquier edición) | `suspensiones.registrada_en`, sin anuladas | **Sí**: `create or replace` | 3 |
| Rx de control (0139) | Escucha `estado` y `estancia_id` | Igual | No | — |
| Hb de control | Solo sugerencia de `fn_salida_operado` | La produce el cierre (§5.7) | **Sí**: `fn_salida_operado` deja de duplicar | 2 |
| Salida del operado (0047) | — | El cierre la llama si se elige ahí; `fn_anular_cierre` la revierte | No (se usa) | 2 |
| Ingreso posquirúrgico (`fn_ingresar_paciente`) | Puede quedar sin cirugía; tratante = quien cerró | Exige la cirugía; tratante = `cirujano_id`; suplencia desde `en_suplencia_de_id`; re-liga al que esperaba fuera | **Sí** | 2 (y 3) |
| Identidad de la cirugía (`identidad_fija`, 0013:440) | El paciente no cambia nunca | Excepción controlada para `fn_cirugia_corregir_paciente` | **Sí**: el disparador | 2 |
| Entrega de guardia (`fn_entregar_guardia`, `estado_entrega`) | En cambio en `f1-cierre-piso-3` | Responder cirugías abiertas que entraron antes del relevo; conteo de suplentes | **Sí**, sobre la versión de esa rama | 2 y 5 |
| Egreso (`fn_egresar_censo`) y deshacer egreso | No tocan cirugías | §6.5 | **Sí** | 3 |
| Reloj de cadera | Se detiene en `realizada` (`tablero.ts:282`); corre durante `en_sala` | El indicador mide a la **entrada a sala**; rotularlo. Hereda el defecto de la llegada corregible (cierre de Piso, hallazgo 6) | No (rótulo) | 7 |
| Cama, fuera de la unidad, sin cama | Solo aviso al programar | Choque vivo el día de la cirugía (§9.6) | No (lectura nueva) | 2 |
| Ausencias (`ausentismos_leer`, cobertura) | Todos leen el motivo | Lectura restringida; escritura por función; suplentes por actividad | **Sí**: política y pantallas de plantilla y guardias | 0 y 5 |
| Cobertura de guardias (0174) | — | Suplencias antes de la rotación; motivo solo al jefe | **Sí** | 5 |
| Tarjeta «Programación» (`programacion_servicio`, 0156) | — | El renglón lleva a Quirófano; el condicionado gana «Programar de todos modos» | Solo la ruta y el botón | 1 |
| Datos de staging | Cirugías `programada` con solo fecha | Migración de datos (§3.4) | **Sí** | 1 |

**Pendientes de Piso que este bloque no arregla pero debe conocer** (auditoría de cierre): la escritura directa en `estancias` sigue abierta (hallazgo 1): mientras no se cierre, alguien podría saltarse `soltar_programado` con un `update`; las pruebas de invariantes de §3.4 lo detectarían, no lo impiden. Las funciones con la hora de Mérida escrita (`programacion_servicio`, `dia_de_guardia`): lo nuevo no las llama para «hoy».

---

## 14. De dónde sale cada indicador (en palabras)

Para el servicio de la sesión, por mes según el corte configurado, día estadístico de 0 a 24 h en la zona del servicio. Se muestran numerador y denominador; el acumulado es suma entre suma. La definición detallada y el SQL de referencia están en `docs/indicadores/especificacion-grupo-b.md`; aquí va lo que el modelo guarda para cada uno. **Cada uno pasa por la sesión auditora de indicadores antes de construirse.**

**Uso del tiempo de quirófano en días hábiles — CAISN 09 (segundo nivel) y CUMAE 15 (tercer nivel). Son dos fórmulas.**
- *Segundo nivel:* por cada cirugía con entrada y salida de sala en una sala del servicio, y por cada día hábil que toque: el intervalo de la entrada a **(salida + 20 minutos de limpieza)**, y **eso** se recorta a la ventana de 08:00 a 20:00. La limpieza va **dentro** del recorte: si empezó antes de las 8, cuenta de las 8 a (salida + 20); si sale a las 19:55, aporta hasta las 20:00.
- *Tercer nivel:* primero se recorta el tiempo de cirugía a la ventana y **después** se suma el añadido, sin recortarlo. Con **inicio y fin de cirugía**: (fin − inicio) recortado + **50** minutos (30 de preparación y anestesia + 20 de limpieza). Con **solo entrada y salida de sala** (P24, opción recomendada): (salida − entrada) recortado + **20** minutos, porque la entrada a sala ya incluye la preparación. Esto último es una **adaptación** y se rotula así.
- *Fuera del numerador, contadas aparte:* cirugías en «otra sala» o sin sala; tiempos negativos; las de hora precargada sin confirmar (`*_origen = 'precargada'`) se cuentan pero se muestran aparte, igual que las tardías.
- *Denominador:* de `salas_dia` (sin anuladas), las salas-turno con `tramo` matutino o vespertino en días que `dias_cerrados` marca hábiles, **a 6 horas cada una** (también el tramo matutino de jornada acumulada, que dura 7). El nocturno no entra.
- *Rótulos:* puede pasar de **100 %** (operar en una sala del servicio fuera de sus turnos suma arriba y no abajo): se muestra, no se topa. El **día sin quirófano** es hábil pero no aporta denominador (adaptación; el oficial sí lo contaría). «Sala efectiva» aquí es «sala-turno asignada»; el manual pide equipo completo: si no hubo anestesiólogo, el jefe corrige la foto del día (§2.7); si no, cuenta. El manual divide entre todas las salas del hospital; aquí, entre las del servicio.

**Uso de quirófano en fin de semana — CUMAE 13.** La misma cuenta de tercer nivel con sábados y domingos (aunque sean festivos). Sin salas-turno en fin de semana: «no aplica», no cero.

**Cirugías por sala — CUMAE 12.** *Numerador:* cirugías `realizada` con `realizada_el` en el periodo, **hechas en salas del servicio** (con `sala_id`), de cualquier origen. *Denominador:* **salas equivalentes** = promedio, sobre los días hábiles del periodo, del número de salas distintas con al menos un turno diurno ese día (de `salas_dia`). Una sala prestada un solo día sube poco el denominador en lugar de contar como una sala de todo el mes.

**Oportunidad quirúrgica a 20 días hábiles — CAISN 11 / CUMAE 11.**
- *Denominador:* cirugías no urgentes (`origen <> 'urgencia'`) cuya `solicitada_en` cae en el periodo. En tercer nivel solo las `concertada = false`, contando pacientes distintos.
- *Salen del denominador y se muestran aparte* (propuesta; **P80**): las canceladas porque la cirugía dejó de proceder (`defuncion`, `operado_en_otro_lado`, `ya_no_la_requiere`, `manejo_conservador`, `traslado`) y los registros inválidos. **Se quedan** `ya_no_desea` y `no_localizable` cuando la solicitud ya llevaba más de 20 días hábiles esperando al cancelarse. El modelo guarda el motivo y la fecha, así que cualquiera de las tres respuestas de P80 se calcula sin cambiar datos.
- *Numerador:* las `realizada` con `dias_habiles_entre(solicitud, realizada_el) ≤ 20`. Reprogramar y suspender no reinician; restituir una cancelada tampoco. Una cirugía de la cola operada de urgencia (P39 = a) sigue contando aquí.
- *A vigilar:* cancelar y volver a solicitar reinicia el reloj; se muestra cuántas solicitudes repiten paciente y procedimiento.
- El mes queda firme unos 20 días hábiles después; antes, «provisional».

**Suspensión de cirugías electivas — CUMAE 14.**
- *Denominador:* programaciones (cada fecha cuenta una) de cirugías no urgentes, sin `fuera_de_programa`, cuya `fecha` cae en el periodo y que **llegaron a su día**: `realizada` o `suspendida`. Por la regla del día (§4.1) no existen `movida`, `desprogramada` ni `cancelada` con fecha de hoy o anterior: el hueco por el que se escapaban quedó cerrado en la base.
- *Numerador:* las `suspendida` cuya causa cuenta (todas menos `defuncion`), **incluidas las que llevan `y_se_cancelo`**. Las suspensiones anuladas (deshechas) no existen para el indicador. Si P48 se contesta «la cancelada del día no cuenta», se restan las `y_se_cancelo`: mismo dato, otra resta.
- *Aparte:* reprogramaciones (`movida`, `desprogramada`), separando adelantadas, pospuestas y cambios tardíos; **«N sin registrar»** = programaciones `pendiente` con fecha ya pasada: el porcentaje se muestra con ese aviso y **el mes no se da por cerrado mientras existan**.
- *Desgloses:* por grupo, por causa, por día (mapa de calor), por cirujano programado, y cuántas tenían al paciente ya preparado.
- *Por revisar con la auditora:* que excluir las `fuera_de_programa` del denominador es la lectura correcta de «se excluye la cirugía urgente».

**Infección de sitio quirúrgico en cirugía limpia — IN_AAS 02.** *Denominador:* cirugías `realizada` del periodo (por `realizada_el`) con `tipo_herida = 'limpia'` (con o sin implante). *Numerador:* de esas mismas, las que tienen **al menos un** renglón en `infecciones` de sitio quirúrgico, no anulado, no adquirido en otra unidad, detectado dentro de su plazo (30 días; 90 con implante). La cirugía cuenta **una vez** aunque tenga dos episodios. Se atribuye al mes de la cirugía; el mes queda «en seguimiento» hasta vencer el último plazo. Vigilancia interna: la cifra oficial la confirma epidemiología.

**Infecciones por 1,000 días estancia — IN_AAS 01.** *Numerador:* renglones de `infecciones` (todos los tipos, **cada episodio**) con `detectada_el` en el periodo, no anulados ni de otra unidad. *Denominador:* días estancia del periodo (de Piso). La tabla es solo de adquiridas en la atención (§5.6).

**Propios del servicio (no son del manual):** cirugías por cirujano (`cirujano_id`), suspensiones por cirujano programado, minutos de sala por cirujano (solo con salida real; aparte las tardías y las precargadas), solicitudes por médico solicitante y por tipo de incapacidad, días de espera de la lista, **porcentaje de caderas con entrada a sala en menos de 48 h desde la llegada a urgencias** (rotulado así), resumen semanal (de las fechas dadas: realizadas + suspendidas + movidas o quitadas con anticipación + sin registrar = programadas), tiempo de sala de las que entraron y no se operaron (P41).

---

## 15. Riesgos de rendimiento

| Riesgo | Cómo se acota |
|---|---|
| **Lectura de la Agenda por rango** (junta siete fuentes; el mes pide 42 días) | Una llamada (`agenda_rango`) ligera por día y el detalle aparte; tope de 93 días; índices por (`servicio_id`, `fecha`) |
| Guardias día por día | En el rango, letra y conteo con una serie de fechas; nombres solo en el detalle |
| Funciones de sesión repetidas (medido en Piso, 0190) | Resolver servicio y papel **una vez** al inicio de cada lectura |
| Hora calculada | Función de ventana sobre el rango, no hueco por hueco |
| Cola con orden calculado | Paginar la parte de externa |
| Indicadores mensuales | Índices por `realizada_el` y por `fecha`; nada de vistas materializadas |
| Candados | De hueco para programar (no se estorban en salas distintas); de día solo al publicar, por un instante |
| Tarea de avisos cada 15 minutos | Ventanas acotadas e índices parciales (§11); no relee el historial |
| Tareas programadas | Servicio por servicio, atrapando el error de cada uno |

**Con qué se mide.** La versión 1 medía con «un mes de demostración», que no contesta la pregunta real. Antes de dar por buena la Agenda, la rejilla, la cola y la tarea de avisos se miden con **un año sembrado**: unas 2,500 programaciones, 365 días de `salas_dia` y `dias_cerrados`, lista de espera de 300 solicitudes, 20 residentes, 10 médicos, y **dos unidades** en la misma base. Objetivo: lectura del mes de la Agenda menor a 300 ms en la base; el resultado se anota en el reporte de cada tanda. Son metas, no resultados: no medí nada.

---

## 16. Cómo se probaría

Tres capas: pruebas SQL (`supabase/tests/`, cada archivo con **dos unidades**), pruebas de dominio en TypeScript para los espejos y pruebas de pantalla. `scripts/bd-reloj.sh` mueve el reloj de la base local. El reparto por tanda está en el plan.

### 16.1 Casos límite obligatorios

| Caso | Qué se comprueba |
|---|---|
| **Medianoche** | Entrada 23:40, salida 00:50: una cirugía; día estadístico por la entrada; guardia de la víspera; el recorte da cero y no negativo |
| **Cruza las 07:00** | Entrada 04:00, salida 08:30: la entrega de las 07:00 la pide; no se cuenta dos veces |
| **Electiva de las 08:00** | Entra 08:00, sigue en curso a las 08:30: la entrega del relevo de las 07:00 **no** la pide |
| **Pasa el tope** | 06:09 «En quirófano», 06:11 «Sin cierre registrado» y pendiente una sola vez |
| **Cierre sin horas** | Queda `realizada_el`; aparece en «Cirugías realizadas» del día siguiente y en el mes; marcada «sin hora» |
| **Cirujano ≠ quien cierra** | Cierra un residente: censo, impreso e ingreso posquirúrgico nombran al cirujano |
| **`en_sala` en Piso** | «Hoy en el piso» la lista; las cuentas cuadran |
| **Regla del día** | Mover, desprogramar o cancelar una de hoy: rechazo en la base; editar sala o turno de hoy: mismo renglón; adelantar una futura a hoy: permitido |
| **Suspender y soltar** | La estancia deja «programado», el pendiente renace con su antigüedad; con laboratorios vencidos no falla y el faltante se aplica al nacer el pendiente |
| **Suspender «y se cancela»** | Hay renglón con causa; cuenta en el indicador; no entra a la bandeja |
| **Cada deshacer de §10.4** | Hacer, deshacer y comparar el estado completo (cirugía, programación, estancia, pendientes, bandeja) contra el de antes; fuera de la ventana solo el jefe |
| **Egreso con cirugía en cada estado** | Las cuatro filas de §6.5 y **deshacer el egreso** en cada una |
| **Reordenar** | Intercambio 1 ↔ 2; dos sesiones reordenando el mismo hueco a la vez (guion de concurrencia) |
| **Publicar mientras otro programa** | La programación entra a la versión o queda marcada como cambio posterior; nunca fuera sin marca |
| **Qué es un cambio** | Cambiar la cama no crea versión; corregir el lado sí marca |
| **Foto del día** | Excepción hoy a las 07:30 → la foto de hoy la refleja; corrección dentro y fuera del plazo; la anulada no cuenta |
| **Festivos** | Apagar y recargar no revive; corregir un festivo pasado cambia `dias_cerrados` y los dos indicadores a la vez |
| **Días hábiles** | Mismo día = 0; exactamente 20 cumple; solicitada en sábado; operada en festivo; ida y vuelta con `sumar_dias_habiles`; fin de año |
| **Semana Santa** | 2026: 2, 3 y 4 de abril; 2027: 25, 26 y 27 de marzo |
| **Turno nocturno y jornada acumulada** | Programada martes en nocturno, entra miércoles 01:00: su día es martes; tramo de jornada acumulada no admite martes |
| **Dos fórmulas de uso de sala** | Los casos del manual: empieza 07:30 y sale 09:00; sale 19:55; empieza 06:00 y sale 21:00; en los dos niveles |
| **Urgencia** | Sin NSS; «es la misma»; otra sala; corregir paciente; anular; dos `en_sala` en la misma sala |
| **Sesión sin persona declarada** | Toda función que escribe la rechaza |
| **Ámbito `quirofano`** | No lee ninguna tabla; `quirofano_hoy` devuelve solo hoy |
| **Baja de sala, turno o médico con programaciones** | Aviso devuelto; la cirugía sigue en la rejilla; choque vivo |
| **Migración de staging** | Una base con cirugías `programada` de solo fecha queda con cero violaciones de invariantes |
| **Invariantes** | `comprobar_invariantes_quirofano` devuelve cero filas al final de cada archivo de pruebas |
| **Reintentos** | Misma clave en el «Sí», la entrada, el cierre y suspender: un solo efecto cada una, sin estorbarse entre sí |
| **Zona horaria** | Un servicio con otra zona obtiene su propio «hoy», su día de programación y su día estadístico |
| **Un año de datos** | Tiempos de la Agenda, la rejilla, la cola y la tarea de avisos (§15) |

### 16.2 Combinaciones con Piso que la auditoría de cierre mostró que fallan

Las piezas de Piso fallaron al combinarse (hora real del egreso × espera de cama × fuera de la unidad × deshacer). Este bloque repite cada una con una cirugía en medio:

| Combinación | Qué se comprueba |
|---|---|
| **Fuera de la unidad** | Programado que sale de la unidad (cama guardada y cama liberada): choque el día de la cirugía; entrada a sala con el paciente «fuera» avisa; al regresar sin cama sigue programado |
| **Sin cama (urgencias)** | Programar, entrar a sala, cerrar e ingresar posquirúrgico a un paciente sin cama; la espera de cama no se corrompe con el cierre ni con anularlo |
| **Egreso con hora anterior** | Egreso con hora real **anterior** a la entrada a sala o al cierre ya registrados: se rechaza o avisa (hoy Piso acepta horas anteriores a hechos registrados, hallazgo 8); egreso con hora real posterior: la suspensión o cancelación automática lleva la hora del egreso, no la de captura (lección del hallazgo 4) |
| **Deshacer** | Deshacer egreso pasados los 10 minutos con cirugía cancelada por ese egreso (hallazgo 5); anular el ingreso posquirúrgico y después anular el cierre; deshacer suspensión con el paciente ya movido de cama |
| **Reingreso** | El que esperaba fuera (`espera_fuera_desde`) reingresa: hereda sus pendientes con fecha original (regla de la entrevista 4), su solicitud se liga a la estancia nueva sin perder `solicitada_en`; ingreso anulado tras 10 minutos no deja la cirugía colgada |
| **Pase a otro servicio** | Programado que pasa a cama de otro servicio: choque vivo; su cirugía no desaparece de la cola |
| **Escritura directa en `estancias`** | Un `update` directo que quite «programado» (posible hoy, hallazgo 1) lo detecta la prueba de invariantes |

### 16.3 Dos unidades, guardas y regresión

- Para cada tabla nueva: la sesión de A lee cero filas de B. Para cada función nueva con identificador: llamarla desde A con identificadores de B falla o devuelve vacío y **no deja rastro** en B. Casos mezclados: cirugía propia con sala, cirujano o causa ajenos. Mismo nombre de sala y misma clave de idempotencia en A y B conviven (el nombre de sala es único **por unidad**, no global).
- Guardas 17, 18 y 19 sin excepciones nuevas; la 12 con cada función declarada.
- Las pruebas SQL de Piso existentes pasan; donde este bloque cambia a propósito una lectura (§13), la prueba vieja se ajusta en la misma entrega y el reporte dice cuál.
- Frontera (`scripts/verificar-frontera.mjs`): la hoja del día, la publicación y los impresos nuevos no introducen exportaciones ni llamadas hacia fuera.

---

## 17. Lo que no comprobé y lo que queda abierto en lo técnico

- **No se ejecutó nada.** Lo que las funciones existentes hacen sale de leer las migraciones citadas.
- La exclusión diferible con condición (§4.1) y los candados compartidos (§4.5) son correctos según la documentación de Postgres; **no los corrí**.
- De cada función de Piso leí la versión que cita la revisión, no necesariamente la vigente. No abrí `0219`–`0222` línea por línea ni `fn_egresar_censo` completa.
- No abrí por dentro `f1-cierre-piso-3` ni `f1-cimientos-indicadores`.
- Cómo anular hoy un pendiente de regla ya nacido (Rx de control) lo doy por posible por el valor `anulado` de 0140; no leí la función.
- `app.es_jefe()` se da por «titular o suplente vigente» por cómo lo describe 0156.
- No medí ninguna lectura.
- Edades de la cola, plazo de corrección de salas, ventana de deshacer y definición de «sin margen» son valores propuestos (P23, P5, P21, P6).
- Material con claves, contratos y proveedor se dejan como en `MODELO-DE-DATOS.md` §5 hasta ver los Exceles.
- La tabla de control de los 49 cambios está en la especificación, §20.
