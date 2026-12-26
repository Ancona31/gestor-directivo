#!/usr/bin/env bash
# Completar, deshacer y asignar el mismo pendiente dos personas A LA VEZ: dos conexiones de verdad, como `authenticated`;
# la primera tarda en confirmar y la segunda espera el renglón. Todo dos veces: con el interruptor «piso» encendido y
# apagado, porque aquí no debe cambiar nada. También el reintento, los dos equipos de una misma persona y dos hospitales.
# Uso: BD_LOCAL=<base> supabase/tests/1344_completar_a_la_vez.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA P_ANA P_BETO P_CARLA BASE P_BASE ANA2 BASE2 P_BASE2 JEFE P_JEFE <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 17)")"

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
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$CARLA', '$BASE', '$ANA2', '$BASE2', '$JEFE')" >/dev/null || salida=1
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
  ('$ANA2', true), ('$BASE2', true), ('$JEFE', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio'),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina'),
  ('$P_BASE', '$UA', '$SA', 'medico_base', 'Berta Ficticia'),
  ('$P_BASE2', '$UA', '$SA', 'medico_base', 'Bruno Ficticio');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$P_JEFE', '$UA', '$SA', 'jefe', 'Julia Ficticia', '$JEFE');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$P_ANA', '$UA', '$SA', 'R2'), ('$P_BETO', '$UA', '$SA', 'R3'), ('$P_CARLA', '$UB', '$SB', 'R1');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  values ('$P_BASE', '$UA', '$SA', '99134401', 'matutino', 1), ('$P_BASE2', '$UA', '$SA', '99134402', 'vespertino', 2);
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

# ── Deshacer no deja ni borra lo de otra persona, y regresa el mismo pendiente (26-dic, revisión) ──────────────
PACIENTE=10
otro_paciente() { PACIENTE=$((PACIENTE + 1)); ingresa "$ANA" "$PACIENTE"; }
labs() { # estudios(json) [más datos] → P: «Laboratorio» escrito, ya pedido
  N=$((N + 1))
  P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'lab_especial', 'Laboratorio $N',
    '{\"escrito\": true, \"estudios\": $1}'::jsonb || '${2:-{\}}'::jsonb)).id")"
  guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
}
captura() { # persona valores(json) [pendiente] → B: su captura
  B="$(guarda "$1" "app.fn_capturar_bateria('$E', now(), gen_random_uuid(), '$2'${3:+, p_pendiente => '$3'}) ->> 'bateria_id'")"
}
sin_captura() { echo "app.fn_deshacer_bateria('$1')"; }
subida() { # persona reserva → A: el archivo, ya subido
  A="$(guarda "$1" "$2 ->> 'archivo_id'")"
  q -c "insert into storage.objects (bucket_id, name, metadata)
    select a.bucket, a.ruta, jsonb_build_object('size', a.bytes, 'mimetype', a.mime) from public.archivos a where a.id = '$A'" >/dev/null
  { como "$1" | sed 's/^set role authenticated;//'; echo "select app.fn_confirmar_archivo('$A', sha256('$A'));"; } | q >/dev/null
}
foto() { # persona pendiente
  subida "$1" "app.fn_reservar_adjunto('$E', 'documento', 'application/pdf', 50000, p_titulo => 'Evidencia', p_paginas => 1, p_pendiente => '$2')"
}
hoja() { subida "$1" "app.fn_reservar_hoja_laboratorio('$2', 50000, 1)"; }
vivos() { # captura → cuántos de sus números siguen valiendo
  q -c "select count(*) from public.laboratorios where bateria_id = '$1' and anulado_en is null"
}
viva() { q -c "select anulado_en is null from public.archivos where id = '$1'"; }
capturados() { q -c "select coalesce((select string_agg(k, ',' order by k) from jsonb_object_keys(coalesce(datos -> 'capturados', '{}')) k), 'nada')
  from public.pendientes where id = '$1'"; }
corregir() { # el «Corregir Hb» abierto: su id
  q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and datos ? 'lab_grave'"
}
# Lo que «Deshacer» conserva: quién lo pidió, cuándo, si es del jefe, la guardia, la foto exigida, a quién y si es prioritario.
lo_mismo() {
  q -c "select concat_ws(' | ', x.creado_por, x.creado_en, x.nacio_en, x.del_jefe, x.guardia_dia, x.guardia_id,
      x.datos -> 'exige_foto',
      (select string_agg(a.asignada_a || ' ' || a.asignada_por || ' ' || a.origen || ' ' || a.asignada_en, ',') from public.pendiente_asignaciones a
        where a.pendiente_id = x.id and a.retirada_en is null),
      (select string_agg(r.marcada_por || ' ' || r.marcada_en, ',') from public.pendiente_prioridades r
        where r.pendiente_id = x.id and r.retirada_en is null)) from public.pendientes x where x.id = '$1'"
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

  otro_paciente
  labs '["hb", "tsh"]'
  captura "$ANA" '{"hb": 12}' "$P"; DE_HB="$B"
  captura "$BETO" '{"tsh": 2}' "$P"
  es "Ana captura la Hb y Beto la TSH: queda hecho por Beto" "$(cadena)" "resuelto Beto"
  dice "Ana ya no deshace su Hb: se le dice que lo terminó Beto" "$(pide "$ANA" "$(sin_captura "$DE_HB")")" 'Beto Ficticio ya terminó .*Laboratorio'
  es "su Hb se queda" "$(vivos "$DE_HB")" 1
  es "y el pendiente, también" "$(cadena)" "resuelto Beto"

  labs '["hb", "tsh"]'
  captura "$ANA" '{"hb": 11.8}' "$P"; DE_HB="$B"
  a_la_vez "$BETO" "app.fn_capturar_bateria('$E', now(), gen_random_uuid(), '{\"tsh\": 2.1}', p_pendiente => '$P')" "$ANA" "$(sin_captura "$DE_HB")"
  dice "Beto lo termina mientras Ana deshace: también" "$SEGUNDA" 'Beto Ficticio ya terminó'
  es "la Hb se queda" "$(vivos "$DE_HB")" 1
  labs '["hb", "tsh"]'
  captura "$ANA" '{"hb": 11.7}' "$P"; DE_HB="$B"
  a_la_vez "$ANA" "$(sin_captura "$DE_HB")" "$BETO" "app.fn_capturar_bateria('$E', now(), gen_random_uuid(), '{\"tsh\": 2.2}', p_pendiente => '$P')"
  es "Ana deshace primero: sigue abierto y espera la Hb" "$(cadena) $(capturados "$P")" "abierto tsh"

  labs '["hb"]' '{"exige_foto": true}'
  captura "$ANA" '{"hb": 12.1}' "$P"; DE_HB="$B"
  foto "$BETO" "$P"
  guarda "$BETO" "$(hecho)" >/dev/null
  es "Ana captura y Beto lo cierra con su foto" "$(cadena)" "resuelto Beto"
  dice "Ana ya no deshace su captura" "$(pide "$ANA" "$(sin_captura "$DE_HB")")" 'Beto Ficticio ya terminó'
  es "ni se va su Hb" "$(vivos "$DE_HB")" 1
  nuevo "$ANA" actualizar_labs
  guarda "$ANA" "$(deshaz)" >/dev/null 2>&1 || true
  q -c "update public.pendientes set datos = datos || '{\"escrito\": true, \"exige_foto\": true}' where id = '$P'" >/dev/null
  captura "$ANA" '{"hb": 12.2}' "$P"; DE_HB="$B"
  foto "$BETO" "$P"
  guarda "$BETO" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null 2>&1 || true
  guarda "$BETO" "$(hecho)" >/dev/null
  dice "igual en «Actualizar laboratorios» con foto" "$(pide "$ANA" "$(sin_captura "$DE_HB")")" 'Beto Ficticio ya terminó'

  otro_paciente
  labs '["hb", "tsh"]'
  captura "$ANA" '{"hb": 12, "tsh": 2}' "$P"
  es "Ana captura los dos: hecho" "$(cadena)" "resuelto Ana"
  guarda "$ANA" "$(sin_captura "$B")" >/dev/null || true
  es "y al deshacer vuelve abierto, sin sus números" "$(cadena) $(capturados "$(vigente)")" "resuelto Ana, abierto nada"
  labs '["hb", "tsh"]'
  captura "$ANA" '{"hb": 12}' "$P"; DE_HB="$B"
  captura "$ANA" '{"tsh": 2}' "$P"
  guarda "$ANA" "$(sin_captura "$DE_HB")" >/dev/null || true
  es "lo terminó ella misma en otra captura: vuelve abierto con la TSH" "$(cadena) $(capturados "$(vigente)")" "resuelto Ana, abierto tsh"

  otro_paciente
  nuevo "$ANA" labs_prequirurgicos
  captura "$ANA" '{"hb": 12}'; DE_HB="$B"
  captura "$BETO" '{"tp_seg": 12, "plaquetas": 200000}'
  es "Beto completa los prequirúrgicos con la Hb de Ana" "$(cadena)" "resuelto Beto"
  dice "Ana ya no la deshace" "$(pide "$ANA" "$(sin_captura "$DE_HB")")" 'Beto Ficticio ya terminó'

  otro_paciente
  nuevo "$ANA" actualizar_labs
  captura "$ANA" '{"hb": 12}' "$P"
  hoja "$ANA" "$B"; DE_ANA_HOJA="$A"
  hoja "$BETO" "$B"
  guarda "$ANA" "$(sin_captura "$B")" >/dev/null
  es "Ana deshace su captura: se va su hoja" "$(viva "$DE_ANA_HOJA")" f
  es "y la que subió Beto se queda" "$(viva "$A")" t

  otro_paciente
  nuevo
  guarda "$BASE" "$(asigna "$P_ANA")" >/dev/null
  guarda "$JEFE" "app.fn_prioridad_marcar('$P', null, null, gen_random_uuid())" >/dev/null
  dice "Berta no asigna un prioritario del jefe" "$(pide "$BASE" "$(asigna "$P_BETO")")" 'Es prioritario del jefe'
  dice "ni lo mueve deshaciendo" "$(pide "$BASE" "app.fn_deshacer_asignacion('$P', '$P_ANA', '$(clave)')")" 'Es prioritario del jefe'
  es "sigue con Ana" "$(lo_tiene "$P")" "Ana"
  guarda "$JEFE" "$(asigna "$P_BETO")" >/dev/null
  guarda "$JEFE" "app.fn_deshacer_asignacion('$P', '$P_BETO', '$(clave)')" >/dev/null
  es "el jefe sí deshace lo suyo" "$(lo_tiene "$P")" "Ana"
  dice "un residente no deshace asignaciones" "$(pide "$ANA" "app.fn_deshacer_asignacion('$P', '$P_ANA', '$(clave)')")" 'Solo el jefe o un médico de base'

  # Pedido por el jefe hace dos guardias, con foto, asignado y prioritario.
  P="$(guarda "$JEFE" "(app.fn_crear_pendiente('$E', 'otro', 'Cambiar férula', '{\"escrito\": true, \"exige_foto\": true}')).id")"
  guarda "$JEFE" "app.fn_prioridad_marcar('$P', null, '$P_BETO', gen_random_uuid())" >/dev/null
  q >/dev/null <<SQL
begin;
set local session_replication_role = replica;
update public.pendientes set creado_en = creado_en - interval '2 days', nacio_en = nacio_en - interval '2 days',
  proceso_desde = proceso_desde - interval '2 days', guardia_dia = guardia_dia - 2, del_jefe = true where id = '$P';
commit;
SQL
  ANTES="$(lo_mismo "$P")"
  foto "$ANA" "$P"
  guarda "$ANA" "$(hecho)" >/dev/null
  guarda "$ANA" "$(deshaz)" >/dev/null
  V="$(vigente)"
  es "deshacer conserva quién lo pidió, cuándo, del jefe, guardia, foto, a quién y prioridad" "$(lo_mismo "$V")" "$ANTES"
  es "quién deshizo y cuándo queda en el historial" "$(q -c "select concat_ws(' ', (app.pendiente_historial_json(x) #>> '{deshecho,por,nombre}'),
     (app.pendiente_historial_json(x) #>> '{deshecho,en}')::timestamptz > now() - interval '1 minute') from public.pendientes x where id = '$V'")" "Ana Ficticia t"
  es "y en la auditoría" "$(q -c "select count(*) from auditoria.cambios where registro_id = '$V' and operacion = 'I' and personal_declarado_id = '$P_ANA'")" 1
  guarda "$BETO" "$(hecho "$V")" >/dev/null
  P="$V"
  guarda "$BETO" "$(deshaz)" >/dev/null
  es "la segunda vez, lo mismo" "$(lo_mismo "$(vigente)")" "$ANTES"

  otro_paciente
  captura "$BETO" '{"hb": 6.5}'
  P="$(corregir)"
  guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null
  ANTES="$(lo_mismo "$P")"
  captura "$ANA" '{"hb": 12}'
  es "con la Hb de Ana se retira «Corregir Hb»" "$(corregir)" ""
  guarda "$ANA" "$(sin_captura "$B")" >/dev/null
  es "al deshacerla vuelve, y sigue siendo de Beto" "$(lo_mismo "$(corregir)")" "$ANTES"
  captura "$ANA" '{"hb": 12.1}'; DE_HB="$B"
  captura "$BETO" '{"hb": 12.2}'
  guarda "$ANA" "$(sin_captura "$DE_HB")" >/dev/null
  es "si la Hb de Beto ya lo corrigió, no vuelve" "$(corregir)" ""
  captura "$ANA" '{"hb": 6.9}'; DE_HB="$B"
  P="$(corregir)"
  guarda "$BETO" "$(hecho)" >/dev/null
  dice "Beto ya atendió «Corregir Hb»: Ana no deshace esa Hb" "$(pide "$ANA" "$(sin_captura "$DE_HB")")" 'Beto Ficticio ya terminó'

  # «Deshacer» desde la lista: varios seguidos, cada uno el suyo, según lo que lo cerró.
  otro_paciente
  hecho_de() { echo "app.fn_deshacer_hecho('$1', '$(clave)')"; }
  nuevo; UNO="$P"
  nuevo; DOS="$P"
  nuevo "$ANA" actualizar_labs; TRES="$P"
  guarda "$ANA" "$(hecho "$UNO")" >/dev/null
  guarda "$ANA" "$(hecho "$DOS")" >/dev/null
  captura "$ANA" '{"hb": 12}' "$TRES"
  dice "Beto no los deshace" "$(pide "$BETO" "$(hecho_de "$UNO")")" 'Solo quien lo marcó'
  guarda "$ANA" "$(hecho_de "$UNO")" >/dev/null
  P="$UNO"; es "el primero vuelve" "$(cadena)" "resuelto Ana, abierto"
  P="$DOS"; es "el segundo sigue hecho" "$(cadena)" "resuelto Ana"
  a_la_vez "$ANA" "$(hecho_de "$TRES")" "$ANA2" "$(hecho_de "$TRES")"
  P="$TRES"; es "el de la captura vuelve una vez" "$(cadena)" "resuelto Ana, abierto"
  es "con sus números anulados" "$(vivos "$B")" 0
  nuevo "$ANA" vpo
  guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
  guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id" >/dev/null
  guarda "$ANA" "$(hecho_de "$P")" >/dev/null
  es "la VPO vuelve con su valoración anulada" "$(cadena) $(q -c "select count(*) from public.valoraciones where estancia_id = '$E' and anulado_en is null")" "resuelto Ana, abierto 0"

  # Una serie: «Deshacer» regresa la misma vuelta.
  otro_paciente
  guarda "$ANA" "app.fn_serie_crear('$E', 'curacion', null, '{}', 'diario', 'alta', p_clave => gen_random_uuid())" >/dev/null
  P="$(q -c "select id from public.pendientes where estancia_id = '$E' and tipo = 'curacion' and estado = 'abierto'")"
  vuelta() { q -c "select concat_ws(' ', numero, coalesce(resultado, 'viva'), pendiente_id = '$1') from public.pendiente_serie_vueltas
    where estancia_id = '$E' order by numero desc limit 1"; }
  guarda "$ANA" "$(hecho)" >/dev/null
  es "una vuelta hecha" "$(vuelta "$P")" "1 hecha t"
  guarda "$ANA" "$(deshaz)" >/dev/null
  es "deshecha, es la misma vuelta" "$(vuelta "$(vigente)")" "1 viva t"
  a_la_vez "$BETO" "$(hecho "$(vigente)")" "$ANA" "$(deshaz)"
  dice "Beto la hace mientras Ana vuelve a deshacer: se queda" "$SEGUNDA" 'Ya lo cerró R3 Beto Ficticio'
  es "y cuenta una vez" "$(vuelta "$(vigente)")" "1 hecha t"

  # VPO: su resultado se deshace con la valoración, y vuelve el mismo pendiente.
  otro_paciente
  nuevo "$ANA" vpo
  guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null
  guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
  ANTES="$(lo_mismo "$P")"
  VAL="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id")"
  es "VPO apta: hecha" "$(cadena)" "resuelto Ana"
  dice "Beto no deshace la valoración de Ana" "$(pide "$BETO" "app.fn_deshacer_valoracion('$VAL')")" 'Solo quien la capturó'
  guarda "$ANA" "app.fn_deshacer_valoracion('$VAL')" >/dev/null
  es "deshecha: vuelve abierta" "$(cadena)" "resuelto Ana, abierto"
  es "de quien la pidió, asignada a Beto" "$(lo_mismo "$(vigente)")" "$ANTES"
  es "y en espera de su resultado" "$(q -c "select count(*) from public.pendiente_solicitudes where pendiente_id = '$(vigente)' and deshecha_en is null and contestada_en is null")" 1

  # «Listo para programar» con esos laboratorios.
  PACIENTE=$((PACIENTE + 1))
  E="$(guarda "$ANA" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $PACIENTE', 'urgencias',
    p_nss => '94111000$PACIENTE', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S52.5', p_lado => 'izquierdo',
    p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id'")"
  guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null
  for X in $(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and tipo not in ('labs_prequirurgicos', 'programar_cirugia')"); do
    guarda "$ANA" "app.fn_decidir_pendiente('$X', 'no_aplica', 'De prueba')" >/dev/null
  done
  estado() { q -c "select estado from public.estancias where id = '$E'"; }
  condicion() { q -c "select coalesce((select datos ->> 'condicion' from public.pendientes where estancia_id = '$E' and tipo = 'programar_cirugia' and estado = 'abierto'), 'no está')"; }
  ANTES="$(estado) $(condicion)"
  captura "$ANA" '{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'
  es "con sus laboratorios queda listo" "$(estado) $(condicion)" "listo_para_programar listo"
  guarda "$ANA" "$(sin_captura "$B")" >/dev/null
  dice "al deshacerlos ya no está listo (antes: $ANTES)" "$(estado) $(condicion)" '^recien_ingresado (le_falta|no está)$'
  captura "$BETO" '{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'
  es "y con los de Beto vuelve a estarlo" "$(estado) $(condicion)" "listo_para_programar listo"

  # Cambio de cama, egreso y deshacer el egreso.
  otro_paciente
  labs '["hb", "tsh"]'
  guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null
  captura "$ANA" '{"hb": 12}' "$P"
  DE_LABS="$P"; ANTES="$(lo_mismo "$P")"
  nuevo
  guarda "$ANA" "$(hecho)" >/dev/null
  guarda "$BETO" "app.fn_cambiar_cama('$E', '3$PACIENTE')" >/dev/null
  guarda "$ANA" "$(deshaz)" >/dev/null
  es "Beto lo cambia de cama y Ana deshace: se abre una vez" "$(cadena)" "resuelto Ana, abierto"
  es "y la cama se queda" "$(q -c "select cama from public.estancias where id = '$E'")" "3$PACIENTE"
  V="$(vigente)"
  guarda "$ANA" "$(hecho "$V")" >/dev/null
  a_la_vez "$BETO" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', p_pendientes => 'no_aplican')" "$ANA" "$(deshaz "$V")"
  dice "Beto lo egresa mientras Ana deshace: ya no" "$SEGUNDA" 'ya egresó'
  dice "ni la captura" "$(pide "$ANA" "$(sin_captura "$B")")" 'ya egresó'
  es "sus números se quedan" "$(vivos "$B")" 1
  P="$DE_LABS"
  dice "deshacer el egreso" "$(pide "$BETO" "app.fn_deshacer_egreso('$E', null)")" "$E"
  es "y reabre el laboratorio a medias, con su Hb" "$(cadena) $(capturados "$(vigente)")" "cancelado Beto, abierto hb"
  es "de quien lo pidió y asignado a quien estaba" "$(lo_mismo "$(vigente)")" "$ANTES"
  # Reingreso: lo del internamiento anterior ya no se deshace, y el nuevo no recibe nada suyo.
  nuevo
  guarda "$ANA" "$(hecho)" >/dev/null
  guarda "$BETO" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', p_pendientes => 'no_aplican')" >/dev/null
  ANTERIOR="$E"
  ingresa "$BETO" "$PACIENTE"
  dice "reingresó: Ana ya no deshace lo de antes" "$(pide "$ANA" "$(deshaz)")" 'ya egresó'
  es "y el reingreso es otro internamiento del mismo paciente, sin sus números" "$(q -c "select (e.paciente_id = a.paciente_id)
     || ' ' || (select count(*) from public.laboratorios l where l.estancia_id = e.id)
    from public.estancias e, public.estancias a where e.id = '$E' and a.id = '$ANTERIOR' and e.id <> a.id")" "true 0"
  E="$DE_ANA"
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
dice "tampoco desde la lista" "$(pide "$CARLA" "app.fn_deshacer_hecho('$P')")" 'P0002'
dice "ni lo completa" "$(pide "$CARLA" "$(hecho)")" 'P0002'

# ── La clave de una actualización diaria vale dentro de su servicio ──────────────────────────────────────────────
sigue() { echo "app.fn_actualizacion_diaria('$1', 'mejoro', 'De prueba', '$2') ->> 'repetida'"; }
regresa() { echo "app.fn_regresa_ortopedia('$1', '$2', false, 'Ya estable', '$3') ->> 'repetida'"; }
cuantas() { q -c "select count(*) || ' en ' || count(distinct servicio_id) from public.pendiente_actualizaciones where clave_idempotencia = '$1'"; }
ingresa "$ANA" 90
DE_ANA="$E"
ingresa "$CARLA" 91
DE_CARLA="$E"
guarda "$ANA" "app.fn_manejo_conjunto('$DE_ANA', 'Cardiología', 'Arritmia')" >/dev/null
guarda "$CARLA" "app.fn_manejo_conjunto('$DE_CARLA', 'Cardiología', 'Arritmia')" >/dev/null
for que in sigue regresa; do
  C="$(clave)"
  de() { if [[ $que == sigue ]]; then sigue "$1" "$C"; else regresa "$1" 490 "$C"; fi; }
  a_la_vez "$ANA" "$(de "$DE_ANA")" "$ANA2" "$(de "$DE_ANA")"
  es "$que, dos equipos con la misma clave: el segundo recibe lo ya guardado" "$SEGUNDA $(cuantas "$C")" "true 1 en 1"
  es "$que, otro hospital con esa clave guarda lo suyo" "$(pide "$CARLA" "$(de "$DE_CARLA")") $(cuantas "$C")" "false 2 en 2"
  [[ $que == regresa ]] && break
  C="$(clave)"
  a_la_vez "$ANA" "$(de "$DE_ANA")" "$CARLA" "$(de "$DE_CARLA")"
  es "$que, dos hospitales a la vez con la misma clave" "$SEGUNDA $(cuantas "$C")" "false 2 en 2"
done

exit $fallas
