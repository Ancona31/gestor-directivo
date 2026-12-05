#!/usr/bin/env bash
# Corre la suite de base de datos "como si fuera" otra hora de Mérida, sin tocar el esquema.
#
#   scripts/bd-reloj.sh "2026-11-30 07:57" ["2026-12-31 23:55" ...]
#   BD_RELOJ_ACCION=probar scripts/bd-reloj.sh "07:05"      (hora sola = hoy en Mérida)
#   BD_RELOJ_ACCION=demo scripts/bd-reloj.sh "07:02"        (la prueba de la demo: probar-demo.sh)
#   BD_RELOJ_ACCION=vaciar scripts/bd-reloj.sh "07:02"      (la prueba de vaciar: probar-vaciar.sh)
#
# Cómo: levanta un Postgres 16 DESECHABLE (initdb en un directorio temporal, puerto propio,
# solo localhost) con libfaketime precargado y un desfase fijo respecto del reloj real; luego
# corre scripts/bd-local.sh (todo, por omisión) contra él, con el mismo desfase en el cliente; con
# BD_RELOJ_ACCION=demo corre en su lugar scripts/probar-demo.sh (siembra, resiembra y retira), y
# BD_RELOJ_ACCION=vaciar, scripts/probar-vaciar.sh (vacía los pacientes de dos unidades y vuelve a sembrar).
# El reloj avanza normalmente desde la hora pedida. Al terminar detiene y borra ese servidor.
#
# Por qué fuera de la base: un reloj desplazable dentro de Postgres (p. ej. app.ahora() leyendo
# un parámetro de sesión) abriría una puerta en producción: cualquier rol puede fijar un
# parámetro con punto (set_config) y con él burlar plazos de deshacer, caducidades, bloqueos de
# PIN y sellos de auditoría. libfaketime solo existe en este servidor de pruebas.
#
# Requisitos: PostgreSQL 16 de servidor (initdb/pg_ctl) y libfaketime
# (Debian/Ubuntu: apt-get install postgresql-16 faketime). No usa Docker.
# Variables: BD_RELOJ_PUERTO (por omisión 55432; en paralelo, consecutivos), BD_RELOJ_ACCION
# (todo|probar|reiniciar|demo|vaciar), BD_RELOJ_PARALELO=1 (todas las horas a la vez),
# BD_RELOJ_ZONA_SERVIDOR (timezone del servidor, UTC por omisión),
# PG_BIN (directorio de initdb/pg_ctl), FAKETIME_LIB (ruta de libfaketime.so.1).
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
PUERTO="${BD_RELOJ_PUERTO:-55432}"
ACCION="${BD_RELOJ_ACCION:-todo}"
# Zona de sesión del servidor (CI y Supabase: UTC). Otra zona prueba que nada dependa de ella.
ZONA_SERVIDOR="${BD_RELOJ_ZONA_SERVIDOR:-UTC}"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/16/bin 2>/dev/null || dirname "$(command -v initdb)")}"
FAKETIME_LIB="${FAKETIME_LIB:-$(ls /usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1 \
  /usr/lib/aarch64-linux-gnu/faketime/libfaketime.so.1 /usr/lib/faketime/libfaketime.so.1 \
  /usr/local/lib/faketime/libfaketime.so.1 2>/dev/null | head -1 || true)}"

[[ $# -ge 1 ]] || { echo "uso: $0 \"AAAA-MM-DD HH:MM\" | \"HH:MM\" ..." >&2; exit 2; }
[[ -x "$PG_BIN/initdb" ]] || { echo "✗ No hay initdb de PostgreSQL 16 (PG_BIN=$PG_BIN)." >&2; exit 2; }
[[ -f "$FAKETIME_LIB" ]] || { echo "✗ No hay libfaketime (apt-get install faketime)." >&2; exit 2; }

# Postgres no arranca como root: en un contenedor de desarrollo se usa el usuario postgres.
como() { if [[ "$(id -u)" == 0 ]]; then runuser -u postgres -- "$@"; else "$@"; fi; }

DIRS=()
detener_todo() {
  local d
  for d in "${DIRS[@]}"; do
    if [[ -d "$d" ]]; then
      como "$PG_BIN/pg_ctl" -D "$d/datos" -m immediate stop >/dev/null 2>&1 || true
      rm -rf "$d"
    fi
  done
}
trap detener_todo EXIT
trap 'exit 130' INT TERM

# una_hora <AAAA-MM-DD HH:MM[:SS] de Mérida> <puerto> <directorio>: servidor desechable con el
# reloj desplazado, bd-local.sh contra él, y lo detiene. Devuelve el estado de bd-local.sh.
una_hora() {
  local hora="$1" puerto="$2" dir="$3" objetivo desfase signo reloj estado=0
  objetivo="$(date -d "TZ=\"America/Merida\" $hora" +%s)"
  desfase="$((objetivo - $(date +%s)))"
  # "+Ns"/"-Ns": desfase fijo, el mismo en postmaster, backends y cliente; el reloj sigue corriendo.
  signo=""; if ((desfase >= 0)); then signo="+"; fi
  local reloj_falso=(env LD_PRELOAD="$FAKETIME_LIB" FAKETIME="${signo}${desfase}s" FAKETIME_DONT_FAKE_MONOTONIC=1)

  chmod 755 "$dir"
  if [[ "$(id -u)" == 0 ]]; then chown postgres "$dir"; fi
  como "$PG_BIN/initdb" -D "$dir/datos" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null || return 3
  como "${reloj_falso[@]}" "$PG_BIN/pg_ctl" -D "$dir/datos" -l "$dir/servidor.log" -w -o \
    "-p $puerto -k $dir -c listen_addresses=localhost -c timezone=$ZONA_SERVIDOR -c fsync=off -c full_page_writes=off" \
    start >/dev/null || { cat "$dir/servidor.log"; return 3; }

  reloj="$(psql -X -At -h localhost -p "$puerto" -U postgres -d postgres \
    -c "select to_char(now() at time zone 'America/Merida', 'YYYY-MM-DD HH24:MI:SS (Dy)')")"
  echo "══ Mérida $reloj ══"
  local guion=("$RAIZ/scripts/bd-local.sh" "$ACCION") bd=gestor_reloj
  if [[ "$ACCION" == demo ]]; then guion=("$RAIZ/scripts/probar-demo.sh"); bd=gestor_reloj_demo; fi
  if [[ "$ACCION" == vaciar ]]; then guion=("$RAIZ/scripts/probar-vaciar.sh"); bd=gestor_reloj_vaciar; fi
  "${reloj_falso[@]}" PGHOST=localhost PGPORT="$puerto" PGUSER=postgres PGPASSWORD=postgres \
    BD_LOCAL="$bd" "${guion[@]}" || estado=$?
  como "$PG_BIN/pg_ctl" -D "$dir/datos" -m fast stop >/dev/null 2>&1 || true
  return $estado
}

horas=()
for hora in "$@"; do
  [[ "$hora" == *-* ]] || hora="$(TZ=America/Merida date +%F) $hora"
  date -d "TZ=\"America/Merida\" $hora" +%s >/dev/null 2>&1 || { echo "✗ Hora inválida: $hora" >&2; exit 2; }
  horas+=("$hora")
done

# BD_RELOJ_PARALELO=1: todas las horas a la vez (puertos consecutivos); la salida de cada una se
# imprime completa al terminar. Por omisión, una tras otra.
declare -A estado_de
if [[ "${BD_RELOJ_PARALELO:-0}" == 1 ]]; then
  declare -A pid_de
  i=0
  for hora in "${horas[@]}"; do
    d="$(mktemp -d)"; DIRS+=("$d")
    una_hora "$hora" "$((PUERTO + i))" "$d" >"$d.salida" 2>&1 &
    pid_de[$hora]=$!; i=$((i + 1))
  done
  i=0
  for hora in "${horas[@]}"; do
    d="${DIRS[$i]}"; i=$((i + 1))
    estado_de[$hora]=0; wait "${pid_de[$hora]}" || estado_de[$hora]=$?
    cat "$d.salida"; rm -f "$d.salida"
  done
else
  for hora in "${horas[@]}"; do
    d="$(mktemp -d)"; DIRS+=("$d")
    estado_de[$hora]=0; una_hora "$hora" "$PUERTO" "$d" || estado_de[$hora]=$?
  done
fi

echo
echo "Matriz de horas (America/Merida), acción \"$ACCION\":"
fallas=0
for hora in "${horas[@]}"; do
  if [[ "${estado_de[$hora]}" == 0 ]]; then echo "  ✓ $hora"; else echo "  ✗ $hora"; fallas=1; fi
done
exit $fallas
