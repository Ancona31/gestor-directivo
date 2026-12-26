import sys,json,threading,time,uuid
sys.path.insert(0,"/tmp/claude-0/s/083884356548/scratchpad/r257/py")
import psycopg2
C="postgresql://postgres:postgres@localhost/"
def pg(sql,bd="postgres"):
  c=psycopg2.connect(C+bd); c.autocommit=True; k=c.cursor(); k.execute(sql); r=k.fetchall() if k.description else None; c.close(); return r
def nueva(bd,de="r257b",on=True):
  pg(f"drop database if exists {bd} with (force)"); pg(f"create database {bd} template {de}")
  if on is not None: pg("select app.proteger_guardados(zz.k(x),'quirofano',%s) from unnest(array['sa','sc']) x"%on,bd)
class Con:
  def __init__(s,bd,quien):
    s.c=psycopg2.connect(C+bd); s.k=s.c.cursor(); s.k.execute("set role authenticated"); s.k.execute("do $$ begin perform set_config('request.jwt.claim.sub', zz.k('%s')::text,false), set_config('request.jwt.claims','{\"session_id\":\"%s\"}',false); end $$"%(quien,uuid.uuid4())); s.c.commit()
  def x(s,q,commit=True):
    try:
      s.k.execute("select app."+q); r=s.k.fetchone()[0]
      if commit: s.c.commit()
      return ("ok",r)
    except psycopg2.Error as e:
      s.c.rollback(); d=e.diag
      return (d.sqlstate,d.message_hint,d.message_detail,d.message_primary)
def corto(r):
  if r[0]=="ok": return "ok "+json.dumps(r[1],default=str)[:90]
  try: return r[0]+" "+" ; ".join(f"{x['dato']}={json.dumps(x['ahora'],ensure_ascii=False)[:90]} por {(x['por'] or {}).get('nombre')} en {'si' if x['en'] else None}" for x in json.loads(r[2])["datos"])
  except Exception: return " ".join(str(z) for z in r)
def lavez(bd,a,qa,b,qb,cierra="commit"):
  A,B=Con(bd,a),Con(bd,b); ra=A.x(qa,False); out={}
  th=threading.Thread(target=lambda: out.update(r=B.x(qb))); th.start(); time.sleep(.35); espera=th.is_alive()
  getattr(A.c,cierra)(); th.join(15); A.c.close(); B.c.close(); return ra,out.get("r",("COLGADO",)),espera
