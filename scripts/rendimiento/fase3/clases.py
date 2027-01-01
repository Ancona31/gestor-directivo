"""Por cada tabla: cambia datos dentro de una transacción que siempre se deshace y compara lo que lee cada
pantalla del piso con las clases que quedan anotadas. Si la pantalla cambió y ninguna clase es suya, no se
enteraría. Solo base local, datos ficticios."""
import json
import os
import re
import subprocess
import sys
from urllib.parse import parse_qsl, urlsplit

R = "/tmp/claude-0/s/031665339370/scratchpad/dev484/scripts/rendimiento/.salida/grabacion.json"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 1
SOLO = sys.argv[2].split(",") if len(sys.argv) > 2 else None
P = ["paciente", "pendiente", "estudio", "guardia", "ajuste"]
CL = {"censo": P + ["persona"], "hoy": P + ["pase"], "pase": P + ["pase", "material"], "pendientes": P}
ENV = dict(os.environ, PGPASSWORD="postgres", PGHOST="127.0.0.1", PGPORT="54322", PGDATABASE="postgres", PGUSER="postgres")


def psql(q):
    r = subprocess.run(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], input=q, env=ENV, capture_output=True, text=True)
    return r.stdout.strip(), r.stderr.strip()


def lit(v):
    if v is None:
        return "null"
    if isinstance(v, list):
        v = "{" + ",".join(str(x) for x in v) + "}"
    elif isinstance(v, dict):
        v = json.dumps(v)
    elif isinstance(v, bool):
        v = str(v).lower()
    return "'" + str(v).replace("'", "''") + "'"


NO = re.compile(r"^(huella_de_la_pantalla|cambios_|en_vivo_|fn_|prioritarios_version|user$|token$|quirofano_)")
g = json.load(open(R))
lecturas, apartadas = {}, set()
for pag in CL:
    for c in g["entrar_" + pag]:
        u = urlsplit(c["ruta"])
        n = u.path.split("/")[-1]
        if not u.path.startswith("/rest/") or NO.match(n):
            continue
        esq = c.get("esquemaEscribe") or c.get("esquemaLee") or "public"
        if "/rpc/" in u.path:
            a = json.loads(c["cuerpo"]) if c.get("cuerpo") else dict(parse_qsl(u.query))
            q = f"select jsonb_agg(to_jsonb(x)) from {esq}.{n}({', '.join(f'{k} => {lit(v)}' for k, v in a.items() if k != 'select')}) x"
        else:
            sel = dict(parse_qsl(u.query)).get("select", "*")
            cols = [x.split(":")[-1] for x in re.sub(r"\([^()]*\)", "", sel).split(",")]
            cols = [x for x in cols if re.fullmatch(r"[a-z_0-9]+", x)]
            q = f"select jsonb_agg(to_jsonb(x)) from (select {', '.join(cols) if cols and '(' not in sel else '*'} from {esq}.{n}) x"
            apartadas.add(n)
        lecturas.setdefault((n, q), set()).add(pag)
print("lecturas", len(lecturas), "· de tabla (aproximadas):", sorted(apartadas))

an = "true" if N < 1000 else "false"
SESION = f"""
select s.usuario u, s.sesion se from medicion.sesiones s where n={N} \\gset
select set_config('request.jwt.claims',json_build_object('sub',:'u','session_id',:'se','role','authenticated','aud','authenticated','is_anonymous',{an})::text,true) is null, set_config('request.headers','{{"user-agent":"x"}}',true) is null;
update privado.actividad_sesiones set actividad_en=now(), desbloqueada_en=now(), bloqueada_en=null;
"""
FOTO = """create function pg_temp.foto(t text) returns void language plpgsql as $f$ declare r record; v jsonb; begin
 for r in select * from lee order by i loop
  begin execute r.q into v; exception when others then v := to_jsonb('ERR '||sqlerrm); end;
  insert into fotos values (t, r.i, (select jsonb_agg(e order by e::text) from jsonb_array_elements(case when jsonb_typeof(v)='array' then v else jsonb_build_array(v) end) e)::text);
 end loop; end $f$; grant execute on function pg_temp.foto(text) to authenticated;"""
clave = list(lecturas)
LEE = "create temp table lee(i int,q text) on commit drop; create temp table fotos(t text,i int,v text) on commit drop; grant all on lee, fotos to authenticated;\n" + "".join(
    f"insert into lee values ({i},{lit(k[1])});\n" for i, k in enumerate(clave)
)

serv = psql("select servicio_id from public.estancias where egreso_en is null group by 1 order by count(*) desc limit 1")[0]
tablas = psql(
    """select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=relnamespace where relkind='r' and nspname in ('public','privado')
 and exists(select from pg_attribute where attrelid=c.oid and attname in('servicio_id','unidad_id') and not attisdropped)
 and c.relname !~ '^(registro_|sesiones_|actividad_|segundo_|lectura_por)' order by 1"""
)[0].split("\n")


def expr(n, ty, tt):
    q = f'"{n}"'
    if re.match("text$|character", ty):
        return q + "||' zz'"
    if ty == "boolean":
        return "not " + q
    if re.match("smallint|integer|bigint|numeric", ty):
        return q + "+1"
    if ty.startswith("timestamp"):
        return q + "-interval '3 hours'"
    if ty == "date":
        return q + "-1"
    if tt == "e":
        return f"(select e from unnest(enum_range(null::{ty})) e where e<>{q} order by random() limit 1)"
    if ty == "text[]":
        return q + "||'zz'::text"
    return None


fallas = 0
resumen = {}
for t in tablas:
    if SOLO and t not in SOLO:
        continue
    cols = [x.split("|") for x in psql(f"select attname, format_type(atttypid,atttypmod), (select typtype from pg_type where oid=atttypid) from pg_attribute where attrelid='{t}'::regclass and attnum>0 and not attisdropped and attgenerated=''")[0].split("\n")]
    nombres = {c[0] for c in cols}
    filtro = f"servicio_id='{serv}'" if "servicio_id" in nombres else f"unidad_id=(select unidad_id from public.servicios where id='{serv}')"
    fecha = next((c[0] for c in cols if re.search("creado_en|registrado_en|visto_en|capturad", c[0])), None)
    orden = f'order by "{fecha}" desc' if fecha else ""
    cambios = ""
    for c in cols:
        n = c[0]
        if re.search("_id$|^id$|clave_idem|^tx|auth_user", n) or (t == "public.personal" and not re.search("nombre|grado|guardia", n)):
            continue
        e = expr(*c)
        if not e:
            continue
        for lim in (60, 1):
            cambios += f"""begin update {t} set "{n}"={e} where "{n}" is not null and ctid in (select ctid from {t} where {filtro} {orden} limit {lim}); hecho := true; exception when others then hecho := false; end; if not hecho then\n"""
        cambios += "null; end if; end if;\n"
    if not cambios:
        continue
    sal, err = psql(
        f"""begin;
{LEE}{FOTO}
do $$ declare x record; begin for x in select tgname from pg_trigger where tgrelid='{t}'::regclass and tgname like 'anotar\\_%' loop execute format('alter table {t} enable always trigger %I', x.tgname); end loop; end $$;
{SESION}
set local role authenticated; select pg_temp.foto('a') is null; select pg_temp.foto('b') is null; reset role;
set local session_replication_role=replica;
do $$ declare hecho boolean; begin {cambios} end $$;
set local session_replication_role=origin;
set local role authenticated; select pg_temp.foto('c') is null; reset role;
select 'CLASES|'||coalesce(string_agg(distinct clase,','),'') from privado.registro_cambios where tx=pg_current_xact_id() and alcance in ('servicio','hospital');
select 'CAMBIO|'||c.i from fotos c join fotos b on b.i=c.i and b.t='b' join fotos a on a.i=c.i and a.t='a' where c.t='c' and a.v is not distinct from b.v and c.v is distinct from b.v;
select 'ERR|'||i||'|'||left(v,120) from fotos where t='a' and v like '["ERR%';
rollback;"""
    )
    if err:
        print("FALLO", t, err[:300])
        continue
    L = [x.split("|") for x in sal.split("\n")]
    cl = [x for l in L if l[0] == "CLASES" for x in l[1].split(",") if x]
    if t == tablas[0] or SOLO:
        for l in L:
            if l[0] == "ERR":
                print("  lectura con error:", clave[int(l[1])][0], l[2])
    pag = {}
    for l in L:
        if l[0] == "CAMBIO":
            k = clave[int(l[1])]
            for p in lecturas[k]:
                pag.setdefault(p, set()).add(k[0])
    resumen[t] = (cl, sorted(pag))
    for p, f in pag.items():
        if not set(cl) & set(CL[p]):
            fallas += 1
            print("NO SE ENTERA", p, "|", t, "|", cl, "|", sorted(f), flush=True)
print("con cambio visible:", {k: v for k, v in resumen.items() if v[1]})
print("FIN", "tablas", len(resumen), "fallas", fallas)
