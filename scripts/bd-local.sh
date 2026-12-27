#!/usr/bin/env bash
# Base de datos local para pruebas: recrea la base, aplica el sustituto de auth,
# las migraciones en orden y, con "probar", corre supabase/tests/*.sql y *.sh.
# BD_APARTE=1: las pruebas de supabase/tests/aparte.txt corren en una copia de la base (<base>_aparte),
# a la vez que las demás. Son las mismas pruebas; necesita poder crear bases (no sirve en Supabase).
# BD_LIMPIAR_CADA=10: «vacuum» cada 10 pruebas, para el CI, que corre con la limpieza automática (autovacuum)
# apagada. Lo que cada prueba deshace deja espacio muerto: sin limpiar, las últimas tardan 2 a 4 veces más.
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
    # «discard all» no corre dentro de una transacción: si el archivo dejó una abierta (un «begin» sin su «commit»),
    # aquí falla. Sin esto se deshacía todo al cerrar y la migración salía en verde.
    sql -d "$BD" -f "$archivo" -c "discard all" || {
      echo "✗ $(basename "$archivo"): falló, o dejó una transacción sin terminar (falta «commit»)." >&2
      return 1
    }
  done
}

# correr_pruebas <base> <registro> <archivo>...: una tras otra; «✓» o «✗» por cada una, y su nombre
# en <registro>.hechas para comprobar al final que ninguna se quedó sin correr.
correr_pruebas() {
  local base="$1" registro="$2" archivo fallas=0 ejecutar hechas=0
  shift 2
  for archivo in "$@"; do
    if [[ "$archivo" == *.sh ]]; then
      ejecutar=(env BD_LOCAL="$base" bash "$archivo")
    else
      ejecutar=(sql -d "$base" -f "$archivo")
    fi
    if "${ejecutar[@]}" >"$registro" 2>&1; then
      echo "✓ $(basename "$archivo")"
      # Lo que una prueba en verde avisa que sigue pendiente (supabase/tests/lib/guardados.sh).
      grep -F '⚠' "$registro" || true
    else
      echo "✗ $(basename "$archivo")"; cat "$registro"; fallas=1
    fi
    basename "$archivo" >>"$registro.hechas"
    hechas=$((hechas + 1))
    if ((${BD_LIMPIAR_CADA:-0} > 0 && hechas % ${BD_LIMPIAR_CADA:-1} == 0)); then
      sql -d "$base" -c vacuum || fallas=1
    fi
  done
  return $fallas
}

# Pruebas .sql (transacción con rollback) y luego guiones .sh (p. ej. concurrencia con
# varias conexiones), que reciben la base en BD_LOCAL y deben dejarla como la encontraron.
probar() {
  local fallas=0 archivo nombre todas=() juntas=() aparte=()
  # Carpeta propia de esta corrida: varios escritores (o bd-reloj.sh) pueden probar a la vez.
  TEMPORAL="$(mktemp -d)" || return 1
  : >"$TEMPORAL/juntas.hechas"
  PID_APARTE=""
  trap '[[ -z "$PID_APARTE" ]] || kill "$PID_APARTE" 2>/dev/null || true; rm -rf "$TEMPORAL"' EXIT
  shopt -s nullglob
  # Las pruebas crean cientos de servicios; sin esto cada uno nacería con sus 141 sistemas de
  # material de fábrica y la corrida tardaría el doble. La prueba que sí los necesita lo apaga
  # con «set app.sin_siembra_material = off» (ver supabase/tests/1271_material_sistemas.sql).
  # Solo lo respeta un superusuario: en Supabase («supabase:probar») la fábrica siempre entra, así que
  # la prueba que cuenta sistemas exactos apaga el disparador (ver 1276_material_excel.sql).
  export PGOPTIONS="${PGOPTIONS:-} -c app.sin_siembra_material=on"

  todas=("$RAIZ"/supabase/tests/*.sql "$RAIZ"/supabase/tests/*.sh)
  if [[ "${BD_APARTE:-0}" == 1 ]]; then
    while read -r nombre; do
      archivo="$RAIZ/supabase/tests/$nombre"
      [[ -f "$archivo" ]] || { echo "✗ supabase/tests/aparte.txt nombra una prueba que no existe: $nombre" >&2; return 1; }
      aparte+=("$archivo")
    done < <(grep -vE '^[[:space:]]*(#|$)' "$RAIZ/supabase/tests/aparte.txt")
    ((${#aparte[@]})) || { echo "✗ supabase/tests/aparte.txt no existe o está vacío" >&2; return 1; }
  fi
  for archivo in "${todas[@]}"; do
    [[ " ${aparte[*]} " == *" $archivo "* ]] || juntas+=("$archivo")
  done

  if ((${#aparte[@]})); then
    sql -d postgres -c "drop database if exists ${BD}_aparte with (force)" \
      -c "create database ${BD}_aparte template ${BD}" || return 1
    correr_pruebas "${BD}_aparte" "$TEMPORAL/aparte" "${aparte[@]}" >"$TEMPORAL/aparte.salida" 2>&1 &
    PID_APARTE=$!
  fi
  correr_pruebas "$BD" "$TEMPORAL/juntas" "${juntas[@]}" || fallas=1
  if [[ -n "$PID_APARTE" ]]; then
    wait "$PID_APARTE" || fallas=1
    PID_APARTE=""
    echo "── En su propia base, a la vez que las demás:"
    cat "$TEMPORAL/aparte.salida"
    sql -d postgres -c "drop database if exists ${BD}_aparte with (force)" || fallas=1
  fi
  # Cada archivo de supabase/tests debe haber corrido, y una sola vez.
  if ! diff <(printf '%s\n' "${todas[@]##*/}" | sort) <(sort "$TEMPORAL"/*.hechas); then
    echo "✗ No corrieron todas las pruebas, una vez cada una (arriba, las que faltan o sobran)."
    fallas=1
  fi
  echo "Pruebas de base: $(cat "$TEMPORAL"/*.hechas | wc -l) de ${#todas[@]} (${#aparte[@]} aparte)."
  return $fallas
}

case "${1:-}" in
  reiniciar) reiniciar ;;
  probar) probar ;;
  # Sin «&&»: con él, bash deja de detenerse dentro de reiniciar y una migración rota no se nota.
  todo)
    reiniciar
    probar
    ;;
  *) echo "uso: $0 reiniciar|probar|todo" >&2; exit 2 ;;
esac
