#!/usr/bin/env bash
# Prueba real de concurrencia de app.tomar_mensajes: tres conexiones psql en paralelo,
# cada una toma un lote y RETIENE su transacción abierta 2 s antes de confirmar.
# Se comprueba que:
#   1. las tomas se traslaparon de verdad (cada toma terminó antes de que las otras
#      confirmaran), así que los candados estaban vivos mientras las demás tomaban;
#   2. ningún mensaje salió en dos lotes y entre todas tomaron todos;
#   3. ninguna sesión esperó el candado de otra (skip locked, no bloqueo).
# Uso: BD_LOCAL=gestor_msj scripts/bd-local.sh reiniciar && BD_LOCAL=gestor_msj supabase/tests/concurrencia_mensajes.sh
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
TMP="$(mktemp -d)"
UNIDAD='00000000-0000-0000-0000-00000000c0a1'
SERVICIO='00000000-0000-0000-0000-00000000c0b1'
TOTAL=25
SESIONES=3
LOTE=10

sql() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$BD" "$@"; }

limpiar() {
  sql -c "delete from public.mensajes_salientes where servicio_id = '$SERVICIO';
          delete from public.servicios where id = '$SERVICIO';
          delete from public.unidades where id = '$UNIDAD';" >/dev/null 2>&1 || true
  # Barrido de toda tabla con unidad_id y cero huérfanas (hallazgo 12: la lista de arriba no
  # conocía esperas_de_cama). Si queda algo, el guion falla.
  local barrido; barrido="$(mktemp)"
  if ! sql -v unidades="$UNIDAD" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$barrido")"
    rm -rf "$TMP" "$barrido"
    exit 1
  fi
  rm -f "$barrido"
  rm -rf "$TMP"
}
trap limpiar EXIT
limpiar; TMP="$(mktemp -d)"

sql >/dev/null <<SQL
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Unidad concurrencia');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Concurrencia', 'concurrencia');
select count(app.fn_encolar_mensaje('$SERVICIO', 'correo', 'proveedor', gen_random_uuid(),
  'prueba', jsonb_build_object('folio', 'C-' || i), 'concurrencia:' || i,
  'prueba' || i || '@proveedor.example.org'))
  from generate_series(1, $TOTAL) i;
SQL

sesion() {
  local n="$1"
  sql <<SQL >"$TMP/s$n.log"
begin;
select 'inicio ' || extract(epoch from clock_timestamp());
select 'id ' || id from app.tomar_mensajes($LOTE);
select 'toma_fin ' || extract(epoch from clock_timestamp());
select pg_sleep(2);
select 'commit ' || extract(epoch from clock_timestamp());
commit;
SQL
}

for n in $(seq 1 $SESIONES); do sesion "$n" & done
wait

fallas=0
falla() { echo "✗ $*"; fallas=1; }
valor() { grep "^$2 " "$TMP/s$1.log" | cut -d' ' -f2; }

for n in $(seq 1 $SESIONES); do
  echo "sesión $n: $(grep -c '^id ' "$TMP/s$n.log") mensajes, toma en $(echo "$(valor "$n" toma_fin) - $(valor "$n" inicio)" | bc) s"
done

# 1. Traslape: cada toma terminó antes del commit de todas las demás.
for a in $(seq 1 $SESIONES); do for b in $(seq 1 $SESIONES); do
  [ "$a" = "$b" ] && continue
  if [ "$(echo "$(valor "$a" toma_fin) < $(valor "$b" commit)" | bc)" != 1 ]; then
    falla "la sesión $a tomó después de que la $b confirmara: no hubo traslape"
  fi
done; done

# 2. Sin duplicados y completo.
cat "$TMP"/s*.log | grep '^id ' | sort >"$TMP/todos"
total=$(wc -l <"$TMP/todos"); unicos=$(sort -u "$TMP/todos" | wc -l)
[ "$total" = "$unicos" ] || falla "hay $((total - unicos)) mensajes tomados por dos sesiones"
[ "$unicos" = "$TOTAL" ] || falla "se tomaron $unicos de $TOTAL"

# 3. Nadie esperó el candado de otro (una espera duraría ~2 s).
for n in $(seq 1 $SESIONES); do
  if [ "$(echo "$(valor "$n" toma_fin) - $(valor "$n" inicio) > 1" | bc)" = 1 ]; then
    falla "la sesión $n esperó un candado"
  fi
done

enviando=$(sql -c "select count(*) from public.mensajes_salientes where servicio_id = '$SERVICIO' and estado = 'enviando'")
[ "$enviando" = "$TOTAL" ] || falla "quedaron $enviando en 'enviando', se esperaban $TOTAL"

if [ $fallas = 0 ]; then
  echo "✓ concurrencia: $SESIONES sesiones simultáneas, $unicos mensajes, ninguno repetido, sin esperas"
fi
exit $fallas
