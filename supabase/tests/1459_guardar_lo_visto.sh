#!/usr/bin/env bash
# Dos personas a la vez, con dos conexiones de verdad: Beto cambia algo del paciente y, antes de que confirme, Ana guarda con lo
# que veía. Ana espera su turno y la base le dice qué cambió, quién y cuándo, sin guardar nada (1459). Una prueba por función.
# Uso: BD_LOCAL=<base> supabase/tests/1459_guardar_lo_visto.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA P_ANA P_BETO P_CARLA JEFA P_JEFA <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 12)")"

limpiar() {
  local salida=$?
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id in ('$SA', '$SB');
delete from auditoria.cadenas where cadena_id in ('$SA', '$SB');
SQL
  if ! q -v unidades="$UA,$UB" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    salida=1
  fi
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$CARLA', '$JEFA')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital guardar lo visto A'), ('$UB', 'Hospital guardar lo visto B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into public.camas (unidad_id, servicio_id, identificador)
  select u, s, 'S' || n from (values ('$UA'::uuid, '$SA'::uuid), ('$UB', '$SB')) x (u, s), generate_series(1, 40) n;
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true), ('$JEFA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio'),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$P_JEFA', '$UA', '$SA', 'jefe', 'Jefa Ficticia', '$JEFA');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$P_ANA', '$UA', '$SA', 'R2'), ('$P_BETO', '$UA', '$SA', 'R3'), ('$P_CARLA', '$UB', '$SB', 'R1');
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BETO', '$SA', '$UA', 'personal', '$P_BETO', true, false, 'pin', true),
  ('$CARLA', '$SB', '$UB', 'personal', '$P_CARLA', true, false, 'pin', true);
commit;
SQL

como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
pide() { { como "$1"; echo "select $2;"; } | q 2>&1 || true; }
N=0
nuevo() { # persona protocolo → E
  N=$((N + 1))
  E="$(pide "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '9446100$(printf %03d "$N")', p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => $2, p_cama => 'S$N') ->> 'estancia_id'")"
  [[ "$E" =~ ^[0-9a-f-]{36}$ ]] || { echo "  ✗ no ingresó: $E"; exit 1; }
  $2 || pide "$1" "app.fn_cambiar_estado('$E', 'en_evolucion', 'Vigilancia')" >/dev/null
  V="$(q -c "select id from public.pendientes where estancia_id = '$E' and tipo = 'vpo' and estado = 'abierto'")"
}
visto() { # lo que enseña la pantalla de Ana en este momento → VISTO
  VISTO="$(q -c "select jsonb_build_object(
      'cama', jsonb_build_object('cama', e.cama, 'ajena', e.cama_ajena),
      'estado', jsonb_build_object('estado', e.estado, 'motivo', e.estado_motivo),
      'pendientes', (select coalesce(jsonb_agg(x.id), '[]') from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto'),
      'hoy', (select jsonb_build_object('id', a.id) from public.pendiente_actualizaciones a
               where a.estancia_id = e.id and a.anulada_en is null order by a.secuencia desc limit 1),
      'valoracion', (select jsonb_build_object('id', u.id) from public.valoracion_vueltas u
                      where u.estancia_id = e.id and u.anulada_en is null order by u.orden desc limit 1))
    from public.estancias e where e.id = '$E'")"
}
foto() {
  q -c "select md5(concat(e, (select string_agg(x::text, '' order by x.id) from public.pendientes x where x.estancia_id = e.id),
          (select string_agg(m::text, '' order by m.id) from public.manejos_conjuntos m where m.estancia_id = e.id),
          (select count(*) from public.pendiente_actualizaciones a where a.estancia_id = e.id),
          (select count(*) from public.valoraciones a where a.estancia_id = e.id))) from public.estancias e where e.id = '$E'"
}
a_la_vez() { # lo de Beto, lo de Ana → PRIMERA y SEGUNDA, y ESPERO: lo que Ana esperó, en ms
  { como "$BETO"; echo "begin; select $1; select pg_sleep(0.6); commit;"; } | PGAPPNAME="lo-visto-$SA" q >"$TMP/primera" 2>&1 &
  local primero=$! i
  for i in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'lo-visto-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  local desde; desde="$(date +%s%N)"
  SEGUNDA="$(pide "$ANA" "$2")"
  ESPERO=$((($(date +%s%N) - desde) / 1000000))
  wait "$primero" || true
  PRIMERA="$(cat "$TMP/primera")"
}
bien() { echo "  ✓ $1"; }
mal() { echo "  ✗ $1"; fallas=1; }

nueva_curacion() { echo "app.fn_crear_pendiente('$E', 'otro', 'Avisar resultado')"; }
otro_estado() { echo "app.fn_cambiar_estado('$E', 'en_evolucion', 'Fiebre')"; }
con() { echo "p_visto => '$VISTO'"; }
choca() { # qué, lo de Beto, lo de Ana, el dato
  local quedo
  a_la_vez "$2" "$3"
  if grep -q ERROR <<<"$PRIMERA"; then mal "$1: lo de Beto no se guardó: $PRIMERA"; return; fi
  if ! grep -q 'PT409' <<<"$SEGUNDA" || ! grep -q "\"dato\": \"$4\"" <<<"$SEGUNDA" || ! grep -q 'Beto Ficticio' <<<"$SEGUNDA"; then
    mal "$1: Ana guardó encima, o no dice qué cambió ni quién: $SEGUNDA"
    return
  fi
  ((ESPERO >= 200)) || { mal "$1: no se cruzaron ($ESPERO ms)"; return; }
  # Nada de lo de Ana: el paciente no trae ningún cambio suyo después de lo visto.
  quedo="$(q -c "select count(*) from auditoria.cambios where servicio_id = '$SA' and personal_declarado_id = '$P_ANA' and id > $ULTIMO")"
  [[ "$quedo" == 0 ]] && bien "$1" || mal "$1: rechazó, pero dejó $quedo cambios"
}
listo() { visto; ULTIMO="$(q -c "select coalesce(max(id), 0) from auditoria.cambios")"; }

echo "Beto cambia algo y Ana, sin haberlo visto, guarda al mismo tiempo"
nuevo "$ANA" false; pide "$ANA" "app.fn_crear_pendiente('$E', 'otro', 'Curación')" >/dev/null; listo
choca "egreso con «ya no aplican»: no se lleva el pendiente nuevo" "$(nueva_curacion)" \
  "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'no_aplican', $(con))" pendientes
listo
choca "egreso: ya no está como se veía" "$(otro_estado)" \
  "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'no_aplican', $(con))" estado
listo
a_la_vez "app.fn_cambiar_cama('$E', 'S39')" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'no_aplican')"
[[ "$SEGUNDA" == *'"egresado": true'* ]] && bien "sin lo visto (una pestaña vieja), egresa como antes" || mal "sin lo visto: $SEGUNDA"

nuevo "$ANA" false; listo
choca "pasa al cargo de otro servicio (egreso)" "$(nueva_curacion)" \
  "app.fn_egresar_cambio_servicio('$E', 'Medicina interna', p_pendientes => 'no_aplican', $(con))" pendientes
nuevo "$ANA" false; listo
choca "a cargo de otro servicio" "$(otro_estado)" "app.fn_a_cargo_otro_servicio('$E', 'Neumonía', 'Medicina interna', $(con))" estado
nuevo "$ANA" false; listo
choca "manejo conjunto" "$(otro_estado)" "app.fn_manejo_conjunto('$E', 'Medicina interna', 'Neumonía', $(con))" estado
nuevo "$ANA" false; listo
choca "pasa a otro servicio" "app.fn_cambiar_cama('$E', 'S40')" \
  "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Neumonía', $(con))" cama
nuevo "$ANA" false; listo
choca "actualizar: ya lo actualizaron" "app.fn_actualizacion_diaria('$E', 'empeoro')" \
  "app.fn_actualizacion_diaria('$E', 'mejoro', $(con))" hoy
listo
choca "actualizar: ya no está como se veía" "$(otro_estado)" "app.fn_actualizacion_diaria('$E', 'mejoro', $(con))" estado

nuevo "$ANA" true; listo
choca "valoración no apta: ya la contestaron" "app.fn_valoracion_no_apta('$V', 'Neumonía', 'revalora', null, '[{\"que\": \"otro\", \"texto\": \"Tele de tórax\"}]')" \
  "app.fn_valoracion_no_apta('$V', 'Anemia', 'revalora', null, '[{\"que\": \"esperar\"}]', $(con))" valoracion
listo
choca "agregar lo que pidieron" "$(nueva_curacion)" \
  "app.fn_agregar_pedido('$V', '[{\"que\": \"otro\", \"texto\": \"Espirometría\"}]', $(con))" pendientes
nuevo "$ANA" true
pide "$ANA" "app.fn_valoracion_no_apta('$V', 'Anemia', 'revalora', null, '[{\"que\": \"esperar\"}]')" >/dev/null; listo
choca "ya está en condiciones" "$(nueva_curacion)" "app.fn_ya_en_condiciones('$E', $(con))" pendientes

dos_sin_poder() { # una valoración que espera dos estudios que no se pudieron → D1 y D2, la que sigue y la siguiente
  nuevo "$ANA" true
  pide "$ANA" "app.fn_pendiente_solicitar('$V')" >/dev/null
  pide "$ANA" "app.fn_valoracion_no_apta('$V', 'Anemia', 'revalora', null, '[{\"que\": \"otro\", \"texto\": \"Ecocardiograma\"}, {\"que\": \"otro\", \"texto\": \"Espirometría\"}]')" >/dev/null
  local h
  for h in $(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and descripcion in ('Ecocardiograma', 'Espirometría') order by descripcion"); do
    pide "$ANA" "app.fn_decidir_pendiente('$h', 'no_aplica', 'El equipo no sirve')" >/dev/null
  done
  read -r D1 D2 <<<"$(q -c "select string_agg(id::text, ' ' order by orden) from public.valoracion_decisiones
                             where estancia_id = '$E' and sobre = 'no_se_pudo' and decision is null and anulada_en is null")"
  [[ -n "$D2" ]] || { echo "  ✗ no quedaron dos decisiones: $D1"; exit 1; }
}
quedo() { q -c "select coalesce(decision, 'abierta') from public.valoracion_decisiones where id = '$1'"; }
dos_sin_poder; listo
choca "no se pudo: A y B deciden el mismo primero" "app.fn_decidir_no_se_pudo('$V', 'revalorar_asi')" \
  "app.fn_decidir_no_se_pudo('$V', 'otra_forma', p_decision_vista => '$D1')" decisiones
[[ "$(quedo "$D1") $(quedo "$D2")" == "revalorar_asi abierta" ]] && bien "el segundo estudio sigue sin decidir" \
  || mal "quedaron: $(quedo "$D1") $(quedo "$D2")"
pide "$ANA" "app.fn_decidir_no_se_pudo('$V', 'revalorar_asi', p_decision_vista => '$D2')" | grep -q '"repetida": false' \
  && [[ "$(quedo "$D2")" == revalorar_asi ]] && bien "y con el segundo a la vista, se decide" || mal "el segundo no se decidió"

no_candidato() {
  nuevo "$ANA" true
  pide "$ANA" "app.fn_pendiente_solicitar('$V')" >/dev/null
  pide "$ANA" "app.fn_valoracion_no_apta('$V', 'Riesgo cardiovascular', 'no_candidato')" >/dev/null
  D1="$(q -c "select id from public.valoracion_decisiones where estancia_id = '$E' and sobre = 'no_candidato' and anulada_en is null")"
  [[ -n "$D1" ]] || { echo "  ✗ no llegó a la jefatura"; exit 1; }
}
# La jefa en dos equipos: aquí también cuenta lo de uno mismo.
no_candidato
PRIMERO="app.fn_decidir_no_candidato('$V', 'otra_opinion', null, 'Cardiología', p_decision_vista => '$D1')"
{ como "$JEFA"; echo "begin; select $PRIMERO; select pg_sleep(0.6); commit;"; } | q >"$TMP/uno" 2>&1 &
sleep 0.25
R="$(pide "$JEFA" "app.fn_decidir_no_candidato('$V', 'se_va_sin_operarse', p_decision_vista => '$D1')")"; wait
[[ "$(cat "$TMP/uno")" == *'"repetida": false'* && "$R" == *PT409* && "$R" == *'"dato": "decisiones"'* && "$R" == *'Jefa Ficticia'* \
  && "$(quedo "$D1")" == otra_opinion ]] && bien "no es candidato: vale la primera decisión" || mal "no es candidato: $(cat "$TMP/uno") $R"

echo "Repetir por mala señal, mientras Beto cambia algo"
nuevo "$ANA" false; listo
K="$(q -c 'select gen_random_uuid()')"
GUARDA="app.fn_actualizacion_diaria('$E', 'mejoro', null, '$K', $(con))"
pide "$ANA" "$GUARDA" >/dev/null
a_la_vez "$(nueva_curacion)" "$GUARDA"
[[ "$SEGUNDA" == *'"repetida": true'* ]] && bien "actualizar: contesta lo que ya quedó" || mal "actualizar repetido: $SEGUNDA"
listo
K="$(q -c 'select gen_random_uuid()')"
GUARDA="app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'no_aplican', p_clave => '$K', $(con))"
{ como "$ANA"; echo "begin; select $GUARDA; select pg_sleep(0.4); commit;"; } | q >"$TMP/uno" 2>&1 &
sleep 0.15
R="$(pide "$ANA" "$GUARDA")"; wait
[[ "$(cat "$TMP/uno")" == *'"repetido": false'* && "$R" == *'"repetido": true'* ]] \
  && bien "egreso enviado dos veces a la vez: uno solo" || mal "egreso repetido: $R"

dos_sin_poder
K="$(q -c 'select gen_random_uuid()')"
for vista in ", p_decision_vista => '$D1'" ""; do
  [[ -n "$vista" ]] || { dos_sin_poder; K="$(q -c 'select gen_random_uuid()')"; }
  GUARDA="app.fn_decidir_no_se_pudo('$V', 'revalorar_asi', '$K'$vista)"
  { como "$ANA"; echo "begin; select $GUARDA; select pg_sleep(0.5); commit;"; } | q >"$TMP/uno" 2>&1 &
  sleep 0.2
  R="$(pide "$ANA" "$GUARDA")"; wait
  [[ "$(cat "$TMP/uno")" == *'"repetida": false'* && "$R" == *'"repetida": true'* && "$(quedo "$D1") $(quedo "$D2")" == "revalorar_asi abierta" ]] \
    && bien "no se pudo, enviado dos veces a la vez${vista:+ con la que se vio}: decide uno solo" || mal "no se pudo repetido: $R"
done

echo "El otro hospital"
nuevo "$ANA" false; listo
ANTES="$(foto)"
for f in "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'no_aplican', $(con))" "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Neumonía', $(con))" \
  "app.fn_actualizacion_diaria('$E', 'mejoro', $(con))"; do
  grep -q 'no encontrado' <<<"$(pide "$CARLA" "$f")" || mal "Carla llega al paciente de otro hospital"
done
[[ "$(foto)" == "$ANTES" ]] && bien "no lo ve ni lo toca" || mal "cambió"
exit $fallas
