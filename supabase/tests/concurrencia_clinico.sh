#!/usr/bin/env bash
# Concurrencia real del ingreso al censo (0013): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_clinico.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores).
#
#   a) dos ingresos del mismo paciente (claves distintas) traslapados: una sola estancia.
#   b) ráfaga de 6 ingresos simultáneos del mismo NSS desde dos dispositivos: una estancia, una persona.
#   c) doble envío simultáneo con la misma clave de un paciente sin NSS: una estancia, una persona.
#   Con la auditoría activa (encadenado con candado por servicio al confirmar):
#   d) ingresos cruzados entre dos servicios de la unidad, cada uno sobre la persona registrada
#      por el otro: sin bloqueos mutuos (antes de 0014 se trababan al encadenar en dos cadenas).
#   e) ráfaga en un servicio con 6 conexiones: ingreso, cambio de estado, egreso, deshacer y
#      egreso, dos de ellas sobre la misma persona: sin bloqueos mutuos (antes de 0014,
#      deshacer y reingreso tomaban persona y estancia en orden opuesto), una estancia activa
#      por persona como máximo y cadenas íntegras.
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
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; SERVICIO2="$(uuid)"
D=(); for _ in 1 2 3 4 5 6 7; do D+=("$(uuid)"); done
D1="${D[0]}"; D2="${D[1]}"
CICLOS="${CLINICO_CICLOS:-120}"
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.estancia_egresos_deshechos where unidad_id = '$UNIDAD';
delete from public.estancia_estados where unidad_id = '$UNIDAD';
delete from public.estancias where unidad_id = '$UNIDAD';
delete from public.pacientes where unidad_id = '$UNIDAD';
delete from public.sesiones_dispositivo where unidad_id = '$UNIDAD';
delete from privado.enlaces_acceso where unidad_id = '$UNIDAD';
delete from public.servicios where unidad_id = '$UNIDAD';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '${D[4]}', '${D[5]}', '${D[6]}');
-- Solo las cadenas propias: la fila de la unidad vive en la cadena global, compartida con
-- todo lo demás; borrarla deja un hueco que verificar_cadena(null) delata como "hueco".
delete from auditoria.cambios where cadena_id in ('$SERVICIO', '$SERVICIO2');
delete from auditoria.cadenas where cadena_id in ('$SERVICIO', '$SERVICIO2');
SQL
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia clínica');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SERVICIO', '$UNIDAD', 'Ortopedia concurrencia', 'conc-$CORRIDA'),
  ('$SERVICIO2', '$UNIDAD', 'Cirugía concurrencia', 'conc2-$CORRIDA');
insert into auth.users (id, is_anonymous)
  select unnest(array['${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '${D[4]}', '${D[5]}', '${D[6]}']::uuid[]), true;
SQL
# Seis dispositivos del ámbito personal canjean el mismo enlace de SERVICIO; uno, el de SERVICIO2.
TOKEN="$(q -c "select app.crear_enlace('$SERVICIO', 'personal')")"
for i in 0 1 2 3 4 5; do
  q -c "select (app.canjear_enlace('$TOKEN', '${D[$i]}', 'concurrencia', null)).id" >/dev/null
done
TOKEN2="$(q -c "select app.crear_enlace('$SERVICIO2', 'personal')")"
q -c "select (app.canjear_enlace('$TOKEN2', '${D[6]}', 'concurrencia', null)).id" >/dev/null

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

# Sesión de un dispositivo para un guion psql completo (cada sentencia se confirma sola).
como() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false) is null;"; }
bloqueos() { cat "$@" | grep -c 'deadlock detected' || true; }

echo "d) ingresos cruzados entre dos servicios sobre personas del otro ($CICLOS ciclos c/u)"
NSS_D1="22222222220"; NSS_D2="33333333335"
{ como "${D[0]}"; echo "select app.fn_egresar((app.fn_ingresar_paciente(gen_random_uuid(), 'Persona de S1', 'urgencias', p_nss => '$NSS_D1', p_edad_al_ingreso => 50) ->> 'estancia_id')::uuid, 'alta') is null;"; } | q >/dev/null
{ como "${D[6]}"; echo "select app.fn_egresar((app.fn_ingresar_paciente(gen_random_uuid(), 'Persona de S2', 'urgencias', p_nss => '$NSS_D2', p_edad_al_ingreso => 50) ->> 'estancia_id')::uuid, 'alta') is null;"; } | q >/dev/null
cruzado() { # $1 dispositivo, $2 NSS de la persona del otro servicio, $3 etiqueta
  como "$1"
  for i in $(seq "$CICLOS"); do
    echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Persona', 'urgencias', p_nss => '$2', p_edad_al_ingreso => 50, p_alergias => array['$3$i'], p_telefono => '9990000000') ->> 'estancia_id' as e \\gset"
    echo "select app.fn_egresar(:'e', 'alta') is null;"
  done
}
cruzado "${D[6]}" "$NSS_D1" x | psql -X -q -At > "$TMP/d1.out" 2>&1 &
cruzado "${D[1]}" "$NSS_D2" y | psql -X -q -At > "$TMP/d2.out" 2>&1 &
wait
n=$(bloqueos "$TMP"/d*.out)
[[ "$n" == 0 ]] && bien "sin bloqueos mutuos" || falla "$n bloqueo(s) mutuo(s)"
otros=$(cat "$TMP"/d*.out | grep ERROR | grep -vc deadlock || true)
[[ "$otros" == 0 ]] && bien "sin otros errores" || { falla "$otros error(es)"; grep ERROR "$TMP"/d*.out | head -3; }

echo "e) ráfaga en un servicio: 6 conexiones con ingreso/estado/egreso/deshacer ($CICLOS ciclos c/u)"
NSS_E="44444444440"
rafaga() { # $1 dispositivo, $2 NSS (vacío = persona nueva en cada ciclo)
  local nss=""; [[ -n "$2" ]] && nss="p_nss => '$2',"
  como "$1"
  for i in $(seq "$CICLOS"); do
    echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Persona', 'urgencias', $nss p_edad_al_ingreso => 50) ->> 'estancia_id' as e \\gset"
    echo "update public.estancias set estado = 'listo_para_programar' where id = :'e';"
    echo "select app.fn_egresar(:'e', 'alta') is null;"
    echo "select app.fn_deshacer_egreso(:'e') is null;"
    echo "select app.fn_egresar(:'e', 'defuncion') is null;"
  done
}
rafaga "${D[0]}" "$NSS_E" | psql -X -q -At > "$TMP/e0.out" 2>&1 &
rafaga "${D[1]}" "$NSS_E" | psql -X -q -At > "$TMP/e1.out" 2>&1 &
for i in 2 3 4 5; do rafaga "${D[$i]}" "" | psql -X -q -At > "$TMP/e$i.out" 2>&1 & done
wait
n=$(bloqueos "$TMP"/e*.out)
[[ "$n" == 0 ]] && bien "sin bloqueos mutuos" || falla "$n bloqueo(s) mutuo(s)"
# Solo se esperan los rechazos de negocio de la carrera sobre la misma persona.
raros=$(cat "$TMP"/e*.out | grep ERROR | grep -v -e 'ya tiene otra estancia activa' -e 'no está egresada' \
  -e 'ya está egresada' | grep -vc deadlock || true)
[[ "$raros" == 0 ]] && bien "solo rechazos de negocio esperados" || { falla "$raros error(es) inesperado(s)"; cat "$TMP"/e*.out | grep ERROR | grep -v -e 'otra estancia' -e 'egresada' | sort | uniq -c | head -5; }
activas=$(q -c "select coalesce(max(n), 0) from (select count(*) n from public.estancias
  where unidad_id = '$UNIDAD' and egreso_en is null group by paciente_id) x")
[[ "$activas" -le 1 ]] && bien "a lo más una estancia activa por persona" || falla "persona con $activas estancias activas"
abiertos=$(q -c "select coalesce(max(n), 0) from (select count(*) n from public.estancia_estados
  where unidad_id = '$UNIDAD' and hasta is null group by estancia_id) x")
[[ "$abiertos" -le 1 ]] && bien "historial sin dos intervalos abiertos" || falla "$abiertos intervalos abiertos"
for s in "$SERVICIO" "$SERVICIO2"; do
  sin=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$s' and hash is null")
  ruptura=$(q -c "select (auditoria.verificar_cadena('$s')).motivo")
  filas=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$s'")
  [[ "$sin" == 0 && -z "$ruptura" ]] && bien "cadena ${s:0:8} íntegra ($filas filas)" \
    || falla "cadena ${s:0:8}: $sin sin encadenar, ruptura '$ruptura'"
done

exit $fallas
