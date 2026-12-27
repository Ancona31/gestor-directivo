#!/usr/bin/env bash
# «Pasar a laboratorios» con dos personas A LA VEZ (pedido 98): dos conexiones de verdad, como `authenticated`; la primera
# tarda en confirmar y la segunda espera. El texto pasa una sola vez y a la segunda se le dice quién. También el doble
# toque, dos partes distintas, pasar mientras otra deshace, «Deshacer» con algo hecho después, y la vecina.
# Uso: BD_LOCAL=<base> supabase/tests/*_pasar_a_laboratorios.sh   (la base ya con migraciones)
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

ingresa "$CARLA" 02
DE_CARLA="$E"
ingresa "$ANA" 01
viejo() { # texto → P: un «Laboratorio» cerrado como antes, solo con su texto, hace dos días
  P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'lab_especial', 'Labs de prueba', '{\"escrito\": true}')).id")"
  q -c "set session_replication_role = replica;
        update public.pendientes set estado = 'resuelto', cierre_decision = 'hecho', cierre_nota = '$1', cerrado_por = creado_por,
               creado_en = now() - interval '2 days', proceso_desde = now() - interval '2 days', nacio_en = now() - interval '2 days',
               cerrado_en = now() - interval '2 days' where id = '$P'" >/dev/null
}
pasa() { # fijos otros clave
  echo "app.fn_pasar_a_laboratorios('$P', (select cerrado_en from public.pendientes where id = '$P'), now() - interval '3 days', '$3', '$1', '$2')"
}
glucosa() { pasa "{\"glucosa\": $1, \"de\": {\"glucosa\": \"Glucosa 260\"}}" '[]' "$2"; }
probnp() { pasa '{}' '[{"nombre": "proBNP", "valor": "1450", "unidad": "pg/mL", "de": "proBNP 1450"}]' "$1"; }
glucosas() { q -c "select coalesce(string_agg(glucosa::int::text, ',' order by secuencia), 'nada') from public.laboratorios
                     where estancia_id = '$E' and glucosa is not null and anulado_en is null"; }
queda() { guarda "$ANA" "coalesce(app.labs_en_texto('$E') #>> '{0,partes}', 'nada')"; }
bateria() { q -c "select bateria_id from public.laboratorios where estancia_id = '$E' and glucosa is not null and anulado_en is null"; }

viejo 'Glucosa 260, proBNP 1450'
a_la_vez "$ANA" "$(glucosa 260 "$(clave)")" "$BETO" "$(glucosa 262 "$(clave)")"
es "Ana y Beto lo pasan a la vez: entra una vez, lo de Ana" "$(glucosas)" "260"
dice "y a Beto se le dice quién" "$SEGUNDA" 'Ana Ficticia.*ya pasó'
es "lo que nadie pasó sigue como texto" "$(queda)" '["proBNP 1450"]'

otro_paciente
viejo 'Glucosa 260, proBNP 1450'
K="$(clave)"
a_la_vez "$ANA" "$(glucosa 260 "$K")" "$ANA2" "$(glucosa 260 "$K")"
es "el doble toque de Ana en sus dos equipos: un solo laboratorio" "$(glucosas)" "260"
a_la_vez "$ANA" "$(probnp "$(clave)")" "$BETO" "$(glucosa 260 "$(clave)")"
es "cada parte, una vez" "$(glucosas) · $(queda)" "260 · nada"

otro_paciente
viejo 'Glucosa 260'
guarda "$ANA" "$(glucosa 260 "$(clave)")" >/dev/null
a_la_vez "$ANA" "$(sin_captura "$(bateria)")" "$BETO" "$(glucosa 261 "$(clave)")"
es "Beto lo pasa mientras Ana lo deshace: queda el de Beto" "$(glucosas) · $(queda)" "261 · nada"
dice "Ana ya no puede deshacer lo de Beto" "$(pide "$ANA" "$(sin_captura "$(bateria)")")" 'ERROR'
es "y no se quitó nada" "$(glucosas)" "261"

otro_paciente
viejo 'Glucosa 260'
guarda "$ANA" "$(glucosa 260 "$(clave)")" >/dev/null
C="$(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and descripcion like 'Corregir glucosa%'")"
guarda "$BETO" "app.fn_agregar_resultado_pendiente('$C', 'Ya se le puso insulina', gen_random_uuid())" >/dev/null 2>&1 ||
  guarda "$BETO" "app.fn_resolver_pendiente('$C')" >/dev/null
dice "Beto ya trabajó el «Corregir glucosa»: deshacer no le pasa por encima" "$(pide "$ANA" "$(sin_captura "$(bateria)")")" 'Beto Ficticio'
es "y no se quitó nada" "$(glucosas) · $(queda)" "260 · nada"

dice "la vecina no lo pasa" "$(pide "$CARLA" "$(glucosa 260 "$(clave)")")" 'ERROR'
E="$DE_CARLA"
es "y a su paciente no le llegó nada" "$(glucosas)" "nada"
exit "$fallas"
