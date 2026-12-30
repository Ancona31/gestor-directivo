#!/usr/bin/env bash
# Concurrencia real de la programación de Quirófano (0900–0903): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_quirofano.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea su propia unidad con ids aleatorios y la borra
# al terminar (lib/barrer_unidades.sql comprueba que no quede nada).
#
#   a) dos conexiones programan a la vez, en el mismo espacio de la misma sala, a dos pacientes: entra
#      una; la otra recibe un mensaje llano («Ese espacio se acaba de ocupar» o «No alcanza el tiempo
#      quirúrgico…») y ningún DETAIL de Postgres (traería sala y horario de otro).
#   b) dos intercambios cruzados a la vez (A↔B y B↔A) sobre las mismas cirugías: sin interbloqueo,
#      sin encimarse, cada cirugía con su duración.
#   c) dos conexiones mueven a la vez dos cirugías al mismo espacio: queda una; la otra, mensaje llano.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
q_tolerante() { psql -X -q -At -v VERBOSITY=verbose "$@" 2>&1 || true; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

uuid() { q -c "select gen_random_uuid()"; }
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; JEFE="$(uuid)"; CUENTA="$(uuid)"
PAC="$(uuid)"
CX=(); for _ in 1 2 3 4 5 6; do CX+=("$(uuid)"); done
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
delete from auditoria.cambios where cadena_id = '$SERVICIO';
delete from auditoria.cadenas where cadena_id = '$SERVICIO';
SQL
  local barrido; barrido="$(mktemp)"
  if ! q -v unidades="$UNIDAD" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$barrido")"
    rm -rf "$TMP" "$barrido"
    exit 1
  fi
  q -c "delete from auth.users where id = '$CUENTA'" >/dev/null 2>&1 || true
  rm -f "$barrido"
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia quirófano');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Ortopedia', 'qx-$CORRIDA');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SERVICIO', '$UNIDAD');
insert into auth.users (id, is_anonymous) values ('$CUENTA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$JEFE', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Concurrencia', '$CUENTA');
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values ('$PAC', '$UNIDAD', '$SERVICIO', app.normalizar_nss('9000000011'), '1M1990OR', 'Externa Concurrencia');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado)
  select x, '$UNIDAD', '$SERVICIO', '$PAC', 'externa', 'en_cola'
    from unnest(array['${CX[0]}', '${CX[1]}', '${CX[2]}', '${CX[3]}', '${CX[4]}', '${CX[5]}']::uuid[]) x;
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$UNIDAD', '$SERVICIO');
commit;
SQL

como_jefe() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$CUENTA', false) is null,
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) is null;"
}
# Instante de un minuto del día +N en la zona de la unidad.
t() { echo "((app.hoy_de_la_unidad('$UNIDAD') + $1)::timestamp + make_interval(mins => $2)) at time zone app.zona_horaria_unidad('$UNIDAD')"; }

SALA="$( { como_jefe; echo "select app.fn_estrenar_quirofano() is null;
  select app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala C', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'admite', 'lista', 'permitidos', jsonb_build_array(app.servicio_hospital_propio())), null);"; } | q | tail -1)"
[[ -n "$SALA" ]] || { echo "  ✗ no se creó la sala"; exit 1; }
# Los instantes se calculan como dueño (las funciones de zona son internas).
D5="$(q -c "select app.hoy_de_la_unidad('$UNIDAD') + 5")"
T3="$(q -c "select $(t 6 480)")"
T4="$(q -c "select $(t 6 720)")"

BARRERA=$((RANDOM + 400000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}
vivas() { q -c "select count(*) from public.programaciones_quirofano where unidad_id = '$UNIDAD' and liberada_en is null $1"; }

echo "a) dos conexiones programan a la vez el mismo espacio"
abrir_barrera_en 0.8; sleep 0.3
for i in 0 1; do
  { como_jefe; esperar_barrera; echo "select app.fn_ms_programar('cirugia', '${CX[$i]}', '$SALA', '$D5', 'matutino', 1::smallint, p_festivo_ok => true) ->> 'estado';"; } \
    | q_tolerante > "$TMP/a$i.out" &
done
wait
n="$(vivas "and fecha = '$D5' and turno = 'matutino' and espacio = 1")"
[[ "$n" == 1 ]] && bien "entra una sola" || { falla "programaciones en el espacio: $n"; cat "$TMP"/a*.out; }
llanos=$(cat "$TMP"/a*.out | grep -cE 'Ese espacio se acaba de ocupar|No alcanza el tiempo quirúrgico para esta cirugía' || true)
[[ "$llanos" == 1 ]] && bien "la otra recibe un mensaje llano" || { falla "mensajes llanos: $llanos"; cat "$TMP"/a*.out; }
if cat "$TMP"/a*.out | grep -qE 'DETAIL|DETALLE|conflicting key|23P01|tstzrange'; then
  falla "el error trae el detalle de Postgres"; cat "$TMP"/a*.out
else
  bien "sin DETAIL ni rango en el error"
fi

echo "b) dos intercambios cruzados a la vez"
# A una hora exacta: el intercambio comprueba que cada una conserve la suya.
{ echo "\\i $(dirname "$0")/lib/programar_por_hora.sql"; como_jefe; echo "reset role;
                   select pg_temp.programar_por_hora('${CX[2]}', null, '$SALA', '$T3', 60) is null;
                   select pg_temp.programar_por_hora('${CX[3]}', null, '$SALA', '$T4', 120) is null;"; } | q >/dev/null
A="$(q -c "select id from public.programaciones_quirofano where cirugia_id = '${CX[2]}' and liberada_en is null")"
B="$(q -c "select id from public.programaciones_quirofano where cirugia_id = '${CX[3]}' and liberada_en is null")"
abrir_barrera_en 0.8; sleep 0.3
{ como_jefe; esperar_barrera; echo "reset role; select app.fn_intercambiar('$A', '$B') is not null;"; } | q_tolerante > "$TMP/b1.out" &
{ como_jefe; esperar_barrera; echo "reset role; select app.fn_intercambiar('$B', '$A') is not null;"; } | q_tolerante > "$TMP/b2.out" &
wait
if cat "$TMP"/b*.out | grep -q 'deadlock'; then falla "interbloqueo"; cat "$TMP"/b*.out; else bien "sin interbloqueo"; fi
ok=$(cat "$TMP"/b*.out | grep -c '^t$' || true)
[[ "$ok" == 2 ]] && bien "los dos intercambios terminan" || { falla "intercambios: $ok"; cat "$TMP"/b*.out; }
dur="$(q -c "select string_agg(duracion_min::text, ',' order by cirugia_id = '${CX[2]}' desc)
              from public.programaciones_quirofano where id in ('$A', '$B')")"
[[ "$dur" == "60,120" ]] && bien "cada una conserva su duración" || falla "duraciones: $dur"
lugar="$(q -c "select (inicio = '$T3')::text from public.programaciones_quirofano where id = '$A'")"
[[ "$lugar" == "true" ]] && bien "dos cambios cruzados la dejan donde empezó" || falla "A quedó en otro lugar"

echo "c) dos conexiones mueven a la vez al mismo hueco"
{ como_jefe; echo "select app.fn_ms_programar('cirugia', '${CX[4]}', '$SALA', '$D5', 'vespertino', 1::smallint, p_festivo_ok => true) is null;
                   select app.fn_ms_programar('cirugia', '${CX[5]}', '$SALA', '$D5', 'vespertino', 2::smallint, p_festivo_ok => true) is null;"; } | q >/dev/null
C="$(q -c "select id from public.programaciones_quirofano where cirugia_id = '${CX[4]}' and liberada_en is null")"
D="$(q -c "select id from public.programaciones_quirofano where cirugia_id = '${CX[5]}' and liberada_en is null")"
abrir_barrera_en 0.8; sleep 0.3
{ como_jefe; esperar_barrera; echo "select app.fn_ms_mover('$C', null, '$SALA', '$D5', 'matutino', 2::smallint, p_festivo_ok => true) is not null;"; } | q_tolerante > "$TMP/c1.out" &
{ como_jefe; esperar_barrera; echo "select app.fn_ms_mover('$D', null, '$SALA', '$D5', 'matutino', 2::smallint, p_festivo_ok => true) is not null;"; } | q_tolerante > "$TMP/c2.out" &
wait
n="$(vivas "and fecha = '$D5' and turno = 'matutino' and espacio = 2")"
[[ "$n" == 1 ]] && bien "queda una en el hueco" || { falla "en el hueco: $n"; cat "$TMP"/c*.out; }
llanos=$(cat "$TMP"/c*.out | grep -cE 'Ese espacio se acaba de ocupar|No alcanza el tiempo quirúrgico para esta cirugía' || true)
[[ "$llanos" == 1 ]] && bien "la otra recibe un mensaje llano" || { falla "mensajes llanos: $llanos"; cat "$TMP"/c*.out; }
encimadas="$(q -c "select count(*) from public.programaciones_quirofano a join public.programaciones_quirofano b
                     on a.sala_id = b.sala_id and a.id < b.id and a.liberada_en is null and b.liberada_en is null
                    and tstzrange(a.inicio, a.fin) && tstzrange(b.inicio, b.fin)
                  where a.unidad_id = '$UNIDAD'")"
[[ "$encimadas" == 0 ]] && bien "nada encimado" || falla "encimadas: $encimadas"

exit $fallas
