# mem.sh <segundos>: cada 5 s, memoria propia de la base y de cada conexión de la app
C=$(docker inspect supabase_db_gestor-directivo --format '{{.Id}}'); M=/sys/fs/cgroup/memory/docker/$C; F=$(( $(date +%s) + $1 ))
while [ $(date +%s) -lt $F ]; do
 a=$(awk '/^total_rss |^rss /{r=$2}/^(total_)?shmem /{s=$2}/^(total_)?mapped_file /{m=$2}END{printf "%d %d",r/1048576,m/1048576}' $M/memory.stat)
 c=$(docker top supabase_db_gestor-directivo -eo pid,cmd 2>/dev/null | awk '/authenticator postgres/{print $1}' | while read p; do awk '/^Anonymous/{print int($2/1024)}' /proc/$p/smaps_rollup 2>/dev/null; done | sort -n | awk '{t+=$1;n++;x=$1}END{printf "%d %d %d",n,t,x}')
 echo "$(date +%T) $a $c"; sleep 5; done
