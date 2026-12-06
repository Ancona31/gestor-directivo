# Varias unidades: auditoría de la capa de aplicación y diseño del superadministrador

30-nov-2026 · Ronda de investigación, nada construido. Base revisada: rama `foundation` en `c419b71`.
Alcance: `src/`, `worker/`, `e2e/`, `scripts/`. La base de datos (migraciones, RLS, funciones) la audita otro agente; aquí solo se cita SQL cuando hace falta para entender qué hace la app.

Todo lo afirmado se comprobó leyendo el código. Lo que no se pudo comprobar está marcado como **incierto**.

---

## 1. Veredicto

**La app está mejor preparada de lo esperado.** Casi todo corre con la sesión de quien usa la app, y la unidad sale de esa sesión, no de lo que manda el navegador. No encontré ninguna acción, ruta ni pantalla que reciba del cliente "a qué servicio pertenezco".

**Lo que hoy impide varias unidades son cuatro cosas concretas**, no un rediseño:

1. `/instalar` y `/recuperar-jefe` son de una sola unidad por despliegue.
2. La zona horaria de Mérida está escrita a mano en muchos lugares.
3. Varias pantallas confían en que "lo que la base me deja ver" es un solo servicio. Hoy es cierto. Dejaría de serlo en el momento en que alguien (el superadmin) pudiera ver dos unidades a la vez.
4. No existe el papel de dueño ni un entorno estable.

**Lo que fugaría si se hace mal** (no fuga hoy):

- Darle al superadmin permiso de "ver todo" en la base: las pantallas del punto 3 mezclarían unidades al instante.
- Usar la caché de Next (`"use cache"`) en datos: con `cacheComponents` encendido, una función cacheada cuya llave no lleve la unidad se comparte entre todas.
- Las dos funciones con clave de servicio que aceptan un `servicioId` libre y que aún nadie llama (§3).
- `/recuperar-jefe` tal como está: con varias unidades, un solo código abre la cuenta de cualquier jefe titular.

### 1.1 Ya listo para varias unidades

| Qué | Evidencia |
|---|---|
| La unidad y el servicio salen de la sesión | `jefeVigente` devuelve `servicioId` y `unidadId` desde `app.jefe()` (`src/lib/datos/sesion.ts:31-43`); el dispositivo, desde `app.sesion()` (`sesion.ts:10-17`); `sesionDeCaptura` los junta (`src/lib/datos/censo/sesion.ts:26-40`) |
| Las altas usan la unidad de la sesión, no la del formulario | `src/app/(personal)/jefatura/acciones.ts:105-106`, `316-317`, `345-346`, `559-560` |
| Los datos se leen con el cliente de la sesión (RLS aplica) | `clienteServidor()` en `src/lib/datos/servidor.ts:10-25`; las acciones del piso pasan por `capturaVigente()` (`src/app/(personal)/_piso/acciones.ts:42-60`) |
| Sin caché de datos entre peticiones | Cero usos de `"use cache"`, `cacheTag`, `revalidateTag` o `unstable_cache` en `src/`. Solo `refresh()`, `revalidatePath("/censo")` y `revalidatePath("/hoy")` (`censo/[estancia]/acciones-salidas.ts:60-61`) y `cache()` de React, que dura una petición (`_piso/datos.ts:10`) |
| Las páginas con sesión nunca se prerenderizan | `await connection()` en `exigirSesion`, `exigirJefe`, `exigirCaptura` (`src/lib/datos/exigir-sesion.ts:35,53`; `censo/exigir-captura.ts:23`) |
| Archivos separados por servicio | La ruta empieza con el id del servicio y la fija la base (`supabase/migrations/0018_archivos_storage.sql:145-148`); lectura solo por URL firmada de 60 s tras `fn_abrir_archivo`, con la sesión (`src/lib/servidor/archivos.ts:90-118`) |
| Ya hay pruebas de "el vecino no entra" | `e2e/archivos.spec.ts:76-88` y `e2e/censo-adjuntos.spec.ts:394-412`; el apoyo `sembrarJefatura()` crea otro servicio (`e2e/apoyo/supabase.ts:139`) |
| El service worker no guarda datos | `public/sw.js:1-14, 62-66` |
| Los borradores del navegador van por persona | `src/componentes/ui/borradores.ts:8-9` |
| PDF sin caché; membrete por servicio | `src/lib/pdf/respuesta.ts:7`; membrete de fábrica neutro (`src/lib/pdf/membrete-censo.ts:85-96`). Las rutas de PDF que existen son solo de demostración con datos ficticios (`src/app/api/pdf/demo/*`) |
| Nombre de la app neutro | `rpName: "Gestor Directivo"` (`webauthn-config.ts:30`), manifiesto (`src/app/manifest.ts`) |
| El worker no usa la clave de servicio | Rol propio que solo ejecuta cinco funciones (`worker/src/almacen-pg.ts:5-8`, `worker/README.md` § Despliegue) |

### 1.2 Asume una sola unidad

| Qué | Evidencia | Qué pasaría con varias |
|---|---|---|
| `/instalar` | Disponible solo mientras no exista **ninguna** cuenta ligada en toda la base (`primer-arranque-disponible.ts:11-14`; `0091:32-35`) | Tras la primera unidad no hay forma de crear la segunda sin tocar la base a mano |
| Zona horaria al instalar | `'America/Merida'` fija (`0091:64`) | Toda unidad nace en hora de Mérida |
| `/recuperar-jefe` | Un código en una variable de Vercel; busca **cualquier** jefe titular por correo (`0091:104-108`); disponible si hay algún titular (`0091:85-90`) | Llave maestra sobre los jefes de todas las unidades |
| Zona horaria en la app | Literal `"America/Merida"` en 12 archivos de `src/`; `fechas.ts:2-3` fija UTC−6 a mano | Una unidad en otra zona (Cancún, Tijuana, Sonora) tendría mal el día de bitácora, "hoy", turnos y antigüedades |
| Zona horaria en la base | 112 apariciones de `fecha_merida` o `America/Merida` en migraciones; tarea diaria a las 06:05 UTC "00:05 de Mérida" (`0083:12`) | Igual; es del otro agente |
| Consultas que confían en que la RLS devuelve un solo servicio | Lista en §1.3 | Correctas mientras cada sesión vea una sola unidad |
| Freno de intentos solo por IP | `claveDeIntento(operacion, ip)` (`privilegiado/acceso.ts:20-25`); entrada del jefe 8 cada 15 min (`canje.ts:70`); canje 10 cada 15 min (`canje.ts:17`) | Varios hospitales detrás de una misma salida a internet se bloquearían entre sí. No es fuga, es disponibilidad. **Incierto** si las unidades candidatas comparten IP |
| Correo único en toda la plataforma | Supabase Auth no admite dos cuentas con el mismo correo; `instalarCuenta` crea la cuenta con `auth.admin.createUser` (`privilegiado/credenciales.ts:156-160`) | Una persona no puede ser jefe en dos unidades con el mismo correo. El mensaje "quizá ya está en uso" (`jefatura.ts:119`) revela que un correo existe en otra unidad |
| `app.jefe()` espera una ficha por cuenta | `where p.auth_user_id = auth.uid()` (`0082:122-135`) | Una cuenta ligada a fichas de dos unidades daría un resultado indefinido |
| Un bot de Telegram y un remitente de correo | `TELEGRAM_BOT_TOKEN`, `CORREO_REMITENTE` (`worker/src/config.ts:43-47`) | Todas las unidades comparten bot y remitente. Aceptable; decidirlo |
| Lector con modelo externo | Una sola `GEMINI_API_KEY` (apagado por omisión, `api/cartilla/leer/route.ts:13-17`) | Cuota y costo compartidos |
| Entornos | `origin/main` está en `be343b6` (solo documentos); el único flujo de migraciones es `migraciones-staging.yml` | No existe producción |

### 1.3 Consultas sin filtro de servicio (hoy correctas por RLS)

Estas leen o escriben "todo lo que la base me deja ver". Con una sesión que vea dos unidades, mezclarían:

- `jefatura/datos.ts:66-95` — plantilla, días, ausencias, dispositivos, suplencias.
- `jefatura/datos.ts:257-264` y `:419`, `jefatura/datos-tablero.ts:28-32` — dispositivos, nombres, entregas de guardia.
- `jefatura/acciones.ts:96-100` — calcula el siguiente lugar del rol con **todos** los `orden_rol` visibles.
- `jefatura/acciones.ts:227-232` — cierra dispositivos por persona.
- `lib/datos/censo/camas.ts:32-38` — todas las camas.
- `lib/datos/censo/lectura.ts:256-267` — estancias invalidadas y nombres de pacientes.
- `api/actividad/route.ts:19-25`, `inicio/page.tsx:31`, `elige-nombre/page.tsx:32`, `hoy/entrega/page.tsx:35` — avisos y lista de personal.

En cambio sí filtran por el servicio de la sesión: `jefatura/datos.ts:189, 218, 299, 326, 336` y `jefatura/acciones.ts:413, 472`.

**Consecuencia de diseño:** nadie, tampoco el dueño, debe tener nunca una sesión que vea dos unidades a la vez. Si se respeta, estas consultas no necesitan cambio.

---

## 2. Identidad y sesión hoy

| Quién | Cómo entra | Cómo se sabe su unidad |
|---|---|---|
| Jefe titular o suplente | Correo y contraseña (`entrarComoJefe`, `src/lib/servidor/jefatura.ts:40-78`) más passkey obligatoria, válida 12 h (`passkeys.ts:182-290`; `0082:131-134`) | `app.jefe()` busca su ficha por `auth.uid()` |
| Personal (teléfono) | Enlace `/e/<token>` → sesión anónima de Supabase ligada a una sesión de dispositivo (`src/app/(publico)/e/[token]/route.ts:28-114`); luego huella, cara o PIN | El token pertenece a un servicio; la sesión de dispositivo guarda `servicio_id` |
| Computadora del piso | Enlace de `fn_crear_enlace_piso` (`jefatura/acciones.ts:592-598`); entra bloqueada, nombre + PIN (`acceso-personal.ts:59-65`) | Igual que el personal |

El proxy (`src/proxy.ts:42-171`) refresca la sesión y manda a cada quien a su pantalla. Es una comprobación de cortesía: las páginas vuelven a validar y la base es la barrera.

Ninguno de los tres caminos lee la unidad de la URL, del host, de una cookie propia ni de un campo del formulario.

---

## 3. Uso de la clave de servicio (se salta la RLS)

La clave vive solo en `src/lib/servidor/privilegiado/cliente.ts:9-20` y una regla de ESLint impide importarla desde fuera de `src/lib/servidor/`, `src/app/api/` y el canje (`eslint.config.mjs:16-25`). Fuera de la app la usan `scripts/instalar-cuenta.mjs` (operador) y `e2e/apoyo/supabase.ts` (pruebas locales).

Inventario completo (22 funciones):

| Función | Qué hace | De dónde viene lo que recibe | Riesgo con varias unidades |
|---|---|---|---|
| `claveDeIntento`, `registrarIntento` (`acceso.ts:20-38`) | Cuenta intentos | IP de la petición u id de la sesión | Ninguno de fuga |
| `crearEnlace(servicioId, ambito)` (`acceso.ts:40-46`) | Crea enlace de un ámbito | **`servicioId` libre** | **Sin llamadores hoy.** Quien la use primero debe tomar el servicio de la sesión, o conviene borrarla |
| `canjearEnlace` (`acceso.ts:54-74`) | Canjea token por sesión | Token secreto; usuario recién creado en el servidor | Bajo: el token decide el servicio |
| `revocarSesion(sesionId)` (`acceso.ts:77-82`) | Revoca una sesión | Dos llamadores, ambos con el id de la sesión propia del navegador (`e/[token]/route.ts:106`, `jefatura.ts:71`) | Bajo. La función no comprueba servicio: no pasarle nunca un id que venga del cliente |
| `descartarUsuarioAnonimo` (`acceso.ts:88-95`) | Borra usuario anónimo sin sesión | Usuario recién creado en el servidor; se niega si no es anónimo | Bajo |
| `confirmarArchivoSubido(archivoId)` (`archivos.ts:18-42`) | Lee `bucket, ruta` **sin RLS**, descarga, calcula hash | `archivoId` del cliente, pero antes se comprueba con la sesión que lo ve (`servidor/archivos.ts:74-83`) | Bajo mientras el único llamador siga siendo `confirmarSubida` |
| `subirArchivoDelServidor({servicioId…})` (`archivos.ts:48-84`) | Sube PDF o respaldo a la carpeta de un servicio | **`servicioId` libre** | **Sin llamadores hoy.** La usarán Indicadores, snapshots o respaldos: ahí está el riesgo |
| `guardarReto`, `consumirReto`, `registrarPasskey`, `passkeysDe`, `passkeyUsadaEnDispositivo`, `passkeyUsadaEnCuenta`, `marcarSegundoFactor` (`credenciales.ts:26-111`) | Passkeys y segundo factor | Siempre el `sub` y `session_id` del JWT de quien llama (`passkeys.ts:43-54`) | Bajo: no hay id elegible por el cliente |
| `estadoPinCuenta`, `lecturaPinCuenta` (0603, 6-dic), `verificarPinCuenta`, `definirPinCuenta`, `quitarPinCuenta`, `desbloquearPinCuenta`, `marcarIntentosVistos`, `intentosPinCuenta` (`pin-cuenta.ts`, 0597, añadido el 5-dic) | PIN de la cuenta del jefe | Ninguna recibe ids: cada una lee primero el JWT de quien llama (no anónimo, `amr` con contraseña, `session_id`) y pasa ese `sub` y esa sesión; el equipo es el SHA-256 de su cookie httpOnly. La base vuelve a exigir cuenta ligada y, para cambiar, verificación con passkey | Bajo: el servicio sale de la fila de personal de esa cuenta |
| `crearInstalacionCuenta(persona)` (`credenciales.ts:114-120`) | Enlace para crear o restablecer una cuenta | `personaId` del cliente, tras comprobar con la sesión `fn_puede_instalar_suplente` (`jefatura.ts:137-150`) | Bajo. Es el patrón correcto: primero pregunta la sesión, luego actúa la clave |
| `instalacionVigente`, `instalarCuenta` (`credenciales.ts:122-169`) | Consume el enlace y crea la cuenta | Token secreto de 43 caracteres | Bajo |
| `hayCuentaLigada`, `crearPrimerArranque` (`primer-arranque.ts:10-50`) | Primera instalación | Código de la variable de entorno | Global por diseño (§1.2) |
| `recuperacionDisponible`, `recuperarJefe` (`recuperacion-jefe.ts:10-37`) | Recuperación de emergencia | Código de la variable de entorno y un correo | **Alto con varias unidades:** un código abre a cualquier titular |

**Conclusión:** hoy ninguna función privilegiada acota por un valor que el cliente pueda elegir sin una comprobación previa con su sesión. Los tres puntos a vigilar son `crearEnlace`, `subirArchivoDelServidor` y `recuperarJefe`.

---

## 4. Otros puntos revisados

**Storage y adjuntos.** Subida directa a Storage con URL firmada pedida con la sesión (`archivos.ts:35-68`, `adjuntos.ts:58-114`); lectura con URL firmada de 60 s y registro de la apertura. Cuatro buckets privados compartidos por todas las unidades, separados por carpeta de servicio y por políticas que preguntan a la base (`0018:428-433`). No hace falta un bucket por unidad. **Incierto:** no comprobé el comportamiento en la nube, solo el código y las pruebas locales.

**Caché.** Sin riesgo hoy (§1.1). `cacheComponents: true` y `partialPrefetching: true` están encendidos (`next.config.ts:5-6`): la app está a una línea de `"use cache"` de tener caché compartida. Es el punto que más conviene blindar con una regla.

**Freno de intentos.** Por IP, sin unidad (§1.2). El lector frena por sesión (`cartilla.ts:117`), que es el patrón a copiar.

**WebAuthn.** Un `rpID` y una lista de orígenes por despliegue (`webauthn-config.ts:14-31`). Ver §6.

**Worker.** Toma mensajes de todos los servicios en un lote (`almacen-pg.ts:27-32`); el texto lo arma la base con plantillas cerradas. Un bot para todos. El vínculo es código → persona → servicio. No vi parámetros de unidad ni forma de que un chat reciba mensajes de otra unidad desde el worker; la garantía real está en las funciones de la base (otro agente).

**Tareas programadas.** `avanzar_prealtas` cada 15 min (`0017:32`), `mantener_accesos` diaria (`0083:74`), `sincronizar_programar_todos` cada hora (`0152:588`). Son globales y recorren todos los servicios; la diaria asume medianoche de Mérida.

**Rutas `/muestra/*` y `/api/pdf/demo/*`.** Públicas y con datos ficticios. No vi que se apaguen en producción (**incierto**; no hay `notFound()` ni condición de entorno en esas carpetas). Conviene ocultarlas antes de dar la dirección a probadores.

---

## 5. Diseño del superadministrador

### 5.1 Opciones

| | A. Rol de dueño dentro de la app, con selector de unidad | B. Consola aparte + entrada temporal a una unidad | C. Una cuenta de jefe del dueño en cada unidad |
|---|---|---|---|
| Qué es | La cuenta del dueño "ve todo"; elige unidad en un menú | Ruta propia (`/plataforma`) que solo muestra unidades, jefes, estado y conteos. Para ver una unidad por dentro, el dueño abre un acceso temporal a **una** | El dueño es un jefe o suplente más, con cuenta distinta por unidad |
| Código nuevo | Mucho: cada política y pantalla debe distinguir "dueño" | Medio: consola, 5 o 6 funciones y el acceso temporal | Casi nada |
| Riesgo de fuga | **Alto.** Si la base le deja ver dos unidades, las consultas de §1.3 las mezclan. Cada pantalla nueva puede olvidarlo | **Bajo.** Su sesión resuelve a un solo servicio, igual que la de cualquiera | **Muy bajo.** No cambia nada del aislamiento |
| Crear unidades | Sí | Sí | No: no hay "por encima" |
| Solo mirar | Hay que construirlo | Sí, por omisión | No: un jefe puede escribir |
| Rastro | Hay que construirlo | Propio, con motivo y aviso al jefe | El de cualquier jefe; no se distingue al dueño |
| Comodidad | Alta | Media: un toque y su huella por unidad | Baja: un correo distinto por unidad (el correo es único en la plataforma) y aparece en la plantilla |

### 5.2 Recomendación: B

**Regla central: el dueño nunca ve dos unidades a la vez, y sin acceso abierto no ve ningún dato clínico.**

**Cómo se autentica**

- Cuenta propia de Supabase Auth, con contraseña y passkey obligatoria, igual que el jefe. Se reutiliza todo `passkeys.ts`.
- No es una ficha de `personal` de ninguna unidad. Vive en una lista aparte, fuera de `public`.
- Se crea una sola vez por despliegue. **`/instalar` ya tiene esa forma** (código largo, un solo uso, 404 después): pasa de "crear el primer hospital" a "crear la cuenta del dueño".
- `/recuperar-jefe` pasa a recuperar solo al dueño. A un jefe lo restablece el dueño desde la consola, con el enlace de restablecimiento que ya existe (`crear_instalacion_cuenta`).

**Qué hace la consola sin entrar a ninguna unidad**

Lista de unidades y servicios, estado (activa o suspendida), jefe titular y si ya instaló su cuenta, último uso, conteos (camas, personal, dispositivos, espacio en archivos). Nunca nombres de pacientes ni diagnósticos. Cada dato sale de una función angosta que comprueba "soy el dueño con huella verificada" y devuelve solo eso.

**Entrar a una unidad**

1. El dueño toca "Entrar a la unidad X", escribe el motivo y confirma con su huella.
2. Se abre un acceso de 60 minutos, de **solo lectura**, a esa unidad.
3. Mientras dura, su sesión se comporta como la de un observador de esa unidad. Las pantallas existentes sirven sin cambios, porque su sesión sigue viendo un solo servicio.
4. Para ver otra unidad, cierra este acceso y abre otro.
5. Una franja fija en pantalla dice "Estás viendo la unidad X como dueño · quedan N min · Salir".

**Cómo se evita que sea la puerta de fuga**

- Sin acceso permanente: sin acceso abierto, las políticas no le devuelven nada.
- Una unidad a la vez, impuesto en la base y no en la pantalla.
- Solo lectura al inicio. Si después hace falta corregir, que sea un modo aparte, con otro motivo y otra confirmación (pregunta 3 de §9).
- La consola no usa la clave de servicio para leer datos. La clave solo para lo que hoy ya la usa: crear cuentas de Auth.
- Ninguna función de la consola acepta una unidad sin que la base compruebe la sesión del dueño, como hoy `crearInstalacionSuplente` (`jefatura.ts:137-150`).
- Pruebas adversarias propias: dueño sin acceso abierto no lee nada; con acceso a A no lee B; acceso vencido no lee nada; solo lectura no escribe; un jefe no puede llamar funciones de la consola.

**Qué queda en bitácora**

- Bitácora de plataforma, que solo crece: alta de unidad, enlaces de jefe creados o restablecidos, suspensión, y cada entrada (quién, a cuál, motivo, inicio, fin, desde qué dispositivo).
- Dentro de la unidad: un evento de acceso y un aviso al jefe: "El dueño de la plataforma entró a ver tu unidad el día tal, motivo tal". El mecanismo de avisos ya existe (se usa en la recuperación, `0091:119-123`).
- Las aperturas de archivos durante el acceso quedan en el registro de lecturas de siempre, marcadas con el acceso.

### 5.3 Alta de una unidad nueva y de su jefe

| | El dueño la crea y entrega un enlace | Autorregistro con código |
|---|---|---|
| Cómo | En la consola: nombre del hospital, zona horaria, servicio, nombre del jefe. La app devuelve un enlace de un solo uso (72 h). El jefe lo abre, pone correo y contraseña y registra su huella | El dueño reparte un código; cualquiera con él abre una pantalla pública y crea su unidad |
| Reutiliza | `/instalar/[token]`, `instalarCuentaJefatura` (`jefatura.ts:95-133`), `consumir_instalacion_cuenta`, `ligar_cuenta` | Parte de `/instalar` actual |
| Superficie pública nueva | Ninguna | Una pantalla pública que crea unidades |
| Errores típicos | Pocos: el dueño escribe los nombres | Unidades duplicadas o mal escritas; código reenviado a quien no era |
| Contraseña del jefe | El dueño nunca la conoce | Igual |

**Recomendación: el dueño la crea y entrega el enlace.** Para unas diez unidades es menos trabajo y no abre nada al público. Después el jefe carga camas y plantilla desde Jefatura, como hoy.

---

## 6. Dominio y passkeys

Una passkey queda ligada al dominio donde se registró (su "RP ID"). Sirve en ese dominio y en sus subdominios. Si el RP ID es el dominio principal, la passkey funciona en todos los subdominios ([web.dev: RP ID](https://web.dev/articles/webauthn-rp-id)).

| | Un dominio para todas las unidades | Un subdominio por unidad |
|---|---|---|
| Passkeys | Un RP ID fijo, como ya soporta el código | Funciona si el RP ID es el dominio principal; `WEBAUTHN_ORIGENES` ya acepta una lista (`webauthn-config.ts:25-29`) |
| Sesión | Una | Las cookies son por host: el dueño tendría que entrar en cada subdominio |
| De dónde sale la unidad | De la sesión | Tentación de leerla del host, que es un dato que controla el navegador |
| Alta de unidad | Nada que configurar | DNS y dominio en Vercel por cada una |

**Recomendación: un solo dominio propio.** Evita que la unidad dependa de algo que viene de fuera, que es la clase de error que causa fugas.

**Aviso práctico:** las huellas registradas en la dirección de staging no pasan a otro dominio. Conviene tener el dominio definitivo **antes** de que los probadores registren su huella; cambiarlo después obliga a todos a registrarla de nuevo.

---

## 7. Entornos

**Hoy:** `develop` → Vercel Preview (alias fijo) → un proyecto de Supabase, con migraciones automáticas al integrar (`migraciones-staging.yml`). `vercel.json` ya permite desplegar `main`, pero `main` no tiene código de la app.

| | A. Producción única + staging como banco | B. Probadores en el staging actual | C. Ramas de base de Supabase |
|---|---|---|---|
| Qué es | `main` → Vercel Production → **segundo** proyecto de Supabase → dominio propio. Todas las unidades son inquilinas ahí. `develop` sigue igual, con datos ficticios | Dar a los probadores la dirección de `develop` | Una rama de base estable dentro del mismo proyecto |
| Costo | Dos proyectos en total, sean 2 o 10 unidades | Cero | **Incierto**: no verifiqué precios ni límites |
| Estabilidad | Alta: solo llega lo terminado | Baja: recibe cada tanda a medias | **Incierto** |

**Recomendación: A.**

Qué haría falta:

1. Dominio propio y variables de producción en Vercel (`WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGENES`, claves de Supabase).
2. Segundo proyecto de Supabase con lo que staging ya tiene: esquema `app` expuesto, Storage, pg_cron, correo. La región está pendiente de decisión del dueño (`docs/ESTADO.md`).
3. Flujo de migraciones a producción, separado, con aprobación manual y respaldo previo.
4. Regla de promoción `develop` → `main`: solo bloques terminados, con CI en verde y prueba de humo. Los bloques sin terminar ya se ocultan del selector.
5. Disciplina de migraciones compatibles hacia atrás: producción ya no se puede reiniciar.
6. Worker en Railway apuntando a producción; el de staging, en modo simulado.
7. Ocultar `/muestra/*` y `/api/pdf/demo/*` en producción.

Vercel ofrece además "entornos personalizados" de larga vida en el plan Pro ([documentación](https://vercel.com/docs/deployments/custom-environments), [guía de staging](https://vercel.com/guides/set-up-a-staging-environment-on-vercel)). No hacen falta: Production y Preview alcanzan.

Este entorno se puede montar **antes** de varias unidades: sirve desde hoy con una sola.

---

## 8. Reglas baratas desde hoy

Para los bloques que faltan (Quirófano, Administrativo, Indicadores, Telegram). Ninguna cuesta más que hacerlo de la otra forma.

1. **La unidad nunca viene del cliente.** Ninguna acción, ruta, URL, parámetro o campo oculto lleva `servicio_id` o `unidad_id`. Siempre de `jefeVigente`, `sesionVigente` o `sesionDeCaptura`.
2. **Nada de `"use cache"`, `cacheTag` ni `unstable_cache` sobre datos.** Solo `cache()` de React. Conviene un verificador en CI que falle si aparecen fuera de una lista permitida.
3. **Función nueva en `privilegiado/`:** (a) solo si la sesión no puede hacerlo; (b) no recibe ids libres, o antes la base los comprueba con la sesión; (c) se anota en el inventario de §3. Al estrenar `subirArchivoDelServidor` o `crearEnlace`, el servicio sale de la sesión o de una fila ya validada.
4. **Tabla nueva con `unidad_id` y `servicio_id` obligatorios, y su "prueba del vecino" en el mismo PR:** otro servicio no la lee, no la escribe, no la lista.
5. **No depender de "solo hay uno".** En código nuevo, agregar `.eq("servicio_id", …)` con el servicio de la sesión aunque la RLS ya filtre, y no usar `.limit(1)` ni `.maybeSingle()` sin ese filtro.
6. **Ni un `"America/Merida"` nuevo.** Usar `ZONA_HORARIA` y las funciones de `src/lib/dominio/fechas.ts`. Quirófano e Indicadores trabajan con horas y cortes del día: son los que más lo multiplicarían.
7. **Indicadores siempre por servicio.** Ninguna función recibe del cliente qué servicio medir. Comparar unidades será cosa de la consola del dueño y solo con conteos.
8. **Telegram:** todo comando que devuelva datos resuelve la unidad desde chat → persona. Las plantillas siguen cerradas, sin texto libre.
9. **Tareas programadas:** cada una recorre servicio por servicio y nunca cruza datos entre servicios.
10. **Frenos de intentos nuevos por sesión o dispositivo**, no solo por IP.
11. **Nada por unidad en variables de entorno ni en constantes** (nombres de hospital, códigos, logos). Lo propio de la unidad vive en su configuración.
12. **El correo no pertenece a una unidad.** No diseñar nada que lo suponga; los mensajes de error no confirman si un correo existe.
13. **Borradores del navegador con el id de la persona en la llave**, como ya hacen.
14. **PDF y exportaciones nuevos:** con datos leídos con la sesión, `Cache-Control: no-store` y guardados solo con el flujo de archivos.

Para adoptar las reglas 1, 2 y 6 bastan verificadores como los que ya existen (`scripts/verificar-frontera.mjs`, `verificar-secretos.mjs`).

---

## 9. Orden sugerido y tamaño

Tamaños en trabajo de escritores con su ciclo de auditoría. Son estimaciones.

| # | Trabajo | Tamaño | Depende de |
|---|---|---|---|
| 0 | Adoptar las reglas de §8 y sus verificadores | 1–2 días | Nada |
| 1 | Entorno estable (`main`, segundo proyecto, dominio, migraciones a producción) | 3–5 días, más tareas del dueño | Dominio y región |
| 2 | Blindaje de la base y pruebas adversarias (otro agente) | Mediano a grande | — |
| 3 | Cuenta del dueño: `/instalar` y `/recuperar-jefe` pasan al dueño | 3–4 días | 2 |
| 4 | Consola mínima: lista de unidades, alta de unidad con enlace del jefe, restablecer jefe, suspender | 1–1.5 semanas | 3 |
| 5 | Entrada temporal a una unidad (lectura, motivo, aviso, bitácora) con sus pruebas adversarias | 1–1.5 semanas | 4. La pieza más delicada |
| 6 | Zona horaria por unidad | 2–3 semanas si alguna unidad está fuera de la hora de Mérida; nada si todas la comparten | Pregunta 5 |
| 7 | Frenos por sesión, mensajes de correo, ocultar muestras | 2–3 días | — |
| 8 | "Prueba del vecino" permanente en CI con dos unidades sembradas | 1 semana y luego continuo | 2 |

Total del lado de la app, sin zona horaria: unas 4 a 6 semanas. El paso 1 puede hacerse ya.

Sobre "hacerlo así desde ahora": del lado de la app ya se está haciendo. Lo que falta son piezas nuevas (dueño, consola, entorno), no rehacer lo construido. Terminar primero los bloques con las reglas de §8 no encarece la conversión.

---

## 10. Preguntas para el dueño

1. **¿Una sola puerta o una por hospital?** Todos los hospitales pueden entrar por la misma dirección de internet, o cada uno por la suya. Recomiendo la misma: es más segura y solo registras tu huella una vez.
2. **¿Ya tienes el nombre de la dirección definitiva?** La huella se queda pegada a la dirección donde se registró. Si la cambiamos después, todos la registran otra vez.
3. **Cuando entres a un hospital, ¿solo miras o también cambias cosas?** Recomiendo empezar solo mirando; si algo está mal, lo corrige el jefe de ese hospital. Mirar no rompe nada.
4. **¿El jefe debe enterarse cada vez que entras a su hospital?** Recomiendo que sí, con un aviso que diga cuándo y por qué.
5. **¿Todos los hospitales tienen la misma hora que Mérida?** Si alguno está en otra hora (Cancún, por ejemplo), hay trabajo extra de varias semanas.
6. **¿Un hospital puede tener más de un servicio en la app?** Por ejemplo Ortopedia y Cirugía en el mismo hospital. Hoy cada hospital nace con uno.
7. **¿Una misma persona puede ser jefe en dos hospitales?** Si sí, necesitaría un correo distinto para cada uno, o hay que construir un "cambiar de hospital".
8. **¿Tú creas cada hospital y le das su llave al jefe, o el jefe se apunta solo con un código?** Recomiendo que lo crees tú: son pocos y así nadie crea hospitales sin que lo sepas.
9. **¿Un solo robot de Telegram para todos, o uno por hospital?** Uno para todos es más simple; cada persona solo recibe lo de su hospital.
10. **¿Quieres ya un lugar estable para probar, aunque solo haya un hospital?** Se puede montar antes que lo demás; cuesta un segundo proyecto de Supabase y el dominio.
11. **Si pierdes tu contraseña y tu huella de dueño, ¿quién te abre?** Hoy sería un código que pones tú en Vercel. Hay que decidir si eso basta.
12. **¿Puedes apagar un hospital?** Por ejemplo, si termina su prueba: que nadie entre pero no se borre nada.

---

## 11. Prácticas consultadas

No se envió ningún dato del proyecto a servicios externos.

- **Rendimiento de RLS.** Envolver las funciones de las políticas en `(select …)` para que se evalúen una vez por consulta, indexar las columnas que filtran y usar funciones `security definer` para consultar otras tablas: [RLS Performance and Best Practices](https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv), [Row Level Security performance](https://supabase.com/docs/guides/database/postgres/row-level-security-performance).
- **Datos en el JWT o consulta por función.** Supabase permite añadir datos al token con un "custom access token hook" ([documentación](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook), [RBAC](https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac)). El token no cambia hasta que se renueva, así que una revocación tardaría en notarse. La app ya usa la otra vía (`app.sesion()`, `app.jefe()`), que ve las revocaciones al instante. Para la entrada temporal del dueño conviene seguir igual: un acceso vencido deja de servir en ese momento.
- **Políticas restrictivas.** Se combinan con "Y" con las permisivas, así que una política nueva no puede ampliar el acceso por descuido. Supabase las usa para exigir segundo factor ([MFA](https://supabase.com/docs/guides/auth/auth-mfa), [blog](https://supabase.com/blog/mfa-auth-via-rls)); Atlas las recomienda para el aislamiento entre inquilinos ([guía](https://atlasgo.io/guides/rls-policy), fuente de terceros). Es un candidato para "una unidad a la vez" como candado adicional; lo decide el otro agente.
- **Passkeys y dominios:** [web.dev: RP ID](https://web.dev/articles/webauthn-rp-id).
- **Entornos en Vercel:** [custom environments](https://vercel.com/docs/deployments/custom-environments), [guía de staging](https://vercel.com/guides/set-up-a-staging-environment-on-vercel).
- **Storage por inquilino:** no consulté documentación externa; lo dicho sale del código del repositorio.
