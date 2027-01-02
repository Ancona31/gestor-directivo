S=/tmp/claude-0/s/031665339370/scratchpad; . $S/p479/medir.sh; P=$S/p175; cd $S/dev489
[ -n "$(psql -qAt -c "select to_regprocedure('app.sim_ms_renglones(uuid[],date[])')")" ] || psql -v ON_ERROR_STOP=1 -q -1 -f $P/sim.sql || { echo MAL sim; exit 1; }
psql -q -c "notify pgrst, 'reload schema'"
cp $P/gentio.mjs scripts/rendimiento/carga/gentio175.mjs
TODOS=$(psql -qAt -c "select distinct servicio from medicion.sesiones")
for s in $TODOS; do for m in piso quirofano; do psql -qAt -c "select app.leer_por_cambios('$s','$m',true)" >/dev/null; done; done
docker restart supabase_db_gestor-directivo >/dev/null; sleep 20; scripts/rendimiento/montar.sh limitar; sleep 20
[ "$(docker inspect supabase_db_gestor-directivo --format {{.HostConfig.Memory}})" = 1073741824 ] || { echo MAL sin limite; exit 1; }
cp $S/p497/on.json scripts/rendimiento/.salida/grabacion.json
export CON_PERSONA=1 VER_DE=$S/p497/off.json MEZCLA=1 SIN_TAREA=0 VECINOS=20 POR_CAMBIOS=1
uno(){ taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio175.mjs "$@" 2>&1 | grep -v NOTICE; }
if [ "$1" = ensayo ]; then export SEMILLA=1; for v in B C; do echo "## ensayo $v"; SIM=$v uno 50 60 300 60; done; scripts/rendimiento/montar.sh soltar; exit 0; fi
for par in "1 A B C" "2 C A B" "3 B C A"; do set -- $par; export SEMILLA=$1; shift; for v in "$@"; do echo "## $v semilla $SEMILLA"; SIM=$v uno 50 60 300 240; sleep 30; done; done
scripts/rendimiento/montar.sh soltar; echo FING
