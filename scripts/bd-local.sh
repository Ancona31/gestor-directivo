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
  # Datos de referencia (catálogos), después de las migraciones.
  for archivo in "$RAIZ"/supabase/seed/*.sql; do
    [ -e "$archivo" ] || continue
    echo "→ seed/$(basename "$archivo")"
    sql -d "$BD" -f "$archivo"
  done
}

probar() {
  local fallas=0
  for archivo in "$RAIZ"/supabase/tests/*.sql; do
    if sql -d "$BD" -f "$archivo" >/tmp/bd-prueba.log 2>&1; then
      echo "✓ $(basename "$archivo")"
    else
      echo "✗ $(basename "$archivo")"; cat /tmp/bd-prueba.log; fallas=1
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
