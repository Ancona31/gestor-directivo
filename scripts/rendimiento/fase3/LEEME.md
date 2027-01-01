# Cómo se midió el 1-ene-2027 (`develop` 75a15bf1d)

Solo base local y datos ficticios. Esta rama no se une; copia estos archivos a tu árbol.

1. Base nueva y demo: `scripts/supabase-local.sh arrancar` (con la base vacía), `montar.sh datos`, `carga/gente.sql`, `montar.sh compilar`, `montar.sh arrancar`.
2. `node scripts/rendimiento/carga/grabar.mjs` con la versión que se mide (graba qué consultas hace cada pantalla al entrar y al releer).
3. `montar.sh parar`; `montar.sh limitar` (2 núcleos y 1 GB: la base se cae y vuelve una vez; espera 15 s).
4. `taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs 50 60 300 120`, dos veces por versión, 40 s entre una y otra, sin nada más corriendo. Con 50 sin guardar: `50 60 0 90`.
5. Qué pesa en la base: antes, `select extensions.pg_stat_statements_reset()`; después, `select calls, mean_exec_time, total_exec_time, query from extensions.pg_stat_statements where toplevel order by 3 desc`.
6. Una lectura sola, con lo que gasta cada función por dentro: `psql -U supabase_admin -v f=censo_del_dia -f fase3/por-funcion.sql` (la cuenta por función hace más lenta la lectura; para el tiempo, sin `track_functions`).
7. `montar.sh soltar` al terminar.

`gentio.mjs` supone que cada guardado hace releer a todos la pantalla que tienen abierta, con lo grabado en el paso 2. Cuando la app lea solo lo que cambió, hay que adaptarlo antes de comparar (lo hace Rendimiento).
`base-1-ene.jsonl`: las corridas de ese día, en ms.
