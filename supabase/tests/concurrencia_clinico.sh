#!/usr/bin/env bash
# Concurrencia real del ingreso al censo (0013): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_clinico.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores).
#
#   a) dos ingresos del mismo paciente (claves distintas) traslapados: una sola estancia.
#   b) ráfaga de 6 ingresos simultáneos del mismo NSS desde dos dispositivos: una estancia, una persona.
#   c) doble envío simultáneo con la misma clave de un paciente sin NSS (excepción del jefe):
#      una estancia, una persona.
#   Con la auditoría activa (encadenado con candado por servicio al confirmar):
#   d) ingresos cruzados entre dos servicios de la unidad, cada uno sobre la persona registrada
#      por el otro: sin bloqueos mutuos (antes de 0014 se trababan al encadenar en dos cadenas).
#   e) ráfaga en un servicio con 6 conexiones: ingreso, cambio de estado, egreso, deshacer y
#      egreso, dos de ellas sobre la misma persona: sin bloqueos mutuos (antes de 0014,
#      deshacer y reingreso tomaban persona y estancia en orden opuesto), una estancia activa
#      por persona como máximo y cadenas íntegras.
#   f) rol de médico tratante (0016): 9 ingresos simultáneos con 3 médicos de base → 3 cada uno
#      (nadie repite ni se salta); con uno ausente hoy, 12 ingresos → 6 y 6 a los otros dos.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
q_tolerante() { psql -X -q -At "$@" 2>&1 || true; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

uuid() { q -c "select gen_random_uuid()"; }
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; SERVICIO2="$(uuid)"
D=(); for _ in 1 2 3 4 5 6 7; do D+=("$(uuid)"); done
D1="${D[0]}"; D2="${D[1]}"; JEFE="$(uuid)"; PJEFE="$(uuid)"
M=(); for _ in 1 2 3; do M+=("$(uuid)"); done
RES1="$(uuid)"; RES2="$(uuid)"
CICLOS="${CLINICO_CICLOS:-120}"
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.estancia_egresos_deshechos where unidad_id = '$UNIDAD';
delete from public.estancia_estados where unidad_id = '$UNIDAD';
delete from public.estancias where unidad_id = '$UNIDAD';
delete from public.pacientes where unidad_id = '$UNIDAD';
delete from public.ausentismos where unidad_id = '$UNIDAD';
delete from public.rol_tratante where unidad_id = '$UNIDAD';
delete from public.sesiones_dispositivo where unidad_id = '$UNIDAD';
delete from public.medicos_base where unidad_id = '$UNIDAD';
delete from public.residentes where unidad_id = '$UNIDAD';
delete from public.personal where unidad_id = '$UNIDAD';
delete from privado.enlaces_acceso where unidad_id = '$UNIDAD';
delete from public.servicios where unidad_id = '$UNIDAD';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '${D[4]}', '${D[5]}', '${D[6]}', '$JEFE');
-- Solo las cadenas propias: la fila de la unidad vive en la cadena global, compartida con
-- todo lo demás; borrarla deja un hueco que verificar_cadena(null) delata como "hueco".
delete from auditoria.cambios where cadena_id in ('$SERVICIO', '$SERVICIO2');
delete from auditoria.cadenas where cadena_id in ('$SERVICIO', '$SERVICIO2');
SQL
  # Barrido de toda tabla con unidad_id y cero huérfanas (hallazgo 12: la lista de arriba no
  # conocía esperas_de_cama). Si queda algo, el guion falla.
  local barrido; barrido="$(mktemp)"
  if ! q -v unidades="$UNIDAD" -f "$(dirname "$0")/lib/barrer_unidades.sql" >/dev/null 2>"$barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$barrido")"
    rm -rf "$TMP" "$barrido"
    exit 1
  fi
  rm -f "$barrido"
  rm -rf "$TMP"
}
trap limpiar EXIT

q <<SQL >/dev/null
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia clínica');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SERVICIO', '$UNIDAD', 'Ortopedia concurrencia', 'conc-$CORRIDA'),
  ('$SERVICIO2', '$UNIDAD', 'Cirugía concurrencia', 'conc2-$CORRIDA');
insert into auth.users (id, is_anonymous)
  select unnest(array['${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}', '${D[4]}', '${D[5]}', '${D[6]}']::uuid[]), true;
insert into auth.users (id, is_anonymous) values ('$JEFE', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$PJEFE', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Concurrencia', '$JEFE');
SQL
# Seis computadoras del piso canjean el mismo enlace de SERVICIO; una, el de SERVICIO2.
TOKEN="$(q -c "select app.crear_enlace_piso('$SERVICIO')")"
for i in 0 1 2 3 4 5; do
  q -c "select (app.canjear_enlace('$TOKEN', '${D[$i]}', 'concurrencia', null)).id" >/dev/null
done
TOKEN2="$(q -c "select app.crear_enlace_piso('$SERVICIO2')")"
q -c "select (app.canjear_enlace('$TOKEN2', '${D[6]}', 'concurrencia', null)).id" >/dev/null
# 0252: capturar exige persona declarada: una residente por servicio.
q <<SQL >/dev/null
begin;  -- persona y datos propios juntos (0171)
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$RES1', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Concurrencia'),
  ('$RES2', '$UNIDAD', '$SERVICIO2', 'residente', 'Residente Concurrencia Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$RES1', '$UNIDAD', '$SERVICIO', 'R2'), ('$RES2', '$UNIDAD', '$SERVICIO2', 'R2');
update public.sesiones_dispositivo set personal_declarado_id = case servicio_id when '$SERVICIO' then '$RES1'::uuid else '$RES2'::uuid end
 where unidad_id = '$UNIDAD';
insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
  select id, now(), now() from public.sesiones_dispositivo where unidad_id in ('$UNIDAD')
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
commit;
SQL

BARRERA=$((RANDOM + 200000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}

# Llamada al ingreso como dispositivo $1, con clave $2 y NSS $3 (vacío = sin NSS: excepción del
# jefe, $1 debe ser el jefe), en su propia transacción.
ingreso_sql() {
  local nss_arg=", p_sin_afiliacion => true"
  [[ -n "$3" ]] && nss_arg=", p_nss => '$3', p_agregado => '1M1966OR'"
  cat <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$1', true) is null;
select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => '$2', p_nombre_completo => 'Paciente Concurrente',
  p_via_ingreso => 'urgencias', p_diagnostico_texto => 'Fractura', p_edad_al_ingreso => 60 $nss_arg) ->> 'estancia_id';
${4:-}
commit;
SQL
}

estancias_de() {
  q -c "select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
         where e.servicio_id = '$SERVICIO' and $1"
}

echo "a) dos ingresos traslapados del mismo paciente con claves distintas"
NSS_A="1234567890"   # forma canónica (10 dígitos)
ingreso_sql "$D1" "$(uuid)" "$NSS_A" "select pg_sleep(1.5);" | q_tolerante > "$TMP/a1.out" &
sleep 0.5
ingreso_sql "$D2" "$(uuid)" "$NSS_A" | q_tolerante > "$TMP/a2.out"
wait
n=$(estancias_de "p.nss = '$NSS_A'")
[[ "$n" == 1 ]] && bien "una sola estancia" || { falla "estancias: $n"; cat "$TMP"/a*.out; }
id1=$(grep -E '^[0-9a-f-]{36}$' "$TMP/a1.out" || true); id2=$(grep -E '^[0-9a-f-]{36}$' "$TMP/a2.out" || true)
[[ -n "$id1" && "$id1" == "$id2" ]] && bien "ambos envíos reciben la misma estancia" \
  || { falla "ids distintos: '$id1' '$id2'"; cat "$TMP"/a*.out; }

echo "b) ráfaga de 6 ingresos simultáneos del mismo NSS"
NSS_B="0000000000"
abrir_barrera_en 0.8; sleep 0.3
for i in 1 2 3 4 5 6; do
  d="$D1"; (( i % 2 == 0 )) && d="$D2"
  { esperar_barrera; ingreso_sql "$d" "$(uuid)" "$NSS_B"; } | q_tolerante > "$TMP/b$i.out" &
done
wait
n=$(estancias_de "p.nss = '$NSS_B'")
personas=$(q -c "select count(*) from public.pacientes where unidad_id = '$UNIDAD' and nss = '$NSS_B'")
distintos=$(cat "$TMP"/b*.out | grep -E '^[0-9a-f-]{36}$' | sort -u | wc -l)
[[ "$n" == 1 ]] && bien "una sola estancia" || { falla "estancias: $n"; cat "$TMP"/b*.out; }
[[ "$personas" == 1 ]] && bien "una sola persona" || falla "personas: $personas"
[[ "$distintos" == 1 ]] && bien "los 6 envíos apuntan a la misma estancia" \
  || { falla "estancias distintas devueltas: $distintos"; cat "$TMP"/b*.out; }

echo "c) doble envío simultáneo con la misma clave, paciente sin NSS"
CLAVE="$(uuid)"
abrir_barrera_en 0.8; sleep 0.3
for n in 1 2; do
  { esperar_barrera; ingreso_sql "$JEFE" "$CLAVE" ""; } | q_tolerante > "$TMP/c_$n.out" &
done
wait
n=$(q -c "select count(*) from public.estancias where clave_idempotencia = '$CLAVE'")
provisionales=$(q -c "select count(*) from public.pacientes where unidad_id = '$UNIDAD' and provisional")
[[ "$n" == 1 ]] && bien "una sola estancia" || { falla "estancias: $n"; cat "$TMP"/c_*.out; }
[[ "$provisionales" == 1 ]] && bien "una sola persona provisional" || falla "provisionales: $provisionales"

# Sesión de un dispositivo para un guion psql completo (cada sentencia se confirma sola).
como() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false) is null;"; }
bloqueos() { cat "$@" | grep -c 'deadlock detected' || true; }

echo "d) ingresos cruzados entre dos servicios sobre personas del otro ($CICLOS ciclos c/u)"
NSS_D1="2222222222"; NSS_D2="3333333333"
{ como "${D[0]}"; echo "select app.fn_egresar_censo((app.fn_ingresar_paciente(gen_random_uuid(), 'Persona de S1', 'urgencias', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura', p_nss => '$NSS_D1', p_agregado => '1M1966OR', p_edad_al_ingreso => 50) ->> 'estancia_id')::uuid, 'alta', 'propios_medios', p_pendientes => 'no_aplican') is null;"; } | q >/dev/null
{ como "${D[6]}"; echo "select app.fn_egresar_censo((app.fn_ingresar_paciente(gen_random_uuid(), 'Persona de S2', 'urgencias', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura', p_nss => '$NSS_D2', p_agregado => '1M1966OR', p_edad_al_ingreso => 50) ->> 'estancia_id')::uuid, 'alta', 'propios_medios', p_pendientes => 'no_aplican') is null;"; } | q >/dev/null
cruzado() { # $1 dispositivo, $2 NSS de la persona del otro servicio, $3 etiqueta
  como "$1"
  for i in $(seq "$CICLOS"); do
    echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Persona', 'urgencias', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura', p_nss => '$2', p_agregado => '1M1966OR', p_edad_al_ingreso => 50, p_alergias => array['$3$i'], p_telefono => '9990000000') ->> 'estancia_id' as e \\gset"
    echo "select app.fn_egresar_censo(:'e', 'alta', 'propios_medios', p_pendientes => 'no_aplican') is null;"
  done
}
cruzado "${D[6]}" "$NSS_D1" x | psql -X -q -At > "$TMP/d1.out" 2>&1 &
cruzado "${D[1]}" "$NSS_D2" y | psql -X -q -At > "$TMP/d2.out" 2>&1 &
wait
n=$(bloqueos "$TMP"/d*.out)
[[ "$n" == 0 ]] && bien "sin bloqueos mutuos" || falla "$n bloqueo(s) mutuo(s)"
otros=$(cat "$TMP"/d*.out | grep ERROR | grep -vc deadlock || true)
[[ "$otros" == 0 ]] && bien "sin otros errores" || { falla "$otros error(es)"; grep ERROR "$TMP"/d*.out | head -3; }

echo "e) ráfaga en un servicio: 6 conexiones con ingreso/estado/egreso/deshacer ($CICLOS ciclos c/u)"
NSS_E="4444444444"
rafaga() { # $1 dispositivo, $2 NSS (vacío = persona nueva en cada ciclo)
  # Sin NSS fijo: uno al azar en cada ciclo (persona nueva).
  local nss="p_nss => lpad(floor(random() * 1e10)::bigint::text, 10, '0'),"; [[ -n "$2" ]] && nss="p_nss => '$2',"
  como "$1"
  for i in $(seq "$CICLOS"); do
    echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Persona', 'urgencias', $nss p_diagnostico_cie10 => 'T14.2', p_agregado => '1M1966OR', p_diagnostico_texto => 'Fractura', p_edad_al_ingreso => 50) ->> 'estancia_id' as e \\gset"
    # 0250: el cambio de estado va por su función (ya no hay update directo).
    echo "select app.fn_cambiar_estado(:'e', 'en_evolucion', 'Vigilancia') is null;"
    echo "select app.fn_egresar_censo(:'e', 'alta', 'propios_medios', p_pendientes => 'no_aplican') is null;"
    echo "select app.fn_deshacer_egreso(:'e') is null;"
    echo "select app.fn_egresar_censo(:'e', 'defuncion', p_pendientes => 'no_aplican') is null;"
  done
}
# El día de guardia según la base (cambia a las 07:00 de la unidad), antes y después de la ráfaga.
guardia() { q -c "select app.dia_de_guardia_de('$SERVICIO', clock_timestamp())"; }
GUARDIA_ANTES="$(guardia)"
rafaga "${D[0]}" "$NSS_E" | psql -X -q -At > "$TMP/e0.out" 2>&1 &
rafaga "${D[1]}" "$NSS_E" | psql -X -q -At > "$TMP/e1.out" 2>&1 &
for i in 2 3 4 5; do rafaga "${D[$i]}" "" | psql -X -q -At > "$TMP/e$i.out" 2>&1 & done
wait
n=$(bloqueos "$TMP"/e*.out)
[[ "$n" == 0 ]] && bien "sin bloqueos mutuos" || falla "$n bloqueo(s) mutuo(s)"
# Solo se esperan los rechazos de negocio de la carrera sobre la misma persona.
ESPERADOS=(-e 'ya tiene otra estancia activa' -e 'no está egresada' -e 'ya está egresada' -e 'ya egresó del censo'
  -e 'Ya estaba egresado' -e 'volvió al censo')
# «Deshacer» un egreso de antes del corte es de la jefatura (0215): solo cuenta si la ráfaga cruzó el corte de verdad.
[[ "$(guardia)" == "$GUARDIA_ANTES" ]] || ESPERADOS+=(-e 'Ya pasó el corte de las 07:00')
inesperados() { cat "$TMP"/e*.out | grep ERROR | grep -v "${ESPERADOS[@]}" | grep -v deadlock || true; }
raros=$(inesperados | grep -c . || true)
[[ "$raros" == 0 ]] && bien "solo rechazos de negocio esperados" || { falla "$raros error(es) inesperado(s)"; inesperados | sort | uniq -c | head -5; }
activas=$(q -c "select coalesce(max(n), 0) from (select count(*) n from public.estancias
  where unidad_id = '$UNIDAD' and egreso_en is null group by paciente_id) x")
[[ "$activas" -le 1 ]] && bien "a lo más una estancia activa por persona" || falla "persona con $activas estancias activas"
abiertos=$(q -c "select coalesce(max(n), 0) from (select count(*) n from public.estancia_estados
  where unidad_id = '$UNIDAD' and hasta is null group by estancia_id) x")
[[ "$abiertos" -le 1 ]] && bien "historial sin dos intervalos abiertos" || falla "$abiertos intervalos abiertos"
for s in "$SERVICIO" "$SERVICIO2"; do
  sin=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$s' and hash is null")
  ruptura=$(q -c "select (auditoria.verificar_cadena('$s')).motivo")
  filas=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$s'")
  [[ "$sin" == 0 && -z "$ruptura" ]] && bien "cadena ${s:0:8} íntegra ($filas filas)" \
    || falla "cadena ${s:0:8}: $sin sin encadenar, ruptura '$ruptura'"
done

echo "f) rol de médico tratante bajo concurrencia"
q <<SQL >/dev/null
begin;  -- persona y datos propios juntos (0171)
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('${M[0]}', '$UNIDAD', '$SERVICIO', 'medico_base', 'Médico Rol Uno'),
  ('${M[1]}', '$UNIDAD', '$SERVICIO', 'medico_base', 'Médico Rol Dos'),
  ('${M[2]}', '$UNIDAD', '$SERVICIO', 'medico_base', 'Médico Rol Tres');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('${M[0]}', '$UNIDAD', '$SERVICIO', '9' || lpad(floor(random() * 1e7)::bigint::text, 7, '0') || '1', null, 1);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('${M[1]}', '$UNIDAD', '$SERVICIO', '9' || lpad(floor(random() * 1e7)::bigint::text, 7, '0') || '2', null, 2);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('${M[2]}', '$UNIDAD', '$SERVICIO', '9' || lpad(floor(random() * 1e7)::bigint::text, 7, '0') || '3', null, 3);
commit;
SQL
rafaga_rol() { # $1 = cuántos ingresos simultáneos, $2 = etiqueta
  abrir_barrera_en 0.8; sleep 0.3
  for i in $(seq "$1"); do
    d="${D[$(( i % 6 ))]}"
    { esperar_barrera; cat <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub', '$d', false) is null;
select app.fn_ingresar_paciente(gen_random_uuid(), 'Rol $2 $i', 'urgencias',
  p_diagnostico_cie10 => 'T14.2', p_nss => lpad(floor(random() * 1e10)::bigint::text, 10, '0'), p_agregado => '1M1970OR',
  p_diagnostico_texto => 'Fractura') ->> 'medico_tratante_id';
SQL
    } | q_tolerante > "$TMP/f_$2_$i.out" &
  done
  wait
}
reparto() { q -c "select string_agg(n::text, ',' order by orden) from (
  select m.orden_rol as orden, count(e.id) as n from public.personal p
      left join public.medicos_base m on m.personal_id = p.id
    left join public.estancias e on e.medico_tratante_id = p.id and e.via_ingreso = 'urgencias'
     and e.diagnostico_texto = 'Fractura' and exists (select from public.pacientes x
         where x.id = e.paciente_id and x.nombre_completo like 'Rol $1 %')
   where p.id in ('${M[0]}', '${M[1]}', '${M[2]}') group by m.orden_rol) t"; }
rafaga_rol 9 uno
errores=$(cat "$TMP"/f_uno_*.out | grep -c ERROR || true)
[[ "$errores" == 0 ]] && bien "9 ingresos sin error" || { falla "$errores error(es)"; grep ERROR "$TMP"/f_uno_*.out | head -3; }
r=$(reparto uno)
[[ "$r" == "3,3,3" ]] && bien "reparto 3,3,3: nadie repite ni se salta" || falla "reparto $r (se esperaba 3,3,3)"
q -c "insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
      values ('$UNIDAD', '$SERVICIO', '${M[1]}', 'vacaciones', app.fecha_merida(now()) - 1, app.fecha_merida(now()) + 1)" >/dev/null
rafaga_rol 12 dos
r=$(reparto dos)
[[ "$r" == "6,0,6" ]] && bien "con el 2 ausente: reparto 6,0,6" || falla "reparto $r (se esperaba 6,0,6)"

exit $fallas
