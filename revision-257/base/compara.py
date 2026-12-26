import subprocess,re,sys,json,collections
C="postgresql://postgres:postgres@localhost/"
def t(n): return f"zz.t('{n}')"
def k(n): return f"zz.k('{n}')"
def J(x): return "null" if x is None else "'"+json.dumps(x,ensure_ascii=False).replace("'","''")+"'::jsonb"
S={}
# nombre: (vieja, visto_expr)
calls={}
def add(n,fn,args,visto): calls[n]=(fn,args,visto)
for w,ref in (("cod",t("cod")),("con",t("con")),("vec",t("cxb")),("ajena",t("ajena"))):
  add(f"codigo-{w}","fn_completar_codigo",f"{ref},'47.01','Lap',null,null",'{"operacion":null}')
  add(f"codigodx-{w}","fn_completar_codigo",f"{ref},'47.01','Lap','S72.0','Garden II'",'{"operacion":null,"diagnostico":null}')
  add(f"mesacod-{w}","fn_mesa_completar_codigo",f"'cirugia',{ref},'47.01','Lap'",'{"operacion":null}')
add("codigo-malo","fn_completar_codigo",f"{t('cod')},'xx','Lap',null,null",'{"operacion":null}')
add("codigo-vacio","fn_completar_codigo",f"{t('cod')},null,null,null,null",'{}')
for e in "e1","e2":
  add(f"mesacod-{e}","fn_mesa_completar_codigo",f"'estancia',{k(e)},'47.01','Lap'",'{"operacion":null}')
  add(f"mesacoddx-{e}","fn_mesa_completar_codigo",f"'estancia',{k(e)},'47.01','Lap','S72.0','Garden I'",'{"operacion":null,"diagnostico":null}')
add("mesacod-e1soloDx","fn_mesa_completar_codigo",f"'estancia',{k('e1')},null,null,'S72.0','Garden I'",'{"diagnostico":null}')
add("mesacod-pend","fn_mesa_completar_codigo",f"'pendiente',{k('pend')},'47.01','Lap'",'{"operacion":null}')
for r,ref in (("con",f"'cirugia',{t('con')}"),("pend",f"'pendiente',{k('pend')}"),("e2",f"'estancia',{k('e2')}"),("ajena",f"'cirugia',{t('ajena')}"),("vec",f"'cirugia',{t('cxb')}"),("fic",f"'cirugia',{t('fic')}")):
  add(f"req-don-{r}","fn_mesa_requisitos",f"{ref},'{{\"donadores\":2}}'",'{"donadores":0}')
  add(f"req-dur-{r}","fn_mesa_requisitos",f"{ref},'{{\"duracion_min\":70}}'",'{"duracion_min":null}')
  add(f"req-vpo-{r}","fn_mesa_requisitos",f"{ref},'{{\"vpo\":true}}'",'{"vpo":false}')
add("req-malo","fn_mesa_requisitos",f"'cirugia',{t('con')},'{{\"donadores\":9}}'",'{"donadores":0}')
add("req-ver","fn_mesa_requisitos",f"'cirugia',{t('con')},'{{\"donadores\":1}}',7",'{"donadores":0}')
D="zz.dia('ua')"
for s in "propia-a","sala-a","sala-b":
  add(f"anes-turno-{s}","fn_mesa_poner_anestesiologo",f"{D},{t(s)},'matutino',null,' Dra.  Uno '",'{"filas":{}}')
  add(f"anes-quita-{s}","fn_mesa_poner_anestesiologo",f"{D},{t(s)},'matutino',null,''",'{"filas":{}}')
add("anes-una","fn_mesa_poner_anestesiologo",f"{D},null,null,{t('p')},'Dr. Solo'",'{"nombre":null}')
add("anes-unaquita","fn_mesa_poner_anestesiologo",f"{D},null,null,{t('p')},''",'{"nombre":null}')
add("anes-largo","fn_mesa_poner_anestesiologo",f"{D},{t('sala-a')},'matutino',null,repeat('x',130)",'{"nombre":null}')
add("anes-otra-fecha","fn_mesa_poner_anestesiologo",f"{D}+3,null,null,{t('p')},'X'",'{"nombre":null}')
for v in "cama 218","Externo","":
  add(f"proc-{v}","fn_mesa_poner_procedencia",f"{k('prog-otro')},'{v}'",'{"procedencia":null}')
add("proc-piso","fn_mesa_poner_procedencia",f"{t('p')},'Cama 1'",'{"procedencia":null}')
P=f"{t('p')},(select version from public.programaciones_quirofano where id={t('p')})"
add("datos3","fn_ms_datos",f"zz.t('p'),zz.ver('p'),{k('p-beto')},'{{\"paquetes\":2,\"tipo\":\"O+\"}}','Nota  '",'{"cirujano":null,"sangre":null,"notas":null}')
add("datos-vacio","fn_ms_datos",f"zz.t('p'),zz.ver('p'),null,null,''",'{}')
add("datos-sinver","fn_ms_datos",f"zz.t('p'),null,null,null,'Sin ver'",'{"notas":null}')
add("datos-verVieja","fn_ms_datos",f"zz.t('p'),99,null,null,'Ver vieja'",'{"notas":null}')
add("datos-sangremala","fn_ms_datos",f"zz.t('p'),null,null,'{{\"paquetes\":20,\"tipo\":\"O+\"}}',''",'{"sangre":null}')
add("datos-cirujanoajeno","fn_ms_datos",f"zz.t('p'),null,{k('p-carla')},null,''",'{"cirujano":null}')
add("datos-largas","fn_ms_datos",f"zz.t('p'),null,null,null,repeat('x',501)",'{"notas":null}')
add("datos-otro","fn_ms_datos",f"{k('prog-otro')},null,null,null,'x'",'{"notas":null}')
for n,a in (("321","zz.t('q3'),zz.t('q2'),zz.t('q1')"),("vacio",""),("una","zz.t('q2')"),("dup","zz.t('q2'),zz.t('q2')"),("vec","zz.t('cxb')")):
  add(f"cola-{n}","fn_ordenar_cola",f"'externa',array[{a}]::uuid[]",'{"orden":[],"lista":[]}')
add("cola-piso","fn_ordenar_cola","'piso',array[zz.k('e2'),zz.k('e1')]",'{"orden":[],"lista":[]}')
add("cola-mala","fn_ordenar_cola","'zz',array[zz.k('e2')]",'{"orden":[]}')
actores="ana beto mod nadia dora uro asis per piso piso0 kiosko qx pantalla carla".split()
previo={"nada":[], "con-datos":["fn_ordenar_cola('externa',array[zz.t('q2'),zz.t('q1')])",f"fn_ms_datos(zz.t('p'),null,zz.k('p-ana'),'{{\"paquetes\":1,\"tipo\":\"A+\"}}','De Ana')",
 f"fn_mesa_poner_anestesiologo({D},zz.t('sala-a'),'matutino',null,'Dra. Previa')",f"fn_mesa_poner_anestesiologo({D},null,null,zz.t('p'),'Dr. Previo')","fn_mesa_poner_procedencia(zz.k('prog-otro'),'Cama 1')","fn_mesa_requisitos('cirugia',zz.t('con'),'{\"donadores\":1}')"]}
def corre(bd,on,nuevo,solo=None):
  o=["\\set ON_ERROR_STOP 1"]
  o.append("create or replace function zz.ver(n text) returns integer language sql security definer as $$ select version from public.programaciones_quirofano where id=zz.t(n) $$; grant execute on function zz.ver(text) to public;")
  names=[]
  for pn,pl in previo.items():
    for a in actores:
      for cn,(fn,args,visto) in calls.items():
        names.append((pn,a,cn))
        o.append("begin;")
        if on: o.append("do $$ begin perform app.proteger_guardados(zz.k(x),'quirofano',true) from unnest(array['sa','sb','sc']) x; end $$;")
        o.append("set local role authenticated;")
        o.append("do $$ begin perform zz.soy('ana'); end $$;")
        for p in pl: o.append(f"do $q$ begin perform app.{p}; end $q$;")
        o.append(f"do $$ begin perform zz.soy('{a}'); end $$;")
        extra=f", p_visto=>'{visto}', p_clave=>gen_random_uuid()" if nuevo else ""
        q=f"select app.{fn}({args}{extra})::text".replace("$","")
        o.append(f"select '@@{pn}/{a}/{cn}';")
        o.append(f"select zz.corre($q${q}$q$);")
        o.append("reset role;select * from zz.estado() order by 1; rollback;")
  r=subprocess.run(["psql",C+bd,"-XqAt"],input="\n".join(o),capture_output=True,text=True)
  if r.returncode or r.stderr.strip(): print(bd,on,nuevo,"ERR",r.returncode,r.stderr[:800])
  ids=subprocess.run(["psql",C+bd,"-XqAtF","|","-c","select n,id from zz.t union all select n,zz.k(n) from unnest('{sa,sb,sc,ua,ub,p-ana,p-beto,p-mod,p-dora,p-uro,p-per,p-asis,prog-otro,otro,e1,e2,e3,e4,per,uro,asis,piso}'::text[]) n"],capture_output=True,text=True).stdout
  s=r.stdout
  for l in ids.split():
    n,i=l.split("|"); s=s.replace(i,"<"+n+">")
  s=re.sub(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}","<u>",s)
  s=re.sub(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d\.\d+(\+\d\d(:\d\d)?)?","<T>",s)
  s=re.sub(r'"[0-9a-f]{64}"','"<qr>"',s)
  d=collections.OrderedDict()
  for b in s.split("@@")[1:]:
    h,_,c=b.partition("\n"); ls=c.strip().split("\n"); d[h]=(ls[0],sorted(ls[1:]))
  return d
if __name__=="__main__":
  base=corre("r257a",0,0)
  print("casos",len(base), collections.Counter(v[0].split("|")[1] if v[0].startswith("ERR") else "ok" for v in base.values()))
  for nm,on,nu in (("on-viejo",1,0),("on-nuevo",1,1)):
    x=corre("r257b",on,nu); dif=[h for h in base if base[h]!=x.get(h)]
    print("==",nm,"distintos",len(dif), collections.Counter((v[0].split("|")[1] if v[0].startswith("ERR") else "ok") for v in x.values()))
    json.dump({h:[base[h],x.get(h)] for h in dif},open(sys.argv[1]+"/dif-"+nm+".json","w"),ensure_ascii=False,indent=1)
    for h in dif[:0]: print("  ",h,"\n     A",base[h][0][:170],"\n     B",x[h][0][:230])
