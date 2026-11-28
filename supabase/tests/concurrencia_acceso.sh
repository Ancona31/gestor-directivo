#!/usr/bin/env bash
# Pruebas de concurrencia del acceso: varias conexiones psql simultáneas contra la base local.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_acceso.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores), así no estorba a las pruebas .sql.
#
#   a) registrar_intento en paralelo sobre la misma clave: conteo exacto, nunca más "true" que el máximo.
#   b) dos usuarios canjean el mismo enlace a la vez: ambas sesiones bien formadas.
#   c) canje concurrente con regeneración del enlace (en los dos órdenes): ninguna sesión
#      vigente queda colgando de un enlace revocado.
#   d) dos regeneraciones simultáneas del mismo ámbito: ambas terminan y queda un solo enlace vigente.
#   e) dos jefes se desactivan mutuamente a la vez: el servicio nunca queda sin jefe activo.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
# Igual que q pero tolera que la sentencia falle (un error esperado en una carrera).
q_tolerante() { psql -X -q -At "$@" 2>&1 || true; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

uuid() { q -c "select gen_random_uuid()"; }
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; J1="$(uuid)"; J2="$(uuid)"; P1="$(uuid)"; P2="$(uuid)"
D=(); for _ in 1 2 3 4; do D+=("$(uuid)"); done
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.sesiones_dispositivo where servicio_id = '$SERVICIO';
delete from privado.enlaces_acceso where servicio_id = '$SERVICIO';
delete from public.personal where servicio_id = '$SERVICIO';
delete from public.servicios where id = '$SERVICIO';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('$J1', '$J2', '${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}');
delete from privado.limites_intentos where clave like 'conc:$CORRIDA%';
-- Bitácora: solo la cadena propia del servicio (la global de unidades se deja íntegra).
delete from auditoria.cambios where cadena_id = '$SERVICIO';
delete from auditoria.cadenas where cadena_id = '$SERVICIO';
SQL
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Servicio concurrencia', 'conc-$CORRIDA');
insert into auth.users (id, is_anonymous) values ('$J1', false), ('$J2', false),
  ('${D[0]}', true), ('${D[1]}', true), ('${D[2]}', true), ('${D[3]}', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P1', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Uno', '$J1'),
  ('$P2', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Dos', '$J2');
SQL

# Barrera: una conexión toma un candado exclusivo; las demás esperan el compartido y arrancan juntas.
BARRERA=$((RANDOM + 100000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
# (Silenciosa: no imprime nada que se confunda con los resultados que se cuentan.)
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}

# Invariante central: ninguna sesión vigente cuelga de un enlace revocado.
sesiones_colgadas() {
  q -c "select count(*) from public.sesiones_dispositivo s join privado.enlaces_acceso e on e.id = s.enlace_id
         where s.servicio_id = '$SERVICIO' and s.revocada_en is null and e.revocado_en is not null"
}

echo "a) registrar_intento en paralelo"
CLAVE="conc:$CORRIDA:limite"; MAXIMO=250; LLAMADAS=400
{ esperar_barrera; for _ in $(seq $LLAMADAS); do
    echo "select app.registrar_intento('$CLAVE', $MAXIMO, interval '1 day');"; done; } > "$TMP/intentos.sql"
abrir_barrera_en 0.5; sleep 0.2
q -f "$TMP/intentos.sql" > "$TMP/intentos1.out" &
q -f "$TMP/intentos.sql" > "$TMP/intentos2.out" &
wait
aceptados=$(cat "$TMP/intentos1.out" "$TMP/intentos2.out" | grep -c '^t$' || true)
conteo=$(q -c "select coalesce(sum(conteo), 0) from privado.limites_intentos where clave = '$CLAVE'")
[[ "$conteo" == $((2 * LLAMADAS)) ]] && bien "conteo exacto ($conteo)" || falla "conteo $conteo, se esperaba $((2 * LLAMADAS))"
[[ "$aceptados" == "$MAXIMO" ]] && bien "aceptados = máximo ($aceptados)" || falla "aceptados $aceptados, máximo $MAXIMO"

echo "b) dos usuarios canjean el mismo enlace a la vez"
TOKEN="$(q -c "select app.crear_enlace('$SERVICIO', 'personal')")"
abrir_barrera_en 0.5; sleep 0.2
for u in "${D[0]}" "${D[1]}"; do
  { esperar_barrera; echo "select (app.canjear_enlace('$TOKEN', '$u', 'concurrencia', null)).id;"; } \
    | q > "$TMP/canje_$u.out" 2>&1 &
done
wait
bien_formadas=$(q -c "select count(*) from public.sesiones_dispositivo s
  join privado.enlaces_acceso e on e.id = s.enlace_id and e.revocado_en is null
 where s.id in ('${D[0]}', '${D[1]}') and s.revocada_en is null
   and s.servicio_id = e.servicio_id and s.unidad_id = e.unidad_id and s.ambito = e.ambito
   and s.ambito = 'personal' and s.servicio_id = '$SERVICIO'")
[[ "$bien_formadas" == 2 ]] && bien "dos sesiones vigentes y coherentes con su enlace" \
  || { falla "sesiones bien formadas: $bien_formadas"; cat "$TMP"/canje_*.out; }

echo "c1) canje abierto mientras se regenera el enlace"
# El canje queda dentro de una transacción sin confirmar; a la mitad se regenera el enlace.
q_tolerante > "$TMP/c1_canje.out" <<SQL &
begin;
select (app.canjear_enlace('$TOKEN', '${D[2]}', 'concurrencia', null)).id;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
TOKEN2="$(q -c "select app.crear_enlace('$SERVICIO', 'personal')")"
wait
colgadas=$(sesiones_colgadas)
[[ "$colgadas" == 0 ]] && bien "sin sesiones colgando de un enlace revocado" \
  || falla "$colgadas sesión(es) vigente(s) con enlace revocado"

echo "c2) regeneración abierta mientras se canjea el token que está por revocarse"
q_tolerante > "$TMP/c2_regenera.out" <<SQL &
begin;
select app.crear_enlace('$SERVICIO', 'personal') is not null;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante -c "select (app.canjear_enlace('$TOKEN2', '${D[3]}', 'concurrencia', null)).id" > "$TMP/c2_canje.out"
wait
colgadas=$(sesiones_colgadas)
[[ "$colgadas" == 0 ]] && bien "sin sesiones colgando de un enlace revocado" \
  || falla "$colgadas sesión(es) vigente(s) con enlace revocado"
if grep -q 'Enlace no válido' "$TMP/c2_canje.out"; then bien "el canje tardío recibe el error genérico"; fi

echo "d) dos regeneraciones simultáneas del mismo ámbito"
abrir_barrera_en 0.5; sleep 0.2
for n in 1 2; do
  { esperar_barrera; echo "select app.crear_enlace('$SERVICIO', 'quirofano') is not null;"; } \
    | q_tolerante > "$TMP/regen_$n.out" &
done
wait
exitos=$(cat "$TMP"/regen_*.out | grep -c '^t$' || true)
vigentes=$(q -c "select count(*) from privado.enlaces_acceso where servicio_id = '$SERVICIO' and ambito = 'quirofano' and revocado_en is null")
[[ "$exitos" == 2 ]] && bien "ambas regeneraciones terminan" || { falla "regeneraciones exitosas: $exitos"; cat "$TMP"/regen_*.out; }
[[ "$vigentes" == 1 ]] && bien "un solo enlace vigente" || falla "enlaces vigentes: $vigentes"

echo "e) dos jefes se desactivan mutuamente a la vez"
q_tolerante > "$TMP/e1.out" <<SQL &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$J1', true);
update public.personal set activo = false where id = '$P2';
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante > "$TMP/e2.out" <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$J2', true);
update public.personal set activo = false where id = '$P1';
commit;
SQL
wait
jefes=$(q -c "select count(*) from public.personal where servicio_id = '$SERVICIO' and tipo = 'jefe' and activo")
[[ "$jefes" -ge 1 ]] && bien "queda al menos un jefe activo ($jefes)" || falla "el servicio quedó sin jefe activo"

exit $fallas
