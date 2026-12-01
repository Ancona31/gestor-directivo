#!/usr/bin/env bash
# Concurrencia real de los turnos de atención (0031): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_turnos.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores).
#
#   a) 50 tomas simultáneas desde 5 kioskos con cupo 40: 40 números distintos del 1 al 40, las
#      otras 10 reciben "por hoy ya no hay turnos" (GT002), sin bloqueos mutuos.
#   b) con el cupo lleno, 3 turnos simultáneos del jefe por la válvula: 41, 42 y 43, marcados.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
q_tolerante() { psql -X -q -At "$@" 2>&1 || true; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

uuid() { q -c "select gen_random_uuid()"; }
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; JEFE="$(uuid)"; PJEFE="$(uuid)"
D=(); for _ in 1 2 3 4 5; do D+=("$(uuid)"); done
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.turnos where unidad_id = '$UNIDAD';
delete from public.turnos_jornadas where unidad_id = '$UNIDAD';
delete from public.sesiones_dispositivo where unidad_id = '$UNIDAD';
delete from public.configuracion_historial where unidad_id = '$UNIDAD';
delete from public.configuracion_servicio where unidad_id = '$UNIDAD';
delete from public.medicos_base where unidad_id = '$UNIDAD';
delete from public.residentes where unidad_id = '$UNIDAD';
delete from public.personal where unidad_id = '$UNIDAD';
delete from privado.enlaces_acceso where unidad_id = '$UNIDAD';
delete from public.servicios where unidad_id = '$UNIDAD';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '${D[4]}', '$JEFE');
delete from auditoria.cambios where cadena_id = '$SERVICIO';
delete from auditoria.cadenas where cadena_id = '$SERVICIO';
SQL
  # Barrido de toda tabla con unidad_id y cero huérfanas (hallazgo 12: la lista de arriba no
  # conocía esperas_de_cama). Si queda algo, el guion falla.
  local barrido; barrido="$(mktemp)"
  if ! q -v unidades="$UNIDAD" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$barrido")"
    rm -rf "$TMP" "$barrido"
    exit 1
  fi
  rm -f "$barrido"
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia turnos');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Ortopedia turnos', 'turnos-$CORRIDA');
insert into public.configuracion_servicio (servicio_id, unidad_id, turnos_atencion) values
  ('$SERVICIO', '$UNIDAD', '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":40}');
insert into auth.users (id, is_anonymous)
  select unnest(array['${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '${D[4]}']::uuid[]), true;
insert into auth.users (id, is_anonymous) values ('$JEFE', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$PJEFE', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Turnos', '$JEFE');
SQL
TOKEN="$(q -c "select app.crear_enlace('$SERVICIO', 'kiosko')")"
for i in 0 1 2 3 4; do
  q -c "select (app.canjear_enlace('$TOKEN', '${D[$i]}', 'concurrencia', null)).id" >/dev/null
done
CURP="$(q -c "select 'PEPE800101HYNRRR0' || app.digito_verificador_curp('PEPE800101HYNRRR0')")"

BARRERA=$((RANDOM + 300000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}

echo "a) 50 tomas simultáneas con cupo 40"
abrir_barrera_en 1.5; sleep 0.4
for i in $(seq 50); do
  d="${D[$(( i % 5 ))]}"
  nss="$(printf '7%09d' "$i")"
  { esperar_barrera; cat <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub', '$d', false) is null;
select numero from app.fn_tomar_turno('$nss', '$CURP', 'Paciente Turno $i', 'duda', 'tablet');
SQL
  } | q_tolerante > "$TMP/a_$i.out" &
done
wait
numeros=$(cat "$TMP"/a_*.out | grep -E '^[0-9]+$' | sort -n | tr '\n' ',' | sed 's/,$//')
esperados=$(seq -s, 1 40)
[[ "$numeros" == "$esperados" ]] && bien "40 números distintos, del 1 al 40" || falla "números: $numeros"
sin_cupo=$(cat "$TMP"/a_*.out | grep -c "ya no hay turnos" || true)
[[ "$sin_cupo" == 10 ]] && bien "10 sin cupo" || falla "$sin_cupo sin cupo (se esperaban 10)"
otros=$(cat "$TMP"/a_*.out | grep ERROR | grep -vc "ya no hay turnos" || true)
[[ "$otros" == 0 ]] && bien "sin otros errores (ni bloqueos mutuos)" || { falla "$otros error(es)"; grep ERROR "$TMP"/a_*.out | grep -v "ya no hay" | head -3; }

echo "b) válvula del jefe con el cupo lleno"
abrir_barrera_en 0.8; sleep 0.3
for i in 1 2 3; do
  { esperar_barrera; cat <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub', '$JEFE', false) is null;
select (app.fn_turno_jefe('Urgente $i', 'conflicto')).numero;
SQL
  } | q_tolerante > "$TMP/b_$i.out" &
done
wait
numeros=$(cat "$TMP"/b_*.out | grep -E '^[0-9]+$' | sort -n | tr '\n' ',' | sed 's/,$//')
[[ "$numeros" == "41,42,43" ]] && bien "41, 42 y 43" || falla "válvula: $numeros"
marcados=$(q -c "select count(*) from public.turnos where servicio_id = '$SERVICIO' and fuera_de_cupo")
[[ "$marcados" == 3 ]] && bien "los 3 quedan marcados fuera de cupo" || falla "$marcados marcados"
rota=$(q -c "select coalesce((auditoria.verificar_cadena('$SERVICIO')).motivo, 'íntegra')")
[[ "$rota" == "íntegra" ]] && bien "cadena de auditoría íntegra" || falla "cadena: $rota"

exit $fallas
