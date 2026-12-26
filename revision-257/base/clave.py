from dos import *
# Repite lo que hace useChoque.guardar: la clave se conserva si no llegó la respuesta (r null) y solo cambia si cambia el envío.
for on in (False,True):
  nueva("r257c",on=on); a,b=Con("r257c","ana"),Con("r257c","beto"); K=str(uuid.uuid4())
  pr=lambda x,v,k: f"fn_mesa_poner_procedencia(zz.k('prog-otro'),'{x}','{{\"procedencia\":{v}}}','{k}')"
  a.x(pr('Cama 1','null',K)); print("ON" if on else "OFF","Ana pone Cama 1; se pierde la respuesta")
  print(" Beto:",corto(b.x(pr('Externo','"Cama 1"',uuid.uuid4()))))
  print(" Ana ya ve Externo y vuelve a poner Cama 1 (misma huella, misma clave):",corto(a.x(pr('Cama 1','"Externo"',K))), "queda", pg("select procedencia from public.cirugias_otros_servicios where id=zz.k('otro')","r257c"))
