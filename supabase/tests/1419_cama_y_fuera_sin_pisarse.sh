#!/usr/bin/env bash
# La cama, «Liberar y usar», dónde espera cama, salir de la unidad, el estado y grave, con lo que se veía al abrir (1419): encendida, si otra
# persona cambió lo mismo se dice qué hay, quién y cuándo, igual que apagada; «Deshacer» regresa solo lo suyo.
# Dos conexiones de verdad, como `authenticated`; dos hospitales con las mismas camas y la misma clave; y las llamadas de la
# versión anterior, con sus argumentos exactos.
# Uso: BD_LOCAL=<base> supabase/tests/1419_cama_y_fuera_sin_pisarse.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA JEFA P_ANA P_BETO P_CARLA P_JEFA P_BASE1 P_BASE2 <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 14)")"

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
    from (values ('$UA'::uuid, 'Hospital lo visto A'), ('$UB', 'Hospital lo visto B')) x (id, nombre);
alter table public.unidades enable trigger zona_de_mexico;
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into public.camas (unidad_id, servicio_id, identificador)
  select u, s, 'S' || n from (values ('$UA'::uuid, '$SA'::uuid), ('$UB', '$SB')) x (u, s), generate_series(1, 90) n;
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true), ('$JEFA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia', null), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio', null),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina', null), ('$P_JEFA', '$UA', '$SA', 'jefe', 'Jefa Ficticia', '$JEFA');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_BASE1', '$UA', '$SA', 'medico_base', 'Dra. Base Uno'), ('$P_BASE2', '$UA', '$SA', 'medico_base', 'Dr. Base Dos');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, orden_rol, matricula) values ('$P_BASE1', '$UA', '$SA', 1, '14190001'), ('$P_BASE2', '$UA', '$SA', 2, '14190002');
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
  { como "$1"; echo "begin; select $2; select pg_sleep(0.6); commit;"; } | PGAPPNAME="visto-$SA" q >"$TMP/primera" 2>&1 &
  local primero=$! i
  for i in $(seq 60); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'visto-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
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
    p_nss => '9431000$(printf %03d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_cama => nullif('${2:-}', ''),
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
uuid() { cat /proc/sys/kernel/random/uuid; }
vio() { # cama [ajena]: como se veía al abrir
  echo "p_visto => '{\"cama\": {\"cama\": $([[ -n "$1" ]] && echo "\"$1\"" || echo null), \"ajena\": ${2:-false}}}'"
}
cama() { echo "app.fn_cambiar_cama('${4:-$E}', '$1', p_de_otro_servicio => false, $(vio "$2"), p_clave => '${3:-$(uuid)}')"; } # cama vista [clave] [paciente]
vieja() { echo "app.fn_cambiar_cama('$E', '$1', p_de_otro_servicio => false)"; } # la versión anterior
usa() { echo "app.fn_usar_cama_apartada('$1', '$2', '$3', $(vio "$4"), p_clave => '${5:-$(uuid)}')"; } # paciente, de quién, cama, vista [clave]
deshaz() { echo "app.fn_deshacer_en_censo('$E', '$1', '${2:-$(uuid)}')"; }
sale() { echo "app.fn_sale_de_unidad('$E', 'Hospital General', 'estudio', p_guarda_cama => $1, p_cama => '$2', $(vio "$2"), p_clave_idempotencia => gen_random_uuid())"; }
libera() { echo "app.fn_liberar_cama_fuera('$E', gen_random_uuid(), '$1', $(vio "$1"))"; }
regresa() { echo "app.fn_regreso_a_unidad('$E', null, gen_random_uuid(), '$1', false, $(vio '')) "; } # a qué cama; se veía sin cama
pasa() { echo "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Neumonía', false, '$1')"; }
abierta() { q -c "select to_jsonb(desde) #>> '{}' from public.esperas_de_cama where estancia_id = '$E' and hasta is null"; }
espera() { # lugar detalle desde, y lo que se veía: lugar detalle desde
  echo "app.fn_espera_cama('$E', nullif('$2', ''), $3, false, '$1', '{\"donde\": {\"lugar\": \"$4\", \"detalle\": $([[ -n "$5" ]] && echo "\"$5\"" || echo null)}, \"desde\": \"$6\"}', '${7:-$(uuid)}')"
}
donde() { q -c "select lugar || ' ' || coalesce(detalle, '-') from public.esperas_de_cama where estancia_id = '$E' and hasta is null"; }
estado() { # estado motivo, y lo que se veía: estado motivo [deshace]
  echo "app.fn_cambiar_estado('$E', '$1', '$2', p_visto => '{\"estado\": {\"estado\": \"$3\", \"motivo\": $([[ -n "$4" ]] && echo "\"$4\"" || echo null)}, \"deshace\": ${5:-false}}')"
}
foto() { # el paciente, sus salidas, sus esperas y el turno del rol, sin versiones ni horas de guardado
  q -c "select md5((to_jsonb(e) - '{version,actualizado_en}'::text[])::text) ||
          md5((select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]') from public.salidas_de_unidad s where s.estancia_id = e.id)::text) ||
          md5((select coalesce(jsonb_agg(to_jsonb(w) - '{actualizado_en,actualizado_por}'::text[] order by w.id), '[]')
                 from public.esperas_de_cama w where w.estancia_id = e.id)::text) ||
          coalesce((select concat(r.ultimo_orden, '/', r.ultimo_personal_id) from public.rol_tratante r where r.servicio_id = e.servicio_id), '-')
          from public.estancias e where e.id = '${1:-$E}'"
}

for protegida in false true; do
  $protegida && modo="encendida" || modo="apagada"
  q -c "select app.proteger_guardados('$SA', 'piso', $protegida), app.proteger_guardados('$SB', 'piso', $protegida)" >/dev/null
  echo "Protección $modo"

  echo " Una persona sola"
  nuevo "$ANA" S1
  K="$(uuid)"
  R="$(pide "$ANA" "$(cama S2 S1 "$K")")"
  dice "guarda" "$R" '"cambio": true.*"cama": "S2"|"cama": "S2".*"cambio": true'
  dice "repetir por mala señal contesta lo mismo" "$(pide "$ANA" "$(cama S2 S1 "$K")")" '"repetido": true'
  R="$(pide "$ANA" "$(cama S3 S1)")"
  dice "otra vez, con la pantalla de antes de su propio cambio: sin aviso" "$R" '"cama": "S3"'
  R="$(pide "$ANA" "$(cama S3 S3)")"
  dice "la misma cama: no cambió nada, no hay qué deshacer" "$R" '"cambio": false'
  K="$(uuid)"; ANTES="$(foto)"
  pide "$ANA" "$(cama S4 S3 "$K")" >/dev/null
  D="$(uuid)"
  dice "deshace" "$(pide "$ANA" "$(deshaz "$K" "$D")")" '"cama": "S3"'
  es "queda justo como estaba" "$(foto)" "$ANTES"
  dice "repetir el «Deshacer» por mala señal contesta lo mismo" "$(pide "$ANA" "$(deshaz "$K" "$D")")" '"repetido": true'
  K="$(uuid)"; ANTES="$(foto)"
  pide "$ANA" "$(cama '' S3 "$K")" >/dev/null
  dice "a esperar cama, y deshace" "$(pide "$ANA" "$(deshaz "$K")")" '"cama": "S3"'
  es "de regreso en su cama" "$(de cama)" S3

  echo " La primera cama trae médico tratante"
  nuevo "$ANA"
  q -c "update public.estancias set tratante_temporal = true where id = '$E'"
  K="$(uuid)"; ANTES="$(foto)"
  pide "$ANA" "$(cama S5 '' "$K")" >/dev/null
  es "el rol le dio uno" "$(de "medico_tratante_id is not null and not tratante_temporal")" true
  pide "$ANA" "$(deshaz "$K")" >/dev/null
  es "deshacer regresa la cama, la espera, el médico y el turno del rol" "$(foto)" "$ANTES"
  K="$(uuid)"
  pide "$ANA" "$(cama S5 '' "$K")" >/dev/null
  OTRO="$(q -c "select personal_id from public.medicos_base where servicio_id = '$SA' and personal_id is distinct from (select medico_tratante_id from public.estancias where id = '$E')")"
  pide "$JEFA" "app.fn_reasignar_medico_tratante('$E', '$OTRO')" >"$TMP/reasigna" 2>&1
  if [[ "$(de medico_tratante_id)" == "$OTRO" ]]; then
    ANTES="$(foto)"
    dice "si alguien ya le cambió el médico, no toca nada y lo dice" "$(pide "$ANA" "$(deshaz "$K")")" 'tratante.*Jefa Ficticia|Jefa Ficticia.*tratante'
    es "y sigue igual" "$(foto)" "$ANTES"
  else
    echo "  ✗ no se pudo reasignar: $(cat "$TMP/reasigna")"; fallas=1
  fi

  echo " Dos personas, la misma cama del paciente"
  nuevo "$ANA" S6
  KA="$(uuid)"; pide "$ANA" "$(cama S7 S6 "$KA")" >/dev/null
  R="$(pide "$BETO" "$(cama S8 S6)")"
  dice "no se guarda: dice qué hay y quién" "$R" 'PT409'
  dice "la S7, de Ana" "$R" '"cama": "S7".*Ana Ficticia|Ana Ficticia.*"cama": "S7"'
  es "sigue la de Ana" "$(de cama)" S7
  dice "si elige la suya, con lo que se le enseñó, se guarda" "$(pide "$BETO" "$(cama S8 S7)")" '"cama": "S8"'
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(deshaz "$KA")")"
  dice "«Deshacer» de Ana, después de Beto: dice que está en la S8 y quién" "$R" '"cama": "S8".*Beto Ficticio|Beto Ficticio.*"cama": "S8"'
  es "y no toca nada" "$(foto)" "$ANTES"
  pide "$BETO" "$(cama S7 S8)" >/dev/null
  dice "aunque Beto la haya vuelto a dejar en la S7: ya es decisión suya" "$(pide "$ANA" "$(deshaz "$KA")")" 'PT409'
  dice "Beto pone la que ya pusieron: no pregunta y no ofrece deshacer" "$(pide "$ANA" "$(cama S7 S6)")" '"cambio": false'

  KB="$(uuid)"; pide "$BETO" "$(cama S9 S7 "$KB")" >/dev/null
  dice "lo de otra persona no se deshace" "$(pide "$ANA" "$(deshaz "$KB")")" 'P0002'
  dice "el jefe sí" "$(pide "$JEFA" "$(deshaz "$KB")")" '"cama": "S7"'

  nuevo "$ANA" S55
  pide "$BETO" "app.fn_marcar_grave('$E', true, 'Sangrado')" >/dev/null
  q -c "select set_config('app.prealta_hasta', (now() - interval '1 minute')::text, true);
        update public.estancias set estado = 'prealta', estado_manual = true where id = '$E'; select app.avanzar_prealtas()" >/dev/null
  dice "Beto cambió otra cosa y la prealta avanzó sola: la cama se guarda sin preguntar" "$(pide "$ANA" "$(cama S56 S55)")" '"cama": "S56"'
  es "y lo de Beto sigue" "$(de "grave::text || ' ' || estado")" "true listo_para_alta"

  nuevo "$ANA" S10
  a_la_vez "$ANA" "$(cama S11 S10)" "$BETO" "$(cama S12 S10)"
  es "a la vez: queda la primera" "$(de cama)" S11
  dice "y a la segunda se le dice" "$SEGUNDA" 'PT409.*'

  nuevo "$ANA" S13
  pide "$ANA" "$(cama S14 S13)" >/dev/null
  dice "la versión anterior, sin lo visto, guarda como hoy" "$(pide "$BETO" "$(vieja S15)")" '"cama": "S15"'
  dice "y su «Deshacer» también" "$(pide "$BETO" "$(vieja S14)")" '"cama": "S14"'

  nuevo "$ANA" S16; X="$E"; K="$(uuid)"
  pide "$ANA" "$(cama S17 S16 "$K")" >/dev/null
  nuevo "$BETO" S16
  E="$X"; ANTES="$(foto)"
  dice "deshacer hacia una cama ya ocupada: dice por quién" "$(pide "$ANA" "$(deshaz "$K")")" 'cama_ocupada'
  es "y no mueve a nadie" "$(foto)" "$ANTES"

  nuevo "$ANA" S18; K="$(uuid)"
  pide "$ANA" "$(cama S19 S18 "$K")" >/dev/null
  pide "$BETO" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'resueltos')" >/dev/null
  R="$(pide "$ANA" "$(deshaz "$K")")"
  dice "ya egresó: ni «Deshacer» ni cama; dice quién" "$R" 'egresado'
  dice "con su nombre" "$R" 'Beto Ficticio'

  nuevo "$ANA" S20; K="$(uuid)"
  pide "$ANA" "$(cama S21 S20 "$K")" >/dev/null
  q -c "update privado.guardados_recibidos set creado_en = creado_en - interval '11 minutes' where clave = '$K'"
  dice "pasados 10 minutos ya no" "$(pide "$ANA" "$(deshaz "$K")")" 'P0001.*Ya pasó el tiempo'

  nuevo "$ANA" S22; K="$(uuid)"
  pide "$ANA" "$(cama '' S22 "$K")" >/dev/null
  pide "$BETO" "app.fn_espera_cama('$E', 'Pasillo 2', null, false, 'recuperacion')" >/dev/null
  R="$(pide "$ANA" "$(deshaz "$K")")"
  dice "lo dejó en espera y Beto anotó dónde: no lo borra" "$R" 'PT409'
  dice "y dice qué anotó" "$R" 'Pasillo 2'
  es "sigue" "$(donde)" "recuperacion Pasillo 2"

  nuevo "$ANA" S23
  pide "$ANA" "$(pasa MI-4)" >/dev/null
  R="$(pide "$BETO" "$(cama S24 S23)")"
  dice "ya pasó a otro servicio: la tarjeta dice con quién y en qué cama" "$R" 'PT409'
  dice "Medicina interna, MI-4" "$R" '"cama": "MI-4".*Medicina interna|Medicina interna.*"cama": "MI-4"'
  es "y no se le pone" "$(de cama)" MI-4

  echo " Liberar y usar"
  nuevo "$ANA" S30; F="$E"; pide "$ANA" "$(sale true S30)" >/dev/null
  nuevo "$ANA" S31; K="$(uuid)"
  ANTES="$(foto) $(foto "$F")"
  dice "cambian los dos" "$(pide "$ANA" "$(usa "$E" "$F" S30 S31 "$K")")" '"cama": "S30"'
  es "uno la usa y el otro sigue fuera, sin cama" "$(q -c "select string_agg(coalesce(cama, '-'), ' ' order by cama nulls last) from public.estancias where id in ('$E', '$F')")" "S30 -"
  dice "repetir por mala señal contesta lo mismo" "$(pide "$ANA" "$(usa "$E" "$F" S30 S31 "$K")")" '"repetido": true'
  dice "deshacer" "$(pide "$ANA" "$(deshaz "$K")")" '"cama": "S31"'
  es "regresa a los dos justo como estaban" "$(foto) $(foto "$F")" "$ANTES"
  K="$(uuid)"; pide "$ANA" "$(usa "$E" "$F" S30 S31 "$K")" >/dev/null
  pide "$BETO" "$(cama S32 '' "$(uuid)" "$F")" >/dev/null
  ANTES="$(foto) $(foto "$F")"
  R="$(pide "$ANA" "$(deshaz "$K")")"
  dice "si al otro ya le dieron cama: ninguno se mueve y dice cuál y quién" "$R" 'cama_de_fuera.*S32.*Beto|cama_de_fuera.*Beto.*S32|Beto.*cama_de_fuera.*S32|S32.*Beto.*cama_de_fuera'
  es "nada cambió" "$(foto) $(foto "$F")" "$ANTES"

  nuevo "$ANA" S33; F="$E"; pide "$ANA" "$(sale true S33)" >/dev/null
  pide "$BETO" "$(cama S34 S33 "$(uuid)" "$F")" >/dev/null
  nuevo "$ANA" S35; ANTES="$(foto) $(foto "$F")"
  R="$(pide "$ANA" "$(usa "$E" "$F" S33 S35)")"
  dice "ya no estaba apartada: dice dónde está y quién" "$R" 'P0001.*ya está en la S34.*R3 Beto Ficticio'
  es "y nadie se movió" "$(foto) $(foto "$F")" "$ANTES"
  pide "$BETO" "$(cama S36 S35)" >/dev/null
  ANTES="$(foto) $(foto "$F")"
  dice "al que la usa ya lo movió Beto: se le dice" "$(pide "$ANA" "$(usa "$E" "$F" S34 S35)")" 'PT409'
  es "y la apartada sigue apartada" "$(foto) $(foto "$F")" "$ANTES"
  nuevo "$ANA" S37; F="$E"; pide "$ANA" "$(sale true S37)" >/dev/null
  nuevo "$ANA" S38; G="$E"; nuevo "$ANA" S39
  a_la_vez "$ANA" "$(usa "$E" "$F" S37 S39)" "$BETO" "$(usa "$G" "$F" S37 S38)"
  dice "dos la quieren a la vez: a la segunda se le dice" "$SEGUNDA" 'P0001.*ya no está apartada'
  es "y su paciente sigue en la suya" "$(q -c "select cama from public.estancias where id = '$G'")" S38

  echo " Fuera de la unidad"
  nuevo "$ANA" S40; pide "$ANA" "$(sale true S40)" >/dev/null
  dice "segunda salida: dice quién la registró" "$(pide "$BETO" "$(sale true S40)")" 'P0001.*Ya está fuera.*registró R2 Ana Ficticia'
  pide "$BETO" "$(cama S41 S40)" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(libera S40)")"
  dice "liberar la S40 si Beto ya lo pasó a la S41: pregunta" "$R" 'PT409.*'
  es "sin cambios" "$(foto)" "$ANTES"
  R="$(pide "$ANA" "$(libera S41)")"
  dice "si elige liberar la S41, se libera" "$R" '"cama_liberada": "S41"'
  SALIDA="$(q -c "select id from public.salidas_de_unidad where estancia_id = '$E' and cierre is null")"
  R="$(pide "$BETO" "$(libera S41)")"
  dice "ya la habían liberado: es lo mismo, no pregunta" "$R" '"cambio": false'
  pide "$BETO" "$(cama S42 '')" >/dev/null
  ANTES="$(foto)"
  dice "deshacer la liberación si Beto ya le dio la S42: no, y dice quién" "$(pide "$ANA" "app.fn_deshacer_liberar_cama('$SALIDA')")" 'P0001.*la S42.*Beto Ficticio'
  es "nada cambió" "$(foto)" "$ANTES"
  R="$(pide "$ANA" "$(regresa S43)")"
  dice "regresa a la S43, pero ya le dieron la S42: pregunta" "$R" 'PT409'
  dice "regresa a la que tiene, sin preguntar" "$(pide "$ANA" "$(regresa S42)")" '"cierre": "regreso"'
  dice "segundo regreso: dice quién lo registró" "$(pide "$BETO" "app.fn_regreso_a_unidad('$E')")" 'P0001.*No está fuera.*R2 Ana Ficticia'

  nuevo "$ANA" S44; pide "$BETO" "$(cama S45 S44)" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(sale false S44)")"
  dice "sale y se libera la S44, que ya no es la suya: pregunta" "$R" 'PT409'
  es "ni la salida se anotó" "$(foto)" "$ANTES"
  dice "sale y se guarda: no compara la cama" "$(pide "$ANA" "$(sale true S44)")" '"cama": "S45"'

  nuevo "$ANA" S46; SAL="$(pide "$ANA" "$(sale false S46)" | grep -oE '"id": "[0-9a-f-]+' | head -1 | cut -d'"' -f4)"
  pide "$BETO" "$(cama S47 '')" >/dev/null
  ANTES="$(foto)"
  dice "deshacer la salida si Beto ya le dio la S47: no, y dice quién" "$(pide "$ANA" "app.fn_deshacer_salida_unidad('$SAL', 'salida')")" 'P0001.*la cama S47.*Beto Ficticio'
  es "sin tocar nada" "$(foto)" "$ANTES"

  echo " Dónde espera cama"
  nuevo "$ANA"; T="$(abierta)"
  dice "Ana: recuperación" "$(pide "$ANA" "$(espera recuperacion '' null urgencias '' "$T")")" '"lugar": "recuperacion"'
  R="$(pide "$BETO" "$(espera urgencias 'Pasillo 3' null urgencias '' "$T")")"
  dice "Beto, «Pasillo 3» de Urgencias: pregunta y dice dónde y quién" "$R" 'recuperacion.*Ana Ficticia|Ana Ficticia.*recuperacion'
  es "sigue lo de Ana" "$(donde)" "recuperacion -"
  T="$(abierta)"
  pide "$ANA" "$(espera recuperacion 'Cama 4' null recuperacion '' "$T")" >/dev/null
  R="$(pide "$BETO" "$(espera recuperacion '' "now() - interval '1 minute'" recuperacion '' "$T")")"
  dice "Beto solo anota la hora: se guarda" "$R" '"detalle": "Cama 4"'
  es "sin borrar el detalle de Ana" "$(donde)" "recuperacion Cama 4"
  dice "abrir y guardar sin tocar nada: no escribe" "$(pide "$BETO" "$(espera recuperacion 'Cama 4' null recuperacion 'Cama 4' "$(abierta)")")" '"cambio": false'
  R="$(pide "$ANA" "$(espera recuperacion 'Cama 4' "now() - interval '3 minutes'" recuperacion 'Cama 4' "$T")")"
  dice "la hora que ya corrigió Beto: pregunta" "$R" '"desde".*Beto Ficticio|Beto Ficticio.*"desde"'
  K="$(uuid)"; T="$(abierta)"; L="$(donde | cut -d' ' -f1)"; Q="$(donde | cut -d' ' -f2-)"
  pide "$ANA" "$(espera otro 'Consultorio' null "$L" "$Q" "$T" "$K")" >/dev/null
  es "se cambia" "$(donde)" "otro Consultorio"
  dice "repetir por mala señal no parte la espera" "$(pide "$ANA" "$(espera otro 'Consultorio' null "$L" "$Q" "$T" "$K")")" '"repetido": true'
  dice "la versión anterior guarda como hoy" "$(pide "$BETO" "app.fn_espera_cama('$E', 'Pasillo 9', null, false, 'urgencias')")" 'Pasillo 9'
  pide "$BETO" "$(cama S50 '')" >/dev/null
  dice "ya tiene cama: dice cuál y quién" "$(pide "$ANA" "$(espera urgencias 'Pasillo 1' null urgencias 'Pasillo 9' "$T")")" 'P0001.*ya está en la S50.*Beto Ficticio'

  echo " Se pierde la respuesta, otra persona lo cambia y la primera repite (1367)"
  nuevo "$ANA" S62
  A="$(cama S63 S62)"; pide "$ANA" "$A" >/dev/null
  pide "$BETO" "$(cama S64 S63)" >/dev/null
  dice "la cama: se le enseña la de ahora y de quién es" "$(pide "$ANA" "$A")" 'PT409.*"cama": "S64".*Beto Ficticio|Beto Ficticio.*"cama": "S64"'
  pide "$BETO" "$(cama S63 S64)" >/dev/null
  dice "si lo suyo volvió a quedar, se contesta «listo»" "$(pide "$ANA" "$A")" '"cama": "S63".*"repetido": true|"repetido": true.*"cama": "S63"'
  K="$(uuid)"; pide "$ANA" "$(cama S65 S63 "$K")" >/dev/null
  A="$(deshaz "$K")"; pide "$ANA" "$A" >/dev/null
  pide "$BETO" "$(cama S66 S63)" >/dev/null
  ANTES="$(foto)"
  dice "«Deshacer»: lo mismo" "$(pide "$ANA" "$A")" 'PT409.*S66.*Beto Ficticio|Beto Ficticio.*S66'
  es "y no toca nada" "$(foto)" "$ANTES"

  nuevo "$ANA" S67; A="$(sale false S67)"; A="${A/gen_random_uuid()/\'$(uuid)\'}"
  pide "$ANA" "$A" >/dev/null
  dice "salir: sigue fuera y sin cama, «listo»" "$(pide "$ANA" "$A")" '"repetida": true'
  R="$(regresa S68)"; R="${R/gen_random_uuid()/\'$(uuid)\'}"
  pide "$BETO" "$R" >/dev/null
  dice "ya regresó: no se le contesta «listo»; dice quién" "$(pide "$ANA" "$A")" '"por".*Beto Ficticio'
  dice "regresar: sigue en esa cama, «listo»" "$(pide "$BETO" "$R")" '"repetida": true'
  pide "$ANA" "$(cama S69 S68)" >/dev/null
  dice "y si ya la cambiaron, dice cuál" "$(pide "$BETO" "$R")" '"cama": "S69".*Ana Ficticia|Ana Ficticia.*"cama": "S69"'
  pide "$ANA" "$(sale true S69)" >/dev/null
  dice "o si volvió a salir" "$(pide "$BETO" "$R")" 'PT409'
  A="$(libera S69)"; A="${A/gen_random_uuid()/\'$(uuid)\'}"
  pide "$ANA" "$A" >/dev/null
  dice "liberar: sigue sin cama, «listo»" "$(pide "$ANA" "$A")" '"repetida": true'
  pide "$BETO" "$(cama S70 '')" >/dev/null
  dice "ya le dieron otra: dice cuál y quién" "$(pide "$ANA" "$A")" 'PT409.*S70.*Beto Ficticio|Beto Ficticio.*S70'

  nuevo "$ANA"
  LU="$(q -c "select lugar from public.esperas_de_cama where estancia_id = '$E' and hasta is null")"
  A="$(espera otro 'Pasillo 1' null "$LU" '' "$(abierta)" "$(uuid)")"
  pide "$ANA" "$A" >/dev/null
  dice "dónde espera: sigue, «listo»" "$(pide "$ANA" "$A")" '"repetido": true'
  pide "$BETO" "app.fn_cambiar_estado('$E', 'en_evolucion', 'Fiebre')" >/dev/null
  dice "otro dato no estorba" "$(pide "$ANA" "$A")" '"repetido": true'
  pide "$BETO" "$(espera otro 'Pasillo 9' null otro 'Pasillo 1' "$(abierta)")" >/dev/null
  dice "Beto lo movió: dice dónde y quién" "$(pide "$ANA" "$A")" 'PT409.*Pasillo 9.*Beto Ficticio|Beto Ficticio.*Pasillo 9'
  es "y sigue lo de Beto" "$(donde)" "otro Pasillo 9"

  echo " Al deshacer un egreso, los pendientes vuelven en su orden"
  nuevo "$ANA" S71
  pide "$ANA" "app.fn_iniciar_protocolo('$E', array['labs_prequirurgicos', 'ecg', 'rx_torax', 'rx_lesion', 'vpo'])" >/dev/null
  LISTA="select string_agg(tipo::text, ' ' order by creado_en, id) from public.pendientes where estancia_id = '$E' and estado = 'abierto'"
  ANTES="$(q -c "$LISTA")"
  es "pedidos en un mismo guardado" "$(q -c "select count(*) > 3 and count(distinct creado_en) = 1 from public.pendientes where estancia_id = '$E' and tipo in ('labs_prequirurgicos', 'ecg', 'rx_torax', 'rx_lesion', 'vpo')")" t
  pide "$ANA" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'resueltos')" >/dev/null
  dice "deshace su egreso" "$(pide "$ANA" "app.fn_deshacer_egreso('$E', 'Deshecho desde el aviso del egreso')")" "$E"
  es "vuelven como estaban" "$(q -c "$LISTA")" "$ANTES"

  echo " Estado y grave"
  nuevo "$ANA" S60
  pide "$ANA" "$(estado alta_demorada Papeleo en_evolucion 'Manejo médico')" >/dev/null
  R="$(pide "$BETO" "$(estado alta_demorada 'Sin ambulancia' en_evolucion 'Manejo médico')")"
  dice "Ana, alta demorada; Beto, otra causa con la pantalla de antes: se le dice cuál y quién" "$R" 'Papeleo.*Ana Ficticia|Ana Ficticia.*Papeleo'
  es "sigue lo de Ana" "$(de "estado || ' ' || estado_motivo")" "alta_demorada Papeleo"
  dice "Ana corrige su propia causa con la pantalla de antes: sin aviso" "$(pide "$ANA" "$(estado alta_demorada 'Falta receta' en_evolucion 'Manejo médico')")" 'Falta receta'
  pide "$BETO" "$(estado alta_demorada 'Sin ambulancia' alta_demorada 'Falta receta')" >/dev/null
  ANTES="$(foto)"
  dice "«Deshacer» de Ana: ya es de Beto" "$(pide "$ANA" "$(estado en_evolucion 'Manejo médico' alta_demorada 'Falta receta' true)")" 'Sin ambulancia.*Beto Ficticio|Beto Ficticio.*Sin ambulancia'
  es "y no toca nada" "$(foto)" "$ANTES"
  pide "$BETO" "$(estado en_evolucion 'Manejo médico' alta_demorada 'Sin ambulancia' true)" >/dev/null
  es "el de Beto sí" "$(de "estado || ' ' || estado_motivo")" "en_evolucion Manejo médico"
  dice "la versión anterior guarda como hoy" "$(pide "$ANA" "app.fn_cambiar_estado('$E', 'alta_demorada', 'Papeleo')")" 'Papeleo'
  q -c "select set_config('app.prealta_hasta', (now() - interval '1 minute')::text, true);
        update public.estancias set estado = 'prealta', estado_motivo = null where id = '$E'; select app.avanzar_prealtas()" >/dev/null
  dice "la prealta cumplió su hora sola: sin aviso" "$(pide "$ANA" "$(estado alta_demorada Papeleo prealta '')")" 'Papeleo'
  R="$(pide "$BETO" "app.fn_marcar_grave('$E', true, 'Sangrado', p_visto => '{\"grave\": {\"grave\": false, \"motivo\": null}}')")"
  dice "Beto lo marca grave, aunque cambió el estado: se guarda" "$R" 'Sangrado'
  R="$(pide "$ANA" "app.fn_marcar_grave('$E', true, 'Choque', p_visto => '{\"grave\": {\"grave\": false, \"motivo\": null}}')")"
  dice "Ana, con otro motivo: se le dice cuál y quién" "$R" 'Sangrado.*Beto Ficticio|Beto Ficticio.*Sangrado'
  es "sigue el de Beto" "$(de grave_motivo)" Sangrado
  dice "el vecino no lo cambia" "$(pide "$CARLA" "$(estado alta_demorada Papeleo alta_demorada Papeleo)")" 'P0002'

  # Se va sin operarse y alta demorada: los dos o ninguno.
  nuevo "$ANA" S61
  pide "$ANA" "app.fn_iniciar_protocolo('$E', array['labs_prequirurgicos', 'ecg'], p_clave => gen_random_uuid())" >"$TMP/protocolo" 2>&1
  VIO="$(de estado)"
  pide "$BETO" "app.fn_marcar_grave('$E', false)" >/dev/null
  ABIERTOS="$(q -c "select count(*) from public.pendientes where estancia_id = '$E' and estado = 'abierto'")"
  es "con su protocolo abierto" "$((ABIERTOS > 0))" 1
  q -c "update public.estancias set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Fiebre' where id = '$E'"
  R="$(pide "$ANA" "app.fn_cambiar_estado('$E', 'alta_demorada', 'Papeleo', p_sin_cirugia => 'manejo_conservador',
    p_visto => '{\"estado\": {\"estado\": \"$VIO\", \"motivo\": null}}')")"
  dice "si el estado cambió, no se cierra el protocolo" "$R" 'PT409'
  es "sus pendientes siguen abiertos" "$(q -c "select count(*) from public.pendientes where estancia_id = '$E' and estado = 'abierto'")" "$ABIERTOS"
  pide "$ANA" "app.fn_cambiar_estado('$E', 'alta_demorada', 'Papeleo', p_sin_cirugia => 'manejo_conservador',
    p_visto => '{\"estado\": {\"estado\": \"en_evolucion\", \"motivo\": \"Fiebre\"}}')" >"$TMP/sin" 2>&1
  es "con lo de ahora, los dos juntos" "$(de "estado || ' ' || requiere_protocolo")" "alta_demorada false"

  echo " El hospital vecino"
  nuevo "$ANA" S51; X="$E"; K="$(uuid)"
  pide "$ANA" "$(cama S52 S51 "$K")" >/dev/null
  nuevo "$CARLA" S51; Y="$E"; VECINO="$(foto)"
  dice "la misma cama y la misma clave, en el suyo" "$(pide "$CARLA" "$(cama S53 S51 "$K")")" '"cama": "S53"'
  E="$X"; ANTES="$(foto)"
  dice "no deshace lo de aquí" "$(pide "$CARLA" "$(deshaz "$K")")" 'P0002'
  dice "ni cambia su cama" "$(pide "$CARLA" "$(cama S54 S52)")" 'P0002'
  dice "ni la usa para un paciente suyo" "$(pide "$CARLA" "$(usa "$Y" "$X" S52 S53)")" 'P0002'
  es "nada cambió" "$(foto)" "$ANTES"
  dice "y Ana deshace la suya" "$(pide "$ANA" "$(deshaz "$K")")" '"cama": "S51"'
  es "sin tocar la del vecino" "$(q -c "select cama from public.estancias where id = '$Y'")" S53
  # Las camas se vuelven a usar en la otra vuelta.
  q -c "set session_replication_role = replica;
        update public.estancias set cama = 'X' || left(id::text, 8) where servicio_id in ('$SA', '$SB') and cama is not null;
        update public.salidas_de_unidad set cierre = 'deshecho', cerrada_en = now(), cierre_registrado_en = now()
         where servicio_id in ('$SA', '$SB') and cierre is null" >/dev/null
done
exit $fallas
