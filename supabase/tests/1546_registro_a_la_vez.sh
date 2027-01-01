#!/usr/bin/env bash
# 1546: un guardado que empezó antes y terminó después no se pierde; el que se deshizo no aparece. Conexiones de verdad, en dos hospitales.
# Uso: BD_LOCAL=<base> supabase/tests/1546_registro_a_la_vez.sh   (la base ya con migraciones)
# Unidades propias de ids al azar, que se borran al terminar. Todo inventado.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA_A ANA_B TEL_A TEL_B <<<"$(q -c "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 8)")"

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
  q -c "delete from auth.users where id in ('$TEL_A', '$TEL_B')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital a la vez A'), ('$UB', 'Hospital a la vez B');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into auth.users (id, is_anonymous) values ('$TEL_A', true), ('$TEL_B', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$ANA_A', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$ANA_B', '$UB', '$SB', 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) select id, unidad_id, servicio_id, 'R2' from public.personal where id in ('$ANA_A', '$ANA_B');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, origen, recordado)
  values ('$TEL_A', '$SA', '$UA', 'personal', '$ANA_A', true, 'codigo', true), ('$TEL_B', '$SB', '$UB', 'personal', '$ANA_B', true, 'codigo', true);
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en) values ('$TEL_A', now(), now()), ('$TEL_B', now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now();
commit;
SQL

pregunta() { # sesión, cursor · como la API: en una transacción de solo lectura
  q <<SQL
begin read only;
select set_config('request.jwt.claim.sub', '$1', true), set_config('request.jwt.claims', '{"sub": "$1"}', true) \g /dev/null
set local role authenticated;
select (c ->> 'cursor') || ' ' || case when (c ->> 'completa')::boolean then 'todo' else coalesce((select string_agg(right(x ->> 'sujeto', 2), ',' order by x ->> 'sujeto') from jsonb_array_elements(c -> 'cambios') x), 'nada') end
  from app.cambios_desde(nullif('${2:-}', '')) c;
commit;
SQL
}
id() { printf '00000000-0000-4000-8000-0000000000%s' "$1"; }
anota() { echo "select app.anotar('$1', '$2', 'paciente', '$(id "$3")') \\g /dev/null"; }

uno() { # hospital unidad servicio sesión · y la sesión del vecino
  local h="$1" u="$2" s="$3" yo="$4" vecina="$5" c0 c1 c2 v0 dijo
  read -r c0 _ <<<"$(pregunta "$yo")"
  read -r v0 _ <<<"$(pregunta "$vecina")"

  # El primero anota, con sus puntos de retorno (más de los 64 que la foto de la base guarda), y se queda abierto.
  coproc PRIMERO { q 2>&1; }
  local sale="${PRIMERO[0]}" entra="${PRIMERO[1]}" pid="$PRIMERO_PID"
  { echo "begin;"; for i in $(seq 70); do echo "savepoint p$i;"; done; anota "$u" "$s" 11; echo "savepoint malo;"; anota "$u" "$s" 19; echo "rollback to malo;"; echo "select 'anotado';"; } >&"$entra"
  read -r -t 20 dijo <&"$sale"; [[ "$dijo" == anotado ]] || { echo "  ✗ $h: $dijo"; fallas=1; }
  # El segundo empieza después y termina antes. Otro se arrepiente.
  { echo "begin;"; anota "$u" "$s" 22; echo "commit;"; } | q
  { echo "begin;"; anota "$u" "$s" 33; echo "rollback;"; } | q

  read -r c1 dijo <<<"$(pregunta "$yo" "$c0")"
  if [[ "$dijo" == 22 ]]; then echo "  ✓ $h: ve lo que ya terminó"; else echo "  ✗ $h: con el primero abierto dio «$dijo»"; fallas=1; fi
  echo "commit; select 'listo';" >&"$entra"
  read -r -t 20 dijo <&"$sale"
  eval "exec $entra>&-"; wait "$pid" || true
  read -r c2 dijo <<<"$(pregunta "$yo" "$c1")"
  if [[ "$dijo" == 11 ]]; then echo "  ✓ $h: el que empezó antes y terminó después no se pierde"; else echo "  ✗ $h: al terminar el primero dio «$dijo»"; fallas=1; fi
  read -r _ dijo <<<"$(pregunta "$yo" "$c2")"
  if [[ "$dijo" == nada ]]; then echo "  ✓ $h: y no se repite"; else echo "  ✗ $h: después dio «$dijo»"; fallas=1; fi
  read -r _ dijo <<<"$(pregunta "$yo" "$c0")"
  if [[ "$dijo" == 11,22 ]]; then echo "  ✓ $h: quien se quedó atrás ve los dos"; else echo "  ✗ $h: desde el principio dio «$dijo»"; fallas=1; fi
  read -r _ dijo <<<"$(pregunta "$vecina" "$v0")"
  if [[ "$dijo" == nada ]]; then echo "  ✓ $h: la vecina no ve nada"; else echo "  ✗ $h: la vecina vio «$dijo»"; fallas=1; fi

  # Dos anotan lo mismo a la vez: ninguno espera al otro.
  if { echo "set lock_timeout = '2s'; begin;"; anota "$u" "$s" 44; echo "\\! { echo \"set lock_timeout = '2s';\"; echo \"select app.anotar('$u', '$s', 'paciente', '$(id 44)')\"; } | psql -X -q -At -v ON_ERROR_STOP=1 >/dev/null || touch $TMP/espero"; echo "commit;"; } | q && [[ ! -e "$TMP/espero" ]]; then
    echo "  ✓ $h: dos anotan lo mismo sin esperarse"
  else
    echo "  ✗ $h: uno esperó al otro"; fallas=1
  fi

  # Muchos a la vez, con alguien que no deja de preguntar: al final tiene todos, cada uno una vez.
  read -r c1 _ <<<"$(pregunta "$yo")"
  : >"$TMP/vistos"
  local hijos=()
  for i in 1 2 3 4; do
    for n in $(seq 1 12); do { echo "begin;"; anota "$u" "$s" "$(printf '%x%x' "$((i + 9))" "$n")"; echo "select pg_sleep(random() * 0.03) \\g /dev/null"; echo "commit;"; }; done | q & hijos+=($!)
  done
  while :; do
    local vivos=0; for p in "${hijos[@]}"; do kill -0 "$p" 2>/dev/null && vivos=1; done
    read -r c1 dijo <<<"$(pregunta "$yo" "$c1")"; [[ "$dijo" == nada ]] || tr ',' '\n' <<<"$dijo" >>"$TMP/vistos"
    [[ "$vivos" == 0 ]] && break
  done
  wait "${hijos[@]}"
  if [[ "$(wc -l <"$TMP/vistos") $(sort -u "$TMP/vistos" | wc -l)" == "48 48" ]]; then echo "  ✓ $h: 48 guardados a la vez, todos y una sola vez"
  else echo "  ✗ $h: $(wc -l <"$TMP/vistos") vistos, $(sort -u "$TMP/vistos" | wc -l) distintos de 48"; fallas=1; fi
}
uno A "$UA" "$SA" "$TEL_A" "$TEL_B"
uno B "$UB" "$SB" "$TEL_B" "$TEL_A"
exit "$fallas"
