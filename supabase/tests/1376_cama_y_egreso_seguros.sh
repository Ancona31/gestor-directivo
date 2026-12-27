#!/usr/bin/env bash
# Una cama, un paciente; el egreso, el «Deshacer» y la cama liberada son los que la persona nombró (1376).
# Dos conexiones de verdad, como `authenticated`; dos hospitales con las mismas camas; todo se corre con la protección de
# guardados apagada y encendida, y con las llamadas de la versión anterior (sin los datos nuevos).
# Uso: BD_LOCAL=<base> supabase/tests/1376_cama_y_egreso_seguros.sh   (la base ya con migraciones)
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
  select u, s, 'S' || n from (values ('$UA'::uuid, '$SA'::uuid), ('$UB', '$SB')) x (u, s), generate_series(1, 95) n;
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
nuevo() { # persona cama [con protocolo] → E
  N=$((N + 1))
  E="$(pide "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '9412$(printf %06d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_cama => '$2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => ${3:-false}, p_sin_alergias_conocidas => true,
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

AQUI="$(cd "$(dirname "$0")" && pwd)"
completa() { # [desde cuándo cuenta como constancia del egreso] → la foto entera del paciente (lib/foto_estancia.sql)
  { echo "\\i $AQUI/lib/foto_estancia.sql"; echo "select * from pg_temp.foto('$E', '${1:-infinity}') f order by f collate \"C\";"; } | q | grep -v '^$'
}
se_ve() { # lo que la app le contesta de este paciente a cada persona: su renglón del censo y el hilo de sus valoraciones
  local p
  q -c "select format('s/%s/%s-%s/g', p.id, p.tipo, p.nacio_en) from public.pendientes p where p.estancia_id = '$E' and p.estado = 'abierto'
        union all select format('s/%s/detención-%s/g', d.id, d.creado_en) from public.programar_detenciones d where d.estancia_id = '$E'" | tr ' ' '_' >"$TMP/nombres"
  for p in "$ANA" "$BETO" "$JEFA"; do
    { como "$p"; cat <<SQL
with c as (select x as f from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') x where x ->> 'estancia_id' = '$E' or x ->> 'id' = '$E')
select k.key || ' ' || case when k.key = 'pendientes' then (y - '{anterior_id,nacio_de}'::text[]) || jsonb_build_object('datos', (y -> 'datos') - '{reabre,reabria,del_egreso,deshecho}'::text[]) else y end
  from c, jsonb_each(c.f) k cross join lateral jsonb_array_elements(case jsonb_typeof(k.value) when 'array' then k.value else jsonb_build_array(k.value) end) y
 where k.key not in ('version', 'actualizado_en')
union all select 'hilo ' || y::text from jsonb_each(app.hilos_de_valoracion()) h, jsonb_array_elements(h.value) y where y ->> 'estancia_id' = '$E';
SQL
    } | q | sed -E -f "$TMP/nombres" | sed -E 's/"version": [0-9]+(, )?//g; s/"dias[a-z_]*": [0-9.]+//g' | sed "s/^/$p /"
  done | LC_ALL=C sort
}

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
  ANTES="$(foto)"
  dice "otra vez, porque no le llegó la respuesta: contesta que regresó, con su cama" "$(pide "$ANA" "$(deshaz "$VIEJO")")" "^\($E.*S18"
  dice "a Beto se le dice que ya volvió y quién lo regresó" "$(pide "$BETO" "$(confirma "$VIEJO")")" 'volvió al censo. Lo deshizo R2 Ana Ficticia a las'
  es "y nada cambió" "$(foto)" "$ANTES"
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
  dice "dos «Deshacer» iguales a la vez: los dos contestan que regresó" "$SEGUNDA" "^\($E"
  es "y queda anotado una vez" "$(q -c "select count(*) from public.estancia_egresos_deshechos where estancia_id = '$E' and egreso_capturado_en = '$VIEJO'")" 1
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
  sale_con_todo() { echo "app.fn_egresar_censo('$E', 'traslado', 'propios_medios', p_destino => 'Hospital Dos', p_pendientes => 'no_aplican', p_clave => gen_random_uuid())"; }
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

  # Pasado el corte: egresado hoy a las 06:00 de allá. Hora fija y no «hace 6 horas»: si la prueba empieza a las 12:58 y
  # llega aquí a las 13:01, hace 6 horas ya son las 07:01.
  nuevo "$ANA" S29
  pide "$ANA" "$(alta)" >/dev/null
  q -c "set session_replication_role = replica;
        update public.estancias e set ingreso_en = x.seis - interval '1 hour', egreso_en = x.seis, egreso_capturado_en = x.seis
          from (select u.id, (date_trunc('day', now() at time zone u.zona_horaria) + interval '6 hours') at time zone u.zona_horaria as seis
                  from public.unidades u) x
         where e.id = '$E' and x.id = e.unidad_id"
  ANTES="$(foto)"
  dice "pasado el corte: Beto no, aunque confirme" "$(pide "$BETO" "$(confirma "$(egreso)")")" '42501.*Ya pasó el corte de las 07:00: solo el jefe puede regresarlo'
  dice "y con su pista: es la regla, no la sesión" "$(pide "$BETO" "$(confirma "$(egreso)")")" 'pasado_el_corte'
  dice "ni quien lo egresó" "$(pide "$ANA" "$(deshaz "$(egreso)")")" '42501.*solo el jefe'
  dice "la jefa, sin motivo: se le pide" "$(pide "$JEFA" "$(confirma "$(egreso)")")" '22023.*motivo'
  dice "con motivo y sin confirmar: se le dice de quién es" "$(pide "$JEFA" "$(deshaz "$(egreso)" 'No se fue')")" 'P0001.*otra persona.*Ana Ficticia'
  es "nada cambió" "$(foto)" "$ANTES"
  es "«Egresos de hoy» va desde el corte: ya no sale ni se cuenta" "$(como_se_regresa "$ANA") $(como_se_regresa "$BETO") $(como_se_regresa "$JEFA")" "nada nada nada"
  antes_del_corte() { pide "$1" "coalesce((select x ->> 'deshacer' from jsonb_array_elements(app.egresos_de_hoy() -> 'antes_del_corte') x where x ->> 'estancia_id' = '$E'), 'nada')"; }
  es "a la jefa le sale aparte, con motivo; a nadie más" "$(antes_del_corte "$ANA") $(antes_del_corte "$BETO") $(antes_del_corte "$JEFA") $(antes_del_corte "$CARLA")" "nada nada motivo nada"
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

  echo " 5 · «Deshacer» regresa todo lo que cambió ese toque"
  # Un paciente con todo abierto: protocolo con su valoración pedida y su hilo, permiso para programar sin protocolo y lo que lo
  # detiene, un pendiente asignado y tomado, otro prioritario del jefe, series viva y en pausa, manejo conjunto.
  con_todo() { # persona cama [protocolo]
    N=$((N + 1))
    E="$(pide "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
      p_nss => '9412$(printf %06d "$N")', p_agregado => '1M1950OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_cama => '$2',
      p_diagnostico_texto => 'Caída de su altura', p_requiere_protocolo => ${3:-true}, p_sin_alergias_conocidas => true,
      p_comorbilidades => '{diabetes}', p_anticoagulante => false) ->> 'estancia_id'")"
    [[ "$E" =~ ^[0-9a-f-]{36}$ ]] || { echo "  ✗ no ingresó: $E"; exit 1; }
    { como "$ANA"; cat <<SQL
select (app.fn_crear_pendiente('$E', 'interconsulta', 'Angiología')).id as ic \gset
select (app.fn_crear_pendiente('$E', 'otro', 'Hablar con la familia')).id as otro \gset
select (app.fn_crear_pendiente('$E', 'rx_control')).id as rx \gset
select app.fn_pendiente_solicitar(:'rx') \g /dev/null
select (app.fn_crear_pendiente('$E', 'curacion')).id as np \gset
select app.fn_crear_pendiente('$E', 'otro', 'Avisar a trabajo social', '{"escrito": true}') \g /dev/null
select app.fn_serie_crear('$E', 'otro', 'Signos cada turno') ->> 'serie_id' as serie \gset
select app.fn_serie_cambiar(:'serie', 'pausar') \g /dev/null
SQL
      como "$JEFA"; cat <<SQL
select app.fn_asignar_pendiente(:'otro', '$P_BETO') \g /dev/null
select app.fn_serie_crear('$E', 'curacion', p_para => '$P_BETO') ->> 'pendiente_id' as cura \gset
select app.fn_prioridad_marcar(:'np', p_para => '$P_BETO') ->> 'prioridad_id' as pnp \gset
select app.fn_prioridad_marcar(:'rx', 'Hoy', '$P_BETO') \g /dev/null
SQL
      ${3:-true} || echo "select app.fn_manejo_conjunto('$E', 'Medicina interna', 'Diabetes') \\g /dev/null"
      ${3:-true} && cat <<SQL
select id as vpo from public.pendientes where estancia_id = '$E' and tipo = 'vpo' and estado = 'abierto' \gset
select app.fn_valoracion_no_apta(:'vpo', 'Descontrolado', 'revalora', p_pedidos => '[{"que": "interconsulta", "texto": "Endocrinología"}]') \g /dev/null
select app.fn_programar_sin_protocolo('$E', 'sin_especialista') \g /dev/null
select id as prog from public.pendientes where estancia_id = '$E' and tipo = 'programar_cirugia' and estado = 'abierto' \gset
select app.fn_detener_programar(:'prog', 'piel_infeccion', 'Curar la escara') \g /dev/null
select app.fn_detener_programar(:'prog', 'material') \g /dev/null
SQL
      como "$BETO"; cat <<SQL
select app.fn_modo_tomar(array[:'ic', :'otro', :'cura']::uuid[], gen_random_uuid()) \g /dev/null
select app.fn_prioridad_no_se_pudo(:'pnp', 'falta_material') \g /dev/null
SQL
    } | q >"$TMP/con_todo" 2>&1 || { echo "  ✗ no se armó el paciente: $(cat "$TMP/con_todo")"; exit 1; }
  }

  que_cambio() { # antes, después → qué dato de qué renglón
    diff -U0 <(sed 's/, "/\n    "/g' <<<"$1") <(sed 's/, "/\n    "/g' <<<"$2") | grep '^[-+] ' | cut -c1-300 | head -40 || true
  }
  vuelve_igual() { # nombre, egreso [quien deshace: guion]
    local antes despues r ve desde
    antes="$(completa)"; ve="$(se_ve)"
    r="$(pide "$ANA" "$2")"
    dice "$1: egresa" "$r" '"egresado": true'
    es "y no queda nada abierto" "$(q -c "select count(*) from public.pendientes where estancia_id = '$E' and estado = 'abierto'")" 0
    desde="$(egreso)"
    if [[ "${3:-}" == otra ]]; then pide "$BETO" "$(confirma "$desde")" >"$TMP/r"; else pide "$ANA" "$(deshaz "$desde")" >"$TMP/r"; fi
    despues="$(completa "$desde" | grep -v '^~')" # lo que empieza con «~» es constancia del egreso, ya terminada
    if [[ "$antes" == "$despues" ]]; then echo "  ✓ y al deshacer${3:+ (Beto, desde «Egresos de hoy»)} queda idéntico"
    else echo "  ✗ $1: al deshacer no quedó igual"; que_cambio "$antes" "$despues"; cut -c1-300 "$TMP/r"; fallas=1; fi
    r="$(se_ve)"
    if [[ "$ve" == "$r" ]]; then echo "  ✓ y a cada quien se le enseña lo mismo"
    else echo "  ✗ $1: no se ve igual"; que_cambio "$ve" "$r"; fallas=1; fi
  }
  sin_operarse() { echo "app.fn_egresar_censo('$E', '$1', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => '$2', p_destino => ${3:-null}, p_clave => gen_random_uuid())"; }
  # Un prioritario del jefe no deja salir de alta ni a otro servicio: en esos, sin él.
  sin_prioritario() { q -c "select id from public.pendiente_prioridades where estancia_id = '$E' and retirada_en is null" |
    while read -r r; do pide "$JEFA" "app.fn_prioridad_retirar('$r')" >/dev/null; done; }
  # Además de lo anterior, uno abierto de cada tipo de pendiente, y cada cosa que puede colgar de uno: asignado y visto, dejado para
  # más tarde, «No se pudo», enviado, con hoja, con foto, solicitado y contestado, con material pedido, con su alta diferida… Lo que
  # no se arma con un toque se escribe directo, con horas y personas distintas: así se nota si algo toma la hora de deshacer.
  de_todos_los_tipos() { # cama
    con_todo "$ANA" "$1"
    { como "$BETO"; cat <<SQL
select h.id as endo from public.pendientes h where h.estancia_id = '$E' and h.tipo = 'interconsulta' and h.descripcion ~ 'Endocrino' and h.estado = 'abierto' \gset
select app.fn_contestar_interconsulta(:'endo', 'pidio_y_vuelve', null, '[{"que": "laboratorios", "texto": "Hemoglobina glucosilada"}]') \g /dev/null
SQL
      echo "select app.fn_capturar_bateria('$E', now(), gen_random_uuid(), '{}', '[{\"nombre\": \"Hemoglobina glucosilada\", \"valor\": \"7.1\", \"unidad\": \"%\"}]',
              p_con_hora => true, p_pendiente => (select id from public.pendientes where estancia_id = '$E' and descripcion = 'Hemoglobina glucosilada')) \g /dev/null"
      echo "reset role;"
      cat <<SQL
begin;
set local session_replication_role = replica;
select e.unidad_id as u, e.servicio_id as s, e.paciente_id as pac from public.estancias e where e.id = '$E' \gset
insert into public.guardias (unidad_id, servicio_id, nombre) values (:'u', :'s', substr(md5('$E'), 1, 12)) returning id as g \gset
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, solicitada_en)
  values (:'u', :'s', :'pac', '$E', 'piso', 'suspendida', now() - interval '2 days') returning id as cx \gset
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos, creado_por)
  values (:'u', :'s', '$E', 'otro', 'Cerrar la cirugía del 14 dic (sin cierre registrado)', 'regla', 'cierre_' || replace(:'cx', '-', ''),
          jsonb_build_object('cirugia_id', :'cx'), null),
         (:'u', :'s', '$E', 'lab_especial', 'Perfil tiroideo', 'manual', null, '{"escrito": true, "estudios": ["hb", "plaquetas"], "capturados": {"hb": 12.1}, "resultado_en": "hoy"}', '$P_BETO'),
         (:'u', :'s', '$E', 'otro', 'Foto de la herida', 'manual', null, '{"escrito": true, "exige_foto": true}', '$P_ANA');
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos, creado_por, del_jefe)
  select :'u', :'s', '$E', t, case when n % 2 = 0 or t in ('estudio_gabinete', 'en_condiciones', 'a_cargo_otro_servicio', 'lab_especial') then initcap(replace(t::text, '_', ' ')) end,
         case n % 3 when 0 then 'regla' else 'manual' end::public.origen_pendiente, case n % 3 when 0 then 'regla_' || t end, jsonb_build_object('n', n),
         case n % 2 when 0 then '$P_BETO' else '$P_JEFA' end::uuid, n % 4 = 1
    from unnest(enum_range(null::public.tipo_pendiente)) with ordinality x (t, n)
   where not exists (select from public.pendientes p where p.estancia_id = '$E' and p.tipo = t and p.estado = 'abierto');
-- Cada uno con su hora, y la mitad ya vistos.
update public.pendientes p set creado_en = x.en, nacio_en = case when p.nacio_en = p.creado_en then x.en else p.nacio_en end,
       proceso_desde = least(p.proceso_desde, x.en, p.nacio_en) - interval '1 hour', guardia_dia = '2026-01-02', guardia_id = :'g',
       visto_en = case when x.n % 2 = 0 then x.en + interval '5 minutes' end, visto_por = case when x.n % 2 = 0 then '$P_JEFA'::uuid end
  from (select y.id, now() - interval '3 hours' + row_number() over (order by y.id) * interval '1 minute' as en, row_number() over (order by y.id) as n
          from public.pendientes y where y.estancia_id = '$E' and y.anterior_id is null and y.nacio_de is null) x
 where x.id = p.id;
create temp table a as select p.id, p.tipo, row_number() over (order by p.creado_en, p.id) as n, p.creado_en + interval '7 minutes' as en
  from public.pendientes p where p.estancia_id = '$E' and p.estado = 'abierto';
insert into public.pendiente_asignaciones (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en, clave_idempotencia, creado_en)
  select :'u', :'s', a.id, '$E', '$P_BETO', '$P_JEFA', 'jefe', a.en, case when n % 2 = 0 then a.en end, gen_random_uuid(), a.en from a
   where not exists (select from public.pendiente_asignaciones z where z.pendiente_id = a.id and z.retirada_en is null);
insert into public.pendiente_aplazamientos (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, clase, motivo, nota, clave_idempotencia, creado_en)
  select :'u', :'s', a.id, '$E', '$P_BETO', c, case c when 'no_se_pudo' then 'sin_material' end, 'Falta equipo', gen_random_uuid(), a.en from a, unnest(array['mas_tarde', 'no_se_pudo']) c;
insert into public.pendientes_vistos (unidad_id, servicio_id, pendiente_id, personal_id, visto_en) select :'u', :'s', a.id, '$P_BETO', a.en from a where n % 3 = 0;
insert into public.pendiente_envios (unidad_id, servicio_id, estancia_id, pendiente_id, clave_idempotencia, creado_por, creado_en)
  select :'u', :'s', '$E', a.id, gen_random_uuid(), '$P_ANA', a.en from a;
insert into public.pendiente_actualizaciones (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, texto, creado_en, creado_por)
  overriding user value select :'u', :'s', a.id, '$E', current_date, 'Sin cambios', a.en, '$P_ANA' from a where a.tipo = 'interconsulta';
insert into public.formatos_emitidos (unidad_id, servicio_id, estancia_id, pendiente_id, formato, folio, contenido, clave_idempotencia, emitido_por, emitido_en)
  select :'u', :'s', '$E', a.id, 'servicios', (select coalesce(max(folio), 900000) from public.formatos_emitidos where servicio_id = :'s') + n, '{}', gen_random_uuid(), '$P_ANA', a.en
    from a where a.tipo = 'interconsulta';
insert into public.pendiente_solicitudes (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, registrada_por, clave_idempotencia, creado_en)
  select :'u', :'s', a.id, '$E', case when f.id is null then 'sin_imprimir' else 'impresa' end, f.id, f.folio, a.en, '$P_ANA', gen_random_uuid(), a.en
    from a left join public.formatos_emitidos f on f.pendiente_id = a.id join public.pendientes p on p.id = a.id
   where app.pendiente_de_solicitud(a.tipo) and p.descripcion is distinct from 'Endocrinología'
     and not exists (select from public.pendiente_solicitudes z where z.pendiente_id = a.id);
-- Una ya contestada, que se enseña aunque el pendiente siga abierto.
update public.pendiente_solicitudes z set contestada_en = z.desde + interval '1 minute', contestada_por = '$P_BETO'
  from a where a.id = z.pendiente_id and a.tipo = 'otra_unidad';
insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, subido_en, creado_en, creado_por)
  select x.id, :'u', :'s', 'estudio', app.bucket_de_tipo_archivo('estudio'), :'s' || '/estudio/2026/01/' || x.id || '.jpg', 'image/jpeg', 10, sha256('x'), now(), now(), '$P_ANA'
    from (select gen_random_uuid() as id) x returning id as arch \gset
insert into public.adjuntos (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, modalidad, creado_por, pendiente_id)
  select :'u', :'s', '$E', :'pac', :'arch', 'estudio', (enum_range(null::public.modalidad_estudio))[1], '$P_ANA', p.id
    from public.pendientes p where p.estancia_id = '$E' and p.descripcion = 'Foto de la herida' and p.estado = 'abierto';
insert into public.altas_diferidas (unidad_id, servicio_id, estancia_id, estado_previo, estado_manual_previo, grave_previo, grave, pendiente_id, diferida_por)
  select :'u', :'s', '$E', 'prealta', true, false, false, a.id, '$P_ANA' from a where a.tipo = 'curacion' limit 1;
insert into public.cambios_de_servicio (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, motivo, cama_ajena_anterior, cama_ajena_nueva, estado_anterior,
                                        estado_manual_anterior, pendiente_id, creado_en, creado_por)
  overriding user value select :'u', :'s', '$E', 'pasa', 'Medicina interna', 'Neumonía', false, false, 'recien_ingresado', false, a.id, a.en, '$P_ANA' from a where a.tipo = 'a_cargo_otro_servicio';
insert into public.manejos_conjuntos (unidad_id, servicio_id, estancia_id, servicio_conjunto, origen, pendiente_origen_id, iniciado_por, iniciado_en, concluido_en, conclusion)
  select :'u', :'s', '$E', 'Medicina interna', 'migrado', a.id, '$P_ANA', a.en, a.en, 'cambio' from a where a.tipo = 'a_cargo_otro_servicio';
insert into public.solicitudes_material (unidad_id, servicio_id, origen, estancia_id, pendiente_id, nombre, solicitada_por, solicitada_en, creado_en)
  select :'u', :'s', 'piso', '$E', a.id, 'Clavo', '$P_ANA', a.en, a.en from a where a.tipo = 'material_osteosintesis';
insert into public.valoracion_decisiones (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, hijo_id, tras_orden, a_jefatura, creado_en)
  overriding user value select :'u', :'s', '$E', p.tipo::text::public.tipo_valoracion, p.id, 'no_se_pudo', h.id, 0, false, now() - interval '1 hour'
    from public.pendientes p, public.pendientes h where p.estancia_id = '$E' and p.tipo = 'vpa' and p.estado = 'abierto' and h.estancia_id = '$E' and h.tipo = 'ecg' and h.estado = 'abierto';
update public.programar_detenciones set creado_en = now() - case motivo when 'material' then interval '2 hours' else interval '130 minutes' end where estancia_id = '$E';
update public.pendiente_tomas set creado_en = now() - interval '110 minutes', tomada_en = now() - interval '110 minutes', ultimo_avance_en = now() - interval '100 minutes' where estancia_id = '$E';
update public.prioridad_no_se_pudo x set creado_en = now() - interval '90 minutes', registrado_en = now() - interval '90 minutes', nota = 'No hay gasas'
  from public.pendiente_prioridades r where r.id = x.prioridad_id and r.estancia_id = '$E';
update public.valoracion_pelotas o set creado_en = now() - interval '80 minutes', desde = now() - interval '80 minutes', 
       pelota = app.hilo_pelota(m) ->> 'pelota', quien = app.hilo_pelota(m) ->> 'quien'
  from public.pendientes m where m.id = o.madre_id and m.estancia_id = '$E' and o.hasta is null;
commit;
select app.recalcular_estado('$E') \g /dev/null
SQL
    } | q >"$TMP/con_todo" 2>&1 || { echo "  ✗ no se armó el paciente de todos los tipos: $(cat "$TMP/con_todo")"; exit 1; }
  }
  de_todos_los_tipos S72
  es "el paciente de la prueba trae todo lo que se compara (si agregas una columna, ponle valor aquí)" \
    "$({ echo "\\i $AQUI/lib/foto_estancia.sql"; echo "select * from pg_temp.sin_probar('$E');"; } | q | grep -v '^$' | tr '\n' ',')" ""
  vuelve_igual "con todos los tipos de pendiente, alta voluntaria" "$(sin_operarse alta_voluntaria alta_voluntaria)"
  # Lo mismo, dicho uno por uno, con quién lo regresa otra persona.
  hilo() { pide "$ANA" "(select coalesce(string_agg(n ->> 'fase' || coalesce(' · ' || (n #>> '{$2}'), ''), ',' order by n ->> 'nacio_en'), 'nada') from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n
    where n ->> 'estancia_id' = '$E' and $1)"; }
  el() { q -c "select coalesce(string_agg(($1)::text, ',' order by p.nacio_en, p.id), 'nada') from public.pendientes p where p.estancia_id = '$E' and p.estado = 'abierto' and $2"; }
  uno_por_uno() { # la foto de lo que se nombra
    hilo "n ->> 'tipo' = 'interconsulta' and n ->> 'quien' ~ 'Endocrino'" ultima,motivo; hilo "n ->> 'tipo' = 'vpo'" vueltas,0,motivo
    q -c "select count(*) from public.valoracion_vueltas v join public.pendientes p on p.id = v.nodo_id and p.estado = 'abierto' where v.estancia_id = '$E'"
    el "app.pendiente_es_cierre_de_cirugia(p)" "p.regla_clave like 'cierre%'"
    el "(select string_agg(clase, ' ' order by clase) from public.pendiente_aplazamientos a where a.pendiente_id = p.id)" "p.tipo = 'curacion'"
    pide "$ANA" "(select count(*) from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') c, jsonb_array_elements(c -> 'pendientes') x where c ->> 'estancia_id' = '$E' and (x ->> 'nuevo')::boolean)"
    el "p.creado_en" "true"; el "(select z.creado_en from public.pendiente_solicitudes z where z.pendiente_id = p.id)" "p.tipo = 'material_osteosintesis'"
  }
  ANTES="$(uno_por_uno)"
  es "contestó «pidió estudios y vuelve» y ya están: toca revalorar" "$(sed -n 1p <<<"$ANTES" | cut -d' ' -f1)" revalorar
  dice "la preoperatoria trae su motivo" "$(sed -n 2p <<<"$ANTES")" Descontrolado
  dice "y hay pendientes nuevos para Ana" "$(sed -n 6p <<<"$ANTES")" '^[1-9]'
  pide "$ANA" "$(sin_operarse alta_voluntaria alta_voluntaria)" >/dev/null; pide "$BETO" "$(confirma "$(egreso)")" >/dev/null
  DESPUES="$(uno_por_uno)"
  i=0; for que in "la interconsulta sigue en «revalorar», con su motivo" "la preoperatoria sigue en «No apto: Descontrolado»" "las respuestas siguen en el pendiente abierto" \
    "«Cerrar la cirugía» sigue sin ofrecer «No aplica»" "«Más tarde» y «No se pudo» siguen ahí" "los nuevos siguen siendo nuevos" "la hora de pedido es la de antes" "y la de la solicitud de material"; do
    i=$((i + 1)); es "$que" "$(sed -n "${i}p" <<<"$DESPUES")" "$(sed -n "${i}p" <<<"$ANTES")"
  done
  q -c "select app.quirofano_cumplir_pendiente_cierre(c, '$P_ANA', 'Cirugía cerrada en Quirófano') from public.cirugias c where c.estancia_id = '$E'" >/dev/null
  es "y al cerrar la cirugía se cumple" "$(el "p.id" "p.descripcion ~ 'Cerrar la cirugía'")" nada
  dice "lo que no se edita sigue sin editarse" "$(q -c "update public.formatos_emitidos set folio = folio + 1 where estancia_id = '$E'" 2>&1 || true)" 'es inmutable'
  dice "ni se apunta a otro pendiente" "$(q -c "update public.pendiente_aplazamientos set pendiente_id = (select p.id from public.pendientes p where p.estancia_id = '$E' and p.tipo = 'ecg' and p.estado = 'abierto') where estancia_id = '$E'" 2>&1 || true)" 'es inmutable'

  # El protocolo que esa persona cerró un momento antes no lo cerró el egreso.
  abiertos_de_protocolo() { q -c "select count(*) from public.pendientes where estancia_id = '$E' and estado = 'abierto' and tipo = any (app.tipos_protocolo())"; }
  nuevo "$ANA" S73 true
  pide "$ANA" "app.fn_se_va_sin_operarse('$E', 'manejo_conservador')" >/dev/null
  vuelve_igual "cerró el protocolo y enseguida egresó" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', p_pendientes => 'resueltos', p_clave => gen_random_uuid())"
  es "el protocolo sigue cerrado" "$(abiertos_de_protocolo)" 0
  # La versión anterior lo cierra en otro guardado, sin clave, y vuelve con el egreso; también si ya estaba en evolución.
  for estado in "" en_evolucion; do
    nuevo "$ANA" "$([[ -z "$estado" ]] && echo S74 || echo S75)" true
    [[ -z "$estado" ]] || q -c "update public.estancias set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Fiebre' where id = '$E'"
    ANTES="$(abiertos_de_protocolo) $(de "estado || ' ' || coalesce(estado_motivo, '') || requiere_protocolo")"
    pide "$ANA" "app.fn_se_va_sin_operarse('$E', 'alta_voluntaria')" >/dev/null
    pide "$ANA" "app.fn_egresar_censo('$E', 'alta_voluntaria', 'propios_medios', p_pendientes => 'resueltos')" >/dev/null
    pide "$ANA" "$(deshaz "$(egreso)")" >/dev/null
    es "versión anterior, ${estado:-recién ingresado}: el protocolo vuelve" "$(abiertos_de_protocolo) $(de "estado || ' ' || coalesce(estado_motivo, '') || requiere_protocolo")" "$ANTES"
  done
  con_todo "$ANA" S31; vuelve_igual "alta voluntaria, sin operarse" "$(sin_operarse alta_voluntaria alta_voluntaria)"
  vuelve_igual "otra vez, y lo regresa otra persona" "$(sin_operarse alta_voluntaria alta_voluntaria)" otra
  con_todo "$ANA" S32; vuelve_igual "traslado, sin operarse" "$(sin_operarse traslado traslado "'Hospital Dos'")" otra
  con_todo "$ANA" S33; sin_prioritario; vuelve_igual "alta con manejo conservador" "$(sin_operarse alta manejo_conservador)"
  con_todo "$ANA" S34; vuelve_igual "defunción" "app.fn_egresar_censo('$E', 'defuncion', p_pendientes => 'no_aplican')" otra
  con_todo "$ANA" S35; sin_prioritario; vuelve_igual "pasa a otro servicio" "app.fn_egresar_cambio_servicio('$E', 'Medicina interna', 'MI-1', 'resueltos')"
  con_todo "$ANA" S36 false; sin_prioritario; vuelve_igual "alta, sin protocolo" "$(alta)"
  con_todo "$ANA" S37 false; vuelve_igual "alta voluntaria, sin protocolo" "$(alta alta_voluntaria)" otra
  # Detenido para programar solo por material, y solo por otra causa.
  detenido() { # cama motivo
    nuevo "$ANA" "$1" true
    { como "$JEFA"; echo "select app.fn_programar_sin_protocolo('$E', 'urgencia') \\g /dev/null
      select app.fn_detener_programar(id, '$2', $3) from public.pendientes where estancia_id = '$E' and tipo = 'programar_cirugia' and estado = 'abierto' \\g /dev/null"; } | q
    es "detenido por $2" "$(q -c "select count(*) from public.programar_detenciones where estancia_id = '$E' and terminada_en is null")" 1
  }
  C=80
  for causa in "material null" "otro 'Falta el consentimiento'"; do
    for sale in alta alta_voluntaria traslado defuncion cambio_servicio; do
      C=$((C + 1)); detenido "S$C" "${causa%% *}" "${causa#* }"
      case $sale in
        alta) g="$(sin_operarse alta manejo_conservador)" ;;
        alta_voluntaria) g="$(sin_operarse alta_voluntaria alta_voluntaria)" ;;
        traslado) g="$(sin_operarse traslado traslado "'Hospital Dos'")" ;;
        defuncion) g="app.fn_egresar_censo('$E', 'defuncion', p_pendientes => 'no_aplican')" ;;
        *) g="app.fn_egresar_cambio_servicio('$E', 'Medicina interna', 'MI-1', 'resueltos')" ;;
      esac
      vuelve_igual "${causa%% *}, $sale" "$g" otra
    done
  done

  echo " 6 · Repetir un egreso ya deshecho no lo vuelve a sacar"
  con_clave() { echo "app.fn_egresar_censo('$E', 'traslado', 'propios_medios', null, 'resueltos', p_destino => '${2:-Hospital Dos}', p_clave => '$1')"; }
  clave() { q -c 'select gen_random_uuid()'; }
  nuevo "$ANA" S38
  K="$(clave)"
  dice "Ana egresa con su clave" "$(pide "$ANA" "$(con_clave "$K")")" '"repetido": false'
  dice "no le llegó la respuesta y repite: contesta lo que quedó" "$(pide "$ANA" "$(con_clave "$K")")" '"egresado": true.*"repetido": true'
  pide "$BETO" "$(confirma "$(egreso)")" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(con_clave "$K")")"
  dice "Beto ya lo regresó: la misma clave no lo saca otra vez, y dice quién y dónde está" "$R" \
    'P0001.*ya se había guardado y el paciente volvió al censo, en la S38. Lo regresó R3 Beto Ficticio a las [0-9]{2}:[0-9]{2}'
  dice "con otros datos, la misma clave tampoco" "$(pide "$ANA" "$(con_clave "$K" 'Hospital Tres')")" 'volvió al censo'
  es "y no cambió nada" "$(foto)" "$ANTES"
  dice "sin clave (versión anterior), la misma persona con lo mismo: tampoco" "$(pide "$ANA" "$(alta traslado propios_medios 'Hospital Dos')")" 'volvió al censo.*Beto Ficticio'
  dice "sin clave, otro egreso sí se guarda" "$(pide "$ANA" "$(alta alta)")" '"repetido": false'
  pide "$ANA" "$(deshaz "$(egreso)")" >/dev/null
  dice "sin clave, lo que deshizo uno mismo se puede volver a egresar igual" "$(pide "$ANA" "$(alta alta)")" '"repetido": false'
  pide "$ANA" "$(deshaz "$(egreso)")" >/dev/null
  K2="$(clave)"
  dice "un egreso nuevo, con otra clave, sí" "$(pide "$ANA" "$(con_clave "$K2")")" '"repetido": false'
  dice "y la clave vieja no lo toca: contesta el que hay" "$(pide "$ANA" "$(con_clave "$K")")" '"repetido": true'
  pide "$ANA" "$(deshaz "$(egreso)")" >/dev/null
  dice "la propia, deshecha por uno mismo: también lo dice" "$(pide "$ANA" "$(con_clave "$K2")")" 'Lo regresaste tú a las'
  nuevo "$ANA" S39
  dice "la clave es de un egreso: con otro paciente no se usa" "$(pide "$ANA" "$(con_clave "$K2")")" '22023.*ya usada'
  X="$E"; nuevo "$CARLA" S39
  dice "y vale dentro de su servicio: el vecino puede traer la misma" "$(pide "$CARLA" "$(con_clave "$K")")" '"repetido": false'
  E="$X"; K="$(clave)"
  a_la_vez "$ANA" "$(con_clave "$K")" "$ANA" "$(con_clave "$K")"
  dice "dos envíos iguales a la vez: uno egresa y el otro lo confirma" "$SEGUNDA" '"repetido": true'
  a_la_vez "$BETO" "$(confirma "$(egreso)")" "$ANA" "$(con_clave "$K")"
  dice "Beto lo regresa y Ana repite a la vez: no lo vuelve a sacar" "$SEGUNDA" 'volvió al censo'
  es "sigue en el censo" "$(de egreso_en)" nada
  K="$(clave)"
  cs_clave() { echo "app.fn_egresar_cambio_servicio('$E', 'Medicina interna', 'MI1', 'resueltos', p_clave => '$K')"; }
  pide "$ANA" "$(cs_clave)" >/dev/null
  pide "$BETO" "$(confirma "$(egreso)")" >/dev/null
  dice "pasa a otro servicio, igual" "$(pide "$ANA" "$(cs_clave)")" 'volvió al censo.*Beto Ficticio'

  echo " 7 · Ningún «Deshacer» deja a dos en una cama"
  por_aclarar() { q -c "update public.estancias set cama = '$1' where id = '$E'" -c "select app.apuntar_camas_por_aclarar()" >/dev/null; } # la cama de aquí, como la dejó la versión anterior
  espera_y_no_mueve() { # qué, la cama, el otro
    es "$1" "$(de "coalesce(cama, 'espera') || ' ' || cama_ajena || ' ' || (egreso_en is null)") $(q -c "select cama from public.estancias where id = '$3'") $(q -c "select count(*) from public.esperas_de_cama where estancia_id = '$E' and hasta is null")" "espera false true $2 1"
    es "la $2 tiene a uno" "$(q -c "select count(*) from public.estancias e where servicio_id = '$SA' and egreso_en is null and app.clave_de_cama('$SA', cama) = '$2'
         and (not cama_ajena or app.cama_por_aclarar(id, servicio_id, cama))")" 1
  }
  nuevo "$ANA" S40; pide "$ANA" "$(pasa MI-40)" >/dev/null; por_aclarar S41
  pide "$ANA" "$(alta)" >/dev/null
  es "egresado deja de contar: la S41 queda libre" "$(libres "$ANA" "$SA" S41)" t
  X="$E"; nuevo "$BETO" S41; OTRO="$E"; E="$X"
  pide "$ANA" "$(deshaz "$(egreso)")" >/dev/null
  espera_y_no_mueve "deshacer el egreso de quien la tenía por aclarar: queda en espera" S41 "$OTRO"
  nuevo "$ANA" S42; pide "$ANA" "$(pasa MI-42)" >/dev/null; por_aclarar S43
  pide "$ANA" "$(alta)" >/dev/null; pide "$ANA" "$(deshaz "$(egreso)")" >/dev/null
  es "si nadie la tomó, vuelve a ella y sigue por aclarar" "$(de "cama || ' ' || cama_ajena") $(libres "$ANA" "$SA" S43)" "S43 true f"
  X="$E"; nuevo "$BETO" S55
  dice "y nadie más entra" "$(pide "$BETO" "$(cama S43)")" 'cama_ocupada'; E="$X"
  CAMBIO="$(pide "$ANA" "$(regresa S44) ->> 'cambio_id'")"
  es "«Regresa a Ortopedia» a otra cama: la S43 queda libre" "$(libres "$ANA" "$SA" S43)" t
  X="$E"; nuevo "$BETO" S43; OTRO="$E"; E="$X"
  R="$(pide "$ANA" "app.fn_deshacer_cambio_servicio('$CAMBIO')")"
  dice "deshacer ese regreso cuando la S43 ya es de otro: lo dice" "$R" '"cama_ocupada": "S43"'
  espera_y_no_mueve "y queda en espera" S43 "$OTRO"
  nuevo "$ANA" S45; pide "$ANA" "$(pasa MI-45)" >/dev/null; por_aclarar S46
  CAMBIO="$(pide "$ANA" "$(regresa S47) ->> 'cambio_id'")"
  X="$E"; nuevo "$BETO" S56; OTRO="$E"; E="$X"
  a_la_vez "$BETO" "app.fn_cambiar_cama('$OTRO', 'S46')" "$ANA" "app.fn_deshacer_cambio_servicio('$CAMBIO')"
  espera_y_no_mueve "a la vez que otro toma la S46" S46 "$OTRO"
  nuevo "$ANA" S48
  CAMBIO="$(pide "$ANA" "$(pasa MI-48) ->> 'cambio_id'")"
  X="$E"; nuevo "$BETO" S48; OTRO="$E"; E="$X"
  dice "deshacer «Pasa a otro servicio» cuando su cama ya es de otro: lo dice" "$(pide "$ANA" "app.fn_deshacer_cambio_servicio('$CAMBIO')")" '"cama_ocupada": "S48"'
  espera_y_no_mueve "y queda en espera" S48 "$OTRO"
  nuevo "$ANA" S49
  CAMBIO="$(pide "$ANA" "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Neumonía') ->> 'cambio_id'")"
  pide "$BETO" "$(cama S50)" >/dev/null
  dice "si entretanto Beto lo pasó a otra de aquí, deshacer no la cambia" "$(pide "$ANA" "app.fn_deshacer_cambio_servicio('$CAMBIO')")" '"cama": "S50".*"cama_ocupada": null'

  echo " 8 · La cama por aclarar deja de contar al corregirse"
  comparte() { pide "$ANA" "coalesce(app.censo_del_dia() #>> '{camas_por_aclarar,$1}', 'no')"; }
  nuevo "$ANA" S51; OTRO="$E"
  nuevo "$ANA" S52; pide "$ANA" "$(pasa MI-52)" >/dev/null; por_aclarar S51
  es "la comparten: el censo dice con quién" "$(comparte "$E")" "[\"$OTRO\"]"
  pide "$ANA" "$(cama MI-9 true)" >/dev/null
  es "corregida, deja de salir" "$(comparte "$E")" no
  pide "$ANA" "$(cama S51 true)" >/dev/null
  es "si allá le prestan una que se llama igual, no la comparte" "$(comparte "$E")" no
  pide "$ANA" "$(cama S52 true)" >/dev/null
  es "ni ocupa la de aquí" "$(libres "$ANA" "$SA" S52)" t
  X="$E"; nuevo "$ANA" S52
  es "y entra otro sin aviso falso" "$(de cama) $(comparte "$X") $(comparte "$E")" "S52 no no"
  es "el vecino no ve nada" "$(pide "$CARLA" "app.censo_del_dia() -> 'camas_por_aclarar'")" "{}"
  echo " Pasó a otro servicio escribiendo su misma cama (versión anterior)"
  nuevo "$ANA" S53; pide "$ANA" "$(pasa MI-53)" >/dev/null; q -c "
    begin; set local session_replication_role = replica; update public.estancias set cama = 'S53', cama_ajena = false where id = '$E'; commit"
  q -c "update public.estancias set cama_ajena = true where id = '$E'"
  X="$E"
  q -c "select app.apuntar_camas_por_aclarar()" >/dev/null
  es "sin nadie más en ella, no se apunta" "$(comparte "$X")" no
  nuevo "$BETO" S53; OTRO="$E"
  q -c "select app.apuntar_camas_por_aclarar()" >/dev/null
  es "si aquí ya entró otro, la migración lo apunta" "$(comparte "$X")" "[\"$OTRO\"]"

  echo " 9 · «S 6» y «S6» son la misma cama"
  for escrita in 'S 54' $'S54\t' $'S54\n' $'S\xc2\xa054' 's54 '; do
    nuevo "$ANA" "$escrita"
    es "$(printf '%q' "$escrita"): ocupa la S54" "$(libres "$ANA" "$SA" S54)" f
    es "y se ve como se escribió" "$(q -c "select cama = btrim('$escrita') from public.estancias where id = '$E'")" t
    X="$E"; nuevo "$ANA" S57
    dice "nadie más entra a la S54" "$(pide "$BETO" "$(cama S54)")" 'cama_ocupada'
    q -c "set session_replication_role = replica; update public.estancias set cama = null where id in ('$X', '$E')"
  done
  q -c "insert into public.camas (unidad_id, servicio_id, identificador) values ('$UA', '$SA', '1 A'), ('$UA', '$SA', '1A') on conflict do nothing"
  nuevo "$ANA" '1 A'; X="$E"; nuevo "$ANA" '1A'
  es "el catálogo tiene «1 A» y «1A»: son dos camas y caben los dos" "$(q -c "select string_agg(cama, ',' order by cama) from public.estancias where id in ('$X', '$E')")" "1 A,1A"
  nuevo "$ANA" S57
  dice "y cada una con uno: la «1 A»" "$(pide "$ANA" "$(cama '1  A')")" 'cama_ocupada'
  dice "y la «1A»" "$(pide "$ANA" "$(cama '1a')")" 'cama_ocupada'
  es "el vecino, sin ellas en su catálogo, no las distingue" "$(q -c "select app.clave_de_cama('$SB', '1 A') = app.clave_de_cama('$SB', '1A')")" t

  echo " 10 · Los avisos dicen lo que pasó"
  nuevo "$ANA" S58; pide "$ANA" "$(alta)" >/dev/null; VIEJO="$(egreso)"
  pide "$ANA" "$(deshaz "$VIEJO")" >/dev/null
  dice "«Deshacer» repetido por quien lo deshizo: contesta que regresó, con su cama" "$(pide "$ANA" "$(deshaz "$VIEJO")")" "^\($E.*S58"
  dice "a otra persona se le dice quién" "$(pide "$BETO" "$(confirma "$VIEJO")")" 'volvió al censo. Lo deshizo R2 Ana Ficticia'

  echo " 11 · Dos guardados sobre el mismo paciente no se traban"
  # Uno ya cambió al paciente y sigue; el otro manda un «Deshacer» viejo. Con los candados en otro orden, la base tumba a uno.
  trabados() { # qué hace el primero, antes de seguir, qué manda el segundo → cuántas vueltas se trabaron
    local i j n=0
    for i in $(seq "${VUELTAS_TRABADAS:-8}"); do
      { como "$ANA"; echo "begin; $1; select pg_sleep(0.12); select $2; rollback;"; } | PGAPPNAME="cama-$SA" q >"$TMP/uno" 2>&1 &
      for j in $(seq 60); do
        [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'cama-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break; sleep 0.01
      done
      pide "$BETO" "$3" >"$TMP/dos"; wait $! || true
      if grep -q 40P01 "$TMP/uno" "$TMP/dos"; then n=$((n + 1)); fi
    done
    echo "$n"
  }
  nuevo "$ANA" S59; X="$E"; nuevo "$ANA" S60
  pide "$ANA" "$(alta)" >/dev/null; VIEJO="$(egreso)"; pide "$ANA" "$(deshaz "$VIEJO")" >/dev/null
  toca="select app.fn_marcar_grave('$E', true, 'Choque')"
  es "intercambio de cama y «Deshacer» viejo" "$(trabados "$toca" "app.fn_cambiar_cama('$E', 'S59', true)" "$(confirma "$VIEJO")")" 0
  es "pasa a otro servicio y «Deshacer» viejo" "$(trabados "$toca" "$(pasa MI-60)" "$(confirma "$VIEJO")")" 0
  es "egreso a otro servicio y «Deshacer» viejo" "$(trabados "$toca" "app.fn_egresar_cambio_servicio('$E', 'Medicina interna', 'MI1', 'resueltos')" "$(confirma "$VIEJO")")" 0
  es "alergias y «Deshacer» viejo" "$(trabados "$toca" "app.fn_contestar_antecedente('$E', 'alergias', '{Penicilina}')" "$(confirma "$VIEJO")")" 0
  # Quien ya tiene la cama puede apuntar al internamiento anterior (así entra un reingreso): el intercambio la espera sin estorbarle.
  # Y el turno del rol va antes que la cama también en el intercambio. Una vuelta: cada intercambio los deja cambiados.
  la_cama() { echo "reset role; select pg_advisory_xact_lock(hashtextextended('censo_cama:$SA:$1', 0))"; }
  OTRO="$(q -c "select id from public.estancias where servicio_id = '$SA' and cama = 'S59' and egreso_en is null")"
  es "intercambio de cama y reingreso de uno de los dos" "$(VUELTAS_TRABADAS=1 trabados "$(la_cama S59)" "1 from public.estancias where id = '$OTRO' for key share" "app.fn_cambiar_cama('$E', 'S59', true)")" 0
  es "y los dos cambiaron" "$(q -c "select string_agg(cama, ' ' order by id = '$E') from public.estancias where id in ('$E', '$OTRO')")" "S60 S59"
  q -c "set session_replication_role = replica; update public.estancias set tratante_temporal = true where id = '$E'"
  es "intercambio de cama e ingreso, con el tratante por rol" "$(VUELTAS_TRABADAS=1 trabados \
    "reset role; insert into public.rol_tratante (servicio_id, unidad_id) values ('$SA', '$UA') on conflict do nothing; select from public.rol_tratante where servicio_id = '$SA' for update" \
    "pg_advisory_xact_lock(hashtextextended('censo_cama:$SA:S59', 0))" "app.fn_cambiar_cama('$E', 'S60', true)")" 0
  q -c "set session_replication_role = replica; update public.estancias set tratante_temporal = false where id = '$E'"
  VIEJO="$(q -c "select nss from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = '$E'")"
  es "reingreso y «Deshacer»" "$(pide "$ANA" "$(alta)" >/dev/null; trabados "select 1" "$(deshaz "$(egreso)")" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '$VIEJO', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false,
    p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false)")" 0
  # Tratante por rol al asignar la cama: el ingreso aparta el turno y luego la cama; dar cama a quien espera, igual.
  q -c "update public.configuracion_servicio set banderas = jsonb_set(coalesce(banderas, '{}'), '{censo}', coalesce(banderas -> 'censo', '{}') || '{\"tratante_modo\": \"rol_al_asignar_cama\"}') where servicio_id = '$SA'"
  nuevo "$ANA" ''; X="$E"; N=$((N + 1))
  es "ingreso y cama para quien espera, con el tratante por rol" "$(trabados "reset role; select from public.rol_tratante where servicio_id = '$SA' for update; set role authenticated" \
    "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias', p_nss => '9412$(printf %06d "$N")', p_agregado => '1M2000OR',
      p_diagnostico_cie10 => 'T14.2', p_cama => 'S71', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false,
      p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false)" "app.fn_cambiar_cama('$X', 'S71')")" 0
  q -c "update public.configuracion_servicio set banderas = banderas #- '{censo,tratante_modo}' where servicio_id = '$SA'"

  echo " 12 · Todos los caminos que ponen cama, dos a la vez en la misma: entra uno"
  DEST=(S61 S62 S63 S64 S65 S66 S67 S68 S69)
  dispara() { # qué, guardado que la pide, persona → a la vez que un ingreso a esa cama
    C="${DEST[0]}"; DEST=("${DEST[@]:1}")
    N=$((N + 1))
    a_la_vez "$BETO" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias', p_nss => '9412$(printf %06d "$N")',
      p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_cama => '$C', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false,
      p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false) ->> 'resultado'" "${3:-$ANA}" "${2//CAMA/$C}"
    grep -q ERROR <<<"$SEGUNDA" && { grep -q cama_ocupada <<<"$SEGUNDA" || { echo "  ✗ $1: $SEGUNDA"; fallas=1; }; }
    es "$1: la $C tiene a uno" "$PRIMERA $(q -c "select count(*) from public.estancias where servicio_id = '$SA' and egreso_en is null and not cama_ajena
      and app.clave_de_cama('$SA', cama) = '$C'")" "creada 1"
  }
  nuevo "$ANA" ''; dispara "cambio de cama o cama tras recuperación" "app.fn_cambiar_cama('$E', 'CAMA')"
  N=$((N + 1)); dispara "ingreso de otro servicio con cama de aquí" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'otro_servicio',
    p_via_ingreso_detalle => 'Medicina interna', p_nss => '9412$(printf %06d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_cama => 'CAMA', p_cama_propia => true,
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false, p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false)"
  nuevo "$ANA" S70; pide "$ANA" "$(alta)" >/dev/null
  NSS="$(q -c "select p.nss from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = '$E'")"
  dispara "reingreso" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio', 'urgencias', p_nss => '$NSS', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_cama => 'CAMA', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false, p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false)"
  nuevo "$ANA" S70; pide "$ANA" "$(pasa MI-18)" >/dev/null; dispara "regresa a Ortopedia" "app.fn_regresa_ortopedia('$E', 'CAMA')"
  nuevo "$ANA" S70; pide "$ANA" "$(sale false S70)" >/dev/null; dispara "regreso a la unidad" "app.fn_regreso_a_unidad('$E', p_cama => 'CAMA')"
  C="${DEST[0]}"; nuevo "$ANA" "$C"; SALIDA="$(pide "$ANA" "$(sale true "$C") ->> 'id'")"; pide "$ANA" "$(libera "$C")" >/dev/null
  SALIDA="$(q -c "select id from public.salidas_de_unidad where estancia_id = '$E' order by secuencia desc limit 1")"
  dispara "deshacer «Liberar su cama»" "app.fn_deshacer_liberar_cama('$SALIDA')"
  C="${DEST[0]}"; nuevo "$ANA" "$C"; pide "$ANA" "$(sale false "$C")" >/dev/null
  SALIDA="$(q -c "select id from public.salidas_de_unidad where estancia_id = '$E' order by secuencia desc limit 1")"
  dispara "deshacer la salida de la unidad" "app.fn_deshacer_salida_unidad('$SALIDA', 'salida')"
  C="${DEST[0]}"; nuevo "$ANA" "$C"; pide "$ANA" "$(alta)" >/dev/null; dispara "deshacer un egreso" "$(deshaz "$(egreso)")"
  C="${DEST[0]}"; nuevo "$ANA" "$C"; pide "$JEFA" "app.fn_retirar_por_error('$E', 'Duplicado')" >/dev/null
  dispara "el jefe devuelve un registro retirado" "app.fn_restituir_estancia('$E')" "$JEFA"

  # Las camas quedan libres para la siguiente vuelta.
  q -c "set session_replication_role = replica; update public.estancias set cama = null where servicio_id in ('$SA', '$SB')" \
    -c "delete from public.camas where servicio_id = '$SA' and identificador in ('1 A', '1A')"
done
exit $fallas
