#!/usr/bin/env bash
# La regla de todo «Deshacer», en una tabla: cada guardado (completar, «No aplica», consulta externa, capturar, foto, pedir,
# asignar, valorar, responder, decidir, la vuelta de una serie, el egreso) contra cada forma de deshacerlo y lo que pudo pasar en
# medio. Antes de cada guardado otra persona ya le puso lo suyo al pendiente (asignado, foto, «Voy yo», «No se pudo»).
#   · Si nada cambió: queda igual que antes del guardado. Deshacer dos veces no cambia nada más; rehacer y deshacer, igual.
#   · Si algo cambió: no se toca nada, y dice quién lo cambió.
# «Igual» es todo lo que se ve del paciente: lista, historial, fotos, solicitudes, permisos, números y estado (función «ve»).
# Con la protección encendida y apagada; el otro hospital no puede deshacer nada ni ve cambiar nada.
# Uso: BD_LOCAL=<base> supabase/tests/1386_tabla_de_deshacer.sh   (la base ya con migraciones)
set -euo pipefail
source "$(dirname "$0")/lib/completar.sh"

# Son cientos de guardados: todos por la misma conexión, cada uno con su persona y en su propia transacción (abrir una por
# guardado tarda más que el guardado). Dos personas al mismo tiempo se prueban en 1386_completar_a_la_vez.sh.
mkfifo "$TMP/pide" "$TMP/dice"
psql -X -q -At -v VERBOSITY=verbose <"$TMP/pide" >"$TMP/dice" 2>&1 &
exec {A_LA_BASE}>"$TMP/pide" {DE_LA_BASE}<"$TMP/dice"
habla() { # SQL → lo que contesta, sus renglones hasta la marca
  local renglon
  printf '%s\n' "$1" '\echo --fin--' >&"$A_LA_BASE"
  while IFS= read -r renglon <&"$DE_LA_BASE"; do
    [[ "$renglon" != '--fin--' ]] || return 0
    printf '%s\n' "$renglon"
  done
}
habla 'set synchronous_commit = off;' >/dev/null # son miles de guardados que se borran al final: no se espera al disco
directo() { declare -f "$1" | sed "1s/$1/${1}_directo/"; }
eval "$(directo q)"
q() { # una orden (-c) o lo que venga por la entrada, por la misma conexión; si falla, falla
  local r
  if [[ $# == 0 ]]; then r="$(cat)"; elif [[ $# == 2 && "$1" == -c ]]; then r="$2;"; else q_directo "$@"; return $?; fi
  r="$(habla "reset role; $r")"
  if [[ "$r" == *ERROR:* ]]; then echo "$r" >&2; habla 'rollback;' >/dev/null; return 1; fi
  [[ -z "$r" ]] || printf '%s\n' "$r"
}
pide() { habla "$(como "$1")
select $2;"; }
guarda() { local r; r="$(pide "$1" "$2")"; if [[ "$r" == *ERROR:* ]]; then echo "$r" >&2; return 1; fi; [[ -z "$r" ]] || printf '%s\n' "$r"; }

# Todo lo que se ve de $E. El pendiente que se deshizo y el que sigue son el mismo: se nombran por el primero de su cadena.
q >/dev/null <<'SQL'
create schema if not exists prueba_1377;
create or replace function prueba_1377.ve(p_estancia uuid) returns jsonb language sql as $f$
  with x as (
    select p.*, app.pendiente_con_lo_deshecho(p) as filas from public.pendientes p
     where p.estancia_id = p_estancia and not app.pendiente_se_deshizo(p)
       -- Lo que nació del guardado y se retiró con él dice por qué; no estaba antes.
       and not coalesce(p.cierre_decision = 'anulado' and p.cierre_nota like 'Se deshizo%', false)),
  raiz as (select x.id, r.id as es from x, lateral (select f.id from public.pendientes f where f.id = any (x.filas)
                                                     and not (f.anterior_id is not null and f.anterior_id = any (x.filas))) r),
  lista as materialized (select l from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') l),
  aplazado as materialized (select m from jsonb_array_elements(app.modo_estado() -> 'aplazamientos') m),
  historia as materialized (select k.key, h from jsonb_each(app.historial_pendientes(p_estancia)) k,
    jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]' end) h),
  suyo as (
    select r.es, jsonb_strip_nulls(jsonb_build_object(
      'que', array[x.tipo::text, x.descripcion, x.estado::text, x.cierre_decision::text, x.cierre_nota, x.creado_por::text,
                   x.cerrado_por::text, x.creado_en::text, x.nacio_en::text, x.del_jefe::text, x.guardia_dia::text, x.visto_por::text, x.visto_en::text],
      'datos', x.datos - '{deshace,deshecho,reabre,reabria,del_egreso,detencion_id}'::text[],
      'quien_lo_quita', array[app.pendiente_nace_solo((select p from public.pendientes p where p.id = x.id)),
                              app.puede_anular_pendiente_de((select p from public.pendientes p where p.id = x.id), false, x.creado_por)],
      'asignado', (select jsonb_agg(array[a.asignada_a::text, a.asignada_por::text, a.asignada_en::text]) from public.pendiente_asignaciones a
                    where a.pendiente_id = x.id and a.retirada_en is null),
      'prioridad', (select jsonb_agg(array[a.marcada_por::text, a.marcada_en::text]) from public.pendiente_prioridades a
                     where a.pendiente_id = x.id and a.retirada_en is null),
      'voy_yo', (select jsonb_agg(array[a.persona_id::text, a.origen, a.tomada_en::text, a.tanda_clave::text]) from public.pendiente_tomas a
                  where a.pendiente_id = x.id and a.soltada_en is null),
      'no_se_pudo_jefe', (select jsonb_agg(array[n.persona_id::text, n.motivo, n.nota, n.registrado_en::text]) from public.prioridad_no_se_pudo n
                       join public.pendiente_prioridades a on a.id = n.prioridad_id where a.pendiente_id = x.id and n.atendido_en is null),
      'no_se_pudo', (select jsonb_agg(m - 'pendiente_id') from aplazado
                      where m ->> 'pendiente_id' = x.id::text),
      'solicitud', (select jsonb_agg(array[s.modo, s.folio::text, s.desde::text, s.registrada_por::text]) from public.pendiente_solicitudes s
                     where s.pendiente_id = x.id and s.deshecha_en is null and s.contestada_en is null),
      'fotos', (select jsonb_agg(f ->> 'archivo_id' order by f ->> 'archivo_id') from jsonb_array_elements(app.fotos_del_pendiente(x.id)) f),
      'detiene', (select jsonb_agg(array[d.motivo, d.texto, d.creado_por::text, d.creado_en::text] order by d.creado_en)
                    from public.programar_detenciones d where d.pendiente_id = x.id and d.terminada_en is null),
      'cuelga_de', (select jsonb_agg(array[m.es::text, v.pedido_por] order by m.es) from public.valoracion_pedidos v join raiz m on m.id = v.madre_id
                     where v.hijo_id = x.id and v.retirado_en is null),
      'fase', case when x.estado = 'abierto' and x.tipo in ('vpo', 'vpa') then app.hilo_fase((select p from public.pendientes p where p.id = x.id)) end,
      'vuelta', (select jsonb_agg(array[v.numero::text, v.resultado, v.motivo]) from public.pendiente_serie_vueltas v where v.pendiente_id = x.id),
      'lista', (select l - '{id,pedido_id,datos,reabierto,origen}'::text[] from lista
                 where l ->> 'id' = x.id::text),
      'historial', (select jsonb_agg(array[key, h ->> 'estado', h ->> 'cierre_nota', jsonb_array_length(h -> 'fotos')::text])
                      from historia where h ->> 'id' = x.id::text)
      )) as todo
      from x join raiz r on r.id = x.id)
  select jsonb_build_object(
    'pendientes', (select jsonb_object_agg(s.es, s.todo) from suyo s),
    'paciente', (select to_jsonb(array[e.estado::text, e.estado_motivo, e.estado_manual::text, e.cama, e.hb_ultima::text, e.egreso_en::text, e.requiere_protocolo::text])
                   from public.estancias e where e.id = p_estancia),
    'numeros', app.censo_labs_vigentes(p_estancia),
    'vpo', app.censo_valoracion_vigente(p_estancia, 'vpo'), 'vpa', app.censo_valoracion_vigente(p_estancia, 'vpa'),
    'permisos', (select jsonb_agg(array[p.motivo, p.puesta_por::text, p.puesta_en::text] order by p.puesta_en) from (
        select motivo, puesta_por, puesta_en from public.protocolo_excepciones where estancia_id = p_estancia and deshecha_en is null and terminada_en is null
        union all select motivo, puesta_por, puesta_en from public.labs_alterados_excepciones
                   where estancia_id = p_estancia and deshecha_en is null and terminada_en is null) p),
    'preguntas', (select jsonb_agg(array[d.sobre, d.decision, d.a_jefatura::text]) from public.valoracion_decisiones d
                   where d.estancia_id = p_estancia and d.anulada_en is null),
    'archivos', (select jsonb_agg(a.id order by a.id) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                  where j.estancia_id = p_estancia and a.anulado_en is null),
    'avisos', (select count(*) from public.notificaciones n where n.recurso_id = p_estancia and n.resuelta_en is null),
    'propone', (select jsonb_agg(array[z ->> 'tipo', z ->> 'estado'] order by z ->> 'tipo')
                  from public.estancias e, jsonb_array_elements(case when e.egreso_en is null then app.fn_protocolo_propuesto(p_estancia) -> 'renglones' else '[]' end) z
                 where e.id = p_estancia),
    'novedades', app.novedades_del_pase() -> p_estancia::text)
$f$;
SQL
al_salir() { # «limpiar» sale con lo que recibe: sin regresarle el resultado, la prueba salía en verde aunque algo fallara
  local salida=$?
  set +e
  q -c "drop schema if exists prueba_1377 cascade" >/dev/null 2>&1
  (exit "$salida")
  limpiar
}
trap al_salir EXIT
ve() { habla "$(como "$ANA")
reset role; select prueba_1377.ve('$E');"; }
difiere() { # antes, ahora → lo que cambió, en corto
  q -v a="$1" -v b="$2" <<<"select string_agg(k || ': ' || left(coalesce((:'a'::jsonb #> string_to_array(k, '|'))::text, '-'), 300) || '  →  '
                        || left(coalesce((:'b'::jsonb #> string_to_array(k, '|'))::text, '-'), 300), E'\n      ')
      from (select x.key || coalesce('|' || y.key, '') || coalesce('|' || z.key, '') as k
              from jsonb_each(:'a'::jsonb || :'b'::jsonb) x
              left join lateral jsonb_each(case when x.key = 'pendientes' then coalesce(:'a'::jsonb -> 'pendientes', '{}') || coalesce(:'b'::jsonb -> 'pendientes', '{}') end) y on true
              left join lateral jsonb_each(case when x.key = 'pendientes' then coalesce(:'a'::jsonb #> array['pendientes', y.key], '{}') || coalesce(:'b'::jsonb #> array['pendientes', y.key], '{}') end) z on true) t
     where (:'a'::jsonb #> string_to_array(k, '|')) is distinct from (:'b'::jsonb #> string_to_array(k, '|'))"
}
BIEN=0
igual() { # qué, antes, ahora
  if [[ "$2" == "$3" ]]; then BIEN=$((BIEN + 1)); else echo "  ✗ $1:"; echo "      $(difiere "$2" "$3")"; fallas=1; fi
}
dijo() { # qué, respuesta, patrón
  if grep -qE "$3" <<<"$2"; then BIEN=$((BIEN + 1)); else echo "  ✗ $1: contestó «$(head -1 <<<"$2" | cut -c1-200)», no «$3»"; fallas=1; fi
}

protocolo() { # E: con su protocolo pendiente
  PACIENTE=$((PACIENTE + 1))
  E="$(guarda "$ANA" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $PACIENTE', 'urgencias',
    p_nss => '941110$(printf %04d $PACIENTE)', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S52.5', p_lado => 'izquierdo',
    p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id'")"
}
simple() { PACIENTE=$((PACIENTE + 1)); E="$(guarda "$ANA" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $PACIENTE', 'urgencias',
    p_nss => '941110$(printf %04d $PACIENTE)', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id'")"; }
abierto() { q -c "select id from public.pendientes where estancia_id = '$E' and tipo = '$1' and estado = 'abierto' order by nacio_en desc, creado_en desc limit 1"; }
no_aplica() { local x; for x in $(q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and tipo::text ~ '^($1)$'"); do
    guarda "$ANA" "app.fn_decidir_pendiente('$x', 'no_aplica', 'De prueba')" >/dev/null; done; }
pideuno() { P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', '$1', ${2:-null}, '${3:-{\}}')).id")"; }
prioritario() { guarda "$JEFE" "app.fn_prioridad_marcar('$P', null, '$P_BETO', gen_random_uuid())" >/dev/null
  PRIO="$(q -c "select id from public.pendiente_prioridades where pendiente_id = '$P'")"; }
de_otros() { # lo que otra persona ya le puso a $P
  guarda "$BASE" "$(asigna "$P_BETO")" >/dev/null
  foto "$BETO" "$P"
  guarda "$BETO" "app.fn_modo_aplazar(array['$P']::uuid[], 'no_se_pudo', 'paciente_en_estudio', null, gen_random_uuid())" >/dev/null
  guarda "$BETO" "app.fn_modo_tomar(array['$P']::uuid[], gen_random_uuid())" >/dev/null
}

# Cada guardado: «prepara» deja al paciente antes (con P), «guarda_» lo hace, FORMAS cómo se deshace, PASA lo que pudo cambiar.
GUARDADOS=(completar con_foto prioritario no_aplica consulta anular detiene captura captura_escrita captura_parcial captura_sin_pendiente
  captura_baja captura_corrige captura_permiso_alterados foto pedir asignar quitar_asignacion reasignar valorar valorar_sin_pedir
  valorar_no_apto_sin_pedir valorar_revaloracion responder no_candidato jefatura sin_operarse serie egreso egreso_con_todo)
prepara() {
  # Los de antes ya no salen en las listas: cada renglón mide solo lo suyo. Sus pendientes se cierran y sus «No se pudo» se
  # quitan: app.modo_estado() compara cada abierto con cada «No se pudo», y con cientos de pacientes eso era casi todo lo que tardaba.
  q -c "begin; set local session_replication_role = replica;
    update public.estancias set invalidada_en = now(), invalidada_tipo = 'anulado', egreso_en = coalesce(egreso_en, now()), egreso_tipo = 'registro_invalido', cama = null
     where servicio_id = '$SA' and invalidada_en is null;
    update public.pendientes set estado = 'cancelado', cerrado_en = now() where servicio_id = '$SA' and estado = 'abierto';
    delete from public.pendiente_aplazamientos where servicio_id = '$SA'; commit" >/dev/null
  FORMAS=(hecho pendiente); QUIEN="$ANA"; B=''; V=''
  case $1 in
    completar) simple; pideuno otro "'Avisar al familiar'"; de_otros; PASA=(nota foto igual otro_lo_rehace egreso) ;;
    con_foto) simple; pideuno otro "'Cambiar férula'" '{"escrito": true, "exige_foto": true}'; de_otros; PASA=(nota foto otro_lo_rehace egreso) ;;
    prioritario) simple; pideuno otro "'Avisar al familiar'"; prioritario; guarda "$BETO" "app.fn_prioridad_tomar('$PRIO')" >/dev/null; PASA=(nota igual otro_lo_rehace egreso) ;;
    no_aplica | consulta) simple; pideuno otro "'Avisar al familiar'"; de_otros; PASA=(foto igual otro_lo_rehace) ;;
    anular) simple; pideuno otro "'Cambiar férula'" '{"escrito": true}'; de_otros; PASA=(foto) ;;
    detiene) protocolo; guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null
      no_aplica 'ecg|rx_.*|vpo|tomar_tsh'; captura "$ANA" '{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'; B=''
      P="$(guarda "$BETO" "app.fn_detener_programar('$(abierto programar_cirugia)', 'piel_infeccion', 'Escara', gen_random_uuid()) ->> 'pendiente_id'")"; de_otros; PASA=(nota igual detiene_otra_vez) ;;
    captura) simple; pideuno actualizar_labs; de_otros; VALORES='{"hb": 12}'; FORMAS=(hecho pendiente captura); PASA=(nota foto igual anula hoja otro_lo_rehace egreso) ;;
    captura_escrita) simple; pideuno lab_especial "'Laboratorio'" '{"escrito": true, "estudios": ["hb"]}'
      guarda "$BETO" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null; de_otros; VALORES='{"hb": 12}'; FORMAS=(hecho pendiente captura); PASA=(nota anula hoja otro_lo_rehace) ;;
    captura_parcial) simple; pideuno lab_especial "'Laboratorio'" '{"escrito": true, "estudios": ["hb", "tsh"]}'
      guarda "$BETO" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null; de_otros; VALORES='{"hb": 12}'; FORMAS=(captura); PASA=(anula hoja otro_lo_termina) ;;
    captura_sin_pendiente) protocolo; no_aplica 'ecg|rx_.*|vpo|vpa|tomar_tsh|labs_.*'; P=''
      guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null
      guarda "$JEFE" "app.fn_programar_sin_protocolo('$E', 'urgencia', p_clave_idempotencia => gen_random_uuid())" >/dev/null
      VALORES='{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'; FORMAS=(captura); PASA=(anula hoja) ;;
    captura_baja) simple; P=''; VALORES='{"hb": 6.5}'; FORMAS=(captura); PASA=(anula hoja corrige_atendido) ;;
    captura_corrige) simple; captura "$BETO" '{"hb": 6.5}'; P="$(corregir)"; de_otros; VALORES='{"hb": 12}'; FORMAS=(captura); PASA=(anula hoja otra_baja) ;;
    captura_permiso_alterados) protocolo; no_aplica 'ecg|rx_.*|vpo|vpa|tomar_tsh|labs_.*'; P=''; captura "$BETO" '{"hb": 6.5, "tp_seg": 12, "plaquetas": 200000}'
      guarda "$JEFE" "app.fn_programar_con_labs_alterados('$E', 'urgencia', p_clave_idempotencia => gen_random_uuid())" >/dev/null
      VALORES='{"hb": 12}'; FORMAS=(captura); PASA=(anula) ;;
    foto) simple; pideuno otro "'Cambiar férula'" '{"escrito": true, "exige_foto": true}'; de_otros; FORMAS=(foto); PASA=(anula otro_lo_completa) ;;
    pedir) simple; pideuno ecg; de_otros; FORMAS=(hecho pendiente); PASA=(otro_lo_completa otro_lo_pide) ;;
    asignar) simple; pideuno otro "'Avisar al familiar'"; guarda "$BASE2" "$(asigna "$P_BETO")" >/dev/null; QUIEN="$BASE"; QUEDA="'$P_ANA'"; FORMAS=(asignacion); PASA=(otro_lo_completa otro_lo_asigna ida_y_vuelta) ;;
    quitar_asignacion) simple; pideuno otro "'Avisar al familiar'"; guarda "$BASE2" "$(asigna "$P_BETO")" >/dev/null; QUIEN="$BASE"; QUEDA=null; FORMAS=(asignacion); PASA=(otro_lo_asigna ida_y_vuelta) ;;
    reasignar) simple; pideuno otro "'Avisar al familiar'"; prioritario; guarda "$BETO" "app.fn_prioridad_tomar('$PRIO')" >/dev/null
      guarda "$BETO" "app.fn_prioridad_no_se_pudo('$PRIO', 'otro', 'Está en estudio')" >/dev/null; QUIEN="$JEFE"; QUEDA="'$P_ANA'"; FORMAS=(asignacion); PASA=(voy_yo ida_y_vuelta) ;;
    valorar | responder | no_candidato | jefatura) simple; pideuno vpo; guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null; de_otros
      case $1 in
        valorar) FORMAS=(hecho pendiente valoracion); PASA=(nota foto igual anula otra_valoracion otro_lo_rehace egreso) ;;
        responder) FORMAS=(respuesta); PASA=(anula hijo_con_foto hijo_hecho otro_lo_pide) ;;
        no_candidato) FORMAS=(respuesta); PASA=(jefatura_decide) ;;
        jefatura) guarda "$ANA" "app.fn_valoracion_no_apta('$P', 'Riesgo alto', 'no_candidato', p_clave => gen_random_uuid())" >/dev/null
          QUIEN="$JEFE"; FORMAS=(decision); PASA=(foto igual) ;;
      esac ;;
    valorar_sin_pedir) protocolo; no_aplica 'ecg|rx_.*|vpo|vpa|tomar_tsh|labs_.*'; P=''; captura "$ANA" '{"hb": 13, "tp_seg": 12, "plaquetas": 200000}'
      guarda "$JEFE" "app.fn_programar_sin_protocolo('$E', 'urgencia', p_clave_idempotencia => gen_random_uuid())" >/dev/null 2>&1 || true
      FORMAS=(valoracion); PASA=(anula otra_valoracion) ;;
    valorar_no_apto_sin_pedir) simple; P=''; FORMAS=(valoracion); PASA=(anula abierto_con_foto) ;;
    valorar_revaloracion) simple; guarda "$BETO" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null
      pideuno vpo; guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null; de_otros; FORMAS=(valoracion); PASA=(anula otro_lo_pide) ;;
    sin_operarse) protocolo; P="$(abierto ecg)"; [[ -n "$P" ]] || pideuno ecg; de_otros; FORMAS=(sin_operarse); PASA=(foto igual) ;;
    serie) simple; guarda "$ANA" "app.fn_serie_crear('$E', 'curacion', null, '{}', 'diario', 'alta', p_clave => gen_random_uuid())" >/dev/null
      P="$(abierto curacion)"; de_otros; PASA=(nota foto serie_en_pausa otro_lo_rehace egreso) ;;
    egreso) simple; pideuno otro "'Avisar al familiar'"; de_otros; pideuno ecg; prioritario; guarda "$BETO" "app.fn_prioridad_tomar('$PRIO')" >/dev/null
      guarda "$ANA" "app.fn_serie_crear('$E', 'curacion', null, '{}', 'diario', 'alta', p_clave => gen_random_uuid())" >/dev/null; FORMAS=(egreso); PASA=() ;;
    # Con lo que lo detiene para programar, el permiso de Julia y una valoración que pidió algo: nada vuelve doble ni se pierde.
    egreso_con_todo) protocolo; pideuno vpo 2>/dev/null || P="$(abierto vpo)"
      guarda "$ANA" "app.fn_valoracion_no_apta('$P', 'Presión alta', 'revalora', p_pedidos => '[{\"que\": \"otro\", \"texto\": \"Ajustar presión\"}]')" >/dev/null
      guarda "$JEFE" "app.fn_programar_sin_protocolo('$E', 'urgencia', p_clave_idempotencia => gen_random_uuid())" >/dev/null
      guarda "$BETO" "app.fn_detener_programar('$(abierto programar_cirugia)', 'material', null, gen_random_uuid())" >/dev/null
      P="$(guarda "$BETO" "app.fn_detener_programar('$(abierto programar_cirugia)', 'piel_infeccion', 'Escara', gen_random_uuid()) ->> 'pendiente_id'")"
      de_otros; guarda "$ANA" "$(hecho)" >/dev/null; guarda "$ANA" "$(deshaz)" >/dev/null; sigue_p # y ya se completó y se deshizo
      FORMAS=(egreso); PASA=() ;;
  esac
}
guarda_() { # el guardado
  case $1 in
    completar | prioritario | detiene | serie) guarda "$ANA" "$(hecho)" >/dev/null ;;
    con_foto) guarda "$ANA" "$(hecho)" >/dev/null ;;
    no_aplica) guarda "$ANA" "app.fn_decidir_pendiente('$P', 'no_aplica', 'Ya no')" >/dev/null ;;
    anular) guarda "$ANA" "app.fn_anular_pendiente('$P', 'repetido')" >/dev/null ;;
    consulta) guarda "$ANA" "app.fn_decidir_pendiente('$P', 'consulta_externa')" >/dev/null ;;
    captura | captura_escrita | captura_parcial) captura "$ANA" "$VALORES" "$P" ;;
    captura_*) captura "$ANA" "$VALORES" ;;
    foto) foto "$ANA" "$P" ;;
    pedir) guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null ;;
    asignar | quitar_asignacion | reasignar) guarda "$QUIEN" "app.fn_asignar_pendiente('$P', $QUEDA, gen_random_uuid())" >/dev/null ;;
    valorar) V="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id")" ;;
    valorar_sin_pedir) V="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid())).id")" ;;
    valorar_no_apto_sin_pedir | valorar_revaloracion) V="$(guarda "$ANA" "(app.fn_capturar_valoracion('$E', 'vpo', 'no_apto', p_nota => 'Presión alta', p_clave_idempotencia => gen_random_uuid())).id")" ;;
    responder) R="$(guarda "$ANA" "app.fn_valoracion_no_apta('$P', 'Presión alta', 'revalora', p_pedidos => '[{\"que\": \"otro\", \"texto\": \"Ajustar presión\"}]', p_clave => gen_random_uuid()) ->> 'vuelta_id'")" ;;
    no_candidato) R="$(guarda "$ANA" "app.fn_valoracion_no_apta('$P', 'Riesgo alto', 'no_candidato', p_clave => gen_random_uuid()) ->> 'vuelta_id'")" ;;
    jefatura) guarda "$JEFE" "app.fn_decidir_no_candidato('$P', 'se_opera_con_riesgo', 'Es urgente', p_clave => gen_random_uuid())" >/dev/null
      R="$(q -c "select id from public.valoracion_decisiones where estancia_id = '$E' and anulada_en is null and decision is not null")" ;;
    sin_operarse) guarda "$ANA" "app.fn_se_va_sin_operarse('$E', 'manejo_conservador')" >/dev/null ;;
    egreso_con_todo) guarda "$ANA" "app.fn_egresar_censo('$E', 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => 'alta_voluntaria')" >/dev/null ;;
    egreso) guarda "$ANA" "app.fn_egresar_censo('$E', 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican')" >/dev/null ;;
  esac
}
comando() { # forma → cómo se pide
  case $1 in
    hecho) echo "app.fn_deshacer_hecho('$P', '$(clave)')" ;;
    pendiente) echo "app.fn_deshacer_pendiente('$P', '$(clave)')" ;;
    captura) echo "app.fn_deshacer_bateria('$B')" ;;
    foto) echo "app.fn_deshacer_foto('$A')" ;;
    asignacion) echo "app.fn_deshacer_asignacion('$P', $QUEDA, '$(clave)')" ;;
    valoracion) echo "app.fn_deshacer_valoracion('$V')" ;;
    respuesta) echo "app.fn_deshacer_vuelta('$R')" ;;
    decision) echo "app.fn_deshacer_decision('$R')" ;;
    sin_operarse) echo "app.fn_deshacer_sin_operarse('$E')" ;;
    egreso) echo "app.fn_deshacer_egreso('$E', null)" ;;
  esac
}
anula_() { # Beto anula lo que Ana guardó
  if [[ -n "$V" ]]; then guarda "$BETO" "(app.fn_anular_valoracion('$V', 'Era de otro')).id"
  elif [[ -n "${R:-}" && $1 == responder ]]; then guarda "$BETO" "(app.fn_anular_valoracion((select valoracion_id from public.valoracion_vueltas where id = '$R'), 'Era de otro')).id"
  elif [[ $1 == foto ]]; then guarda "$JEFE" "(app.fn_anular_archivo('$A', 'No es de él')).id"
  else guarda "$BETO" "(app.fn_anular_laboratorio((select id from public.laboratorios where bateria_id = '$B'), 'Era de otro')).id"; fi >/dev/null
}
pasa() { # guardado, lo que pasa en medio → DICE: lo que debe contestar («se deshace» si no estorba)
  local x
  DICE='Beto Ficticio ya '
  case $2 in
    nota) guarda "$BETO" "$(nota)" >/dev/null ;;
    foto) x="$A"; foto "$BETO" "$P"; A="$x" ;;
    igual) guarda "$BETO" "(app.fn_crear_pendiente('$E', (select tipo from public.pendientes where id = '$P'), (select descripcion from public.pendientes where id = '$P'))).id" >/dev/null ;;
    anula) anula_ "$1"; if [[ $1 == foto ]]; then DICE='Julia Ficticia ya anuló'; fi ;;
    hoja) hoja "$BETO" "$B" ;;
    otra_baja) x="$B"; captura "$BETO" '{"hb": 6.2}'; B="$x" ;;
    otro_lo_termina) x="$B"; captura "$BETO" '{"tsh": 2}' "$P"; B="$x" ;;
    corrige_atendido) foto "$BETO" "$(corregir)" ;;
    abierto_con_foto) foto "$BETO" "$(abierto vpo)" ;;
    otro_lo_completa) guarda "$BETO" "$(hecho)" >/dev/null; [[ $1 == foto ]] || DICE='Ya lo cerró R3 Beto Ficticio' ;;
    otro_lo_pide) if [[ $1 == pedir ]]; then guarda "$QUIEN" "$(comando pendiente)" >/dev/null; fi
      guarda "$BETO" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null ;;
    otro_lo_asigna) guarda "$BASE2" "app.fn_asignar_pendiente('$P', $([[ $1 == asignar ]] && echo null || echo "'$P_ANA'"), gen_random_uuid())" >/dev/null; DICE='Bruno Ficticio ya ' ;;
    ida_y_vuelta) guarda "$ANA" "$(hecho)" >/dev/null; guarda "$ANA" "$(deshaz)" >/dev/null; DICE='se deshace' ;;
    voy_yo) guarda "$BETO" "app.fn_prioridad_tomar('$PRIO')" >/dev/null ;;
    otra_valoracion) guarda "$BETO" "(app.fn_capturar_valoracion('$E', '$([[ $1 == valorar ]] && echo vpo || echo vpa)', 'apto', p_clave_idempotencia => gen_random_uuid())).id" >/dev/null ;;
    hijo_con_foto) foto "$BETO" "$(abierto otro)" ;;
    hijo_hecho) guarda "$BETO" "$(hecho "$(abierto otro)")" >/dev/null ;;
    jefatura_decide) guarda "$JEFE" "app.fn_decidir_no_candidato('$P', 'se_opera_con_riesgo', 'Es urgente', p_clave => gen_random_uuid())" >/dev/null; DICE='Julia Ficticia ya decidió' ;;
    detiene_otra_vez) guarda "$BETO" "app.fn_detener_programar('$(abierto programar_cirugia)', 'piel_infeccion', 'Otra úlcera', gen_random_uuid())" >/dev/null ;;
    serie_en_pausa) guarda "$BETO" "app.fn_serie_cambiar((select serie_id from public.pendiente_serie_vueltas where pendiente_id = '$P'), 'pausar', p_clave => gen_random_uuid())" >/dev/null ;;
    otro_lo_rehace) # Ana lo deshizo y Beto lo volvió a hacer: el «Deshacer» de antes ya no vale
      guarda "$ANA" "$(comando "${FORMAS[-1]}")" >/dev/null; x="$P"; P="$(vigente)"
      if [[ $1 == captura* ]]; then local b="$B"; captura "$BETO" "$VALORES" "$P"; B="$b"
      elif [[ $1 == valorar ]]; then guarda "$BETO" "(app.fn_capturar_valoracion('$E', 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => '$P')).id" >/dev/null
      else guarda "$BETO" "$(hecho)" >/dev/null; fi
      P="$x"; DICE='Ya lo cerró R3 Beto Ficticio' ;;
    egreso) guarda "$BETO" "app.fn_egresar_censo('$E', 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican')" >/dev/null
      guarda "$BETO" "app.fn_deshacer_egreso('$E', null)" >/dev/null; DICE='se deshace' ;;
  esac
}
sigue_p() { # P pasa a la fila que sigue, si se reabrió
  [[ -z "$P" ]] || P="$(q -c "select app.pendiente_de_ahora('$P', '$SA')")"; }

# Un paciente del otro hospital, que no cambia en toda la corrida.
ingresa "$CARLA" 95; DE_CARLA="$E"; nuevo "$CARLA"; guarda "$CARLA" "$(hecho)" >/dev/null
de_carla() { q -c "select md5(string_agg(to_jsonb(p)::text, '' order by p.id)) from public.pendientes p where p.estancia_id = '$DE_CARLA'"; }
CARLA_ANTES="$(de_carla)"
SOLO="${SOLO:-.}" # para probar un renglón: SOLO='^valorar$'
PACIENTE=100
A=''
RENGLONES=0
for PROTEGE in true false; do
  q -c "select app.proteger_guardados('$SA', 'piso', $PROTEGE)" >/dev/null
  for G in "${GUARDADOS[@]}"; do
    [[ "$G" =~ $SOLO ]] || continue
    ANTES_FALLAS=$fallas; C=$BIEN; fallas=0
    # Nada cambió en medio, con cada forma.
    prepara "$G"; TODAS=("${FORMAS[@]}")
    # Apagada, el renglón entero con una sola forma: las formas ya se compararon con la protección encendida.
    [[ $PROTEGE == true ]] || TODAS=("${FORMAS[-1]}")
    for F in "${TODAS[@]}"; do
      QUE="$G, por $F"
      [[ $F == "${TODAS[0]}" ]] || prepara "$G" # el primero ya está preparado
      S0="$(ve)"; guarda_ "$G"; S1="$(ve)"
      [[ "$S0" != "$S1" ]] || { echo "  ✗ $QUE: guardar no cambió nada"; fallas=1; }
      dijo "$QUE, el otro hospital" "$(pide "$CARLA" "$(comando "$F")")" 'P0002|42501'
      igual "$QUE, el otro hospital no lo toca" "$S1" "$(ve)"
      D="$(comando "$F")"; X="$(pide "$QUIEN" "$D")"
      if grep -q ERROR <<<"$X"; then echo "  ✗ $QUE: no se deshizo: $(head -1 <<<"$X")"; fallas=1; continue; fi
      S2="$(ve)"; igual "$QUE" "$S0" "$S2"
      pide "$QUIEN" "$(comando "$F")" >/dev/null; igual "$QUE, dos veces" "$S2" "$(ve)"
      sigue_p; guarda_ "$G"
      RESP="$(pide "$QUIEN" "$(comando "$F")")"
      if grep -q ERROR <<<"$RESP"; then echo "  ✗ $QUE, rehecho: no se deshizo: $(head -1 <<<"$RESP")"; fallas=1; fi
      igual "$QUE, rehecho y vuelto a deshacer" "$S2" "$(ve)"
    done
    # Alguien cambió algo en medio.
    for X in ${PASA[@]+"${PASA[@]}"}; do for F in "${TODAS[@]}"; do
      QUE="$G + $X, por $F"
      prepara "$G"; S0="$(ve)"; guarda_ "$G"; pasa "$G" "$X"; S1="$(ve)"
      RESP="$(pide "$QUIEN" "$(comando "$F")")"
      if [[ $DICE == 'se deshace' ]]; then
        if grep -q ERROR <<<"$RESP"; then echo "  ✗ $QUE: no se deshizo: $(head -1 <<<"$RESP")"; fallas=1; fi
        igual "$QUE" "$S0" "$(ve)"
      else
        dijo "$QUE" "$RESP" "$DICE"; igual "$QUE: no se toca nada" "$S1" "$(ve)"
      fi
    done; done
    [[ $fallas != 0 ]] || echo "  ✓ protección $PROTEGE · $G: ${TODAS[*]} × nada, otro hospital, dos veces, rehecho${PASA[*]:+, ${PASA[*]}} ($((BIEN - C)))"
    [[ $ANTES_FALLAS == 0 ]] || fallas=1
    # En el CI autovacuum está apagado: sin estadísticas ni limpieza, lo de los cientos de guardados se busca de la peor manera.
    if ((RENGLONES++ % 10 == 0)); then q -c 'vacuum (analyze, parallel 0)' >/dev/null; fi
  done
done
es "el otro hospital quedó igual" "$(de_carla)" "$CARLA_ANTES"
echo "Comprobaciones: $BIEN"
exit $fallas
