# una conexión que repite las lecturas grabadas; cuenta su memoria tras cada vuelta
import json,subprocess,sys,os
S='/tmp/claude-0/s/031665339370/scratchpad'
extra=sys.argv[1] if len(sys.argv)>1 else ''
vueltas=int(sys.argv[2]) if len(sys.argv)>2 else 12
g=json.load(open(S+'/p176/hoy.json')); vistos={}
for l in g.values():
    for c in l:
        if c['metodo']!='POST' or '/rpc/' not in c['ruta']: continue
        vistos.setdefault((c['ruta'].split('/')[-1].split('?')[0],c['cuerpo']),1)
def q(s): return "'"+s.replace("'","''")+"'"
fila=subprocess.run(['psql','-qAt','-c',"select usuario,sesion from medicion.sesiones order by n limit 1"],capture_output=True,text=True).stdout.strip().split('|')
cl=json.dumps(dict(sub=fila[0],session_id=fila[1],role='authenticated',aud='authenticated',is_anonymous=True))
import re
tipos={}
out=subprocess.run(['psql','-qAt','-F','|','-c',"select proname, a, format_type(t,null) from pg_proc p join pg_namespace n on n.oid=pronamespace, unnest(proargnames[1:pronargs], proargtypes::oid[]) u(a,t) where nspname='app'"],capture_output=True,text=True).stdout
for l in out.splitlines():
    f,a,t=l.split('|'); tipos[f,a]=t
sql=[f"update privado.actividad_sesiones set actividad_en=now(), desbloqueada_en=now(), bloqueada_en=null where sesion_id in (select usuario from medicion.sesiones);",
 "load 'supautils'; "+extra, "\\o /dev/null"]
una=[]
for (f,c) in vistos:
    d=json.loads(c or '{}'); cols=', '.join(f'"{k}" {tipos.get((f,k),"text")}' for k in d)
    if d: s=f"with a as (select * from json_to_record($x${json.dumps(d)}$x$::json) as _({cols})) select app.{f}({', '.join(f'{chr(34)}{k}{chr(34)} => a.{chr(34)}{k}{chr(34)}' for k in d)}) from a;"
    else: s=f"select app.{f}();"
    una.append(f"begin; select set_config('role','authenticated',true), set_config('request.jwt.claims',{q(cl)},true), set_config('request.headers','{{}}',true), set_config('search_path','app, public, extensions',true); {s} rollback;")
m="select {v}, pg_size_pretty(sum(total_bytes)) total, pg_size_pretty(sum(total_bytes) filter (where name in ('CachedPlan'))) plan, pg_size_pretty(sum(total_bytes) filter (where name in ('CachedPlanSource','CachedPlanQuery'))) fuente, pg_size_pretty(sum(total_bytes) filter (where name ilike '%PL/pgSQL%')) plpgsql, pg_size_pretty(sum(total_bytes) filter (where name ='CacheMemoryContext' or name like 'index info' or name like 'relation rules')) catalogo, count(*) filter (where name='CachedPlan') nplan, pg_backend_pid() from pg_backend_memory_contexts;"
for v in range(1,vueltas+1):
    sql+=una
    if v in (1,2,5,6,8,12,20,vueltas): sql+=["\\o",f"\\! sleep 0.1", m.format(v=v), f"\\! P=$(docker top supabase_db_gestor-directivo -eo pid,cmd | awk '/supabase_admin postgres .*(idle|SELECT)/{{print $1}}' | tail -1); grep -E 'Anonymous|^Rss' /proc/$P/smaps_rollup | tr '\\n' ' '; echo","\\o /dev/null"]
sql+=["\\o","select name, left(ident,90), count(*), pg_size_pretty(sum(total_bytes)) from pg_backend_memory_contexts group by 1,2 order by sum(total_bytes) desc limit 14;"]
open(S+'/p180/una.sql','w').write('\n'.join(sql))
r=subprocess.run(['psql','-qAt','-F',' | ','-f',S+'/p180/una.sql'],capture_output=True,text=True,env={**os.environ,'PGUSER':'supabase_admin'})
print(len(vistos),'funciones y argumentos');print(r.stdout[-5000:]);e=r.stderr.splitlines();print(len(e),'errores');print('\n'.join(sorted(set(x.split('ERROR')[-1] for x in e if 'ERROR' in x))[:8]))
