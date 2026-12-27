#!/usr/bin/env bash
# Guardados de Piso cuando dos personas cambian lo mismo: alergias, crónicas, cama, estado, gravedad, salidas, fecha de
# alta, espera de cama, traslado, qué vigilar y ajustes del censo. Incluye sus «Deshacer», reintentos y rechazos de más.
# Uso: BD_LOCAL=<base> supabase/tests/guardados_piso.sh   (la base ya con migraciones)
# Ana y Beto son residentes; la jefatura guarda desde dos cuentas. Cada guardado es otra conexión, como `authenticated` y
# con los argumentos que manda la pantalla. Unidad propia de ids al azar, que se borra al terminar. Todo inventado.
set -euo pipefail
GUARDADOS_MODULO=piso
source "$(dirname "$0")/lib/guardados.sh"

export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
read -r UNIDAD SERVICIO ANA BETO JEFA JEFE R_ANA R_BETO P_JEFA P_JEFE <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 10)")"

limpiar() {
  local salida=$?
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id = '$SERVICIO';
delete from auditoria.cadenas where cadena_id = '$SERVICIO';
SQL
  if ! q -v unidades="$UNIDAD" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    salida=1
  fi
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$JEFA', '$JEFE')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

# «Qué vigilar» solo se anota en horas de entrega: la unidad vive donde ahora es mediodía, en una zona fija
# fuera de las de México: la regla (1352) se apaga solo para este alta.
q <<SQL >/dev/null
begin;
alter table public.unidades disable trigger zona_de_mexico;
insert into public.unidades (id, nombre, zona_horaria)
  select '$UNIDAD', 'Hospital guardados piso', 'Etc/GMT' || to_char(extract(hour from now() at time zone 'UTC')::int - 12, 'FMSG99');
alter table public.unidades enable trigger zona_de_mexico;
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  values ('$SERVICIO', '$UNIDAD', 40, '{"censo": {"entrega_hora_corte": "19:00"}}');
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$JEFA', false), ('$JEFE', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$R_ANA', '$UNIDAD', '$SERVICIO', 'residente', 'Ana Ficticia', null),
  ('$R_BETO', '$UNIDAD', '$SERVICIO', 'residente', 'Beto Ficticio', null),
  ('$P_JEFA', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefa Ficticia', '$JEFA'),
  ('$P_JEFE', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Ficticio', '$JEFE');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$R_ANA', '$UNIDAD', '$SERVICIO', 'R2'), ('$R_BETO', '$UNIDAD', '$SERVICIO', 'R3');
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SERVICIO', '$UNIDAD', 'personal', '$R_ANA', true, false, 'pin', true),
  ('$BETO', '$SERVICIO', '$UNIDAD', 'personal', '$R_BETO', true, false, 'pin', true);
insert into public.guardias (unidad_id, servicio_id, nombre)
  select '$UNIDAD', '$SERVICIO', n from unnest(array['A', 'B', 'C', 'D']) n;
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
  select '$UNIDAD', '$SERVICIO', d - 1, d, array(select id from public.guardias where servicio_id = '$SERVICIO' order by nombre)
    from app.dia_de_guardia_de('$SERVICIO', now()) d;
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  select '$UNIDAD', '$SERVICIO', p, r.entrega, app.dia_de_guardia_de('$SERVICIO', now()) - 30
    from unnest(array['$R_ANA', '$R_BETO']::uuid[]) p, app.relevo_para('$SERVICIO', null, now()) r;
select app.proteger_guardados('$SERVICIO', 'piso', true);
select app.proteger_guardados('$SERVICIO', 'material', true);
commit;
SQL

como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
guarda() { { como "$1"; echo "select $2;"; } | q; }                       # el primero: tiene que guardarse
intenta() { { como "$1"; echo "select $2;"; } | q >>"$TMP/intentos" 2>&1 || true; } # el segundo: se guarda o se rechaza
a_la_vez() { # el primero tarda en confirmar; el segundo llega mientras tanto
  { como "$1"; echo "begin; select $2; select pg_sleep(0.8); commit;"; } | PGAPPNAME="g-$SERVICIO" q >/dev/null &
  local primero=$! i
  for i in $(seq 40); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'g-$SERVICIO' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  intenta "$3" "$4"
  wait "$primero"
}
si() { q -c "select coalesce(($1), false)"; }
queda() { si "select $1 from public.estancias where id = '$E'"; }
paciente() { si "select $1 from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = '$E'"; }
censo() { si "select $1 from (select app.config_censo('$SERVICIO') as c) x"; }

N=0
nuevo() { # [cama] [antecedentes] → E, sin pendientes abiertos
  N=$((N + 1))
  E="$(guarda "$ANA" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '90000000$(printf %02d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura',
    p_cama => nullif('${1:-}', ''), p_requiere_protocolo => false,
    ${2:-p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false}) ->> 'estancia_id';
    reset role;
    update public.pendientes set estado = 'cancelado', cerrado_en = now(), cerrado_por = '$R_ANA', cierre_nota = 'prueba'
     where servicio_id = '$SERVICIO' and estado = 'abierto'")"
}
con_cirugia() { # [mayor_medico]
  q -c "insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto,
            entrada_quirofano, salida_quirofano, sangrado_ml, mayor_medico, mayor_marcada_por, mayor_marcada_en)
          select unidad_id, servicio_id, paciente_id, id, 'piso', 'realizada', 'Osteosíntesis', now() - interval '4 hours',
                 now() - interval '2 hours', 300, ${1:-null}, case when ${1:-null} is not null then '$R_ANA'::uuid end,
                 case when ${1:-null} is not null then now() end
            from public.estancias where id = '$E' returning id"
}
version() { q -c "select version from public.estancias where id = '$E'"; }

echo "Antecedentes"
SIN="p_sin_contestar => array['alergias', 'cronicas', 'anticoagulante']"
# Como la pantalla: la respuesta, lo que se veía al tocar (de fábrica, «Sin preguntar») y una clave.
# Vacía es «Ninguna» o «No» tocados.
antecedente() {
  local ninguna=false
  [[ "$2" == '{}' ]] && ninguna=true
  echo "app.fn_contestar_antecedente('$E', '$1', '$2', '{\"$1\": ${3:-null}}', gen_random_uuid(), null, $ninguna)"
}
alergias() { antecedente alergias "$1"; }
nuevo A1 "$SIN"
a_la_vez "$ANA" "$(alergias '{Penicilina}')" "$BETO" "$(alergias '{Látex}')"
caso alergias-a-la-vez "Ana anota Penicilina y Beto, a la vez, Látex: solo queda Látex" \
  "$(paciente "p.alergias @> '{Penicilina,Látex}'")"
nuevo A2 "$SIN"
guarda "$ANA" "$(alergias '{Penicilina}')" >/dev/null
intenta "$BETO" "$(alergias '{}')"
caso alergias-ninguna "Ana anota Penicilina; Beto, con la hoja abierta desde antes, «Sin alergias conocidas»: se borra" \
  "$(paciente "p.alergias @> '{Penicilina}' and p.sin_alergias_conocidas is not true")"
nuevo A3 "$SIN"
guarda "$ANA" "$(antecedente cronicas '{diabetes}')" >/dev/null
intenta "$BETO" "$(antecedente cronicas '{hipertension}')"
caso cronicas "Ana anota diabetes; Beto, hipertensión: se borra diabetes" \
  "$(queda "comorbilidades @> '{diabetes,hipertension}'")"
# `nuevo` canceló las preguntas: nadie las contestó, así que las dos ven «Sin contestar» (1345).
guarda "$ANA" "$(antecedente anticoagulante '{Apixabán}')" >/dev/null
intenta "$BETO" "$(antecedente anticoagulante '{}')"
caso anticoagulante "Ana anota apixabán; Beto, «No toma»: se borra" "$(queda "anticoagulante and anticoagulante_detalle ~* 'apixab'")"
# Con la protección apagada, «Ninguna» o «No» sin ver lo de otra persona tampoco lo borra (1345).
q -c "select app.proteger_guardados('$SERVICIO', 'piso', false)" >/dev/null
nuevo A4 "$SIN"
guarda "$ANA" "$(alergias '{Penicilina}')" >/dev/null
intenta "$BETO" "$(alergias '{}')"
caso alergias-ninguna-apagada "Protección apagada: Ana anota Penicilina; Beto, «Ninguna»: se borra" \
  "$(paciente "p.alergias @> '{Penicilina}' and p.sin_alergias_conocidas is not true")"
guarda "$ANA" "$(antecedente cronicas '{diabetes}')" >/dev/null
intenta "$BETO" "app.fn_contestar_antecedente('$E', 'cronicas', '{}')"
caso cronicas-ninguna-apagada "Protección apagada: Ana anota diabetes; Beto, «Ninguna» desde la versión vieja: se borra" \
  "$(queda "comorbilidades @> '{diabetes}'")"
guarda "$ANA" "$(antecedente anticoagulante '{Apixabán}')" >/dev/null
intenta "$BETO" "$(antecedente anticoagulante '{}')"
caso anticoagulante-apagada "Protección apagada: Ana anota apixabán; Beto, «No»: se borra" \
  "$(queda "anticoagulante and anticoagulante_detalle ~* 'apixab'")"
q -c "select app.proteger_guardados('$SERVICIO', 'piso', true)" >/dev/null

echo "Cama y servicio"
# Como la pantalla (1419): la cama, la que se veía al abrir, si era de otro servicio y una clave.
cama() { # cama [la que veía] [¿de otro servicio?] [clave]
  echo "app.fn_cambiar_cama('$E', '$1', p_de_otro_servicio => ${3:-false},
    p_visto => '{\"cama\": {\"cama\": \"${2:-}\", \"ajena\": ${3:-false}}}', p_clave => '${4:-$(cat /proc/sys/kernel/random/uuid)}')"
}
nuevo B1
guarda "$ANA" "$(cama B2 B1)" >/dev/null
intenta "$BETO" "$(cama B3 B1)"
caso cama "Los dos ven B1; Ana pone B2 y Beto B3: queda B3" "$(queda "cama = 'B2'")"
nuevo B4
a_la_vez "$ANA" "$(cama B5 B4)" "$BETO" "$(cama B6 B4)"
caso cama-a-la-vez "Ana pone B5 y Beto, a la vez, B6: queda B6" "$(queda "cama = 'B5'")"
nuevo B7
CLAVE="$(cat /proc/sys/kernel/random/uuid)"
guarda "$ANA" "$(cama B8 B7 false "$CLAVE")" >/dev/null
guarda "$BETO" "$(cama B9 B8)" >/dev/null
intenta "$ANA" "app.fn_deshacer_en_censo('$E', '$CLAVE', gen_random_uuid())"
caso cama-deshacer "Ana pone B8, Beto la corrige a B9 y Ana deshace: regresa a B7" "$(queda "cama = 'B9'")"
nuevo B10
guarda "$ANA" "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Descontrol', false, 'MI-4')" >/dev/null
intenta "$BETO" "$(cama B11 B10)"
caso cama-tras-otro-servicio "Ana lo pasa a Medicina interna, cama MI-4; Beto, con la pantalla de antes, le pone B11" \
  "$(queda "cama = 'MI-4' and cama_ajena")"
nuevo B12
CAMBIO="$(guarda "$ANA" "app.fn_pasa_a_otro_servicio('$E', 'Medicina interna', 'Descontrol', false, 'MI-5') ->> 'cambio_id'")"
guarda "$BETO" "$(cama MI-9 MI-5 true)" >/dev/null
intenta "$ANA" "app.fn_deshacer_cambio_servicio('$CAMBIO')"
caso otro-servicio-deshacer "Ana lo pasa a MI-5, Beto corrige a MI-9 y Ana deshace: se borra lo de Beto" "$(queda "cama = 'MI-9'")"

echo "Estado y gravedad"
estado() { # estado motivo, y lo que se veía: estado motivo [deshace]
  echo "app.fn_cambiar_estado('$E', '$1', '$2', p_visto => '{\"estado\": {\"estado\": \"$3\", \"motivo\": \"$4\"}, \"deshace\": ${5:-false}}')"
}
nuevo C1
guarda "$ANA" "app.fn_actualizacion_diaria('$E', 'puede_irse')" >/dev/null
VIO="$(q -c "select estado_motivo from public.estancias where id = '$E'")"
guarda "$ANA" "app.fn_actualizacion_diaria('$E', 'empeoro', 'Fiebre')" >/dev/null
intenta "$BETO" "$(estado alta_demorada Papeleo listo_para_alta "$VIO")"
caso estado "Ana: «Empeoró»; Beto, con el alta lista en pantalla: «Alta demorada»" "$(queda "estado = 'en_evolucion'")"
nuevo C2
guarda "$ANA" "$(estado alta_demorada Papeleo en_evolucion 'Manejo médico')" >/dev/null
guarda "$BETO" "$(estado alta_demorada 'Sin ambulancia' alta_demorada Papeleo)" >/dev/null
intenta "$ANA" "$(estado en_evolucion 'Manejo médico' alta_demorada Papeleo true)"
caso estado-deshacer "Ana: alta demorada; Beto corrige la causa y Ana deshace: se borra la causa de Beto" \
  "$(queda "estado = 'alta_demorada' and estado_motivo = 'Sin ambulancia'")"
nuevo C3
con_cirugia >/dev/null
guarda "$ANA" "app.fn_marcar_grave('$E', true, 'Choque séptico', $(version))" >/dev/null
guarda "$BETO" "app.fn_salida_operado('$E', 'en_evolucion', 'Se agravó')" >/dev/null
intenta "$BETO" "app.fn_marcar_grave('$E', true, 'Sangrado', p_visto => '{\"grave\": {\"grave\": false, \"motivo\": null}}')"
caso grave-desde-salida "Ana: grave por «Choque séptico»; Beto, en la salida del operado, «Sangrado»: cambia el motivo" \
  "$(queda "grave and grave_motivo ~ 'Choque séptico'")"
nuevo C4
guarda "$ANA" "app.fn_dar_de_alta('$E', 0, null, gen_random_uuid())" >/dev/null
DIFERIDA="$(guarda "$ANA" "app.fn_diferir_alta('$E', false, null, null, gen_random_uuid()) ->> 'diferida_id'")"
guarda "$BETO" "app.fn_marcar_grave('$E', true, 'Choque séptico', $(version))" >/dev/null
intenta "$ANA" "app.fn_deshacer_diferir_alta('$DIFERIDA')"
caso diferir-alta-deshacer "Ana difiere el alta, Beto lo marca grave y Ana deshace: deja de estar grave" "$(queda "grave")"
nuevo C5
V="$(version)"
guarda "$ANA" "$(cama C6 C5)" >/dev/null
intenta "$BETO" "app.fn_marcar_grave('$E', true, 'Sangrado', $V)"
caso grave-tras-cama "Ana cambia la cama; a Beto se le rechaza marcarlo grave" "$(queda "cama = 'C6' and grave")"
nuevo C7
V="$(version)"
guarda "$ANA" "$(cama C8 C7)" >/dev/null
intenta "$BETO" "app.fn_corregir_diagnostico('$E', 'T14.2', 'Fractura de muñeca izquierda', 'izquierdo', $V)"
caso diagnostico-tras-cama "Ana cambia la cama; a Beto se le rechaza corregir el diagnóstico" \
  "$(queda "cama = 'C8' and diagnostico_texto = 'Fractura de muñeca izquierda'")"

echo "Alta y salidas"
HOY="$(q -c "select app.fecha_local(now(), app.zona_horaria_servicio('$SERVICIO'))")"
iniciar_alta() { ALTA="$(guarda "$ANA" "app.fn_dar_de_alta('$E', $1, null, gen_random_uuid()) ->> 'alta_id'")"; }
alta_en() { si "select fecha = date '$HOY' + $1 from public.altas_iniciadas where id = '$ALTA'"; }
nuevo D1
iniciar_alta 1
guarda "$ANA" "app.fn_cambiar_fecha_alta('$ALTA', 3)" >/dev/null
intenta "$BETO" "app.fn_cambiar_fecha_alta('$ALTA', 5)"
caso fecha-alta "Los dos ven mañana; Ana pone +3 y Beto +5: queda +5" "$(alta_en 3)"
nuevo D2
iniciar_alta 1
guarda "$ANA" "app.fn_cambiar_fecha_alta('$ALTA', 3)" >/dev/null
guarda "$BETO" "app.fn_cambiar_fecha_alta('$ALTA', 5)" >/dev/null
intenta "$ANA" "app.fn_cambiar_fecha_alta('$ALTA', p_fecha => date '$HOY' + 1)"
caso fecha-alta-deshacer "Ana pone +3, Beto +5 y Ana deshace: regresa a mañana" "$(alta_en 5)"
nuevo D3
iniciar_alta 0
intenta "$BETO" "app.fn_dar_de_alta('$E', 2, null, gen_random_uuid())"
caso dar-de-alta "Ana da de alta hoy; Beto, en dos días" "$(alta_en 0)"
nuevo D4
con_cirugia >/dev/null
guarda "$ANA" "app.fn_salida_operado('$E', 'alta')" >/dev/null
intenta "$BETO" "app.fn_salida_operado('$E', 'prealta')"
caso salida-operado "Ana marca «Alta»; Beto, con la pantalla de antes, «Prealta»: queda prealta" "$(queda "estado = 'listo_para_alta'")"
nuevo D5
con_cirugia >/dev/null
for _ in 1 2; do intenta "$ANA" "app.fn_salida_operado('$E', 'en_evolucion', 'Se agravó')"; done
caso salida-operado-reintento "Ana repite la misma salida por mala señal: queda dos veces" \
  "$(si "select count(*) = 1 from public.salidas_operado where estancia_id = '$E'")"
nuevo D6
guarda "$ANA" "app.fn_crear_pendiente('$E', 'otro', 'Curación')" >/dev/null
guarda "$BETO" "app.fn_crear_pendiente('$E', 'otro', 'Avisar resultado')" >/dev/null
intenta "$ANA" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'resueltos')"
caso egreso-pendiente-nuevo "Beto agrega un pendiente; Ana, que no lo vio, egresa con «ya se resolvieron»: se cierra" \
  "$(si "select estado = 'abierto' from public.pendientes where estancia_id = '$E' and descripcion = 'Avisar resultado'")"
nuevo D7
guarda "$ANA" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', null, 'resueltos')" >/dev/null
foto() {
  q -c "select md5(concat(e, p, (select count(*) from public.laboratorios where estancia_id = e.id),
                (select count(*) from public.entrega_vigilar where estancia_id = e.id),
                (select count(*) from public.esperas_de_cama where estancia_id = e.id and hasta is null)))
          from public.estancias e join public.pacientes p on p.id = e.paciente_id where e.id = '$E'"
}
ANTES="$(foto)"
for x in "$(cama D8 D7)" "$(alergias '{Penicilina}')" "app.fn_cambiar_estado('$E', 'alta_demorada', 'Papeleo')" \
  "app.fn_marcar_grave('$E', true, 'Sangrado')" "app.fn_guardar_vigilar('$E', '{Dolor}', '')" "app.fn_espera_cama('$E')" \
  "app.fn_contestar_material('$E', true)" \
  "app.fn_capturar_bateria('$E', now() - interval '1 minute', gen_random_uuid(), '{\"hb\": 9}', '[]', true)"; do
  intenta "$BETO" "$x"
done
caso tras-egreso "Ana egresa; lo que Beto tenía abierto cambia al paciente ya egresado" "$([[ "$(foto)" == "$ANTES" ]] && echo t)"

echo "Espera de cama y traslado"
desde_que() { q -c "select to_jsonb(desde) #>> '{}' from public.esperas_de_cama where estancia_id = '$E' and hasta is null"; }
en() { # lugar detalle [hora]: como la pantalla (1419), los dos abrieron con «Urgencias» sin detalle
  echo "app.fn_espera_cama('$E', p_lugar => '$1', p_detalle => nullif('$2', ''), p_desde => ${3:-null}, p_clave => gen_random_uuid(),
    p_visto => '{\"donde\": {\"lugar\": \"urgencias\", \"detalle\": null}, \"desde\": \"$ABRIO\"}')"
}
espera() { si "select $1 from public.esperas_de_cama where estancia_id = '$E' and hasta is null"; }
nuevo
ABRIO="$(desde_que)"
guarda "$ANA" "$(en recuperacion '')" >/dev/null
intenta "$BETO" "$(en urgencias 'Pasillo 3')"
caso espera-lugar "Ana: está en recuperación; Beto solo anota «Pasillo 3»: vuelve a urgencias" "$(espera "lugar = 'recuperacion'")"
nuevo
ABRIO="$(desde_que)"
guarda "$ANA" "$(en urgencias 'Cama 4')" >/dev/null
intenta "$BETO" "$(en urgencias '' "now() - interval '1 minute'")"
caso espera-detalle "Ana anota «Cama 4»; Beto, la hora de llegada: se borra «Cama 4»" \
  "$(espera "detalle = 'Cama 4' and desde < now() - interval '50 seconds'")"
traslado() { echo "app.fn_envio_tercer_nivel('$E', true, now() + interval '$1 days', $2, '$3')"; }
nuevo F1
guarda "$ANA" "$(traslado 0 "'F-123'" 'Hospital Dos')" >/dev/null
intenta "$BETO" "$(traslado 1 null 'Hospital Tres')"
caso traslado "Ana anota folio F-123 y Hospital Dos; Beto, Hospital Tres: queda Hospital Tres con el folio de Ana" \
  "$(queda "envio_tercer_nivel_folio = 'F-123' and envio_tercer_nivel_destino = 'Hospital Dos'")"
nuevo F2
guarda "$BETO" "$(traslado 0 null 'Hospital Tres')" >/dev/null
guarda "$ANA" "$(traslado 0 "'F-123'" 'Hospital Dos')" >/dev/null
intenta "$BETO" "app.fn_envio_tercer_nivel('$E', false)"
caso traslado-deshacer "Beto registra el traslado, Ana lo corrige y Beto deshace: se borra lo de Ana" \
  "$(queda "envio_tercer_nivel and envio_tercer_nivel_folio = 'F-123'")"

echo "Entrega y cirugía"
nuevo G1
guarda "$ANA" "app.fn_guardar_vigilar('$E', '{Sangrado}', 'Hb a las 12')" >/dev/null
intenta "$BETO" "app.fn_guardar_vigilar('$E', '{Dolor}', '')"
caso vigilar "Ana: Sangrado y «Hb a las 12»; Beto toca Dolor: solo queda Dolor" \
  "$(si "select 'Sangrado' = any (etiquetas) and texto ~ 'Hb a las 12' from public.entrega_vigilar where estancia_id = '$E'")"
nuevo G2
VIO="$(q -c "select jsonb_build_object('cirugia', false, 'material', null, 'estado', jsonb_build_object('estado', estado, 'motivo', estado_motivo))
  from public.estancias where id = '$E'")"
guarda "$ANA" "app.fn_responder_cirugia('$E', true, true, '$VIO', gen_random_uuid())" >/dev/null
intenta "$BETO" "app.fn_responder_cirugia('$E', false, null, '$VIO', gen_random_uuid())"
caso requiere-cirugia "Ana: sí requiere cirugía, con material; Beto: no. Queda sin protocolo y con material" \
  "$(queda "requiere_protocolo and requiere_material")"
nuevo G3
CIRUGIA="$(con_cirugia true)"
intenta "$BETO" "app.fn_marcar_cirugia_mayor('$CIRUGIA', false)"
caso cirugia-mayor "El cierre dice cirugía mayor; Beto, al completar el ingreso, dice que no" \
  "$(si "select mayor_medico from public.cirugias where id = '$CIRUGIA'")"

echo "Ajustes del censo"
guarda "$JEFA" "app.fn_configurar_unidades_destino('{Hospital 1}')" >/dev/null
guarda "$JEFA" "app.fn_configurar_unidades_destino('{Hospital 1,Hospital 2}')" >/dev/null
intenta "$JEFE" "app.fn_configurar_unidades_destino('{Hospital 1,Hospital 3}')"
caso unidades-destino "La jefa agrega Hospital 2 y el jefe Hospital 3: se borra el 2" \
  "$(censo "c -> 'unidades_destino' @> '[\"Hospital 2\", \"Hospital 3\"]'")"
guarda "$JEFA" "app.fn_apagar_columnas_censo('{edad}')" >/dev/null
intenta "$JEFE" "app.fn_apagar_columnas_censo('{dias}')"
caso columnas "La jefa apaga Edad y el jefe Días: Edad se vuelve a prender" "$(censo "c -> 'columnas_apagadas' @> '[\"edad\", \"dias\"]'")"
guarda "$JEFA" "app.fn_configurar_cuota_adjuntos(30, 300)" >/dev/null
guarda "$JEFA" "app.fn_configurar_cuota_adjuntos(40, 300)" >/dev/null
intenta "$JEFE" "app.fn_configurar_cuota_adjuntos(30, 500)"
caso cuota-adjuntos "La jefa cambia los archivos y el jefe los megabytes: vuelven los archivos de antes" \
  "$(censo "(c ->> 'adjuntos_max_por_estancia')::numeric = 40 and (c ->> 'adjuntos_mb_por_estancia')::numeric = 500")"
CAMA="$(guarda "$JEFA" "(app.fn_alta_cama('H1', 7)).id")"
intenta "$JEFA" "app.fn_editar_cama('$CAMA', 'H2')"
caso cama-renombrar "Renombrar una cama del catálogo le borra su orden" \
  "$(si "select identificador = 'H2' and orden = 7 from public.camas where id = '$CAMA'")"

# Una llamada mal escrita no es un rechazo: el caso no estaría probando nada.
if grep -E 'ERROR:  42[0-9A-Z]{3}' "$TMP/intentos" | grep -v 'ERROR:  42501'; then exit 1; fi
cierre_de_casos
