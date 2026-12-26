#!/usr/bin/env bash
# 1352 cuando ya había unidades con una zona fuera de la lista: la migración termina y avisa cuántas son; la regla vale
# para las nuevas y para quien cambie la zona, y las de antes siguen guardando sus demás datos hasta corregirla.
# Uso: BD_LOCAL=<base> supabase/tests/1352_zona_de_antes.sh   (la base ya con migraciones)
# Quita la 1352 y la vuelve a aplicar en una transacción que se deshace: la base queda igual. Todo inventado.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

SALIDA="$(mktemp)"
trap 'rm -f "$SALIDA"' EXIT

# aplicar «alta de unidades de antes» «comprobaciones»: la salida de psql, con sus avisos, queda en SALIDA.
aplicar() {
  psql -X -q -At -v ON_ERROR_STOP=1 >"$SALIDA" 2>&1 <<SQL || { cat "$SALIDA"; exit 1; }
begin;
drop trigger if exists zona_de_mexico on public.unidades;
drop function app.unidad_zona_valida();
create temp table antes as select count(*) as n from public.unidades where not app.es_zona_de_mexico(zona_horaria);
drop function app.es_zona_de_mexico(text);
$1
\i supabase/migrations/1352_zona_valida.sql
$2
select 'antes:' || n from antes;
rollback;
SQL
}
falla() { echo "✗ $1"; cat "$SALIDA"; exit 1; }
previas() { sed -n 's/^antes://p' "$SALIDA"; }

aplicar "" ""
if [[ "$(previas)" == 0 ]] && grep -q WARNING "$SALIDA"; then falla "avisó sin unidades fuera de la lista"; fi

aplicar "
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000001480d1', 'Hospital de prueba D', 'America/Merida'),
  ('00000000-0000-0000-0000-0000001480d2', 'Hospital de prueba E', 'UTC'),
  ('00000000-0000-0000-0000-0000001480d3', 'Hospital de prueba F', 'America/New_York');" "
do \$\$
declare
  d2 constant uuid := '00000000-0000-0000-0000-0000001480d2';
begin
  assert (select zona_horaria from public.unidades where id = d2) = 'UTC', 'la migración no cambia la zona';
  update public.unidades set nombre = 'Hospital de prueba E2' where id = d2;
  update public.unidades set nombre = 'Hospital de prueba E3', zona_horaria = 'UTC' where id = d2;
  assert (select nombre from public.unidades where id = d2) = 'Hospital de prueba E3', 'sus demás datos se guardan';
  begin
    update public.unidades set zona_horaria = 'Etc/GMT+6' where id = d2;
    assert false, 'no pasa a otra fuera de la lista';
  exception when check_violation then null;
  end;
  begin
    insert into public.unidades (nombre, zona_horaria) values ('Hospital de prueba G', 'UTC');
    assert false, 'una nueva fuera de la lista se rechaza';
  exception when check_violation then null;
  end;
  insert into public.unidades (nombre, zona_horaria) values ('Hospital de prueba H', 'America/Tijuana');
  update public.unidades set zona_horaria = 'America/Cancun' where id = d2;
  begin
    update public.unidades set zona_horaria = 'UTC' where id = d2;
    assert false, 'ya corregida, no regresa';
  exception when check_violation then null;
  end;
end \$\$;"
grep -q "WARNING: .*lista de México: $(($(previas) + 2))\\." "$SALIDA" || falla "no avisó cuántas unidades hay que corregir"
grep -q "HINT: .*Corrige la zona" "$SALIDA" || falla "no dijo qué hacer"
if grep -q "Hospital de prueba" "$SALIDA"; then falla "el aviso nombra hospitales"; fi
echo "✓ la 1352 termina, avisa y deja la regla para lo nuevo"
