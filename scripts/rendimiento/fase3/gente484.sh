. /tmp/claude-0/s/031665339370/scratchpad/p479/medir.sh
P=/tmp/claude-0/s/031665339370/scratchpad/p482; cd $P/../dev484; SV=$(cat $P/serv)
q(){ [ $1 = on ] && x=true || x=false; psql -qAt -c "select app.leer_por_cambios('$SV','piso',$x)" -c "notify pgrst,'reload schema'" >/dev/null; [ -n "$2" ] || cp $P/g-$1.json scripts/rendimiento/.salida/grabacion.json; sleep 4; }
scripts/rendimiento/montar.sh arrancar | tail -1
for v in off on; do q $v no; node --no-warnings scripts/rendimiento/carga/grabar.mjs 2>&1 | grep -v consultas; cp scripts/rendimiento/.salida/grabacion.json $P/g-$v.json; done
for v in off on on off; do q $v; for x in "pantallas.mjs jefe 15 5" "guardar.mjs 15 5"; do echo "## $v $x"; timeout 400 node --no-warnings scripts/rendimiento/$x 2>&1 | grep -v "^    at" | cut -c1-230; done; done
scripts/rendimiento/montar.sh parar; echo FING1
docker restart supabase_db_gestor-directivo >/dev/null; sleep 20; scripts/rendimiento/montar.sh limitar; sleep 20
[ "$(docker inspect supabase_db_gestor-directivo --format {{.HostConfig.Memory}})" = 1073741824 ] || { echo MAL sin limite; exit 1; }
for v in off on on off off on; do q $v; echo "## $v 50"; [ $v = on ] && export POR_CAMBIOS=1 || export POR_CAMBIOS=0; CON_PERSONA=1 taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio.mjs 50 60 300 120 2>&1 | head -12; sleep 30; done
scripts/rendimiento/montar.sh soltar; q off; echo FING
