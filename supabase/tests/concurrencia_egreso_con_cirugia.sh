#!/usr/bin/env bash
# Egresar a un programado (1424) a la vez que otra persona cierra, suspende, mueve, quita la fecha, programa o autoriza lo
# suyo: dos conexiones psql de verdad. El egreso ya tiene apartado al paciente cuando la otra persona guarda; antes de 1424 se
# trababan (40P01). Uso: BD_LOCAL=<base> supabase/tests/concurrencia_egreso_con_cirugia.sh  (la base ya con migraciones)
# Crea una unidad con ids al azar y la borra al terminar (lib/barrer_unidades.sql). Todo inventado.
#
#   También la que ya estaba suspendida, a la vez que otra persona la reprograma.
#   a) quien egresa gana: la cirugía queda suspendida, su lugar libre, y a la otra persona se le contesta algo claro.
#   b) la otra persona gana: el egreso espera y quita lo que encuentra en su lugar nuevo.
#   c) deshacer el egreso a la vez que otra persona programa ahí: nunca quedan dos en el mismo lugar.
#   d) lo mismo que a) con lo visto y el interruptor encendido (1452 y 1453), y lo que ahí se agregó: tiempo, orden y lote.
#   e) «Deshacer» de Quirófano no regresa la que quitó un egreso: eso solo lo hace deshacer el egreso.
#   f) «Registro por error» (1476) a la vez que otra persona mueve la suya, y a la vez que mueve la de consulta externa.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
uuid() { q -c "select gen_random_uuid()"; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }
U="$(uuid)"; S="$(uuid)"; CA="$(uuid)"; CB="$(uuid)"; ANA="$(uuid)"; BETO="$(uuid)"
CORRIDA="egr-${S:0:8}"

limpiar() {
  q -c "drop function if exists app.prueba_egresar, app.prueba_deshacer, app.prueba_retirar, app.prueba_restituir" >/dev/null 2>&1 || true
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id = '$S';
delete from auditoria.cadenas where cadena_id = '$S';
SQL
  if ! q -v unidades="$U" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    rm -rf "$TMP"
    exit 1
  fi
  q -c "delete from auth.users where id in ('$CA', '$CB')" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpiar EXIT

soy() { echo "select set_config('request.jwt.claim.sub', '$1', false) || set_config('request.jwt.claims', '{\"session_id\":\"$(cat /proc/sys/kernel/random/uuid)\"}', false) is null;"; }
# Lo que contestó: la última línea, o «RECHAZO <código> …».
lee() { local r; r="$(psql -X -q -At -v VERBOSITY=verbose 2>&1 || true)"; if [[ "$r" == *"ERROR:  "* ]]; then r="${r#*ERROR:  }"; echo "RECHAZO ${r%%$'\n'*}"; else echo "${r##*$'\n'}"; fi; }
como() { { soy "$1"; echo "set role authenticated; select $2;"; } | lee; }

q >/dev/null <<SQL
begin;
insert into public.unidades (id, nombre) values ('$U', 'Hospital egreso con cirugía');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$S', '$U', 'Ortopedia', '$CORRIDA');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$S', '$U');
insert into auth.users (id, is_anonymous) values ('$CA', false), ('$CB', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$ANA', '$U', '$S', 'jefe', 'Ana Ficticia', '$CA'), ('$BETO', '$U', '$S', 'medico_base', 'Beto Ficticio', '$CB');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values ('$BETO', '$U', '$S', '8' || lpad(floor(random() * 1e8)::bigint::text, 8, '0'));
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values ('$U', '$S', '$BETO', current_date - 2, current_date + 30);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$U', '$S');
commit;
SQL
como "$CA" "app.fn_estrenar_quirofano()" >/dev/null
como "$CA" "app.fn_nombrar_moderador('$BETO', '$S')" >/dev/null
TYO="$(q -c "select id from public.servicios_hospital where unidad_id = '$U' and servicio_argus_id = '$S'")"
PROPIA="$(como "$CA" "app.fn_guardar_sala(null, '{\"nombre\":\"Propia\"}', null)")"
SALA="$(como "$CA" "app.fn_guardar_sala(null, '{\"nombre\":\"Colegiada\"}', null)")"
como "$CA" "app.fn_mesa_guardar_permitidos('$PROPIA', false, '[\"$TYO\"]')" >/dev/null
HOY="$(q -c "select app.hoy_de_la_unidad('$U')")"
# Un martes con ese día y los dos siguientes sin festivo, y el ciclo de la colegiada de esa semana.
D="$(q -c "with h as (select app.lunes_de('$HOY') + 15 + 7 * g as d from generate_series(0, 5) g)
  select min(d) from h where not exists (select from app.festivos_de_unidad('$U', d, d + 2))")"
CICLO="$(q -c "insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select '$U', '$S', j.id, l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from public.colegiada_juntas j, app.lunes_de('$D'::date) l where j.unidad_id = '$U' and j.quitada_en is null limit 1 returning id")"

N=0
# programado <sala> <fecha> <espacio>: deja E (internamiento), C (cirugía) y P (programación); con fecha de hoy, dentro de una hora.
programado() {
  N=$((N + 1))
  read -r E C P <<<"$({ soy "$CA"; cat <<SQL
do \$x\$
declare e public.estancias; v_e uuid; c uuid; p uuid; v timestamptz := now() + (2 * $N) * interval '1 hour'; h boolean := '$2' = '$HOY';
begin
  v_e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Egreso Ficticio $N', p_via_ingreso => 'urgencias', p_nss => (9801369500 + $N)::text, p_agregado => '1M1990OR',
    p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '2 days',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  select * into e from public.estancias where id = v_e;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                               diagnostico_cie10, diagnostico_texto, cirujano_id)
    values ('$U', '$S', e.paciente_id, e.id, 'piso', '79.35', 'Clavo ficticio', 'S72.0', 'Fractura ficticia', '$BETO') returning id into c;
  perform set_config('app.mesa_escribe', '1', true);
  if not h then
    v := app.instante_en_unidad('$U', '$2', 480 + 90 * ($3 - 1));
  end if;
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, inicio, fin, cirugia_id,
                                               estado, hora_fija, programada_por, ciclo_id)
    values ('$U', '$S', '$TYO', '$1', '$2', case when not h then 'matutino' end::public.turno_quirurgico, case when not h then $3 end, v,
            v + interval '90 minutes', c, 'programada', h, '$ANA', case when '$1' = '$SALA' then '$CICLO'::uuid end) returning id into p;
  update public.cirugias set estado = 'programada', programacion_actual_id = p where id = c;
  perform app.preparar_cirugia_interna(c, '$2');
  perform set_config('mi.fila', concat_ws(' ', e.id, c, p), false);
end \$x\$;
select current_setting('mi.fila');
SQL
  } | q | tail -1)"
}
estado() { q -c "select c.estado || '|' || (select count(*) from public.programaciones_quirofano p where p.cirugia_id = c.id and p.liberada_en is null) from public.cirugias c where c.id = '$C'"; }
espera_a() { for _ in $(seq 100); do [[ "$(q -c "select count(*) from pg_stat_activity where application_name = '$CORRIDA' and query ~ 'pg_sleep'")" == 1 ]] && return; sleep 0.05; done; }

# El egreso y el «Deshacer» de verdad de Piso (1376), con la llamada a Quirófano. La otra persona llega cuando Piso ya tiene
# apartado el internamiento (y, al deshacer, el paciente), con los mismos candados que toman esas funciones.
q -f "$(dirname "$0")/lib/egreso_de_piso.sql" >/dev/null
EGRESO="select app.prueba_egresar('%E%', 'traslado', 'propios_medios', p_pendientes => 'no_aplican', p_destino => 'Unidad ficticia', p_clave => gen_random_uuid()) is null; commit;"
DESHACE="select (app.prueba_deshacer('%E%')).id is null; select current_setting('prueba.regreso')::jsonb #>> '{cirugias,0,resultado}'; commit;"
APARTA="select 1 from public.estancias where id = '%E%' for update;"
a_la_vez() { # <lo de Piso> <cuenta> <lo de la otra persona>
  local aparta="$APARTA"
  [[ "$1" != "$DESHACE" ]] || aparta="select 1 from public.estancias where id = '%E%' for no key update; select 1 from public.pacientes where id = (select paciente_id from public.estancias where id = '%E%') for no key update;"
  { soy "$CA"; echo "begin; ${aparta//%E%/$E} select pg_sleep(1.2);"; echo "${1//%E%/$E}"; } \
    | PGAPPNAME="$CORRIDA" lee >"$TMP/piso" &
  espera_a
  como "$2" "$3" >"$TMP/otra"
  wait
}
revisa() { # <nombre> <estado que debe quedar> <lo que debe contestarse a la otra persona>
  if grep -q 40P01 "$TMP/piso" "$TMP/otra"; then falla "$1: se trabaron (40P01)"
  elif [[ "$(<"$TMP/piso")" == RECHAZO* || "$(estado)" != "$2" ]] || ! grep -qE "$3" "$TMP/otra"; then
    falla "$1: piso «$(<"$TMP/piso")», otra «$(cut -c1-160 "$TMP/otra")», quedó $(estado)"
  else bien "$1"; fi
}
CIERRE="{\"fue_la_planeada\":true,\"complicaciones\":false,\"sangrado_ml\":50,\"mayor\":true,\"herida\":\"limpia\",\"material\":[],\"sale\":\"alta\",\"cirujano_id\":\"$BETO\",\"entrada\":\"$(date -u -d '-3 hours' +%FT%TZ)\",\"salida\":\"$(date -u -d '-1 hour' +%FT%TZ)\"}"

echo "a) gana el egreso"
programado "$PROPIA" "$HOY" 1
a_la_vez "$EGRESO" "$CB" "app.fn_cerrar_cirugia('$C', '$CIERRE', 'mano', gen_random_uuid())"
revisa "cerrar" "suspendida|0" "Ana Ficticia ya la registró como suspendida"
programado "$PROPIA" "$HOY" 1
a_la_vez "$EGRESO" "$CB" "app.fn_suspender('$C', 'suspendida', 'falta_insumos')"
revisa "suspender" "suspendida|0" "Ana Ficticia ya la registró como suspendida"
programado "$PROPIA" "$D" 1
a_la_vez "$EGRESO" "$CB" "app.fn_ms_mover('$P', null, '$PROPIA', '$D'::date + 1, 'matutino', 1::smallint)"
revisa "mover en Mi servicio" "suspendida|0" "liberada|ya no está programada"
programado "$PROPIA" "$D" 1
a_la_vez "$EGRESO" "$CB" "app.fn_ms_desprogramar('$P')"
revisa "quitar la fecha en Mi servicio" "suspendida|0" "ya no está programada"
programado "$PROPIA" "$D" 1
a_la_vez "$EGRESO" "$CB" "app.fn_ms_programar('estancia', '$E', '$PROPIA', '$D', 'matutino', 2::smallint)"
revisa "programar en ese turno" "suspendida|0" "Paciente no encontrado en el censo|Todavía no está listo"
programado "$SALA" "$D" 1
a_la_vez "$EGRESO" "$CB" "app.fn_mesa_mover('$P', null, '$SALA', '$D'::date + 1, 'matutino', 1::smallint)"
revisa "mover en la mesa" "suspendida|0" "ya no está en la mesa"
programado "$SALA" "$D" 1
a_la_vez "$EGRESO" "$CB" "app.fn_mesa_liberar('$P')"
revisa "liberar en la mesa" "suspendida|0" "ya no está en la mesa"
programado "$SALA" "$D" 1
a_la_vez "$EGRESO" "$CB" "app.fn_mesa_apartar('estancia', '$E', '$SALA', '$D', 'matutino', 2::smallint)"
revisa "apartar en la mesa" "suspendida|0" "RECHAZO"
programado "$SALA" "$D" 1
SOL="$(q -c "update public.programaciones_quirofano set autorizacion = 'por_autorizar' where id = '$P';
  insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, programacion_id, servicio_hospital_id, propuesta, solicitada_por, mesa)
  values ('$U', '$S', '$CICLO', 'liberar', '$P', '$TYO', '{}', '$ANA', true) returning id")"
a_la_vez "$EGRESO" "$CB" "app.fn_mesa_autorizar('$SOL', true)"
revisa "autorizar en la mesa" "suspendida|0" "La cirugía se suspendió: ya no hay nada que autorizar"
for con in ms viejo; do
  programado "$PROPIA" "$D" 1
  como "$CB" "app.fn_suspender('$C', 'suspendida', 'falta_insumos')" >/dev/null
  if [[ $con == ms ]]; then otra="app.fn_ms_reprogramar('$C', '$PROPIA', '$D', 'matutino', 1::smallint)"
  else otra="app.fn_reprogramar('$C', '$PROPIA', '${D}T14:00:00Z', 60)"; fi
  a_la_vez "$EGRESO" "$CB" "$otra"
  revisa "reprogramar la que ya estaba suspendida ($con)" "suspendida|0" "El paciente ya egresó"
  [[ "$(q -c "select count(*) = 1 and bool_and(salida_estancia_id = '$E' and resuelta_en is null) from public.cirugia_suspensiones where cirugia_id = '$C'")" == t ]] \
    && bien "sale de la lista, contada una vez" || falla "su registro cambió"
  a_la_vez "$DESHACE" "$CB" "$otra"
  if grep -q 40P01 "$TMP/piso" "$TMP/otra"; then falla "deshacer y reprogramarla ($con): se trabaron (40P01)"; else bien "deshacer y reprogramarla a la vez ($con)"; fi
done

echo "b) gana la otra persona"
programado "$PROPIA" "$D" 1
{ soy "$CB"; echo "begin; select 1 from (select app.fn_ms_mover('$P', null, '$PROPIA', '$D'::date + 1, 'matutino', 1::smallint)) x; select pg_sleep(1.2); commit;"; } \
  | PGAPPNAME="$CORRIDA" lee >"$TMP/otra" &
espera_a
{ soy "$CA"; echo "begin; select 1 from public.estancias where id = '$E' for update; ${EGRESO//%E%/$E}"; } | lee >"$TMP/piso"
wait
revisa "el egreso quita la que se acaba de mover" "suspendida|0" "."
[[ "$(q -c "select fecha = '$D'::date + 1 from public.programaciones_quirofano where id = '$P'")" == t ]] && bien "de su lugar nuevo" || falla "no era su lugar nuevo"

echo "c) deshacer el egreso"
programado "$PROPIA" "$D" 1
{ soy "$CA"; echo "begin; select 1 from public.estancias where id = '$E' for update; ${EGRESO//%E%/$E}"; } | lee >/dev/null
a_la_vez "$DESHACE" "$CB" "app.fn_ms_programar('estancia', '$E', '$PROPIA', '$D', 'matutino', 2::smallint)"
revisa "deshacer y programarlo a la vez" "programada|1" "RECHAZO"
{ soy "$CA"; echo "begin; select 1 from public.estancias where id = '$E' for update; ${EGRESO//%E%/$E}"; } | lee >/dev/null
EXT="$(q -c "with p as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo) values ('$U', '$S', '9801369999', '1M1990OR', 'Externa Ficticia') returning id)
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
  select '$U', '$S', id, 'externa', '47.09', 'De prueba', 'S72.0', 'Fractura ficticia' from p returning id")"
a_la_vez "$DESHACE" "$CB" "app.fn_ms_programar('cirugia', '$EXT', '$PROPIA', '$D', 'matutino', 1::smallint)"
VIVAS="$(q -c "select count(*) from public.programaciones_quirofano where sala_id = '$PROPIA' and fecha = '$D' and turno = 'matutino' and espacio = 1 and liberada_en is null")"
if grep -q 40P01 "$TMP/piso" "$TMP/otra"; then falla "otra persona ocupa el lugar: se trabaron (40P01)"
elif [[ "$VIVAS" == 1 && "$(<"$TMP/piso")" =~ ^(en_su_lugar|por_programar|COMMIT|)$ ]]; then bien "otra persona ocupa el lugar a la vez: queda una sola"
else falla "otra persona ocupa el lugar: quedaron $VIVAS; $(<"$TMP/piso"); $(<"$TMP/otra")"; fi

echo "d) gana el egreso, con lo visto y encendido"
q -c "select app.proteger_guardados('$S', 'quirofano', true)" >/dev/null
D="$(q -c "select '$D'::date + 1")"  # en el turno de antes se quedó la que ocupó el lugar
visto() { q -c "select app.programacion_vista(p) - 'tiempo' from public.programaciones_quirofano p where id = '$P'"; }
encendido() { # <nombre> <sala> <lo de la otra persona, con %V%: lo que veía>
  programado "$2" "$D" 1
  local otra="${3//%V%/$(visto)}"
  otra="${otra//%P%/$P}"
  a_la_vez "$EGRESO" "$CB" "${otra//%E%/$E}"
  revisa "$1" "suspendida|0" "RECHAZO"
}
M="'$D'::date + 1, 'matutino', 1::smallint"
encendido "mover en Mi servicio" "$PROPIA" "app.fn_ms_mover('%P%', null, '$PROPIA', $M, p_visto => '%V%')"
encendido "tiempo en Mi servicio" "$PROPIA" "app.fn_ms_duracion('%P%', null, 60, '{\"tiempo\": 90}')"
encendido "quitar la fecha en Mi servicio" "$PROPIA" "app.fn_ms_desprogramar('%P%', null, '%V%')"
encendido "programar en Mi servicio" "$PROPIA" "app.fn_ms_programar('estancia', '%E%', '$PROPIA', $M, p_visto => '{\"lugar\": null}')"
encendido "acomodar el turno" "$PROPIA" "app.fn_ms_ordenar_turno('$PROPIA', '$D', 'matutino', '[{\"id\": \"%P%\", \"arrastrada\": true}]', null, '{\"orden\": [\"%P%\"]}')"
encendido "mover en la mesa" "$SALA" "app.fn_mesa_mover('%P%', null, '$SALA', $M, p_visto => '%V%')"
encendido "tiempo en la mesa" "$SALA" "app.fn_mesa_duracion('%P%', null, 60, false, '{\"tiempo\": 90}')"
encendido "regresar a la cola en la mesa" "$SALA" "app.fn_mesa_liberar('%P%', null, '%V%')"
encendido "apartar en la mesa" "$SALA" "app.fn_mesa_apartar('estancia', '%E%', '$SALA', $M, p_visto => '{\"lugar\": null}')"
encendido "proponer espacios" "$SALA" "app.fn_mesa_apartar_lote(jsonb_build_array(jsonb_build_object('ref_tipo', 'estancia', 'ref_id', '%E%', 'sala_id', '$SALA', 'fecha', '$D'::date + 1, 'turno', 'matutino', 'espacio', 1, 'duracion_min', 60, 'visto', '{\"lugar\": null}'::jsonb)))"

echo "e) «Deshacer» de Quirófano después de un egreso"
egresa() { { soy "$CA"; echo "begin; select 1 from public.estancias where id = '$E' for update; ${EGRESO//%E%/$E}"; } | lee >"$TMP/piso"; }
no_regresa() { # <nombre> <lo que manda «Deshacer»> [cómo debe quedar]
  como "$CB" "$2" >"$TMP/otra"
  revisa "$1" "${3:-suspendida|0}" "RECHAZO"
}
dejo() { q -c "select '$R'::jsonb -> '$1'"; }
programado "$PROPIA" "$D" 1
R="$(como "$CB" "app.fn_ms_mover('$P', null, '$PROPIA', $M, p_visto => '$(visto)')")"
egresa
no_regresa "deshacer un movimiento" "app.fn_ms_mover('$P', null, '$PROPIA', '$D', 'matutino', 1::smallint, p_visto => '$(dejo quedo)', p_deshacer => '$(dejo antes)')"
programado "$PROPIA" "$D" 1
R="$(como "$CB" "app.fn_ms_desprogramar('$P', null, '$(visto)')")"
egresa
no_regresa "deshacer «A la cola»" "app.fn_ms_programar('cirugia', '$C', '$PROPIA', '$D', 'matutino', 1::smallint, p_visto => '{\"lugar\": null}', p_deshacer => '$(dejo antes)')" "cancelada|0"
programado "$PROPIA" "$D" 1
egresa
no_regresa "reprogramarla" "app.fn_ms_reprogramar('$C', '$PROPIA', $M, p_visto => '{\"lugar\": null}')"
# Aunque alguna quedara resuelta, quitarle la fecha no la vuelve a dejar suspendida por aquel egreso.
programado "$PROPIA" "$D" 1
SUSP="$(q -c "insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, causa, registrada_por, via, egreso_estancia_id, resuelta_en, reprogramada_en_id)
  values ('$U', '$S', '$C', '$P', 'suspendida', 'egreso_traslado', '$ANA', 'mano', '$E', now(), '$P') returning id")"
echo >"$TMP/piso"
no_regresa "volver a la suspensión de un egreso" "app.fn_ms_desprogramar('$P', null, '$(visto)', p_deshacer => '{\"lugar\": null, \"suspension_id\": \"$SUSP\"}')" "programada|1"

echo "f) registro por error"
limpia() { q -c "update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'anulada' where unidad_id = '$U' and liberada_en is null"; }
# Lo que hará Piso: retirar o regresar al censo y llamar a Quirófano, en un solo guardado.
q <<'SQL'
create function app.prueba_retirar(p uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.fn_retirar_por_error(p, 'De prueba');
  return app.egreso_quitar_cirugias(p, 'registro_error');
end $$;
create function app.prueba_restituir(p uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.fn_restituir_estancia(p);
  return app.egreso_regresar_cirugias(p);
end $$;
grant execute on function app.prueba_retirar(uuid), app.prueba_restituir(uuid) to authenticated;
SQL
RETIRA="select app.prueba_retirar('%E%') is null; commit;"
RESTITUYE="select app.prueba_restituir('%E%') is null; commit;"
ligada() { q -c "select coalesce(estancia_id = '$E', false) from public.cirugias where id = '$C'"; }
limpia; programado "$PROPIA" "$D" 1
a_la_vez "$RETIRA" "$CB" "app.fn_ms_mover('$P', null, '$PROPIA', $M, p_visto => '$(visto)')"
revisa "mover la que se pidió dentro del ingreso" "cancelada|0" "RECHAZO"
limpia; programado "$PROPIA" "$D" 1
q -c "update public.cirugias set origen = 'externa' where id = '$C'"
a_la_vez "$RETIRA" "$CB" "app.fn_ms_mover('$P', null, '$PROPIA', $M, p_visto => '$(visto)')"
revisa "mover la de consulta externa: se separa y se mueve" "programada|1" "lugar|version|fecha|programacion"
[[ "$(ligada)" == f && "$(q -c "select fecha = '$D'::date + 1 from public.programaciones_quirofano where id = '$P'")" == t ]] \
  && bien "suelta y en su fecha nueva" || falla "ligada: $(ligada)"
a_la_vez "$RESTITUYE" "$CB" "app.fn_ms_mover('$P', null, '$PROPIA', '$D'::date + 2, 'matutino', 1::smallint, p_visto => '$(visto)')"
revisa "regresar al censo a la vez que otra persona la mueve" "programada|1" "lugar|version|fecha|programacion"
[[ "$(ligada)" == t && "$(q -c "select fecha = '$D'::date + 2 from public.programaciones_quirofano where id = '$P'")" == t ]] \
  && bien "ligada otra vez, con la fecha que le pusieron" || falla "ligada: $(ligada)"
[[ "$(q -c "select fecha_cirugia = '$D'::date + 2 from public.cirugia_preparacion where cirugia_id = '$C'")" == t ]] \
  && bien "su preparación es del día nuevo" || falla "su preparación quedó en otro día"
limpia; programado "$PROPIA" "$D" 1
q -c "update public.cirugias set origen = 'externa' where id = '$C'"
a_la_vez "$RETIRA" "$CB" "app.fn_suspender('$C', 'suspendida', 'falta_insumos')"
revisa "suspender la de consulta externa" "suspendida|0" "."
[[ "$(ligada)" == f ]] && bien "suelta, en «Suspendidas»" || falla "siguió ligada"

exit $fallas
