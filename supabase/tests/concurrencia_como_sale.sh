#!/usr/bin/env bash
# «¿Cómo sale?» de una cirugía ya cerrada (1381), con dos conexiones de verdad: la primera guarda y tarda en
# confirmar; la segunda llega mientras tanto. Ana y Beto son del mismo servicio; la vecina, de otro hospital.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_como_sale.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Unidades con ids al azar, que se borran al terminar.
#
#   a) Ana «Alta» y Beto «Prealta» a la vez: queda la de Ana y a Beto se le dice cuál, de quién y cuándo.
#   b) Los dos lo mismo a la vez (o el mismo envío dos veces): un renglón y los dos, «listo».
#   c) Piso la marca y, a la vez, Quirófano dice otra cosa: queda la de Piso y Quirófano se entera.
#   d) Quirófano la dice y, a la vez, Piso marca otra a propósito: Piso no se rechaza y vale la suya.
#   e) Anular el cierre y decir cómo sale a la vez, en los dos órdenes: sin interbloqueo y sin salida de más.
#   f) Muchas a la vez, y la vecina la suya: una por cirugía y cada quien en su servicio.
#   g) Egresar o deshacer el egreso (1376) y decir cómo sale a la vez: nadie se traba y no se pierde lo dicho.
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
  ('$U', 'Hospital cómo sale', 'America/Mexico_City'), ('$UV', 'Hospital vecino', 'America/Tijuana');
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
    values ('${1:-$U}', '${2:-$S}', app.nss_canonico('90147910$(printf %02d "$N")'), '1M1990OR', 'Paciente Ficticio $N') returning *),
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
decir() { echo "app.fn_como_sale('$C', '$1')"; }
piso() { echo "app.fn_salida_operado('$E', '$1', null, '$C')"; }
anular() { echo "app.fn_anular_cierre('$C', 'Por error')"; }
egresar() { echo "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'no_aplican')"; }
regresar() { echo "to_jsonb(app.fn_deshacer_egreso('$E'))"; }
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
de() { q -c "select x #>> '{$2}' from (select \$j\$$(cat "$TMP/$1")\$j\$::jsonb x) z" 2>/dev/null || cat "$TMP/$1"; }
quedo() { q -c "select coalesce(string_agg(s.salida || ' de ' || p.nombre_completo, ', ' order by s.secuencia), 'ninguna')
                  from public.salidas_operado s left join public.personal p on p.id = s.creado_por where s.cirugia_id = '$C'"; }
estado() { q -c "select estado from public.estancias where id = '$E'"; }

echo "a) Ana «Alta» y Beto «Prealta»"
operado
a_la_vez "$ANA" "$(decir alta)" "$BETO" "$(decir prealta)"
es "queda solo la de Ana" "$(quedo)" "alta de Ana Ficticia"
es "el paciente, listo para alta" "$(estado)" "listo_para_alta"
es "a Beto se le dice cuál" "$(de 2 salida)" "alta"
es "de quién" "$(de 2 otra,por,nombre)" "Ana Ficticia"
es "y cuándo" "$(q -c "select creado_en = '$(de 2 otra,en)' from public.salidas_operado where cirugia_id = '$C'")" "t"

echo "b) los dos, «Alta»"
operado
a_la_vez "$ANA" "$(decir alta)" "$BETO" "$(decir alta)"
es "un renglón" "$(quedo)" "alta de Ana Ficticia"
es "a Beto, «listo»" "$(de 2 repetido)/$(de 2 otra)" "true/"
operado
a_la_vez "$ANA" "$(decir prealta)" "$ANA" "$(decir prealta)"
es "el mismo envío dos veces: un renglón" "$(quedo)" "prealta de Ana Ficticia"
es "y «listo»" "$(de 2 repetido)" "true"

echo "c) Piso «Alta» y, a la vez, Quirófano «Prealta»"
operado
a_la_vez "$ANA" "$(piso alta)" "$BETO" "$(decir prealta)"
es "queda la de Piso" "$(quedo)" "alta de Ana Ficticia"
es "Quirófano se entera" "$(de 2 salida) de $(de 2 otra,por,nombre)" "alta de Ana Ficticia"

echo "d) Quirófano «Alta» y, a la vez, Piso «Prealta» a propósito"
operado
a_la_vez "$ANA" "$(decir alta)" "$BETO" "$(piso prealta)"
es "las dos, y vale la de Piso" "$(quedo)/$(estado)" "alta de Ana Ficticia, prealta de Beto Ficticio/prealta"

echo "e) anular el cierre"
operado
a_la_vez "$ANA" "$(anular)" "$BETO" "$(decir alta)"
es "anulado antes: no se guarda" "$(quedo)" "ninguna"
if grep -q 'no espera cómo sale' "$TMP/2"; then bien "y se dice"; else falla "contestó $(cat "$TMP/2")"; fi
operado
a_la_vez "$ANA" "$(decir alta)" "$BETO" "$(anular)"
es "dicho antes: se anula" "$(q -c "select estado from public.cirugias where id = '$C'")" "programada"

echo "f) ocho a la vez, y la vecina la suya"
operado
C_NUESTRA="$C"
for i in 1 2 3 4 5 6 7 8; do
  una "$([[ $((i % 2)) == 0 ]] && echo "$ANA" || echo "$BETO")" "$(decir "$([[ $((i % 2)) == 0 ]] && echo alta || echo prealta)")" "f$i" &
done
operado "$UV" "$SV"
una "$VECINA" "$(decir prealta)" v
wait
es "la vecina, la suya" "$(quedo)" "prealta de Vecina Ficticia"
C="$C_NUESTRA"
una "$VECINA" "$(decir alta)" v
if grep -q 'Cirugía no encontrada' "$TMP/v"; then bien "y no la ajena"; else falla "vecina: $(cat "$TMP/v")"; fi
es "una sola de ocho" "$(q -c "select count(*) from public.salidas_operado where cirugia_id = '$C'")" "1"
es "las ocho contestan lo que quedó" "$(cat "$TMP"/f? | grep -c "\"salida\": \"$(q -c "select salida from public.salidas_operado where cirugia_id = '$C'")\"")" "8"

echo "g) egresar o deshacer el egreso"
operado
a_la_vez "$ANA" "$(egresar)" "$BETO" "$(decir alta)"
es "egresado antes: no se guarda" "$(quedo)" "ninguna"
if grep -q 'ya egresó' "$TMP/2"; then bien "y se dice"; else falla "contestó $(cat "$TMP/2")"; fi
a_la_vez "$ANA" "$(regresar)" "$BETO" "$(decir prealta)"
es "de vuelta en el censo: se guarda" "$(quedo)/$(estado)" "prealta de Beto Ficticio/prealta"
operado
a_la_vez "$ANA" "$(decir alta)" "$BETO" "$(egresar)"
es "dicho antes: queda y egresa" "$(quedo)/$(q -c "select egreso_en is not null from public.estancias where id = '$E'")" "alta de Ana Ficticia/t"
una "$ANA" "$(decir alta)" 1
es "repetirlo ya egresado: «listo»" "$(de 1 repetido)" "true"
una "$BETO" "app.fn_deshacer_egreso('$E', null, (select egreso_capturado_en from public.estancias where id = '$E'))" 2
es "al regresarlo sigue lo dicho" "$(quedo)/$(estado)" "alta de Ana Ficticia/listo_para_alta"

exit "$fallas"
