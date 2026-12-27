#!/usr/bin/env bash
# 1392 con dos conexiones: una guarda un paciente (o una cirugía) mientras la otra corrige la hora del hospital.
#   1. El paciente va primero, sin confirmar: el cambio lo espera y, al confirmarse, se rechaza.
#   2. Si ese paciente se deshace, el cambio que esperaba sí pasa.
#   3. El cambio va primero: el paciente lo espera y entra ya con la hora nueva.
#   4. Con una foto fija de la base (repeatable read) no se vería al paciente: el cambio se rechaza.
#   5. En la vecina se guarda sin esperar; y dos pacientes del mismo hospital no se esperan entre sí.
# Uso: BD_LOCAL=<base> supabase/tests/1392_zona_fija_a_la_vez.sh   (la base ya con migraciones). Todo inventado; al final se borra.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

A=13850000-0000-4000-8000-0000000000a0
B=13850000-0000-4000-8000-0000000000b0
SA=13850000-0000-4000-8000-0000000000a1
SB=13850000-0000-4000-8000-0000000000b1
HOSPITAL_A=13850000-0000-4000-8000-0000000000a2
TMP="$(mktemp -d)"
FALLAS=0
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
falla() { echo "✗ $1"; FALLAS=1; }

vaciar() {
  q -c "set session_replication_role = replica;
        delete from public.pacientes where unidad_id in ('$A', '$B');
        delete from public.cirugias_otros_servicios where unidad_id in ('$A', '$B');"
}
limpiar() {
  local salida=$?
  wait || true
  vaciar || salida=1
  q -v unidades="$A,$B" -f supabase/tests/lib/barrer_unidades.sql >/dev/null || salida=1
  q -c "set session_replication_role = replica;
        delete from auditoria.cambios where cadena_id in ('$SA', '$SB', '$A', '$B');
        delete from auditoria.cadenas where cadena_id in ('$SA', '$SB', '$A', '$B');
        delete from auditoria.cambios where cadena_id = '$GENERAL' and registro_id in ('$A', '$B');
        update auditoria.cadenas set posicion = $ANTES, ultimo_hash = (select c.hash from auditoria.cambios c where c.cadena_id = '$GENERAL' and c.posicion = $ANTES)
         where cadena_id = '$GENERAL' and not exists (select from auditoria.cambios c where c.cadena_id = '$GENERAL' and c.posicion > $ANTES);" || salida=1
  rm -rf "$TMP"
  exit $salida
}
trap limpiar EXIT
# La bitácora de lo que no es de un servicio (los hospitales) es de todos: al final se deja como estaba.
GENERAL=00000000-0000-0000-0000-000000000000
ANTES="$(q -c "select coalesce(max(posicion), 0) from auditoria.cadenas where cadena_id = '$GENERAL'")"

q <<SQL
insert into public.unidades (id, nombre, zona_horaria) values
  ('$A', 'Hospital A de prueba', 'America/Mexico_City'), ('$B', 'Hospital B de prueba', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, clave, nombre) values ('$SA', '$A', 'prueba-1392', 'Servicio A'), ('$SB', '$B', 'prueba-1392', 'Servicio B');
insert into public.servicios_hospital (id, unidad_id, servicio_id, nombre, abreviatura, color, opera) values ('$HOSPITAL_A', '$A', '$SA', 'Otro servicio', 'Ot', 1, true);
SQL

paciente() { echo "insert into public.pacientes (unidad_id, servicio_id, nombre_completo, provisional) values ('$1', '$2', 'Paciente de Prueba', true)"; }
CIRUGIA="insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre) values ('$A', '$SA', '$HOSPITAL_A', 'Paciente de Prueba')"
CAMBIO="update public.unidades set zona_horaria = 'America/Tijuana' where id = '$A'"
zona() { q -c "select zona_horaria from public.unidades where id = '$A'"; }

# primero «nombre» «consulta»: la hace en una transacción que se queda abierta hasta que se le escriba cómo termina.
primero() {
  mkfifo "$TMP/$1"
  psql -X -q -At -v ON_ERROR_STOP=1 <"$TMP/$1" >"$TMP/$1.log" 2>&1 &
  PRIMERO=$!
  exec 7>"$TMP/$1"
  printf 'begin;\n%s;\n\\echo listo\n' "$2" >&7
  for _ in $(seq 100); do
    if grep -q '^listo' "$TMP/$1.log"; then return; fi
    sleep 0.1
  done
  falla "$1: no arrancó"; cat "$TMP/$1.log"
}
terminar() { printf '%s;\n' "$1" >&7; exec 7>&-; wait "$PRIMERO" || falla "la primera no terminó"; }
# segundo «nombre» «consulta»: aparte; esperando dice si se quedó en un candado (o si ya terminó).
segundo() {
  PGAPPNAME="zona_$1" psql -X -q -At -v ON_ERROR_STOP=1 -c "$2" >"$TMP/$1.2.log" 2>&1 &
  SEGUNDO=$!
}
espera() {
  for _ in $(seq 100); do
    if [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'zona_$1' and wait_event_type = 'Lock'")" == 1 ]]; then return 0; fi
    if ! kill -0 "$SEGUNDO" 2>/dev/null; then return 1; fi
    sleep 0.1
  done
  return 1
}

# 1. Lo que entra va primero.
for caso in paciente cirugia; do
  if [[ "$caso" == paciente ]]; then primero "$caso" "$(paciente "$A" "$SA")"; else primero "$caso" "$CIRUGIA"; fi
  segundo "$caso" "$CAMBIO"
  espera "$caso" || falla "$caso: el cambio de hora no lo esperó"
  terminar commit
  if wait "$SEGUNDO"; then falla "$caso: la hora cambió con alguien ya dentro"; fi
  grep -q "La hora del hospital ya no se puede cambiar" "$TMP/$caso.2.log" || { falla "$caso: no dijo por qué"; cat "$TMP/$caso.2.log"; }
  [[ "$(zona)" == America/Mexico_City ]] || falla "$caso: quedó con otra hora"
  vaciar
  q -c "update public.unidades set zona_horaria = 'America/Mexico_City' where id = '$A'"
done

# 2. Se deshace.
primero deshecho "$(paciente "$A" "$SA")"
segundo deshecho "$CAMBIO"
espera deshecho || falla "deshecho: no esperó"
terminar rollback
wait "$SEGUNDO" || { falla "deshecho: el cambio debió pasar"; cat "$TMP/deshecho.2.log"; }
[[ "$(zona)" == America/Tijuana ]] || falla "deshecho: no cambió"
q -c "update public.unidades set zona_horaria = 'America/Mexico_City' where id = '$A'"

# 3. El cambio va primero; en la vecina se guarda sin esperar.
primero cambio "$CAMBIO"
segundo cambio "$(paciente "$A" "$SA")"
espera cambio || falla "cambio: el paciente no lo esperó"
q -c "set statement_timeout = '5s'" -c "$(paciente "$B" "$SB")" || falla "la vecina esperó"
terminar commit
wait "$SEGUNDO" || { falla "cambio: el paciente debió entrar"; cat "$TMP/cambio.2.log"; }
[[ "$(zona)" == America/Tijuana ]] || falla "cambio: no cambió"
if q -c "update public.unidades set zona_horaria = 'America/Cancun' where id = '$A'" 2>/dev/null; then falla "cambio: otra vez, ya con su paciente"; fi
vaciar

# 4. Una foto fija de la base.
if q -c "begin isolation level repeatable read; select count(*) from public.pacientes; update public.unidades set zona_horaria = 'America/Cancun' where id = '$A'; commit" >/dev/null 2>&1; then
  falla "la hora cambió con una foto fija de la base"
fi

# 5. Los ingresos no se esperan entre sí.
primero ingresos "$(paciente "$A" "$SA")"
q -c "set statement_timeout = '5s'" -c "$(paciente "$A" "$SA")" || falla "un ingreso esperó a otro"
terminar commit

if [[ $FALLAS == 0 ]]; then echo "✓ la hora no cambia con un paciente o una cirugía entrando a la vez"; fi
exit $FALLAS
