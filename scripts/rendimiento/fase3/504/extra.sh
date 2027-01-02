# la corrida que no arrancó (hoy, semilla 1): con las mismas piezas de todo.sh, al terminar
S=/tmp/claude-0/s/031665339370/scratchpad; until grep -q FIN504 $S/p504/todo.log; do sleep 10; done
. $S/p479/medir.sh; P=$S/p504; DB=supabase_db_gestor-directivo; cd $S/dev504
export CON_PERSONA=1 MEZCLA=1 SIN_TAREA=0 VECINOS=20 POR_CAMBIOS=1
eval "$(sed -n '/^cpu()/p;/^uno()/,/^ echo "  cpu/p' $P/todo.sh)"
# repite lo que no arrancó
grep -A12 '^## ' $P/todo.log | awk '/^## /{v=$0} /está apagado/{print v}' | while read _ v _ s _ r; do [ "$r" = no ] && uno $v $s < /dev/null || uno $v $s $r < /dev/null; done
scripts/rendimiento/montar.sh soltar; echo FINEXTRA
