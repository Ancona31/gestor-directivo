#!/usr/bin/env bash
# Egresar y deshacer con cirugía programada (1464) a la vez que otra persona toca ese lugar: dos conexiones psql de verdad y las
# funciones que llama la pantalla de Piso. Quien llega segundo espera a que el primero termine de guardar.
# Uso: BD_LOCAL=<base> supabase/tests/1464_egresar_con_cirugia.sh   (la base ya con migraciones)
# Crea una unidad con ids al azar y la borra al terminar (lib/barrer_unidades.sql). Todo inventado.
#
#   a) otra persona programa en ese lugar y, mientras, se deshace el egreso: la otra se queda y la del paciente espera fecha.
#   b) se deshace y, mientras, otra persona programa ahí: la del paciente regresa y a la otra persona se le dice que no.
#   c) otra persona mueve la cirugía y, mientras, se egresa con lo que se veía antes: no se guarda nada y se dice.
#   d) se egresa y, mientras, otra persona mueve la cirugía: se queda el egreso.
#   e) el mismo egreso llega dos veces a la vez: se guarda una.
#   f) otra persona la quita y, mientras, se egresa: no se guarda nada y se dice.
#   g) otra persona programa una nueva y, mientras, se egresa a quien no tenía: tampoco se guarda.
#   h) sin ambulancia: otra persona mueve la cirugía mientras se guarda el motivo: no se guarda y se dice.
#   i) otra persona corrige el motivo guardado y, mientras, el paciente se va con el de antes: no se guarda y se dice.
#   j) el paciente se va con el motivo guardado y, mientras, otra persona lo corrige: se queda el egreso.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
uuid() { q -c "select gen_random_uuid()"; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }
U="$(uuid)"; S="$(uuid)"; CA="$(uuid)"; CB="$(uuid)"; ANA="$(uuid)"; BETO="$(uuid)"
CORRIDA="ecp-${S:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id = '$S';
delete from auditoria.cadenas where cadena_id = '$S';
SQL
  if ! q -v unidades="$U" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    rm -rf "$TMP"
    exit 1
  fi
  q -c "delete from auth.users where id in ('$CA', '$CB')" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpiar EXIT

soy() { echo "select set_config('request.jwt.claim.sub', '$1', false) || set_config('request.jwt.claims', '{\"session_id\":\"$(cat /proc/sys/kernel/random/uuid)\"}', false) is null;"; }
# Lo que contestó: la última línea, o «RECHAZO <código> …».
lee() { local r; r="$(psql -X -q -At -v VERBOSITY=verbose 2>&1 || true)"; if [[ "$r" == *"ERROR:  "* ]]; then r="${r#*ERROR:  }"; echo "RECHAZO ${r%%$'\n'*}"; else echo "${r##*$'\n'}"; fi; }
como() { { soy "$1"; echo "set role authenticated; select $2;"; } | lee; }

q >/dev/null <<SQL
begin;
insert into public.unidades (id, nombre) values ('$U', 'Hospital egresar con cirugía');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$S', '$U', 'Ortopedia', '$CORRIDA');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$S', '$U');
insert into auth.users (id, is_anonymous) values ('$CA', false), ('$CB', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$ANA', '$U', '$S', 'jefe', 'Ana Ficticia', '$CA'), ('$BETO', '$U', '$S', 'medico_base', 'Beto Ficticio', '$CB');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values ('$BETO', '$U', '$S', '8' || lpad(floor(random() * 1e8)::bigint::text, 8, '0'));
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values ('$U', '$S', '$BETO', current_date - 2, current_date + 30);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$U', '$S');
commit;
SQL
como "$CA" "app.fn_estrenar_quirofano()" >/dev/null
como "$CA" "app.fn_nombrar_moderador('$BETO', '$S')" >/dev/null
TYO="$(q -c "select id from public.servicios_hospital where unidad_id = '$U' and servicio_argus_id = '$S'")"
PROPIA="$(como "$CA" "app.fn_guardar_sala(null, '{\"nombre\":\"Propia\"}', null)")"
como "$CA" "app.fn_mesa_guardar_permitidos('$PROPIA', false, '[\"$TYO\"]')" >/dev/null
HOY="$(q -c "select app.hoy_de_la_unidad('$U')")"
# El martes de la prueba n, sin festivo ese día ni los dos siguientes.
martes() { q -c "with h as (select app.lunes_de('$HOY') + 15 + 7 * g as d from generate_series(0, 20) g)
  select d from h where not exists (select from app.festivos_de_unidad('$U', d, d + 2)) order by d offset $1 - 1 limit 1"; }

N=0
# programado: deja E (internamiento), C (cirugía) y P (programación) en el primer lugar de la mañana de D.
programado() {
  N=$((N + 1))
  D="$(martes $N)"
  read -r E C P <<<"$({ soy "$CA"; cat <<SQL
do \$x\$
declare e public.estancias; v_e uuid; c uuid; p uuid; v timestamptz := app.instante_en_unidad('$U', '$D', 480);
begin
  v_e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Egreso Ficticio $N', p_via_ingreso => 'urgencias', p_nss => (9801446500 + $N)::text, p_agregado => '1M1990OR',
    p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '2 days',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => ${PROTOCOLO:-false}) ->> 'estancia_id')::uuid;
  select * into e from public.estancias where id = v_e;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                               diagnostico_cie10, diagnostico_texto)
    values ('$U', '$S', e.paciente_id, e.id, 'piso', '79.35', 'Clavo ficticio', 'S72.0', 'Fractura ficticia') returning id into c;
  perform set_config('app.mesa_escribe', '1', true);
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, inicio, fin, cirugia_id,
                                               estado, programada_por)
    values ('$U', '$S', '$TYO', '$PROPIA', '$D', 'matutino', 1, v, v + interval '90 minutes', c, 'programada', '$ANA') returning id into p;
  update public.cirugias set estado = 'programada', programacion_actual_id = p where id = c;
  perform app.preparar_cirugia_interna(c, '$D');
  perform set_config('mi.fila', concat_ws(' ', e.id, c, p), false);
end \$x\$;
select current_setting('mi.fila');
SQL
  } | q | tail -1)"
  EXT="$(q -c "with p as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
      values ('$U', '$S', '$((9801446700 + N))', '1M1990OR', 'Externa Ficticia $N') returning id)
    insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
    select '$U', '$S', id, 'externa', '47.09', 'De prueba', 'S72.0', 'Fractura ficticia' from p returning id")"
  # Lo que se veía al abrir la alerta.
  VISTAS="$(como "$CA" "jsonb_build_object('motivo', 'no_quiere', 'vistas', app.cirugias_para_egreso('$E') -> 'cirugias')")"
  EGRESA="app.fn_egresar_censo('$E', 'alta', 'propios_medios', p_pendientes => 'no_aplican', p_clave => '$(uuid)', p_cirugia => '$VISTAS')"
  DESHACE="app.fn_regresar_al_censo('$E', 'Prueba', (select egreso_capturado_en from public.estancias where id = '$E'), true)"
  PROGRAMA="app.fn_ms_programar('cirugia', '$EXT', '$PROPIA', '$D', 'matutino', 1::smallint, false, 90, null, null, null, true, true)"
  MUEVE="app.fn_ms_mover('$P', null, '$PROPIA', '$D'::date + 1, 'matutino', 1::smallint)"
}
# a_la_vez <cuenta 1> <lo primero> <cuenta 2> <lo segundo>: el primero ya hizo lo suyo y tarda en terminar; el segundo llega ahí.
a_la_vez() {
  { soy "$1"; echo "set role authenticated; begin; create temp table r on commit drop as select $2 as r; select pg_sleep(1.2); select r::text from r;"; echo "commit;"; } \
    | PGAPPNAME="$CORRIDA" lee >"$TMP/uno" &
  for _ in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = '$CORRIDA' and query ~ 'pg_sleep' and wait_event = 'PgSleep'")" == 1 ]] && break
    sleep 0.05
  done
  local t0; t0="$(date +%s%N)"
  como "$3" "$4" >"$TMP/dos"
  ESPERA=$((($(date +%s%N) - t0) / 1000000))
  wait
}
# Cómo quedó: estado de la cirugía | lugares vivos | si sigue en el censo | cuántas hay en ese lugar | cuántas suspensiones vivas.
estado() {
  q -c "select c.estado || '|' || (select count(*) from public.programaciones_quirofano p where p.cirugia_id = c.id and p.liberada_en is null)
      || '|' || case when e.egreso_en is null then 'en el censo' else 'egresado' end
      || '|' || (select count(*) from public.programaciones_quirofano p where p.sala_id = '$PROPIA' and p.fecha = '$D' and p.turno = 'matutino' and p.espacio = 1 and p.liberada_en is null)
      || '|' || (select count(*) from public.cirugia_suspensiones s where s.cirugia_id = c.id and s.anulada_en is null and s.resuelta_en is null)
    from public.cirugias c join public.estancias e on e.id = c.estancia_id where c.id = '$C'"
}
revisa() { # <nombre> <cómo debe quedar> <lo que se contesta al primero> <al segundo>
  if grep -q 40P01 "$TMP/uno" "$TMP/dos"; then falla "$1: se trabaron (40P01)"
  elif ((ESPERA < 500)); then falla "$1: el segundo no esperó ($ESPERA ms), no fue a la vez; primero «$(cut -c1-300 "$TMP/uno")», segundo «$(cut -c1-300 "$TMP/dos")»"
  elif [[ "$(estado)" != "$2" ]] || ! grep -qE "$3" "$TMP/uno" || ! grep -qE "$4" "$TMP/dos"; then
    falla "$1: primero «$(cut -c1-300 "$TMP/uno")», segundo «$(cut -c1-300 "$TMP/dos")», quedó $(estado)"
  else bien "$1"; fi
}

programado
como "$CA" "$EGRESA" >/dev/null
a_la_vez "$CB" "$PROGRAMA" "$CA" "$DESHACE"
revisa "a) otra persona programa ahí y se deshace" "en_cola|0|en el censo|1|0" "." '"resultado": "por_programar"'
[[ "$(q -c "select cirugia_id = '$EXT' from public.programaciones_quirofano where sala_id = '$PROPIA' and fecha = '$D' and espacio = 1 and liberada_en is null")" == t ]] \
  && bien "   el lugar es de la otra" || falla "se quitó a la otra"

programado
como "$CA" "$EGRESA" >/dev/null
a_la_vez "$CA" "$DESHACE" "$CB" "$PROGRAMA"
revisa "b) se deshace y otra persona programa ahí" "programada|1|en el censo|1|0" "." "^RECHAZO P[0-9T]+:"

programado
a_la_vez "$CB" "$MUEVE" "$CA" "$EGRESA"
revisa "c) otra persona la mueve y se egresa" "programada|1|en el censo|0|0" "." "^RECHAZO P0001: Su cirugía programada cambió"

programado
a_la_vez "$CA" "$EGRESA" "$CB" "$MUEVE"
revisa "d) se egresa y otra persona la mueve" "suspendida|0|egresado|0|1" "." "^RECHAZO P[0-9T]+:"

programado
a_la_vez "$CA" "$EGRESA" "$CA" "$EGRESA"
revisa "e) el mismo egreso dos veces" "suspendida|0|egresado|0|1" "." '"repetido": true'

programado
a_la_vez "$CB" "app.fn_suspender('$C', 'suspendida', 'falta_insumos')" "$CA" "$EGRESA"
revisa "f) otra persona la quita y se egresa" "suspendida|0|en el censo|0|1" "." "^RECHAZO P0001: Su cirugía programada cambió"

PROTOCOLO=true programado  # con su protocolo completo, para poder programarle otra
como "$CA" "app.fn_capturar_laboratorios(p_estancia => '$E', p_hb => 13.1, p_tp_seg => 12, p_plaquetas => 240000, p_tomado_en => now()) is null" >/dev/null
como "$CA" "app.fn_capturar_valoracion(p_estancia => '$E', p_tipo => 'vpa', p_resultado => 'apto') is null" >/dev/null
como "$CB" "app.fn_ms_desprogramar('$P')" >/dev/null
q -c "update public.pendientes set estado = 'cancelado', cierre_decision = 'no_aplica', cerrado_en = now() where estancia_id = '$E' and estado = 'abierto';
  update public.cirugias set estado = 'cancelada' where id = '$C';
  update public.estancias set estado = 'listo_para_programar' where id = '$E'" >/dev/null
a_la_vez "$CB" "app.fn_ms_programar('estancia', '$E', '$PROPIA', '$D', 'matutino', 1::smallint, false, 90, p_sin_protocolo => true, p_festivo_ok => true,
  p_codigos => '{\"procedimiento_cie9\": \"79.35\", \"procedimiento_texto\": \"Clavo nuevo\", \"diagnostico_cie10\": \"S72.0\", \"diagnostico_texto\": \"Fractura ficticia\"}')" \
  "$CA" "${EGRESA%, p_cirugia*}, p_cirugia => '{\"motivo\": \"no_quiere\", \"vistas\": []}')"
revisa "g) otra persona programa una nueva y se egresa" "cancelada|0|en el censo|1|0" '"estado"' "^RECHAZO P0001: Su cirugía programada cambió"

# Todavía sin ambulancia: el motivo se guarda, y al irse se manda con lo que se veía.
en_ambulancia() { # <disponible o solicitada> <motivo> <motivo guardado que se veía, o vacío>
  echo "app.fn_egresar_censo('$E', 'alta', 'ambulancia', '$1', 'no_aplican', p_clave => '$(uuid)',
    p_cirugia => '$VISTAS'::jsonb || jsonb_build_object('motivo', '$2', 'previsto', nullif('$3', '')))"
}
guardado() { q -c "select coalesce(h.egreso_previsto ->> '$1', '') from public.estancia_estados h where h.estancia_id = '$E' and h.hasta is null"; }

programado
a_la_vez "$CB" "$MUEVE" "$CA" "$(en_ambulancia solicitada no_quiere '')"
revisa "h) otra persona la mueve y se guarda el motivo sin ambulancia" "programada|1|en el censo|0|0" "." "^RECHAZO P0001: Su cirugía programada cambió"
[[ -z "$(guardado motivo)" ]] && bien "   no quedó motivo" || falla "h) quedó un motivo"

programado
como "$CA" "$(en_ambulancia solicitada no_quiere '')" >/dev/null
EN="$(guardado en)"
a_la_vez "$CB" "$(en_ambulancia solicitada no_necesita "$EN")" "$CA" "$(en_ambulancia disponible no_quiere "$EN")"
revisa "i) otra persona corrige el motivo y el paciente se va con el de antes" "programada|1|en el censo|1|0" "." "^RECHAZO P0001: Otra persona cambió el motivo"
[[ "$(guardado motivo)" == no_necesita ]] && bien "   quedó el corregido" || falla "i) quedó «$(guardado motivo)»"

programado
como "$CA" "$(en_ambulancia solicitada no_quiere '')" >/dev/null
EN="$(guardado en)"
a_la_vez "$CA" "$(en_ambulancia disponible no_quiere "$EN")" "$CB" "$(en_ambulancia solicitada no_necesita "$EN")"
revisa "j) se va con el motivo guardado y otra persona lo corrige" "suspendida|0|egresado|0|1" "." "^RECHAZO P0001:"

exit $fallas
