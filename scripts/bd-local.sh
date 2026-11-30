#!/usr/bin/env bash
# Base de datos local para pruebas: recrea la base, aplica el sustituto de auth,
# las migraciones en orden y, con "probar", corre supabase/tests/*.sql.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"

sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

reiniciar() {
  sql -d postgres -c "drop database if exists ${BD} with (force)" -c "create database ${BD}"
  sql -d "$BD" -f "$RAIZ/supabase/local/sustituto_auth.sql"
  for archivo in "$RAIZ"/supabase/migrations/*.sql; do
    echo "→ $(basename "$archivo")"
    sql -d "$BD" -f "$archivo"
  done
}

# Pruebas .sql (transacción con rollback) y luego guiones .sh (p. ej. concurrencia con
# varias conexiones), que reciben la base en BD_LOCAL y deben dejarla como la encontraron.
probar() {
  local fallas=0
  # Registro propio de esta corrida: varios escritores (o bd-reloj.sh) pueden probar a la vez.
  REGISTRO="$(mktemp)"
  trap 'rm -f "$REGISTRO"' RETURN
  shopt -s nullglob
  for archivo in "$RAIZ"/supabase/tests/*.sql "$RAIZ"/supabase/tests/*.sh; do
    if [[ "$archivo" == *.sh ]]; then
      ejecutar=(env BD_LOCAL="$BD" bash "$archivo")
    else
      ejecutar=(sql -d "$BD" -f "$archivo")
    fi
    if "${ejecutar[@]}" >"$REGISTRO" 2>&1; then
      echo "✓ $(basename "$archivo")"
    else
      echo "✗ $(basename "$archivo")"; cat "$REGISTRO"; fallas=1
    fi
  done
  return $fallas
}

case "${1:-}" in
  reiniciar) reiniciar ;;
  probar) probar ;;
  todo) reiniciar && probar ;;
  *) echo "uso: $0 reiniciar|probar|todo" >&2; exit 2 ;;
esac
