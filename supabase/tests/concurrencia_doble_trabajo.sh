#!/usr/bin/env bash
# Concurrencia real del candado contra el doble trabajo (0591): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_doble_trabajo.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea dos unidades con ids aleatorios y las borra
# al terminar (barrido de lib/barrer_unidades.sql).
#
#   a) dos residentes cierran a la vez los MISMOS 8 pendientes (cada uno retiene su transacción un
#      momento): cada pendiente se cierra una vez; el otro recibe «Ya lo cerró R… · hace …» (hint
#      ya_cerrado); un solo cierre en la auditoría por pendiente; sin bloqueos mutuos.
#   b) la misma persona desde dos aparatos (doble toque): los dos reciben lo mismo, un solo cierre.
#   c) «Ya la entregué sin imprimir» a la vez sobre la misma solicitud: una sola solicitud y el otro
#      recibe «Ya la entregó …» (hint ya_avanzado).
#   d) la vecina (otra unidad) intenta lo mismo a la vez: «Pendiente no encontrado», sin nombres.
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
UA="$(uuid)"; SA="$(uuid)"; UB="$(uuid)"; SB="$(uuid)"
R1="$(uuid)"; R2="$(uuid)"; R9="$(uuid)"
D1="$(uuid)"; D2="$(uuid)"; D3="$(uuid)"; D9="$(uuid)"
CORRIDA="${SA:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auth.users where id in ('$D1', '$D2', '$D3', '$D9');
delete from auditoria.cambios where cadena_id in ('$SA', '$SB');
delete from auditoria.cadenas where cadena_id in ('$SA', '$SB');
SQL
  local barrido; barrido="$(mktemp)"
  if ! q -v unidades="$UA,$UB" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$barrido"; then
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
insert into public.unidades (id, nombre) values ('$UA', 'Hospital doble trabajo A'), ('$UB', 'Hospital doble trabajo B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia doble A', 'doble-a-$CORRIDA'), ('$SB', '$UB', 'Ortopedia doble B', 'doble-b-$CORRIDA');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into auth.users (id, is_anonymous) select unnest(array['$D1', '$D2', '$D3', '$D9']::uuid[]), true;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$R1', '$UA', '$SA', 'residente', 'Residente Uno Doble'),
  ('$R2', '$UA', '$SA', 'residente', 'Residente Dos Doble'),
  ('$R9', '$UB', '$SB', 'residente', 'Residente Vecino Doble');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$R1', '$UA', '$SA', 'R1'), ('$R2', '$UA', '$SA', 'R2'), ('$R9', '$UB', '$SB', 'R3');
commit;
SQL
TA="$(q -c "select app.crear_enlace_piso('$SA')")"
TB="$(q -c "select app.crear_enlace_piso('$SB')")"
for d in "$D1" "$D2" "$D3"; do q -c "select (app.canjear_enlace('$TA', '$d', 'concurrencia', null)).id" >/dev/null; done
q -c "select (app.canjear_enlace('$TB', '$D9', 'concurrencia', null)).id" >/dev/null
q -c "update public.sesiones_dispositivo set personal_declarado_id = case id when '$D2' then '$R2'::uuid else '$R1'::uuid end
       where servicio_id = '$SA';
      update public.sesiones_dispositivo set personal_declarado_id = '$R9' where servicio_id = '$SB';
      insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
        select id, now(), now() from public.sesiones_dispositivo where unidad_id in ('$UA', '$UB')
        on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;" >/dev/null

como() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false) is null;"; }
BARRERA=$((RANDOM + 400000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}

# Un paciente con pendientes, ingresado por Residente Uno.
E="$( { como "$D1"; echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Doble', 'urgencias',
        p_diagnostico_cie10 => 'T14.2', p_nss => lpad(floor(random() * 1e10)::bigint::text, 10, '0'), p_agregado => '1M1970OR',
        p_diagnostico_texto => 'Fractura', p_cama => 'D1', p_requiere_protocolo => false) ->> 'estancia_id';"; } \
        | q | tail -1)"
crear() { # $1 tipo, $2 descripción (o vacío)
  { como "$D1"; echo "select (app.fn_crear_pendiente('$E', '$1'${2:+, '$2'})).id;"; } | q | tail -1
}
P=(); for i in $(seq 8); do P+=("$(crear otro "Llamar a familiar $i")"); done

cerrar_todos() { # $1 dispositivo: cada cierre en su transacción, retenida 0.2 s (candado vivo)
  como "$1"
  esperar_barrera
  for p in "${P[@]}"; do
    echo "begin; select 'ok ' || coalesce(app.fn_resolver_pendiente('$p') ->> 'repetido', 'false'); select pg_sleep(0.2); commit;"
  done
}

echo "a) dos residentes cierran a la vez los mismos 8 pendientes"
abrir_barrera_en 0.8; sleep 0.3
cerrar_todos "$D1" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/a1.out" &
cerrar_todos "$D2" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/a2.out" &
wait
LISTA="$(printf "'%s'," "${P[@]}")"; LISTA="${LISTA%,}"
ok=$(cat "$TMP"/a*.out | grep -c '^ok' || true)
rechazos=$(cat "$TMP"/a*.out | grep -cE 'ERROR: +Ya lo cerró R[12] Residente (Uno|Dos) Doble · ' || true)
[[ "$ok" == 8 ]] && bien "cada pendiente se cerró una vez (8)" || { falla "cierres: $ok"; cat "$TMP"/a*.out | head; }
[[ "$rechazos" == 8 ]] && bien "el otro recibe «Ya lo cerró …» (8)" || { falla "rechazos: $rechazos"; cat "$TMP"/a*.out | head; }
# Nadie recibe su propio nombre en el rechazo.
propios=$( { grep -c 'Ya lo cerró R1' "$TMP/a1.out" || true; grep -c 'Ya lo cerró R2' "$TMP/a2.out" || true; } | paste -sd+ | bc)
[[ "$propios" == 0 ]] && bien "el rechazo nombra al otro" || falla "$propios rechazo(s) con el propio nombre"
bloqueos=$(cat "$TMP"/a*.out | grep -c 'deadlock detected' || true)
[[ "$bloqueos" == 0 ]] && bien "sin bloqueos mutuos" || falla "$bloqueos bloqueo(s) mutuo(s)"
n=$(q -c "select count(*) from public.pendientes where id = any (array[$LISTA]::uuid[])
          and estado = 'resuelto' and cerrado_por in ('$R1', '$R2')")
[[ "$n" == 8 ]] && bien "los 8 quedaron resueltos con quién" || falla "resueltos: $n"
dobles=$(q -c "select count(*) from (select registro_id from auditoria.cambios
                where tabla = 'public.pendientes' and operacion = 'U' and antes ->> 'estado' = 'abierto'
                  and despues ->> 'estado' = 'resuelto'
                  and registro_id = any (array[$LISTA]::uuid[])
                group by 1 having count(*) <> 1) x")
cierres_aud=$(q -c "select count(*) from auditoria.cambios
                where tabla = 'public.pendientes' and operacion = 'U' and antes ->> 'estado' = 'abierto'
                  and despues ->> 'estado' = 'resuelto'
                  and registro_id = any (array[$LISTA]::uuid[])")
[[ "$dobles" == 0 && "$cierres_aud" == 8 ]] && bien "un solo cierre en la auditoría por pendiente" \
  || falla "auditoría: $cierres_aud cierres, $dobles pendiente(s) con más de uno"

echo "b) la misma persona desde dos aparatos (doble toque)"
P=("$(crear curacion)")
abrir_barrera_en 0.8; sleep 0.3
cerrar_todos "$D1" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/b1.out" &
cerrar_todos "$D3" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/b3.out" &
wait
ok=$(cat "$TMP"/b*.out | grep -c '^ok' || true)
errores=$(cat "$TMP"/b*.out | grep -c 'ERROR' || true)
[[ "$ok" == 2 && "$errores" == 0 ]] && bien "los dos toques reciben lo mismo, sin error" \
  || { falla "toques: $ok, errores: $errores"; cat "$TMP"/b*.out; }
rep=$(cat "$TMP"/b*.out | grep -c '^ok true' || true)
[[ "$rep" == 1 ]] && bien "el segundo vuelve como repetido" || falla "repetidos: $rep"
n=$(q -c "select count(*) from auditoria.cambios where tabla = 'public.pendientes' and operacion = 'U'
          and registro_id = '${P[0]}' and antes ->> 'estado' = 'abierto'")
[[ "$n" == 1 ]] && bien "un solo cierre" || falla "cierres: $n"

echo "c) «Ya la entregué sin imprimir» a la vez"
RX="$(crear rx_torax)"
solicitar() { # $1 dispositivo
  como "$1"; esperar_barrera
  echo "begin; select 'ok ' || (app.fn_pendiente_solicitar('$RX', gen_random_uuid()) ->> 'repetida'); select pg_sleep(0.3); commit;"
}
abrir_barrera_en 0.8; sleep 0.3
solicitar "$D1" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/c1.out" &
solicitar "$D2" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/c2.out" &
wait
ok=$(cat "$TMP"/c*.out | grep -c '^ok false' || true)
avanzado=$(cat "$TMP"/c*.out | grep -cE 'ERROR: +Ya la entregó R[12] Residente (Uno|Dos) Doble · ' || true)
[[ "$ok" == 1 && "$avanzado" == 1 ]] && bien "uno la entrega; el otro recibe «Ya la entregó …»" \
  || { falla "entregas: $ok, rechazos: $avanzado"; cat "$TMP"/c*.out; }
n=$(q -c "select count(*) from public.pendiente_solicitudes where pendiente_id = '$RX'")
[[ "$n" == 1 ]] && bien "una sola solicitud" || falla "solicitudes: $n"

echo "d) la vecina intenta a la vez"
P=("$(crear otro 'Revisar herida')")
abrir_barrera_en 0.8; sleep 0.3
cerrar_todos "$D2" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/d2.out" &
cerrar_todos "$D9" | q_tolerante -v ON_ERROR_STOP=0 > "$TMP/d9.out" &
wait
grep -q '^ok' "$TMP/d2.out" && bien "el del servicio lo cierra" || { falla "no cerró"; cat "$TMP/d2.out"; }
if grep -q 'Pendiente no encontrado' "$TMP/d9.out" && ! grep -qE 'Residente|Ya lo' "$TMP/d9.out"; then
  bien "la vecina: «Pendiente no encontrado», sin nombres"
else
  falla "la vecina vio otra cosa"; cat "$TMP/d9.out"
fi

[[ $fallas == 0 ]] && echo "✓ concurrencia del doble trabajo"
exit $fallas
