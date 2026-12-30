#!/usr/bin/env bash
# «¿Va a requerir cirugía?», «Iniciar protocolo quirúrgico» y «¿Requiere material?» al ingresar, con lo que se veía al abrir (1474):
# si otra persona contestó otra cosa se dice qué hay, quién y cuándo; todo va junto o no va nada; «Deshacer» regresa solo lo suyo.
# Dos conexiones de verdad, como `authenticated`; dos hospitales con la misma clave; protección apagada y encendida; y las
# llamadas de la versión anterior, con sus argumentos exactos.
# Uso: BD_LOCAL=<base> supabase/tests/1474_requiere_sin_pisarse.sh   (la base ya con migraciones)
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
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true), ('$JEFA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia', null), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio', null),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina', null), ('$P_JEFA', '$UA', '$SA', 'jefe', 'Jefa Ficticia', '$JEFA');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_BASE1', '$UA', '$SA', 'medico_base', 'Dra. Base Uno'), ('$P_BASE2', '$UA', '$SA', 'medico_base', 'Dr. Base Dos');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, orden_rol, matricula) values
  ('$P_BASE1', '$UA', '$SA', 1, '99474001'), ('$P_BASE2', '$UA', '$SA', 2, '99474002');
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
  { como "$1"; echo "begin; select $2; select pg_sleep(0.6); commit;"; } | PGAPPNAME="requiere-$SA" q >"$TMP/primera" 2>&1 &
  local primero=$! i
  for i in $(seq 60); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'requiere-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  SEGUNDA="$(pide "$3" "$4")"
  wait "$primero" || true
  PRIMERA="$(cat "$TMP/primera")"
}
N=0
nuevo() { # persona → E, en manejo médico con «¿Va a requerir cirugía?» abierta y el material sin contestar
  N=$((N + 1))
  E="$(pide "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
    p_nss => '9444000$(printf %03d "$N")', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura de prueba',
    p_requiere_protocolo => false, p_sin_alergias_conocidas => true, p_comorbilidades => '{}', p_anticoagulante => false) ->> 'estancia_id'")"
  [[ "$E" =~ ^[0-9a-f-]{36}$ ]] || { echo "  ✗ no ingresó: $E"; exit 1; }
  pide "$1" "app.fn_crear_pendiente('$E', 'preguntar_cirugia')" >/dev/null
}
de() { q -c "select coalesce(($1)::text, 'nada') from public.estancias where id = '$E'"; }
abierto() { q -c "select count(*) from public.pendientes where estancia_id = '$E' and tipo = '$1' and estado = 'abierto'"; }
foto() { # el paciente y lo que tiene abierto, sin versiones, horas de guardado ni desde cuándo está en ese estado (es otro tramo)
  q -c "select md5((to_jsonb(e) - '{version,actualizado_en,estado_desde}'::text[])::text) || ' ' ||
          coalesce((select string_agg(p.tipo::text, ' ' order by p.tipo::text) from public.pendientes p where p.estancia_id = e.id and p.estado = 'abierto'), '-')
          from public.estancias e where e.id = '$E'"
}
es() { # qué, lo que hay, lo esperado
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: «$2», no «$3»"; fallas=1; fi
}
dice() { # qué, texto, patrón
  if grep -qE "$3" <<<"$2"; then echo "  ✓ $1"; else echo "  ✗ $1: $2"; fallas=1; fi
}
uuid() { cat /proc/sys/kernel/random/uuid; }
vio() { # lo que se ve ahora, como lo arma la pantalla
  q -c "select jsonb_build_object('estado', jsonb_build_object('estado', e.estado, 'motivo', e.estado_motivo),
          'cirugia', case when exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'preguntar_cirugia' and p.estado = 'abierto')
                          then null else e.requiere_protocolo end,
          'material', case when exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')
                           then true else e.requiere_material end)
          from public.estancias e where e.id = '$E'"
}
cirugia() { echo "app.fn_responder_cirugia('$E', $1, $2, '$3', '${4:-$(uuid)}')"; }                      # sí/no material visto [clave]
inicia() { echo "app.fn_iniciar_protocolo('$E', array['ecg', 'rx_torax'], null, '${3:-$(uuid)}', $1, '$2')"; } # material visto [clave]
material() { echo "app.fn_requiere_material('$E', $1, '$2', '${3:-$(uuid)}')"; }                         # sí/no visto [clave]
deshaz() { echo "app.fn_deshacer_inicio_protocolo('$1')"; }
inicio() { grep -oE '"inicio_id": "[0-9a-f-]+' <<<"$1" | cut -d'"' -f4; }
junto() { dice "$1" "$2" "$3.*$4|$4.*$3"; } # qué, texto, y dos cosas en cualquier orden
SIN='{"material": null}'

for protegida in false true; do
  $protegida && modo="encendida" || modo="apagada"
  q -c "select app.proteger_guardados(s, m, $protegida) from unnest(array['$SA', '$SB']::uuid[]) s, unnest(array['piso', 'material']) m" >/dev/null
  echo "Protección $modo"

  echo " Una persona sola"
  nuevo "$ANA"; V="$(vio)"; K="$(uuid)"
  R="$(pide "$ANA" "$(cirugia true true "$V" "$K")")"
  dice "sí requiere cirugía, con material: guarda" "$R" '"requiere_protocolo": true'
  es "las dos respuestas, en un guardado" "$(de "requiere_protocolo || ' ' || requiere_material")" "true true"
  es "la pregunta se cerró y nació un solo pendiente de material" "$(abierto preguntar_cirugia) $(abierto material_osteosintesis)" "0 1"
  ANTES="$(foto)"
  dice "repetir por mala señal contesta lo mismo" "$(pide "$ANA" "$(cirugia true true "$V" "$K")")" '"repetido": true'
  es "sin repetir pendientes" "$(foto)" "$ANTES"
  dice "corrige su propia respuesta con la pantalla de antes: sin aviso" "$(pide "$ANA" "$(cirugia true false "$V")")" '"requiere_protocolo": true'
  es "«No» se lleva el pendiente de material" "$(de requiere_material) $(abierto material_osteosintesis)" "false 0"
  dice "no requiere cirugía" "$(pide "$ANA" "$(cirugia false null "$V")")" '"requiere_protocolo": false'
  nuevo "$ANA"; ANTES="$(foto)"
  dice "sin contestar el material no se guarda" "$(pide "$ANA" "$(cirugia true null "$(vio)")")" '22023.*requiere material'
  es "ni la mitad" "$(foto)" "$ANTES"

  nuevo "$ANA"; V="$(vio)"; K="$(uuid)"; ANTES="$(foto)"
  R="$(pide "$ANA" "$(inicia true "$V" "$K")")"
  dice "inicia el protocolo, con material" "$R" '"repetido": false'
  es "todo en un guardado" "$(de "requiere_protocolo || ' ' || requiere_material") $(abierto ecg) $(abierto material_osteosintesis)" "true true 1 1"
  dice "repetir por mala señal contesta lo mismo" "$(pide "$ANA" "$(inicia true "$V" "$K")")" '"repetido": true'
  dice "deshace" "$(pide "$ANA" "$(deshaz "$(inicio "$R")")")" '"repetido": false'
  es "queda justo como estaba, también el material sin contestar" "$(foto)" "$ANTES"
  dice "ese inicio ya se deshizo: repetirlo no contesta «listo»" "$(pide "$ANA" "$(inicia true "$V" "$K")")" 'Ana Ficticia'
  es "y no lo vuelve a pedir" "$(foto)" "$ANTES"
  R="$(pide "$ANA" "$(inicia false "$V")")"
  es "sin material" "$(de requiere_material) $(abierto material_osteosintesis)" "false 0"
  pide "$ANA" "$(deshaz "$(inicio "$R")")" >/dev/null
  es "deshacer también lo regresa" "$(foto)" "$ANTES"
  dice "sin contestar el material no se inicia" "$(pide "$ANA" "$(inicia null "$V")")" '22023.*requiere material'
  es "y nada cambia" "$(foto)" "$ANTES"

  echo " Dos personas: ¿requiere cirugía?"
  nuevo "$ANA"; V="$(vio)"; K="$(uuid)"
  pide "$ANA" "$(cirugia true true "$V" "$K")" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$BETO" "$(cirugia false null "$V")")"
  junto "Ana, sí; Beto, no: se le dice qué hay y quién" "$R" '"dato": "cirugia"' 'Ana Ficticia'
  dice "sin guardarse" "$R" 'PT409'
  es "sigue lo de Ana" "$(foto)" "$ANTES"
  R="$(pide "$BETO" "$(cirugia true false "$V")")"
  junto "Beto, sí pero sin material: pregunta por el material" "$R" '"dato": "material"' 'Ana Ficticia'
  if grep -q '"dato": "cirugia"' <<<"$R"; then echo "  ✗ preguntó por lo que ya es igual"; fallas=1; else echo "  ✓ y solo por eso"; fi
  es "sin guardar la mitad" "$(foto)" "$ANTES"
  dice "Beto contesta lo mismo que Ana: se guarda sin preguntar" "$(pide "$BETO" "$(cirugia true true "$V")")" '"requiere_protocolo": true'
  es "sin duplicar nada" "$(foto)" "$ANTES"
  dice "si elige lo suyo, con lo que se le enseñó, se guarda" "$(pide "$BETO" "$(cirugia false null "$(vio)")")" '"requiere_protocolo": false'
  junto "Ana repite el suyo por mala señal: ya no sigue, y se le dice quién" "$(pide "$ANA" "$(cirugia true true "$V" "$K")")" '"dato": "cirugia"' 'Beto Ficticio'

  nuevo "$ANA"; V="$(vio)"
  pide "$BETO" "app.fn_marcar_grave('$E', true, 'Sangrado')" >/dev/null
  dice "Beto cambió otra cosa: se guarda sin preguntar" "$(pide "$ANA" "$(cirugia true false "$V")")" '"requiere_protocolo": true'
  es "y lo de Beto sigue" "$(de grave_motivo)" Sangrado

  nuevo "$ANA"; V="$(vio)"
  a_la_vez "$ANA" "$(cirugia true true "$V")" "$BETO" "$(cirugia true false "$V")"
  dice "a la vez: la primera se guarda" "$PRIMERA" '"requiere_protocolo": true'
  junto "y a la segunda se le dice" "$SEGUNDA" '"dato": "material"' 'Ana Ficticia'
  es "queda la primera, completa" "$(de "requiere_protocolo || ' ' || requiere_material") $(abierto material_osteosintesis)" "true true 1"

  echo " Dos personas: iniciar el protocolo"
  nuevo "$ANA"
  q -c "update public.pendientes set estado = 'cancelado', cerrado_en = now(), cerrado_por = '$P_ANA', cierre_nota = 'prueba' where estancia_id = '$E' and estado = 'abierto'"
  V="$(vio)"
  pide "$BETO" "app.fn_cambiar_estado('$E', 'alta_demorada', 'Papeleo')" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(inicia false "$V")")"
  junto "Beto lo dejó en alta demorada: iniciar la quitaría, y se pregunta" "$R" '"dato": "estado".*Papeleo' 'Beto Ficticio'
  es "sin tocar nada" "$(foto)" "$ANTES"
  V="$(vio)"; R="$(pide "$ANA" "$(inicia false "$V")")"
  dice "si elige iniciarlo de todos modos, se inicia" "$R" '"repetido": false'
  dice "y al deshacer" "$(pide "$ANA" "$(deshaz "$(inicio "$R")")")" '"estado": "alta_demorada"'
  es "regresa a lo que dejó Beto" "$(foto)" "$ANTES"

  nuevo "$ANA"
  q -c "select set_config('app.prealta_hasta', (now() + interval '5 hours')::text, true); update public.estancias set estado = 'prealta', estado_manual = true where id = '$E'" >/dev/null
  ANTES="$(foto)"
  R="$(pide "$ANA" "$(inicia false "$(vio)")")"
  es "de prealta entra al protocolo" "$(de estado)" recien_ingresado
  pide "$ANA" "$(deshaz "$(inicio "$R")")" >/dev/null
  es "y deshacer la regresa con las horas que le quedaban" "$(foto)" "$ANTES"

  nuevo "$ANA"; V="$(vio)"
  pide "$BETO" "$(cirugia true true "$V")" >/dev/null
  ANTES="$(foto)"
  junto "Beto dijo que sí requiere material; Ana inicia sin él: pregunta" "$(pide "$ANA" "$(inicia false "$V")")" '"dato": "material"' 'Beto Ficticio'
  es "sin pedir nada" "$(foto)" "$ANTES"
  V="$(vio)"; R="$(pide "$ANA" "$(inicia false "$V")")"
  es "de todos modos: sin material" "$(de requiere_material) $(abierto material_osteosintesis)" "false 0"
  pide "$ANA" "$(deshaz "$(inicio "$R")")" >/dev/null
  es "deshacer regresa la respuesta de Beto y su pendiente" "$(foto)" "$ANTES"
  es "a su nombre" "$(de "requiere_material_por = '$P_BETO'")" true

  nuevo "$ANA"; V="$(vio)"
  a_la_vez "$ANA" "$(inicia true "$V")" "$BETO" "$(inicia false "$V")"
  junto "a la vez: a la segunda se le dice" "$SEGUNDA" '"dato": "material"' 'Ana Ficticia'
  es "un solo inicio" "$(q -c "select count(*) from public.protocolo_inicios where estancia_id = '$E'") $(abierto ecg)" "1 1"

  echo " «Deshacer» después de otra persona"
  nuevo "$ANA"; V="$(vio)"; K="$(uuid)"
  R="$(pide "$ANA" "$(inicia true "$V" "$K")")"
  pide "$BETO" "$(material false '{"material": true}')" >/dev/null
  ANTES="$(foto)"
  junto "Beto cambió el material: se le dice qué hay y quién" "$(pide "$ANA" "$(deshaz "$(inicio "$R")")")" '"dato": "material"' 'Beto Ficticio'
  es "y no toca nada" "$(foto)" "$ANTES"
  junto "repetir el inicio por mala señal: lo mismo" "$(pide "$ANA" "$(inicia true "$V" "$K")")" '"dato": "material"' 'Beto Ficticio'
  nuevo "$ANA"; R="$(pide "$ANA" "$(inicia false "$(vio)")")"
  PEND="$(q -c "select id from public.pendientes where estancia_id = '$E' and tipo = 'ecg' and estado = 'abierto'")"
  pide "$BETO" "app.fn_resolver_pendiente('$PEND', 'Tomado')" >/dev/null
  es "Beto ya tomó el electro" "$(abierto ecg)" 0
  ANTES="$(foto)"
  dice "no se deshace, y dice quién" "$(pide "$ANA" "$(deshaz "$(inicio "$R")")")" 'P0001.*ya se atendió.*Beto Ficticio'
  es "sin cancelar lo demás" "$(foto)" "$ANTES"
  nuevo "$ANA"; R="$(pide "$ANA" "$(inicia false "$(vio)")")"
  pide "$BETO" "app.fn_cambiar_estado('$E', 'en_evolucion', 'Fiebre')" >/dev/null
  ANTES="$(foto)"
  junto "Beto cambió el estado: se le dice" "$(pide "$ANA" "$(deshaz "$(inicio "$R")")")" '"dato": "estado".*Fiebre' 'Beto Ficticio'
  es "y no toca nada" "$(foto)" "$ANTES"
  dice "lo de otra persona no se deshace" "$(pide "$BETO" "$(deshaz "$(inicio "$R")")")" '42501'

  echo " El material del ingreso"
  nuevo "$ANA"; K="$(uuid)"
  dice "nadie lo ha contestado: se guarda" "$(pide "$ANA" "$(material true "$SIN" "$K")")" '"requiere": true'
  dice "repetir el ingreso contesta lo mismo" "$(pide "$ANA" "$(material true "$SIN" "$K")")" '"repetido": true'
  es "un solo pendiente" "$(abierto material_osteosintesis)" 1
  junto "Beto lo contesta de nuevo, distinto: se le dice" "$(pide "$BETO" "$(material false "$SIN")")" '"ahora": true' 'Ana Ficticia'
  es "sigue lo de Ana" "$(de requiere_material)" true
  pide "$BETO" "$(material false '{"material": true}')" >/dev/null
  ANTES="$(foto)"
  junto "se repite el ingreso cuando Beto ya lo cambió: no se le pone encima" "$(pide "$ANA" "$(material true "$SIN" "$K")")" '"ahora": false' 'Beto Ficticio'
  es "sigue lo de Beto" "$(foto)" "$ANTES"

  echo " La versión anterior, sin lo visto"
  nuevo "$ANA"
  dice "sí requiere cirugía" "$(pide "$ANA" "app.fn_responder_cirugia('$E', true)")" '"requiere_protocolo": true'
  dice "y no, después" "$(pide "$BETO" "app.fn_responder_cirugia('$E', false)")" '"requiere_protocolo": false'
  R="$(pide "$ANA" "app.fn_iniciar_protocolo('$E', array['ecg'], null, '$(uuid)')")"
  dice "inicia" "$R" '"pedidos": \["ecg"\]'
  dice "y deshace" "$(pide "$ANA" "$(deshaz "$(inicio "$R")")")" '"cancelados": 1'

  echo " El hospital vecino"
  nuevo "$CARLA"; Y="$E"; VY="$(vio)"
  nuevo "$ANA"; X="$E"; V="$(vio)"; K="$(uuid)"
  R="$(pide "$ANA" "$(inicia true "$V" "$K")")"; ANTES="$(foto)"
  for f in "$(cirugia false null "$V")" "$(inicia false "$V")" "$(material false "$SIN")" "$(deshaz "$(inicio "$R")")"; do
    dice "no alcanza ${f%%(*}" "$(pide "$CARLA" "$f")" 'P0002'
  done
  es "nada cambió" "$(foto)" "$ANTES"
  E="$Y"
  dice "con la misma clave, el suyo es otro" "$(pide "$CARLA" "$(inicia false "$VY" "$K")")" '"repetido": false'
  es "con su respuesta" "$(de requiere_material)" false
  E="$X"
  es "sin tocar el de aquí" "$(foto)" "$ANTES"
done
exit $fallas
