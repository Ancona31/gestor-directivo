#!/usr/bin/env bash
# Prueba cruzada SQL ↔ TS de las reglas de la consulta externa (0890).
# Uso: BD_LOCAL=<base> supabase/tests/externa_cruzada.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`.
#
# supabase/tests/lib/externa-casos.txt es el acuerdo entre los dos lados: el espejo en TS lo
# reproduce (src/lib/dominio/quirofano/externa-cruzada.test.ts) y aquí la base también:
#   V  app.vence_protocolo y app.estado_vigencia (vigencia de cada punto del protocolo)
#   I  app.dias_de_incapacidad y «prolongada» (> umbral), como app.cola_externa
#   S  app.semaforo_espera
# Solo funciones puras: no escribe nada.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
ACUERDO="$RAIZ/supabase/tests/lib/externa-casos.txt"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

v="" i="" s="" n=0
while IFS='|' read -r tipo a b c d e f; do
  n=$((n + 1))
  case "$tipo" in
    V) v+="${v:+,}($n, date '$a', $b, date '$c')" ;;
    I) i+="${i:+,}($n, date '$a', date '$b', $c)" ;;
    S) s+="${s:+,}($n, $a, $b)" ;;
  esac
done <"$ACUERDO"

psql -X -q -At -v ON_ERROR_STOP=1 >"$TMP/base" <<SQL
select 'V|' || x.f || '|' || x.m || '|' || x.h || '|' || app.vence_protocolo(x.f, x.m) || '|'
       || (app.vence_protocolo(x.f, x.m) - x.h) || '|' || app.estado_vigencia(app.vence_protocolo(x.f, x.m), x.h)
  from (values $v) as x (n, f, m, h) order by x.n;
select 'I|' || x.i || '|' || x.h || '|' || x.u || '|' || app.dias_de_incapacidad(x.i, x.h) || '|'
       || (app.dias_de_incapacidad(x.i, x.h) > x.u)
  from (values $i) as x (n, i, h, u) order by x.n;
select 'S|' || x.d || '|' || x.u || '|' || app.semaforo_espera(x.d, x.u)
  from (values $s) as x (n, d, u) order by x.n;
SQL

for t in V I S; do
  grep "^$t|" "$ACUERDO" >"$TMP/esperado"
  grep "^$t|" "$TMP/base" | sed -e 's/|t$/|true/' -e 's/|f$/|false/' >"$TMP/obtenido" || true
  renglones="$(wc -l <"$TMP/esperado")"
  if [[ "$renglones" -eq 0 ]]; then
    falla "$t: el acuerdo no trae renglones"
  elif diff -u "$TMP/esperado" "$TMP/obtenido" >"$TMP/dif"; then
    bien "$t: $renglones renglones iguales a los del espejo en TS"
  else
    falla "$t: la base no da lo mismo que TS"; head -n 30 "$TMP/dif"
  fi
done

exit "$fallas"
