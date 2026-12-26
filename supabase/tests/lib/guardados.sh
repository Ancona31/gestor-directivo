# Para las pruebas de guardados que se pisan (supabase/tests/guardados_*.sh). Se carga con «source».
#
#   caso <id> <qué se pierde> <condición>
#     condición: «t» si NO se perdió nada; cualquier otra cosa, si se perdió.
#
# Los que todavía se pierden están en lib/guardados_pendientes.txt con su módulo: se avisan con «⚠» (bd-local.sh los
# enseña aunque la prueba pase) y no ponen el CI en rojo. La lista solo puede bajar:
#   · se pierde y no está en la lista  → falla: alguien rompió un guardado protegido.
#   · ya no se pierde y sigue en la lista → falla: quítalo de la lista en el mismo PR.
# Al terminar: «cierre_de_casos» (sale con 1 si algo falló).
GUARDADOS_MODULO="${GUARDADOS_MODULO:?falta GUARDADOS_MODULO}"
GUARDADOS_LISTA="${GUARDADOS_LISTA:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/guardados_pendientes.txt}"
declare -A GUARDADOS_VISTOS=()
guardados_fallas=0

caso() {
  local id="$1" que="$2" bien="$3" pendiente=0
  [[ -z "${GUARDADOS_VISTOS[$id]:-}" ]] || { echo "  ✗ caso repetido: $id"; guardados_fallas=1; }
  GUARDADOS_VISTOS[$id]=1
  grep -qxF "$GUARDADOS_MODULO $id" "$GUARDADOS_LISTA" && pendiente=1
  if [[ "$bien" == t && $pendiente == 0 ]]; then
    echo "  ✓ $id"
  elif [[ "$bien" == t ]]; then
    echo "  ✗ $id: ya no se pierde. Quítalo de lib/guardados_pendientes.txt"
    guardados_fallas=1
  elif [[ $pendiente == 1 ]]; then
    echo "  ⚠ pendiente de $GUARDADOS_MODULO · $id: $que"
  else
    echo "  ✗ $id: se pierde. $que"
    guardados_fallas=1
  fi
}

cierre_de_casos() {
  local modulo id
  while read -r modulo id; do
    if [[ "$modulo" == "$GUARDADOS_MODULO" && -z "${GUARDADOS_VISTOS[$id]:-}" ]]; then
      echo "  ✗ $id está en la lista de pendientes y ninguna prueba lo corre"
      guardados_fallas=1
    fi
  done <"$GUARDADOS_LISTA"
  return $guardados_fallas
}
