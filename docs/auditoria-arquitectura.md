# Auditoría de arquitectura de Argus

**Fecha:** 17 de diciembre de 2026 · **Rama revisada:** `foundation` (al día con `develop`) · **Tipo:** solo lectura.

**Pregunta de fondo:** ¿la lógica de negocio vive en funciones reutilizables, separadas de las pantallas, de modo que mañana un servidor MCP pueda consultar y operar Argus sin copiar código?

**Método:** lectura del código y conteos con búsquedas sobre `src/`, `supabase/migrations/`, `supabase/tests/` y `worker/`. No se ejecutó la app, la base ni las pruebas. Las cifras de la base salen de leer los archivos de migración, no de una base viva: pueden diferir un poco del estado final (funciones reemplazadas, políticas creadas dentro de bloques). Donde algo es inferencia se marca **(inferencia)**; donde no se pudo determinar, se dice.

---

## Resumen

**Veredicto: revuelta en partes.** La regla de negocio dura (permisos, servicio de la sesión, validaciones, transiciones de estado) vive casi toda en la base, en funciones SQL `app.*`, y eso es una ventaja grande para un servidor MCP. Lo que está revuelto es la capa TypeScript que orquesta esas funciones: en algunos bloques está limpia y es reutilizable, en otros está pegada a Next.js (cookies, `redirect`, `refresh`) o a la carpeta de componentes.

Los cinco hallazgos principales:

1. **La base es la verdadera capa de negocio.** 311 migraciones, ~1,300 funciones `app.*` (306 `fn_*` de escritura), 123 tablas con RLS forzada, ~2,500 `raise exception` con reglas. Cada función de escritura toma el servicio y la persona de la sesión (`app.exigir_captura()`, `app.servicio_id()`), nunca del cliente. Un llamador externo que tenga una sesión válida obtiene las mismas reglas sin copiar nada.
2. **Piso (censo) está bien separado; Quirófano no tanto.** En el piso, `src/lib/datos/censo/operaciones.ts` (2,193 líneas) envuelve las `fn_*` en funciones `(cliente, datos)` reutilizables, y las acciones de `src/app/**/acciones*.ts` solo validan forma y refrescan. En Quirófano, las 15 acciones con base de `src/lib/servidor/quirofano/*.ts` son a la vez acción de servidor (`"use server"`) y lógica: crean su propio cliente con cookies, así que no se pueden llamar fuera de una petición de Next.
3. **Dos procesos de negocio viven en la capa de pantalla.** El ingreso completo (qué pasos siguen al ingreso, en qué orden, cómo reintentar) está entre `src/componentes/censo/ingreso/flujo-ingreso.ts` y `src/app/(personal)/censo/ingresar/acciones.ts`; las salidas (candado de alta, plan de egreso) entre `src/componentes/censo/salidas/flujo-salidas.ts` y `src/app/(personal)/censo/[estancia]/acciones-salidas.ts`. Además, una regla («el complemento diagnóstico es obligatorio») **solo** se cuida en TypeScript: la base todavía acepta el ingreso sin ella.
4. **La jefatura escribe tablas directamente desde la acción.** `src/app/(personal)/jefatura/acciones.ts` (27 acciones) hace 24 accesos `.from(...)` con `insert`/`update` (plantilla, días, ausencias, configuración, suplencias), con lógica de diferencia y fusión de JSON en la propia acción. La RLS protege, pero la lógica no es reutilizable.
5. **Faltan piezas para un MCP aunque la lógica esté en la base:** no hay una identidad pensada para un agente (todas las sesiones son de dispositivo o de jefe con segundo factor por passkey), no hay consulta de «ingresos por periodo», hay 4 formas distintas de devolver errores, y 28 reglas de TypeScript son copias declaradas de funciones SQL («igual que `app.X`») sin prueba sistemática de que coincidan.

Primeras tres prioridades del plan (sección 6): (1) fijar la regla de capas con un verificador automático, (2) sacar a `src/lib` los casos de uso de Quirófano y de la jefatura en forma `(cliente, datos)`, (3) mover la orquestación del ingreso y de las salidas a `src/lib` y llevar la regla del complemento a la base.

---

## 1. Mapa general

### 1.1 Tecnología

| Pieza | Qué es | Dónde |
|---|---|---|
| Marco | Next.js 16.4.6 (App Router), React 19.3, TypeScript | `package.json`, `AGENTS.md` |
| Base de datos | Postgres en Supabase (más Auth, Storage y Realtime) | `supabase/` |
| Acceso a datos | **Sin ORM.** Cliente oficial `@supabase/supabase-js` 2.119.2 y `@supabase/ssr` 0.12.7. Se usa sobre todo `.schema("app").rpc(...)` (funciones SQL) y, menos, `.from(tabla)` (PostgREST) | `src/lib/datos/cookies.ts`, `src/lib/datos/servidor.ts` |
| Tipos de la base | Generados, 10,086 líneas | `src/tipos/bd.ts` |
| Proceso aparte | Worker de mensajería (Telegram/correo) con rol de base propio `trabajador_mensajes`; solo llama funciones `app.*` | `worker/` |
| Pruebas | 226 archivos de prueba TS, 207 pruebas SQL, 201 archivos e2e | `src/**/*.test.ts`, `supabase/tests/`, `e2e/` |
| Verificadores propios | Migraciones, frontera legal, secretos, aislamiento multiunidad | `scripts/verificar-*.mjs` |

### 1.2 Carpetas principales

| Carpeta | Archivos fuente (sin pruebas) | Papel |
|---|---|---|
| `src/app/` | 122 `page.tsx`, 2 `layout.tsx`, 23 `route.ts`, 34 archivos de acciones `"use server"` y ~209 componentes cliente | Rutas, pantallas, acciones de servidor y cargadores por ruta (`datos.ts`) |
| `src/componentes/` | ~166 | Componentes compartidos (UI, censo, quirófano, impresión, navegación). Incluye dos módulos de lógica pura (`flujo-ingreso.ts`, `flujo-salidas.ts`) |
| `src/lib/dominio/` | ~135 | Reglas puras sin base: semáforo, protocolo, fechas, guardias, tablero, etc. |
| `src/lib/datos/` | ~38 con acceso a base | Envoltorios tipados de las funciones SQL; reciben el `cliente` como parámetro |
| `src/lib/servidor/` | 40 + `quirofano/` (19) + `privilegiado/` (19) | Mezcla: utilidades de servidor que reciben `cliente`, acciones `"use server"` y, en `privilegiado/`, lo único que usa la clave secreta |
| `src/lib/acceso/`, `src/lib/pdf/`, `src/lib/cartilla/`, `src/lib/en-vivo/`, `src/lib/navegacion/` | — | Reglas de acceso, plantillas PDF, lector de cartilla, conexión en vivo, menús |
| `src/proxy.ts` | 425 líneas | El «middleware» de Next 16: refresca la sesión y redirige |
| `supabase/migrations/` | 311 archivos, ~101,800 líneas | Esquema, RLS y casi toda la regla de negocio |

### 1.3 Base de datos (cifras leídas de las migraciones)

| Concepto | Cantidad | Nota |
|---|---|---|
| Tablas creadas | 123 | Esquema `public` |
| `force row level security` | 111 | Más las habilitadas en bloques; no verificado una por una |
| `create policy` explícitas | 146 | Hay más dentro de bloques `do $$` (no contadas) |
| Funciones distintas | 1,316 | 1,304 en `app`, 11 en `auditoria` |
| Funciones `app.fn_*` (escritura por convención) | 306 | |
| Triggers | 280 | |
| `raise exception` (reglas que rechazan) | ~2,546 | |
| Funciones `app.*` que TypeScript llama | 404 nombres distintos | 237 de ellas `fn_*` |

Los permisos se expresan en funciones SQL: `app.exigir_captura`, `app.es_jefe`, `app.exigir_moderador`, `app.exigir_jefe_guardias`, `app.exigir_jefe_prioritarios`, `app.exigir_jefatura_de_proveedores`, `app.puede_anular_ingreso`, `app.puede_anular_pendiente`, `app.puede_configurar_quirofano`, `app.quirofano_exigir_programar`, entre otras. La escritura directa a tablas está casi cerrada: los `grant insert/update` a `authenticated` son por columnas y en pocas tablas (configuración, plantilla, ausencias, notificaciones, sesiones).

### 1.4 Autenticación e identidad

Verificado en `src/lib/datos/sesion.ts`, `src/lib/datos/exigir-sesion.ts`, `src/lib/datos/censo/exigir-captura.ts`, `src/proxy.ts` y en las funciones SQL `app.sesion`, `app.jefe`, `app.servicio_id`, `app.exigir_captura`.

| Tipo de sesión | Cómo entra | Qué identidad lleva |
|---|---|---|
| **Dispositivo** | Sesión anónima de Supabase Auth canjeada por enlace (`/e/[token]`), QR (`/q/[token]`), PIN o passkey. Queda una fila en `sesiones_dispositivo` | Ámbito (`personal`, `quirofano`, `kiosko`, `pantalla`, `colegiada`, `proveedor`…), servicio y unidad, y la persona declarada («Elige tu nombre») |
| **Cuenta con contraseña** | Jefe, suplente o moderador de la colegiada; segundo factor con passkey | `app.jefe()` solo devuelve al jefe si su segundo factor fue verificado en las últimas 12 h y confirmado en los últimos 7 días (`0603_pin_del_jefe_ajustes.sql`) |
| **Clave secreta** | Solo en `src/lib/servidor/privilegiado/` (`cliente.ts`) | Ninguna: salta la RLS. Se usa para canjes, registro, archivos y salud, después de comprobar la sesión |
| **Rol de base del worker** | Conexión directa a Postgres con `trabajador_mensajes` | Solo funciones de mensajería |

- El servicio **siempre** sale de la sesión: `app.servicio_id()` = servicio de la sesión de dispositivo, o el del jefe, o el de una tarea programada (`app.servicio_de_tarea()`, por transacción, revocada a todos los roles de la API).
- `src/proxy.ts` hace una comprobación optimista (refresca cookies, redirige a desbloquear, a la entrada del jefe o a «sin acceso»). Las páginas repiten la comprobación (`exigirSesion`, `exigirCaptura`, `exigirJefe`) y la RLS y las funciones SQL son la barrera real.

### 1.5 Organización de rutas

- `src/app/(personal)/`: todo lo que usa personal con sesión. Bloques: `hoy/` (Hoy en el piso, pase de visita, entrega), `censo/` (censo, ingreso y un embudo por salida en `censo/[estancia]/<embudo>`), `pendientes/`, `quirofano/`, `colegiada/`, `jefatura/`, `configuracion/`, más pantallas de acceso (`desbloquear`, `elige-nombre`, `proteger`, `mi-acceso`, `bienvenida`).
- Carpetas privadas con guion bajo para piezas de un bloque: `_piso/` (70 archivos, incluye 11 archivos de acciones), `_acceso/`, `jefatura/_componentes/`, `quirofano/_externa/`, etc.
- `src/app/(publico)/`: entrada, registro, recuperación, canje de enlaces (`e/`, `q/`, `r/`, `h/`), programación pública por token.
- `src/app/(dispositivo)/`: pantalla de dispositivo.
- `src/app/api/`: 17 route handlers (impresos PDF, ZIP de censos, diagnósticos, logo, actividad, salud, versión, lector de cartilla, demos).
- `src/app/muestra*/`: maquetas de demostración, sin base.

---

## 2. Dónde vive la lógica de negocio

### 2.1 Las capas que existen de hecho

| Capa | Dónde | ¿Toca la base? | ¿Reutilizable fuera de una pantalla? |
|---|---|---|---|
| A. Reglas y escrituras en SQL | `supabase/migrations/` (`app.*`, RLS, triggers) | Sí | **Sí**, con una sesión válida |
| B. Reglas puras TS | `src/lib/dominio/**` | No | Sí (no dependen de Next) |
| C. Envoltorios de datos | `src/lib/datos/**` | Sí, con `cliente` recibido | **Sí**, salvo 4 archivos que usan `next/*` (ver 2.3) |
| D. Servidor | `src/lib/servidor/**` | Sí | **Mixto**: las funciones que reciben `cliente` sí; las `"use server"` que crean su cliente con cookies, no |
| E. Acciones y cargadores de ruta | `src/app/**/acciones*.ts`, `datos*.ts`, `page.tsx`, `route.ts` | A veces directo | No (atadas a Next: cookies, `refresh`, `redirect`) |
| F. Componentes | `src/componentes/**`, componentes cliente de `src/app` | **No** (solo Realtime) | — |

Verificado: ningún componente cliente consulta tablas o funciones. El único uso del cliente de navegador es la conexión en vivo (`src/lib/en-vivo/conexion.ts`, canal privado de Realtime autorizado por RLS).

### 2.2 Conteo de archivos con acceso directo a la base

Archivos (sin pruebas) que contienen `.rpc(`, `.from("tabla")` o `.storage`:

| Zona | Archivos | Comentario |
|---|---|---|
| `src/app/` | 36 | 11 son `page.tsx`, 2 son `route.ts`, el resto acciones y `datos.ts` |
| `src/lib/datos/` | 38 | Capa de datos (además, `operaciones.ts` llama 89 veces a funciones `fn_*` por su envoltorio `llamar`) |
| `src/lib/servidor/` | 22 | |
| `src/lib/servidor/quirofano/` | 15 | Acciones `"use server"` con RPC en línea |
| `src/lib/servidor/privilegiado/` | 14 | Clave secreta |
| `src/proxy.ts` | 1 | Solo lectura de sesión y apariencia |
| `src/componentes/` | 0 | |

Escrituras directas a tablas (`insert`/`update` con `.from`) en TypeScript: **solo** en `src/app/(personal)/jefatura/acciones.ts` y en `src/lib/servidor/privilegiado/archivos.ts` (lectura de la fila de un archivo). Todo lo demás escribe por funciones `fn_*`. No hay `delete` contra la base en el código.

### 2.3 Tabla por zona

Leyenda de la última columna: **Aislada** = la lógica está en una función reutilizable fuera de la pantalla. **Colocada en la ruta** = separada del JSX pero vive en `src/app` y depende de Next. **Mezclada** = la consulta o la regla está en la página o en la acción junto con la interfaz.

#### `src/lib/datos/` (capa de datos)

| Archivo o grupo | Lee / escribe | Vía | Estado |
|---|---|---|---|
| `censo/operaciones.ts` | Escribe todo el censo (ingreso, estados, pendientes, valoraciones, alta, egreso, entrega, protocolo…) | RPC `fn_*` por `llamar(cliente, …)`, errores traducidos a `ErrorCenso` | Aislada |
| `censo/lectura.ts`, `vista.ts`, `historial.ts`, `ingreso.ts`, `laboratorios.ts`, `baterias.ts`, `camas.ts`, `fuera.ts`, `adjuntos.ts`, `columnas.ts`, `egresos.ts`, `espera.ts`, `estilo-impreso.ts`, `quirofano-en-piso.ts`, `impreso.ts` | Lee y escribe | RPC y algunos `.from` de lectura | Aislada |
| `censo/exigir-captura.ts` | Lee la sesión | Crea su cliente con cookies y usa `redirect` | Atada a Next (es guarda de pantalla) |
| `quirofano/*.ts` (15) | Lee tablero, cola, mes, cierre, colegiada, solicitudes, urgencias, festivos, publicación | RPC | Aislada |
| `guardias.ts`, `pase.ts`, `pendientes-de-hoy.ts`, `pendientera/index.ts`, `series.ts`, `asignados.ts`, `entregas-recientes.ts`, `mis-equipos.ts`, `tipo-hospital.ts`, `en-vivo.ts` | Lee y escribe | RPC y `.from` de lectura | Aislada |
| `sesion.ts` | Lee la sesión (`app.sesion`, `app.jefe`, estado de dispositivo y cuenta) | RPC | Aislada |
| `servidor.ts`, `exigir-sesion.ts`, `acceso.ts` | Crean el cliente con cookies / redirigen | `next/headers`, `next/navigation` | Atadas a Next (por diseño) |

#### `src/lib/servidor/` (sin subcarpetas)

| Archivo | Lee / escribe | Vía | Estado |
|---|---|---|---|
| `censo-impreso.ts`, `reporte-del-piso-impreso.ts`, `pendientes-de-hoy-impreso.ts`, `historico-labs-impreso.ts`, `formatos.ts` | Lee para PDF; `formatos.ts` registra emisión | RPC y `.from`; reciben `cliente` | Aislada (`censo-impreso.ts` importa `ordenarFilas` de `src/componentes/ui/tabla-orden`) |
| `adjuntos.ts`, `archivos.ts`, `fotos-perfil.ts`, `identidad.ts`, `cartilla*.ts` | Reserva/confirma archivos, fotos, logos | RPC; reciben `cliente` | Aislada |
| `acceso-personal.ts`, `codigos-jefatura.ts`, `envio-codigos.ts` (847 líneas), `mi-acceso.ts`, `passkeys.ts`, `pin-jefe.ts`, `entrada.ts`, `registro.ts`, `recuperacion*.ts`, `primer-arranque.ts`, `proveedores.ts`, `colegiada.ts`, `jefatura.ts`, `apariencia.ts`, `acciones-foto.ts` | Acceso, usuarios, colegiada, proveedores | Acciones `"use server"` que crean su propio cliente con cookies y llaman RPC | **Atadas a Next**: la lógica es la RPC, pero el envoltorio no se puede reutilizar |

#### `src/lib/servidor/quirofano/`

| Archivo | Acciones | RPC principales | Estado |
|---|---|---|---|
| `programar.ts` | programar, mover, deshacer, intercambiar, recorrer, desprogramar, ordenar cola, marcar y pedir material, ¿puedo programar? | `fn_programar`, `fn_mover_programacion`, `fn_deshacer_cambio`, `fn_intercambiar`, `fn_recorrer`, `fn_desprogramar`, `fn_ordenar_cola`, `fn_marcar_material`, `fn_pedir_material_simple`, `es_jefe` | Atada a Next (`"use server"` + `clienteServidor()`) |
| `cierre.ts` | cerrar, cómo sale, no realizada, reprogramar | `fn_cerrar_cirugia`, `fn_salida_operado`, `fn_suspender`, `fn_reprogramar` | Atada a Next |
| `solicitud-externa.ts` | enviar, archivos, retirar, vigencias | `fn_solicitar_externa`, `fn_reservar_archivo_externa`, `fn_retirar_externa`, `fn_configurar_vigencias_externa` | Atada a Next |
| `urgencias.ts` | solicitar urgencia | `fn_solicitar_urgencia` | Atada a Next |
| `colegiada.ts`, `colegiada-tablero.ts`, `acta-colegiada.ts`, `personas-colegiada.ts` | ciclo de la colegiada, tablero, actas, directorio | `fn_guardar_junta`, `fn_cargar_colegiada`, `fn_mover_colegiada`, `fn_cerrar_colegiada`, `fn_generar_anexo`… | Atada a Next |
| `configuracion.ts`, `festivos.ts`, `publicar.ts`, `en-vivo.ts` | salas, turnos, semana tipo, excepciones, festivos, publicar día | `fn_guardar_sala`, `fn_guardar_turnos`, `fn_publicar_dia`… | Atada a Next |
| `impresos.ts`, `paquete-urgencia.ts`, `qr.ts`, `procedimientos.ts`, `sugerencias-procedimiento.ts`, `programacion-publica.ts`, `envio-enlace.ts` | PDF y utilidades | Reciben `cliente` o son puras | Aislada |

En todos los de arriba la regla está en la RPC; lo que se perdería al llamarlos desde fuera es la validación de forma (UUID, fechas, minutos) y la traducción de errores, que hoy está repetida archivo por archivo.

#### `src/lib/servidor/privilegiado/` (clave secreta)

`acceso.ts`, `entrada.ts`, `registro.ts`, `credenciales.ts`, `pin-cuenta.ts`, `primer-arranque.ts`, `recuperacion-jefe.ts`, `archivos.ts`, `fotos.ts`, `foto-acta.ts`, `logos-colegiada.ts`, `enlace-colegiada.ts`, `codigos-colegiada.ts`, `telegram-codigos.ts`, `salud-acceso.ts`, `version-codigos.ts`, `sello-codigo.ts`, `pimienta.ts`. Todo es acceso, archivos y mensajería; ninguna regla clínica. Aislada, y así debe seguir.

Observación: `archivos.ts` → `confirmarArchivoSubido(archivoId)` recibe un id libre y confía en que «quién puede pedir cada cosa ya lo decidió la sesión del usuario antes de llegar aquí». Es anterior a la regla de CLAUDE.md «sin ids libres en `privilegiado/`»; si un MCP llegara a subir archivos, este punto necesita revisarse.

#### `src/app/` — acciones de servidor

| Archivo | Acciones | Cómo llega a la base | Estado |
|---|---|---|---|
| `(personal)/_piso/acciones.ts` | 22 (pendientes, alta, tratante, grave, preparación, manejo conjunto) | `lib/datos/censo` (+1 `.from("personal_lista")` de lectura) | Aislada en lo esencial |
| `(personal)/_piso/acciones-ciclo.ts` | 22 (cerrar pendiente, valoraciones, asignar, interconsulta, decisiones) | `lib/datos/censo` | Aislada |
| `(personal)/_piso/acciones-adjuntos.ts` | 14 (labs, baterías, adjuntos, evidencia) | `lib/datos/censo`, `lib/servidor/adjuntos` | Aislada |
| `(personal)/_piso/acciones-prioritarios.ts`, `acciones-series.ts`, `acciones-entrega-jefe.ts`, `acciones-pedir-jefe.ts`, `acciones-asignados.ts` | prioritarios, series, entrega del jefe, pedidos | `lib/datos/*` | Aislada |
| `(personal)/_piso/acciones-pedir.ts` | pedir pendiente | `lib/datos/censo` + `.from("personal_lista")` | Mezclada (lectura chica en la acción) |
| `(personal)/_piso/acciones-en-vivo.ts` | canal en vivo | RPC `en_vivo_canal` en línea | Mezclada (chica) |
| `(personal)/_piso/formatos/acciones.ts` | preparar formato, hojas emitidas | `lib/servidor/formatos` + RPC `fn_formatos_de_estancia` en línea | Mezclada (chica) |
| `(personal)/censo/ingresar/acciones.ts` | 6 (confirmar ingreso, completar protocolo…) | `lib/datos/censo` + 6 `.from` + RPC `config_censo` en línea; importa `planDeIngreso` de `src/componentes/censo/ingreso/flujo-ingreso` | **Mezclada**: orquesta el proceso de ingreso |
| `(personal)/censo/[estancia]/acciones-salidas.ts` | 35 (egreso, alta demorada, traslado, otro servicio, protocolo, entrega de guardia, fuera de la unidad) | `lib/datos/censo`; importa tipos y reglas de `src/componentes/censo/salidas/flujo-salidas` | **Mezclada en parte**: la secuencia «cerrar protocolo y luego dar salida, y deshacer si falla» (`conSinCirugia`) vive aquí |
| `(personal)/censo/acciones-columnas.ts`, `acciones-vista.ts` | preferencias del censo | `lib/datos/censo` | Aislada |
| `(personal)/hoy/pase/acciones.ts` | pase de visita | `lib/datos/pase` | Aislada |
| `(personal)/pendientes/acciones.ts` | modo pendientes (tandas) | `lib/datos/pendientera` | Aislada |
| `(personal)/elige-nombre/acciones.ts` | declarar persona | RPC `declarar_personal` en línea | Mezclada (chica) |
| `(personal)/jefatura/acciones.ts` | 27 (plantilla, rol, guardias, ausencias, suplencias, configuración, enlaces, dispositivos) | 16 RPC y 24 `.from` en línea, con `insert`/`update` | **Mezclada** |
| `(personal)/jefatura/servicio/*.ts` (9 archivos) | ajustes del servicio | `lib/datos/*`; `acciones-labs.ts` y `acciones-limite-censos.ts` con RPC en línea | Mayoría aislada; 2 mezcladas (chicas) |
| `(personal)/jefatura/accesos/acciones.ts`, `acciones-registro.ts` | sesiones, eventos, invitaciones, solicitudes | RPC y `.from` en línea | Mezclada |
| `(personal)/jefatura/censos/acciones.ts`, `identidad/acciones.ts` | depurar censos, formatos | RPC en línea | Mezclada (chica) |
| `src/componentes/censo/adjuntos-acciones.ts`, `src/componentes/navegacion/ventana-entrega-accion.ts` | acciones `"use server"` dentro de componentes | `lib/datos`, `lib/servidor` | Aislada, pero ubicadas en `componentes/` |

#### `src/app/` — cargadores (`datos*.ts`) y páginas con consulta directa

| Archivo | Qué hace | Estado |
|---|---|---|
| `(personal)/jefatura/datos.ts` | 29 accesos (plantilla, guardias, rol, configuración, versiones, dispositivos, turnos, avisos). Cada lector llama `jefeDeLaPeticion()` (cookies) por dentro | Colocada en la ruta; **no reutilizable** (aquí vive «leer guardias») |
| `(personal)/jefatura/accesos/datos.ts` | 8 accesos | Colocada en la ruta |
| `(personal)/jefatura/datos-tablero.ts` | Arma el tablero con `lib/datos` + RPC `entregas_no_hechas_mes` | Colocada en la ruta |
| `(personal)/jefatura/servicio/censo-datos.ts`, `configuracion/_comun/piso.ts`, `configuracion/personas/_personas/datos.ts`, `colegiada/datos.ts`, `mi-acceso/datos.ts`, `_piso/datos.ts`, `_piso/residentes-para-asignar.ts` | Lecturas de configuración y personal | Colocada en la ruta |
| `page.tsx` con consulta directa (11): `quirofano/page.tsx` (`tablero_servicio`, `quirofano_version`), `colegiada/page.tsx`, `bienvenida/page.tsx`, `configuracion/hospital/page.tsx`, `jefatura/servicio/page.tsx`, `tema/page.tsx`, `proveedor/page.tsx`, `jefatura/censos/[anio]/[mes]/[dia]/page.tsx` (`registrar_lectura`), `jefatura/plantilla/[id]/ausencia/page.tsx`, `elige-nombre/page.tsx`, `inicio/page.tsx` | Lecturas cortas | **Mezclada** (consulta dentro del componente de página) |

#### Route handlers (`route.ts`)

| Archivo | Lógica | Estado |
|---|---|---|
| `api/censo/impreso`, `api/censo/historial/[fecha]/impreso`, `api/censo/historial/mes/[periodo]/zip`, `api/formatos`, `api/formatos/todas`, `api/laboratorios/historico/impreso`, `api/pendientes-de-hoy/impreso`, `api/reporte-del-piso/impreso`, `api/quirofano/pdf`, `api/identidad/logo`, `api/censo/diagnosticos`, `api/cartilla/*` | Comprueban sesión y llaman funciones de `lib/servidor` o `lib/datos` que reciben `cliente` | Aislada |
| `api/actividad` | `.from("notificaciones")` y RPC `mis_dispositivos` en línea | Mezclada (chica) |
| `api/salud` | RPC `salud` con cliente propio | Aislada |
| `(publico)/e/[token]` | Canje de enlace: `lib/servidor/privilegiado` + RPC en línea | Mezclada (acceso) |
| `(publico)/q/[token]`, `r/[codigo]`, `h/[codigo]`, `entrar/recuperar/confirmar` | Delegan en `lib/servidor` | Aislada |

### 2.4 Dependencias al revés (de `lib` hacia pantallas)

Verificado:

- `src/lib/dominio/censo/vista.ts` y `src/lib/servidor/censo-impreso.ts` importan `ordenarFilas` de `src/componentes/ui/tabla-orden`.
- `src/lib/dominio/quirofano/causas.ts`, `src/lib/navegacion/bloques.ts` y `configuracion.ts` importan tipos de `src/componentes/ui` (solo tipos de iconos).
- `src/app/(personal)/censo/ingresar/acciones.ts` y `acciones-salidas.ts` (servidor) importan lógica de `src/componentes/censo/ingreso/flujo-ingreso.ts` y `src/componentes/censo/salidas/flujo-salidas.ts`.
- 8 componentes de `src/componentes/censo/salidas/` importan acciones o piezas de `src/app/(personal)/...` (es normal que un componente llame una acción; lo raro es que vivan en carpetas distintas).
- 31 archivos de `src/lib` importan `next/*` (17 en `lib/servidor`, 6 en `lib/servidor/quirofano`, 3 en `privilegiado`, 4 en `lib/datos`, 1 en `navegacion`).

---

## 3. Acciones principales

Columnas: **Implementación TS** (acción → función reutilizable), **SQL** (función que hace el trabajo), **Identidad** (de dónde salen persona y servicio), **¿Llamable desde fuera?** Sí = basta un cliente Supabase con la sesión del usuario y la función de `lib` existente; Parcial = la regla está en SQL pero el envoltorio TS está atado a Next y habría que llamar la RPC directo (copiando validación de forma y mensajes); No = hay lógica de negocio en la capa de pantalla que habría que copiar.

En todos los casos, salvo que se diga otra cosa, la identidad sale del JWT: `app.exigir_captura()` exige sesión de dispositivo de ámbito `personal` con persona declarada, o jefe con segundo factor vigente, y devuelve el servicio de la sesión. Ninguna acción recibe `unidad_id` ni `servicio_id` del cliente (las inserciones de `jefatura/acciones.ts` los toman de `app.jefe()` en el servidor).

| Acción | Implementación TS | SQL | Identidad | ¿Llamable desde fuera? |
|---|---|---|---|---|
| **Ingresar paciente** | `app/(personal)/censo/ingresar/acciones.ts` → `confirmarIngreso` → `lib/datos/censo/operaciones.ts` → `ingresarPaciente` + pasos posteriores según `planDeIngreso` de `componentes/censo/ingreso/flujo-ingreso.ts` | `fn_ingresar_paciente`, `fn_completar_ingreso`, `fn_actualizar_agregado`, luego `fn_crear_pendiente`, `fn_capturar_bateria`, `fn_capturar_valoracion`, `fn_cambiar_estado`… | `exigir_captura` | **Parcial / No.** `ingresarPaciente(cliente, datos)` es reutilizable, pero el proceso completo (qué pendientes, batería, valoraciones y estado siguen) y la regla del complemento obligatorio viven en la acción y en `componentes/`. Un MCP que solo llame `ingresarPaciente` dejaría el ingreso incompleto |
| **Actualizar hoy / sigue igual** | `acciones-salidas.ts` → `registrarActualizacionDiaria` | `fn_actualizacion_diaria` | `exigir_captura` | Sí |
| **Egreso** | `acciones-salidas.ts` → `egresar` (con `conSinCirugia`) | `fn_egresar_censo`, `fn_egresar_cambio_servicio`, `fn_deshacer_egreso` | `exigir_captura` | Parcial: la función existe, pero la secuencia de candado (cerrar protocolo, egresar, reabrir si falla) está en la acción |
| **Alta (iniciar, cambiar fecha, cancelar, diferir)** | `_piso/acciones.ts` → `darDeAlta`, `cambiarFechaAlta`, `cancelarAlta`, `diferirAlta` | `fn_dar_de_alta`, `fn_cancelar_alta`… | `exigir_captura` | Sí |
| **Alta demorada** | `acciones-salidas.ts` → `marcarAltaDemorada` | (no determinado el nombre exacto de la `fn_`) | `exigir_captura` | Sí |
| **Traslado / fuera de la unidad / otro servicio / tercer nivel** | `acciones-salidas.ts` → `salirDeUnidad`, `regresarAUnidad`, `pasarAOtroServicio`, `regresarAOrtopedia`, `registrarEnvioTercerNivel` (`lib/datos/censo/fuera.ts`, `operaciones.ts`) | `fn_sale_de_unidad`, `fn_regreso_a_unidad`, `fn_pasa_a_otro_servicio`, `fn_envio_tercer_nivel` | `exigir_captura` | Sí |
| **Cambiar cama, grave, estado** | `acciones-salidas.ts`, `_piso/acciones.ts` | `fn_cambiar_cama`, `fn_marcar_grave`, `fn_cambiar_estado` | `exigir_captura` | Sí |
| **Anular ingreso** | `censo/ingresar/acciones.ts` → `anularIngreso` | `fn_anular_ingreso` (+ `app.puede_anular_ingreso`) | `exigir_captura` + regla de quién puede | Sí |
| **Pendientes: crear, resolver, deshacer, anular, no aplica** | `_piso/acciones.ts`, `acciones-ciclo.ts` → `crearPendiente`, `resolverPendiente`… | `fn_crear_pendiente`, `fn_resolver_pendiente`, `app.puede_anular_pendiente`… | `exigir_captura` | Sí |
| **Pendientes: asignar** | `acciones-ciclo.ts` → `asignarPendiente` | `fn_asignar_pendiente` (+ `es_jefe`) | `exigir_captura`; el jefe asigna | Sí |
| **Pendientes: evidencia (fotos/adjuntos)** | `acciones-adjuntos.ts` → `lib/servidor/adjuntos.ts` (`prepararSubidaAdjunto`, `confirmarSubidaAdjunto`) → `lib/servidor/privilegiado/archivos.ts` | `fn_reservar_adjunto`, `fn_confirmar_archivo` | `exigir_captura`; la confirmación usa la clave secreta | Parcial: depende de subir el archivo a Storage y de la confirmación privilegiada |
| **Revisar «mis pendientes» / pendientes del día** | `pendientes/page.tsx` → `lib/datos/pendientes-de-hoy.ts`, `lib/datos/asignados.ts`, `lib/datos/pendientera` | `pendientes_del_servicio`, `asignaciones_de_pendientes`, `modo_version`… | Sesión | Sí |
| **Laboratorios** | `acciones-adjuntos.ts` → `capturarBateria`, `agregarLaboratorio`, `corregirLaboratorio`, `anularLaboratorio` | `fn_capturar_bateria`, `fn_agregar_laboratorio`, `fn_corregir_laboratorio_personalizado`, `fn_anular_laboratorio` | `exigir_captura` (vía `censo_tomar_estancia`) | Sí |
| **Pase de visita** | `hoy/pase/acciones.ts` → `lib/datos/pase.ts` | `pase_de_visita`, `fn_pase_visto`, `fn_pase_anular_visto` | `exigir_captura` | Sí |
| **Entrega de guardia** | `acciones-salidas.ts` → `entregarGuardia`, `acusarEntrega`, `guardarVigilar`; `_piso/acciones-entrega-jefe.ts` | `fn_entregar_guardia`, `fn_acusar_entrega`, `entrega_de_guardia` (lectura) | `exigir_captura` | Sí |
| **Guardias y rol (configurar)** | `jefatura/acciones.ts` → `iniciarGuardias`, `crearGuardia`, `asignarGuardia`, `fijarRotacion`, `ordenarRol`… | `fn_guardias_iniciar`, `fn_guardia_crear`, `fn_asignar_guardia`, `fn_fijar_rotacion`, `fn_ordenar_rol` (`app.exigir_jefe_guardias`) | Jefe | Parcial: RPC en línea en la acción, sin función de `lib` |
| **Guardias (consultar)** | `lib/datos/guardias.ts` (`leerGuardiaEn`, `leerGuardiaYVentana`); `jefatura/datos.ts` (`leerGuardias`, `leerRol`) | `guardia_en`, `estado_entrega`; tablas `guardias`, `guardia_rotaciones`, `guardia_asignaciones` | Sesión | Sí para «guardia de ahora»; **No** para el calendario de guardias (vive en `jefatura/datos.ts` con cookies) |
| **Programar cirugía** | `lib/servidor/quirofano/programar.ts` → `programarAccion` (desde `quirofano/TableroConectado.tsx`). Las decisiones previas del piso (detener, sin protocolo, labs alterados) en `acciones-salidas.ts` → `lib/datos/censo` | `fn_programar` (+ `app.quirofano_exigir_programar`), `fn_mover_programacion`, `fn_desprogramar`, `fn_programar_sin_protocolo`, `fn_detener_programar` | `exigir_captura`; solo jefe y suplente (según la función y el comentario del archivo) | Parcial |
| **Cirugías programadas por fecha** | `lib/datos/quirofano/programacion.ts` → `leerTableroServicio(cliente, desde, hasta)`, `leerMesQuirofano`; `quirofano/page.tsx` además llama `tablero_servicio` en línea | `tablero_servicio`, `quirofano_mes`, `cola_piso` | Sesión | Sí |
| **Solicitud externa (consulta externa)** | `lib/servidor/quirofano/solicitud-externa.ts` | `fn_solicitar_externa` (+ `app.externa_solicitante`), `fn_retirar_externa`, `fn_reservar_archivo_externa` | `exigir_captura`; médico de base o jefe | Parcial |
| **Urgencia quirúrgica** | `lib/servidor/quirofano/urgencias.ts` | `fn_solicitar_urgencia` | `exigir_captura`; cualquiera del servicio | Parcial |
| **Colegiada** | `lib/servidor/quirofano/colegiada.ts`, `colegiada-tablero.ts`, `acta-colegiada.ts`, `personas-colegiada.ts`; `lib/servidor/colegiada.ts` | `fn_guardar_junta`, `fn_cargar_colegiada`, `fn_cerrar_colegiada`… (`app.exigir_moderador`) | Sesión de ámbito `colegiada` o cuenta de moderador | Parcial |
| **Cierre de cirugía** | `lib/servidor/quirofano/cierre.ts` → `cerrarCirugiaAccion`, `comoSaleAccion` | `fn_cerrar_cirugia`, `fn_salida_operado` | `exigir_captura` | Parcial |
| **Suspender / reprogramar** | `lib/servidor/quirofano/cierre.ts` → `noRealizadaAccion`, `reprogramarAccion` | `fn_suspender`, `fn_reprogramar`, `instante_quirofano` | `exigir_captura` | Parcial |
| **Pedir material** | Quirófano: `programar.ts` → `pedirMaterialAccion`, `marcarMaterialAccion`. Piso: `contestarMaterial` en `lib/datos/censo`. Proveedor: `lib/servidor/proveedores.ts` | `fn_pedir_material_simple`, `fn_marcar_material`, `fn_contestar_material` | `exigir_captura`; proveedor con su ámbito | Parcial (Quirófano) / Sí (piso) |
| **Formatos e impresos** | `api/formatos`, `api/formatos/todas` → `lib/servidor/formatos.ts` (`generarFormato(cliente, …)`); `_piso/formatos/acciones.ts` | `fn_formatos_de_estancia` y lecturas | `capturaVigente` | Sí (generación de PDF reutilizable) |
| **Censo impreso** | `api/censo/impreso` → `lib/servidor/censo-impreso.ts` (`generarCensoImpreso(cliente, …)`); historial en `api/censo/historial/*` | Lecturas + `fn_registrar_exportacion_censos` | Sesión de captura / jefe | Sí |
| **Ingresos por periodo** | **No existe.** Hay «ingresos nuevos» del día de guardia anterior (`lib/dominio/tablero.ts`, de `censo_del_dia`) y censos congelados por día (`lib/datos/censo/historial.ts`, tabla `censos_diarios`) | — | — | Habría que crear la consulta |
| **Pacientes en piso** | `lib/datos/censo/lectura.ts` → `leerCensoCrudo`, `leerCensoDelDia`, `leerHoyEnElPiso` | `censo_del_dia`, `hoy_en_el_piso` | Sesión | Sí |
| **Configuración del servicio** | Mezcla: `jefatura/acciones.ts` → `guardarConfiguracion` (lee y actualiza `configuracion_servicio` con fusión de JSON en TS); `jefatura/servicio/acciones-*.ts` → `lib/datos/censo` (`configurarAlertaFuera`, `configurarCuotaAdjuntos`…); Quirófano en `lib/servidor/quirofano/configuracion.ts` | `update` directo a `configuracion_servicio` (RLS `es_jefe`, control de versión) y varias `fn_configurar_*` | Jefe | Parcial / No para `guardarConfiguracion` |
| **Acceso y usuarios** | `jefatura/acciones.ts` (`altaMedicoBase`, `altaResidente`, `editarPersona`, `cambiarActivo`, `nombrarSuplente`, `revocarDispositivo`…), `jefatura/accesos/acciones*.ts`, `lib/servidor/acceso-personal.ts`, `envio-codigos.ts`, `passkeys.ts`, `privilegiado/*` | `fn_alta_medico_base`, `fn_alta_residente`, `fn_cerrar_equipos_de`, `fn_autorizar_solicitudes`…; `update` directos a `personal`, `medicos_base`, `residentes`, `suplencias_jefatura`, `sesiones_dispositivo` | Jefe; canjes con clave secreta | No para la mayoría (lógica en la acción). Además, a un agente no le convendría operar el acceso (decisión del dueño) |

Nota sobre las acciones de servidor: Next expone cada función `"use server"` como un punto de entrada HTTP, pero con identificadores internos que cambian entre compilaciones y un protocolo propio de Next **(inferencia, por cómo funciona Next; no verificado en `node_modules/next/dist/docs/`)**. No sirven como API estable para un MCP.

---

## 4. Validaciones y reglas

### 4.1 Qué le falta a un paciente para programarse

| Dónde | Qué | Papel |
|---|---|---|
| SQL (la barrera) | `app.protocolo_para_programar`, `app.protocolo_juicio`, `app.semaforo_prequirurgico`, `app.estudios_faltantes`, `app.protocolo_faltas_de`, `app.protocolo_graves_de`, `app.quirofano_candados`, `app.candado_publicar`, `app.candado_alta_sin_operarse`, `app.quirofano_exigir_programar`; `fn_programar` las aplica | Decide y rechaza |
| TS `src/lib/dominio/censo/` | `semaforo.ts` (`semaforoPrequirurgico`), `reglas.ts` (`protocoloSugerido`, `requiereProtocolo`, `tratanteAlIngresar`), `sin-protocolo.ts` (`puedeProgramarSinProtocolo`, `gravesSinCubrir`), `siguiente-paso.ts`, `motivos-protocolo.ts`, `vigencia.ts` | Vista previa en pantalla (el embudo muestra qué falta antes de guardar) |
| TS `src/componentes/censo/ingreso/flujo-ingreso.ts` | Usa las reglas anteriores para prever pendientes y estado del ingreso | Vista previa + plan de pasos |

**Duplicación:** sí, deliberada y declarada. Hay 28 comentarios en `src/lib/dominio` y `src/componentes` que dicen «igual que `app.X`» o «espejo de `app.X`» (por ejemplo `protocoloSugerido` ↔ `app.protocolo_sugerido`, `vigencia.ts` ↔ `app.vigencia_labs`, `fuera.ts` ↔ `app.fuera_sin_cama`, `tramos.ts` ↔ `app.fn_guardar_sala`). No encontré una prueba sistemática que compare ambas versiones; solo menciones aisladas en `supabase/tests/710_historico_de_laboratorios.sql` y `890_quirofano_solicitud_externa.sql`. Riesgo: que la pantalla prometa algo que la base rechaza, o al revés. Para un MCP no es grave mientras el MCP confíe en la respuesta de la base y no en la copia TS.

Buen patrón ya presente: algunas lecturas traen el veredicto calculado por la base (por ejemplo, `puede_anular` y `anulable_hasta` en los pendientes, que usa `src/app/(personal)/_piso/AnularPendiente.tsx`). Eso evita copiar la regla.

**Regla que solo vive en TypeScript (verificado):** `src/app/(personal)/censo/ingresar/acciones.ts`, línea ~225: «El complemento diagnóstico es obligatorio… La base aún acepta solo el código para no romper capturas viejas; la regla se cuida aquí.» Un MCP que llame `fn_ingresar_paciente` directamente podría saltársela.

**Otras validaciones de forma** (NSS, CURP, agregado, fechas, UUID): en TS (`src/lib/dominio/nss.ts`, `curp.ts`, `agregado.ts`) para la pantalla y en SQL (`app.nss_valido`, `app.curp_valida`, `app.agregado_valido`) como barrera. Duplicación sana: la base decide.

### 4.2 Permisos por rol

| Dónde | Qué |
|---|---|
| SQL (la barrera) | RLS por servicio/unidad en las tablas; funciones `app.exigir_captura`, `app.es_jefe`, `app.es_mio_o_jefe`, `app.es_de_la_guardia`, `app.exigir_moderador`, `app.exigir_jefe_guardias`, `app.exigir_jefe_prioritarios`, `app.exigir_jefatura_de_proveedores`, `app.exigir_quien_completa`, `app.puede_*` (anular ingreso, anular pendiente, no aplica, configurar quirófano, leer y subir objetos), `app.externa_solicitante`, `app.quirofano_exigir_programar` |
| `src/proxy.ts` | Redirección optimista por tipo de sesión y ruta (`esRutaJefatura`, `esRutaColegiada`, `esRutaProveedor`) |
| Guardas de página | `exigirSesion`, `exigirCaptura`, `exigirJefe` en `src/lib/datos/` |
| TS para mostrar u ocultar | `puedeProgramarSinProtocolo` (`lib/dominio/censo/sin-protocolo.ts`), `puedeSolicitarExterna` (`lib/navegacion/bloques.ts`), `puedoProgramarAccion` (pregunta `es_jefe` a la base) |

**Duplicación:** las funciones TS de permisos están marcadas como «solo para mostrar la acción: la base lo comprueba». No vi ningún caso en que el permiso se decida **solo** en TypeScript. Para un MCP esto es lo más importante: los permisos ya están del lado correcto.

### 4.3 Errores

Cada zona traduce los errores de Postgres a su manera: `ErrorCenso`/`fallaCenso` (`lib/datos/censo/errores.ts`), `Resultado` (`_piso/acciones.ts`, `jefatura/acciones.ts`, con formas distintas), `Respuesta` (`censo/ingresar/acciones.ts`), `RespuestaSalida` (`acciones-salidas.ts`), `ResultadoProgramar` con su propia función `fallo` (`lib/servidor/quirofano/programar.ts`), más copias de `fallo` en otros archivos de Quirófano. Las claves de error de la base (`42501`, `40001`, `P0001`, `P0002`, `22023`, pistas como `sin_nombre`) son las mismas; su traducción está repetida.

---

## 5. Veredicto

**Revuelta en partes.**

- **Bien separado:** la regla de negocio y los permisos (en la base); el piso de punta a punta en su camino principal (acción → `lib/datos/censo` → `fn_*`); las lecturas de censo, pase, pendientes, guardia de ahora y tablero quirúrgico; los impresos; ningún componente cliente toca la base.
- **Revuelto:** las acciones de Quirófano y de acceso, que mezclan «ser acción de Next» con «llamar la RPC» en el mismo archivo de `src/lib/servidor`; la jefatura (`jefatura/acciones.ts` y `jefatura/datos.ts`), con consultas y escrituras en la ruta; los procesos de ingreso y de salida, orquestados entre `src/app` y `src/componentes`; 11 páginas con consultas cortas en línea.

Para un servidor MCP esto quiere decir: la mayor parte de las **consultas** se pueden servir hoy reutilizando `src/lib/datos/**`; la mayor parte de las **operaciones** se pueden hacer llamando las mismas `fn_*` (la regla no se duplica), pero hoy habría que copiar validación de forma, traducción de errores y, en ingreso y salidas, la secuencia de pasos.

---

## 6. Plan de reordenamiento propuesto

No se ejecutó nada. Orden por prioridad: primero lo que evita que el problema crezca mientras la app se construye, luego lo que un MCP necesita primero (consultas, programar cirugía, pendientes), al final lo que requiere decisiones del dueño.

Costos: **chico** = horas a un día, sin migración; **mediano** = varios días, puede llevar migración y pruebas; **grande** = semanas o decisión de diseño con varias piezas.

| # | Cambio | Por qué | Costo |
|---|---|---|---|
| 1 | **Fijar la regla de capas y vigilarla con un script** (`scripts/verificar-capas.mjs`, junto a los otros `verificar-*`): (a) prohibido `.from(`/`.rpc(` en `src/app/**` y `src/componentes/**` salvo una lista congelada que solo puede bajar; (b) prohibido que `src/lib/**` importe de `src/app/**` o `src/componentes/**`; (c) toda función nueva de negocio en `src/lib` recibe `cliente` como primer parámetro y no importa `next/*`. Mismo estilo que `scripts/verificar-aislamiento.mjs` | Que todo lo nuevo nazca reutilizable sin parar el trabajo | Chico |
| 2 | **Casos de uso de Quirófano en forma `(cliente, datos) → Resultado`.** Por cada archivo `"use server"` de `src/lib/servidor/quirofano/` (15 con base), sacar la validación de forma + RPC + traducción de error a `src/lib/datos/quirofano/<tema>.ts` y dejar la acción como envoltorio de 3 líneas (obtener cliente con cookies, llamar, refrescar). Empezar por `programar.ts` y `cierre.ts` | «Programar cirugía» y «suspender/reprogramar» son operaciones que el MCP pidió | Mediano (mecánico, ~90 funciones; la regla ya está en SQL) |
| 3 | **Orquestación del ingreso y de las salidas a `src/lib`.** Mover `planDeIngreso` y la lógica sin React de `src/componentes/censo/ingreso/flujo-ingreso.ts` y de `src/componentes/censo/salidas/flujo-salidas.ts` a `src/lib/dominio/censo/`; mover la secuencia de `confirmarIngreso` (pasos posteriores, `claveAccion`, consultas de idempotencia) y `conSinCirugia` a funciones de `src/lib/datos/censo/` que reciban `cliente`. Llevar la regla «complemento diagnóstico obligatorio» a `fn_ingresar_paciente` con una migración (si las capturas viejas lo permiten; pregunta para el dueño) | Ingresar y egresar son las operaciones más delicadas; hoy un llamador externo dejaría el ingreso incompleto | Mediano |
| 4 | **Jefatura: escrituras por función.** Pasar a `src/lib/datos/jefatura.ts` las 27 acciones de `src/app/(personal)/jefatura/acciones.ts`; idealmente, las que hacen varios pasos (`guardarDias`, `guardarConfiguracion`, `editarPersona`, `cambiarActivo` con reorden del rol) a funciones SQL `fn_*` atómicas, como ya son las de guardias | Hoy hacen leer-calcular-escribir en TS en dos o tres viajes, sin transacción | Mediano (a `lib`) / Grande (a SQL con pruebas de dos unidades) |
| 5 | **Lectores reutilizables.** Pasar a `src/lib/datos/` con firma `(cliente, …)` los lectores de `src/app/(personal)/jefatura/datos.ts` (guardias, rol, plantilla, configuración, turnos, avisos) y los de `accesos/datos.ts`, `colegiada/datos.ts`, `configuracion/**/datos.ts`; reemplazar las 11 consultas en línea de `page.tsx` por funciones de `lib` | «Guardias» y «plantilla» son consultas que el MCP pidió y hoy dependen de cookies | Chico a mediano |
| 6 | **Consultas que faltan para el MCP.** Crear `app.ingresos_del_periodo(desde, hasta)` (y las que el dueño quiera: egresos, cirugías realizadas por periodo) filtrando por `app.servicio_id()`, con prueba SQL de dos unidades, y su envoltorio en `src/lib/datos/` | «Ingresos por periodo» no existe hoy | Mediano |
| 7 | **Un solo contrato de resultado y errores.** Un tipo `Resultado<T>` y una función que traduzca códigos de Postgres a códigos de dominio (`sin_permiso`, `conflicto`, `no_existe`, `datos`, `regla`, `sin_nombre`), en `src/lib/datos/errores.ts`, usada por piso, Quirófano y jefatura | El MCP necesita errores uniformes; hoy hay 4–5 formas | Chico a mediano |
| 8 | **Quitar dependencias de `lib` hacia `componentes`.** Mover `ordenarFilas` de `src/componentes/ui/tabla-orden` a `src/lib/dominio/`; mover a `src/lib` los tipos de icono que usa la navegación; mover `src/componentes/censo/adjuntos-acciones.ts` y `src/componentes/navegacion/ventana-entrega-accion.ts` junto a las demás acciones | Que `src/lib` se pueda importar desde otro proceso sin arrastrar React | Chico |
| 9 | **Reglas espejo.** Para las 28 reglas TS que copian SQL: preferir que la base devuelva el veredicto en la lectura (como `puede_anular`), y para las que deban quedarse, una prueba de paridad con casos compartidos | Evita que la pantalla y la base se contradigan | Mediano, continuo |
| 10 | **Identidad del servidor MCP** (ver 6.1). Decidir el modelo, y luego construir lo mínimo: credencial, ámbito y qué operaciones se permiten | Sin esto el MCP no puede llamar nada sin romper las reglas del proyecto | Grande (decisión del dueño) |

Puntos 1, 2, 3 y 7 pueden hacerse mientras se construye, bloque por bloque, sin cambiar el comportamiento de la app.

### 6.1 Opciones de autenticación para el servidor MCP

Restricciones del proyecto que aplican (CLAUDE.md): la clave secreta solo dentro de `src/lib/servidor/privilegiado/`; la unidad y el servicio nunca vienen del cliente; sin `delete` desde la app; nada de integración con sistemas del IMSS; listo para varias unidades. No se decide aquí; se describen opciones.

| Opción | Cómo sería | A favor | En contra / preguntas |
|---|---|---|---|
| **A. Sesión de usuario, como un dispositivo más** | El jefe crea un enlace o QR para «asistente»; el MCP lo canjea y guarda la sesión de Supabase (token y refresco) de un ámbito nuevo, con persona declarada. El MCP llama `src/lib/datos/**` con ese cliente | Reutiliza RLS, `exigir_captura` y bitácora sin copiar reglas; el servicio sale de la sesión | Hay que crear el ámbito y decidir qué puede capturar; las acciones quedan a nombre de una persona real; el refresco de la sesión fuera del navegador no está resuelto hoy en el repo |
| **B. Sesión del jefe con su cuenta** | El MCP usa la cuenta con contraseña del jefe | Sin ámbito nuevo | `app.jefe()` exige segundo factor con passkey en las últimas 12 h; un proceso sin navegador no puede hacerlo tal cual. Riesgo alto si se filtra la credencial |
| **C. MCP dentro de la propia app Next** | Un route handler (por ejemplo `/api/mcp`) que usa el cliente con cookies o con un token que el usuario autoriza | Mismo despliegue, mismo código | Requiere un flujo de autorización para clientes de IA (tipo OAuth) que hoy no existe en el repo; no pude determinar si la versión de Supabase Auth usada lo ofrece |
| **D. Rol de base propio, como el worker** | Rol Postgres dedicado (como `trabajador_mensajes`) que solo puede ejecutar funciones `app.mcp_*` nuevas, con el servicio fijado del lado de la base (al estilo de `app.servicio_de_tarea()`) | Superficie pequeña y auditable; precedente en `worker/` | Hay que escribir una función SQL por herramienta y decidir cómo se fija el servicio sin que venga del cliente; no sabe «quién» es la persona salvo que se modele |
| **E. Clave secreta** | El MCP usa la clave de servicio | — | **No compatible** con las reglas: salta la RLS y obligaría a copiar todos los permisos en TypeScript. No recomendable |

Cualquiera que se elija: las herramientas del MCP no deben exponer borrados (la app usa bajas lógicas con `anulado_en`), deben pasar por las mismas `fn_*` y deben mostrar al usuario los errores de la base tal cual.

---

## 7. Lo que no se pudo determinar

- El estado final real de políticas y permisos en una base viva (las cifras salen de leer migraciones).
- Si `src/tipos/bd.ts` está al día con la última migración (no se ejecutó `npm run tipos:bd:verificar`).
- El nombre exacto de la función SQL detrás de `marcarAltaDemorada`.
- Si la versión de Supabase Auth en uso permite un flujo de autorización para clientes externos (opción C de 6.1).
- Si las capturas viejas impiden llevar a la base la regla del complemento diagnóstico (punto 3 del plan).
- El protocolo interno de las acciones de servidor en Next 16 (no se consultó `node_modules/next/dist/docs/`).
