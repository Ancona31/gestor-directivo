import json
F="-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
SEC="#58585d"; AZ="#0060c9"
def fila(k,v,sub="",tono="#000",ultimo=False):
    b="" if ultimo else "border-bottom: 1px solid #e3e3e8;"
    s=f'<div style="font-size: 13px; line-height: 18px; color: {SEC}">{sub}</div>' if sub else ""
    return f'''<div style="display: flex; gap: 12px; padding: 12px 16px; {b}">
<div style="width: 72px; flex-shrink: 0; font-size: 15px; line-height: 22px; color: {SEC}">{k}</div>
<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><div style="font-size: 17px; line-height: 22px; letter-spacing: -0.02em; font-weight: 600; color: {tono}">{v}</div>{s}</div></div>'''
def grupo(x): return f'<div style="background: #fff; border-radius: 22px; overflow: hidden">{x}</div>'
EST={"p":"background: #0071e3; color: #fff","t":"background: #dcebff; color: #0060c9","r":"background: #ffe0de; color: #c4140c","l":"background: transparent; color: #0060c9"}
def boton(txt,est,h): return f'<button onClick="{{{{ {h} }}}}" style="min-height: 48px; border: 0; border-radius: 999px; padding: 0 20px; font: inherit; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; cursor: pointer; {EST[est]}">{txt}</button>'
def tarjeta(c,ancho):
    bs="".join(boton(t,e,f"b{i}") for i,(t,e,_) in enumerate(c["botones"]))
    nota=f'<p style="margin: 0; padding: 0 16px; font-size: 13px; line-height: 18px; color: {SEC}">{c["nota"]}</p>' if c.get("nota") else ""
    return f'''<div role="dialog" aria-label="{c['titulo']}" style="width: {ancho}px; max-width: 100%; box-sizing: border-box; background: #f2f2f7; border-radius: 34px; box-shadow: 0 24px 60px rgba(0,0,0,.28); display: flex; flex-direction: column; overflow: hidden">
<div style="display: flex; align-items: flex-start; gap: 10px; padding: 16px 20px 10px">
<div style="flex: 1; padding-top: 6px; display: flex; flex-direction: column; gap: 2px"><h1 style="margin: 0; font-size: 20px; line-height: 25px; letter-spacing: -0.025em; font-weight: 700">{c['titulo']}</h1><p style="margin: 0; font-size: 15px; line-height: 20px; color: {SEC}">{c['sub']}</p></div>
<button aria-label="Cerrar" onClick="{{{{ cerrar }}}}" style="width: 44px; height: 44px; border: 0; border-radius: 999px; background: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg></button></div>
<div style="padding: 4px 16px 2px; display: flex; flex-direction: column; gap: 10px">{grupo(c['filas'])}{nota}</div>
<div style="padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px">{bs}</div></div>'''
AVISO='''<sc-if value="{{ aviso }}" hint-placeholder-val="{{ false }}"><div role="status" style="position: absolute; top: 20px; left: 0; right: 0; display: flex; justify-content: center; padding: 0 16px"><div style="background: #fff; border-radius: 22px; box-shadow: 0 10px 34px rgba(0,0,0,.2); padding: 12px 18px; display: flex; flex-direction: column; gap: 1px; max-width: 360px"><div style="font-size: 15px; line-height: 20px; font-weight: 600">{{ avisoTitulo }}</div><div style="font-size: 13px; line-height: 18px; color: #5b5b60">{{ avisoTexto }}</div></div></div></sc-if>'''
def doc(c,cuerpo,w,h):
    res=json.dumps([list(b[2]) for b in c["botones"]],ensure_ascii=False)
    base=json.dumps(c["dato"],ensure_ascii=False)
    hs="".join(f"b{i}: () => this.elegir({i}), " for i in range(len(c["botones"])))
    ini="false" if c.get("solo_aviso") else "true"
    av=json.dumps(c.get("solo_aviso"),ensure_ascii=False)
    return f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>{c['nombre']}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
body{{margin:0}}
a{{color:#0066cc}}a:hover{{color:#004a99}}
</style>
</helmet>
{cuerpo}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
state = {{ abierta: {ini}, dato: {base}, aviso: {av} }};
elegir(i) {{ const r = {res}[i]; this.setState({{ abierta: false, dato: r[2] || {base}, aviso: r[0] ? [r[0], r[1]] : null }}); }}
renderVals() {{ const s = this.state; return {{ abierta: s.abierta, dato: s.dato, aviso: !s.abierta && !!s.aviso, avisoTitulo: s.aviso ? s.aviso[0] : '', avisoTexto: s.aviso ? s.aviso[1] : '',
abrir: () => this.setState({{ abierta: true, aviso: null, dato: {base} }}), cerrar: () => this.setState({{ abierta: false, aviso: null }}), {hs} }}; }}
}}
</script>
</body>
</html>
'''
def renglon(k,v,vivo=False,ultimo=False):
    b="" if ultimo else "border-bottom: 1px solid #e3e3e8;"
    st=f"display: flex; width: 100%; box-sizing: border-box; min-height: 48px; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 16px; font-size: 17px; line-height: 22px; letter-spacing: -0.02em; text-align: left; {b}"
    if vivo: return f'<button onClick="{{{{ abrir }}}}" style="{st} border-left: 0; border-right: 0; border-top: 0; background: #fff; font-family: inherit; color: #000; cursor: pointer"><span>{k}</span><span style="color: {AZ}; text-align: right">{{{{ dato }}}}</span></button>'
    return f'<div style="{st}"><span>{k}</span><span style="color: {SEC}; text-align: right">{v}</span></div>'
CAMPOS=[("Cama","201"),("Diagnóstico","Fractura de tobillo"),("Alergias","Penicilina"),("Crónicas","Ninguna"),("Tratante","Dr. Ejemplo"),("Qué vigilar","Dolor y edema")]
def ficha(c):
    cs=[x for x in CAMPOS]
    return grupo("".join(renglon(k,v,k==c["campo"],i==len(cs)-1) for i,(k,v) in enumerate(cs)))
def velo(c,ancho): return f'<sc-if value="{{{{ abierta }}}}" hint-placeholder-val="{{{{ true }}}}"><div style="position: absolute; inset: 0; background: rgba(0,0,0,.36); display: flex; align-items: center; justify-content: center; padding: 16px">{tarjeta(c,ancho)}</div></sc-if>'
def tel(c):
    return doc(c,f'''<div style="position: relative; width: 390px; height: 844px; box-sizing: border-box; overflow: hidden; background: #f2f2f7; color: #000; font-family: {F}">
<div style="padding: 104px 16px 0; display: flex; flex-direction: column; gap: 16px"><div style="padding: 0 4px"><div style="font-size: 28px; line-height: 34px; letter-spacing: -0.03em; font-weight: 700">Paciente de ejemplo</div><div style="font-size: 15px; line-height: 20px; color: {SEC}">56 años · Día 3</div></div>{ficha(c)}</div>
{velo(c,358)}{AVISO}</div>''',390,844)
def pc(c):
    nav="".join(f'<div style="padding: 10px 12px; border-radius: 12px; font-size: 15px; line-height: 20px; {"background: #dcebff; color: #0060c2; font-weight: 600" if n=="Censo" else ""}">{n}</div>' for n in ["Hoy","Censo","Pendientes","Quirófano","Configuración"])
    pac=[("201","Paciente de ejemplo","Fractura de tobillo"),("202","Paciente dos","Fractura de cadera"),("203","Paciente tres","Fractura de radio"),("205","Paciente cuatro","Lesión de rodilla"),("207","Paciente cinco","Fractura de húmero"),("210","Paciente seis","Fractura de tibia")]
    filas="".join(f'<div style="display: grid; grid-template-columns: 52px 1fr; gap: 8px; padding: 12px 16px; border-bottom: 1px solid #e3e3e8; {"background: #eaf3ff" if i==0 else ""}"><div style="font-size: 15px; line-height: 20px; font-weight: 600; font-variant-numeric: tabular-nums">{a}</div><div><div style="font-size: 15px; line-height: 20px; font-weight: 600">{b}</div><div style="font-size: 13px; line-height: 18px; color: {SEC}">{d}</div></div></div>' for i,(a,b,d) in enumerate(pac))
    return doc(c,f'''<div style="position: relative; width: 1280px; height: 800px; box-sizing: border-box; overflow: hidden; background: #f2f2f7; color: #000; font-family: {F}; display: flex">
<div style="width: 220px; box-sizing: border-box; padding: 24px 14px; display: flex; flex-direction: column; gap: 4px"><div style="padding: 0 12px 12px; font-size: 20px; font-weight: 700; letter-spacing: -0.025em">Argus</div>{nav}</div>
<div style="width: 420px; padding: 24px 0; display: flex; flex-direction: column; gap: 14px"><div style="font-size: 28px; line-height: 34px; font-weight: 700; letter-spacing: -0.03em">Censo</div>{grupo(filas)}</div>
<div style="flex: 1; padding: 24px; display: flex; flex-direction: column; gap: 14px"><div><div style="font-size: 22px; line-height: 28px; font-weight: 700; letter-spacing: -0.03em">Paciente de ejemplo</div><div style="font-size: 15px; line-height: 20px; color: {SEC}">56 años · Día 3</div></div>{ficha(c)}</div>
{velo(c,460)}{AVISO}</div>''',1280,800)
Q="Dra. Luna · 10:42, hace 2 min"
C={
"Cama":dict(nombre="1 · El mismo dato: la cama",campo="Cama",dato="208",titulo="La cama ya cambió",sub="Paciente de ejemplo",
 filas=fila("Ahora","208",Q)+fila("Lo tuyo","214","Sin guardar. Al abrir decía 201",AZ,True),
 botones=[("Dejar 208","p",("Quedó en 208","No se cambió nada","208")),("Poner 214","t",("Cama 214","Paciente de ejemplo","214"))]),
"AlergiaSuma":dict(nombre="2 · Agregar una alergia: se suman, sin preguntar",campo="Alergias",dato="Penicilina, Látex",titulo="Alergias",sub="Paciente de ejemplo",
 filas=fila("Alergia","Penicilina",Q)+fila("Alergia","Látex","Tú · 10:44, hace un momento","#000",True),
 botones=[("Listo","p",("","",""))],solo_aviso=["Anotado","Alergias: Penicilina y Látex"]),
"AlergiaQuitar":dict(nombre="3 · «Sin alergias» cuando ya hay una",campo="Alergias",dato="Penicilina",titulo="Ya tiene una alergia anotada",sub="Paciente de ejemplo",
 filas=fila("Ahora","Penicilina",Q,"#c4140c")+fila("Lo tuyo","Sin alergias conocidas","Sin guardar",AZ,True),
 botones=[("Dejar Penicilina","p",("Quedó Penicilina","No se cambió nada","Penicilina")),("Quitar Penicilina","r",("Sin alergias conocidas","Se quitó Penicilina","Sin alergias conocidas"))]),
"Vigilar":dict(nombre="4 · Un texto: se puede juntar",campo="Qué vigilar",dato="Sangrado en el apósito",titulo="Alguien más ya lo escribió",sub="Qué vigilar · Paciente de ejemplo",
 filas=fila("Ahora","Sangrado en el apósito",Q)+fila("Lo tuyo","Fiebre en la noche, avisar si pasa de 38","Sin guardar",AZ,True),
 botones=[("Guardar los dos","p",("Guardado","Quedaron los dos textos","Los dos textos")),("Dejar solo el de ahora","t",("No se cambió nada","Quedó el texto de Dra. Luna","Sangrado en el apósito")),("Poner solo el mío","l",("Guardado","Quedó tu texto","Fiebre en la noche"))]),
"Egreso":dict(nombre="5 · El paciente egresó mientras escribías",campo="Qué vigilar",dato="Ya egresó",titulo="El paciente ya egresó",sub="Paciente de ejemplo",
 filas=fila("Egresó","Alta a su casa","Dr. Ríos · 10:45, hace 1 min")+fila("Lo tuyo","Fiebre en la noche, avisar si pasa de 38","No se guardó","#000",True),
 botones=[("Copiar lo que escribí","t",("Copiado","Lo puedes pegar en otro lado","Ya egresó")),("Entendido","p",("","","Ya egresó"))]),
"Deshacer":dict(nombre="6 · «Deshacer» cuando otro ya lo cambió",campo="Cama",dato="209",titulo="Ya no se puede deshacer",sub="Cama · Paciente de ejemplo",
 filas=fila("Ahora","209",Q)+fila("Lo tuyo","208","Lo pusiste a las 10:40","#000",True),
 botones=[("Entendido","p",("","","209"))]),
}
boards={};order=[];notes={}
def pon(arch,html,x,y,w,h,t):
    open("project/"+arch,"w").write(html); boards[arch]=dict(x=x,y=y,w=w,h=h,title=t,is_interactive=True); order.append(arch)
for i,(k,c) in enumerate(C.items()): pon("Main.dc.html" if i==0 else k+".dc.html",tel(c),i*470,0,390,844,c["nombre"])
for i,k in enumerate(["Cama","AlergiaQuitar","Egreso"]): pon("PC"+k+".dc.html",pc(C[k]),i*1360,1280,1280,800,C[k]["nombre"])
notes["t1"]=dict(x=0,y=-260,text="Teléfono",kind="title1",maxW=2740); notes["t2"]=dict(x=0,y=1010,text="Computadora",kind="title1",maxW=4000)
json.dump(dict(v=3,createdOnFiles=dict(v=1,at="2026-12-24T18:00:00Z"),title="Maqueta: cuando alguien cambió antes el mismo dato",launch=dict(view="canvas"),pages=[],boards=boards,order=order,notes=notes,designSystems=[]),open("project/canvas.json","w"),ensure_ascii=False)
