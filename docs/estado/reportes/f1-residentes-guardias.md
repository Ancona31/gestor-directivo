# f1-residentes-guardias: residentes aparte y sistema de guardias

Rama `f1-residentes-guardias` (desde `origin/foundation` d9ffffd; fusionada con `origin/foundation` dos veces: 4df0e94, que trajo 0155–0157 de vigencia-listos, y 7c68c62, navegación inmediata de navegacion-webkit). Fuentes: `docs/decisiones/2026-11-30-residentes-y-guardias.md` y las tres respuestas de Ángel que me pasó el orquestador (sustituyen los "criterios del orquestador"):

1. Rotación en orden fijo, una guardia por día, sin saltar, desde una fecha de arranque. **Sin ajustes a mano por fecha ni intercambios** (no se construyeron; el modelo los admite después sin rehacer nada).
2. En la entrega, el sistema propone quién entrega y quién recibe, corregible de un toque.
3. Todo residente (de planta y rotante) pertenece a una guardia: **obligatoria al dar de alta**; se guarda como asignación con vigencia. Los existentes sin guardia no se inventan: quedan "sin guardia asignada" a la vista del jefe, sin perder acceso.

Migraciones **0171–0179** (0170 quedó libre: el único tipo nuevo era el de los ajustes, que ya no existen).

## Segunda entrega (decisiones del dueño del 30 nov y de la entrevista 4)

Fusionadas en la rama: `foundation` 885ac20 (fuera de la unidad, 0165–0168), 80735b7 (entrevista 4 y reglas de varias unidades en `CLAUDE.md`) y la rama local `f1-guardas-aislamiento` d61d7ea (guardas 17–20 y `verificar:aislamiento`).

| Migración | Qué |
|---|---|
| `0176_grados_y_cierre_24` | Grados **R1 a R8** (check de `residentes.grado`); turnos de atención con cierre **"24:00"** (`app.turnos_atencion_validos`). `app.tomar_turno` no cambia: compara `ahora::time < cierre::time` y `'24:00'::time` es mayor que cualquier hora del día, así que de 23:59:00 a 23:59:59 ya se atiende. Un horario que cruce la medianoche sigue rechazándose (abre < cierra): pasada la medianoche es otro día, con sus propios días de atención. |
| `0177_entrega_con_guardias_y_baja` | `entregas_guardia.guardia_entrega_id` y `guardia_recibe_id` (llave a `guardias(id, servicio_id)`), los llena la base al insertar con el relevo vigente en `entregada_en` (lo que proponía el rol; el cliente no puede mandar otra cosa: la prueba lo intenta). Sin zona horaria escrita (usa `app.dia_de_guardia`). El tablero dice "Guardia D → Guardia A". **Baja**: la computadora compartida del piso que la persona tenía desbloqueada ya no se revoca entera (antes 0050 dejaba sin ella a todo el piso): se queda sin nombre y bloqueada; enlaces y dispositivos propios se revocan como antes; su PIN deja de servir (solo personas activas). |
| `0178_cierre_salida_otro_servicio_tipo` | Valor `otro_servicio` en `cierre_salida_unidad`, en su propia migración. |
| `0179_salida_se_cierra_al_pasar_a_otro_servicio` | Pasar a cama de otro servicio estando fuera **cierra la salida sola** (cierre `otro_servicio`, hora del pase, a nombre de quien lo hizo), en vez del error de 0166. Deshacer el pase (`fn_deshacer_cambio_servicio`) la reabre, como deshacer el egreso. El historial de la ficha la muestra: "pasó a otro servicio estando fuera". |

Médico de base: sin fecha de fin de acceso (sin cambios). **Baja probada** para médico de base y residente: SQL (`170`: enlaces revocados, dispositivos fuera, computadora del piso sin su nombre y bloqueada, PIN rechazado, sin enlace nuevo, fila conservada e inactiva) y e2e (residente: `jefatura.spec` "dar de baja…"; médico de base: `residentes-guardias.spec` "dar de baja a un médico de base…").

Selector de turnos: en "Hora de cierre" hay un botón "Hasta el fin del día (24:00)" (el selector de hora del navegador no llega a 24:00). Prueba e2e en `jefatura.spec`.

## Modelo antes / después

**Antes** — `personal` con todo: `tipo`, `nombre_completo`, `matricula?`, `grado?`, `turno?`, `orden_rol?`, `acceso_hasta?`, `activo`, `auth_user_id?`, `requiere_segundo_factor`, `telegram_usuario?`. Un médico de base quedaba con grado y fin de rotación nulos; un residente con turno y rol nulos.

**Después**

| Tabla | Columnas propias | Garantías |
|---|---|---|
| `personal` (común) | `id`, `unidad_id`, `servicio_id`, `tipo`, `nombre_completo`, `activo`, `auth_user_id`, `requiere_segundo_factor`, `telegram_usuario`, `version`, sellos | Lo que usan enlaces, dispositivos, PIN, sesiones, auditoría y todas las llaves "quién capturó". Nuevo único `(id, servicio_id, tipo)`. |
| `medicos_base` (1:1) | `matricula` (obligatoria), `turno`, `orden_rol` (rol de tratante; nulo = fuera) | PK `personal_id`; llave a `personal(id, servicio_id, tipo)` con `tipo = 'medico_base'` fijo por check; `orden_rol` único por servicio, diferible. |
| `residentes` (1:1) | `matricula?`, `grado` (R1–R4), `rotante`, `fin_rotacion?` (último día con acceso) | PK `personal_id`; llave con `tipo = 'residente'` fijo; `fin_rotacion` solo si `rotante`. |
| `guardias` | `nombre`, `activa` | Catálogo del servicio; nombre único sin mayúsculas; se desactiva, no se borra. |
| `guardia_asignaciones` | `residente_id`, `guardia_id`, `desde`, `hasta?`, `anulado_en?` | Una vigente a la vez (exclusión GiST); historia de cambios de guardia. |
| `guardia_rotaciones` | `desde` (arranque), `orden uuid[]`, `anulado_en?` | Una por fecha de arranque; cada cambio es fila nueva: el pasado conserva su rotación. |

Restricciones que impiden mezclar tipos:
- Llave compuesta con el tipo fijo: una fila de `medicos_base` solo cuelga de un médico de base y una de `residentes` solo de un residente; cambiar `personal.tipo` con fila propia falla.
- Disparador de restricción **diferido** (`datos_propios`, al confirmar): médico de base ⇒ exactamente su fila en `medicos_base` y ninguna en `residentes`; residente ⇒ al revés; jefe ⇒ ninguna. Por eso las altas son atómicas: `app.fn_alta_medico_base` y `app.fn_alta_residente` (esta exige guardia activa).
- Matrícula única en la unidad entre las dos tablas (disparador).
- La baja saca del rol en la base (disparador sobre `personal.activo`), ya no la app.

**El jefe** es la cuenta de jefatura (`tipo = 'jefe'`) y no tiene datos de otro tipo; el jefe suplente es un médico de base (como ya era, 0082). Si un jefe tenía matrícula o turno capturados a mano, quedan en el archivo (abajo).

Ausencias: no se duplicaron. Son `public.ausentismos` (0016), las mismas para médicos de base y residentes; un residente ausente ese día no cubre su guardia y aparece en "faltan".

## Columnas movidas y cómo se migró

| Columna de `personal` | Destino |
|---|---|
| `matricula` | `medicos_base.matricula` o `residentes.matricula` |
| `grado` | `residentes.grado` |
| `turno` | `medicos_base.turno` |
| `orden_rol` | `medicos_base.orden_rol` |
| `acceso_hasta` | `residentes.fin_rotacion` (+ `rotante = true`) |

- **0171** crea las tablas, archiva una foto de las cinco columnas de cada fila en `privado.personal_columnas_retiradas` (sin acceso para la app) y copia con los MISMOS ids (`on conflict do nothing`). Lo que no tiene lugar en el modelo nuevo (p. ej. un turno capturado a un residente, una matrícula del jefe) se queda en el archivo: no se pierde nada. Lee `personal` con `to_jsonb`, así que se puede volver a correr aunque las columnas ya no existan.
- **0173** reescribe toda función de `app` que leía `<alias>.orden_rol` o `<alias>.acceso_hasta` (rol, ingreso, carga por médico, tratante al asignar cama, canje, enlace personal, estado de la sesión, computadora del piso, mantenimiento de accesos) **sobre su definición vigente** (`pg_get_functiondef`) con `app.orden_rol(id)` / `app.fin_de_acceso(id)`: así alcanza también a funciones que otro escritor haya cambiado antes de 0171, y no vuelve a tocar lo ya reescrito. `fn_ordenar_rol` se reescribe a mano (escribe en `medicos_base`). `personal_lista` gana `grado` y `guardia`; `personal_para_piso` gana `detalle` ("R2 · Guardia A").
- **0175** vuelve a archivar, comprueba que todo médico de base y residente tiene su fila y entonces hace `drop column if exists` de las cinco. La suite completa (47 baterías) pasa sin ellas.
- Idempotencia: todo con `if not exists`, reinstalación de disparadores y políticas, copias con `on conflict`. Probado aplicando 0171–0175 dos veces seguidas (abajo).

Seguridad: RLS activo y forzado en las cinco tablas nuevas; sin privilegios implícitos (guarda 16): `select` a `authenticated`, `update` por columna del jefe solo en `medicos_base(matricula, turno, orden_rol)` y `residentes(matricula, grado, rotante, fin_rotacion)`; guardias solo por funciones `security definer` del jefe; nada a `service_role`; sin `delete`. Todas auditadas (`auditoria.activar`). Lista blanca de 999 con las 22 funciones nuevas.

## Guardias (0172, 0174)

- Día de guardia: 07:00 a 07:00 de Mérida, nombrado por la fecha en que empieza (`app.dia_de_guardia`, mismo corte que `app.guardia_desde`).
- Guardia del día: la rotación vigente (arranque más reciente no posterior al día), `orden[(día − arranque) mod n]`.
- **Respuesta única**: `app.guardia_en(instante)` → `{ actual: { dia, desde, hasta, guardia, cubren, faltan }, relevo: { corte, entrega, recibe } }`. El relevo es el corte de las 07:00 más cercano (de 19:00 a 19:00): entrega la guardia del día anterior al corte y recibe la del corte. Cubren: residentes activos asignados ese día, con rotación vigente, sin ausencia; faltan: los ausentes con su motivo y hasta cuándo.
- Jefe: `fn_guardias_iniciar(nombres)` (primera configuración en un toque), `fn_guardia_crear`, `fn_guardia_renombrar`, `fn_guardia_activa` (desactivar/reactivar: la rotación sigue **desde mañana sin saltar**: mañana cubre la que seguía a la de hoy), `fn_fijar_rotacion(desde, orden)`, `fn_asignar_guardia` (cierra la anterior el día previo: historia; no admite "ninguna"), `calendario_guardias(desde, hasta)` (hasta 62 días).
- Espejo de dominio: `src/lib/dominio/guardias.ts` con los mismos casos que `supabase/tests/170_residentes_guardias.sql` (07:00, medianoche, fin de mes, fin de año, relevo, ausencias, rotante vencido, cambio de guardia con historia).

### Verificación de la segunda entrega (sobre foundation 80735b7 + f1-guardas-aislamiento)

| Comando | Resultado |
|---|---|
| lint, tipos | limpios |
| `npm run pruebas` (`--maxWorkers=3`) | 66 archivos, 718 pruebas, todas pasan |
| `npm run build` | correcto |
| `BASE_REF=origin/foundation npm run verificar` (incluye `verificar:aislamiento`) | migraciones en orden, frontera, secretos y aislamiento limpios (sin `'America/Merida'` nuevo: 0177 usa `app.dia_de_guardia`) |
| `BD_LOCAL=residentes npm run bd:todo` | 48/48 (incluye 999 con las guardas 17–20) |
| `scripts/supabase-local.sh probar` (Supabase propio, tras `db reset`) | 48/48. Corrida sobre la base que dejó `e2e:primer-arranque` sin reiniciar: 002, 050 y 091 fallan porque esperan una base vacía (correo del jefe ya existe, enlaces de otro servicio); no es de la rama |
| `src/tipos/bd.ts` | regenerado con la CLI con 0171–0179 |
| `bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50" "2026-11-30 23:59:30"` | las cuatro en verde (la de 23:59:30 prueba el minuto que el cierre 24:00 ya cubre) |
| `scripts/probar-migracion-residentes.sh foundation` | ✓ en los dos escenarios (semilla de foundation con fuera de la unidad e instalación con altas a la antigua), con re-ejecución de 0171–0179 y acceso intacto |
| `npm run e2e:primer-arranque` | 6 pasan, 2 saltadas (por diseño) |
| E2E completa (3 trabajadores, WebKit incluido) | **193 pasan, 1 falla, 62 saltadas**. La falla: `lector-configurando.spec.ts:46` (OCR con red lenta) agotó sus 2 min con la máquina cargada (3 trabajadores en 4 núcleos y el modelo del OCR descargándose a velocidad simulada); sola pasa en 10.7 s y no toca nada de esta rama. `censo-adjuntos:127` pasó en las dos últimas corridas completas |

**`acceso.spec:238` ("un dispositivo personal no se queda en el marcador de kiosko")** falló dos corridas seguidas con `ERR_ABORTED` en `goto("/dispositivo")`. Causa real (traza): tras el canje el personal iba a `/inicio`, y `/inicio` lo manda a `/hoy` con un `redirect()` DENTRO de un `Suspense` (obligado por `cacheComponents`), que llega como redirección del cliente después de `load`; la siguiente navegación de la prueba chocaba con ella. Con la lista de nombres un poco más pesada (grado y guardia), esa redirección llegó más tarde que antes y se volvió constante. Arreglo de raíz: el enlace personal entra directo a `/hoy` (`destinoTrasCanje`; quirófano sigue en `/inicio`). Ajusté dos expectativas que fijaban el destino viejo (`canje.test.ts` y `acceso.spec:283`, `location` `/inicio` → `/hoy`) y repetí la suite completa.

**`censo-adjuntos:127`** (el valor de troponina "en otro campo"): no volvió a fallar en tres corridas completas. Leí la prueba: escribe el nombre y el valor con `fill` justo tras abrir el diálogo "Capturar laboratorios"; el mensaje "Falta el valor de Troponina I< 0.01" indica que el texto del valor quedó concatenado al nombre, es decir que el foco seguía en el campo del nombre cuando llegó el `fill` del valor (el diálogo aún animando su entrada o reubicando el foco). Es de esa prueba y su diálogo (otro escritor); no lo cambié.

## Interfaz

- **Configuración** (engrane): "Médicos de base" (`/jefatura/plantilla`), "Residentes" (`/jefatura/residentes`) y "Guardias" (`/jefatura/guardias`) como destinos separados, con su cifra en el Resumen ("2 residentes sin guardia" en naranja si aplica).
- **Médicos de base**: columnas Nombre, Matrícula, Turno, Rol de tratante, Quirófano, Consulta, Estado, Dispositivos. Ficha: nombre, matrícula, turno, Telegram, días, ausencias, rol, acceso, PIN, suplencia, baja. Alta propia: nombre → matrícula → turno (matutino, vespertino, nocturno) → ¿entra al rol?
- **Residentes**: agrupados por guardia (una tabla por guardia en escritorio, una lista por guardia en el teléfono), y al final "Sin guardia asignada" con aviso naranja. Columnas Nombre, Grado, Guardia, Rotación, Matrícula, Estado, Dispositivos. Ficha: nombre, matrícula, grado, **Guardia** (cambiar = un toque y elegir; rige desde hoy), **Rotación** (de planta / rotante con fin opcional), ausencias, acceso, PIN, baja. Alta propia: nombre → grado → guardia (obligatoria) → matrícula (opcional) → ¿rotante? → fin de rotación. Sin guardias configuradas, el alta lleva a configurarlas.
- **Guardias**: estado vacío digno con "3/4/5/6 guardias (A–D…)" en un toque; luego Hoy (guardia de hoy, quiénes cubren, quién falta, mañana), Sin guardia asignada, Rotación (fecha de arranque + quién la cubre, orden con flechas que rige desde hoy sin cambiar la de hoy), Catálogo (renombrar, desactivar/reactivar, agregar la siguiente letra), Calendario de 4 semanas (semanas lun–dom en escritorio, lista en teléfono; hoy resaltado; faltas en naranja) y Ausencias de residentes (con "Registrar ausencia…" que vuelve a Guardias).
- **Accesos**: el personal en dos grupos (Médicos de base / Residentes), cada renglón abre su ficha en SU plantilla; residentes con "R2 · Guardia A". **Dispositivos**: cada renglón dice si es médico de base o residente.
- **"R2 · Guardia A"** al elegir nombre: computadora del piso (`/desbloquear`), "Elige tu nombre", lista de quien recibe en la entrega y la barra lateral del residente ("Residente · R2 · Guardia A").
- **Entrega de guardia**: el último paso dice "Guardia A entrega a Guardia B" y muestra arriba "Recibe la Guardia B (según el rol)" con sus residentes presentes (en verde); debajo "Otra persona" con el resto (médicos de base incluidos). Un toque en cualquiera cierra: corregible de un toque.
- **Hoy en el piso y tablero del jefe**: una línea sobria "Guardia de hoy: A · Nombre (R4), Nombre (R1) · Falta: Nombre (vacaciones)". Sin rotación no se muestra.

## Semilla y fixtures

- `supabase/seed/semilla.sql`: médicos de base en `medicos_base` (turnos M/V/N), 8 residentes R1–R4 + **un rotante** (fin en 40 días) en `residentes`, **4 guardias A–D** con rotación desde hace 8 días (hoy cubre A), 9 asignaciones y **una ausencia** de residente (vacaciones de Residente Prueba Tres, guardia A: hoy falta). `020_semilla.sql` lo comprueba.
- E2E: `sembrarPersonas` (psql en UNA transacción, porque la base exige persona y datos propios juntos) en `sembrarServicio`, `sembrarJefatura({ otrosResidentes })` y `sembrarCensoIngreso`; los residentes de prueba nacen en la guardia A (rotación arrancada hace 12 días: hoy A).
- Pruebas SQL existentes: los `insert` de personal se reescribieron (herramienta en el scratchpad, revisada a mano) y las que fijan `set constraints all immediate` difieren solo `datos_propios`. Tres baterías se ajustaron en su intención: 012 audita un cambio de nombre en vez de turno; 016 y 030 prueban el rol en `medicos_base`; `concurrencia_auditoria.sh` alterna el grado en `residentes`.

## Verificación

Supabase local propio: proyecto `gd-residentes`, API 57821, base 57822, carpeta en el scratchpad; app en `E2E_PUERTO=3170`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni advertencias |
| `npm run tipos` | correcto |
| `npm run pruebas` (`--maxWorkers=3`) | tras la última fusión: 63 archivos, 688 pruebas, todas pasan |
| `npm run build` | correcto |
| `BASE_REF=origin/foundation npm run verificar` | migraciones en orden (aviso de huecos, incluido 0170), frontera y secretos limpios |
| `BD_LOCAL=residentes npm run bd:todo` | 47/47 (incluye 155 de vigencia-listos y la nueva 170) |
| `SUPABASE_BD_PUERTO=57822 scripts/supabase-local.sh probar` | 47/47 en Supabase real (postgres sin superusuario) |
| `src/tipos/bd.ts` | regenerado con la CLI tras la fusión; idéntico al de la rama |
| `scripts/probar-migracion-residentes.sh` | ver abajo |
| `BD_RELOJ_PARALELO=1 scripts/bd-reloj.sh "07:05" "00:10" "2027-02-28 23:50" "2026-12-31 23:50"` | las cuatro horas en verde (07:05 y 00:10 de hoy; fin de mes 23:50; fin de año 23:50), 47/47 cada una |
| E2E completa (`npx playwright test --workers=3`, tras fusionar foundation) | **185 pasan, 0 fallan, 55 saltadas** (capturas y las que piden variables, por diseño). Incluye las de WebKit (recorte iPhone, campos fecha/hora) y las de acceso (enlaces, PIN, computadora del piso, suplente, refresco de sesión) |
| E2E completa otra vez tras fusionar 7c68c62 (navegación inmediata) y recompilar | **186 pasan, 1 falla, 58 saltadas**. La falla: `censo-adjuntos.spec.ts:127` (laboratorios personalizados): el diálogo decía "Falta el valor de Troponina I< 0.01" (el valor cayó en otro campo al escribir). No toca nada de esta rama; repetida sola `--repeat-each=3`: 15/15 pasan. Intermitente; no ajusté ninguna prueba |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 saltadas (las de "sin INSTALACION_CODIGO", por diseño). Aparecieron las dos líneas conocidas `[adjuntos] … permission denied for table archivos` justo tras el `db reset` (ya anotadas en f1-tema-usuario y f1-otro-servicio-programar); la prueba pasa |
| Tras el último ajuste (calendario de Guardias: grados en la celda de escritorio, nombres en el teléfono) | recompilado; `residentes-guardias`, `jefatura`, `navegacion-bloques` y capturas: 22 pasan. No repetí la suite completa: el cambio fue solo de presentación en esa pantalla, sin pruebas ajustadas por falla |

**Migración sobre datos del modelo anterior** (`scripts/probar-migracion-residentes.sh`, nuevo; solo bases locales): toma el esquema y la semilla de antes de 0171 con `git archive` y prueba dos escenarios:
1. Semilla vieja + lo que pudo pasar en staging a mano (rotante vigente y vencido por `acceso_hasta`, turno capturado a un residente, enlace con dispositivo canjeado, PIN).
2. Instalación con `app.primer_arranque` (/instalar) + altas como las hacía la interfaz anterior (insert directo con matrícula, turno, rol, grado, fin de rotación; un residente sin grado; matrícula puesta al jefe).

En ambos: 0171–0175 aplicadas, **y otra vez** (re-ejecución); se comprueba que nadie se pierde, mismos ids, cada dato en su tabla, el archivo guarda lo que no tiene lugar, enlaces/sesiones/PIN/cuenta del jefe intactos, y que el acceso sigue funcionando después: enlace personal de un residente y de un médico de base (crear + canjear + estado de la sesión), PIN en la computadora del piso (`personal_para_piso` + `fn_desbloquear_piso`), rotante vencido sin enlace y rol de tratante asignando. Resultado: todo ✓.

## Capturas

`docs/capturas/f1-residentes-guardias/` (las toma `e2e/capturas-residentes-guardias.spec.ts` con `CAPTURAS_RESIDENTES=1` y la semilla local): 1440 (Chromium) y 390 (WebKit, iPhone 15), claro y oscuro: plantilla de médicos de base, plantilla de residentes (agrupada por guardia), alta de residente (nombre y guardia), Guardias completa y su calendario, tablero, Hoy en el piso y la entrega con la propuesta. Revisadas: las dos plantillas separadas con sus columnas (residentes agrupados por guardia, vacaciones y rotante visibles), Guardias (hoy, falta, rotación, catálogo, calendario con grados), alta (guardia obligatoria), tablero y Hoy con la línea de la guardia, y la entrega con "Guardia D entrega a Guardia A" y la propuesta en verde. En el teléfono el calendario es una lista con nombres completos. Las capturas de página completa muestran el degradado de fondo solo en el primer alto de ventana (artefacto de la captura).

## Decisiones tomadas

1. **El jefe no tiene fila en ninguna de las dos tablas** (es la cuenta de jefatura); el suplente es médico de base. Lo que tuviera capturado a mano queda en el archivo privado.
2. **`acceso_hasta` → `residentes.fin_rotacion`**: en la interfaz solo existía para residentes ("Fin de rotación"). Las funciones de acceso la leen con `app.fin_de_acceso(id)`. Un médico de base ya no puede tener fecha de fin de acceso (si hace falta, sería un campo común nuevo).
3. **Funciones reescritas sobre su definición vigente** (0173) en vez de copiar el texto de cada una: protege los cambios que otros escritores hagan a esas funciones antes de 0171 (p. ej. carga por médico, ingreso). Si alguien agrega DESPUÉS de esta rama una función que lea `personal.orden_rol`, fallará la suite: debe usar `medicos_base` o `app.orden_rol(id)`.
4. **Desactivar o agregar una guardia** cambia la rotación desde mañana sin saltar (mañana cubre la que seguía a la de hoy); reactivar la pone al final del orden. Los residentes de una guardia desactivada conservan su asignación (se ven como "Guardia E (desactivada)") hasta que el jefe los cambie.
5. **Relevo = corte de las 07:00 más cercano** (de 19:00 a 19:00): a las 06:40 y a las 08:15 propone el mismo relevo de esa mañana; a las 20:00, el de la mañana siguiente.
6. **Propuesta en la entrega**: se proponen los residentes PRESENTES de la guardia que recibe (quien falta por ausencia no aparece en la propuesta). Quién entrega es quien está capturando (como antes); la tabla `entregas_guardia` no cambió (no guarda qué guardias fueron).
7. Turnos del alta de médico de base: matutino, vespertino y nocturno (la jornada acumulada sigue en el catálogo para quien ya la tenga y en la ficha).
8. Orden de los residentes dentro de su guardia: de mayor a menor grado.

## Lo que no corrí o quedó fuera

- En WebKit, el clic sintético de Playwright sobre una opción de embudo llega con `detail = 0` (como el teclado) y no avanza solo (`GrupoOpciones`, componente común); la captura pulsa "Siguiente" en ese caso. En un iPhone real el toque trae `detail > 0`; no lo pude comprobar sin iPhone.
- "Tratante / quien ingresó" en la ficha del paciente y el censo siguen mostrando solo el nombre (sin "R2 · Guardia A"): esas lecturas (`app.censo_del_dia`) y la ficha son de los escritores de censo y fuera-de-la-unidad; tocarlas aquí habría chocado. El tratante es siempre un médico de base, salvo el temporal (residente que ingresó sin cama).
- No hay prueba contra la base de staging real (no tengo acceso); el guion de arriba reproduce sus dos formas de datos.

## Requiere decisión

Resueltas por el dueño (30 nov y entrevista 4) y ya construidas: residentes sin guardia conservan su acceso con el aviso; médico de base sin fecha de fin (baja); la entrega guarda las guardias; grados R1–R8; cierre 24:00; la salida de la unidad se cierra al pasar a otro servicio.

1. **Ajustes a mano** (festivo, cambio entre residentes, intercambio): no construidos por decisión de Ángel. Si se piden, caben como tabla consultada por `app.guardia_del_dia` y `app.cobertura_personas` antes de la rotación, sin tocar el resto.
2. **Reactivar una guardia la pone al final del orden** desde mañana; si se esperaba "su lugar de antes", es un cambio pequeño.
3. **Horario de turnos que cruce la medianoche** (p. ej. 20:00 a 02:00): sigue sin poderse; con "24:00" se cubre hasta el fin del día y el día siguiente abre según sus propios días. ¿Hace falta de verdad?
4. **Hora del cierre por pase**: es la hora en que se registra el pase en la app (como el egreso usa la suya). Si el pase se anota tarde, la salida queda más larga de lo real.
