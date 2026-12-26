from dos import *
B="r257c"; nueva(B); a,b=Con(B,"ana"),Con(B,"beto")
desc=pg("select descripcion from public.cat_cie9 where codigo='47.01'",B)[0][0]; d10=pg("select descripcion from public.cat_diagnosticos where cie10='S72.0'",B)
for t in (desc, desc+' con lavado', '  por   laparoscopia ', 'por laparoscopia.'):
  nueva(B); a,b=Con(B,"ana"),Con(B,"beto")
  q="fn_completar_codigo(zz.t('cod'),'47.01',$t$%s$t$,p_visto=>'{\"operacion\":null}')"%t
  print(repr(t),corto(a.x(q)),"| Beto lo mismo:",corto(b.x(q)))
  q="fn_mesa_completar_codigo('estancia',zz.k('e1'),'47.01','xxx','S72.0',$t$%s$t$,p_visto=>'{\"operacion\":null,\"diagnostico\":null}')"%(d10[0][0] if t==desc else t)
  print("   mesa",corto(a.x(q)),"| Beto:",corto(b.x(q)))
# cola de piso y llegada nueva
nueva(B); a,b=Con(B,"ana"),Con(B,"beto"); e=[pg(f"select zz.k('e{i}')::text",B)[0][0] for i in (1,2,3,4)]
o=lambda ids,orden,lista: f"fn_ordenar_cola('piso','{{{','.join(e[i-1] for i in ids)}}}','{json.dumps({'orden':[e[i-1] for i in orden],'lista':[e[i-1] for i in lista]})}')"
print("piso Ana",corto(a.x(o([2,1,3,4],[],[1,2,3,4])))[:40],"Beto atrás",corto(b.x(o([3,1,2,4],[],[1,2,3,4])))[:60])
pg("update public.estancias set egreso_en=now(), egreso_tipo='alta' where id=zz.k('e1')",B)
print("sale e1; Beto con lo de ahora",corto(b.x(o([3,2,4],[2,3,4],[2,3,4])))[:60])
print("Ana aún ve e1:",corto(a.x(o([4,2,3],[3,2,4],[2,3,4])))[:60])
