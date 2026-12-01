# Modelo de datos y reglas: Quirófano y Agenda del servicio — PROPUESTA

1-dic-2026. **Es propuesta, no construcción.** No hay aquí migraciones ni código; los nombres y columnas son los que se sugieren para cuando el Dr. Ancona apruebe `docs/especificacion/quirurgico.md`. Lo marcado **(por decidir Pn)** depende de una pregunta abierta de esa especificación; se dice qué cambia según la respuesta.

Revisado contra la rama `foundation` (migraciones 0001–0220), `docs/auditoria/MODELO-DE-DATOS.md` §5–§6 (diseño original, sin construir) y `docs/propuestas/multiunidad-auditoria-bd.md` §8 (reglas de aislamiento). **No se ejecutó nada**: ni base, ni pruebas, ni la aplicación.

## En corto

- **`cirugias` se conserva** como el registro único de cada cirugía (solicitud, vida y cierre). Se le agregan unas 35 columnas (la mayoría del cierre), un estado («en sala») y se le quitan los permisos de escritura directa. Tres columnas quedan en desuso.
- **Tablas nuevas: 20.** Seis de configuración y calendario, tres de programación y publicación, cuatro del día y el cierre (una, `infecciones`, compartida con Piso e Indicadores), dos de suspensión y cinco de Agenda (eventos y sus omisiones, suplencias de guardia, vacaciones planeadas y sus bloqueos). Material con claves (tanda 6) se deja como estaba diseñado en `MODELO-DE-DATOS.md` y solo se dice cómo engancha.
- **Piso no se rompe:** la programación nueva escribe en los mismos lugares que Piso ya lee (`cirugias.estado`, `cirugia_preparacion.fecha_cirugia`, horas de quirófano). La fecha suelta de `cirugia_preparacion` se mantiene como copia durante las tandas 1 a 3 y se retira al final.
- **Tres choques con lo ya construido** que hay que arreglar: (1) hoy todo el personal puede leer el motivo de una ausencia y lo decidido es que solo vea «ausente»; (2) un ingreso posquirúrgico puede quedar sin cirugía registrada; (3) el día de guardia y la fecha de «hoy» están atados a la hora de Mérida y lo nuevo debe recibir el servicio.
- **Lo que no se guarda el día que ocurre no se reconstruye:** las salas-turno que tuvo el servicio cada día se congelan en una tabla (`salas_dia`) para que los indicadores del mes pasado no cambien si cambia la configuración.

## 0. Convenciones (las del repositorio; valen para toda tabla de este documento)

| Elemento | Regla |
|---|---|
| Pertenencia | `unidad_id` y `servicio_id` `not null`, con `foreign key (servicio_id, unidad_id) references servicios (id, unidad_id)`. Toda llave a un padre incluye `servicio_id` (el padre expone `unique (id, servicio_id)`). |
| RLS | Activo y forzado. Toda política filtra `servicio_id = (select app.servicio_id())`; los `insert` además `unidad_id = (select app.unidad_id())`. Nunca `using (true)`. |
| Escritura | Solo por funciones `app.fn_*` (`security definer`, `search_path` fijo). Sin `insert` ni `update` directo desde la app en las tablas nuevas. Sin `delete`: lo que se quita lleva `anulado_en` o un desenlace. |
| Funciones | Primera línea: `v_servicio := app.exigir_captura()` (o `app.servicio_id()` en lecturas). Toda búsqueda por identificador lleva `and servicio_id = v_servicio`. **Ninguna recibe servicio ni unidad del cliente.** |
| Únicos | Todo único del mundo real y toda clave de idempotencia incluye `servicio_id` (`unique (servicio_id, clave_idempotencia)`). |
| Tiempo | `timestamptz` para instantes; `date` para días de calendario del servicio. **Ni un `'America/Merida'` nuevo**: lo nuevo usa `app.hoy_del_servicio(servicio)` y `app.fecha_del_servicio(servicio, instante)` (nuevas, sobre `app.zona_horaria_servicio`, que ya existe desde 0191). |
| Auditoría | `call auditoria.activar(...)` en cada tabla (guarda 8). |
| Autoría | `creado_en`, `creado_por → personal (id, servicio_id)`; `version` en lo editable. |
| Guardas | Cada función nueva se declara en la lista blanca de la guarda 12; las tablas deben pasar las guardas 17 (pertenencia), 18 (únicos) y 19 (políticas). |
| Pruebas | Cada archivo de `supabase/tests/` nuevo siembra **dos unidades** y comprueba que la vecina no ve ni toca nada. |

Notación: `?` admite nulo · `→` llave foránea · **U** único · **I** índice · **X** exclusión.

Nombres que **no** se pueden usar porque ya existen para otra cosa: `turnos` y `turnos_jornadas` (son las fichas de atención de pacientes de Jefatura). Por eso los turnos de quirófano se llaman `turnos_quirurgicos`.

---

## 1. Mapa de tablas

| Tabla | Estado | Para qué | Tanda |
|---|---|---|---|
| `salas_quirurgicas` | nueva | Catálogo de salas del servicio | 0 |
| `turnos_quirurgicos` | nueva | Turnos y tramos programables con su horario | 0 |
| `sala_patron` | nueva | Qué sala y turno tiene el servicio cada día de la semana | 0 |
| `sala_excepciones` | nueva | Se agrega o se quita una sala-turno en una fecha | 0 |
| `dias_especiales` | nueva | Festivos y días sin quirófano | 0 |
| `salas_dia` | nueva | Foto de las salas-turno de cada día ya ocurrido | 0 |
| `configuracion_servicio.quirofano` | se amplía | Tiempo muerto, tope de 6 h, colegiación, plazos de avisos | 0 |
| `cirugias` | **se reutiliza y amplía** | Solicitud, vida y cierre de cada cirugía | 1–4 |
| `cirugia_programaciones` | nueva | Cada vez que se le dio fecha | 1 |
| `programacion_cambios` | nueva | Historial de dominio: movida, reordenada, cambio de cirujano… | 1 |
| `programacion_publicaciones` | nueva | Versiones publicadas de cada día | 1 |
| `cirugia_preparacion` | se reutiliza; su fecha pasa a ser copia | Preparar para mañana | 1 |
| `programar_eventos`, pendiente `programar_cirugia` | se reutilizan sin cambio | Entrada de piso a la cola | 1 |
| `cirugia_equipo` | nueva | Quiénes entraron | 2 |
| `cirugia_complicaciones` | nueva | Complicaciones del cierre | 2 |
| `cirugia_abiertas` | nueva | Respuestas de la entrega de guardia sobre cirugías sin salida | 2 |
| `infecciones` | nueva (compartida con Piso e Indicadores) | Registro de infección con tipo | 2 o 7 |
| `salidas_operado` | se reutiliza sin cambio | Alta, prealta, en evolución | 2 |
| `cat_causas_suspension` | nueva | Causas por grupo, editables | 3 |
| `suspensiones` | nueva | Una por fecha caída, con causa | 3 |
| `incapacidades` | se reutiliza | Tipo y fecha de inicio en la solicitud de externa | 4 |
| `eventos_servicio`, `evento_omisiones` | nuevas | Sesiones, juntas, cursos | 5 |
| `ausentismos` | se amplía | Suplente, «sigue cubriendo su guardia», lectura sin motivo | 0 y 5 |
| `guardia_suplencias` | nueva | Un residente cubre una guardia ajena un día | 5 |
| `vacaciones_planeadas`, `vacaciones_bloqueos` | nuevas | Periodos propuestos y aprobados; fechas sin vacaciones | 5 |
| `cirugia_material`, catálogo, proveedor | diseñadas en `MODELO-DE-DATOS.md` §5 | Material con claves | 6 |

---

## 2. Calendario y capacidad

### 2.1 `salas_quirurgicas`

`nombre text` (1–40) · `orden smallint` · `activa bool` · `version`.
**U**(`servicio_id`, `lower(nombre)`) · **U**(`id`, `servicio_id`). Se desactiva, no se borra.

*(por decidir N1)* Si se decide que las salas son del hospital y se comparten entre servicios, el único pasa a `(unidad_id, lower(nombre))` y el patrón de cada servicio apunta a la misma sala; el resto del modelo no cambia.

### 2.2 `turnos_quirurgicos`

Un renglón por **bloque programable**. De fábrica se siembran seis por servicio (el jefe prende los que usa):

| `turno` | `tramo` | Horario de fábrica | Activo de fábrica |
|---|---|---|---|
| matutino | matutino | 08:00–14:00 | sí |
| vespertino | vespertino | 14:00–20:00 | sí |
| nocturno | nocturno | 20:00–07:00 (+1) *(por decidir N2)* | no |
| jornada_acumulada | matutino | 07:00–14:00 *(por decidir N2)* | no |
| jornada_acumulada | vespertino | 14:00–20:00 *(por decidir N2)* | no |
| jornada_acumulada | nocturno | 20:00–23:00 *(por decidir N2)* | no |

Columnas: `turno public.turno_laboral` (el tipo ya existe con los cuatro valores) · `tramo text check in ('matutino','vespertino','nocturno')` · `hora_inicio time` · `hora_fin time` · `cruza_medianoche bool` generada (`hora_fin <= hora_inicio`) · `activo bool` · `orden smallint` · `version`.
**U**(`servicio_id`, `turno`, `tramo`) · **U**(`id`, `servicio_id`). `check`: en `matutino`, `vespertino` y `nocturno` el tramo es igual al turno.

Reglas: un turno que cruza la medianoche **pertenece al día en que empieza**. Los instantes reales (inicio y fin de un turno en una fecha) se calculan con la zona del servicio: `(fecha + hora_inicio) at time zone app.zona_horaria_servicio(servicio)`.

Los horarios de turno que hoy viven en `configuracion_servicio.quirofano.turnos` (`{matutino: '08:00', vespertino: '14:00'}`) **se migran** a estos renglones al crear la tabla y esa llave del JSON deja de leerse.

### 2.3 `sala_patron`

`sala_id → salas_quirurgicas (id, servicio_id)` · `turno_id → turnos_quirurgicos (id, servicio_id)` · `dia_semana smallint` (1 = lunes … 7 = domingo, igual que `asignaciones_semanales`) · `vigente_desde date` · `vigente_hasta date?` · `anulado_en?`.
**X** (GiST): sin dos renglones vigentes traslapados para la misma (`sala_id`, `turno_id`, `dia_semana`). **I**(`servicio_id`, `dia_semana`).

Es la **única fuente** de «qué días se programa»: un día de la semana es de programación si tiene al menos una sala-turno en el patrón. Cubre «lunes a domingo disponibles, configurables». `check` por disparador: un tramo de jornada acumulada solo admite sábado y domingo (6 y 7).

### 2.4 `sala_excepciones`

`fecha date` · `sala_id` · `turno_id` · `tipo text check in ('se_agrega','se_quita')` · `motivo text?` · `anulado_en?`.
**U** parcial (`servicio_id`, `fecha`, `sala_id`, `turno_id`) donde `anulado_en is null`.

### 2.5 `dias_especiales`

`fecha date` · `tipo text check in ('festivo','sin_quirofano')` · `nombre text` · `origen text check in ('fabrica','jefe')` · `regla_clave text?` (p. ej. `jueves_santo`, para no duplicar al recargar) · `se_programa bool default false` (el jefe «abre el día») · `anulado_en?` · `version`.
**U** parcial (`servicio_id`, `fecha`, `tipo`) donde `anulado_en is null`.

- **Festivo:** el día **no es hábil** (indicadores) y no se ofrece para programar salvo `se_programa`.
- **Sin quirófano** (fumigación, mantenimiento, inventario): el día **sigue siendo hábil** pero la capacidad es cero.
- Los festivos de fábrica los calcula una función pura `app.festivos_de_fabrica(anio)` (lista del contrato colectivo, con el Domingo de Pascua por el cálculo gregoriano) y los inserta `app.fn_cargar_festivos(anio)` para el servicio de la sesión, de forma idempotente por `regla_clave`. La jornada electoral no se carga sola.
- Vive por servicio (lo captura cada jefe). Si algún día hay dos servicios en una unidad, cada uno tiene su copia; es lo más simple y no rompe nada.

### 2.6 Funciones de calendario (todas reciben el servicio; lecturas `security invoker`)

| Función | Devuelve |
|---|---|
| `app.hoy_del_servicio(servicio)` | La fecha de hoy en la zona del servicio |
| `app.fecha_del_servicio(servicio, instante)` | El día de calendario de un instante |
| `app.es_dia_habil(servicio, fecha)` | Lunes a viernes y no festivo |
| `app.dias_habiles_entre(servicio, desde, hasta)` | Días hábiles transcurridos (para los 20 días) |
| `app.sumar_dias_habiles(servicio, fecha, n)` | Fecha límite de oportunidad |
| `app.salas_del_dia(servicio, fecha)` | Salas-turno con su instante de inicio y fin: de `salas_dia` si el día ya está congelado; si no, patrón + excepciones − festivos |
| `app.horario_del_turno(servicio, fecha, sala, turno)` | Las cirugías de ese hueco con su hora calculada (§4.4) y los avisos de carga |
| `app.huecos(servicio, desde, hasta)` | Por sala-turno: cuántas cirugías, minutos ocupados y libres, nivel de aviso |

### 2.7 `salas_dia` — la foto del día

`fecha date` · `sala_id` · `turno_id` · `inicio timestamptz` · `fin timestamptz` · `es_habil bool` · `es_fin_de_semana bool` · `origen text check in ('patron','excepcion')` · `congelado_en`.
**U**(`servicio_id`, `fecha`, `sala_id`, `turno_id`). Inmutable (disparador `app.impedir_cambios`).

La escribe `app.congelar_dia_quirurgico(servicio, fecha)`, idempotente: al **publicar** ese día y, por si nadie publicó, una tarea diaria que recorre **servicio por servicio** y atrapa el error de cada uno. Es el denominador de los indicadores de uso de salas.

### 2.8 Ampliación de `configuracion_servicio.quirofano` (JSON ya existente, con historial de versiones)

Llaves nuevas, cada una con su valor de fábrica y leídas por **una sola función** (`app.config_quirofano(servicio)`):
`tiempo_muerto_min` 45 (ya existe; 30–60) · `cirugias_por_turno_sin_aviso` 2 (ya existe) · `duracion_por_complejidad` {menor 60, mayor 150, alta 360} · `tope_cirugia_horas` 6 · `colegia` false · `antelacion_programar_dias` 5 · `bandeja_parpadea_dias` 7 · `sin_cierre_alerta_horas` 24 · `labs_por_vencer_dias` 3 · `material_recordar_dias` 3 · `publicar_aviso_hora` '13:00' · `captura_atras_horas` 72 · `oportunidad_dias_habiles` 20 · `oportunidad_amarillo_dias` 15.

`configuracion_servicio` es una fila **por servicio** (no una fila única de la plataforma), así que cumple la regla de «nada de configuraciones de una sola fila».

---

## 3. `cirugias`: qué se reutiliza, qué se agrega, qué se migra y qué se retira

### 3.1 Se reutiliza tal cual

Identidad y solicitud: `paciente_id`, `estancia_id?`, `origen` (`piso`, `externa`, `urgencia`), `solicitada_en`, `solicitante_id`, `diagnostico_cie10`, `diagnostico_texto`, `procedimiento_planeado_id`, `procedimiento_planeado_texto`, `requiere_material`, `valoracion_preop`, `prioridad_solicitada` («prioritario o puede esperar»), `prioridad_manual` (el orden que pone el jefe), `notas`.
Estado: `estado`, `programacion_actual_id`.
Cierre: `cerrada_en`, `cerrada_por`, `fue_la_planeada`, `procedimiento_realizado_id`, `procedimiento_realizado_texto`, `sangrado_ml`, `entrada_quirofano`, `salida_quirofano` (**se fijan como entrada y salida de SALA**), `modalidad` (ruta real: ambulatoria u hospitalización), `consumo_por_enfermeria`, `mayor_medico` y sus sellos.
Reglas vigentes que se conservan: llaves compuestas a paciente, estancia, personal y procedimientos; `salida >= entrada`; el disparador de Rx de control (0139); el disparador que sincroniza «Programar cirugía» (0152).

### 3.2 Se agrega

| Columna | Tipo | Para qué | Tanda |
|---|---|---|---|
| `lado` | `text check in ('derecho','izquierdo','bilateral','no_aplica')?` | Lado del procedimiento | 1 |
| `concertada` | `bool not null default false` | Piso entra `false` sin preguntar; externa pregunta | 1 |
| `material_texto` | `text?` (≤ 500) | Material en texto libre hasta que haya catálogo | 1 |
| `material_estado` | `text check in ('sin_pedir','pedido','confirmado','no_hay')?` | Semáforo «cirugía lista»; nulo si no lleva material | 1 |
| `equipo_especial` | `text[]` | Casillas o nota *(por decidir 28)* | 1 |
| `notas_quirofano` | `text?` | Notas al programar | 1 |
| `duracion_estimada_min` | `int?` | La que se pone al programar; de fábrica por complejidad | 1 |
| `clave_idempotencia` | `text?` con **U**(`servicio_id`, `clave_idempotencia`) | Reintentos de «Sí» y de «Entró a quirófano» | 1 |
| `cancelada_en`, `cancelada_por`, `cancelada_motivo`, `cancelada_nota` | sello + `text check in ('alta_voluntaria','manejo_conservador','operado_en_otro_lado','defuncion','ya_no_desea','ya_no_la_requiere','no_localizable','traslado','otro')` | Cancelación y baja de lista de espera *(por decidir 43 y 52)* | 3 |
| `sala_id` | `→ salas_quirurgicas?` | Sala en la que **de verdad** entró | 2 |
| `cirujano_id` | `→ personal?` | Quien operó (estadística por cirujano) | 2 |
| `en_suplencia_de_id` | `→ personal?` | Si operó supliendo a otro | 2 |
| `guardia_entrada_id`, `dia_guardia_entrada` | `→ guardias?`, `date?` | Guardia en la que entró; se sella al entrar y no cambia | 2 |
| `entrada_capturada_en`, `salida_capturada_en`, `salida_capturada_por` | sellos | Hora en que se registró cada una | 2 |
| `salida_tardia` | `bool` generada | `salida_capturada_en > salida_quirofano + 1 h` (umbral por confirmar) | 2 |
| `inicio_cirugia`, `fin_cirugia` | `timestamptz?` | Opcionales *(por decidir 29)* | 2 |
| `sin_complicaciones` | `bool?` | Respuesta obligatoria «¿complicaciones?» | 2 |
| `tipo_herida` | `text check in ('limpia','limpia_con_implante','contaminada','infectada')?` *(por decidir 33/N10)* | Denominador de infección | 2 |
| `con_implante` | `bool?` | Seguimiento de 30 o 90 días | 2 |
| `anestesia` | `text check in ('regional','general','local','sedacion')?` *(por decidir 27)* | Un toque | 2 |
| `material_usado`, `material_usado_texto` | `text check in ('lo_planeado','cambio','no_se_uso')?`, `text?` | Confirmación sencilla *(por decidir 15d)* | 2 |
| `cierre_origen` | `text check in ('app','qr')?` | Por dónde se cerró | 2 / 7 |
| `ruta_prevista` | `public.modalidad_cirugia?` | Externa: ambulatoria o con ingreso | 4 |
| `fecha_deseada` | `date?` | Externa *(por decidir 47)* | 4 |
| `labs_fecha` | `date?` | Externa *(por decidir 48)* | 4 |
| `isq_revisada_en`, `isq_revisada_por` | sellos | Toque «sin infección» del seguimiento *(por decidir 17e)* | 7 |

Además: `unique (id, servicio_id)` (para las llaves compuestas de las tablas hijas) y la llave que faltaba `programacion_actual_id → cirugia_programaciones`.

Índices nuevos: (`servicio_id`, `estado`, `solicitada_en`) para la cola; (`servicio_id`, `entrada_quirofano`) para tablero, guardia e indicadores; (`servicio_id`, `cirujano_id`, `entrada_quirofano`) para la estadística; parcial (`servicio_id`) donde `estado = 'en_sala'`.

### 3.3 Estados

Al tipo `estado_cirugia` (`en_cola`, `programada`, `realizada`, `suspendida`, `cancelada`) se le agrega **`en_sala`**. (Agregar un valor a un tipo va en una migración aparte de la que lo usa.)

- `suspendida` **se conserva** con un significado preciso: «su última fecha se cayó y está en la bandeja esperando nueva fecha». Así Piso sigue leyendo lo mismo y la bandeja de planeación es simplemente `estado = 'suspendida'`.
- «Tentativa», «publicada», «propuesta» y «con condición» **no** son estados de la cirugía: son datos de cada programación (§4.1).
- Las restricciones se ajustan: `programacion_actual_id` no nulo solo en `programada` o `en_sala`; `cerrada_en` solo en `realizada`; `entrada_quirofano` no nula en `en_sala`.

### 3.4 Se migra

| Qué | De | A | Cuándo |
|---|---|---|---|
| Horarios de turno | `configuracion_servicio.quirofano.turnos` | `turnos_quirurgicos` | Tanda 0 |
| Fecha de la cirugía | `cirugia_preparacion.fecha_cirugia` (única fecha de hoy) | `cirugia_programaciones.fecha`; la columna queda como **copia** que mantiene `fn_programar` | Tanda 1 (copia) → se retira tras la tanda 3 |
| Cirugías sembradas de demostración | filas con `estado = 'programada'` y solo fecha | se les crea su programación (sala y turno de demostración) en la siembra, no en una migración | Tanda 1 |
| Conteo de suspensiones | `cirugias.veces_suspendida` (nadie lo mueve) | `count(*)` de `suspensiones` | Tanda 3 |

### 3.5 Se retira

| Qué | Por qué | Cómo |
|---|---|---|
| Permisos `insert` y `update` directos de `authenticated` sobre `cirugias` (0013) y las políticas `cirugias_solicitar` y `cirugias_editar` | Hoy cualquier sesión de personal puede escribir horas, sangrado o procedimiento sin pasar por reglas; todo debe ir por funciones | `revoke` en la tanda 1; queda solo `select`. *Busqué escrituras directas a `cirugias` en `src/` y no encontré ninguna; conviene que el escritor lo confirme.* |
| `app.fn_preparar_cirugia(cirugia, fecha)` | Era el parche mientras no existía la programación; solo acepta fechas de hoy en adelante y usa la hora de Mérida | Se le quita el permiso de ejecución en la tanda 1 y la reemplaza `fn_programar`. La app la llama desde `src/lib/datos/censo/operaciones.ts`; esa llamada se cambia en la misma tanda |
| `veces_suspendida` | Se cuenta | Deja de leerse en la tanda 3; se borra la columna cuando las lecturas del censo (0043–0079 la mencionan) ya no la usen |
| `prioridad_calculada` | El orden sugerido cambia con el reloj; se calcula al leer | En desuso; se borra junto con la anterior |
| `sangrado` (mínimo / moderado / importante) y `paciente_estable` | El cierre decidido el 28-nov pide ml y complicaciones | En desuso; se borran junto con las anteriores |
| `cirugia_preparacion.fecha_cirugia` | Copia de la programación | Tras la tanda 3, cuando «Hoy en el piso» y el censo lean la programación |

`cirugia_preparacion` como tabla **se conserva**: guarda las cuatro tareas de la víspera con quién y cuándo. Se le agrega la llave compuesta `(cirugia_id, servicio_id)` que hoy no tiene.

---

## 4. Programación y publicación

### 4.1 `cirugia_programaciones` — cada vez que se le dio fecha

`cirugia_id → cirugias (id, servicio_id)` · `fecha date` (día de programación: el día en que **empieza** el turno) · `sala_id` · `turno_id` · `orden smallint` (≥ 1) · `hora_manual time?` (corrección de la hora calculada) · `duracion_min int` · `cirujano_id → personal (id, servicio_id)` · `fase text check in ('propuesta','tentativa','publicada')` · `con_condicion bool` + `condicion_motivos text[]` · `avisos_mostrados jsonb` (qué avisos vio quien programó) · `programada_en`, `programada_por` · `publicada_en?`, `publicacion_id?` · `desenlace text check in ('pendiente','realizada','suspendida','movida','desprogramada','cancelada')` · `desenlace_en?`, `desenlace_por?` · `cambio_tardio bool` (se movió o quitó después de publicada) · `viene_de_id?` (la programación anterior de la misma cirugía) · `version`.

- **U** parcial (`servicio_id`, `cirugia_id`) donde `desenlace = 'pendiente'`: una fecha viva por cirugía.
- **U** parcial (`servicio_id`, `fecha`, `sala_id`, `turno_id`, `orden`) donde `desenlace = 'pendiente'`: nunca dos con el mismo lugar.
- **I**(`servicio_id`, `fecha`) — la lectura de la Agenda · **I**(`servicio_id`, `cirujano_id`, `fecha`) — choques con ausencias.
- La matrícula del cirujano no se copia aquí: se lee de `medicos_base` y queda **congelada en la publicación** (§4.3) y en el cierre de la hoja.

Colegiación: con `colegia = true` la fila nace `propuesta`; `app.fn_confirmar_propuestas(fecha)` (jefe) las pasa a `tentativa`. Con `colegia = false` nacen `tentativa`.

### 4.2 `programacion_cambios` — historial de dominio (solo inserción)

`cirugia_id` · `programacion_id` · `tipo text check in ('programada','movida','desprogramada','reordenada','cirujano','sala_turno','duracion','hora','material','equipo')` · `antes jsonb` · `despues jsonb` · `posterior_a_publicacion bool` · `publicacion_version int?` · `motivo text?` · `creado_en`, `creado_por`.
**I**(`servicio_id`, `creado_en`) · **I**(`programacion_id`). Inmutable.

No sustituye a `auditoria.cambios` (que no está hecha para calcular): de aquí salen «cambió después de publicar», el conteo de reprogramaciones y los cambios tardíos.

### 4.3 `programacion_publicaciones` — versiones de cada día (inmutable)

`fecha date` · `version int` · `publicada_en`, `publicada_por` · `contenido jsonb` (la hoja del día tal como se publicó: por sala, turno y orden, con hora calculada, paciente, NSS, cama, diagnóstico, cirugía, cirujano con nombre completo **y matrícula**, material con su estado, avisos de alergias y anticoagulante) · `cambios jsonb` (diferencia contra la versión anterior) · `hash bytea` · `pdf_archivo_id?`.
**U**(`servicio_id`, `fecha`, `version`).

`contenido` es evidencia interna y fuente de la hoja; **no es un formato de intercambio** y no se expone como exportación.

### 4.4 Hora calculada

Para un hueco (fecha, sala, turno), en orden: la primera empieza a la hora de inicio del turno; cada siguiente, al terminar la anterior más `tiempo_muerto_min`. Si una fila tiene `hora_manual`, se usa esa y las de atrás se recalculan desde ahí. Fin = inicio + `duracion_min`.

Avisos (nunca impiden): desde la 3.ª cirugía (leve si todas son menores; fuerte si alguna no lo es o si ya son 4); una de alta complejidad con cualquier otra; la última termina después del fin del turno o entra en el tiempo muerto previo al cambio de turno.

La regla vive en SQL (`app.horario_del_turno`) y en un **espejo** de TypeScript (hoy `src/componentes/calendario/ocupacion.ts`, que solo conoce matutino y vespertino y hay que ampliar), con las mismas pruebas en los dos lados, como ya se hace con las guardias.

### 4.5 Concurrencia

Todo cambio de un hueco toma primero un candado de transacción sobre la llave (`servicio`, `fecha`, `sala`, `turno`) con `pg_advisory_xact_lock`, renumera el orden dentro de la transacción y deja que el índice único sea la última red. Programar la misma cirugía dos veces a la vez lo impide el único parcial por cirugía (la segunda recibe «ya tiene fecha»). Las operaciones aceptan `p_version` como el resto del censo.

---

## 5. El día, el cierre y lo que cuelga de la cirugía

### 5.1 `cirugia_equipo`

`cirugia_id` · `personal_id → personal (id, servicio_id)` · `rol text check in ('cirujano','ayudante','residente')` · `anulado_en?`.
**U** parcial (`servicio_id`, `cirugia_id`, `personal_id`) donde `anulado_en is null`. *(por decidir 25 y 26: qué roles y cuándo se anotan.)* El cirujano además va en `cirugias.cirujano_id`, que es lo que lee la estadística.

### 5.2 `cirugia_complicaciones`

`cirugia_id` · `tipo text check in ('cardiopulmonar','sangrado_mayor','lesion_neurovascular','falla_material','anestesica','otra')` · `detalle text?` (obligatorio en `otra`).
**U**(`servicio_id`, `cirugia_id`, `tipo`). `cirugias.sin_complicaciones = true` exige cero renglones; `false`, al menos uno.

### 5.3 `cirugia_abiertas` — respuestas de la entrega de guardia (solo inserción)

`cirugia_id` · `relevo date` (el mismo `relevo` de `entregas_guardia`, 0219) · `respuesta text check in ('en_curso','ya_termino','sigue_en_quirofano')` · `causa text check in ('entro_tarde','urgencia','complicacion','otro')?` · `motivo text?` (obligatorio en `sigue_en_quirofano`) · `creado_en`, `creado_por`.
**U**(`servicio_id`, `cirugia_id`, `relevo`). `ya_termino` solo se acepta junto con la hora de salida (la misma función llama a `fn_salio_de_sala`).

### 5.4 Reglas de cirugías sin salida (decisión del 30-nov)

- Estado visible, **calculado al leer**: con `entrada_quirofano` y sin `salida_quirofano`, si `now() − entrada ≤ tope` → «En quirófano»; si no → «Sin cierre registrado».
- Pasado el tope nace el pendiente **«Registrar término de cirugía»** (valor nuevo del tipo `tipo_pendiente`, de regla, una por cirugía con `regla_clave = 'rtc_' + id`, igual que la Rx de control). Si el paciente no está en el censo (ambulatorio o urgencia sin ingreso) no hay estancia donde colgarlo: se muestra en el tablero de Quirófano y en el del jefe por la lectura `app.cirugias_sin_cierre()`.
- `app.fn_entregar_guardia` (0219) se amplía: no cierra el relevo si alguna cirugía con entrada anterior al corte y sin salida no tiene su renglón en `cirugia_abiertas` para ese relevo.
- **Nunca** hay cierre automático ni hora inventada. La salida capturada después lleva `salida_capturada_en` y `salida_capturada_por`; `salida_tardia` se deriva.
- La guardia de entrada se sella en `fn_entro_a_sala` con la rotación vigente en ese instante y **no se recalcula** aunque después cambie la rotación.

### 5.5 Material planeado y usado (antes del catálogo)

Plan: `cirugias.material_texto` + `material_estado`. Uso: `cirugias.material_usado` + `material_usado_texto`. Foto de la hoja de consumo: un `archivos` de tipo `hoja_consumo` con `recurso_tipo = 'cirugia'` (el tipo y su política **ya existen** desde 0018).

Con el catálogo (tanda 6) entra `cirugia_material` como está en `MODELO-DE-DATOS.md` §5 (fases `plan`, `consumo_medico`, `consumo_enfermeria`, con `articulo_id?` y `partida_id?`), con dos ajustes: lleva `unidad_id` y `servicio_id` con llaves compuestas, y admite renglones **fuera de catálogo** (`articulo_id` nulo y `descripcion` en texto). El texto libre capturado antes se convierte en un renglón fuera de catálogo; no se pierde ni se recaptura.

### 5.6 `infecciones` (decisión del 1-dic; la comparten Piso, Quirófano e Indicadores)

`paciente_id` · `estancia_id?` · `cirugia_id?` · `tipo text check in ('sitio_quirurgico','urinaria','neumonia','cateter','otra')` · `profundidad text check in ('superficial','profunda')?` (solo sitio quirúrgico) · `detectada_el date` · `adquirida_en_otra_unidad bool` (el manual la excluye) · `nota?` · `registrada_por`, `registrada_en` · `anulada_en?`, `anulada_motivo?`.
**I**(`servicio_id`, `detectada_el`) · **I**(`cirugia_id`). `check`: `sitio_quirurgico` exige `cirugia_id`.

Debe poder registrarse sobre la cirugía de un paciente **ya egresado**. Fin de seguimiento, calculado: fecha de la cirugía + 30 días, o + 90 si `con_implante`.

### 5.7 Lo que el cierre dispara en Piso (sin tocar Piso)

`fn_cerrar_cirugia` deja `estado = 'realizada'` → el disparador de 0139 crea la **Rx de control**; el de 0152 sincroniza «Programar». La **Hb de control** la decide `app.cirugia_hb_control` (0094) con `mayor_medico` y `sangrado_ml`, que el cierre llena. La **salida del operado**, si se elige en el cierre *(por decidir 34)*, llama a la `app.fn_salida_operado` existente.

---

## 6. Suspensión, reprogramación y cancelación

### 6.1 `cat_causas_suspension`

`grupo text check in ('material','paciente','valoracion','recursos','fuerza_mayor')` · `clave text` · `texto text` · `orden` · `activa bool` · `de_fabrica bool` · `cuenta_en_indicador bool default true` · `deja_faltante text?` (uno de los faltantes de `programar_eventos`: `material`, `valoracion_otro_servicio`, `control_metabolico`, `suspender_anticoagulante`, `mas_laboratorios`, `tiempo_quirurgico`…) · `version`.
**U**(`servicio_id`, `clave`) · **U**(`id`, `servicio_id`).

Se siembra por servicio con las causas dichas en planeación (material: no llegó, el proveedor falló, llegó incompleto; paciente: no llegó en ayuno, se descompensó, no suspendió la anticoagulación, le subió la presión, se arrepintió, no se presentó; valoración: faltó la prequirúrgica, interna lo rechazó a última hora; recursos: no hubo quirófano, no hubo anestesiólogo, no hubo cama de recuperación, faltaron insumos; fuerza mayor: una urgencia la desplazó). El jefe agrega, renombra y desactiva.

**Defunción, separable:** dos caminos, y los dos quedan fuera del numerador del indicador. (a) Si se aprueba «cancelada distinta de suspendida» *(por decidir 43)*: la fecha se cierra con desenlace `cancelada` y `cirugias.cancelada_motivo = 'defuncion'`. (b) Si no: causa de fábrica `defuncion` en el grupo `paciente`, con `cuenta_en_indicador = false` y no editable. El modelo admite ambos; se construye el que se decida.

### 6.2 `suspensiones`

`cirugia_id` · `programacion_id` · `causa_id → cat_causas_suspension (id, servicio_id)` · `grupo` (copiado al registrar, para que renombrar una causa no mueva la estadística) · `detalle text?` · `faltantes text[]` · `desplazada_por_id → cirugias?` (la urgencia que la tumbó) · `paciente_preparado bool` · `registrada_en`, `registrada_por` · `corregida_en?`, `corregida_por?` (el jefe corrige la causa; lo anterior queda en la auditoría) · `resuelta_en?` (cuando se reprograma o se cancela) · `version`.
**U**(`servicio_id`, `programacion_id`): una suspensión por fecha caída. **I**(`servicio_id`, `registrada_en`) — mapa de calor · **I** parcial (`servicio_id`) donde `resuelta_en is null` — bandeja.

### 6.3 Regla de «mismo día»

`app.fn_suspender` solo acepta una programación cuya `fecha` sea **hoy o anterior** en la zona del servicio (un turno nocturno de ayer que se cae a las 02:00 sigue siendo «su día»; una de ayer sin registro se puede suspender hoy, dentro del plazo de `captura_atras_horas` o por el jefe). Para una fecha futura la función rechaza y la pantalla ofrece **mover** o **desprogramar**. Así la regla «suspendida = la que se cae el mismo día» queda en la base y no en la disciplina de quien captura.

### 6.4 Efectos de suspender

1. Programación: `desenlace = 'suspendida'`. Cirugía: `estado = 'suspendida'`, `programacion_actual_id = null`.
2. Internado: el disparador de 0152 ve que ya no hay cirugía programada y **renace «Programar cirugía»** encadenado al anterior (hereda su antigüedad; regla de 0141/0143). Si la causa tiene `deja_faltante`, la función llama a la `app.fn_condicionar_programar` existente con ese faltante: el paciente queda **condicionado** a eso, con su pendiente propio. No hay estado nuevo en el censo.
3. `cirugia_preparacion`: se borra lo palomeado. Si `paciente_preparado`, nace el pendiente «Reiniciar dieta y medicamentos suspendidos» *(por decidir 41; valor nuevo de `tipo_pendiente`)*.
4. Bandeja: `estado = 'suspendida'` con su última suspensión sin resolver. «Parpadea» si `now() − registrada_en > bandeja_parpadea_dias`, calculado al leer.
5. Reprogramar: `fn_programar` sobre la misma cirugía; crea una programación nueva con `viene_de_id` y pone `resuelta_en` a la suspensión. No se vuelve a llenar nada.

### 6.5 Egreso con cirugía pendiente *(por decidir N6)*

Disparador en el egreso de la estancia: si hay una programación `pendiente`, se cierra como `cancelada` (defunción, alta voluntaria, traslado) o `desprogramada` (alta), la cirugía pasa a `cancelada` o vuelve a `en_cola` según el caso, y se notifica al jefe. *No comprobé qué hace hoy `fn_egresar_censo` con las cirugías; vi en 0074 y 0094 una instrucción que suelta la estancia de las cirugías que no son de piso, pero no en qué operación está.*

---

## 7. Urgencias

No llevan programación. `origen = 'urgencia'`, `concertada = false`.

- `app.fn_urgencia_entro(...)`: crea la cirugía ya `en_sala` con `entrada_quirofano` (ahora, o una hora pasada dentro de `captura_atras_horas`), procedimiento en texto o del catálogo, cirujano y sala. Si el paciente no está en el censo, lo busca por NSS y agregado en la unidad o lo crea con lo mínimo (nombre, NSS, diagnóstico) *(por decidir 37)*.
- `app.fn_urgencia_registrar(...)`: la crea y la cierra en un paso, para la que se captura después *(por decidir 35)*.
- `p_desplazo uuid[]`: programaciones de hoy que tumbó; por cada una llama a `fn_suspender` con la causa de fuerza mayor y `desplazada_por_id` *(por decidir 36)*.
- Al cerrar se ofrece el ingreso a piso. `app.fn_ingresar_paciente` ya recibe `p_cirugia_id` y liga la estancia; falta **exigirlo**: cuando la vía es posquirúrgica, o se pasa la cirugía o la misma función crea una cirugía de urgencia ya realizada con el cirujano indicado, para que ningún posquirúrgico quede sin cirugía. Eso toca una función de Piso: va con prueba de regresión propia.

---

## 8. Consulta externa y lista de espera

- La solicitud es una `cirugias` con `origen = 'externa'`, `estancia_id` nulo y `solicitante_id` = el médico que la llena. El paciente se busca o se crea en `pacientes` (único por unidad con NSS y agregado; ya existe).
- Campos de planeación y dónde viven: afiliación y nombre → `pacientes`; edad → de la fecha de nacimiento o del agregado (ya se propone así en el ingreso); diagnóstico → `diagnostico_*`; valoración preoperatoria → `valoracion_preop`; prioritario o puede esperar → `prioridad_solicitada`; tipo de incapacidad y fecha de inicio → `incapacidades` (tabla existente, ligada por `cirugia_id`; «prolongada» se **calcula** con los días naturales); material → `material_texto`.
- **Quién la crea** *(por decidir 45)*: (a) `app.fn_solicitar_externa(...)` con la sesión personal del médico: es una función normal, sin nada privilegiado. (b) Si se elige el enlace público de planeación: hace falta un ámbito de acceso nuevo y una función servida desde `src/lib/servidor/privilegiado/` que **primero comprueba el enlace y deduce de él el servicio** (nunca lo recibe del cliente), con límite de intentos; el médico elegido de la lista se valida contra el personal activo de ese servicio. Es más superficie y más pruebas; por eso la recomendación es (a).
- Orden sugerido en la cola, calculado al leer (`app.cola_quirurgica()`): suspendidas por reprogramar → piso (cadera con reloj, luego estancia, luego menores de 12 y mayores de 65 *(edades por confirmar)*) → externa (riesgo de trabajo, enfermedad general, sin incapacidad); dentro de cada grupo, `prioridad_solicitada` y antigüedad. `prioridad_manual` del jefe manda sobre todo lo anterior.
- Días de espera: naturales y hábiles desde `solicitada_en`, con `app.dias_habiles_entre`. Semáforo: amarillo desde `oportunidad_amarillo_dias`, rojo desde `oportunidad_dias_habiles`.
- El día de la cirugía: «Ingresó» abre `fn_ingresar_paciente` por la vía de consulta externa con la cirugía ligada; conserva como tratante al solicitante (regla ya construida). El ambulatorio nunca tiene estancia: vive en el tablero y en la estadística *(por decidir 49 y 50)*.
- Baja de la lista: `fn_cancelar_cirugia` con motivo *(por decidir 52)*.

---

## 9. Agenda del servicio

### 9.1 Eventos capturados y eventos derivados

| Lo que se ve | Capturado en | Derivado de |
|---|---|---|
| Cirugía programada | `cirugia_programaciones` | — |
| Hora de cada cirugía, hueco libre, turno sobrecargado | — | `horario_del_turno`, `huecos` |
| Festivo, día sin quirófano | `dias_especiales` | — |
| Salas del día | `sala_patron`, `sala_excepciones` | `salas_del_dia` |
| Día hábil | — | día de la semana + festivos |
| Ausencia | `ausentismos` | — |
| «Cirujano ausente», «no es su día» | — | programación × `ausentismos` × `asignaciones_semanales` |
| Guardia del día y quién la integra | `guardias`, `guardia_asignaciones`, `guardia_rotaciones` | `guardia_del_dia`, `cobertura_guardia` |
| Guardia bajo el mínimo | — | cobertura − ausencias + suplencias |
| Suplencia de guardia | `guardia_suplencias` | — |
| Vacaciones planeadas | `vacaciones_planeadas` | — |
| Sesión, junta, curso | `eventos_servicio` | repetición semanal expandida al leer |
| Preparar para mañana, sin cierre, Rx y Hb pendientes | — | cirugías y pendientes de Piso |
| Fecha límite de oportunidad | — | `solicitada_en` + 20 días hábiles |
| Fin de seguimiento de infección | — | fecha de cirugía + 30 o 90 |
| Fin de rotación | `residentes.fin_rotacion` | — |

Nada derivado se guarda (salvo `salas_dia`, por historia).

### 9.2 Ausencias: cambios a lo construido

- **Motivo oculto a los demás.** Hoy la política `ausentismos_leer` (0016) deja leer la fila completa (tipo y nota) a todo el personal y a quirófano, y `app.cobertura_guardia` devuelve «quién falta» con su motivo. Lo decidido el 1-dic es que los demás solo vean «ausente». Cambio: la política pasa a «el jefe, o la propia persona»; para todos los demás, una función `app.ausentes(desde, hasta)` (`security definer`, servicio de la sesión) que devuelve solo persona y fechas; y `cobertura_personas` omite el motivo cuando quien pregunta no es jefe. Hay que revisar las pantallas de plantilla y de guardias que hoy lo muestran. *Lo comprobé en las migraciones; no abrí cada pantalla.*
- `suplente_id → personal?` (quién cubre) y, si se aprueba *(por decidir 57)*, `sigue_cubriendo_guardia bool`. Tipo `curso` como valor nuevo de `tipo_ausentismo` *(por decidir 53)*.
- La exclusión que impide dos ausencias traslapadas de la misma persona se conserva.

### 9.3 `eventos_servicio` y `evento_omisiones`

`tipo text check in ('sesion','junta','cocoit','curso','rotacion','otro')` · `titulo` · `inicia_en timestamptz` · `termina_en timestamptz` · `todo_el_dia bool` · `repite text check in ('no','semanal')` · `repite_hasta date?` · `visible_para text check in ('todos','jefe')` · `personal_id?` · `anulado_en?` · `version`.
**I**(`servicio_id`, `inicia_en`). `evento_omisiones` (`evento_id`, `fecha`): quita una fecha de una repetición; **U**(`servicio_id`, `evento_id`, `fecha`).

### 9.4 `guardia_suplencias`

`dia date` (día de guardia) · `guardia_id` · `suplente_id → residentes` · `suple_a_id → residentes?` · `motivo text` · `autorizada_por` (jefe) · `anulado_en?`.
**U** parcial (`servicio_id`, `dia`, `suplente_id`) donde `anulado_en is null` (un residente cubre una sola guardia por día). `app.cobertura_personas` (0174) la consulta **antes** de la rotación, que es justo el lugar que 0172 dejó previsto. El suplente cuenta como parte de esa guardia ese día para cubrir y para cerrar la entrega (0219): otra función de Piso que se toca, con su prueba de regresión.

### 9.5 `vacaciones_planeadas` y `vacaciones_bloqueos`

`vacaciones_planeadas`: `residente_id` · `ciclo text` · `numero_periodo smallint` · `desde`, `hasta` · `estado text check in ('propuesto','aprobado','cancelado')` · `origen text check in ('manual','sugerido','sorteo')` · `ausentismo_id?` (la ausencia que nace al aprobar) · `version`.
**U** parcial (`servicio_id`, `residente_id`, `ciclo`, `numero_periodo`) donde `estado <> 'cancelado'`.
`vacaciones_bloqueos`: `desde`, `hasta`, `motivo`, `grados text[]?`, `anulado_en?`.

Parámetros en `configuracion_servicio.banderas.guardias`: `minimo_presentes` 2 · `periodos_por_ciclo` 2 · `dias_habiles_por_periodo` 10 · `grado_alto_desde` (nulo = sin regla de mezcla) · `aviso_dias_adelante` 60. Regla dura única: el mínimo por guardia; **solo avisa**. El validador cuenta ausencias reales y periodos aprobados; los propuestos solo se pintan. Los médicos de base no usan estas tablas: sus periodos se capturan directo como ausencias.

### 9.6 Lectura por capas y por papel

Dos funciones, ambas con el servicio de la sesión y tope de rango:

- **`app.agenda_rango(desde, hasta, capas text[])`** (máximo 93 días): un renglón por día con lo mínimo para pintar: festivo o sin quirófano, guardia (letra y si está bajo el mínimo), número de cirugías por sala-turno con su nivel de aviso y si están publicadas, ausentes (según el papel de quien pregunta), eventos, y la lista de choques del rango.
- **`app.agenda_dia(fecha)`**: el detalle de un día: cada cirugía con hora calculada, paciente, cirujano y avisos; quién integra la guardia y quién falta; eventos; preparación pendiente.

| Papel | Cirugías | Guardias | Ausencias de otros | Las suyas | Eventos | Vacaciones planeadas | Escribe |
|---|---|---|---|---|---|---|---|
| Jefe (o suplente vigente) | todo | todo | tipo, nota, suplente | — | todos | todas | todo |
| Médico de base | todo | todo | solo «ausente» | completas | los de `visible_para = 'todos'` | no | solicitar, cerrar, orden del día *(por decidir 42)* |
| Residente | todo | todo | solo «ausente» | completas | igual | las suyas | preparación, entrada y salida, cierre, suspender *(por decidir 30, 32, 39)* |
| Computadora de quirófano | las de hoy | guardia de hoy | no | — | no | no | consumo de enfermería (bloque Administrativo) |

El papel se decide **dentro de la función** con `app.es_jefe()` y `app.personal_actual()`, no con un parámetro.

---

## 10. Estados y transiciones

### 10.1 La cirugía

```mermaid
stateDiagram-v2
    [*] --> en_cola: fn_solicitar (piso: al contestar Sí) / fn_solicitar_externa
    [*] --> en_sala: fn_urgencia_entro
    [*] --> realizada: fn_urgencia_registrar (capturada después)
    en_cola --> programada: fn_programar (jefe)
    programada --> programada: fn_mover / fn_reordenar (nueva fecha u orden)
    programada --> en_cola: fn_desprogramar (con anticipación)
    programada --> en_sala: fn_entro_a_sala
    en_sala --> programada: fn_deshacer_entrada (error de dedo, pocos minutos)
    en_sala --> realizada: fn_cerrar_cirugia (se realizó)
    programada --> realizada: fn_cerrar_cirugia (cierre directo, sin marcar entrada)
    programada --> suspendida: fn_suspender (fecha de hoy o anterior)
    en_sala --> suspendida: fn_suspender (se cayó ya dentro de sala)
    suspendida --> programada: fn_programar (reprogramar sin recapturar)
    en_cola --> cancelada: fn_cancelar_cirugia (baja con motivo)
    suspendida --> cancelada: fn_cancelar_cirugia
    programada --> cancelada: fn_cancelar_cirugia / egreso
    realizada --> [*]
    cancelada --> [*]
```

No hay regreso desde `realizada` ni desde `cancelada`. Corregir un cierre es editarlo (`fn_corregir_cierre`, con rastro), no deshacerlo.

### 10.2 Cada programación (cada fecha dada)

```mermaid
stateDiagram-v2
    [*] --> propuesta: fn_programar (servicio que colegia)
    [*] --> tentativa: fn_programar (servicio que no colegia)
    propuesta --> tentativa: fn_confirmar_propuestas (tras la junta)
    tentativa --> publicada: fn_publicar_dia
    publicada --> publicada: cambio posterior (queda marcado; nueva versión al volver a publicar)
    tentativa --> [*]: desenlace
    publicada --> [*]: desenlace
```

Desenlaces (terminales, uno por programación): `realizada` · `suspendida` (hoy o antes; lleva su `suspensiones`) · `movida` (se le dio otra fecha; la nueva apunta con `viene_de_id`) · `desprogramada` (volvió a la cola sin fecha) · `cancelada`. `cambio_tardio = true` cuando `movida` o `desprogramada` ocurren con la programación ya publicada.

### 10.3 Otros

- Suspensión: abierta → resuelta (reprogramada o cancelada).
- Vacaciones planeadas: propuesto → aprobado (crea la ausencia) → cancelado (anula la ausencia).
- Material (texto): sin pedir → pedido → confirmado / no hay; cualquier cambio es libre y queda en `programacion_cambios`.

---

## 11. Funciones principales

`Jefe` = titular o suplente vigente (`app.es_jefe()`). `Equipo` = jefe, médicos de base y residentes con sesión personal (`app.exigir_captura()`). Todas son `security definer`, toman el servicio de la sesión en su primera línea, usan clave de idempotencia donde hay reintentos y **ninguna recibe servicio ni unidad**.

### Configuración (tanda 0)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_sala_guardar(id?, nombre, orden, activa)` | Jefe | Nombre único en el servicio; no se desactiva una sala con programaciones futuras sin avisar |
| `fn_turno_configurar(turno_id, inicio, fin, activo)` | Jefe | Horas válidas; tramos de la jornada acumulada sin traslape entre sí |
| `fn_patron_marcar(sala, turno, dia_semana, prendido, desde)` | Jefe | Sala y turno del servicio y activos; jornada acumulada solo en sábado y domingo; cierra el renglón anterior con `vigente_hasta` |
| `fn_excepcion_sala(fecha, sala, turno, tipo, motivo)` | Jefe | Fecha no congelada en `salas_dia` |
| `fn_dia_especial_guardar(...)`, `fn_dia_especial_abrir(fecha, se_programa)` | Jefe | Un festivo por fecha; avisa (no impide) si ya hay cirugías ese día |
| `fn_cargar_festivos(anio)` | Jefe | Año razonable (actual −1 a +2); idempotente |
| `fn_configurar_quirofano(cambios jsonb)` | Jefe | Solo llaves conocidas y en rango (tiempo muerto 30–60, tope 1–24 h…) |

### Solicitud y programación (tanda 1)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_solicitar(pendiente_programar, procedimiento?, lado?, material?)` | Equipo | Envuelve a `fn_confirmar_programar` (0152): el pendiente es del servicio y está «listo». Crea o reutiliza la cirugía abierta de la estancia; `concertada = false`; idempotente |
| `fn_solicitud_completar(cirugia, ...)` | Equipo | Cirugía del servicio, no cerrada ni cancelada |
| `fn_programar(cirugia, fecha, sala, turno, orden?, cirujano, duracion?, avisos_vistos, version)` | **Jefe** | Cirugía `en_cola` o `suspendida`; sala y turno del servicio; cirujano activo del servicio; fecha desde hoy. **No valida** festivo, ausencia, sobrecarga ni laboratorios: los devuelve como avisos y guarda los que se mostraron. Toma el candado del hueco, crea la programación, actualiza la cirugía, **mantiene `cirugia_preparacion`** (internados), pone la estancia en «Programado» |
| `fn_mover(programacion, fecha, sala, turno, orden?)` | Jefe | Programación `pendiente`; cierra la anterior como `movida` y crea la nueva con `viene_de_id`; marca `cambio_tardio` si ya estaba publicada |
| `fn_reordenar(fecha, sala, turno, orden uuid[])` | Jefe, o Equipo en el día *(por decidir 42)* | Todas las del hueco y solo ellas |
| `fn_programacion_editar(programacion, cirujano?, duracion?, hora_manual?)` | Jefe | Igual que programar; deja `programacion_cambios` |
| `fn_desprogramar(programacion, motivo)` | Jefe | Solo fecha futura; la cirugía vuelve a `en_cola` |
| `fn_material_estado(cirugia, estado, texto?)` | Jefe | Estado válido |
| `fn_confirmar_propuestas(fecha)` | Jefe | Servicio con `colegia` |
| `fn_publicar_dia(fecha)` | Jefe | Fecha desde hoy; arma `contenido`, calcula `cambios` contra la versión anterior, marca las programaciones `publicada`, congela `salas_dia`; si nada cambió desde la última versión, no crea otra |
| Lecturas: `cola_quirurgica()`, `rejilla(desde, hasta)`, `avisos_de_programar(cirugia, fecha, sala, turno, cirujano)`, `hoja_del_dia(fecha, version?)` | Equipo (lo tentativo según *por decidir 17a*) | Servicio de la sesión; rango con tope |

### El día y el cierre (tanda 2)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_entro_a_sala(cirugia, sala?, entrada?)` | Equipo *(por decidir 30)* | Cirugía `programada` de hoy (o de ayer en turno nocturno); entrada no futura y dentro de `captura_atras_horas`; sella guardia de entrada |
| `fn_salio_de_sala(cirugia, salida?)` | Equipo | `en_sala`; salida ≥ entrada y no futura; sella quién y cuándo |
| `fn_deshacer_entrada(cirugia)` | Quien la marcó, pocos minutos; después el jefe | Sin cierre |
| `fn_cerrar_cirugia(cirugia, realizada, fue_la_planeada, procedimiento_realizado?, complicaciones[], sangrado_ml, entrada?, salida?, tipo_herida?, con_implante?, mayor?, anestesia?, material_usado?, equipo[]?, salida_operado?, clave)` | Equipo *(por decidir 32)* | Los cuatro obligatorios; si no fue la planeada, cuál se hizo; complicación `otra` con texto; horas coherentes. Idempotente por clave. Si `realizada = false`, deriva a `fn_suspender` |
| `fn_corregir_cierre(cirugia, ...)` | Quien cerró, 24 h; después el jefe | Deja rastro |
| `fn_responder_cirugia_abierta(cirugia, relevo, respuesta, causa?, motivo?, salida?)` | Residentes de la guardia que entrega (misma regla que 0219) | Motivo obligatorio en «sigue en quirófano»; hora obligatoria en «ya terminó» |
| `fn_urgencia_entro(...)`, `fn_urgencia_registrar(...)` | Equipo | §7 |
| `fn_registrar_infeccion(...)`, `fn_isq_sin_infeccion(cirugia)` | Médico tratante o jefe | Cirugía o estancia del servicio; fecha no futura |
| Lecturas: `tablero_quirofano(fecha?)`, `cirugias_sin_cierre()`, `mis_operados_en_seguimiento()` | Equipo | — |

### Suspender y cancelar (tanda 3)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_suspender(programacion, causa, detalle?, desplazada_por?, clave)` | Equipo *(por decidir 39)* | Fecha de hoy o anterior; causa activa del servicio; una por programación |
| `fn_corregir_suspension(suspension, causa, detalle?)` | Jefe | — |
| `fn_cancelar_cirugia(cirugia, motivo, nota?)` | Jefe, o el solicitante en externa *(por decidir 52)* | No realizada |
| `fn_causa_suspension_guardar(...)` | Jefe | Clave única; las de fábrica no cambian de grupo |
| Lectura: `bandeja_suspendidas()` | Equipo | — |

### Consulta externa (tanda 4) y Agenda (tandas 0 y 5)

| Función | Quién | Qué valida |
|---|---|---|
| `fn_solicitar_externa(nss, agregado, nombre, diagnostico, procedimiento?, valoracion, incapacidad?, inicio_incapacidad?, prioritario, concertada, ruta, material?, fecha_deseada?, labs_fecha?, telefono?, clave)` | Médico de base o jefe *(por decidir 45)* | NSS con verificador; busca o crea al paciente en la unidad; inicio de incapacidad no futuro |
| `agenda_rango(...)`, `agenda_dia(...)`, `ausentes(...)` | Equipo | §9.6 |
| `fn_ausencia_guardar(...)` (reemplaza la escritura directa de hoy) | Jefe | Sin traslape; **avisa** (no impide) si deja una guardia bajo el mínimo o si el médico tiene cirugías programadas en el periodo |
| `fn_evento_guardar(...)`, `fn_evento_omitir(evento, fecha)` | Jefe o delegado *(por decidir 56)* | Fin ≥ inicio |
| `fn_guardia_suplencia(dia, guardia, suplente, suple_a?, motivo)` | Jefe | El suplente es residente activo de **otra** guardia ese día y no está ausente |
| `fn_vacaciones_proponer(...)`, `fn_vacaciones_aprobar(id)`, `fn_vacaciones_cancelar(id)` | Jefe | Dentro del tiempo del residente en el servicio; fuera de bloqueos (avisa); al aprobar crea la ausencia |
| `cobertura_resumen(desde, hasta)` | Jefe | Versión ligera de cobertura (día, guardia, presentes, mínimo), tope de 400 días |

### Tareas programadas (todas servicio por servicio, atrapando el error de cada uno)

`congelar_dias_quirurgicos` (diaria) · `evaluar_avisos_quirofano` (cada 15 min: sin cierre a 24 h, bandeja vieja, laboratorios por vencer con paciente programado, material sin confirmar, programación de mañana sin publicar, ausencia a una quincena). Los avisos usan `notificaciones` con su `clave_dedupe` por servicio (ya existe), así que no se repiten.

---

## 12. Políticas, privilegios y guardas

- **Lectura:** todas las tablas nuevas, `select` para `authenticated` con `servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe','personal','quirofano')`, salvo: `vacaciones_planeadas` y `vacaciones_bloqueos` (jefe, y el residente las suyas); `eventos_servicio` con `visible_para = 'jefe'` (solo jefe); `ausentismos` (jefe y la propia persona, §9.2); `programacion_publicaciones.contenido` (misma regla que la programación).
- **Escritura:** ningún `insert`, `update` ni `delete` para `authenticated`; solo funciones. `service_role` no borra (guarda 11) y no recibe funciones nuevas en estas tandas.
- **Ámbito `quirofano`** (la computadora de la sala): lectura de la programación de hoy y de la hoja; nada más hasta el módulo de enfermería.
- **QR y enlace de proveedor** (tandas 7 y 6): por `privado.tokens_recurso` (ya existe, con tipos `cierre_cirugia` y `confirmacion_proveedor`). La función del servidor va en `src/lib/servidor/privilegiado/`, **sin identificadores libres**: recibe solo el token, comprueba vigencia e intentos, y de él deduce cirugía y servicio.
- **Piso restrictivo:** si para entonces ya existe la política restrictiva uniforme por unidad que propone la auditoría (§6, punto 1), las tablas nuevas la llevan desde su migración.
- **Realtime:** no hace falta en estas tandas; la rejilla y el tablero se revalidan al escribir. Si se pide «ver moverse» el tablero, se publica solo `cirugia_programaciones`.
- **Nada de `"use cache"`, `cacheTag` ni `unstable_cache`** en las lecturas de la Agenda, la cola o el tablero.

---

## 13. Encaje con Piso, punto por punto

| Lo que Piso lee hoy | Cómo lo mantiene este modelo | ¿Se toca código de Piso? |
|---|---|---|
| `cirugias.estado = 'programada'` para permitir «Programado» (`fn_cambiar_estado`, 0047) y para cerrar «Programar» (`programar_hecho`, 0152) | `fn_programar` deja ese estado | No. `programar_hecho` debe contar también `en_sala`: un `create or replace` chico |
| `cirugia_preparacion.fecha_cirugia` en «Hoy en el piso» (cirugías de hoy, preparar para mañana) y en el censo | `fn_programar`, `fn_mover`, `fn_desprogramar` y `fn_suspender` la mantienen igual a la programación vigente (borrando lo palomeado si cambia, como hoy) | No en las tandas 1–3. Después se re-apuntan las lecturas y se quita la columna |
| `estado = 'realizada'` + `entrada_quirofano` / `salida_quirofano` en «Cirugías realizadas» y en el conteo por guardia (0090, 0139) | El cierre llena lo mismo | No |
| `estado = 'suspendida'` con `actualizado_en` de la guardia, para contar suspendidas de hoy | Sigue funcionando; conviene re-apuntarlo a `suspensiones.registrada_en` porque `actualizado_en` cambia con cualquier edición | Un `create or replace` de la lectura, tanda 3 |
| Disparadores sobre `cirugias` (Rx de control 0139, «Programar» 0152) | Se disparan igual: escuchan `estado` y `estancia_id` | No |
| `app.cirugia_hb_control` (0094) | El cierre llena `mayor_medico`, `sangrado_ml` y el procedimiento realizado | No |
| `app.fn_salida_operado` (0047) | El cierre la llama si se elige ahí la salida | No |
| `app.fn_ingresar_paciente` con `p_cirugia_id` (0046, 0074) | Se usa para externa y urgencia; se le agrega la exigencia de §7 | **Sí** (regresión) |
| `app.fn_entregar_guardia` y `app.estado_entrega` (0219–0220) | Se les agrega el requisito de responder cirugías abiertas y el conteo de suplentes | **Sí** (regresión) |
| `app.cobertura_personas` / `cobertura_guardia` (0174) | Suplencias antes de la rotación; motivo solo para el jefe | **Sí** (regresión) |
| Política `ausentismos_leer` y la escritura directa de ausencias por el jefe | Lectura restringida; escritura por función | **Sí** (pantallas de plantilla y guardias) |
| `app.fn_preparar_cirugia` | Se retira | **Sí**: una llamada en `src/lib/datos/censo/operaciones.ts` y donde se use |
| Tarjeta «Programación» del tablero (`app.programacion_servicio`, 0156) | Sin cambio; el renglón «listo» ahora lleva a Quirófano (`rutaProgramar` ya es el gancho) | Solo la ruta |

Todo lo marcado **Sí** va en una migración propia, con su prueba de regresión, y lo revisa quien cuida Piso.

Una observación de limpieza que no es de este bloque pero estorba: `app.programacion_servicio` (0156) y `app.dia_de_guardia` (0174) usan la hora de Mérida escrita. Lo nuevo no debe llamarlas para «hoy»; debe usar las funciones que reciben el servicio. Para la guardia de entrada se propone `app.dia_de_guardia_del_servicio(servicio, instante)`, que por ahora delega en la existente.

---

## 14. De dónde sale cada indicador (en palabras)

Todos se calculan **para el servicio de la sesión**, por mes según el corte configurado, con el día estadístico de 0 a 24 h en la zona del servicio. Se muestran numerador y denominador junto al porcentaje, y el acumulado es suma de numeradores entre suma de denominadores. Las fórmulas son las de las fichas; donde se adapta al servicio se dice. **Cada una debe revisarla la sesión auditora de indicadores contra el manual antes de construirse.**

**Uso del tiempo de quirófano en días hábiles — CAISN 09 / CUMAE 15.**
*Numerador:* por cada cirugía con entrada y salida de sala reales (cualquier origen, urgencias incluidas, hecha en una sala del servicio) cuyo día estadístico sea hábil dentro del mes: los minutos entre entrada y salida, recortados a la ventana de 08:00 a 20:00 de ese día, más 20 minutos de limpieza (regla de «cuatro tiempos» del manual de segundo nivel; con inicio y fin de cirugía sería inicio menos 30 hasta fin más 20, o fin menos inicio más 50 en tercer nivel). Se descartan las de tiempo negativo; las de salida tardía entran, pero se cuentan aparte para poder verlas.
*Denominador:* de `salas_dia`, las salas-turno del servicio en días hábiles del mes cuyo horario cae en la ventana, a 6 horas cada una.
*Adaptación:* el manual divide entre todas las salas del hospital; aquí, entre las asignadas al servicio. *Por confirmar con la auditora:* si con solo horas de sala (pregunta 29, opción a) vale la regla de «+20» también en tercer nivel.

**Uso de quirófano en fin de semana — CUMAE 13.** La misma cuenta con las cirugías y las salas-turno de sábados y domingos (aunque sean festivos, así lo dice la ficha). Sin salas-turno en fin de semana, el indicador se muestra «no aplica», no cero.

**Cirugías por sala — CUMAE 12.** *Numerador:* cirugías `realizada` con fecha de realización en el mes. *Denominador:* número de **salas** distintas del servicio que tuvieron al menos una sala-turno en `salas_dia` ese mes (sala física, no sala-turno: la meta de 55 al mes sugiere eso). *Por confirmar:* la ficha no dice si dos turnos cuentan como una sala o dos.

**Oportunidad quirúrgica a 20 días hábiles — CAISN 11 / CUMAE 11.**
*Denominador:* cirugías con `origen` distinto de urgencia cuya `solicitada_en` cae en el mes y que no fueron canceladas por un motivo ajeno al servicio (por confirmar qué cancelaciones se excluyen). En tercer nivel además solo las `concertada = false`, y se cuentan **pacientes** distintos, no cirugías.
*Numerador:* de esas, las `realizada` cuyos días hábiles entre la fecha de solicitud y la fecha de realización (`dias_habiles_entre`) son 20 o menos. Las reprogramaciones y suspensiones no reinician la cuenta: siempre se mide de la solicitud a la realización.
*Detalle a mostrar:* el mes solo queda firme unos 20 días hábiles después; antes se enseña «provisional» y cuántas solicitudes siguen sin operar.

**Suspensión de cirugías electivas — CUMAE 14.**
*Denominador:* programaciones (cada fecha dada cuenta una) de cirugías no urgentes cuya `fecha` cae en el mes y cuyo desenlace es `realizada` o `suspendida`, es decir, las que **llegaron a su día**. Las `movida` y `desprogramada` no entran: se reportan aparte como reprogramaciones, separando las de `cambio_tardio`.
*Numerador:* de esas, las `suspendida` cuya causa tiene `cuenta_en_indicador = true`. Fuera quedan las de defunción, por cualquiera de los dos caminos de §6.1.
*Desgloses:* por grupo de causa, por causa, por día (mapa de calor), por cirujano programado.

**Infección de sitio quirúrgico en cirugía limpia — IN_AAS 02.**
*Denominador:* cirugías `realizada` del mes con `tipo_herida` limpia o limpia con implante.
*Numerador:* de **esas mismas cirugías**, las que tienen un renglón en `infecciones` de tipo sitio quirúrgico, no anulado y no adquirido en otra unidad, detectado dentro de su plazo (30 días, 90 con implante). La infección se atribuye al **mes de la cirugía**; el mes se marca «en seguimiento» hasta que venza el plazo de su última cirugía.
*Es vigilancia interna:* la cifra oficial la confirma epidemiología y, si el jefe la quiere al lado, se anota a mano.

**Infecciones por 1,000 días estancia — IN_AAS 01.** *Numerador:* renglones de `infecciones` (todos los tipos) con `detectada_el` en el mes, no anulados ni de otra unidad. *Denominador:* días estancia del mes (de Piso). Este bloque solo aporta el enlace de la infección de sitio quirúrgico con su cirugía.

**Propios del servicio (no son del manual):** cirugías por cirujano (`cirujano_id`), suspensiones por cirujano programado, minutos de sala por cirujano (solo con salida real, separando las tardías), solicitudes por médico solicitante y por tipo de incapacidad, días de espera de la lista, porcentaje de caderas operadas en menos de 48 h desde la llegada a urgencias (llegada de la estancia contra `entrada_quirofano`), resumen semanal (hechas + suspendidas + movidas = programadas).

---

## 15. Riesgos de rendimiento

| Riesgo | Por qué | Cómo se acota |
|---|---|---|
| **Lectura de la Agenda por rango** | Junta siete fuentes; la vista de mes pide 42 días | Una sola llamada (`agenda_rango`) con carga ligera por día y el detalle aparte (`agenda_dia`); tope de 93 días; índices por (`servicio_id`, `fecha`) en programaciones, días especiales y excepciones; `ausentismos_servicio` ya existe. Objetivo: menos de 300 ms en la base con los datos de demostración |
| Guardias día por día | `cobertura_guardia` devuelve nombre por nombre y se llamaría 42 veces | En el rango solo letra y conteo, calculados con una serie de fechas contra la rotación; nombres solo en el detalle del día |
| Funciones de sesión repetidas | Ya medido en Piso (0190): `app.jefe()` y `app.sesion()` llamadas miles de veces dentro de lecturas con subconsultas | En cada lectura nueva, resolver servicio y papel **una vez** al inicio y filtrar por la variable; evitar subconsultas por renglón que vuelvan a pasar por la RLS |
| Hora calculada por hueco | Se recalcula al leer | Un hueco tiene 1 a 4 cirugías; una semana, decenas. Se calcula con una función de ventana sobre el rango, no hueco por hueco |
| Repetición semanal de eventos | Expandir al leer | `generate_series` acotado al rango pedido y a `repite_hasta` |
| Cola con orden calculado | Reloj de cadera, estancia y edad por renglón | La cola del servicio son decenas de renglones; se calcula al leer. Si creciera (lista de espera de externa de cientos), paginar la parte de externa |
| Indicadores mensuales | Recorren cirugías y `salas_dia` de un mes | Índice (`servicio_id`, `entrada_quirofano`); cientos de filas por mes. Nada de vistas materializadas (no admiten RLS); si hiciera falta guardar un cálculo, tabla normal con sus dos columnas |
| Candado del hueco | Dos jefes (titular y suplente) programando a la vez | Candado por hueco, no por día: no se estorban en salas distintas |
| Tareas programadas | Una unidad con un dato roto detiene a las demás | Recorrer servicio por servicio y atrapar el error de cada uno |

Antes de dar por buena la Agenda se mide con la siembra de demostración ampliada (un mes de programación, 20 residentes, 10 médicos) y con dos unidades en la misma base.

---

## 16. Cómo se probaría

Tres capas, como en el resto del proyecto: pruebas SQL (`supabase/tests/`, cada archivo con **dos unidades**), pruebas de dominio en TypeScript para los espejos (hora calculada, festivos, días hábiles) y pruebas de pantalla. `scripts/bd-reloj.sh` ya permite mover el reloj de la base local.

### 16.1 Casos límite obligatorios

| Caso | Qué se comprueba |
|---|---|
| **Medianoche** | Entrada 23:40, salida 00:50: una sola cirugía; día estadístico por la entrada; guardia de la víspera; el recorte a 08:00–20:00 da cero minutos y no un número negativo |
| **Cruza las 07:00** | Entrada 04:00, salida 08:30: pertenece a la guardia que entró el día anterior; la entrega de las 07:00 la pide como «en curso»; no se cuenta dos veces |
| **Pasa el tope** | Entrada 00:10 sin salida: a las 06:09 «En quirófano», a las 06:11 «Sin cierre registrado» y nace el pendiente una sola vez |
| **Salida capturada después** | Se marca tardía con quién y cuándo; entra a duraciones solo en el grupo «tardías» |
| **Cambio de turno** | Última del matutino termina 13:50 con 45 min de tiempo muerto: aviso de que entra en el cambio; la primera del vespertino no se mueve |
| **Turno nocturno** | Programada el martes en nocturno, entra miércoles 01:00: su «día de programación» es martes; suspenderla el miércoles a las 02:00 es suspensión, no reprogramación |
| **Jornada acumulada** | Sábado con tres tramos; el patrón no admite un tramo de jornada acumulada en martes |
| **Festivo** | 16-sep-2026 (miércoles): no se ofrece para programar; con «abrir el día» sí; no cuenta como día hábil en los 20 días; una urgencia de ese día no suma al uso de salas en días hábiles |
| **Festivo en fin de semana** | 10-may-2026 (domingo) con jornada acumulada activa: gana el festivo |
| **Semana Santa** | 2026: 2, 3 y 4 de abril; 2027: 25, 26 y 27 de marzo |
| **Fin de mes** | Solicitud del 30 de enero operada el 20 de febrero: cuenta en enero por su solicitud; programación del 31 con cierre el 1.º: la suspensión se cuenta por la fecha programada |
| **Fin de año** | Días hábiles del 22-dic al 8-ene cruzando 25-dic y 1-ene; cargar festivos del año siguiente sin duplicar; semana que parte el año en la Agenda |
| **Corte de mes configurable** | Corte del 26 al 25: una cirugía del 26 cae en el mes siguiente |
| **Dos personas a la vez** | Dos `fn_programar` al mismo hueco: órdenes 1 y 2; dos a la misma cirugía: una falla con mensaje claro (guion de concurrencia como los de `supabase/tests/concurrencia_*.sh`) |
| **Reintentos** | Misma clave de idempotencia en «Sí», en «Entró a quirófano», en el cierre y en suspender: un solo efecto |
| **Mover y reiniciar** | Mover la fecha borra lo palomeado de preparación; `fecha_cirugia` siempre igual a la programación vigente (prueba de invariante) |
| **Suspender y renacer** | Suspender por valoración: renace «Programar» con su antigüedad original y condicionado a la valoración |
| **Defunción** | Egreso por defunción con cirugía programada: fuera del numerador de suspensión |
| **Config cambia después** | Quitar una sala del patrón hoy no cambia `salas_dia` ni el indicador del mes pasado |
| **Publicar** | Versión 1; cambio; versión 2 con la diferencia; publicar sin cambios no crea versión 3 |
| **Zona horaria** | Un servicio sembrado con otra zona: «hoy», el día de programación y el día estadístico salen de **su** zona (prueba que hoy fallaría en cualquier función que use la hora de Mérida escrita) |

### 16.2 Dos unidades (en cada archivo de pruebas)

Para cada tabla nueva: la sesión de la unidad A lee cero filas de B y no afecta ninguna. Para cada función nueva que reciba un identificador: llamarla desde A con identificadores de B (cirugía, sala, turno, cirujano, programación, causa, residente, guardia) debe fallar o devolver vacío y **no dejar rastro** en la bitácora de B. Casos mezclados: cirugía propia con sala ajena; programación propia con cirujano ajeno; suspensión propia con causa ajena. Mismo nombre de sala, misma fecha de festivo y misma clave de idempotencia en A y en B conviven sin chocar. La Agenda de A no trae ni el conteo de B.

### 16.3 Guardas y regresión

- Las guardas 17, 18 y 19 deben pasar sin agregar excepciones; la 12 obliga a declarar quién ejecuta cada función nueva.
- Todas las pruebas SQL de Piso que ya existen deben pasar **sin cambiar lo que comprueban**; donde se toque una función de Piso (§13), la prueba nueva va junto.
- Prueba de humo de la frontera (`scripts/verificar-frontera.mjs` ya existe): la hoja del día y la publicación no deben introducir exportaciones ni llamadas hacia fuera. *No comprobé qué revisa exactamente ese guion.*
- Siembra de demostración ampliada (un mes de programación con suspensiones, una urgencia nocturna y una cirugía sin cierre) para que el jefe pruebe «en un servicio caótico».

---

## 17. Lo que no comprobé y lo que queda abierto en lo técnico

- **No se ejecutó nada.** Los nombres de funciones existentes y lo que hacen salen de leer las migraciones citadas; no de correrlas.
- Leí `app.fn_ingresar_paciente` solo en la parte que liga la cirugía (0046) y no su versión vigente completa; tampoco `fn_egresar_censo` respecto a cirugías.
- `app.es_jefe()` se da por bueno para «titular o suplente vigente» porque así lo describe 0156; no leí `app.jefe()`.
- No abrí las pantallas de plantilla, guardias ni la de días quirúrgicos por médico; sé que las tablas y funciones existen.
- No medí ninguna lectura; los objetivos de tiempo son metas, no resultados.
- El catálogo exacto de tipo de herida, las edades de «niño» y «adulto mayor» para el orden sugerido, y el umbral de «salida tardía» son valores propuestos por confirmar.
- Si llega la política restrictiva por unidad o el doble candado en el token que propone la auditoría de varias unidades, estas tablas los adoptan; aquí no se diseñan.
- Material con claves, contratos y proveedor se dejan como en `MODELO-DE-DATOS.md` §5 hasta ver los Exceles; lo único que este documento fija es que el texto libre de hoy se convierte en renglones «fuera de catálogo» sin recaptura.
