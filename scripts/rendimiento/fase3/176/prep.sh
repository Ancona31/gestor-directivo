S=/tmp/claude-0/s/031665339370/scratchpad; . $S/p479/medir.sh; P=$S/p176; cd $S/dev489
psql -v ON_ERROR_STOP=1 -q -1 -f $P/variantes.sql && psql -v ON_ERROR_STOP=1 -q -1 -f $P/z_novedades.sql && echo variantes puestas || { echo MAL sql; exit 1; }
cp $P/grabar.mjs scripts/rendimiento/carga/grabar176.mjs; cp $P/mi-gentio.mjs scripts/rendimiento/carga/gentio176.mjs
for s in $(psql -qAt -c "select distinct servicio from medicion.sesiones"); do for m in piso quirofano; do psql -qAt -c "select app.leer_por_cambios('$s','$m',true)" >/dev/null; done; done
graba(){ scripts/rendimiento/montar.sh compilar >$P/build-$1.log 2>&1 || { tail -20 $P/build-$1.log; echo MAL compilar; exit 1; }
 scripts/rendimiento/montar.sh arrancar | tail -1; echo "== graba $1"; rm -f scripts/rendimiento/.salida/grabacion.json; for k in 1 2 3 4 5 6 7 8; do node --no-warnings scripts/rendimiento/carga/grabar176.mjs 2>&1 | grep -v "^    at"; [ -s scripts/rendimiento/.salida/grabacion.json ] && break; sleep 2; done; cp scripts/rendimiento/.salida/grabacion.json $P/$1.json; scripts/rendimiento/montar.sh parar; sleep 2; }
graba hoy
git apply $P/renglones.parche && SOLO_RELEER=1 graba b; git apply -R $P/renglones.parche
node -e 'const fs=require("fs");for(const a of ["hoy","b"]){const g=JSON.parse(fs.readFileSync("'$P'/"+a+".json"));for(const k in g)if(/^releer/.test(k)){const n=g[k].map(c=>c.ruta.split("?")[0].split("/").pop());console.log(a,k,n.length,"anclas:",n.filter(x=>/censo_del_dia|ms_semana|pase_de_visita|pendientes_del_servicio/.test(x)).join(","),"por id:",g[k].filter(c=>c.cuerpo?.includes("p_estancias")).length)}}'
echo FINP
