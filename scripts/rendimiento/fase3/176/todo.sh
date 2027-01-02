# todo.sh [n ...]: rondas (semillas). Versiones: hoy, a, b, ab, abc, techo
S=/tmp/claude-0/s/031665339370/scratchpad; . $S/p479/medir.sh; P=$S/p176; cd $S/dev489
for s in $(psql -qAt -c "select distinct servicio from medicion.sesiones"); do for m in piso quirofano; do psql -qAt -c "select app.leer_por_cambios('$s','$m',true)" >/dev/null; done; done
docker restart supabase_db_gestor-directivo >/dev/null; sleep 20; scripts/rendimiento/montar.sh limitar; sleep 20
[ "$(docker inspect supabase_db_gestor-directivo --format {{.HostConfig.Memory}})" = 1073741824 ] || { echo MAL sin limite; exit 1; }
cp $P/hoy.json scripts/rendimiento/.salida/grabacion.json; cp $P/mi-gentio.mjs scripts/rendimiento/carga/gentio176.mjs
export CON_PERSONA=1 MEZCLA=1 SIN_TAREA=0 VECINOS=20 POR_CAMBIOS=1
uno(){ local v=$1; shift; local e=""; case $v in a) e="LIGERO=1";; b) e="IO_RENGLON=1";; ab) e="LIGERO=1 IO_RENGLON=1";; abc) e="LIGERO=1 IO_RENGLON=1 CALMA=150";; techo) e="SIN_IO=1";; esac
 env $e taskset -c 2,3 node --no-warnings scripts/rendimiento/carga/gentio176.mjs "$@" 2>&1 | grep -v NOTICE; }
for par in "1 hoy a b ab abc techo" "2 techo abc ab b a hoy" "3 b abc hoy techo a ab"; do set -- $par; export SEMILLA=$1; shift; for v in "$@"; do echo "## $v semilla $SEMILLA"; uno $v 50 60 300 240; sleep 25; done; done
scripts/rendimiento/montar.sh soltar; echo FING
