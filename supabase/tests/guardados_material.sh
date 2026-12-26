#!/usr/bin/env bash
# Guardados de Material cuando dos personas cambian lo mismo: respuesta sí o no, pedido, respuesta del proveedor, material
# usado, claves, empresas, sistemas, juegos, precios y contratos. Incluye reintentos y rechazos de más.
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
  UNIDAD_V SERVICIO_V VECINO PROV_V P_VECINO P_PROV_V EMPRESA_V <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 21)")"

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
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$JEFA', '$JEFE', '$PROV_1', '$PROV_2', '$VECINO', '$PROV_V')" >/dev/null || salida=1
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
insert into auth.users (id, is_anonymous) values ('$VECINO', true), ('$PROV_V', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_VECINO', '$UNIDAD_V', '$SERVICIO_V', 'residente', 'Vecino Ficticio'),
  ('$P_PROV_V', '$UNIDAD_V', '$SERVICIO_V', 'proveedor', 'Proveedora Vecina');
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
  guarda "$JEFA" "app.fn_programar(null, '$E', '$SALA', (($HOY + 3)::timestamp + make_interval(mins => $2)) at time zone 'America/Mexico_City',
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
  uno "string_agg(r.clave, ',') from public.solicitudes_material m
    join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
    join public.solicitud_material_renglones r on r.opcion_id = o.id where m.estancia_id = '$E' and m.anulada_en is null"
}
contrato() { # empresa claves → su id
  guarda "$JEFA" "contrato_id from app.fn_agregar_contrato_material(null, '{\"nombre\": \"$1\"}', jsonb_build_object('numero', 'LP-$1',
    'anio', extract(year from $HOY)::int, 'vigente_desde', $HOY - 100, 'vigente_hasta', $HOY + 100), '$2')"
}
empresa_de() { uno "empresa_id from public.contratos_material where id = '$1'"; }
version_de() { uno "version from public.$1 where id = '$2'"; }

llave() { uno "gen_random_uuid()"; }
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
CLAVE="$(llave)"
guarda "$ANA" "$(contesta true null "'$CLAVE'")" >/dev/null
guarda "$BETO" "$(contesta false true)" >/dev/null
guarda "$ANA" "$(contesta true null "'$CLAVE'")" >/dev/null
caso respuesta-reintento "Ana repite su sí por mala señal, después del no de Beto: vuelve a sí" \
  "$([[ "$(abiertos)" == 0 ]] && queda "not requiere_material")"
CLAVE="$(llave)"
nuevo
guarda "$ANA" "$(no_requiere null "'$CLAVE'")" >/dev/null
guarda "$BETO" "$(contesta true false)" >/dev/null
guarda "$ANA" "$(no_requiere null "'$CLAVE'")" >/dev/null
caso no-requiere-reintento "Ana repite «No requiere» por mala señal, después del sí de Beto: vuelve a no" "$(queda "requiere_material")"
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
interruptor true

echo "Pedido y proveedor"
nuevo
CLAVE="$(llave)"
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
CLAVE="$(llave)"
guarda "$PROV_1" "$(responder "$P1,$P2" "" "'Llega el lunes'" "$VE" "'$CLAVE'")" >/dev/null
guarda "$PROV_2" "$(responder "$P1" "$P2" "'Llega el lunes'" "$(lo_que_ve)")" >/dev/null
guarda "$PROV_1" "$(responder "$P1,$P2" "" "'Llega el lunes'" "$VE" "'$CLAVE'")" >/dev/null
caso proveedor-reintento "Una repite su respuesta por mala señal, después de su compañero: la pisa" \
  "$([[ "$(respuestas)" == "$K1:confirmada:Llega el lunes $K2:sin_existencia:Llega el lunes" ]] && echo t)"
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
q -c "select app.material_reconfirmar('$SOLICITUD', '$SERVICIO')" >/dev/null
VE_ANTES="'{\"$PIEZA\": \"confirmada\", \"nota\": null}'"
intenta "$PROV_2" "$(responder "$PIEZA" "" null "$VE_ANTES")"
caso confirmar-otra-vez "Se volvió a pedir la confirmación; con la pantalla de antes se da por confirmado" \
  "$([[ "$(ultimo)" == *conflicto_version* && "$(respuestas)" == "$K1:pendiente:" ]] && echo t)"
interruptor false
guarda "$PROV_1" "$(responder "" "$PIEZA" "'No llega a tiempo'" "$VE")" >/dev/null
guarda "$PROV_2" "$(responder "$PIEZA" "" null "$VE")" >/dev/null
caso apagado-respuesta "Apagado, el último gana, como antes de la fase 1" "$([[ "$(respuestas)" == "$K1:confirmada:" ]] && echo t)"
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
CLAVE="$(llave)"
a_la_vez "$JEFA" "$(marcar sin_existencia null "'$CLAVE'")" "$JEFE" "$(marcar confirmada)"
caso marca-a-mano "La jefa marca «sin existencia» y el jefe «confirmada»: se borra lo de la jefa" \
  "$([[ "$(ultimo)" == *PT409*'Jefa Ficticia'* && "$(mano)" == sin_existencia ]] && echo t)"
guarda "$JEFE" "$(marcar confirmada '"sin_existencia"')" >/dev/null
guarda "$JEFA" "$(marcar sin_existencia null "'$CLAVE'")" >/dev/null
caso marca-reintento "La jefa repite su marca por mala señal, después de la del jefe: la pisa" "$([[ "$(mano)" == confirmada ]] && echo t)"
intenta "$VECINO" "$(marcar pendiente)"
caso marca-vecina "La unidad vecina marca una opción ajena" "$([[ "$(ultimo)" == *42501* && "$(mano)" == confirmada ]] && echo t)"
interruptor false
intenta "$JEFA" "$(marcar pendiente)"
caso apagado-marca "Apagado, manda la versión, como antes de la fase 1" "$([[ "$(ultimo)" == *conflicto_version* && "$(mano)" == confirmada ]] && echo t)"
interruptor true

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
CLAVE="$(llave)"
guarda "$ANA" "$(usar "$K1" "$CLAVE")" >/dev/null
intenta "$ANA" "$(usar "$K1" "$CLAVE")"
caso usado-reintento "Ana repite el material usado por mala señal: queda dos veces" "$([[ "$(usadas)" == "$K1" ]] && echo t)"
a_la_vez "$BETO" "$(usar "$K2" "$(llave)" 36)" "$JEFA" "$(usar_datos "{\"renglones\": [{\"clave\": \"$K5\", \"cantidad\": 2}]}" "$NADA")"
caso usado "Ana anota la placa, Beto los tornillos y la jefa, a la vez, un alambre: se rechaza o se pierde algo" \
  "$([[ "$(usado)" == "$K5:×2 $K1:8×1 $K2:36×1" ]] && echo t)"
intenta "$BETO" "$(usar "$K1" "$(llave)" 6)"
caso usado-misma-pieza "Beto anota otra medida de la placa que Ana ya anotó: se borra la de Ana" \
  "$([[ "$(ultimo)" == *PT409*'Ana Ficticia'*"$K1|"* && "$(usado)" == *"$K1:8×1"* ]] && echo t)"
guarda "$BETO" "$(usar "$K1" "$(llave)" 6 "$ANOTADO, \"$K1|\": {\"medidas\": [{\"valor\": 8.0, \"cantidad\": 1}]}")" >/dev/null
caso usado-a-sabiendas "Beto ya vio la medida de Ana y pone la suya: no se guarda, o toca lo demás" "$([[ "$(usado)" == "$K5:×2 $K1:6×1 $K2:36×1" ]] && echo t)"
intenta "$ANA" "$(usar_datos '{"no_se_uso": true}' "$NADA")"
caso no-se-uso-pisa "Ana, con la hoja de antes, dice «No se usó»: se borra lo de los demás" \
  "$([[ "$(ultimo)" == *PT409* && "$(usado)" == "$K5:×2 $K1:6×1 $K2:36×1" ]] && echo t)"
guarda "$BETO" "$(usar_datos "{\"renglones\": [{\"clave\": \"$K5\", \"cantidad\": 2}]}" \
  "$ANOTADO, \"$K1|\": {\"medidas\": [{\"valor\": 6, \"cantidad\": 1}]}, \"$K5|\": {\"cantidad\": 2}")" >/dev/null
caso usado-quitar "Beto quita la placa: se van también los tornillos, que no vio" "$([[ "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
intenta "$VECINO" "$(usar "$K3" "$(llave)")"
caso usado-vecino "La unidad vecina anota en una cirugía ajena, o ve quién anotó" \
  "$([[ "$(ultimo)" == *P0002* && "$(ultimo)" != *Fictici* && "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
interruptor false
intenta "$ANA" "$(usar "$K1" "$(llave)")"
caso apagado-usado "Apagado, manda la versión, como antes de la fase 1" "$([[ "$(ultimo)" == *conflicto_version* && "$(usado)" == "$K5:×2 $K2:36×1" ]] && echo t)"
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

echo "Claves, sistemas y juegos"
guarda "$JEFA" "app.fn_marcar_equivalencia('$K1', '$K2', 'distinta')" >/dev/null
intenta "$JEFE" "app.fn_marcar_equivalencia('$K1', '$K2', 'misma')"
caso equivalencia "La jefa dice que son piezas distintas; el jefe, sin verlo, que son la misma" \
  "$(si "select veredicto = 'distinta' from public.claves_equivalentes where servicio_id = '$SERVICIO'")"
guarda "$JEFE" "app.fn_editar_clave_material('$K3', null, array['Apodo del jefe'], false, 0)" >/dev/null
intenta "$JEFA" "app.fn_editar_clave_material('$K3', 'Nombre de la jefa', null, false, 0)"
caso nombre-de-clave "El jefe agrega otro nombre; a la jefa se le rechaza cambiar el nombre corto" \
  "$(si "select nombre_corto = 'Nombre de la jefa' and 'Apodo del jefe' = any (otros_nombres)
           from public.claves_material where servicio_id = '$SERVICIO' and clave = '$K3'")"
# Sistemas, juegos, empresa y precio: la pantalla manda lo que tenía escrito con la versión recién leída.
piezas() { printf '{"tipo": "pieza", "clave": "%s"},' "$@" | sed 's/,$//'; }
sistema() { # id uso claves versión
  echo "app.fn_guardar_sistema_material($1, 'Sistema de prueba', 'cadera', $2, '[$3]', '{}', $4)"
}
SISTEMA="$(guarda "$JEFA" "$(sistema null null "$(piezas "$K1")" null)")"
guarda "$JEFE" "$(sistema "'$SISTEMA'" null "$(piezas "$K1" "$K3")" "$(version_de sistemas_material "$SISTEMA")")" >/dev/null
intenta "$JEFA" "$(sistema "'$SISTEMA'" "'Cadera'" "$(piezas "$K1")" "$(version_de sistemas_material "$SISTEMA")")"
caso sistema "El jefe agrega una pieza al sistema; la jefa guarda lo suyo: se quita la pieza" \
  "$(si "select count(*) = 1 from public.sistema_renglones where sistema_id = '$SISTEMA' and clave = '$K3' and activo")"
juego() { echo "app.fn_guardar_juego_material($1, '$2', '{$3}', $4)"; }
JUEGO="$(guarda "$JEFA" "$(juego null 'Juego de prueba' "$K1" null)")"
guarda "$JEFE" "$(juego "'$JUEGO'" 'Juego de prueba' "$K1,$K2" "$(version_de juegos_material "$JUEGO")")" >/dev/null
intenta "$JEFA" "$(juego "'$JUEGO'" 'Juego de la jefa' "$K1" "$(version_de juegos_material "$JUEGO")")"
caso juego "El jefe agrega una pieza al juego; la jefa le cambia el nombre: se quita la pieza" \
  "$(si "select count(*) = 1 from public.juego_claves where juego_id = '$JUEGO' and clave = '$K2' and activo")"

echo "Empresas y contratos"
empresa() { echo "app.fn_guardar_empresa_proveedora('$EMPRESA', 'Primera', $1, $2, null, $(version_de empresas_proveedoras "$EMPRESA"))"; }
guarda "$JEFE" "$(empresa null "'999 111 2222'")" >/dev/null
intenta "$JEFA" "$(empresa "'Contacto de la jefa'" null)"
caso empresa "El jefe pone el teléfono y la jefa el contacto: se borra el teléfono" \
  "$(si "select telefono is not null and contacto = 'Contacto de la jefa' from public.empresas_proveedoras where id = '$EMPRESA'")"
SEGUNDA="$(contrato Segunda "[{\"nombre\": \"Grupo tres\", \"claves\": [\"$K3\", \"$K4\"]}, {\"nombre\": \"Grupo dos\", \"claves\": []}]")"
TERCERA="$(contrato Tercera '[]')"
intenta "$JEFA" "app.fn_agregar_contrato_material(null, '{\"nombre\": \"Tercera\"}', jsonb_build_object('numero', 'LP-Tercera',
  'anio', extract(year from $HOY)::int, 'vigente_desde', $HOY - 100, 'vigente_hasta', $HOY + 100), '[]')"
caso contrato-reintento "La jefa repite el contrato por mala señal: queda dos veces" \
  "$(si "select count(*) = 1 from public.contratos_material where servicio_id = '$SERVICIO' and numero = 'LP-Tercera'")"
ligar() { echo "app.fn_cambiar_datos_proveedor('$P_PROV_2', null, null, '$(empresa_de "$1")')"; }
guarda "$JEFA" "$(ligar "$SEGUNDA")" >/dev/null
intenta "$JEFE" "$(ligar "$TERCERA")"
caso ligar-persona "Los dos ven Primera; la jefa la liga a Segunda y el jefe a Tercera: queda Tercera" \
  "$(si "select referencia_externa = '$(empresa_de "$SEGUNDA")' from public.proveedores_miembros where personal_id = '$P_PROV_2'")"
renglon() { uno "id from public.contrato_claves where contrato_id = '$SEGUNDA' and clave = '$1'"; }
precio() { echo "app.fn_poner_precio_contrato('$RENGLON', $1, ${2:-$(version_de contrato_claves "$RENGLON")})"; }
RENGLON="$(renglon "$K3")"
guarda "$JEFA" "$(precio 100)" >/dev/null
guarda "$JEFE" "$(precio 250)" >/dev/null
intenta "$JEFA" "$(precio 100)"
caso precio "El jefe pone 250; la jefa solo pasa por el campo, que aún dice 100: vuelve a 100" \
  "$(si "select precio_unitario = 250 from public.contrato_claves where id = '$RENGLON'")"
RENGLON="$(renglon "$K4")"
GRUPO="$(uno "id from public.contrato_grupos where contrato_id = '$SEGUNDA' and nombre = 'Grupo dos'")"
V="$(version_de contrato_claves "$RENGLON")"
V_CONTRATO="$(version_de contratos_material "$SEGUNDA")"
guarda "$JEFE" "app.fn_mover_clave_contrato('$RENGLON', '$GRUPO', $V_CONTRATO)" >/dev/null
intenta "$JEFA" "$(precio 300 "$V")"
caso precio-tras-mover "El jefe mueve la pieza de grupo; a la jefa se le rechaza el precio" \
  "$(si "select grupo_id = '$GRUPO' and precio_unitario = 300 from public.contrato_claves where id = '$RENGLON'")"
intenta "$JEFA" "app.fn_guardar_contrato_material(id, numero, anio, vigente_desde, vigente_hasta, 'Partida 3', null, null, $V_CONTRATO)
  from public.contratos_material where id = '$SEGUNDA'"
caso contrato-tras-mover "El jefe mueve una pieza; a la jefa se le rechaza cambiar la partida" \
  "$(si "select c.partida = 'Partida 3' and k.grupo_id = '$GRUPO' from public.contratos_material c
           join public.contrato_claves k on k.id = '$RENGLON' where c.id = '$SEGUNDA'")"
for _ in 1 2; do intenta "$JEFA" "app.fn_anotar_extension_contrato('$PRIMERA', $HOY, 400000, 'Oficio 1')"; done
caso extension-reintento "La jefa repite la extensión por mala señal: suma el dinero dos veces" \
  "$(si "select sum(monto) = 400000 from public.contrato_extensiones where contrato_id = '$PRIMERA' and activo")"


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
a_la_vez "$JEFE" "$(poner 300)" "$JEFA" "app.fn_deshacer_excel_material('$CARGA', $(version_de importaciones_contrato "$CARGA"))"
caso excel-deshacer "El jefe pone 300 mientras la jefa deshace el Excel: vuelve a 100" \
  "$([[ "$(ultimo)" == *PT409* && "$(valor)" == 300 ]] && echo t)"
caso excel-vecino "La unidad vecina ve los precios de otra" \
  "$(intenta "$VECINO" "app.precios_contrato_material('$CONTRATO')"; [[ "$(ultimo)" == *42501* ]] && echo t)"
interruptor false
guarda "$JEFA" "$(excel "$K5" 180 "$VE")" >/dev/null
caso apagado-excel "Apagado, el Excel pone su precio, como antes de la fase 1" "$([[ "$(valor)" == 180 ]] && echo t)"
interruptor true
CLAVE="$(llave)"
alta() { echo "contrato_id from app.fn_agregar_contrato_material(null, '{\"nombre\": \"Quinta\"}', jsonb_build_object('numero', 'LP-Quinta',
  'anio', extract(year from $HOY)::int, 'vigente_desde', $HOY - 100, 'vigente_hasta', $HOY + 100), '[]', '$CLAVE')"; }
CONTRATO="$(guarda "$JEFA" "$(alta)")"
caso contrato-clave "La jefa repite el alta por mala señal: se le dice que ese número ya existe" \
  "$([[ "$(guarda "$JEFA" "$(alta)")" == "$CONTRATO" ]] && echo t)"
CLAVE="$(llave)"
V="$(version_de contratos_material "$CONTRATO")"
grupos() { echo "app.fn_agregar_grupos_contrato('$CONTRATO', '[{\"nombre\": \"Grupo de la quinta\", \"claves\": []}]', $V, '$CLAVE')"; }
RASTRO="$(guarda "$JEFA" "$(grupos)")"
caso grupos-clave "La jefa repite sus grupos por mala señal: se le dice que otra persona cambió el contrato" \
  "$([[ "$(guarda "$JEFA" "$(grupos)")" == "$RASTRO" ]] && echo t)"

# Una llamada mal escrita no es un rechazo: el caso no estaría probando nada.
if grep -E 'ERROR:  42[0-9A-Z]{3}' "$TMP/intentos" | grep -v 'ERROR:  42501'; then exit 1; fi
cierre_de_casos
