#!/usr/bin/env bash
# Corre la demo de datos ficticios (supabase/demo/) contra una base.
#
#   scripts/demo.sh sembrar   siembra (o completa) la demo; idempotente
#   scripts/demo.sh mesa      siembra (o completa) SOLO la mesa de la colegiada; idempotente
#   scripts/demo.sh solicitudes  agrega SOLO las solicitudes de consulta externa que falten
#   scripts/demo.sh retirar   deja fuera de la vista lo sembrado (ver supabase/demo/retirar.sql)
#   scripts/demo.sh vaciar    borra TODOS los pacientes y lo que cuelga de ellos, en todas las
#                             unidades; conserva personal, camas, guardias y configuración (ver
#                             supabase/demo/vaciar-pacientes.sql). Luego borra por la API de Storage
#                             los objetos clínicos sin fila (con DEMO_STORAGE_URL y DEMO_STORAGE_CLAVE)
#   scripts/demo.sh simular   SOLO LOCAL: deja la base como staging (instalación + unas camas)
#   scripts/demo.sh lecturas  SOLO LOCAL: mide censo, Hoy en el piso, tablero y entrega como el jefe
#
# Entornos (DEMO_ENTORNO):
#   local    (por omisión) Postgres de esta máquina: BD_LOCAL (gestor_demo), PGHOST/PGPORT locales.
#            `npm run bd:demo` = reiniciar la base, simular staging y sembrar.
#   staging  solo desde el workflow «Migraciones a staging» (GitHub Actions, rama develop), con
#            DEMO_URL_BD (la URL del pooler que guarda `supabase link`) y PGPASSWORD (el secreto de
#            la base). Nunca desde una máquina: no hay forma de saltarse estas comprobaciones.
#
# Número de corrida: DEMO_CORRIDA, o el de supabase/demo/EJECUTAR (corrida=N).
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
ACCION="${1:-sembrar}"
ENTORNO="${DEMO_ENTORNO:-local}"

negar() { echo "✗ Demo rechazada: $*" >&2; exit 1; }

valor_control() { sed -n "s/^$1=//p" "$RAIZ/supabase/demo/EJECUTAR" | tr -d '[:space:]' | head -1; }
CORRIDA="${DEMO_CORRIDA:-$(valor_control corrida)}"

case "$ENTORNO" in
  local)
    export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
    export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
    export PGDATABASE="${BD_LOCAL:-gestor_demo}"
    case "$PGHOST" in
      localhost | 127.0.0.1 | ::1 | /*) ;;
      *) negar "el host '$PGHOST' no es de esta máquina (DEMO_ENTORNO=local)." ;;
    esac
    if [[ -n "${VERCEL_ENV:-}" || -n "${GITHUB_ACTIONS:-}" && -n "${DEMO_URL_BD:-}" ]]; then
      negar "esto parece un despliegue; usa DEMO_ENTORNO=staging desde el workflow."
    fi
    CONEXION=()
    ;;
  staging)
    [[ "${GITHUB_ACTIONS:-}" == "true" ]] || negar "staging solo desde GitHub Actions."
    [[ "${GITHUB_REF:-}" == "refs/heads/develop" ]] || negar "staging solo desde la rama develop (${GITHUB_REF:-sin rama})."
    [[ -n "${DEMO_URL_BD:-}" ]] || negar "falta DEMO_URL_BD (URL del pooler de staging)."
    [[ -n "${PGPASSWORD:-}" ]] || negar "falta PGPASSWORD."
    [[ "$DEMO_URL_BD" =~ ^postgres(ql)?://[^@/]+@[a-z0-9.-]+\.pooler\.supabase\.com: ]] ||
      negar "DEMO_URL_BD no es un pooler de Supabase."
    [[ "$ACCION" != "simular" ]] || negar "simular es solo local."
    CONEXION=("$DEMO_URL_BD")
    ;;
  *) negar "DEMO_ENTORNO debe ser local o staging." ;;
esac

[[ "$CORRIDA" =~ ^[1-9][0-9]?$ ]] || negar "número de corrida inválido ('$CORRIDA'): pon corrida=N (1 a 99) en supabase/demo/EJECUTAR."

sql() { psql -X -q -v ON_ERROR_STOP=1 "${CONEXION[@]}" "$@"; }

case "$ACCION" in
  simular)
    echo "→ Simulando la instalación de staging en $PGDATABASE"
    sql --single-transaction -f "$RAIZ/supabase/demo/simular-staging.sql" >/dev/null
    exit 0
    ;;
  lecturas)
    [[ "$ENTORNO" == "local" ]] || negar "lecturas es solo local."
    echo "→ Lecturas de las pantallas como el jefe (ms de la segunda llamada):"
    sql -At -f "$RAIZ/supabase/demo/lecturas.sql" | sed 's/^/    /'
    exit 0
    ;;
  sembrar) GUION="$RAIZ/supabase/demo/sembrar.sql" ;;
  mesa | solicitudes) GUION="$RAIZ/supabase/demo/mesa.sql" ;;
  retirar) GUION="$RAIZ/supabase/demo/retirar.sql" ;;
  vaciar) GUION="$RAIZ/supabase/demo/vaciar-pacientes.sql" ;;
  *) echo "uso: $0 sembrar|mesa|solicitudes|retirar|vaciar|simular|lecturas" >&2; exit 2 ;;
esac

# Objetos de los buckets clínicos que ya no tienen fila en public.archivos (tras vaciar: todos).
# Borrar la fila de storage.objects por SQL deja el archivo en el almacenamiento de Supabase: se
# borran por su API (DELETE /storage/v1/object/<bucket>, de 100 en 100) con la clave secreta, que
# el workflow pide con la CLI y nunca imprime. El bucket «identidad» (logos) no se toca. Sin
# credenciales: en local solo avisa; en staging falla (la base ya quedó vacía; repetir con otra
# corrida borra lo que falte). Idempotente.
CONSULTA_STORAGE="select o.bucket_id, o.name from storage.objects o
   where o.bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos')
     and not exists (select from public.archivos a where a.bucket = o.bucket_id and a.ruta = o.name)
   order by 1, 2"
vaciar_storage() {
  if [[ "$(sql -At -c "select to_regclass('storage.objects') is not null")" != "t" ]]; then
    echo "  (sin esquema storage: nada que borrar en Storage)"
    return 0
  fi
  local lista total bucket lote quedan
  lista="$(sql -At -F $'\t' -c "$CONSULTA_STORAGE")"
  if [[ -z "$lista" ]]; then
    echo "✓ Storage: ningún objeto clínico sin fila"
    return 0
  fi
  total="$(wc -l <<<"$lista" | tr -d ' ')"
  if [[ -z "${DEMO_STORAGE_URL:-}" || -z "${DEMO_STORAGE_CLAVE:-}" ]]; then
    echo "⚠ Storage: $total objetos clínicos sin fila; sin DEMO_STORAGE_URL/DEMO_STORAGE_CLAVE no se borran" >&2
    # Sin clave no es un fallo: en staging no se usa la clave de servicio; se limpian a mano.
    return 0
  fi
  for bucket in $(cut -f1 <<<"$lista" | sort -u); do
    # Lotes de 100 nombres como arreglo JSON (node lo arma: un nombre puede traer cualquier carácter).
    while IFS= read -r lote; do
      curl -fsS -o /dev/null -X DELETE "$DEMO_STORAGE_URL/storage/v1/object/$bucket" \
        -H "apikey: $DEMO_STORAGE_CLAVE" -H "Authorization: Bearer $DEMO_STORAGE_CLAVE" \
        -H "Content-Type: application/json" --data-binary "{\"prefixes\":$lote}" ||
        { echo "✗ Storage: no se pudo borrar en el bucket $bucket" >&2; return 1; }
    done < <(awk -F'\t' -v b="$bucket" '$1 == b { print $2 }' <<<"$lista" |
      node -e 'const l = require("fs").readFileSync(0, "utf8").split("\n").filter(Boolean);
               for (let i = 0; i < l.length; i += 100) console.log(JSON.stringify(l.slice(i, i + 100)));')
  done
  quedan="$(sql -At -c "select count(*) from ($CONSULTA_STORAGE) x")"
  [[ "$quedan" == "0" ]] || { echo "✗ Storage: quedan $quedan objetos clínicos sin fila" >&2; return 1; }
  echo "✓ Storage: $total objetos clínicos borrados por la API"
}

echo "→ Demo: $ACCION, corrida $CORRIDA ($ENTORNO)"
inicio=$(date +%s)
# Entorno y corrida van como variables de psql (no por PGOPTIONS: el pooler de Supabase no pasa
# parámetros de arranque); el guion las fija con set_config local al empezar. vaciar imprime sus
# conteos (antes → después, tabla por tabla) como avisos, que van al registro (stderr).
# DEMO_VACIAR_ESTRICTO=1 (pruebas locales): una tabla sin clasificar detiene el vaciado.
sql --single-transaction -v demo_entorno="$ENTORNO" -v demo_corrida="$CORRIDA" \
  -v vaciar_estricto="${DEMO_VACIAR_ESTRICTO:-0}" \
  -v solo_solicitudes="$([[ "$ACCION" == solicitudes ]] && echo 1 || echo 0)" -f "$GUION" >/dev/null
echo "  (transacción confirmada en $(($(date +%s) - inicio)) s)"

# Al confirmar se encadenó la auditoría (vaciar: se reencadenó): las cadenas deben estar íntegras.
# Y un resumen.
sql -At <<'SQL'
do $$
declare rota auditoria.ruptura; s uuid;
begin
  for s in select id from public.servicios loop
    rota := auditoria.verificar_cadena(s);
    if rota is not null then raise exception 'Cadena de auditoría rota: %', rota; end if;
  end loop;
  rota := auditoria.verificar_cadena(null);
  if rota is not null then raise exception 'Cadena global rota: %', rota; end if;
end $$;
select format('✓ auditoría íntegra · %s internados (%s de la demo) · ocupación %s de %s camas, %s en cama ajena · %s camas activas',
         count(*) filter (where e.egreso_en is null),
         count(*) filter (where e.egreso_en is null and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'),
         o.estancias_activas, o.camas_censables, o.en_cama_ajena,
         (select count(*) from public.camas where activa))
  from public.estancias e join public.pacientes p on p.id = e.paciente_id
  cross join lateral app.ocupacion_servicio(e.servicio_id) o
 group by o.estancias_activas, o.camas_censables, o.en_cama_ajena;
SQL

if [[ "$ACCION" == vaciar ]]; then
  # Esta línea en el registro del workflow confirma el vaciado (después de «auditoría íntegra»).
  sql -At -c "select format('✓ piso vacío · %s pacientes · %s estancias · %s pendientes · %s servicios · %s personas activas · %s camas activas · %s guardias activas',
    (select count(*) from public.pacientes), (select count(*) from public.estancias),
    (select count(*) from public.pendientes), (select count(*) from public.servicios),
    (select count(*) from public.personal where activo), (select count(*) from public.camas where activa),
    (select count(*) from public.guardias where activa))"
  vaciar_storage
fi
