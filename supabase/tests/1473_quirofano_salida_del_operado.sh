#!/usr/bin/env bash
# La salida del operado con dos conexiones de verdad (1473): Beto cambia algo del paciente y tarda en confirmar; Ana, que no lo ha
# visto, dice cómo sale mientras tanto. Uso: BD_LOCAL=<base> supabase/tests/1473_quirofano_salida_del_operado.sh (con migraciones).
# Unidades con ids al azar, que se borran al terminar. Todo inventado.
#
#   a) Beto le cambia el estado: Ana espera, no guarda nada y se le dice qué hay, quién y cuándo.
#   b) Los dos dicen cómo sale: queda la de Beto y Ana se entera.
#   c) Beto lo marca grave: ni la salida ni lo grave de Ana.
#   d) El mismo envío dos veces a la vez: una sola salida y los dos contestan lo mismo.
#   e) Sin lo visto (una pestaña vieja): guarda, como antes. La vecina no llega al paciente.
set -euo pipefail

export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }
es() { if [[ "$2" == "$3" ]]; then bien "$1"; else falla "$1: «$2», no «$3»"; fi; }
read -r U S P_ANA P_BETO ANA BETO UV SV P_VEC VECINA <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 10)")"

limpiar() {
  local salida=$?
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id in ('$S', '$SV');
delete from auditoria.cadenas where cadena_id in ('$S', '$SV');
SQL
  if ! q -v unidades="$U,$UV" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    salida=1
  fi
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$VECINA')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

# Las cuentas son de jefatura (Ana y Beto, los dos jefes): también anulan cierres. Protección de guardados: apagada.
q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre, zona_horaria) values
  ('$U', 'Hospital salida', 'America/Mexico_City'), ('$UV', 'Hospital vecino', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$S', '$U', 'Ortopedia', 'ortopedia'), ('$SV', '$UV', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$S', '$U'), ('$SV', '$UV');
insert into auth.users (id, is_anonymous) values ('$ANA', false), ('$BETO', false), ('$VECINA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P_ANA', '$U', '$S', 'jefe', 'Ana Ficticia', '$ANA'), ('$P_BETO', '$U', '$S', 'jefe', 'Beto Ficticio', '$BETO'),
  ('$P_VEC', '$UV', '$SV', 'jefe', 'Vecina Ficticia', '$VECINA');
commit;
SQL

N=0
operado() { # [unidad servicio] → E (internamiento) y C (cirugía ya cerrada, sin salida)
  N=$((N + 1))
  read -r E C <<<"$(q -F ' ' <<SQL
with p as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
    values ('${1:-$U}', '${2:-$S}', app.nss_canonico('90147310$(printf %02d "$N")'), '1M1990OR', 'Paciente Ficticio $N') returning *),
  e as (insert into public.estancias (unidad_id, servicio_id, paciente_id, via_ingreso, diagnostico_texto, ingreso_en, edad_al_ingreso,
                                clave_idempotencia)
    select unidad_id, servicio_id, id, 'urgencias', 'Fractura', now() - interval '2 days', 36, gen_random_uuid() from p returning *)
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto,
                             entrada_quirofano, salida_quirofano, cerrada_en)
  select unidad_id, servicio_id, paciente_id, id, 'piso', 'realizada', 'Osteosíntesis', now() - interval '4 hours',
         now() - interval '2 hours', now() - interval '1 hour' from e returning estancia_id, id;
SQL
)"
  [[ -n "$C" ]] || { echo "  ✗ preparación: no se pudo sembrar al paciente $N"; exit 1; }
}
como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
una() { { como "$1"; echo "select $2;"; } | psql -X -q -At -v VERBOSITY=verbose >"$TMP/$3" 2>&1 || true; }
# a_la_vez <cuenta> <sql> <cuenta> <sql>: la segunda entra con la primera sin confirmar y tiene que esperarla.
# Lo que contesta cada una queda en $TMP/1 y $TMP/2.
a_la_vez() {
  local i primera segunda espera=0
  { como "$1"; echo "begin; select $2; select pg_sleep(1.2) \\g /dev/null
    commit;"; } | PGAPPNAME="1-$S" psql -X -q -At -v VERBOSITY=verbose >"$TMP/1" 2>&1 & primera=$!
  for i in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = '1-$S' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  PGAPPNAME="2-$S" una "$3" "$4" 2 & segunda=$!
  for i in $(seq 30); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = '2-$S' and wait_event_type = 'Lock'")" == 1 ]] && { espera=1; break; }
    sleep 0.02
  done
  wait "$primera" "$segunda"
  [[ $espera == 1 ]] && bien "la segunda esperó a la primera" || falla "la segunda no esperó: no se cruzaron"
  if grep -qi deadlock "$TMP/1" "$TMP/2"; then falla "interbloqueo"; fi
}
quedo() { q -c "select coalesce(string_agg(s.salida || ' de ' || p.nombre_completo, ', ' order by s.secuencia), 'ninguna')
                  from public.salidas_operado s left join public.personal p on p.id = s.creado_por where s.cirugia_id = '$C'"; }
estado() { q -c "select estado from public.estancias where id = '$E'"; }

visto() { # lo que enseña la pantalla de Ana en este momento → V
  V="$(q -c "select jsonb_build_object('estado', jsonb_build_object('estado', x.estado, 'motivo', x.estado_motivo),
       'grave', jsonb_build_object('grave', x.grave, 'motivo', x.grave_motivo)) from public.estancias x where x.id = '$E'")"
}
sale() { echo "app.fn_salida_operado('$E', '$1', 'Se agravó', '$C', p_visto => '$V'${2:+, $2})"; }
choca() { # qué, el dato, lo que hay
  if grep -q PT409 "$TMP/2" && grep -q "\"dato\": \"$2\"" "$TMP/2" && grep -q 'Beto Ficticio' "$TMP/2" && grep -q "$3" "$TMP/2"; then bien "$1"
  else falla "$1: $(cat "$TMP/2")"; fi
}

echo "a) Beto le cambia el estado"
operado; visto
a_la_vez "$BETO" "app.fn_cambiar_estado('$E', 'en_evolucion', 'Fiebre')" "$ANA" "$(sale prealta)"
choca "a Ana se le dice qué hay y quién" estado Fiebre
es "y no queda nada suyo" "$(quedo)/$(estado)" "ninguna/en_evolucion"

echo "b) los dos dicen cómo sale"
operado; visto
a_la_vez "$BETO" "$(sale alta)" "$ANA" "$(sale prealta)"
choca "Ana se entera" estado listo_para_alta
es "queda la de Beto" "$(quedo)/$(estado)" "alta de Beto Ficticio/listo_para_alta"

echo "c) Beto lo marca grave"
operado; visto
a_la_vez "$BETO" "to_jsonb(app.fn_marcar_grave('$E', true, 'Choque'))" "$ANA" "$(sale en_evolucion "p_grave => 'Sangrado'")"
if grep -q PT409 "$TMP/2" && grep -q 'Beto Ficticio' "$TMP/2"; then bien "a Ana se le dice"; else falla "contestó $(cat "$TMP/2")"; fi
es "ni la salida ni lo grave" "$(quedo)/$(q -c "select grave_motivo from public.estancias where id = '$E'")" "ninguna/Choque"

echo "d) el mismo envío dos veces"
operado; visto
CLAVE="p_clave => '$(q -c 'select gen_random_uuid()')'"
a_la_vez "$ANA" "$(sale prealta "$CLAVE")" "$ANA" "$(sale prealta "$CLAVE")"
es "una sola" "$(quedo)" "prealta de Ana Ficticia"
es "y contestan lo mismo" "$(cat "$TMP/2")" "$(grep salida_id "$TMP/1")"

echo "e) sin lo visto, y la vecina"
operado
a_la_vez "$BETO" "app.fn_cambiar_estado('$E', 'en_evolucion', 'Fiebre')" "$ANA" "app.fn_salida_operado('$E', 'alta')"
es "guarda, como antes" "$(quedo)/$(estado)" "alta de Ana Ficticia/listo_para_alta"
visto
una "$VECINA" "$(sale prealta)" v
if grep -q 'no encontrado' "$TMP/v"; then bien "la vecina no llega"; else falla "vecina: $(cat "$TMP/v")"; fi
es "ni lo cambia" "$(quedo)/$(estado)" "alta de Ana Ficticia/listo_para_alta"

exit "$fallas"
