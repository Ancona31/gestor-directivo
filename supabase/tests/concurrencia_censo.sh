#!/usr/bin/env bash
# Concurrencia real del censo (0040–0043): varias conexiones psql a la vez.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_censo.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores), solo de sus propias cadenas.
#
#   a) dos ingresos simultáneos de pacientes distintos a la MISMA cama: una estancia en la cama,
#      el otro recibe "cama ocupada", y el rol avanza una sola vez (nadie se salta).
#   b) 8 ingresos simultáneos a camas distintas con 2 médicos en el rol: 4 y 4, sin camas repetidas.
#   c) ráfaga de 4 conexiones sobre las mismas estancias: laboratorios, pendientes (crear y
#      resolver encadenados), estados, grave y cambios de cama con intercambio: sin bloqueos
#      mutuos, sin camas repetidas entre activos, un pendiente abierto por tipo, cadena íntegra.
#   d) modo "rol al asignar cama" (0073–0074): 8 pacientes en espera reciben cama a la vez; el
#      rol se reparte 4 y 4 al asignar (nadie repite ni se salta) y ninguno queda temporal.
#   e) dos eligen a la vez al tratante de un paciente que no lo tiene (1243): queda el primero, el
#      segundo espera la fila y recibe «ya tiene médico tratante».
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
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"
D=(); for _ in 1 2 3 4; do D+=("$(uuid)"); done
M=(); for _ in 1 2; do M+=("$(uuid)"); done
RES="$(uuid)"
CICLOS="${CENSO_CICLOS:-60}"
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.notificaciones where unidad_id = '$UNIDAD';
delete from public.pendiente_actualizaciones where unidad_id = '$UNIDAD';
delete from public.salidas_operado where unidad_id = '$UNIDAD';
delete from public.pendientes where unidad_id = '$UNIDAD';
delete from public.laboratorios where unidad_id = '$UNIDAD';
delete from public.valoraciones where unidad_id = '$UNIDAD';
delete from public.estancia_egresos_deshechos where unidad_id = '$UNIDAD';
delete from public.estancia_estados where unidad_id = '$UNIDAD';
delete from public.estancias where unidad_id = '$UNIDAD';
delete from public.pacientes where unidad_id = '$UNIDAD';
delete from public.rol_tratante where unidad_id = '$UNIDAD';
delete from public.sesiones_dispositivo where unidad_id = '$UNIDAD';
delete from public.medicos_base where unidad_id = '$UNIDAD';
delete from public.residentes where unidad_id = '$UNIDAD';
delete from public.personal where unidad_id = '$UNIDAD';
delete from public.configuracion_historial where unidad_id = '$UNIDAD';
delete from public.configuracion_servicio where unidad_id = '$UNIDAD';
delete from privado.enlaces_acceso where unidad_id = '$UNIDAD';
delete from public.servicios where unidad_id = '$UNIDAD';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}');
delete from auditoria.cambios where cadena_id = '$SERVICIO';
delete from auditoria.cadenas where cadena_id = '$SERVICIO';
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
begin;  -- persona y datos propios juntos (0171)
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia censo');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Ortopedia censo', 'censo-$CORRIDA');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SERVICIO', '$UNIDAD');
insert into auth.users (id, is_anonymous)
  select unnest(array['${D[0]}', '${D[1]}', '${D[2]}', '${D[3]}']::uuid[]), true;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('${M[0]}', '$UNIDAD', '$SERVICIO', 'medico_base', 'Médico Censo Uno'),
  ('${M[1]}', '$UNIDAD', '$SERVICIO', 'medico_base', 'Médico Censo Dos');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('${M[0]}', '$UNIDAD', '$SERVICIO', '8' || lpad(floor(random() * 1e7)::bigint::text, 7, '0') || '1', null, 1);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('${M[1]}', '$UNIDAD', '$SERVICIO', '8' || lpad(floor(random() * 1e7)::bigint::text, 7, '0') || '2', null, 2);
-- 0252: capturar exige persona declarada; los dispositivos son de una residente (no de un médico
-- de base: con «quien ingresa» el tratante sería él y no se probaría el rol).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$RES', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Censo');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values ('$RES', '$UNIDAD', '$SERVICIO', 'R2');
commit;
SQL
TOKEN="$(q -c "select app.crear_enlace_piso('$SERVICIO')")"
for i in 0 1 2 3; do
  q -c "select (app.canjear_enlace('$TOKEN', '${D[$i]}', 'concurrencia', null)).id" >/dev/null
done
# Entra la residente en cada computadora del piso (el PIN se prueba en 080 y 801).
q <<SQL >/dev/null
update public.sesiones_dispositivo set personal_declarado_id = '$RES' where servicio_id = '$SERVICIO';
insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
  select id, now(), now() from public.sesiones_dispositivo where unidad_id in ('$UNIDAD')
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
SQL

BARRERA=$((RANDOM + 300000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}
como() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false) is null;"; }
nss_azar="lpad(floor(random() * 1e10)::bigint::text, 10, '0')"
ingreso() { # $1 dispositivo, $2 cama, $3 etiqueta
  como "$1"
  echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Censo $3', 'urgencias', p_diagnostico_cie10 => 'T14.2', p_nss => $nss_azar,
          p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura', p_cama => '$2') ->> 'medico_tratante_id';"
}
bloqueos() { cat "$@" | grep -c 'deadlock detected' || true; }
camas_repetidas() {
  q -c "select count(*) from (select upper(trim(cama)) from public.estancias
         where servicio_id = '$SERVICIO' and egreso_en is null and cama is not null and via_ingreso <> 'otro_servicio'
         group by 1 having count(*) > 1) x"
}
reparto() { # $1 patrón de nombre
  q -c "select string_agg(n::text, ',' order by orden) from (
    select m.orden_rol as orden, count(e.id) as n from public.personal p
      left join public.medicos_base m on m.personal_id = p.id
      left join public.estancias e on e.medico_tratante_id = p.id
       and exists (select from public.pacientes x where x.id = e.paciente_id and x.nombre_completo like '$1')
     where p.servicio_id = '$SERVICIO' and p.tipo = 'medico_base' group by m.orden_rol) t"
}

echo "a) dos ingresos simultáneos a la misma cama"
abrir_barrera_en 0.8; sleep 0.3
for i in 1 2; do
  { esperar_barrera; ingreso "${D[$i]}" "A1" "misma $i"; } | q_tolerante > "$TMP/a$i.out" &
done
wait
n=$(q -c "select count(*) from public.estancias where servicio_id = '$SERVICIO' and cama = 'A1' and egreso_en is null")
[[ "$n" == 1 ]] && bien "una sola estancia en la cama" || { falla "estancias en la cama: $n"; cat "$TMP"/a*.out; }
ocupada=$(cat "$TMP"/a*.out | grep -c 'ya está ocupada' || true)
[[ "$ocupada" == 1 ]] && bien "el otro ingreso recibe 'cama ocupada'" || { falla "rechazos: $ocupada"; cat "$TMP"/a*.out; }
r=$(reparto 'Censo misma %')
[[ "$r" == "1,0" ]] && bien "el rol avanzó una sola vez (1,0)" || falla "reparto $r (se esperaba 1,0)"
ultimo=$(q -c "select ultimo_orden from public.rol_tratante where servicio_id = '$SERVICIO'")
[[ "$ultimo" == 1 ]] && bien "puntero del rol en el médico 1" || falla "puntero en $ultimo"

echo "b) 8 ingresos simultáneos a camas distintas"
abrir_barrera_en 0.8; sleep 0.3
for i in $(seq 8); do
  { esperar_barrera; ingreso "${D[$(( i % 4 ))]}" "B$i" "distinta $i"; } | q_tolerante > "$TMP/b$i.out" &
done
wait
errores=$(cat "$TMP"/b*.out | grep -c ERROR || true)
[[ "$errores" == 0 ]] && bien "8 ingresos sin error" || { falla "$errores error(es)"; grep ERROR "$TMP"/b*.out | head -3; }
r=$(reparto 'Censo distinta %')
[[ "$r" == "4,4" ]] && bien "reparto 4,4: el rol no se rompe" || falla "reparto $r (se esperaba 4,4)"
n=$(camas_repetidas)
[[ "$n" == 0 ]] && bien "sin camas repetidas" || falla "$n cama(s) repetida(s)"

echo "c) ráfaga de 4 conexiones sobre las mismas estancias ($CICLOS ciclos c/u)"
E1=$(q -c "select id from public.estancias where servicio_id = '$SERVICIO' and cama = 'B1'")
E2=$(q -c "select id from public.estancias where servicio_id = '$SERVICIO' and cama = 'B2'")
E3=$(q -c "select id from public.estancias where servicio_id = '$SERVICIO' and cama = 'B3'")
rafaga() { # $1 dispositivo, $2 variante
  como "$1"
  for i in $(seq "$CICLOS"); do
    case "$2" in
      0) echo "select app.fn_capturar_laboratorios('$E1', p_tomado_en => now(), p_hb => round((9 + random() * 4)::numeric, 1), p_tp_seg => 12, p_plaquetas => 200000) is null;"
         echo "select app.fn_crear_pendiente('$E2', 'actualizar_labs') is null;"
         echo "select app.fn_cambiar_cama('$E1', 'B2', true) is null;" ;;
      1) echo "select app.fn_resolver_pendiente(id) is null from public.pendientes where estancia_id = '$E2' and tipo = 'actualizar_labs' and estado = 'abierto';"
         echo "select app.fn_capturar_laboratorios('$E2', p_tomado_en => now(), p_hb => 11) is null;"
         echo "select app.fn_cambiar_cama('$E2', 'B1', true) is null;" ;;
      2) echo "select app.fn_marcar_grave('$E1', $(( i % 2 )) = 0, 'Prueba') is null;"
         echo "select app.fn_cambiar_estado('$E2', 'en_evolucion', 'Prueba') is null;"
         echo "select app.fn_cambiar_estado('$E2', 'recien_ingresado') is null;"
         echo "select app.fn_cambiar_cama('$E3', 'B1') is null;" ;;
      3) echo "select app.fn_crear_pendiente('$E1', 'curacion') is null;"
         echo "select app.fn_resolver_pendiente(id) is null from public.pendientes where estancia_id = '$E1' and tipo = 'curacion' and estado = 'abierto';"
         echo "select app.fn_cambiar_cama('$E3', 'B3') is null;"
         echo "select app.fn_cambiar_cama('$E1', 'B3', true) is null;" ;;
    esac
  done
}
for v in 0 1 2 3; do rafaga "${D[$v]}" "$v" | psql -X -q -At > "$TMP/c$v.out" 2>&1 & done
wait
n=$(bloqueos "$TMP"/c*.out)
[[ "$n" == 0 ]] && bien "sin bloqueos mutuos" || falla "$n bloqueo(s) mutuo(s)"
raros=$(cat "$TMP"/c*.out | grep ERROR | grep -v -e 'ya está ocupada' -e 'cambió mientras' | grep -vc deadlock || true)
[[ "$raros" == 0 ]] && bien "solo rechazos de negocio esperados (cama ocupada)" \
  || { falla "$raros error(es) inesperado(s)"; cat "$TMP"/c*.out | grep ERROR | sort | uniq -c | head -5; }
n=$(camas_repetidas)
[[ "$n" == 0 ]] && bien "sin camas repetidas entre activos" || falla "$n cama(s) repetida(s)"
n=$(q -c "select count(*) from (select 1 from public.pendientes where servicio_id = '$SERVICIO' and estado = 'abierto'
           group by estancia_id, tipo, case when tipo = 'otro' then descripcion end having count(*) > 1) x")
[[ "$n" == 0 ]] && bien "un pendiente abierto por tipo" || falla "$n duplicado(s)"
abiertos=$(q -c "select coalesce(max(n), 0) from (select count(*) n from public.estancia_estados
  where servicio_id = '$SERVICIO' and hasta is null group by estancia_id) x")
[[ "$abiertos" -le 1 ]] && bien "historial sin dos intervalos abiertos" || falla "$abiertos intervalos abiertos"
hb=$(q -c "select count(*) from public.estancias e where e.servicio_id = '$SERVICIO' and e.hb_ultima is distinct from
  (select l.hb from public.laboratorios l where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null
    order by l.tomado_en desc, l.secuencia desc limit 1)")
[[ "$hb" == 0 ]] && bien "hb_ultima coincide con el último laboratorio" || falla "$hb estancia(s) con hb_ultima vieja"
sin=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO' and hash is null")
ruptura=$(q -c "select (auditoria.verificar_cadena('$SERVICIO')).motivo")
filas=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO'")
[[ "$sin" == 0 && -z "$ruptura" ]] && bien "cadena íntegra ($filas filas)" || falla "cadena: $sin sin encadenar, ruptura '$ruptura'"

echo "d) modo rol al asignar cama: 8 asignaciones de cama simultáneas"
q -c "update public.configuracion_servicio set banderas = banderas || '{\"censo\": {\"tratante_modo\": \"rol_al_asignar_cama\"}}'
      where servicio_id = '$SERVICIO'" >/dev/null
for i in $(seq 8); do
  { como "${D[$(( i % 4 ))]}"; echo "select app.fn_ingresar_paciente(gen_random_uuid(), 'Censo espera $i', 'urgencias', p_diagnostico_cie10 => 'T14.2', p_nss => $nss_azar,
      p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura') is null;"; } | q >/dev/null
done
temporales=$(q -c "select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
  where e.servicio_id = '$SERVICIO' and e.tratante_temporal and p.nombre_completo like 'Censo espera %'")
[[ "$temporales" == 8 ]] && bien "8 en espera con tratante temporal" || falla "temporales: $temporales"
q -c "select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
  where e.servicio_id = '$SERVICIO' and p.nombre_completo like 'Censo espera %' order by p.nombre_completo" > "$TMP/espera.ids"
abrir_barrera_en 0.8; sleep 0.3
i=0
while read -r e; do
  i=$((i + 1))
  { esperar_barrera; como "${D[$(( i % 4 ))]}"; echo "select app.fn_cambiar_cama('$e', 'D$i') is null;"; } \
    | q_tolerante > "$TMP/dd$i.out" &
done < "$TMP/espera.ids"
wait
errores=$(cat "$TMP"/dd*.out | grep -c ERROR || true)
[[ "$errores" == 0 ]] && bien "8 cambios de cama sin error" || { falla "$errores error(es)"; grep ERROR "$TMP"/dd*.out | head -3; }
r=$(reparto 'Censo espera %')
[[ "$r" == "4,4" ]] && bien "reparto 4,4 al asignar cama" || falla "reparto $r (se esperaba 4,4)"
temporales=$(q -c "select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
  where e.servicio_id = '$SERVICIO' and e.tratante_temporal and p.nombre_completo like 'Censo espera %'")
[[ "$temporales" == 0 ]] && bien "ninguno queda temporal" || falla "temporales: $temporales"
sin=$(q -c "select count(*) from auditoria.cambios where cadena_id = '$SERVICIO' and hash is null")
ruptura=$(q -c "select (auditoria.verificar_cadena('$SERVICIO')).motivo")
[[ "$sin" == 0 && -z "$ruptura" ]] && bien "cadena íntegra" || falla "cadena: $sin sin encadenar, ruptura '$ruptura'"

echo "e) dos eligen a la vez al tratante vacío"
E="$(head -1 "$TMP/espera.ids")"
q -c "update public.estancias set medico_tratante_id = null where id = '$E'" >/dev/null
elegir() { echo "select 'eligió ' || (app.fn_reasignar_medico_tratante('$E', '$1')).medico_tratante_id;"; }
# El primero elige y tarda en confirmar; el segundo llega con la fila tomada y el tratante aún vacío.
{ echo "begin;"; como "${D[0]}"; elegir "${M[1]}"; echo "select pg_sleep(2);"; echo "commit;"; } \
  | PGAPPNAME="tratante1-$CORRIDA" q_tolerante > "$TMP/e1.out" &
for _ in $(seq 100); do
  [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'tratante1-$CORRIDA' and query ~ 'pg_sleep'")" == 1 ]] && break
  sleep 0.05
done
{ como "${D[1]}"; elegir "${M[0]}"; } | PGAPPNAME="tratante2-$CORRIDA" q_tolerante > "$TMP/e2.out" &
espero=0
for _ in $(seq 100); do
  [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'tratante2-$CORRIDA' and wait_event_type = 'Lock'")" == 1 ]] && { espero=1; break; }
  sleep 0.05
done
wait
[[ "$espero" == 1 ]] && bien "el segundo esperó la fila" || falla "el segundo no esperó la fila"
grep -q "eligió ${M[1]}" "$TMP/e1.out" && bien "el primero lo elige" || { falla "el primero no pudo"; cat "$TMP/e1.out"; }
grep -q 'Ya tiene médico tratante: solo el jefe puede cambiarlo' "$TMP/e2.out" && bien "el segundo recibe el rechazo" \
  || { falla "el segundo no recibió el rechazo"; cat "$TMP/e2.out"; }
r=$(q -c "select medico_tratante_id from public.estancias where id = '$E'")
[[ "$r" == "${M[1]}" ]] && bien "queda el del primero" || falla "quedó '$r'"

exit $fallas
