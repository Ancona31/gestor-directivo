from dos import *
import statistics
nueva("r257m0","r257a",None); nueva("r257m1","r257b",False); nueva("r257m2","r257b",True)
cs={"dev":Con("r257m0","ana"),"apagado":Con("r257m1","ana"),"encendido":Con("r257m2","ana")}
ids={k:dict(pg("select n,id::text from zz.t",b)) for k,b in (("dev","r257m0"),("apagado","r257m1"),("encendido","r257m2"))}
D=pg("select zz.dia('ua')::text","r257m0")[0][0]
def j(x): return "'"+json.dumps(x,ensure_ascii=False)+"'"
def con(m,v): return "" if m=="dev" else f",p_visto=>{j(v)},p_clave=>'{uuid.uuid4()}'"
ot=pg("select zz.k('prog-otro')::text","r257m0")[0][0]
def q(i): return "%s"
S={
"datos (nota)":lambda m,I,i: f"fn_ms_datos('{I['p']}',null,null,null,'nota {i}'{con(m,{'notas':'nota %d'%(i-1) if i else None})})",
"código Mi serv. (encima)":lambda m,I,i: f"fn_completar_codigo('{I['cod']}','47.01','texto {i}',null,null{con(m,{'operacion':{'codigo':'47.01','texto':'texto %d'%(i-1)} if i else None})})",
"código mesa (encima)":lambda m,I,i: f"fn_mesa_completar_codigo('cirugia','{I['q1']}','47.01','texto {i}'{con(m,{'operacion':{'codigo':'47.01','texto':'texto %d'%(i-1)} if i else {'codigo':'47.09','texto':'Cola uno'}})})",
"donadores":lambda m,I,i: f"fn_mesa_requisitos('cirugia','{I['con']}','{{\"donadores\":{(i+1)%2}}}'{con(m,{'donadores':i%2})})",
"anestesiólogo turno":lambda m,I,i: f"fn_mesa_poner_anestesiologo('{D}','{I['propia-a']}','matutino',null,'Dr. {i}'{con(m,{'filas':{I['p']:'Dr. %d'%(i-1) if i else None,I['p2']:'Dr. %d'%(i-1) if i else None}})})",
"anestesiólogo una":lambda m,I,i: f"fn_mesa_poner_anestesiologo('{D}',null,null,'{I['p']}','Dra. {i}'{con(m,{'nombre':'Dra. %d'%(i-1) if i else 'Dr. 199'})})",
"procedencia":lambda m,I,i: f"fn_mesa_poner_procedencia('{ot}','Cama {i+1}'{con(m,{'procedencia':'Cama %d'%i if i else None})})",
"orden cola":lambda m,I,i: (lambda o,a: f"fn_ordenar_cola('externa','{{{','.join(o)}}}'{con(m,{'orden':a if i else [],'lista':[I['q1'],I['q2'],I['q3']]})})")(*( ([I['q1'],I['q2'],I['q3']],[I['q3'],I['q2'],I['q1']]) if i%2 else ([I['q3'],I['q2'],I['q1']],[I['q1'],I['q2'],I['q3']]))),
}
def med(n,f,N=200):
  t={k:[] for k in cs}; malos={k:0 for k in cs}
  for i in range(N):
    for k in (list(cs) if i%2 else list(cs)[::-1]):
      s=f(k,ids[k],i); a=time.perf_counter(); r=cs[k].x(s); t[k].append((time.perf_counter()-a)*1000)
      if r[0]!="ok": malos[k]+=1; ult=r
  print(f"{n:28}"," ".join(f"{k} {statistics.median(v):6.2f}" for k,v in t.items()),"malos",malos, "" if not any(malos.values()) else ult[:4])
lun="app.lunes_de(date '%s')"%D
R=json.load(open("lecturas.json"))
for n,s in R.items(): med(n,lambda m,I,i,s=s: s.replace("<D>",D).replace("<p>",I['p']))
for n,f in S.items(): med(n,f)
# choque con bitácora
ch=[]
for i in range(200):
  a=time.perf_counter(); r=cs["encendido"].x(f"fn_ms_datos('{ids['encendido']['p']}',null,null,null,'otra','{{\"notas\":\"vieja\"}}',gen_random_uuid())"); ch.append((time.perf_counter()-a)*1000); assert r[0]=='PT409',r
print("choque datos",round(statistics.median(ch),2),"bitácora",pg("select count(*) from auditoria.cambios","r257m2"))
for n,s in R.items(): med(n+" (tras guardar)",lambda m,I,i,s=s: s.replace("<D>",D).replace("<p>",I['p']),100)
