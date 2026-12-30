#!/usr/bin/env bash
# Base de datos local para pruebas: recrea la base, aplica el sustituto de auth,
# las migraciones en orden y, con "probar", corre supabase/tests/*.sql y *.sh.
# BD_CARRILES=4: las pruebas se reparten entre la base y tres copias (<base>_carril_N), a la vez: cada carril toma
# la siguiente libre. Son las mismas pruebas; necesita poder crear bases (no sirve en Supabase).
# BD_LIMPIAR_CADA=10: «vacuum» cada 10 pruebas, en cada carril, para el CI, que corre con la limpieza automática (autovacuum)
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

# correr_pruebas <base> <carril>: una tras otra, las que ningún otro carril haya tomado. Imprime «✓» o «✗» por cada
# una, y anota su nombre en <carril>.hechas para comprobar al final que ninguna se quedó sin correr.
correr_pruebas() {
  local base="$1" registro="$TEMPORAL/$2" i archivo nombre fallas=0 ejecutar hechas=0
  for i in "${!PRUEBAS[@]}"; do
    # Con «noclobber», crear el archivo solo le sale bien a uno: así se toma cada prueba («mkdir» dejó pasar a dos en GitHub).
    (set -o noclobber && : >"$TEMPORAL/tomada_$i") 2>/dev/null || continue
    archivo="${PRUEBAS[i]}" nombre="$(basename "${PRUEBAS[i]}")"
    if [[ "$archivo" == *.sh ]]; then
      ejecutar=(env BD_LOCAL="$base" bash "$archivo")
    else
      ejecutar=(sql -d "$base" -f "$archivo")
    fi
    if "${ejecutar[@]}" >"$registro" 2>&1; then
      # Con lo que una prueba en verde avisa que sigue pendiente (supabase/tests/lib/guardados.sh).
      { echo "✓ $nombre"; grep -F '⚠' "$registro" || true; } >"$registro.texto"
    else
      { echo "✗ $nombre"; cat "$registro"; } >"$registro.texto"; fallas=1
    fi
    # De una sola escritura (bash escribe renglón por renglón), para no revolverse con el de otro carril.
    cat "$registro.texto"
    echo "$nombre" >>"$registro.hechas"
    hechas=$((hechas + 1))
    if ((${BD_LIMPIAR_CADA:-0} > 0 && hechas % ${BD_LIMPIAR_CADA:-1} == 0)); then
      # Sin paralelo: con una tabla grande pide más memoria compartida (64 MB) que la del contenedor del CI.
      sql -d "$base" -c "vacuum (parallel 0)" || fallas=1
    fi
  done
  return $fallas
}

# Pruebas .sql (transacción con rollback) y luego guiones .sh (p. ej. concurrencia con
# varias conexiones), que reciben la base en BD_LOCAL y deben dejarla como la encontraron.
probar() {
  local fallas=0 i carriles="${BD_CARRILES:-1}"
  [[ "$carriles" =~ ^[1-9]$ ]] || { echo "✗ BD_CARRILES debe ser de 1 a 9: $carriles" >&2; return 1; }
  # Carpeta propia de esta corrida: varios escritores (o bd-reloj.sh) pueden probar a la vez.
  TEMPORAL="$(mktemp -d)" || return 1
  PIDS=()
  trap '((${#PIDS[@]} == 0)) || kill "${PIDS[@]}" 2>/dev/null || true; rm -rf "$TEMPORAL"' EXIT
  shopt -s nullglob
  # Las pruebas crean cientos de servicios; sin esto cada uno nacería con sus 141 sistemas de
  # material de fábrica y la corrida tardaría el doble. La prueba que sí los necesita lo apaga
  # con «set app.sin_siembra_material = off» (ver supabase/tests/1271_material_sistemas.sql).
  # Solo lo respeta un superusuario: en Supabase («supabase:probar») la fábrica siempre entra, así que
  # la prueba que cuenta sistemas exactos apaga el disparador (ver 1276_material_excel.sql).
  export PGOPTIONS="${PGOPTIONS:-} -c app.sin_siembra_material=on"

  # La que tarda más que todas empieza primero; si no, al final se le espera sola.
  local todas=("$RAIZ"/supabase/tests/*.sql "$RAIZ"/supabase/tests/*.sh) larga=825_acceso_frenos_escenarios.sql
  PRUEBAS=("$RAIZ"/supabase/tests/$larga*)
  for i in "${todas[@]}"; do [[ "$i" == */"$larga" ]] || PRUEBAS+=("$i"); done
  # Las copias, antes de empezar: copiar exige que nadie use la base.
  for ((i = 2; i <= carriles; i++)); do
    sql -d postgres -c "drop database if exists ${BD}_carril_$i with (force)" \
      -c "create database ${BD}_carril_$i template ${BD}" || return 1
  done
  for ((i = 2; i <= carriles; i++)); do
    correr_pruebas "${BD}_carril_$i" "$i" &
    PIDS+=($!)
  done
  correr_pruebas "$BD" 1 || fallas=1
  for i in "${PIDS[@]}"; do wait "$i" || fallas=1; done
  PIDS=()
  for ((i = 2; i <= carriles; i++)); do
    sql -d postgres -c "drop database if exists ${BD}_carril_$i with (force)" || fallas=1
  done
  # Cada archivo de supabase/tests debe haber corrido, y una sola vez.
  if ! diff <(printf '%s\n' "${PRUEBAS[@]##*/}" | sort) <(sort "$TEMPORAL"/*.hechas); then
    echo "✗ No corrieron todas las pruebas, una vez cada una (arriba, las que faltan o sobran)."
    fallas=1
  fi
  echo "Pruebas de base: $(cat "$TEMPORAL"/*.hechas | wc -l) de ${#PRUEBAS[@]} (carriles: $carriles)."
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
