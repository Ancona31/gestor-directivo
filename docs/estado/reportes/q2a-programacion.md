# Q2A · Programación (11 dic 2026)

Rama local `q2a-programacion` (sin push), desde `origin/quirofano` (`402c56c`: Q0, Q1, Q1F, Q2C, Q2T,
Q0B y 0871). Alcance: `docs/propuestas/quirofano-plan-tecnico.md` §7.3 (Q2A) con §1.4, §2.2–§2.3, §3,
§4 y §5. Stack propio de Supabase `argus-q2a` (API 55110, base 55111), base simple `gestor_q2a`.

## Migraciones y tablas (0900–0903)

| Nº | Contenido |
|---|---|
| 0900 | `programaciones_quirofano` (exclusión diferible), `programacion_cambios`, `cola_orden`, `cirugias_otros_servicios`; llaves `cirugias.programacion_actual_id` y `solicitudes_material.cirugia_otro_id`; `app.programacion_tomar`; `app.programaciones_vivas` (directa, misma firma); huella |
| 0901 | Tiempo de la unidad (turnos en minutos, día quirúrgico, instante); Piso: `preparar_cirugia_interna`, `soltar_programado`, `cirugia_programada_de` |
| 0902 | Programar, mover, intercambiar, recorrer, desprogramar, deshacer, acomodar la cola, marcar material |
| 0903 | Lecturas: `cola_piso`, `tablero_servicio`, `quirofano_mes` |

Todas con `unidad_id` y `servicio_id` obligatorios y llaves compuestas (servicio, sala, servicio del
hospital, cirugía, estancia); RLS activa y forzada; lectura `L-S` (lo propio del servicio:
`servicio_id = app.servicio_id()` y ámbito jefe/personal); `cirugias_otros_servicios` solo la lee
directo el moderador de la unidad (los demás, por funciones de Q4B). Ninguna escritura directa;
auditadas; disparador `quirofano` en programaciones, cola y cirugías de otros servicios (y en la
huella, guarda 22). Nada se borra: se libera (`liberada_en` + `liberada_motivo`) o se anula.

**`programaciones_quirofano`**: `servicio_id` (de la cirugía, o el anfitrión para otros servicios),
`servicio_hospital_id`, `sala_id`, `fecha` (día quirúrgico: la de 01:00 del nocturno es del día
anterior), `turno` (nulo = empieza fuera de turno), `inicio`, `fin` (≤ 16 h), `duracion_min`
generada, `cirugia_id` | `cirugia_otro_id` (exactamente una), `estado` (`propuesta`|`programada`),
`ciclo_id` (sin llave; Q4A), `cambio_tras_publicar_en` (Q3A), `liberada_en`/`liberada_motivo`,
`programada_por/en`, `clave_idempotencia`, `version`.
`constraint programaciones_sin_traslape exclude using gist (sala_id with =, tstzrange(inicio, fin, '[)') with &&) where (liberada_en is null) deferrable initially immediate`.
Únicos: una viva por `(servicio_id, cirugia_id)` y por `(servicio_id, cirugia_otro_id)`; clave por
servicio. `cirugias.programacion_actual_id → (id, servicio_id)` con `on delete set null
(programacion_actual_id)` (solo para «vaciar»: la app no borra).

**`programacion_cambios`** (inmutable): `tipo` (`programada`, `movida`, `intercambiada`,
`recorrida`, `desprogramada`, `suspendida`, `cancelada`, `autorizada`, `deshecha`), `antes`/`despues`
(`{sala_id, fecha, turno, inicio, fin, estado, material}`), `tras_publicar`, `tras_cierre_colegiada`,
`motivo`, `lote` (todas las filas de una operación), `deshace_lote`, `por`, `en`, `orden` (identidad:
«¿hubo un cambio después?»).

**`cola_orden`**: `cola` (`piso` → `estancia_id`; `externa` → `cirugia_id`), `posicion`, `por`, `en`,
`anulado_en` (un acomodo nuevo anula el anterior).

**`cirugias_otros_servicios`**: el formulario corto del plan (paciente, NSS válido, agregado, edad,
CIE-10, CIE-9 con llave a `cat_cie9`, cirujano en texto, material, sangre, `capturada_por/en`,
`cancelada_en/motivo`, clave por servicio). Su captura es de Q4B.

Vaciar: las cuatro → `vaciar` (en `vaciar-pacientes.sql`; `probar-vaciar.sh` en verde).

## Firmas (para Q3A, Q3B, Q4)

Todas `security definer`, `search_path` fijo. Las de la sesión toman el servicio en su primera línea
(`app.exigir_captura()`) y la unidad de `app.unidad_quirofano()`; ningún parámetro trae unidad ni
servicio; un id de otro servicio o de la vecina es «no existe» (P0002). Errores: **42501** quien no
programa · **P0002** no existe · **22023** dato · **40001** versión (hint `conflicto_version`) ·
**P0001** regla, con `hint`: `no_alcanza` («No alcanza el tiempo quirúrgico para esta cirugía»),
`ocupado` («Ese horario se acaba de ocupar»: otra conexión ganó el lugar), `protocolo`,
`sin_protocolo`, `material` («Falta pedir el material»), `tramo`, `sin_turno`, `hoy`, `pasado`,
`estado`, `liberada`, `cambio_posterior`, `deshecho`, `tipo`, `deshacer_vencido` (42501). Ningún
error lleva el `DETAIL` de Postgres.

**Escritura (authenticated; jefe o suplente del servicio, `app.es_jefe()`):**

| Firma | Devuelve / hace |
|---|---|
| `app.fn_programar(p_cirugia uuid, p_estancia uuid, p_sala uuid, p_inicio timestamptz, p_duracion_min integer, p_cirujano uuid default null, p_sangre jsonb default null, p_notas text default null, p_sin_protocolo boolean default false, p_clave uuid default null) → jsonb` | `{programacion_id, cirugia_id, repetido, estado, fecha, turno, version, lote, avisos[{clave,texto}], nombre{fecha,turno,orden,inicio,texto}, estado_paciente}`. Uno de `p_cirugia` (en cola) o `p_estancia` (Piso). Piso: solo «Listo para programar» (el juez de Piso, `app.protocolo_juicio`); «Sin protocolo completo» pide `p_sin_protocolo`; requiere material al menos solicitado. Crea la cirugía de Piso (o reusa la que quedó en cola), duración 10–960 min, cirujano del servicio (de fábrica el tratante), sangre `{paquetes, tipo}` (tipo del expediente o `sin_tipificar`), tramo: propio → `programada`; colegiada u ofrecido → `propuesta` (Piso, `programada`). Pasa al paciente a «Programado». Avisos: `fuera_de_turno`, `fin_de_turno`, `preparacion_antes`, `preparacion_despues`, `festivo`, `cirujano_ausente`, `material_sin_confirmar`. |
| `app.fn_mover_programacion(p_programacion uuid, p_sala uuid, p_inicio timestamptz, p_version integer default null) → jsonb` | `{programacion_id, lote, version, fecha, turno, estado, avisos, nombre}`. Misma duración; hoy solo sala u hora; lo pasado no; cambia de día → material confirmado vuelve a «Solicitado» (`material_regresa`) y Piso mueve su fecha. |
| `app.fn_intercambiar(p_a uuid, p_b uuid, p_version_a integer default null, p_version_b integer default null) → jsonb` | `{lote, avisos, programaciones[]}`. Cada una toma el lugar (sala e inicio) de la otra con su duración; atómico (restricción en `deferred` dentro de la función). |
| `app.fn_recorrer(p_programacion uuid, p_sala uuid, p_inicio timestamptz, p_version integer default null) → jsonb` | `{lote, avisos, recorridas, programacion_id, version}`. La pone ahí y recorre hacia adelante, con su duración y orden, las del servicio de ese día que se encimarían; todo o nada. |
| `app.fn_desprogramar(p_programacion uuid, p_motivo text default null, p_version integer default null) → jsonb` | `{programacion_id, cirugia_id, lote, estado_paciente}`. Solo de mañana en adelante. Libera (`desprogramada`), la cirugía vuelve a `en_cola`, material confirmado → solicitado, Piso sale de «Programado» y renace «Programar». |
| `app.fn_deshacer_cambio(p_lote uuid) → jsonb` | `{lote, deshechas, avisos}`. Solo `movida`, `intercambiada`, `recorrida`; quien lo hizo en sus primeros 10 minutos, después solo el jefe titular; si cambió después, no. |
| `app.fn_ordenar_cola(p_cola text, p_ids uuid[]) → integer` | Acomodo a mano (`piso`: estancias; `externa`: cirugías en cola); vacío = sugerido. |
| `app.fn_marcar_material(p_cirugia uuid, p_estancia uuid, p_estado public.estado_material) → jsonb` | `{solicitud_id, estado, nombre, version}`. Solo lo ya pedido; crea la fila desde el vale de Piso si hace falta. `confirmado` anota quién, cuándo y vía `jefe`. |

**Lectura (authenticated; jefe, suplente, médico de base, residente del servicio):**

| Firma | Devuelve |
|---|---|
| `app.tablero_servicio(p_desde date, p_hasta date) → jsonb` | ≤ 62 días. `{hoy, zona, desde, hasta, servicio, servicio_hospital{id,abreviatura,color}, estrenado, puede_programar, preparacion_min, turnos[{turno,inicio,fin}], salas[{id,nombre,orden,turnos,fin_de_semana}] (las del servicio), tramos[{sala_id,fecha,turno}] (los suyos), cerrados{fecha:motivo}, festivos{fecha:nombre}, cirugias[…], cirujanos[{id,nombre}], ausencias[…]}`. Cada cirugía: `id, cirugia_id, version, sala_id, sala, sala_propia (false = «En sala colegiada»), fecha, turno, inicio, fin, inicio_min, duracion_min, estado (programada/propuesta/realizada), origen, estancia_id, paciente, nss, agregado, edad, diagnostico(_cie10), procedimiento(_cie9), cirujano(_id), cama, dias_estancia, mandada_por, material{nombre,estado,detalle}, sangre{paquetes,tipo}, notas, nombre, ultimo_lote`. Solo las del servicio. |
| `app.cola_piso() → jsonb` | `[{estancia_id, cirugia_id, version, paciente, nss, agregado, edad, cama, dias_estancia, ingreso_en, reloj{nombre,horas,horas_amarillo,horas_rojo}, diagnostico(_cie10), procedimiento(_cie9), tratante(_id), material{requiere,solicitado,nombre,estado,en,por}, sangre, tipo_sangre, avisos[texto], sin_protocolo{motivo,quien,cuando,falta[]}, detenido{titulo,detalle,por_material}, posicion}]` |
| `app.quirofano_mes(p_mes date) → jsonb` | `[{fecha, piso, externa, tramo_min, ocupado_min, libre_min, festivo}]` |
| `app.cirugia_programada_de(p_estancia uuid) → jsonb` | `{fecha, turno, orden, inicio, texto}` o null (ver E1) |
| `app.instante_quirofano(p_fecha date, p_minuto integer) → timestamptz` | El instante de «día quirúrgico + minuto» en la zona de la unidad de la sesión |
| `app.fecha_dia_mes(date)`, `app.ordinal_femenino(integer)` | «3 de diciembre», «segunda» (puras) |

**Internas (sin grant):** `app.programacion_tomar(p_programacion uuid, p_version integer default
null) → programaciones_quirofano` (la firma que Q0 reservó como `programar_tomar`; ver decisión 1),
`app.preparar_cirugia_interna(p_cirugia uuid, p_fecha date)`, `app.soltar_programado(p_estancia uuid)
→ estado_estancia` (para Q3B: suspender y cancelar), `app.nombre_de_programacion(programaciones_quirofano)
→ jsonb`, `app.quirofano_ubicar(p_unidad, p_instante) → (fecha, turno, minuto)`,
`app.quirofano_turnos_minutos(p_unidad)`, `app.quirofano_turno_dueno(p_unidad, p_turno, p_minuto)`,
`app.instante_en_unidad(p_unidad, p_fecha, p_minuto)`, `app.quirofano_lugar(p_unidad, p_sala,
p_inicio, p_propio, p_piso) → {fecha, turno, minuto, dueno, estado}`, `app.quirofano_libre(p_sala,
p_inicio, p_fin, p_excluir uuid[])`, `app.quirofano_candados(text[])` (candados `sala/fecha` en
orden), `app.quirofano_avisos(…)`, `app.quirofano_cambio_de_dia(p, p_fecha_antes)`,
`app.material_de_estancia(estancias)`, `app.quirofano_material_de_cirugia(cirugias, p_crear)`,
`app.programacion_foto(p)`, `app.quirofano_tomar_propia(…)`, `app.quirofano_puede_mover(…)`.

## Aplicación

- Dominio: `src/lib/dominio/quirofano/tablero/adaptador.ts` (de la base a los tipos de vista de Q2T;
  `ReferenciaCola`: Piso por estancia, externa por cirugía). `ContextoTablero.tramos` (opcional): con
  él, `ventanaEnSala` solo abre los tramos del servicio; la muestra no cambia. `PacienteCola.tipoSangreExpediente`
  (la hoja lo precarga). `TableroServicio.acomodoInicial` (el acomodo guardado).
- Datos: `src/lib/datos/quirofano/programacion.ts` (`leerTableroServicio`, `leerColaPiso`,
  `leerColaExterna` → [] mientras no exista `app.cola_externa`, `leerMesQuirofano`).
- Acciones: `src/lib/servidor/quirofano/programar.ts` (`programarAccion`, `moverAccion`,
  `deshacerAccion`, `intercambiarAccion`, `recorrerAccion`, `desprogramarAccion`, `ordenarColaAccion`,
  `marcarMaterialAccion`) → `{ok, avisos, …} | {ok:false, mensaje, codigo}`.
- Pantalla: `/quirofano` (`?vista=dia|semana|mes&fecha=`) con `TableroConectado`: el tablero de Q2T
  sin reescribirlo, sus acciones reales, «Deshacer» por lote, en vivo por `quirofano:<unidad>`
  (huella leída antes que los datos) y el en vivo de Piso del marco (la cola cambia cuando un paciente
  queda listo). Sin quirófano estrenado o sin servicio en el catálogo, el estado vacío de siempre.

## Encargo E1 para la sesión de Piso

**Qué:** mostrar el nombre de la cirugía programada («3 de diciembre, turno matutino, primera hora»;
si no es la primera, «…, segunda cirugía, 11:15»; fuera de turno, «…, fuera de turno, 07:30»).
**Cómo:** `select app.cirugia_programada_de(<estancia_id>)` con el cliente de la sesión (jefe,
suplente, médico de base, residente o computadora del piso del mismo servicio) → `{fecha, turno,
orden, inicio, texto}` o `null` si no está programado. Es una lectura: no cambia nada. **Dónde:** la
ficha (junto a «Programado»), la tarjeta del censo y el renglón del pase de visita del paciente
«Programado», y el censo impreso. Hoy Piso muestra solo `cirugia_preparacion.fecha_cirugia`
(`HoyEnElPiso.tsx`), que Quirófano ya mantiene al programar y al mover. Espejo TS para pruebas:
`nombreCirugia` (`src/lib/dominio/quirofano/nombre-cirugia.ts`). Pendiente también de Piso (no se
tocó): la burbuja «Se sugiere reprogramar: <motivo>» sobre un «Programado» (6-dic).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 188 archivos, 1 995 pruebas en verde (nuevas: `adaptador.test.ts`, `programar.test.ts`) |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run build` | compila; `/quirofano` prerender parcial |
| `BD_LOCAL=gestor_q2a npm run bd:todo` | 168 de 168 (incluye 900, 860 ajustada, 999 y `concurrencia_quirofano.sh`) |
| `scripts/bd-reloj.sh` 07:05, 00:10 y 2026-12-31 23:50 | en verde (a las 00:10 falló una vez 900: la VPA de la unidad de Tijuana con la fecha de Mérida; corregida la prueba y repetida a las 00:10: 168 de 168) |
| `scripts/probar-demo.sh` · `scripts/probar-vaciar.sh` | en verde (las cuatro tablas «vaciar») |
| Supabase propio `argus-q2a` (`db reset`) + `supabase:probar` | 168 de 168, con Realtime real |
| `tipos:bd` (contra el stack propio) | `bd.ts` regenerado; solo adiciones |
| e2e `quirofano-programar.spec.ts` | 2 de 2 (programar desde la cola en 2 toques más la duración, mover con «Deshacer», no cabe, festivo, desprogramar; residente ve y no arrastra) |
| e2e completa (`npx playwright test --trace off`, build previo a la UI de desprogramar) | 558 pasan, 172 saltadas, 36 fallan: 23 piden WebKit (no está en el contenedor); las 13 restantes (Piso: `cerrar-al-recabar`, `decisiones-vpa`, `defectos-piso:186`, `embudos-cortos`, `en-vivo-en-toda-la-app:275/301`, `estados-automaticos:169`, `ficha-lecturas:53`, `historico-de-laboratorios:422`, `acceso-sin-telegram:39`) corrían con `bd-reloj` y `bd:todo` al lado; repetidas con el build final pasan todas (65 de 67 y luego 3 de 4) salvo `acceso-sin-telegram:39`, la intermitente que ya documentó I2 (carrera de la prueba con `navigator.share`). `quirofano-arrastre` (Q2T) 12 de 12. |

`concurrencia_quirofano.sh`: (a) dos conexiones programan el mismo horario: entra una, la otra
recibe un mensaje llano, sin DETAIL ni rango; (b) intercambios cruzados a la vez sin interbloqueo;
(c) dos movimientos al mismo hueco: queda uno. La prueba 900 siembra dos unidades (y dos servicios en
la de A) y cubre lo que pide el plan: exclusión entre servicios que no se ven, unidades distintas no
chocan, 23P01 directo, intercambio y recorrido atómicos (el choque no deja nada a medias), hoy solo
sala u hora, lo pasado no, «Programado» de ida y vuelta (renace «Programar»), material confirmado →
solicitado, deshacer pasados 10 minutos falla (el titular sí), cambio posterior, vecina y otro
servicio con ids reales (P0002 en cada función), sin escritura directa, huella y señal sin pacientes.

## Decisiones mías

1. **`app.programacion_tomar`** en vez de `app.programar_tomar(uuid, integer default null)` del
   contrato: Piso ya tiene `app.programar_tomar(uuid)` (0451) y la sobrecarga con valor por omisión
   volvía ambigua su llamada (rompía 150, 155, 230 y 640). Misma forma que `cirugia_tomar`.
2. `fn_preparar_cirugia` de Piso **no se tocó**: `preparar_cirugia_interna` es una copia de su cuerpo
   sin las comprobaciones de sesión (las hacen las funciones de Quirófano). Si se prefiere la
   envoltura del plan (§5), es cambiar una función de Piso.
3. «Deshacer» pasados 10 minutos: lo puede el **jefe titular** (no el suplente); quien lo hizo, solo
   dentro de los 10 minutos. Un deshacer cuenta como cambio posterior.
4. `turno` nulo = empieza fuera de turno (07:00–08:00): solo avisa; el dueño de ese lugar es el turno
   que empieza después.
5. Programar admite hoy (el plan dice «fecha ≥ hoy»); la pantalla ofrece de mañana en adelante.
   Desprogramar, solo de mañana en adelante (hoy se suspende, Q3B).
6. Piso «requiere material» = pendiente «Material de osteosíntesis» abierto, vale ya pedido, fila en
   `solicitudes_material` o cirugía con `requiere_material`; «al menos solicitado» = vale pedido
   (`app.material_solicitado_de`) o fila. Detenidos además: listos que solo detiene una detención
   de «Programar» (piel o infección, otro).
7. Huella: programaciones de TODA la unidad en el rango ±1 día (la sala colegiada se comparte).
8. `cirugia_programada_de` es security definer con el servicio de la sesión (no invoker): el orden
   cuenta también las de otros servicios en una sala colegiada (solo un número).
9. `p_sin_protocolo` = confirmar que se programa a alguien marcado «Sin protocolo completo» (camino 2
   de Piso); la pantalla lo manda solo para esos pacientes (sin toque de más).

## Dudas para el orquestador

1. Q3A: el candado de publicar (compartido por fecha) aún no lo toman estas funciones; Q3A puede
   agregarlo en `app.quirofano_candados` y marcar `cambio_tras_publicar_en`.
2. `cirugias.check (programacion_actual_id is null or estado = 'programada')` (0013): al cerrar
   (Q3B) la cirugía realizada debe soltar el puntero o el check cambiar; la programación viva queda.
3. Q2B: la cola externa se lee de `app.cola_externa()`; el adaptador espera `cirugia_id` como id del
   renglón (forma en `PacienteExternaBd`, ajustable al integrar).
4. Vigencias de consulta externa: el contexto usa las de fábrica hasta que Q2B/Q1P las lean de
   `configuracion_servicio.quirofano`.

## Fuera (y por qué)

- Intercambiar y recorrer en pantalla: las funciones y las acciones están probadas; los componentes
  de Q2T no tienen el control («Mover a…» quedó fuera en su reporte). En pantalla: programar, mover,
  «Deshacer», desprogramar y «Material confirmado» (estos dos, botones nuevos al pie del detalle).
- Burbuja «Se sugiere reprogramar» y nombre de la cirugía en Piso: encargo E1 (Piso).
- Suspendidas: vacía hasta la etapa 3.
