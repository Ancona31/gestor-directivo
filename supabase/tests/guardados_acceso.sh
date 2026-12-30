#!/usr/bin/env bash
# Guardados de personas, guardias y configuración general que se pisan: dos personas (Ana, jefa titular; Beto, su
# suplente) cambian lo mismo, cada guardado en su propia conexión y con lo que manda la pantalla. Cada caso mira lo que
# quedó en la base. Los ajustes del piso (destinos, impreso, columnas, espacio de adjuntos) van en guardados_piso.sh y
# las vigencias de consulta externa en guardados_quirofano.sh.
# Uso: BD_LOCAL=<base> supabase/tests/guardados_acceso.sh   (la base ya con migraciones)
# Crea dos unidades ficticias con ids al azar y las borra al terminar. Contexto: docs/propuestas/fase-1-guardados.md §2.
set -euo pipefail

GUARDADOS_MODULO=acceso
source "$(dirname "$0")/lib/guardados.sh"

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
uuid() { q -c "select gen_random_uuid()"; }

TMP="$(mktemp -d)"
U="$(uuid)"; S="$(uuid)"; UV="$(uuid)"; SV="$(uuid)"; PV="$(uuid)"
ANA="$(uuid)"; BETO="$(uuid)"; LUZ="$(uuid)"; MODE="$(uuid)"; CA="$(uuid)"; CB="$(uuid)"; CL="$(uuid)"; CM="$(uuid)"
D=(); for _ in 1 2 3 4; do D+=("$(uuid)"); done
R=(); for _ in 1 2 3; do R+=("$(uuid)"); done
COL="$(uuid)"; PROV="$(uuid)"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id in ('$S', '$SV');
delete from auditoria.cadenas where cadena_id in ('$S', '$SV');
SQL
  if ! q -v unidades="$U,$UV" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    rm -rf "$TMP"
    exit 1
  fi
  q -c "delete from auth.users where id in ('$CA', '$CB', '$CL', '$CM')" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpiar EXIT

# como <cuenta> <sql>: conexión nueva, como authenticated. Da la última salida, o «RECHAZO <código> …».
como() {
  local r
  r="$({ echo "set role authenticated;
    do \$c\$ begin perform set_config('request.jwt.claim.sub', '$1', false),
      set_config('request.jwt.claims', '{\"session_id\":\"$1\"}', false); end \$c\$;"
    echo "$2"; } | psql -X -q -At -v VERBOSITY=verbose 2>&1 || true)"
  if [[ "$r" == *"ERROR:  "* ]]; then r="${r#*ERROR:  }"; echo "RECHAZO ${r%%$'\n'*}"; else echo "${r##*$'\n'}"; fi
}
ana() { como "$CA" "$1"; }
beto() { como "$CB" "$1"; }
luz() { como "$CL" "$1"; }  # segunda titular
moderadora() { como "$CM" "$1"; }
# Lo que tiene que entrar para que el caso sirva: si se rechaza, la prueba se detiene.
entra() { local r; r="$("$@")"; [[ "$r" != RECHAZO* ]] || { echo "  ✗ preparación: $2 → $r" >&2; exit 1; }; echo "$r"; }
primero() { entra "$@" >/dev/null; }
quedo() { q -c "select coalesce(($1), false)"; }

q >/dev/null <<SQL
begin;
insert into public.unidades (id, nombre) values ('$U', 'Hospital guardados acceso'), ('$UV', 'Hospital vecino');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$S', '$U', 'Ortopedia', 'gua-${S:0:8}'), ('$SV', '$UV', 'Ortopedia', 'gua-${SV:0:8}');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('$S', '$U', 20, '{}'), ('$SV', '$UV', 20, '{}');
insert into auth.users (id, is_anonymous) values ('$CA', false), ('$CB', false), ('$CL', false), ('$CM', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$ANA', '$U', '$S', 'jefe', 'Ana Ficticia', '$CA'), ('$BETO', '$U', '$S', 'medico_base', 'Beto Ficticio', '$CB'),
  ('$LUZ', '$U', '$S', 'jefe', 'Luz Ficticia', '$CL'), ('$MODE', '$U', '$S', 'moderador', 'Moderadora Ficticia', '$CM'),
  ('$COL', '$U', '$S', 'colegiada_medico', 'Eva Peres Ficticia', null), ('$PROV', '$U', '$S', 'proveedor', 'Luis Prov Ficticio', null),
  ('${D[0]}', '$U', '$S', 'medico_base', 'Doctor Uno', null), ('${D[1]}', '$U', '$S', 'medico_base', 'Doctor Dos', null),
  ('${D[2]}', '$U', '$S', 'medico_base', 'Doctor Tres', null), ('${D[3]}', '$U', '$S', 'medico_base', 'Doctor Cuatro', null),
  ('${R[0]}', '$U', '$S', 'residente', 'Residente Uno', null), ('${R[1]}', '$U', '$S', 'residente', 'Residente Dos', null),
  ('${R[2]}', '$U', '$S', 'residente', 'Residente Tres', null), ('$PV', '$UV', '$SV', 'jefe', 'Vecina Ficticia', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
  select p, '$U', '$S', '8' || lpad(floor(random() * 1e8)::bigint::text, 8, '0') || i, case when i between 1 and 3 then i end
    from unnest(array['${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '$BETO']::uuid[]) with ordinality x(p, i);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p, '$U', '$S', 'R1' from unnest(array['${R[0]}', '${R[1]}', '${R[2]}']::uuid[]) p;
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values ('$U', '$S', '$BETO', current_date - 2, current_date + 2);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$U', '$S');
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id) values ('$U', '$S', '$MODE', '$S');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values ('$COL', '$U', '$S', 'colegiada_medico', 'Urología');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre) values ('$PROV', '$U', '$S', 'Empresa Vieja');
select app.proteger_guardados('$S', 'acceso', true);
commit;
SQL
huella_vecina() {
  q -c "select md5(concat((select c::text from public.configuracion_servicio c where servicio_id = '$SV'),
    (select string_agg(p::text, '' order by id) from public.personal p where unidad_id = '$UV')))"
}
VECINA="$(huella_vecina)"

echo "Rol y días del médico"
# ordenar <orden> [<lo que se veía>]
ordenar() { echo "select app.fn_ordenar_rol(array[$1]::uuid[]${2:+, jsonb_build_object('orden', array[$2]::uuid[])})"; }
a_la_vez() { # sql de Ana, que tarda en confirmar; luego sql de Beto en otra conexión. Deja ambas respuestas.
  PGAPPNAME="gua-${S:0:8}" ana "begin; $1; select pg_sleep(1); commit;" >"$TMP/ana" &
  for _ in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'gua-${S:0:8}' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.05
  done
  beto "$2" >"$TMP/beto"
  wait
  [[ "$(<"$TMP/ana")" != RECHAZO* ]] || { echo "  ✗ preparación: a la vez → $(<"$TMP/ana")"; exit 1; }
}
UNO="'${D[0]}'"; DOS="'${D[1]}'"; TRES="'${D[2]}'"; CUATRO="'${D[3]}'"
lugar() { echo "(select orden_rol from public.medicos_base where personal_id = $1)"; }
primero ana "$(ordenar "$UNO, $DOS, $TRES, $CUATRO")"
beto "$(ordenar "$DOS, $UNO, $TRES" "$UNO, $DOS, $TRES")" >/dev/null
caso rol-orden "Ana agrega a Cuatro; Beto, que no lo veía, sube a Dos y Cuatro sale del rol" \
  "$(quedo "select $(lugar "$CUATRO") = 4 and $(lugar "$DOS") = 1")"

primero ana "$(ordenar "$UNO, $DOS, $TRES")"
a_la_vez "$(ordenar "$TRES, $UNO, $DOS" "$UNO, $DOS, $TRES")" "$(ordenar "$DOS, $UNO, $TRES" "$UNO, $DOS, $TRES")"
caso rol-a-la-vez "los dos mueven el orden en el mismo momento y a Beto no se le dice que Ana lo cambió" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* && "$(quedo "select $(lugar "$TRES") = 1 and $(lugar "$UNO") = 2")" == t ]] && echo t || echo f)"

primero ana "$(ordenar "$UNO, $DOS, $TRES")"
primero ana "$(ordenar "$UNO, $DOS, $TRES, $CUATRO")"
primero beto "$(ordenar "$DOS, $UNO, $TRES, $CUATRO")"
ana "$(ordenar "$UNO, $DOS, $TRES" "$UNO, $DOS, $TRES, $CUATRO")" >/dev/null
caso rol-deshacer "Beto sube a Dos; Ana deshace su cambio y Dos regresa a su lugar" \
  "$(quedo "select $(lugar "$DOS") < $(lugar "$UNO") and $(lugar "$CUATRO") is null")"

dias() { q -c "select string_agg(dia_semana::text, ',' order by dia_semana) from public.asignaciones_semanales
  where personal_id = '$1' and actividad = 'quirofano' and anulado_en is null"; }
guardar_dias() { # cuenta, médico, días nuevos, días que veía
  como "$1" "select app.fn_guardar_dias('$2', 'quirofano', '{$3}', jsonb_build_object('dias', '{$4}'::integer[]))"
}
primero guardar_dias "$CA" "${D[0]}" 1,3 ""
primero guardar_dias "$CA" "${D[0]}" 1,3,5 1,3
guardar_dias "$CB" "${D[0]}" 1,2,3 1,3 >/dev/null
caso dias-medico "Ana agrega el viernes; Beto, el martes: se pierde el viernes" "$([[ "$(dias "${D[0]}")" == 1,2,3,5 ]] && echo t || echo f)"

primero guardar_dias "$CA" "${D[1]}" 1,3 ""
primero guardar_dias "$CA" "${D[1]}" 1,3,5 1,3
primero guardar_dias "$CB" "${D[1]}" 1,2,3,5 1,3,5
guardar_dias "$CA" "${D[1]}" 1,3 1,3,5 >/dev/null
caso dias-medico-deshacer "Ana deshace su viernes y se pierde el martes de Beto" "$([[ "$(dias "${D[1]}")" == 1,2,3 ]] && echo t || echo f)"

primero guardar_dias "$CA" "${D[2]}" 1,2,3 ""
primero guardar_dias "$CA" "${D[2]}" 1,2,3,4 1,2,3
X="$(guardar_dias "$CB" "${D[2]}" 2,3,4 1,2,3)"
caso dias-medico-a-medias "Beto cambia dos días y Ana ya puso uno: a Beto se le dice que no se guardó, pero uno ya se quitó" \
  "$([[ "$X" != RECHAZO* && "$(dias "${D[2]}")" == 2,3,4 ]] && echo t || echo f)"

echo "Datos de personas"
MATRICULA="7$(q -c "select lpad(floor(random() * 1e8)::bigint::text, 8, '0')")"
primero ana "$(ordenar "$UNO, $DOS, $TRES")"
# Lo que manda la pantalla: persona, dato, valor y lo que se veía (cada uno ya entre comillas, o null).
ficha() { echo "select app.fn_editar_persona($1, '$2', $3, jsonb_build_object('$2', $4), '$(uuid)')"; }
ANTES_DOS="$(q -c "select quote_literal(matricula) from public.medicos_base where personal_id = $DOS")"
primero ana "$(ordenar "$DOS, $UNO, $TRES")"
beto "$(ficha "$DOS" matricula "'$MATRICULA'" "$ANTES_DOS")" >/dev/null
caso matricula-y-rol "Ana mueve el rol y a Beto se le rechaza corregir la matrícula" \
  "$(quedo "select matricula = '$MATRICULA' and orden_rol = 1 from public.medicos_base where personal_id = $DOS")"

DE_PLANTA='{"rotacion": {"rotante": false, "fin": null}}'
rotacion() { echo "select app.fn_cambiar_rotacion('$1', $2, $3, '${4:-$DE_PLANTA}')"; }  # residente, rotante, fin, lo que veía
primero ana "$(rotacion "${R[0]}" true "current_date + 30")"
beto "$(ficha "'${R[0]}'" grado "'R2'" "'R1'")" >/dev/null
caso grado-y-rotacion "Ana pone la rotación y a Beto se le rechaza el grado" \
  "$(quedo "select grado = 'R2' and rotante and fin_rotacion = current_date + 30 from public.residentes where personal_id = '${R[0]}'")"

primero ana "$(rotacion "${R[1]}" true "current_date + 60")"
beto "$(rotacion "${R[1]}" false null)" >/dev/null
caso rotacion "Ana pone el fin de la rotación; Beto, que no lo vio, la deja de planta" \
  "$(quedo "select rotante and fin_rotacion = current_date + 60 from public.residentes where personal_id = '${R[1]}'")"

primero ana "$(ficha "$TRES" telegram_usuario "'@ficticio'" null)"
beto "$(ficha "$TRES" nombre_completo "'Doctor Tres Bis'" "'Doctor Tres'")" >/dev/null
caso nombre-y-telegram "Ana pone el Telegram y a Beto se le rechaza corregir el nombre" \
  "$(quedo "select nombre_completo = 'Doctor Tres Bis' and telegram_usuario = '@ficticio' from public.personal where id = $TRES")"

# Lo que la pantalla enseñaba y solo lo que se cambia: nombre, servicio de origen (null: no se tocó), lo que se veía.
de_colegiada() { echo "select app.fn_cambiar_datos_colegiada('$COL', $1, null, $2, '$3')"; }
VISTO='{"nombre": "Eva Peres Ficticia", "grupo": "colegiada_medico", "servicio_origen": "Urología"}'
primero moderadora "$(de_colegiada "'Eva Pérez Ficticia'" null "$VISTO")"
ana "$(de_colegiada null "'Anestesiología'" "$VISTO")" >/dev/null
caso colegiada-datos "la moderadora corrige el nombre; Ana cambia el servicio y vuelve el nombre mal escrito" \
  "$(quedo "select p.nombre_completo = 'Eva Pérez Ficticia' and c.servicio_origen_nombre = 'Anestesiología'
     from public.personal p join public.colegiada_miembros c on c.personal_id = p.id where p.id = '$COL'")"

empresa() { echo "(select empresa_nombre from public.proveedores_miembros where personal_id = '$PROV')"; }
de_proveedor() { # nombre, empresa (null: no se tocó), la empresa que se veía
  echo "select app.fn_cambiar_datos_proveedor('$PROV', $1, $2, case when $2 is not null then '' end,
    '{\"nombre\": \"Luis Prov Ficticio\", \"empresa\": {\"nombre\": \"$3\", \"referencia\": null}}')"
}
primero ana "$(de_proveedor null "'Empresa Nueva'" "Empresa Vieja")"
beto "$(de_proveedor "'Luis Provi Ficticio'" null "Empresa Vieja")" >/dev/null
caso proveedor-distintos "Ana cambia la empresa y Beto el nombre: se pierde uno" \
  "$(quedo "select nombre_completo = 'Luis Provi Ficticio' and $(empresa) = 'Empresa Nueva' from public.personal where id = '$PROV'")"
primero ana "$(de_proveedor null "'Empresa de Ana'" "Empresa Nueva")"
beto "$(de_proveedor null "'Empresa de Beto'" "Empresa Nueva")" >/dev/null
caso proveedor-empresa "los dos cambian la empresa: queda la segunda" "$(quedo "select $(empresa) = 'Empresa de Ana'")"

echo "Configuración general"
DE_S="servicio_id = '$S'"
conf() { quedo "select $1 from public.configuracion_servicio where $DE_S"; }
espera() { echo "select app.fn_configurar_alerta_espera_cama($1)"; }
ajuste() { echo "select app.fn_configurar_servicio('$1', '$2', '$(uuid)')"; }  # lo que se toca, lo que se veía
primero ana "$(espera 6)"
beto "$(ajuste '{"camas": 25}' '{"camas": 20}')" >/dev/null
caso camas-censables "Ana cambia la espera de cama y a Beto se le rechazan las camas censables" \
  "$(conf "camas_censables = 25 and app.umbral_espera_cama('$S') = 6")"

HORARIO='{"dias":[1,2,3],"abre":"08:00","cierra":"12:30","cupo":20}'
APAGADO='{"dias": null, "abre": null, "cierra": null, "cupo": null}'
primero ana "$(espera 5)"
beto "$(ajuste "$HORARIO" "$APAGADO")" >/dev/null
caso horario-jefatura "Ana cambia la espera de cama y a Beto se le rechaza el horario de la jefatura" \
  "$(conf "turnos_atencion = '$HORARIO'::jsonb and app.umbral_espera_cama('$S') = 5")"

primero ana "$(ajuste '{"cierra": "14:00"}' '{"cierra": "12:30"}')"
beto "$(ajuste '{"cupo": 30}' '{"cupo": 20}')" >/dev/null
caso horario-dos-datos "Ana cambia la hora de cierre y a Beto se le rechaza el cupo" \
  "$(conf "turnos_atencion = '$HORARIO'::jsonb || '{\"cierra\": \"14:00\", \"cupo\": 30}'")"
primero ana "$(ajuste '{"camas": 26}' '{"camas": 25}')"
beto "$(ajuste '{"camas": 27}' '{"camas": 25}')" >/dev/null
caso camas-mismo-dato "los dos cambian las camas censables: queda la segunda" "$(conf "camas_censables = 26")"

TIPO="$(q -c "select (enum_range(null::public.tipo_hospital))[1]")"
primero ana "select app.fn_elegir_tipo_hospital(null)"
primero beto "$(espera 7)"
RETIRADA="$(entra ana "select app.fn_elegir_tipo_hospital('$TIPO', '{\"tipo\": null, \"espera\": 7}') ->> 'espera_antes'")"
primero ana "select app.fn_elegir_tipo_hospital(null, '{\"tipo\": \"$TIPO\", \"espera\": null}', p_espera => $RETIRADA)"
caso tipo-hospital-deshacer "Ana elige el tipo de hospital y lo deshace: no regresa la espera de cama que puso Beto" \
  "$(quedo "select app.umbral_espera_cama('$S') = 7")"

formulario() { echo "'{\"instituciones\":[\"Institución\"],\"unidad\":\"Hospital Uno\",\"ciudad\":null,\"delegacion\":null}'::jsonb || '{$1}'"; }
# identidad <lo que cambia> [<lo que se veía>]
identidad() { echo "select app.fn_configurar_identidad($(formulario "$1")${2+, $(formulario "$2")})"; }
CIUDAD='"ciudad":"Ciudad de Ana"'; DELEGACION='"delegacion":"Delegación de Luz"'
primero ana "$(identidad "")"
primero ana "$(identidad "$CIUDAD" "")"
luz "$(identidad "$DELEGACION" "")" >/dev/null
caso identidad "Ana pone la ciudad; Luz, la delegación: se borra la ciudad" \
  "$(conf "membrete ->> 'ciudad' = 'Ciudad de Ana' and membrete ->> 'delegacion' = 'Delegación de Luz'")"
primero ana "$(identidad "")"
primero ana "$(identidad "$CIUDAD" "")"
primero luz "$(identidad "$CIUDAD,$DELEGACION" "$CIUDAD")"
ana "$(identidad "" "$CIUDAD")" >/dev/null
caso identidad-deshacer "Ana deshace su ciudad y se borra la delegación que puso Luz" \
  "$(conf "membrete ->> 'delegacion' = 'Delegación de Luz' and not membrete ? 'ciudad'")"

FABRICA="$(q -c "select app.formatos_config_fabrica()")"
ESTUDIO="$(q -c "select '$FABRICA'::jsonb -> 'laboratorio' ->> -1")"
catalogo() { # riesgos de Ana (t/f), sin el estudio (t/f)
  q -c "select quote_literal(f || case when $1 then '{\"riesgos\":\"Riesgos de Ana\"}'::jsonb else '{}' end
      || case when $2 then jsonb_build_object('laboratorio', (f -> 'laboratorio') - '$ESTUDIO', 'prequirurgicos', (f -> 'prequirurgicos') - '$ESTUDIO')
           else '{}' end) from (select '$FABRICA'::jsonb f) x"
}
# formatos <riesgos> <sin el estudio> [<los que se veían>]
formatos() { echo "select app.fn_configurar_formatos($(catalogo "$1" "$2")${3:+, $(catalogo "$3" "$4")})"; }
RIESGOS="banderas -> 'formatos' ->> 'riesgos' = 'Riesgos de Ana'"; SIN_ESTUDIO="not (banderas -> 'formatos' -> 'laboratorio' ? '$ESTUDIO')"
primero ana "$(formatos true false)"
beto "$(formatos false true false false)" >/dev/null
caso formatos "Ana cambia los riesgos; Beto quita un estudio y vuelven los riesgos de antes" "$(conf "$RIESGOS and $SIN_ESTUDIO")"
primero ana "$(formatos false false)"
primero ana "$(formatos true false false false)"
primero beto "$(formatos true true true false)"
ana "$(formatos false false true false)" >/dev/null
caso formatos-deshacer "Ana deshace sus riesgos y vuelve el estudio que quitó Beto" "$(conf "$SIN_ESTUDIO and ($RIESGOS) is not true")"

echo "Guardias"
guardia() { q -c "select id from public.guardias where $DE_S and nombre = '$1'"; }
en_rotacion() { quedo "select '$(guardia "$1")'::uuid = any (app.orden_vigente('$S'))"; }
primero ana "select app.fn_guardias_iniciar(array['A', 'B', 'C'])"
VISTO="$(q -c "select app.orden_vigente('$S')")"
primero beto "select app.fn_guardia_crear('X')"
ana "select app.fn_ordenar_rotacion('$VISTO', jsonb_build_object('orden', '$VISTO'::uuid[]))" >/dev/null
caso guardias-orden "Beto crea una guardia; Ana guarda el orden que veía y la nueva queda activa fuera de la rotación" "$(en_rotacion X)"

a_la_vez "select app.fn_guardia_crear('P')" "select app.fn_guardia_crear('Q')"
caso guardias-a-la-vez "los dos crean una guardia en el mismo momento y una queda fuera de la rotación" \
  "$([[ "$(en_rotacion P)$(en_rotacion Q)" == tt ]] && echo t || echo f)"

guardias_son() { q -c "select app.orden_vigente('$S')"; }
VISTO="$(guardias_son)"
invertido() { echo "(select array_agg(x order by i desc) from unnest('$VISTO'::uuid[]) with ordinality l(x, i))"; }
trocado() { echo "(select array_agg(x order by case i when 1 then 2 when 2 then 1 else i end) from unnest('$VISTO'::uuid[]) with ordinality l(x, i))"; }
ordenar_guardias() { echo "select app.fn_ordenar_rotacion($1, jsonb_build_object('orden', '$VISTO'::uuid[]))"; }
a_la_vez "$(ordenar_guardias "$(invertido)")" "$(ordenar_guardias "$(trocado)")"
caso guardias-orden-a-la-vez "los dos mueven el orden de las guardias en el mismo momento y a Beto no se le dice" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* && "$(guardias_son)" != "$VISTO" ]] && echo t || echo f)"

VISTO="$(guardias_son)"
fijar() { echo "select app.fn_fijar_rotacion(app.dia_de_guardia(now()), $1, jsonb_build_object('rotacion', (select
  jsonb_build_object('ancla', coalesce(r.ancla, r.desde), 'orden', r.orden) from public.guardia_rotaciones r
  where r.anulado_en is null and r.orden = '$VISTO'::uuid[] limit 1)))"; }
a_la_vez "select app.fn_guardia_crear('N')" "$(fijar "'$VISTO'::uuid[]")"
caso guardias-arranque-a-la-vez "Ana crea una guardia mientras Beto cambia el arranque y la nueva queda fuera de la rotación" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* && "$(en_rotacion N)" == t ]] && echo t || echo f)"

CLAVE="$(uuid)"
PGAPPNAME="gua-${S:0:8}" ana "begin; select app.fn_guardia_crear('M', '$CLAVE'); select pg_sleep(1); commit;" >/dev/null &
sleep 0.3
X="$(ana "select app.fn_guardia_crear('M', '$CLAVE')")"
wait
caso repetir-guardia "repetir la misma guardia por mala señal contesta que ya existe en vez de darla por guardada" \
  "$([[ -n "$X" && "$X" == "$(guardia M)" ]] && echo t || echo f)"

visto_en() { [[ -z "$1" ]] && echo '{"guardia": null}' || echo "{\"guardia\": \"$(guardia "$1")\"}"; }
asignar() { echo "select app.fn_asignar_guardia('$1', '$(guardia "$2")', p_visto => '$(visto_en "$3")')"; }  # quién, guardia, la que veía
en_guardia() { quedo "select g.nombre = '$2' from public.guardia_asignaciones a join public.guardias g on g.id = a.guardia_id
  where a.residente_id = '$1' and a.anulado_en is null and a.hasta is null"; }
primero ana "$(asignar "${R[2]}" A "")"
primero ana "$(asignar "${R[2]}" B A)"
beto "$(asignar "${R[2]}" C A)" >/dev/null
caso guardia-residente "Ana lo pasa a la B; Beto, que lo veía en la A, lo pasa a la C" "$(en_guardia "${R[2]}" B)"

echo "En el mismo momento"
# Ana guarda y tarda un segundo en terminar; Beto guarda mientras tanto, con lo que los dos veían.
# Deja en X lo que se le contestó a Beto. ANTES y CON: otra persona en el lugar de Ana y de Beto.
a_la_vez() {
  PGAPPNAME="gua-${S:0:8}" "${ANTES:-ana}" "begin; $1; select pg_sleep(1); commit;" >"$TMP/ana" &
  for _ in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'gua-${S:0:8}' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.05
  done
  X="$("${CON:-beto}" "$2")"
  wait
  [[ "$(<"$TMP/ana")" != RECHAZO* ]] || { echo "  ✗ preparación: a la vez → $(<"$TMP/ana")"; exit 1; }
}
choca() { [[ "$X" == "RECHAZO PT409"* && "$1" == t ]] && echo t || echo f; }
a_la_vez "$(rotacion "${R[2]}" true "current_date + 40")" "$(rotacion "${R[2]}" true "current_date + 50")"
caso a-la-vez-rotacion "los dos ponen el fin de la rotación y queda el segundo" \
  "$(choca "$(quedo "select fin_rotacion = current_date + 40 from public.residentes where personal_id = '${R[2]}'")")"
a_la_vez "$(asignar "${R[1]}" A "")" "$(asignar "${R[1]}" B "")"
caso a-la-vez-guardia "los dos le ponen guardia y queda la segunda" "$(choca "$(en_guardia "${R[1]}" A)")"
dia() { echo "select app.fn_guardar_dias('${D[3]}', 'quirofano', '{$1}', '{\"dias\": []}')"; }
a_la_vez "$(dia 1)" "$(dia 2)"
caso a-la-vez-dias "cada quien agrega un día y queda uno" "$([[ "$X" != RECHAZO* && "$(dias "${D[3]}")" == 1,2 ]] && echo t || echo f)"
SOL=("$(uuid)" "$(uuid)")
q -c "insert into privado.solicitudes_acceso (id, unidad_id, servicio_id, invitacion_id, nombre, nombre_buscable, categoria, equipo, matricula)
  select x, i.unidad_id, i.servicio_id, i.id, 'Solicita Ficticia', 'solicita ficticia', 'medico_base', sha256(convert_to(x::text, 'UTF8')), (14819000 + n)::text
    from privado.invitaciones_registro i, unnest(array['${SOL[0]}', '${SOL[1]}']::uuid[]) with ordinality u(x, n) where i.$DE_S and i.revocado_en is null"
resolver() { echo "select app.fn_$1_solicitudes(array['$2']::uuid[], '{\"$2\": \"pendiente\"}')"; }
solicitud() { quedo "select estado = '$2' from privado.solicitudes_acceso where id = '$1'"; }
a_la_vez "$(resolver rechazar "${SOL[0]}")" "$(resolver autorizar "${SOL[0]}")"
caso a-la-vez-no-autorizar "no autorizar y autorizar a la vez: vale la primera respuesta y se avisa" "$(choca "$(solicitud "${SOL[0]}" rechazada)")"
a_la_vez "$(resolver autorizar "${SOL[1]}")" "$(resolver rechazar "${SOL[1]}")"
caso a-la-vez-autorizar "autorizar y no autorizar a la vez: vale la primera respuesta y se avisa" "$(choca "$(solicitud "${SOL[1]}" autorizada)")"

VISTO='{"nombre": "Eva Pérez Ficticia", "grupo": "colegiada_medico", "servicio_origen": "Anestesiología"}'
CON=moderadora a_la_vez "$(de_colegiada "'Eva de Ana'" null "$VISTO")" "$(de_colegiada "'Eva de Mode'" null "$VISTO")"
caso a-la-vez-colegiada "los dos corrigen el nombre y queda el segundo" \
  "$(choca "$(quedo "select nombre_completo = 'Eva de Ana' from public.personal where id = '$COL'")")"
a_la_vez "$(de_proveedor null "'Empresa Uno'" "Empresa de Ana")" "$(de_proveedor null "'Empresa Dos'" "Empresa de Ana")"
caso a-la-vez-proveedor "los dos cambian la empresa y queda la segunda" "$(choca "$(quedo "select $(empresa) = 'Empresa Uno'")")"
telefono() { echo "select app.fn_poner_telefono('${R[0]}', '$1', '{\"telefono\": $2}')"; }  # el nuevo, el que se veía
tiene_telefono() { quedo "select telefono = '$1' from privado.telefonos_personal where personal_id = '${R[0]}'"; }
a_la_vez "$(telefono 9995550101 null)" "$(telefono 9995550102 null)"
caso a-la-vez-telefono "los dos le ponen teléfono y queda el segundo" "$(choca "$(tiene_telefono 9995550101)")"
a_la_vez "$(telefono "" '"9995550101"')" "$(telefono 9995550103 '"9995550101"')"
caso a-la-vez-telefono-quitar "Ana lo quita mientras Beto lo cambia y a Beto no se le dice" \
  "$(choca "$(quedo "select not exists (select from privado.telefonos_personal where personal_id = '${R[0]}')")")"
primero ana "$(identidad "")"
CON=luz a_la_vez "$(identidad "$CIUDAD" "")" "$(identidad "$DELEGACION" "")"
caso a-la-vez-identidad "cada quien pone un renglón y queda uno" "$([[ "$X" != RECHAZO* ]] && conf \
  "membrete ->> 'ciudad' = 'Ciudad de Ana' and membrete ->> 'delegacion' = 'Delegación de Luz'" || echo f)"
primero ana "$(formatos false false)"
a_la_vez "$(formatos true false false false)" "$(formatos false true false false)"
caso a-la-vez-formatos "cada quien cambia un catálogo y queda uno" "$([[ "$X" != RECHAZO* ]] && conf "$RIESGOS and $SIN_ESTUDIO" || echo f)"
OTRO="$(q -c "select (enum_range(null::public.tipo_hospital))[2]")"
tipo_es() { echo "(select tipo_hospital = '$1' from public.unidades where id = '$U')"; }
primero ana "select app.fn_elegir_tipo_hospital(null)"
CON=luz a_la_vez "select app.fn_elegir_tipo_hospital('$TIPO', '{\"tipo\": null}')" "select app.fn_elegir_tipo_hospital('$OTRO', '{\"tipo\": null}')"
caso a-la-vez-tipo "las dos eligen el tipo de hospital y queda el segundo" "$(choca "$(quedo "select $(tipo_es "$TIPO")")")"
a_la_vez "select app.fn_elegir_tipo_hospital('$OTRO', '{\"tipo\": \"$TIPO\"}')" "$(espera 9)"
caso a-la-vez-tipo-y-espera "Beto ajusta la espera mientras Ana elige el tipo y se pierde" \
  "$(quedo "select app.umbral_espera_cama('$S') = 9 and $(tipo_es "$OTRO")")"
ANTES=beto CON=ana a_la_vez "$(espera 4)" "select app.fn_elegir_tipo_hospital('$TIPO', '{\"tipo\": \"$OTRO\", \"espera\": 9}')"
caso a-la-vez-espera-y-tipo "Ana elige el tipo mientras Beto ajusta la espera y se quita la de Beto" \
  "$(choca "$(quedo "select app.umbral_espera_cama('$S') = 4 and $(tipo_es "$OTRO")")")"
CON_CLAVE="select app.fn_cambiar_datos_proveedor('$PROV', 'Luis Clave', null, null, '{\"nombre\": \"Luis Provi Ficticio\"}', '$(uuid)')"
anotados() { q -c "select count(*) from public.eventos_acceso where personal_id = '$PROV' and tipo = 'proveedor_cambio'"; }
N="$(anotados)"
ANTES=beto a_la_vez "$CON_CLAVE" "$CON_CLAVE"
caso repetir-datos "repetir el mismo guardado por mala señal se rechaza o se anota dos veces" \
  "$([[ "$X" != RECHAZO* && "$(anotados)" == $((N + 1)) ]] && echo t || echo f)"

echo "Repetir por mala señal"
# repetido <quién> <sql>: el primer envío tarda en confirmar, el mismo llega otra vez a la mitad y otra más al final.
# Contesta «t» si las tres respuestas son la misma.
repetido() {
  local a b
  PGAPPNAME="gua-${S:0:8}" "$1" "begin; $2; select pg_sleep(1); commit;" >/dev/null &
  sleep 0.3
  a="$("$1" "$2")"
  wait
  b="$("$1" "$2")"
  [[ -n "$a" && "$a" != RECHAZO* && "$a" == "$b" ]] && echo t || echo f
}
una_persona() { quedo "select count(*) = 1 from public.personal where $DE_S and nombre_completo = '$1'"; }
ALTA="select app.fn_alta_residente('Residente Repetido', 'R1', '$(guardia A)', p_clave => '$(uuid)')"
caso repetir-alta-residente "repetir el alta sin matrícula crea dos veces al residente" \
  "$([[ "$(repetido ana "$ALTA")$(una_persona 'Residente Repetido')" == tt ]] && echo t || echo f)"
ALTA="select app.fn_alta_medico_base('Doctor Repetido', '6${MATRICULA:1}', null, true, '$(uuid)')"
caso repetir-alta-medico "repetir el alta del médico contesta que la matrícula ya existe en vez de darla por guardada" \
  "$([[ "$(repetido ana "$ALTA")$(una_persona 'Doctor Repetido')" == tt ]] && echo t || echo f)"
ALTA="select app.fn_alta_moderador('Moderador Repetido', '$(uuid)')"
caso repetir-alta-moderador "repetir el alta crea dos veces al moderador" \
  "$([[ "$(repetido moderadora "$ALTA")$(una_persona 'Moderador Repetido')" == tt ]] && echo t || echo f)"
TURNO="select numero from app.fn_turno_jefe('Paciente Repetido', 'duda', p_clave => '$(uuid)')"
caso repetir-turno "repetir el turno fuera de cupo por mala señal da dos turnos" \
  "$([[ "$(repetido ana "$TURNO")$(quedo "select count(*) = 1 from public.turnos where $DE_S and nombre = 'Paciente Repetido'")" == tt ]] && echo t || echo f)"
# La quitan mientras la moderadora repite el alta: la repetición espera y ya no contesta «listo».
MANDATO="$(q -c "select x.id from public.moderadores_colegiada x join public.personal p on p.id = x.personal_id
  where p.$DE_S and p.nombre_completo = 'Moderador Repetido' and x.anulado_en is null")"
ANTES=moderadora CON=moderadora a_la_vez "select app.fn_quitar_moderador('$MANDATO')" "$ALTA"
caso repetir-alta-moderador-quitado "se le contesta que el moderador quedó mientras se lo están quitando" \
  "$([[ "$X" == "RECHAZO PT409"* && "$(una_persona 'Moderador Repetido')" == t ]] && echo t || echo f)"
suplente() { # médico, desde, hasta, clave
  echo "select app.fn_nombrar_suplente($1, current_date + $2, current_date + $3, '{\"suplencias\": []}', '$4')"
}
suplencias() { q -c "select string_agg((desde - current_date) || '-' || (hasta - current_date), ',' order by desde)
  from public.suplencias_jefatura where personal_id = $1 and anulado_en is null"; }
caso repetir-suplencia "repetir la suplencia la registra dos veces" \
  "$([[ "$(repetido ana "$(suplente "$UNO" 10 12 "$(uuid)")")$(suplencias "$UNO")" == t10-12 ]] && echo t || echo f)"
# a_la_vez_luz <sql de Ana> <sql de Luz>: como a_la_vez, con la otra titular. Deja en X lo que se le contestó a Luz.
a_la_vez_luz() {
  PGAPPNAME="gua-${S:0:8}" ana "begin; $1; select pg_sleep(1); commit;" >/dev/null &
  sleep 0.3
  X="$(luz "$2")"
  wait
}
a_la_vez_luz "$(suplente "$DOS" 10 20 "$(uuid)")" "$(suplente "$DOS" 12 15 "$(uuid)")"
caso suplencia-a-la-vez-dentro "las dos titulares lo nombran a la vez, una dentro de la otra, y quedan dos suplencias" \
  "$([[ "$X" == *'"igual": true'* && "$(suplencias "$DOS")" == 10-20 ]] && echo t || echo f)"
a_la_vez_luz "$(suplente "$TRES" 10 20 "$(uuid)")" "$(suplente "$TRES" 15 25 "$(uuid)")"
caso suplencia-a-la-vez-encimada "las dos titulares lo nombran a la vez con días encimados y a Luz no se le avisa" \
  "$([[ "$X" == "RECHAZO PT409"* && "$(suplencias "$TRES")" == 10-20 ]] && echo t || echo f)"

echo "Baja y reactivar"
sin() { q -c "select app.proteger_guardados('$S', 'acceso', $1)" >/dev/null; }
baja() { echo "select app.fn_baja_persona($1, '$(uuid)')"; }
vuelve() { echo "select app.fn_reactivar_persona($1, $2::smallint, '$(uuid)')"; }  # quién, lugar del rol
en_plantilla() { quedo "select activo = $2 from public.personal where id = $1"; }
nombre_es() { quedo "select nombre_completo = '$2' from public.personal where id = $1"; }
primero ana "$(ordenar "$UNO, $DOS, $TRES")"
a_la_vez "$(ficha "$DOS" nombre_completo "'Doctor de Ana'" "'Doctor Dos'")" "$(ficha "$DOS" nombre_completo "'Doctor de Beto'" "'Doctor Dos'")"
caso a-la-vez-nombre "los dos corrigen el nombre y queda el segundo" "$(choca "$(nombre_es "$DOS" 'Doctor de Ana')")"
a_la_vez "$(ficha "$DOS" telegram_usuario "'@de_ana'" null)" "$(ficha "$DOS" telegram_usuario "'@de_beto'" null)"
caso a-la-vez-telegram "los dos ponen el Telegram y queda el segundo" \
  "$(choca "$(quedo "select telegram_usuario = '@de_ana' from public.personal where id = $DOS")")"
a_la_vez "$(ficha "'${R[0]}'" grado "'R4'" "'R2'")" "$(ficha "'${R[0]}'" matricula "'5${MATRICULA:1}'" null)"
caso a-la-vez-grado-y-matricula "uno cambia el grado y otro la matrícula, y a uno se le rechaza" "$([[ "$X" != RECHAZO* ]] && quedo \
  "select grado = 'R4' and matricula = '5${MATRICULA:1}' from public.residentes where personal_id = '${R[0]}'" || echo f)"

a_la_vez "$(baja "$DOS")" "$(ficha "$DOS" nombre_completo "'Doctor Dos Bis'" "'Doctor de Ana'")"
caso a-la-vez-baja-y-nombre "Ana lo da de baja mientras Beto corrige el nombre y se pierde uno" \
  "$([[ "$X" != RECHAZO* && "$(en_plantilla "$DOS" false)$(nombre_es "$DOS" 'Doctor Dos Bis')" == tt ]] && echo t || echo f)"
a_la_vez "$(vuelve "$DOS" 2)" "$(ficha "$DOS" turno "'matutino'" null)"
caso a-la-vez-reactivar-y-turno "Ana lo reactiva mientras Beto le pone turno y se pierde uno" "$([[ "$X" != RECHAZO* ]] && quedo \
  "select p.activo and m.turno = 'matutino' and m.orden_rol = 2 from public.personal p join public.medicos_base m on m.personal_id = p.id where p.id = $DOS" || echo f)"
a_la_vez "$(ficha "$DOS" matricula "'4${MATRICULA:1}'" "'$MATRICULA'")" "$(baja "$DOS")"
caso a-la-vez-matricula-y-baja "Ana cambia la matrícula mientras Beto lo da de baja y se pierde uno" "$([[ "$X" != RECHAZO* && "$(en_plantilla "$DOS" false)" == t ]] && quedo \
  "select matricula = '4${MATRICULA:1}' and orden_rol is null from public.medicos_base where personal_id = $DOS" || echo f)"
primero ana "$(vuelve "$DOS" 2)"
a_la_vez "$(baja "$DOS")" "$(baja "$DOS")"
caso a-la-vez-dos-bajas "los dos lo dan de baja y al segundo se le rechaza" \
  "$([[ "$X" == *'"igual": true'* && "$(en_plantilla "$DOS" false)" == t ]] && echo t || echo f)"
primero ana "$(baja "$TRES")"
a_la_vez "$(vuelve "$DOS" 2)" "$(vuelve "$TRES" 2)"
caso a-la-vez-mismo-lugar "reactivan a dos médicos al mismo lugar del rol y uno se queda sin lugar" \
  "$([[ "$X" != RECHAZO* && "$(quedo "select $(lugar "$DOS") = 2 and $(lugar "$TRES") = 3")" == t ]] && echo t || echo f)"
a_la_vez "$(baja "$UNO")" "$(ordenar "$TRES, $UNO, $DOS" "$UNO, $DOS, $TRES")"
caso a-la-vez-baja-y-rol "Ana lo da de baja mientras Beto ordena el rol: vuelve al rol estando de baja o se pierde el orden" \
  "$([[ "$X" != RECHAZO* && "$(quedo "select $(lugar "$UNO") is null and $(lugar "$TRES") = 1 and $(lugar "$DOS") = 2")" == t ]] && echo t || echo f)"
a_la_vez "$(ordenar "$DOS, $TRES" "$TRES, $DOS")" "$(vuelve "$UNO" 1)"
caso a-la-vez-rol-y-reactivar "Ana ordena el rol mientras Beto lo reactiva en un lugar ocupado" \
  "$([[ "$X" != RECHAZO* && "$(quedo "select $(lugar "$UNO") = 3 and $(lugar "$DOS") = 1 and $(lugar "$TRES") = 2")" == t ]] && echo t || echo f)"
ANTES=ana CON=luz a_la_vez "$(baja "'$LUZ'")" "$(baja "'$ANA'")"
caso a-la-vez-dos-jefas "las dos titulares se dan de baja entre sí y el servicio se queda sin jefe" \
  "$([[ "$X" == RECHAZO* && "$(en_plantilla "'$ANA'" true)$(en_plantilla "'$LUZ'" false)" == tt ]] && echo t || echo f)"
primero ana "$(vuelve "'$LUZ'" null)"
LA_BAJA="$(baja "$UNO")"
caso repetir-baja "repetir la baja por mala señal pierde el lugar del rol que tenía" \
  "$([[ "$(repetido ana "$LA_BAJA")" == t && "$(ana "$LA_BAJA")" == *'"lugar": 3'* ]] && echo t || echo f)"
LA_VUELTA="$(vuelve "$UNO" 3)"
caso repetir-reactivar "repetir la reactivación por mala señal contesta otra cosa" \
  "$([[ "$(repetido ana "$LA_VUELTA")$(quedo "select $(lugar "$UNO") = 3")" == tt ]] && echo t || echo f)"
sin false
a_la_vez "$(ficha "$DOS" nombre_completo "'Doctor Apagado'" "'Doctor Dos Bis'")" "$(ficha "$DOS" nombre_completo "'Doctor Pisado'" "'Doctor Dos Bis'")"
caso apagado-mismo-dato "con la protección apagada, los dos corrigen el nombre y queda el segundo" "$(choca "$(nombre_es "$DOS" 'Doctor Apagado')")"
a_la_vez "$(baja "$DOS")" "$(ficha "$DOS" nombre_completo "'Doctor Dos'" "'Doctor Apagado'")"
caso apagado-baja-y-nombre "con la protección apagada, la baja y el nombre a la vez pierden uno" \
  "$([[ "$X" != RECHAZO* && "$(en_plantilla "$DOS" false)$(nombre_es "$DOS" 'Doctor Dos')" == tt ]] && echo t || echo f)"
sin true

caso vecina-intacta "los guardados tocaron al hospital vecino" "$([[ "$(huella_vecina)" == "$VECINA" ]] && echo t || echo f)"

cierre_de_casos
