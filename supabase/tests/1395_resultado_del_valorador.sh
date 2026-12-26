#!/usr/bin/env bash
# Dos personas registran A LA VEZ el mismo laboratorio que pidió quien valora (1395, pedido 98): dos conexiones de verdad,
# como `authenticated`; la primera tarda en confirmar y la segunda espera. No se pierde ningún número, el pendiente se
# cierra una vez y a la segunda se le dice quién. También el doble toque, «Deshacer» con algo hecho después y la vecina.
# Todo dos veces: con el interruptor «piso» encendido y apagado, porque aquí no debe cambiar nada.
# Uso: BD_LOCAL=<base> supabase/tests/1395_resultado_del_valorador.sh   (la base ya con migraciones)
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

ingresa "$ANA" 01
DE_ANA="$E"
ingresa "$CARLA" 02
DE_CARLA="$E"
E="$DE_ANA"
escrito() { # texto → P: «Laboratorio» escrito a mano, ya pedido
  P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'lab_especial', '$1', '{\"escrito\": true}')).id")"
  guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
}
probnp() { # valor clave: el proBNP de $P, tomado ahora
  echo "app.fn_capturar_bateria('$E', clock_timestamp(), '$2', '{}', '[{\"nombre\": \"proBNP\", \"valor\": \"$1\", \"unidad\": \"pg/mL\", \"de\": \"proBNP\"}]', p_pendiente => '$P')"
}
glucosa() { echo "app.fn_capturar_bateria('$E', clock_timestamp(), '$2', '{\"glucosa\": $1}', p_pendiente => '$P')"; }
estado() { q -c "select concat_ws(' ', x.estado, split_part(m.nombre_completo, ' ', 1), x.cierre_nota) from public.pendientes x
                   left join public.personal m on m.id = x.cerrado_por where x.id = '$P'"; }
otros() { q -c "select coalesce(string_agg(valor, ',' order by secuencia), 'nada') from public.laboratorios_personalizados
                  where estancia_id = '$E' and nombre = 'proBNP' and anulado_en is null"; }
glucosas() { q -c "select coalesce(string_agg(glucosa::int::text, ',' order by secuencia), 'nada') from public.laboratorios
                     where estancia_id = '$E' and glucosa is not null and anulado_en is null"; }

for PROTEGE in true false; do
  echo "Interruptor «piso»: $PROTEGE"
  q -c "select app.proteger_guardados('$SA', 'piso', $PROTEGE)" >/dev/null
  otro_paciente

  escrito proBNP
  a_la_vez "$ANA" "$(probnp 1450 "$(clave)")" "$BETO" "$(probnp 1500 "$(clave)")"
  es "Ana y Beto lo registran a la vez: se cierra una vez, con lo de Ana" "$(estado)" "resuelto Ana proBNP 1450 pg/mL"
  es "y el número de Beto también queda en Laboratorios" "$(otros)" "1450,1500"
  dice "a Beto se le dice quién lo cerró" "$SEGUNDA" 'Ana Ficticia'

  escrito 'Glucosa central'
  K="$(clave)"
  a_la_vez "$ANA" "$(glucosa 260 "$K")" "$ANA2" "$(glucosa 260 "$K")"
  es "el doble toque de Ana en sus dos equipos: un solo laboratorio" "$(glucosas)" "260"
  es "y cerrado una vez" "$(estado)" "resuelto Ana glucosa 260 mg/dL"

  # Beto anota algo en el pendiente después: deshacer la captura no le pasa por encima.
  B="$(q -c "select bateria_id from public.laboratorios where estancia_id = '$E' and glucosa = 260 and anulado_en is null")"
  a_la_vez "$BETO" "$(nota)" "$ANA" "$(sin_captura "$B")"
  dice "Beto anota mientras Ana deshace la captura: se le dice" "$SEGUNDA" 'Beto Ficticio'
  es "y no se quitó nada" "$(glucosas) · $(estado)" "260 · resuelto Ana glucosa 260 mg/dL"

  otro_paciente
  escrito 'proBNP, Glucosa central'
  a_la_vez "$ANA" "$(probnp 900 "$(clave)")" "$BETO" "$(glucosa 260 "$(clave)")"
  es "cada quien su parte a la vez: entre los dos lo cierran" "$(estado)" "resuelto Beto glucosa 260 mg/dL · proBNP 900 pg/mL"

  dice "la vecina no lo registra" "$(pide "$CARLA" "$(probnp 1 "$(clave)")")" 'ERROR'
  E_ANTES="$E"
  E="$DE_CARLA"
  dice "ni desde su propio paciente" "$(pide "$CARLA" "$(probnp 1 "$(clave)")")" 'ERROR'
  es "y a su paciente no le quedó nada" "$(otros)" "nada"
  E="$E_ANTES"
done
exit "$fallas"
