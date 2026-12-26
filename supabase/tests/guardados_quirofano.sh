#!/usr/bin/env bash
# Guardados de Quirófano que se pisan: dos personas (Ana, jefa; Beto, suplente y moderador) cambian lo mismo, cada
# guardado en su propia conexión y con lo que manda la pantalla. Cada caso mira lo que quedó en la base.
# Uso: BD_LOCAL=<base> supabase/tests/guardados_quirofano.sh   (la base ya con migraciones)
# Crea dos unidades ficticias con ids al azar y las borra al terminar. Contexto: docs/propuestas/fase-1-guardados.md §2.
set -euo pipefail

GUARDADOS_MODULO=quirofano
source "$(dirname "$0")/lib/guardados.sh"

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
uuid() { q -c "select gen_random_uuid()"; }

TMP="$(mktemp -d)"
U="$(uuid)"; S="$(uuid)"; ANA="$(uuid)"; BETO="$(uuid)"; CA="$(uuid)"; CB="$(uuid)"; PM1="$(uuid)"; PM2="$(uuid)"
UV="$(uuid)"; SV="$(uuid)"; PV="$(uuid)"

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
  q -c "delete from auth.users where id in ('$CA', '$CB')" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpiar EXIT

# como <cuenta> <sql>: conexión nueva, como authenticated. Da la última salida, o «RECHAZO <código> …».
como() {
  local r
  r="$({ echo "set role authenticated;
    do \$c\$ begin perform set_config('request.jwt.claim.sub', '$1', false),
      set_config('request.jwt.claims', '{\"session_id\":\"' || gen_random_uuid() || '\"}', false); end \$c\$;"
    echo "$2"; } | psql -X -q -At -v VERBOSITY=verbose 2>&1 || true)"
  if [[ "$r" == *"ERROR:  "* ]]; then r="${r#*ERROR:  }"; echo "RECHAZO ${r%%$'\n'*}"; else echo "${r##*$'\n'}"; fi
}
ana() { como "$CA" "select $1"; }
beto() { como "$CB" "select $1"; }
# Lo que tiene que entrar para que el caso sirva: si se rechaza, la prueba se detiene.
entra() { local r; r="$("$@")"; [[ "$r" != RECHAZO* ]] || { echo "  ✗ preparación: $2 → $r" >&2; exit 1; }; echo "$r"; }
primero() { entra "$@" >/dev/null; }
quedo() { q -c "select coalesce(($1), false)"; }

q >/dev/null <<SQL
begin;
insert into public.unidades (id, nombre) values ('$U', 'Hospital guardados quirófano'), ('$UV', 'Hospital vecino');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$S', '$U', 'Ortopedia', 'gua-${S:0:8}'), ('$SV', '$UV', 'Ortopedia', 'gua-${SV:0:8}');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$S', '$U'), ('$SV', '$UV');
insert into auth.users (id, is_anonymous) values ('$CA', false), ('$CB', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$ANA', '$U', '$S', 'jefe', 'Ana Ficticia', '$CA'), ('$BETO', '$U', '$S', 'medico_base', 'Beto Ficticio', '$CB'),
  ('$PM1', '$U', '$S', 'colegiada_medico', 'Uróloga Ficticia', null), ('$PM2', '$U', '$S', 'colegiada_medico', 'Urólogo Ficticio', null),
  ('$PV', '$UV', '$SV', 'jefe', 'Vecina Ficticia', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values ('$BETO', '$U', '$S', '8' || lpad(floor(random() * 1e8)::bigint::text, 8, '0'));
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values ('$U', '$S', '$BETO', current_date - 2, current_date + 30);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select p, '$U', '$S', 'colegiada_medico', 'Urología' from unnest(array['$PM1', '$PM2']::uuid[]) p;
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$U', '$S');
select app.proteger_guardados('$S', 'quirofano', true);
commit;
SQL
primero ana "app.fn_estrenar_quirofano()"
primero ana "app.fn_nombrar_moderador('$BETO', '$S')"
servicio() { q -c "select id from public.servicios_hospital where unidad_id = '$U' and $1"; }
TYO="$(servicio "servicio_argus_id = '$S'")"; URO="$(servicio "nombre ilike 'urolog%'")"; CG="$(servicio "upper(abreviatura) = 'CG'")"
PROPIA="$(entra ana "app.fn_guardar_sala(null, '{\"nombre\":\"Propia\"}', null)")"
SALA="$(entra ana "app.fn_guardar_sala(null, '{\"nombre\":\"Colegiada\"}', null)")"
primero ana "app.fn_mesa_guardar_permitidos('$PROPIA', false, '[\"$TYO\"]')"
# Martes con esa semana sin festivo.
D="$(q -c "with h as (select app.lunes_de(app.hoy_de_la_unidad('$U')) + 15 + 7 * g as d from generate_series(0, 5) g)
  select min(d) from h where not exists (select from app.festivos_de_unidad('$U', d - 1, d + 3))")"
version() { q -c "select version from public.$1 where id = '$2'"; }
huella_vecina() {
  q -c "select md5(concat((select c::text from public.configuracion_servicio c where servicio_id = '$SV'),
    (select string_agg(p::text, '' order by id) from public.personal p where unidad_id = '$UV'),
    (select string_agg(h::text, '' order by id) from public.servicios_hospital h where unidad_id = '$UV')))"
}
VECINA="$(huella_vecina)"

externa() { # nss, código, texto → cirugía de consulta externa lista para programar
  q <<SQL
with p as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
    values ('$U', '$S', '98012000$(printf %02d "$1")', '1M1990OR', 'Externa Ficticia $1') returning id),
  c as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
      diagnostico_cie10, diagnostico_texto)
    select '$U', '$S', id, 'externa', $2, $3, 'S72.0', 'Fractura ficticia Garden IV' from p returning id)
insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por,
    declarado_en, enviada_el, clave_idempotencia)
  select '$U', '$S', id, 40, current_date - 3, current_date - 3, current_date - 3, '$ANA', now(), current_date - 2, gen_random_uuid()
    from c returning cirugia_id;
SQL
}
CX=(); for n in 0 1 2 3 4 5 6 7; do CX+=("$(externa "$n" "'47.09'" "'Operación ficticia $n'")"); done
SIN_CODIGO="$(externa 8 null null)"
programar() { # cirugía, día, espacio → programación
  entra ana "app.fn_ms_programar('cirugia', '$1', '$PROPIA', '$2', 'matutino', $3::smallint, false, 60) ->> 'programacion_id'"
}

echo "Mi servicio"
primero ana "app.fn_ordenar_cola('externa', array['${CX[2]}', '${CX[0]}', '${CX[1]}']::uuid[], '{\"orden\":[]}')"
beto "app.fn_ordenar_cola('externa', array['${CX[1]}', '${CX[0]}', '${CX[2]}']::uuid[], '{\"orden\":[]}')" >/dev/null
caso cola-orden "Ana sube la 3; Beto, que veía 1-2-3, sube la 2 y se pierde lo de Ana" \
  "$(quedo "select array_agg(cirugia_id order by posicion) = array['${CX[2]}', '${CX[0]}', '${CX[1]}']::uuid[]
     from public.cola_orden where servicio_id = '$S' and anulado_en is null")"

primero ana "app.fn_completar_codigo('$SIN_CODIGO', '47.01', 'Apéndice por laparoscopia', p_visto => '{\"operacion\":null}')"
beto "app.fn_completar_codigo('$SIN_CODIGO', '47.09', 'Apéndice abierta con lavado', p_visto => '{\"operacion\":null}')" >"$TMP/beto"
caso codigo-avisa "a Beto se le dice que guardó y quedó el código de Ana" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && echo t || echo f)"
caso codigo-primero "Beto pisa el código que Ana ya puso" \
  "$(quedo "select procedimiento_planeado_cie9 = '47.01' and procedimiento_planeado_texto = 'Apéndice por laparoscopia'
     from public.cirugias where id = '$SIN_CODIGO'")"

# datos <campo de la cirugía 3>
datos() { quedo "select $1 from public.cirugias where id = '${CX[3]}'"; }
P="$(programar "${CX[3]}" "$D" 1)"; V="$(version programaciones_quirofano "$P")"
primero ana "app.fn_ms_datos('$P', $V, '$ANA', null, 'Torre de artroscopia', '{\"cirujano\":null,\"notas\":null}', gen_random_uuid())"
beto "app.fn_ms_datos('$P', $V, null, '{\"paquetes\":2,\"tipo\":\"O+\"}', '', '{\"sangre\":null}', gen_random_uuid())" >/dev/null
caso datos-cirujano-sangre-notas "Ana pone cirujano y nota; Beto pone sangre: queda sin cirujano ni nota" \
  "$(datos "cirujano_id = '$ANA' and notas = 'Torre de artroscopia' and sangre_paquetes = 2")"
beto "app.fn_ms_datos('$P', $V, null, null, 'Arco en C', '{\"notas\":null}', gen_random_uuid())" >"$TMP/beto"
caso datos-mismas-notas "Beto pisa la nota que Ana ya puso, sin que se le avise" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && datos "notas = 'Torre de artroscopia'" || echo f)"

# En el mismo momento: Ana aún no termina de guardar cuando Beto guarda.
a_la_vez() { # sql de Ana, sql de Beto → deja lo que se le contestó a Beto en $TMP/beto
  PGAPPNAME="gua-${S:0:8}" como "$CA" "begin; select $1; select pg_sleep(1); commit;" >"$TMP/ana" &
  for _ in $(seq 100); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'gua-${S:0:8}' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.05
  done
  beto "$2" >"$TMP/beto"
  wait
  [[ "$(<"$TMP/ana")" != RECHAZO* ]] || { echo "  ✗ preparación: a la vez → $(<"$TMP/ana")"; exit 1; }
}
NOTA='{"notas":"Torre de artroscopia"}'
a_la_vez "app.fn_ms_datos('$P', $V, '$BETO', null, '', '{\"cirujano\":\"$ANA\"}')" \
  "app.fn_ms_datos('$P', $V, null, null, 'Con intensificador', '$NOTA')"
caso datos-a-la-vez-distintos "Ana cambia el cirujano y Beto la nota en el mismo momento: se pierde uno" \
  "$(datos "cirujano_id = '$BETO' and notas = 'Con intensificador' and sangre_paquetes = 2")"
NOTA="${NOTA/Torre de artroscopia/Con intensificador}"
a_la_vez "app.fn_ms_datos('$P', $V, null, null, 'De Ana', '$NOTA')" "app.fn_ms_datos('$P', $V, null, null, 'De Beto', '$NOTA')"
caso datos-a-la-vez-mismo "los dos cambian la nota en el mismo momento: queda la segunda" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && datos "notas = 'De Ana'" || echo f)"

# visto <programación>: lo que la pantalla sabe de su lugar. vtiempo: de su tiempo de sala.
visto_lugar() {
  q -c "select jsonb_build_object('colocada_en', colocada_en, 'lugar', jsonb_build_object('sala_id', sala_id, 'fecha', fecha,
      'turno', turno, 'espacio', espacio, 'turno_completo', turno_completo)) from public.programaciones_quirofano where id = '$1'"
}
vtiempo() { q -c "select jsonb_build_object('tiempo', duracion_min) from public.programaciones_quirofano where id = '$1'"; }
esta() { quedo "select $2 from public.programaciones_quirofano where id = '$1'"; }
dia() { q -c "select '$D'::date + $1"; }
P2="$(programar "${CX[4]}" "$D" 2)"; V="$(version programaciones_quirofano "$P")"; V2="$(version programaciones_quirofano "$P2")"
VISTO="$(visto_lugar "$P2")"
primero ana "app.fn_ms_duracion('$P', $V, 90, p_visto => '$(vtiempo "$P")')"
beto "app.fn_ms_mover('$P2', $V2, '$PROPIA', '$D', 'vespertino', 1::smallint, p_visto => '$VISTO')" >/dev/null
caso tiempo-y-mover "Ana cambia el tiempo de la 1.ª y a Beto se le rechaza mover la 2.ª" \
  "$(quedo "select (select duracion_min = 90 from public.programaciones_quirofano where id = '$P')
     and (select turno = 'vespertino' from public.programaciones_quirofano where id = '$P2')")"
V="$(version programaciones_quirofano "$P")"; VISTO="$(visto_lugar "$P")"
primero ana "app.fn_ms_duracion('$P', $V, 75, p_visto => '$(vtiempo "$P")')"
beto "app.fn_ms_mover('$P', $V, '$PROPIA', '$D', 'vespertino', 2::smallint, p_visto => '$VISTO')" >/dev/null
caso tiempo-y-mover-la-misma "Ana cambia el tiempo y a Beto se le rechaza mover la misma cirugía" \
  "$(esta "$P" "duracion_min = 75 and turno = 'vespertino'")"

P="$(programar "${CX[5]}" "$(dia 1)" 1)"
primero ana "app.fn_ms_mover('$P', null, '$PROPIA', '$(dia 1)', 'vespertino', 1::smallint, p_visto => '$(visto_lugar "$P")')"
DEJO="$(visto_lugar "$P")"
primero beto "app.fn_ms_mover('$P', null, '$PROPIA', '$(dia 2)', 'matutino', 1::smallint, false, true, p_visto => '$DEJO')"
ana "app.fn_ms_mover('$P', null, '$PROPIA', '$(dia 1)', 'matutino', 1::smallint, false, true, p_visto => '$DEJO')" >"$TMP/ana"
caso mover-deshacer "Beto la pasó a otro día; Ana deshace su cambio y la regresa al primero" \
  "$([[ "$(<"$TMP/ana")" == "RECHAZO PT409: Alguien lo cambió"* ]] && esta "$P" "fecha = '$(dia 2)'" || echo f)"

primero ana "app.fn_ms_duracion('$P', null, 90, p_visto => '$(vtiempo "$P")')"
DEJO="$(vtiempo "$P")"
primero beto "app.fn_ms_duracion('$P', null, 75, p_visto => '$DEJO')"
ana "app.fn_ms_duracion('$P', null, 60, p_visto => '$DEJO')" >/dev/null
caso tiempo-deshacer "Beto le puso otro tiempo; Ana deshace el suyo y vuelve al primero" "$(esta "$P" "duracion_min = 75")"

P="$(programar "${CX[6]}" "$(dia -1)" 1)"; DEJO="$(visto_lugar "$P")"
primero beto "app.fn_ms_mover('$P', null, '$PROPIA', '$(dia -1)', 'vespertino', 2::smallint, p_visto => '$DEJO')"
ana "app.fn_ms_desprogramar('$P', null, p_visto => '$DEJO')" >/dev/null
caso programar-deshacer "Beto ya la movió; Ana deshace haberla programado y se quita" "$(esta "$P" "liberada_en is null")"

CLAVE="$(uuid)"
primero ana "app.fn_ms_programar('cirugia', '${CX[7]}', '$PROPIA', '$(dia -1)', 'matutino', 1::smallint, false, 60, p_clave => '$CLAVE', p_visto => '{\"lugar\":null}')"
R="$(ana "app.fn_ms_programar('cirugia', '${CX[7]}', '$PROPIA', '$(dia -1)', 'vespertino', 1::smallint, false, 60, p_clave => '$CLAVE', p_visto => '{\"lugar\":null}')")"
caso programar-clave "la clave de un envío con otro lugar contesta «guardado» sin moverla" "$([[ "$R" == RECHAZO* ]] && echo t || echo f)"

# Tres en un turno: Ana las reordena, Beto también, y Ana deshace.
O=(); for n in 0 1 2; do O+=("$(programar "${CX[$n]}" "$(dia 3)" "$((n + 1))")"); done
orden() { local IFS=,; q -c "select jsonb_agg(x) from unnest(string_to_array('$*', ',')) x"; }
ordenar() { # visto, orden nuevo, arrastrada, versiones
  echo "app.fn_ms_ordenar_turno('$PROPIA', '$(dia 3)', 'matutino', (select jsonb_agg(case when x = '\"${3:-}\"' then
    jsonb_build_object('id', x, 'arrastrada', true) else x end) from jsonb_array_elements('$2') x), ${4:-null}, p_visto => '{\"orden\":$1}')"
}
van() { quedo "select jsonb_agg(id order by espacio) = '$1' from public.programaciones_quirofano
  where sala_id = '$PROPIA' and fecha = '$(dia 3)' and turno = 'matutino' and liberada_en is null"; }
X0="$(orden "${O[0]}" "${O[1]}" "${O[2]}")"; X1="$(orden "${O[2]}" "${O[0]}" "${O[1]}")"; X2="$(orden "${O[2]}" "${O[1]}" "${O[0]}")"
X3="$(orden "${O[1]}" "${O[2]}" "${O[0]}")"
primero ana "$(ordenar "$X0" "$X1" "${O[2]}")"
primero beto "$(ordenar "$X1" "$X2" "${O[1]}")"
ana "$(ordenar "$X1" "$X0")" >"$TMP/ana"
caso ordenar-deshacer "Beto volvió a acomodar el turno; Ana deshace y se pierde lo de Beto" \
  "$([[ "$(<"$TMP/ana")" == "RECHAZO PT409: Alguien lo cambió"* ]] && van "$X2" || echo f)"
VERSIONES="$(q -c "select jsonb_object_agg(id, version) from public.programaciones_quirofano where id in ('${O[0]}', '${O[1]}', '${O[2]}')")"
primero ana "app.fn_ms_duracion('${O[2]}', null, 75, p_visto => '{\"tiempo\":60}')"
beto "$(ordenar "$X2" "$X3" "" "'$VERSIONES'")" >/dev/null
caso tiempo-y-ordenar "Ana cambia el tiempo de una y a Beto se le rechaza acomodar el turno" "$(van "$X3")"
a_la_vez "$(ordenar "$X3" "$X1" "${O[0]}")" "$(ordenar "$X3" "$X2" "${O[2]}")"
caso ordenar-a-la-vez "los dos acomodan el turno en el mismo momento: queda el segundo" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409: Alguien lo cambió"* ]] && van "$X1" || echo f)"

# En fila: con el día ocupado llega primero Beto y luego Ana; al soltarlo, ninguno debe quedarse esperando al otro.
en_fila() { # día ocupado (y sala en $EN), sql de Beto, sql de Ana → lo que se les contestó, en $TMP/beto y $TMP/ana
  local n quien=1
  mkfifo "$TMP/ocupa"
  q <"$TMP/ocupa" >/dev/null 2>&1 &
  exec 7>"$TMP/ocupa"
  echo "begin; select app.mesa_bloquear_turno('${EN:-$PROPIA}', '$1');" >&7
  for _ in $(seq 100); do [[ "$(q -c "select count(*) from pg_locks where locktype = 'advisory' and granted
      and database = (select oid from pg_database where datname = current_database())")" -gt 0 ]] && break; sleep 0.05; done
  for persona in beto ana; do
    PGAPPNAME="fila-${S:0:8}" "$persona" "$2" >"$TMP/$persona" &
    for _ in $(seq 100); do
      n="$(q -c "select count(*) from pg_stat_activity where application_name = 'fila-${S:0:8}' and wait_event_type = 'Lock'")"
      [[ "$n" == "$quien" ]] && break
      sleep 0.05
    done
    [[ "$n" == "$quien" ]] || { echo "  ✗ preparación: $persona no esperó"; exit 1; }
    quien=2; shift
  done
  echo "commit;" >&7
  exec 7>&-
  wait
  rm "$TMP/ocupa"
}
sin_cruzarse() { [[ "$(<"$TMP/beto")$(<"$TMP/ana")" != *RECHAZO* ]] && echo t || echo f; }
a_mover() { # programación, día, turno, espacio
  echo "app.fn_ms_mover('$1', null, '$PROPIA', '$2', '$3', $4::smallint, false, true, p_visto => '$(visto_lugar "$1")')"
}
LUN="$(dia -1)"; VIE="$(dia 3)"
en_fila "$LUN" "app.fn_ms_prestar('$PROPIA', '$LUN', 'vespertino', false, null, 1, p_visto => '{\"prestado\":false}')" "$(a_mover "$P" "$LUN" matutino 2)"
caso fila-prestar-y-mover "Beto presta un espacio y Ana mueve la de junto, a la vez: se esperan entre sí y uno falla" "$(sin_cruzarse)"
primero ana "$(a_mover "$P" "$LUN" vespertino 2)"
PRE="$(q -c "select id from public.mesa_prestamos where unidad_id = '$U' and recuperado_en is null")"
en_fila "$LUN" "app.fn_ms_recuperar('$PRE', null, p_visto => '{\"prestado\":\"$PRE\"}')" "$(a_mover "$P" "$LUN" matutino 2)"
caso fila-recuperar-y-mover "Beto recupera el espacio y Ana mueve la de junto, a la vez: uno falla" "$(sin_cruzarse)"
en_fila "$VIE" "$(ordenar "$X1" "$X2" "${O[1]}")" "$(a_mover "${O[0]}" "$VIE" vespertino 1)"
caso fila-ordenar-y-mover "Beto acomoda el turno y Ana saca una, a la vez: uno falla" "$(sin_cruzarse)"
en_fila "$VIE" "app.fn_ms_duracion('${O[2]}', null, 90, p_visto => '{\"tiempo\":75}')" "$(a_mover "${O[1]}" "$VIE" vespertino 2)"
caso fila-tiempo-y-mover "Beto cambia el tiempo de una y Ana mueve la de junto, a la vez: uno falla" "$(sin_cruzarse)"
en_fila "$VIE" "$(a_mover "${O[2]}" "$LUN" vespertino 1)" "$(a_mover "$P" "$VIE" matutino 1)"
caso fila-mover-cruzado "Beto pasa una del viernes al lunes y Ana una del lunes al viernes, a la vez: uno falla" "$(sin_cruzarse)"
en_fila "$LUN" "$(a_mover "${O[2]}" "$VIE" matutino 2)" "$(a_mover "${O[2]}" "$LUN" matutino 2)"
caso fila-mover-la-misma "los dos mueven la misma, a la vez: queda la segunda" \
  "$([[ "$(<"$TMP/beto")" != RECHAZO* && "$(<"$TMP/ana")" == "RECHAZO PT409: Alguien lo cambió"* ]] && esta "${O[2]}" "fecha = '$VIE' and espacio = 2" || echo f)"

vigencia() { q -c "select quirofano ->> 'vigencia_$1' from public.configuracion_servicio where servicio_id = '$S'"; }
primero ana "app.fn_configurar_vigencias_externa(6, 3, 3, 20, null)"
primero ana "app.fn_configurar_vigencias_externa(9, 3, 3, 20, null, '{\"vpo\":6}')"
beto "app.fn_configurar_vigencias_externa(6, 3, 4, 20, null, '{\"laboratorios\":3}')" >/dev/null
caso vigencias-externa "Ana cambia la preoperatoria; Beto, los laboratorios: vuelve la preoperatoria de antes" \
  "$([[ "$(vigencia vpo_meses) $(vigencia labs_meses)" == "9 4" ]] && echo t || echo f)"
a_la_vez "app.fn_configurar_vigencias_externa(12, 3, 4, 20, null, '{\"vpo\":9}')" \
  "app.fn_configurar_vigencias_externa(1, 3, 4, 20, null, '{\"vpo\":9}')"
caso vigencias-a-la-vez "los dos cambian la misma vigencia en el mismo momento: queda la segunda" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* && "$(vigencia vpo_meses)" == 12 ]] && echo t || echo f)"

F="$(dia 7)"
primero ana "app.fn_ms_cerrar_fecha('$SALA', '$F', null, 'Fumigación', '{\"cierre\":null}')"
beto "app.fn_ms_cerrar_fecha('$SALA', '$F', null, 'Falla del aire', '{\"cierre\":null}')" >"$TMP/beto"
caso cerrar-fecha-avisa "a Beto se le dice que cerró y su motivo se tira" "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && echo t || echo f)"
caso cerrar-fecha-primero "Beto pisa el motivo de la fecha que Ana ya cerró" \
  "$(quedo "select array_agg(motivo) = array['Fumigación'] from public.sala_excepciones where sala_id = '$SALA' and fecha = '$F' and anulada_en is null")"

echo "Mesa y programación oficial"
primero ana "app.fn_mesa_poner_anestesiologo('$D', '$SALA', 'matutino', null, 'Dra. Ficticia Uno', '{\"filas\":{}}')"
beto "app.fn_mesa_poner_anestesiologo('$D', '$SALA', 'matutino', null, 'Dr. Ficticio Dos', '{\"nombre\":null}')" >/dev/null
caso anestesiologo "los dos ponen anestesiólogo al turno: queda el segundo" \
  "$(quedo "select array_agg(nombre) = array['Dra. Ficticia Uno'] from public.mesa_anestesiologos where unidad_id = '$U' and anulado_en is null")"

OTRO="$(uuid)"; P="$(uuid)"
q >/dev/null <<SQL
insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  values ('$OTRO', '$U', '$S', '$URO', 'Paciente Ficticio');
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
    cirugia_otro_id, estado, espacio, origen)
  select '$P', '$U', '$S', '$URO', '$SALA', '$D', 'matutino', ('$D'::date + time '08:00') at time zone z, ('$D'::date + time '09:00') at time zone z,
    '$OTRO', 'propuesta', 1, 'apartado' from app.zona_horaria_unidad('$U') z;
SQL
primero ana "app.fn_mesa_poner_procedencia('$P', 'Cama 218', '{\"procedencia\":null}')"
beto "app.fn_mesa_poner_procedencia('$P', 'Externo', '{\"procedencia\":null}')" >/dev/null
caso procedencia "los dos ponen la procedencia: queda la segunda" \
  "$(quedo "select procedencia = 'Cama 218' from public.cirugias_otros_servicios where id = '$OTRO'")"

requisitos() { quedo "select $2 from public.mesa_cirugia_datos where ref_tipo = 'cirugia' and ref_id = '$1'"; }
primero ana "app.fn_mesa_requisitos('cirugia', '${CX[0]}', '{\"donadores\":2}')"
beto "app.fn_mesa_requisitos('cirugia', '${CX[0]}', '{\"duracion_min\":70}')" >/dev/null
caso requisitos-distintos "Ana pone donadores y Beto el tiempo: se pierde uno" "$(requisitos "${CX[0]}" "donadores = 2 and duracion_min = 70")"
primero ana "app.fn_mesa_requisitos('cirugia', '${CX[1]}', '{\"donadores\":2}', p_visto => '{\"donadores\":0}')"
beto "app.fn_mesa_requisitos('cirugia', '${CX[1]}', '{\"donadores\":1}', p_visto => '{\"donadores\":0}')" >/dev/null
caso donadores "los dos ponen donadores: queda el segundo" "$(requisitos "${CX[1]}" "donadores = 2")"

echo "Servicios del hospital"
# Beto, que no vio el recién agregado, desmarca otro.
SOBRA="$(servicio "quitado_en is null and servicio_argus_id is null and id not in ('$TYO', '$URO', '$CG') order by nombre limit 1")"
LISTA="$(q -c "select string_agg(quote_literal(id), ',') from public.servicios_hospital
  where unidad_id = '$U' and quitado_en is null and id <> '$SOBRA'")"
VISTO="$(q -c "select jsonb_build_object('marcados', jsonb_agg(id)) from public.servicios_hospital where unidad_id = '$U' and quitado_en is null")"
NUEVO="$(entra ana "app.fn_guardar_servicio_hospital(null, '{\"nombre\":\"Clínica Nueva\",\"abreviatura\":\"Cnv\"}', null)")"
beto "app.fn_elegir_servicios_hospital(array[$LISTA]::uuid[], '$VISTO')" >/dev/null
caso servicios-elegir "Ana agrega un servicio; Beto desmarca otro y el de Ana se quita" \
  "$(quedo "select (select quitado_en is null from public.servicios_hospital where id = '$NUEVO')
     and (select quitado_en is not null from public.servicios_hospital where id = '$SOBRA')")"

# Los dos quitan, a la vez, uno distinto.
VISTO="$(q -c "select jsonb_build_object('marcados', jsonb_agg(id)) from public.servicios_hospital where unidad_id = '$U' and quitado_en is null")"
menos() { echo "select array(select x::uuid from jsonb_array_elements_text('$VISTO'::jsonb -> 'marcados') x where x <> '$1')"; }
a_la_vez "app.fn_elegir_servicios_hospital(($(menos "$NUEVO")), '$VISTO')" "app.fn_elegir_servicios_hospital(($(menos "$CG")), '$VISTO')"
caso servicios-a-la-vez "los dos desmarcan uno distinto en el mismo momento y vuelve el de Ana" \
  "$(quedo "select count(*) = 2 from public.servicios_hospital where id in ('$NUEVO', '$CG') and quitado_en is not null")"
primero ana "app.fn_elegir_servicios_hospital(($(menos "$NUEVO")), jsonb_build_object('marcados', ($(menos "$CG"))))"

NOMBRE="$(q -c "select jsonb_build_object('nombre', nombre) from public.servicios_hospital where id = '$CG'")"
primero ana "app.fn_guardar_servicio_hospital('$CG', '{\"nombre\":\"Cirugía de Ana\"}', null, '$NOMBRE')"
beto "app.fn_guardar_servicio_hospital('$CG', '{\"nombre\":\"Cirugía de Beto\"}', null, '$NOMBRE')" >/dev/null
caso servicio-nombre "los dos cambian el nombre del servicio: queda el segundo" \
  "$(quedo "select nombre = 'Cirugía de Ana' from public.servicios_hospital where id = '$CG'")"

V="$(version servicios_hospital "$URO")"
DEL_SERVICIO="$(q -c "select jsonb_build_object('icono', icono, 'abreviatura', abreviatura) from public.servicios_hospital where id = '$URO'")"
primero ana "app.fn_mesa_guardar_servicio('$URO', '{\"icono\":\"rinon\"}', $V, '$DEL_SERVICIO')"
beto "app.fn_mesa_guardar_servicio('$URO', '{\"abreviatura\":\"Urg\"}', $V, '$DEL_SERVICIO')" >/dev/null
caso servicio-icono-siglas "Ana cambia el icono y a Beto se le rechazan las siglas" \
  "$(quedo "select icono = 'rinon' and abreviatura = 'Urg' from public.servicios_hospital where id = '$URO'")"

echo "Salas y horario"
abiertos() { # menos <condición>
  q -c "select jsonb_agg(jsonb_build_object('dia', dia_semana, 'turno', turno)) from public.sala_semana_tipo
         where sala_id = '$SALA' and asignacion <> 'sin_turno' and not ($1)"
}
visto() { echo "jsonb_build_object('abiertos', '$1'::jsonb)"; }
cerrado() { q -c "select coalesce(bool_and(asignacion = 'sin_turno'), false) from public.sala_semana_tipo where sala_id = '$SALA' and ($1)"; }
SAB="dia_semana = 6 and turno ="; DOM="dia_semana = 7 and turno ="
V="$(version salas "$SALA")"; X="$(abiertos "$SAB 'matutino'")"; Y="$(abiertos "$DOM 'matutino'")"
ABRIO="$(abiertos false)"
a_la_vez "app.fn_mesa_guardar_dias_sala('$SALA', '$X', $V, $(visto "$ABRIO"))" "app.fn_mesa_guardar_dias_sala('$SALA', '$Y', $V, $(visto "$ABRIO"))"
caso sala-dias "Ana cierra un turno y a Beto se le rechaza cerrar otro" "$(cerrado "dia_semana in (6, 7) and turno = 'matutino'")"

ANTES="$(abiertos false)"; DEJO="$(abiertos "$SAB 'vespertino'")"
primero ana "app.fn_mesa_guardar_dias_sala('$SALA', '$DEJO', null, $(visto "$ANTES"))"
primero beto "app.fn_mesa_guardar_dias_sala('$SALA', '$(abiertos "$DOM 'vespertino'")', null, $(visto "$DEJO"))"
primero ana "app.fn_mesa_guardar_dias_sala('$SALA', '$ANTES', null, $(visto "$DEJO"))"
caso sala-dias-deshacer "Ana deshace su cierre y reabre el turno que cerró Beto" \
  "$([[ "$(cerrado "$DOM 'vespertino'")" == t ]] && quedo "select asignacion <> 'sin_turno' from public.sala_semana_tipo where sala_id = '$SALA' and $SAB 'vespertino'" || echo f)"

servicios() { echo "{\"todos\":false,\"servicios\":[\"${1// /\",\"}\"]}"; }
usan() { # servicios separados por espacio, visto
  echo "app.fn_mesa_guardar_permitidos('$SALA', false, '$(servicios "$1")'::jsonb -> 'servicios', null, '$2')"
}
TODOS='{"todos":true,"servicios":[]}'
primero ana "$(usan "$TYO $URO" "$TODOS")"
primero beto "$(usan "$TYO $URO $CG" "$(servicios "$TYO $URO")")"
ana "app.fn_mesa_guardar_permitidos('$SALA', true, null, null, '$(servicios "$TYO $URO")')" >"$TMP/ana"
caso sala-servicios-deshacer-avisa "a Ana se le dice que deshizo" "$([[ "$(<"$TMP/ana")" == "RECHAZO PT409"* ]] && echo t || echo f)"
caso sala-servicios-deshacer "Ana deshace su lista y se pierde el servicio que agregó Beto" \
  "$(quedo "select s.admite = 'lista' and exists (select from public.sala_servicios_permitidos p
       where p.sala_id = s.id and p.servicio_hospital_id = '$CG' and p.anulado_en is null)
     from public.salas s where s.id = '$SALA'")"
VISTO="$(servicios "$TYO $URO $CG")"
a_la_vez "$(usan "$TYO $URO" "$VISTO")" "$(usan "$URO $CG" "$VISTO")"
caso sala-servicios-a-la-vez "los dos quitan uno distinto en el mismo momento y vuelve el de Ana" \
  "$(quedo "select array_agg(servicio_hospital_id) = array['$URO']::uuid[] from public.sala_servicios_permitidos where sala_id = '$SALA' and anulado_en is null")"

a_la_vez "app.fn_guardar_festivo('$D', 'Fumigación', 'agregado', null, '{\"festivo\":null}')" \
  "app.fn_guardar_festivo('$D', 'Aniversario', 'agregado', null, '{\"festivo\":null}')"
caso festivo-a-la-vez "los dos agregan el mismo día en el mismo momento: queda el segundo, o se rechaza sin decir qué hay" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409: Alguien lo cambió"* ]] && quedo "select nombre = 'Fumigación' from public.festivos where unidad_id = '$U' and fecha = '$D' and anulado_en is null" || echo f)"

primero ana "app.fn_sala_renombrar('$SALA', 'Sala de Ana', '{\"nombre\":\"Colegiada\"}')"
beto "app.fn_sala_renombrar('$SALA', 'Sala de Beto', '{\"nombre\":\"Colegiada\"}')" >/dev/null
caso sala-nombre "los dos cambian el nombre de la sala: queda el segundo" \
  "$(quedo "select nombre = 'Sala de Ana' from public.salas where id = '$SALA'")"

FABRICA="$(entra ana "app.mesa_configuracion() -> 'hospital'")"
horario() { # turno que empieza media hora después (vacío: como de fábrica)
  q -c "select jsonb_agg((x -> 'horario') || jsonb_build_object('turno', x -> 'turno', 'jornada', x -> 'jornada')
      || case when x ->> 'turno' = '$1' and x ->> 'jornada' = 'entre_semana'
           then jsonb_build_object('primera', to_char((x -> 'horario' ->> 'primera')::time + interval '30 min', 'HH24:MI')) else '{}' end)
    from jsonb_array_elements('$FABRICA'::jsonb) x"
}
sin_horario() { q >/dev/null -c "set session_replication_role = replica" -c "delete from public.mesa_horarios where unidad_id = '$U'"; }
version_horario() { q -c "select max(version) from public.mesa_horarios where unidad_id = '$U' and sala_id is null and anulado_en is null"; }
los_dos_turnos() { # sala (null: el hospital)
  quedo "select count(*) = 2 from public.mesa_horarios h join jsonb_array_elements('$FABRICA'::jsonb) x
      on x ->> 'turno' = h.turno::text and x ->> 'jornada' = h.jornada::text
     where h.unidad_id = '$U' and h.sala_id is not distinct from $1 and h.anulado_en is null and h.jornada = 'entre_semana'
       and h.turno in ('matutino', 'vespertino') and h.primera = (x -> 'horario' ->> 'primera')::time + interval '30 min'"
}
MAT="$(horario matutino)"; VES="$(horario vespertino)"; IGUAL="$(horario '')"
VMAT='{"entre_semana:matutino:primera":"08:00"}'; VVES='{"entre_semana:vespertino:primera":"15:00"}'
primero ana "app.fn_mesa_guardar_horario(null, '$MAT', null, '$VMAT', gen_random_uuid())"
beto "app.fn_mesa_guardar_horario(null, '$VES', null, '$VVES', gen_random_uuid())" >/dev/null
caso horario-primera-vez "Ana cambia el matutino; Beto, el vespertino: vuelve el matutino de antes" "$(los_dos_turnos null)"

sin_horario; primero ana "app.fn_mesa_guardar_horario(null, '$IGUAL', null)"; V="$(version_horario)"
primero ana "app.fn_mesa_guardar_horario(null, '$MAT', $V, '$VMAT')"
beto "app.fn_mesa_guardar_horario(null, '$VES', $V, '$VVES')" >/dev/null
caso horario-turnos-distintos "Ana cambia el matutino y a Beto se le rechaza el vespertino" "$(los_dos_turnos null)"

sin_horario; primero ana "app.fn_mesa_guardar_horario(null, '$IGUAL', null)"; V="$(version_horario)"
a_la_vez "app.fn_mesa_guardar_horario(null, '$MAT', $V, '$VMAT')" "app.fn_mesa_guardar_horario(null, '$VES', $V, '$VVES')"
caso horario-a-la-vez "los dos guardan en el mismo momento con la misma versión y se pierde lo de uno" "$(los_dos_turnos null)"

# La primera vez no hay renglón que apartar.
sin_horario
a_la_vez "app.fn_mesa_guardar_horario(null, '$MAT', null, '$VMAT')" "app.fn_mesa_guardar_horario(null, '$VES', null, '$VVES')"
caso horario-primera-a-la-vez "los dos lo guardan por primera vez en el mismo momento y se pierde lo de uno" "$(los_dos_turnos null)"
sin_horario
a_la_vez "app.fn_mesa_guardar_horario(null, '$MAT', null, '$VMAT')" "app.fn_mesa_guardar_horario(null, '${MAT/08:30/09:00}', null, '$VMAT')"
caso horario-mismo-dato-a-la-vez "los dos cambian la misma hora por primera vez en el mismo momento: queda la segunda" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo "select app.mesa_horario_vigente('$U', null) ->> 'entre_semana:matutino:primera' = '08:30'" || echo f)"

sin_horario
a_la_vez "app.fn_mesa_guardar_horario('$SALA', '$MAT', null, '${VMAT/\{/\{\"propio\":false,}')" \
  "app.fn_mesa_guardar_horario('$SALA', '$VES', null, '${VVES/\{/\{\"propio\":false,}')"
caso horario-de-sala "Ana estrena el horario propio de la sala; Beto también y se pierde el matutino de Ana" "$(los_dos_turnos "'$SALA'")"

primero ana "app.fn_mesa_guardar_reglas(2::smallint, 180::smallint, null, 120::smallint)"
a_la_vez "app.fn_mesa_guardar_reglas(3::smallint, 180::smallint, null, 120::smallint, '{\"espacios\":2}')" \
  "app.fn_mesa_guardar_reglas(2::smallint, 180::smallint, null, 150::smallint, '{\"tiempo_sala\":120}')"
caso reglas "Ana pone 3 espacios; Beto cambia el tiempo de sala y vuelven a 2" \
  "$(quedo "select espacios_por_turno = 3 and tiempo_sala_min = 150 from public.quirofano_unidad where unidad_id = '$U'")"

echo "Colegiada y junta"
persona() { # persona → versión de sus datos ya guardados una vez
  primero ana "app.fn_guardar_persona_colegiada('$1', '{\"servicio_hospital_id\":\"$URO\",\"cargo\":\"Adscrito\"}', null)"
  q -c "select version from public.colegiada_personas where personal_id = '$1'"
}
V="$(persona "$PM1")"
ERA="$(q -c "select jsonb_build_object('nombre', nombre_completo) from public.personal where id = '$PM1'")"
a_la_vez "app.fn_guardar_persona_colegiada('$PM1', '{\"nombre\":\"Nombre De Ana\"}', $V, '$ERA')" \
  "app.fn_guardar_persona_colegiada('$PM1', '{\"nombre\":\"Nombre De Beto\"}', $V, '$ERA')"
caso colegiada-nombre "los dos corrigen el nombre: queda el segundo, aunque mande la versión" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo "select nombre_completo = 'Nombre De Ana' from public.personal where id = '$PM1'" || echo f)"
# Ana lo corrige desde la pantalla de Acceso, que guarda por su lado, mientras Beto lo hace desde Personas.
a_la_vez "app.fn_cambiar_datos_colegiada('$PM1', 'Desde Acceso', null, null)" \
  "app.fn_guardar_persona_colegiada('$PM1', '{\"nombre\":\"De Beto\"}', null, '{\"nombre\":\"Nombre De Ana\"}')"
caso colegiada-nombre-acceso "Ana corrige el nombre en Acceso y Beto en Personas, en el mismo momento: queda el segundo" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo "select nombre_completo = 'Desde Acceso' from public.personal where id = '$PM1'" || echo f)"
V="$(persona "$PM2")"
a_la_vez "app.fn_guardar_persona_colegiada('$PM2', '{\"cargo\":\"Jefe\"}', $V, '{\"cargo\":\"Adscrito\"}')" \
  "app.fn_guardar_persona_colegiada('$PM2', '{\"correo\":\"beto@ejemplo.mx\"}', $V, '{\"correo\":null}')"
caso colegiada-cargo-correo "Ana cambia el cargo y a Beto se le rechaza el correo" \
  "$(quedo "select cargo = 'Jefe' and correo = 'beto@ejemplo.mx' from public.colegiada_personas where personal_id = '$PM2'")"

J="$(q -c "select id from public.colegiada_juntas where unidad_id = '$U' and quitada_en is null limit 1")"; V="$(version colegiada_juntas "$J")"
HORA="$(q -c "select jsonb_build_object('hora', to_char(hora, 'HH24:MI')) from public.colegiada_juntas where id = '$J'")"
LIMITE="$(q -c "select jsonb_build_object('limite_hora', to_char(limite_hora, 'HH24:MI')) from public.colegiada_juntas where id = '$J'")"
a_la_vez "app.fn_guardar_junta('$J', '{\"hora\":\"12:30\"}', $V, '$HORA')" "app.fn_guardar_junta('$J', '{\"limite_hora\":\"16:00\"}', $V, '$LIMITE')"
caso junta-hora-limite "Ana cambia la hora de la junta y a Beto se le rechaza la hora límite" \
  "$(quedo "select hora = '12:30' and limite_hora = '16:00' from public.colegiada_juntas where id = '$J'")"
a_la_vez "app.fn_guardar_junta('$J', '{\"hora\":\"13:00\"}', null, '{\"hora\":\"12:30\"}')" \
  "app.fn_guardar_junta('$J', '{\"hora\":\"11:00\"}', null, '{\"hora\":\"12:30\"}')"
caso junta-hora-a-la-vez "los dos cambian la hora de la junta en el mismo momento: queda la segunda" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo "select hora = '13:00' from public.colegiada_juntas where id = '$J'" || echo f)"

K="$(uuid)"
q >/dev/null <<SQL
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en, cerrada_en, cerrada_por)
  select '$U', '$S', '$J', l, daterange(l, l + 7), now() - c, now() - c + interval '1 hour', now() - c + interval '3 hours', x,
      case when x is not null then '$ANA'::uuid end
    from (values (app.lunes_de(current_date) + 28, interval '9 hours', now() - interval '5 hours'),
                 (app.lunes_de(current_date) + 35, interval '2 hours', null)) w(l, c, x);
insert into public.colegiada_compromisos (id, unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id, texto, para_fecha, general, anotado_por)
  select '$K', '$U', '$S', id, '$URO', 'Traer sangre', current_date, true, '$ANA'
    from public.colegiada_ciclos where unidad_id = '$U' and cerrada_en is not null;
SQL
A="$(q -c "select id from public.colegiada_ciclos where unidad_id = '$U' and cerrada_en is null order by semana limit 1")"
junta_en() { q -c "select junta_en from public.colegiada_ciclos where id = '$A'"; }
EN="$(junta_en)"
mover() { echo "app.fn_mover_junta('$A', now() + interval '$1', null, jsonb_build_object('junta_en', '$EN'))"; }
a_la_vez "$(mover '1 hour')" "$(mover '3 hours')"
caso junta-mover "los dos mueven la junta de la semana en el mismo momento: queda la segunda" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo "select junta_movida_por = '$ANA' and junta_en < now() + interval '2 hours' from public.colegiada_ciclos where id = '$A'" || echo f)"

primero ana "app.fn_revisar_compromiso('$K', 'cumplido', null, '{\"estado\":\"pendiente\"}')"
beto "app.fn_revisar_compromiso('$K', 'no_cumplido', null, '{\"estado\":\"pendiente\"}')" >"$TMP/beto"
caso compromiso-avisa "a Beto se le dice que lo marcó" "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && echo t || echo f)"
caso compromiso "Ana lo marca cumplido y Beto no cumplido: queda lo de Beto" \
  "$(quedo "select estado = 'cumplido' and revisado_por = '$ANA' from public.colegiada_compromisos where id = '$K'")"
primero ana "app.fn_revisar_compromiso('$K', 'pendiente', null, '{\"estado\":\"cumplido\"}')"
a_la_vez "app.fn_revisar_compromiso('$K', 'no_cumplido', null, '{\"estado\":\"pendiente\"}')" \
  "app.fn_revisar_compromiso('$K', 'cumplido', null, '{\"estado\":\"pendiente\"}')"
caso compromiso-a-la-vez "los dos lo marcan en el mismo momento, distinto: queda el segundo" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo "select estado = 'no_cumplido' from public.colegiada_compromisos where id = '$K'" || echo f)"

# Acta y enlace de la semana (1467).
C="$(q -c "select id from public.colegiada_ciclos where unidad_id = '$U' and cerrada_en is not null")"
foto() { q -c "insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, recurso_tipo, recurso_id, subido_en)
  select x, '$U', '$S', 'otro', 'evidencia', '$S/otro/2026/12/' || x || '.jpg', 'image/jpeg', 1000, sha256(x::text::bytea), 'colegiada_acta', '$ACTA', now()
    from gen_random_uuid() x returning id"; }
ACTA="$(uuid)"
q >/dev/null -c "insert into public.colegiada_actas (id, unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en, generada_por)
  values ('$ACTA', '$U', '$S', '$C', 'acta', '90/2026', '{}', now(), '$ANA')"
F1="$(foto)"; F2="$(foto)"; F3="$(foto)"
quedo_foto() { quedo "select foto_archivo_id is not distinct from $1 from public.colegiada_actas where id = '$ACTA'"; }
foto_puesta() { q -c "select jsonb_build_object('foto', (select jsonb_build_object('subida_en', foto_subida_en) where foto_archivo_id is not null))
  from public.colegiada_actas where id = '$ACTA'"; }
SIN='{"foto":null}'
a_la_vez "app.fn_poner_foto_acta('$ACTA', '$F1', '$SIN')" "app.fn_poner_foto_acta('$ACTA', '$F2', '$SIN')"
caso foto-acta "Beto, que veía el acta sin foto, reemplaza la que Ana ya subió" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* ]] && quedo_foto "'$F1'" || echo f)"
VISTA="$(foto_puesta)"
primero beto "app.fn_quitar_foto_acta('$ACTA', '$VISTA')"
primero beto "app.fn_poner_foto_acta('$ACTA', '$F3', '$SIN')"
ana "app.fn_quitar_foto_acta('$ACTA', '$VISTA')" >/dev/null
caso foto-acta-quitar "Ana quita la foto que veía y se va la que Beto puso después" "$(quedo_foto "'$F3'")"
enlace() { # acción, enlace a la vista
  echo "app.fn_enlace_publico('$1', '$C', gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), 1, jsonb_build_object('enlace', $2))"
}
vigente() { q -c "select id from privado.colegiada_enlaces where ciclo_id = '$C' and apagado_en is null"; }
primero ana "$(enlace crear null)"; E0="$(vigente)"
a_la_vez "$(enlace cambiar "'$E0'")" "$(enlace cambiar "'$E0'")"
E1="$(vigente)"
caso enlace-cambiar "Ana cambió el enlace y ya compartió el nuevo; Beto cambia el que veía y deja sin abrir el de Ana" \
  "$([[ "$(<"$TMP/beto")" == "RECHAZO PT409"* && "$E1" != "$E0" ]] && quedo "select creado_por = '$ANA' from privado.colegiada_enlaces where id = '$E1'" || echo f)"
beto "$(enlace apagar "'$E0'")" >/dev/null
caso enlace-apagar "Beto apaga el enlace que veía y se apaga el nuevo de Ana" "$([[ "$(vigente)" == "$E1" ]] && echo t || echo f)"

# La mesa: dos moderadores mueven las mismas, en otra semana que ya se reparte.
DM="$(q -c "select app.lunes_de(app.hoy_de_la_unidad('$U')) + 51")"
q >/dev/null <<SQL
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select '$U', '$S', '$J', l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '2 days', now() + interval '3 days'
    from (select app.lunes_de('$DM')) x (l);
SQL
dm() { q -c "select '$DM'::date + $1"; }
primero ana "app.fn_mesa_guardar_permitidos('$SALA', true, null)"
MX=(); for n in 0 1 2; do MX+=("$(externa "$((n + 20))" "'47.09'" "'Operación ficticia de la mesa $n'")"); done
apartar() { # cirugía, espacio → programación
  entra ana "app.fn_mesa_apartar('cirugia', '$1', '$SALA', '$DM', 'matutino', $2::smallint, false, 60, p_visto => '{\"lugar\":null}') ->> 'programacion_id'"
}
P="$(apartar "${MX[0]}" 1)"; P2="$(apartar "${MX[1]}" 2)"
V="$(version programaciones_quirofano "$P")"; V2="$(version programaciones_quirofano "$P2")"; VISTO="$(visto_lugar "$P2")"
primero ana "app.fn_mesa_duracion('$P', $V, 90, p_visto => '$(vtiempo "$P")')"
beto "app.fn_mesa_mover('$P2', $V2, '$SALA', '$DM', 'vespertino', 1::smallint, p_visto => '$VISTO')" >/dev/null
caso mesa-tiempo-y-mover "Ana cambia el tiempo de la 1.ª y a Beto se le rechaza mover la 2.ª" \
  "$([[ "$(esta "$P" "duracion_min = 90")" == t ]] && esta "$P2" "turno = 'vespertino'" || echo f)"
V="$(version programaciones_quirofano "$P")"; VISTO="$(visto_lugar "$P")"
primero ana "app.fn_mesa_duracion('$P', $V, 75, p_visto => '$(vtiempo "$P")')"
beto "app.fn_mesa_liberar('$P', $V, p_visto => '$VISTO')" >/dev/null
caso mesa-tiempo-y-liberar "Ana cambia el tiempo y a Beto se le rechaza regresarla a la cola" "$(esta "$P" "liberada_en is not null")"

VISTO="$(visto_lugar "$P2")"
primero ana "app.fn_mesa_mover('$P2', null, '$SALA', '$(dm 1)', 'matutino', 1::smallint, p_visto => '$VISTO')"
DEJO="$(visto_lugar "$P2")"
primero beto "app.fn_mesa_mover('$P2', null, '$SALA', '$(dm 1)', 'vespertino', 1::smallint, p_visto => '$DEJO')"
ana "app.fn_mesa_mover('$P2', null, '$SALA', '$DM', 'vespertino', 1::smallint, p_visto => '$DEJO')" >"$TMP/ana"
caso mesa-mover-deshacer "Beto ya la movió; Ana deshace su cambio y la regresa" \
  "$([[ "$(<"$TMP/ana")" == "RECHAZO PT409: Alguien lo cambió"* ]] && esta "$P2" "fecha = '$(dm 1)' and turno = 'vespertino'" || echo f)"
primero ana "app.fn_mesa_duracion('$P2', null, 90, p_visto => '$(vtiempo "$P2")')"
primero beto "app.fn_mesa_duracion('$P2', null, 75, p_visto => '{\"tiempo\":90}')"
ana "app.fn_mesa_duracion('$P2', null, 60, p_visto => '{\"tiempo\":90}')" >/dev/null
caso mesa-tiempo-deshacer "Beto le puso otro tiempo; Ana deshace el suyo y vuelve al primero" "$(esta "$P2" "duracion_min = 75")"
ana "app.fn_mesa_liberar('$P2', null, p_visto => '$DEJO')" >/dev/null
caso mesa-apartar-deshacer "Beto ya la movió; Ana deshace haberla apartado y se quita" "$(esta "$P2" "liberada_en is null")"
CLAVE="$(uuid)"
otra_vez() { echo "app.fn_mesa_apartar('cirugia', '${MX[2]}', '$SALA', '$(dm 2)', '$1', 1::smallint, false, 60, p_clave => '$CLAVE', p_visto => '{\"lugar\":null}')"; }
primero ana "$(otra_vez matutino)"
caso mesa-apartar-clave "la clave de un envío con otro lugar contesta «guardado» sin moverla" "$([[ "$(ana "$(otra_vez vespertino)")" == RECHAZO* ]] && echo t || echo f)"

# Las mismas carreras en la mesa: la 1 y la 2 en el matutino; Beto alarga, aparta o propone mientras Ana mueve la de junto.
EN="$SALA"; MAR="$(dm 1)"
R1="$(entra ana "app.fn_mesa_apartar('cirugia', '$(externa 30 "'47.09'" "'Ficticia'")', '$SALA', '$MAR', 'matutino', 1::smallint, false, 60) ->> 'programacion_id'")"
R2="$(entra ana "app.fn_mesa_apartar('cirugia', '$(externa 31 "'47.09'" "'Ficticia'")', '$SALA', '$MAR', 'matutino', 2::smallint, false, 60) ->> 'programacion_id'")"
mesa_mover() { # programación, día, turno, espacio
  echo "app.fn_mesa_mover('$1', null, '$SALA', '$2', '$3', $4::smallint, p_visto => '$(visto_lugar "$1")')"
}
en_fila "$MAR" "app.fn_mesa_duracion('$R1', null, 90, p_visto => '{\"tiempo\":60}')" "$(mesa_mover "$R2" "$(dm 0)" vespertino 1)"
caso mesa-fila-tiempo-y-mover "Beto cambia el tiempo de una y Ana mueve la de junto, a la vez: uno falla" "$(sin_cruzarse)"
primero ana "$(mesa_mover "$R2" "$MAR" matutino 2)"
en_fila "$MAR" "app.fn_mesa_liberar('$R1', null, p_visto => '$(visto_lugar "$R1")')" "$(mesa_mover "$R2" "$MAR" vespertino 2)"
caso mesa-fila-liberar-y-mover "Beto regresa una a la cola y Ana mueve la de junto, a la vez: uno falla" "$(sin_cruzarse)"
propuesta() { # cirugía, día
  echo "jsonb_build_object('ref_tipo', 'cirugia', 'ref_id', '$1', 'sala_id', '$SALA', 'fecha', '$2', 'turno', 'matutino',
    'espacio', 2, 'duracion_min', 60, 'visto', '{\"lugar\":null}'::jsonb)"
}
L1="$(externa 32 "'47.09'" "'Ficticia'")"; L2="$(externa 33 "'47.09'" "'Ficticia'")"
en_fila "$MAR" "app.fn_mesa_apartar_lote(jsonb_build_array($(propuesta "$L1" "$MAR"), $(propuesta "$L2" "$(dm 2)")))" \
  "app.fn_mesa_apartar_lote(jsonb_build_array($(propuesta "$L2" "$(dm 2)"), $(propuesta "$L1" "$MAR")))"
caso mesa-fila-propuestas "los dos proponen las mismas dos, en otro orden: se esperan entre sí, o se apartan dos veces" \
  "$([[ "$(<"$TMP/beto")$(<"$TMP/ana")" != *RECHAZO* ]] && quedo "select count(*) = 2 from public.programaciones_quirofano where cirugia_id in ('$L1', '$L2') and liberada_en is null" || echo f)"

caso vecina-intacta "los guardados tocaron al hospital vecino" "$([[ "$(huella_vecina)" == "$VECINA" ]] && echo t || echo f)"

cierre_de_casos
