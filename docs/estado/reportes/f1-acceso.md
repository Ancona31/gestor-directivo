# F1 · Acceso del personal (dispositivos, bloqueo, PIN, piso, cuenta del jefe)

Rama `f1-acceso`, creada desde `foundation`. Manda `docs/decisiones/2026-11-30-acceso.md`. Datos 100 % ficticios. Migraciones `0080`–`0083`. Commits locales; no se empujó ni se fusionó.

Commits: `f68b847` (base), `27ce368` (servidor y pantallas), `e44cee4` (arreglo de compilación), `1f5d7e9` (e2e y ajustes).

## 1. Qué quedó

### Base de datos

- **0080 · dispositivos, bloqueo y rotantes**
  - Parámetros por servicio en `configuracion_servicio.banderas` (`app.parametro_acceso`). Valores por omisión:
    - `dispositivos_por_persona` 2;
    - `bloqueo_personal_min` 15;
    - `bloqueo_piso_min` 3;
    - `sesion_inactiva_dias` 30;
    - `rafaga_cambios` 60 y `rafaga_minutos` 10.
  - **El bloqueo vale en el servidor.**
    - `app.estado_de_sesion` responde `vigente`, `bloqueada` o `cerrada`.
    - `app.sesion()` solo devuelve sesiones vigentes. Con eso, una sesión bloqueada no lee ni escribe nada protegido por RLS: no es una cortina del cliente.
    - La actividad se guarda en `privado.actividad_sesiones`.
    - `app.fn_marcar_actividad` nunca despierta una sesión bloqueada.
  - **Máximo de dispositivos.**
    - El canje toma `for no key update` del enlace.
    - Al llegar al máximo el enlace queda `agotado_en` y ya no abre, aunque luego se cierre un dispositivo. Vuelve a servir solo si el jefe lo regenera.
    - Reabrir el enlace en el mismo navegador (`reemplaza`) no cuenta como dispositivo nuevo.
  - **Aviso de dispositivo nuevo**, en `notificaciones` y en `eventos_acceso`:
    - al jefe, con el nombre y "Dispositivo n de 2";
    - a la persona: "¿No fuiste tú? Cierra ese dispositivo".
    - `app.fn_cerrar_mi_dispositivo` cierra solo dispositivos propios.
  - **Cierre por inactividad:** tras 30 días sin entrar la sesión cuenta como `cerrada`, y `app.mantener_accesos()` la revoca.
  - **Rotantes.**
    - `personal.acceso_hasta` es el último día con acceso. Al día siguiente su sesión cuenta como cerrada y el canje falla.
    - `mantener_accesos()` revoca enlace y sesiones y avisa al jefe 7 días antes, sin repetir el aviso.
  - **Computadora del piso.**
    - Enlace del servicio con `para_piso`, que crea una sesión `compartida`.
    - Está bloqueada mientras nadie la desbloquea con nombre y PIN, y se vuelve a bloquear a los 3 minutos sin uso.
    - `app.fn_bloquear_ahora` ("Terminar" o "Bloquear ahora") borra el nombre elegido.
    - `declarar_personal` rechaza las sesiones compartidas y las no vigentes.
  - `public.eventos_acceso`: bitácora de acceso, solo de inserción, que lee el jefe.
- **0081 · PIN y passkeys**
  - **PIN guardado con seguridad.**
    - Va en `privado.pines` con `crypt(pin, gen_salt('bf', 10))`.
    - Nunca se guarda en claro ni pasa por la bitácora: `privado` no se audita y las funciones no registran el valor.
  - **Comprobación.**
    - `app.verificar_pin(persona, sesión, pin)` siempre recibe la persona elegida.
    - Responde `ok`, `incorrecto`, `bloqueado` o `sin_pin`. Dos personas pueden tener el mismo PIN y nunca se dice si un PIN "existe".
    - A los 5 fallos bloquea esa persona en ese equipo 10 minutos. Lo hace con candado de fila en `privado.pin_intentos` y avisa al jefe una sola vez.
  - **Lo que hace la persona.**
    - `fn_definir_pin` solo funciona desde su dispositivo personal desbloqueado.
    - `fn_desbloquear_con_pin` (respaldo) solo sirve si el dispositivo no tiene passkey.
    - `fn_desbloquear_piso(persona, pin)` desbloquea la computadora del piso.
  - **Lo que hace el jefe**, auditado en `eventos_acceso`:
    - `fn_desbloquear_pin`, que es inmediato;
    - `fn_restablecer_pin`, que deja `hash` nulo;
    - `pines_bloqueados()`.
  - **Passkeys.**
    - `privado.credenciales_webauthn` guarda la llave pública, el contador y los transportes, ligados a una sesión de dispositivo o a la cuenta (`auth_user_id`).
    - Los retos de un solo uso (5 min) van en `privado.retos_webauthn`.
    - Todo esto es solo para `service_role` y se llama desde `src/lib/servidor/privilegiado/credenciales.ts`.
    - No se guarda nada biométrico: solo la llave pública que entrega el autenticador.
- **0082 · cuenta del jefe**
  - **Segundo factor obligatorio cuando `requiere_segundo_factor`.**
    - `app.jefe()` exige que la sesión de Auth (`session_id` del JWT) esté en `privado.segundo_factor_sesiones` y tenga menos de 12 h.
    - `app.marcar_segundo_factor` la agrega tras verificar la passkey.
  - **Jefe suplente.**
    - `public.suplencias_jefatura` guarda médico de base, desde y hasta.
    - Solo el titular la crea o anula. Es auditada y no se borra: se anula.
    - En ese periodo `app.jefe()` lo reconoce con su propia cuenta, y todo queda a su nombre.
  - **Instalación de cuenta.**
    - `privado.instalaciones_cuenta` guarda un token de un solo uso de 72 h; solo se guarda su hash.
    - `crear_instalacion_cuenta`, `consumir_instalacion_cuenta`, `instalacion_vigente` y `ligar_cuenta` son solo para `service_role`. `ligar_cuenta` activa `requiere_segundo_factor`.
    - `fn_puede_instalar_suplente` es para el titular.
- **0083 · avisos automáticos**
  - **Ráfaga de cambios.**
    - Es un disparador sobre `auditoria.cambios`, por sesión de dispositivo personal o de quirófano: 60 cambios en 10 minutos, con un aviso por ventana.
    - No cuentan los cambios en notificaciones, sesiones ni enlaces.
  - **Paciente egresado por alta:** aviso con el dato mínimo, "Alta del paciente de la cama X", sin nombre ni diagnóstico.
  - **Tarea diaria:** `pg_cron` corre `mantener_accesos` a las 06:05 UTC (00:05 de Mérida). Si la extensión no existe (Postgres local de pruebas) solo avisa y no falla.
  - Nada sale por canales externos.
- Todas las tablas nuevas de `public` tienen RLS activo y forzado, y no tienen delete. `999_guardas_globales` tiene las funciones nuevas en la lista blanca; `eventos_acceso` queda exenta de auditoría porque ella misma es bitácora.

### Servidor y pantallas

- **Proxy, `exigirSesion` y `exigirCaptura`** (`src/proxy.ts`, `exigir-sesion.ts`, `exigir-captura.ts`):
  - una sesión bloqueada va a `/desbloquear?siguiente=…`;
  - una cerrada sale a `/sin-acceso`;
  - un dispositivo personal recién dado de alta, sin passkey ni PIN, va a `/proteger`;
  - jefatura sin segundo factor va a `/entrar/segundo-factor` o a `/entrar/verificar`.
- **`/proteger`:** un toque en "Usar huella o cara" registra la passkey del dispositivo. `userVerification: required` y `authenticatorAttachment: platform`, con `@simplewebauthn/server` 14.1 y `@simplewebauthn/browser` 14.0. Si el equipo no admite passkey, se crea el PIN. Después se ofrece crear el PIN para el piso, con la opción "Ahora no".
- **`/desbloquear`:** huella o cara (un toque), o el PIN si el dispositivo no tiene passkey. En el piso, nombre (un toque) y PIN, con "No soy yo". Si la persona no tiene PIN, el mensaje dice cómo crearlo.
- **`/mi-acceso`:** crear o cambiar mi PIN, mis dispositivos con "Cerrar", y "Bloquear ahora".
- **Vigilante en el layout de `(personal)`.**
  - Latido a `/api/actividad`, como mucho cada 30 s.
  - Al vencer el tiempo hace navegación completa a `/desbloquear`, para que no quede nada de la pantalla anterior.
  - Muestra la alerta "Se registró un dispositivo nuevo con tu enlace", con "Fui yo" y "Cerrar ese dispositivo". Solo aparece en los dispositivos que ya estaban dentro antes que el nuevo.
  - En la computadora del piso, el botón "Terminar" siempre a la vista.
- **Cuenta del jefe.**
  - `/instalar/[token]`: correo y contraseña de al menos 10 caracteres. Si ya tenía cuenta, solo la contraseña nueva. Tiene freno de intentos.
  - `/entrar/segundo-factor` registra la passkey; `/entrar/verificar` la pide en cada entrada.
  - `scripts/instalar-cuenta.mjs` es el script de operador (§3).
  - **Recuperación por correo**:
    - Rutas: `/entrar/recuperar`, `/entrar/recuperar/confirmar` y `/entrar/recuperar/nueva`.
    - Están diseñadas y apagadas detrás de `RECUPERACION_POR_CORREO=1`; mientras tanto, la pantalla manda a pedir el enlace del operador.
    - Recuperar la contraseña no quita el segundo factor.
- **Jefatura.**
  - **Inicio:** lista "Avisos" con "Listo" para cada aviso: dispositivo nuevo, ráfaga, alta, PIN bloqueado y rotante por vencer.
  - **Ficha de la persona:**
    - el enlace "agotado" se ve como tal;
    - "Fin de rotación" para los residentes;
    - sección PIN con "Desbloquear PIN" (inmediato) y "Restablecer PIN…";
    - para los médicos de base, sección "Jefe suplente" con "Nombrar suplente…" (dos fechas), "Anular suplencia" y "Crear su cuenta" o "Enlace para contraseña nueva", que es un enlace de un solo uso.
  - **Alta de personal:** paso opcional "¿Hasta cuándo rota?" para residentes.
  - **Dispositivos:** "Crear enlace de la computadora del piso…". Crearlo saca a la anterior.
- Solo se usan componentes de `src/componentes/ui/`. Se agregó el ícono `candado` y la pregunta de tipo `fecha` en `Pregunta`.

### Punto 8 · residentes y médicos de base

Tienen los mismos permisos de captura; ya era así. `080_acceso.sql` lo deja probado: un residente y un médico de base hacen la misma captura y las dos quedan a su nombre.

## 2. Verificación

Todo en el contenedor compartido. El e2e corrió con un solo worker, nunca a la vez que mi build, contra mi Supabase propio (`gestor-f1-jefatura`, puertos 54421 y 54422).

| Paso | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` | sin errores |
| `npm run pruebas` | 36 archivos, 412 pruebas: todas pasan (nuevas: `src/lib/acceso/acceso.test.ts`) |
| `npm run build` | compila; 49 páginas |
| `BASE_REF=foundation npm run verificar` | migraciones en orden; frontera y secretos limpios |
| `BD_LOCAL=f1_jefatura npm run bd:todo` ×2 | las dos corridas en verde |
| semilla | sin enlaces y con `ENLACES=1` (local), y en el Supabase propio |
| `npm run e2e -- --workers=1` | 63 pasan; 5 omitidas (capturas, ya existían) |

Lo que prueba `bd:todo`:

- `080_acceso`: todas las secciones.
- `999` actualizado.
- `concurrencia_acceso.sh` tiene dos casos nuevos:
  - **j:** 5 canjes simultáneos del mismo enlace dejan exactamente 2 dispositivos.
  - **k:** 8 PIN equivocados simultáneos dan 4 `incorrecto` y 4 `bloqueado`, con un solo aviso.

`e2e/acceso-seguridad.spec.ts` usa el autenticador virtual de Chromium por CDP `WebAuthn` en `http://localhost`:

- Passkey al proteger y al desbloquear. Bloqueada, la sesión no lee `personal_lista` ni puede escribir (`fn_definir_pin` falla); al desbloquear vuelve.
- PIN de respaldo sin passkey, con un PIN incorrecto y luego el correcto.
- Máximo 2 dispositivos: dos avisos al jefe; el primer teléfono cierra el segundo; un tercero no entra, porque el enlace está agotado.
- Computadora del piso:
  - quien no tiene PIN recibe el mensaje de cómo crearlo;
  - 5 fallos bloquean el nombre, y luego ni el PIN correcto entra;
  - el aviso `pin_bloqueado` llega al jefe y él usa "Desbloquear PIN" en la ficha;
  - lo capturado queda a nombre de quien desbloqueó;
  - "Terminar" vuelve a la elección de nombre.
- Suplente:
  - el titular lo nombra y crea el enlace;
  - el suplente crea su cuenta y registra la passkey;
  - el enlace ya no sirve una segunda vez;
  - al volver a entrar, la contraseña sola no basta (`/jefatura` manda a `/entrar/verificar`) y la passkey lo deja pasar.

Ayudantes e2e (`e2e/apoyo/supabase.ts`):

- `crearEnlacePersona` deja un PIN de prueba por omisión; `{ pin: null }` prueba `/proteger`.
- `dispositivoDe` sube el máximo de dispositivos del servicio de prueba y marca leído el aviso del "celular" de la prueba.
- Funciones nuevas: `psql`, `darPin`, `envejecerSesion`, `avisosDelJefe`, `crearEnlacePiso`.
- `jefatura.spec` ahora pasa por `/proteger` (PIN) al abrir el enlace recién creado.

## 3. rpID por entorno y procedimiento de staging

`src/lib/servidor/webauthn-config.ts`:

| Entorno | rpID | Orígenes | Nota |
|---|---|---|---|
| Local | host de la petición (`localhost`) | `http://localhost:<puerto>` | WebAuthn no acepta una IP como rpID: abre la app en `localhost`, no en `127.0.0.1`. |
| Vercel preview | host de la petición | `https://<host>` | Cada URL de preview tiene sus propias passkeys; no se mezclan con producción. |
| Producción | `WEBAUTHN_RP_ID=<dominio>` (obligatorio fijarlo) | `WEBAUTHN_ORIGENES=https://<dominio>` | Fijo, para que las passkeys no dependan del host de la petición ni de un cambio de despliegue. |

Staging, en el mismo despliegue que 0072–0075:

1. Aplicar 0080–0083. Comprobar que exista `cron.job` `mantener_accesos`. Si la extensión `pg_cron` no está habilitada en el proyecto, habilitarla y volver a correr el bloque final de 0083, o programarla a mano.
2. Variables: `WEBAUTHN_RP_ID` y `WEBAUTHN_ORIGENES` con el dominio de staging. `RECUPERACION_POR_CORREO` se deja sin definir.
3. Cuenta del jefe (titular), desde la máquina del operador:

   ```
   SUPABASE_URL=https://<proyecto>.supabase.co SUPABASE_SECRET_KEY=<clave> \
     node scripts/instalar-cuenta.mjs --personal <uuid del jefe> --base https://<dominio>
   ```

   - Imprime un enlace `/instalar/<token>` de un solo uso que vence en 72 h. Se entrega en persona.
   - El jefe pone correo y contraseña y registra su huella o cara.
   - Si ya tenía cuenta, el mismo enlace sirve para una contraseña nueva, y ese es el procedimiento alterno a la recuperación por correo.
   - La clave de servicio se lee del entorno; nunca se guarda ni se imprime.
4. **Cuentas de jefe que ya existen:** `requiere_segundo_factor` nace en `false`. Ese supuesto se tomó para no romper las pruebas de otros equipos. Para exigirles la passkey hay dos caminos:
   - correr el paso 3 (`ligar_cuenta` lo activa);
   - o `update public.personal set requiere_segundo_factor = true where tipo = 'jefe' and auth_user_id is not null;` como `postgres`.
5. Personal ya dado de alta: su siguiente dispositivo pasa por `/proteger`. Los que ya estaban dentro siguen; se les bloqueará a los 15 minutos sin uso. Si no tienen passkey ni PIN, verán "pide un enlace nuevo", así que conviene pedirles que creen su PIN en Mi acceso.

## 4. Integración con los otros equipos

- **Mi acceso en la navegación.** Solo aparece en dispositivos con enlace personal (`Quien.miAcceso`):
  - en escritorio, el bloque de usuario de la barra lateral (`_piso/MarcoPiso.tsx`) abre `/mi-acceso`;
  - en teléfono, un botón redondo con candado en el encabezado de Hoy (`_piso/EnlaceMiAcceso.tsx`). De `/hoy` solo se tocó una prop y el botón.
- **`src/app/(personal)/layout.tsx` es nuevo.** Solo monta el vigilante, envuelto en Suspense. Si otro equipo agrega un layout ahí, hay que unirlos.
- `canje.ts` importa `node:net`. Por eso las rutas de acceso que usa el cliente viven en `src/lib/acceso/rutas-acceso.ts`, y `canje.ts` las reexporta.

## Requiere decisión

Para cada punto se tomó un supuesto conservador:

1. **Mensaje sin PIN.** La pantalla del piso dice "Aún no tienes PIN" cuando la persona elegida no lo tiene. El dueño pidió un mensaje claro de cómo crearlo. Eso revela, a quien está frente a la computadora, que *esa persona* no tiene PIN; nunca revela si un PIN dado "existe". Si se prefiere no revelarlo, se puede responder "PIN incorrecto" e indicar cómo crearlo en el texto de ayuda.
2. **PIN de respaldo solo sin passkey.** Si el teléfono tiene passkey, el PIN no lo desbloquea (sí sirve en el piso). Es más seguro; si el dueño quiere el PIN como segunda vía en todos los teléfonos, es un cambio pequeño.
3. **Quirófano, kiosko y pantalla no se bloquean por inactividad.** Solo se bloquean el dispositivo personal y la computadora del piso.
4. **Umbral de ráfaga:** 60 cambios en 10 minutos por sesión, configurable por servicio. Falta calibrarlo con uso real.
5. **El jefe no aparece en la lista de nombres de la computadora del piso.** Captura con su cuenta.
6. **`requiere_segundo_factor` de las cuentas existentes:** nace apagado (ver §3.4).
7. **Segundo factor válido 12 h** por sesión de Auth del jefe.
8. **Contador de firmas (resuelto tras integrar foundation).** La passkey del dispositivo y la de la cuenta del jefe guardan el contador en cada uso (`passkey_usada_dispositivo` y `passkey_usada_cuenta`). La base lo comprueba con la fila tomada: debe subir, o seguir en 0 si el autenticador no lo lleva (muchas passkeys de plataforma, por diseño). La librería ya rechaza un contador que baja; la base además cierra el caso de dos usos simultáneos.
9. **Rotante:** `acceso_hasta` es el último día con acceso, inclusive, en hora de Mérida.
10. **Aviso de alta:** solo cama y fecha. Si el jefe quiere el nombre del paciente en el aviso, hay que decidirlo.

## Integración de foundation (ronda 2 de pantallas, ronda 3 del servidor)

- Se integró foundation (`e58dae8`). `bd.ts` se regeneró de la base; `999` conserva todas las listas. 0080–0083 no chocan con 0076–0079 (no redefinen las mismas funciones).
- **Adjuntos con la sesión bloqueada** (`080_acceso.sql`, sección 9): no reserva (`42501`), no sube lo ya reservado (`puede_subir_objeto`), no abre (`puede_leer_objeto`), no ve `adjuntos` ni la ficha, y no comparte. Las funciones de 0076–0079 pasan por `app.exigir_captura` y `app.servicio_id()`, que dependen de `app.sesion()`.
- **Jefe con segundo factor y suplente.** Una e2e nueva cubre al titular con `requiere_segundo_factor` (registra la passkey; sin ella `/jefatura/servicio` manda a `/entrar/segundo-factor`) y al suplente con su cuenta. Los dos agregan una cama en Jefatura › Servicio y reasignan el tratante desde la ficha.
- **`censo-pantallas-2.spec.ts`** pasa con los ayudantes nuevos (PIN por omisión, máximo de dispositivos ampliado).
- **Verificación:** lint y tipos sin errores; 443 pruebas unitarias; build; `verificar` limpio; `bd:todo` dos veces en verde; semilla local (con y sin `ENLACES=1`) y en el Supabase propio; e2e completo con un worker: 73 pasan y 5 se omiten (capturas).
