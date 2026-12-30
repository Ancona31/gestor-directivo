#!/usr/bin/env bash
# Dos personas dicen A LA VEZ cuántos donadores llegaron: dos conexiones de verdad. Nada se cuenta dos veces ni se pisa.
# Uso: BD_LOCAL=<base> supabase/tests/1502_donadores_a_la_vez.sh   (la base ya con migraciones)
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

ingresa "$ANA" 01
pide_donadores() {
  P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'donadores', 'Donadores', '{\"escrito\": true, \"paquetes\": 2}')).id")"
}
llegaron() { echo "app.fn_registrar_donadores('$P', $1, ${2:-null}, ${3:-null}, '${4:-$(clave)}')"; }
van() {
  { como "$ANA"; echo "select (x ->> 'llegaron') || ' de ' || (x ->> 'pedidos') from jsonb_array_elements(app.donadores_de_pacientes(array['$E'::uuid])) x;"; } | q
}
cuentas() { q -c "select count(*) from public.pendiente_donadores where pendiente_id = '$P'"; }

pide_donadores
a_la_vez "$ANA" "$(llegaron 1)" "$BETO" "$(llegaron 1)"
es "las dos dicen 1 a la vez: se cuenta una vez" "$(van)" "1 de 2"
dice "y a la segunda se le dice quién" "$SEGUNDA" 'Ya lo cerró R2 Ana Ficticia'

otro_paciente; pide_donadores
a_la_vez "$ANA" "$(llegaron 0 "'Viene mañana'")" "$BETO" "$(llegaron 0)"
dice "las dos dicen 0: la segunda ve lo que anotó la primera" "$SEGUNDA" 'R2 Ana Ficticia ya anotó que llegaron 0 · Viene mañana'
es "y queda una sola cuenta" "$(cuentas)" "1"

otro_paciente; pide_donadores
K="$(clave)"
a_la_vez "$ANA" "$(llegaron 1 null null "$K")" "$ANA2" "$(llegaron 1 null null "$K")"
dice "el doble envío de Ana contesta lo mismo" "$SEGUNDA" '"repetido": true'
es "y se guarda una vez" "$(cuentas)" "1"

otro_paciente; pide_donadores
guarda "$ANA" "$(llegaron 1)" >/dev/null
a_la_vez "$ANA" "$(deshaz)" "$BETO" "$(llegaron 2)"
es "Ana deshace y Beto dice 2: queda lo de Beto" "$(van)" "2 de 2"

exit "$fallas"
