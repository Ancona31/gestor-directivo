#!/usr/bin/env bash
# «Deshacer» regresa TODO lo que ese guardado cambió, no toca lo de otra persona, y después nada dice lo que ya no es
# cierto: ni historial, ni conteos, ni avisos, ni lo que se propone. Cada guardado en su propia conexión, porque la base
# reconoce lo que un guardado cambió por su hora. Dos hospitales: el de Carla no ve ni cambia nada.
# Uso: BD_LOCAL=<base> supabase/tests/1346_deshacer_regresa_todo.sh   (la base ya con migraciones)
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

estado() { q -c "select estado from public.estancias where id = '$E'"; }
condicion() { q -c "select coalesce((select concat_ws(' ', datos ->> 'condicion', datos -> 'motivos') from public.pendientes
  where estancia_id = '$E' and tipo = 'programar_cirugia' and estado = 'abierto'), 'no está')"; }
programar() { q -c "select id from public.pendientes where estancia_id = '$E' and tipo = 'programar_cirugia' and estado = 'abierto'"; }
con_protocolo() { # E: internado con su protocolo pendiente
  PACIENTE=$((PACIENTE + 1))
  E="$(guarda "$ANA" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $PACIENTE', 'urgencias',
    p_nss => '94111000$PACIENTE', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S52.5', p_lado => 'izquierdo',
    p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id'")"
}
abierto() { q -c "select id from public.pendientes where estancia_id = '$E' and tipo = '$1' and estado = 'abierto' order by creado_en desc limit 1"; }
no_aplica() { guarda "$ANA" "app.fn_decidir_pendiente('$1', 'no_aplica', 'De prueba')" >/dev/null; }
listo() { # E: listo para programar
  con_protocolo
  guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null
  local x
  for x in $(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and tipo not in ('labs_prequirurgicos', 'programar_cirugia')"); do
    no_aplica "$x"
  done
  captura "$ANA" '{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'
}
detiene() { # motivo texto → P: el pendiente que lo detiene
  P="$(guarda "$BETO" "app.fn_detener_programar('$(programar)', '$1', '$2', gen_random_uuid()) ->> 'pendiente_id'")"
}
detenciones() { q -c "select coalesce(string_agg(d.motivo || ' ' || d.texto || ' ' || split_part(m.nombre_completo, ' ', 1), ', ' order by d.creado_en), 'nada')
  from public.programar_detenciones d join public.personal m on m.id = d.creado_por where d.estancia_id = '$E' and d.terminada_en is null"; }
# Lo que enseña cada lectura de un pendiente cerrado (p. ej. en el pase): texto con todo lo que trae.
historial() { guarda "$ANA" "coalesce((select string_agg(concat_ws(' ', x ->> 'clave', x -> 'renglon' ->> 'cierre_nota', x -> 'renglon' ->> 'resultado',
  case when x -> 'renglon' ? 'se_deshizo' then 'se deshizo: ' || (x #>> '{renglon,se_deshizo,por,nombre}') end), '; ')
  from jsonb_array_elements(app.historial_de_estancia('$E') -> 'entradas') x where x ->> 'clave' = 'p:$1'), 'no sale')"; }
novedades() { guarda "$ANA" "coalesce(app.novedades_del_pase() ->> '$E', '0')"; }
ultimos() { guarda "$ANA" "(select count(*) from jsonb_array_elements(app.pase_de_visita() -> 'ultimos') x where x ->> 'estancia_id' = '$E' and x ->> 'clase' = 'pendiente')"; }
hechos_hoy() { guarda "$ANA" "app.modo_estado() ->> 'hechos_hoy'"; }
propone() { guarda "$ANA" "(select x ->> 'estado' from jsonb_array_elements(app.fn_protocolo_propuesto('$E') -> 'renglones') x where x ->> 'tipo' = '$1')"; }

# ── 1 · Lo que detenía para programar vuelve ─────────────────────────────────────────────────────────────────────
echo "Lo que detenía para programar"
listo
es "listo para programar" "$(estado) $(condicion)" "listo_para_programar listo []"
detiene piel_infeccion 'Esperar que baje la infección'
DETENIDO="$(estado) $(condicion)"; QUE="$(detenciones)"
dice "se detiene por piel" "$DETENIDO" '^recien_ingresado le_falta .*infección'
desde() { q -c "select concat_ws(' ', x ->> 'le_falta_desde', x ->> 'listo_desde') from public.estancias e cross join lateral app.programar_json_de(e, null) x where e.id = '$E'"; }
DESDE="$(desde)"
guarda "$ANA" "$(hecho)" >/dev/null
es "Ana completa ese pendiente: listo" "$(estado) $(condicion)" "listo_para_programar listo []"
guarda "$ANA" "$(deshaz)" >/dev/null
es "lo deshace: vuelve a estar detenido" "$(estado) $(condicion)" "$DETENIDO"
es "por lo mismo y por quien lo detuvo" "$(detenciones)" "$QUE"
es "y desde cuándo, sin contar el ir y venir" "$(desde)" "$DESDE"
V="$(vigente)"
guarda "$ANA" "$(hecho "$V")" >/dev/null
es "al completarlo otra vez, listo" "$(estado) $(detenciones)" "listo_para_programar nada"
guarda "$ANA" "app.fn_deshacer_hecho('$V', '$(clave)')" >/dev/null
es "desde la lista de hechos, igual" "$(estado) $(condicion)" "$DETENIDO"
V="$(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and datos ? 'detencion_id'")"
guarda "$ANA" "app.fn_decidir_pendiente('$V', 'no_aplica', 'Ya no')" >/dev/null
guarda "$ANA" "$(deshaz "$V")" >/dev/null
es "también si se marcó «No aplica»" "$(estado) $(condicion)" "$DETENIDO"

P="$(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and datos ? 'detencion_id'")"
guarda "$ANA" "$(hecho)" >/dev/null
OTRO="$P"
detiene piel_infeccion 'Le salió una úlcera'
guarda "$ANA" "$(deshaz "$OTRO")" >/dev/null
es "si Beto puso otra después, se queda la de Beto" "$(detenciones)" "piel_infeccion Le salió una úlcera Beto"

listo
detiene otro 'Falta hablar con la familia'
D="$(q -c "select id from public.programar_detenciones where estancia_id = '$E'")"
q -c "begin; set local session_replication_role = replica; update public.programar_detenciones set pendiente_creado = false where id = '$D'; commit" >/dev/null
guarda "$BETO" "app.fn_quitar_detencion('$D')" >/dev/null
guarda "$ANA" "$(hecho)" >/dev/null
guarda "$ANA" "$(deshaz)" >/dev/null
es "si Beto la quitó a mano, no vuelve" "$(estado) $(detenciones)" "listo_para_programar nada"

listo
detiene piel_infeccion 'Escara'
DETENIDO="$(estado) $(condicion)"
foto "$ANA" "$P"
guarda "$ANA" "$(hecho)" >/dev/null
guarda "$ANA" "$(deshaz)" >/dev/null
es "hecho con foto" "$(estado) $(condicion)" "$DETENIDO"
guarda "$BETO" "app.fn_egresar_censo('$E', 'alta', 'propios_medios', p_pendientes => 'no_aplican')" >/dev/null
es "egresa: nada lo detiene" "$(detenciones)" "nada"
guarda "$BETO" "app.fn_deshacer_egreso('$E', null)" >/dev/null
es "se deshace el egreso: sigue detenido" "$(estado) $(condicion)" "$DETENIDO"

# Una captura que retira el «Corregir Hb» por el que estaba detenido.
listo
captura "$BETO" '{"hb": 6.5}'
P="$(corregir)"
TEXTO="$(q -c "select descripcion from public.pendientes where id = '$P'")"
guarda "$BETO" "app.fn_detener_programar('$(programar)', 'otro', '$TEXTO', gen_random_uuid())" >/dev/null
DETENIDO="$(estado) $(condicion)"; QUE="$(detenciones)"
captura "$ANA" '{"hb": 12}'
es "la Hb de Ana lo corrige: listo" "$(estado) $(detenciones)" "listo_para_programar nada"
guarda "$ANA" "$(sin_captura "$B")" >/dev/null
es "al deshacerla, detenido por lo mismo" "$(estado) $(condicion) $(detenciones)" "$DETENIDO $QUE"

# Al egreso se sueltan el «Voy yo» y el «No se pudo»; vuelven con él.
otro_paciente
for X in 1 2; do
  nuevo
  guarda "$JEFE" "app.fn_prioridad_marcar('$P', null, '$P_BETO', gen_random_uuid())" >/dev/null
  guarda "$BETO" "app.fn_prioridad_tomar((select id from public.pendiente_prioridades where pendiente_id = '$P'))" >/dev/null
done
guarda "$BETO" "app.fn_prioridad_no_se_pudo((select id from public.pendiente_prioridades where pendiente_id = '$P'), 'otro', 'Está en estudio')" >/dev/null
prioritarios() { guarda "$JEFE" "(select string_agg(concat_ws(' ', x #>> '{lo_tiene,nombre}', x #>> '{no_se_pudo,nota}'), ', ' order by x ->> 'marcada_en')
  from jsonb_array_elements(app.prioritarios() -> 'activos') x where x ->> 'estancia_id' = '$E')"; }
ANTES="$(prioritarios)"
es "uno lo lleva Beto y otro no se pudo" "$ANTES" "Beto Ficticio, Está en estudio"
guarda "$BETO" "app.fn_egresar_censo('$E', 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican')" >/dev/null
guarda "$BETO" "app.fn_deshacer_egreso('$E', null)" >/dev/null
es "se deshace el egreso: igual" "$(prioritarios)" "$ANTES"

# Otro igual ya abierto: ese sigue, con todo lo del que se deshizo.
listo
detiene otro 'Falta el consentimiento'
guarda "$JEFE" "app.fn_prioridad_marcar('$P', null, '$P_BETO', gen_random_uuid())" >/dev/null
guarda "$ANA" "$(hecho)" >/dev/null
IGUAL="$(guarda "$BETO" "(app.fn_crear_pendiente('$E', 'otro', 'Falta el consentimiento')).id")"
guarda "$ANA" "$(deshaz)" >/dev/null
es "con otro igual abierto, ese lo detiene" "$(detenciones) $(q -c "select pendiente_id = '$IGUAL' from public.programar_detenciones where estancia_id = '$E' and terminada_en is null")" "otro Falta el consentimiento Beto t"
es "y es el prioritario" "$(q -c "select string_agg((pendiente_id = '$IGUAL')::text, ',') from public.pendiente_prioridades where estancia_id = '$E' and retirada_en is null")" "true"
es "el que se deshizo ya no sale hecho" "$(guarda "$ANA" "(select count(*) from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') x where x ->> 'id' = '$P')") $(guarda "$ANA" "(select count(*) from jsonb_array_elements(app.historial_pendientes('$E') -> 'otros') x where x ->> 'id' = '$P')")" "0 0"
guarda "$BETO" "$(hecho "$IGUAL")" >/dev/null
dice "y si Beto ya lo hizo, un segundo «Deshacer» no lo reabre" "$(pide "$ANA" "$(deshaz)")" 'Ya lo cerró R3 Beto Ficticio'

# El permiso de programar sin protocolo completo termina solo cuando ya no falta nada.
con_protocolo
guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null
for X in $(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and tipo not in ('ecg', 'labs_prequirurgicos', 'programar_cirugia')"); do no_aplica "$X"; done
captura "$ANA" '{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'
P="$(abierto ecg)"
[[ -n "$P" ]] || P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'ecg')).id")"
guarda "$JEFE" "app.fn_programar_sin_protocolo('$E', 'urgencia', p_clave_idempotencia => gen_random_uuid())" >/dev/null
permiso() { q -c "select coalesce(string_agg(motivo || ' ' || split_part(m.nombre_completo, ' ', 1), ','), 'sin permiso') from public.protocolo_excepciones x
  join public.personal m on m.id = x.puesta_por where x.estancia_id = '$E' and x.terminada_en is null and x.deshecha_en is null"; }
es "Julia lo deja programar sin su electro" "$(permiso)" "urgencia Julia"
no_aplica "$P"
es "ya no falta nada: el permiso termina" "$(permiso)" "sin permiso"
guarda "$ANA" "$(deshaz)" >/dev/null
es "se deshace: vuelve el permiso de Julia" "$(permiso)" "urgencia Julia"

# ── 2 · El historial y los conteos ───────────────────────────────────────────────────────────────────────────────
echo "Historial y conteos"
otro_paciente
labs '["hb"]'
ANTES="$(hechos_hoy) $(novedades) $(ultimos)"
captura "$ANA" '{"hb": 6.5}' "$P"
dice "capturado: el historial dice su número" "$(historial "$P")" 'Hb 6.5'
guarda "$ANA" "app.fn_deshacer_hecho('$P', '$(clave)')" >/dev/null
es "deshecho: dice que se deshizo, sin el número" "$(historial "$P")" "p:$P se deshizo: Ana Ficticia"
es "y ya no cuenta en hechos de hoy, novedades ni últimos" "$(hechos_hoy) $(novedades) $(ultimos)" "$ANTES"
# La entrega de guardia en pantalla y lo que se imprime leen esto (un grave sale siempre en la entrega).
entrega() { guarda "$ANA" "(select string_agg(p::text, '') from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p where p ->> 'estancia_id' = '$E')"; }
impreso() { guarda "$ANA" "(select f.fila::text from app.censo_filas(array['$E'::uuid]) f) || (select jsonb_agg(x)::text from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') x where x ->> 'estancia_id' = '$E' and x ->> 'decision' is distinct from 'anulado')"; }
q -c "begin; set local session_replication_role = replica; update public.estancias set grave = true, grave_desde = now(), grave_motivo = 'De prueba' where id = '$E'; commit" >/dev/null
labs '["hb"]'
captura "$ANA" '{"hb": 6.7}' "$P"
dice "la entrega y el impreso dicen la Hb" "$(entrega | grep -o '6\.7' | head -1) $(impreso | grep -o '6\.7' | head -1)" '^6.7 6.7$'
guarda "$ANA" "$(sin_captura "$B")" >/dev/null
es "deshecha, ya no" "$(entrega | grep -c '6\.7' || true) $(impreso | grep -c '6\.7' || true)" "0 0"
nuevo
ANTES="$(hechos_hoy) $(novedades) $(ultimos)"
guarda "$ANA" "app.fn_resolver_pendiente('$P', 'Llegó la hija')" >/dev/null
dice "completado con nota" "$(historial "$P")" 'Llegó la hija'
guarda "$ANA" "$(deshaz)" >/dev/null
es "deshecho" "$(historial "$P") / $(hechos_hoy) $(novedades) $(ultimos)" "p:$P se deshizo: Ana Ficticia / $ANTES"
V="$(vigente)"
guarda "$BETO" "app.fn_resolver_pendiente('$V', 'Vino el hijo')" >/dev/null
dice "lo de Beto después, sí" "$(historial "$V")" "^p:$V Vino el hijo .*[^ ]$"
nuevo "$ANA" vpo
guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
VAL="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto_con_recomendaciones', p_nota => 'Vigilar presión', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id")"
dice "valoración capturada" "$(historial "$P")" 'apto con recomendaciones'
guarda "$ANA" "app.fn_deshacer_valoracion('$VAL')" >/dev/null
es "deshecha: nada de su resultado" "$(historial "$P")" "p:$P se deshizo: Ana Ficticia"

# Un estado que fue y vino.
listo
detiene piel_infeccion 'Escara'
q -c "begin; set local session_replication_role = replica; update public.estancias set ingreso_en = ingreso_en - interval '2 hours' where id = '$E'; commit" >/dev/null
ANTES="$(novedades)"
guarda "$ANA" "$(hecho)" >/dev/null
guarda "$ANA" "$(deshaz)" >/dev/null
es "pasar a listo y regresar no son novedades" "$(novedades)" "$ANTES"
otro_paciente

# La foto de antes de deshacer es del mismo pendiente.
P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'otro', 'Cambiar férula', '{\"escrito\": true, \"exige_foto\": true}')).id")"
foto "$ANA" "$P"
guarda "$ANA" "$(hecho)" >/dev/null
guarda "$ANA" "$(deshaz)" >/dev/null
V="$(vigente)"
guarda "$ANA" "$(hecho "$V")" >/dev/null
es "hecho otra vez, su historial tiene la foto" "$(guarda "$ANA" "(select jsonb_array_length(x -> 'fotos') || ' ' || (x #>> '{resultado,fotos}') from jsonb_array_elements(app.historial_pendientes('$E') -> 'otros') x where x ->> 'id' = '$V')")" "1 1"

# ── 3 · «Corregir Hb»: nació de un número que ya no vale ─────────────────────────────────────────────────────────
echo "«Corregir Hb»"
otro_paciente
captura "$ANA" '{"hb": 6.5}'
P="$(corregir)"
avisos() { q -c "select count(*) from public.notificaciones where recurso_id = '$E' and resuelta_en is null and leida_en is null"; }
dice "hay avisos al jefe" "$(avisos)" '^[1-9]'
guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null
guarda "$JEFE" "app.fn_prioridad_marcar('$P', 'Ya', '$P_BETO', gen_random_uuid())" >/dev/null
guarda "$BETO" "app.fn_prioridad_tomar((select id from public.pendiente_prioridades where pendiente_id = '$P'))" >/dev/null
guarda "$ANA" "$(sin_captura "$B")" >/dev/null
es "asignado, prioritario y con «Voy yo»: se cierra" "$(corregir) $(q -c "select estado || ' ' || cierre_decision || ': ' || cierre_nota from public.pendientes where id = '$P'")" " cancelado anulado: Se deshizo la captura: ese número ya no vale"
es "Beto lo ve en su lista con su explicación" "$(guarda "$BETO" "(select concat_ws(' ', x #>> '{asignado_a,nombre}', x ->> 'nota') from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') x where x ->> 'id' = '$P')")" "Beto Ficticio Se deshizo la captura: ese número ya no vale"
es "sin avisos de esa Hb" "$(avisos)" 0
es "ni en lo último del pase" "$(ultimos)" 0
captura "$ANA" '{"hb": 6.4}'
dice "la Hb correcta, si es baja, sí avisa" "$(avisos) $(corregir)" '^[1-9][0-9]* .+'
P="$(corregir)"
foto "$BETO" "$P"
dice "con la foto de Beto, no se deshace y dice por qué" "$(pide "$ANA" "$(sin_captura "$B")")" 'Beto Ficticio.* ya le puso algo a «Corregir Hb.*Corrígelos en Laboratorios'
es "y todo sigue" "$(corregir) $(vivos "$B")" "$P 1"
otro_paciente
captura "$ANA" '{"hb": 6.5}'
P="$(corregir)"
guarda "$ANA" "$(hecho)" >/dev/null
dice "si ella misma lo atendió, primero deshace eso" "$(pide "$ANA" "$(sin_captura "$B")")" 'Ya marcaste hecho «Corregir Hb'
guarda "$ANA" "$(deshaz)" >/dev/null
guarda "$ANA" "$(sin_captura "$B")" >/dev/null
es "y entonces sí" "$(corregir) $(vivos "$B")" " 0"

# ── 5 · «Iniciar protocolo» no cuenta lo deshecho ────────────────────────────────────────────────────────────────
echo "Iniciar protocolo"
con_protocolo
P="$(abierto ecg)"
[[ -n "$P" ]] || P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'ecg')).id")"
guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
guarda "$ANA" "$(hecho)" >/dev/null
es "electro hecho: ya tiene" "$(propone ecg)" "ya_tiene"
guarda "$ANA" "$(deshaz)" >/dev/null
no_aplica "$(vigente)"
es "deshecho y «No aplica»: falta" "$(propone ecg)" "falta"
es "ni sale en el registro de la ficha" "$(guarda "$ANA" "'$P' = any (app.pendientes_deshechos('$E'))") $(guarda "$CARLA" "cardinality(app.pendientes_deshechos('$E'))")" "t 0"
es "y en sus fotos ya no sale resuelto" "$(guarda "$ANA" "(select count(*) from jsonb_array_elements(app.fotos_de_pendientes('$E')) x where x ->> 'tipo' = 'ecg')")" 0

# ── 6 · «Deshacer» directo sobre lo que cerró una captura ────────────────────────────────────────────────────────
echo "Deshacer directo una captura"
otro_paciente
labs '["hb"]'
captura "$ANA" '{"hb": 12}' "$P"
K="$(clave)"
R="$(guarda "$ANA" "app.fn_deshacer_pendiente('$P', '$K') #>> '{pendiente,estado}'")"
es "vuelve abierto y sin su número" "$R $(cadena) $(capturados "$(vigente)") $(vivos "$B")" "abierto resuelto Ana, abierto nada 0"
dice "su reintento contesta lo mismo" "$(guarda "$ANA" "app.fn_deshacer_pendiente('$P', '$K')")" '"repetido": true'
nuevo "$ANA" vpo
guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id" >/dev/null
guarda "$ANA" "$(deshaz)" >/dev/null
es "una valoración, igual" "$(cadena) $(q -c "select count(*) from public.valoraciones where estancia_id = '$E' and anulado_en is null")" "resuelto Ana, abierto 0"

# ── Una revaloración con otra que ya valía, y lo que pidió una valoración ───────────────────────────────────────
echo "Valoraciones"
P="$(vigente)"
guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id" >/dev/null
P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'vpo')).id")"
guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
VAL="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto_con_recomendaciones', p_nota => 'Vigilar', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id")"
guarda "$ANA" "app.fn_deshacer_valoracion('$VAL')" >/dev/null
es "la segunda se deshace y su pendiente vuelve, aunque valga la primera" "$(cadena)" "resuelto Ana, abierto"
otro_paciente
nuevo "$ANA" vpo
MADRE="$P"
guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
guarda "$ANA" "app.fn_valoracion_no_apta('$P', 'Presión alta', 'revalora', p_pedidos => '[{\"que\": \"otro\", \"texto\": \"Ajustar presión\"}]', p_clave => gen_random_uuid())" >/dev/null
fase() { q -c "select app.hilo_fase(x) from public.pendientes x where x.id = '$MADRE'"; }
P="$(abierto otro)"
es "la valoración espera lo que pidió" "$(fase)" "espera"
no_aplica "$P"
es "«No aplica»: no se pudo" "$(fase)" "no_se_pudo"
guarda "$ANA" "$(deshaz)" >/dev/null
es "deshecho: vuelve a esperarlo" "$(fase)" "espera"
guarda "$ANA" "$(hecho "$(vigente)")" >/dev/null
es "hecho: toca revalorar" "$(fase)" "revalorar"

otro_paciente
nuevo "$ANA" vpo
MADRE="$P"
guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
guarda "$ANA" "app.fn_valoracion_no_apta('$P', 'Presión alta', 'revalora', p_pedidos => '[{\"que\": \"esperar\"}]', p_clave => gen_random_uuid())" >/dev/null
P="$(abierto en_condiciones)"
VAL="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$MADRE')).id")"
es "ya lo revaloraron: no hay que esperar al paciente" "$(cadena)" "resuelto Ana"
guarda "$ANA" "app.fn_deshacer_valoracion('$VAL')" >/dev/null
MADRE="$(abierto vpo)"
es "se deshace: otra vez se espera a que esté en condiciones" "$(cadena) $(fase)" "resuelto Ana, abierto espera"

# ── Programado: los números deshechos vuelven a faltar ───────────────────────────────────────────────────────────
echo "Ya programado"
listo
LABS="$(q -c "select id from public.pendientes where estancia_id = '$E' and tipo = 'labs_prequirurgicos'")"
q -c "begin; set local session_replication_role = replica;
  update public.estancias set estado = 'programado' where id = '$E';
  update public.pendientes set estado = 'resuelto', cerrado_en = now(), cerrado_por = '$P_BETO', cierre_decision = 'hecho', cierre_nota = 'Cirugía programada'
   where estancia_id = '$E' and tipo = 'programar_cirugia' and estado = 'abierto'; commit" >/dev/null
guarda "$ANA" "$(sin_captura "$B")" >/dev/null
P="$LABS"
es "sigue programado, con sus laboratorios pendientes y sin números" "$(estado) / $(cadena) / $(q -c "select app.censo_labs_vigentes('$E') ->> 'hb' is null")" "programado / resuelto Ana, abierto / t"

# ── Dos hospitales ───────────────────────────────────────────────────────────────────────────────────────────────
echo "Dos hospitales"
otro_paciente
nuevo
guarda "$ANA" "$(hecho)" >/dev/null
guarda "$ANA" "$(deshaz)" >/dev/null
DE_ANA="$E"
ingresa "$CARLA" 95
dice "Carla no lee el historial de Ana" "$(pide "$CARLA" "app.historial_de_estancia('$DE_ANA')")" 'P0002'
es "ni sus novedades, sus hechos ni sus instantes" "$(guarda "$CARLA" "coalesce(app.novedades_del_pase() ->> '$DE_ANA', '0') || ' ' || (app.modo_estado() ->> 'hechos_hoy') || ' ' || cardinality(app.instantes_deshechos('$DE_ANA', '$SA'))")" "0 0 0"
dice "ni deshace una captura de Ana" "$(pide "$CARLA" "$(sin_captura "$B")")" 'P0002'
dice "ni directo el pendiente que cerró" "$(pide "$CARLA" "$(deshaz)")" 'P0002'

exit $fallas
