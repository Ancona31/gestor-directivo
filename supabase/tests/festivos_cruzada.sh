#!/usr/bin/env bash
# Prueba cruzada SQL ↔ TS de festivos y días hábiles (0870), diez años (2026–2035).
# Uso: BD_LOCAL=<base> supabase/tests/festivos_cruzada.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`.
#
# supabase/tests/lib/festivos-10-anios.txt es el acuerdo entre los dos lados: el espejo en TS lo
# reproduce (src/lib/dominio/quirofano/festivos-cruzada.test.ts) y aquí la base también:
#   F  app.festivos_de_fabrica(anio), 2026–2035
#   D  app.dias_habiles_entre_unidad en una unidad SIN cambios (otra unidad con cambios al lado)
#   U  app.festivos_de_unidad en la unidad con los cambios `C` (los anulados no cuentan)
#   H  app.dias_habiles_entre_unidad en esa unidad
# Todo dentro de una transacción que se deshace: no deja nada.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
ACUERDO="$RAIZ/supabase/tests/lib/festivos-10-anios.txt"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

# Comillas de SQL para un texto (el nombre puede llevar apóstrofo).
lit() { printf "'%s'" "${1//\'/\'\'}"; }

cambios="" ventanas="" n=0
while IFS='|' read -r tipo a b c d; do
  case "$tipo" in
    C)
      anulado="null"; [[ "$d" == "anulado" ]] && anulado="now()"
      cambios+="${cambios:+,}(date '$a', $(lit "$c"), '$b', $anulado)" ;;
    D) n=$((n + 1)); ventanas+="${ventanas:+,}($n, date '$a', date '$b')" ;;
  esac
done <"$ACUERDO"

psql -X -q -At -v ON_ERROR_STOP=1 >"$TMP/base" <<SQL
begin;
-- Dos unidades: A con los cambios del acuerdo, B (la vecina) sin cambios.
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000008700a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000008700a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000008700b1', '00000000-0000-0000-0000-0000008700a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000008700b2', '00000000-0000-0000-0000-0000008700a2', 'Ortopedia B', 'ortopedia');
insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio, anulado_en)
  select '00000000-0000-0000-0000-0000008700a1', '00000000-0000-0000-0000-0000008700b1', c.*
    from (values $cambios) as c (fecha, nombre, cambio, anulado_en);
select 'F|' || f.fecha || '|' || f.clave || '|' || f.nombre
  from generate_series(2026, 2035) a, app.festivos_de_fabrica(a) f order by f.fecha;
select 'D|' || v.d || '|' || v.h || '|'
       || app.dias_habiles_entre_unidad('00000000-0000-0000-0000-0000008700a2', v.d, v.h)
  from (values $ventanas) as v (n, d, h) order by v.n;
select 'U|' || f.fecha || '|' || f.nombre
  from app.festivos_de_unidad('00000000-0000-0000-0000-0000008700a1', date '2026-01-01', date '2035-12-31') f;
select 'H|' || v.d || '|' || v.h || '|'
       || app.dias_habiles_entre_unidad('00000000-0000-0000-0000-0000008700a1', v.d, v.h)
  from (values $ventanas) as v (n, d, h) order by v.n;
rollback;
SQL

for s in F D U H; do
  grep "^$s|" "$ACUERDO" >"$TMP/esperado"
  grep "^$s|" "$TMP/base" >"$TMP/obtenido" || true
  renglones="$(wc -l <"$TMP/esperado")"
  if [[ "$renglones" -eq 0 ]]; then
    falla "$s: el acuerdo no trae renglones"
  elif diff -u "$TMP/esperado" "$TMP/obtenido" >"$TMP/dif"; then
    bien "$s: $renglones renglones iguales a los del espejo en TS"
  else
    falla "$s: la base no da lo mismo que TS"; head -n 30 "$TMP/dif"
  fi
done

exit "$fallas"
