#!/usr/bin/env bash
# Completar, deshacer y asignar el mismo pendiente dos personas A LA VEZ: dos conexiones de verdad, como `authenticated`;
# la primera tarda en confirmar y la segunda espera el renglón. Todo dos veces: con el interruptor «piso» encendido y
# apagado, porque aquí no debe cambiar nada. También el reintento, los dos equipos de una misma persona y dos hospitales.
# Uso: BD_LOCAL=<base> supabase/tests/1411_completar_a_la_vez.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA P_ANA P_BETO P_CARLA BASE P_BASE ANA2 BASE2 P_BASE2 <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 15)")"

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
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$CARLA', '$BASE', '$ANA2', '$BASE2')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital completar A'), ('$UB', 'Hospital completar B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true), ('$BASE', true),
  ('$ANA2', true), ('$BASE2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio'),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina'),
  ('$P_BASE', '$UA', '$SA', 'medico_base', 'Berta Ficticia'),
  ('$P_BASE2', '$UA', '$SA', 'medico_base', 'Bruno Ficticio');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$P_ANA', '$UA', '$SA', 'R2'), ('$P_BETO', '$UA', '$SA', 'R3'), ('$P_CARLA', '$UB', '$SB', 'R1');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  values ('$P_BASE', '$UA', '$SA', '99141101', 'matutino', 1), ('$P_BASE2', '$UA', '$SA', '99141102', 'vespertino', 2);
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BETO', '$SA', '$UA', 'personal', '$P_BETO', true, false, 'pin', true),
  ('$CARLA', '$SB', '$UB', 'personal', '$P_CARLA', true, false, 'pin', true),
  ('$BASE', '$SA', '$UA', 'personal', '$P_BASE', true, false, 'pin', true),
  ('$ANA2', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BASE2', '$SA', '$UA', 'personal', '$P_BASE2', true, false, 'pin', true);
commit;
SQL

como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
guarda() { { como "$1"; echo "select $2;"; } | q; }
pide() { { como "$1"; echo "select $2;"; } | q 2>&1 || true; } # contesta la respuesta o el rechazo
a_la_vez() { # persona guardado persona guardado → SEGUNDA: lo que se le contestó a la segunda
  { como "$1"; echo "begin; select $2; select pg_sleep(0.8); commit;"; } | PGAPPNAME="com-$SA" q >"$TMP/primera" &
  local primero=$! i
  for i in $(seq 60); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'com-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  SEGUNDA="$(pide "$3" "$4")"
  wait "$primero"
}
N=0
clave() { q -c "select gen_random_uuid()"; }
es() { # qué, lo que hay, lo esperado
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: «$2», no «$3»"; fallas=1; fi
}
dice() { # qué, texto, patrón
  if grep -qE "$3" <<<"$2"; then echo "  ✓ $1"; else echo "  ✗ $1: $2"; fallas=1; fi
}

ingresa() { # persona nss → E
  E="$(guarda "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $2', 'urgencias',
    p_nss => '94111000$2', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id'")"
}
N=0
nuevo() { # [persona] [tipo] → P: un pendiente
  N=$((N + 1))
  P="$(guarda "${1:-$ANA}" "(app.fn_crear_pendiente('$E', '${2:-otro}', 'Avisar al familiar $N')).id")"
}
hecho() { echo "app.fn_resolver_pendiente('${1:-$P}')"; }
deshaz() { echo "app.fn_deshacer_pendiente('${1:-$P}', '${2:-$(clave)}')"; }
asigna() { echo "app.fn_asignar_pendiente('$P', '$1', gen_random_uuid())"; }
nota() { echo "app.fn_agregar_resultado_pendiente('$P', 'Se habló con la hija', gen_random_uuid())"; }
# La cadena del pendiente, de la primera fila a la última: «resuelto Ana, abierto».
cadena() {
  q -c "with recursive c as (select x.*, 1 as n from public.pendientes x where x.id = '$P'
          union all select x.*, c.n + 1 from public.pendientes x join c on x.anterior_id = c.id)
        select string_agg(concat_ws(' ', c.estado, split_part(m.nombre_completo, ' ', 1)), ', ' order by c.n)
          from c left join public.personal m on m.id = c.cerrado_por"
}
vigente() { q -c "select x.id from public.pendientes x where x.anterior_id = '$P'"; }
lo_tiene() {
  q -c "select coalesce(string_agg(split_part(m.nombre_completo, ' ', 1), ','), 'nadie') from public.pendiente_asignaciones a
          join public.personal m on m.id = a.asignada_a where a.pendiente_id = '$1' and a.retirada_en is null"
}

ingresa "$ANA" 01
DE_ANA="$E"
ingresa "$CARLA" 02
DE_CARLA="$E"
E="$DE_ANA"
for PROTEGE in true false; do
  echo "Interruptor «piso»: $PROTEGE"
  q -c "select app.proteger_guardados('$SA', 'piso', $PROTEGE)" >/dev/null

  nuevo
  a_la_vez "$ANA" "$(hecho)" "$BETO" "$(hecho)"
  es "los dos completan a la vez: queda una vez, de Ana" "$(cadena)" "resuelto Ana"
  dice "y a Beto se le dice quién" "$SEGUNDA" 'Ya lo cerró R2 Ana Ficticia'

  nuevo
  a_la_vez "$ANA" "$(hecho)" "$ANA2" "$(hecho)"
  dice "los dos equipos de Ana: contesta lo mismo" "$SEGUNDA" '"repetido": true'
  a_la_vez "$ANA" "$(deshaz)" "$ANA2" "$(deshaz)"
  es "y los dos deshacen a la vez: se abre una sola vez" "$(cadena)" "resuelto Ana, abierto"

  nuevo
  guarda "$ANA" "$(hecho)" >/dev/null
  dice "Beto no deshace lo de Ana" "$(pide "$BETO" "$(deshaz)")" 'Solo quien lo marcó'
  es "y sigue hecho" "$(cadena)" "resuelto Ana"
  K="$(clave)"
  guarda "$ANA" "$(deshaz "$P" "$K")" >/dev/null
  V="$(vigente)"
  a_la_vez "$BETO" "$(hecho "$V")" "$ANA2" "$(deshaz)"
  dice "Beto lo completa mientras Ana vuelve a deshacer: se le dice quién" "$SEGUNDA" 'Ya lo cerró R3 Beto Ficticio'
  es "y lo de Beto se queda" "$(cadena)" "resuelto Ana, resuelto Beto"
  dice "el reintento del «Deshacer» de Ana contesta lo de antes" "$(pide "$ANA" "$(deshaz "$P" "$K")")" '"repetido": true'
  es "y no lo reabre" "$(cadena)" "resuelto Ana, resuelto Beto"

  nuevo
  guarda "$ANA" "$(hecho)" >/dev/null
  a_la_vez "$BETO" "$(nota)" "$ANA" "$(deshaz)"
  dice "Beto anota algo mientras Ana deshace: se queda con su nota" "$SEGUNDA" 'Beto Ficticio ya le agregó una nota'
  es "y sigue hecho" "$(cadena)" "resuelto Ana"
  nuevo
  guarda "$ANA" "$(hecho)" >/dev/null
  a_la_vez "$ANA" "$(deshaz)" "$BETO" "$(nota)"
  dice "Ana deshace primero: a Beto se le dice que sigue abierto" "$SEGUNDA" 'se deshizo y sigue abierto'

  nuevo
  a_la_vez "$BASE" "$(asigna "$P_BETO")" "$ANA" "$(hecho)"
  guarda "$ANA" "$(deshaz)" >/dev/null
  es "Berta lo asigna mientras Ana lo completa, y Ana deshace: sigue siendo de Beto" "$(lo_tiene "$(vigente)")" "Beto"

  nuevo
  a_la_vez "$ANA" "$(hecho)" "$BASE" "$(asigna "$P_BETO")"
  dice "Ana lo completa mientras Berta lo asigna: se le dice quién" "$SEGUNDA" 'Ya lo cerró R2 Ana Ficticia'

  nuevo
  guarda "$BASE" "$(asigna "$P_ANA")" >/dev/null
  guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null
  K="$(clave)"
  guarda "$BASE" "app.fn_deshacer_asignacion('$P', '$P_BETO', '$K')" >/dev/null
  es "deshacer la asignación regresa a quien lo tenía" "$(lo_tiene "$P")" "Ana"
  dice "y su reintento no quita nada más" "$(pide "$BASE" "app.fn_deshacer_asignacion('$P', '$P_BETO', '$K')")" '"repetido": true'
  es "sigue con quien lo tenía" "$(lo_tiene "$P")" "Ana"

  nuevo
  a_la_vez "$BASE2" "$(asigna "$P_ANA")" "$BASE" "$(asigna "$P_BETO")"
  dice "Bruno lo asigna a Ana y Berta, que lo veía sin asignar, a Beto: sí cambió" "$SEGUNDA" '"cambio": true'
  guarda "$BASE" "app.fn_deshacer_asignacion('$P', '$P_BETO', '$(clave)')" >/dev/null
  es "Berta deshace: queda como lo dejó Bruno, no sin asignar" "$(lo_tiene "$P")" "Ana"
  a_la_vez "$BASE2" "$(asigna "$P_BETO")" "$BASE" "$(asigna "$P_BETO")"
  dice "los dos lo asignan a Beto: a Berta se le dice que no cambió nada" "$SEGUNDA" '"cambio": false'
  dice "y su «Deshacer» no quita lo de Bruno" "$(pide "$BASE" "app.fn_deshacer_asignacion('$P', '$P_BETO', '$(clave)')")" 'Otra persona ya cambió'
  es "sigue con Beto" "$(lo_tiene "$P")" "Beto"

  nuevo "$ANA" ecg
  a_la_vez "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" "$BETO" "app.fn_pendiente_solicitar('$P', gen_random_uuid())"
  dice "los dos entregan la misma solicitud: a Beto se le dice quién" "$SEGUNDA" 'Ya la entregó R2 Ana Ficticia'
  es "y queda una" "$(q -c "select count(*) from public.pendiente_solicitudes where pendiente_id = '$P' and deshecha_en is null")" 1
  guarda "$ANA" "$(deshaz)" >/dev/null
  a_la_vez "$BETO" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" "$ANA2" "$(deshaz)"
  es "Ana deshizo la suya; Beto la entrega mientras ella vuelve a deshacer: la de Beto se queda" \
    "$(q -c "select registrada_por from public.pendiente_solicitudes where pendiente_id = '$P' and deshecha_en is null")" "$P_BETO"
  guarda "$ANA" "app.fn_decidir_pendiente('$P', 'no_aplica', 'De prueba')" >/dev/null

  nuevo "$ANA" actualizar_labs
  CAP="app.fn_capturar_bateria('$E', now(), gen_random_uuid(), '{\"hb\": 12}', p_pendiente => '$P')"
  a_la_vez "$ANA" "$CAP" "$BETO" "$CAP"
  dice "los dos capturan el mismo resultado: a Beto se le dice que ya lo cerró Ana" "$SEGUNDA" '"ya": \{.*Ana Ficticia'
  B="$(q -c "select id from public.baterias_laboratorio where estancia_id = '$E' and capturado_por = '$P_ANA' order by secuencia desc limit 1")"
  a_la_vez "$ANA" "app.fn_deshacer_bateria('$B')" "$ANA2" "app.fn_deshacer_bateria('$B')"
  dice "Ana deshace su captura desde sus dos equipos: una sola vez" "$SEGUNDA" '"repetido": true'
  es "el pendiente se abre una vez" "$(cadena)" "resuelto Ana, abierto"
  es "y lo que capturó Beto se queda" "$(q -c "select anulado_en is null from public.laboratorios
    where estancia_id = '$E' and capturado_por = '$P_BETO' order by secuencia desc limit 1")" t
  guarda "$ANA" "app.fn_decidir_pendiente('$(vigente)', 'no_aplica', 'De prueba')" >/dev/null
done

nuevo
E="$DE_CARLA"
DE_P="$P"
nuevo "$CARLA"
a_la_vez "$ANA" "$(hecho "$DE_P")" "$CARLA" "$(hecho)"
es "dos hospitales a la vez: el de Carla" "$(cadena)" "resuelto Carla"
P="$DE_P"
es "y el de Ana" "$(cadena)" "resuelto Ana"
dice "Carla no deshace lo de Ana" "$(pide "$CARLA" "$(deshaz)")" 'P0002'
dice "ni lo completa" "$(pide "$CARLA" "$(hecho)")" 'P0002'

exit $fallas
