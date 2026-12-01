# f1-siembra-demo — demo de datos ficticios para staging (y el tablero que no cargaba)

Rama local `f1-siembra-demo`, desde `foundation` (cf3b1ac, avance rápido). Sin push. No se disparó
nada contra staging. Migración **0190** (rango 0190–0194), pedida a media tarea por el orquestador
para que el tablero no falle con un servicio lleno.

## Qué hay

| Archivo | Para qué |
|---|---|
| `supabase/demo/sembrar.sql` | La siembra. NO es migración. Bloques independientes e idempotentes: 0 guardas · 1 contexto · 2 camas · 3 médicos · 4 guardias y residentes · 5 corridas anteriores · 6 pacientes por grupo · 7 vacío (otra rama) · 8 cierre |
| `supabase/demo/retirar.sql` | Deja fuera de la vista lo sembrado, sin borrar |
| `supabase/demo/EJECUTAR` | Archivo de control: `accion=nada\|sembrar\|retirar` y `corrida=N` |
| `supabase/demo/staging.sha256` | Huella del ref del proyecto de staging (vacía: hay que llenarla, ver «Requiere decisión») |
| `supabase/demo/simular-staging.sql` | Solo local: deja una base recién migrada como staging (instalación por `/instalar` con jefe con segundo factor, camas 301, 302, 303, 101 y 102, un médico, guardias A y B con un residente y un paciente capturado a mano en la 302) |
| `supabase/demo/lecturas.sql` | Mide censo, Hoy en el piso, programación, pendientes antiguos, entrega y guardia como el jefe (rol authenticated, RLS), y deshace todo |
| `scripts/demo.sh` | El ejecutor: `sembrar`, `retirar`, `simular` (local) y `lecturas` (local) |
| `scripts/probar-demo.sh` | La prueba automatizada (también en el CI, job `base-de-datos`) |
| `e2e/capturas-demo.spec.ts` | Capturas (`CAPTURAS_DEMO=1`) |
| `.github/workflows/migraciones-staging.yml` | Pasos de la demo después de «Aplicar migraciones» |
| `supabase/migrations/0190_identidad_sin_replanear.sql` y `supabase/tests/190_…` | Arreglo del tablero (abajo) |

`npm run bd:demo` (reinicia `gestor_demo`, simula staging, siembra y mide) y `npm run bd:demo:probar`.

## Cómo se ejecuta en staging

1. Una sola vez: escribir en `supabase/demo/staging.sha256` la huella del ref del proyecto de staging
   (`printf %s "<ref>" | sha256sum`; el ref está en la URL del panel de Supabase). Sin la huella, o
   si no coincide con el secreto `SUPABASE_PROJECT_REF`, la demo no corre.
2. Cambiar `supabase/demo/EJECUTAR` a `accion=sembrar` (y `corrida=1`), integrarlo a `develop`.
3. El workflow «Migraciones a staging» aplica migraciones y, en el mismo job, como el push cambió
   `EJECUTAR`, corre `scripts/demo.sh sembrar` contra el pooler de staging en modo sesión (5432).
   Ver su registro: «transacción confirmada en N s» y «✓ auditoría íntegra · …».

- **Rehacerla con fechas de hoy:** subir `corrida=2` (con `accion=sembrar`). Retira «por error» a los
  internados de la demo de otras corridas y siembra todo de nuevo. Plantilla, camas y guardias no se
  duplican.
- **Repetir la misma corrida** no agrega nada (probado: mismas filas y misma bitácora).
- **Retirarla:** `accion=retirar`.
- **Sin disparo manual.** `workflow_dispatch` no sirve: el workflow no está en `main`, la rama por
  omisión (comprobado: `origin/main` no tiene `.github/workflows/migraciones-staging.yml`).
- El archivo `EJECUTAR` nace con `accion=nada`: integrar esta rama NO siembra nada.

### Seguridad

- **Workflow:**
  - solo en push a `develop` que cambie `EJECUTAR`;
  - huella sha256 del ref (no revela el ref);
  - la URL del pooler debe ser la del proyecto (`postgres.<ref>@…pooler.supabase.com`).
- **`demo.sh`:**
  - staging solo dentro de GitHub Actions, en `refs/heads/develop` y con un host `*.pooler.supabase.com`;
  - local solo con hosts de esta máquina.
- **El guion:**
  - exige `gestor.demo` (lo pone `demo.sh` como variable de psql; sin ella, error de sintaxis y no
    corre);
  - exige exactamente una unidad, un servicio y un jefe activo con cuenta;
  - se niega si hay más de 60 internamientos que no son de la demo («base en uso real»);
  - tiene `statement_timeout` de 180 s y `lock_timeout` de 15 s.
- **Sin secretos en el repo.** Sin privilegios nuevos: actúa como `postgres`, el dueño de las tablas,
  igual que `db push`.
- **Probado en Supabase local**, donde `postgres` no es superusuario, como en la nube.

### Cómo actúa (y lo que hace a mano, acotado)

- **Por las funciones de la app, como el jefe:**
  - plantilla y guardias: `fn_alta_camas`, `fn_alta_medico_base`, `fn_alta_residente`,
    `fn_guardias_iniciar`, `fn_fijar_rotacion`;
  - ingreso y diagnóstico: `fn_ingresar_paciente`, `fn_pendientes_diagnostico`,
    `fn_reasignar_medico_tratante`;
  - laboratorios y valoraciones: `fn_capturar_laboratorios`, `fn_agregar_laboratorio`,
    `fn_capturar_valoracion`;
  - pendientes: `fn_resolver_pendiente`, `fn_crear_pendiente`, `fn_decidir_pendiente` («No aplica»
    con motivo), `fn_anular_pendiente`;
  - Programar: `fn_confirmar_programar`, `fn_condicionar_programar`, `recalcular_estado`;
  - quirófano y salidas: `fn_preparar_cirugia`, `fn_marcar_preparacion`, `fn_salida_operado`,
    `fn_cambiar_estado`, `fn_egresar_censo`;
  - otro servicio: `fn_a_cargo_otro_servicio`, `fn_pasa_a_otro_servicio`, `fn_actualizacion_diaria`,
    `fn_marcar_grave`;
  - fuera de la unidad: `fn_sale_de_unidad`;
  - retiro: `fn_retirar_por_error`, `fn_activar_cama`, `fn_guardia_activa`.
- **Segundo factor del jefe:** dentro de la transacción se registra una verificación para una sesión
  inventada (ningún JWT real la lleva) y se borra antes de confirmar.
- **Directo, auditado** (la app aún no lo captura): cirugías programadas y realizadas (el bloque de
  Quirófano no existe), ausencias (como Jefatura, que también inserta directo) y una incapacidad.
- **Fechas en el pasado** (`pg_temp.demo_fechar`), tras cada paso:
  - mueve al momento elegido SOLO las fechas que valen `now()` en filas de esa estancia;
  - atribuye lo hecho a un residente de la demo, no al jefe (si no, todos los pendientes salían
    «del jefe»);
  - para ese UPDATE apaga, dentro de la transacción, los disparadores de la tabla MENOS `auditar`:
    el ajuste queda en la bitácora;
  - al confirmar, todo está encendido (la prueba lo comprueba);
  - la cadena de auditoría se verifica íntegra después de cada corrida.
- **Otros dos ajustes iguales:**
  - la toma de laboratorios «vencidos» se lleva a hace 33 días (la función no acepta capturar ya
    vencida una toma que entonces era vigente);
  - la asignación de guardia de los residentes nuevos rige desde el arranque de la rotación.
- **Al final:** `ANALYZE` de las tablas sembradas. Sin estadísticas, `programacion_servicio` tardaba
  7 s; con ellas, 0.3 s.

## Inventario

**Plantilla**

- **Camas 301–330:** las que existan se reutilizan.
- **10 médicos de base** (matrículas 998000xx, todos en el rol):
  - turnos: 4 matutino, 3 vespertino, 2 nocturno y 1 jornada acumulada;
  - el Dr. Aguilar Zapata está de vacaciones.
- **Guardias A–D:** reutiliza las del jefe por nombre. Rotación arrancada hace 13 días: hoy cubre B.
- **20 residentes** (9981xxxx), 5 por guardia, R1–R4:
  - 2 rotantes con fin de rotación;
  - la R3 Fernanda Cocom (guardia C) está de vacaciones.

**Pacientes**

- 37 internados de la demo + 2 egresados.
- NSS `99CC7NNNNN` (CC = corrida).
- Nombres inventados, agregados válidos, edades de 7 a 91 años.
- Con la simulación de staging (cama 302 ocupada por el jefe):

| # | Paciente | Cama | Dx (CIE-10 - complemento) | Estado / escenario | Ejercita |
|---|---|---|---|---|---|
| 1 | Jonathan A. Canché Poot, 34 M | 301 | S82.8 bimaleolar de tobillo | recién ingresado (esta guardia), protocolo entero por hacer | ingreso, pendientes de regla |
| 2 | Rosa María Pech Uc, 61 F | 303 | S52.5 Colles | recién; alergias sin contestar | `p_sin_contestar` → preguntas pendientes |
| 3 | Eusebia Chan Dzul, 84 F, apixabán | 304 | S72.0 subcapital Garden IV | labs (Hb 10.4) y Rx hechas; faltan ECG, tele, VPO, VPA | protocolo parcial, anticoagulante |
| 4 | Santiago Herrera Uicab, **7 M** | 305 | S42.4 supracondílea Gartland III | pediátrico recién ingresado | — |
| 5 | Kevin J. Cauich May, 27 M | 306 | S72.3 politraumatizado (fémur, pubis, TCE) | **grave**; donadores; Lactato | grave, `fn_agregar_laboratorio` (labs de la guardia) |
| 6 | Manuel J. Tzec Ek, 31 M | 329 | S82.2 tibia expuesta | falta Rx de la lesión | rx_lesion |
| 7 | Anselmo Couoh Pech, 79 M, warfarina | 307 | S72.1 pertrocantérea | faltan VPO/VPA | valoraciones |
| 8 | Ángel G. Ucán Moo, 24 M | 308 | (sin código) metacarpianos | código CIE-10 pendiente | `fn_pendientes_diagnostico` |
| 9 | Felipe N. Balam Tun, 52 M, DM | 309 | S82.2 tibia | falta VPA; un pendiente anulado «Repetido» | `fn_anular_pendiente` |
| 10 | Guadalupe Escalante Cetz, 68 F | 310 | S42.2 húmero proximal | falta tele; interconsulta a Cardiología > 72 h; VPO pendiente | antigüedad |
| 11 | Rodrigo Mena Kantún, 45 M | 311 | S32.4 acetábulo | Programar condicionado (valoración, pidió Anestesiología); **fuera hace 1.5 h** (estudio) | `fn_sale_de_unidad` |
| 12 | Isidro Pool Chuc, 38 M | 312 | S32.0 L1 estallamiento | en evolución, **envío a tercer nivel** (folio), sin actualizar hoy | envío, sin actualizar |
| 13 | Daniela A. Novelo Ruz, 22 F | 330 | S42.0 clavícula | falta Rx de la lesión | — |
| 14 | Gonzalo Cetina Puc, 58 M | 313 | S52.5 radio distal | **listo para programar, confirmado**; lab especial «No aplica» (jefe) | `fn_confirmar_programar`, «No aplica» |
| 15 | Leticia Kuk Medina, 41 F | 314 | S82.6 Weber B | listo para programar | — |
| 16 | Joaquín Euán Pacab, 33 M | 315 | S42.0 | listo y confirmado hace > 72 h | alerta de Programar listo |
| 17 | Bernardo Chablé Canul, 81 M | 316 | S72.1 | **condicionado** (valoración + suspender clopidogrel, pidió Cardiología, hace 4 d); VPA condicionada | `fn_condicionar_programar` |
| 18 | Erick D. Yam Chi, 29 M | 317 | S72.3 conminuta | condicionado por material (pidió el cirujano); estancia > 7 d | — |
| 19 | Ofelia Tamayo Batún, 57 F | 318 | S82.3 pilón | labs **por vencer** (tomados hace 27 d en su unidad) | vigencia |
| 20 | Herminia Ku Interián, 76 F | 319 | S72.0 | labs **vencidos**: Programar condicionado solo y renace «Pedir laboratorios» | vigencia, `recalcular_estado` |
| 21 | Raymundo Dzib Cen, 50 M | 320 | S82.0 rótula | **programado hoy**, ayuno e indicaciones marcados | `fn_preparar_cirugia`, Cirugías de hoy |
| 22 | Socorro Puc Novelo, 46 F, rivaroxabán | 321 | S82.1 platillo | programado mañana: preparar mañana, suspender anticoagulante | preparar mañana |
| 23 | Amalia Can Chan, 88 F | 322 | S72.0 | operada hace 9 h (sangrado 450 mL), Hb 7.4, **grave**, transfundir, Rx control pendiente | posoperados de la guardia |
| 24 | Julio C. Mukul Ek, 36 M | 323 | S82.6 | operado ayer, Rx control hecha, **prealta** (le quedan unas 3 h) | `fn_salida_operado` |
| 25 | Patricia Uitz Canché, 63 F | 324 | S52.5 Smith | listo para alta (por egresar hoy); curación «No aplica» | — |
| 26 | Hilario Cocom Cab, 44 M | 325 | S42.3 (accidente de trabajo) | en evolución (neuropraxia), **sin actualizar hoy**, **incapacidad** por riesgo de trabajo | incapacidades |
| 27 | Concepción May Pat, 91 F | 326 | S72.1 | **alta demorada**: sin ambulancia, ambulancia por pedir | altas detenidas |
| 28 | Nicolás Chi Kumul, 52 M, DM | 327 | T84.6 osteomielitis con clavo | **reingreso** (estancia previa: clavo de tibia, egreso hace 31 d); lavado hace 13 d; curación; **fuera hace 10 h** | reingreso, fuera > 8 h |
| 29 | Armando Pacheco Dzul, 35 M | (sin cama libre) | T84.1 retiro de material | consulta externa, listo | se siembra si hay cama |
| 30 | Teodoro Ek Cauich, 58 M | 328 | S22.0 T11 | manejo conjunto con Neurocirugía conservando su cama | `fn_pasa_a_otro_servicio` |
| 31–33 | relleno (luxación de tobillo, escafoide, calcáneo) | — | — | solo si quedan camas | — |
| 41 | Francisca Chuc Pool, 80 F | 412 Cirugía General | S72.0 | **cama prestada**, faltan VPO/VPA | cama ajena |
| 42 | Martha E. Rosado Can, 55 F | 214 Medicina Interna | S52.5 | cama prestada | — |
| 43 | Pedro P. Kú Chi, 29 M | 508 Ginecología | S82.6 | cama prestada, listo | — |
| 44 | Esperanza Uc May, 72 F | sin cama anotada (Cirugía General) | S42.2 | anotar cama | `anotar_cama` |
| 45 | Celestino Pat Euán, 83 M | 220 Medicina Interna | S72.1 | cama prestada, condicionado (control metabólico, pidió Medicina interna) | — |
| 51 | Dolores Cab Couoh, 72 F | 230 Medicina Interna | S12.2 C6 | **a cargo de Medicina Interna**, actualizado ayer, sin actualizar hoy | a cargo, sin actualizar |
| 52 | Sebastián Moo Pech, 67 M | UCI-4 | S32.7 pelvis en libro abierto | **a cargo de UCI, grave** (choque), actualizado hoy («empeoró») | — |
| 61 | Yolanda Chim Balam, 29 F | (301, egresó) | S82.6 | operada, **egresó hoy** por sus medios | `fn_egresar_censo` |

**Resultado** (local, estilo staging):

- **Ocupación:** 30 de 32 camas (las 30 de 301–330 llenas; 101 y 102 son del jefe), 7 en cama
  ajena, 3 graves, 2 fuera de la unidad (uno con más de 8 h).
- **Programar:** 10 por programar (5 listos y 5 condicionados).
- **Pendientes:** 82 abiertos, ≥ 8 de más de 72 h.
- **Carga por tratante:** 10 / 7 / 5 / 4 / 4 / 3 / 2 / 1…
- **Entrega:**
  - ingresos 7, posoperados 1, amanecieron en alta 1, prealtas 1;
  - detenidos 2, fuera 2, laboratorios 1.
- **Egresos:** el egresado de hoy no ocupa cama.

**Bloque 7, vacío y documentado:** urgencias sin cama (3–4 pacientes) y «fuera de la unidad con cama
liberada». Se llena cuando entre `f1-fuera-cama`.

## Prueba (`scripts/probar-demo.sh`, también en el CI)

- Base nueva, estilo staging.
- Siembra 2 veces: mismas filas en 14 tablas y misma bitácora.
- Conteos y estados:
  - 30 camas llenas, ajenas, 3 graves, rotantes, alta demorada, prealta, programados, envío;
  - reingreso, fuera de la unidad (> 8 h), condicionados y listos, > 72 h, «No aplica», anulado;
  - vencidos que renacen, cirugías, incapacidad, carga desigual.
- Lo que la prueba también exige:
  - nada en el futuro;
  - lo del jefe intacto;
  - ningún disparador apagado y ninguna verificación de segundo factor inventada al terminar.
- Guardas **999** en verde.
- Lecturas sin error.
- **Corrida 2:** retira la 1 y siembra sin duplicar plantilla.
- **Retirar:** quedan solo lo del jefe, sus 5 camas y sus guardias A y B; 999 en verde otra vez.

## Rendimiento y el tablero que no cargaba

**Síntoma.** A 1440 el tablero del jefe salía «No se pudo cargar el tablero» en las 2 corridas de
capturas y en 5 de 6 intentos. A 390 cargaba.

- Reproducido con `next start` y Chromium: el primer `/jefatura` falló a los 9.5 s; los siguientes
  tardaron 6.6 s.

**Causa.**

- `leerTablero` lee a la vez `censo_del_dia`, `hoy_en_el_piso` (estas dos sin `.catch`),
  `programacion_servicio` y `pendientes_antiguos`.
- `app.censo_del_dia()` tardaba 2.5 s sin carga y 4–9 s con la máquina cargada (PostgREST,
  4 peticiones a la vez). El tope del rol `authenticated` en Supabase es `statement_timeout=8s`.
- En frío lo pasa, y como no tiene `.catch`, tumba el tablero.
- Con `track_functions` sobre una sola lectura del censo (37 renglones):

| función | llamadas | tiempo propio |
|---|---|---|
| `app.jefe()` | 4 659 | 1 054 ms |
| `app.sesion()` | 4 356 | 577 ms |
| `app.sesion_auth_id()` | 9 318 | 125 ms |
| `app.config_censo()` | 252 | 100 ms |
| `app.censo_labs_vigentes()` | 207 | 71 ms |
| total `censo_del_dia` | 1 | 2 412 ms |

- **Por qué tantas llamadas.** Cada consulta anidada de `censo_fila` (≈ 125 por renglón) lleva su
  política RLS `servicio_id = (select app.servicio_id()) and (select app.ambito()) = any(…)`. Eso son
  initplans que llaman a `servicio_id`, `ambito` y `es_jefe`, y estas a `jefe` y `sesion`.
- **Por qué cuesta cada una (0.23 ms).** Son `LANGUAGE sql` con `SET search_path`. Postgres no las
  incrusta y re-planea su consulta en cada sentencia nueva. `auto_explain` lo confirma: 19 162
  sentencias anidadas para una lectura.

**Arreglo (0190, acotado y equivalente).**

- Qué cambia: las seis funciones de identidad (`jefe`, `sesion`, `servicio_id`, `unidad_id`,
  `es_jefe`, `ambito`) pasan a plpgsql con el MISMO cuerpo. plpgsql guarda el plan en la sesión.
- Qué se conserva: firmas, tipo de retorno, STABLE, SECURITY DEFINER, `search_path` y grants. Sin
  coincidencia devuelven NULL, como antes.
- Prueba nueva `supabase/tests/190_identidad_sin_replanear.sql`:
  - compara contra copias literales de los cuerpos anteriores en 13 casos (sin sesión, jefe con y
    sin segundo factor, vencido, jefe de la vecina, suplente, dispositivo de A y de B, piso
    bloqueado, revocado, servicio inactivo);
  - usa dos unidades.
- Además, mismas salidas byte a byte (md5 sin `generado_en`) de `censo_del_dia`, `hoy_en_el_piso`,
  `programacion_servicio`, `entrega_de_guardia` y `pendientes_antiguos` antes y después, sobre la
  misma base.
- `BD_LOCAL=demo npm run bd:todo`: **49 ✓ / 0 ✗** (con la nueva).
- `bd.ts` sin cambios (generado con la CLI 3.4.0, idéntico).
- E2E de acceso, acceso-seguridad, jefatura, censo-pantallas y vigencia-listos contra el Supabase
  con 0190: **39 pasan, 1 omitida**.

**Tiempos** (ms; segunda llamada como el jefe con RLS; carga del contenedor variable, la anoto):

| lectura | antes, sin carga* | antes, cargado (Supabase) | después, carga ~7 | después, cargado (Supabase) |
|---|---|---|---|---|
| `censo_del_dia` | 2 250–2 900 | 7 800–9 100 | **670** | 1 250–1 480 |
| `hoy_en_el_piso` | 52–99 | 65–220 | 16 | 19–22 |
| `programacion_servicio` | 245–300 (7 000 sin ANALYZE) | 300–1 400 | 57 | 85–100 |
| `pendientes_antiguos` | 160–230 | 210–920 | 36 | 84–104 |
| `entrega_de_guardia` | 700–1 100 | 1 100–2 600 | 302 | 350–670 |
| `guardia_en` | 4 | 4–24 | 5 | 3–5 |

\* Postgres simple local. «Supabase»: mi stack local (Postgres 17, `postgres` sin superusuario), carga 12–24.

**Por PostgREST, 4 peticiones a la vez como el tablero** (PostgREST recién reiniciado, en frío):

- `censo_del_dia`: antes 4.4–5.7 s; después 1.4–3.3 s.
- `/jefatura` con `next start` y PostgREST en frío: antes falló el primero (9.5 s); después 3 de 3
  cargan.
- Capturas de 1440 después de 0190: 4 de 4 cargan sin reintento.
- Quedan como evidencia `antes-0190-*-tablero-no-cargo-*.jpg`.

**Lo que sigue por encima de ~1 s (no lo reescribí: no es trivial).**

- `censo_del_dia`: ~0.7 s sin carga; 1.3–3.3 s con carga y en frío. Lo que queda:
  - `config_censo` 252 veces (7 por renglón);
  - `censo_labs_vigentes` 207 veces;
  - `vigencia_labs`;
  - las políticas de cada subconsulta de `censo_fila`.
- Propuesta (para quien sea dueño de `censo_fila`; otros escritores la modifican por reemplazo de
  texto):
  - calcular `config_censo` y la vigencia una sola vez por lectura y pasarlas a `censo_fila`;
  - poner `.catch` en `leerCensoCrudo` dentro del tablero (como las otras tarjetas), para que una
    lectura lenta no tumbe la pantalla entera. Este punto es de `src/`, no lo toqué.
- `entrega_de_guardia`: 0.3–0.7 s. Repite `censo_fila` por sección.
- La transacción de la siembra tarda 7–16 s en local. Es una sola sentencia larga, con tope de 180 s.

## Capturas (`docs/capturas/f1-siembra-demo/`)

- Pantallas: tablero, Hoy en el piso, censo (vista y página completa) y la entrega (inicio, una por
  sección y «¿Quién recibe?»).
- Anchos y temas: 1440 (Chromium) y 390 (WebKit iPhone 15), claro y oscuro.
- Datos: la demo sembrada en el Supabase local estilo staging, con 0190.
- Las revisé: tablero con 30/32, «7 en otro servicio», «2 fuera · 1 más de 8 h», graves,
  Programación (listos y condicionados) y carga por tratante desigual.
- Censo: camas ajenas en morado y la marca «Fuera».
- Hoy en el piso: 11 tipos de pendiente, preparar mañana con rivaroxabán, salidas.
- Entrega: 7 secciones.
- Para el capturista, el jefe local entra sin passkey (`requiere_segundo_factor=false`, solo en mi
  base).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` | limpios |
| `npx vitest run --maxWorkers=3` | 66 archivos, 718 pasan (no toqué `src/`) |
| `BASE_REF=foundation npm run verificar` | migraciones en orden, frontera, secretos y aislamiento ✓ |
| `BD_LOCAL=demo npm run bd:todo` | 49 ✓, 0 ✗ |
| `scripts/probar-demo.sh` | todo ✓ (arriba) |
| Siembra en Supabase local (`postgres` sin superusuario) | ✓, idempotente, 999 ✓ |
| `npm run build` | compila (la primera vez murió por disco lleno del contenedor; repetido y bien) |
| e2e | subconjunto de arriba; la suite completa no (no toqué `src/`) |

## Carencias del modelo encontradas

- **Cirugías:** no hay función para programarlas ni para cerrarlas (falta el bloque de Quirófano). Se
  insertan directo, como la semilla local.
- **Incapacidades:** la tabla existe, pero sin función ni pantalla. La que se siembra no se ve en
  ningún lado.
- **Ausencias:** sin función; la app inserta directo.
- **«Fechar en el pasado»:** ninguna función acepta el momento de lo que registra (excepto ingreso,
  laboratorios, valoraciones, envío y salida de la unidad). Para una demo realista hay que ajustar
  fechas a mano, acotado y auditado.
- **Laboratorios capturados ya vencidos:** no cierran «Pedir laboratorios» y no nace «Programar».
  Es lógico, pero impide sembrar «estaban vigentes y vencieron» sin ajustar la toma.
- **Ocupación y camas ajenas:** las camas ajenas no cuentan en la ocupación. Aunque haya 7 pacientes
  en camas de otros servicios, el tablero dice «Sobreocupación: ninguna» (30/32). Para ver
  sobreocupación hacen falta más pacientes que camas propias, que hoy solo serían «en espera de
  cama»: es la rama `f1-fuera-cama`.
- **Huecos de la demo:** sin «¿Va a requerir cirugía? No se sabe» (no hay forma de que la función de
  ingreso lo pida) y sin entregas de guardia registradas. No toqué la entrega.

## Requiere decisión

1. **Huella de staging:**
   - Hay que escribir el sha256 del ref en `supabase/demo/staging.sha256` antes de la primera
     corrida.
   - ¿Lo hace el orquestador con Ángel?
   - El ref no es secreto (va en la URL pública de la app), pero así no queda escrito.
2. **El tablero con `.catch` en el censo:** ¿que una lectura lenta deje el tablero sin la tarjeta en
   vez de tumbarlo entero? Es un cambio de `src/` que no hice.
3. **Bajar más `censo_del_dia`:** ¿con la propuesta de arriba, a cargo del dueño de `censo_fila`?
4. **Retiro completo:** `retirar.sql` deja todo fuera de la vista, pero no borra nada. Tampoco
   restaura la rotación de guardias anterior. Si Ángel quiere staging como antes de la demo, la vía
   limpia es restaurar un respaldo de Supabase previo a la siembra (panel de Supabase).
5. **Camas del jefe:** la demo solo llena 301–330, no otras camas activas del jefe. ¿Las ocupa también
   para mostrar el servicio lleno?

## Adenda: siembra sin hora (rama `f1-siembra-sin-hora`, desde `foundation` 95d31c8)

El PR 22 (foundation → develop) se detuvo porque `bd:demo:probar` falló en el CI a las 13:02 UTC
(07:02 de Mérida):

```
psql:supabase/demo/sembrar.sql:886: ERROR:  La fecha del laboratorio no puede ser futura
  app.censo_validar_toma ← app.fn_capturar_laboratorios ← pg_temp.demo_protocolo ← pg_temp.demo_escenario
```

Sin migraciones. Solo `supabase/demo/sembrar.sql`, `scripts/probar-demo.sh`, `scripts/bd-reloj.sh` y
`.github/workflows/ci.yml`.

### Causa (demostrada con el reloj falso)

Los «recién ingresados en esta guardia» (pacientes 1, 2, 3, 4, 5 y 8) ingresaban en
`demo_entre(app.guardia_desde(), now() − 15 min, f)`. La guardia empieza a las 07:00: recién pasadas
las 07:00 ese tramo es mínimo o **negativo** (de 07:00 a 06:47 a las 07:02), y los pasos del escenario
que se cuentan desde el ingreso (laboratorios a los + 30/45 min, capturados 40 min después, Rx,
pendientes) caían en el **futuro**.

Con `x` = minutos desde las 07:00, el laboratorio del paciente 3 (`recien_labs_rx`, f = 0.15) se
tomaba en `0.15·(x − 15) + 45` min: la base lo rechaza (margen de 5 min) mientras `x < 44`, y queda
sembrado **en el futuro sin error** hasta `x ≈ 52` (paciente 8, `sin_codigo`, f = 0.60). Más tarde
la siembra «pasaba», pero desordenada (pendientes y Rx antes de la captura de laboratorios, que se
acotaba con un `least(t, now())` suelto). A otras horas pasaba por casualidad.

| Hora de Mérida | `sembrar.sql` anterior | Qué pasaba |
|---|---|---|
| 06:58 | ✓ | tramo amplio (la guardia de ayer) |
| 07:02 | ✗ | `La fecha del laboratorio no puede ser futura` (el fallo del CI) |
| 07:20 | ✗ | el mismo |
| 07:42 | ✗ | el mismo |
| 07:47 | ✗ (con la prueba nueva) | sin error, pero laboratorios, baterías y `hb_ultima_en` sembrados en el futuro (2 de cada uno) |
| 08:30, 12:00, 00:10 | ✓ | |
| 2027-01-01 12:00 | ✗ | `un reingreso`: otra dependencia, del **año** (abajo) |

**Segunda dependencia encontrada (del año, no de la hora):** el internamiento anterior del
paciente del reingreso (28) calculaba su agregado con el año de **hoy** y el actual con el año de
**su ingreso** (hace 16 días). Del 1 al 16 de enero eran dos pacientes distintos y no había
reingreso. Ahora los dos usan el año del ingreso actual.

### Arreglo (en la siembra, de raíz)

- **Un solo acotador:** `pg_temp.demo_acotar(desde, t)` lleva cualquier momento a
  `[desde, ahora − 1 min]`; `pg_temp.demo_momento(estancia, t[, p_toma])` usa el ingreso de la
  estancia como piso. Es monótona: no desordena la línea de tiempo de un escenario (a lo más junta
  dos momentos en un borde). Pasan por ella **todos** los momentos: `demo_fechar` (cada paso de
  cada escenario), las tomas de laboratorio (habituales, el lactato libre, la Hb posquirúrgica; con
  `p_toma` solo se acota por arriba, porque los traídos de su unidad son anteriores al ingreso), la
  salida «fuera de la unidad», la cirugía (solicitud, entrada, salida y cierre) y el envío a tercer
  nivel. Se quitaron los `least()` sueltos (`least(t, now())`, `least(now() − 1 min, hoy 00:02)`,
  `least(…, now() − 2 min)`, `least(ingreso + 3 h, now())`) y la ayudante `demo_dia`, que no se usaba.
- **El cálculo, no el parche:** `pg_temp.demo_ingreso_guardia(f)`: el tramo va de
  `least(guardia_desde(), now() − 4 h 15 min)` a `now() − 15 min`. Si la guardia empezó hace menos
  de 4 h, el «recién ingresado» llegó al final de la guardia anterior (anoche), como pidió el
  encargo. 4 h es lo que necesita el escenario más largo desde el ingreso (laboratorios a los 30–45
  min, capturados 40 min después, y luego Rx y pendientes antes de «hace 15–25 min») con la fracción
  más tardía (0.60). Con esto el acotador **no se activa a ninguna hora** (comprobado
  instrumentándolo a las 07:18): es la red, no el cálculo.
- **Orden del protocolo:** en `demo_protocolo` los pasos (Rx, ECG, tele, VPO, VPA) se reparten
  **después** de la captura de laboratorios y hasta `p_hasta`, en orden; antes se repartían desde el
  ingreso y podían quedar antes de la captura.
- Auditoría: igual que antes (los ajustes pasan por `demo_fechar`, con el disparador `auditar`
  encendido); `demo.sh` verifica la cadena tras cada siembra: íntegra a todas las horas. Doble
  siembra idéntica (mismos conteos: 44 estancias, 269 pendientes, 33 laboratorios…). `retirar.sql`
  sin cambios.

Consecuencia visible: de 07:00 a ~11:15 la entrega de guardia muestra menos (o ningún) «Ingresos de
la guardia», porque los recién ingresados llegaron anoche. Es lo verosímil a esa hora.

### Que no vuelva a pasar

- `scripts/probar-demo.sh`: comprobación nueva, después de la primera siembra y de la corrida 2:
  - **ninguna fecha futura** en TODAS las columnas `timestamptz` y `date` de las tablas de `public` y
    `auditoria` (se descubren solas por `information_schema`; una tabla nueva queda cubierta), salvo
    plazos y planes futuros por diseño: `estancias.prealta_hasta`, `archivos.caduca_en`,
    `mensajes_salientes.proximo_intento_en`, `configuracion_historial.vigente_hasta`,
    `ausentismos.hasta`, `guardia_asignaciones.hasta`, `suplencias_jefatura.hasta`,
    `cirugia_preparacion.fecha_cirugia`, `residentes.fin_rotacion`;
  - **ninguna fecha anterior al ingreso** de su estancia (toda tabla con `estancia_id`, y la propia
    estancia), salvo las tomas de laboratorio (`tomado_en`, `hb_ultima_en`).
  Con la siembra anterior, esta prueba ya falla a las 07:47, donde el CI pasaba.
- `scripts/bd-reloj.sh`: acción nueva `BD_RELOJ_ACCION=demo` (corre `probar-demo.sh` en el Postgres
  desechable con el reloj desplazado, base `gestor_reloj_demo`). Las demás acciones, igual.
- CI, job `base-de-datos-horas`: paso nuevo «Demo a las horas traicioneras» (en paralelo): hoy
  07:02, hoy 07:47, hoy 00:10, último día del mes 23:50 y 1 de enero del año siguiente 07:02.
  `timeout-minutes` de 10 a 20.

### Horas probadas (siembra nueva, `BD_RELOJ_ACCION=demo`, servidor en UTC)

| Hora de Mérida | Resultado |
|---|---|
| 2026-12-01 07:02 | ✓ |
| 2026-12-01 07:20 | ✓ |
| 2026-12-01 07:47 | ✓ |
| 2026-12-01 08:30 | ✓ |
| 2026-12-01 00:10 | ✓ |
| 2026-12-01 06:50 | ✓ |
| 2026-12-01 12:00 | ✓ |
| 2026-12-01 23:50 | ✓ |
| 2026-11-30 23:50 (fin de mes) | ✓ |
| 2026-12-31 23:50 (fin de año) | ✓ |
| 2027-01-01 07:02 (año nuevo, cambio de guardia) | ✓ |
| 2027-01-10 00:10 (reingreso en enero) | ✓ |
| 2027-02-28 07:30 | ✓ |
| reloj real, 07:12 y 07:29 (`bd:demo:probar`) | ✓ |

Cada una: siembra, segunda siembra sin cambios, ninguna fecha futura ni anterior al ingreso,
conteos y estados, guardas globales (999), lecturas, corrida 2 y retiro; cadena de auditoría
íntegra en cada siembra.

### Otras pruebas con «hoy a las HH:MM» (revisadas, sin cambios)

Ninguna puede caer en el futuro:

- `e2e/vigencia-listos.spec.ts` y `supabase/tests/155_vigencia_laboratorios.sql`: 07:00 de hace N
  días, ya acotadas a `now()` (antes de esta rama).
- `e2e/censo-adjuntos.spec.ts`: toma «Hoy» a las 00:00 (siempre pasada).
- `e2e/labs-bateria.spec.ts`: hace 3 días 06:30 y «Antier» 06:40. `e2e/campos-fecha-hora.spec.ts`:
  ayer 08:00.
- `e2e/salidas.spec.ts`: envío a tercer nivel «Mañana» 08:00: futuro por diseño (cita).
- `e2e/residentes-guardias.spec.ts`: compara ahora con las 19:00 del día de guardia (no fecha nada).
- `e2e/calendario-zona.spec.ts`: reloj fijo de la página (2026-12-01T05:30Z).
- `supabase/tests/040_censo.sql`: inicio de guardia − 5 h / − 3 h (pasado).
  `044_censo_decisiones.sql`: dentro de la guardia en curso y antes de ahora.
  `185`/`186`: instantes fijos o argumentos de una función pura (`relevo`), no filas.

### Verificación

`npm run lint`, `npm run tipos`, `npm run verificar`, `BD_LOCAL=sinhora npm run bd:todo` (53/53),
`npm run bd:demo:probar` y la matriz de arriba: en verde. No se tocaron pruebas e2e.
