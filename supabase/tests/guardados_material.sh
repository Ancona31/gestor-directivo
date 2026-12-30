#!/usr/bin/env bash
# Guardados de Material cuando dos personas cambian lo mismo: respuesta sí o no, pedido, respuesta del proveedor, material
# usado, claves, empresas, sistemas, juegos, precios y contratos. Incluye reintentos y rechazos de más. En empresas y
# contratos (1357) también: quién y cuándo, el hospital vecino y lo mismo con el interruptor apagado.
# Uso: BD_LOCAL=<base> supabase/tests/guardados_material.sh   (la base ya con migraciones)
# Ana y Beto son residentes; hay dos cuentas de jefatura y dos personas de la misma empresa. Cada guardado es otra
# conexión, como `authenticated` y con los argumentos que manda la pantalla. Dos unidades propias de ids al azar, que se borran
# al terminar: la segunda es la vecina, con un residente y una proveedora. Todo inventado.
set -euo pipefail
GUARDADOS_MODULO=material
source "$(dirname "$0")/lib/guardados.sh"

export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
read -r UNIDAD SERVICIO ANA BETO JEFA JEFE PROV_1 PROV_2 R_ANA R_BETO P_JEFA P_JEFE P_PROV_1 P_PROV_2 \
  UNIDAD_V SERVICIO_V VECINO PROV_V P_VECINO P_PROV_V EMPRESA_V VECINA P_VECINA <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 23)")"

limpiar() {
  local salida=$?
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id in ('$SERVICIO', '$SERVICIO_V');
delete from auditoria.cadenas where cadena_id in ('$SERVICIO', '$SERVICIO_V');
SQL
  if ! q -v unidades="$UNIDAD,$UNIDAD_V" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    salida=1
  fi
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$JEFA', '$JEFE', '$PROV_1', '$PROV_2', '$VECINO', '$PROV_V', '$VECINA')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre, zona_horaria) values ('$UNIDAD', 'Hospital guardados material', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values ('$SERVICIO', '$UNIDAD', 40, '{}');
insert into auth.users (id, is_anonymous) values
  ('$ANA', true), ('$BETO', true), ('$JEFA', false), ('$JEFE', false), ('$PROV_1', true), ('$PROV_2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$R_ANA', '$UNIDAD', '$SERVICIO', 'residente', 'Ana Ficticia', null),
  ('$R_BETO', '$UNIDAD', '$SERVICIO', 'residente', 'Beto Ficticio', null),
  ('$P_JEFA', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefa Ficticia', '$JEFA'),
  ('$P_JEFE', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Ficticio', '$JEFE'),
  ('$P_PROV_1', '$UNIDAD', '$SERVICIO', 'proveedor', 'Proveedora Uno', null),
  ('$P_PROV_2', '$UNIDAD', '$SERVICIO', 'proveedor', 'Proveedor Dos', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$R_ANA', '$UNIDAD', '$SERVICIO', 'R2'), ('$R_BETO', '$UNIDAD', '$SERVICIO', 'R3');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre) values
  ('$P_PROV_1', '$UNIDAD', '$SERVICIO', 'Primera'), ('$P_PROV_2', '$UNIDAD', '$SERVICIO', 'Primera');
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SERVICIO', '$UNIDAD', 'personal', '$R_ANA', true, false, 'pin', true),
  ('$BETO', '$SERVICIO', '$UNIDAD', 'personal', '$R_BETO', true, false, 'pin', true),
  ('$PROV_1', '$SERVICIO', '$UNIDAD', 'proveedor', '$P_PROV_1', true, false, 'pin', true),
  ('$PROV_2', '$SERVICIO', '$UNIDAD', 'proveedor', '$P_PROV_2', true, false, 'pin', true);
-- La vecina, con lo suyo y también encendida.
insert into public.unidades (id, nombre, zona_horaria) values ('$UNIDAD_V', 'Hospital vecino de material', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO_V', '$UNIDAD_V', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values ('$SERVICIO_V', '$UNIDAD_V', 40, '{}');
insert into auth.users (id, is_anonymous) values ('$VECINO', true), ('$PROV_V', true), ('$VECINA', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_VECINO', '$UNIDAD_V', '$SERVICIO_V', 'residente', 'Vecino Ficticio'),
  ('$P_PROV_V', '$UNIDAD_V', '$SERVICIO_V', 'proveedor', 'Proveedora Vecina');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P_VECINA', '$UNIDAD_V', '$SERVICIO_V', 'jefe', 'Vecina Ficticia', '$VECINA');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values ('$P_VECINO', '$UNIDAD_V', '$SERVICIO_V', 'R2');
insert into public.empresas_proveedoras (id, unidad_id, servicio_id, nombre, creado_por, actualizado_por) values ('$EMPRESA_V', '$UNIDAD_V', '$SERVICIO_V', 'Primera', '$P_VECINO', '$P_VECINO');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre, referencia_externa) values
  ('$P_PROV_V', '$UNIDAD_V', '$SERVICIO_V', 'Primera', '$EMPRESA_V');
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$VECINO', '$SERVICIO_V', '$UNIDAD_V', 'personal', '$P_VECINO', true, false, 'pin', true),
  ('$PROV_V', '$SERVICIO_V', '$UNIDAD_V', 'proveedor', '$P_PROV_V', true, false, 'pin', true);
select app.proteger_guardados('$SERVICIO', 'material', true), app.proteger_guardados('$SERVICIO_V', 'material', true);
commit;
SQL

como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
guarda() { { como "$1"; echo "select $2;"; } | q; }                       # el primero: tiene que guardarse
intenta() { { como "$1"; echo "select $2;"; } | q >>"$TMP/intentos" 2>&1 || true; } # el segundo: se guarda o se rechaza
rechazo() { { { como "$1"; echo "select $2;"; } | q 2>&1 || true; } | tee -a "$TMP/intentos"; } # lo que contesta la base
viejo() { # quién qué: ¿se rechaza como una versión vieja, sin decir quién?
  local dijo; dijo="$(rechazo "$1" "$2")"; [[ "$dijo" == *"ERROR:  PT409"*"HINT:  conflicto_version"* && "$dijo" != *DETAIL* ]]
}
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
uno() { q -c "select $1"; }

K1=060.725.1642 K2=060.899.0305 K3=060.211.1718 K4=060.899.0370
HOY="(now() at time zone 'America/Mexico_City')::date"
N=0
repetido_apagado() { # quién, qué, otra persona, qué: apagado, repetir contesta lo mismo; si alguien lo cambió, se rechaza
  local uno; uno="$(guarda "$1" "$2")"
  [[ -n "$uno" && "$(guarda "$1" "$2")" == "$uno" ]] || return 0
  guarda "$3" "$4" >/dev/null
  intenta "$1" "$2"
  [[ "$(ultimo)" == *conflicto_version* ]] && echo t
}
nuevo() { # → E, listo para programar
  N=$((N + 1))
  E="$(guarda "$ANA" "e.id from (select (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $N', 'urgencias',
      '90000000$(printf %02d "$N")', '1M2000OR', 'T14.2', 'Fractura', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
      p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid as id) e")"
}
con_fecha() { # clave minuto → E, CIRUGIA y SOLICITUD con esa clave, para dentro de 3 días
  nuevo
  guarda "$ANA" "$(pedir "$1")" >/dev/null
  guarda "$ANA" "app.fn_capturar_laboratorios('$E', 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
    select app.fn_resolver_pendiente(id, 'Ya está') from public.pendientes
     where estancia_id = '$E' and estado = 'abierto' and tipo in ('ecg', 'rx_torax', 'rx_lesion');
    select app.fn_capturar_valoracion('$E', 'vpa', 'apto', $HOY, null, null, gen_random_uuid(), null)" >/dev/null
  guarda "$JEFA" "true; reset role;
\\i $(dirname "$0")/lib/programar_por_hora.sql
select pg_temp.programar_por_hora(null, '$E', '$SALA', (($HOY + 3)::timestamp + make_interval(mins => $2)) at time zone 'America/Mexico_City',
    30, p_procedimiento_cie9 => '79.36', p_procedimiento_texto => 'RAFI de prueba', p_diagnostico_cie10 => 'S82.2',
    p_diagnostico_texto => 'Fractura de prueba')" >/dev/null
  CIRUGIA="$(uno "id from public.cirugias where estancia_id = '$E' and estado = 'programada'")"
  SOLICITUD="$(uno "id from public.solicitudes_material where estancia_id = '$E' and anulada_en is null")"
}
pedir() { # clave o claves con coma [observaciones] [versión] [clave contra repetidos] [visto]
  echo "app.fn_pedir_material(null, '$E', '[{\"renglones\": [{\"tipo\": \"pieza\", \"clave\": \"${1//,/\"\}, \{\"tipo\": \"pieza\", \"clave\": \"}\"}]}]', ${2:-null}, ${3:-null}, ${4:-null}, ${5:-null})"
}
VACIO="'{\"opciones\": [], \"observaciones\": null, \"confirmadas\": []}'"
pedido_que_ve() { # el pedido de E como está en pantalla
  uno "quote_literal(jsonb_build_object('observaciones', (select p.observaciones from public.solicitud_material_pedidos p
      where p.solicitud_id = m.id and p.anulado_en is null),
      'opciones', (select jsonb_agg(jsonb_build_object('id', o.id) order by o.orden) from public.solicitud_material_opciones o
                    where o.solicitud_id = m.id and o.anulada_en is null),
      'confirmadas', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id)), '[]') from public.solicitud_material_opciones o
                       where o.solicitud_id = m.id and o.anulada_en is null and o.estado = 'confirmada')))
    from public.solicitudes_material m where m.estancia_id = '$E' and m.anulada_en is null"
}
observado() { uno "p.observaciones from public.solicitud_material_pedidos p join public.solicitudes_material m on m.id = p.solicitud_id
  where m.estancia_id = '$E' and m.anulada_en is null and p.anulado_en is null"; }
pedidas() { # las claves pedidas para E
  uno "string_agg(r.clave, ',' order by o.orden, r.orden) from public.solicitudes_material m
    join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
    join public.solicitud_material_renglones r on r.opcion_id = o.id where m.estancia_id = '$E' and m.anulada_en is null"
}
contrato() { # empresa claves → su id
  guarda "$JEFA" "contrato_id from app.fn_agregar_contrato_material(null, '{\"nombre\": \"$1\"}', jsonb_build_object('numero', 'LP-$1',
    'anio', extract(year from $HOY)::int, 'vigente_desde', $HOY - 100, 'vigente_hasta', $HOY + 100), '$2')"
}
empresa_de() { uno "empresa_id from public.contratos_material where id = '$1'"; }
version_de() { uno "version from public.$1 where id = '$2'"; }

nueva() { uno "gen_random_uuid()"; } # otra clave contra repetidos
ultimo() { awk '/ERROR:/ {x = ""} /ERROR:|DETAIL:|HINT:/ {x = x $0 " "} END {print x}' "$TMP/intentos"; } # el último rechazo, con su detalle
interruptor() { q -c "select app.proteger_guardados('$SERVICIO', 'material', $1)" >/dev/null; }
abiertos() { uno "count(*) from public.pendientes where estancia_id = '$E' and tipo = 'material_osteosintesis' and estado = 'abierto'"; }

echo "¿Requiere material?"
visto() { printf "'{\"requiere_material\": %s}'" "$1"; }
contesta() { echo "app.fn_contestar_material('$E', $1, null, $(visto "$2"), ${3:-null})"; } # respuesta visto [clave]
no_requiere() { echo "app.fn_material_no_requiere('$E', $(visto "$1"), ${2:-null})"; }
nuevo
a_la_vez "$BETO" "$(contesta true null)" "$JEFA" "$(no_requiere null)"
caso no-requiere "Beto contesta sí; la jefa, con la pantalla de antes, «No requiere»: queda no" \
  "$([[ "$(ultimo)" == *PT409*'Beto Ficticio'*'"ahora": true'* ]] && queda "requiere_material")"
guarda "$JEFA" "$(no_requiere true)" >/dev/null
caso no-requiere-a-sabiendas "La jefa ya vio el sí y elige «No requiere»: no se guarda o queda el pendiente" \
  "$([[ "$(abiertos)" == 0 ]] && queda "not requiere_material")"
nuevo
a_la_vez "$ANA" "$(contesta true null)" "$BETO" "$(contesta false null)"
caso si-o-no "Ana contesta sí y Beto no: queda no, con el pendiente de Ana abierto" \
  "$([[ "$(ultimo)" == *'Ana Ficticia'* && "$(abiertos)" == 1 ]] && queda "requiere_material")"
guarda "$BETO" "$(contesta false true)" >/dev/null
caso no-a-sabiendas "Beto ya vio el sí y contesta no: queda el pendiente abierto" \
  "$([[ "$(abiertos)" == 0 ]] && queda "not requiere_material")"
nuevo
guarda "$ANA" "app.fn_crear_pendiente('$E', 'material_osteosintesis', 'Placa de prueba', '{\"escrito\": true}', gen_random_uuid())" >/dev/null
intenta "$BETO" "$(contesta false null)"
caso no-tras-pendiente "Ana agrega el pendiente de material; Beto contesta no: queda no, con su pendiente abierto" \
  "$([[ "$(ultimo)" == *PT409*'Ana Ficticia'* && "$(abiertos)" == 1 ]] && queda "requiere_material is distinct from false")"
intenta "$JEFA" "$(no_requiere null)"
caso no-requiere-tras-pendiente "Ana agrega el pendiente; la jefa, sin verlo, «No requiere»: se cancela" \
  "$([[ "$(ultimo)" == *PT409*'Ana Ficticia'* && "$(abiertos)" == 1 ]] && echo t)"
nuevo
a_la_vez "$ANA" "$(contesta true null)" "$BETO" "$(contesta true null)"
caso los-dos-si "Los dos contestan sí: nace el pendiente dos veces" "$([[ "$(abiertos)" == 1 ]] && queda "requiere_material")"
nuevo
CLAVE="$(nueva)"
PRIMERA_VEZ="$(guarda "$ANA" "$(contesta true null "'$CLAVE'")")"
OTRA_VEZ="$(guarda "$ANA" "$(contesta true null "'$CLAVE'")")"
caso respuesta-repetida "Ana repite su sí por mala señal, sin cambios de nadie: no contesta lo mismo, o nace otro pendiente" \
  "$([[ -n "$PRIMERA_VEZ" && "$PRIMERA_VEZ" == "$OTRA_VEZ" && "$(abiertos)" == 1 ]] && queda "requiere_material")"
guarda "$BETO" "$(contesta false true)" >/dev/null
intenta "$ANA" "$(contesta true null "'$CLAVE'")"
caso respuesta-reintento "Ana repite su sí por mala señal, después del no de Beto: vuelve a sí, o se le dice que se guardó" \
  "$([[ "$(ultimo)" == *PT409*'Beto Ficticio'*'"ahora": false'*dato_cambio* && "$(abiertos)" == 0 ]] && queda "not requiere_material")"
caso respuesta-otro-visto "La misma clave con otro visto pasa como repetida" \
  "$(intenta "$ANA" "$(contesta true false "'$CLAVE'")"; [[ "$(ultimo)" == *clave_usada* ]] && queda "not requiere_material")"
guarda "$ANA" "$(contesta true false "'$(nueva)'")" >/dev/null
caso respuesta-tras-choque "Ana ya vio el no y pone lo suyo: no se guarda" "$([[ "$(abiertos)" == 1 ]] && queda "requiere_material")"
nuevo
CLAVE="$(nueva)"
guarda "$ANA" "$(contesta false null "'$CLAVE'")" >/dev/null
guarda "$ANA" "$(contesta false null "'$CLAVE'")" >/dev/null
guarda "$BETO" "app.fn_crear_pendiente('$E', 'material_osteosintesis', 'Placa de prueba', '{\"escrito\": true}', gen_random_uuid())" >/dev/null
intenta "$ANA" "$(contesta false null "'$CLAVE'")"
caso no-reintento "Ana repite su no por mala señal, después del pendiente de Beto: se le dice que se guardó" \
  "$([[ "$(ultimo)" == *PT409*'Beto Ficticio'*dato_cambio* && "$(abiertos)" == 1 ]] && echo t)"
for i in no-requiere contestar-no; do
  nuevo
  CLAVE="$(nueva)"
  repite() { if [[ $i == no-requiere ]]; then no_requiere null "'$CLAVE'"; else contesta false null "'$CLAVE'"; fi; }
  PRIMERA_VEZ="$(guarda "$ANA" "$(repite)")"
  OTRA_VEZ="$(guarda "$ANA" "$(repite)")"
  guarda "$BETO" "$(contesta true false)" >/dev/null
  intenta "$ANA" "$(repite)"
  caso "$i-reintento" "Ana repite su «No» por mala señal, después del sí de Beto: vuelve a no, o se le dice que se guardó" \
    "$([[ "$PRIMERA_VEZ" == "$OTRA_VEZ" && "$(ultimo)" == *PT409*'Beto Ficticio'*'"ahora": true'*dato_cambio* && "$(abiertos)" == 1 ]] && queda "requiere_material")"
done
nuevo
a_la_vez "$ANA" "$(pedir "$K1")" "$BETO" "$(contesta false null)"
intenta "$BETO" "$(contesta false true)"
caso no-tras-pedido "Ana pide el material; Beto contesta que no requiere: queda no, con el pedido vivo" \
  "$([[ "$(ultimo)" == *'El material ya se pidió'* && "$(pedidas)" == "$K1" ]] && queda "requiere_material")"
a_la_vez "$ANA" "$(pedir "$K2" null "$(version_de solicitudes_material \
  "$(uno "id from public.solicitudes_material where estancia_id = '$E'")")")" "$JEFA" "$(no_requiere true)"
caso no-requiere-tras-pedido "Ana pide el material; la jefa dice «No requiere»: se pisa el pedido" \
  "$([[ "$(ultimo)" == *'El material ya se pidió'* && "$(pedidas)" == "$K2" ]] && queda "requiere_material")"
nuevo
guarda "$ANA" "$(contesta true null)" >/dev/null
intenta "$VECINO" "$(contesta false null)"
RASTRO="$(ultimo)"
intenta "$VECINO" "$(no_requiere null)"
caso requiere-vecino "La unidad vecina contesta por el paciente de otra, o ve quién contestó" \
  "$([[ "$RASTRO $(ultimo)" != *Ficticia* && "$RASTRO" == *P0002* && "$(ultimo)" == *P0002* ]] && queda "requiere_material")"
interruptor false
intenta "$BETO" "$(contesta false null)"
caso apagado-si-o-no "Apagado, el último gana y el pendiente sigue, como antes de la fase 1" \
  "$([[ "$(abiertos)" == 1 ]] && queda "not requiere_material")"
guarda "$ANA" "$(contesta true null)" >/dev/null
guarda "$JEFA" "$(no_requiere null)" >/dev/null
caso apagado-no-requiere "Apagado, «No requiere» se guarda como antes de la fase 1" "$([[ "$(abiertos)" == 0 ]] && queda "not requiere_material")"
for i in contestar-si contestar-no no-requiere; do
  nuevo
  CLAVE="$(nueva)"
  repite() { case $i in contestar-si) contesta true null "'$CLAVE'" ;; contestar-no) contesta false null "'$CLAVE'" ;; *) no_requiere null "'$CLAVE'" ;; esac; }
  PRIMERA_VEZ="$(guarda "$ANA" "$(repite)")"
  OTRA_VEZ="$(guarda "$ANA" "$(repite)")"
  [[ $i == contestar-si ]] && OTRO=false || OTRO=true
  guarda "$BETO" "$(contesta $OTRO null)" >/dev/null
  caso "apagado-$i-reintento" "Apagado, Ana repite por mala señal lo que Beto ya cambió: se le dice que se guardó" \
    "$([[ -n "$PRIMERA_VEZ" && "$PRIMERA_VEZ" == "$OTRA_VEZ" ]] && viejo "$ANA" "$(repite)" && queda "requiere_material = $OTRO")"
done
nuevo
CLAVE="$(nueva)"
guarda "$ANA" "app.fn_crear_pendiente('$E', 'material_osteosintesis', 'Placa de prueba', '{\"escrito\": true}', gen_random_uuid())" >/dev/null
for _ in 1 2; do guarda "$ANA" "$(contesta false null "'$CLAVE'")" >/dev/null; done
guarda "$JEFA" "$(no_requiere null)" >/dev/null
guarda "$BETO" "app.fn_crear_pendiente('$E', 'material_osteosintesis', 'Clavo de prueba', '{\"escrito\": true}', gen_random_uuid())" >/dev/null
caso apagado-no-tras-pendiente "Apagado, Ana repite su no después del pendiente de Beto: se le dice que se guardó" \
  "$(viejo "$ANA" "$(contesta false null "'$CLAVE'")" && [[ "$(abiertos)" == 1 ]] && echo t)"
interruptor true

echo "Pedido y proveedor"
nuevo
CLAVE="$(nueva)"
guarda "$ANA" "$(pedir "$K1" null null "'$CLAVE'")" >/dev/null
intenta "$ANA" "$(pedir "$K1" null null "'$CLAVE'")"
caso pedido-reintento "Ana repite su pedido por mala señal: queda dos veces" "$([[ "$(pedidas)" == "$K1" ]] && echo t)"
intenta "$BETO" "$(pedir "$K2" null null "gen_random_uuid()")"
caso pedido "Ana pide; Beto, que lo abrió vacío, pide otra pieza: se borra lo de Ana" "$([[ "$(pedidas)" == "$K1" ]] && echo t)"

nuevo
a_la_vez "$ANA" "$(pedir "$K1" null null null "$VACIO")" "$BETO" "$(pedir "$K2" null null null "$VACIO")"
caso pedido-a-la-vez "Ana y Beto piden a la vez piezas distintas: se borra lo de Ana" \
  "$([[ "$(ultimo)" == *PT409*'"nombre": "Ana Ficticia"'*'"dato": "opciones"'* && "$(pedidas)" == "$K1" ]] && echo t)"
VE="$(pedido_que_ve)"
a_la_vez "$ANA" "$(pedir "$K1,$K3" null null null "$VE")" "$BETO" "$(pedir "$K1" "'Traer motor'" null null "$VE")"
caso pedido-y-observacion "Ana agrega una pieza y Beto, a la vez, una observación: se pierde una" \
  "$([[ "$(pedidas)" == "$K1,$K3" && "$(observado)" == 'Traer motor' ]] && echo t)"
intenta "$BETO" "$(pedir "$K1,$K3" "'Sin motor'" null null "$VE")"
caso observacion-pisada "Beto cambia la observación que otra persona ya había cambiado: se borra" \
  "$([[ "$(ultimo)" == *PT409*'"dato": "observaciones"'* && "$(observado)" == 'Traer motor' ]] && echo t)"
guarda "$BETO" "$(pedir "$K2" "'Traer motor'" null null "$(pedido_que_ve)")" >/dev/null
caso pedido-a-sabiendas "Beto ya vio el pedido de Ana y pone el suyo: no se guarda" "$([[ "$(pedidas)" == "$K2" ]] && echo t)"
intenta "$VECINO" "$(pedir "$K1" null null null "$VE")"
caso pedido-vecino "La unidad vecina cambia el pedido de otra, o ve quién lo cambió" \
  "$([[ "$(ultimo)" == *P0002* && "$(ultimo)" != *Fictici* && "$(pedidas)" == "$K2" ]] && echo t)"
interruptor false
intenta "$BETO" "$(pedir "$K1" null 1 null "$VE")"
caso apagado-pedido "Apagado, manda la versión, como antes de la fase 1" \
  "$([[ "$(ultimo)" == *conflicto_version* && "$(pedidas)" == "$K2" ]] && echo t)"
V="(select version from public.solicitudes_material where estancia_id = '$E' and anulada_en is null)"
R="$(repetido_apagado "$ANA" "$(pedir "$K1" null "$(uno "$V")" "'$(nueva)'" "$VE") ->> 'solicitud_id'" "$BETO" "$(pedir "$K2" null "$V")")"
caso apagado-pedido-repetido "Aun apagado, Ana repite su pedido por mala señal, después del de Beto: se le dice que se guardó" \
  "$([[ "$R" == t && "$(pedidas)" == "$K2" ]] && echo t)"
interruptor true

guarda "$JEFA" "app.fn_estrenar_quirofano()" >/dev/null
FIJA="$(uno "id from public.servicios_hospital where unidad_id = '$UNIDAD' and servicio_argus_id = '$SERVICIO' and quitado_en is null")"
SALA="$(guarda "$JEFA" "app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
  'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true, 'fija', '$FIJA'), null)")"
PRIMERA="$(contrato Primera "[{\"nombre\": \"Grupo uno\", \"claves\": [\"$K1\", \"$K2\"]}]")"
EMPRESA="$(empresa_de "$PRIMERA")"
q -c "update public.proveedores_miembros set referencia_externa = '$EMPRESA' where servicio_id = '$SERVICIO'"
responder() { # tengo no_tengo nota [visto] [clave]
  echo "app.fn_responder_material('$SOLICITUD', $HOY + 3, '{$1}', '{$2}', $3, ${4:-null}, ${5:-null})"
}
lo_que_ve() { # lo que tiene enfrente la persona de la empresa: sus claves y la nota
  uno "quote_literal(jsonb_object_agg(id, estado) || jsonb_build_object('nota', max(nota)))
    from public.solicitud_material_claves where solicitud_id = '$SOLICITUD'"
}
pieza() { uno "id from public.solicitud_material_claves where solicitud_id = '$SOLICITUD' and clave = '$1'"; }
respuestas() { # «clave:estado:nota», en orden
  uno "string_agg(clave || ':' || estado || ':' || coalesce(nota, ''), ' ' order by clave)
    from public.solicitud_material_claves where solicitud_id = '$SOLICITUD'"
}
clave_pedida() { uno "id from public.solicitud_material_claves where solicitud_id = '$SOLICITUD'"; }
con_fecha "$K1" 480
PIEZA="$(clave_pedida)"
VE="$(lo_que_ve)"
a_la_vez "$PROV_1" "$(responder "" "$PIEZA" "'No llega a tiempo'" "$VE")" "$PROV_2" "$(responder "$PIEZA" "" null "$VE")"
caso respuesta-proveedor "Una contesta «no tengo»; su compañero, a la vez, «tengo todo»: queda confirmado" \
  "$([[ "$(ultimo)" == *PT409*'Proveedora Uno'*'"ahora": "sin_existencia"'* ]] &&
    si "select estado = 'sin_existencia' and nota = 'No llega a tiempo' from public.solicitud_material_claves where id = '$PIEZA'")"
guarda "$PROV_2" "$(responder "$PIEZA" "" "'Sí llega'" "$(lo_que_ve)")" >/dev/null
caso respuesta-a-sabiendas "Su compañero ya vio el «no» y pone lo suyo: no se guarda" "$([[ "$(respuestas)" == "$K1:confirmada:Sí llega" ]] && echo t)"
con_fecha "$K1,$K2" 660
P1="$(pieza "$K1")" P2="$(pieza "$K2")"
guarda "$PROV_1" "$(responder "$P1,$P2" "" "'Entrego a las 7'" "$(lo_que_ve)")" >/dev/null
VE="$(lo_que_ve)"
a_la_vez "$PROV_1" "$(responder "$P2" "$P1" "'Entrego a las 7'" "$VE")" "$PROV_2" "$(responder "$P1" "$P2" "'Entrego a las 7'" "$VE")"
caso respuesta-piezas-distintas "Una quita la placa y su compañero, a la vez, los tornillos: queda solo lo del último" \
  "$([[ "$(respuestas)" == "$K1:sin_existencia:Entrego a las 7 $K2:sin_existencia:Entrego a las 7" ]] && echo t)"
VE="$(lo_que_ve)"
guarda "$PROV_1" "$(responder "" "$P1,$P2" "'Llega el lunes'" "$VE")" >/dev/null
guarda "$PROV_2" "$(responder "$P1" "$P2" "'Entrego a las 7'" "$VE")" >/dev/null
caso respuesta-y-nota "Una cambia la nota; su compañero, una pieza: se borra la nota" \
  "$([[ "$(respuestas)" == "$K1:confirmada:Llega el lunes $K2:sin_existencia:Llega el lunes" ]] && echo t)"
VE="$(lo_que_ve)"
CLAVE="$(nueva)"
PRIMERA_VEZ="$(guarda "$PROV_1" "$(responder "$P1,$P2" "" "'Llega el lunes'" "$VE" "'$CLAVE'")")"
V="$(version_de solicitudes_material "$SOLICITUD")"
OTRA_VEZ="$(guarda "$PROV_1" "$(responder "$P1,$P2" "" "'Llega el lunes'" "$VE" "'$CLAVE'")")"
caso proveedor-repetida "Una repite su respuesta por mala señal, sin cambios de nadie: no contesta lo mismo, o se escribe otra vez" \
  "$([[ -n "$PRIMERA_VEZ" && "$PRIMERA_VEZ" == "$OTRA_VEZ" && "$(version_de solicitudes_material "$SOLICITUD")" == "$V" ]] && echo t)"
guarda "$PROV_2" "$(responder "$P1" "$P2" "'Llega el lunes'" "$(lo_que_ve)")" >/dev/null
intenta "$PROV_1" "$(responder "$P1,$P2" "" "'Llega el lunes'" "$VE" "'$CLAVE'")"
caso proveedor-reintento "Una repite su respuesta por mala señal, después de su compañero: la pisa, o se le dice que se guardó" \
  "$([[ "$(ultimo)" == *PT409*'Proveedor Dos'*"$P2"*'"ahora": "sin_existencia"'*dato_cambio* && "$(respuestas)" == "$K1:confirmada:Llega el lunes $K2:sin_existencia:Llega el lunes" ]] && echo t)"
V="$(version_de solicitudes_material "$SOLICITUD")"
guarda "$PROV_2" "$(responder "$P1" "$P2" "'Llega el lunes'" "$VE")" >/dev/null
caso respuesta-igual "Repetir lo que ya está cambia la versión del pedido" "$([[ "$(version_de solicitudes_material "$SOLICITUD")" == "$V" ]] && echo t)"
intenta "$PROV_V" "$(responder "$P1,$P2" "" null "$VE")"
caso respuesta-vecina "La proveedora de la unidad vecina contesta por otra, o ve quién contestó" \
  "$([[ "$(ultimo)" == *P0002* && "$(ultimo)" != *Proveedor* && "$(respuestas)" == "$K1:confirmada:Llega el lunes $K2:sin_existencia:Llega el lunes" ]] && echo t)"
con_fecha "$K1" 720
PIEZA="$(clave_pedida)"
VE="$(lo_que_ve)"
guarda "$PROV_1" "$(responder "$PIEZA" "" null "$VE")" >/dev/null
CLAVE="$(nueva)"
guarda "$PROV_1" "$(responder "$PIEZA" "" "'Llega temprano'" "$(lo_que_ve)" "'$CLAVE'")" >/dev/null
VE_ANTES="'{\"$PIEZA\": \"confirmada\", \"nota\": null}'"
guarda "$PROV_2" "$(responder "$PIEZA" "" "'Llega tarde'" "$(lo_que_ve)")" >/dev/null
intenta "$PROV_1" "$(responder "$PIEZA" "" "'Llega temprano'" "$VE_ANTES" "'$CLAVE'")"
caso proveedor-reintento-nota "Una repite su nota por mala señal, después de la de su compañero: se le dice que se guardó" \
  "$([[ "$(ultimo)" == *PT409*'Proveedor Dos'*'"ahora": "Llega tarde"'*dato_cambio* && "$(respuestas)" == "$K1:confirmada:Llega tarde" ]] && echo t)"
CLAVE="$(nueva)"
VE="$(lo_que_ve)"
guarda "$PROV_1" "$(responder "" "$PIEZA" null "$VE" "'$CLAVE'")" >/dev/null
q -c "select app.material_reconfirmar('$SOLICITUD', '$SERVICIO')" >/dev/null
intenta "$PROV_1" "$(responder "" "$PIEZA" null "$VE" "'$CLAVE'")"
caso proveedor-reintento-otra-vez "Se volvió a pedir la confirmación y se repite la respuesta de antes: se le dice que se guardó" \
  "$([[ "$(ultimo)" == *conflicto_version* && "$(respuestas)" == "$K1:pendiente:" ]] && echo t)"
VE_ANTES="'{\"$PIEZA\": \"confirmada\", \"nota\": null}'"
intenta "$PROV_2" "$(responder "$PIEZA" "" null "$VE_ANTES")"
caso confirmar-otra-vez "Se volvió a pedir la confirmación; con la pantalla de antes se da por confirmado" \
  "$([[ "$(ultimo)" == *conflicto_version* && "$(respuestas)" == "$K1:pendiente:" ]] && echo t)"
interruptor false
guarda "$PROV_1" "$(responder "" "$PIEZA" "'No llega a tiempo'" "$VE")" >/dev/null
guarda "$PROV_2" "$(responder "$PIEZA" "" null "$VE")" >/dev/null
caso apagado-respuesta "Apagado, el último gana, como antes de la fase 1" "$([[ "$(respuestas)" == "$K1:confirmada:" ]] && echo t)"
CLAVE="$(nueva)"
PRIMERA_VEZ="$(guarda "$PROV_1" "$(responder "$PIEZA" "" "'Llega temprano'" "$VE" "'$CLAVE'")")"
OTRA_VEZ="$(guarda "$PROV_1" "$(responder "$PIEZA" "" "'Llega temprano'" "$VE" "'$CLAVE'")")"
guarda "$PROV_2" "$(responder "" "$PIEZA" "'Llega temprano'" "$VE")" >/dev/null
caso apagado-proveedor-reintento "Apagado, una repite su respuesta por mala señal, después de su compañero: se le dice que se guardó" \
  "$([[ -n "$PRIMERA_VEZ" && "$PRIMERA_VEZ" == "$OTRA_VEZ" ]] && viejo "$PROV_1" "$(responder "$PIEZA" "" "'Llega temprano'" "$VE" "'$CLAVE'")" && [[ "$(respuestas)" == "$K1:sin_existencia:Llega temprano" ]] && echo t)"
interruptor true
con_fecha "$K1" 540
V="$(version_de solicitudes_material "$SOLICITUD")"
VE="$(pedido_que_ve)"
guarda "$PROV_1" "$(responder "$(clave_pedida)" "" null)" >/dev/null
intenta "$JEFA" "$(pedir "$K1" "'Traer motor'" "$V" null "$VE")"
caso observaciones-tras-respuesta "El proveedor contesta; a la jefa se le rechaza agregar una observación" \
  "$(si "select p.observaciones = 'Traer motor' and exists (select from public.solicitud_material_claves k
           where k.solicitud_id = p.solicitud_id and k.estado = 'confirmada')
         from public.solicitud_material_pedidos p where p.solicitud_id = '$SOLICITUD' and p.anulado_en is null")"
intenta "$JEFA" "$(pedir "$K2" "'Traer motor'" null null "$VE")"
RASTRO="$(ultimo)"
guarda "$JEFA" "$(pedir "$K2" null null null "$(pedido_que_ve)")" >/dev/null
caso cambiar-lo-confirmado "El proveedor confirma; la jefa, sin verlo, cambia esa opción: se borra lo confirmado" \
  "$([[ "$RASTRO" == *PT409*'Proveedora Uno'*'"dato": "confirmadas"'* && "$(pedidas)" == "$K2" ]] && echo t)"
nuevo
guarda "$ANA" "$(pedir "$K1")" >/dev/null
VE="$(pedido_que_ve)"
q -c "update public.solicitud_material_opciones o set estado = 'confirmada' from public.solicitudes_material m
       where m.id = o.solicitud_id and m.estancia_id = '$E' and o.anulada_en is null"
intenta "$BETO" "$(pedir "$K2" null null null "$VE")"
caso confirmado-para-residente "Beto cambia lo que ya se confirmó: no se entera" "$([[ "$(ultimo)" == *PT409*'"confirmadas"'* ]] && echo t)"
con_fecha "$K1" 600
OPCION="$(uno "id from public.solicitud_material_opciones where solicitud_id = '$SOLICITUD' and anulada_en is null")"
marcar() { echo "app.fn_marcar_opcion_material('$OPCION', '$1', $V, '{\"$OPCION\": ${2:-null}}', ${3:-null})"; } # estado visto [clave]
mano() { uno "coalesce(mano, 'nada') from public.solicitud_material_opciones where id = '$OPCION'"; }
V="$(version_de solicitudes_material "$SOLICITUD")"
guarda "$PROV_1" "$(responder "$(clave_pedida)" "" null)" >/dev/null
CLAVE="$(nueva)"
a_la_vez "$JEFA" "$(marcar sin_existencia null "'$CLAVE'")" "$JEFE" "$(marcar confirmada)"
caso marca-a-mano "La jefa marca «sin existencia» y el jefe «confirmada»: se borra lo de la jefa" \
  "$([[ "$(ultimo)" == *PT409*'Jefa Ficticia'* && "$(mano)" == sin_existencia ]] && echo t)"
guarda "$JEFE" "$(marcar confirmada '"sin_existencia"')" >/dev/null
intenta "$JEFA" "$(marcar sin_existencia null "'$CLAVE'")"
caso marca-reintento "La jefa repite su marca por mala señal, después de la del jefe: la pisa, o se le dice que se guardó" \
  "$([[ "$(ultimo)" == *PT409*'Jefe Ficticio'* && "$(mano)" == confirmada ]] && echo t)"
intenta "$VECINO" "$(marcar pendiente)"
caso marca-vecina "La unidad vecina marca una opción ajena" "$([[ "$(ultimo)" == *42501* && "$(mano)" == confirmada ]] && echo t)"
interruptor false
intenta "$JEFA" "$(marcar pendiente)"
caso apagado-marca "Apagado, manda la versión, como antes de la fase 1" "$([[ "$(ultimo)" == *conflicto_version* && "$(mano)" == confirmada ]] && echo t)"
V="$(uno "version from public.solicitudes_material where id = '$SOLICITUD'")"
REPETIDO="$(marcar pendiente '"confirmada"' "'$(nueva)'")"
V="$V + 1"
R="$(repetido_apagado "$JEFA" "$REPETIDO" "$JEFE" "$(marcar confirmada)")"
caso apagado-marca-repetida "Aun apagado, la jefa repite su marca por mala señal, después de la del jefe: se le dice que se guardó" \
  "$([[ "$R" == t && "$(mano)" == confirmada ]] && echo t)"
interruptor true

# 1344: lo elegido desde una cirugía es de ella. Ni un choque, ni quien lo cambia después desde la ficha, ni la marca a mano se lo quitan.
desde() { echo "app.fn_pedir_material('$CIRUGIA', null, '[{\"renglones\": [{\"tipo\": \"pieza\", \"clave\": \"$1\"}]}]', null, null, null, $2)"; } # clave visto
de_su_cirugia() { si "select elegida_en_cirugia = '$CIRUGIA' and cirugia_id = '$CIRUGIA' from public.solicitudes_material where id = '$SOLICITUD'"; }
DE_ANTES=("$E" "$CIRUGIA" "$SOLICITUD")
con_fecha "$K1" 690
VE="$(pedido_que_ve)"
guarda "$JEFE" "$(pedir "$K4" null null null "$VE")" >/dev/null
intenta "$JEFA" "$(desde "$K2" "$VE")"
caso cirugia-choque "El jefe lo cambió en la ficha; la jefa, desde la cirugía y sin verlo, choca y aun así se la apropia" \
  "$([[ "$(ultimo)" == *PT409*'Jefe Ficticio'* && "$(pedidas)" == "$K4" && "$(de_su_cirugia)" == f ]] && echo t)"
VE="$(pedido_que_ve)"
guarda "$JEFA" "$(desde "$K2" "$VE")" >/dev/null
intenta "$JEFE" "$(pedir "$K1" null null null "$VE")"
caso cirugia-tras-choque "La jefa elige desde la cirugía; el jefe, sin verlo, choca: el pedido deja de ser de esa cirugía" \
  "$([[ "$(ultimo)" == *PT409*'Jefa Ficticia'* && "$(pedidas)" == "$K2" && "$(de_su_cirugia)" == t ]] && echo t)"
guarda "$JEFE" "$(pedir "$K1" null null null "$(pedido_que_ve)")" >/dev/null
OPCION="$(uno "id from public.solicitud_material_opciones where solicitud_id = '$SOLICITUD' and anulada_en is null")"
V="$(version_de solicitudes_material "$SOLICITUD")"
a_la_vez "$JEFA" "$(marcar sin_existencia)" "$JEFE" "$(marcar confirmada)"
caso cirugia-y-marca "El jefe lo cambia ya visto y los dos lo marcan a mano: se pierde de qué cirugía es" \
  "$([[ "$(pedidas)" == "$K1" && "$(mano)" == sin_existencia && "$(de_su_cirugia)" == t ]] && echo t)"
# Con otro pedido aparte: se ve, y ninguno de estos guardados lo toca.
q -c "insert into public.solicitudes_material (unidad_id, servicio_id, origen, estancia_id, nombre, estado)
        select unidad_id, servicio_id, 'piso', id, 'Placa para otra', 'solicitado' from public.estancias where id = '$E'"
otro() { guarda "$ANA" "string_agg(o ->> 'nombre' || ':' || (o ->> 'estado'), ',') from jsonb_array_elements(app.pedido_material(null, '$E') -> 'otros') o"; }
foto_otro() { uno "version from public.solicitudes_material where estancia_id = '$E' and nombre = 'Placa para otra'"; }
V="$(version_de solicitudes_material "$SOLICITUD")"
guarda "$JEFE" "$(marcar confirmada '"sin_existencia"')" >/dev/null
caso otro-aparte "Marcar el principal toca el pedido aparte, o deja de verse" \
  "$([[ "$(otro)" == "Placa para otra:solicitado" && "$(foto_otro)" == 1 && "$(mano)" == confirmada && "$(de_su_cirugia)" == t ]] && echo t)"
APARTE="$E" SUYA="$SOLICITUD" SU_CIRUGIA="$CIRUGIA" SU_OPCION="$OPCION"
E="${DE_ANTES[0]}" CIRUGIA="${DE_ANTES[1]}" SOLICITUD="${DE_ANTES[2]}"

echo "Material usado"
q -c "update public.programaciones_quirofano set fecha = $HOY where cirugia_id = '$CIRUGIA'"
K5=060.046.0315 # sin medida: solo cuántas
NADA='"opcion": null, "no_se_uso": null'
ANOTADO='"opcion": null, "no_se_uso": false'
usar_datos() { echo "app.fn_guardar_material_usado('$CIRUGIA', '$1', null, ${3:-null}, '{$2}')"; } # datos visto [clave]
usar() { usar_datos "{\"renglones\": [{\"clave\": \"$1\", \"medidas\": [{\"valor\": ${3:-8}, \"cantidad\": 1}]}]}" "${4:-$NADA}" "'$2'"; } # clave clave-de-envío [medida] [visto]
usadas() {
  uno "string_agg(r.clave, ',' order by r.clave) from public.material_usado m
    join public.material_usado_renglones r on r.registro_id = m.id and r.anulado_en is null where m.cirugia_id = '$CIRUGIA'"
}
usado() { # «clave:medida×cantidad», y la opción o «No se usó»
  uno "concat_ws(' ', (select string_agg(r.clave || ':' || coalesce(r.valor::float::text, '') || '×' || r.cantidad, ' ' order by r.clave, r.valor)
      from public.material_usado_renglones r where r.registro_id = m.id and r.anulado_en is null), case when m.no_se_uso then 'no' end)
    from public.material_usado m where m.cirugia_id = '$CIRUGIA'"
}
CLAVE="$(nueva)"
guarda "$ANA" "$(usar "$K1" "$CLAVE")" >/dev/null
intenta "$ANA" "$(usar "$K1" "$CLAVE")"
caso usado-reintento "Ana repite el material usado por mala señal: queda dos veces" "$([[ "$(usadas)" == "$K1" ]] && echo t)"
a_la_vez "$BETO" "$(usar "$K2" "$(nueva)" 36)" "$JEFA" "$(usar_datos "{\"renglones\": [{\"clave\": \"$K5\", \"cantidad\": 2}]}" "$NADA")"
caso usado "Ana anota la placa, Beto los tornillos y la jefa, a la vez, un alambre: se rechaza o se pierde algo" \
  "$([[ "$(usado)" == "$K5:×2 $K1:8×1 $K2:36×1" ]] && echo t)"
intenta "$BETO" "$(usar "$K1" "$(nueva)" 6)"
caso usado-misma-pieza "Beto anota otra medida de la placa que Ana ya anotó: se borra la de Ana" \
  "$([[ "$(ultimo)" == *PT409*'Ana Ficticia'*"$K1|"* && "$(usado)" == *"$K1:8×1"* ]] && echo t)"
guarda "$BETO" "$(usar "$K1" "$(nueva)" 6 "$ANOTADO, \"$K1|\": {\"medidas\": [{\"valor\": 8.0, \"cantidad\": 1}]}")" >/dev/null
caso usado-a-sabiendas "Beto ya vio la medida de Ana y pone la suya: no se guarda, o toca lo demás" "$([[ "$(usado)" == "$K5:×2 $K1:6×1 $K2:36×1" ]] && echo t)"
intenta "$ANA" "$(usar_datos '{"no_se_uso": true}' "$NADA")"
caso no-se-uso-pisa "Ana, con la hoja de antes, dice «No se usó»: se borra lo de los demás" \
  "$([[ "$(ultimo)" == *PT409* && "$(usado)" == "$K5:×2 $K1:6×1 $K2:36×1" ]] && echo t)"
guarda "$BETO" "$(usar_datos "{\"renglones\": [{\"clave\": \"$K5\", \"cantidad\": 2}]}" \
  "$ANOTADO, \"$K1|\": {\"medidas\": [{\"valor\": 6, \"cantidad\": 1}]}, \"$K5|\": {\"cantidad\": 2}")" >/dev/null
caso usado-quitar "Beto quita la placa: se van también los tornillos, que no vio" "$([[ "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
intenta "$VECINO" "$(usar "$K3" "$(nueva)")"
caso usado-vecino "La unidad vecina anota en una cirugía ajena, o ve quién anotó" \
  "$([[ "$(ultimo)" == *P0002* && "$(ultimo)" != *Fictici* && "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
interruptor false
intenta "$ANA" "$(usar "$K1" "$(nueva)")"
caso apagado-usado "Apagado, manda la versión, como antes de la fase 1" "$([[ "$(ultimo)" == *conflicto_version* && "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
V="$(uno "version from public.material_usado where cirugia_id = '$CIRUGIA'")"
todo_usado() { # versión clave [otra pieza]
  echo "app.fn_guardar_material_usado('$CIRUGIA', '{\"renglones\": [{\"clave\": \"$K5\", \"cantidad\": 2}, {\"clave\": \"$K2\", \"medidas\": [{\"valor\": 36, \"cantidad\": 1}]}${3:-}]}', $1, $2, '{$NADA}')"
}
R="$(repetido_apagado "$ANA" "$(todo_usado "$V" "'$(nueva)'" ", {\"clave\": \"$K1\", \"medidas\": [{\"valor\": 8, \"cantidad\": 1}]}")" \
  "$BETO" "$(todo_usado "$V + 1" null)")"
caso apagado-usado-repetido "Aun apagado, Ana repite lo usado por mala señal, después de Beto: se le dice que se guardó" \
  "$([[ "$R" == t && "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
interruptor true
# El pedido cambió después de anotarlo: su opción ya no existe. La pantalla propone la de ahora (borradorDeUsado).
OPCION="$(uno "id from public.solicitud_material_opciones where solicitud_id = '$SOLICITUD' and anulada_en is null")"
con_opcion() { usar_datos "{\"opcion_id\": $1, \"renglones\": [{\"clave\": \"$K5\", \"cantidad\": ${3:-2}}]}" "\"opcion\": $2, \"no_se_uso\": false, \"$K5|\": {\"cantidad\": 2}"; }
guarda "$BETO" "$(con_opcion "\"$OPCION\"" null)" >/dev/null
guarda "$JEFA" "$(pedir "$K2" null null null "$(pedido_que_ve)")" >/dev/null
OTRA="$(uno "id from public.solicitud_material_opciones where solicitud_id = '$SOLICITUD' and anulada_en is null")"
intenta "$BETO" "$(con_opcion "\"$OPCION\"" "\"$OPCION\"" 3)"
RASTRO="$(ultimo)"
guarda "$BETO" "$(con_opcion "\"$OTRA\"" "\"$OPCION\"" 3)" >/dev/null
caso usado-opcion-anulada "La opción que se anotó ya no está en el pedido: ya no se puede corregir lo usado" \
  "$([[ "$RASTRO" == *'no es de esta cirugía'* && "$(usado)" == "$K5:×3 $K2:36×1" ]] && si "select opcion_id = '$OTRA' from public.material_usado where cirugia_id = '$CIRUGIA'")"

choque_de() { # quién, respuesta: ¿dice que cambió y que fue esa persona?
  [[ "$2" == *"ERROR:  PT409"* && "$2" == *"HINT:  dato_cambio"* && "$2" == *"\"nombre\": \"$1\""* ]] && echo t
}

echo "El egreso de un paciente programado (1413)"
# Lo que hace Quirófano alrededor de las dos piezas, como dueño de la base: ninguna sesión de la app puede llamarlas.
egresa() { # aparta el pedido, suelta la fecha y suspende
  echo "1; reset role; ${1:-} select app.material_al_quitar_cirugia('$CIRUGIA');
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida' where cirugia_id = '$CIRUGIA' and liberada_en is null;
    update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = '$CIRUGIA'; ${2:-} select 1"
}
deshace() { # vuelve a su mismo lugar y regresa el pedido
  echo "1; reset role; ${1:-} with p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id,
        fecha, turno, inicio, fin, estado)
      select x.unidad_id, x.servicio_id, x.servicio_hospital_id, x.cirugia_id, x.sala_id, x.fecha, x.turno, x.inicio, x.fin, 'programada'
        from public.programaciones_quirofano x join public.cirugias c on c.id = x.cirugia_id and c.estado = 'suspendida'
       where x.cirugia_id = '$CIRUGIA' order by x.liberada_en desc limit 1 returning id)
      update public.cirugias set estado = 'programada', programacion_actual_id = p.id from p where cirugias.id = '$CIRUGIA';
    select coalesce(app.material_al_regresar_cirugia('$CIRUGIA'), 'nada'); ${2:-} select 1"
}
JUNTO=("begin;" "commit;") # el segundo, que no viene ya dentro de una transacción
apartado() { si "select anulada_en is not null and apartada_en is not null from public.solicitudes_material where id = '$SOLICITUD'"; }
vigentes() { uno "coalesce(string_agg(id::text, ' '), 'ninguno') from public.solicitudes_material where cirugia_id = '$CIRUGIA' and anulada_en is null"; }
otro_pedido() { echo "app.fn_pedir_material('$CIRUGIA', null, '[{\"renglones\": [{\"tipo\": \"pieza\", \"clave\": \"$K2\"}]}]', null, null, null, $1)"; }

con_fecha "$K1" 780
a_la_vez "$PROV_1" "$(responder "$(clave_pedida)" "" "'Llega temprano'" "$(lo_que_ve)")" "$ANA" "$(egresa "${JUNTO[@]}")"
caso egreso-tras-respuesta "El proveedor contesta y, a la vez, egresa el paciente: se pierde su respuesta, o el pedido sigue vigente" \
  "$([[ "$(respuestas)" == "$K1:confirmada:Llega temprano" && "$(vigentes)" == ninguno ]] && apartado)"
guarda "$ANA" "$(deshace "${JUNTO[@]}")" >/dev/null
caso egreso-deshecho "Al deshacer el egreso, el pedido no vuelve como estaba" \
  "$([[ "$(respuestas)" == "$K1:confirmada:Llega temprano" && "$(vigentes)" == "$SOLICITUD" ]] && si "select estado = 'confirmado' from public.solicitudes_material where id = '$SOLICITUD'")"
VE="$(lo_que_ve)"
a_la_vez "$ANA" "$(egresa)" "$PROV_1" "$(responder "" "$(clave_pedida)" null "$VE")"
caso respuesta-tras-egreso "El paciente egresa y, a la vez, el proveedor contesta: cambia un pedido que ya no es vigente" \
  "$([[ "$(ultimo)" == *P0002* && "$(respuestas)" == "$K1:confirmada:Llega temprano" && "$(vigentes)" == ninguno ]] && apartado)"
a_la_vez "$ANA" "$(deshace)" "$BETO" "$(deshace "${JUNTO[@]}")"
caso dos-regresan "Dos deshacen a la vez: el pedido regresa dos veces, o ninguna" "$([[ "$(vigentes)" == "$SOLICITUD" && "$(respuestas)" == "$K1:confirmada:Llega temprano" ]] && echo t)"
a_la_vez "$ANA" "$(egresa)" "$BETO" "$(egresa "${JUNTO[@]}")"
caso dos-egresan "Dos egresan a la vez: el pedido no queda apartado una sola vez" "$([[ "$(vigentes)" == ninguno ]] && apartado)"

# La jefa pide otro para esa cirugía justo cuando se deshace el egreso.
a_la_vez "$ANA" "$(deshace)" "$JEFA" "$(otro_pedido "$VACIO")"
caso pedir-tras-regresar "El pedido regresa y, a la vez, la jefa, que no veía ninguno, pide otro: se pisa el que regresó" \
  "$([[ "$(ultimo)" == *PT409* && "$(vigentes)" == "$SOLICITUD" && "$(pedidas)" == "$K1" ]] && echo t)"
guarda "$ANA" "$(egresa "${JUNTO[@]}")" >/dev/null
a_la_vez "$JEFA" "$(otro_pedido "$VACIO")" "$ANA" "$(deshace "${JUNTO[@]}")"
caso regresar-tras-pedir "La jefa pide otro y, a la vez, se deshace el egreso: se pisa lo que pidió" \
  "$([[ "$(vigentes)" != ninguno && "$(vigentes)" != *"$SOLICITUD"* && "$(pedidas)" == "$K2" && "$(tail -2 "$TMP/intentos" | head -1)" == nada ]] && echo t)"
# Las dos piezas solas: sus propios candados, sin los que pone Quirófano.
sola() { echo "1; reset role; select coalesce(app.material_al_$1_cirugia('$CIRUGIA')::text, 'nada')"; }
sin_error() { ! tail -3 "$TMP/intentos" | grep -q ERROR && [[ "$(tail -1 "$TMP/intentos")" == nada ]]; }
con_fecha "$K1" 810
a_la_vez "$ANA" "$(sola quitar)" "$BETO" "$(sola quitar)"
caso dos-quitan "Dos apartan a la vez el mismo pedido: el segundo falla en vez de no hacer nada" "$(sin_error && apartado)"
a_la_vez "$JEFA" "$(otro_pedido "$VACIO")" "$ANA" "$(sola regresar)"
caso regresar-solo "La jefa pide otro y, a la vez, regresa el pedido: el egreso no se puede deshacer" \
  "$(sin_error && [[ "$(vigentes)" != "$SOLICITUD" && "$(pedidas)" == "$K2" ]] && echo t)"
# Con el pedido abierto desde antes, la jefa lo cambia justo cuando egresa.
con_fecha "$K1" 840
VE="$(pedido_que_ve)"
a_la_vez "$ANA" "$(egresa)" "$JEFA" "$(pedir "$K1,$K2" null null null "$VE")"
caso cambio-tras-egreso "El paciente egresa y, a la vez, la jefa cambia el pedido que tenía abierto: nace otro sin que lo vea" \
  "$([[ "$(ultimo)" == *PT409* && "$(vigentes)" == ninguno ]] && apartado)"
guarda "$ANA" "$(deshace "${JUNTO[@]}")" >/dev/null
a_la_vez "$JEFA" "$(pedir "$K1,$K2" null null null "$VE")" "$ANA" "$(egresa "${JUNTO[@]}")"
guarda "$ANA" "$(deshace "${JUNTO[@]}")" >/dev/null
caso egreso-tras-cambio "La jefa cambia el pedido y, a la vez, egresa el paciente: al deshacer se pierde el cambio" \
  "$([[ "$(vigentes)" == "$SOLICITUD" && "$(pedidas)" == "$K1,$K2" ]] && echo t)"

echo "Claves, sistemas y juegos"
igual_a() { # veredicto visto: ("misma", "distinta" o null)
  echo "app.fn_marcar_equivalencia('$K1', '$K2', '$1', '{\"veredicto\": $2}', '$(nueva)')"
}
veredicto() { uno "veredicto from public.claves_equivalentes where servicio_id = '$SERVICIO'"; }
a_la_vez "$JEFA" "$(igual_a distinta null)" "$JEFE" "$(igual_a misma null)"
R="$(rechazo "$JEFE" "$(igual_a misma null)")"
caso equivalencia "La jefa dice que son piezas distintas; el jefe, sin verlo, que son la misma" \
  "$([[ "$(veredicto)" == distinta ]] && choque_de "Jefa Ficticia" "$R")"
guarda "$JEFE" "$(igual_a misma '"distinta"')" >/dev/null
caso equivalencia-vista "El jefe ya vio que la jefa dijo que no, y aun así dice que sí: no se guarda" \
  "$([[ "$(veredicto)" == misma ]] && echo t)"
nombrar() { # nombre otros visto-nombre visto-otros [versión]
  echo "app.fn_editar_clave_material('$K3', $1, $2, false, ${5:-0}, jsonb_build_object('nombre_corto', $3::text, 'otros_nombres', $4::text[], 'oculta', false), '$(nueva)')"
}
a_la_vez "$JEFE" "$(nombrar null "array['Apodo del jefe']" null null)" "$JEFA" "$(nombrar "'Nombre de la jefa'" null null null)"
caso nombre-de-clave "El jefe agrega otro nombre; a la jefa se le rechaza cambiar el nombre corto" \
  "$(si "select nombre_corto = 'Nombre de la jefa' and 'Apodo del jefe' = any (otros_nombres)
           from public.claves_material where servicio_id = '$SERVICIO' and clave = '$K3'")"
R="$(rechazo "$JEFE" "$(nombrar "'Nombre del jefe'" null null null)")"
caso nombre-mismo-dato "El jefe, que vio el de fábrica, pone otro nombre corto: se borra el de la jefa o no se le dice quién fue" \
  "$([[ "$(uno "nombre_corto from public.claves_material where servicio_id = '$SERVICIO' and clave = '$K3'")" == "Nombre de la jefa" ]] && choque_de "Jefa Ficticia" "$R")"
# Deshacer: a lo que ese guardado reemplazó, no a lo que había al abrir.
corto() { uno "nombre_corto from public.claves_material where servicio_id = '$SERVICIO' and clave = '$K3'"; }
de() { uno "coalesce('$1'::jsonb #>> '{$2}', '')"; } # respuesta, ruta
RESPUESTA="$(guarda "$JEFE" "$(nombrar "'Nombre del jefe'" null "'Nombre de la jefa'" null)")"
a_la_vez "$JEFE" "$(nombrar "'$(de "$RESPUESTA" antes,nombre_corto)'" null "'$(de "$RESPUESTA" dejo,nombre_corto)'" null)" \
  "$BETO" "$(nombrar "'Un residente'" null null null)"
caso deshacer-a-lo-reemplazado "El jefe abrió con el de fábrica, puso el suyo sobre el de la jefa y deshace: vuelve al de fábrica" \
  "$([[ "$(corto)" == "Nombre de la jefa" ]] && echo t)"
RESPUESTA="$(guarda "$JEFA" "$(nombrar "'Otro de la jefa'" null "'Nombre de la jefa'" null)")"
a_la_vez "$JEFE" "$(nombrar "'El último'" null "'Otro de la jefa'" null)" \
  "$JEFA" "$(nombrar "'$(de "$RESPUESTA" antes,nombre_corto)'" null "'$(de "$RESPUESTA" dejo,nombre_corto)'" null)"
caso deshacer-tarde "El jefe lo cambia mientras la jefa deshace: se borra lo del jefe" "$([[ "$(corto)" == "El último" ]] && echo t)"
RESPUESTA="$(guarda "$JEFA" "$(nombrar "'El último'" null "'El último'" null)")"
caso deshacer-sin-cambio "Guarda lo mismo que ya había: se ofrece deshacer" "$([[ "$RESPUESTA" != *antes* && -n "$RESPUESTA" ]] && echo t)"
# La versión, siempre la recién leída: con la regla no cuenta y sin ella borra lo de otro.
piezas() { local p; for p in "$@"; do # «clave», «clave@medida» o «clave!» (opcional)
  printf '{"tipo": "pieza", "clave": "%s", "medida": %s, "opcional": %s, "nota": null},' "$(cut -d@ -f1 <<<"${p%!}")" \
    "$([[ "$p" == *@* ]] && printf '"%s"' "$(cut -d@ -f2 <<<"${p%!}")" || echo null)" "$([[ "$p" == *! ]] && echo true || echo false)"
  done | sed 's/,$//'; }
visto_sistema() { # para renglones
  echo "jsonb_build_object('nombre', 'Sistema de prueba', 'region', 'cadera', 'para', $1::text, 'cie9', '[]'::jsonb, 'renglones', '[$2]'::jsonb)"
}
sistema() { # id para renglones visto [clave] [cie9]
  echo "app.fn_guardar_sistema_material($1, 'Sistema de prueba', 'cadera', $2, '[$3]', '{${6:-}}',
    ${7:-$([[ "$1" == null ]] && echo 0 || version_de sistemas_material "$SISTEMA")}, $4, ${5:-null})"
}
lleva() { uno "string_agg(clave || coalesce('@' || medida, '') || case when opcional then '!' else '' end, ' ' order by orden)
  from public.sistema_renglones where sistema_id = '$SISTEMA' and activo"; }
CLAVE="$(nueva)"
CREAR="$(sistema null null "$(piezas "$K1")" null "'$CLAVE'")"
SISTEMA="$(guarda "$JEFA" "$CREAR")"
caso sistema-reintento "La jefa repite «Crear» por mala señal: queda dos veces o se le rechaza" \
  "$([[ "$(guarda "$JEFA" "$CREAR" 2>/dev/null || true)" == "$SISTEMA" ]] && echo t)"
SOLA="$(visto_sistema null "$(piezas "$K1")")"
a_la_vez "$JEFE" "$(sistema "'$SISTEMA'" null "$(piezas "$K1" "$K3")" "$SOLA")" \
  "$JEFA" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1" "$K4")" "$SOLA")"
caso sistema "El jefe agrega una pieza al sistema; la jefa agrega otra y dice para qué es: se quita la del jefe" \
  "$([[ "$(lleva)" == "$K1 $K3 $K4" && "$(uno "para from public.sistemas_material where id = '$SISTEMA'")" == Cadera ]] && echo t)"
TRES="$(piezas "$K1" "$K3" "$K4")"
VISTO_3="$(visto_sistema "'Cadera'" "$TRES")"
a_la_vez "$JEFE" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1" "$K4")" "$VISTO_3")" \
  "$JEFA" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1!" "$K3" "$K4")" "$VISTO_3")"
caso sistema-quitar "El jefe quita una pieza y la jefa hace opcional otra: vuelve la quitada" "$([[ "$(lleva)" == "$K1! $K4" ]] && echo t)"
VISTO_2="$(visto_sistema "'Cadera'" "$(piezas "$K1!" "$K4")")"
guarda "$JEFE" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1!" "$K4@2.0 mm")" "$VISTO_2")" >/dev/null
R="$(rechazo "$JEFA" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1!" "$K4@1.6 mm")" "$VISTO_2")")"
caso sistema-misma-pieza "Los dos le ponen medida a la misma pieza: se borra la del jefe o no se dice quién fue" \
  "$([[ "$(lleva)" == "$K1! $K4@2.0 mm" ]] && choque_de "Jefe Ficticio" "$R")"
juego() { # id nombre claves visto-nombre visto-claves
  echo "app.fn_guardar_juego_material($1, '$2', '{$3}', $([[ "$1" == null ]] && echo 0 || version_de juegos_material "$JUEGO"),
    $([[ -z "${4:-}" ]] && echo null || echo "jsonb_build_object('nombre', '$4', 'claves', to_jsonb('{$5}'::text[]))"), '$(nueva)')"
}
incluye() { uno "string_agg(clave, ',' order by orden) from public.juego_claves where juego_id = '$JUEGO' and activo"; }
JUEGO="$(guarda "$JEFA" "$(juego null 'Juego de prueba' "$K1")")"
a_la_vez "$JEFE" "$(juego "'$JUEGO'" 'Juego de prueba' "$K1,$K2" 'Juego de prueba' "$K1")" \
  "$JEFA" "$(juego "'$JUEGO'" 'Juego de la jefa' "$K1,$K3" 'Juego de prueba' "$K1")"
caso juego "El jefe agrega una pieza al juego; la jefa le cambia el nombre y agrega otra: se quita la del jefe" \
  "$([[ "$(incluye)" == "$K1,$K2,$K3" && "$(uno "nombre from public.juegos_material where id = '$JUEGO'")" == "Juego de la jefa" ]] && echo t)"
guarda "$JEFE" "$(juego "'$JUEGO'" 'Juego de la jefa' "$K3,$K1,$K2" 'Juego de la jefa' "$K1,$K2,$K3")" >/dev/null
R="$(rechazo "$JEFA" "$(juego "'$JUEGO'" 'Juego de la jefa' "$K2,$K1,$K3" 'Juego de la jefa' "$K1,$K2,$K3")")"
caso juego-orden "Los dos cambian el orden: se pierde el del jefe o no se dice quién fue" \
  "$([[ "$(incluye)" == "$K3,$K1,$K2" ]] && choque_de "Jefe Ficticio" "$R")"
guarda "$JEFE" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1!" "$K4@2.0 mm" "$K2")" "$(visto_sistema "'Cadera'" "$(piezas "$K1!" "$K4@2.0 mm")")")" >/dev/null
V="$(($(version_de sistemas_material "$SISTEMA") - 1))"
guarda "$JEFA" "app.fn_activar_sistema_material('$SISTEMA', false, $V)" >/dev/null
guarda "$JEFE" "app.fn_activar_sistema_material('$SISTEMA', false, $V)" >/dev/null
guarda "$JEFE" "app.fn_activar_juego_material('$JUEGO', false, 1)" >/dev/null
caso activar-sin-version "Uno edita el sistema y al otro se le rechaza desactivarlo" \
  "$(si "select not s.activo and not j.activo from public.sistemas_material s, public.juegos_material j where s.id = '$SISTEMA' and j.id = '$JUEGO'")"

echo "Empresas y contratos"
vistos_empresa() { echo "jsonb_build_object('nombre', 'Primera', 'contacto', $1::text, 'telefono', $2::text, 'correo', null)"; }
empresa() { # contacto teléfono visto [clave]: la versión, siempre la recién leída (lo que hoy borra lo de otro)
  echo "app.fn_guardar_empresa_proveedora('$EMPRESA', 'Primera', $1, $2, null, $(version_de empresas_proveedoras "$EMPRESA"), $3, ${4:-null})"
}
contacto_y_telefono() { uno "concat_ws('|', coalesce(contacto, '-'), coalesce(telefono, '-')) from public.empresas_proveedoras where id = '$EMPRESA'"; }
VACIA="$(vistos_empresa null null)"
a_la_vez "$JEFE" "$(empresa null "'999 111 2222'" "$VACIA")" "$JEFA" "$(empresa "'Contacto de la jefa'" null "$VACIA")"
caso empresa "El jefe pone el teléfono y la jefa el contacto: se borra el teléfono" \
  "$([[ "$(contacto_y_telefono)" == "Contacto de la jefa|999 111 2222" ]] && echo t)"
R="$(rechazo "$JEFA" "$(empresa "'Contacto de la jefa'" "'999 000 0000'" "$(vistos_empresa "'Contacto de la jefa'" null)")")"
caso empresa-mismo-dato "La jefa, que lo vio vacío, pone otro teléfono: se borra el del jefe o no se le dice quién fue" \
  "$([[ "$(contacto_y_telefono)" == "Contacto de la jefa|999 111 2222" ]] && choque_de "Jefe Ficticio" "$R")"
SEGUNDA="$(contrato Segunda "[{\"nombre\": \"Grupo tres\", \"claves\": [\"$K3\", \"$K4\"]}, {\"nombre\": \"Grupo dos\", \"claves\": []}]")"
TERCERA="$(contrato Tercera '[]')"
intenta "$JEFA" "app.fn_agregar_contrato_material(null, '{\"nombre\": \"Tercera\"}', jsonb_build_object('numero', 'LP-Tercera',
  'anio', extract(year from $HOY)::int, 'vigente_desde', $HOY - 100, 'vigente_hasta', $HOY + 100), '[]')"
caso contrato-reintento "La jefa repite el contrato por mala señal: queda dos veces" \
  "$(si "select count(*) = 1 from public.contratos_material where servicio_id = '$SERVICIO' and numero = 'LP-Tercera'")"
ligada() { uno "referencia_externa from public.proveedores_miembros where personal_id = '$P_PROV_2'"; }
ligar() { # contrato visto: la empresa de cada uno
  echo "app.fn_ligar_proveedor_material('$P_PROV_2', '$(empresa_de "$1")', jsonb_build_object('empresa', '$(empresa_de "$2")'::uuid), '$(nueva)')"
}
a_la_vez "$JEFA" "$(ligar "$SEGUNDA" "$PRIMERA")" "$JEFE" "$(ligar "$TERCERA" "$PRIMERA")"
caso ligar-persona "Los dos ven Primera; la jefa la liga a Segunda y el jefe a Tercera: queda Tercera" \
  "$([[ "$(ligada)" == "$(empresa_de "$SEGUNDA")" ]] && choque_de "Jefa Ficticia" "$(rechazo "$JEFE" "$(ligar "$TERCERA" "$PRIMERA")")")"
renglon() { uno "id from public.contrato_claves where contrato_id = '$SEGUNDA' and clave = '$1'"; }
precio() { # nuevo visto [clave] [versión]
  echo "app.fn_poner_precio_contrato('$RENGLON', $1, ${4:-$(version_de contrato_claves "$RENGLON")}, jsonb_build_object('precio', $2::numeric), ${3:-null})"
}
precio_de() { uno "precio_unitario from public.contrato_claves where id = '$RENGLON'"; }
RENGLON="$(renglon "$K3")"
guarda "$JEFA" "$(precio 100 null)" >/dev/null
a_la_vez "$JEFE" "$(precio 250 100)" "$JEFA" "$(precio 100 100)"
caso precio "El jefe pone 250; la jefa solo pasa por el campo, que aún dice 100: vuelve a 100" \
  "$([[ "$(precio_de)" == 250.00 ]] && echo t)"
R="$(rechazo "$JEFA" "$(precio 300 100)")"
caso precio-mismo-dato "La jefa, que vio 100, pone 300: se borra el 250 del jefe o no se le dice quién fue" \
  "$([[ "$(precio_de)" == 250.00 ]] && choque_de "Jefe Ficticio" "$R")"
CLAVE="$(nueva)"
REPETIDO="$(precio 260 250 "'$CLAVE'")"
guarda "$JEFE" "$REPETIDO" >/dev/null
guarda "$JEFA" "$(precio 270 260)" >/dev/null
intenta "$JEFE" "$REPETIDO"
caso precio-reintento "El jefe repite su 260 por mala señal cuando la jefa ya puso 270: vuelve a 260, o se le dice que se guardó" \
  "$([[ "$(precio_de)" == 270.00 && "$(ultimo)" == *PT409*'"ahora": 270'*dato_cambio* ]] && echo t)"
RENGLON="$(renglon "$K4")"
GRUPO="$(uno "id from public.contrato_grupos where contrato_id = '$SEGUNDA' and nombre = 'Grupo dos'")"
ORIGEN="$(uno "grupo_id from public.contrato_claves where id = '$RENGLON'")"
V="$(version_de contrato_claves "$RENGLON")"
V_CONTRATO="$(version_de contratos_material "$SEGUNDA")"
mover() { # destino visto [versión]
  echo "app.fn_mover_clave_contrato('$RENGLON', '$1', ${3:-$V_CONTRATO}, jsonb_build_object('grupo', '$2'::uuid), '$(nueva)')"
}
grupo_de() { uno "grupo_id from public.contrato_claves where id = '$RENGLON'"; }
a_la_vez "$JEFE" "$(mover "$GRUPO" "$ORIGEN")" "$JEFA" "$(precio 300 null null "$V")"
caso precio-tras-mover "El jefe mueve la pieza de grupo; a la jefa se le rechaza el precio" \
  "$(si "select grupo_id = '$GRUPO' and precio_unitario = 300 from public.contrato_claves where id = '$RENGLON'")"
datos_contrato() { # partida, máximo y partida vista: lo demás, como se vio al abrir
  echo "app.fn_guardar_contrato_material(id, numero, anio, vigente_desde, vigente_hasta, $1, null, $2, ${4:-$V_CONTRATO},
    jsonb_build_object('numero', numero, 'anio', anio, 'vigente_desde', vigente_desde, 'vigente_hasta', vigente_hasta,
      'partida', $3::text, 'monto_minimo', null, 'monto_maximo', null), null)
    from public.contratos_material where id = '$SEGUNDA'"
}
contrato_dice() { uno "concat_ws('|', coalesce(partida, '-'), coalesce(monto_maximo::text, '-')) from public.contratos_material where id = '$SEGUNDA'"; }
intenta "$JEFA" "$(datos_contrato "'Partida 3'" null null)"
caso contrato-tras-mover "El jefe mueve una pieza; a la jefa se le rechaza cambiar la partida" \
  "$([[ "$(contrato_dice)" == "Partida 3|-" && "$(grupo_de)" == "$GRUPO" ]] && echo t)"
intenta "$JEFE" "$(datos_contrato null 900000 null)"
caso contrato-datos-distintos "La jefa puso la partida; el jefe, sin verla, el monto: se borra la partida o se rechaza el monto" \
  "$([[ "$(contrato_dice)" == "Partida 3|900000.00" ]] && echo t)"
R="$(rechazo "$JEFE" "$(datos_contrato "'Partida 9'" null null)")"
caso contrato-mismo-dato "El jefe, que vio la partida vacía, pone otra: se borra la de la jefa o no se le dice quién fue" \
  "$([[ "$(contrato_dice)" == "Partida 3|900000.00" ]] && choque_de "Jefa Ficticia" "$R")"
TERCER_GRUPO="$(uno "gen_random_uuid()")"
q -c "insert into public.contrato_grupos (id, unidad_id, servicio_id, contrato_id, nombre, orden, vigente_desde, vigente_hasta, creado_por, actualizado_por)
  select '$TERCER_GRUPO', unidad_id, servicio_id, contrato_id, 'Grupo cuatro', 9, vigente_desde, vigente_hasta, creado_por, creado_por
    from public.contrato_grupos where id = '$GRUPO'"
R="$(rechazo "$JEFA" "$(mover "$TERCER_GRUPO" "$ORIGEN")")"
caso mover-mismo-dato "La jefa mueve la pieza que el jefe ya movió: se borra lo del jefe o no se le dice quién fue" \
  "$([[ "$(grupo_de)" == "$GRUPO" ]] && choque_de "Jefe Ficticio" "$R")"
extension() { echo "app.fn_anotar_extension_contrato('$PRIMERA', $HOY, 400000, 'Oficio 1', '$1')"; }
suma() { uno "coalesce(sum(monto), 0)::int from public.contrato_extensiones where contrato_id = '$PRIMERA' and activo"; }
CLAVE="$(nueva)"
a_la_vez "$JEFA" "$(extension "$CLAVE")" "$JEFA" "$(extension "$CLAVE")"
intenta "$JEFA" "$(extension "$CLAVE")"
caso extension-reintento "La jefa repite la extensión por mala señal: suma el dinero dos veces" "$([[ "$(suma)" == 400000 ]] && echo t)"
guarda "$JEFE" "$(extension "$(nueva)")" >/dev/null
caso extension-de-otro "El jefe anota otra igual a propósito: no se guarda" "$([[ "$(suma)" == 800000 ]] && echo t)"

K6=060.899.0495
agregar() { echo "app.fn_agregar_grupos_contrato('$TERCERA', '[{\"nombre\": \"Grupo tercera\", \"claves\": [$1], \"pasar\": false}]', 1)"; }
a_la_vez "$JEFE" "$(agregar "\"$K6\"")" "$JEFA" "$(agregar '"060.899.0321"')"
tercera() { uno "string_agg(clave, ',' order by clave) from public.contrato_claves where contrato_id = '$TERCERA' and activo and pasa_en is null"; }
caso agregar-claves "Cada quien agrega una clave al mismo grupo: al segundo se le rechaza" "$([[ "$(tercera)" == "060.899.0321,$K6" ]] && echo t)"
G3="$(uno "id from public.contrato_grupos where contrato_id = '$TERCERA' and activo")"
quitar_grupo() { echo "app.fn_quitar_grupo_contrato('$G3', $(version_de contratos_material "$TERCERA"), '{\"claves\": [$1]}')"; }
R="$(rechazo "$JEFA" "$(quitar_grupo '"060.899.0321"')")"
caso quitar-grupo "La jefa quita el grupo sin ver la clave que el jefe agregó: se va también, o no se le dice" \
  "$([[ "$(tercera)" == "060.899.0321,$K6" ]] && choque_de "Jefe Ficticio" "$R")"
FILA6="$(uno "id from public.contrato_claves where contrato_id = '$TERCERA' and clave = '$K6'")"
quitar_clave() { echo "app.fn_quitar_clave_contrato('$FILA6', 1)"; }
a_la_vez "$JEFA" "$(quitar_clave)" "$JEFE" "$(quitar_clave)"
guarda "$JEFE" "$(quitar_clave)" >/dev/null
QUITADA="$(tercera)"
guarda "$JEFE" "app.fn_reponer_clave_contrato('$FILA6', 1)" >/dev/null
caso quitar-y-reponer "Los dos quitan la misma clave: al segundo se le rechaza" "$([[ "$QUITADA" == 060.899.0321 && "$(tercera)" == "060.899.0321,$K6" ]] && echo t)"
# Se perdió la respuesta, el otro lo regresó, y se repite.
con_clave() { echo "${1%)}, $2, '$(nueva)')"; } # la llamada de siempre, y lo visto
REPETIDO="$(con_clave "$(quitar_clave)" "'{\"en_contrato\": true}'")"
guarda "$JEFA" "$REPETIDO" >/dev/null
guarda "$JEFE" "app.fn_reponer_clave_contrato('$FILA6', 1)" >/dev/null
R="$(rechazo "$JEFA" "$REPETIDO")"
caso quitar-clave-reintento "La jefa repite «Quitar» por mala señal, después de que el jefe la repuso: la vuelve a quitar" \
  "$([[ "$(tercera)" == "060.899.0321,$K6" ]] && choque_de "Jefe Ficticio" "$R")"
guarda "$JEFE" "$(quitar_clave)" >/dev/null
REPETIDO="$(con_clave "app.fn_reponer_clave_contrato('$FILA6', 1)" "'{\"en_contrato\": false}'")"
guarda "$JEFA" "$REPETIDO" >/dev/null
guarda "$JEFE" "$(quitar_clave)" >/dev/null
R="$(rechazo "$JEFA" "$REPETIDO")"
caso reponer-clave-reintento "La jefa repite «Volver a ponerla» por mala señal, después de que el jefe la quitó: la vuelve a poner" \
  "$([[ "$(tercera)" == "060.899.0321" ]] && choque_de "Jefe Ficticio" "$R")"
guarda "$JEFE" "app.fn_reponer_clave_contrato('$FILA6', 1)" >/dev/null
REPETIDO="$(quitar_grupo "\"060.899.0321\", \"$K6\"")"
REPETIDO="${REPETIDO%)}, '$(nueva)')"
guarda "$JEFA" "$REPETIDO" >/dev/null
guarda "$JEFE" "$(agregar "\"060.899.0321\", \"$K6\"")" >/dev/null
R="$(rechazo "$JEFA" "$REPETIDO")"
caso quitar-grupo-reintento "La jefa repite «Quitar grupo» por mala señal, después de que el jefe lo volvió a agregar: se va otra vez" \
  "$([[ "$(tercera)" == "060.899.0321,$K6" ]] && choque_de "Jefe Ficticio" "$R")"
guarda "$JEFA" "$(quitar_grupo "\"060.899.0321\", \"$K6\", \"$K1\"")" >/dev/null
guarda "$JEFE" "$(quitar_grupo '"060.899.0321"')" >/dev/null
caso quitar-grupo-visto "Vio todas sus claves (y otra que ya no está): no la deja quitarlo" "$([[ -z "$(tercera)" ]] && echo t)"
EXT="$(uno "id from public.contrato_extensiones where contrato_id = '$PRIMERA' and activo order by creado_en limit 1")"
guarda "$JEFA" "app.fn_anular_extension_contrato('$EXT', 1)" >/dev/null
guarda "$JEFE" "app.fn_anular_extension_contrato('$EXT', 1)" >/dev/null
caso anular-extension "Los dos quitan la misma extensión: al segundo se le rechaza" "$([[ "$(suma)" == 400000 ]] && echo t)"
guarda "$JEFA" "app.fn_activar_contrato_material('$TERCERA', false, 1)" >/dev/null
guarda "$JEFE" "app.fn_activar_contrato_material('$TERCERA', false, 1)" >/dev/null
guarda "$JEFE" "app.fn_activar_empresa_proveedora('$(empresa_de "$TERCERA")', false, 99)" >/dev/null
caso activar-contrato "Los dos desactivan el contrato y al segundo se le rechaza" \
  "$(si "select c.desactivado_en is not null and not e.activo from public.contratos_material c join public.empresas_proveedoras e on e.id = c.empresa_id where c.id = '$TERCERA'")"
guarda "$JEFE" "app.fn_activar_empresa_proveedora('$(empresa_de "$TERCERA")', true, 99)" >/dev/null
AL_REPETIR=t
for que in "empresa_proveedora empresas_proveedoras $(empresa_de "$TERCERA")" "sistema_material sistemas_material $SISTEMA" \
  "juego_material juegos_material $JUEGO" "contrato_material contratos_material $TERCERA"; do
  read -r funcion tabla id <<<"$que"
  activa() { echo "app.fn_activar_$funcion('$id', $1, 1, '{\"activo\": $2}', '$(nueva)')"; }
  guarda "$JEFE" "$(activa true false)" >/dev/null
  REPETIDO="$(activa false true)"
  guarda "$JEFA" "$REPETIDO" >/dev/null
  guarda "$JEFE" "$(activa true false)" >/dev/null
  R="$(rechazo "$JEFA" "$REPETIDO")"
  [[ "$(uno "$([[ "$funcion" == contrato* ]] && echo "desactivado_en is null" || echo activo) from public.$tabla where id = '$id'")" == t \
     && "$(choque_de "Jefe Ficticio" "$R")" == t ]] || AL_REPETIR="$que $R"
  [[ "$funcion" == empresa* ]] || guarda "$JEFE" "$(activa false true)" >/dev/null # el contrato necesita a su empresa activa
done
caso activar-reintento "La jefa repite «Desactivar» por mala señal, después de que el jefe lo reactivó: se desactiva otra vez" \
  "$([[ "$AL_REPETIR" == t ]] && echo t)"

echo "Excel y alta de contratos"
excel_nuevo() { # nombre → CONTRATO y RENGLON, con $K5 a 100
  CONTRATO="$(contrato "$1" "[{\"nombre\": \"Alambres $1\", \"claves\": [\"$2\"]}]")"
  RENGLON="$(uno "id from public.contrato_claves where contrato_id = '$CONTRATO'")"
  guarda "$JEFA" "app.fn_poner_precio_contrato('$RENGLON', 100, $(version_de contrato_claves "$RENGLON"))" >/dev/null
}
excel() { # clave precio visto
  echo "* from app.fn_aplicar_excel_material('$CONTRATO', $(version_de contratos_material "$CONTRATO"), gen_random_uuid(),
    '{\"nombre\": \"x.xlsx\", \"hoja\": \"Hoja\", \"fila_encabezado\": 1, \"acomodo\": {}}',
    (select jsonb_build_array(jsonb_build_object('fila', 2, 'clave', n.clave, 'descripcion', n.descripcion, 'precio', $2, 'grupo', (
       select g.nombre from public.contrato_grupos g where g.contrato_id = '$CONTRATO')))
       from public.claves_material_nacional n where n.clave = '$1'), '{}', $3)"
}
valor() { uno "precio_unitario::float from public.contrato_claves where id = '$RENGLON'"; }
poner() { echo "app.fn_poner_precio_contrato('$RENGLON', $1, $(version_de contrato_claves "$RENGLON"))"; }
excel_nuevo Cuarta "$K5"
VE="$(guarda "$JEFA" "quote_literal(app.precios_contrato_material('$CONTRATO'))")"
a_la_vez "$JEFE" "$(poner 250)" "$JEFA" "$(excel "$K5" 180 "$VE")"
caso excel-precio "El jefe pone 250 mientras la jefa revisa su Excel, que dice 180: queda 180 sin aviso" \
  "$([[ "$(ultimo)" == *PT409*'Jefe Ficticio'*"$K5"* && "$(valor)" == 250 ]] && echo t)"
guarda "$JEFA" "$(excel "$K5" 180 "'{\"$K5\": 250}'")" >/dev/null
caso excel-a-sabiendas "La jefa ya vio el 250 y pone lo del Excel: no se aplica" "$([[ "$(valor)" == 180 ]] && echo t)"
CARGA="$(uno "id from public.importaciones_contrato where contrato_id = '$CONTRATO'")"
cambio() { guarda "$JEFA" "cambio from app.carga_excel_material('$1')"; }
[[ "$(cambio "$CARGA")" == t ]] || CARGA=""
guarda "$JEFA" "app.fn_deshacer_excel_material('$CARGA', $(version_de importaciones_contrato "$CARGA"))" >/dev/null
caso excel-deshacer-pedido "Al deshacer el Excel, un pedido pierde de qué cirugía es, su marca o el que está aparte" \
  "$(si "select m.elegida_en_cirugia = '$SU_CIRUGIA' and o.mano = 'confirmada'
           and exists (select from public.solicitudes_material x where x.estancia_id = '$APARTE' and x.nombre = 'Placa para otra' and x.anulada_en is null)
         from public.solicitudes_material m join public.solicitud_material_opciones o on o.id = '$SU_OPCION' where m.id = '$SUYA'")"
caso excel-deshacer-reemplazado "La jefa cotejó con 100, puso 180 sobre el 250 del jefe y deshace: vuelve a 100" "$([[ "$(valor)" == 250 ]] && echo t)"
CARGA="$(guarda "$JEFA" "importacion_id from (select $(excel "$K5" 180 "'{\"$K5\": 250}'")) x")"
OTRA="$(guarda "$JEFA" "importacion_id from (select $(excel "$K5" 180 "'{\"$K5\": 180}'")) x")"
caso excel-sin-cambio "Sube otra vez el mismo Excel: se ofrece deshacerlo aunque no cambió nada" \
  "$([[ "$(cambio "$CARGA")$(cambio "$OTRA")" == tf ]] && echo t)"
a_la_vez "$JEFE" "$(poner 300)" "$JEFA" "app.fn_deshacer_excel_material('$CARGA', $(version_de importaciones_contrato "$CARGA"))"
caso excel-deshacer "El jefe pone 300 mientras la jefa deshace el Excel: vuelve a 100" \
  "$([[ "$(ultimo)" == *PT409* && "$(valor)" == 300 ]] && echo t)"
caso excel-vecino "La unidad vecina ve los precios de otra" \
  "$(intenta "$VECINO" "app.precios_contrato_material('$CONTRATO')"; [[ "$(ultimo)" == *42501* ]] && echo t)"
interruptor false
guarda "$JEFA" "$(excel "$K5" 180 "$VE")" >/dev/null
caso apagado-excel "Apagado, el Excel pone su precio, como antes de la fase 1" "$([[ "$(valor)" == 180 ]] && echo t)"
REPETIDO="importacion_id from (select $(excel "$K5" 190 "'{\"$K5\": 180}'")) x"
R="$(repetido_apagado "$JEFA" "${REPETIDO//gen_random_uuid()/\'$(nueva)\'}" "$JEFE" \
  "app.fn_poner_precio_contrato('$RENGLON', 320, (select version from public.contrato_claves where id = '$RENGLON'))")"
caso apagado-excel-repetido "Aun apagado, la jefa repite su Excel por mala señal, después de que el jefe cambió un precio: se le dice que se aplicó" \
  "$([[ "$R" == t && "$(valor)" == 320 ]] && echo t)"
interruptor true
CLAVE="$(nueva)"
alta() { echo "contrato_id from app.fn_agregar_contrato_material(null, '{\"nombre\": \"Quinta\"}', jsonb_build_object('numero', 'LP-Quinta',
  'anio', extract(year from $HOY)::int, 'vigente_desde', $HOY - 100, 'vigente_hasta', $HOY + 100), '[]', '$CLAVE')"; }
CONTRATO="$(guarda "$JEFA" "$(alta)")"
caso contrato-clave "La jefa repite el alta por mala señal: se le dice que ese número ya existe" \
  "$([[ "$(guarda "$JEFA" "$(alta)")" == "$CONTRATO" ]] && echo t)"
CLAVE="$(nueva)"
V="$(version_de contratos_material "$CONTRATO")"
grupos() { echo "app.fn_agregar_grupos_contrato('$CONTRATO', '[{\"nombre\": \"Grupo de la quinta\", \"claves\": []}]', $V, '$CLAVE')"; }
RASTRO="$(guarda "$JEFA" "$(grupos)")"
caso grupos-clave "La jefa repite sus grupos por mala señal: se le dice que otra persona cambió el contrato" \
  "$([[ "$(guarda "$JEFA" "$(grupos)")" == "$RASTRO" ]] && echo t)"

echo "El hospital vecino"
foto() { uno "md5(concat((select string_agg(x::text, ',' order by x.id) from public.empresas_proveedoras x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.contratos_material x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.contrato_claves x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.contrato_extensiones x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.personal_id) from public.proveedores_miembros x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.sistemas_material x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.sistema_renglones x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.juego_claves x where x.servicio_id = '$SERVICIO'),
  (select string_agg(x::text, ',' order by x.id) from public.contrato_grupos x where x.servicio_id = '$SERVICIO')))"; }
ANTES="$(foto)"
AJENO=t
# Los contratos se nombran por su id: el vecino no puede ni leerlos para armar la llamada.
for guardado in "$(empresa "'X'" null "$VACIA")" "$(ligar "$TERCERA" "$PRIMERA")" "$(precio 1 2)" "$(mover "$ORIGEN" "$ORIGEN")" \
  "$(extension "$(nueva)")" "app.fn_guardar_contrato_material('$SEGUNDA', 'X', 2026, '2026-01-01', '2026-12-31', null, null, null, 1,
     '{\"numero\": \"Y\", \"anio\": 1, \"vigente_desde\": null, \"vigente_hasta\": null, \"partida\": null, \"monto_minimo\": null, \"monto_maximo\": null}', null)" \
  "$(sistema "'$SISTEMA'" null "$(piezas "$K1")" "$SOLA")" "$(juego "'$JUEGO'" X "$K1" Y "$K2")" "$(quitar_grupo "")" "$(quitar_clave)" \
  "app.fn_reponer_clave_contrato('$FILA6', 1)" "$(agregar "\"$K6\"")" "app.fn_anular_extension_contrato('$EXT', 1)" \
  "app.fn_activar_sistema_material('$SISTEMA', true, 1)" "app.fn_activar_juego_material('$JUEGO', true, 1)" \
  "app.fn_activar_contrato_material('$TERCERA', true, 1)" "app.fn_activar_empresa_proveedora('$EMPRESA', false, 1)"; do
  R="$(rechazo "$VECINA" "$guardado")"
  [[ "$R" == *"ERROR:  42501"* && "$R" != *Fictici[oa]* && "$R" != *Primera* && "$R" != *DETAIL* ]] || AJENO="$R"
done
caso vecino "La jefa de otro hospital guarda con los ids de este: cambia algo o se entera de quién" \
  "$([[ "$AJENO" == t && "$(foto)" == "$ANTES" ]] && echo t)"

echo "Con el interruptor apagado, como antes"
q -c "select app.proteger_guardados('$SERVICIO', 'material', false)" >/dev/null
RENGLON="$(renglon "$K3")"
R="$(rechazo "$JEFA" "$(precio 5 270 null 1)")"
caso apagado-version "Con la versión de antes se rechaza, sin decir quién" \
  "$([[ "$R" == *"HINT:  conflicto_version"* && "$R" != *DETAIL* && "$(precio_de)" == 270.00 ]] && echo t)"
guarda "$JEFA" "$(precio 100 100)" >/dev/null
guarda "$JEFE" "$(empresa null "'1'" "$(vistos_empresa null "'1'")")" >/dev/null
guarda "$JEFE" "$(ligar "$TERCERA" "$PRIMERA")" >/dev/null
R="$(rechazo "$JEFA" "$(datos_contrato "'Partida 5'" null null)")$(rechazo "$JEFA" "$(mover "$ORIGEN" "$GRUPO")")"
RENGLON_4="$(renglon "$K4")"
caso apagado-gana-el-ultimo "Con la versión recién leída gana el último, y la fila entera choca" \
  "$([[ "$(precio_de)" == 100.00 && "$(contacto_y_telefono)" == "-|1" && "$(ligada)" == "$(empresa_de "$TERCERA")" \
     && "$(contrato_dice)" == "Partida 3|900000.00" && "$(grep -c 'HINT:  conflicto_version' <<<"$R")" -ge 1 \
     && "$(uno "grupo_id from public.contrato_claves where id = '$RENGLON_4'")" == "$GRUPO" ]] && echo t)"
guarda "$JEFA" "$(datos_contrato null null null "$(version_de contratos_material "$SEGUNDA")")" >/dev/null
caso apagado-contrato "Con la versión recién leída, los datos del contrato se reemplazan todos" \
  "$([[ "$(contrato_dice)" == "-|-" ]] && echo t)"
guarda "$JEFA" "$(sistema "'$SISTEMA'" null "$(piezas "$K1")" "$SOLA")" >/dev/null
guarda "$JEFA" "$(juego "'$JUEGO'" 'Juego de prueba' "$K1" 'Juego de prueba' "$K1")" >/dev/null
guarda "$JEFA" "$(igual_a distinta null)" >/dev/null
caso apagado-catalogo "El sistema y el juego se reemplazan, y la equivalencia es la última" \
  "$([[ "$(lleva)" == "$K1" && "$(incluye)" == "$K1" && "$(veredicto)" == distinta ]] && echo t)"
R=""
for guardado in "$(sistema "'$SISTEMA'" null "$(piezas "$K1")" "$SOLA" null "" 1)" "$(nombrar "'X nombre'" null null null 1)" \
  "app.fn_activar_sistema_material('$SISTEMA', true, 1)" "app.fn_activar_juego_material('$JUEGO', true, 1)" \
  "app.fn_activar_contrato_material('$TERCERA', true, 1)" "$(agregar "\"$K6\"")"; do
  R+="$(rechazo "$JEFA" "$guardado" | grep -cE 'HINT:  conflicto_version')"
done
caso apagado-version-catalogo "Con la versión de antes se rechazan" "$([[ "$R" == 111111 ]] && echo t)"
R=""
for i in 1 2 3; do
  case $i in
    1) REPETIDO="$(sistema "'$SISTEMA'" "'De la jefa'" "$(piezas "$K1")" "$SOLA" "'$(nueva)'")"
       OTRO="$(sistema "'$SISTEMA'" "'Del jefe'" "$(piezas "$K1")" "$SOLA" null "" "$(version_de sistemas_material "$SISTEMA") + 1")" ;;
    2) REPETIDO="$(igual_a misma null)"
       OTRO="$(igual_a distinta null)" ;;
    3) REPETIDO="$(nombrar "'De la jefa'" null null null "$(uno "version from public.claves_material where servicio_id = '$SERVICIO' and clave = '$K3'")")"
       OTRO="$(nombrar "'Del jefe'" null null null "$(uno "version + 1 from public.claves_material where servicio_id = '$SERVICIO' and clave = '$K3'")")" ;;
  esac
  UNO="$(guarda "$JEFA" "$REPETIDO")"
  [[ "$(guarda "$JEFA" "$REPETIDO")" == "$UNO" ]] && R+=igual
  guarda "$JEFE" "$OTRO" >/dev/null
  R+="$(rechazo "$JEFA" "$REPETIDO" | grep -cE 'HINT:  conflicto_version')"
done
caso apagado-reintento-ajeno "Aun apagado, la jefa repite por mala señal después del jefe: se le dice que se guardó" \
  "$([[ "$R" == igual1igual1igual1 && "$(uno "para from public.sistemas_material where id = '$SISTEMA'")" == "Del jefe" \
     && "$(veredicto)" == distinta && "$(corto)" == "Del jefe" ]] && echo t)"
CLAVE="$(nueva)"
for _ in 1 2; do intenta "$JEFA" "$(extension "$CLAVE")"; done
caso apagado-reintento "Aun apagado, repetir con la misma clave suma dos veces" "$([[ "$(suma)" == 800000 ]] && echo t)"
QUITA="$(uno "format('app.fn_anular_extension_contrato(%L, %s)', x.id, x.version) from public.contrato_extensiones x
  join privado.guardados_recibidos g on (g.resultado ->> 'id')::uuid = x.id where g.servicio_id = '$SERVICIO' and g.clave = '$CLAVE'")"
guarda "$JEFE" "$QUITA" >/dev/null
caso apagado-extension-quitada "Apagado, el jefe quita la extensión y la jefa la repite: se suma otra vez, o se le dice que se guardó" \
  "$(viejo "$JEFA" "$(extension "$CLAVE")" && [[ "$(suma)" == 400000 ]] && echo t)"
CLAVE="$(nueva)"
RENGLON="$(renglon "$K3")"
REPETIDO="$(precio 110 100 "'$CLAVE'")"
PRIMERA_VEZ="$(guarda "$JEFA" "$REPETIDO")"
OTRA_VEZ="$(guarda "$JEFA" "$REPETIDO")"
caso apagado-precio-repetido "Apagado, repetir el precio sin cambios de nadie no contesta lo mismo, o se escribe otra vez" \
  "$([[ -n "$PRIMERA_VEZ" && "$PRIMERA_VEZ" == "$OTRA_VEZ" && "$(version_de contrato_claves "$RENGLON")" == "$PRIMERA_VEZ" ]] && echo t)"
guarda "$JEFE" "$(precio 250 110)" >/dev/null
caso apagado-precio-reintento "Apagado, la jefa repite su 110 cuando el jefe ya puso 250: vuelve a 110, o se le dice que se guardó" \
  "$(viejo "$JEFA" "$REPETIDO" && [[ "$(precio_de)" == 250.00 ]] && echo t)"


# Una llamada mal escrita no es un rechazo: el caso no estaría probando nada.
if grep -E 'ERROR:  42[0-9A-Z]{3}' "$TMP/intentos" | grep -v 'ERROR:  42501'; then exit 1; fi
cierre_de_casos
