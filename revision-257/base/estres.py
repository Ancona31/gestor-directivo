from dos import *
import random,collections,sys
def corre(bd,de,on,nuevo,seg=20):
  nueva(bd,de,on); B=bd; D=pg("select zz.dia('ua')::text",B)[0][0]
  ids=dict(pg("select n,id::text from zz.t",B)); q=[ids['q1'],ids['q2'],ids['q3']]
  cu=collections.Counter(); fin=time.time()+seg
  def hilo(quien,sem):
    R=random.Random(sem); c=Con(B,quien)
    vis=lambda **k: "null" if R.random()<.3 else "'"+json.dumps(k).replace("'","''")+"'"
    while time.time()<fin:
      v=R.randint(0,4); x=(lambda s: (f",p_visto=>{s},p_clave=>gen_random_uuid()" if nuevo else ""))
      op=R.choice(["dat","dat","cod","mes","req","turno","una","proc","cola","mover","dur","est"])
      don=R.randint(0,2)
      f={"dat":lambda: f"fn_ms_datos('{ids[R.choice(['p','p2'])]}',null,null,'{{\"paquetes\":{v+1},\"tipo\":\"O+\"}}','n{v}'{x(vis(notas='n%d'%R.randint(0,4),sangre=None))})",
       "cod":lambda: f"fn_completar_codigo('{ids[R.choice(['p2','cod','con','fic'])]}','47.01','c{v}',null,null{x(vis(operacion=None))})",
       "mes":lambda: f"fn_mesa_completar_codigo('cirugia','{ids[R.choice(['cod','con'])]}','47.09','m{v}'{x(vis(operacion={'codigo':'47.01','texto':'c%d'%v}))})",
       "est":lambda: f"fn_mesa_completar_codigo('estancia','{'%s'}','47.09','m{v}'{x(vis(operacion=None))})"%pg_e[R.randint(0,1)],
       "req":lambda: f"fn_mesa_requisitos('cirugia','{ids[R.choice(['con','cod','fic'])]}','{{\"donadores\":{don}}}'{x(vis(donadores=R.randint(0,2)))})",
       "turno":lambda: f"fn_mesa_poner_anestesiologo('{D}','{ids['propia-a']}','matutino',null,'Dr. {v}'{x(vis(nombre='Dr. %d'%R.randint(0,4)))})",
       "una":lambda: f"fn_mesa_poner_anestesiologo('{D}',null,null,'{ids[R.choice(['p','p2'])]}','Dr. {v}'{x(vis(nombre='Dr. %d'%R.randint(0,4)))})",
       "proc":lambda: f"fn_mesa_poner_procedencia(zz.k('prog-otro'),'Cama {v+1}'{x(vis(procedencia='Cama %d'%R.randint(1,5)))})",
       "cola":lambda: (lambda o: f"fn_ordenar_cola('externa','{{{','.join(o)}}}'{x(vis(orden=R.sample(q,3),lista=q))})")(R.sample(q,3)),
       "mover":lambda: f"fn_ms_mover('{ids[R.choice(['p','p2'])]}',null,'{ids['propia-a']}','{D}','{R.choice(['matutino','vespertino'])}',{R.randint(1,2)}::smallint)",
       "dur":lambda: f"fn_ms_duracion('{ids[R.choice(['p','p2'])]}',null,{R.choice([60,70,80])})"}[op]()
      r=c.x(f); cu[(op,r[0] if r[0]!='ok' else 'ok')]+=1
      if r[0] not in('ok','PT409','P0001','P0002'): cu[("DETALLE",op,r[0],str(r[3])[:120])]+=1
  global pg_e; pg_e=[pg("select zz.k('e2')::text",B)[0][0],pg("select zz.k('e3')::text",B)[0][0]]
  hs=[threading.Thread(target=hilo,args=(p,i)) for i,p in enumerate(["ana","beto","ana","beto","mod","beto"][:6])]
  [h.start() for h in hs]; [h.join(seg+30) for h in hs]
  print(de,"on" if on else "off","nuevo" if nuevo else "viejo","vivos",sum(h.is_alive() for h in hs),"llamadas",sum(v for k,v in cu.items() if k[0]!="DETALLE"), collections.Counter({}) )
  t=collections.Counter()
  for k,v in cu.items():
    if k[0]!="DETALLE": t[k[1]]+=v
    else: print("   ",k,v)
  print("   ",dict(t))
corre("r257d","r257b",True,True); corre("r257d","r257b",False,True); corre("r257d","r257b",False,False); corre("r257e","r257a",None,False)
