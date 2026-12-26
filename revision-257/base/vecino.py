from dos import *
B="r257c"; nueva(B,on=None); pg("select app.proteger_guardados(zz.k(x),'quirofano',true) from unnest(array['sa','sb','sc']) x",B)
a,c,d=Con(B,"ana"),Con(B,"carla"),Con(B,"dora"); K=str(uuid.uuid4())
print("Ana:",corto(a.x(f"fn_completar_codigo(zz.t('cod'),'47.01','Secreto','S72.0','x',p_visto=>'{{\"operacion\":null}}',p_clave=>'{K}')")))
print("Carla, misma clave, misma cirugía:",corto(c.x(f"fn_completar_codigo(zz.t('cod'),'47.01','Secreto','S72.0','x',p_visto=>'{{\"operacion\":null}}',p_clave=>'{K}')")))
print("Carla, misma clave, la suya:",corto(c.x(f"fn_completar_codigo(zz.t('cxb'),'47.01','Suya',p_visto=>'{{\"operacion\":null}}',p_clave=>'{K}')")))
print("Dora (otro servicio, mismo hospital), misma clave:",corto(d.x(f"fn_completar_codigo(zz.t('cod'),'47.01','Secreto','S72.0','x',p_visto=>'{{\"operacion\":null}}',p_clave=>'{K}')")))
V=[f"fn_completar_codigo(zz.t('cod'),'47.09','xxx',p_visto=>'{{\"operacion\":null}}')","fn_mesa_completar_codigo('cirugia',zz.t('cod'),'47.09','xxx',p_visto=>'{\"operacion\":null}')","fn_mesa_completar_codigo('estancia',zz.k('e2'),'47.09','xxx',p_visto=>'{\"operacion\":null}')",
"fn_ms_datos(zz.t('p'),null,p_notas=>'x',p_visto=>'{\"notas\":\"z\"}')","fn_mesa_requisitos('cirugia',zz.t('con'),'{\"donadores\":1}',p_visto=>'{\"donadores\":2}')","fn_mesa_poner_anestesiologo(zz.dia('ua'),zz.t('propia-a'),'matutino',null,'X','{\"nombre\":\"z\"}')",
"fn_mesa_poner_anestesiologo(zz.dia('ua'),null,null,zz.t('p'),'X','{\"nombre\":\"z\"}')","fn_mesa_poner_procedencia(zz.k('prog-otro'),'Externo','{\"procedencia\":\"z\"}')","fn_ordenar_cola('externa',array[zz.t('q1')],'{\"orden\":[]}')","fn_ordenar_cola('externa',array[zz.t('cxb')],(select jsonb_build_object('orden',jsonb_build_array(zz.t('q1')),'lista',jsonb_build_array(zz.t('q1')))))"]
h="select md5(string_agg(x,'' order by x)) from zz.estado() x where x not like 'bit%'"
h0=pg(h,B)
for v in V: r=c.x(v); print("  carla",v[:60],"->",r if r[0]!='ok' else corto(r))
print("intacto",h0==pg(h,B))
# directo: tablas y funciones internas
for q in ["proteccion_guardados","mesa_anestesiologos","cola_orden","mesa_cirugia_datos"]:
  c.k.execute(f"savepoint s")
  try: c.k.execute(f"select count(*) from public.{q} where unidad_id=zz.k('ua')"); print("  tabla",q,c.k.fetchone())
  except psycopg2.Error as e: print("  tabla",q,e.pgcode); c.k.execute("rollback to s")
for f in ["quirofano_repetido(gen_random_uuid(),'x','{}')","quirofano_listo(gen_random_uuid(),'{}')","quirofano_protegido()","quirofano_con_regla()","codigo_visto('a','b')"]: print("  interna",f,c.x(f)[0])
