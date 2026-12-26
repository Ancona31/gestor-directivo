# Desarrollo local

Requisitos: Node 22 (`.nvmrc`), npm, `git`, y para la base de datos un Postgres 16 con `psql`
(en CI se levanta como servicio).

```bash
npm ci
npm run dev            # http://localhost:3000
```

## Antes de entregar

| Comando | Qué hace |
| --- | --- |
| `npm run lint` | ESLint (Next + TypeScript + regla de `privilegiado/`; Prettier apaga las reglas de estilo). |
| `npm run tipos` | `tsc --noEmit` estricto. |
| `npm run pruebas` | Vitest: `src/**/*.test.ts` y las pruebas de los guiones en `scripts/pruebas/`. |
| `npm run build` | Compilación de producción de Next. |
| `npm run e2e` | Playwright contra la app compilada (corre `npm run build` antes). |
| `npm run formato:verificar` | Prettier solo sobre lo que cambió tu rama. `npm run formato` lo aplica. |
| `npm run verificar` | Los tres verificadores de abajo. |
| `npm run bd:todo` | Base local: recrea, migra y corre `supabase/tests/*.sql` (si tocaste SQL). |
| `npm run supabase:probar` | Las mismas pruebas SQL contra el Supabase local (ver abajo). |
| `npm run tipos:bd:verificar` | Falla si `src/tipos/bd.ts` no coincide con las migraciones. |

## Supabase local (Auth, PostgREST y base reales)

`scripts/bd-local.sh` prueba las migraciones contra Postgres simple con un sustituto de `auth`.
Para la app (sesiones anónimas, RPC, cookies) hace falta Supabase de verdad, en Docker:

```bash
npm run supabase:local     # levanta Postgres 17 + Auth + PostgREST, aplica migraciones y escribe .env.local
npm run supabase:probar    # supabase/tests/ contra esa base
npm run tipos:bd           # regenera src/tipos/bd.ts (esquemas public y app); súbelo con tu migración
npm run dev                # la app ya lee .env.local
npm run supabase:parar
```

- Usa la misma CLI que CI y staging (`supabase@3.4.0`, por `npx`). Configuración en
  `supabase/config.toml`: sesiones anónimas encendidas, `app` expuesto en la API (ahí viven las
  funciones del canje), Storage encendido (buckets privados de 0018; lo prueba
  `e2e/archivos.spec.ts`) y apagados Studio, Realtime, correo, funciones y analítica.
- `scripts/bd-local.sh` (Postgres simple) no tiene Storage real: `supabase/local/sustituto_auth.sql`
  crea un esquema `storage` mínimo (tablas `buckets` y `objects`) para que las políticas de 0018
  se prueben en `supabase/tests/018_archivos.sql`. Subida y URLs firmadas solo con Supabase local.
- Puertos fijos: API `54321`, base `54322` (`postgres/postgres`). Dos escritores en la misma
  máquina no pueden tenerlo levantado a la vez; usa `bd:todo` con `BD_LOCAL` para lo de SQL.
- `supabase db reset` (`scripts/supabase-local.sh reiniciar`) recrea la base tras cambiar
  migraciones. Las pruebas SQL terminan en `rollback`; las E2E dejan datos ficticios propios.
- `.env.local` lleva las claves **de desarrollo** del stack local (las imprime
  `supabase status`). Está ignorado por git; nunca lo subas, ni copies sus valores a
  `.env.example`. Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  y `SUPABASE_SECRET_KEY` (esta solo la lee `src/lib/servidor/privilegiado/`).
- Las E2E de acceso (`e2e/acceso.spec.ts`) necesitan este stack y una compilación hecha con
  `.env.local` presente (`NEXT_PUBLIC_*` se incrustan al compilar). Sin él se saltan; en CI
  son obligatorias. Solo corren contra `127.0.0.1`/`localhost`. Leen la bitácora con `psql`
  (el esquema `auditoria` no está en la API) y una de ellas espera ~2 minutos a que el token
  venza: en local `jwt_expiry = 120` (en la nube, 3600), para que un refresco de sesión roto
  se note aquí. Cambiar `config.toml` pide `npm run supabase:parar` y `supabase:local`.
- Contexto del dispositivo en la bitácora: `src/lib/datos/servidor.ts` (y el proxy y el canje)
  reenvían a Supabase `x-dispositivo-navegador` (user-agent de la petición original) y
  `x-dispositivo-ip` (la IP que fija Vercel en `x-forwarded-for`); la bitácora las marca como
  `contexto_origen = 'cabeceras_app'`. Nunca se reenvían las `x-dispositivo-*` que traiga la
  petición, y el cliente del navegador las quita. **Son declarativas:** el user-agent lo
  escribe el navegador y cualquiera con la clave pública y una sesión puede llamar a la API
  directo con esas cabeceras; fuera de Vercel también se falsifica `x-forwarded-for`. La IP
  fiable es la que el servidor guardó al canjear (`sesiones_dispositivo.ip`).
- En el contenedor de los escritores, si `docker info` falla, arranca el demonio con `dockerd`
  en segundo plano. Las imágenes vienen de `public.ecr.aws`; si responde "Data limit
  exceeded", la CLI reintenta (y cae a `ghcr.io`) sola.

### Diferencias con Postgres simple que ya se notaron

- `postgres` **no** es superusuario en Supabase (sí tiene `bypassrls`, que las funciones
  `security definer` necesitan). Por eso una prueba que hace `set role` a un rol creado en una
  migración debe concederse antes `grant <rol> to current_user with set true` dentro de su
  transacción (PG 16+ solo da `ADMIN` al creador).
- `pgcrypto` vive en el esquema `extensions`, no en `public`: las funciones que lo usan llevan
  `extensions` en su `search_path` (ver `app.crear_enlace`).
- Privilegios por defecto: toda tabla, secuencia o función nueva en `public` se concede a `anon`,
  `authenticated` y `service_role`. Cada migración debe revocar de forma explícita; la guarda
  `999_guardas_globales.sql` lo comprueba. `service_role` conserva `delete` y `truncate`.

## Semilla de datos de prueba

```bash
npm run bd:semilla          # Postgres local (BD_LOCAL=<base>, ya migrada con bd:reiniciar o bd:todo)
npm run supabase:semilla    # el Supabase local (127.0.0.1:54322)
ENLACES=1 npm run supabase:semilla   # además imprime un enlace personal por persona (los regenera)
```

`supabase/seed/semilla.sql` (F0-16) deja un servicio de ortopedia de prueba con 24 camas
censables, jefe, 6 médicos de base en el rol (una de vacaciones), 8 residentes y 24 pacientes
en todos los estados del censo (graves, en cama de otro servicio, en espera de cama, prealta,
alta demorada, envío a tercer nivel, consulta externa, reingreso, operados de ayer, alergias,
anticoagulante, Hb fuera de rango) y dos egresos. Todo ficticio y evidente ("Paciente Prueba 01",
NSS `99000000NN`). Es idempotente y respeta la auditoría (entra por las funciones de la app a
nombre del jefe de prueba); al terminar verifica las cadenas.

**No es una migración y nunca corre fuera de esta máquina:** `scripts/bd-semilla.sh` rechaza
cualquier host que no sea local, `VERCEL_ENV`, `ENTORNO=staging|produccion` y cadenas de conexión
a Supabase en la nube; la semilla exige la marca `gestor.semilla=local` (solo la fija el guion) y
no corre sobre una base con pacientes fuera de las unidades de prueba. Las pruebas:
`supabase/tests/020_semilla.sql` y `semilla_guardas.sh`.

## Formato (Prettier)

Configuración mínima en `.prettierrc.json` (ancho 100; lo demás, por defecto). `docs/` y
`.claude/` quedan fuera (`.prettierignore`): la prosa se formatea a mano.

`formato` y `formato:verificar` solo tocan los archivos que tu rama agregó o modificó respecto a
`origin/develop` (o `BASE_REF`), más los cambios sin confirmar; así nadie reformatea el trabajo de
otro escritor. Para el formateo global: `node scripts/formato.mjs --todo --escribir`, en un PR
propio, cuando no haya ramas abiertas. Hasta entonces el paso de formato del CI es informativo
(`continue-on-error`), porque el código de F0 escrito antes de Prettier (`src/lib/pdf`,
`src/lib/dominio`, `worker/`) aún no está formateado.

## Clave de servicio de Supabase

Solo se importa `src/lib/servidor/privilegiado/` desde `src/lib/servidor/**` y `src/app/api/**`.
Cualquier otro archivo que lo importe (alias, ruta relativa, `import()` o `require`) hace fallar
`npm run lint`. Para permitir otra ruta de servidor, agrégala de forma explícita a
`RUTAS_CON_ACCESO_PRIVILEGIADO` en `eslint.config.mjs` y justifícalo en el PR.

## Pruebas E2E (Playwright)

```bash
npm run build && npm run e2e
```

- Levanta `next start` en `127.0.0.1:3100`; si el puerto está ocupado (otro escritor), usa
  `E2E_PUERTO=3101 npm run e2e`. Nunca reutiliza un servidor ya levantado.
- En el contenedor usa el Chromium preinstalado en `/opt/pw-browsers/chromium`: **no** corras
  `playwright install`. Fuera de él: `npx playwright install chromium` una vez, o
  `PW_CHROMIUM=/ruta/a/chrome`.
- Trazas apagadas por defecto; para depurar: `E2E_TRAZAS=retain-on-failure npm run e2e` y
  `npx playwright show-trace test-results/.../trace.zip`.

## Verificadores (`scripts/`)

```bash
npm run verificar:migraciones   # numeración y propiedad de supabase/migrations/
npm run verificar:frontera      # hosts de src/ y worker/ contra la lista blanca
npm run verificar:secretos      # .env* versionados y cadenas con forma de clave
```

**Migraciones.** Nombres `NNNN_nombre_en_snake_case.sql`, número de 4 dígitos sin duplicados
(los huecos solo se avisan). Una migración nueva debe numerarse después de la última ya
fusionada en la base, porque `supabase db push` rechaza las que quedan antes. En las ramas de
equipo (`feat/censo`, `feat/quirurgico`, `feat/administrativo`, `feat/indicadores` y sus
sub-ramas `feat/censo-…` o `feat/censo/…`) solo se agregan migraciones con el prefijo del equipo
tras el número (`0013_a_pendientes.sql`) y no se toca ninguna fusionada. La base se toma de
`BASE_REF` (o `origin/develop`) y la rama de `RAMA` (o la actual):

```bash
BASE_REF=origin/develop RAMA=feat/censo npm run verificar:migraciones
```

**Frontera.** El código solo habla con Supabase, Telegram y Resend (más `localhost`, `www.w3.org`
y dominios reservados de ejemplo). Cualquier otra URL o host entre comillas, y cualquier dominio
del IMSS o de PHEDS, falla. No revisa `docs/`, archivos `*.test.*`/`*.spec.*` (citan hosts
prohibidos a propósito) ni lockfiles; en comentarios solo busca dominios institucionales, y un
host sin punto (`HOST`, `db`) cuenta como marcador de posición. Un host nuevo legítimo se agrega a
`LISTA_BLANCA` en `scripts/verificar-frontera.mjs` con su justificación en el PR.

**Secretos.** Revisa lo versionado y lo nuevo no ignorado. Falla con `.env*` (salvo
`.env.example`), `sb_secret_…`, un JWT con rol `service_role`, `SUPABASE_SERVICE_ROLE_KEY=<valor>`,
tokens de bot de Telegram, claves `re_…` de Resend y llaves privadas PEM. La palabra
`service_role` en SQL no cuenta. Nunca imprime el valor encontrado.

## Base de datos local

```bash
npm run bd:todo                     # recrea, migra y prueba
BD_LOCAL=gestor_yo npm run bd:todo  # nombre propio para no chocar con otro escritor
```

Variables `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` (por defecto `localhost:5432`,
`postgres/postgres`). Detalle en `scripts/bd-local.sh`.

## CI (GitHub Actions)

`.github/workflows/ci.yml`:

- **En cada PR**, y otra vez al unirlo a `develop` (dos PR en verde pueden romperse juntos), lo rápido:
  `cambios`, `guardas`, `verificar` y, si toca `supabase/`, `worker/`, un guion `.sh` o el propio CI,
  `base-de-datos`. Si solo cambia `.md`, nada más `guardas` (los `.md` que lee la app o una prueba cuentan
  como código). Las corridas de `develop` no se cancelan entre sí.
- **Cada noche**, a la 01:30 de Mérida, la corrida completa sobre `develop`: además `e2e`, `supabase` y
  `base-de-datos-horas`. Toma todo lo unido en el día, va una a la vez y unir otro PR no la cancela. Un
  push a `main` también corre la completa.
- **Completa a mano:** en un PR, ponle la etiqueta `pruebas-completas` (para repetirla, quítala y vuelve a
  ponerla; un commit nuevo la cancela). En una rama, Actions → CI → «Run workflow».
- **En rojo**, el trabajo `resultado` dice qué PR entraron desde la última completa en verde. No detiene los
  PR de nadie.
- **Inestables:** la prueba que falla y pasa al repetirse queda anotada en el issue «Pruebas inestables», un
  comentario por corrida; en un PR, solo en el resumen de su corrida. Nunca se quita ni se salta.
- **A `main`** solo entra un commit que ya tiene su corrida completa en verde, y sin que `main` le sume nada
  (`main-con-verde`). Si `develop` avanzó desde la noche, pide la corrida a mano.

Los trabajos:

- **cambios**: decide qué corre (`scripts/clasificar-cambios.mjs`).
- **guardas**: secretos, frontera, aislamiento, capas, guardados, ganchos de `.claude/`, migraciones
  (contra la rama destino del PR) y formato de los archivos cambiados (solo en PR).
- Ningún commit de un PR lleva `[skip ci]` ni sus variantes: al unir se juntan los mensajes y `develop` se
  queda sin pruebas ni migraciones. `guardas` falla si encuentra una; un PR de puro texto ya corre solo lo rápido.
- **verificar**: lint, tipos, pruebas, build.
- **e2e**: Playwright contra un Supabase local, repartido en 4 máquinas. Los archivos que se omiten
  enteros por una variable de entorno (capturas y mediciones a mano) no cuentan en el reparto:
  `e2e/apoyo/omitidos.ts` los detecta solos, sin lista.
- **supabase**: pruebas SQL contra el Supabase local, `src/tipos/bd.ts` al día y primer arranque.
- **base-de-datos**: Postgres 16 de servicio, en dos máquinas: `scripts/bd-local.sh todo` en una; la demo,
  vaciar y el worker en la otra.
- **base-de-datos-horas**: la misma suite con el reloj en tres horas, y la demo en cinco; una máquina
  por hora y otra para la demo (`scripts/bd-reloj.sh`).

En los dos últimos, `BD_APARTE=1` corre las pruebas lentas (`supabase/tests/aparte.txt`) en una copia de
la base, a la vez que las demás. Al final se imprime cuántas corrieron y falla si faltó alguna.

Un commit nuevo cancela la corrida anterior de su PR. Cerrar o unir un PR cancela solo la suya; esa
corrida sale como omitida.

`.github/workflows/migraciones-staging.yml`: en push a `develop` que cambie
`supabase/migrations/**`, enlaza el proyecto de staging con la CLI de Supabase y corre
`supabase db push --remote --dry-run` y luego `supabase db push --remote`. Usa los secretos
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` y `SUPABASE_DB_PASSWORD`; nadie los guarda en su
máquina.
