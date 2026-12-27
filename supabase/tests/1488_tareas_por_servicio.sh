#!/usr/bin/env bash
# Toda tarea programada recorre los servicios (o las unidades) uno por uno y atrapa el error de cada uno: un dato malo en un
# hospital no detiene a los demás. Las tareas salen de las migraciones, donde se dan de alta. Las que faltan
# van contadas, sin nombre, porque el repositorio es público; el número solo baja. Cuáles son: PRUEBAS_LISTA=1 en tu máquina.
#   for s in select x.id from public.servicios x … loop  begin …  exception when others then raise warning …;  end;  end loop;
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"

FALTAN=2
# Las que 1488_tareas_en_un_servicio.sql no corre, porque no llaman a una función por servicio: tampoco puede subir.
SIN_CORRER=3

TAREAS="$(grep -rhoE "cron\.schedule\('[^']+', *'[^']+', *'[^']*app\.\w+" "$RAIZ/supabase/migrations" | grep -oE '\w+$' | sort -u | tr '\n' ' ')"
ALTAS="$(grep -rhE "(perform|select) cron\.schedule\(" "$RAIZ/supabase/migrations" | grep -vcE "cron\.schedule\('[^']+', *'[^']+', *'[^']*app\.\w+" || true)"
[[ "$ALTAS" == 0 ]] || { echo "✗ $ALTAS tarea(s) sin función app.*: ponla en una función para que esta prueba la revise."; exit 1; }

no_cumplen="$(psql -X -q -At -v ON_ERROR_STOP=1 -v tareas="$TAREAS" -d "$BD" <<'SQL'
select t.nombre from string_to_table(btrim(:'tareas'), ' ') t (nombre)
  left join pg_proc p on p.proname = t.nombre and p.pronamespace = 'app'::regnamespace
 where not coalesce(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g')
         ~ 'for (\w+) in select [^;]*from public\.(servicios|unidades|quirofano_unidad) [^;]* loop begin .* exception when others then .* end loop', false);
SQL
)"
[[ -n "${TAREAS// /}" ]] || { echo "✗ no se encontraron las tareas en las migraciones"; exit 1; }
son="$(grep -c . <<<"$no_cumplen" || true)"
[[ -z "${PRUEBAS_LISTA:-}" ]] || echo "$no_cumplen"
if ((son > FALTAN)); then
  echo "✗ Una tarea nueva no va servicio por servicio atrapando el error de cada uno (eran $FALTAN, son $son)."
  exit 1
elif ((son < FALTAN)); then
  echo "✗ Ya faltan menos: baja FALTAN a $son en esta prueba."
  exit 1
fi

sin_correr="$(psql -X -q -At -v ON_ERROR_STOP=1 -v tareas="$TAREAS" -v lib="$RAIZ/supabase/tests/lib/tareas_por_servicio.sql" -d "$BD" <<'SQL'
begin;
\i :lib
select t.nombre from string_to_table(btrim(:'tareas'), ' ') t (nombre)
 where not exists (select from tareas x where x.tarea = t.nombre);
rollback;
SQL
)"
son="$(grep -c . <<<"$sin_correr" || true)"
[[ -z "${PRUEBAS_LISTA:-}" ]] || printf 'Sin correr:\n%s\n' "$sin_correr"
if ((son > SIN_CORRER)); then
  echo "✗ 1488_tareas_en_un_servicio.sql no corre una tarea nueva: pon su trabajo en una función que reciba el servicio (eran $SIN_CORRER, son $son)."
  exit 1
elif ((son < SIN_CORRER)); then
  echo "✗ Ya son menos las que no corre: baja SIN_CORRER a $son en esta prueba."
  exit 1
fi
