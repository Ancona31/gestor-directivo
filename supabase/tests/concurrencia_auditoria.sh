#!/usr/bin/env bash
# Concurrencia y costo de la auditoría con cadena de hashes, con conexiones psql reales
# (cada sentencia se confirma sola, así que el encadenado diferido corre de verdad).
#   a) costo por escritura: N updates auditados contra los mismos N sin el disparador.
#   b) dos conexiones escriben en paralelo en el mismo servicio: la cadena queda íntegra,
#      contigua y sin bifurcar; conteo exacto.
#   c) una transacción larga que ya escribió no frena a otra escritura del mismo servicio
#      (el candado de la cadena se toma solo al confirmar).
#   d) dos transacciones que escriben en los servicios A y B en orden inverso, muchas veces:
#      cero bloqueos mutuos (el encadenado toma las cabezas en orden fijo de cadena).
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
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; SERVICIO2="$(uuid)"; P1="$(uuid)"; P2="$(uuid)"
REPETICIONES="${AUDITORIA_REPETICIONES:-150}"  # transacciones cruzadas por conexión en d)

limpiar() {
  q -c "alter table public.residentes enable trigger auditar" >/dev/null 2>&1 || true
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.residentes where servicio_id in ('$SERVICIO', '$SERVICIO2');
delete from public.personal where servicio_id in ('$SERVICIO', '$SERVICIO2');
delete from public.servicios where id in ('$SERVICIO', '$SERVICIO2');
delete from public.unidades where id = '$UNIDAD';
-- Solo las cadenas propias: la de la unidad es la global, compartida (no se toca).
delete from auditoria.cambios where cadena_id in ('$SERVICIO', '$SERVICIO2');
delete from auditoria.cadenas where cadena_id in ('$SERVICIO', '$SERVICIO2');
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
begin;  -- persona y datos propios juntos (0171)
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital auditoría');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Servicio auditoría', 'aud-${SERVICIO:0:8}');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P1', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Auditoría Uno'),
  ('$P2', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Auditoría Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('$P1', '$UNIDAD', '$SERVICIO', null, 'R1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('$P2', '$UNIDAD', '$SERVICIO', null, 'R1');
-- Para d): segundo servicio y 10 residentes por conexión en cada servicio (filas distintas,
-- así la única contención entre las dos conexiones son las cabezas de las cadenas).
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO2', '$UNIDAD', 'Servicio auditoría B', 'audb-${SERVICIO:0:8}');
insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  select '$UNIDAD', s, 'residente', format('Cruce %s %s', c, n)
    from unnest(array['$SERVICIO', '$SERVICIO2']::uuid[]) s, unnest(array['uno', 'dos']) c,
         generate_series(1, 10) n;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, matricula)
  select p.id, p.unidad_id, p.servicio_id, 'R1', null from public.personal p
   where p.servicio_id in ('$SERVICIO', '$SERVICIO2') and p.nombre_completo like 'Cruce %';
commit;
SQL

# Archivo con n updates que siempre cambian algo (alternan el grado), uno por sentencia.
updates() { # $1 = id, $2 = n
  for _ in $(seq "$2"); do
    echo "update public.residentes set grado = case grado when 'R1' then 'R2' else 'R1' end where personal_id = '$1';"
  done
}

cadena_integra() {
  q -c "select (auditoria.verificar_cadena('$SERVICIO')).motivo" | grep -v '^$' || true
}
filas_cadena() { q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO'"; }

echo "a) costo por escritura ($N updates, cada uno confirmado)"
updates "$P1" "$N" > "$TMP/costo.sql"
q -c "alter table public.residentes disable trigger auditar"
t0=$(ms); q -f "$TMP/costo.sql" >/dev/null; t1=$(ms)
q -c "alter table public.residentes enable trigger auditar"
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
update public.residentes set grado = 'R3' where personal_id = '$P1';
select pg_sleep(2);
commit;
SQL
sleep 0.4
t0=$(ms)
q -c "update public.residentes set grado = 'R4' where personal_id = '$P2'" >/dev/null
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

echo "d) transacciones cruzadas A→B y B→A, $REPETICIONES por conexión"
cruce() { # $1 = nombre de la conexión, $2 = primer servicio, $3 = segundo servicio
  for _ in $(seq "$REPETICIONES"); do
    echo "begin;"
    echo "update public.residentes r set grado = case r.grado when 'R1' then 'R2' else 'R1' end from public.personal p where p.id = r.personal_id and r.servicio_id = '$2' and p.nombre_completo like 'Cruce $1 %';"
    echo "update public.residentes r set grado = case r.grado when 'R1' then 'R2' else 'R1' end from public.personal p where p.id = r.personal_id and r.servicio_id = '$3' and p.nombre_completo like 'Cruce $1 %';"
    echo "commit;"
  done
}
cruce uno "$SERVICIO" "$SERVICIO2" > "$TMP/cruce1.sql"
cruce dos "$SERVICIO2" "$SERVICIO" > "$TMP/cruce2.sql"
antes_a=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO'")
antes_b=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO2'")
t0=$(ms)
psql -X -q -At -f "$TMP/cruce1.sql" > "$TMP/cruce1.out" 2>&1 &
psql -X -q -At -f "$TMP/cruce2.sql" > "$TMP/cruce2.out" 2>&1 &
wait
t1=$(ms)
mutuos=$(cat "$TMP"/cruce*.out | grep -c 'deadlock detected' || true)
errores=$(cat "$TMP"/cruce*.out | grep -c 'ERROR' || true)
echo "  $((2 * REPETICIONES)) transacciones (20 filas cada una) en $((t1 - t0)) ms"
[[ "$mutuos" == 0 ]] && bien "cero bloqueos mutuos" || falla "$mutuos bloqueo(s) mutuo(s)"
[[ "$errores" == 0 ]] || { falla "$errores error(es)"; grep ERROR "$TMP"/cruce*.out | sort | uniq -c | head -5; }
nuevas_a=$(( $(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO'") - antes_a ))
nuevas_b=$(( $(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO2'") - antes_b ))
[[ $nuevas_a == $((REPETICIONES * 20)) && $nuevas_b == $((REPETICIONES * 20)) ]] \
  && bien "conteo exacto en A y B ($nuevas_a, $nuevas_b)" || falla "filas nuevas A=$nuevas_a B=$nuevas_b, se esperaban $((REPETICIONES * 20)) cada una"
for s in "$SERVICIO" "$SERVICIO2"; do
  r=$(q -c "select (auditoria.verificar_cadena('$s')).motivo")
  [[ -z "$r" ]] && bien "cadena ${s:0:8} íntegra" || falla "cadena ${s:0:8} rota: $r"
done

exit $fallas
