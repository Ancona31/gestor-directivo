S=/tmp/claude-0/s/031665339370/scratchpad; . $S/p479/medir.sh; P=$S/p492; cd $S/dev489
H=6c65dc716a4de26d257f376738c3671e772eff52
git checkout -q --detach $H || { echo MAL checkout; exit 1; }
psql -v ON_ERROR_STOP=1 -q -1 -f supabase/migrations/1559_lo_que_no_ve_quirofano.sql && echo 1559 puesta || { echo MAL 1559; exit 1; }
(cd supabase/tests; for t in 1546 1547 1550 1551 1556 1557 1559 999 1486; do f=$(ls ${t}_*.sql|head -1); PGUSER=supabase_admin psql -v ON_ERROR_STOP=1 -q -f $f >$P/t$t.log 2>&1 && echo "ok $f" || { echo "MAL $f"; tail -4 $P/t$t.log; }; done)
scripts/rendimiento/montar.sh compilar >$P/build.log 2>&1 || { tail -20 $P/build.log; echo MAL compilar; exit 1; }
bash $P/grabar.sh off off; bash $P/grabar.sh on on
TODOS=$(psql -qAt -c "select distinct servicio from medicion.sesiones")
q(){ [ $1 = off ] && x=false || x=true; for s in $TODOS; do for m in piso quirofano; do psql -qAt -c "select app.leer_por_cambios('$s','$m',$x)" >/dev/null; done; done; sleep 4; }
docker restart supabase_db_gestor-directivo >/dev/null; sleep 20; scripts/rendimiento/montar.sh limitar; sleep 20
[ "$(docker inspect supabase_db_gestor-directivo --format {{.HostConfig.Memory}})" = 1073741824 ] || { echo MAL sin limite; exit 1; }
export CON_PERSONA=1 VER_DE=$P/off.json MEZCLA=1
uno(){ q $1; cp $P/$1.json scripts/rendimiento/.salida/grabacion.json; export POR_CAMBIOS=1 SIN_TAREA=0; [ $1 = off ] && export POR_CAMBIOS=0; [ $1 = ayer ] && export SIN_TAREA=1; shift; taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio.mjs "$@" 2>&1 | grep -v NOTICE; }
export VECINOS=0
for par in "1 off ayer on" "2 on ayer off"; do set -- $par; export SEMILLA=$1; shift; for v in "$@"; do echo "## SOLA $v semilla $SEMILLA"; uno $v 1 12 8 150; sleep 5; done; done
export VECINOS=20
for par in "1 off ayer on" "2 on off ayer" "3 ayer on off"; do set -- $par; export SEMILLA=$1; shift; for v in "$@"; do echo "## 50 $v semilla $SEMILLA"; uno $v 50 60 300 240; sleep 30; done; done
scripts/rendimiento/montar.sh soltar; q off; echo FING
