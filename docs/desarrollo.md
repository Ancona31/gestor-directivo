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

`.github/workflows/ci.yml`, en cada PR y en push a `main`, `develop` y `foundation`:

- **verificar**: lint, tipos, pruebas, build.
- **guardas**: secretos, frontera, migraciones (contra la rama destino del PR) y formato de los
  archivos cambiados (solo en PR).
- **e2e**: instala Chromium, compila y corre Playwright; sube el reporte si falla.
- **base-de-datos**: Postgres 16 de servicio y `scripts/bd-local.sh todo`.

`.github/workflows/migraciones-staging.yml`: en push a `develop` que cambie
`supabase/migrations/**`, enlaza el proyecto de staging con la CLI de Supabase y corre
`supabase db push --remote --dry-run` y luego `supabase db push --remote`. Usa los secretos
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` y `SUPABASE_DB_PASSWORD`; nadie los guarda en su
máquina.
