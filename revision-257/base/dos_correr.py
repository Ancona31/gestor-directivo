from dos import *
B="r257c"; nueva(B)
D="zz.dia('ua')"
def ver(q): return pg("select "+q,B)[0][0]
cx=lambda n,c: ver(f"(select {c} from public.cirugias where id=zz.t('{n}'))")
def prueba(t,a,qa,b,qb,estado,cierra="commit"):
  ra,rb,e=lavez(B,a,qa,b,qb,cierra); print(f"{t:34} esperó={e} | A {corto(ra)[:60]} | B {corto(rb)} | queda {estado() if estado else ''}")
da=lambda c="null",s="null",n="''",v="{}",k="gen_random_uuid()": f"fn_ms_datos(zz.t('p'),null,{c},{s},{n},'{v}',{k})"
est=lambda: cx('fic',"concat_ws('/',(select nombre_completo from public.personal p where p.id=cirujano_id),sangre_paquetes,sangre_tipo,notas)")
prueba("cirujano mismo dato","ana",da("zz.k('p-ana')",v='{"cirujano":null}'),"beto",da("zz.k('p-beto')",v='{"cirujano":null}'),est)
prueba("sangre/nota distintos","ana",da(s="'{\"paquetes\":2,\"tipo\":\"O+\"}'",v='{"sangre":null}'),"beto",da(n="'De Beto'",v='{"notas":null}'),est)
prueba("sangre mismo dato","ana",da(s="'{\"paquetes\":3,\"tipo\":\"O+\"}'",v='{"sangre":{"paquetes":2,"tipo":"O+"}}'),"beto",da(s="'{\"paquetes\":4,\"tipo\":\"O+\"}'",v='{"sangre":{"paquetes":2,"tipo":"O+"}}'),est)
prueba("mismo valor","ana",da(n="'Igual'",v='{"notas":"De Beto"}'),"beto",da(n="' Igual '",v='{"notas":"De Beto"}'),est)
prueba("vaciar vs cambiar","ana",da(v='{"notas":"Igual"}'),"beto",da(n="'Otra'",v='{"notas":"Igual"}'),est)
prueba("deshacer tras otro","ana",da(n="'Paso 1'",v='{"notas":null}'),"beto",da(n="'Paso 2'",v='{"notas":"Paso 1"}'),est)
print("   deshace Ana:",corto(Con(B,"ana").x(da(n="''",v='{"notas":"Paso 1"}'))),est())
prueba("A falla (rollback)","ana",da(n="'Se cae'",v='{"notas":"Paso 2"}'),"beto",da(n="'Entra'",v='{"notas":"Paso 2"}'),est,"rollback")
k="'11111111-1111-4111-8111-111111111111'"
n0=ver("(select count(*) from auditoria.cambios where tabla='public.cirugias')")
prueba("misma clave a la vez","ana",da(n="'Clave'",v='{"notas":"Entra"}',k=k),"ana",da(n="'Clave'",v='{"notas":"Entra"}',k=k),est); print("   bitácora +",ver("(select count(*) from auditoria.cambios where tabla='public.cirugias')")-n0)
print("   clave ajena:",corto(Con(B,"beto").x(da(n="'Clave'",v='{"notas":"Entra"}',k=k))))
cod=lambda n,c,t,v='null',f="fn_completar_codigo": f"{f}({'' if f!='fn_mesa_completar_codigo' else chr(39)+'cirugia'+chr(39)+','}zz.t('{n}'),'{c}','{t}',p_visto=>'{{\"operacion\":{v}}}',p_clave=>gen_random_uuid())"
e2=lambda: cx('cod',"concat_ws('/',procedimiento_planeado_cie9,procedimiento_planeado_texto,diagnostico_cie10,diagnostico_texto)")
prueba("código MS vs mesa","ana",cod('cod','47.01','De Ana'),"beto",cod('cod','47.09','De Beto',f="fn_mesa_completar_codigo"),e2)
print("   Beto encima:",corto(Con(B,"beto").x(cod('cod','47.09','De Beto','{"codigo":"47.01","texto":"De Ana"}'))),e2())
prueba("poner el mío dos a la vez","ana",cod('cod','47.01','Ana2','{"codigo":"47.09","texto":"De Beto"}'),"beto",cod('cod','47.01','Beto2','{"codigo":"47.09","texto":"De Beto"}'),e2)
dx=lambda t,v: f"fn_completar_codigo(zz.t('cod'),p_diagnostico_cie10=>'S72.0',p_diagnostico_texto=>'{t}',p_visto=>'{{\"diagnostico\":{v}}}')"
prueba("diagnóstico mismo","ana",dx('Dx Ana','{"codigo":"S72.0","texto":"Fractura ficticia Garden IV"}'),"beto",dx('Dx Beto','{"codigo":"S72.0","texto":"Fractura ficticia Garden IV"}'),e2)
mes=lambda e,c,t,extra="",v='{"operacion":null}': f"fn_mesa_completar_codigo('estancia',zz.k('{e}'),'{c}','{t}'{extra},p_visto=>'{v}')"
ee=lambda e: (lambda: ver(f"(select string_agg(concat_ws('/',procedimiento_planeado_cie9,procedimiento_planeado_texto,diagnostico_cie10,diagnostico_texto),' + ') from public.cirugias where estancia_id=zz.k('{e}'))"))
prueba("estancia sin cirugía a la vez","ana",mes('e2','47.01','De Ana'),"beto",mes('e2','47.09','De Beto'),ee('e2'))
prueba("estancia op y dx","ana",mes('e1','47.01','De Ana',",'S72.0','Dx Ana'",'{"operacion":null,"diagnostico":null}'),"beto",mes('e1','47.01','De Ana',",'S72.0','Dx Beto'",'{"operacion":null,"diagnostico":null}'),ee('e1'))
rq=lambda d,v: f"fn_mesa_requisitos('cirugia',zz.t('con'),'{d}',p_visto=>'{v}',p_clave=>gen_random_uuid())"
er=lambda: ver("(select donadores||'/'||coalesce(duracion_min::text,'-') from public.mesa_cirugia_datos where ref_id=zz.t('con'))")
prueba("donadores mismo","ana",rq('{"donadores":2}','{"donadores":0}'),"beto",rq('{"donadores":1}','{"donadores":0}'),er)
prueba("donadores/tiempo","ana",rq('{"donadores":0}','{"donadores":2}'),"beto",rq('{"duracion_min":80}','{"duracion_min":null}'),er)
an=lambda t,n,v: (f"fn_mesa_poner_anestesiologo({D},zz.t('{t}'),'matutino',null,'{n}','{v}',gen_random_uuid())" if t!='p' else f"fn_mesa_poner_anestesiologo({D},null,null,zz.t('p'),'{n}','{v}',gen_random_uuid())")
p1,p2=ver("zz.t('p')"),ver("zz.t('p2')"); F=lambda a,b: json.dumps({"filas":{p1:a,p2:b}})
ea=lambda: ver(f"(select string_agg(coalesce(app.mesa_anestesiologo_de(zz.k('ua'),{D},zz.t('propia-a'),'matutino',zz.t(x)),'-'),', ') from unnest(array['p','p2']) x)")
prueba("anest turno/turno","ana",an('propia-a','Dra. A',F(None,None)),"beto",an('propia-a','Dr. B',F(None,None)),ea)
prueba("anest una/turno","ana",an('p','Dr. Solo','{"nombre":"Dra. A"}'),"beto",an('propia-a','Dr. B',F("Dra. A","Dra. A")),ea)
prueba("anest quitar/una","ana",an('propia-a','',F("Dr. Solo","Dra. A")),"beto",an('p','Dr. C','{"nombre":"Dr. Solo"}'),ea)
prueba("anest p / p2 distintos","ana",an('p','Dr. P','{"nombre":null}'),"beto",an('p','Dr. P','{"nombre":null}'),ea)
pr=lambda x,v: f"fn_mesa_poner_procedencia(zz.k('prog-otro'),'{x}','{{\"procedencia\":{v}}}',gen_random_uuid())"
ep=lambda: ver("(select procedencia from public.cirugias_otros_servicios where id=zz.k('otro'))")
prueba("procedencia","ana",pr('Cama 218','null'),"beto",pr('Externo','null'),ep)
prueba("procedencia vaciar","ana",pr('','"Cama 218"'),"beto",pr('Externo','"Cama 218"'),ep)
q=[ver(f"zz.t('q{i}')") for i in (1,2,3)]
co=lambda ids,o: f"fn_ordenar_cola('externa','{{{','.join(q[i-1] for i in ids)}}}','{json.dumps({'orden':[q[i-1] for i in o],'lista':q})}',gen_random_uuid())"
nom=lambda ids: [q.index(i)+1 if i in q else '?' for i in ids or []]
ec=lambda: nom(ver("(select array_agg(cirugia_id::text order by posicion) from public.cola_orden where anulado_en is null)"))
prueba("cola","ana",co([3,1,2],[]),"beto",co([2,1,3],[]),ec)
prueba("cola mismo","ana",co([2,1,3],[3,1,2]),"beto",co([2,1,3],[3,1,2]),ec)
prueba("cola vaciar/ordenar","ana",co([],[2,1,3]),"beto",co([1,2,3],[2,1,3]),ec)
print("--- historial (C)")
for f in pg("select x.personal_id is not null, coalesce(p.nombre_completo,'(nadie)'), x.antes->>'procedimiento_planeado_cie9', x.antes->>'procedimiento_planeado_texto', x.despues->>'procedimiento_planeado_cie9', x.despues->>'procedimiento_planeado_texto', x.despues->>'diagnostico_texto' from (select c.*, c.personal_declarado_id personal_id from auditoria.cambios c where registro_id=zz.t('cod') and tabla='public.cirugias' and operacion='U') x left join public.personal p on p.id=x.personal_id order by x.ocurrido_en",B): print("  ",f)
print("--- moderador sin jefatura, encendido (D)")
m=Con(B,"mod"); a=Con(B,"ana")
print("Ana pone:",corto(a.x(pr('Cama 1','null'))),ep()); print("Mod pisa (vio null):",corto(m.x(pr('Cama 9','null'))),ep())
print("Ana, que veía Cama 1:",corto(a.x(pr('Cama 2','"Cama 1"'))))
print("Ana Dra:",corto(a.x(an('propia-a','Dra. Ana',F("Dr. P",None)))),ea()); print("Mod:",corto(m.x(an('propia-a','Dr. Mod',F(None,None)))),ea())
print("Ana don:",corto(a.x(rq('{"donadores":2}','{"donadores":0}'))),er()); print("Mod:",corto(m.x(rq('{"donadores":1}','{"donadores":0}'))),er()); print("Ana ve:",corto(a.x(rq('{"donadores":0}','{"donadores":2}'))))
print("Mod código, ya con código de Ana:",corto(m.x(cod('cod','47.09','De Mod',f="fn_mesa_completar_codigo"))),e2())
print("--- colegiada uro vs uro2 / asis (pendiente)")
u=Con(B,"uro");u2=Con(B,"uro2")
rp=lambda d,v: f"fn_mesa_requisitos('pendiente',zz.k('pend'),'{d}',p_visto=>'{v}',p_clave=>gen_random_uuid())"
print(corto(u.x(rp('{"donadores":2,"vpo":true}','{"donadores":0,"vpo":false}')))); print(corto(u2.x(rp('{"donadores":1}','{"donadores":0}')))); print(corto(u2.x(rp('{"vpa":true}','{"vpa":false}')))); print(corto(Con(B,"asis").x(rp('{"donadores":1}','{"donadores":0}'))))
print("--- ajena (C)")
d=Con(B,"dora")
print("Ana le pone:",corto(a.x(cod('ajena','47.01','De Ana',f="fn_mesa_completar_codigo")))); print("Dora choca:",corto(d.x(cod('ajena','47.09','De Dora')))); print("Dora encima:",corto(d.x(cod('ajena','47.09','De Dora','{"codigo":"47.01","texto":"De Ana"}'))))
print("Ana encima en mesa:",corto(a.x(cod('ajena','47.01','Otra','{"codigo":"47.09","texto":"De Dora"}',f="fn_mesa_completar_codigo")))); print("Dora por la mesa:",corto(d.x(cod('ajena','47.01','Dora mesa','{"codigo":"47.09","texto":"De Dora"}',f="fn_mesa_completar_codigo"))))
