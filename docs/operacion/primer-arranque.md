# Primer arranque de un despliegue (staging o producción)

Un despliegue nuevo no tiene hospital, servicio ni cuenta de jefe: la semilla es solo para el entorno local. La pantalla `/instalar` crea las tres cosas de una vez, con un código que solo conoce el dueño. No hace falta la clave de servicio en ninguna máquina ni correr nada en GitHub Actions.

## Cómo está protegido

`/instalar` existe solo si se cumplen las tres condiciones:

1. En Vercel está puesta la variable de servidor `INSTALACION_CODIGO`, con 24 caracteres o más (en el entorno donde instalas: Preview para staging, Production para producción).
2. El código que se teclea coincide.
   - La comparación es en tiempo constante.
   - Hay freno de intentos: 5 cada 15 minutos por IP y 30 por hora para todo el sistema.
   - Si algo falla, el mensaje es genérico.
3. La base todavía no tiene ninguna cuenta ligada a personal.

Si falta cualquiera, `/instalar` responde **404**. En cuanto se crea la primera cuenta, responde 404 para siempre, aunque la variable siga puesta.

**Qué crea, en una sola operación de la base** (`app.primer_arranque`, migración 0091):

- el hospital, con zona `America/Merida`;
- el servicio, con los parámetros de fábrica;
- tú como jefe titular, con segundo factor obligatorio;
- **la dirección del hospital** (`/h/<código>`), en la misma transacción: el código se crea solo y al azar (12 símbolos, `k7mq-3xht-9cwa`; migración 0822). No sale del nombre del hospital y nadie lo tiene que poner a mano.

Todo queda en la bitácora (`auditoria.cambios`) y en `eventos_acceso` como `primer_arranque`.

**"Confirm email" de Supabase Auth.** La cuenta se crea **ya confirmada** por el servidor, así que no depende de ningún correo. En staging "Confirm email" está encendido y el límite es de 2 correos por hora sin SMTP propio.

## Antes de empezar: la dirección de staging en Vercel

**La huella o cara (passkey) queda ligada al nombre de host con el que abres la app.** Si te registras en una dirección y luego entras por otra, la app no la reconoce.

En Vercel, la rama `develop` se despliega como **Preview** y cada despliegue tiene dos direcciones:

| Dirección | Forma | ¿Usarla? |
|---|---|---|
| Única de cada despliegue | `<proyecto>-<hash>-<equipo>.vercel.app` | **No.** Cambia con cada despliegue. |
| Estable de la rama (alias) | `<proyecto>-git-develop-<equipo>.vercel.app` | **Sí, siempre.** No cambia. |

Abre siempre la dirección estable de la rama: para instalar, para registrar la huella y para entrar cada día.

**Variables de WebAuthn para ese alias.** Pon el host del alias en lugar de `<alias>`; el host va sin `https://` y sin barra final:

```
WEBAUTHN_RP_ID=<alias>                 # p. ej. gestor-git-develop-mi-equipo.vercel.app
WEBAUTHN_ORIGENES=https://<alias>      # p. ej. https://gestor-git-develop-mi-equipo.vercel.app
```

Si no las pones, la app toma el host de cada petición. Entonces funciona en el alias si siempre entras por él, pero una visita por la dirección única del despliegue pediría registrar otra huella. Con las variables puestas, la huella solo vale en el alias, que es lo que se quiere.

**Cómo se ponen las variables en Vercel.** Settings → Environment Variables. Cada variable debe marcarse para el entorno **Preview**, porque `develop` se despliega como Preview. Si quieres limitarla a la rama, elige `develop` en "Preview Branch". Las variables nuevas o cambiadas **no aplican al despliegue que ya corre**: después de guardarlas hay que hacer **Redeploy** del último despliegue de `develop` (Deployments → … → Redeploy).

En producción es igual, con el entorno **Production** y el dominio propio:

```
WEBAUTHN_RP_ID=<dominio>
WEBAUTHN_ORIGENES=https://<dominio>
```

## Lista de arranque (en este orden)

Nada del acceso depende de un paso que se pueda olvidar sin que se note: lo que vive fuera de la app (claves de Vercel y ajustes de Supabase) lo **comprueba la prueba de humo** (paso 3) y, una vez instalado, **Jefatura › Accesos lo dice en rojo** con lo que falta y qué hacer. Lo que vive en la base (la dirección del hospital, el plazo de los enlaces) se hace solo.

### 1. Supabase (una vez por proyecto)

- **Migraciones aplicadas** (las aplica GitHub Actions al integrar a `develop`; ver `migraciones-staging.yml`).
- **Data API** expone el esquema `app` (Settings → Data API → schemas).
- **Inicios anónimos encendidos:** Authentication → Sign In / Providers → **Allow anonymous sign-ins**. Cada entrada con nombre y PIN, código o huella abre una sesión anónima del navegador; apagados, nadie entra en un equipo nuevo. La prueba de humo y Jefatura › Accesos lo comprueban (leen `/auth/v1/settings` con la clave publicable; no crean ningún usuario).
- **Límite de inicios anónimos por hora:** Authentication → Rate Limits → *Anonymous users*. Supabase lo cuenta **por IP**, y la app abre esas sesiones **desde el servidor** (Vercel), no desde el teléfono: Supabase ve la IP de Vercel, así que el límite funciona, en la práctica, como **un tope para todo el hospital**. El de fábrica (30 por hora) no aguanta un cambio de turno con gente estrenando equipos. Recomendado: **1000 por hora** (en local, `supabase/config.toml`, también 1000). No se puede leer desde la app sin la llave de administración de Supabase: revísalo a mano al crear el proyecto. Si se llega al tope, la persona ve «Hay demasiadas entradas en este momento. Espera un minuto e inténtalo de nuevo.», la bitácora lo registra y Jefatura › Accesos lo muestra en rojo con qué ajustar.
- **`pg_cron` con `mantener_accesos` programada** (la crea la migración 0083 si la extensión existe; en Supabase existe). Cierra equipos inactivos, apaga los enlaces cuando vence su plazo y limpia los frenos viejos. La prueba de humo y Jefatura › Accesos fallan si no está programada (`app.salud_acceso()`, 0826).

### 2. Variables en Vercel

En el entorno **Preview** para staging (la rama `develop`) o **Production** para producción, como se explica arriba. Después de cambiarlas, **Redeploy**.

- **`ACCESO_PIMIENTA`** (obligatoria): `openssl rand -base64 32`. Sin ella nadie crea ni usa su PIN ni un código; con una mal escrita, tampoco. Nunca en el repo ni en la base. Rotarla: ver `.env.example` (la vigente pasa a `ACCESO_PIMIENTA_ANTERIOR`). Si alguien la cambia sin pasar la anterior, la app **no castiga a nadie**: responde «La entrada con PIN no está disponible por un problema del servidor. Avisa a tu jefatura.», no cuenta fallos y la jefatura ve qué falta.
- **`SUPABASE_SECRET_KEY`**, **`NEXT_PUBLIC_SUPABASE_URL`**, **`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`**.
- **`WEBAUTHN_RP_ID`** y **`WEBAUTHN_ORIGENES`** con el alias (arriba). Van **antes** de registrar tu huella.
- **`INSTALACION_CODIGO`**: un código largo que elijas tú, de 24 caracteres o más. No lo compartas.
- **`TELEGRAM_GATEWAY_TOKEN`** (opcional): sin él todo funciona compartiendo el código a mano o con la hoja.
- **`ANTHROPIC_API_KEY`** (opcional): llave de la API de Anthropic (console.anthropic.com › API Keys) para las sugerencias del buscador de procedimientos de Quirófano. Solo del servidor: nunca en el repo, nunca con `NEXT_PUBLIC_`. A la API viaja solo lo que el médico escribe en el buscador (recortado, sin cifras largas ni fechas) y una lista de códigos del catálogo; nada del paciente. Sin ella el buscador funciona igual con su diccionario y avisa «Sugerencias inteligentes no disponibles».

### 3. Comprueba el despliegue

`npm run humo -- https://<alias>`. Debe salir todo con ✓, en particular `supabase ok` y `acceso`. Si `acceso` falla, dice qué falta y qué hacer (por ejemplo `pimienta_falta (pon ACCESO_PIMIENTA en Vercel…)`).

### 4. Instala

Abre **`https://<alias>/instalar`** y llena el formulario:

- el código;
- el nombre del hospital;
- el nombre del servicio, por ejemplo "Traumatología y Ortopedia";
- tu nombre completo;
- tu correo;
- una contraseña de 12 caracteres o más, dos veces.

Toca **Instalar**. La app te lleva a "Protege tu cuenta"; toca **Registrar huella o cara**. Desde ahora cada entrada pide la contraseña y la huella o cara.

Si algo falla, la pantalla dice "No se pudo instalar" sin más detalle, a propósito. Revisa el código y los datos. Tras 5 intentos fallidos espera 15 minutos o intenta desde otra red. Si el correo ya existía en Supabase Auth (por ejemplo, de una prueba anterior), bórralo en el panel de Supabase (Authentication → Users) y vuelve a intentar.

### 5. Quita `INSTALACION_CODIGO` de Vercel

Y haz Redeploy. `/instalar` ya responde 404 de todas formas, pero así el código deja de existir.

### 6. Jefatura › Accesos

- Si arriba sale un **aviso rojo**, dice exactamente qué falta (la clave de los PIN, los inicios anónimos, la tarea diaria…) y qué hacer. Sin aviso, todo está puesto.
- **Dirección para entrar:** la de tu hospital (`<alias>/h/<código>`), lista desde la instalación. Es la que va en cada mensaje, en la hoja y en el QR. Si se filtra, **Cambiar dirección…** (solo el jefe titular, a lo más una vez al día): la anterior deja de servir y hay que volver a compartir la nueva.
- **Agregar personas** (nombre, grupo y, si quieres, su teléfono): a cada quien le toca un código de 4 números de un solo uso (7 días). Se lo mandas por Telegram, lo **compartes** a mano (el mensaje ya trae la dirección, los pasos y el código) o imprimes su **hoja**. La persona abre la dirección, toca «Tengo un código», escribe su nombre y el código, y crea su PIN de 6.
- **Enlaces anteriores** (solo si el servicio venía del acceso viejo): siguen sirviendo, **sin fecha tope**, hasta 30 días **después de que la primera persona entre con su código o su PIN** (eso demuestra que la dirección, la clave y Supabase ya funcionan; 0823; «Déjalos sin fecha tope», Ángel, 11 dic). El contador lo avisa, dice cuántos días faltan y, en la última semana, cuántas personas no han creado su PIN. Si la clave de los PIN falla con el plazo corriendo, el aviso rojo dice la fecha y que hoy nadie puede crear su PIN. Si un día se quisiera un corte fijo: `app.transicion_vigente` y `app.transicion_de_servicio_nuevo` (0823).

### 7. Lo demás de Jefatura

- **Camas:** Jefatura › Servicio › **Agregar camas…**. Pega la lista ("401, 402, 403" o una por renglón). Cada cama se puede desactivar después.
- **Modo del médico tratante:** Jefatura › Servicio. Por omisión, el médico de base que ingresa se queda al paciente; la otra opción es por rol, al ingresar.
- **Plantilla:** Jefatura › Plantilla. Matrícula y turno del médico de base, grado y fin de rotación del residente. En **Rol** se ordena el rol de médico tratante.
- **Computadora del piso:** Jefatura › Dispositivos › **Crear enlace de la computadora del piso…**. Ábrelo una vez en esa computadora; ahí cada quien entra con su nombre y su PIN.
- **Jefe suplente:** en la ficha de un médico de base, **Nombrar suplente…** (fechas) y **Crear su cuenta**. Ese enlace de un solo uso se le entrega en persona.

## Recuperación de emergencia (perdiste tu contraseña o tu huella o cara)

Sirve solo para el **jefe titular**. No necesita la clave de servicio fuera de Vercel.

1. **En Vercel** (mismo entorno), pon `RECUPERACION_CODIGO` con un código largo **nuevo**, de 24 caracteres o más, distinto de cualquiera anterior. Haz Redeploy.
2. **Abre `https://<alias>/recuperar-jefe`.** Escribe el código, el correo de tu cuenta y una contraseña nueva dos veces, y toca **Recuperar acceso**.
3. **Registra tu huella o cara nueva.** La app te lleva a "Protege tu cuenta". Las huellas o caras anteriores quedan revocadas y los accesos ya verificados se anulan.
4. **Quita `RECUPERACION_CODIGO`** y haz Redeploy.

Cómo está protegida:

- Tiene las mismas protecciones que `/instalar`: código en tiempo constante, freno de 5 intentos cada 15 min por IP y 30 por hora para todo el sistema, mensajes genéricos y 404 si no está disponible.
- **El código sirve una sola vez.** La base guarda su huella y, tras usarlo, la ruta responde 404 aunque la variable siga puesta. Para otra recuperación hay que poner un código distinto.
- Un correo que no es el del jefe titular no sirve y no gasta el código.
- Queda en la bitácora (`eventos_acceso`: `recuperacion_jefe`).
- La siguiente vez que entres verás en Jefatura el aviso **"Se restableció tu acceso con el código de recuperación"**. Si no fuiste tú, alguien tuvo acceso a las variables de Vercel: cambia la contraseña de Vercel y vuelve a recuperar.

## Prueba de humo tras cada despliegue

```
npm run humo -- https://<alias o dominio>
```

No usa credenciales ni imprime secretos. Comprueba cuatro cosas:

- **La portada responde.**
- **`/api/salud` dice `estado: ok` y `supabase: ok`.** Para el segundo, la app llama a `app.salud()` con la clave publicable. Es una función que solo devuelve `true` y es lo único que el rol anónimo puede ejecutar. Si sale `fallo`, revisa esto:
  - que la Data API exponga el esquema `app` (Supabase → Settings → Data API → schemas);
  - que `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` correspondan al proyecto;
  - que las migraciones estén aplicadas.
- **`acceso` ok** (en `/api/salud`: `acceso` y `acceso_faltan`): `ACCESO_PIMIENTA` puesta y bien formada, inicios anónimos encendidos, ninguna unidad sin dirección y `mantener_accesos` programada. Si falta algo **comprobado** (Supabase respondió que no, o falta la clave), `/api/salud` responde **503** y la prueba dice qué y qué hacer. Si Supabase no respondió a tiempo (4 s), sale `supabase: desconocido` o una advertencia en `acceso_advertencias` (`anonimos_desconocido`, `base_desconocida`) con **200**: vuelve a correr la prueba.
- **Sin sesión, `/hoy` manda a `/sin-acceso`.**

Si algo falla, sale con código 1. Si la protección de despliegues de Vercel (Deployment Protection) está activa en Preview, todo responde 401 sin pasar por la app. En ese caso, pruébalo desde un navegador con tu sesión de Vercel o usa un enlace de omisión de Vercel.

## En local

`npm run e2e:primer-arranque` prueba todo el recorrido contra el Supabase local: instalar, entrar con huella, ver la dirección del hospital (nacida sola), agregar a una persona, compartirle su código, que ella cree su PIN por `/h/<código>` y que luego entre en un equipo nuevo con su nombre y su PIN, sin sembrar nada del acceso a mano. **Reinicia esa base**, porque la necesita vacía. El código se genera al azar en cada corrida.

La suite normal (`npm run e2e`) levanta además una copia de la app **sin `ACCESO_PIMIENTA`** (`e2e/acceso-sin-pimienta.spec.ts`): `/api/salud` falla, la jefatura ve el aviso rojo y la persona el mensaje claro.
