# Quirófano · plan técnico de construcción

**Para qué es:** repartir la construcción del módulo de Quirófano entre escritores en paralelo sin
que se pisen. Lo que se construye lo dicen, en este orden, `docs/especificacion/quirofano.md`,
`quirofano-servicio.md`, `quirofano-dia.md`, `quirofano-colegiada.md`, sus orígenes en
`docs/especificacion/origen/` y las maquetas aprobadas `docs/maquetas/quirofano-*.html`. Este plan
no agrega alcance: donde falta una decisión, va a §8 con recomendación.

Rama de integración `quirofano`; migraciones **0850 en adelante** (rangos en §7). Etapas 1 a 3 no
dependen de las correcciones de Acceso; 4 y 5 usan sus grupos.

Convención de citas: `archivo:línea` sobre lo que hay hoy en la rama `quirofano`.

---

## 0. Decisiones de fondo (resumen)

1. **Salas, turnos, reparto, festivos y servicios del hospital son de la UNIDAD**, no del servicio.
   Como toda tabla de `public` necesita `servicio_id` no nulo (guarda 17,
   `supabase/tests/999_guardas_globales.sql:1275`), estas filas llevan como `servicio_id` al
   **servicio anfitrión** del quirófano de la unidad: el mismo de la colegiada
   (`privado.colegiada_anfitrion`, una por unidad, `0810_acceso_colegiada.sql:174`). Las políticas
   filtran por unidad con una función envolvente (`app.unidad_quirofano()`, §2.1).
2. **Servicios del hospital ≠ servicios de Argus.** `servicios_hospital` es el catálogo de la
   unidad (Ginecología, Almacén…, con abreviatura y color); `servicios` son los inquilinos de
   Argus. Un renglón del catálogo puede apuntar a un servicio de Argus (`servicio_argus_id`); así
   «Mi servicio» sabe cuáles salas y tramos son suyos.
3. **Una sola tabla ocupa las salas: `programaciones_quirofano`**, con una restricción de
   exclusión `(sala_id =, tstzrange(inicio, fin) &&)` diferible. La regla de oro la impone la base
   para todos los servicios de la unidad, se vean o no por RLS. Mover, intercambiar y recorrer son
   una sola transacción (probado en local: intercambio dentro de `set constraints … deferred` pasa;
   un traslape real da 23P01).
4. **La cirugía de un servicio de Argus sigue siendo `public.cirugias`** (`0013_nucleo_clinico.sql:263`).
   Lo de otros servicios del hospital (que no usan Argus) va en `cirugias_otros_servicios`: solo
   el formulario corto de la colegiada. Cada programación apunta a exactamente una de las dos.
5. **Urgencias no ocupan sala** (es un registro, la hoja oficial sale del sistema institucional):
   `cirugias` con `origen = 'urgencia'` más `cirugia_urgencias`.
6. **Lecturas que cruzan servicios** (tablero colegiado, enlace público, página del proveedor) se
   sirven con funciones `security definer` que toman la unidad de la sesión (o del token del enlace)
   en su primera línea; la RLS directa queda solo para «lo mío».
7. **Material**: desde la etapa 0 existe `solicitudes_material` (estado y nombre) como punto de
   enganche; las opciones con plantilla y proveedor llegan en la etapa 5 con referencias sin llave
   foránea (`plantilla_ref`, `proveedor_ref`) que la sesión «Material» ata a su catálogo.
8. **Integración con Piso por funciones internas**, no por pantallas: programar llama a una versión
   interna de `fn_preparar_cirugia` (§5), y Piso lee el nombre de la cirugía con una función nueva.

---

## 1. Modelo de datos

### 1.0 Convenciones (valen para cada tabla nueva)

- `id uuid pk default gen_random_uuid()`, `unidad_id uuid not null`, `servicio_id uuid not null`,
  `foreign key (servicio_id, unidad_id) references servicios (id, unidad_id)`; hijas con llave al
  padre que incluye `servicio_id` o `unidad_id` (el padre expone `unique (id, servicio_id)` o
  `unique (id, unidad_id)`).
- `version integer`, `creado_en`, `actualizado_en`, disparador `app.tocar_fila`, auditoría
  `call auditoria.activar('public.<tabla>')` (guarda 8).
- RLS `enable` + `force`; `revoke all … from anon, authenticated, service_role`; `grant select` a
  `authenticated` solo si hay política de lectura; **ninguna escritura directa** (todo por funciones,
  como `0250_sin_escritura_directa.sql:31`); nada se borra: se anula (`anulado_en`) o se libera.
- Todo `unique` del mundo real y toda clave de idempotencia con `servicio_id` o `unidad_id`.
- Horas: `timestamptz`. «Día quirúrgico» `fecha date` en la zona de la unidad
  (`unidades.zona_horaria`, `0002_unidades_servicios_config.sql:7`) vía funciones nuevas
  `app.zona_horaria_unidad(p_unidad)` y `app.hoy_de_la_unidad(p_unidad)` (como
  `app.hoy_del_servicio`, `0800_acceso_base.sql:35`). Ni un `'America/Merida'` ni `app.fecha_merida`
  nuevos.

### 1.1 Enums nuevos

| Enum | Valores |
|---|---|
| `turno_quirurgico` | `matutino`, `vespertino`, `nocturno` |
| `asignacion_tramo` | `servicio`, `colegiada`, `sin_turno` (y `cerrada` solo en excepciones) |
| `admite_sala` | `todos`, `lista` |
| `estado_programacion` | `propuesta`, `programada` |
| `fin_programacion` | `desprogramada`, `suspendida`, `cancelada`, `anulada` |
| `tipo_herida` | `limpia`, `limpia_contaminada`, `contaminada`, `sucia_infectada` |
| `estado_material` | `solicitado`, `confirmado`, `sin_existencia` |
| `origen_material` | `piso`, `externa`, `colegiada`, `urgencia` |
| `fase_ciclo` (etapa 4, se deriva al leer) | `por_abrir`, `carga`, `en_sesion`, `congelada`, `cerrada`, `pausada` |

Se **reutilizan**: `origen_cirugia` y `estado_cirugia` (`0013:113-114`), `modalidad_cirugia`
(ambulatoria / con ingreso), `tipo_incapacidad`, `tipo_archivo` (`hoja_consumo`, `documento`).

### 1.2 Etapa 0 · cambios a lo existente

**`public.cirugias`** (`0013:263-321`), columnas nuevas (todas nulas, sin romper Piso):

| Columna | Tipo | Para qué |
|---|---|---|
| `cirujano_id` | uuid, FK `(cirujano_id, servicio_id) → personal (id, servicio_id)` | quien opera (nombre y matrícula en hojas) |
| `procedimiento_planeado_cie9`, `procedimiento_realizado_cie9` | text; la llave a `cat_cie9 (codigo)` la agrega Q2C | catálogo CIE-9 completo (§6) |
| `sangre_paquetes` | smallint 1–10 | paquetes globulares |
| `sangre_tipo` | text check in (`O+`,`O-`,`A+`,`A-`,`B+`,`B-`,`AB+`,`AB-`,`sin_tipificar`) | obligatorio si hay paquetes |
| `folio` | integer > 0, `unique (servicio_id, folio)` | código de barras y hoja (consecutivo por servicio) |
| `herida` | `tipo_herida` | cierre (siempre se elige) |
| `complicaciones` / `complicaciones_texto` | boolean / text ≤ 300 | cierre |
| `cerrada_via` | text check in (`qr`,`mano`) | cierre |
| `requiere_material` | (ya existe) | detenidos |

Y `unique (id, servicio_id)` (para llaves compuestas desde las tablas nuevas). `programacion_actual_id`
(`0013:286`) recibe su llave foránea en Q2A hacia `programaciones_quirofano (id)`. Checks nuevos:
`sangre_paquetes is null or sangre_tipo is not null`.

**`privado.tokens_recurso`** (`0004_acceso.sql:94`): no lleva servicio ni unidad. Se le agregan
`servicio_id`, `unidad_id` (nulos para filas viejas, obligatorios por check para `cierre_cirugia`
nuevos) para que la búsqueda por token filtre por servicio.

### 1.3 Etapa 1 · hospital

**`servicios_hospital`** — catálogo de la unidad.
`servicio_id` (= anfitrión) · `nombre text` (1–80) · `abreviatura text` check `^[A-Z]{2,4}$` ·
`color smallint` 0–11 · `opera boolean` (especialidad que opera / servicio de apoyo que asiste) ·
`servicio_argus_id uuid` nulo, FK `(servicio_argus_id, unidad_id) → servicios (id, unidad_id)` ·
`de_fabrica boolean` · `quitado_en timestamptz`.
Únicos: `(unidad_id, abreviatura) where quitado_en is null`; `(unidad_id, servicio_argus_id) where
servicio_argus_id is not null and quitado_en is null`; `unique (id, unidad_id)`.
Siembra: la lista de la maqueta (`quirofano-colegiada.html`, constante `FAB`: 15 que operan y 12
que asisten), todas marcadas; el primero que configura desmarca (marca `quitado_en`). No se quita
uno con personas, salas fijas o cirugías futuras (la función dice qué tiene).

**`quirofano_unidad`** — una fila por unidad (`unique (unidad_id)`; no es configuración global).
`servicio_id` (anfitrión) · `preparacion_min smallint` 0–240 (45 de fábrica; 0 se admite con aviso
en pantalla).

**`quirofano_turnos`** — `turno turno_quirurgico` · `inicio time` · `fin time` (el nocturno cruza
la medianoche: `fin < inicio` significa día siguiente) · `unique (unidad_id, turno)`. Fábrica:
08:00–14:00, 14:00–20:30, 20:30–**08:00** (fin del nocturno: §8, duda 1). La jornada acumulada no
es un turno: son sábado y domingo con los mismos tres turnos (`origen/programacion-del-servicio.md`
§9, 10-dic).

**`salas`** — `nombre text` (1–40) · `orden smallint` · `fija_servicio_hospital_id uuid` nulo
(«¿Esta sala es fija de un solo servicio?») · `admite admite_sala` (`todos` = colegiada; `lista`) ·
`ofrece_huecos boolean` («No se ofrece» = false; en sala fija arranca en false) ·
`turnos turno_quirurgico[]` (qué turnos opera) · `opera_fin_de_semana boolean` (jornada
acumulada) · `quitada_en timestamptz`.
`unique (unidad_id, lower(nombre)) where quitada_en is null`; `unique (id, unidad_id)`. Quitar marca
`quitada_en` y la saca de toda configuración y vista; la función lo rechaza si hay programaciones
vigentes con `fin > now()` («tiene N cirugías programadas; muévelas o cancélalas primero»). El
historial conserva el nombre por la llave.

**`sala_servicios_permitidos`** — `sala_id` · `servicio_hospital_id` · `unique (sala_id,
servicio_hospital_id)`. Solo con `admite = 'lista'`.

**`sala_semana_tipo`** — `sala_id` · `dia_semana smallint` 1–7 (ISO) · `turno` · `asignacion
asignacion_tramo` (`servicio` | `colegiada` | `sin_turno`) · `servicio_hospital_id` (obligatorio si
`servicio`) · `unique (sala_id, dia_semana, turno)`. Sala fija: la función la llena completa (fin de
semana incluido si opera jornada acumulada). Check (en función): el servicio debe estar permitido.

**`sala_excepciones`** — `sala_id` · `fecha date` · `turno` nulo (= los tres) · `asignacion`
(`servicio` | `colegiada` | `cerrada`) · `servicio_hospital_id` · `motivo text` (1–200) ·
`anulada_en`. `unique (sala_id, fecha, coalesce(turno::text,'*')) where anulada_en is null`.

**`festivos`** — solo los cambios sobre los de fábrica: `fecha date` · `nombre text` · `cambio`
text check in (`agregado`, `quitado`) · `anulado_en`. `unique (unidad_id, fecha) where anulado_en
is null`. Los de fábrica los calcula `app.festivos_de_fabrica(p_anio)` (función inmutable: 1 ene;
primer lunes de febrero; tercer lunes de marzo; jueves, viernes y sábado santos por Pascua; 1 y 10
de mayo; 15 y 16 de septiembre; tercer lunes de noviembre; 25 de diciembre; 1 de octubre de 2030,
2036…). La **jornada electoral** no se calcula: se siembra como `agregado` (2027-06-06, de la
maqueta) y el jefe la edita. Espejo en TS con las mismas pruebas.

Dueño de cada tramo: `app.dueno_del_tramo(p_sala, p_fecha, p_turno) → (asignacion,
servicio_hospital_id, ofrecido boolean)`: excepción vigente > semana tipo > `sin_turno`; turno no
operado o fin de semana sin jornada acumulada → `sin_turno`. «Disponible» = tramo de servicio con
`ofrece_huecos`, en el hueco libre.

### 1.4 Etapa 2 · programación y solicitudes

**`programaciones_quirofano`** — la ocupación de una sala.

| Columna | Tipo / regla |
|---|---|
| `servicio_id` | dueño del registro: el de la cirugía de Argus, o el anfitrión para `cirugias_otros_servicios` |
| `servicio_hospital_id` | quién opera (color y abreviatura); FK `(…, unidad_id)` |
| `sala_id` | FK `(sala_id, unidad_id) → salas (id, unidad_id)` |
| `fecha` | día quirúrgico del turno (la de 01:00 del nocturno es del día anterior) |
| `turno` | `turno_quirurgico` (lo fija la función según la hora y los turnos) |
| `inicio`, `fin` | timestamptz; `check (fin > inicio and fin - inicio <= interval '16 hours')` |
| `duracion_min` | generada: minutos de `fin - inicio` |
| `cirugia_id` | FK `(cirugia_id, servicio_id) → cirugias (id, servicio_id)` |
| `cirugia_otro_id` | FK `(…, servicio_id) → cirugias_otros_servicios` |
| `estado` | `estado_programacion` |
| `ciclo_id` | nulo; FK a `colegiada_ciclos` en etapa 4 |
| `cambio_tras_publicar_en` | timestamptz |
| `liberada_en`, `liberada_motivo` | `fin_programacion`; juntos o ninguno |
| `programada_por`, `programada_en` | personal de la sesión |

- `check (num_nonnulls(cirugia_id, cirugia_otro_id) = 1)`.
- **`constraint programaciones_sin_traslape exclude using gist (sala_id with =, tstzrange(inicio,
  fin, '[)') with &&) where (liberada_en is null) deferrable initially immediate`** (btree_gist ya
  está, `0001_extensiones_y_esquemas.sql:5`). `[)`: una que termina 10:00 y otra que empieza 10:00
  no chocan. La preparación de sala y el fin de turno no van en la restricción: solo avisan.
- `unique (cirugia_id) where liberada_en is null` y lo mismo para `cirugia_otro_id`: una
  programación viva por cirugía.
- Índices: `(servicio_id, fecha)`, `(unidad_id, fecha)`, `(sala_id, fecha)`.
- Una cirugía realizada conserva su programación viva (historia; el pasado no se reprograma).
  Suspender, cancelar o desprogramar la liberan; reprogramar crea otra.

**`programacion_cambios`** (solo inserción) — `programacion_id` · `tipo` text check in
(`programada`, `movida`, `intercambiada`, `recorrida`, `desprogramada`, `suspendida`, `cancelada`,
`autorizada`, `deshecha`) · `antes jsonb` / `despues jsonb` (sala, fecha, turno, inicio, fin, estado,
material) · `tras_publicar boolean` · `tras_cierre_colegiada boolean` · `motivo text` · `lote uuid`
(intercambio y recorrido: todas las filas de la misma operación) · `por`, `en`. Inmutable
(`app.impedir_cambios`). Es el «quién, cuándo, de dónde a dónde» de la colegiada y la fuente de
«Deshacer».

**`cirugias_otros_servicios`** — formulario corto de la colegiada. `servicio_id` (anfitrión) ·
`servicio_hospital_id` · `paciente_nombre` (3–120) · `nss` (check `app.nss_valido`) · `agregado` ·
`edad smallint` · `diagnostico_cie10` FK → `cat_diagnosticos` · `diagnostico_texto` ·
`procedimiento_cie9` FK → `cat_cie9` · `procedimiento_texto` · `cirujano_nombre` · `requiere_material
boolean` · `material_texto` · `sangre_paquetes` / `sangre_tipo` · `capturada_por` (personal de la
colegiada o jefe) · `cancelada_en`, `cancelada_motivo`. Sin estancia ni paciente de Argus: no toca
Piso.

**`solicitudes_externa`** (1:1 con la cirugía de consulta externa) — `cirugia_id` FK `(…,
servicio_id)` unique · `labs_fecha`, `vpo_fecha`, `vpa_fecha date` (obligatorias) · `declarado_por`
(médico) · `declarado_en` · `prioritaria boolean` (ya hay `cirugias.prioridad_solicitada`: se usa
esa, no se duplica) · `ruta` → se usa `cirugias.modalidad` · `clave_idempotencia uuid`,
`unique (servicio_id, clave_idempotencia)`. La incapacidad va en `public.incapacidades`
(`0013:328`) con `cirugia_id`, y «prolongada» la da `v_incapacidades_dias` (`0013:468`, umbral
`incapacidad_prolongada_dias` = 100, `0002:44`): no se duplica. Archivos: `public.archivos` con
`recurso_tipo = 'solicitud_externa'`, `tipo = 'documento'`, ruta por servicio (ya lo impone la base).
El paciente se busca o crea en `public.pacientes` por NSS + agregado de la unidad
(`pacientes_afiliacion_unica`), con una función propia de Quirófano (no la de ingreso de Piso).

**`solicitudes_material`** (etapa 0; etapa 5 la amplía) — `origen origen_material` ·
`cirugia_id` nulo · `estancia_id` nulo (Piso antes de que exista la cirugía) · `pendiente_id` nulo
(el `material_osteosintesis` de Piso) · `cirugia_otro_id` nulo · `nombre text` («DHS», «Material a
medida» o el texto del vale de Piso) · `estado estado_material` · `solicitada_por/en` ·
`confirmada_por/en`, `confirmada_via` text check in (`jefe`, `proveedor`, `compromiso`) ·
`opcion_confirmada smallint` · `anulada_en`. `check (num_nonnulls(cirugia_id, estancia_id,
cirugia_otro_id) >= 1)`; `unique (servicio_id, cirugia_id) where anulada_en is null`.
Piso hoy: «solicitado» sale de `app.material_solicitado_de` (`0642_material_solicitado.sql:39`) al
leer; la fila se crea cuando el jefe marca «Confirmado» o al programar (copia el estado).

**`cola_orden`** — el jefe reacomoda: `cola` text check in (`piso`, `externa`) · `estancia_id`
(piso) o `cirugia_id` (externa) · `posicion numeric` · `por`, `en`. Sin orden manual vale el
sugerido. (`cirugias.prioridad_manual` existe pero Piso no tiene cirugía hasta programar.)

### 1.5 Etapa 3 · día de quirófano

**`publicaciones_dia`** (inmutable) — `fecha` · `version` · `publicada_por/en` · `contenido jsonb`
(la hoja del día ya resuelta, como `censos_diarios` de 0680) · `unique (servicio_id, fecha,
version)`. Es del servicio. Lo que cambie después en esa fecha marca `cambio_tras_publicar_en` y
`programacion_cambios.tras_publicar`.

**`impresos_quirofano`** (inmutable) — `tipo` text check in (`hoja_dia`, `hoja_quirurgica`,
`paquete_urgencia`, `acta`, `anexo_acta`, `vale_material`, `concentrado_material`) · `fecha` ·
`cirugia_id` nulo · `publicacion_id` nulo · `contenido jsonb` · `emitido_por/en` ·
`clave_idempotencia`, `unique (servicio_id, clave_idempotencia)`. No se usa `formatos_emitidos`
porque exige `estancia_id not null` (`0391_formatos_emitidos.sql:110`) y la externa no tiene estancia.

**Cierre** — en `cirugias` (columnas de 1.2 y las que ya existen: `cerrada_en`, `cerrada_por`,
`fue_la_planeada`, `procedimiento_realizado_*`, `sangrado_ml`, `entrada_quirofano`,
`salida_quirofano`, `mayor_medico`). Más:
- **`cirugia_material_usado`** — `cirugia_id` · `clave text` nulo · `descripcion text` ·
  `cantidad numeric` · `de_solicitud boolean` · `anulado_en`. Foto de la hoja de consumo:
  `archivos` tipo `hoja_consumo` (`0018_archivos_storage.sql:44`) con `recurso_tipo = 'cirugia'`.
- Hora real sin inventar: `entrada_quirofano`/`salida_quirofano` se capturan en el cierre; si se
  capturan después del tope, `cierre_tardio` (columna nueva en `cirugias`).

**`cirugia_suspensiones`** — `cirugia_id` · `programacion_id` · `tipo` text check in
(`suspendida`, `cancelada`) · `grupo` text check in (`material`, `paciente`, `valoracion`,
`recursos`, `fuerza_mayor`) nulo en cancelada · `causa text` check `= any(app.causas_de(tipo))` ·
`detalle` · `que_falta text` · `registrada_por/en` · `via` (`qr`, `mano`) · `resuelta_en`
(reprogramada) · `anulada_en`, `anulada_motivo`. `unique (programacion_id) where anulada_en is null`.
Las causas son la lista oficial (procedimiento 2430-003-006, `quirofano-dia.md` §4) en
`app.causas_suspension()` / `app.causas_cancelacion()` (inmutables) con espejo
`src/lib/dominio/quirofano/causas.ts`; no son editables.

**`cirugia_urgencias`** (1:1) — `cirugia_id` unique · `motivo` text check in (`fractura_expuesta`,
`sindrome_compartimental`, `infeccion`, `lesion_vascular`, `luxacion_irreductible`, `otro`) (los de la
maqueta, `quirofano-dia-y-hojas.html` constante `MOTU`) · `motivo_texto` (en `otro`) · `guardia date`
(`app.dia_de_guardia`, `0245_guardias_zona_de_la_unidad.sql:32`: la de madrugada cuenta en la
guardia que empezó el día anterior a las 07:00) · `solicitada_por/en` · `folio_texto`
(`UR-AAMMDD-NN`, de la maqueta) · `clave_idempotencia`. Paciente del censo (`estancia_id`) o nuevo
provisional sin NSS (`pacientes.provisional`, `0013:121`).

### 1.6 Etapa 4 · colegiada

| Tabla | Columnas clave | Únicos / reglas |
|---|---|---|
| `colegiada_juntas` (config) | `dia_semana` 1–5, `hora`, `apertura_dia` + `apertura_hora`, `rango_dias smallint[]` (0=lunes de la semana siguiente; fábrica 0–6), `corte_hora`, `limite_hora`, `activa` | varias por unidad; `pausada_desde` en `quirofano_unidad` |
| `colegiada_ciclos` | `junta_id`, `semana date` (lunes), `rango daterange`, `carga_desde`, `junta_en`, `corte_en`, `limite_en` (calculados al abrir; el moderador los mueve), `abierta_manual_en`, `cerrada_en`, `cerrada_por`, `numero_acta` | `unique (unidad_id, junta_id, semana)`; `exclude using gist (unidad_id with =, rango with &&)` |
| `colegiada_personas` (directorio) | `id` = la `referencia` que se pasa a `app.fn_alta_colegiada_en_bloque` (`0810`); `personal_id` (tras el alta); `cargo`; `servicio_hospital_id`; `correo`; `envio_enlace` text check in (`correo`,`telegram`,`ambos`,`ninguno`); `baja_en` | `unique (unidad_id, personal_id)`; el teléfono vive en Acceso (`privado.telefonos_personal`), no aquí |
| `colegiada_asistencias` | `ciclo_id`, `persona_id`, `presente`, `marcada_por/en` | `unique (ciclo_id, persona_id)` |
| `colegiada_compromisos` | `ciclo_id`, `responsable_persona_id` o `responsable_servicio_hospital_id`, `texto` (rápidos de la spec), `para_fecha`, `programacion_id` nulo, `estado` (`pendiente`,`cumplido`,`no_cumplido`), `revisado_en_ciclo_id`, `revisado_por/en` | solo el moderador marca |
| `colegiada_suspendidas_mano` | `ciclo_id`, `servicio_hospital_id`, `paciente_texto`, `causa`, `anotada_por` | — |
| `colegiada_solicitudes_cambio` | `ciclo_id`, `programacion_id` nulo (agregar), `tipo` (`mover`,`cancelar`,`agregar`), `propuesta jsonb` (sala, inicio, fin o datos de la cirugía), `motivo`, `estado` (`pendiente`,`aprobada`,`rechazada`), `rechazo` (`sin_hueco`,`afecta_otro_servicio`,`falta_material`,`otro`) + texto, `solicitada_por`, `resuelta_por/en` | `unique (programacion_id) where estado = 'pendiente'` |
| `colegiada_actas` (inmutable) | `ciclo_id`, `tipo` (`acta`,`anexo`), `numero` (`50/2026`), `contenido jsonb`, `generada_por/en`, `foto_archivo_id` | `unique (unidad_id, tipo, numero)` |
| `privado.colegiada_enlaces` | `ciclo_id`, `unidad_id`, `token_hash bytea(32)`, `creado_en`, `apagado_en`, `caduca_en` (fin del rango) | `unique (token_hash)`; uno vigente por ciclo |

`servicio_id` de todas: el anfitrión. La fase del ciclo (`fase_ciclo`) se calcula al leer desde las
horas y las marcas manuales (como `app.estado_vigente`, 0422): «si el moderador no cierra, la carga
queda congelada» = `congelada`, nada se autoriza solo.

### 1.7 Etapa 5 · material (ampliación de `solicitudes_material`)

- **`solicitud_material_opciones`** — `solicitud_id` · `orden` 1–3 (`unique (solicitud_id,
  orden)`; la 1 obligatoria) · `plantilla_ref uuid` nulo · `proveedor_ref uuid` nulo (la empresa:
  la misma uuid que Acceso guarda como `referencia` del proveedor, `0819_acceso_proveedores.sql`) ·
  `nombre` · `renglones jsonb` (copia `[{clave, descripcion, cantidad}]`) · `estado` (`pendiente`,
  `confirmada`, `sin_existencia`).
- **`solicitud_material_respuestas`** — `opcion_id` · `proveedor_personal_id` · `renglones_ok
  text[]` (claves marcadas) · `nota` · `respondida_en` · `anulada_en` (la reconfirmación al cambiar
  la fecha anula la anterior).
- **Enganche con el catálogo**: `plantilla_ref` y `proveedor_ref` sin llave foránea; la sesión
  «Material» agrega las llaves en su rango (§7) cuando existan sus tablas. Hasta entonces, la
  opción se arma con texto y renglones a mano.
- Estado derivado (`app.estado_material_de(solicitud)` y espejo TS): «Confirmado · opción N» con la
  primera confirmada en orden; «Sin existencia» si ninguna; si no, «Solicitado».

### 1.8 Relación con lo existente

```
unidades ─┬─ servicios (Argus) ── cirugias ── programaciones_quirofano ── salas ─ quirofano_unidad
          │        │                 │  │                                  └ sala_semana_tipo / excepciones
          │        │                 │  └ cirugia_preparacion (0045) ← fecha (Piso)
          │        │                 ├ solicitudes_externa · incapacidades (0013) · archivos (0018)
          │        │                 ├ cirugia_urgencias · cirugia_suspensiones · cirugia_material_usado
          │        │                 └ solicitudes_material ─ opciones ─ respuestas (proveedor)
          │        └ estancias · pacientes · personal (cirujano)
          └─ servicios_hospital ── cirugias_otros_servicios ── programaciones_quirofano
             colegiada_* (anfitrión, 0810) · festivos · quirofano_turnos
```

---

## 2. Seguridad

### 2.1 Funciones de contexto (Q0)

| Función | Devuelve | Regla |
|---|---|---|
| `app.unidad_quirofano()` | uuid | `coalesce(app.unidad_id(), case when app.servicio_colegiada() is not null then app.unidad_de_acceso() end)`. Nula para proveedor, kiosko y sin sesión. Va en la lista de **envolventes** de la guarda 19 (`999:1388`; su cuerpo llama a `app.unidad_id()`). |
| `app.anfitrion_quirofano()` | uuid | `app.anfitrion_de(app.unidad_quirofano())` (`0810`). |
| `app.puede_configurar_quirofano()` | boolean | `app.es_moderador()` o (`app.es_jefe()` y `app.servicio_id() = app.anfitrion_quirofano()`). Si la unidad no tiene anfitrión, la primera configuración la hace el jefe titular y llama a la lógica de `app.fn_estrenar_colegiada` (§8, duda 5). |
| `app.servicio_hospital_propio()` | uuid | el renglón de `servicios_hospital` con `servicio_argus_id = app.servicio_id()`. |
| `app.programar_tomar(p_programacion)` | fila | busca **con** `servicio_id = app.servicio_id()` (o unidad para el moderador) y `for update`; equivalente a `censo_tomar_estancia`. |
| `app.cirugia_tomar(p_cirugia)` | fila | igual, para cirugías. |

### 2.2 Políticas por tabla

Patrón: `L-U` = `unidad_id = (select app.unidad_quirofano())`; `L-S` = `servicio_id = (select
app.servicio_id()) and (select app.ambito()) in ('jefe','personal')`. Nadie tiene política de
`insert`/`update`/`delete`: todo por funciones.

| Tabla | Lectura directa | Escritura (función) |
|---|---|---|
| `servicios_hospital`, `salas`, `quirofano_unidad`, `quirofano_turnos`, `sala_*`, `festivos` | `L-U` (jefe, suplente, base, residente, colegiada, moderador) | `puede_configurar_quirofano()` |
| `programaciones_quirofano`, `programacion_cambios` | `L-S` (lo propio) | jefe/suplente (programar, mover); moderador y colegiada vía funciones de etapa 4 |
| `cirugias_otros_servicios` | ninguna (por `app.tablero_colegiado`) | médico de la colegiada (su servicio del hospital), jefe, moderador |
| `solicitudes_externa`, `cola_orden`, `publicaciones_dia`, `impresos_quirofano`, `cirugia_*` | `L-S` | según §2.3 |
| `solicitudes_material` y opciones | `L-S`; proveedor solo por `app.solicitudes_del_proveedor` | jefe/suplente; médico al solicitar; proveedor responde |
| `colegiada_*` | ninguna (por funciones; la colegiada no tiene `app.servicio_id()`) | moderador; jefe y médico de la colegiada lo suyo |
| `cat_cie9` | `true` (catálogo global, como `diagnosticos_leer`) | solo migración |

`cat_cie9` entra en `exentas_pertenencia` (guarda 17), `politicas_exentas` (guarda 19) y en la lista
de únicos globales (guarda 18) con su motivo, igual que `cat_diagnosticos`.

### 2.3 Funciones `security definer` (firmas, quién, qué comprueban)

Todas: `set search_path = pg_catalog, public, pg_temp`; primera línea obtiene servicio o unidad de
la sesión; **ningún parámetro de servicio o unidad**; identificadores secundarios validados contra
el principal; `p_version` en lo que edita; `p_clave uuid` en lo que crea; atrapan 23P01 y devuelven
**«Ese horario se acaba de ocupar»** o **«No alcanza el tiempo quirúrgico para esta cirugía»**
(errcode propio `P0001`, sin el `DETAIL` de Postgres: el detalle trae la sala y el rango de otro
servicio). Lista blanca en la guarda 12 (`999:197`).

| Firma | Quién | Comprueba |
|---|---|---|
| `fn_guardar_sala(p_sala uuid, p_datos jsonb, p_version int) → uuid` · `fn_quitar_sala(p_sala)` · `fn_guardar_semana_tipo(p_sala, p_casillas jsonb)` · `fn_guardar_excepcion(…)` · `fn_guardar_turnos(p_turnos jsonb, p_preparacion int)` · `fn_guardar_servicio_hospital(…)` · `fn_elegir_servicios_hospital(p_marcados uuid[])` · `fn_guardar_festivo(p_fecha, p_nombre, p_cambio)` | `puede_configurar_quirofano()` | sala de la unidad; servicios permitidos; sin cirugías futuras al quitar; abreviatura única |
| `fn_programar(p_cirugia uuid, p_estancia uuid, p_sala, p_inicio timestamptz, p_duracion_min int, p_cirujano uuid, p_sangre jsonb, p_notas text, p_sin_protocolo boolean, p_clave uuid) → jsonb` | jefe/suplente (`es_jefe`) | Piso: `app.protocolo_de` (`0640:269`) listo o excepción vigente (`0641`); material al menos solicitado si `requiere_material` (si no, «Falta pedir el material»); tramo del servicio, colegiada o disponible (decide `estado`: hospitalizados siempre `programada`); fecha ≥ hoy de la unidad; crea la cirugía de Piso si no existe; llama `app.preparar_cirugia_interna` (§5). Devuelve avisos (turno, preparación, festivo, ausencia en `ausentismos` `0016:249`, material, vigencias). |
| `fn_mover_programacion(p_programacion, p_sala, p_inicio, p_version) → jsonb` | jefe/suplente (lo suyo); moderador (todo, etapa 4) | mismas reglas de fecha: futuro libre; hoy solo sala/hora; misma duración; material confirmado → solicitado si cambia la fecha; marca publicada/cierre; `cambios` con `lote` |
| `fn_intercambiar(p_a, p_b, p_version_a, p_version_b)` · `fn_recorrer(p_programacion, p_sala, p_inicio)` | moderador; jefe en sus salas | bloquea en orden las claves `(sala, fecha)` con `pg_advisory_xact_lock`; `set constraints programaciones_sin_traslape deferred`; actualiza; `set constraints … immediate` dentro de la función |
| `fn_desprogramar(p_programacion, p_motivo)` | jefe/suplente | solo fechas futuras; libera; Piso: `app.soltar_programado` (§5) |
| `fn_deshacer_cambio(p_lote uuid)` | quien lo hizo, ≤ 10 min, sin cambios posteriores | reaplica `antes` de cada fila del lote |
| `fn_ordenar_cola(p_cola, p_ids uuid[])` | jefe/suplente | ids del servicio |
| `fn_marcar_material(p_cirugia o p_estancia, p_estado)` | jefe/suplente | — |
| `fn_solicitar_externa(p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid) → uuid` | médico de base o jefe (`exigir_captura` + tipo) | NSS y agregado obligatorios; las tres fechas vigentes según `configuracion_servicio.quirofano` (§4.3); si falta o vence, error en llano; no aparta fecha |
| `fn_publicar_dia(p_fecha) → uuid` | jefe/suplente | candado exclusivo `(servicio, fecha)`; toda escritura de esa fecha toma el compartido |
| `cirugia_de_token(p_hash bytea) → uuid` | authenticated del mismo servicio | token `cierre_cirugia` vigente y de `app.servicio_id()` |
| `fn_cerrar_cirugia(p_cirugia, p_datos jsonb, p_via, p_clave)` | jefe, base, residente (`exigir_captura`) | estado programada (o urgencia); herida obligatoria; consume el token; dispara Rx (trigger existente `0139:41`) y Hb (>100 ml, §8) |
| `fn_suspender(p_cirugia, p_tipo, p_causa, p_detalle, p_que_falta, p_via)` | igual | causa en la lista oficial; libera la programación; `soltar_programado` |
| `fn_solicitar_urgencia(p_paciente jsonb, p_datos jsonb, p_clave) → uuid` | jefe, base, residente | paciente del censo del servicio o nuevo provisional |
| Etapa 4: `fn_abrir_ciclo`, `fn_mover_junta`, `fn_pausar_colegiada`, `fn_cerrar_colegiada(p_ciclo)`, `fn_cargar_colegiada(…)`, `fn_solicitar_cambio`, `fn_resolver_cambio`, `fn_marcar_asistencia`, `fn_guardar_compromiso`, `fn_revisar_compromiso`, `fn_guardar_persona_colegiada`, `fn_enlace_publico(p_accion)` | moderador (todo); médico de la colegiada y jefe (su servicio del hospital, en `carga`); `fn_cerrar` solo moderador | fase del ciclo; hospitalizado → aviso «lleva N días… cama X» (lo devuelve la lectura previa) |
| `tablero_colegiado(p_desde date, p_hasta date) → jsonb` | jefe, base, residente, colegiada, moderador | unidad de `unidad_quirofano()`; **no** devuelve la lista de listos de ningún servicio |
| Etapa 5: `solicitudes_del_proveedor(p_desde, p_hasta)`, `proximos_por_programar()`, `fn_responder_material(p_opcion, p_claves text[], p_nota)` | proveedor (`servicio_proveedor()` y `contexto_acceso().referencia`) | solo opciones con `proveedor_ref` = su empresa; con fecha a ≤ 30 días; responde hasta el día anterior |
| `programacion_publica(p_hash bytea) → jsonb` | **solo `service_role`** (`privilegiado/`) | token vigente, no apagado ni caducado; ciclo cerrado; freno con `app.registrar_intento` |

Auditoría: todas las tablas con `auditoria.activar`; `programacion_cambios` es además el registro de
dominio; impresos y enlace público anotan lectura en `auditoria.lecturas` (`app.registrar_lectura`).

---

## 3. Tiempo real

| Tema | Quién se suscribe | Qué se emite | Cómo |
|---|---|---|---|
| `en-vivo:<servicio>` (existe, `0590_en_vivo.sql:109`) | Piso y el tablero del servicio | cambios de `cirugias` y `cirugia_preparacion` (ya avisan, `0690`) | sin cambios: el paciente «Programado» se ve en Piso al instante |
| **`quirofano:<unidad>`** (nuevo, Q0) | tablero del servicio, modo colegiado, panel del moderador | `{sala, fecha, servicio_hospital, por}` (ids opacos y fecha; nunca paciente) al escribir `programaciones_quirofano`, `cirugias_otros_servicios`, `colegiada_*`, `salas`, excepciones, `solicitudes_material` | disparador `app.quirofano_avisar()` con el mismo patrón de `app.en_vivo_enviar` (`0690:41`: una señal por transacción y clave, un fallo nunca tumba la escritura); política nueva en `realtime.messages` por `app.instalar_en_vivo_quirofano()`: `topic = 'quirofano:' || app.unidad_quirofano()` |

Respaldo por sondeo: `app.quirofano_version(p_desde date, p_hasta date) → text` (huella de las
tablas anteriores en ese rango, servicio o unidad de la sesión), como `app.en_vivo_version`. El
proveedor no usa canal: su página recarga al volver al frente y cada 60 s.

---

## 4. Aplicación

Next 16 con `cacheComponents: true` (`next.config.ts:22`): datos dinámicos dentro de `<Suspense>`,
`connection()` en rutas de PDF, **nada de `"use cache"`, `cacheTag` ni `unstable_cache`**. Leer
`node_modules/next/dist/docs/` antes de escribir rutas y acciones (instalar con `npm ci`).

### 4.1 Rutas

| Ruta | Quién | Qué |
|---|---|---|
| `src/app/(personal)/quirofano/page.tsx` | jefe, suplente, base, residente | Mi servicio: colas + tablero (`?vista=dia|semana|mes&fecha=`); botón «Solicitar cirugía de urgencia» arriba |
| `quirofano/solicitar/page.tsx`, `quirofano/mis-solicitudes/page.tsx` | médico de base, jefe | solicitud de consulta externa y su estado |
| `quirofano/urgencia/page.tsx` | todo el servicio | urgencia y paquete |
| `quirofano/cierre/[cirugia]/page.tsx` | todo el servicio | cierre (QR o a mano) |
| `quirofano/configuracion/page.tsx` | quien configura | pestañas Salas y turnos · Servicios · Festivos · Vigencias (etapa 4 agrega Colegiada y Personas) |
| `quirofano/colegiado/page.tsx` | Piso (ver), jefe (cargar), moderador (todo) | modo colegiado |
| `(personal)/colegiada/` (existe) | sesión de la colegiada | Quirófano reemplaza `[data-reservado-quirofano]` (`VistaColegiada.tsx:184`) con el mismo componente del modo colegiado |
| `(personal)/proveedor/` (existe) | proveedor | reemplaza `[data-reservado-quirofano]` (`VistaProveedor.tsx:123`) |
| `(publico)/q/[token]/route.ts` | QR | canjea el token (con sesión del servicio) y redirige a `/quirofano/cierre/<id>`; sin sesión, a `/entrada` y de vuelta |
| `(publico)/programacion/[token]/page.tsx` | enlace público | solo lectura; `noindex`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer` |
| `src/app/api/quirofano/pdf/route.ts` | según el impreso | un POST por tipo (`hoja_dia`, `hoja_quirurgica`, `paquete_urgencia`, `acta`, `anexo`, `vale`, `concentrado`), como `src/app/api/formatos/route.ts` |

`BLOQUES_PRONTO` (`src/lib/navegacion/bloques.ts:148`) → `BLOQUES` en Q0. El proxy
(`src/proxy.ts:223-245`) ya confina a la colegiada en `/colegiada` y al proveedor en `/proveedor`;
`/q/` y `/programacion/` se agregan a lo público.

### 4.2 Capas

- **Dominio puro** `src/lib/dominio/quirofano/` (cada uno con `*.test.ts`):
  `tiempo.ts` (traslape `[)`, huecos libres de una sala y día, primer hueco donde cabe una
  duración, cabe/no cabe al soltar, preparación entre cirugías, fin de turno), `turnos.ts` (turno de
  una hora, día quirúrgico del nocturno, fin de semana = jornada acumulada), `tramos.ts` (espejo de
  `app.dueno_del_tramo`), `colas.ts` (orden sugerido: piso cadera con reloj → estancia → niños y
  mayores; externa RT y prolongados → EG → sin incapacidad; filtros RT/EG; orden por estancia,
  incapacidad y espera), `vigencias.ts` (protocolo de externa y «vence antes de la cirugía»),
  `incapacidad.ts` (píldora RT/EG, roja > 100 días), `festivos.ts` (Pascua, n-ésimo lunes,
  sexenio), `dias-habiles.ts` (semáforo a 20 días hábiles), `nombre-cirugia.ts` («3 de diciembre,
  turno matutino, primera hora»), `causas.ts`, `material.ts` (estado derivado de opciones),
  `ciclo.ts` (fase), `colores.ts` (12 colores; sin repetir entre los que comparten sala ese día),
  `sangre.ts`. Fechas y zona solo con `src/lib/dominio/fechas.ts` (`paredEnZona`, `ZONA_HORARIA`
  como respaldo) y la zona que manda el servidor.
- **Datos** `src/lib/datos/quirofano/` (lecturas con el cliente de la sesión; `.eq("servicio_id",…)`
  aunque la RLS ya filtre; tipos de `src/tipos/bd.ts` regenerados con `npm run tipos:bd`).
- **Acciones** `src/lib/servidor/quirofano/*.ts` (`"use server"`; la unidad y el servicio nunca
  vienen del cliente). Solo `programacion-publica.ts` va en `src/lib/servidor/privilegiado/`
  (comprueba el token en la base antes de leer nada).
- **Componentes** `src/componentes/quirofano/`: `BarraCalendario` (flechas, título, Día | Semana |
  Mes, «Volver a la semana»), `TableroDia` (columnas de sala con **ancho seguro** y desplazamiento
  lateral con la columna de turnos fija), `TableroSemana`, `TableroMes` (solo pantallas grandes),
  `Tarjeta` (hora, paciente, diagnóstico, cirugía; colores e iconos), `Burbuja` (no se cierra al
  desplazar; cierra fuera, botón o Esc), `Cola` (pestañas Piso · Consulta externa · Suspendidas ·
  Detenidos, dos líneas por renglón), `Arrastre` (eventos de puntero con `setPointerCapture`, la
  tarjeta en la mano, autodesplazamiento en bordes, ratón y dedo, sin librería), `HojaProgramar`
  (solo la primera vez), `AvisoDeshacer`, `MoverA` (mini tablero), `Desplazable` (barra delgada que
  aparece al desplazar y sigue el tema). Tokens y movimiento según `.claude/skills/apple-design/`.
  `src/componentes/calendario/` (FullCalendar y la regla vieja de «2 por turno»,
  `ocupacion.ts:1-12`) **no** se usa para el tablero.
- **Impresos** `src/lib/pdf/plantillas/quirofano/`: hoja del día, hoja quirúrgica (se conecta la que
  ya existe, `src/lib/pdf/plantillas/hoja-cirugia.tsx` con `CodigoQR` y `CodigoBarras`), paquete de
  urgencia (tres páginas), acta, anexo, vale y concentrado; estética del censo (`censo-estilos.ts`,
  `membrete-censo.ts`, logo de la identidad de la unidad, 0390). Servidor en
  `src/lib/servidor/quirofano/impresos.ts`, con `renderizar.ts` y `respuesta.ts` de `src/lib/pdf/`.

### 4.3 Configuración del servicio

`configuracion_servicio.quirofano` (`0002:70`) hoy guarda turnos, tiempo muerto y «cirugías por
turno sin aviso» y los edita Jefatura › Servicio (`src/app/(personal)/jefatura/servicio/Servicio.tsx:133-157`,
`src/lib/dominio/configuracion.ts:176-230`). Turnos y preparación pasan al hospital (§1.3); en ese
JSON quedan solo las llaves del servicio: `vigencia_vpo_meses` 6, `vigencia_vpa_meses` 3,
`vigencia_labs_meses` 3, `espera_semaforo_dias_habiles` 20. La pantalla de Jefatura deja de editar
turnos (Q1P).

---

## 5. Integración con Piso sin tocar sus pantallas

**Paso a «Programado».** `app.fn_preparar_cirugia` (`0047_censo_decisiones_operaciones.sql:450`)
ya fija la fecha en `cirugia_preparacion` y pasa la estancia a `programado`, pero exige `es_jefe()` y
`exigir_captura()`: un moderador que mueve en la colegiada a un hospitalizado no pasaría. Q2A extrae
su cuerpo a **`app.preparar_cirugia_interna(p_cirugia, p_fecha)`** (sin grant; la llaman solo
funciones que ya comprobaron) y deja `fn_preparar_cirugia` como envoltura con sus mismas
comprobaciones. `fn_programar` crea la cirugía de Piso (`origen 'piso'`, diagnóstico de la estancia,
cirujano = tratante de fábrica), su programación, y llama a la interna; `fn_cambiar_estado`
(`0422_estados_automaticos.sql:128`) ya exige una cirugía `programada` para «programado», y el
disparador de 0152 cierra solo el pendiente «Programar cirugía». Mover de fecha vuelve a llamar a la
interna (borra las tareas del día previo, como hoy).

**Soltar «Programado».** `app.estado_derivado` (`0640_fondo_protocolo_anular_posquirurgico.sql:337`)
no saca a nadie de `programado`. Q2A agrega `app.soltar_programado(p_estancia)` (interna): si ya no
queda cirugía `programada`, pone `estado_manual = false`, estado `recien_ingresado` y llama a
`app.recalcular_estado`, que lo deja donde diga su protocolo y hace renacer «Programar». La usan
desprogramar, suspender y cancelar.

**Nombre de la cirugía.** `app.cirugia_programada_de(p_estancia) → jsonb` (Q2A, invoker):
`{fecha, turno, orden, inicio, texto}` con `texto` = «3 de diciembre, turno matutino, primera hora».

**Encargos para la sesión de Piso** (se piden; Quirófano no toca sus pantallas):

| Encargo | Qué necesita Piso | Cómo se avanza sin él |
|---|---|---|
| E1 · Nombre de la cirugía en ficha y censo | llamar `app.cirugia_programada_de` en la ficha, la tarjeta del censo, el pase y el impreso | Piso ya muestra la fecha de `cirugia_preparacion` (`HoyEnElPiso.tsx:2201`) |
| E2 · Buscador del censo con CIE-10 completo | revisar con Q2C el orden de resultados (§6) en el ingreso; nada que programar | la función es la misma (`buscar_diagnosticos_ingreso`, `0071`): el catálogo completo llega solo |
| E3 · Paso al censo del paciente de externa | en «Ingresar», al teclear NSS y agregado, ofrecer ligar la cirugía programada (la base ya recibe `p_cirugia_id`, `0440_reingreso_por_afiliacion.sql:60,253`) | Q3C agrega un disparador en `cirugias` (cambio de `estancia_id` con cirugía `programada`) que llama a la interna: el ingresado queda «Programado» |
| E4 · Vale de material por el panel nuevo | sustituir el vale de texto libre por el panel de opciones (etapa 5) | `material_solicitado_de` sigue siendo la fuente de «Solicitado» |
| E5 · Hb de control automática (si Ángel confirma §8) | — (la crea `fn_cerrar_cirugia` como pendiente de regla `hbc_<cirugía>`) | — |

Funciones de Piso que Quirófano **llama** (lectura o interna): `app.protocolo_de`,
`app.protocolo_excepcion_vigente` (`0641:106`), `app.material_solicitado_de`, `app.dias_estancia`,
el reloj de cadera (`metas_tiempo`, `0007`), `app.recalcular_estado`, `app.fn_programar_sin_protocolo`
(`0641:230`, la única salida del camino detenido).

---

## 6. Catálogos CIE-10 y CIE-9 completos

**Fuente oficial** (Secretaría de Salud, DGIS / CEMECE, catálogos de la NOM-024-SSA3-2012),
**verificada el 11-dic-2026**:

| Catálogo | Página | Archivo (descargado y abierto) | Renglones |
|---|---|---|---|
| CIE-10 (rev. abril 2024) | http://www.dgis.salud.gob.mx/contenidos/intercambio/diagnostico_gobmx.html | http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/DIAGNOSTICOS_20240416.zip (2.9 MB; un `.xlsx`, hoja `CIE-ABRIL-2024`) | 14 498 (1 811 de 3 caracteres y 12 687 de 4; columna `VALID` = SI en 12 551; un renglón `9999` de relleno) |
| CIE-9-MC (feb 2024) | http://www.dgis.salud.gob.mx/contenidos/intercambio/procedimientos_gobmx.html | http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/PROCEDIMIENTO_202402.xlsx (0.5 MB, hoja `Catálogo-CIE9MC`) | 4 978 (264 claves con `X` y 126 con letra en extensiones mexicanas, p. ej. `00A1`, `016X`) |

Columnas que se toman: CIE-10 `CATALOG_KEY`, `NOMBRE`, `VALID`, `LSEX`/`LINF`/`LSUP` (no se usan aún);
CIE-9 `CATALOG_KEY`, `PRO_NOMBRE`, `PROCEDIMIENTO_TYPE`, `SEX_TYPE`.

**Carga.**
- Un guion sin dependencias (`scripts/cie/generar-migracion.py`: lee el `.xlsx` con `zipfile` y
  `xml.etree`, corre con `python3 -I`) genera la migración de datos; la migración es lo que se
  revisa y se guarda. Formato canónico: CIE-10 `S720 → S72.0` (cabe en el check de `0007:90`);
  CIE-9 `7935 → 79.35`, `00A1 → 00.A1`.
- CIE-10: `insert … on conflict (cie10) do update set descripcion_oficial = excluded…, valido =
  excluded.valido` **sin tocar** `descripcion`, `sinonimos` ni `region_anatomica` de los 126 de
  `0008_semilla_cie10_ortopedia.sql`. Columnas nuevas en `cat_diagnosticos`: `descripcion_oficial`
  (texto de la DGIS) y `valido boolean`. La `descripcion` de los nuevos va en tipo oración (la DGIS
  la da en mayúsculas).
- CIE-9: tabla global nueva **`cat_cie9`** (`codigo text pk` check `^[0-9]{2}(\.[0-9A-Z]{1,2})?$`,
  `descripcion`, `descripcion_oficial`, `valido`, `sinonimos text[]`, `busqueda_texto` y `busqueda`
  generadas con `app.texto_de_busqueda` como `cat_diagnosticos`, mismos índices GIN y
  `text_pattern_ops`). No reemplaza `cat_procedimientos` (`0007:112`), que es del servicio y trae
  `hb_control` y sinónimos de ortopedia: el buscador de operación une los dos (primero los del
  servicio con su `cie9mc`, luego el catálogo global).
- Tamaño: ~1.06 MB de SQL para la CIE-10 y ~0.3 MB para la CIE-9; tabla de diagnósticos con índices
  13 MB; carga en 6.4 s en local. Idempotente (volver a correrla no cambia nada).

**Rendimiento, medido** (Postgres 16 local, catálogo completo cargado, `app.buscar_diagnosticos`
de `0007:231` sin cambios, 8 resultados): «fractura humero» 16 ms · «fx cadera» 12 ms · «colles»
28 ms · «S72» 4 ms · «diabetes» 7 ms · «fra» 13 ms · «gonartrosis» 6 ms. La velocidad se conserva;
**la calidad no del todo**: «colles» trae «calles y carreteras» (X/Y/W), «fx cadera» mezcla
«calcáneo», y aparecen categorías de 3 caracteres que la DGIS marca no válidas (S72, S12). Q2C
ajusta el orden antes de entregar: (1) solo `valido` salvo que se teclee el código; (2) bonificación
a renglones con sinónimos o región (los de ortopedia); (3) umbral de trigramas en 0.6 para palabras
cortas; (4) prueba SQL con esas siete búsquedas y lo que debe salir primero. Medición repetible:
`supabase/tests/880_catalogos_cie.sql` con `explain (analyze)` y tope de 50 ms por búsqueda.

---

## 7. Plan de obra

### 7.0 Rangos de migraciones (bloques de 10, sin huecos que choquen)

| Rango | Paquete | Rango | Paquete |
|---|---|---|---|
| 0850–0859 | Q0 Contrato | 0940–0949 | Q3B Cierre y suspensión |
| 0860–0869 | Q1 Hospital (salas, turnos, servicios, reparto) | 0950–0959 | Q3C Urgencias y paso de externa al censo |
| 0870–0879 | Q1F Festivos y días hábiles | 0960–0969 | reserva: ajustes de etapas 1–3 |
| 0880–0889 | Q2C Catálogos CIE | 0970–0979 | Q4A Ciclo de la colegiada |
| 0890–0899 | Q2B Solicitud de consulta externa | 0980–0989 | Q4B Tablero colegiado, moderador y cambios |
| 0900–0919 | Q2A Programación (dos bloques) | 0990–0999 | Q4C Personas, acta y enlace público |
| 0920–0929 | reserva: lecturas del tablero (Q2T si hace falta) | 1000–1009 | Q5A Solicitud de material |
| 0930–0939 | Q3A Publicar y hojas | 1010–1019 | Q5B Página del proveedor |
| | | 1020–1039 | reservado a la sesión «Material» (catálogo, plantillas, proveedores) |

Regla de cada paquete: migraciones en su rango y en orden; prueba SQL con el número de su primera
migración (`supabase/tests/0NNN_*.sql`) que **siembra dos unidades** y comprueba que la vecina no
ve ni toca nada (lectura, escritura y cada función con identificadores de la otra); guardas 12, 17,
18, 19 y 21 al día en `999_guardas_globales.sql`; clasificación de cada tabla en
`supabase/demo/vaciar-pacientes.sql` (`vaciar_clase`, línea 88; con `vaciar_estricto=1` una tabla
sin clasificar detiene todo); `npm run lint`, `tipos`, `pruebas`, `build` y `BD_LOCAL=<paquete>
npm run bd:todo` en verde.

### 7.1 Etapa 0 · Contrato

**Q0 · Contrato de Quirófano** — 0850–0859 · **arranca YA**.
- Alcance: enums de §1.1; columnas nuevas de `cirugias` y `unique (id, servicio_id)`;
  `tokens_recurso` con servicio y unidad; `solicitudes_material` (§1.4) con su RLS; funciones de
  §2.1 y `app.zona_horaria_unidad`/`app.hoy_de_la_unidad`; tema `quirofano:<unidad>` (disparador
  genérico, política, `app.quirofano_version` vacía que los demás amplían); `app.unidad_quirofano`
  en envolventes de la guarda 19. App: `src/lib/dominio/quirofano/tipos.ts` (tipos del contrato),
  `src/lib/en-vivo` acepta el segundo tema, ruta `/quirofano` con esqueleto, bloque fuera de
  `BLOQUES_PRONTO`.
- Archivos: `supabase/migrations/0850_*`, `supabase/tests/0850_quirofano_contrato.sql`,
  `999_guardas_globales.sql`, `src/lib/dominio/quirofano/`, `src/lib/en-vivo/`,
  `src/app/(personal)/quirofano/page.tsx`, `src/lib/navegacion/bloques.ts`, `src/tipos/bd.ts`.
- Pruebas: `unidad_quirofano` para cada grupo (jefe, suplente, base, residente, colegiada,
  moderador, proveedor → nulo, kiosko → nulo); `solicitudes_material` vecina invisible.
- Vaciar: `solicitudes_material` → vaciar.
- Terminado: contrato fusionado en `quirofano`; tipos regenerados; Piso intacto (`bd:todo` completo).

### 7.2 Etapa 1 · Salas, turnos y festivos

**Q1 · Hospital** — 0860–0869 · tras Q0.
- Alcance: `servicios_hospital` (con siembra de fábrica), `quirofano_unidad`, `quirofano_turnos`,
  `salas`, `sala_servicios_permitidos`, `sala_semana_tipo`, `sala_excepciones`; funciones de
  configuración de §2.3; `app.dueno_del_tramo`; lectura `app.configuracion_quirofano() → jsonb`;
  estreno del anfitrión desde la configuración. Dominio `tramos.ts`, `turnos.ts`, `colores.ts`.
- Archivos: `supabase/migrations/0860_*`, `supabase/tests/0860_quirofano_hospital.sql`,
  `src/lib/dominio/quirofano/{tramos,turnos,colores}.ts`, `src/lib/datos/quirofano/configuracion.ts`,
  `src/lib/servidor/quirofano/configuracion.ts`.
- Pruebas SQL: dos unidades; sala fija llena la semana tipo; lista de permitidos se respeta; quitar
  sala con cirugía futura falla (con una programación sembrada a mano); abreviatura única por unidad
  (la misma en otra unidad sí); `dueno_del_tramo` con excepción, sin turno y fin de semana; quien no
  configura recibe 42501. Unitarias de los espejos TS con los mismos casos.
- Vaciar: todas → conservar (configuración).
- Terminado: la configuración completa se puede hacer por funciones; lecturas de cada grupo.

**Q1F · Festivos y días hábiles** — 0870–0879 · tras Q0 (puede escribirse ya; fusiona después).
- Alcance: `festivos`, `app.festivos_de_fabrica(anio)`, `app.festivos_de(p_desde, p_hasta)`,
  `app.dias_habiles_entre(p_desde, p_hasta)` (lunes a viernes sin festivos de la unidad);
  `fn_guardar_festivo`; siembra de la jornada electoral 2027. TS `festivos.ts`, `dias-habiles.ts`.
- Pruebas: Pascua 2026–2030 contra tabla conocida; terceros lunes; 2030-10-01; quitar uno de
  fábrica y agregar otro; vecina no ve.
- Vaciar: `festivos` → conservar.
- Terminado: SQL y TS dan lo mismo en 10 años de prueba.

**Q1P · Pantallas de configuración** — sin migraciones (si necesita, en 0960) · tras Q1 y Q1F.
- Alcance: `quirofano/configuracion` con Salas y turnos (lista angosta + editor, «¿fija de un solo
  servicio?», qué servicios, turnos que opera, semana tipo, excepciones, «No se ofrece»), Servicios
  (dos grupos, casillas compactas, abreviatura y color), Festivos, Vigencias del servicio; Jefatura ›
  Servicio deja de editar turnos (`Servicio.tsx`, `configuracion.ts`). En teléfono, tocar una sala
  abre su pantalla con «Atrás».
- Pruebas: e2e `e2e/quirofano-configuracion.spec.ts` (agregar, renombrar, quitar con aviso, semana
  tipo de sala fija); capturas claro y oscuro.
- Terminado: cumple `quirofano-colegiada.md` §6.6 en Salas y Servicios y la maqueta
  `quirofano-colegiada.html` (pestañas `CFGT`).

### 7.3 Etapa 2 · Tablero del servicio y programar

**Q2C · Catálogos CIE-10 y CIE-9** — 0880–0889 · **arranca YA** (no depende de Q0: crea
`cat_cie9`; Q0 deja la columna `procedimiento_planeado_cie9` sin llave foránea y Q2C la agrega).
- Alcance: §6 completo; `app.buscar_cie9(texto, limite)` (une `cat_procedimientos` del servicio y
  `cat_cie9`); ajuste de orden de `app.buscar_diagnosticos`; componente `BuscadorCie` en
  `src/componentes/quirofano/` igual al de Piso (se elige el código y luego se escribe el texto).
- Archivos: `scripts/cie/`, `supabase/migrations/0880_*` (datos en archivos aparte si pasan de
  1 MB), `supabase/tests/0880_catalogos_cie.sql`, `999_guardas_globales.sql`.
- Pruebas: conteos (14 497 y 4 978), idempotencia, los 126 sinónimos intactos, las siete búsquedas
  de §6 con su primer resultado esperado y tope de tiempo, guardas.
- Vaciar: `cat_cie9` → conservar.
- Terminado: medición repetida y anotada en el reporte; encargo E2 avisado.

**Q2T · Tablero (dominio y componentes)** — sin migraciones · **arranca YA** con datos de muestra;
se conecta tras Q2A.
- Alcance: dominio `tiempo.ts`, `colas.ts`, `vigencias.ts`, `incapacidad.ts`, `nombre-cirugia.ts`,
  `sangre.ts`; componentes de §4.2 (barra, tableros Día/Semana/Mes, tarjeta, burbuja, cola,
  arrastre, mover al instante con «Deshacer», hoja de programar, desplazable); página de muestra
  bajo `src/app/muestra/` mientras no hay datos.
- Pruebas: unitarias de traslape, huecos, primer hueco, cabe al soltar, orden de colas, vigencias y
  nombre; e2e de arrastre con ratón y con toque (`e2e/quirofano-arrastre.spec.ts`); sin vista de mes
  en pantallas pequeñas.
- Terminado: la maqueta `quirofano-servicio.html` reproducida con datos de muestra y aprobada en
  capturas.

**Q2B · Solicitud de consulta externa** — 0890–0899 · tras Q0 (y Q2C para el buscador; puede usar
texto libre hasta que llegue).
- Alcance: `solicitudes_externa`; `fn_solicitar_externa`; búsqueda/alta de paciente por NSS y
  agregado; incapacidad en `incapacidades`; archivos por punto del protocolo; vigencias en
  `configuracion_servicio.quirofano`; `app.mis_solicitudes()`; `app.cola_externa()` (días esperando
  en días hábiles con Q1F, RT/EG/prolongada, prioridad, quién mandó, vigencia más próxima). Pantallas
  `quirofano/solicitar` y `mis-solicitudes`.
- Pruebas SQL: no se envía con fecha vencida o faltante (mensaje en llano); NSS + agregado de la
  vecina no se encuentra; residente recibe 42501; clave repetida no duplica. e2e de la solicitud.
- Vaciar: `solicitudes_externa` → vaciar.
- Terminado: el médico envía y ve su solicitud; la cola externa la lee el jefe.

**Q2A · Programación** — 0900–0919 · tras Q1 y Q2C (Q1F para avisos de festivo; `cirugias_otros_servicios` lleva llave a `cat_cie9`).
- Alcance: `programaciones_quirofano`, `programacion_cambios`, `cola_orden`,
  `cirugias_otros_servicios` (tabla y RLS; su captura es de Q4B); llave de
  `cirugias.programacion_actual_id`; `fn_programar`, `fn_mover_programacion`, `fn_intercambiar`,
  `fn_recorrer`, `fn_desprogramar`, `fn_deshacer_cambio`, `fn_ordenar_cola`, `fn_marcar_material`;
  `app.preparar_cirugia_interna`, `app.soltar_programado`, `app.cirugia_programada_de`; lecturas
  `app.cola_piso()` (con Detenidos y «Sin protocolo completo»), `app.tablero_servicio(p_desde,
  p_hasta)` (salas propias + renglón «En sala colegiada»), `app.quirofano_mes(p_mes)`; avisos de
  `quirofano_version`. Conexión de Q2T a datos reales y acciones.
- Archivos: `supabase/migrations/0900_*`–`0919_*`, `supabase/tests/0900_programacion.sql`,
  `supabase/tests/concurrencia_quirofano.sh` (dos conexiones toman el mismo tramo: entra una),
  `src/lib/datos/quirofano/`, `src/lib/servidor/quirofano/programar.ts`.
- Pruebas: exclusión con dos servicios de la misma unidad (choca aunque no se vean) y de unidades
  distintas (no choca, salas distintas); intercambio y recorrido atómicos; mover hoy solo sala u
  hora; Piso pasa a «Programado» y vuelve al desprogramar (y renace «Programar»); material
  confirmado vuelve a solicitado al cambiar de fecha; el error no trae el `DETAIL`; vecina no ve ni
  mueve (con ids reales); deshacer pasados 10 min falla.
- Vaciar: `programaciones_quirofano`, `programacion_cambios`, `cola_orden`,
  `cirugias_otros_servicios` → vaciar.
- Terminado: programar desde la cola en ≤ 3 toques; mover al instante; e2e
  `e2e/quirofano-programar.spec.ts`; encargo E1 enviado a Piso.

### 7.4 Etapa 3 · Día de quirófano

**Q3A · Publicar y hojas** — 0930–0939 · tras Q2A.
- Alcance: `publicaciones_dia`, `impresos_quirofano`; `fn_publicar_dia`; marca «cambió después de
  publicar» y «reimprimir su hoja»; token `cierre_cirugia` por hoja (`tokens_recurso`); folio de la
  cirugía; plantillas hoja del día y hoja quirúrgica (QR al `/q/<token>`, código de barras con el
  folio); ruta `api/quirofano/pdf`.
- Pruebas: publicar dos veces da versión 2 solo si cambió algo; token de la vecina no abre;
  PDF con `no-store`; pruebas de plantilla (`*.test.tsx` como `censo-estilos.test.tsx`).
- Vaciar: `publicaciones_dia`, `impresos_quirofano` → vaciar (tokens ya están en vaciar).
- Terminado: maqueta `quirofano-dia-y-hojas.html` impresa igual (capturas de PDF).

**Q3B · Cierre, suspensión y cancelación** — 0940–0949 · tras Q2A (la ruta `/q/` puede esperar a Q3A).
- Alcance: columnas de cierre, `cirugia_material_usado`, `cirugia_suspensiones`, causas oficiales;
  `fn_cerrar_cirugia`, `fn_suspender`; «Sin cierre registrado» al leer (§8, duda 3) y lista para el
  jefe; reprogramar una suspendida sin recapturar; formulario de cierre en 7 toques; `/q/[token]`.
- Pruebas: herida obligatoria; Rx de control nace (0139); Hb solo con > 100 ml; suspendida vuelve a
  la pestaña con su causa; cancelada no; el token se consume; residente sí cierra; vecina no.
- Vaciar: `cirugia_material_usado`, `cirugia_suspensiones` → vaciar.
- Terminado: e2e `e2e/quirofano-cierre.spec.ts` contando toques.

**Q3C · Urgencias y paso de externa al censo** — 0950–0959 · tras Q0; el cierre reutiliza el
formulario de Q3B; el paquete, la plantilla de Q3A.
- Alcance: `cirugia_urgencias`; `fn_solicitar_urgencia`; guardia de entrada; paquete de tres hojas
  (solicitud con QR, laboratorios con renglones en blanco, banco de sangre con tabla de cruce; sin
  sangre, dos hojas); disparador de E3 (externa ligada a una estancia queda «Programado»).
- Pruebas: urgencia de las 03:40 cuenta en la guardia del día anterior; paciente provisional sin
  NSS; vecina no.
- Vaciar: `cirugia_urgencias` → vaciar.
- Terminado: e2e de urgencia con paquete.

### 7.5 Etapas 4 y 5 (paquetes)

- **Q4A · Ciclo** (0970–0979; tras Q2A): `colegiada_juntas`, `colegiada_ciclos`, fase derivada,
  tarea programada **unidad por unidad** que abre el ciclo y avisa si no se cerró (un error de una
  unidad no detiene a las demás); controles manuales; pausa.
- **Q4B · Tablero colegiado y moderador** (0980–0989; tras Q4A): `app.tablero_colegiado`,
  captura de `cirugias_otros_servicios`, propuestas en sala colegiada o disponible, mover cualquier
  cirugía (aviso de hospitalizado), intercambiar o recorrer, `colegiada_compromisos`,
  `colegiada_asistencias`, suspendidas a mano, cerrar (autoriza), `colegiada_solicitudes_cambio`;
  hueco `/colegiada`.
- **Q4C · Personas, acta y enlace** (0990–0999; tras Q4A, en paralelo con Q4B): `colegiada_personas`
  sobre el alta en bloque de Acceso (`fn_alta_colegiada_en_bloque`, `codigosParaModerador`), acta y
  anexo (contenido congelado + foto opcional), `privado.colegiada_enlaces`, página pública,
  envío del enlace (encargo a la sesión Telegram: plantilla nueva y canal correo).
- **Q5A · Solicitud de material** (1000–1009; tras Q2A): opciones 1–3, estados, panel único para
  Piso y externa (E4), vale, «Detenidos».
- **Q5B · Proveedor** (1010–1019; tras Q5A): `solicitudes_del_proveedor`, «Próximos por
  programar» (solo lectura, textos exactos de la spec), confirmar clave por clave, concentrado,
  versión de escritorio; hueco `/proveedor`.
- **Catálogo** (1020–1039): de la sesión «Material».

### 7.6 Qué arranca ya y qué espera

| Arranca ya | Espera a Q0 | Espera a Q1 | Espera a Q2A |
|---|---|---|---|
| **Q0**, **Q2C**, **Q2T** (dominio y componentes con muestra) | Q1, Q1F, Q2B, Q3C (base) | Q1P (y Q1F), Q2A (y Q2C) | Q3A, Q3B, Q4A, Q5A |

---

## 8. Riesgos, dudas y contradicciones

### 8.1 Dudas que requieren a Ángel (con recomendación)

1. **Fin de fábrica del turno nocturno** («de 8:30 en adelante»). Hace falta para «pasarse del
   turno» y para saber de qué día es una cirugía de madrugada. *Recomiendo 08:00 del día siguiente.*
2. **Una sola hoja quirúrgica.** Piso ya tiene el formato «Hoja quirúrgica» (`src/lib/dominio/formatos.ts:58`)
   y Quirófano imprime la suya con QR. *Recomiendo que la de Quirófano sea la única cuando la
   cirugía tiene fecha, y que el botón de Piso imprima esa.*
3. **«Sin cierre registrado» sin botón de entró.** La regla del 30-nov contaba 6 h desde la entrada;
   ahora las horas se capturan al cerrar, y el umbral guardado dice 24 h (`0002:46`). *Recomiendo:
   fin programado + 6 h (configurable); en urgencia, solicitud + 6 h.*
4. **Hb automática solo con más de 100 ml** (11-dic). Hoy además se sugiere por cirugía mayor al
   capturar la salida del operado (`0047:173-178`). *Recomiendo: automática por > 100 ml en el
   cierre; la sugerencia por cirugía mayor se queda como está.*
5. **Quién configura salas y festivos del hospital** mientras no hay otro moderador. *Recomiendo:
   moderadores y el jefe titular o suplente del servicio anfitrión; la primera vez, el titular
   estrena el anfitrión.*
6. **Sangre de los pacientes de Piso**: Piso no guarda paquetes por cirugía. *Recomiendo capturarla
   en la hoja de programar, con el tipo precargado de `pacientes.tipo_sangre`.*
7. **Cancelar a un hospitalizado.** *Recomiendo que vuelva al estado que diga su protocolo y Piso
   decida (sin cambio automático a «en evolución»).*
8. **Paso al censo del paciente de externa** (falta diseñar, etapa 3). *Recomiendo E3: en «Ingresar»,
   el NSS ofrece ligar la cirugía programada y el paciente entra «Programado».*

### 8.2 Contradicciones encontradas

| # | Dónde | Qué | Qué manda |
|---|---|---|---|
| 1 | `quirofano-servicio.md`, `quirofano-dia.md`, `quirofano-colegiada.md` (encabezados) | dicen «borrador… No autoriza a construir»; `quirofano.md` dice aprobado el 11-dic | `quirofano.md`; actualizar los encabezados |
| 2 | `quirofano-servicio.html` (constante `TUR`) | «Jornada acumulada 08:00–20:00» como un cuarto turno | la spec (10-dic): sábado y domingo con los tres turnos |
| 3 | `0002:70` y Jefatura › Servicio | turnos, tiempo muerto y «cirugías por turno sin aviso» por servicio | salas, turnos y preparación del hospital; «por turno sin aviso» ya no aplica (la regla es el tiempo) |
| 4 | `src/componentes/calendario/ocupacion.ts:1-12` | regla vieja (2 por turno, complejidad, FullCalendar) | la regla de tiempo; el componente no se usa en el tablero |
| 5 | `0002:46` vs `docs/decisiones/2026-11-30-cirugias-sin-salida.md` | tope 24 h vs 6 h | duda 3 |
| 6 | `origen/quirurgico.md` §10 y §18 | «PHEDS imprime las hojas», «consentimiento descartado» | lo posterior: hojas con QR (10-dic) y el consentimiento que Piso ya imprime; el paquete de §6 de la spec lo incluye |
| 7 | `origen/quirurgico.md` §8 | causas informales en cinco grupos | la lista oficial de `quirofano-dia.md` §4 |
| 8 | `0010_mensajeria.sql:56` | la variable `turno` solo admite matutino y vespertino; plantilla `confirmacion_material_proveedor` con enlace de 7 días | encargo a la sesión Telegram: nocturno y retirar esa plantilla (se descartó el enlace por solicitud) |
| 9 | `0004:94` | `tokens_recurso` sin servicio ni unidad | Q0 los agrega |
| 10 | `quirofano-servicio.md` §2 vs `quirofano-dia.md` §5 | urgencias: médicos de base vs cualquiera del servicio | `quirofano-dia.md` (residentes incluidos) |
| 11 | `0013:286` | comentario «`cirugia_programaciones` del equipo B» | la tabla se llama `programaciones_quirofano` (incluye otros servicios) |
| 12 | `fn_preparar_cirugia` (`0047:450`) | solo el jefe | el moderador también mueve hospitalizados: función interna (§5) |

### 8.3 Riesgos

- **Fuga por mensaje de error**: la violación de exclusión trae sala y rango de otro servicio en el
  `DETAIL`; toda función la atrapa (§2.3) y una prueba lo verifica.
- **Interbloqueos al intercambiar o recorrer entre días**: candados por `(sala, fecha)` tomados en
  orden fijo; prueba de concurrencia en `concurrencia_quirofano.sh`.
- **«Programado» pegado**: sin `soltar_programado` un paciente desprogramado se queda «Programado»
  en Piso (`0640:337`); se prueba ida y vuelta.
- **Buscador de Piso**: el catálogo completo cambia lo que ve el ingreso desde el día que se
  fusiona Q2C; no se fusiona sin las siete búsquedas en verde y aviso a Piso (E2).
- **Orden de migraciones con Acceso**: 0850+ no sube a `develop` hasta que Acceso suba 0822+
  (`quirofano.md`, reglas de obra).
- **Enlace público sin clave** muestra nombres, NSS y diagnósticos (Ángel lo eligió): caduca con la
  semana, se apaga, `noindex`, sin `Referer`, freno de intentos y lectura anotada.
- **Tareas programadas** (ciclo semanal): unidad por unidad, atrapando el error de cada una.
