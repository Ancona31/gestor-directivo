#!/usr/bin/env bash
# Una cama, un paciente; el egreso, el «Deshacer» y la cama liberada son los que la persona nombró (1359).
# Dos conexiones de verdad, como `authenticated`; dos hospitales con las mismas camas; todo se corre con la protección de
# guardados apagada y encendida, y con las llamadas de la versión anterior (sin los datos nuevos).
# Uso: BD_LOCAL=<base> supabase/tests/1359_cama_y_egreso_seguros.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA JEFA P_ANA P_BETO P_CARLA P_JEFA <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 12)")"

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
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$CARLA', '$JEFA')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

# La unidad vive donde ahora es mediodía: el corte de las 07:00 no cae a media prueba. Es una zona fija fuera de las de
# México: la regla (1352) se apaga solo para este alta.
q <<SQL >/dev/null
begin;
alter table public.unidades disable trigger zona_de_mexico;
insert into public.unidades (id, nombre, zona_horaria)
  select x.id, x.nombre, 'Etc/GMT' || to_char(extract(hour from now() at time zone 'UTC')::int - 12, 'FMSG99')
    from (values ('$UA'::uuid, 'Hospital camas A'), ('$UB', 'Hospital camas B')) x (id, nombre);
alter table public.unidades enable trigger zona_de_mexico;
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into public.camas (unidad_id, servicio_id, identificador)
  select u, s, 'S' || n from (values ('$UA'::uuid, '$SA'::uuid), ('$UB', '$SB')) x (u, s), generate_series(1, 60) n;
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true), ('$JEFA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia', null), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio', null),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina', null), ('$P_JEFA', '$UA', '$SA', 'jefe', 'Jefa Ficticia', '$JEFA');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$P_ANA', '$UA', '$SA', 'R2'), ('$P_BETO', '$UA', '$SA', 'R3'), ('$P_CARLA', '$UB', '$SB', 'R1');
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BETO', '$SA', '$UA', 'personal', '$P_BETO', true, false, 'pin', true),
  ('$CARLA', '$SB', '$UB', 'personal', '$P_CARLA', true, false, 'pin', true);
commit;
SQL

como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
pide() { { como "$1"; echo "select $2;"; } | q 2>&1 || true; } # contesta la respuesta o el rechazo
a_la_vez() { # persona guardado persona guardado → PRIMERA y SEGUNDA: lo que se le contestó a cada una
  { como "$1"; echo "begin; select $2; select pg_sleep(0.6); commit;"; } | PGAPPNAME="cama-$SA" q >"$TMP/primera" 2>&1 &
  local primero=$! i
  for i in $(seq 60); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'cama-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  SEGUNDA="$(pide "$3" "$4")"
  wait "$primero" || true
  PRIMERA="$(cat "$TMP/primera")"
}
N=0
nuevo() { # persona cama → E
  N=$((N + 1))
  E="$(pide "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '94120000$(printf %02d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_cama => '$2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false, p_sin_alergias_conocidas => true,
    p_comorbilidades => '{}', p_anticoagulante => false) ->> 'estancia_id'")"
  [[ "$E" =~ ^[0-9a-f-]{36}$ ]] || { echo "  ✗ no ingresó: $E"; exit 1; }
}
de() { q -c "select coalesce(($1)::text, 'nada') from public.estancias where id = '$E'"; }
foto() { q -c "select md5(e::text) || (select coalesce(string_agg(s::text, ''), '') from public.salidas_de_unidad s where s.estancia_id = e.id) from public.estancias e where id = '$E'"; }
es() { # qué, lo que hay, lo esperado
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: «$2», no «$3»"; fallas=1; fi
}
dice() { # qué, texto, patrón
  if grep -qE "$3" <<<"$2"; then echo "  ✓ $1"; else echo "  ✗ $1: $2"; fallas=1; fi
}
cama() { echo "app.fn_cambiar_cama('$E', '$1'${2:+, p_de_otro_servicio => $2})"; } # cama [lo que veía: ¿de otro servicio?]
pasa() { echo "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Neumonía', false, '$1')"; }
regresa() { echo "app.fn_regresa_ortopedia('$E', '$1')"; }
libres() { pide "$1" "app.camas_libres('$2') ? '$3'"; }
alta() { echo "app.fn_egresar_censo('$E', '${1:-alta}', '${2:-propios_medios}', null, 'resueltos'${3:+, p_destino => '$3'}${4:+, p_egreso_en => '$4'})"; }
deshaz() { echo "app.fn_deshacer_egreso('$E', '${2:-Deshecho desde el aviso del egreso}'${1:+, p_egreso => '$1'})"; } # [cuál] [motivo]
confirma() { echo "app.fn_deshacer_egreso('$E', nullif('${2:-}', ''), '$1', p_de_otra_persona => true)"; } # cuál [motivo]
como_se_regresa() { pide "$1" "coalesce((select x ->> 'deshacer' from jsonb_array_elements(app.egresos_de_hoy() -> 'egresos') x where x ->> 'estancia_id' = '$E'), 'nada')"; }
egreso() { de "to_jsonb(egreso_capturado_en) #>> '{}'"; } # como la contesta la base
sale() { echo "app.fn_sale_de_unidad('$E', 'Hospital General', 'estudio', p_guarda_cama => ${1:-true}${2:+, p_cama => '$2'})"; }
libera() { echo "app.fn_liberar_cama_fuera('$E'${1:+, p_cama => '$1'}${2:+, p_clave_idempotencia => '$2'})"; }

B=0 # la cama que sigue: cada caso usa las suyas
otra() { B=$((B + 1)); echo "S$B"; }

for protegida in false true; do
  $protegida && modo="encendida" || modo="apagada"
  B=0
  q -c "select app.proteger_guardados('$SA', 'piso', $protegida), app.proteger_guardados('$SB', 'piso', $protegida)" >/dev/null
  echo "Protección $modo"

  echo " 1 · Una cama, un paciente"
  B=1; C1=S1 C2=S2 C3=S3
  nuevo "$ANA" $C1
  pide "$ANA" "$(pasa MI-4)" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$BETO" "$(cama $C2)")"
  dice "pantalla de antes, ya en otro servicio: no se le pone una cama de aquí" "$R" 'P0001.*Medicina interna, en la cama MI-4'
  dice "y dice quién lo pasó" "$R" 'cambió R2 Ana Ficticia a las [0-9]{2}:[0-9]{2}'
  R="$(pide "$BETO" "$(cama FUERA-9 false)")"
  dice "la pantalla dice que lo veía aquí: tampoco una cama fuera del catálogo" "$R" 'P0001.*Regresa a Ortopedia'
  R="$(pide "$BETO" "$(cama '' false)")"
  dice "ni se le borra la suya" "$R" 'P0001'
  es "no cambió nada" "$(foto)" "$ANTES"
  es "la cama sigue libre" "$(libres "$ANA" "$SA" $C2)" t
  pide "$BETO" "$(cama MI-5)" >/dev/null
  es "sin aviso falso: otra cama de Medicina interna se anota, también en la versión anterior" "$(de cama)" MI-5
  pide "$BETO" "$(cama $C3 true)" >/dev/null
  es "la cama de ellos puede llamarse como una de aquí" "$(de "cama || ' ' || cama_ajena")" "$C3 true"
  es "y la de aquí no se ocupa" "$(libres "$ANA" "$SA" $C3)" t
  pide "$ANA" "$(regresa $C1)" >/dev/null
  R="$(pide "$BETO" "$(cama MI-7 true)")"
  dice "ya regresó: no se le anota una cama de allá" "$R" "P0001.*ya regresó a este servicio y está en la $C1"
  es "y sigue en la suya" "$(de "cama || ' ' || cama_ajena")" "$C1 false"

  dice "su propia cama de aquí no se anota como de Medicina interna: seguiría ocupada sin contar" "$(pide "$ANA" "$(pasa $C1)")" 'es su cama de este servicio'
  es "sigue igual" "$(de "cama || ' ' || cama_ajena") $(libres "$ANA" "$SA" $C1)" "$C1 false f"

  nuevo "$ANA" S4
  a_la_vez "$ANA" "$(pasa MI-6)" "$BETO" "$(cama S5)"
  dice "a la vez, Ana lo pasa y Beto le pone cama de aquí: a Beto se le dice" "$SEGUNDA" 'P0001.*en la cama MI-6'
  es "y queda en la de Medicina interna" "$(de "cama || ' ' || cama_ajena")" "MI-6 true"
  nuevo "$ANA" S6
  a_la_vez "$BETO" "$(cama S7)" "$ANA" "$(pasa MI-8)"
  es "al revés, Beto primero: pasa a Medicina interna y la S7 queda libre" \
    "$(de "cama || ' ' || cama_ajena") $(libres "$ANA" "$SA" S7)" "MI-8 true t"
  nuevo "$ANA" S8; X="$E"
  nuevo "$ANA" S9
  a_la_vez "$ANA" "$(cama S10)" "$BETO" "app.fn_cambiar_cama('$X', 'S10')"
  dice "dos pacientes a la misma cama a la vez: el segundo recibe con quién" "$SEGUNDA" 'cama_ocupada'
  nuevo "$CARLA" $C2
  es "el vecino usa la misma $C2 en su hospital" "$(de cama)" "$C2"
  dice "y Beto no puede moverle la cama" "$(pide "$BETO" "$(cama S11)")" 'P0002'

  echo " Camas que ya estaban con dos pacientes"
  nuevo "$ANA" S12; UNO="$E"
  nuevo "$ANA" S13; DOS="$E"
  pide "$ANA" "$(pasa MI-12)" >/dev/null
  q -c "update public.estancias set cama = 'S12' where id = '$DOS'" # como la dejó la versión anterior
  VECINO_ANTES="$(q -c "select count(*) from public.camas_por_aclarar where servicio_id = '$SB'" 2>&1 || true)"
  pide_dueno() { q -c "$1" 2>&1 || true; }
  pide_dueno "select app.apuntar_camas_por_aclarar()" >/dev/null
  es "la migración no mueve a nadie" \
    "$(q -c "select string_agg(cama, ' ') from public.estancias where id in ('$UNO', '$DOS')")" "S12 S12"
  es "el censo trae a los dos y dice cuál está por aclarar" \
    "$(pide "$BETO" "(select count(*) from jsonb_array_elements(c -> 'pacientes') p where p ->> 'cama' = 'S12') || ' ' ||
       (c -> 'camas_por_aclarar' ? '$DOS') || ' ' || (c -> 'camas_por_aclarar' ? '$UNO') from app.censo_del_dia() c")" "2 true false"
  es "el vecino no la ve" "$(pide "$CARLA" "(app.censo_del_dia() -> 'camas_por_aclarar') ? '$DOS'")" f
  es "ni se le apuntó nada" "$(pide_dueno "select count(*) from public.camas_por_aclarar where servicio_id = '$SB'")" "$VECINO_ANTES"
  E="$UNO"; pide "$BETO" "$(cama S14 false)" >/dev/null
  es "se corrige cambiando de cama a uno" "$(de cama)" S14
  es "la S12 no se ofrece: sigue ahí el otro" "$(libres "$ANA" "$SA" S12)" f
  dice "ni entra nadie más: no se repite" "$(pide "$ANA" "$(cama S12 false)")" 'cama_ocupada'
  E="$DOS"; pide "$BETO" "$(cama MI-13 true)" >/dev/null
  es "y al anotar la verdadera del otro, la S12 queda libre" "$(de cama) $(libres "$ANA" "$SA" S12)" "MI-13 t"

  echo " 2 · El egreso dice lo que quedó"
  nuevo "$ANA" S15
  R="$(pide "$ANA" "$(alta traslado propios_medios 'Hospital Dos')")"
  dice "Ana egresa" "$R" '"repetido": false'
  ANTES="$(foto)"
  dice "Ana repite lo mismo: contesta bien" "$(pide "$ANA" "$(alta traslado propios_medios 'Hospital Dos')")" '"repetido": true'
  R="$(pide "$BETO" "$(alta traslado propios_medios 'Hospital Tres')")"
  dice "Beto, a otro destino: no se le dice egresado" "$R" 'P0001.*Ya estaba egresado.*Hospital Dos.*no se guardó'
  dice "y se le dice quién y cuándo" "$R" 'registró R2 Ana Ficticia a las [0-9]{2}:[0-9]{2}'
  dice "Beto, con los mismos datos: tampoco es suyo" "$(pide "$BETO" "$(alta traslado propios_medios 'Hospital Dos')")" 'Ya estaba egresado'
  dice "Ana, con otro dato: no se le dice que se guardó" "$(pide "$ANA" "$(alta traslado ambulancia 'Hospital Dos')")" 'Lo registraste tú'
  dice "Ana lo repite con otra hora: se le contesta la que quedó" \
    "$(pide "$ANA" "$(alta traslado propios_medios 'Hospital Dos' "$(q -c "select now() - interval '1 minute'")")")" \
    "\"egreso_en\": \"$(de "to_jsonb(egreso_en) #>> '{}'" | sed 's/[+]/[+]/')\""
  es "y nada cambió" "$(foto)" "$ANTES"
  nuevo "$ANA" S16
  cs() { echo "app.fn_egresar_cambio_servicio('$E', '$1', '$2', 'resueltos')"; }
  pide "$ANA" "$(cs 'Medicina interna' MI1)" >/dev/null
  dice "cambio de servicio: Beto manda otro y se le dice el que quedó" "$(pide "$BETO" "$(cs 'Cirugía general' CG9)")" 'Medicina interna, cama MI1'
  dice "Ana, lo mismo: contesta bien" "$(pide "$ANA" "$(cs 'Medicina interna' MI1)")" '"repetido": true'
  dice "Ana, otra cama allá: no se guardó y se le dice" "$(pide "$ANA" "$(cs 'Medicina interna' MI2)")" 'Ya estaba egresado.*cama MI1'
  nuevo "$ANA" S17
  a_la_vez "$ANA" "$(alta)" "$BETO" "$(alta)"
  dice "los dos a la vez: Ana egresa" "$PRIMERA" '"repetido": false'
  dice "y a Beto se le dice que fue Ana" "$SEGUNDA" 'Ya estaba egresado: alta a su casa.*Ana Ficticia'
  nuevo "$ANA" S18
  a_la_vez "$ANA" "$(alta)" "$ANA" "$(alta)"
  dice "doble toque a la vez: las dos contestan bien" "$SEGUNDA" '"repetido": true'

  echo " 3 · «Deshacer» deshace ese egreso"
  ANTES="$(foto)"
  dice "Beto, sin confirmar: no regresa a quien egresó Ana, y se le dice quién y cuándo" "$(pide "$BETO" "$(deshaz)")" \
    'P0001.*otra persona.*Lo registró R2 Ana Ficticia a las [0-9]{2}:[0-9]{2}'
  dice "ni diciendo cuál" "$(pide "$BETO" "$(deshaz "$(egreso)")")" 'P0001.*otra persona.*Ana Ficticia'
  dice "ni confirmando sin decir cuál" "$(pide "$BETO" "app.fn_deshacer_egreso('$E', p_de_otra_persona => true)")" 'P0001.*otra persona'
  dice "la jefa, igual: se confirma" "$(pide "$JEFA" "$(deshaz "$(egreso)")")" 'P0001.*otra persona'
  dice "el vecino no, aunque confirme" "$(pide "$CARLA" "$(confirma "$(egreso)")")" 'P0002'
  es "sigue egresado, igual" "$(foto)" "$ANTES"
  es "«Egresos de hoy»: a Ana de un toque; a Beto y a la jefa, confirmando; el vecino no lo ve" \
    "$(como_se_regresa "$ANA") $(como_se_regresa "$BETO") $(como_se_regresa "$JEFA") $(como_se_regresa "$CARLA")" \
    "directo confirmar confirmar nada"
  VIEJO="$(egreso)"
  pide "$ANA" "$(deshaz "$VIEJO")" >/dev/null
  es "Ana sí deshace el suyo" "$(de egreso_en)" nada
  R="$(pide "$ANA" "$(deshaz "$VIEJO")")"
  dice "otra vez: ya volvió al censo, y lo dice" "$R" 'volvió al censo. Lo deshiciste tú a las'
  pide "$BETO" "$(alta traslado ambulancia 'Hospital Dos')" >/dev/null
  ANTES="$(foto)"
  dice "hay uno nuevo de Beto: el «Deshacer» viejo no lo toca" "$(pide "$ANA" "$(deshaz "$VIEJO")")" 'otro egreso.*traslado.*Beto Ficticio'
  dice "ni confirmando: el que vio ya no es" "$(pide "$ANA" "$(confirma "$VIEJO")")" 'otro egreso.*traslado.*Beto Ficticio'
  dice "tampoco desde la versión anterior" "$(pide "$ANA" "$(deshaz)")" 'otra persona.*Beto Ficticio'
  dice "ni la jefa si no dice cuál" "$(pide "$JEFA" "$(deshaz)")" 'otra persona'
  dice "ni si nombra el viejo" "$(pide "$JEFA" "$(confirma "$VIEJO")")" 'otro egreso'
  dice "ni el vecino" "$(pide "$CARLA" "$(deshaz "$(egreso)")")" 'P0002'
  es "y nada cambió" "$(foto)" "$ANTES"
  VIEJO="$(egreso)"
  pide "$BETO" "$(deshaz)" >/dev/null
  es "el propio, sin confirmar, se deshace también desde la versión anterior" "$(de egreso_en)" nada
  pide "$BETO" "$(alta)" >/dev/null
  dice "nuevo egreso de la misma persona: su aviso viejo no lo deshace" "$(pide "$BETO" "$(deshaz "$VIEJO")")" 'otro egreso.*registraste tú'
  VIEJO="$(egreso)"
  a_la_vez "$BETO" "$(deshaz "$VIEJO")" "$BETO" "$(deshaz "$VIEJO")"
  dice "dos «Deshacer» a la vez: uno deshace y el otro lo dice" "$SEGUNDA" 'volvió al censo'
  pide "$BETO" "$(alta)" >/dev/null
  pide "$JEFA" "$(confirma "$(egreso)")" >/dev/null
  es "la jefa sí, confirmando" "$(de egreso_en)" nada

  # Lo que cierra el egreso: un pendiente, un prioritario del jefe y una serie con su vuelta.
  nuevo "$ANA" S30; CON="$E"
  P="$(pide "$ANA" "(app.fn_crear_pendiente('$E', 'interconsulta')).id")"
  PR="$(pide "$ANA" "(app.fn_crear_pendiente('$E', 'rx_control')).id")"
  pide "$JEFA" "app.fn_prioridad_marcar('$PR')" >/dev/null
  pide "$ANA" "app.fn_serie_crear('$E', 'curacion')" >/dev/null
  vivo() { q -c "select (select string_agg(tipo::text, ',' order by tipo::text) from public.pendientes where estancia_id = '$CON' and estado = 'abierto')
      || ' · ' || (select count(*) from public.pendiente_series where estancia_id = '$CON' and estado = 'activa')
      || ' · ' || (select count(*) from public.pendiente_prioridades r join public.pendientes x on x.id = r.pendiente_id and x.estado = 'abierto'
                    where r.estancia_id = '$CON' and r.retirada_en is null) || ' · ' || cama from public.estancias where id = '$CON'"; }
  sale_con_todo() { echo "app.fn_egresar_censo('$E', 'traslado', 'propios_medios', p_destino => 'Hospital Dos', p_pendientes => 'no_aplican')"; }
  ANTES="$(vivo)"
  pide "$ANA" "$(sale_con_todo)" >/dev/null
  es "al egresar se cierra todo" "$(vivo)" ""
  VIEJO="$(egreso)"
  a_la_vez "$BETO" "$(confirma "$VIEJO")" "$JEFA" "$(confirma "$VIEJO")"
  dice "cualquiera, confirmando: Beto regresa al de Ana" "$PRIMERA" "$E"
  dice "a la vez la jefa: no lo deshace dos veces y se le dice que fue Beto" "$SEGUNDA" 'volvió al censo. Lo deshizo R3 Beto Ficticio a las'
  es "queda anotado una vez, a nombre de Beto" \
    "$(q -c "select count(*) || ' ' || min(personal_declarado_id::text) from public.estancia_egresos_deshechos where estancia_id = '$E'")" "1 $P_BETO"
  es "y volvió todo: pendientes, serie, prioritario y cama" "$(vivo)" "$ANTES"

  a_la_vez "$ANA" "$(sale_con_todo)" "$BETO" "$(confirma "$VIEJO")"
  dice "otro egreso en medio: el que confirmó Beto ya no es, y se le dice el de ahora" "$SEGUNDA" 'otro egreso.*Ana Ficticia'
  es "sigue egresado" "$(de egreso_tipo)" traslado
  nuevo "$BETO" S30; OTRO="$E"; E="$CON"
  pide "$BETO" "$(confirma "$(egreso)")" >/dev/null
  es "su cama ya la ocupa otro: a ese no se le mueve y él queda en espera" \
    "$(de "coalesce(cama, 'sin cama') || ' ' || (egreso_en is null)") $(q -c "select cama from public.estancias where id = '$OTRO'")" "sin cama true S30"

  nuevo "$ANA" S19
  pide "$ANA" "$(alta)" >/dev/null
  NSS="$(q -c "select p.nss from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = '$E'")"
  VIEJO="$(egreso)"; ANTES="$(foto)"
  pide "$BETO" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias', p_nss => '$NSS', p_agregado => '1M2000OR',
    p_diagnostico_cie10 => 'T14.2', p_cama => 'S28', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false,
    p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false) ->> 'estancia_id'" >/dev/null
  dice "volvió a ingresar: su egreso anterior no se toca, y se dice dónde está" "$(pide "$BETO" "$(confirma "$VIEJO")")" 'volvió a ingresar y está en la cama S28'
  es "y sigue igual" "$(foto)" "$ANTES"

  # Pasado el corte: egresado hoy antes de las 07:00 (ahora es mediodía).
  nuevo "$ANA" S29
  pide "$ANA" "$(alta)" >/dev/null
  q -c "set session_replication_role = replica;
        update public.estancias set ingreso_en = now() - interval '7 hours', egreso_en = now() - interval '6 hours',
               egreso_capturado_en = now() - interval '6 hours' where id = '$E'"
  ANTES="$(foto)"
  dice "pasado el corte: Beto no, aunque confirme" "$(pide "$BETO" "$(confirma "$(egreso)")")" '42501.*solo el jefe'
  dice "ni quien lo egresó" "$(pide "$ANA" "$(deshaz "$(egreso)")")" '42501.*solo el jefe'
  dice "la jefa, sin motivo: se le pide" "$(pide "$JEFA" "$(confirma "$(egreso)")")" '22023.*motivo'
  dice "con motivo y sin confirmar: se le dice de quién es" "$(pide "$JEFA" "$(deshaz "$(egreso)" 'No se fue')")" 'P0001.*otra persona.*Ana Ficticia'
  es "nada cambió" "$(foto)" "$ANTES"
  es "«Egresos de hoy» va desde el último corte (1431): ya no sale a nadie" "$(como_se_regresa "$ANA") $(como_se_regresa "$BETO") $(como_se_regresa "$JEFA")" "nada nada nada"
  pide "$JEFA" "$(confirma "$(egreso)" 'No se fue')" >/dev/null
  es "con motivo y confirmado, sí" "$(de "(egreso_en is null)::text || ' ' || cama")" "true S29"

  echo " 4 · Se libera la cama que se nombró"
  nuevo "$ANA" S20
  pide "$ANA" "$(sale)" >/dev/null
  pide "$BETO" "$(cama S21 false)" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(libera S20)")"
  dice "ya está en la S21: no se libera ninguna, y lo dice" "$R" 'P0001.*ya está en la S21. Lo cambió R3 Beto Ficticio'
  dice "la versión anterior, que no dice cuál: tampoco" "$(pide "$ANA" "$(libera)")" 'P0001.*ya está en la S21'
  dice "ni el vecino" "$(pide "$CARLA" "$(libera S21)")" 'P0002'
  es "nada cambió" "$(foto)" "$ANTES"
  K="$(q -c 'select gen_random_uuid()')"
  pide "$ANA" "$(libera s21 "$K")" >/dev/null
  es "la que tiene, sí" "$(de cama)" nada
  dice "repetir con su clave contesta bien" "$(pide "$ANA" "$(libera S21 "$K")")" '"repetida": true'
  nuevo "$ANA" S22
  pide "$ANA" "$(sale)" >/dev/null
  pide "$ANA" "$(cama S23)" >/dev/null
  pide "$ANA" "$(libera)" >/dev/null
  es "una persona sola, en la versión anterior, no ve aviso falso" "$(de cama)" nada
  nuevo "$ANA" S24
  pide "$ANA" "$(sale)" >/dev/null
  a_la_vez "$BETO" "$(cama S25)" "$ANA" "$(libera S24)"
  dice "a la vez con el cambio de cama: se dice" "$SEGUNDA" 'ya está en la S25'
  es "y conserva la S25" "$(de cama)" S25
  nuevo "$ANA" S26
  pide "$BETO" "$(cama S27)" >/dev/null
  dice "al salir de la unidad, igual" "$(pide "$ANA" "$(sale false S26)")" 'P0001.*ya está en la S27'
  es "sin anotar la salida ni perder la cama" "$(de "cama || (select count(*) from public.salidas_de_unidad s where s.estancia_id = estancias.id)")" S270
  pide "$ANA" "$(sale true S26)" >/dev/null
  es "si la cama se guarda, la salida se anota" "$(de "cama || (select count(*) from public.salidas_de_unidad s where s.estancia_id = estancias.id)")" S271

  # Las camas quedan libres para la siguiente vuelta.
  q -c "set session_replication_role = replica; update public.estancias set cama = null where servicio_id in ('$SA', '$SB')"
done
exit $fallas
