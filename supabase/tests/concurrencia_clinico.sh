#!/usr/bin/env bash
# Concurrencia real del ingreso al censo (0013): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_clinico.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores).
#
#   a) dos ingresos del mismo paciente (claves distintas) traslapados: una sola estancia.
#   b) ráfaga de 6 ingresos simultáneos del mismo NSS desde dos dispositivos: una estancia, una persona.
#   c) doble envío simultáneo con la misma clave de un paciente sin NSS: una estancia, una persona.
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
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; D1="$(uuid)"; D2="$(uuid)"
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.estancia_estados where servicio_id = '$SERVICIO';
delete from public.estancias where servicio_id = '$SERVICIO';
delete from public.pacientes where unidad_id = '$UNIDAD';
delete from public.sesiones_dispositivo where servicio_id = '$SERVICIO';
delete from privado.enlaces_acceso where servicio_id = '$SERVICIO';
delete from public.servicios where id = '$SERVICIO';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('$D1', '$D2');
SQL
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia clínica');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Ortopedia concurrencia', 'conc-$CORRIDA');
insert into auth.users (id, is_anonymous) values ('$D1', true), ('$D2', true);
SQL
# Dos dispositivos del ámbito personal canjean el mismo enlace.
TOKEN="$(q -c "select app.crear_enlace('$SERVICIO', 'personal')")"
for d in "$D1" "$D2"; do
  q -c "select (app.canjear_enlace('$TOKEN', '$d', 'concurrencia', null)).id" >/dev/null
done

BARRERA=$((RANDOM + 200000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}

# Llamada al ingreso como dispositivo $1, con clave $2 y NSS $3 (vacío = sin NSS), en su propia transacción.
ingreso_sql() {
  local nss_arg=""
  [[ -n "$3" ]] && nss_arg=", p_nss => '$3'"
  cat <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$1', true) is null;
select app.fn_ingresar_paciente(p_clave_idempotencia => '$2', p_nombre_completo => 'Paciente Concurrente',
  p_origen => 'urgencias', p_edad_al_ingreso => 60 $nss_arg) ->> 'estancia_id';
${4:-}
commit;
SQL
}

estancias_de() {
  q -c "select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
         where e.servicio_id = '$SERVICIO' and $1"
}

echo "a) dos ingresos traslapados del mismo paciente con claves distintas"
NSS_A="12345678903"
ingreso_sql "$D1" "$(uuid)" "$NSS_A" "select pg_sleep(1.5);" | q_tolerante > "$TMP/a1.out" &
sleep 0.5
ingreso_sql "$D2" "$(uuid)" "$NSS_A" | q_tolerante > "$TMP/a2.out"
wait
n=$(estancias_de "p.nss = '$NSS_A'")
[[ "$n" == 1 ]] && bien "una sola estancia" || { falla "estancias: $n"; cat "$TMP"/a*.out; }
id1=$(grep -E '^[0-9a-f-]{36}$' "$TMP/a1.out" || true); id2=$(grep -E '^[0-9a-f-]{36}$' "$TMP/a2.out" || true)
[[ -n "$id1" && "$id1" == "$id2" ]] && bien "ambos envíos reciben la misma estancia" \
  || { falla "ids distintos: '$id1' '$id2'"; cat "$TMP"/a*.out; }

echo "b) ráfaga de 6 ingresos simultáneos del mismo NSS"
NSS_B="00000000000"
abrir_barrera_en 0.8; sleep 0.3
for i in 1 2 3 4 5 6; do
  d="$D1"; (( i % 2 == 0 )) && d="$D2"
  { esperar_barrera; ingreso_sql "$d" "$(uuid)" "$NSS_B"; } | q_tolerante > "$TMP/b$i.out" &
done
wait
n=$(estancias_de "p.nss = '$NSS_B'")
personas=$(q -c "select count(*) from public.pacientes where unidad_id = '$UNIDAD' and nss = '$NSS_B'")
distintos=$(cat "$TMP"/b*.out | grep -E '^[0-9a-f-]{36}$' | sort -u | wc -l)
[[ "$n" == 1 ]] && bien "una sola estancia" || { falla "estancias: $n"; cat "$TMP"/b*.out; }
[[ "$personas" == 1 ]] && bien "una sola persona" || falla "personas: $personas"
[[ "$distintos" == 1 ]] && bien "los 6 envíos apuntan a la misma estancia" \
  || { falla "estancias distintas devueltas: $distintos"; cat "$TMP"/b*.out; }

echo "c) doble envío simultáneo con la misma clave, paciente sin NSS"
CLAVE="$(uuid)"
abrir_barrera_en 0.8; sleep 0.3
for d in "$D1" "$D2"; do
  { esperar_barrera; ingreso_sql "$d" "$CLAVE" ""; } | q_tolerante > "$TMP/c_$d.out" &
done
wait
n=$(q -c "select count(*) from public.estancias where clave_idempotencia = '$CLAVE'")
provisionales=$(q -c "select count(*) from public.pacientes where unidad_id = '$UNIDAD' and provisional")
[[ "$n" == 1 ]] && bien "una sola estancia" || { falla "estancias: $n"; cat "$TMP"/c_*.out; }
[[ "$provisionales" == 1 ]] && bien "una sola persona provisional" || falla "provisionales: $provisionales"

exit $fallas
