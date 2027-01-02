S=/tmp/claude-0/s/031665339370/scratchpad; . $S/p479/medir.sh; P=$S/p504; DB=supabase_db_gestor-directivo; M=/home/user/gestor-directivo
until grep -q FIN180 $S/p180/todo.log; do sleep 10; done
until grep -q FIN505 $S/p505/costo.log; do sleep 3; done; sleep 2; bash $S/p180/otra.sh > $S/p180/otra.log 2>&1
psql -qAt -c "select pg_get_functiondef('app.censo_del_dia(uuid[])'::regprocedure)" > $P/censo-antes.sql; echo ';' >> $P/censo-antes.sql
git -C $M worktree add -q --detach $S/dev504 b04a7719f || exit 1
cp -al $S/dev489/node_modules $S/dev504/node_modules; cp $S/dev489/.env.local $S/dev504/
V=$S/dev504; mkdir -p $V/scripts/rendimiento/.salida; cp $S/dev489/scripts/rendimiento/.salida/{contrasena,latencia} $V/scripts/rendimiento/.salida/
cp $S/dev489/scripts/rendimiento/intermediario.mjs $V/scripts/rendimiento/; cp $P/grabar.mjs $V/scripts/rendimiento/carga/grabar504.mjs; cp $P/gentio.mjs $V/scripts/rendimiento/carga/gentio504.mjs
cd $V; psql -q -v ON_ERROR_STOP=1 -1 -f supabase/migrations/1580_lecturas_en_menos_consultas.sql && echo 1580 puesta || { echo MAL 1580; exit 1; }
psql -qAt -c "select pg_get_functiondef('app.censo_del_dia(uuid[])'::regprocedure)" > $P/censo-nuevo.sql; echo ';' >> $P/censo-nuevo.sql; psql -qc "notify pgrst, 'reload schema'"
scripts/rendimiento/montar.sh compilar > $P/build.log 2>&1 || { tail -20 $P/build.log; echo MAL compilar; exit 1; }
scripts/rendimiento/montar.sh arrancar | tail -1
for k in 1 2 3 4 5 6; do node --no-warnings scripts/rendimiento/carga/grabar504.mjs 2>&1 | grep -v '^    at'; [ -s scripts/rendimiento/.salida/grabacion.json ] && break; sleep 2; done
cp scripts/rendimiento/.salida/grabacion.json $P/a504.json || { echo MAL grabar; exit 1; }; scripts/rendimiento/montar.sh parar
export CON_PERSONA=1 MEZCLA=1 SIN_TAREA=0 VECINOS=20 POR_CAMBIOS=1
cpu(){ cat /sys/fs/cgroup/cpuacct/docker/$(docker inspect $DB --format {{.Id}})/cpuacct.usage; }
uno(){ # versión semilla [racha]
 local e="" g=$P/a504.json c=$P/censo-nuevo.sql; case $1 in hoy) g=$S/p176/hoy.json; c=$P/censo-antes.sql;; ac) e="CALMA=150";; todo) e="IO_RENGLON=1 CALMA=150 SIM=C";; hoyc) g=$S/p176/hoy.json; c=$P/censo-antes.sql; e="CALMA=150";; esac
 cp $g scripts/rendimiento/.salida/grabacion.json; psql -q -v ON_ERROR_STOP=1 -f $c || echo MAL censo
 docker ps -q --filter name=_gestor-directivo | xargs docker update --cpuset-cpus 0-1 >/dev/null; docker restart $DB >/dev/null; sleep 30; I=$(date -u +%FT%TZ)
 echo "## $1 semilla $2 racha ${3:-no}"; A=$(cpu)
 env $e SEMILLA=$2 RACHA=${3:-1} taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio504.mjs 50 60 300 ${4:-240} 2>&1 | grep -v NOTICE
 echo "  cpu de la base $(( ($(cpu) - A) / 1000000000 )) s · reinicios $(docker logs --since $I $DB 2>&1 | grep -c 'was terminated by signal 9')"; }
scripts/rendimiento/montar.sh soltar
uno hoy 1; uno a 1; uno ac 1; uno todo 1; uno a 1 6; uno ac 1 6; echo RONDA1
uno todo 2; uno ac 2; uno a 2; uno hoy 2; uno ac 2 6; uno a 2 6; echo RONDA2
uno a 3; uno hoy 3; uno todo 3; uno ac 3; uno hoy 3 6; uno a 3 6; uno ac 3 6
scripts/rendimiento/montar.sh soltar; echo FIN504
