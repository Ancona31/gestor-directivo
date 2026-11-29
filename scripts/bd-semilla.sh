#!/usr/bin/env bash
# Siembra los DATOS DE PRUEBA de supabase/seed/semilla.sql en una base LOCAL (F0-16).
#   scripts/bd-semilla.sh            Postgres local de pruebas (BD_LOCAL, como bd-local.sh)
#   scripts/bd-semilla.sh supabase   el Supabase local (127.0.0.1:54322, base postgres)
# Idempotente: correrla dos veces deja lo mismo. Al terminar verifica las cadenas de auditoría.
#
# Protección contra staging/producción (no hay forma de saltarla con una variable):
#   1. Solo hosts de esta máquina (localhost, 127.0.0.1, ::1 o un socket local). Staging y
#      producción viven en Supabase en la nube: cualquier otro host se rechaza.
#   2. Se niega si el entorno dice que es un despliegue (VERCEL_ENV, ENTORNO=staging|produccion)
#      o si hay una cadena de conexión a la nube en DATABASE_URL / SUPABASE_DB_URL.
#   3. La semilla misma exige gestor.semilla=local (solo lo fija este guion) y no corre si la
#      base tiene pacientes fuera de las unidades de prueba.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
SEMILLA="$RAIZ/supabase/seed/semilla.sql"

case "${1:-local}" in
  local)
    BD="${BD_LOCAL:-gestor_local}"
    export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
    ;;
  supabase)
    BD=postgres
    export PGHOST=127.0.0.1 PGPORT="${SUPABASE_BD_PUERTO:-54322}"
    ;;
  *) echo "uso: $0 [local|supabase]" >&2; exit 2 ;;
esac
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"

negar() { echo "✗ Semilla rechazada: $*" >&2; exit 1; }

case "$PGHOST" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) negar "el host '$PGHOST' no es de esta máquina (solo bases locales)." ;;
esac
if [[ -n "${VERCEL_ENV:-}" ]]; then negar "VERCEL_ENV=${VERCEL_ENV} indica un despliegue."; fi
case "${ENTORNO:-}" in
  staging | produccion | production) negar "ENTORNO=${ENTORNO}." ;;
esac
for variable in DATABASE_URL SUPABASE_DB_URL; do
  if [[ "${!variable:-}" =~ supabase\.(co|com) ]]; then
    negar "$variable apunta a Supabase en la nube."
  fi
done

sql() { psql -X -q -v ON_ERROR_STOP=1 -d "$BD" "$@"; }

echo "→ Sembrando datos de prueba en $BD ($PGHOST:$PGPORT)"
PGOPTIONS="${PGOPTIONS:-} -c gestor.semilla=local -c client_min_messages=warning" sql --single-transaction -f "$SEMILLA" >/dev/null

# Al confirmar se encadenó la auditoría: las dos cadenas que tocó la semilla deben estar íntegras.
sql -At <<'SQL'
do $$
declare
  rota auditoria.ruptura;
begin
  rota := auditoria.verificar_cadena('5e3d0000-0000-4000-8000-000000000101');
  if rota is not null then raise exception 'Cadena del servicio de prueba rota: %', rota; end if;
  rota := auditoria.verificar_cadena(null);
  if rota is not null then raise exception 'Cadena global rota: %', rota; end if;
end $$;
select format('✓ %s internados (%s), %s egresados, %s cirugías; auditoría íntegra',
         count(*) filter (where e.egreso_en is null),
         (select string_agg(format('%s %s', n, estado), ', ' order by estado)
            from (select estado, count(*) n from public.estancias
                   where servicio_id = '5e3d0000-0000-4000-8000-000000000101' and egreso_en is null
                   group by estado) x),
         count(*) filter (where e.egreso_en is not null),
         (select count(*) from public.cirugias where servicio_id = '5e3d0000-0000-4000-8000-000000000101'))
  from public.estancias e
 where e.servicio_id = '5e3d0000-0000-4000-8000-000000000101';
SQL

# Enlaces personales de prueba (0050), solo si se piden: ENLACES=1 npm run supabase:semilla.
# Cada corrida los regenera (el anterior de cada persona deja de servir) y los imprime una vez;
# la semilla en sí no crea enlaces, para seguir siendo idempotente y no guardar ningún token.
if [[ "${ENLACES:-0}" == 1 ]]; then
  BASE_ENLACES="${BASE_ENLACES:-http://127.0.0.1:3000}"
  echo "→ Enlaces personales de prueba (se muestran una sola vez):"
  sql -At -F '  →  ' -c "
    select p.nombre_completo, '${BASE_ENLACES}/e/' || app.crear_enlace_persona(p.id)
      from public.personal p
     where p.servicio_id = '5e3d0000-0000-4000-8000-000000000101' and p.activo and p.tipo <> 'jefe'
     order by p.tipo, p.nombre_completo"
fi
