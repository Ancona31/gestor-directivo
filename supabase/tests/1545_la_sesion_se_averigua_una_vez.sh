#!/usr/bin/env bash
# 1545: al leer, la sesión se averigua una vez por transacción, y nunca se contesta con la de otra persona, con la de otra petición ni con
# una que ya se bloqueó. Un guardado no recuerda nada. En dos hospitales, con persona, computadora del piso y jefe.
# Uso: BD_LOCAL=<base> supabase/tests/1545_la_sesion_se_averigua_una_vez.sh   (la base ya con migraciones)
# Va en un .sh porque solo se recuerda en transacciones que no han escrito: lo sembrado tiene que estar ya guardado.
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA_A BETO_A JEFE_A ANA_B BETO_B JEFE_B TEL_A TEL_B PISO_A PISO_B CTA_A CTA_B <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 16)")"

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
  q -c "delete from auth.users where id in ('$TEL_A', '$TEL_B', '$PISO_A', '$PISO_B', '$CTA_A', '$CTA_B')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital que lee A'), ('$UB', 'Hospital que lee B');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into auth.users (id, is_anonymous) values ('$TEL_A', true), ('$TEL_B', true), ('$PISO_A', true), ('$PISO_B', true), ('$CTA_A', false), ('$CTA_B', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$ANA_A', '$UA', '$SA', 'residente', 'Ana "Ficticia", (A)', null), ('$BETO_A', '$UA', '$SA', 'residente', 'Beto Ficticio', null),
  ('$JEFE_A', '$UA', '$SA', 'jefe', 'Jefa "Ficticia", \\ (A)', '$CTA_A'),
  ('$ANA_B', '$UB', '$SB', 'residente', 'Ana Vecina', null), ('$BETO_B', '$UB', '$SB', 'residente', 'Beto Vecino', null),
  ('$JEFE_B', '$UB', '$SB', 'jefe', 'Jefe Vecino', '$CTA_B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where servicio_id in ('$SA', '$SB') and tipo = 'residente';
select app.crear_enlace_piso('$SA'), app.crear_enlace_piso('$SB');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, enlace_id, recordado)
  select x.id, e.servicio_id, e.unidad_id, 'personal', x.persona, x.suyo, not x.suyo, case when x.suyo then 'codigo' else 'piso' end,
         case when not x.suyo then e.id end, x.suyo
    from (values ('$TEL_A'::uuid, '$SA'::uuid, '$ANA_A'::uuid, true), ('$TEL_B', '$SB', '$ANA_B', true),
                 ('$PISO_A', '$SA', '$BETO_A', false), ('$PISO_B', '$SB', '$BETO_B', false)) x (id, servicio, persona, suyo)
    join privado.enlaces_acceso e on e.servicio_id = x.servicio;
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
  select id, now(), now() from unnest(array['$TEL_A', '$TEL_B', '$PISO_A', '$PISO_B']::uuid[]) id
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now();
commit;
SQL

declare -A RES
for p in "$ANA_A" "$BETO_A" "$JEFE_A" "$ANA_B" "$BETO_B" "$JEFE_B"; do RES[$p]="$(q -c "select app.resumen_de_persona('$p')")"; done

# La petición de la cuenta $1, desde la pantalla de la persona $2 (o sin decirlo), como la arma la API.
de() {
  local cab='{\"host\": \"x\"}'
  [[ -n "${2:-}" ]] && cab="{\\\"x-persona-de-la-pestana\\\": \\\"${RES[$2]}\\\"}"
  echo "select set_config('request.jwt.claim.sub', '$1', true), set_config('request.jwt.claims', '{\"sub\": \"$1\", \"session_id\": \"$UA\"}', true),
               set_config('request.headers', '${cab//\\/}', true) \\g /dev/null"
}
LEER='begin read only;'
# Todo lo que la sesión contesta de sí misma.
QUIEN="select concat_ws('|', app.sesion()::text, app.jefe()::text, app.servicio_id(), app.unidad_id(), app.ambito(), app.es_jefe(), app.personal_actual(), app.personal_declarado());"
SERV="select coalesce(app.servicio_id()::text, 'nadie') || ' ' || coalesce(app.personal_actual()::text, 'nadie');"

es() { # qué, esperado, lo que dio
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: esperaba «$2» y dio «$3»"; fallas=1; fi
}

uno() { # hospital servicio teléfono ana piso beto cuenta jefe · y los del vecino
  local h="$1" serv="$2" tel="$3" ana="$4" piso="$5" beto="$6" cta="$7" jefe="$8" serv2="$9" tel2="${10}" ana2="${11}" cta2="${12}" jefe2="${13}" c leyo
  for c in "$tel" "$piso" "$cta"; do
    # Igual que preguntando cada vez (en una transacción que puede escribir), a la primera y a la segunda.
    leyo="$({ echo "$LEER"; de "$c"; echo "$QUIEN $QUIEN commit;"; } | q)"
    es "$h: leer contesta lo mismo que guardar" "$({ echo 'begin;'; de "$c"; echo "$QUIEN $QUIEN rollback;"; } | q)" "$leyo"
  done
  es "$h: el teléfono es de Ana" "$serv $ana" "$({ echo "$LEER"; de "$tel"; echo "$SERV commit;"; } | q)"

  # Se averigua una vez, aunque se pregunte mil.
  es "$h: una sola vez por lectura" "1" "$({ echo "set track_functions = 'all'; begin read only;"; de "$tel"
    echo "select count(*) from generate_series(1, 1000) g where app.servicio_id() is null or app.ambito() is null or g < 0 \\g /dev/null
          select coalesce(sum(calls), 0) from pg_stat_xact_user_functions where funcid = 'app.estado_de_sesion(public.sesiones_dispositivo)'::regprocedure; commit;"; } | q)"
  es "$h: un guardado pregunta cada vez" "t" "$({ echo "set track_functions = 'all'; begin;"; de "$tel"
    echo "select count(*) from generate_series(1, 10) g where app.servicio_id() is null or g < 0 \\g /dev/null
          select coalesce(sum(calls), 0) >= 10 from pg_stat_xact_user_functions where funcid = 'app.estado_de_sesion(public.sesiones_dispositivo)'::regprocedure; rollback;"; } | q)"

  # En la misma transacción pregunta otra cuenta, del otro hospital, y luego nadie: cada una lo suyo.
  es "$h: cada petición, lo suyo" "$serv $ana $serv2 $ana2 $serv $jefe $serv2 $jefe2 nadie nadie $serv $ana" "$({ echo "$LEER"
    for c in "$tel" "$tel2" "$cta" "$cta2"; do de "$c"; echo "$SERV"; done
    echo "select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true) \\g /dev/null"; echo "$SERV"
    de "$tel"; echo "$SERV commit;"; } | q | xargs)"

  # Ya contestada, la pantalla de otra persona se sigue rechazando.
  for c in "$tel $ana $beto" "$piso $beto $ana" "$cta $jefe $ana"; do
    set -- $c
    leyo="$({ echo "$LEER"; de "$1" "$2"; echo "$SERV"; de "$1" "$3"; echo "$SERV commit;"; } | q 2>&1 || true)"
    es "$h: la pantalla de otra persona" "$serv $2 rechazada" "$(head -1 <<<"$leyo") $(grep -q 'Tu sesión terminó' <<<"$leyo" && echo rechazada)"
  done

  # Guardando, el cambio de persona se ve en la siguiente pregunta; y también si la transacción deja de poder escribir.
  es "$h: guardando no se recuerda" "$serv $beto $serv $ana $serv $beto" "$({ echo 'begin;'; de "$piso"; echo "$SERV
    update public.sesiones_dispositivo set personal_declarado_id = '$ana' where id = '$piso'; $SERV
    savepoint a; set transaction read only; $SERV release a;
    update public.sesiones_dispositivo set personal_declarado_id = '$beto' where id = '$piso';
    set transaction read only; $SERV rollback;"; } | q | awk 'NR != 3' | xargs)"

  # Lo leído no pasa a la siguiente transacción de la misma conexión: la sesión se bloqueó entre una y otra.
  es "$h: se olvida al terminar" "$serv $ana nadie nadie" "$({ echo "$LEER"; de "$tel"; echo "$SERV commit;
    update privado.actividad_sesiones set bloqueada_en = now() + interval '1 minute' where sesion_id = '$tel';
    $LEER"; de "$tel"; echo "$SERV commit;"; } | q | xargs)"
  q -c "update privado.actividad_sesiones set bloqueada_en = null where sesion_id = '$tel'"
}
uno A "$SA" "$TEL_A" "$ANA_A" "$PISO_A" "$BETO_A" "$CTA_A" "$JEFE_A" "$SB" "$TEL_B" "$ANA_B" "$CTA_B" "$JEFE_B"
uno B "$SB" "$TEL_B" "$ANA_B" "$PISO_B" "$BETO_B" "$CTA_B" "$JEFE_B" "$SA" "$TEL_A" "$ANA_A" "$CTA_A" "$JEFE_A"

# Lo recordado solo lo escriben ellas, y ninguna función deja que quien llama diga qué ajuste se escribe.
es "solo app.sesion y app.jefe lo escriben" "" "$(q -c "select string_agg(oid::regprocedure::text, ', ') from pg_proc
  where prosrc ~ 'argus\.(sesion|jefe)' and oid not in ('app.sesion()'::regprocedure, 'app.jefe()'::regprocedure)")"
es "todo ajuste lleva el nombre escrito" "" "$(q -c "select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('app', 'privado', 'public') and p.prosrc ~ 'set_config\(\s*[^''[:space:]]'")"
exit "$fallas"
