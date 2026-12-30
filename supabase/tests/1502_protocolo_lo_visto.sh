#!/usr/bin/env bash
# Dos personas a la vez, con dos conexiones de verdad: Beto cambia algo del paciente y, antes de que confirme, Ana guarda con lo
# que veía. Ana espera su turno y la base le dice qué cambió, quién y cuándo, sin guardar nada (1502). Una prueba por función.
# Uso: BD_LOCAL=<base> supabase/tests/1502_protocolo_lo_visto.sh   (la base ya con migraciones)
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
insert into public.unidades (id, nombre) values ('$UA', 'Hospital protocolo lo visto A'), ('$UB', 'Hospital protocolo lo visto B');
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
    p_nss => '9463100$(printf %03d "$N")', p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => $2, p_cama => 'S$N') ->> 'estancia_id'")"
  [[ "$E" =~ ^[0-9a-f-]{36}$ ]] || { echo "  ✗ no ingresó: $E"; exit 1; }
  $2 || pide "$1" "app.fn_cambiar_estado('$E', 'en_evolucion', 'Vigilancia')" >/dev/null
  V="$(q -c "select id from public.pendientes where estancia_id = '$E' and tipo = 'vpo' and estado = 'abierto'")"
}
visto() { # lo que enseña la pantalla de Ana en este momento → VISTO
  VISTO="$(q -c "select jsonb_build_object(
      'vpo', (select jsonb_build_object('id', v.id) from public.valoraciones v
               where v.estancia_id = e.id and v.tipo = 'vpo' and v.anulado_en is null order by v.secuencia desc limit 1),
      'vpa', (select jsonb_build_object('id', v.id) from public.valoraciones v
               where v.estancia_id = e.id and v.tipo = 'vpa' and v.anulado_en is null order by v.secuencia desc limit 1),
      'labs', jsonb_build_object(
        'valores', (select coalesce(jsonb_object_agg('hb', jsonb_build_object('id', x.id)), '{}') from (
          select l.id from public.laboratorios l where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null
           order by l.tomado_en desc, l.secuencia desc limit 1) x),
        'pedido', (select case when (app.solicitud_vigente(p.id)).id is null then 'por_pedir' else 'pedidos' end from public.pendientes p
                    where p.estancia_id = e.id and p.tipo = 'labs_prequirurgicos' and p.estado = 'abierto')),
      'estudios', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'pedido', (app.solicitud_vigente(p.id)).id is not null)), '[]')
                     from public.pendientes p
                    where p.estancia_id = e.id and p.tipo in ('ecg', 'rx_lesion', 'rx_torax') and p.estado = 'abierto'))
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

con() { echo "p_visto => '$VISTO'"; }
pend() { q -c "select id from public.pendientes where estancia_id = '$E' and tipo = '$1' and estado = 'abierto'"; }
valora() { echo "to_jsonb(app.fn_capturar_valoracion('$E', '$1', '$2'${3:+, $3}))"; }
toma() { echo "app.fn_capturar_bateria('$E', now() - interval '$2', gen_random_uuid(), '{\"hb\": $1}'${3:+, $3})"; }
pide_estudio() { echo "to_jsonb(app.fn_pendiente_solicitar('$1'))"; }
hecho() { echo "app.fn_decidir_pendiente('$1', 'hecho'${2:+, $2})"; }
resultados() { q -c "select string_agg(resultado::text, ' ' order by secuencia) from public.valoraciones where estancia_id = '$E' and tipo = 'vpo' and anulado_en is null"; }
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

echo "Beto captura algo y Ana, sin haberlo visto, guarda al mismo tiempo"
nuevo "$ANA" true; listo
choca "VPO: un «No apto» no queda tapado, con su pendiente" "$(valora vpo no_apto)" "$(valora vpo apto "p_pendiente => '$V', $(con)")" vpo
[[ "$(resultados)" == no_apto ]] && bien "lo vigente es el «No apto»" || mal "quedó: $(resultados)"
visto
pide "$ANA" "$(valora vpo apto "p_pendiente => '$V', $(con)")" | grep -q ERROR && mal "con el «No apto» a la vista no deja guardar" || bien "con el «No apto» a la vista, el siguiente toque guarda"

nuevo "$ANA" true
pide "$ANA" "app.fn_decidir_pendiente('$V', 'no_aplica', 'No la necesita')" >/dev/null; listo
choca "VPO: tampoco si no había pendiente abierto" "$(valora vpo no_apto)" "$(valora vpo apto "$(con)")" vpo
echo "La hoja del pendiente (lista, pase, uno por uno, ficha) y el ingreso que se reintenta mandan solo esa respuesta"
nuevo "$ANA" true; listo; VISTO='{"vpo": null}'
choca "«Apto» desde el pendiente: el «No apto» no queda tapado" "$(valora vpo no_apto)" "$(valora vpo apto "p_pendiente => '$V', $(con)")" vpo
visto; VISTO="$(q -c "select jsonb_build_object('vpo', '$VISTO'::jsonb -> 'vpo')")"; ULTIMO="$(q -c "select max(id) from auditoria.cambios")"
choca "tampoco un segundo «No apto» sobre el que sí se vio" "$(valora vpo no_apto)" "$(valora vpo apto "p_pendiente => '$V', $(con)")" vpo
[[ "$(resultados)" == "no_apto no_apto" ]] && bien "lo vigente es el «No apto»" || mal "quedó: $(resultados)"
nuevo "$ANA" true; listo; VISTO='{"vpa": null}'
choca "VPA al reintentar el ingreso, sin decir cuál pendiente" "$(valora vpa no_apto)" "$(valora vpa apto "$(con)")" vpa

nuevo "$ANA" true; listo
choca "VPO: cambió la VPA" "$(valora vpa no_apto)" "$(valora vpo apto "$(con)")" vpa

nuevo "$ANA" true; listo
choca "laboratorios: ya hay otra toma" "$(toma 9 '2 hours')" "$(toma 13 '1 hour' "$(con)")" labs
listo
a_la_vez "$(toma 10 '90 minutes')" "$(toma 13 '1 hour')"
[[ "$PRIMERA$SEGUNDA" != *ERROR* && "$(q -c "select count(*) from public.baterias_laboratorio where estancia_id = '$E'")" == 3 ]] \
  && bien "sin lo visto (las demás pantallas), quedan las dos tomas" || mal "sin lo visto: $SEGUNDA"

nuevo "$ANA" true; L="$(pend labs_prequirurgicos)"; listo
choca "«Se tomaron» cuando otra persona apenas los pidió" "$(pide_estudio "$L")" "$(hecho "$L" "p_visto => '$VISTO'")" labs
[[ "$(pend labs_prequirurgicos)" == "$L" ]] && bien "los laboratorios siguen pendientes" || mal "se cerraron"
C="$(pend ecg)"; listo
choca "electrocardiograma: apenas lo pidieron" "$(pide_estudio "$C")" "$(hecho "$C" "p_visto => '$VISTO'")" estudios
[[ "$(pend ecg)" == "$C" ]] && bien "el electrocardiograma sigue pendiente" || mal "se cerró"

echo "Repetir por mala señal"
nuevo "$ANA" true; L="$(pend labs_prequirurgicos)"; listo
GUARDA="$(hecho "$L" "p_visto => '$VISTO'")"
{ como "$ANA"; echo "begin; select $GUARDA; select pg_sleep(0.5); commit;"; } | q >"$TMP/uno" 2>&1 &
sleep 0.2
R="$(pide "$ANA" "$GUARDA")"; wait
[[ "$R" == *'"repetido": true'* && "$(pend labs_prequirurgicos)" == "$L" ]] && bien "«Se tomaron» dos veces a la vez: quedan pedidos, no cerrados" || mal "se tomaron repetido: $R"
listo; K="$(q -c 'select gen_random_uuid()')"
GUARDA="$(valora vpo apto "p_pendiente => '$V', p_clave_idempotencia => '$K', $(con)")"
{ como "$ANA"; echo "begin; select $GUARDA; select pg_sleep(0.5); commit;"; } | q >"$TMP/uno" 2>&1 &
sleep 0.2
R="$(pide "$ANA" "$GUARDA")"; wait
[[ "$R" != *ERROR* && "$(resultados)" == apto ]] && bien "la valoración dos veces a la vez: una sola" || mal "valoración repetida: $R"

echo "El otro hospital"
nuevo "$ANA" true; listo; ANTES="$(foto)"
for f in "$(valora vpo apto "$(con)")" "$(toma 13 '1 hour' "$(con)")" "$(hecho "$(pend ecg)" "p_visto => '$VISTO'")"; do
  grep -q 'no encontrado' <<<"$(pide "$CARLA" "$f")" || mal "Carla llega al paciente de otro hospital"
done
[[ "$(foto)" == "$ANTES" ]] && bien "no lo ve ni lo toca" || mal "cambió"
exit $fallas
