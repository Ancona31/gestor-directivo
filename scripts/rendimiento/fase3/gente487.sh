. /tmp/claude-0/s/031665339370/scratchpad/p479/medir.sh
S=/tmp/claude-0/s/031665339370/scratchpad; P=$S/p487; cd $S/dev487
export POR_CAMBIOS=0 CON_PERSONA=1 VER_TODO=1
docker restart supabase_db_gestor-directivo >/dev/null; sleep 20; scripts/rendimiento/montar.sh limitar; sleep 20
[ "$(docker inspect supabase_db_gestor-directivo --format {{.HostConfig.Memory}})" = 1073741824 ] || { echo MAL sin limite; exit 1; }
g(){ cp $P/g-$1.json scripts/rendimiento/.salida/grabacion.json; echo "## $1 $2"; taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio.mjs $2 $3 $4 $5 2>&1 | head -14; }
export VISTAS=egreso,protocolo,programar,sin-protocolo,cama,censo
for v in ant dev dev ant; do g $v 1 1 0 100; done
export VISTAS=egreso,protocolo,programar,cama,censo,hoy
for v in dev ant ant dev dev ant; do g $v 50 60 300 120; sleep 30; done
scripts/rendimiento/montar.sh soltar; echo FING
