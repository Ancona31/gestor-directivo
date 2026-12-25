#!/usr/bin/env bash
# Monta el banco de medición de rendimiento. SOLO contra la base local y con datos ficticios.
#   datos     siembra la demo y le pone una contraseña al azar a la cuenta de jefe de prueba
#   compilar  compila Argus para que hable con el intermediario (puerto 55001)
#   arrancar  levanta el intermediario (55001) y la app compilada (3101)
#   parar     detiene esos dos procesos
#   limitar   deja a Supabase en 2 núcleos y a su base en 1 GB (parecido a Micro)
#   soltar    quita ese límite
set -euo pipefail

AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../.." && pwd)"
SALIDA="$AQUI/.salida"
INTERMEDIARIO="http://127.0.0.1:55001"
BASE=supabase_db_gestor-directivo
mkdir -p "$SALIDA"
cd "$RAIZ"

grep -qE '^NEXT_PUBLIC_SUPABASE_URL="?http://(127\.0\.0\.1|localhost):54321' .env.local 2>/dev/null || {
  echo "✗ .env.local no apunta al Supabase local. Corre antes: npm run supabase:local" >&2
  exit 1
}

parar() {
  local p
  for p in app intermediario; do
    if [[ -s "$SALIDA/$p.pid" ]]; then
      kill "$(cat "$SALIDA/$p.pid")" 2>/dev/null || true
      : >"$SALIDA/$p.pid"
    fi
  done
}

contenedores() { docker ps -q --filter "name=_gestor-directivo$"; }

case "${1:-}" in
  datos)
    export PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGPASSWORD=postgres BD_LOCAL=postgres
    for paso in simular sembrar mesa lecturas; do bash scripts/demo.sh "$paso"; done
    (umask 077 && head -c 18 /dev/urandom | base64 | tr -d '\n/+=' >"$SALIDA/contrasena")
    psql -X -q -v ON_ERROR_STOP=1 -v contrasena="$(cat "$SALIDA/contrasena")" -d postgres \
      -f "$AQUI/preparar.sql"
    ;;
  compilar) NEXT_PUBLIC_SUPABASE_URL="$INTERMEDIARIO" npm run build ;;
  arrancar)
    parar
    : >"$SALIDA/viajes.jsonl"
    nohup node "$AQUI/intermediario.mjs" >"$SALIDA/intermediario.log" 2>&1 &
    echo $! >"$SALIDA/intermediario.pid"
    NEXT_PUBLIC_SUPABASE_URL="$INTERMEDIARIO" CONFIAR_X_FORWARDED_FOR=1 TELEGRAM_GATEWAY_SIMULADO=1 \
      nohup node node_modules/next/dist/bin/next start -p 3101 -H 127.0.0.1 >"$SALIDA/app.log" 2>&1 &
    echo $! >"$SALIDA/app.pid"
    for _ in $(seq 60); do
      if curl -sf -o /dev/null http://127.0.0.1:3101/api/salud; then
        echo "→ App en http://127.0.0.1:3101"
        exit 0
      fi
      sleep 0.5
    done
    echo "✗ La app no respondió. Revisa $SALIDA/app.log" >&2
    exit 1
    ;;
  parar) parar ;;
  limitar)
    contenedores | xargs -r docker update --cpuset-cpus 0-1 >/dev/null
    docker update --memory 1g --memory-swap 1g "$BASE" >/dev/null
    echo "→ Supabase en los núcleos 0 y 1; base en 1 GB"
    ;;
  soltar)
    contenedores | xargs -r docker update --cpuset-cpus "0-$(($(nproc) - 1))" >/dev/null
    docker update --memory 64g --memory-swap 64g "$BASE" >/dev/null
    echo "→ Sin límite"
    ;;
  *)
    sed -n '2,8p' "$0"
    exit 1
    ;;
esac
