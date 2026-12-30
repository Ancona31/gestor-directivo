#!/usr/bin/env bash
# «No se imprimió» y «Dejar pendiente» (1527): regresa solo la impresión que nombra, la misma hoja se vuelve a marcar con su
# folio, sin límite de tiempo para quien la imprimió y el jefe, y si algo cambió después no toca nada y dice qué y quién.
# Uso: BD_LOCAL=<base> supabase/tests/1527_no_se_imprimio.sh   (la base ya con migraciones)
# Cada guardado es otra conexión, como `authenticated`. Unidades propias que se borran al terminar. Todo inventado.
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

pedido() { # [tipo] [persona] → P, H (su hoja) y FOLIO; cada uno en su paciente: dos iguales serían el mismo
  local tipo="${1:-ecg}" quien="${2:-$ANA}" formato="${3:-servicios}"
  [[ "$quien" == "$CARLA" ]] || otro_paciente
  P="$(guarda "$quien" "(app.fn_crear_pendiente('$E', '$tipo', null)).id")"
  read -r H FOLIO <<<"$(guarda "$quien" "f.id || ' ' || f.folio from app.fn_emitir_formato('$E', '$formato', '$CONTENIDO', '$P', gen_random_uuid(), false) f")"
}
CONTENIDO='{"para": "Electrodiagnóstico", "motivo": "Trazo de prueba"}'
marca() { echo "app.fn_marcar_solicitud_impresa('${1:-$H}', '${2:-$(clave)}')"; }
sale() { S="$(guarda "${1:-$ANA}" "$(marca) #>> '{solicitud,id}'")"; } # → S: la solicitud
no_salio() { echo "app.fn_no_se_imprimio('${1:-$S}', '${2:-$(clave)}')"; }
hace() { # minutos: la solicitud, como si fuera de hace rato
  q -c "set session_replication_role = replica; update public.pendiente_solicitudes
    set desde = desde - interval '$1 minutes', creado_en = creado_en - interval '$1 minutes' where id = '$S'" >/dev/null
}
# Las solicitudes del pendiente, en orden: «regresada Ana, vigente».
solicitudes() {
  q -c "select coalesce(string_agg(case when s.deshecha_en is null then 'vigente'
      else 'regresada ' || split_part(m.nombre_completo, ' ', 1) end, ', ' order by s.creado_en, s.deshecha_en nulls last), 'ninguna')
    from public.pendiente_solicitudes s left join public.personal m on m.id = s.deshecha_por where s.pendiente_id = '${1:-$P}'"
}
hojas() { q -c "select count(*) from public.formatos_emitidos where pendiente_id = '$P'"; }
ve() { guarda "$1" "coalesce((select x ->> '$2' from jsonb_array_elements(app.solicitudes_de_pendientes()) x where x ->> 'pendiente_id' = '$P'), 'nada')"; }

ingresa "$CARLA" 02
DE_CARLA="$E"
ingresa "$ANA" 01

pedido; sale
es "al imprimir, la pantalla sabe cuál regresar" "$(ve "$ANA" id) $(ve "$ANA" regresa)" "$S true"
es "Beto no la regresa; el jefe sí" "$(ve "$BETO" regresa) $(ve "$JEFE" regresa)" "false true"
K="$(clave)"
dice "Ana dice que no se imprimió" "$(guarda "$ANA" "$(no_salio "$S" "$K")")" "\"formato_emitido_id\": \"$H\""
es "queda en «Falta pedir», con quién" "$(solicitudes) $(ve "$ANA" modo) $(ve "$ANA" folio)" "regresada Ana regresada $FOLIO"
dice "se pierde la respuesta: repetirlo contesta lo mismo" "$(pide "$ANA" "$(no_salio "$S" "$K")")" '"repetida": true'
dice "la misma clave con otra solicitud no pasa" "$(pide "$ANA" "$(no_salio "$(clave)" "$K")")" 'no encontrada|ya se usó'
VIEJA="$S"
dice "la misma hoja vuelve a salir con su folio" "$(guarda "$ANA" "$(marca)")" "\"repetida\": false.*\"folio\": $FOLIO"
es "una hoja, y una sola vigente" "$(hojas) $(solicitudes)" "1 regresada Ana, vigente"
dice "un aviso viejo no toca la nueva" "$(pide "$ANA" "$(no_salio "$VIEJA")")" 'la volviste a pedir'
dice "y el reintento de aquel tampoco" "$(pide "$ANA" "$(no_salio "$VIEJA" "$K")")" '"repetida": true'
es "sigue pedida" "$(solicitudes)" "regresada Ana, vigente"

pedido; sale; hace 11
dice "a los 11 minutos «Deshacer» ya no" "$(pide "$ANA" "$(deshaz)")" 'Ya pasó el tiempo'
dice "«No se imprimió» sí" "$(guarda "$ANA" "$(no_salio)")" '"repetida": false'
es "y regresa" "$(solicitudes)" "regresada Ana"
pedido; sale; hace 600
dice "Beto no regresa la de Ana" "$(pide "$BETO" "$(no_salio)")" 'Solo quien la imprimió o el jefe'
guarda "$JEFE" "$(no_salio)" >/dev/null
es "el jefe sí, con su nombre" "$(solicitudes)" "regresada Julia"
dice "a Ana se le dice quién" "$(pide "$ANA" "$(no_salio)")" 'Julia Ficticia ya la regresó'
dice "el historial dice quién y qué folio" "$(guarda "$ANA" "app.pendiente_historial_json(x) -> 'regresadas' from public.pendientes x where x.id = '$P'")" \
  "\"nombre\": \"Julia Ficticia\".*\"folio\": $FOLIO"

for caso in foto asigna no_pudo; do
  pedido; sale
  case $caso in
    foto) foto "$BETO" "$P"; que='Beto Ficticio ya le puso una foto' ;;
    asigna) guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null; que='Berta Ficticia ya lo asignó' ;;
    no_pudo) q -c "insert into public.pendiente_aplazamientos (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, clase, motivo, creado_en)
      select unidad_id, servicio_id, id, estancia_id, '$P_BETO', 'no_se_pudo', 'sin_material', now()
        from public.pendientes where id = '$P'" >/dev/null
      que='Beto Ficticio ya anotó por qué no se pudo' ;;
  esac
  dice "después de imprimir, $caso: se dice quién" "$(pide "$ANA" "$(no_salio)")" "$que"
  es "y no se toca nada" "$(solicitudes)" "vigente"
done
pedido
foto "$BETO" "$P"
sale
dice "lo que ya estaba antes de imprimir no estorba" "$(pide "$ANA" "$(no_salio)")" '"repetida": false'
pedido; sale
foto "$ANA" "$P"
dice "ni lo de la misma Ana" "$(pide "$ANA" "$(no_salio)")" '"repetida": false'

pedido; sale
guarda "$BETO" "$(hecho)" >/dev/null
dice "Beto ya lo cerró: se dice quién" "$(pide "$ANA" "$(no_salio)")" 'Ya lo cerró R3 Beto Ficticio'
guarda "$BETO" "$(deshaz)" >/dev/null
HECHO="$P"; P="$(vigente)"
dice "Beto se arrepiente: Ana ya puede, con el aviso de antes" "$(pide "$ANA" "$(no_salio)")" "\"pendiente_id\": \"$P\""
es "regresa el que sigue abierto" "$(solicitudes)" "regresada Ana"
dice "y la misma hoja lo vuelve a cumplir" "$(guarda "$ANA" "$(marca)")" "\"folio\": $FOLIO.*\"pendiente_id\": \"$P\""
es "sin tocar el cerrado" "$(solicitudes "$HECHO")" "vigente"

pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
guarda "$BETO" "$(marca)" >/dev/null
dice "Beto ya la volvió a mandar: se dice quién" "$(pide "$ANA" "$(no_salio)")" 'Beto Ficticio ya lo volvió a pedir'

pedido
S="$(guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid()) #>> '{solicitud,id}'")"
dice "«Ya la entregué sin imprimir» también se regresa por su id" "$(guarda "$ANA" "$(no_salio)")" '"modo": "sin_imprimir"'
S="$(guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid()) #>> '{solicitud,id}'")"; hace 11
dice "con los 10 minutos de siempre" "$(pide "$ANA" "$(no_salio)")" 'Ya pasó el tiempo'

pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
S="$(guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid()) #>> '{solicitud,id}'")"
es "entregada sin imprimir, la hoja regresada ya no se ofrece" "$(ve "$ANA" modo)" "sin_imprimir"
guarda "$ANA" "$(no_salio)" >/dev/null
es "deshecho, vuelve la hoja que ya tenía folio" "$(ve "$ANA" modo) $(ve "$ANA" folio) $(ve "$ANA" formato_emitido_id)" "regresada $FOLIO $H"
dice "y sale con ese mismo folio" "$(guarda "$ANA" "$(marca)")" "\"repetida\": false.*\"folio\": $FOLIO"
es "sin gastar otra hoja" "$(hojas) $(solicitudes)" "1 regresada Ana, regresada Ana, vigente"
q -c "update public.pendiente_solicitudes set contestada_en = now(), contestada_por = '$P_ANA'
  where pendiente_id = '$P' and deshecha_en is null" >/dev/null
es "ya contestada, la siguiente vuelta es otra hoja" "$(ve "$ANA" modo)" "nada"

otro_paciente
labs '["hb", "glucosa"]'
S="$(q -c "select id from public.pendiente_solicitudes where pendiente_id = '$P'")"
captura "$ANA" '{"hb": 11.5}' "$P"
dice "con parte de los resultados ya capturados, ni la misma persona" "$(pide "$ANA" "$(no_salio)")" 'Ana Ficticia ya capturó resultados'

# Los donadores (1501): con una cuenta anotada, aunque sea 0, la hoja sí salió; si se deshace, vuelve a poderse.
CONTENIDO='{"producto": "concentrado", "paquetes": 2}' pedido donadores "$ANA" transfusion; sale
D="$(guarda "$ANA" "app.fn_registrar_donadores('$P', 0, null, null, gen_random_uuid()) ->> 'registro_id'")"
dice "ya anotó cuántos donadores llegaron, ni la misma persona" "$(pide "$ANA" "$(no_salio)")" 'Ana Ficticia ya anotó cuántos donadores llegaron'
es "y sigue pedida" "$(solicitudes)" "vigente"
guarda "$ANA" "app.fn_deshacer_donadores('$D')" >/dev/null
dice "deshecha la cuenta, sí" "$(guarda "$ANA" "$(no_salio)")" '"repetida": false'
es "y regresa" "$(solicitudes)" "regresada Ana"

pedido; sale
a_la_vez "$ANA" "$(no_salio)" "$ANA2" "$(no_salio)"
es "desde dos equipos a la vez: una sola vez" "$(solicitudes)" "regresada Ana"
dice "y al segundo no se le rechaza" "$SEGUNDA" "\"solicitud_id\": \"$S\""
pedido; sale
a_la_vez "$BETO" "$(hecho)" "$ANA" "$(no_salio)"
dice "Beto lo completa mientras tanto" "$SEGUNDA" 'Ya lo cerró R3 Beto Ficticio'
es "y no se toca nada" "$(solicitudes)" "vigente"
pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
a_la_vez "$ANA" "$(marca)" "$BETO" "$(marca)"
dice "dos la vuelven a mandar a la vez: a la segunda se le dice quién" "$SEGUNDA" 'Ya la imprimió R2 Ana Ficticia'
es "y queda una vigente" "$(solicitudes)" "regresada Ana, vigente"

# ── Con los datos de hoy: sale otra hoja y la de antes deja de valer ──────────────
otra_hoja() { # [persona]: el mismo pendiente con otra hoja → H y FOLIO; la de antes, H1 y F1
  H1="$H"; F1="$FOLIO"
  read -r H FOLIO <<<"$(guarda "${1:-$ANA}" "f.id || ' ' || f.folio from app.fn_emitir_formato('$E', 'servicios', '$CONTENIDO', '$P', gen_random_uuid(), false) f")"
}
estado() { guarda "$1" "coalesce((app.fn_estado_de_hojas(array['$2']::uuid[]) -> 0) ->> '$3', 'nada')"; }
formatos() { guarda "$ANA" "coalesce((select x ->> 'reemplazada_por' from jsonb_array_elements(app.fn_formatos_de_estancia('$E')) x where x ->> 'id' = '$1'), 'vale')"; }
reimprime() { echo "(app.fn_reimprimir_formato('$1', gen_random_uuid())).folio"; }
pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
es "regresada, su hoja vale" "$(estado "$ANA" "$H" reemplazada_por) $(estado "$ANA" "$H" pendiente_id)" "nada $P"
otra_hoja
es "con otra registrada que aún no sale, sigue valiendo" "$(estado "$ANA" "$H1" reemplazada_por)" "nada"
sale; VIGENTE="$S"
es "salió la otra: la de antes ya no vale" "$(estado "$ANA" "$H1" reemplazada_por) $(formatos "$H1") $(formatos "$H")" "$FOLIO $FOLIO vale"
dice "no se vuelve a marcar, aunque un aviso viejo la mande" "$(pide "$ANA" "$(marca "$H1")")" "ya no vale: salió otra con el folio 0*$FOLIO"
dice "ni la manda otra persona" "$(pide "$BETO" "$(marca "$H1")")" 'ya no vale'
dice "ni se reimprime" "$(pide "$ANA" "$(reimprime "$H1")")" 'ya no vale'
es "la nueva sí se reimprime, con su folio" "$(guarda "$ANA" "$(reimprime "$H")")" "$FOLIO"
es "dos hojas y una reimpresión, y una sola solicitud vigente" "$(hojas) $(solicitudes)" "3 regresada Ana, vigente"
S="$VIGENTE"; guarda "$ANA" "$(no_salio)" >/dev/null
es "si la nueva tampoco salió, es la que se ofrece" "$(ve "$ANA" formato_emitido_id) $(ve "$ANA" folio)" "$H $FOLIO"
dice "y la de antes sigue sin valer" "$(pide "$ANA" "$(marca "$H1")")" 'ya no vale'

# Entre una hoja y la otra, el pendiente se dio por hecho y se deshizo: nace otra fila, pero es el mismo.
hecho_y_deshecho() { # → P: la fila nueva; HECHO: la cerrada
  guarda "$ANA" "$(hecho)" >/dev/null
  guarda "$ANA" "$(deshaz)" >/dev/null
  HECHO="$P"; P="$(vigente)"
}
pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
hecho_y_deshecho
es "regresada, hecho y deshecho: se ofrece la misma hoja" "$(ve "$ANA" modo) $(ve "$ANA" folio) $(ve "$ANA" formato_emitido_id)" "regresada $FOLIO $H"
es "una sola vez" "$(guarda "$ANA" "count(*) from jsonb_array_elements(app.solicitudes_de_pendientes()) x where x ->> 'formato_emitido_id' = '$H'")" "1"
otra_hoja; sale
es "si sale otra, la de antes ya no vale" "$(estado "$ANA" "$H1" reemplazada_por) $(formatos "$H1") $(formatos "$H")" "$FOLIO $FOLIO vale"
dice "ni se reimprime" "$(pide "$ANA" "$(reimprime "$H1")")" 'ya no vale'
guarda "$ANA" "$(no_salio)" >/dev/null
dice "ni se marca, aunque la otra también se regrese" "$(pide "$ANA" "$(marca "$H1")")" 'ya no vale'
es "se ofrece la nueva" "$(ve "$ANA" formato_emitido_id)" "$H"
hecho_y_deshecho
es "y otra vez hecho y deshecho, la nueva" "$(ve "$ANA" formato_emitido_id) $(estado "$ANA" "$H1" reemplazada_por)" "$H $FOLIO"

pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
hecho_y_deshecho
dice "la misma hoja sale con su folio" "$(guarda "$ANA" "$(marca)")" "\"folio\": $FOLIO.*\"pendiente_id\": \"$P\""
es "sin gastar otra" "$(hojas) $(solicitudes) $(solicitudes "$HECHO") $(ve "$ANA" modo)" "0 vigente regresada Ana impresa"
# Lo que se puso a mano va con la hoja: solo nombres de partes.
valido() { q -c "select app.contenido_formato_valido('servicios', '{\"para\": \"X\", \"a_mano\": $1}')"; }
es "la marca de lo que se puso a mano" "$(valido '["motivo"]') $(valido '"motivo"') $(valido '[{"x": 1}]') $(valido '["Un Texto"]')" "t f f f"

pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
otra_hoja "$BETO"
a_la_vez "$ANA" "$(marca "$H1")" "$BETO" "$(marca)"
dice "una manda la de antes y otra la de hoy a la vez: a la segunda se le dice quién" "$SEGUNDA" 'Ya la imprimió R2 Ana Ficticia'
es "y queda una vigente" "$(solicitudes)" "regresada Ana, vigente"
pedido; sale
guarda "$ANA" "$(no_salio)" >/dev/null
otra_hoja "$BETO"
a_la_vez "$BETO" "$(marca)" "$ANA" "$(marca "$H1")"
dice "al revés: la de antes ya no entra" "$SEGUNDA" 'ya no vale'
es "y queda una vigente" "$(solicitudes)" "regresada Ana, vigente"

pedido; sale
q -c "update public.pendiente_solicitudes set contestada_en = now(), contestada_por = '$P_ANA' where id = '$S'" >/dev/null
otra_hoja; sale
es "la ya contestada sí se usó: vale aunque después salga otra" "$(estado "$ANA" "$H1" reemplazada_por)" "nada"

# ── El otro hospital ─────────────────────────────────────────────────────────────
pedido; sale; K="$(clave)"
dice "Carla no regresa lo de Ana" "$(pide "$CARLA" "$(no_salio "$S" "$K")")" 'Solicitud no encontrada'
es "ni la ve" "$(ve "$CARLA" id)" "nada"
es "ni sabe en qué van sus hojas" "$(estado "$CARLA" "$H" id) $(estado "$ANA" "$H" id)" "nada $H"
es "y sigue pedida" "$(solicitudes)" "vigente"
SA_ANA="$S"; E="$DE_CARLA"
pedido ecg "$CARLA"; sale "$CARLA"
guarda "$CARLA" "$(no_salio "$S" "$K")" >/dev/null
es "Carla regresa la suya" "$(solicitudes)" "regresada Carla"
dice "la misma clave en otro hospital no estorba" "$(guarda "$ANA" "$(no_salio "$SA_ANA" "$K")")" '"repetida": false'
es "ni las de ella se mezclan con las de Ana" "$(estado "$ANA" "$H" id) $(estado "$CARLA" "$H" id)" "nada $H"
dice "ni reimprime la de Ana" "$(pide "$CARLA" "$(reimprime "$H1")")" 'no encontrada'

# ── Desde «Formatos» solo se imprime: no mueve ningún pendiente (Ángel, 30 dic), en los dos hospitales ─────────
pendiente() { q -c "select estado || ' ' || (select count(*) from public.pendiente_solicitudes s where s.pendiente_id = p.id) from public.pendientes p where p.id = '$1'"; }
sin_pendiente() { # persona → H: el mismo formato que pide su pendiente, emitido sin él
  P="$(guarda "$1" "(app.fn_crear_pendiente('$E', 'interconsulta', 'Neumología', p_datos => '{\"servicio\": \"Neumología\", \"ambito\": \"dentro\"}')).id")"
  H="$(guarda "$1" "(app.fn_emitir_formato('$E', 'servicios', '{\"para\": \"Neumología\", \"motivo\": \"Prueba\"}', null, gen_random_uuid(), false)).id")"
}
sin_pendiente "$CARLA"; P_DE_CARLA="$P"
otro_paciente
sin_pendiente "$ANA"
es "impresa desde «Formatos», el de Ana y el de Carla siguen en «Falta pedir»" "$(pendiente "$P"), $(pendiente "$P_DE_CARLA")" "abierto 0, abierto 0"
dice "ni marcándola avanza alguno" "$(pide "$ANA" "$(marca)")" 'no es la solicitud de un pendiente'
guarda "$ANA" "$(reimprime "$H")" >/dev/null
dice "Carla no la reimprime" "$(pide "$CARLA" "$(reimprime "$H")")" 'no encontrada'
es "reimprimirla tampoco los mueve" "$(pendiente "$P"), $(pendiente "$P_DE_CARLA")" "abierto 0, abierto 0"
exit $fallas
