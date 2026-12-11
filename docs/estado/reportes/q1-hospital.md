# Q1 · Hospital: salas, turnos, servicios del hospital y reparto (11 dic 2026)

Rama local `q1-hospital` (sin push), desde `origin/quirofano` (`9e256d0`, con Q0, Q2C y Q2T).
Alcance: `docs/propuestas/quirofano-plan-tecnico.md` §7.2 (Q1) con §1.3, §2.2, §2.3 y lo de §4 que
toca a Q1. Sin pantallas (son de Q1P): toda la configuración se hace llamando funciones. Festivos:
Q1F (0870).

## Migraciones y tablas

| Nº | Contenido |
|---|---|
| 0860 | Tablas, RLS, disparadores, lo de fábrica (catálogo, turnos), siembra, ligado con Argus, `app.servicio_hospital_propio()` |
| 0861 | Funciones de configuración (jefe y suplente del anfitrión) y piezas internas |
| 0862 | Lecturas: tramos, dueño del tramo, configuración completa, avisos antes de quitar; `app.quirofano_version` ampliada |

Todas de la UNIDAD, con `servicio_id` = el anfitrión y `unidad_id`, llave compuesta a `servicios` (y
las hijas a `salas`/`servicios_hospital` por `(id, unidad_id)`); RLS activa y forzada; lectura
`unidad_id = (select app.unidad_quirofano())` (jefe, suplente, médico de base, residente, colegiada,
moderador); sin escritura directa; auditadas; disparador `quirofano` (tema `quirofano:<unidad>`);
nada se borra. Vaciar: las siete «conservar» (y en `CONSERVADAS` de `probar-vaciar.sh`).

| Tabla | Columnas clave | Únicos |
|---|---|---|
| `servicios_hospital` | `nombre` (1–80), `abreviatura` `^[A-Z]{2,4}$`, `color` 0–11, `opera`, `servicio_argus_id`, `de_fabrica`, `orden`, `quitado_en`, `version` | `(unidad_id, abreviatura)`, `(unidad_id, lower(nombre))`, `(unidad_id, servicio_argus_id)`, vivos |
| `quirofano_unidad` | `preparacion_min` 0–240 (45), `version` | `(unidad_id)` |
| `quirofano_turnos` | `turno`, `inicio`, `fin` (fin ≤ inicio: día siguiente) | `(unidad_id, turno)` |
| `salas` | `nombre` (1–40), `orden`, `fija_servicio_hospital_id`, `admite`, `ofrece_huecos`, `turnos turno_quirurgico[]`, `opera_fin_de_semana`, `quitada_en`, `version` | `(unidad_id, lower(nombre))` viva |
| `sala_servicios_permitidos` | `sala_id`, `servicio_hospital_id`, `anulado_en` | `(unidad_id, sala_id, servicio_hospital_id)` vivo |
| `sala_semana_tipo` | `sala_id`, `dia_semana` 1–7 ISO, `turno`, `asignacion` (servicio, colegiada, sin_turno), `servicio_hospital_id` | `(unidad_id, sala_id, dia_semana, turno)` |
| `sala_excepciones` | `sala_id`, `fecha`, `turno` (nulo = día completo), `asignacion` (servicio, colegiada, cerrada), `servicio_hospital_id`, `motivo` ≤ 200, `creada_por`, `anulada_en` | `(unidad_id, sala_id, fecha, turno) nulls not distinct` viva |

De fábrica (al estrenar): catálogo de la maqueta (15 que operan, 12 de apoyo) marcado, colores
repartidos en orden; turnos 08:00–14:00, 14:00–20:30, 20:30–07:00; preparación 45. Cada servicio de
Argus activo de la unidad se liga a su renglón (por nombre, sin acentos: «Ortopedia A» → ORT) o
nace uno con su nombre, abreviatura libre y el color menos usado.

## Firmas (para Q1P y Q2A)

Todas `security definer`, `search_path` fijo, ejecutables por `authenticated`; la unidad sale de la
sesión en la primera línea; ningún parámetro trae unidad ni servicio; los ids se buscan dentro de la
unidad (uno de la vecina = no existe). Errores: **42501** quien no configura · **P0002** no existe ·
**22023** dato no válido · **23505** nombre o abreviatura repetidos · **40001** versión vieja (hint
`conflicto_version`) · **P0001** regla del hospital. Los mensajes ya van en llano.

**Configurar** (solo jefe titular o suplente del anfitrión; `app.puede_configurar_quirofano()`):

| Firma | Qué hace |
|---|---|
| `app.fn_estrenar_quirofano() → uuid` | Sin anfitrión: el jefe titular lo estrena (`fn_estrenar_colegiada`, 0810). Siembra lo de fábrica y liga servicios. Idempotente; devuelve el anfitrión. |
| `app.fn_guardar_turnos(p_turnos jsonb, p_preparacion integer, p_version integer) → integer` | `p_turnos {"matutino": {"inicio": "HH:MM", "fin": "HH:MM"}, …}` (los que falten no cambian); `p_preparacion` 0–240 o nulo. En orden y sin encimarse. Devuelve la versión nueva. |
| `app.fn_guardar_servicio_hospital(p_servicio uuid, p_datos jsonb, p_version integer) → uuid` | Nulo = agrega. `{nombre, abreviatura, color, opera}`; sin abreviatura ni color se proponen. «La abreviatura QX ya es de …». No pasa a «solo asiste» si tiene salas o cirugías. |
| `app.fn_quitar_servicio_hospital(p_servicio uuid) → void` | No se quita uno que usa la plataforma (el anfitrión incluido) ni uno con salas, cirugías futuras o personas (dice qué tiene). |
| `app.fn_elegir_servicios_hospital(p_marcados uuid[]) → void` | Las casillas del catálogo: quedan marcados exactamente esos. Todo o nada. |
| `app.fn_guardar_sala(p_sala uuid, p_datos jsonb, p_version integer) → uuid` | Nulo = agrega («Sala N», matutino y vespertino, fin de semana, colegiada para todos, ofrece huecos). `{nombre, orden, turnos, opera_fin_de_semana, ofrece_huecos, fija (uuid o null), admite ("todos"/"lista"), permitidos [uuid]}`. Fija: semana tipo toda suya y huecos apagados; dejar de ser fija: semana se queda (y entra a la lista); pasar a lista: entran los que tienen casillas; quitar de la lista: sus casillas y excepciones futuras → colegiada. |
| `app.fn_quitar_sala(p_sala uuid) → void` | «La Sala 3 tiene 2 cirugías programadas; muévelas o cancélalas primero.» |
| `app.fn_guardar_semana_tipo(p_sala uuid, p_casillas jsonb, p_version integer) → integer` | `[{"dia": 1–7, "turno", "asignacion": "servicio"/"colegiada"/"sin_turno", "servicio_hospital_id"}]`. Sala fija: P0001. Sala de lista: solo sus servicios. Devuelve la versión de la sala. |
| `app.fn_guardar_excepcion(p_sala uuid, p_fecha date, p_turno turno_quirurgico, p_asignacion asignacion_tramo, p_servicio_hospital uuid, p_motivo text) → jsonb` | Hoy a +2 años; turno nulo = día completo (reemplaza los del día); `servicio`, `colegiada` o `cerrada`. Devuelve `{"id", "cirugias"}` (programadas vivas en ese tramo, para el aviso). |
| `app.fn_anular_excepcion(p_excepcion uuid) → void` | Idempotente. |

**Leer** (jefe, suplente, base, residente, colegiada, moderador; proveedor y kiosko: 42501):

| Firma | Devuelve |
|---|---|
| `app.configuracion_quirofano() → jsonb` | `estrenado, puede_configurar, puede_estrenar, hoy, version, preparacion_min, turnos[{turno,inicio,fin}], servicio_propio, servicios[{id,nombre,abreviatura,color,opera,de_fabrica,quitado,usa_plataforma,anfitrion,propio,version}]` (quitados solo a quien configura), `salas[{id,nombre,orden,fija,admite,permitidos,ofrece_huecos,turnos,opera_fin_de_semana,version,semana[{dia,turno,asignacion,servicio_hospital_id}]}]`, `excepciones[…]` de hoy en adelante |
| `app.tramos_quirofano(p_desde date, p_hasta date)` | `table (sala_id, fecha, turno, asignacion, servicio_hospital_id, ofrecido, excepcion_id)`, ≤ 62 días |
| `app.dueno_del_tramo(p_sala uuid, p_fecha date, p_turno turno_quirurgico)` | `table (asignacion, servicio_hospital_id, ofrecido)` |
| `app.servicio_hospital_propio() → uuid` | firma reservada en Q0 |
| `app.uso_servicio_hospital(p_servicio uuid) → jsonb` | `{salas, cirugias, personas, se_puede_quitar, porque}` (quien configura) |
| `app.cirugias_futuras_en_sala(p_sala uuid) → integer` | (quien configura) |

Dueño: excepción (la del turno sobre la del día; puede abrir un turno no operado) > turno no operado
o fin de semana sin jornada acumulada → `sin_turno` > sala fija > semana tipo. `ofrecido` =
`servicio` en sala que ofrece sus huecos.

**Internas para Q2A** (sin grant): `app.tramos_de_la_unidad(p_unidad, p_desde, p_hasta, p_sala
default null)` (mismo resultado, unidad ya tomada); `app.programaciones_vivas(p_unidad, p_sala,
p_servicio_hospital, p_fecha, p_turno, p_futuras) → integer` lee `programaciones_quirofano` con SQL
dinámico si existe (columnas del plan: `unidad_id, sala_id, servicio_hospital_id, fecha, turno, fin,
liberada_en`); Q2A puede reemplazarla con la misma firma. Igual
`app.personas_de_servicio_hospital(p_unidad, p_servicio_hospital)` con `colegiada_personas`
(`servicio_hospital_id`, `baja_en`, Q4C). **Q2A, al recrear `app.quirofano_version`, debe conservar
las siete huellas del hospital de 0862.**

**App:**
- Dominio `src/lib/dominio/quirofano/`: `turnos.ts` (`validarTurnos`, `validarPreparacion`,
  `turnosDeLaBase`, `turnosParaGuardar`, `textoTurno`, `esJornadaAcumulada`, `ubicarHora`; reutiliza
  `tiempo.ts`), `tramos.ts` (`duenoDelTramo`, `tramosDelRango`, `etiquetaTramo`, `etiquetaHueco`,
  `admiteServicio`, `fijarSala`, `soltarSalaFija`, `pasarALista`, `quitarPermitido`, `resumenSala`,
  `nombreSalaNueva`, `salaDeLaBase`…), `colores.ts` (`PALETA_SERVICIOS` claro/oscuro, `COLOR_APOYO`,
  `colorLibre`, `coloresSinChoque`), `servicios-hospital.ts` (`proponerAbreviatura`,
  `choqueDeAbreviatura`, `gruposDeServicios`…).
- Datos `src/lib/datos/quirofano/configuracion.ts`: `leerConfiguracionQuirofano`, `leerTramos`,
  `leerDuenoDelTramo`, `leerUsoServicioHospital`, `leerCirugiasFuturasEnSala`.
- Acciones `src/lib/servidor/quirofano/configuracion.ts` (`{ok, …}` o `{ok: false, error, codigo}`):
  `estrenarQuirofanoAccion`, `guardarTurnosAccion`, `guardarServicioHospitalAccion`,
  `quitarServicioHospitalAccion`, `elegirServiciosHospitalAccion`, `guardarSalaAccion`,
  `quitarSalaAccion`, `guardarSemanaTipoAccion`, `guardarExcepcionAccion`, `anularExcepcionAccion`,
  más las lecturas. No refrescan la pantalla.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 184 archivos, 1 971 pruebas en verde (4 archivos nuevos del dominio) |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gestor_q1 npm run bd:todo` | 163 de 163 (incluye 860, 850, 690 y 999) |
| `scripts/bd-reloj.sh` a las 23:55, 07:05 y 2026-12-31 23:58 | 492 de 492 |
| `scripts/probar-demo.sh` · `scripts/probar-vaciar.sh` | en verde (las siete tablas «conservar», idénticas) |
| `supabase:local` (stack propio `argus-q1`, 54710/54711) + `supabase:probar` | 162 de 163: falló `880_catalogos_cie.sql` por tiempo («colles» 74.9 ms, tope 50, con la máquina cargada); repetida, pasa. 860 pasa con Realtime real |
| `npm run tipos:bd` | `bd.ts` regenerado (solo adiciones) |
| e2e completa (`npm run e2e -- --trace off`) | 561 pasan, 168 saltadas, 27 fallan: 23 piden WebKit (no está en el contenedor; `columnas-tipo-hospital:622` incluida) y 4 intermitentes por carga (`acceso-proveedores-jefatura:57`, `acceso-telegram:228`, `aviso-de-asignados:163`, `historico-de-laboratorios:422`) que pasan juntas al repetirlas (4/4). Esta rama no toca pantallas. |

La prueba `860_quirofano_hospital.sql` siembra dos unidades y cubre: estreno (sin anfitrión nadie
configura; el suplente no estrena; el titular sí), 42501 para jefa de otro servicio, base, residente,
colegiada, moderador, proveedor, kiosko y sin sesión; turnos (orden, encimados, sin duración, 0
admitido, versión); abreviatura única por unidad (la misma en la vecina sí); quitar y elegir
servicios; sala fija llena la semana tipo; la lista se respeta y quitar uno pasa casillas y
excepciones a colegiada; quitar sala con programación futura sembrada a mano falla con el mensaje
exacto; `dueno_del_tramo` con excepción (día y turno), turno no operado, fin de semana, fija y
préstamo; lecturas por grupo; la vecina no ve ni toca nada (cada función con ids de A); escritura
directa rechazada; huella y señal en vivo sin datos.

## Decisiones mías

1. Conservé `salas.opera_fin_de_semana` (plan §1.3 y `SalaTablero.finDeSemana` de Q2T): una sala
   fija que no opera sábado y domingo no tendría otra forma de quedar sin turno.
2. Una excepción puede abrir un turno que la sala no opera (ejemplo de la maqueta) y en una sala
   fija puede prestarla a cualquier servicio que opera; en una sala de lista, solo a los suyos.
3. Quitar un servicio también se bloquea si está en la lista o tiene casillas de una sala viva, y
   para todo servicio que usa la plataforma (no solo el anfitrión).
4. `color` obligatorio para todos; los de apoyo se pintan en gris (como la maqueta).
5. Nombres de sala y de servicio únicos sin importar mayúsculas.
6. La prueba es `supabase/tests/860_…` (tres cifras, como Q0).

## Dudas para el orquestador

1. Un servicio de Argus creado después del estreno se liga en la siguiente escritura de la
   configuración (o con `fn_estrenar_quirofano`); hasta entonces su `servicio_propio` es nulo.
2. Si cambiara el anfitrión de una unidad, las filas conservan el `servicio_id` anterior.
3. `880_catalogos_cie.sql` (de Q2C) falló una vez por tiempo en Supabase con carga («colles» 74.9 ms,
   tope 50) y pasó al repetirla.

## Fuera

Pantallas (Q1P), festivos (Q1F), Jefatura › Servicio sigue editando sus turnos viejos (Q1P).
