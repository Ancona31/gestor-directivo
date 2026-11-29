# F1 · Primer arranque y prueba de humo

Rama `f1-primer-arranque`: un solo commit sobre `foundation`, con foundation ya integrada (pantallas-4 con 0090 y el arreglo de acceso, que se queda como está en foundation). Migración nueva: `0091_primer_arranque.sql`, después de la 0090 ya aplicada en staging. Antes era 0084. Commit local, sin push.

Procedimiento para el dueño: `docs/operacion/primer-arranque.md`.

## Qué resuelve

Staging no tiene unidad, servicio ni cuenta de jefe, porque la semilla es solo local. Además, `scripts/instalar-cuenta.mjs` necesita la clave de servicio, que no está en el contenedor; y correrlo en GitHub Actions publicaría el enlace en registros públicos. Ahora el dueño instala desde el navegador, con un código que solo él conoce.

## Qué quedó

- **`/instalar`** (`src/app/(publico)/instalar/`) existe solo con las tres condiciones a la vez:
  1. `INSTALACION_CODIGO` puesta, de 24 caracteres o más;
  2. el código tecleado coincide;
  3. la base no tiene ninguna cuenta ligada a personal.
- **404 de verdad, decidido en el proxy.**
  - El proxy hace un *rewrite* a una ruta inexistente: sin la variable, sin consultar la base; o con `app.hay_cuenta_ligada()`.
  - Se decide en el proxy porque la página va en streaming y su `notFound()` ya no puede cambiar el código HTTP.
  - La página y la acción vuelven a comprobarlo.
- **Acción** (`src/lib/servidor/primer-arranque.ts`):
  - El freno cuenta todos los intentos, antes de mirar el código: 5 cada 15 min por IP y 30 por hora globales, con la tabla de intentos que ya existía.
  - La comparación es en tiempo constante (`timingSafeEqual` sobre SHA-256, `src/lib/acceso/primer-arranque.ts`).
  - Los datos se validan con reglas puras (`reglas-primer-arranque.ts`), que también usa el formulario.
  - Los mensajes son genéricos. No se registra nada: ni el código, ni el correo, ni la contraseña.
- **Con la clave de servicio**, solo en `src/lib/servidor/privilegiado/primer-arranque.ts`:
  - `auth.admin.createUser({ email_confirm: true })` crea la cuenta **ya confirmada**, sin correo; "Confirm email" de staging no estorba.
  - Después llama a `app.primer_arranque`.
  - Si la base lo rechaza, borra esa cuenta de Auth recién creada para no dejar una huérfana.
  - Al terminar inicia la sesión y lleva a `/entrar/segundo-factor`, el flujo de passkey que ya existía.
- **`app.primer_arranque`** (0091, solo `service_role`), en una transacción:
  - Toma `pg_advisory_xact_lock`: dos instalaciones simultáneas no pasan ambas.
  - Vuelve a comprobar que no haya ninguna cuenta y valida los datos.
  - Crea la unidad (`America/Merida`), el servicio con su clave, la configuración de fábrica y el jefe titular con `requiere_segundo_factor`.
  - Registra el evento `primer_arranque`. Unidad, servicio y personal quedan en `auditoria.cambios`.
- **`/api/salud`** ahora informa `supabase: ok | fallo | sin_configurar`.
  - Llama a `app.salud()` con la clave publicable. Esa función solo devuelve `true`.
  - Siempre responde 200, porque Playwright la usa para saber si el servidor está listo.
- **`npm run humo -- <url>`** (`scripts/humo.mjs`), sin credenciales, comprueba:
  - que la portada responde;
  - que `/api/salud` dice `ok` y `supabase ok`;
  - que `/hoy` sin sesión manda con 303 a `/sin-acceso`.

  Sale con 1 si algo falla. Probado contra el servidor local: con el servidor en marcha todo da ✓, y contra un puerto sin servidor todo da ✗.
- **`docs/operacion/primer-arranque.md`** explica la dirección estable de la rama en Vercel (alias `…-git-develop-….vercel.app`), los valores de `WEBAUTHN_RP_ID` y `WEBAUTHN_ORIGENES` para ese alias, que las variables van en Preview y que piden Redeploy.
- **`.env.example`** documenta `INSTALACION_CODIGO`, `RECUPERACION_CODIGO`, `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGENES` y `RECUPERACION_POR_CORREO`.

## Recuperación de emergencia del jefe titular (`/recuperar-jefe`)

Sirve si el dueño pierde su contraseña o su passkey, sin la clave de servicio fuera de Vercel.

- **Disponibilidad.** Solo existe con `RECUPERACION_CODIGO` (24 caracteres o más), con un jefe titular con cuenta y si ese código no se ha usado. Si no, el proxy responde 404.
- **Protecciones**, las mismas que `/instalar`: tiempo constante, freno por IP y global, mensajes genéricos y nada sensible en registros.
- **`app.recuperar_jefe(huella, correo)`** (0091, solo `service_role`), con candado:
  - consume el código: su huella SHA-256 va a `privado.recuperaciones_usadas`, que es lo que lo hace de un solo uso;
  - busca al jefe titular por su correo;
  - revoca todas sus passkeys y anula los segundos factores ya dados (`verificado_en = -infinity`);
  - registra `recuperacion_jefe` en `eventos_acceso` y deja un aviso al jefe que se ve en Jefatura › Avisos.
- **Después**, el servidor pone la contraseña nueva (Auth admin), inicia la sesión y lleva a registrar una passkey nueva.
- Un correo equivocado no gasta el código.
- Solo restablece la cuenta del jefe titular. No crea nada ni toca otras cuentas.
- Si la contraseña no se pudiera guardar después de consumir el código, hay que poner un código nuevo. Está documentado.

## Pruebas

- **Unitarias** (`src/lib/acceso/primer-arranque.test.ts`): código apagado si falta o es corto; coincidencia exacta; clave del servicio; validación de cada dato.
- **SQL de la recuperación** (en el mismo `091`): no disponible sin titular; un correo ajeno no gasta el código; la recuperación revoca passkeys, anula segundos factores, deja evento y aviso; el código es de un solo uso.
- **SQL** (`supabase/tests/091_primer_arranque.sql`):
  - permisos (`primer_arranque` y `hay_cuenta_ligada` solo para el servidor; `salud` para todos e invoker);
  - datos inválidos, cuenta anónima o inexistente, sin dejar rastro;
  - la instalación correcta con su bitácora;
  - un segundo arranque rechazado.
- **999:** `app.salud()` es la única excepción explícita a "nada ejecutable por anon". La guarda exige que siga siendo invoker y que solo devuelva un boolean.
- **e2e** (`e2e/primer-arranque.spec.ts`):
  - En la corrida normal: `/instalar` da 404 sin la variable, y `/api/salud` da `supabase: ok`.
  - Con `npm run e2e:primer-arranque`, que reinicia la base local para dejarla vacía y genera el código al azar:
    - un código malo da el rechazo genérico 5 veces; luego el freno corta incluso el código correcto, sin crear nada;
    - el código correcto crea todo, registra la passkey con el autenticador virtual y entra a Jefatura. La base confirma zona, clave, segundo factor y correo confirmado;
    - después, `/instalar` da 404 con el código todavía puesto;
    - la recuperación: un código malo y un correo ajeno dan el rechazo genérico, sin gastar el código; el correcto lleva a registrar una passkey nueva, queda una sola vigente y el aviso aparece en Jefatura; luego `/recuperar-jefe` da 404.
  - En la corrida normal, `/recuperar-jefe` da 404 sin la variable.

## Verificación

| Paso | Resultado |
|---|---|
| lint · tipos | sin errores |
| pruebas unitarias | 479 pasan |
| `BASE_REF=foundation npm run verificar` | limpio |
| `bd:todo` ×2 | en verde las dos veces |
| semilla | local (con y sin `ENLACES=1`) y en el Supabase propio |
| build | compila |
| e2e completo, 1 worker | 102 pasan, 16 omitidas (las de capturas y las 4 del modo con código, que van aparte) |
| `npm run e2e:primer-arranque` | 5 pasan (instalación y recuperación) |

## Requiere decisión

Para cada punto se tomó un supuesto conservador:

1. **Condición "no hay cuenta":** cuenta cualquier persona con cuenta ligada, no solo un jefe titular.
2. **Freno:** 5 intentos cada 15 min por IP y 30 por hora globales. El global puede bloquear al dueño una hora si alguien prueba códigos desde muchas IP; está pensado así a propósito.
3. **Recuperación (construida):** solo cubre al jefe titular. Para un suplente, el titular le crea un enlace nuevo desde la ficha.
