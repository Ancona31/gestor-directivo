#!/usr/bin/env bash
# Supabase local completo (Postgres + Auth + PostgREST) con la CLI que usa CI.
#   arrancar  levanta los contenedores (aplica supabase/migrations/ si la base es nueva)
#             y escribe .env.local con las claves de desarrollo del stack local
#   reiniciar recrea la base y vuelve a aplicar las migraciones (supabase db reset)
#   probar    corre supabase/tests/ contra la base del stack local
#   tipos     regenera src/tipos/bd.ts desde la base local
#   tipos-verificar  falla si src/tipos/bd.ts no coincide con lo que genera la base local
#   parar     detiene los contenedores
# Requiere Docker. Las claves que escribe son las de desarrollo del stack local; aun así
# van solo en .env.local (ignorado por git), nunca en el repo.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
CLI="${SUPABASE_CLI:-supabase@3.4.0}"
cd "$RAIZ"

supabase() { npx --yes "$CLI" "$@"; }

escribir_env() {
  local estado
  estado="$(supabase status -o env 2>/dev/null)"
  valor() { grep -E "^$1=" <<<"$estado" | head -n1 | cut -d= -f2- | tr -d '"'; }
  local url publica secreta jwt
  url="$(valor API_URL)"
  publica="$(valor PUBLISHABLE_KEY)"
  secreta="$(valor SECRET_KEY)"
  # Secreto JWT de desarrollo del stack local: con él las pruebas E2E firman el JWT de su rol
  # propio (pruebas_e2e, supabase/local/rol_pruebas_e2e.sql). La app no lo usa.
  jwt="$(valor JWT_SECRET)"
  if [[ -z "$url" || -z "$publica" || -z "$secreta" || -z "$jwt" ]]; then
    echo "No pude leer las claves de 'supabase status'." >&2
    exit 1
  fi
  # Conserva otras variables que la persona haya puesto en .env.local.
  local destino="$RAIZ/.env.local" previo=""
  [[ -f "$destino" ]] &&
    previo="$(grep -vE '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY|SUPABASE_JWT_SECRET)=' "$destino" || true)"
  # Pimienta del PIN (src/lib/servidor/privilegiado/pimienta.ts): aleatoria por máquina (y en CI,
  # por corrida), solo si aún no hay una; nunca en el repo. Cambiarla deja inservibles los PIN
  # de 6 ya guardados en esta base local.
  local pimienta=""
  grep -qE '^ACCESO_PIMIENTA=.+' <<<"$previo" ||
    pimienta="$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
  {
    [[ -n "$previo" ]] && printf '%s\n' "$previo"
    echo "NEXT_PUBLIC_SUPABASE_URL=$url"
    echo "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$publica"
    echo "SUPABASE_SECRET_KEY=$secreta"
    echo "SUPABASE_JWT_SECRET=$jwt"
    if [[ -n "$pimienta" ]]; then echo "ACCESO_PIMIENTA=$pimienta"; fi
  } >"$destino"
  echo "→ .env.local actualizado (API en $url)"
}

# Tipos de public y app (las funciones del canje viven en app). La salida de la CLI va tal
# cual (bd.ts está en .prettierignore) para que la comprobación sea una comparación exacta.
generar_tipos() {
  supabase gen types typescript --schema public --schema app 2>/dev/null
}

# Rol de las pruebas E2E (solo local; la base se crea sin él en cada reinicio).
rol_pruebas() {
  PGHOST=127.0.0.1 PGPORT="${SUPABASE_BD_PUERTO:-54322}" PGUSER=postgres PGPASSWORD=postgres \
    psql -X -q -v ON_ERROR_STOP=1 -d postgres -f "$RAIZ/supabase/local/rol_pruebas_e2e.sql"
  echo "→ rol pruebas_e2e listo"
}

probar() {
  PGHOST=127.0.0.1 PGPORT="${SUPABASE_BD_PUERTO:-54322}" PGUSER=postgres PGPASSWORD=postgres \
    BD_LOCAL=postgres "$RAIZ/scripts/bd-local.sh" probar
}

case "${1:-arrancar}" in
  arrancar) supabase start && escribir_env && rol_pruebas ;;
  env) escribir_env ;;
  reiniciar) supabase db reset && rol_pruebas ;;
  rol-pruebas) rol_pruebas ;;
  probar) probar ;;
  tipos) generar_tipos >"$RAIZ/src/tipos/bd.ts" && echo "→ src/tipos/bd.ts regenerado" ;;
  tipos-verificar)
    temporal="$(mktemp)"
    trap 'rm -f "$temporal"' EXIT
    generar_tipos >"$temporal"
    if ! diff -q "$temporal" "$RAIZ/src/tipos/bd.ts" >/dev/null; then
      diff -u "$RAIZ/src/tipos/bd.ts" "$temporal" | head -n 40 >&2 || true
      echo "src/tipos/bd.ts no está al día con las migraciones: corre 'npm run tipos:bd'." >&2
      exit 1
    fi
    echo "✓ src/tipos/bd.ts al día"
    ;;
  parar) supabase stop ;;
  *) echo "uso: $0 arrancar|env|reiniciar|rol-pruebas|probar|tipos|tipos-verificar|parar" >&2; exit 2 ;;
esac
