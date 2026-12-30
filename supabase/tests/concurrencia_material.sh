#!/usr/bin/env bash
# Concurrencia real de «quién cambia el material» (1293): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_material.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea dos unidades con ids aleatorios y las borra al
# terminar (lib/barrer_unidades.sql comprueba que no quede nada). Todo inventado.
#
#   a) el jefe está dando fecha y el residente cambia el material: espera y oye que ya tiene fecha.
#   b) el residente está cambiando y el jefe da fecha: espera y se programa con el material nuevo.
#   c) los dos a la vez, varias rondas: sin interbloqueo, y nunca queda un cambio del residente posterior
#      a la fecha. La vecina pide lo suyo al mismo tiempo sin estorbo.
#   d) uno cierra la nota y otro cambia el pedido, desde el paciente o desde la cirugía (1318): el segundo
#      espera y oye qué pasó con un mensaje suyo, nunca un interbloqueo; el cierre siempre queda.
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

UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; JEFE="$(uuid)"; CUENTA="$(uuid)"; RESI="$(uuid)"; EQUIPO="$(uuid)"
UNIDAD_B="$(uuid)"; SERVICIO_B="$(uuid)"; JEFE_B="$(uuid)"; CUENTA_B="$(uuid)"; RESI_B="$(uuid)"; EQUIPO_B="$(uuid)"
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
  q -c "delete from auth.users where id in ('$CUENTA', '$CUENTA_B', '$EQUIPO', '$EQUIPO_B')" >/dev/null 2>&1 || true
  rm -f "$barrido"
  rm -rf "$TMP"
}
trap limpiar EXIT

sembrar() { # unidad servicio jefe cuenta residente equipo clave zona
  cat <<SQL
insert into public.unidades (id, nombre, zona_horaria) values ('$1', 'Hospital concurrencia material $7', '$8');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$2', '$1', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values ('$2', '$1', 40, '{}');
insert into auth.users (id, is_anonymous) values ('$4', false), ('$6', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$3', '$1', '$2', 'jefe', 'Jefe Concurrencia', '$4'), ('$5', '$1', '$2', 'residente', 'Residente Concurrencia', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values ('$5', '$1', '$2', 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  values ('$6', '$2', '$1', 'personal', '$5', true, false, 'pin', true);
SQL
}
como() { # cuenta o equipo
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false) is null,
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) is null;"
}
{ echo "begin;"
  sembrar "$UNIDAD" "$SERVICIO" "$JEFE" "$CUENTA" "$RESI" "$EQUIPO" "$CORRIDA" America/Mexico_City
  sembrar "$UNIDAD_B" "$SERVICIO_B" "$JEFE_B" "$CUENTA_B" "$RESI_B" "$EQUIPO_B" "${SERVICIO_B:0:8}" America/Tijuana
  echo "commit;"; } | q >/dev/null

ingresar() { # equipo nss → estancia lista para programar
  { como "$1"; cat <<SQL
create temp table e as select (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente $2', 'urgencias', '$2', '1M2000OR', 'T14.2',
    'Fractura de prueba', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid as id;
select app.fn_capturar_laboratorios(id, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid()) is null from e;
select app.fn_resolver_pendiente(p.id, 'Ya está') is null from public.pendientes p, e
 where p.estancia_id = e.id and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
-- La fecha de Tijuana, que va atrás: con la de México, a medianoche la vecina la vería futura.
select app.fn_capturar_valoracion(id, 'vpa', 'apto', (now() at time zone 'America/Tijuana')::date, null, null, gen_random_uuid(), null) is null from e;
select 'E:' || id from e;
SQL
  } | q | sed -n 's/^E://p'
}
pedir() { # estancia clave [versión: la de ahora si no se dice]
  local v="${3:-(app.pedido_material(null, '$1') ->> 'version')::int}"
  echo "select 'P:' || (app.fn_pedir_material(null, '$1', '[{\"renglones\":[{\"tipo\":\"pieza\",\"clave\":\"$2\"}]}]', null, $v) ->> 'estado');"
}
programar() { # estancia minuto
  echo "reset role;
\\i $(dirname "$0")/lib/programar_por_hora.sql
select 'F:' || (pg_temp.programar_por_hora(null, '$1', '$SALA', (((now() at time zone 'America/Mexico_City')::date + 3)::timestamp
    + make_interval(mins => $2)) at time zone 'America/Mexico_City', 30, p_procedimiento_cie9 => '79.36', p_procedimiento_texto => 'RAFI de prueba',
    p_diagnostico_cie10 => 'S82.2', p_diagnostico_texto => 'Fractura de prueba') ->> 'estado');"
}
clave_de() { # estancia → la clave que quedó pedida
  q -c "select string_agg(r.clave, ',') from public.solicitudes_material m
          join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
          join public.solicitud_material_renglones r on r.opcion_id = o.id
         where m.estancia_id = '$1' and m.anulada_en is null"
}
con_fecha() { q -c "select count(*) from public.cirugias where estancia_id = '$1' and estado = 'programada'"; }

{ como "$CUENTA"; echo "select app.fn_estrenar_quirofano() is null;"; } | q >/dev/null
SH="$(q -c "select id from public.servicios_hospital where unidad_id = '$UNIDAD' and servicio_argus_id = '$SERVICIO' and quitado_en is null")"
SALA="$({ como "$CUENTA"; echo "select 'S:' || app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
  'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true, 'fija', '$SH'), null);"; } | q | sed -n 's/^S://p')"
A="060.725.1642"; B="060.899.0305"

echo "a) el jefe está dando fecha; el residente cambia"
E="$(ingresar "$EQUIPO" 9000000011)"
{ como "$EQUIPO"; pedir "$E" "$A"; } | q >/dev/null
{ como "$CUENTA"; echo "begin;"; programar "$E" 480; echo "select pg_sleep(1.5); commit;"; } | q_tolerante > "$TMP/a1.out" &
sleep 0.7
{ como "$EQUIPO"; pedir "$E" "$B"; } | q_tolerante > "$TMP/a2.out"
wait
grep -q '^F:' "$TMP/a1.out" && bien "queda con fecha" || { falla "programar"; cat "$TMP/a1.out"; }
grep -q 'Ya tiene fecha quirúrgica' "$TMP/a2.out" && [[ "$(clave_de "$E")" == "$A" ]] \
  && bien "el residente espera y oye que ya tiene fecha" || { falla "cambió: $(clave_de "$E")"; cat "$TMP/a2.out"; }

echo "b) el residente está cambiando; el jefe da fecha"
E="$(ingresar "$EQUIPO" 9000000029)"
{ como "$EQUIPO"; pedir "$E" "$A"; } | q >/dev/null
{ como "$EQUIPO"; echo "begin;"; pedir "$E" "$B"; echo "select pg_sleep(1.5); commit;"; } | q_tolerante > "$TMP/b1.out" &
sleep 0.7
{ como "$CUENTA"; programar "$E" 540; } | q_tolerante > "$TMP/b2.out"
wait
grep -q '^P:solicitado' "$TMP/b1.out" && grep -q '^F:' "$TMP/b2.out" && [[ "$(clave_de "$E")" == "$B" && "$(con_fecha "$E")" == 1 ]] \
  && bien "se programa con el material nuevo" || { falla "b: $(clave_de "$E")"; cat "$TMP"/b*.out; }

echo "c) a la vez, con la vecina pidiendo lo suyo"
BARRERA=$((RANDOM + 600000))
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}
V="$(ingresar "$EQUIPO_B" 9000000094)"
malas=0
for i in 1 2 3 4; do
  E="$(ingresar "$EQUIPO" "900000010$i")"
  { como "$EQUIPO"; pedir "$E" "$A"; } | q >/dev/null
  v="$(q -c "select version from public.solicitudes_material where estancia_id = '$E' and anulada_en is null")"
  q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep(0.8)" >/dev/null &
  sleep 0.3
  { como "$CUENTA"; esperar_barrera; programar "$E" $((600 + i * 40)); } | q_tolerante > "$TMP/c${i}f.out" &
  { como "$EQUIPO"; esperar_barrera; pedir "$E" "$B" "$v"; } | q_tolerante > "$TMP/c${i}p.out" &
  { como "$EQUIPO_B"; esperar_barrera; pedir "$V" "$([[ $((i % 2)) == 1 ]] && echo "$A" || echo "$B")"; } | q_tolerante > "$TMP/c${i}v.out" &
  wait
  if grep -q '^P:' "$TMP/c${i}p.out"; then debe="$B"; else debe="$A"; fi
  [[ "$(clave_de "$E")" == "$debe" && "$(con_fecha "$E")" == 1 ]] || { malas=1; cat "$TMP/c${i}"*.out; }
  grep -q '^P:solicitado' "$TMP/c${i}v.out" || { malas=1; cat "$TMP/c${i}v.out"; }
  grep -q '^P:\|Ya tiene fecha quirúrgica' "$TMP/c${i}p.out" || { malas=1; cat "$TMP/c${i}p.out"; }
done
[[ "$malas" == 0 ]] && bien "cada ronda, uno después del otro; la vecina, lo suyo" || falla "rondas"
echo "d) uno cierra la nota y otro cambia el pedido"
operar() { # estancia → su cirugía de urgencia, con el pedido que ya tenía
  q <<SQL
with c as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, solicitada_en, diagnostico_texto,
                                        procedimiento_planeado_texto, requiere_material, cirujano_id)
           select unidad_id, servicio_id, paciente_id, id, 'urgencia', 'programada', now() - interval '3 hours', 'Fractura', 'Osteosíntesis', true, '$JEFE'
             from public.estancias where id = '$1' returning id)
select id from c;
SQL
}
cerrar() { # cirugía
  echo "select 'C:' || (app.fn_cerrar_cirugia('$1', jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', now() - interval '2 hours', 'salida', now() - interval '1 hour', 'mayor', true, 'herida', 'limpia', 'sale', 'en_evolucion',
    'razon', 'se_agravo'), 'mano', gen_random_uuid()) ->> 'estado');"
}
cambiar() { # paciente|cirugia estancia cirugía clave versión
  local de="null, '$2'"; [[ "$1" == cirugia ]] && de="'$3', null"
  echo "select 'P:' || (app.fn_pedir_material($de, '[{\"renglones\":[{\"tipo\":\"pieza\",\"clave\":\"$4\"}]}]', null, $5) ->> 'estado');"
}
nss=9000000200
for desde in paciente cirugia; do
  for primero in cierra cambia a_la_vez cruzados; do
    nss=$((nss + 1))
    E="$(ingresar "$EQUIPO" "$nss")"
    { como "$EQUIPO"; pedir "$E" "$A"; } | q >/dev/null
    X="$(operar "$E")"
    q -c "update public.solicitudes_material set cirugia_id = '$X' where estancia_id = '$E'"
    v="$(q -c "select version from public.solicitudes_material where estancia_id = '$E' and anulada_en is null")"
    d="$TMP/d-$desde-$primero"
    case "$primero" in
      cierra)
        { como "$EQUIPO"; echo "begin;"; cerrar "$X"; echo "select pg_sleep(1.2); commit;"; } | q_tolerante > "$d-c.out" &
        sleep 0.5
        { como "$CUENTA"; cambiar "$desde" "$E" "$X" "$B" "$v"; } | q_tolerante > "$d-p.out" ;;
      cambia)
        { como "$CUENTA"; echo "begin;"; cambiar "$desde" "$E" "$X" "$B" "$v"; echo "select pg_sleep(1.2); commit;"; } | q_tolerante > "$d-p.out" &
        sleep 0.5
        { como "$EQUIPO"; cerrar "$X"; } | q_tolerante > "$d-c.out" ;;
      cruzados) # el cambio ya espera al paciente cuando el cierre toma la cirugía: cada uno tendría lo que pide el otro
        q -c "begin" -c "select 1 from public.estancias where id = '$E' for update" -c "select pg_sleep(1.4)" -c "commit" >/dev/null &
        sleep 0.4
        { como "$CUENTA"; cambiar "$desde" "$E" "$X" "$B" "$v"; } | q_tolerante > "$d-p.out" &
        sleep 0.4
        { como "$EQUIPO"; cerrar "$X"; } | q_tolerante > "$d-c.out" ;;
      *)
        q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep(0.6)" >/dev/null &
        sleep 0.2
        { como "$CUENTA"; esperar_barrera; cambiar "$desde" "$E" "$X" "$B" "$v"; } | q_tolerante > "$d-p.out" &
        { como "$EQUIPO"; esperar_barrera; cerrar "$X"; } | q_tolerante > "$d-c.out" & ;;
    esac
    wait
    if grep -q '^P:' "$d-p.out"; then debe="$B"; else debe="$A"; fi
    if grep -q '^C:realizada' "$d-c.out" && [[ "$(clave_de "$E")" == "$debe" ]] \
       && grep -q '^P:\|P0001: Esta cirugía ya no admite cambios de material' "$d-p.out"; then
      bien "desde $desde, $primero: $(grep -o '^P:.*\|Esta cirugía ya no.*' "$d-p.out" | head -1)"
    else
      falla "desde $desde, $primero"; cat "$d"-*.out
    fi
  done
done

cat "$TMP"/*.out | grep -qi 'deadlock' && falla "interbloqueo" || bien "sin interbloqueo"

exit "$fallas"
