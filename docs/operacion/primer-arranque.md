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
- tú como jefe titular, con segundo factor obligatorio.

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

## Pasos para el dueño

1. **Variables en Vercel** (entorno Preview para staging, como se explica arriba):
   - `INSTALACION_CODIGO`: un código largo que elijas tú, de 24 caracteres o más. Por ejemplo, una frase sin espacios o lo que genere tu gestor de contraseñas. No lo compartas ni lo pegues en issues ni en el chat.
   - `WEBAUTHN_RP_ID` y `WEBAUTHN_ORIGENES` con el alias. Van **antes** de registrar tu huella.

   Luego haz **Redeploy** para que el servidor las lea.
2. **Comprueba el despliegue:** `npm run humo -- https://<alias>` (abajo). Debe salir todo con ✓, en particular `supabase ok`.
3. **Abre `https://<alias>/instalar`** y llena el formulario:
   - el código;
   - el nombre del hospital;
   - el nombre del servicio, por ejemplo "Traumatología y Ortopedia";
   - tu nombre completo;
   - tu correo;
   - una contraseña de 12 caracteres o más, dos veces.

   Toca **Instalar**.
4. **Registra tu huella o cara.** La app te lleva a "Protege tu cuenta"; toca **Registrar huella o cara**. Desde ahora cada entrada pide la contraseña y la huella o cara.
5. **Quita `INSTALACION_CODIGO` de Vercel** y haz Redeploy. `/instalar` ya responde 404 de todas formas, pero así el código deja de existir.

Si algo falla en el paso 3, la pantalla dice "No se pudo instalar" sin más detalle, a propósito. Revisa el código y los datos. Tras 5 intentos fallidos espera 15 minutos o intenta desde otra red. Si el correo ya existía en Supabase Auth (por ejemplo, de una prueba anterior), bórralo en el panel de Supabase (Authentication → Users) y vuelve a intentar.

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

## Después: camas, plantilla y accesos

Todo desde **Jefatura**, con tu cuenta:

- **Camas:** Jefatura › Servicio › **Agregar camas…**. Pega la lista ("401, 402, 403" o una por renglón). Cada cama se puede desactivar después.
- **Modo del médico tratante:** Jefatura › Servicio. Por omisión, el médico de base que ingresa se queda al paciente; la otra opción es por rol, al ingresar.
- **Plantilla:** Jefatura › Plantilla › **+** (Dar de alta). Por cada persona:
  - médico de base: nombre, matrícula, turno y si entra al rol;
  - residente: nombre, grado y, si rota, hasta cuándo.

  En **Rol** se ordena el rol de médico tratante.
- **Accesos del personal:** en la ficha de cada persona, **Crear enlace**. Cópialo y envíaselo en persona o por un canal seguro. Al abrirlo, la persona protege su teléfono con su huella, cara o PIN, y crea su PIN para la computadora del piso en "Mi acceso".
- **Computadora del piso:** Jefatura › Dispositivos › **Crear enlace de la computadora del piso…**. Ábrelo una vez en esa computadora.
- **Jefe suplente:** en la ficha de un médico de base, **Nombrar suplente…** (fechas) y **Crear su cuenta**. Ese enlace de un solo uso se le entrega en persona.

## Prueba de humo tras cada despliegue

```
npm run humo -- https://<alias o dominio>
```

No usa credenciales. Comprueba tres cosas:

- **La portada responde.**
- **`/api/salud` dice `estado: ok` y `supabase: ok`.** Para el segundo, la app llama a `app.salud()` con la clave publicable. Es una función que solo devuelve `true` y es lo único que el rol anónimo puede ejecutar. Si sale `fallo`, revisa esto:
  - que la Data API exponga el esquema `app` (Supabase → Settings → Data API → schemas);
  - que `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` correspondan al proyecto;
  - que las migraciones estén aplicadas.
- **Sin sesión, `/hoy` manda a `/sin-acceso`.**

Si algo falla, sale con código 1. Si la protección de despliegues de Vercel (Deployment Protection) está activa en Preview, todo responde 401 sin pasar por la app. En ese caso, pruébalo desde un navegador con tu sesión de Vercel o usa un enlace de omisión de Vercel.

## En local

`npm run e2e:primer-arranque` prueba todo el recorrido contra el Supabase local. **Reinicia esa base**, porque la necesita vacía. El código se genera al azar en cada corrida.
