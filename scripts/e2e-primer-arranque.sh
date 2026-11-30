#!/usr/bin/env bash
# E2E del primer arranque (0091) contra el Supabase LOCAL, que debe estar VACÍO (sin ninguna
# cuenta ligada): ¡reinicia la base! Requiere la app compilada (`npm run build`).
#   npm run e2e:primer-arranque
# SUPABASE_WORKDIR apunta a otra carpeta de Supabase (un stack propio); por omisión, la del repo.
# Los códigos de instalación y de recuperación se generan al azar en cada corrida y nunca se imprimen.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"
[[ -f .env.local ]] && set -a && . ./.env.local && set +a
if [[ ! "${NEXT_PUBLIC_SUPABASE_URL:-}" =~ ^http://(127\.0\.0\.1|localhost)[:/] ]]; then
  echo "Solo contra un Supabase local (NEXT_PUBLIC_SUPABASE_URL)." >&2
  exit 1
fi

echo "→ Reiniciando la base local (queda vacía, sin semilla)…"
npx --yes "${SUPABASE_CLI:-supabase@3.4.0}" db reset --workdir "${SUPABASE_WORKDIR:-.}" >/dev/null
# El reinicio borra el rol de las pruebas (solo local): se vuelve a crear.
scripts/supabase-local.sh rol-pruebas >/dev/null

azar() { node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))'; }
INSTALACION_CODIGO="$(azar)"
RECUPERACION_CODIGO="$(azar)"
export INSTALACION_CODIGO RECUPERACION_CODIGO
npx playwright test e2e/primer-arranque.spec.ts --workers=1 "$@"
