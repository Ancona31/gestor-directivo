S=/tmp/claude-0/s/031665339370/scratchpad; . $S/p479/medir.sh; P=$S/p180; cd $S/dev489
R=supabase_rest_gestor-directivo; DB=supabase_db_gestor-directivo
cp $S/p176/hoy.json scripts/rendimiento/.salida/grabacion.json
export CON_PERSONA=1 MEZCLA=1 SIN_TAREA=0 VECINOS=20 POR_CAMBIOS=1 SEMILLA=1
conexiones(){ # 10 = el contenedor de siempre; otro número = uno igual con ese tope
 docker rm -f rest180 >/dev/null 2>&1; if [ $1 = 10 ]; then docker start $R >/dev/null; return; fi
 docker stop $R >/dev/null; (umask 077; docker inspect $R --format '{{range .Config.Env}}{{println .}}{{end}}' | grep PGRST > $P/.env180)
 docker run -d --name rest180 --cpuset-cpus 0-1 --network supabase_network_gestor-directivo --network-alias rest --network-alias $R --env-file $P/.env180 -e PGRST_DB_POOL=$1 $(docker inspect $R --format '{{.Config.Image}}') >/dev/null; rm -f $P/.env180; docker restart supabase_kong_gestor-directivo >/dev/null; }
uno(){ # nombre conexiones tope reportes personas cada guarda segundos
 echo "## $1 · conexiones $2 · tope $3 · reportes $4"
 scripts/rendimiento/montar.sh soltar >/dev/null; docker ps -q --filter name=_gestor-directivo | xargs docker update --cpuset-cpus 0-1 >/dev/null
 docker restart $DB >/dev/null; sleep 20; [ $3 = 1g ] && scripts/rendimiento/montar.sh limitar >/dev/null; conexiones $2; sleep 15
 echo "  tope puesto: $(cat /sys/fs/cgroup/memory/docker/$(docker inspect $DB --format '{{.Id}}')/memory.limit_in_bytes)"
 I=$(date -u +%FT%TZ); bash $P/mem.sh $8 > $P/mem-$1.txt & 
 [ $4 = si ] && taskset -c 2,3 node --no-warnings $P/jefe.mjs $8 6 > $P/jefe-$1.txt 2>&1 &
 taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio.mjs $5 $6 $7 $(( $8 - 12 )) 240 2>&1 | grep -v NOTICE
 sleep 12; [ $4 = si ] && cat $P/jefe-$1.txt
 awk '{if($2>m)m=$2;if($2+$3>t)t=$2+$3;if($5>c){c=$5;n=$4}if($6>u)u=$6;if($6){s+=$6}}END{print "  MEM propia máx",m,"· con lo compartido",t,"· conexiones",n,"suman",c,"· la mayor",u}' $P/mem-$1.txt
 awk 'NR%24==1{printf " %s:%s/%s",$1,$2,$5}END{print ""}' $P/mem-$1.txt
 echo "  reinicios: $(docker logs --since $I $DB 2>&1 | grep -c 'was terminated by signal 9')"; }
uno rep 10 no si 50 60 300 360
uno tope 10 1g no 50 60 300 600
uno toperep 10 1g si 50 60 300 600
uno tope5rep 5 1g si 50 60 300 600
conexiones 10; docker restart supabase_kong_gestor-directivo >/dev/null; scripts/rendimiento/montar.sh soltar; echo FIN180B
