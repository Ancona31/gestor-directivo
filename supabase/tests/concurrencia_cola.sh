#!/usr/bin/env bash
# Concurrencia real del orden a mano de «Por programar» (1349): dos conexiones psql ordenan la misma cola por primera vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_cola.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea dos unidades con ids aleatorios y las borra al terminar
# (lib/barrer_unidades.sql comprueba que no quede nada). Todo inventado.
#
#   a) sin protección: la segunda espera a la primera y queda su orden, como siempre; nunca un 23505.
#   b) con protección: la segunda espera y oye que ya cambió (PT409).
#   c) las dos a la vez, varias rondas: sin errores ajenos ni órdenes mezclados.
#   La vecina ordena lo suyo al mismo tiempo: no espera ni cambia.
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

UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; CUENTA="$(uuid)"; JEFE="$(uuid)"
UNIDAD_B="$(uuid)"; SERVICIO_B="$(uuid)"; CUENTA_B="$(uuid)"; JEFE_B="$(uuid)"
CX=(); CXB=(); for _ in 1 2 3; do CX+=("$(uuid)"); CXB+=("$(uuid)"); done
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
delete from auditoria.cambios where cadena_id in ('$SERVICIO', '$SERVICIO_B');
delete from auditoria.cadenas where cadena_id in ('$SERVICIO', '$SERVICIO_B');
SQL
  if ! q -v unidades="$UNIDAD,$UNIDAD_B" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    rm -rf "$TMP"
    exit 1
  fi
  q -c "delete from auth.users where id in ('$CUENTA', '$CUENTA_B')" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpiar EXIT

sembrar() { # unidad servicio cuenta jefe nss cirugías…
  local u="$1" s="$2" c="$3" j="$4" nss="$5"; shift 5
  q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$u', 'Hospital cola $nss');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$s', '$u', 'Ortopedia', 'qc-${s:0:8}');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$s', '$u');
insert into auth.users (id, is_anonymous) values ('$c', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$j', '$u', '$s', 'jefe', 'Jefe Cola', '$c');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$u', '$s');
with p as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
             values ('$u', '$s', '$nss', '1M1990OR', 'Externa Cola') returning id)
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado)
  select x, '$u', '$s', p.id, 'externa', 'en_cola' from p, unnest(string_to_array('$(IFS=,; echo "$*")', ',')::uuid[]) x;
commit;
SQL
}
sembrar "$UNIDAD" "$SERVICIO" "$CUENTA" "$JEFE" 9801470001 "${CX[@]}"
sembrar "$UNIDAD_B" "$SERVICIO_B" "$CUENTA_B" "$JEFE_B" 9801470002 "${CXB[@]}"

como() {
  echo "set role authenticated;
    do \$c\$ begin perform set_config('request.jwt.claim.sub', '$1', false),
      set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false); end \$c\$;"
}
for c in "$CUENTA" "$CUENTA_B"; do { como "$c"; echo "select app.fn_estrenar_quirofano() is null;"; } | q >/dev/null; done

ids() { local s="$1" r=(); for k in $(fold -w1 <<<"$s"); do r+=("${CX[$((k - 1))]}"); done; (IFS=,; echo "{${r[*]}}"); }
VISTO=', '"'"'{"orden": []}'"'"
ordenar() { echo "select app.fn_ordenar_cola('externa', '$(ids "$1")'${2:-});"; }
orden() {
  q -c "select coalesce(string_agg(array_position('$(ids 123)'::uuid[], cirugia_id)::text, '' order by posicion), '')
          from public.cola_orden where servicio_id = '$SERVICIO' and anulado_en is null"
}
# Sin orden a mano: el siguiente vuelve a ser el primero.
vaciar() { q -c "update public.cola_orden set anulado_en = clock_timestamp() where servicio_id = '$SERVICIO' and anulado_en is null"; }
VECINA="select app.fn_ordenar_cola('externa', '{${CXB[2]},${CXB[0]}}');"

# La primera ordena 3-2-1 y no termina hasta que la segunda (1-3-2) ya está esperando; la vecina no espera a nadie.
encimadas() { # lo visto
  vaciar
  { como "$CUENTA"; echo "begin; $(ordenar 321 "$1") select pg_sleep(1.5); commit;"; } \
    | PGAPPNAME="cola-$CORRIDA" q_tolerante >"$TMP/1" &
  for _ in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'cola-$CORRIDA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.05
  done
  { como "$CUENTA"; ordenar 132 "$1"; } | q_tolerante >"$TMP/2" &
  { como "$CUENTA_B"; echo "set statement_timeout = '1s'; $VECINA"; } | q_tolerante >"$TMP/b"
  wait
}

echo "a) sin protección"
encimadas "$VISTO"
if [[ "$(<"$TMP/1")" == 3* && "$(<"$TMP/2")" == 3 ]]; then bien "guardan las dos"; else falla "contestó: $(cat "$TMP/1" "$TMP/2")"; fi
[[ "$(orden)" == 132 ]] && bien "queda el de la segunda" || falla "quedó $(orden)"
[[ "$(<"$TMP/b")" == 2 ]] && bien "la vecina no espera" || falla "vecina: $(<"$TMP/b")"

echo "b) con protección"
q -c "select app.proteger_guardados('$SERVICIO', 'quirofano', true)" >/dev/null
encimadas "$VISTO"
grep -q PT409 "$TMP/2" && bien "la segunda oye que ya cambió" || falla "contestó: $(<"$TMP/2")"
[[ "$(orden)" == 321 ]] && bien "queda el de la primera" || falla "quedó $(orden)"
# Con pantallas de antes, que no mandan lo visto, queda la última.
encimadas ""
[[ "$(<"$TMP/2")" == 3 && "$(orden)" == 132 ]] && bien "sin lo visto, la última" || falla "$(<"$TMP/2") quedó $(orden)"

echo "c) a la vez, varias rondas"
malas=0
for ronda in $(seq 10); do
  vaciar
  q -c "select app.proteger_guardados('$SERVICIO', 'quirofano', $((ronda % 2)) = 1)" >/dev/null
  for o in 123 231 312; do { como "$CUENTA"; ordenar "$o" "$VISTO"; } | q_tolerante >"$TMP/c$o" & done
  { como "$CUENTA_B"; echo "$VECINA"; } | q_tolerante >"$TMP/b" &
  wait
  grep -hE 'ERROR' "$TMP"/c* "$TMP/b" | grep -v PT409 && malas=1
  [[ "$(orden)" =~ ^(123|231|312)$ ]] || { malas=1; orden; }
done
[[ "$malas" == 0 ]] && bien "sin errores ajenos ni órdenes mezclados" || falla "hubo errores"
[[ "$(q -c "select count(*) from public.cola_orden where servicio_id = '$SERVICIO_B' and anulado_en is null")" == 2 ]] \
  && bien "la vecina conserva lo suyo" || falla "la cola de la vecina cambió"

exit $fallas
