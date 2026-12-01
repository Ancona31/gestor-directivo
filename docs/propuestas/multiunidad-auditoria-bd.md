# Varias unidades en una sola base — auditoría de la BASE DE DATOS

> Ronda de investigación (30-nov-2026). No se construyó nada: ni migraciones, ni código, ni pruebas.
> Acompaña a `docs/decisiones/2026-11-30-multiunidad.md` (en discusión, nada decidido).
> Alcance: `supabase/migrations/` (70 archivos, 0001–0154), `supabase/tests/`, `supabase/seed/`.
> Fuera de alcance: `src/`, el worker, la configuración de Auth/Storage en la nube, trámites legales.

## 1. Veredicto en una página

**El modelo ya está construido como multiunidad; lo que falta no es el aislamiento de los pacientes sino todo lo que va "por encima" de una unidad** (dueño de la plataforma, alta de la segunda unidad, recuperación de cuentas) y **un piso de seguridad que hoy depende de disciplina, no de una guarda automática**.

Lo comprobado (leyendo las migraciones y, además, levantando una base local desechable con **dos unidades sembradas** —la semilla y una copia con otros identificadores— y atacando una desde la otra):

| Qué | Resultado |
| --- | --- |
| Tablas de `public` | 44. **42 llevan `unidad_id` y `servicio_id` directos** (no derivados por joins). Las otras dos son la raíz (`unidades`) y un catálogo global (`cat_diagnosticos`). |
| Políticas RLS | 79. **Todas filtran por el servicio o la unidad de quien consulta**, salvo dos excepciones deliberadas (CIE-10 global; "mi propia sesión"). Ninguna es "basta con estar autenticado". |
| Lectura cruzada (jefe de la unidad A leyendo tablas y vistas) | **0 filas ajenas** en las 46 tablas y vistas de `public`. |
| Escritura directa cruzada (`update` a pacientes, cirugías, personal de B) | 0 filas afectadas. |
| Funciones RPC con identificadores del cliente (88 funciones que el usuario puede llamar y reciben algún `uuid`) | Llamadas con identificadores de la otra unidad: **ninguna devolvió datos ajenos ni escribió en la bitácora ajena**. 62 fallaron (casi todas con "no encontrado" o "sin permiso"; unas pocas en una validación previa, ver límites); las otras 26 devolvieron vacío o valores de fábrica. |
| Mismos NSS, mismas camas, mismas matrículas en dos unidades | Conviven sin chocar: esas restricciones ya son por unidad o por servicio. |

Lo que **no** está listo (detalle en §4):

1. **No existe el dueño de la plataforma.** La identidad sale de una sola fila de `personal` o de una sesión de dispositivo; no hay forma de "entrar a otra unidad".
2. **La instalación es de una sola vez para toda la base**: `app.primer_arranque` se niega si ya hay cualquier cuenta ligada.
3. **La recuperación de emergencia del jefe usa un código único de la plataforma** y busca al jefe por correo en toda la base.
4. **La zona horaria de Mérida está escrita en 112 lugares**; la columna `unidades.zona_horaria` existe pero ninguna función la lee.
5. **El aislamiento dentro de las 185 funciones `security definer` es por convención**: cada una filtra a mano por servicio. Hoy todas lo hacen bien, pero ninguna guarda lo exige; una función futura que lo olvide sería una fuga y nada la detendría.
6. Varios cabos sueltos menores: claves de idempotencia únicas en toda la base, tareas programadas que recorren todas las unidades en una sola transacción, un chat de Telegram ligado a una sola persona en toda la plataforma, una cuenta = una persona = un servicio.

**Distancia estimada:** la parte difícil y cara de un multitenant (columna de pertenencia en todas las tablas, llaves compuestas, políticas uniformes, auditoría por servicio, rutas de archivos por servicio) **ya está pagada**. Falta un bloque mediano de "plataforma" y un bloque chico de "candados automáticos".

### Límites de esta auditoría (lo que NO se comprobó)

- No se leyó `src/` ni el worker. Lo que el servidor hace con la clave de servicio se describe solo por lo que dicen las migraciones (§5.5).
- Storage real (URLs firmadas, subida) no se probó: solo las políticas, contra el sustituto local de `storage`.
- El ataque se hizo con la sesión de **jefe** de la unidad A (el papel con más alcance). No se repitió con sesiones de personal, quirófano ni computadora de piso; sus políticas usan el mismo filtro de servicio, pero no se ejecutaron.
- Cuatro funciones se detuvieron en una validación previa antes de llegar al filtro de servicio (`fn_anular_pendiente`, `fn_ingresar_paciente`, `fn_reasignar_medico_tratante`, `fn_marcar_preparacion`); en esas se leyó el código y el filtro está. `fn_marcar_impedimentos` está retirada.
- Las funciones que reciben una **fila completa** como parámetro (`puede_anular_ingreso(e estancias)`, `puede_anular_pendiente(x pendientes)`, `pendiente_anulable_hasta`, `pendiente_nuevo`) no se atacaron: calculan sobre la fila que se les pasa. Riesgo bajo, **incierto**.
- La base de prueba se borró al terminar; los guiones del ataque no quedan en el repo (está prohibido escribir pruebas en esta ronda). §7 describe cómo convertirlos en prueba permanente.

## 2. Inventario: de qué cuelga cada tabla

La frontera real del modelo es el **servicio**; la unidad (hospital) está un nivel arriba. Hoy hay una unidad con un servicio, pero las pruebas existentes ya crean dos unidades (`supabase/tests/002_acceso_rls.sql:45-53`, `013_nucleo_clinico.sql:93-99`).

### `public` (44 tablas, todas con RLS activo y forzado y al menos una política)

| Pertenencia | Tablas |
| --- | --- |
| **Raíz** | `unidades` (sin columna de pertenencia; la política compara su `id`), `servicios` (`unidad_id`). |
| **`unidad_id` + `servicio_id` directos, sin estancia** (configuración, personal, operación) | `configuracion_servicio`, `configuracion_historial`, `personal`, `sesiones_dispositivo`, `eventos_acceso`, `suplencias_jefatura`, `asignaciones_semanales`, `ausentismos`, `rol_tratante`, `camas`, `metas_tiempo`, `estancia_esperada`, `cat_procedimientos`, `cat_servicios_interconsulta`, `preferencias_apariencia`, `turnos`, `turnos_jornadas`, `entregas_guardia`, `notificaciones`, `mensajes_salientes`, `telegram_vinculos`, `telegram_entrantes`, `archivos`, `pendientes_vistos`. |
| **`unidad_id` + `servicio_id` directos y además paciente o estancia** (clínico) | `pacientes`, `estancias`, `estancia_estados`, `estancia_egresos_deshechos`, `cirugias`, `cirugia_preparacion`, `incapacidades`, `laboratorios`, `laboratorios_personalizados`, `baterias_laboratorio`, `valoraciones`, `pendientes`, `pendiente_actualizaciones`, `programar_eventos`, `cambios_de_servicio`, `salidas_operado`, `adjuntos`. |
| **Global, sin pertenencia** | `cat_diagnosticos` (CIE-10: lectura para todos, nadie lo edita desde la app; `0009_rls_catalogos.sql:18`). |

Observaciones:

- La pertenencia es **directa** en todas; la única política que deriva por joins es la de `pacientes` (el paciente es de la unidad y lo ve el servicio que lo registró o que lo tiene en una estancia o cirugía: `0013_nucleo_clinico.sql:812-820`).
- `servicio_id` y `unidad_id` son obligatorios en todas menos `telegram_entrantes` (mensajes de chats desconocidos; con `null` nadie los ve) y `auditoria.cambios` (cadena global, abajo).
- El cliente **no puede cambiar** `servicio_id` ni `unidad_id` de una fila: no tiene `update` sobre esas columnas (los `grant` son por columna). Y solo puede insertarlas en 11 tablas, donde la política exige que sean las suyas.
- Las llaves foráneas del camino de escritura directa son **compuestas con el servicio o la unidad** (93 de 224), así que una cirugía de A no puede apuntar a una estancia, un médico o un procedimiento de B aunque alguien lo intente. Quedan **unas 40 llaves simples** entre tablas de negocio (p. ej. `pendiente_actualizaciones.pendiente_id`, `salidas_operado.cirugia_id`, `laboratorios.cirugia_id`, `adjuntos.archivo_id`, `notificaciones.destinatario_id`, `sesiones_dispositivo.personal_declarado_id`): esas filas solo las escriben funciones `security definer`, que hoy validan el servicio, pero la base por sí sola no impediría el cruce.

### `privado` (12 tablas; ningún rol de la app las toca: sin `usage` del esquema, solo funciones)

`enlaces_acceso` (lleva `unidad_id`, `servicio_id`), `pines`, `pin_intentos`, `credenciales_webauthn`, `segundo_factor_sesiones`, `retos_webauthn`, `actividad_sesiones`, `tokens_recurso`, `instalaciones_cuenta`, `recuperaciones_usadas`, `codigos_vinculo_telegram`, `limites_intentos`. Cuelgan de una persona, una sesión o un usuario de Auth; la pertenencia se deriva de ahí. `limites_intentos` es global: su clave es un texto libre que arma el servidor (`0004_acceso.sql:109,125`); **incierto** si esa clave incluye la unidad (está en `src/`).

### `auditoria` (3 tablas; nadie las lee ni escribe directo, guarda 9)

`cambios` y `lecturas` llevan `unidad_id` y `servicio_id`. `cadenas` guarda la cabeza de cada cadena de hashes: **una cadena por servicio** más **una cadena global** (identificador de ceros) para lo que no tiene servicio (`0012_auditoria.sql:73,247,377`). Comprobado con dos unidades: cada servicio encadena aparte; en la global solo caen las altas de `unidades`.

### Storage

Cuatro buckets privados **compartidos por toda la plataforma** (`evidencia`, `snapshots`, `temporal`, `respaldos`; `0018_archivos_storage.sql:414-415`). La ruta empieza con el identificador del servicio (`<servicio>/<tipo>/<año>/<mes>/<id>.<ext>`; `0078_censo_ronda3_operaciones.sql:12-45`). Las dos políticas de `storage.objects` (`0018:428-433`) no confían en la ruta: exigen que exista la fila en `public.archivos` **del servicio de quien consulta** (`app.puede_leer_objeto`, `app.puede_subir_objeto`, `0018:377,390`). No hay `update` ni `delete` para nadie (guarda 15).

## 3. Políticas RLS

Patrón único, definido desde `0005_funciones_app_y_rls_base.sql:16-48`:

- `app.sesion()` → la sesión de dispositivo vigente del usuario; `app.jefe()` → la fila de `personal` ligada a la cuenta (`0082_acceso_cuenta_jefe.sql:122`).
- `app.servicio_id()` = servicio de la sesión, o si no, el del jefe. `app.unidad_id()` igual.
- Cada política: `servicio_id = (select app.servicio_id())` **y** un papel (`app.ambito()` o `app.es_jefe()`). Los `insert` exigen además `unidad_id = (select app.unidad_id())`.

**Políticas que hoy dejarían leer o escribir filas de otro hospital: ninguna.** Las únicas que no filtran por servicio o unidad:

| Política | Archivo:línea | Por qué no es fuga |
| --- | --- | --- |
| `diagnosticos_leer` en `cat_diagnosticos` | `0009_rls_catalogos.sql:18` | Catálogo CIE-10 común, sin datos de pacientes, solo lectura. |
| `sesiones_leer_propia` en `sesiones_dispositivo` | `0005_funciones_app_y_rls_base.sql:146` | Compara con el `id` de la propia sesión. |

Debilidades de fondo (no fugas de hoy):

- **Todas las políticas son permisivas.** No hay una política restrictiva "de piso" que diga "nunca fuera de tu unidad". Si mañana alguien agrega a una tabla una política mal escrita (por ejemplo copiando la del catálogo CIE-10), Postgres la suma a las demás y esa tabla queda abierta. Nada lo detectaría: las guardas 1 y 2 de `supabase/tests/999_guardas_globales.sql:6,17` solo exigen "RLS forzado" y "al menos una política", no **qué** dice la política.
- Ninguna guarda exige que una tabla nueva traiga `unidad_id`/`servicio_id`.

## 4. Funciones del esquema `app`

Conteo (sin las de disparador): 194 ejecutables por el usuario autenticado, de ellas **111 `security definer`**; 29 solo para el servidor (clave de servicio); 43 internas sin `grant`. Ninguna función `definer` la ejecuta `anon` (guardas 7 y 10); la única función que `anon` ejecuta es `app.salud()`.

Las funciones `definer` son de `postgres`, que **se salta la RLS**: dentro de ellas el aislamiento es solo lo que la función escribe.

### 4.1 ¿Reciben identificadores del cliente sin comprobar el servicio?

No se encontró ninguna. El patrón está muy repetido y es sano:

- `app.exigir_captura()` devuelve el servicio de la sesión o falla (`0013_nucleo_clinico.sql:489`).
- `app.censo_tomar_estancia(estancia)` busca la estancia **con `servicio_id = v_servicio`** y la bloquea (`0042_censo_operaciones.sql:16`); casi todas las operaciones del censo empiezan ahí.
- Los segundos identificadores se validan contra el primero (la cirugía debe ser de esa estancia; el médico, activo del mismo servicio; quien recibe la guardia, del mismo servicio).
- Ninguna función del usuario recibe "el servicio" como parámetro para escribir. Las nueve que lo reciben (`config_censo(servicio)`, `camas_libres(servicio)`, `buscar_procedimientos(servicio, …)`, etc.) son `security invoker`: corren con la RLS del que llama y para un servicio ajeno devuelven vacío o los valores de fábrica (comprobado).

Dos detalles menores:

- `app.registrar_lectura(objeto_tipo, objeto_id, accion)` anota en la bitácora **propia** cualquier `uuid` que le pasen, sin verificar que el objeto exista ni sea del servicio (`0012_auditoria.sql`, función `registrar_lectura`). No fuga nada; permite ensuciar la bitácora propia.
- **Claves de idempotencia únicas en toda la base** (8 tablas: `0013_nucleo_clinico.sql:165`, `0040_censo_tablas.sql:99,135,201`, `0077_censo_ronda3_modelo.sql:55`, `0093_entrevista3_modelo.sql:88`, `0154_baterias_laboratorio.sql:31`, y `mensajes_salientes`). Si dos unidades usaran la misma clave, la segunda recibe "Clave de idempotencia ya usada" (lo vi al sembrar la segunda unidad con las claves fijas de la semilla). Con claves aleatorias es prácticamente imposible, pero es un punto donde una unidad puede estorbar a otra y enterarse de que "esa clave existe".

### 4.2 Lo que asume "la única unidad"

| Supuesto | Evidencia | Efecto con dos unidades |
| --- | --- | --- |
| **Instalación única** | `app.hay_cuenta_ligada()` = "existe cualquier persona con cuenta" (`0091_primer_arranque.sql:32`); `app.primer_arranque` se niega si es verdadero (`0096_primer_arranque_catalogos.sql:13-45`). | No hay forma de dar de alta la segunda unidad sin tocar la base a mano. |
| **Recuperación del jefe** | Un código de la plataforma, de un solo uso; busca al jefe por correo en toda la base con `limit 1` (`0091_primer_arranque.sql:85-128`). | Quien tenga el código recupera a **cualquier** jefe titular de cualquier unidad. Debe pasar a ser una acción del dueño. |
| **Sin papel por encima del jefe** | `app.servicio_id()` solo conoce "sesión de dispositivo" o "jefe" (`0005:37`); `personal.auth_user_id` es único (`0003_personal.sql:16`). | El dueño no existe. Una cuenta solo puede ser una persona de un servicio; quien trabaje en dos unidades necesita dos cuentas. |
| **Hora de Mérida** | `app.fecha_merida()` (`0001_extensiones_y_esquemas.sql:17`) y `'America/Merida'` aparecen 112 veces; `unidades.zona_horaria` (`0002_unidades_servicios_config.sql:7`) no la lee ninguna función; el alta la fija a Mérida (`0096:40`). | Sin efecto mientras todas las unidades compartan esa hora. Una unidad en otro huso vería mal "hoy", guardias, prealtas y antigüedades. |
| **Tareas programadas globales** | `avanzar_prealtas` cada 15 min (`0017_tareas_programadas.sql:32`, función en `0016_ajustes_censo.sql:227`), `mantener_accesos` diario (`0083_acceso_avisos.sql:74`, `0080_acceso_dispositivos.sql:465`), `sincronizar_programar_todos` cada hora (`0152_programar_cirugia.sql:251,588`). | Funcionan (recorren todas las unidades), pero en **una sola transacción**: un error con un paciente de una unidad detiene la tarea para todas. |
| **Valores de fábrica y plantillas** | `app.censo_valores_de_fabrica()` (`0142_pendientes_antiguos_lectura.sql:19`), `app.plantillas_mensaje()` (`0010_mensajeria.sql:17`). | Correcto como valores de fábrica: cada servicio los sobrescribe en `configuracion_servicio`. Las plantillas de mensajes no se pueden personalizar por unidad. |
| **Telegram** | `telegram_vinculos.chat_id` es llave primaria global (`0010_mensajeria.sql:199`). | Un chat = una persona en toda la plataforma (quien esté en dos unidades no puede usar el mismo Telegram en ambas). Un solo bot para todos (**incierto**: las credenciales viven fuera de la base). |
| **Semilla** | Identificadores fijos de una sola unidad (`supabase/seed/semilla.sql:51-58`). | Las pruebas de extremo a extremo nunca corren con "un vecino" en la misma base. |

Lo que **ya** es por unidad o por servicio y no hay que tocar: cama (`camas_identificador`, por servicio), NSS + agregado (`pacientes_afiliacion_unica`, por unidad), matrícula (`personal_matricula_unica`, por unidad), clave del servicio (por unidad), nombres de catálogos propios, metas, folio de turnos (por jornada del servicio), orden del rol. `unidades.clues` es único global, que es lo correcto (la CLUES es nacional). Las secuencias (`*_secuencia_seq`) son globales pero solo sirven para ordenar, no se muestran como folio (**incierto** si alguna pantalla las enseña).

## 5. Privilegios

1. **`anon`**: nada en `public`, `privado` ni `auditoria`; solo `app.salud()`.
2. **`authenticated`**: `select` en las tablas de `public` (la RLS decide las filas); `insert`/`update` **por columnas** en 11 y 18 tablas; `delete` en ninguna. Sin acceso a `privado` ni a `auditoria`.
3. **`service_role`** (la clave del servidor, se salta la RLS): desde `0102_privilegios_explicitos_servidor.sql:30-35` solo puede leer `archivos (id, bucket, ruta)`; no borra (guarda 11); todo lo demás lo hace con 29 funciones de lista blanca (guardas 12 y 16).
4. **`trabajador_mensajes`** (worker): solo sus funciones de la cola (`0010_mensajeria.sql:557-567`).
5. **Lo que el servidor hace saltándose la RLS** (según las migraciones): canjear enlaces y crear sesiones (`canjear_enlace`, `crear_enlace*`), límites de intentos, passkeys y retos, instalar y ligar cuentas (`crear_instalacion_cuenta`, `ligar_cuenta`), primer arranque y recuperación, reservar y confirmar archivos (`fn_reservar_archivo_servidor(p_servicio, …)`, `fn_confirmar_archivo`), encolar mensajes y notificar (`fn_encolar_mensaje(p_servicio_id, …)`, `fn_notificar`). **Estas funciones confían en los identificadores que les pasa el servidor**: con varias unidades, el código de `src/lib/servidor/privilegiado/` pasa a ser parte del blindaje y debe auditarse con el mismo rigor (fuera de mi alcance).

## 6. Tres arquitecturas comparadas

| | **A. Lo que ya hay, endurecido** (recomendada) | **B. Pertenencia derivada por joins** | **C. Un esquema (o un proyecto) por unidad** |
| --- | --- | --- | --- |
| Idea | Una base, columnas `unidad_id` + `servicio_id` en toda tabla (ya están), más un **piso restrictivo uniforme** y **guardas automáticas**. | Quitar las columnas repetidas y deducir la unidad desde la estancia o el paciente. | Cada unidad con sus propias tablas. |
| Costo | Chico–mediano: no hay que migrar datos ni reescribir funciones. | Alto: reescribir 79 políticas y buena parte de las funciones, para quedar peor. | Muy alto: las 185 funciones `definer` llevan `search_path = …, public` fijo; habría que multiplicar o reescribir todo, exponer cada esquema en la API, repetir tareas programadas y migraciones por unidad. Por proyecto: lo que Ángel ya descartó por costo. |
| Riesgo de fuga | Bajo. El riesgo residual son las funciones `definer` (por convención); se cierra con la batería adversaria automática (§7). | Medio–alto: cada política depende de un join; un join mal hecho fuga y es más difícil de revisar. | El más bajo en datos (no hay filas mezcladas), pero aparece riesgo operativo: unidades con versiones distintas, migraciones a medias. |
| Rendimiento | Igual que hoy. La comparación de servicio se evalúa una vez por consulta (`(select app.servicio_id())`). Con 10 unidades de un piso cada una el volumen es mínimo. 16 tablas hijas no tienen índice que empiece por servicio (se consultan por estancia); irrelevante a este tamaño. | Peor: subconsultas por fila. | Igual o mejor por unidad; peor para la consola del dueño (consultar N esquemas). |
| Dueño de plataforma | Natural: "entra" a una unidad a la vez por el mismo camino que todos. | Igual que A. | Engorroso: una identidad por esquema. |

**Recomendación: A.** El repositorio ya eligió este camino y lo ejecutó con cuidado; cambiarlo sería tirar trabajo bueno. Lo que A añade:

1. **Piso restrictivo uniforme.** En cada tabla de `public` con pertenencia, una política **restrictiva** idéntica: `unidad_id = (select app.unidad_id())`. Las restrictivas se multiplican (Y lógico) con las permisivas: aunque una política futura salga mal, nadie cruza de unidad.
2. **Guardas nuevas en `999_guardas_globales.sql`** (lista en §7).
3. **El dueño NO es una excepción a la RLS.** Nada de "o es dueño" en las políticas (eso sería una llave maestra que abre todas las unidades a la vez, justo el tipo de fuga que se quiere evitar). El dueño tiene identidad propia fuera de `personal` y, para entrar a una unidad, el servidor le abre un **acceso temporal a UNA unidad** (con motivo y vencimiento) que `app.servicio_id()` reconoce como tercera fuente. Mientras está dentro ve exactamente lo que vería el jefe de esa unidad, por las mismas políticas, y cada entrada queda en la bitácora de esa unidad. La consola (lista de unidades, uso, estado) se sirve con funciones propias que devuelven **solo conteos**, nunca pacientes.
4. **Doble candado opcional:** grabar la unidad también en el token de la sesión (lo pone el servidor al canjear el enlace) y que el piso restrictivo exija que token y sesión coincidan. Así un error en una sola pieza no basta para cruzar. **Incierto** el detalle con Supabase Auth; evaluarlo al construir.

## 7. Cómo se probaría el blindaje

**a) Batería adversaria generada del catálogo** (lo que hice a mano en esta auditoría, vuelto permanente):

- Base con dos unidades sembradas, con pacientes de nombres inconfundibles en cada una.
- Para **cada tabla y vista** de `public` y **cada tipo de sesión** (jefe, personal, quirófano, computadora de piso, dueño sin acceso abierto, dueño con acceso a A): cero filas de B; cero filas afectadas al intentar `insert`/`update` sobre B.
- Para **cada función** que el usuario pueda ejecutar y reciba un `uuid`: llamarla con identificadores de B. Debe fallar o devolver vacío, y **no** debe aparecer ninguna fila nueva en `auditoria.cambios` ni `auditoria.lecturas` de B. La lista de funciones sale de `pg_proc`, no de una lista escrita: una función nueva queda cubierta sola, y si la batería no sabe qué identificador pasarle, falla y obliga a declararlo.
- Casos mezclados: estancia propia + cirugía, pendiente, médico o archivo ajenos.
- Storage: objeto de B no se lee ni se sube desde A.
- Tareas programadas con dos unidades: un dato roto en A no impide que B avance.
- Concurrencia: el mismo NSS y la misma cama ingresados a la vez en A y B.

**b) Guardas que impidan crear algo sin aislamiento** (fallan en CI nombrando al culpable, como las 16 actuales):

1. Toda tabla de `public` tiene `unidad_id` y `servicio_id` obligatorios y la llave compuesta a `servicios (id, unidad_id)`, o está en una lista de exentas con motivo (hoy: `unidades`, `servicios`, `cat_diagnosticos`, `telegram_entrantes`).
2. Toda tabla con pertenencia tiene el piso restrictivo, con el texto exacto esperado.
3. Toda política permisiva menciona `app.servicio_id()` o `app.unidad_id()`, o está exenta con motivo.
4. Toda restricción `unique` incluye `servicio_id` o `unidad_id`, o está exenta con motivo (tokens, llaves técnicas "id + padre").
5. Toda llave foránea entre dos tablas con pertenencia incluye el servicio o la unidad, o está exenta con motivo.
6. Ninguna función ejecutable por el usuario tiene un parámetro llamado servicio o unidad si es `security definer`.
7. La guarda 14 (cadenas íntegras) ya cubre todas las cadenas; mantenerla.

**c) Extremo a extremo:** la semilla local siembra siempre dos unidades; las pruebas de pantalla entran a A y verifican que en ninguna respuesta aparezca el texto marcador de B.

**d) Antes de admitir al segundo hospital real:** una ronda adversaria independiente (otro revisor, sin ver esta auditoría) sobre base, servidor y archivos.

## 8. Reglas baratas desde hoy (para Quirófano, Administrativo, Indicadores y Telegram)

Cumplirlas ahora cuesta casi nada; no cumplirlas es lo único que encarecería la conversión.

1. **Toda tabla nueva** lleva `unidad_id` y `servicio_id` obligatorios, con llave compuesta `(servicio_id, unidad_id) → servicios (id, unidad_id)`. Si es hija de otra, la llave al padre incluye `servicio_id` (el padre expone `unique (id, servicio_id)`, como ya hacen `estancias`, `personal`, `cat_procedimientos`).
2. **Toda política** filtra `servicio_id = (select app.servicio_id())`; los `insert` además `unidad_id = (select app.unidad_id())`. Nunca `using (true)`. Un catálogo global nuevo se justifica por escrito.
3. **Todo `unique` sobre cosas del mundo real** (sala de quirófano, número de programación, folio, consecutivo, contrato, clave de indicador) incluye `servicio_id` o `unidad_id`. Las claves de idempotencia de tablas nuevas: `unique (servicio_id, clave_idempotencia)`.
4. **Toda función `security definer`**: su primera línea obtiene el servicio con `app.exigir_captura()` o `app.servicio_id()`; **toda** búsqueda por identificador lleva `and servicio_id = v_servicio`; los identificadores secundarios se validan contra el principal. Nunca recibe el servicio ni la unidad como parámetro del cliente. Reutilizar los "tomar" existentes (`censo_tomar_estancia`, `programar_tomar`) y crear el equivalente para la cirugía en Quirófano.
5. **Nada de "el único"**: ningún `limit 1` sobre `servicios`, `unidades`, `personal` o `configuracion_servicio` sin filtrar por servicio; ninguna tabla de configuración de una sola fila; "el jefe" siempre es "el jefe de este servicio".
6. **La hora local se pide a una sola función que reciba el servicio** (por ejemplo "hoy del servicio"), aunque por ahora devuelva la de Mérida. El código nuevo no escribe `'America/Merida'` ni llama a `app.fecha_merida` directo. Así los 112 usos actuales no siguen creciendo.
7. **Tareas programadas nuevas**: recorren servicio por servicio y atrapan el error de cada uno, para que una unidad no detenga a las demás.
8. **Indicadores**: todo agregado, instantánea o reporte se calcula y se guarda **por servicio**; ninguna suma entre servicios. Vistas siempre con `security_invoker` (guarda 3). **No usar vistas materializadas** para datos con pertenencia (no admiten RLS); si hace falta guardar un cálculo, es una tabla normal con sus dos columnas. Los comparativos entre unidades, si algún día se quieren, serán una función aparte solo para el dueño y solo con conteos.
9. **Archivos**: todo pasa por `public.archivos` y `app.insertar_archivo` (la ruta la arma la base con el servicio). Ningún bucket nuevo público; ninguna ruta armada en el cliente.
10. **Telegram**: el servicio de un mensaje entrante se deduce del vínculo del chat, nunca del texto ni de un parámetro; todo mensaje saliente lleva `servicio_id` (ya es así); ningún grupo compartido entre unidades. Al diseñarlo, no dar por hecho "un chat = una persona en toda la plataforma".
11. **Cada archivo de pruebas SQL nuevo** crea dos unidades (el patrón ya existe en `002` y `013`) e incluye, por cada función nueva, el caso "desde la otra unidad no se ve ni se toca".
12. **Funciones para el servidor (clave de servicio)**: cuando sea posible, que deduzcan el servicio de la persona o sesión que reciben, en vez de recibirlo como parámetro.
13. **Nada colgado de la cuenta de Auth**: preferencias y datos personales cuelgan de `personal_id` (como `preferencias_apariencia`), no del usuario de Auth, porque una cuenta podría llegar a tener presencia en más de una unidad.
14. **Quirófano**: las salas son del hospital y pueden compartirse entre servicios; su tabla lleva las dos columnas y su unicidad es por unidad. Decidirlo en la entrevista del bloque.

De las guardas de §7b, las números 1, 3 y 4 se pueden agregar **ya** (son pruebas, no cambian la base) y harían cumplir las reglas 1–3 sin depender de la memoria de nadie. Queda como recomendación: en esta ronda no se podían escribir.

## 9. Orden sugerido y tamaño del trabajo futuro

Tamaños relativos al ritmo que ha llevado la obra (chico ≈ una entrega de un escritor; mediano ≈ un bloque de varias entregas con su ciclo de auditoría).

| # | Paso | Tamaño | Nota |
| --- | --- | --- | --- |
| 0 | Adoptar las reglas de §8 en los bloques que faltan; agregar las guardas 1, 3 y 4; semilla con dos unidades. | Chico | **Ahora.** No cambia nada para el usuario. |
| 1 | Decisiones del dueño (§10). | — | Antes del paso 3. |
| 2 | Piso restrictivo en todas las tablas + resto de guardas + batería adversaria generada. | Chico–mediano | Mecánico; se puede hacer aunque siga habiendo una sola unidad. |
| 3 | Plataforma: identidad del dueño, alta de unidad (sustituye a la instalación única), invitación del jefe de cada unidad (ya existe `crear_instalacion_cuenta` por persona), recuperación de cuentas desde la consola (retirar el código único). | Mediano | Toca acceso: es la parte más delicada. |
| 4 | Entrada del dueño a una unidad (acceso temporal, con rastro) y consola con conteos. | Mediano | Depende de las decisiones 2 y 10. |
| 5 | Cabos sueltos: claves de idempotencia por servicio, tareas programadas por servicio, unicidad de Telegram, límites de intentos por unidad, actor "dueño" en la bitácora. | Chico | |
| 6 | Zona horaria por unidad. | Mediano (mecánico, 112 lugares) | **Solo si** habrá unidades fuera del huso de Mérida. |
| 7 | Auditoría equivalente de `src/` (clave de servicio), Storage real y worker; ronda adversaria independiente. | Mediano | Requisito para admitir al segundo hospital. |

No hace falta migrar datos: la unidad actual ya tiene sus columnas llenas. La conversión no obliga a detener el uso.

## 10. Preguntas para el dueño (en llano)

1. **¿Qué es "una unidad" para ti: un hospital entero o un servicio de un hospital?** Hoy el sistema distingue hospital y servicio: el paciente (su NSS) es del hospital; camas, censo y personal son del servicio. ¿Habrá hospitales con más de un servicio dentro de la plataforma?
2. **Cuando entras a una unidad ajena, ¿qué puedes hacer?** ¿Ver pacientes con nombre o solo configuración y números de uso? ¿Solo mirar, o también corregir? ¿Entras cuando quieras o el jefe de esa unidad debe autorizarlo cada vez (como un soporte remoto)?
3. **¿El jefe de cada unidad debe ver en su bitácora cada vez que entraste y qué tocaste?** (Recomendado: sí, siempre.)
4. **¿Una misma persona puede trabajar en dos unidades** (un médico en dos hospitales, residentes que rotan)? ¿Con una sola cuenta que elige a cuál entra, o con una cuenta por unidad? (Lo segundo es más simple y más seguro.)
5. **¿Todas las unidades previstas están en el mismo huso horario que Mérida?**
6. **El catálogo de diagnósticos CIE-10 es uno solo para todos.** ¿Está bien, o cada unidad querrá sus propios sinónimos o favoritos?
7. **Telegram: ¿un solo bot para toda la plataforma o uno por unidad?** ¿Las plantillas de mensajes son iguales para todos?
8. **Si un jefe pierde todo su acceso, ¿lo recuperas tú desde tu consola?** (Sustituiría al código único de emergencia de hoy.)
9. **¿Qué pasa cuando una unidad se da de baja?** ¿Se congela, se le entrega una copia, se elimina? (Hoy la app no borra nada.)
10. **¿Serás el único dueño, o habrá ayudantes de soporte** con permisos menores (por ejemplo, ver configuración pero no pacientes)?
11. **¿Las unidades deben saber algo unas de otras?** (Traslados, envíos a tercer nivel.) Hoy los destinos son texto libre y así no hay ningún puente entre unidades; recomendamos mantenerlo.
