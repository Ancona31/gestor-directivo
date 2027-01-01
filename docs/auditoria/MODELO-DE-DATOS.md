# Modelo de datos — esquema de Supabase

Parte 2 de la [auditoría](./AUDITORIA.md). Es el diseño que se convierte en migraciones en la Fase 0. Los nombres van en español, `snake_case`, plural para tablas.

## 0. Convenciones (aplican a todas las tablas salvo que se indique)

| Elemento | Regla |
|---|---|
| Llave primaria | `id uuid default gen_random_uuid()` |
| Tenencia | `unidad_id uuid not null → unidades`, `servicio_id uuid not null → servicios` (Parte XI §11.4). Índice compuesto que empieza por `servicio_id` en toda tabla consultada por listado. |
| Tiempo | `timestamptz` siempre. Fechas de calendario se derivan con `app.fecha_merida(ts)` = `(ts at time zone 'America/Merida')::date`. |
| Autoría | `creado_en`, `creado_por_sesion uuid` (= `auth.uid()`), `creado_por uuid → personal` (nombre declarado), y lo mismo para `actualizado_*`. Se llenan por disparador, no por el cliente. |
| Concurrencia | `version int not null default 1` en tablas editables; disparador la incrementa; las actualizaciones llevan `where version = $leída`. |
| Borrado | No hay `delete` desde la app. Lo que "se quita" lleva `anulado_en` + motivo. |
| Enumerados | Tipos `enum` de Postgres para estados cerrados; catálogos en tabla cuando el jefe puede editarlos. |
| Esquemas | `public` (expuesto por la API, todo con RLS) · `privado` (tokens y secretos; **no** expuesto) · `auditoria` (solo inserción) · `app` (funciones auxiliares). |
| Extensiones | `pgcrypto`, `pg_trgm`, `unaccent`, `btree_gist`, `pg_cron`. |

Notación: `?` = admite nulo · `→` = llave foránea · **U** = único · **I** = índice.

Dueño: **F0** Cimiento/maestro · **A** Censo · **B** Quirúrgico+Material · **C** Administrativo · **D** Indicadores. Las tablas F0 solo las altera el maestro.

---

## 1. Núcleo organizacional y configuración (F0)

**`unidades`** — `nombre`, `clues?`, `nivel_atencion smallint` (2), `zona_horaria text default 'America/Merida'`.

**`servicios`** — `unidad_id →`, `nombre`, `clave text` · U(`unidad_id`,`clave`).

**`configuracion_servicio`** — una fila vigente por servicio.
`servicio_id` PK · `umbrales jsonb` (todos los de §11.3) · `quirofano jsonb` (turnos, tiempo muerto, cirugías por turno) · `turnos_atencion jsonb` (días, horario, cupo, texto de la tele) · `membrete jsonb` (color, logo, nombre, responsable) · `banderas jsonb` (reloj de metas, proyecciones, caducidad de sesiones) · `version int`.
Validada con un `check` de estructura y con el mismo esquema Zod en la app.

**`configuracion_historial`** — copia inmutable de cada versión: `servicio_id`, `version`, `contenido jsonb`, `vigente_desde`, `vigente_hasta?`, `cambiada_por`. Los snapshots apuntan a la versión vigente (por qué un paciente estaba en rojo ese día).

**`personal`** — sustituye a `medicos` (H-35). Solo la identidad común (residentes aparte, 0171–0175, decisión del 30-nov):
`tipo enum('jefe','medico_base','residente')` · `nombre_completo` · `activo bool` · `auth_user_id uuid? → auth.users` (jefe o suplente) · `requiere_segundo_factor` · `telegram_usuario?`. Es lo que usan enlaces, dispositivos, PIN, sesiones, auditoría y todas las llaves "quién capturó". U(`id`,`servicio_id`,`tipo`) · I(`servicio_id`,`activo`,`tipo`).

**`medicos_base`** (1:1, `personal_id` PK) — `matricula` (obligatoria) · `turno?` · `orden_rol?` (lugar en el rol de tratante; nulo = fuera del rol; U diferible por servicio). Llave a `personal(id, servicio_id, tipo)` con `tipo = 'medico_base'` fijo.

**`residentes`** (1:1, `personal_id` PK) — `matricula?` · `grado?` (R1–R8) · `rotante bool` · `fin_rotacion?` (último día con acceso). Llave a `personal(id, servicio_id, tipo)` con `tipo = 'residente'` fijo.
Disparador diferido: un médico de base tiene exactamente su fila en `medicos_base` y ninguna en `residentes`, y al revés; el jefe, ninguna. Matrícula única en la unidad entre las dos tablas. Altas por `app.fn_alta_medico_base` / `app.fn_alta_residente`.

**Guardias de residentes** (0172–0174) — `guardias` (catálogo del servicio; se desactivan, no se borran) · `guardia_asignaciones` (residente → guardia con `desde`/`hasta`; una vigente a la vez; obligatoria al dar de alta) · `guardia_rotaciones` (`desde` = fecha de arranque, `orden uuid[]`; una guardia por día de 07:00 a 07:00, en orden fijo y sin saltar). Respuesta única: `app.guardia_en(instante)` (guardia y residentes que cubren, quién falta por ausencia, y el relevo: cuál entrega y cuál recibe). Sin ajustes a mano por fecha (decisión del dueño).

**Catálogos**
- **`cat_diagnosticos`** — `cie10 text` PK, `descripcion`, `sinonimos text[]`, `busqueda tsvector` (generada, sin acentos), `region_anatomica?`. Índices GIN sobre `busqueda` y trigramas. Global (sin `servicio_id`).
- **`cat_procedimientos`** — `servicio_id`, `nombre`, `sinonimos text[]`, `cie9mc?`, `region_anatomica enum(...)`, `complejidad enum('menor','mayor','alta')`, `duracion_estimada_min?`, `activo`. Editable por el jefe.
- **`estancia_esperada`** — `servicio_id`, `cie10_prefijo`, `dias int` · U(`servicio_id`,`cie10_prefijo`). Sin fila → 7 días.
- **`metas_tiempo`** — reloj de cadera generalizado: `servicio_id`, `nombre`, `cie10_prefijos text[]`, `horas_amarillo`, `horas_rojo`, `activo`.
- **`cat_servicios_interconsulta`** — `servicio_id`, `nombre`.

---

## 2. Acceso, sesiones y auditoría (F0) — entidad frontera

**`privado.enlaces_acceso`** — el "enlace secreto" de §11.2.
`servicio_id`, `ambito enum('personal','quirofano','kiosko','pantalla')`, `token_hash bytea` (SHA-256; el token en claro solo se muestra al crearlo), `creado_en`, `revocado_en?` · U parcial(`servicio_id`,`ambito`) donde `revocado_en is null`.

**`sesiones_dispositivo`** — una fila por dispositivo que canjeó un enlace.
`id uuid` PK = `auth.users.id` de la sesión anónima · `servicio_id`, `unidad_id`, `ambito`, `enlace_id → privado.enlaces_acceso` · `personal_declarado_id? → personal` · `navegador text`, `ip inet`, `etiqueta?` · `creado_en`, `ultimo_uso_en`, `revocada_en?`.
I(`servicio_id`) donde `revocada_en is null`. Regenerar un enlace revoca en cascada sus sesiones (disparador).

**`privado.tokens_recurso`** — QR de cirugía y enlace de proveedor.
`tipo enum('cierre_cirugia','confirmacion_proveedor')`, `recurso_id uuid`, `token_hash bytea` U, `expira_en?`, `consumido_en?`, `intentos int`.

**`privado.limites_intentos`** — freno de fuerza bruta para funciones públicas: `clave text` (hash de IP/dispositivo + función), `ventana timestamptz`, `conteo int`.

**`auditoria.cambios`** — bitácora genérica por disparador en toda tabla de negocio.
`id bigint identity`, `ocurrido_en`, `unidad_id`, `servicio_id`, `tabla`, `registro_id uuid`, `operacion char(1)`, `antes jsonb?`, `despues jsonb?`, `campos text[]`, `sesion_id uuid?`, `personal_declarado_id uuid?`, `navegador?`, `ip inet?`, `hash_previo bytea`, `hash bytea`.
I(`tabla`,`registro_id`,`ocurrido_en`) · I(`servicio_id`,`ocurrido_en`). Solo `insert` (por función `security definer`); `update`/`delete` revocados y bloqueados por disparador.

**`auditoria.lecturas`** — apertura de objetos sensibles (H-50): `ocurrido_en`, `sesion_id`, `personal_declarado_id?`, `objeto_tipo`, `objeto_id`, `accion enum('ver','exportar','reimprimir')`.

**`privado.registro_cambios`** — la libreta (1546): qué clase de cosa cambió, para que una pantalla lea solo lo que cambió. Diseño: `docs/propuestas/fase-3-registro-de-cambios.md`.
`unidad_id`, `servicio_id`, `alcance` (servicio, hospital, empresa, persona), `empresa_id?`, `clase`, `sujeto uuid`, `dia?`, `tx xid8`, `creado_en`. Nunca nombres, textos ni valores. Un día. La sesión solo pregunta con `app.cambios_desde(cursor)`; se anota con `app.anotar` o, en cada tabla de `public`, con los disparadores `anotar_*` (1547). Si el `sujeto` es el servicio, cambió algo de toda esa clase. Qué anota cada tabla, y cuáles no y por qué: `supabase/tests/1547_cada_tabla_anota.sql`.

**`privado.registro_estado`** — por servicio: `epoca`, `en_pausa`, `borrado_hasta`. `select app.pausar_registro(<servicio>)` deja de anotar y hace que **todo su hospital** lea completo, porque los servicios comparten Quirófano; con `false` se reanuda. Después de restaurar un respaldo: `select app.cambiar_epoca_del_registro()`.

**`privado.lectura_por_cambios`** — interruptor por servicio y módulo (1550): encendido, la pantalla pregunta qué cambió en vez de releer todo. Se mueve con `select app.leer_por_cambios(<servicio>, 'piso', true)`; Quirófano cambia en todo el hospital. La sesión lee sus canales y módulos con `app.cambios_de_la_sesion()`. Al confirmar sale un aviso por grupo en `cambios:servicio:…`, `cambios:hospital:…` o `cambios:empresa:…`, solo con ids.

### Funciones auxiliares de RLS (`app.*`)

```sql
-- Contexto de la petición; "stable" + envuelto en (select ...) para evaluarse una vez por consulta
app.sesion()            -- fila vigente de sesiones_dispositivo para auth.uid(), o nula
app.servicio_id()       -- del dispositivo, o del jefe autenticado
app.ambito()            -- 'personal' | 'quirofano' | 'kiosko' | 'pantalla' | 'jefe'
app.es_jefe()           -- auth.uid() ligado a personal.tipo='jefe' del servicio
app.personal_declarado()-- nombre elegido en este dispositivo
```

---

## 3. Mensajería (F0) — entidad frontera con el worker

**`notificaciones`** — lo que se ve dentro de la app.
`servicio_id`, `destinatario_id? → personal` (nulo = jefe del servicio), `tipo text`, `severidad enum('info','atencion','urgente')`, `titulo`, `cuerpo`, `recurso_tipo?`, `recurso_id?`, `clave_dedupe text`, `leida_en?`, `resuelta_en?`.
U(`servicio_id`,`clave_dedupe`): la misma alerta no se duplica aunque el cron corra 100 veces.

**`mensajes_salientes`** — outbox hacia Telegram y correo.
`servicio_id`, `canal enum('telegram','correo')`, `destinatario_tipo enum('personal','paciente','proveedor')`, `destinatario_id uuid`, `plantilla text`, `variables jsonb`, `estado enum('pendiente','enviando','enviado','fallido','cancelado')`, `intentos smallint`, `proximo_intento_en`, `tomado_en?`, `enviado_en?`, `error?`, `clave_idempotencia text` U, `notificacion_id?`.
I parcial(`proximo_intento_en`) donde `estado='pendiente'`.
El worker toma lotes con `for update skip locked`. **El worker solo tiene permisos sobre esta tabla, `telegram_vinculos`, `telegram_entrantes` y dos funciones de consulta**; no tiene la clave de servicio general.
`variables` nunca lleva diagnóstico ni datos clínicos: las plantillas admitidas están en una lista cerrada con sus campos.

**`telegram_vinculos`** — `chat_id bigint` PK, `tipo enum('personal','paciente')`, `personal_id?`, `paciente_id?`, `consentimiento_en`, `vinculado_en`, `revocado_en?`. `check` de que exactamente uno de los dos IDs existe.

**`telegram_entrantes`** — registro mínimo para depurar y limitar abuso: `chat_id`, `recibido_en`, `comando`, `resultado`. Sin texto libre del paciente.

**`archivos`** — índice de todo lo que vive en Storage.
`servicio_id`, `bucket`, `ruta`, `tipo enum('cartilla','hoja_consumo','documento_conflicto','pdf_snapshot','pdf_reporte','respaldo','importacion','otro')`, `mime`, `bytes`, `sha256 bytea`, `recurso_tipo?`, `recurso_id?`, `caduca_en?` (cartillas: 30 días).
Buckets privados: `evidencia`, `snapshots`, `temporal`, `respaldos`.

---

## 4. Clínico (A)

**`pacientes`** — la persona. Entidad frontera; la define F0, la opera A.
`unidad_id` (un paciente pertenece a una unidad; no se comparte entre unidades) · `nss char(11)?` · `agregado text?` · `curp char(18)?` · `nombre_completo` · `nombre_busqueda` (generada: sin acentos, mayúsculas) · `sexo enum('M','F')?` · `fecha_nacimiento date?` · `alergias text[]` · `sin_alergias_conocidas bool` · `tipo_sangre?` · `telefono?` · `provisional bool` (sin afiliación al ingreso) · `fusionado_en_id? → pacientes`.
U parcial(`unidad_id`,`nss`,`agregado`) donde `nss` no nulo y no fusionado · I trigramas(`nombre_busqueda`) · I(`unidad_id`,`curp`).
`check` del dígito verificador del NSS.

**`estancias`** — cada internamiento; el censo es `where egreso_en is null`.
`paciente_id →` · `cama text` · `origen enum('urgencias','consulta_externa','traslado','reingreso')` · `ingreso_en timestamptz` · `edad_al_ingreso smallint` · `diagnostico_cie10 → cat_diagnosticos?` · `diagnostico_texto?` · `comorbilidades text[]` · `anticoagulante bool` + `anticoagulante_detalle?` · `grave bool` + `grave_motivo?` + `grave_desde?` · `estado enum('recien_ingresado','listo_para_programar','programado','en_evolucion','listo_para_alta','alta_demorada')` · `estado_desde` · `estado_motivo?` · `estado_manual bool` (H-07) · `hb_ultima numeric(4,1)?` + `hb_ultima_en?` (desnormalizado por disparador para la columna del censo) · `reingreso_de_id? → estancias` · `reingreso_dias?` · `egreso_en?` · `egreso_tipo enum('alta','traslado','defuncion','alta_voluntaria')?` · `egreso_deshecho_hasta?` · `version`.
U parcial(`paciente_id`) donde `egreso_en is null` (una estancia activa por persona) · I(`servicio_id`) donde `egreso_en is null` · I(`servicio_id`,`ingreso_en`) · I(`servicio_id`,`egreso_en`).
La cama duplicada entre activos es **advertencia**, no restricción (los cambios de cama se cruzan).
El número de paciente (1, 2, 3…) es de presentación: se calcula al ordenar, no se guarda.

**`estancia_estados`** — historial con fechas: `estancia_id`, `estado`, `motivo?`, `desde`, `hasta?`, `manual bool`. De aquí salen días en "alta demorada" y las alertas por tiempo en estado.

**`laboratorios`** — `estancia_id`, `tomado_en`, `contexto enum('prequirurgico','posquirurgico','control')`, `hb numeric(4,1)?`, `tp_seg?`, `inr?`, `ttpa_seg?`, `plaquetas int?`, `coagulacion_normal bool?` (el "un toque" de E-07), `cirugia_id?`. I(`estancia_id`,`tomado_en desc`).

**`pendientes`** — `estancia_id`, `tipo enum('labs_prequirurgicos','ecg','rx_torax','valoracion_prequirurgica','control_hb','interconsulta','manual')`, `descripcion?`, `origen enum('regla','manual')`, `regla_clave?`, `vence_en?`, `estado enum('abierto','resuelto','cancelado')`, `resuelto_en?`, `interconsulta_id?`.
U parcial(`estancia_id`,`regla_clave`) donde `origen='regla'` → las reglas son idempotentes · I(`estancia_id`) donde `estado='abierto'`.

**`interconsultas`** — `estancia_id`, `servicio_destino_id → cat_servicios_interconsulta`, `motivo`, `es_valoracion_prequirurgica bool`, `solicitada_en`, `respondida_en?`, `resultado?`, `version`.
**`interconsulta_seguimientos`** — `interconsulta_id`, `fecha date`, `vino bool`, `motivo?` · U(`interconsulta_id`,`fecha`).

**`complicaciones`** — `paciente_id`, `estancia_id?`, `cirugia_id?`, `tipo enum('iso_superficial','iso_profunda','reintervencion','reingreso_30d','trombosis_embolia','otra')`, `detalle?`, `ocurrio_en date`, `automatica bool`.

**`atenciones_urgencias`** — `atendido_en`, `turno`, `paciente_id?`, `diagnostico_cie10?`, `diagnostico_texto?`, `destino enum('ingreso_piso','egreso','traslado')`, `estancia_id?`.

**`censo_snapshots`** — inmutable.
`servicio_id`, `fecha_bitacora date` (el día X de "del X al X+1"), `periodo_desde`, `periodo_hasta`, `contenido jsonb` (todas las filas del censo tal como se ven), `estadisticas jsonb` (ingresos, egresos, cirugías, altas pendientes, estancias prolongadas), `config_version int`, `hash_contenido bytea`, `hash_previo bytea`, `hash bytea`, `pdf_archivo_id?`, `generado_en`, `generado_por enum('cron','verificador','manual')`.
U(`servicio_id`,`fecha_bitacora`). Sin `update`/`delete`.
**`snapshot_anotaciones`** — correcciones del jefe: `snapshot_id`, `texto`, `creado_en`.

**`vistas_censo`** — vistas guardadas del servicio: `nombre`, `columnas jsonb`, `filtros jsonb`, `orden jsonb`, `predeterminada bool`.

**`entregas_guardia`** — `generada_en`, `turno`, `contenido jsonb`, `pdf_archivo_id?`. Inmutable.
Construida (0093, 0177, 0185): **de guardia a guardia**. `guardia_entrega_id` y `guardia_recibe_id` los pone la base con la rotación en `entregada_en` (relevo de las 07:00 más cercano); `pacientes`, `secciones jsonb`, `guardia_desde`. `entrega_por` = quién tocó «Entregar guardia» (solo auditoría) y `cierre_fuera_del_relevo` si no era de ninguna de las dos guardias. `recibe_id` (persona) es obsoleta: solo en las entregas anteriores a 0185. Clave de idempotencia única por servicio. Solo la cierra un residente activo (`app.fn_entregar_guardia`); sin rotación no se cierra.

### Reglas en base de datos (A)

- Disparador al insertar `estancias`: crea pendientes de regla (labs, ECG, Rx tórax; valoración si `edad > umbral` o hay comorbilidad); detecta reingreso por `paciente_id` y, si < 30 días, crea la complicación automática.
- Disparador al insertar `laboratorios`: actualiza `hb_ultima`, resuelve el pendiente correspondiente, y si es posquirúrgico con Hb < umbral crítico → notificación urgente "valorar transfusión".
- Función `app.recalcular_estado(estancia_id)`: deriva el estado si `estado_manual = false`.
- Vista **`v_censo`**: estancia + paciente + días de estancia + días esperados + semáforo "operable" con su explicación (`falta: text[]`) + conteo de pendientes + interconsultas abiertas con días + meta de tiempo activa + banderas de alerta por tiempo en estado.

---

## 5. Quirúrgico y Material (B)

**`cirugias`** — entidad frontera central; la define F0, la opera B.
*Solicitud:* `paciente_id →`, `estancia_id?` (nulo en externa hasta que ingrese), `origen enum('piso','externa','urgencia')`, `solicitada_en`, `solicitante_id → personal`, `diagnostico_cie10?`, `diagnostico_texto?`, `procedimiento_planeado_id? → cat_procedimientos`, `procedimiento_planeado_texto?`, `requiere_material bool`, `valoracion_preop enum('si','no','no_requiere')`, `prioridad_solicitada bool`, `prioridad_calculada int` (por regla: piso > RT > EG > ambulatorio; estancia; edad), `prioridad_manual int?`.
*Estado:* `estado enum('en_cola','programada','realizada','suspendida','cancelada')`, `programacion_actual_id?`, `veces_suspendida smallint`.
*Cierre:* `cerrada_en?`, `cerrada_por?`, `fue_la_planeada bool?`, `procedimiento_realizado_id?`, `procedimiento_realizado_texto?`, `sangrado enum('minimo','moderado','importante')?`, `sangrado_ml?`, `paciente_estable bool?`, `entrada_quirofano?`, `salida_quirofano?`, `modalidad enum('ambulatoria','hospitalizacion')?`, `consumo_por_enfermeria bool`, `notas?`, `version`.
I(`servicio_id`,`estado`) · I(`paciente_id`) · I(`estancia_id`).

**`cirugia_programaciones`** — cada vez que se le dio fecha (H-03).
`cirugia_id`, `fecha date`, `turno enum('matutino','vespertino')`, `quirofano_id →`, `orden smallint`, `cirujano_id → personal`, `programada_en`, `programada_por`, `desenlace enum('pendiente','realizada','suspendida','movida','cancelada')`, `desenlace_en?`.
U parcial(`cirugia_id`) donde `desenlace='pendiente'` · I(`servicio_id`,`fecha`,`quirofano_id`,`turno`) · I(`cirujano_id`,`fecha`).

**`cirugia_equipo`** — `cirugia_id`, `personal_id`, `rol enum('cirujano','ayudante','residente')` · U(`cirugia_id`,`personal_id`).

**`cirugia_checklist`** — `cirugia_id` PK, `ayuno bool?`, `anticoagulacion_suspendida bool?`, `profilaxis bool?`, cada uno con su `_en`.

**`suspensiones`** — `cirugia_id`, `programacion_id`, `grupo enum('material','paciente','valoracion','recursos','fuerza_mayor')`, `causa_clave → cat_causas_suspension`, `detalle?`, `que_falta?`, `registrada_en`, `resuelta_en?`.
I(`servicio_id`,`registrada_en`) para el mapa de calor.
**`cat_causas_suspension`** — `grupo`, `clave`, `texto`, `activo` (editable por el jefe).

**`quirofanos`** — `servicio_id`, `nombre`, `activo`, `orden`.

### Material

**`proveedores`** — `unidad_id`, `nombre`, `correo`, `telefono?`, `contacto?`, `activo`.

**`contratos`** — `unidad_id`, `servicio_id`, `anio_fiscal`, `numero?`, `descripcion`, `vigente_desde`, `vigente_hasta`, `monto_minimo numeric(14,2)?`, `monto_maximo numeric(14,2)?`. U(`servicio_id`,`anio_fiscal`,`numero`).

**`articulos_material`** — el nombre con que piensa el médico.
`servicio_id`, `nombre_canonico`, `sinonimos text[]`, `categoria?`, `busqueda tsvector`, `activo`. I GIN(`busqueda`) + trigramas.

**`contrato_partidas`** — la clave con que cobra el proveedor.
`contrato_id`, `proveedor_id`, `clave text`, `descripcion_oficial`, `unidad_medida?`, `precio_unitario numeric(12,2)`, `cantidad_contratada int?`, `articulo_id? → articulos_material`, `mapeo_confirmado bool`.
U(`contrato_id`,`proveedor_id`,`clave`) · I(`articulo_id`).
Un artículo puede tener varias partidas (distinto proveedor, distinta clave para el mismo equipo): por eso la tabla puente es la partida y no una columna en el artículo.

**`importaciones_catalogo`** — carga de Excel con revisión humana: `contrato_id`, `archivo_id`, `estado enum('subido','interpretado','en_revision','aplicado','descartado')`, `filas jsonb`, `resumen jsonb`, `aplicado_por?`.

**`plantillas_material`** — `servicio_id`, `nombre`, `procedimiento_id?` · **`plantilla_items`** — `plantilla_id`, `articulo_id`, `cantidad`, `especificacion?`.

**`cirugia_material`** — plan y consumo en una sola tabla.
`cirugia_id`, `fase enum('plan','consumo_medico','consumo_enfermeria')`, `articulo_id`, `partida_id?`, `cantidad numeric(8,2)`, `especificacion?` (ej. "8 orificios"), `precio_unitario_al_registro numeric(12,2)?` (se congela para que el devengo no cambie si se corrige el catálogo).
I(`cirugia_id`,`fase`) · I(`partida_id`).

**`confirmaciones_proveedor`** — `cirugia_id`, `programacion_id`, `proveedor_id`, `enviada_en`, `expira_en`, `respondida_en?`, `respuesta jsonb` (por renglón: tiene / no tiene / parcial + nota), `estado enum('enviada','respondida','vencida')`.

### Vistas de contrato (B)

`v_cola_quirurgica` · `v_programacion_dia` (con semáforo "cirugía lista" y `falta: text[]`) · `v_ocupacion_quirofano` · `v_cirugias_hechos` (una fila por programación: fecha, cirujano, desenlace, causa) · `v_consumo_material` (cantidad × precio congelado, por contrato/proveedor/mes) · `v_cirugias_sin_cierre`.

---

## 6. Administrativo (C)

**`ausentismos`** — `personal_id`, `tipo enum('vacaciones','incapacidad','permiso','comision','otro')`, `desde date`, `hasta date`, `suplente_id?`, `nota?`.
Restricción de exclusión (GiST): sin traslapes del mismo tipo para la misma persona. I(`servicio_id`,`desde`,`hasta`).

**`asignaciones_semanales`** — `personal_id`, `dia_semana smallint`, `turno`, `actividad enum('quirofano','consulta','piso','guardia')`, `quirofano_id?`, `vigente_desde`, `vigente_hasta?`.

**`eventos_servicio`** — calendario maestro: `tipo enum('cocoit','guardia','junta','otro')`, `titulo`, `inicia_en`, `termina_en`, `personal_id?`.

**`incapacidades`** — núcleo (H-39); la escribe B, la explota C.
`paciente_id`, `cirugia_id?`, `tipo enum('riesgo_trabajo','enfermedad_general')`, `inicio date`, `capturada_por`, `cerrada_en?`, `motivo_cierre?`.
Vista `v_incapacidades_dias`: días naturales al día de hoy en Mérida, nivel (`normal`/`80`/`90`/`prolongada`), y si sigue en espera de cirugía.

**`cocoit_sesiones`** — `fecha`, `notas?` · **`cocoit_acuerdos`** — `sesion_id`, `paciente_id?`, `incapacidad_id?`, `descripcion`, `responsable`, `area?`, `compromiso_para date?`, `estado enum('abierto','cumplido','vencido','cancelado')`, `cerrado_en?`.

**`turnos_jornadas`** — una fila por día de atención: `servicio_id`, `fecha`, `abre_en`, `cierra_en`, `cupo`, `cerrada_en?`, `siguiente_numero int`. U(`servicio_id`,`fecha`).

**`turnos`** — `jornada_id`, `numero int`, `paciente_id?`, `nss?`, `curp?`, `nombre`, `motivo enum('fecha_cirugia','duda','conflicto','otro')`, `canal enum('qr','tablet','jefe')`, `fuera_de_cupo bool`, `tomado_en`, `llamado_en?`, `cerrado_en?`, `desenlace enum('resuelto','pendiente','canalizado','no_se_presento','sin_registrar','no_atendido_por_cierre')?`, `conflicto_id?`.
U(`jornada_id`,`numero`) · U parcial(`jornada_id`,`nss`) donde `cerrado_en is null` (un turno abierto por paciente).
Numeración dentro de `fn_tomar_turno` con bloqueo de la fila de la jornada.
Vista `v_pantalla_turnos`: **solo** `numero`, estado y, si el jefe lo activa, nombre de pila. Es lo único que el ámbito `pantalla` puede leer.

**`conflictos`** — `folio text` (consecutivo por servicio y año), `turno_id?`, `paciente_id?`, `nss`, `curp`, `nombre`, `domicilio?`, `descripcion`, `medico_senalado_id? → personal`, `estado enum('registrado','en_seguimiento','cerrado')`, `resolucion?`, `documento_archivo_id?`, `cerrado_en?`. Lectura solo del jefe.

**`expedientes_legales`** — `paciente_id?`, `conflicto_id?`, `cirugia_id?`, `titulo` · **`expediente_items`** — `expediente_id`, `archivo_id?`, `nota?`, `fecha`. Solo jefe; solo inserción.

**`reglas_alerta`** — parámetros de las alertas que no están en umbrales: `clave`, `activa`, `canales text[]`, `destinatarios`. La lógica vive en funciones SQL versionadas; la tabla solo las enciende y dirige.

**`respaldos`** — `tipo`, `generado_en`, `archivo_id`, `sha256`, `estado`, `verificado_en?`.

---

## 7. Indicadores y reportes (D)

**`indicadores_def`** — `servicio_id?` (nulo = definición global), `clave` U, `nombre`, `familia enum('eficiencia_quirurgica','flujo','calidad_seguridad','productividad','manual_imss')`, `tipo enum('automatico','calculadora')`, `definicion`, `formula_texto`, `funcion text?` (nombre de una función registrada `ind.*`; **nunca SQL libre guardado en la tabla**), `unidad`, `sentido enum('menor_mejor','mayor_mejor')`, `nivel_atencion smallint?`, `activo`.

**`indicadores_capturas`** — valores de calculadora: `indicador_id`, `periodo_inicio date`, `periodo_fin date`, `numerador?`, `denominador?`, `valor`, `fuente_nota?`. U(`indicador_id`,`periodo_inicio`,`periodo_fin`).

**`metas`** — `indicador_id`, `servicio_id`, `vigente_desde`, `vigente_hasta?`, `valor_meta`, `umbral_atencion?`, `umbral_critico?`.

**`reportes_def`** — reportes configurables: `nombre`, `fuente text` (una vista `v_*` de una lista cerrada), `columnas jsonb`, `filtros jsonb`, `plantilla_export?`.

**`reportes_versiones`** — inmutable: `reporte_def_id`, `generado_en`, `parametros jsonb`, `datos jsonb`, `hash`, `hash_previo`, `archivo_id`, `nota_envio?`.

Vistas de hechos que D lee (y nada más): `v_cirugias_hechos`, `v_estancias_hechos`, `v_consumo_material`, `v_turnos_estadistica`, `v_incapacidades_dias`, `v_complicaciones_hechos`, `v_interconsultas_hechos`. Si el volumen lo pide, se materializan con refresco nocturno; al inicio son vistas simples.

---

## 8. Políticas RLS

Regla base: RLS activo y forzado en todo `public`; sin política = sin acceso. Toda política incluye `servicio_id = (select app.servicio_id())`.

| Grupo de tablas | Jefe | Ámbito `personal` | `quirofano` | `kiosko` | `pantalla` | Paciente / proveedor / QR |
|---|---|---|---|---|---|---|
| `unidades`, `servicios`, catálogos | leer/escribir | leer | leer | — | — | — |
| `configuracion_*` | leer/escribir | leer (sin secretos) | leer | — | — | — |
| `personal` | leer/escribir | leer (nombre, tipo) | leer | — | — | — |
| `sesiones_dispositivo` | leer/revocar | solo la propia | solo la propia | propia | propia | — |
| `pacientes`, `estancias`, `laboratorios`, `pendientes`, `interconsultas*`, `complicaciones`, `atenciones_urgencias` | todo | leer; insertar; actualizar campos permitidos | leer lo de la cirugía del día | — | — | — |
| `censo_snapshots`, `entregas_guardia` | leer + anotar | leer | — | — | — | — |
| `cirugias`, `cirugia_*`, `suspensiones` | todo | leer; solicitar; cerrar | leer; consumo de enfermería | — | — | solo vía función con token |
| `proveedores`, `contratos`, `contrato_partidas`, `importaciones_catalogo` | todo | leer artículos y partidas **sin precio** | igual | — | — | — |
| `articulos_material`, `plantillas_*` | todo | leer | leer | — | — | — |
| `ausentismos`, `asignaciones_semanales`, `eventos_servicio` | todo | leer | — | — | — | — |
| `incapacidades`, `cocoit_*` | todo | insertar incapacidad (formulario); sin lectura de COCOIT | — | — | — | — |
| `turnos_jornadas`, `turnos` | todo | — | — | solo vía `fn_tomar_turno` | solo `v_pantalla_turnos` | solo vía función |
| `conflictos`, `expedientes_*` | todo | — | — | insertar vía función | — | insertar vía función |
| `notificaciones` | las del servicio | las propias | — | — | — | — |
| `mensajes_salientes`, `telegram_*` | leer | — | — | — | — | — (rol del worker aparte) |
| `indicadores_*`, `metas`, `reportes_*` | todo | — | — | — | — | — |
| `auditoria.*`, `privado.*` | leer auditoría | — | — | — | — | — |

Detalles que no caben en la tabla:

- **Precios:** el personal ve artículos y claves pero no `precio_unitario` ni montos de contrato; se resuelve con una vista sin esas columnas, no con permisos por columna dispersos.
- **Actualización por columnas:** el ámbito `personal` no puede cambiar `servicio_id`, `paciente_id`, ni campos de egreso salvo por `fn_egresar`. Se aplica con funciones para las operaciones delicadas y `grant update (columnas)` para el resto.
- **Funciones públicas** (`fn_autoconsulta`, `fn_tomar_turno`, `fn_registrar_conflicto`, `fn_cerrar_cirugia_con_token`, `fn_responder_proveedor`): `security definer`, `search_path` fijo, validan token o afiliación+CURP, aplican límite de intentos y devuelven lo mínimo.
- **Realtime:** solo se publican `estancias`, `pendientes`, `cirugia_programaciones` y `turnos`; Realtime respeta las mismas políticas.
- **Storage:** políticas por bucket equivalentes; lectura siempre con URL firmada generada por el servidor tras comprobar la política de la fila dueña.

Pruebas obligatorias (CI): tabla sin RLS → falla; por cada tabla, intentos cruzados de otro servicio, otra unidad, cada ámbito y sin sesión; sesión revocada pierde acceso en la siguiente petición.

---

## 9. Tareas programadas (`pg_cron`, horario en UTC; Mérida = UTC−6 fijo)

| Tarea | Cuándo (Mérida) | Qué hace |
|---|---|---|
| `snapshot_censo` | 07:00 | Genera el snapshot de cada servicio en una transacción |
| `verificar_snapshot` | 07:15 | Si falta, lo genera y avisa |
| `cerrar_turnos_del_dia` | 23:55 | Marca "no atendido por cierre" |
| `evaluar_alertas` | cada 15 min | Estancias, estados, interconsultas, metas de tiempo, incapacidades, cirugías sin cierre, suspendidas viejas, vacaciones próximas |
| `seguimiento_interconsultas` | 07:05 | Abre la pregunta del día |
| `vencer_tokens` | cada hora | Proveedor a 7 días; limpia intentos |
| `purgar_cartillas` | 03:00 | Borra fotos de cartilla caducadas |
| `encolar_respaldo` | 02:00 | Deja el encargo para el worker |

El PDF del snapshot y el volcado de respaldo los produce el worker (necesitan Node y Storage), a partir de encargos que deja la base.

---

## 10. Propiedad de tablas — resumen

| Dueño | Tablas |
|---|---|
| **F0 (maestro)** | `unidades`, `servicios`, `configuracion_*`, `personal`, catálogos `cat_*`, `estancia_esperada`, `metas_tiempo`, `privado.*`, `sesiones_dispositivo`, `auditoria.*`, `notificaciones`, `mensajes_salientes`, `telegram_*`, `archivos`, y la **forma** de `pacientes`, `estancias`, `cirugias`, `incapacidades` |
| **A** | `estancia_estados`, `laboratorios`, `pendientes`, `interconsultas`, `interconsulta_seguimientos`, `complicaciones`, `atenciones_urgencias`, `censo_snapshots`, `snapshot_anotaciones`, `vistas_censo`, `entregas_guardia` |
| **B** | `cirugia_programaciones`, `cirugia_equipo`, `cirugia_checklist`, `suspensiones`, `cat_causas_suspension`, `quirofanos`, `proveedores`, `contratos`, `articulos_material`, `contrato_partidas`, `importaciones_catalogo`, `plantillas_material`, `plantilla_items`, `cirugia_material`, `confirmaciones_proveedor` |
| **C** | `ausentismos`, `asignaciones_semanales`, `eventos_servicio`, `cocoit_*`, `turnos_jornadas`, `turnos`, `conflictos`, `expedientes_legales`, `expediente_items`, `reglas_alerta`, `respaldos` |
| **D** | `indicadores_def`, `indicadores_capturas`, `metas`, `reportes_def`, `reportes_versiones` |

Aproximadamente 65 tablas. El plan original listaba 30 y dejaba fuera historial, catálogos, acceso y auditoría.
