#!/usr/bin/env bash
# 1532: en la computadora del piso entra otra persona mientras un guardado de la anterior ya corre en la base. No queda nada de él, ni a
# nombre de una ni de otra. Dos conexiones de verdad; en los dos hospitales.
# 1560: y si lo que corre es su «Terminar», no cierra lo de quien entró.
# Uso: BD_LOCAL=<base> supabase/tests/1532_cambio_de_persona_a_la_mitad.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA_A BETO_A ANA_B BETO_B PISO_A PISO_B <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 10)")"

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
  q -c "delete from auth.users where id in ('$PISO_A', '$PISO_B')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital a la mitad A'), ('$UB', 'Hospital a la mitad B');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into public.camas (unidad_id, servicio_id, identificador) values ('$UA', '$SA', 'M1'), ('$UB', '$SB', 'M1');
insert into auth.users (id, is_anonymous) values ('$PISO_A', true), ('$PISO_B', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$ANA_A', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$BETO_A', '$UA', '$SA', 'residente', 'Beto Ficticio'),
  ('$ANA_B', '$UB', '$SB', 'residente', 'Ana Vecina'), ('$BETO_B', '$UB', '$SB', 'residente', 'Beto Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where servicio_id in ('$SA', '$SB');
select app.crear_enlace_piso('$SA'), app.crear_enlace_piso('$SB');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, enlace_id)
  select x.id, e.servicio_id, e.unidad_id, 'personal', x.persona, false, true, 'piso', e.id
    from (values ('$PISO_A'::uuid, '$SA'::uuid, '$ANA_A'::uuid), ('$PISO_B', '$SB', '$ANA_B')) x (id, servicio, persona)
    join privado.enlaces_acceso e on e.servicio_id = x.servicio;
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en) values ('$PISO_A', now(), now()), ('$PISO_B', now(), now());
commit;
SQL

# La computadora del piso $1 con la pantalla de la persona $2.
como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false),
               set_config('request.headers', '{\"x-persona-de-la-pestana\": \"$(q -c "select app.resumen_de_persona('$2')")\"}', false) \\g /dev/null"
}
nota() { echo "select app.fn_actualizacion_diaria(p_estancia => '$1', p_valor => 'sigue_igual', p_nota => '$2', p_clave_idempotencia => gen_random_uuid())"; }

uno() { # hospital piso servicio ana beto
  local h="$1" piso="$2" servicio="$3" ana="$4" beto="$5" estancia i
  estancia="$({ como "$piso" "$ana"; echo "select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Ficticio',
    p_via_ingreso => 'urgencias', p_nss => '9900000001', p_agregado => '1M1980OR', p_diagnostico_cie10 => 'S82.6', p_diagnostico_texto => 'Fractura de tobillo',
    p_lado => 'izquierdo', p_cama => 'M1', p_requiere_protocolo => false, p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_tratamiento_requerido => 'Reducción') ->> 'estancia_id';"; } | q)"

  # Beto entra mientras el guardado de Ana espera al internamiento, que otra conexión tiene tomado.
  q >"$TMP/beto" 2>&1 <<SQL &
begin;
select id from public.estancias where id = '$estancia' for update;
update public.sesiones_dispositivo set personal_declarado_id = '$beto' where id = '$piso';
do \$\$ begin
  for i in 1..400 loop
    exit when exists (select from pg_stat_activity where application_name = 'mitad-$servicio' and wait_event_type = 'Lock');
    perform pg_sleep(0.02);
    perform pg_stat_clear_snapshot();
  end loop;
  assert exists (select from pg_stat_activity where application_name = 'mitad-$servicio' and wait_event_type = 'Lock'), 'el guardado no llegó a esperar';
end \$\$;
commit;
SQL
  local segundo=$!
  for i in $(seq 100); do
    [[ -n "$(q -c "select 1 from pg_locks l join pg_stat_activity a using (pid) where l.relation = 'public.estancias'::regclass and l.mode = 'RowShareLock' and a.query ~ 'mitad-$servicio'")" ]] && break
    sleep 0.05
  done
  local dijo
  dijo="$({ como "$piso" "$ana"; nota "$estancia" 'De Ana'; } | PGAPPNAME="mitad-$servicio" q 2>&1 || true)"
  wait "$segundo" || { echo "  ✗ $h: $(cat "$TMP/beto")"; fallas=1; }
  if [[ "$dijo" == *"Tu sesión terminó"* && "$(q -c "select count(*) from public.pendiente_actualizaciones where estancia_id = '$estancia'")" == 0 ]]; then
    echo "  ✓ $h: entró otra persona a la mitad y no quedó nada"
  else
    echo "  ✗ $h: $dijo"; fallas=1
  fi

  # Lo de Beto, en su pantalla, queda a su nombre.
  { como "$piso" "$beto"; nota "$estancia" 'De Beto'; } | q >/dev/null
  if [[ "$(q -c "select string_agg(texto || ' ' || (creado_por = '$beto'), ',') from public.pendiente_actualizaciones where estancia_id = '$estancia'")" == "De Beto true" ]]; then
    echo "  ✓ $h: lo de quien está queda a su nombre"
  else
    echo "  ✗ $h: lo de quien está"; fallas=1
  fi

  # Ana entra mientras el «Terminar» de Beto espera al equipo.
  q >"$TMP/ana" 2>&1 <<SQL &
begin;
update public.sesiones_dispositivo set personal_declarado_id = '$ana' where id = '$piso';
do \$\$ begin
  for i in 1..400 loop
    exit when exists (select from pg_stat_activity where application_name = 'termina-$servicio' and wait_event_type = 'Lock');
    perform pg_sleep(0.02);
    perform pg_stat_clear_snapshot();
  end loop;
  assert exists (select from pg_stat_activity where application_name = 'termina-$servicio' and wait_event_type = 'Lock'), 'no llegó a esperar';
end \$\$;
commit;
SQL
  segundo=$!
  for i in $(seq 100); do
    [[ -n "$(q -c "select 1 from pg_stat_activity where query ~ 'termina-$servicio' and pid <> pg_backend_pid() and wait_event = 'PgSleep'")" ]] && break
    sleep 0.05
  done
  dijo="$({ como "$piso" "$beto"; echo "select app.fn_bloquear_ahora()"; } | PGAPPNAME="termina-$servicio" q 2>&1 || true)"
  wait "$segundo" || { echo "  ✗ $h: $(cat "$TMP/ana")"; fallas=1; }
  if [[ "$(q -c "select (s.personal_declarado_id = '$ana') || ' ' || (a.bloqueada_en is null) || ' ' || (select count(*) from public.eventos_acceso e where e.sesion_id = s.id and e.tipo = 'terminar_piso')
      from public.sesiones_dispositivo s join privado.actividad_sesiones a on a.sesion_id = s.id where s.id = '$piso'")" == "true true 0" ]]; then
    echo "  ✓ $h: el «Terminar» atrasado no cierra lo de quien entró"
  else
    echo "  ✗ $h: el «Terminar» atrasado: $dijo"; fallas=1
  fi
}
uno A "$PISO_A" "$SA" "$ANA_A" "$BETO_A"
uno B "$PISO_B" "$SB" "$ANA_B" "$BETO_B"
exit "$fallas"
