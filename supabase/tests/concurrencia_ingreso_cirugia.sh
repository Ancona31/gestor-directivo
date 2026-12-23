#!/usr/bin/env bash
# Concurrencia real del ingreso tras la cirugía (1260–1263): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_ingreso_cirugia.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea dos unidades con ids aleatorios y las borra al
# terminar (lib/barrer_unidades.sql comprueba que no quede nada). La vecina cierra la suya a la vez.
#
#   a) dos cierres simultáneos con claves distintas: cierra uno, el otro oye que ya se cerró; un ingreso.
#   b) el mismo envío dos veces a la vez (doble toque, reintento): los dos contestan bien; un ingreso.
#   c) cierre y, a la vez, un residente ingresa a mano al mismo paciente: sin interbloqueo, la cirugía
#      queda cerrada y hay un solo internamiento vivo.
#   d) anular el cierre y, a la vez, ponerle cama: gana uno; nunca queda con cama y retirado.
#   e) la vecina cierra al mismo tiempo que (a): su ingreso es suyo.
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
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; JEFE="$(uuid)"; CUENTA="$(uuid)"; BASE="$(uuid)"
UNIDAD_B="$(uuid)"; SERVICIO_B="$(uuid)"; JEFE_B="$(uuid)"; CUENTA_B="$(uuid)"; BASE_B="$(uuid)"
PAC=(); CX=(); for _ in 0 1 2 3 4; do PAC+=("$(uuid)"); CX+=("$(uuid)"); done
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
delete from auditoria.cambios where cadena_id in ('$SERVICIO', '$SERVICIO_B');
delete from auditoria.cadenas where cadena_id in ('$SERVICIO', '$SERVICIO_B');
SQL
  local barrido; barrido="$(mktemp)"
  if ! q -v unidades="$UNIDAD,$UNIDAD_B" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$barrido")"
    rm -rf "$TMP" "$barrido"
    exit 1
  fi
  q -c "delete from auth.users where id in ('$CUENTA', '$CUENTA_B')" >/dev/null 2>&1 || true
  rm -f "$barrido"
  rm -rf "$TMP"
}
trap limpiar EXIT


sembrar() { # unidad servicio jefe cuenta base clave zona
  cat <<SQL
insert into public.unidades (id, nombre, zona_horaria) values ('$1', 'Hospital concurrencia ingreso $6', '$7');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$2', '$1', 'Ortopedia', 'in-$6');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$2', '$1');
insert into auth.users (id, is_anonymous) values ('$4', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$3', '$1', '$2', 'jefe', 'Jefe Concurrencia', '$4'), ('$5', '$1', '$2', 'medico_base', 'Base Concurrencia', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values ('$5', '$1', '$2', '9$((RANDOM + 1000000))');
SQL
}
externa() { # cirugía paciente unidad servicio solicitante nss
  cat <<SQL
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values ('$2', '$3', '$4', app.nss_canonico('$6'), '1M1990OR', 'Externa $6');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, modalidad, solicitante_id, lado,
                             diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto)
  values ('$1', '$3', '$4', '$2', 'externa', 'programada', 'hospitalizacion', '$5', 'derecho', 'S52.3',
          'Fractura en tres partes', '79.32', 'RAFI con placa');
SQL
}
{
  echo "begin;"
  sembrar "$UNIDAD" "$SERVICIO" "$JEFE" "$CUENTA" "$BASE" "$CORRIDA" America/Mexico_City
  sembrar "$UNIDAD_B" "$SERVICIO_B" "$JEFE_B" "$CUENTA_B" "$BASE_B" "${SERVICIO_B:0:8}" America/Tijuana
  for i in 0 1 2 3; do externa "${CX[$i]}" "${PAC[$i]}" "$UNIDAD" "$SERVICIO" "$BASE" "900001260$i"; done
  externa "${CX[4]}" "${PAC[4]}" "$UNIDAD_B" "$SERVICIO_B" "$BASE_B" "9000012600"
  echo "commit;"
} | q >/dev/null

como() { # cuenta
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false) is null,
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) is null;"
}
cerrar() { # cirugía cirujano clave
  echo "select 'R:' || app.fn_cerrar_cirugia('$1', jsonb_build_object('fue_la_planeada', true, 'complicaciones', false,
    'sangrado_ml', 50, 'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true,
    'herida', 'limpia', 'cirujano_id', '$2'), 'mano', '$3')::text;"
}
BARRERA=$((RANDOM + 500000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}
ingresos() { q -c "select count(*) from public.estancias where ingreso_de_cirugia_id = '$1'"; }
vivos() { q -c "select count(*) from public.estancias where paciente_id = '$1' and egreso_en is null"; }
estado() { q -c "select estado from public.cirugias where id = '$1'"; }
sin_interbloqueo() { if cat "$TMP"/$1*.out | grep -qi 'deadlock'; then falla "interbloqueo"; cat "$TMP"/$1*.out; else bien "sin interbloqueo"; fi; }

echo "a) dos cierres a la vez, y el de la vecina"
abrir_barrera_en 0.8; sleep 0.3
for i in 0 1; do
  { como "$CUENTA"; esperar_barrera; cerrar "${CX[0]}" "$BASE" "$(uuid)"; } | q_tolerante > "$TMP/a$i.out" &
done
{ como "$CUENTA_B"; esperar_barrera; cerrar "${CX[4]}" "$BASE_B" "$(uuid)"; } | q_tolerante > "$TMP/e.out" &
wait
sin_interbloqueo a
[[ "$(cat "$TMP"/a*.out | grep -c '^R:')" == 1 && "$(cat "$TMP"/a*.out | grep -c 'ya se cerró')" == 1 ]] \
  && bien "cierra uno; el otro oye que ya se cerró" || { falla "cierres"; cat "$TMP"/a*.out; }
[[ "$(ingresos "${CX[0]}")" == 1 ]] && bien "un solo ingreso" || falla "ingresos: $(ingresos "${CX[0]}")"
[[ "$(q -c "select servicio_id from public.estancias where ingreso_de_cirugia_id = '${CX[4]}'")" == "$SERVICIO_B" ]] \
  && bien "el de la vecina es suyo" || { falla "vecina"; cat "$TMP/e.out"; }

echo "b) el mismo envío dos veces a la vez"
CLAVE="$(uuid)"
abrir_barrera_en 0.8; sleep 0.3
for i in 0 1; do
  { como "$CUENTA"; esperar_barrera; cerrar "${CX[1]}" "$BASE" "$CLAVE"; } | q_tolerante > "$TMP/b$i.out" &
done
wait
sin_interbloqueo b
[[ "$(cat "$TMP"/b*.out | grep -c '^R:')" == 2 && "$(cat "$TMP"/b*.out | grep -c '"repetido": true')" == 1 ]] \
  && bien "los dos contestan; uno, repetido" || { falla "repetido"; cat "$TMP"/b*.out; }
[[ "$(ingresos "${CX[1]}")" == 1 ]] && bien "un solo ingreso" || falla "ingresos: $(ingresos "${CX[1]}")"

echo "c) cierre e ingreso a mano del mismo paciente"
abrir_barrera_en 0.8; sleep 0.3
{ como "$CUENTA"; esperar_barrera; cerrar "${CX[2]}" "$BASE" "$(uuid)"; } | q_tolerante > "$TMP/c1.out" &
{ como "$CUENTA"; esperar_barrera; echo "select 'I:' || (app.fn_ingresar_paciente(gen_random_uuid(), 'Externa 9000012602',
    'consulta_externa', '9000012602', '1M1990OR', 'S52.3', 'Fractura en tres partes', p_lado => 'derecho',
    p_medico_tratante_id => '$BASE', p_requiere_protocolo => false) ->> 'resultado');"; } | q_tolerante > "$TMP/c2.out" &
wait
sin_interbloqueo c
[[ "$(estado "${CX[2]}")" == realizada && "$(vivos "${PAC[2]}")" == 1 ]] \
  && bien "cerrada y con un solo internamiento" || { falla "vivos: $(vivos "${PAC[2]}")"; cat "$TMP"/c*.out; }
[[ "$(q -c "select estancia_id is not null from public.cirugias where id = '${CX[2]}'")" == t ]] \
  && bien "la cirugía quedó en ese internamiento" || { falla "sin ligar"; cat "$TMP"/c*.out; }

echo "d) anular el cierre y ponerle cama"
{ como "$CUENTA"; cerrar "${CX[3]}" "$BASE" "$(uuid)"; } | q >/dev/null
E="$(q -c "select estancia_id from public.cirugias where id = '${CX[3]}'")"
abrir_barrera_en 0.8; sleep 0.3
{ como "$CUENTA"; esperar_barrera; echo "select 'A:' || app.fn_anular_cierre('${CX[3]}', 'Por error')::text;"; } | q_tolerante > "$TMP/d1.out" &
{ como "$CUENTA"; esperar_barrera; echo "select 'K:' || (app.fn_cambiar_cama('$E', '312') is not null);"; } | q_tolerante > "$TMP/d2.out" &
wait
sin_interbloqueo d
quedo="$(q -c "select c.estado || '/' || (e.cama is not null) || '/' || (e.invalidada_en is not null)
                 from public.cirugias c, public.estancias e where c.id = '${CX[3]}' and e.id = '$E'")"
[[ "$quedo" == programada/false/true || "$quedo" == realizada/true/false ]] \
  && bien "gana uno: $quedo" || { falla "quedó $quedo"; cat "$TMP"/d*.out; }

exit "$fallas"
