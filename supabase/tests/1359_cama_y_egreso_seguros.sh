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

completa() { # la foto entera del paciente, un renglón por dato: sin identificadores ni contadores de cambios
  q <<SQL
with p as (select x.* from public.pendientes x where x.estancia_id = '$E' and x.estado = 'abierto'),
f (que) as (
  select 'estancia ' || (to_jsonb(e) - '{version,actualizado_en,egreso_clave}'::text[])::text from public.estancias e where e.id = '$E'
  union all select 'estado ' || (to_jsonb(x) - '{id,secuencia}'::text[])::text from public.estancia_estados x where x.estancia_id = '$E'
  union all select 'pendiente ' || (jsonb_build_object('tipo', p.tipo, 'texto', p.descripcion, 'del_jefe', p.del_jefe, 'quien', p.creado_por,
      'nacio', p.nacio_en, 'proceso', p.proceso_desde, 'visto', p.visto_en, 'visto_por', p.visto_por, 'datos', p.datos - '{reabre,detencion_id}'::text[],
      'asignado', (select jsonb_agg(jsonb_build_array(a.asignada_a, a.asignada_por, a.origen, a.asignada_en, a.vista_en))
                     from public.pendiente_asignaciones a where a.pendiente_id = p.id and a.retirada_en is null),
      'prioritario', (select jsonb_agg(jsonb_build_array(r.marcada_por, r.marcada_en, r.nota))
                        from public.pendiente_prioridades r where r.pendiente_id = p.id and r.retirada_en is null),
      'no_se_pudo', (select jsonb_agg(to_jsonb(n) - '{id,pendiente_id,prioridad_id,version,actualizado_en,creado_en}'::text[])
                       from public.pendiente_prioridades r join public.prioridad_no_se_pudo n on n.prioridad_id = r.id
                      where r.pendiente_id = p.id and r.retirada_en is null and n.atendido_en is null),
      'lo_tiene', (select jsonb_agg(jsonb_build_array(t.persona_id, t.origen, t.tomada_en, t.tanda_clave))
                     from public.pendiente_tomas t where t.pendiente_id = p.id and t.soltada_en is null),
      'pedido', (select jsonb_agg(jsonb_build_array(s.modo, s.folio, s.desde, s.registrada_por))
                   from public.pendiente_solicitudes s where s.pendiente_id = p.id and s.deshecha_en is null and s.contestada_en is null),
      'detiene', (select jsonb_agg(jsonb_build_array(d.motivo, d.texto, d.creado_en, d.creado_por, d.programar_id, p.datos ->> 'detencion_id' = d.id::text))
                    from public.programar_detenciones d where d.pendiente_id = p.id and d.terminada_en is null),
      'pidio', (select jsonb_agg(jsonb_build_array(h.tipo, h.descripcion, h.estado, v.pedido_por, v.creado_por) order by h.nacio_en, h.tipo)
                  from public.valoracion_pedidos v join public.pendientes h on h.id = v.hijo_id where v.padre_id = p.id and v.retirado_en is null),
      'pelota', (select jsonb_agg(jsonb_build_array(o.pelota, o.quien, o.desde)) from public.valoracion_pelotas o where o.madre_id = p.id and o.hasta is null))
    )::text from p
  union all select 'serie ' || (to_jsonb(s) - '{version,actualizado_en,vigente_desde}'::text[])::text -- al volver corre desde ese momento, a propósito
    from public.pendiente_series s where s.estancia_id = '$E'
  union all select 'vuelta ' || jsonb_build_array(v.serie_id, v.numero, v.periodo_desde, v.periodo_hasta, v.resultado, v.motivo, (select p.tipo from p where p.id = v.pendiente_id))::text
    from public.pendiente_serie_vueltas v where v.estancia_id = '$E'
$(for t in protocolo_excepciones labs_alterados_excepciones protocolo_inicios manejos_conjuntos altas_iniciadas altas_diferidas salidas_de_unidad \
    esperas_de_cama cambios_de_servicio cola_orden entrega_vigilar cirugia_preparacion solicitudes_material pendiente_actualizaciones cirugias camas_por_aclarar; do
    echo "  union all select '$t ' || (to_jsonb(x) - '{version,actualizado_en,actualizado_por,pendiente_id}'::text[])::text from public.$t x where x.estancia_id = '$E'"; done))
select que from f order by que collate "C";
SQL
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

  # Pasado el corte: egresado hoy antes de las 07:00 (ahora es mediodía).
  nuevo "$ANA" S29
  pide "$ANA" "$(alta)" >/dev/null
  q -c "set session_replication_role = replica;
        update public.estancias set ingreso_en = now() - interval '7 hours', egreso_en = now() - interval '6 hours',
               egreso_capturado_en = now() - interval '6 hours' where id = '$E'"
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

  vuelve_igual() { # nombre, egreso [quien deshace: guion]
    local antes despues r
    antes="$(completa)"
    r="$(pide "$ANA" "$2")"
    dice "$1: egresa" "$r" '"egresado": true'
    es "y no queda nada abierto" "$(q -c "select count(*) from public.pendientes where estancia_id = '$E' and estado = 'abierto'")" 0
    if [[ "${3:-}" == otra ]]; then pide "$BETO" "$(confirma "$(egreso)")" >"$TMP/r"; else pide "$ANA" "$(deshaz "$(egreso)")" >"$TMP/r"; fi
    despues="$(completa)"
    if [[ "$antes" == "$despues" ]]; then echo "  ✓ y al deshacer${3:+ (Beto, desde «Egresos de hoy»)} queda idéntico"
    else echo "  ✗ $1: al deshacer no quedó igual"; diff <(echo "$antes") <(echo "$despues") | cut -c1-900 || true; cut -c1-300 "$TMP/r"; fallas=1; fi
  }
  sin_operarse() { echo "app.fn_egresar_censo('$E', '$1', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => '$2', p_destino => ${3:-null}, p_clave => gen_random_uuid())"; }
  # Un prioritario del jefe no deja salir de alta ni a otro servicio: en esos, sin él.
  sin_prioritario() { q -c "select id from public.pendiente_prioridades where estancia_id = '$E' and retirada_en is null" |
    while read -r r; do pide "$JEFA" "app.fn_prioridad_retirar('$r')" >/dev/null; done; }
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
