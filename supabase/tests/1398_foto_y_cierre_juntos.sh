#!/usr/bin/env bash
# Completar con foto y su «Deshacer» van juntos (1398): regresa exactamente las fotos y el cierre de ese toque. Respuesta
# perdida, repetición, dos personas a la vez, fotos de antes, fotos que otra persona cambió o anuló, y dos hospitales.
# Uso: BD_LOCAL=<base> supabase/tests/1398_foto_y_cierre_juntos.sh   (la base ya con migraciones)
# Cada guardado es otra conexión, como `authenticated`. Unidades propias que se borran al terminar. Todo inventado.
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

con() { # clave foto... → cierra P con esas fotos
  local k="$1"; shift
  local IFS=,
  echo "app.fn_cerrar_con_fotos('$P', '{$*}', 'Con foto', '$k')"
}
sin() { echo "app.fn_deshacer_con_fotos('${1:-$P}', '${2:-$(clave)}')"; }
vista() { # persona vista
  subida "$1" "app.fn_reservar_adjunto('$E', 'estudio', 'image/jpeg', 50000, p_modalidad => 'rx', p_pendiente => '$P', p_vista => '$2')"
}
hace() { # minutos archivo...: como si se hubieran subido hace rato
  local m="$1"; shift
  for a in "$@"; do
    q -c "set session_replication_role = replica; update public.archivos set subido_en = subido_en - interval '$m minutes' where id = '$a'" >/dev/null
  done
}

ingresa "$CARLA" 02
DE_CARLA="$E"
ingresa "$ANA" 01

nuevo
foto "$ANA" "$P"; VIEJA="$A"
foto "$ANA" "$P"; F="$A"
K="$(clave)"
dice "cierra con la foto de ese toque" "$(guarda "$ANA" "$(con "$K" "$F")")" '"nota": "Con foto".*"cambio": true'
dice "se pierde la respuesta: repetirlo contesta lo mismo" "$(pide "$ANA" "$(con "$K" "$F")")" '"cambio": true'
dice "la misma clave con otra foto no pasa" "$(pide "$ANA" "$(con "$K" "$VIEJA")")" 'ya se usó con otros datos'
hace 9 "$F"
K2="$(clave)"
dice "deshace el cierre y su foto" "$(guarda "$ANA" "$(sin "$P" "$K2")")" '"fotos": 1.*"se_queda": false'
es "la de ese toque ya no está" "$(viva "$F")" f
es "la de antes se queda, aunque sea reciente" "$(viva "$VIEJA")" t
es "y se abre una vez" "$(cadena)" "resuelto Ana, abierto"
es "lo reabierto no hereda la foto" "$(q -c "select datos ? 'fotos_del_cierre' from public.pendientes where id = '$(vigente)'")" f
dice "se pierde esa respuesta: repetirlo contesta lo mismo" "$(pide "$ANA" "$(sin "$P" "$K2")")" '"fotos": 1.*"se_queda": false'
es "y no toca nada más" "$(viva "$VIEJA") $(cadena)" "t resuelto Ana, abierto"
dice "el reintento del cierre no lo vuelve a cerrar" "$(pide "$ANA" "$(con "$K" "$F")")" 'se deshizo y sigue abierto'
VIEJO="$P"
P="$(vigente)"
guarda "$ANA" "$(con "$(clave)" "$VIEJA")" >/dev/null
es "se cierra con la de antes, si se elige" "$(cadena)" "resuelto Ana"
guarda "$ANA" "$(sin)" >/dev/null
es "y entonces sí es la de ese toque" "$(viva "$VIEJA")" f
dice "un «Deshacer» viejo no reabre otra vez" "$(pide "$ANA" "$(sin "$VIEJO" "$K2")")" '"fotos": 1'

nuevo
foto "$ANA" "$P"; F="$A"; hace 8 "$F"
guarda "$ANA" "$(con "$(clave)" "$F")" >/dev/null
hace 5 "$F"
guarda "$ANA" "$(sin)" >/dev/null
es "el cierre tardó más que la foto: también se quita" "$(viva "$F") $(cadena)" "f resuelto Ana, abierto"

nuevo
foto "$ANA" "$P"; F="$A"
guarda "$ANA" "app.fn_resolver_pendiente('$P', 'Con foto')" >/dev/null
dice "cerrado sin anotar su foto: se reabre y dice que la foto se queda" "$(guarda "$ANA" "$(sin)")" '"fotos": 0.*"se_queda": true'
es "la foto sigue" "$(viva "$F") $(cadena)" "t resuelto Ana, abierto"
nuevo
guarda "$ANA" "$(hecho)" >/dev/null
dice "sin foto no hay nada que decir" "$(guarda "$ANA" "$(sin)")" '"se_queda": false'

nuevo
q -c "update public.pendientes set datos = datos || '{\"escrito\": true, \"exige_foto\": true}' where id = '$P'" >/dev/null
foto "$ANA" "$P"; F="$A"
guarda "$ANA" "$(con "$(clave)" "$F")" >/dev/null
guarda "$ANA" "$(sin)" >/dev/null
P="$(vigente)"
dice "lo que pide foto la vuelve a pedir" "$(pide "$ANA" "$(hecho)")" 'pide foto'
dice "y no se cierra con la anulada por mí" "$(pide "$ANA" "$(con "$(clave)" "$F")")" 'Esa foto ya se quitó'

nuevo
foto "$ANA" "$P"; F="$A"
dice "Beto no cierra con la foto de Ana" "$(pide "$BETO" "$(con "$(clave)" "$F")")" 'Solo quien tomó la foto'
guarda "$ANA" "$(con "$(clave)" "$F")" >/dev/null
dice "ni deshace lo de Ana" "$(pide "$BETO" "$(sin)")" 'Solo quien lo marcó'
guarda "$JEFE" "app.fn_anular_archivo('$F', 'Se ve movida')" >/dev/null
dice "la anuló el jefe: se dice quién" "$(pide "$ANA" "$(sin)")" 'Julia Ficticia ya anuló esa foto'
es "y el pendiente sigue hecho" "$(cadena)" "resuelto Ana"

P="$(guarda "$ANA" "app.fn_preparar_estudio_de_imagen('rx_lesion', '$E') ->> 'pendiente_id'")"
vista "$ANA" lateral; VIEJA="$A"
vista "$ANA" ap; F="$A"
dice "la lesión cierra con sus vistas" "$(guarda "$ANA" "$(con "$(clave)" "$F")")" 'Con foto: Rx AP y lateral'
J="$(q -c "select id from public.adjuntos where archivo_id = '$F'")"
guarda "$BETO" "app.fn_editar_adjunto('$J', 'tac', 'Tobillo')" >/dev/null
dice "Beto la reclasificó: se dice quién" "$(pide "$ANA" "$(sin)")" 'Beto Ficticio ya cambió los datos de esa foto'
es "y no se toca nada" "$(viva "$F") $(cadena)" "t resuelto Ana"
guarda "$ANA" "app.fn_editar_adjunto('$J', 'rx', 'Tobillo')" >/dev/null
guarda "$ANA" "$(sin)" >/dev/null
es "lo que cambió la misma Ana no estorba; la de antes se queda" "$(viva "$F") $(viva "$VIEJA") $(cadena)" "f t resuelto Ana, abierto"

nuevo
foto "$ANA" "$P"; F="$A"
a_la_vez "$BETO" "$(hecho)" "$ANA" "$(con "$(clave)" "$F")"
dice "Beto lo completa mientras Ana cierra con su foto: se le dice quién" "$SEGUNDA" 'Ya lo cerró R3 Beto Ficticio'
es "y su foto se queda" "$(viva "$F") $(cadena)" "t resuelto Beto"
nuevo
foto "$ANA" "$P"; F="$A"
K="$(clave)"
a_la_vez "$ANA" "$(con "$K" "$F")" "$ANA2" "$(con "$K" "$F")"
dice "el mismo cierre dos veces a la vez: una" "$SEGUNDA $(cadena)" '"cambio": true.*resuelto Ana$'
a_la_vez "$ANA" "$(sin)" "$ANA2" "$(sin)"
es "deshacer desde dos equipos a la vez: se abre una vez" "$(viva "$F") $(cadena)" "f resuelto Ana, abierto"
dice "y al segundo no se le rechaza" "$SEGUNDA" '"se_queda": false'
nuevo
foto "$ANA" "$P"; F="$A"
guarda "$ANA" "$(con "$(clave)" "$F")" >/dev/null
a_la_vez "$BETO" "$(nota)" "$ANA" "$(sin)"
dice "Beto anota algo mientras Ana deshace" "$SEGUNDA" 'Beto Ficticio ya le agregó una nota'
es "todo o nada: la foto y el cierre se quedan" "$(viva "$F") $(cadena)" "t resuelto Ana"

# ── El otro hospital ─────────────────────────────────────────────────────────────
dice "Carla no cierra lo de Ana" "$(pide "$CARLA" "$(con "$(clave)" "$F")")" 'Pendiente no encontrado'
dice "ni lo deshace" "$(pide "$CARLA" "$(sin)")" 'Pendiente no encontrado'
DE_ANA="$P"; E="$DE_CARLA"
nuevo "$CARLA"
dice "ni cierra lo suyo con la foto de Ana" "$(pide "$CARLA" "$(con "$(clave)" "$F")")" 'Foto no encontrada'
foto "$CARLA" "$P"; G="$A"
K="$(clave)"
guarda "$CARLA" "$(con "$K" "$G")" >/dev/null
guarda "$ANA" "$(sin "$DE_ANA" "$K")" >/dev/null 2>&1 || true
dice "la misma clave en otro hospital no estorba" "$(guarda "$CARLA" "$(sin "$P" "$(clave)")")" '"fotos": 1'
es "y lo de Ana sigue igual" "$(viva "$F")" t
es "sin sesión no se puede" "$(q -c "select has_function_privilege('anon', 'app.fn_cerrar_con_fotos(uuid, uuid[], text, uuid)', 'execute')
  or has_function_privilege('anon', 'app.fn_deshacer_con_fotos(uuid, uuid)', 'execute')")" f

exit $fallas
