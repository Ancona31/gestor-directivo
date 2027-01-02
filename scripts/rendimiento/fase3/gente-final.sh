. /tmp/claude-0/s/031665339370/scratchpad/p479/medir.sh
S=/tmp/claude-0/s/031665339370/scratchpad; P=$S/p490; mkdir -p $P; cd $S/dev489
TODOS=$(psql -qAt -c "select distinct servicio from medicion.sesiones")
q(){ [ $1 = on ] && x=true || x=false; for s in $TODOS; do for m in piso quirofano; do psql -qAt -c "select app.leer_por_cambios('$s','$m',$x)" >/dev/null; done; done; sleep 4; }
if [ "$1" = grabar ]; then
scripts/rendimiento/montar.sh arrancar | tail -1
for v in off on; do q $v; echo "== $v"; node --no-warnings scripts/rendimiento/carga/grabar.mjs 2>&1; cp scripts/rendimiento/.salida/grabacion.json $P/g-$v.json; done
scripts/rendimiento/montar.sh parar; q off; exit
fi
docker restart supabase_db_gestor-directivo >/dev/null; sleep 20; scripts/rendimiento/montar.sh limitar; sleep 20
[ "$(docker inspect supabase_db_gestor-directivo --format {{.HostConfig.Memory}})" = 1073741824 ] || { echo MAL sin limite; exit 1; }
export CON_PERSONA=1 VER_DE=$P/g-off.json VECINOS=20 CAMAS=1
for par in "1 off on" "2 on off" "3 off on" "4 on off"; do set -- $par; export SEMILLA=$1; for v in $2 $3; do q $v; cp $P/g-$v.json scripts/rendimiento/.salida/grabacion.json; [ $v = on ] && export POR_CAMBIOS=1 || export POR_CAMBIOS=0; echo "## $v semilla $SEMILLA"; taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio.mjs 50 60 300 180 2>&1 | head -18; sleep 30; done; done
scripts/rendimiento/montar.sh soltar; q off; echo FING
