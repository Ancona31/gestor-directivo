#!/usr/bin/env bash
# Concurrencia y costo de la auditoría con cadena de hashes, con conexiones psql reales
# (cada sentencia se confirma sola, así que el encadenado diferido corre de verdad).
#   a) costo por escritura: N updates auditados contra los mismos N sin el disparador.
#   b) dos conexiones escriben en paralelo en el mismo servicio: la cadena queda íntegra,
#      contigua y sin bifurcar; conteo exacto.
#   c) una transacción larga que ya escribió no frena a otra escritura del mismo servicio
#      (el candado de la cadena se toma solo al confirmar).
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_auditoria.sh (también lo corre `probar`).
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"
N="${AUDITORIA_N:-1000}"          # escrituras para medir el costo
PARALELAS="${AUDITORIA_PARALELAS:-500}"  # escrituras por conexión en b)

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
ms() { echo $(( $(date +%s%N) / 1000000 )); }
TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

uuid() { q -c "select gen_random_uuid()"; }
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; P1="$(uuid)"; P2="$(uuid)"

limpiar() {
  q -c "alter table public.personal enable trigger auditar" >/dev/null 2>&1 || true
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.personal where servicio_id = '$SERVICIO';
delete from public.servicios where id = '$SERVICIO';
delete from public.unidades where id = '$UNIDAD';
delete from auditoria.cambios where cadena_id = '$SERVICIO';
delete from auditoria.cadenas where cadena_id = '$SERVICIO';
SQL
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital auditoría');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Servicio auditoría', 'aud-${SERVICIO:0:8}');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, grado) values
  ('$P1', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Auditoría Uno', 'R1'),
  ('$P2', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Auditoría Dos', 'R1');
SQL

# Archivo con n updates que siempre cambian algo (alternan el grado), uno por sentencia.
updates() { # $1 = id, $2 = n
  for _ in $(seq "$2"); do
    echo "update public.personal set grado = case grado when 'R1' then 'R2' else 'R1' end where id = '$1';"
  done
}

cadena_integra() {
  q -c "select (auditoria.verificar_cadena('$SERVICIO')).motivo" | grep -v '^$' || true
}
filas_cadena() { q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO'"; }

echo "a) costo por escritura ($N updates, cada uno confirmado)"
updates "$P1" "$N" > "$TMP/costo.sql"
q -c "alter table public.personal disable trigger auditar"
t0=$(ms); q -f "$TMP/costo.sql" >/dev/null; t1=$(ms)
q -c "alter table public.personal enable trigger auditar"
t2=$(ms); q -f "$TMP/costo.sql" >/dev/null; t3=$(ms)
sin=$((t1 - t0)); con=$((t3 - t2))
echo "  sin auditoría: ${sin} ms ($(awk "BEGIN{printf \"%.3f\", $sin/$N}") ms/escritura)"
echo "  con auditoría: ${con} ms ($(awk "BEGIN{printf \"%.3f\", $con/$N}") ms/escritura)"
echo "  costo agregado: $(awk "BEGIN{printf \"%.3f\", ($con-$sin)/$N}") ms/escritura"
[[ -z "$(cadena_integra)" ]] && bien "cadena íntegra tras $N escrituras" || falla "cadena rota: $(cadena_integra)"

echo "b) dos conexiones en paralelo, $PARALELAS escrituras cada una"
antes=$(filas_cadena)
BARRERA=$((RANDOM + 200000))
espera="do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
{ echo "$espera"; updates "$P1" "$PARALELAS"; } > "$TMP/par1.sql"
{ echo "$espera"; updates "$P2" "$PARALELAS"; } > "$TMP/par2.sql"
q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep(0.5)" >/dev/null &
sleep 0.2
t0=$(ms)
q -f "$TMP/par1.sql" >/dev/null &
q -f "$TMP/par2.sql" >/dev/null &
wait
t1=$(ms)
despues=$(filas_cadena)
echo "  $((2 * PARALELAS)) escrituras en $((t1 - t0 - 300)) ms aprox. (incluye la espera de la barrera)"
[[ $((despues - antes)) == $((2 * PARALELAS)) ]] && bien "conteo exacto ($((despues - antes)))" \
  || falla "se esperaban $((2 * PARALELAS)) filas nuevas, hay $((despues - antes))"
contigua=$(q -c "select count(*) = max(posicion) and min(posicion) = 1 and count(*) = count(distinct posicion)
                   and count(hash) = count(*)
                  from auditoria.cambios where cadena_id = '$SERVICIO'")
[[ "$contigua" == t ]] && bien "posiciones 1..n contiguas, sin repetir, todas con hash" || falla "cadena con huecos o repetidas"
cabeza=$(q -c "select c.posicion = (select max(posicion) from auditoria.cambios where cadena_id = c.cadena_id)
                from auditoria.cadenas c where cadena_id = '$SERVICIO'")
[[ "$cabeza" == t ]] && bien "la cabeza apunta a la última" || falla "cabeza desfasada"
[[ -z "$(cadena_integra)" ]] && bien "verificar_cadena: íntegra" || falla "cadena rota: $(cadena_integra)"

echo "c) una transacción larga no frena a las demás del servicio"
q > "$TMP/larga.out" 2>&1 <<SQL &
begin;
update public.personal set grado = 'R3' where id = '$P1';
select pg_sleep(2);
commit;
SQL
sleep 0.4
t0=$(ms)
q -c "update public.personal set grado = 'R4' where id = '$P2'" >/dev/null
t1=$(ms)
espera_ms=$((t1 - t0))
wait
[[ $espera_ms -lt 1000 ]] && bien "la otra escritura confirmó en ${espera_ms} ms (la larga dura 2 s)" \
  || falla "la otra escritura esperó ${espera_ms} ms: el candado se retiene toda la transacción"
orden=$(q -c "select string_agg(despues ->> 'grado', ',' order by posicion) from (
                select * from auditoria.cambios where cadena_id = '$SERVICIO' order by posicion desc limit 2) x")
[[ "$orden" == "R4,R3" ]] && bien "orden de la cadena = orden de confirmación (R4 antes que R3)" \
  || falla "orden inesperado: $orden"
[[ -z "$(cadena_integra)" ]] && bien "verificar_cadena: íntegra" || falla "cadena rota: $(cadena_integra)"

exit $fallas
