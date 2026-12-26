#!/usr/bin/env bash
# Alergias, crónicas y anticoagulante con dos personas A LA VEZ: dos conexiones de verdad, como `authenticated`; la
# primera tarda en confirmar y la segunda espera el renglón. También doble toque, reintento, «Deshacer» y dos hospitales.
# Uso: BD_LOCAL=<base> supabase/tests/1345_antecedentes_a_la_vez.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA P_ANA P_BETO P_CARLA <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 10)")"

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
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$CARLA')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital antecedentes A'), ('$UB', 'Hospital antecedentes B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio'),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$P_ANA', '$UA', '$SA', 'R2'), ('$P_BETO', '$UA', '$SA', 'R3'), ('$P_CARLA', '$UB', '$SB', 'R1');
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BETO', '$SA', '$UA', 'personal', '$P_BETO', true, false, 'pin', true),
  ('$CARLA', '$SB', '$UB', 'personal', '$P_CARLA', true, false, 'pin', true);
select app.proteger_guardados('$SA', 'piso', true), app.proteger_guardados('$SB', 'piso', true);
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
  { como "$1"; echo "begin; select $2; select pg_sleep(0.8); commit;"; } | PGAPPNAME="ant-$SA" q >"$TMP/primera" &
  local primero=$! i
  for i in $(seq 60); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'ant-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  SEGUNDA="$(pide "$3" "$4")"
  wait "$primero"
}
N=0
nuevo() { # [persona] [años] → E
  N=$((N + 1))
  E="$(guarda "${1:-$ANA}" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '94110000$(printf %02d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba',
    p_sin_contestar => array['alergias', 'cronicas', 'anticoagulante']) ->> 'estancia_id'")"
}
clave() { q -c "select gen_random_uuid()"; }
pon() { # pregunta respuesta [visto] [clave] [confirmado] · vacía es «Ninguna» o «No» tocados
  local ninguna=false
  [[ "$2" == '{}' ]] && ninguna=true
  echo "app.fn_contestar_antecedente('$E', '$1', '$2', '{\"$1\": ${3:-null}}', '${4:-$(clave)}', ${5:-null}, $ninguna)"
}
quita_todo() { # pregunta visto [clave] [confirmado] · se quita lo último: vacía, sin «Ninguna»
  echo "app.fn_contestar_antecedente('$E', '$1', '{}', '{\"$1\": $2}', '${3:-$(clave)}', ${4:-null})"
}
deshaz() { echo "app.fn_deshacer_antecedente('$E', '$1', '$2', gen_random_uuid())"; } # pregunta clave
hay() { q -c "select coalesce(app.antecedente_anotado(x, '$1')::text, 'sin preguntar') from public.estancias x where x.id = '$E'"; }
abiertos() { q -c "select count(*) from public.pendientes where estancia_id = '$E' and tipo::text = '$1' and estado = 'abierto'"; }
es() { # qué, lo que hay, lo esperado
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: «$2», no «$3»"; fallas=1; fi
}
dice() { # qué, texto, patrón
  if grep -qE "$3" <<<"$2"; then echo "  ✓ $1"; else echo "  ✗ $1: $2"; fallas=1; fi
}

nuevo
a_la_vez "$ANA" "$(pon alergias '{Penicilina}')" "$BETO" "$(pon alergias '{Látex}')"
es "Penicilina y Látex a la vez: quedan las dos" "$(hay alergias)" '["Penicilina", "Látex"]'
es "su pregunta se cierra una sola vez" "$(abiertos preguntar_alergias)" 0

nuevo
a_la_vez "$ANA" "$(pon alergias '{Penicilina}')" "$BETO" "$(pon alergias '{}')"
es "Penicilina y «Sin alergias conocidas» a la vez: queda Penicilina" "$(hay alergias)" '["Penicilina"]'
dice "y a Beto se le enseña lo que hay" "$SEGUNDA" 'PT409'
dice "con quién lo puso" "$SEGUNDA" 'Ana Ficticia'

nuevo
a_la_vez "$ANA" "$(pon alergias '{}')" "$BETO" "$(pon alergias '{Látex}')"
es "«Sin alergias» primero y Látex después: queda Látex" "$(hay alergias)" '["Látex"]'

nuevo
guarda "$ANA" "$(pon alergias '{Penicilina}')" >/dev/null
a_la_vez "$ANA" "$(pon alergias '{Penicilina,Sulfas}' '["Penicilina"]')" \
  "$BETO" "$(pon alergias '{}' '["Penicilina"]' '' "'{Penicilina}'")"
dice "Beto confirma quitar Penicilina mientras Ana agrega Sulfas: se le pregunta otra vez" "$SEGUNDA" 'Sulfas'
es "y no se quita nada" "$(hay alergias)" '["Penicilina", "Sulfas"]'

nuevo
a_la_vez "$ANA" "$(pon cronicas '{diabetes}')" "$BETO" "$(pon cronicas '{hipertension}')"
es "diabetes e hipertensión a la vez: quedan las dos" "$(hay cronicas)" '["diabetes", "hipertension"]'
a_la_vez "$ANA" "$(pon anticoagulante '{Apixabán}')" "$BETO" "$(pon anticoagulante '{}')"
es "Apixabán y «No toma» a la vez: queda el primero" "$(hay anticoagulante)" '["Apixabán"]'
dice "y a Beto se le dice" "$SEGUNDA" 'PT409'

nuevo
K="$(clave)"
a_la_vez "$ANA" "$(pon alergias '{Otra}' null "$K")" "$ANA" "$(pon alergias '{Otra}' null "$K")"
dice "doble toque a la vez: contesta lo mismo" "$SEGUNDA" '"repetido": true'
es "y «Especificar la otra» nace una vez" \
  "$(q -c "select count(*) from public.pendientes where estancia_id = '$E' and tipo = 'otro'")" 1

nuevo
K="$(clave)"
guarda "$ANA" "$(pon alergias '{Penicilina}' null "$K")" >/dev/null
a_la_vez "$BETO" "$(pon alergias '{Látex}')" "$ANA" "$(deshaz alergias "$K")"
es "Ana deshace mientras Beto agrega Látex: solo se va Penicilina" "$(hay alergias)" '["Látex"]'

nuevo
K="$(clave)"
guarda "$ANA" "$(pon alergias '{Penicilina}' null "$K")" >/dev/null
a_la_vez "$BETO" "$(pon alergias '{Penicilina}')" "$ANA" "$(deshaz alergias "$K")"
dice "Ana deshace mientras Beto anota lo mismo: se le dice" "$SEGUNDA" 'también lo anotó'
es "y se queda" "$(hay alergias)" '["Penicilina"]'

# Beto quita la última mientras Ana agrega otra: la de Ana se queda. Y si nadie agrega, sin preguntar.
nuevo
guarda "$ANA" "$(pon alergias '{Penicilina}')" >/dev/null
a_la_vez "$ANA" "$(pon alergias '{Penicilina,Sulfas}' '["Penicilina"]')" \
  "$BETO" "$(quita_todo alergias '["Penicilina"]' '' "'{Penicilina}'")"
dice "Beto quita la última que ve mientras Ana agrega Sulfas: se le pregunta otra vez" "$SEGUNDA" 'Sulfas'
K="$(clave)"
a_la_vez "$BETO" "$(quita_todo alergias '["Penicilina", "Sulfas"]' '' "'{Penicilina,Sulfas}'")" \
  "$ANA" "$(pon alergias '{}' '["Penicilina", "Sulfas"]' "$K")"
es "Beto las quita y Ana toca «Ninguna» a la vez: «Ninguna», y una sola pregunta, cerrada" \
  "$(hay alergias)·$(abiertos preguntar_alergias)" '[]·0'
a_la_vez "$BETO" "$(pon alergias '{AINE}' '[]')" "$ANA" "$(quita_todo alergias '["AINE"]' "$K" "'{AINE}'")"
dice "la clave de «Ninguna» no sirve para quitar" "$SEGUNDA" 'clave_usada'
a_la_vez "$BETO" "$(quita_todo alergias '["AINE"]' '' "'{AINE}'")" "$ANA" "$(quita_todo alergias '["AINE"]' '' "'{AINE}'")"
es "las dos quitan la última a la vez: sin preguntar, con una pregunta abierta" \
  "$(hay alergias)·$(abiertos preguntar_alergias)" 'sin preguntar·1'

# Beto quita la de Ana y la repone; Ana deshace la suya mientras tanto: se queda la de Beto.
nuevo
guarda "$ANA" "$(pon alergias '{AINE}')" >/dev/null
K="$(clave)"
guarda "$ANA" "$(pon alergias '{AINE,Penicilina}' '["AINE"]' "$K")" >/dev/null
guarda "$BETO" "$(pon alergias '{AINE}' '["AINE", "Penicilina"]' '' "'{AINE,Penicilina}'")" >/dev/null
a_la_vez "$BETO" "$(pon alergias '{AINE,Penicilina}' '["AINE"]')" "$ANA" "$(deshaz alergias "$K")"
dice "Ana deshace mientras Beto repone Penicilina: se le dice" "$SEGUNDA" 'dato_cambio'
es "y se queda" "$(hay alergias)" '["AINE", "Penicilina"]'

nuevo
K="$(clave)"
guarda "$ANA" "$(pon cronicas '{tiroides}' null "$K")" >/dev/null
es "tiroides pide VPO y TSH" "$(abiertos vpo)$(abiertos tomar_tsh)" 11
VPA="$(abiertos vpa)"
guarda "$ANA" "$(deshaz cronicas "$K")" >/dev/null
es "deshacer regresa a «Sin preguntar» y quita lo que nació con ella" \
  "$(hay cronicas)·$(abiertos vpo)$(abiertos tomar_tsh)·$(abiertos preguntar_cronicas)·$(abiertos vpa)" "sin preguntar·00·1·$VPA"
guarda "$ANA" "$(pon cronicas '{tiroides}')" >/dev/null
es "volver a anotarla vuelve a pedir VPO y TSH" "$(abiertos vpo)$(abiertos tomar_tsh)" 11

# El interruptor apagado: agregar suma igual.
q -c "select app.proteger_guardados('$SA', 'piso', false)" >/dev/null
nuevo
K="$(clave)"
a_la_vez "$ANA" "$(pon alergias '{Penicilina}' null "$K")" "$BETO" "$(pon alergias '{Látex}')"
es "apagado, Penicilina y Látex a la vez: quedan las dos" "$(hay alergias)" '["Penicilina", "Látex"]'
a_la_vez "$BETO" "$(pon alergias '{Látex,Sulfas}' '["Látex"]')" "$ANA" "$(deshaz alergias "$K")"
es "apagado, Ana deshace mientras Beto agrega Sulfas: solo se va Penicilina" "$(hay alergias)" '["Látex", "Sulfas"]'
a_la_vez "$ANA" "$(pon cronicas '{diabetes}')" "$BETO" "$(pon cronicas '{hipertension}')"
es "apagado, diabetes e hipertensión a la vez: quedan las dos" "$(hay cronicas)" '["diabetes", "hipertension"]'
K="$(clave)"
a_la_vez "$ANA" "$(pon cronicas '{tiroides}' null "$K")" "$ANA" "$(pon cronicas '{tiroides}' null "$K")"
dice "apagado, doble toque a la vez: contesta lo mismo" "$SEGUNDA" '"repetido": true'
nuevo
a_la_vez "$ANA" "$(pon alergias '{}')" "$BETO" "$(pon alergias '{Látex}')"
es "apagado, «Sin alergias» primero y Látex después: queda Látex" "$(hay alergias)" '["Látex"]'
q -c "select app.proteger_guardados('$SA', 'piso', true)" >/dev/null

# Beto lo confirma con una pantalla vieja, sin clave: «Deshacer» de Ana también lo ve.
nuevo
K="$(clave)"
guarda "$ANA" "$(pon alergias '{Penicilina}' null "$K")" >/dev/null
a_la_vez "$BETO" "app.fn_contestar_antecedente('$E', 'alergias', '{Penicilina}', '{\"alergias\": null}')" \
  "$ANA" "$(deshaz alergias "$K")"
dice "Ana deshace mientras Beto anota lo mismo sin clave: se le dice" "$SEGUNDA" 'también lo anotó'
es "y se queda" "$(hay alergias)" '["Penicilina"]'

# «Deshacer» regresa lo que ese guardado reemplazó en la base, en su lugar, con el interruptor encendido y apagado.
for protegido in true false; do
  q -c "select app.proteger_guardados('$SA', 'piso', $protegido)" >/dev/null
  echo "  interruptor: $protegido"
  nuevo
  guarda "$ANA" "$(pon alergias '{AINE,Penicilina}')" >/dev/null
  guarda "$ANA" "$(pon alergias '{AINE,Penicilina,Sulfas}' '["AINE", "Penicilina"]')" >/dev/null
  K="$(clave)"
  # Ana la abrió con tres; Beto agrega Látex; Ana confirma la lista de cuatro, quita Penicilina y deshace.
  guarda "$BETO" "$(pon alergias '{AINE,Penicilina,Sulfas,Látex}' '["AINE", "Penicilina", "Sulfas"]')" >/dev/null
  VISTO='["AINE", "Penicilina", "Sulfas", "Látex"]'
  guarda "$ANA" "$(pon alergias '{AINE,Látex,Sulfas}' "$VISTO" "$K" "'{AINE,Penicilina,Sulfas,Látex}'")" >/dev/null
  a_la_vez "$BETO" "$(pon alergias '{AINE,Sulfas,Látex,Otra}' '["AINE", "Sulfas", "Látex"]')" "$ANA" "$(deshaz alergias "$K")"
  es "Ana quita Penicilina y deshace mientras Beto agrega Otra: vuelve a su lugar y lo de Beto sigue" \
    "$(hay alergias)" '["AINE", "Penicilina", "Sulfas", "Látex", "Otra"]'
  K="$(clave)"
  a_la_vez "$BETO" "$(pon cronicas '{diabetes}')" "$ANA" "$(pon cronicas '{diabetes}' null "$K")"
  dice "las dos anotan diabetes a la vez: a la segunda no se le ofrece deshacer" "$SEGUNDA" '"cambio": false'
  dice "ni la base se lo deja" "$(pide "$ANA" "$(deshaz cronicas "$K")")" 'también lo anotó'
  es "y diabetes se queda" "$(hay cronicas)" '["diabetes"]'
  K="$(clave)"
  a_la_vez "$BETO" "$(pon anticoagulante '{Apixabán}')" "$ANA" "$(pon anticoagulante '{Apixabán}' null "$K")"
  dice "las dos ponen Apixabán a la vez: tampoco" "$SEGUNDA" '"cambio": false'
  es "y se queda" "$(hay anticoagulante)" '["Apixabán"]'
done
# Apagado, lo que Ana no alcanzó a ver de Beto tampoco se pisa ni se borra.
nuevo
a_la_vez "$BETO" "$(pon anticoagulante '{Apixabán}')" "$ANA" "$(pon anticoagulante '{}')"
dice "apagado, Apixabán y «No» a la vez: a Ana se le dice" "$SEGUNDA" 'PT409'
es "y se queda" "$(hay anticoagulante)" '["Apixabán"]'
a_la_vez "$BETO" "$(pon alergias '{Penicilina}')" "$ANA" "$(pon alergias '{}')"
dice "apagado, Penicilina y «Ninguna» a la vez: a Ana se le dice" "$SEGUNDA" 'PT409'
es "y se queda" "$(hay alergias)" '["Penicilina"]'
a_la_vez "$BETO" "$(pon cronicas '{diabetes}')" "$ANA" "app.fn_contestar_antecedente('$E', 'cronicas', '{}')"
dice "apagado, diabetes y «Ninguna» de la versión vieja a la vez: también" "$SEGUNDA" 'PT409'
es "y se queda" "$(hay cronicas)" '["diabetes"]'
# Ana lo cambia viéndolo: «Deshacer» regresa el de Beto, no «No toma» ni «Sin preguntar».
K="$(clave)"
guarda "$ANA" "$(pon anticoagulante '{Warfarina}' '["Apixabán"]' "$K")" >/dev/null
guarda "$ANA" "$(deshaz anticoagulante "$K")" >/dev/null
es "y al deshacer vuelve el de Beto" "$(hay anticoagulante)" '["Apixabán"]'
q -c "select app.proteger_guardados('$SA', 'piso', true)" >/dev/null

nuevo
DE_ANA="$E"
CLAVE="$(clave)"
nuevo "$CARLA"
DE_CARLA="$E"
E="$DE_ANA"; PRIMERO="$(pon alergias '{Penicilina}' null "$CLAVE")"
E="$DE_CARLA"; SEGUNDO="$(pon alergias '{Látex}' null "$CLAVE")"
a_la_vez "$ANA" "$PRIMERO" "$CARLA" "$SEGUNDO"
E="$DE_ANA"; es "dos hospitales a la vez con la misma clave: el de Ana" "$(hay alergias)" '["Penicilina"]'
dice "Carla no toca al paciente de Ana" "$(pide "$CARLA" "$(pon alergias '{Sulfas}')")" 'P0002'
E="$DE_CARLA"; es "y el de Carla" "$(hay alergias)" '["Látex"]'
q -c "select app.proteger_guardados('$SA', 'piso', false)" >/dev/null
E="$DE_ANA"; PRIMERO="$(pon alergias '{Sulfas}')"
E="$DE_CARLA"; SEGUNDO="$(pon alergias '{AINE}')"
a_la_vez "$ANA" "$PRIMERO" "$CARLA" "$SEGUNDO"
E="$DE_ANA"; es "apagado en uno y encendido en otro, a la vez: el de Ana suma lo suyo" "$(hay alergias)" '["Penicilina", "Sulfas"]'
E="$DE_CARLA"; es "y el de Carla lo suyo" "$(hay alergias)" '["Látex", "AINE"]'

exit $fallas
