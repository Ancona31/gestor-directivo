#!/usr/bin/env bash
# Pruebas de concurrencia del acceso: varias conexiones psql simultáneas contra la base local.
# Uso: BD_LOCAL=<base> supabase/tests/concurrencia_acceso.sh   (la base ya con migraciones)
# También lo corre `scripts/bd-local.sh probar`. Crea datos propios con ids aleatorios y los
# borra al terminar (como superusuario, sin disparadores), así no estorba a las pruebas .sql.
#
#   a) registrar_intento en paralelo sobre la misma clave: conteo exacto, nunca más "true" que el máximo.
#   b) dos usuarios canjean el mismo enlace a la vez: ambas sesiones bien formadas.
#   c) canje concurrente con regeneración del enlace (en los dos órdenes): ninguna sesión
#      vigente queda colgando de un enlace revocado.
#   d) dos regeneraciones simultáneas del mismo ámbito: ambas terminan y queda un solo enlace vigente.
#   Enlace por persona (0050):
#   f) canje del enlace de una persona mientras se regenera (en los dos órdenes): ninguna sesión
#      vigente cuelga de un enlace revocado; la sesión que sobrevive es de esa persona.
#   g) canje del enlace de una persona mientras se le da de baja: ninguna sesión vigente de una
#      persona inactiva.
#   h) dos regeneraciones simultáneas del enlace de la misma persona: ambas terminan y queda uno.
#   i) regenerar o dar de baja a una persona no toca los dispositivos de otra.
#   Acceso (0080–0081):
#   j) 5 canjes simultáneos del enlace de una persona con máximo 2: exactamente 2 dispositivos
#      y el enlace queda agotado.
#   k) 8 intentos simultáneos de PIN equivocado en la computadora del piso: el conteo es exacto
#      (4 "incorrecto", 4 "pausado"; 0802: por persona, en privado.pin_fallos), un solo aviso al
#      jefe.
#   Acceso por persona (0803–0805):
#   l) 5 canjes simultáneos de boletos de la misma persona pidiendo recordar: exactamente 2
#      equipos recordados; los otros 3 entran «solo esta vez».
#   m) dos canjes simultáneos de boletos del mismo código de un solo uso: entra uno solo y el
#      código queda gastado.
#   e) dos jefes se desactivan mutuamente a la vez: el servicio nunca queda sin jefe activo.
set -euo pipefail

BD="${BD_LOCAL:-gestor_local}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="$BD"

q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
# Igual que q pero tolera que la sentencia falle (un error esperado en una carrera).
q_tolerante() { psql -X -q -At "$@" 2>&1 || true; }

TMP="$(mktemp -d)"
fallas=0
falla() { echo "  ✗ $*"; fallas=1; }
bien() { echo "  ✓ $*"; }

uuid() { q -c "select gen_random_uuid()"; }
UNIDAD="$(uuid)"; SERVICIO="$(uuid)"; J1="$(uuid)"; J2="$(uuid)"; P1="$(uuid)"; P2="$(uuid)"
R1="$(uuid)"; R2="$(uuid)"; R3="$(uuid)"
D=(); for _ in $(seq 26); do D+=("$(uuid)"); done
CORRIDA="${SERVICIO:0:8}"

limpiar() {
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from public.notificaciones where servicio_id = '$SERVICIO';
delete from public.eventos_acceso where servicio_id = '$SERVICIO';
delete from privado.pin_intentos where personal_id in ('$R1', '$R2', '$R3');
delete from privado.pin_fallos where personal_id in ('$R1', '$R2', '$R3');
delete from privado.pines where personal_id in ('$R1', '$R2', '$R3');
delete from privado.actividad_sesiones a using public.sesiones_dispositivo s where s.id = a.sesion_id and s.servicio_id = '$SERVICIO';
delete from public.sesiones_dispositivo where servicio_id = '$SERVICIO';
delete from privado.enlaces_acceso where servicio_id = '$SERVICIO';
delete from public.medicos_base where servicio_id = '$SERVICIO';
delete from public.residentes where servicio_id = '$SERVICIO';
delete from public.personal where servicio_id = '$SERVICIO';
delete from public.servicios where id = '$SERVICIO';
delete from public.unidades where id = '$UNIDAD';
delete from auth.users where id in ('$J1', '$J2', $(printf "'%s'," "${D[@]}" | sed 's/,$//'));
delete from privado.limites_intentos where clave like 'conc:$CORRIDA%';
-- Bitácora: solo la cadena propia del servicio (la global de unidades se deja íntegra).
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
insert into public.unidades (id, nombre) values ('$UNIDAD', 'Hospital concurrencia');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$SERVICIO', '$UNIDAD', 'Servicio concurrencia', 'conc-$CORRIDA');
insert into auth.users (id, is_anonymous) values ('$J1', false), ('$J2', false);
insert into auth.users (id, is_anonymous) select unnest(array[$(printf "'%s'," "${D[@]}" | sed 's/,$//')]::uuid[]), true;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('$P1', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Uno', '$J1'),
  ('$P2', '$UNIDAD', '$SERVICIO', 'jefe', 'Jefe Dos', '$J2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$R1', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Uno'),
  ('$R2', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Dos'),
  ('$R3', '$UNIDAD', '$SERVICIO', 'residente', 'Residente Tres');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('$R1', '$UNIDAD', '$SERVICIO', null, 'R1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('$R2', '$UNIDAD', '$SERVICIO', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('$R3', '$UNIDAD', '$SERVICIO', null, 'R3');
commit;
SQL

# Barrera: una conexión toma un candado exclusivo; las demás esperan el compartido y arrancan juntas.
BARRERA=$((RANDOM + 100000))
abrir_barrera_en() { q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep($1)" >/dev/null & }
# (Silenciosa: no imprime nada que se confunda con los resultados que se cuentan.)
esperar_barrera() {
  echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
}

# Invariante central: ninguna sesión vigente cuelga de un enlace revocado.
sesiones_colgadas() {
  q -c "select count(*) from public.sesiones_dispositivo s join privado.enlaces_acceso e on e.id = s.enlace_id
         where s.servicio_id = '$SERVICIO' and s.revocada_en is null and e.revocado_en is not null"
}

echo "a) registrar_intento en paralelo"
CLAVE="conc:$CORRIDA:limite"; MAXIMO=250; LLAMADAS=400
{ esperar_barrera; for _ in $(seq $LLAMADAS); do
    echo "select app.registrar_intento('$CLAVE', $MAXIMO, interval '1 day');"; done; } > "$TMP/intentos.sql"
abrir_barrera_en 0.5; sleep 0.2
q -f "$TMP/intentos.sql" > "$TMP/intentos1.out" &
q -f "$TMP/intentos.sql" > "$TMP/intentos2.out" &
wait
aceptados=$(cat "$TMP/intentos1.out" "$TMP/intentos2.out" | grep -c '^t$' || true)
conteo=$(q -c "select coalesce(sum(conteo), 0) from privado.limites_intentos where clave = '$CLAVE'")
[[ "$conteo" == $((2 * LLAMADAS)) ]] && bien "conteo exacto ($conteo)" || falla "conteo $conteo, se esperaba $((2 * LLAMADAS))"
[[ "$aceptados" == "$MAXIMO" ]] && bien "aceptados = máximo ($aceptados)" || falla "aceptados $aceptados, máximo $MAXIMO"

echo "b) dos usuarios canjean el mismo enlace a la vez"
TOKEN="$(q -c "select app.crear_enlace('$SERVICIO', 'personal')")"
abrir_barrera_en 0.5; sleep 0.2
for u in "${D[0]}" "${D[1]}"; do
  { esperar_barrera; echo "select (app.canjear_enlace('$TOKEN', '$u', 'concurrencia', null)).id;"; } \
    | q > "$TMP/canje_$u.out" 2>&1 &
done
wait
bien_formadas=$(q -c "select count(*) from public.sesiones_dispositivo s
  join privado.enlaces_acceso e on e.id = s.enlace_id and e.revocado_en is null
 where s.id in ('${D[0]}', '${D[1]}') and s.revocada_en is null
   and s.servicio_id = e.servicio_id and s.unidad_id = e.unidad_id and s.ambito = e.ambito
   and s.ambito = 'personal' and s.servicio_id = '$SERVICIO'")
[[ "$bien_formadas" == 2 ]] && bien "dos sesiones vigentes y coherentes con su enlace" \
  || { falla "sesiones bien formadas: $bien_formadas"; cat "$TMP"/canje_*.out; }

echo "c1) canje abierto mientras se regenera el enlace"
# El canje queda dentro de una transacción sin confirmar; a la mitad se regenera el enlace.
q_tolerante > "$TMP/c1_canje.out" <<SQL &
begin;
select (app.canjear_enlace('$TOKEN', '${D[2]}', 'concurrencia', null)).id;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
TOKEN2="$(q -c "select app.crear_enlace('$SERVICIO', 'personal')")"
wait
colgadas=$(sesiones_colgadas)
[[ "$colgadas" == 0 ]] && bien "sin sesiones colgando de un enlace revocado" \
  || falla "$colgadas sesión(es) vigente(s) con enlace revocado"

echo "c2) regeneración abierta mientras se canjea el token que está por revocarse"
q_tolerante > "$TMP/c2_regenera.out" <<SQL &
begin;
select app.crear_enlace('$SERVICIO', 'personal') is not null;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante -c "select (app.canjear_enlace('$TOKEN2', '${D[3]}', 'concurrencia', null)).id" > "$TMP/c2_canje.out"
wait
colgadas=$(sesiones_colgadas)
[[ "$colgadas" == 0 ]] && bien "sin sesiones colgando de un enlace revocado" \
  || falla "$colgadas sesión(es) vigente(s) con enlace revocado"
if grep -q 'Enlace no válido' "$TMP/c2_canje.out"; then bien "el canje tardío recibe el error genérico"; fi

echo "d) dos regeneraciones simultáneas del mismo ámbito"
abrir_barrera_en 0.5; sleep 0.2
for n in 1 2; do
  { esperar_barrera; echo "select app.crear_enlace('$SERVICIO', 'quirofano') is not null;"; } \
    | q_tolerante > "$TMP/regen_$n.out" &
done
wait
exitos=$(cat "$TMP"/regen_*.out | grep -c '^t$' || true)
vigentes=$(q -c "select count(*) from privado.enlaces_acceso where servicio_id = '$SERVICIO' and ambito = 'quirofano' and revocado_en is null")
[[ "$exitos" == 2 ]] && bien "ambas regeneraciones terminan" || { falla "regeneraciones exitosas: $exitos"; cat "$TMP"/regen_*.out; }
[[ "$vigentes" == 1 ]] && bien "un solo enlace vigente" || falla "enlaces vigentes: $vigentes"

echo "f) canje del enlace de una persona mientras se regenera"
# El jefe crea el enlace con su sesión (app.fn_crear_enlace_persona); el canje es del servidor.
enlace_de() { # $1 = persona; imprime el token
  q -c "set role authenticated" -c "select set_config('request.jwt.claim.sub', '$J1', false) is null" \
    -c "select app.fn_crear_enlace_persona('$1')" | tail -n 1
}
como_jefe() { cat <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub', '$J1', false) is null;
SQL
}
sin_persona_correcta() {
  q -c "select count(*) from public.sesiones_dispositivo s join privado.enlaces_acceso e on e.id = s.enlace_id
         where s.servicio_id = '$SERVICIO' and s.revocada_en is null and e.personal_id is not null
           and (s.personal_declarado_id is distinct from e.personal_id or not s.nombre_fijo)"
}
T1="$(enlace_de "$R1")"
q_tolerante > "$TMP/f1_canje.out" <<SQL &
begin;
select (app.canjear_enlace('$T1', '${D[4]}', 'concurrencia', null)).id;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
T1B="$(enlace_de "$R1")"
wait
[[ "$(sesiones_colgadas)" == 0 ]] && bien "f1: sin sesiones colgando de un enlace revocado" || falla "f1: sesiones colgadas"
q_tolerante > "$TMP/f2_regenera.out" <<SQL &
$(como_jefe)
begin;
select app.fn_crear_enlace_persona('$R1') is not null;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante -c "select (app.canjear_enlace('$T1B', '${D[5]}', 'concurrencia', null)).id" > "$TMP/f2_canje.out"
wait
[[ "$(sesiones_colgadas)" == 0 ]] && bien "f2: sin sesiones colgando de un enlace revocado" || falla "f2: sesiones colgadas"
grep -q 'Enlace no válido' "$TMP/f2_canje.out" && bien "f2: el canje tardío recibe el error genérico" || falla "f2: el canje tardío entró: $(cat "$TMP/f2_canje.out")"
[[ "$(sin_persona_correcta)" == 0 ]] && bien "toda sesión de enlace personal es de su persona y con nombre fijo" || falla "sesiones con persona equivocada"

echo "g) canje del enlace de una persona mientras se le da de baja"
T2="$(enlace_de "$R2")"
q_tolerante > "$TMP/g1_baja.out" <<SQL &
$(como_jefe)
begin;
update public.personal set activo = false where id = '$R2';
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante -c "select (app.canjear_enlace('$T2', '${D[6]}', 'concurrencia', null)).id" > "$TMP/g1_canje.out"
wait
vivas=$(q -c "select count(*) from public.sesiones_dispositivo where personal_declarado_id = '$R2' and revocada_en is null")
[[ "$vivas" == 0 ]] && bien "g1: ninguna sesión vigente de la persona dada de baja" || falla "g1: $vivas sesión(es) vigente(s) de una persona inactiva"
q -c "update public.personal set activo = true where id = '$R2'" >/dev/null
T2="$(enlace_de "$R2")"
q_tolerante > "$TMP/g2_canje.out" <<SQL &
begin;
select (app.canjear_enlace('$T2', '${D[7]}', 'concurrencia', null)).id;
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante > "$TMP/g2_baja.out" <<SQL
$(como_jefe)
update public.personal set activo = false where id = '$R2';
SQL
wait
vivas=$(q -c "select count(*) from public.sesiones_dispositivo where personal_declarado_id = '$R2' and revocada_en is null")
[[ "$vivas" == 0 ]] && bien "g2: la baja tardía cierra la sesión recién canjeada" || falla "g2: $vivas sesión(es) vigente(s) de una persona inactiva"
[[ "$(sesiones_colgadas)" == 0 ]] && bien "g: sin sesiones colgando de un enlace revocado" || falla "g: sesiones colgadas"

echo "h) dos regeneraciones simultáneas del enlace de la misma persona"
abrir_barrera_en 0.5; sleep 0.2
for n in 1 2; do
  { esperar_barrera; como_jefe; echo "select app.fn_crear_enlace_persona('$R3') is not null;"; } \
    | q_tolerante > "$TMP/h_$n.out" &
done
wait
exitos=$(cat "$TMP"/h_*.out | grep -c '^t$' || true)
vigentes=$(q -c "select count(*) from privado.enlaces_acceso where personal_id = '$R3' and revocado_en is null")
[[ "$exitos" == 2 ]] && bien "ambas regeneraciones terminan" || { falla "regeneraciones exitosas: $exitos"; cat "$TMP"/h_*.out; }
[[ "$vigentes" == 1 ]] && bien "un solo enlace vigente de la persona" || falla "enlaces vigentes de la persona: $vigentes"

echo "i) regenerar o dar de baja a una persona no toca a otra"
q -c "update public.personal set activo = true where id = '$R2'" >/dev/null
TA="$(enlace_de "$R2")"; TB="$(enlace_de "$R3")"
q -c "select (app.canjear_enlace('$TA', '${D[8]}', 'concurrencia', null)).id" >/dev/null
q -c "select (app.canjear_enlace('$TB', '${D[9]}', 'concurrencia', null)).id" >/dev/null
abrir_barrera_en 0.5; sleep 0.2
{ esperar_barrera; como_jefe; echo "select app.fn_crear_enlace_persona('$R2') is not null;"; } | q_tolerante > "$TMP/i1.out" &
{ esperar_barrera; echo "select (app.canjear_enlace('$TB', '${D[10]}', 'concurrencia', null)).id;"; } | q_tolerante > "$TMP/i2.out" &
wait
otra=$(q -c "select count(*) from public.sesiones_dispositivo where personal_declarado_id = '$R3' and revocada_en is null")
[[ "$otra" == 2 ]] && bien "los dos dispositivos de la otra persona siguen dentro" || falla "dispositivos vigentes de la otra persona: $otra"
cerrada=$(q -c "select count(*) from public.sesiones_dispositivo where id = '${D[8]}' and revocada_en is not null")
[[ "$cerrada" == 1 ]] && bien "el dispositivo del enlace regenerado quedó fuera" || falla "el dispositivo del enlace regenerado sigue dentro"

echo "j) 5 canjes simultáneos del enlace de una persona (máximo 2)"
q -c "update public.personal set activo = true where id = '$R1'" >/dev/null
TJ="$(q -c "select app.crear_enlace_persona('$R1')")"
abrir_barrera_en 0.8; sleep 0.3
for i in 13 14 15 16 17; do
  { esperar_barrera; echo "select (app.canjear_enlace('$TJ', '${D[$i]}', 'concurrencia', null)).id;"; } \
    | q_tolerante > "$TMP/j_$i.out" &
done
wait
vivas=$(q -c "select count(*) from public.sesiones_dispositivo s join privado.enlaces_acceso e on e.id = s.enlace_id
               where e.personal_id = '$R1' and e.revocado_en is null and s.revocada_en is null")
agotado=$(q -c "select agotado_en is not null from privado.enlaces_acceso where personal_id = '$R1' and revocado_en is null")
[[ "$vivas" == 2 ]] && bien "exactamente 2 dispositivos" || falla "dispositivos: $vivas"
[[ "$agotado" == t ]] && bien "el enlace quedó agotado" || falla "enlace agotado: $agotado"

echo "k) 8 intentos simultáneos de PIN equivocado en el piso"
q -c "insert into privado.pines (personal_id, hash) values ('$R1', crypt('1234', gen_salt('bf', 4)))
      on conflict (personal_id) do update set hash = excluded.hash" >/dev/null
TP="$(q -c "select app.crear_enlace_piso('$SERVICIO')")"
q -c "select (app.canjear_enlace('$TP', '${D[18]}', 'piso', null)).id" >/dev/null
abrir_barrera_en 0.8; sleep 0.3
for i in $(seq 8); do
  { esperar_barrera; cat <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub', '${D[18]}', false) is null;
select (app.fn_desbloquear_piso('$R1', null, '9999')).resultado;
SQL
  } | q_tolerante > "$TMP/k_$i.out" &
done
wait
incorrectos=$(cat "$TMP"/k_*.out | grep -c '^incorrecto$' || true)
bloqueados=$(cat "$TMP"/k_*.out | grep -c '^pausado$' || true)
avisos=$(q -c "select count(*) from public.notificaciones where servicio_id = '$SERVICIO' and tipo = 'pin_bloqueado'")
[[ "$incorrectos" == 4 && "$bloqueados" == 4 ]] && bien "4 incorrectos y 4 pausados" \
  || { falla "incorrectos $incorrectos, pausados $bloqueados"; cat "$TMP"/k_*.out | grep -v '^t$\|^f$' | head -5; }
[[ "$avisos" == 1 ]] && bien "un solo aviso al jefe" || falla "avisos: $avisos"

echo "l) 5 canjes simultáneos de boletos de la misma persona (máximo 2 recordados)"
for i in 19 20 21 22 23; do
  q -c "select app.emitir_boleto('$R2', 'pin', sha256(convert_to('conc-l-$i', 'UTF8')), 'concurrencia', null)" > "$TMP/l_boleto_$i"
done
abrir_barrera_en 0.8; sleep 0.3
for i in 19 20 21 22 23; do
  { esperar_barrera; echo "select (app.canjear_boleto('$(cat "$TMP/l_boleto_$i")', '${D[$i]}', true, sha256(convert_to('conc-l-$i', 'UTF8')))).recordado;"; } \
    | q_tolerante > "$TMP/l_$i.out" &
done
wait
recordados=$(cat "$TMP"/l_*.out | grep -c '^t$' || true)
esta_vez=$(cat "$TMP"/l_*.out | grep -c '^f$' || true)
en_base=$(q -c "select count(*) from public.sesiones_dispositivo where personal_declarado_id = '$R2' and recordado and revocada_en is null")
[[ "$recordados" == 2 && "$esta_vez" == 3 && "$en_base" == 2 ]] && bien "2 recordados y 3 «solo esta vez»" \
  || { falla "recordados $recordados, solo esta vez $esta_vez, en la base $en_base"; cat "$TMP"/l_*.out | head -5; }

echo "m) dos canjes simultáneos del mismo código"
q -c "insert into privado.codigos_hospital (unidad_id, codigo) values ('$UNIDAD', 'conc-$CORRIDA')" >/dev/null
q -c "insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
      values ('$UNIDAD', '$SERVICIO', '$R3', 'pin', sha256(convert_to('conc-m-$CORRIDA', 'UTF8')), '$P1',
              now() + interval '10 minutes')" >/dev/null
for n in 1 2; do
  q -c "select boleto from app.canjear_codigo('conc-$CORRIDA', sha256(convert_to('conc-m-$CORRIDA', 'UTF8')),
          sha256(convert_to('conc-m-equipo-$n', 'UTF8')), 'concurrencia', null)" > "$TMP/m_boleto_$n"
done
abrir_barrera_en 0.8; sleep 0.3
n=0
for i in 24 25; do
  n=$((n + 1))
  { esperar_barrera; echo "select (app.canjear_boleto('$(cat "$TMP/m_boleto_$n")', '${D[$i]}', false, sha256(convert_to('conc-m-equipo-$n', 'UTF8')))).origen;"; } \
    | q_tolerante > "$TMP/m_$i.out" &
done
wait
entradas=$(cat "$TMP"/m_*.out | grep -c '^codigo$' || true)
sesiones=$(q -c "select count(*) from public.sesiones_dispositivo where personal_declarado_id = '$R3' and origen = 'codigo'")
gastado=$(q -c "select usado_en is not null from privado.codigos_acceso where personal_id = '$R3'")
[[ "$entradas" == 1 && "$sesiones" == 1 ]] && bien "entra uno solo" \
  || { falla "entradas $entradas, sesiones $sesiones"; cat "$TMP"/m_*.out | head -5; }
[[ "$gastado" == t ]] && bien "el código quedó gastado" || falla "código gastado: $gastado"

echo "e) dos jefes se desactivan mutuamente a la vez"
q_tolerante > "$TMP/e1.out" <<SQL &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$J1', true);
update public.personal set activo = false where id = '$P2';
select pg_sleep(1.5);
commit;
SQL
sleep 0.5
q_tolerante > "$TMP/e2.out" <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$J2', true);
update public.personal set activo = false where id = '$P1';
commit;
SQL
wait
jefes=$(q -c "select count(*) from public.personal where servicio_id = '$SERVICIO' and tipo = 'jefe' and activo")
[[ "$jefes" -ge 1 ]] && bien "queda al menos un jefe activo ($jefes)" || falla "el servicio quedó sin jefe activo"

exit $fallas
