# F1 · Adjuntos en staging, guardado mudo en el iPhone y «no tiene huella registrada»

Rama `f1-adjuntos-staging`, desde `origin/foundation` (11f1107). Commits locales, sin push. Migración nueva: `0102_privilegios_explicitos_servidor.sql`.

En este reporte, **demostrado** quiere decir reproducido aquí con el mismo error, y que la prueba falla antes del arreglo y pasa después. **Inferido** quiere decir que es coherente con los datos, pero no se pudo comprobar en staging ni en un iPhone real.

## A. Computadora del jefe: «falta un permiso… (ref.: confirmacion · 42501)»

### Causa (demostrada)

Los Logs de Vercel traen la línea `[adjuntos] falló confirmacion (42501): No se pudo leer el archivo: permission denied for table archivos`. El texto «No se pudo leer el archivo» sale en dos lecturas de `public.archivos` durante la confirmación:

1. **`confirmarSubida`** (`src/lib/servidor/archivos.ts`) lee con el cliente de la **sesión** (rol `authenticated`). Ese rol sí tiene el permiso: `grant select on public.archivos to authenticated` está en 0018 y sale igual en local y en una base sin privilegios por omisión.
2. **`confirmarArchivoSubido`** (`src/lib/servidor/privilegiado/archivos.ts`) lee `bucket` y `ruta` con `clientePrivilegiado()`. Ese cliente se crea con la clave secreta, sin cookies y sin el JWT del usuario (`persistSession: false`), así que PostgREST usa el rol `service_role`. **Ninguna migración le daba a `service_role` el `SELECT` sobre `archivos`.**
   - En local lo recibía implícito: los privilegios por omisión del stack local dan `INSERT, SELECT, UPDATE` a `service_role` sobre todo lo que `postgres` crea en `public`.
   - 0015 solo le quitó borrar.
   - El proyecto hospedado no da esos privilegios por omisión.

La reproducción en local, con la clave secreta contra PostgREST, da exactamente la misma respuesta:

```
revoke all on all tables in schema public from service_role;   -- como la nube
GET /rest/v1/archivos?select=bucket,ruta&id=eq.…  (apikey y Authorization: sb_secret)
→ {"code":"42501","message":"permission denied for table archivos",
   "hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.archivos TO service_role;"}
```

Con `grant select (id, bucket, ruta) on public.archivos to service_role` la misma petición responde `[]`.

### Lo que se descartó, punto por punto

- **(a) Quién ejecuta la RPC.** El cliente privilegiado no lleva el JWT del usuario. El rol es `service_role`, que es justo el que no tenía el permiso.
- **(b) `grant execute` y `usage` del esquema `app` a `service_role`.** Explícitos en 0001 y en cada migración, y vigilados por la lista blanca de 999. `/instalar` (`app.primer_arranque`) funcionó en staging con esa misma clave.
- **(c) El `select` sobre `storage.objects` dentro de `fn_confirmar_archivo`.** El error ocurre **antes** de llamar a la función, al leer la tabla en el servidor. El mensaje no es el de la RPC (`fn_confirmar_archivo falló: …`).
- **(d) y (e) El `update` de `archivos`, sus disparadores y la auditoría.** Ni se alcanzaron, por la misma razón.

### Auditoría de lo que usa la clave de servicio (y de `anon` y `authenticated`)

Revisé todo lo que corre con la clave de servicio: `src/lib/servidor/privilegiado/*` (acceso y canje, enlaces, intentos, retos y passkeys, instalación y ligado de cuenta, primer arranque, recuperación del jefe, archivos) y `scripts/instalar-cuenta.mjs`.

- **Funciones (RPC):** las 22 que llama el servidor son `security definer` y tienen `grant execute` explícito. Comprobado contra el catálogo.
- **Auth (cuentas) y Storage:** no dependen de privilegios de `public`.
- **El worker:** usa su propio rol `trabajador_mensajes`, con grants explícitos.
- **Lo único que dependía de privilegios implícitos:** `public.archivos` (lectura de `id`, `bucket`, `ruta`) en `privilegiado/archivos.ts`.
- **`anon` y `authenticated`:** comparé tabla por tabla los privilegios en el Supabase local contra una base Postgres sin privilegios por omisión (la de `bd:todo`). Para esos dos roles son **idénticos**: no dependían de nada implícito, porque 0015 ya quitó los privilegios por omisión y cada tabla concede lo suyo.
  - `service_role` tenía `INSERT, SELECT, UPDATE` implícitos en las 42 tablas y vistas de `public`. Ninguno se usaba salvo `archivos`.
  - Las funciones de la app que `service_role` ejecuta y que son de seguridad *invoker* (catálogos, semáforo, camas) solo las llaman funciones *definer* o las pruebas; la app no las llama con esa clave.

### Arreglo

**`0102_privilegios_explicitos_servidor.sql`**:

- quita a `service_role` todo privilegio de tabla y secuencia en `public`, junto con los privilegios por omisión que se los daban;
- concede solo `select (id, bucket, ruta) on public.archivos`.

En la nube no cambia nada de lo que se usa y agrega lo que faltaba. En local, el stack queda **igual que la nube**.

**Guarda 16 en `supabase/tests/999_guardas_globales.sql`**:

- falla si el rol que corre las migraciones tiene privilegios por omisión en `public` para `anon`, `authenticated` o `service_role`;
- falla si `service_role` tiene cualquier privilegio fuera de su lista blanca, revisada columna por columna;
- falla si a `service_role` le falta lo que el servidor usa.

Corre en `bd:todo` (Postgres simple) y en `supabase:probar` (Supabase local).

**Pruebas E2E.** Antes sembraban con la clave de servicio, y por eso nunca vieron el defecto. Ahora:

- siembran con un rol **solo local**, `pruebas_e2e` (`supabase/local/rol_pruebas_e2e.sql`, fuera de migraciones), con un JWT firmado con el secreto local;
- lo aplican `scripts/supabase-local.sh` (`arrancar`, `reiniciar` y `rol-pruebas`) y `scripts/e2e-primer-arranque.sh`;
- la app conserva la clave de servicio con los privilegios de la nube;
- Auth y Storage de las pruebas siguen con la clave de servicio, porque no dependen de `public`;
- `.env.local` recibe `SUPABASE_JWT_SECRET`, el secreto de desarrollo del stack local; no se versiona.

## B. iPhone: tocar Guardar, aparece y desaparece la carga, y no pasa nada

### Causa 1 (demostrada en el teléfono emulado)

En la tarjeta «Agregar estudio», el aviso de error va **al final**, debajo de la vista previa (que mide hasta el 45 % del alto), del tipo de estudio y de la descripción. En el teléfono queda **fuera de la pantalla**. La barra de progreso aparece y desaparece y el error ya está ahí, pero no se ve.

En el e2e, con la misma falla de staging (se quita el grant de 0102) y un teléfono emulado, el aviso «ref.: confirmacion · 42501» **existe con proporción visible 0** (`toBeInViewport` falla). El médico usa la misma confirmación que el jefe, así que es casi seguro el mismo 42501; eso es inferido.

### Causa 2 (demostrada)

El proxy respondía con **303 también a las acciones del servidor**. Por ejemplo, si la sesión estaba bloqueada (15 min sin uso mientras se toma la foto), mandaba a `/desbloquear`. El navegador sigue la redirección y la acción recibe otra página en vez de su respuesta. Según el caso, sale «This page couldn't load» o el guardado no dice nada útil.

### Arreglo

- **El error se trae a la vista** (`scrollIntoView` al aparecer o cambiar). Todo fallo, incluidas las excepciones inesperadas, muestra el paso y el código (`ref.: reserva|subida|confirmacion · código`). Lo capturado se conserva y «Reintentar» sigue desde el paso que falló.
- **El proxy nunca redirige una acción del servidor** (POST con `Next-Action`): la deja correr y solo controla las cookies. Cada acción valida la sesión y lo dice («Tu sesión terminó», sin permiso…). La base sigue siendo la barrera real.

### Pruebas

- **`e2e/apoyo/primer-arranque-piso.ts`**, dentro de `npm run e2e:primer-arranque`:
  - Chromium Pixel con passkey y **WebKit iPhone 15 con PIN**;
  - se quita el grant de 0102, se toca Guardar y el aviso con «ref.: confirmacion · 42501» debe estar **visible en la pantalla**, con la foto conservada;
  - se devuelve el grant y «Reintentar» guarda.
  - WebKit no tiene autenticador virtual, así que el PIN se prueba en WebKit y la passkey en Chromium.
- **`e2e/censo-adjuntos.spec.ts`**, «guardar con la sesión ya bloqueada»: dice «Tu sesión terminó», a la vista, conserva la foto y la pantalla no se rompe.
- Las dos fallaban antes del arreglo (comprobado con el proxy anterior compilado).

## C. «Este dispositivo no tiene huella registrada» en un teléfono que sí la tenía

### Cuándo sale

En `opcionesDesbloqueo` (`src/lib/servidor/passkeys.ts`), cuando **la sesión de esa petición** no tiene ninguna passkey vigente. La passkey del teléfono personal queda ligada a la **sesión** (el usuario anónimo) que se creó al abrir el enlace, no a la persona.

**Volver a abrir el enlace en el mismo teléfono** crea una sesión nueva y cierra la anterior (`/e/[token]` con `reemplaza`). Eso pasa al abrir otra pestaña, el mensaje o la nota otra vez, o cuando el navegador lo reabre. La passkey se queda con la sesión que se cerró.

Una pestaña que seguía mostrando «Desbloquear» de la sesión vieja manda la acción con la cookie de la sesión nueva:

- **si la persona tiene PIN**, la sesión nueva no se manda a «proteger», la acción corre y responde «no tiene huella registrada» (el mensaje de Ángel);
- **sin PIN**, el proxy redirigía la acción a `/proteger` y la pantalla quedaba en «This page couldn't load».

**Demostrado** sin PIN (e2e). Que Ángel reabriera el enlace es **inferido** por los síntomas («en ocasiones», «el mismo dispositivo»). No se descarta que lo cierre el navegador: Chrome en iOS conserva las cookies, pero abrir el enlace desde otra app siempre crea una sesión nueva.

### Lo que no es la causa

- **rpId y alias contra URL única.** Darían «No se pudo confirmar» al verificar la firma, no este texto.
- **La passkey del jefe por QR (entre dispositivos).** Es de la cuenta, y su mensaje es otro: «Tu cuenta aún no tiene huella registrada».
- **La sesión de 12 h del jefe.** No interviene.

### Arreglo

- **Nuevo texto** (`src/lib/acceso/mensajes-passkey.ts`): «Este teléfono abrió tu enlace otra vez y empezó una sesión nueva; la huella o cara anterior quedó con la sesión que se cerró.»
- Con ese resultado, la pantalla **recarga completa**. El proxy y la página llevan a lo que la sesión nueva sí tiene: su PIN, proteger el teléfono otra vez o, si no está bloqueada, a donde iba.
- Junto con el arreglo del proxy, la pestaña vieja ya no se rompe.

### Prueba

En `e2e/acceso-seguridad.spec.ts`, «enlace reabierto en el mismo teléfono»:

- passkey registrada;
- sesión bloqueada y pestaña en «Desbloquear»;
- otra pestaña reabre el enlace;
- tocar «Desbloquear» en la vieja lleva a `/proteger`, sin «no tiene huella registrada».

Fallaba antes del arreglo.

### Comportamiento esperado que conviene decidir

Cada vez que se reabre el enlace en el mismo teléfono se pierde la passkey de la sesión anterior. En el iPhone además queda otra passkey en el llavero.

## Verificación

Todo corrió contra mi Supabase local propio (`gd-prueba1`, puertos 55620–55622), ya detenido, y Postgres 16 simple (`BD_LOCAL=prueba1`).

- `npm run lint`: sin errores ni avisos.
- `npm run tipos`: sin errores.
- `npm run formato:verificar`: sin diferencias.
- `npm run verificar`: migraciones en orden, frontera limpia y sin secretos.
- `npm run pruebas` (`vitest --maxWorkers=3`): 46 archivos, **519 pasaron**.
- `npm run build`: correcto.
- `BD_LOCAL=prueba1 npm run bd:todo`: **35 de 35** baterías y guiones pasaron, con la guarda 16 nueva.
- `supabase:probar` sobre el Supabase local recién reiniciado con 0102: **35 de 35** pasaron.
  - Si se corre justo después de `e2e:primer-arranque`, 3 baterías fallan por datos que deja esa e2e, como la cuenta `duenio@ejemplo.test`. Eso no cambió con esta rama: con la base reiniciada pasan todas.
- `src/tipos/bd.ts`: lo generado desde la base local con 0102 coincide; 0102 no cambia firmas.
- **E2E completos** (`npx playwright test --workers=3`): **109 pasaron, 19 omitidos, 1 falló**: `lector-configurando` «con la red lenta…».
  - Ese falló por tiempo (OCR con 3 trabajadores en paralelo). Repetido solo, sus **3 pruebas pasaron**. No toca nada de esta rama.
- **`npm run e2e:primer-arranque`**: **6 pasaron, 2 omitidos**. Incluye el piso en Chromium con passkey y WebKit-iPhone con PIN: falla de confirmación visible, «Reintentar», estudio, documento y orientación.
- **Pruebas nuevas que fallaban antes del arreglo** (comprobado con el proxy anterior compilado):
  - «guardar con la sesión ya bloqueada»;
  - «enlace reabierto en el mismo teléfono».

  Además, «ref.: confirmacion · 42501 visible» fallaba antes del arreglo de visibilidad (proporción visible 0).

No corrí:

- ninguna prueba contra staging ni en un iPhone real (no tengo acceso);
- WebKit con passkey (Playwright no ofrece autenticador virtual en WebKit);
- `pruebas:worker` (no toqué el worker).

## Requiere decisión

1. **Confirmar en staging antes de desplegar** (una consulta corta, de solo lectura, en el SQL Editor):

   ```sql
   select has_table_privilege('service_role', 'public.archivos', 'select');
   ```

   Antes de 0102 debe salir `false` (la causa). Después de desplegar, `has_column_privilege('service_role', 'public.archivos', 'bucket', 'select')` debe salir `true`.
   - En Vercel, buscar después de un intento: `[adjuntos] falló`. No debe aparecer.
2. **0102 quita en staging cualquier privilegio de tabla que `service_role` tenga en `public`**, como los «custom grants» que se veían en el panel. La auditoría dice que la app no usa ninguno más. Si alguien usa la clave secreta a mano desde el panel o desde scripts para leer tablas, dejará de poder: tendría que hacerlo como `postgres` en el SQL Editor.
3. **Passkey del teléfono por sesión.** ¿Pasar la passkey de la sesión reemplazada a la nueva cuando el mismo teléfono reabre su enlace, o prefieres que reabrir el enlace obligue a registrarla de nuevo? Lo segundo es lo actual, ahora con mensaje claro. Pasarla requiere una migración y revisar la seguridad: el canje no prueba que sea el mismo aparato.
4. **Probar en el iPhone de Ángel** tras desplegar:
   - un estudio y un documento con el enlace del médico;
   - un estudio con la cuenta del jefe;
   - dejar bloquear el teléfono con la tarjeta abierta y tocar Guardar (debe decir «Tu sesión terminó»).
