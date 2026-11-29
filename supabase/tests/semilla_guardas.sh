#!/usr/bin/env bash
# Guardas de la semilla de datos de prueba (F0-16): no corre sin la marca de scripts/bd-semilla.sh,
# ni contra un host remoto o un despliegue, ni sobre una base con pacientes reales.
# Uso: BD_LOCAL=<base> supabase/tests/semilla_guardas.sh   (la base ya con migraciones)
# No deja nada: lo que intenta se aborta y su transacción se pierde al desconectar.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
SEMILLA="$RAIZ/supabase/seed/semilla.sql"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

# espera_falla <descripción> <texto esperado> <comando...>
espera_falla() {
  local que="$1" texto="$2"
  shift 2
  if "$@" >"$TMP/salida" 2>&1; then
    falla "$que: debió fallar"
  elif grep -q -- "$texto" "$TMP/salida"; then
    bien "$que"
  else
    falla "$que: falló sin el mensaje esperado ($texto)"; cat "$TMP/salida"
  fi
}

antes="$(psql -X -At -c "select count(*) from auditoria.cambios")"

# 1. Sin la marca gestor.semilla=local (p. ej. alguien la pega en el editor SQL de staging)
espera_falla "sin marca no corre" "falta gestor.semilla=local" \
  psql -X -q -v ON_ERROR_STOP=1 --single-transaction -f "$SEMILLA"

# 2. Base con pacientes que no son de prueba
cat >"$TMP/real.sql" <<SQL
begin;
insert into public.unidades (id, nombre) values ('7e000000-0000-4000-8000-000000000001', 'Hospital General de Zona');
insert into public.servicios (id, unidad_id, nombre, clave)
  values ('7e000000-0000-4000-8000-000000000002', '7e000000-0000-4000-8000-000000000001', 'Ortopedia', 'ortopedia');
insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
  values ('7e000000-0000-4000-8000-000000000001', '7e000000-0000-4000-8000-000000000002', '1234567890', '1M1980OR', 'Persona Cualquiera');
select set_config('gestor.semilla', 'local', true);
\i $SEMILLA
SQL
espera_falla "base con pacientes reales no se toca" "pacientes fuera de las unidades de prueba" \
  psql -X -q -v ON_ERROR_STOP=1 -f "$TMP/real.sql"

# 3. El guion se niega antes de conectar
espera_falla "host remoto" "no es de esta máquina" \
  env PGHOST=db.proyecto.supabase.co "$RAIZ/scripts/bd-semilla.sh"
espera_falla "host de la red local" "no es de esta máquina" \
  env PGHOST=10.0.0.5 "$RAIZ/scripts/bd-semilla.sh"
espera_falla "despliegue de Vercel" "VERCEL_ENV" env VERCEL_ENV=preview "$RAIZ/scripts/bd-semilla.sh"
espera_falla "ENTORNO=produccion" "ENTORNO" env ENTORNO=produccion "$RAIZ/scripts/bd-semilla.sh"
espera_falla "DATABASE_URL a la nube" "DATABASE_URL" \
  env DATABASE_URL=postgresql://postgres@db.abc.supabase.co:5432/postgres "$RAIZ/scripts/bd-semilla.sh"

despues="$(psql -X -At -c "select count(*) from auditoria.cambios")"
if [[ "$antes" == "$despues" ]]; then bien "no dejó nada en la base"; else falla "dejó filas en la auditoría"; fi
exit $fallas
