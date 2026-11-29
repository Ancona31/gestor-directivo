#!/usr/bin/env node
// Genera las cartillas de prueba FICTICIAS del lector (src/lib/cartilla/__fixtures__/).
// Imita la estructura de docs/referencias/cartilla-layout.md con personas inventadas
// ("Paciente Prueba", NSS 99…, CURP coherente e inventada) y simula lo que pasa con una foto
// de celular: sello encima, giro, sombra, desenfoque y contraluz. Ninguna sale de una foto real.
//
// Uso: node scripts/generar-cartillas-prueba.mjs   (usa el Chromium de Playwright ya instalado)
import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const SALIDA = "src/lib/cartilla/__fixtures__";
const ALFABETO_CURP = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

function verificadorCurp(diecisiete) {
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += ALFABETO_CURP.indexOf(diecisiete[i]) * (18 - i);
  return String((10 - (suma % 10)) % 10);
}
function luhn(diez) {
  let s = 0;
  for (let i = 0; i < 10; i++) {
    let p = Number(diez[i]) * (i % 2 ? 2 : 1);
    if (p > 9) p -= 9;
    s += p;
  }
  return String((10 - (s % 10)) % 10);
}

// Personas inventadas. La CURP se arma a mano con las reglas de RENAPO y se le calcula el
// verificador; el NSS empieza con 99 y lleva su verificador Luhn.
const PERSONAS = [
  {
    clave: "p1",
    apellidos: "PRUEBA FICTICIO",
    nombres: "PACIENTE",
    nss10: "9900000012",
    agregado: "1M1990OR",
    curp17: "PUFP900315HYNRCC0",
    edad: "021",
    dia: "15",
    mes: "03",
    anio: "1990",
  },
  {
    clave: "p2",
    apellidos: "EJEMPLO DEMOSTRACION",
    nombres: "MARIA ELENA",
    nss10: "9900000029",
    agregado: "2F1985OR",
    curp17: "EEDE851102MYNJML0",
    edad: "035",
    dia: "02",
    mes: "11",
    anio: "1985",
  },
  {
    clave: "p3",
    apellidos: "DE LA PRUEBA SIMULADO",
    nombres: "JOSE LUIS",
    nss10: "9900000045",
    agregado: "3M2001ES",
    curp17: "PUSL010720HYNRMSA",
    edad: "019",
    dia: "20",
    mes: "07",
    anio: "2001",
  },
].map((p) => ({
  ...p,
  verificador: luhn(p.nss10),
  curp: p.curp17 + verificadorCurp(p.curp17),
}));

// Variantes de la foto. giro en grados; el resto son capas CSS encima de la hoja.
const VARIANTES = [
  { clave: "limpia" },
  { clave: "sello", sello: true },
  { clave: "girada", giro: 6.5 },
  { clave: "sombra", sombra: true, giro: -2 },
  { clave: "borrosa", desenfoque: 1.1 },
  { clave: "contraluz", contraluz: true, giro: 3 },
];

// Casos más duros y realistas (dificil: true en esperado.json).
const DIFICILES = [
  { clave: "sello-grande-nombre", selloGrande: "nombre" },
  { clave: "sello-nss", selloGrande: "nss" },
  { clave: "firma", firma: true },
  {
    clave: "perspectiva",
    transformar: "perspective(1400px) rotateX(9deg) rotateY(-8deg) rotate(12deg) scale(0.86)",
  },
  { clave: "sombra-mano", mano: true, giro: 1.5 },
  { clave: "arrugado", arrugado: true },
  { clave: "baja-luz-ruido", post: { brillo: 0.42, ruido: 20, escala: 0.8, calidad: 0.42 } },
  { clave: "movimiento", movimiento: true },
  { clave: "reflejo", reflejo: true, giro: -1 },
  { clave: "baja-resolucion", post: { escala: 0.42, calidad: 0.6 } },
];

function html(p, v) {
  const casillas = (t) => [...t].map((c) => `<span class="cas">${c}</span>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1240px; height: 1660px; background: #6b5a48;
         display: flex; align-items: center; justify-content: center; overflow: hidden;
         font-family: "DejaVu Sans", Arial, sans-serif; }
  .hoja { position: relative; width: 1080px; height: 1500px; background: #fbfaf6; color: #1b1b1b;
          padding: 46px 52px; transform: ${v.transformar ?? `rotate(${v.giro ?? 0}deg)`};
          box-shadow: 0 18px 40px rgba(0,0,0,.45);
          filter: ${v.desenfoque ? `blur(${v.desenfoque}px)` : v.arrugado ? "url(#arrugado)" : v.movimiento ? "url(#movimiento)" : "none"}; }
  .sello-grande { position: absolute; width: 360px; height: 360px; border-radius: 50%;
           border: 10px double rgba(70, 45, 160, .7); color: rgba(70, 45, 160, .7);
           font-weight: bold; font-size: 30px; display: flex; align-items: center;
           justify-content: center; text-align: center; transform: rotate(14deg);
           background: radial-gradient(circle, rgba(70,45,160,.10), rgba(70,45,160,.04) 60%, transparent 70%); }
  .firma { position: absolute; left: 60px; top: 70px; width: 640px; height: 320px; overflow: visible; }
  .mano { position: absolute; left: 60px; top: 30px; width: 760px; height: 560px; pointer-events: none;
          background: radial-gradient(ellipse 60% 45% at 60% 45%, rgba(0,0,0,.62), rgba(0,0,0,.35) 55%, transparent 75%);
          filter: blur(22px); }
  .reflejo { position: absolute; left: 330px; top: 40px; width: 420px; height: 210px; border-radius: 50%;
             background: radial-gradient(ellipse, rgba(255,255,255,.95), rgba(255,255,255,.75) 45%, rgba(255,255,255,0) 72%);
             filter: blur(6px); }
  .brillo { position: absolute; inset: 0; background: linear-gradient(160deg, rgba(255,255,255,.35), transparent 40%); }
  .marca { font-size: 15px; letter-spacing: 2px; color: #555; text-align: center; margin-bottom: 18px; }
  .caja { border: 2px solid #333; padding: 10px 16px 14px; margin-bottom: 18px; }
  .titulo { font-weight: bold; font-size: 17px; margin: -2px 0 8px; }
  .lbl { font-size: 16px; font-weight: bold; }
  .val { font-size: 27px; font-family: "DejaVu Sans Mono", monospace; letter-spacing: 1px; }
  .sup { display: flex; gap: 60px; width: 640px; }
  .foto { position: absolute; top: 70px; right: 60px; width: 200px; height: 240px;
          border: 2px solid #444; background: linear-gradient(#cfcfcf, #a9a9a9); }
  .foto::after { content: ""; position: absolute; left: 55px; top: 40px; width: 90px; height: 90px;
          border-radius: 50%; background: #8d8d8d; box-shadow: 0 110px 0 30px #8d8d8d; }
  .fila { display: flex; align-items: baseline; gap: 14px; margin: 6px 0; }
  .cas { display: inline-block; border: 1px solid #444; width: 30px; text-align: center;
         font-family: "DejaVu Sans Mono", monospace; font-size: 24px; margin-right: 2px; }
  .nac { display: flex; gap: 26px; margin-top: 6px; }
  .nac div { display: flex; flex-direction: column; align-items: center; gap: 2px; }
  .citas { border: 2px solid #333; height: 520px;
           background: repeating-linear-gradient(#fbfaf6 0 38px, #999 38px 40px); }
  .sello { position: absolute; left: 250px; top: 240px; width: 250px; height: 250px;
           border: 7px double rgba(88, 60, 170, .62); border-radius: 50%;
           color: rgba(88, 60, 170, .62); font-weight: bold; font-size: 22px;
           display: flex; align-items: center; justify-content: center; text-align: center;
           transform: rotate(-18deg); }
  .rayon { position: absolute; left: 230px; top: 330px; width: 380px; height: 0;
           border-top: 3px solid rgba(30, 50, 140, .55); transform: rotate(-9deg);
           border-radius: 50%; }
  .sombra { position: absolute; inset: 0; pointer-events: none;
            background: linear-gradient(115deg, rgba(0,0,0,0) 35%, rgba(0,0,0,.42) 70%, rgba(0,0,0,.55)); }
  .contraluz { position: absolute; inset: 0; pointer-events: none;
               background: radial-gradient(circle at 85% 8%, rgba(255,255,240,.85), rgba(255,255,255,0) 45%),
                           linear-gradient(rgba(40,30,20,.38), rgba(40,30,20,.38)); }
</style></head><body>
<svg width="0" height="0" style="position:absolute">
  <filter id="arrugado" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves="3" seed="7" result="ruido" />
    <feDisplacementMap in="SourceGraphic" in2="ruido" scale="16" xChannelSelector="R" yChannelSelector="G" result="desplazada" />
    <feDiffuseLighting in="ruido" surfaceScale="5" lighting-color="#ffffff" result="luz">
      <feDistantLight azimuth="235" elevation="55" />
    </feDiffuseLighting>
    <feBlend in="desplazada" in2="luz" mode="multiply" />
  </filter>
  <filter id="movimiento" x="-5%" y="-5%" width="110%" height="110%">
    <feGaussianBlur stdDeviation="3.6 0.4" />
  </filter>
</svg>
<div class="hoja">
  <div class="marca">DOCUMENTO DE PRUEBA · DATOS FICTICIOS · SIN VALIDEZ</div>
  <div class="caja sup">
    <div><div class="lbl">No. SEG SOCIAL:</div><div class="val">${p.nss10} - ${p.verificador}</div></div>
    <div><div class="lbl">AGREGADO MEDICO</div><div class="val">${p.agregado}</div></div>
  </div>
  <div class="foto"></div>
  <div class="caja" style="width: 700px; margin-top: 40px">
    <div class="titulo">IDENTIFICACIÓN</div>
    <div class="fila"><span class="lbl">NOMBRE:</span><span class="val">${p.apellidos}</span></div>
    <div class="fila"><span class="lbl" style="visibility:hidden">NOMBRE:</span><span class="val">${p.nombres}</span></div>
    <div class="fila" style="margin-top: 12px"><span class="lbl">UNIDAD MÉDICA:</span><span class="val" style="font-size:20px">UMF 000</span>
      <span class="lbl">HORARIO:</span>${casillas("M")}
      <span class="lbl">CONSULTORIO No.</span>${casillas("00")}</div>
  </div>
  <div class="caja">
    <div class="titulo">DATOS GENERALES</div>
    <div class="fila"><span class="lbl">CURP:</span><span class="val">${p.curp}</span>
      <span class="lbl" style="margin-left: 30px">EDAD:</span>${casillas(p.edad)}</div>
    <div class="fila"><span class="lbl">DOMICILIO:</span><span class="val" style="font-size:19px">CALLE FICTICIA 00 · COLONIA EJEMPLO</span></div>
    <div class="fila"><span class="val" style="font-size:19px; margin-left: 120px">MUNICIPIO EJEMPLO · ENTIDAD EJEMPLO</span></div>
    <div class="fila" style="margin-top: 10px"><span class="lbl">LUGAR Y FECHA DE NACIMIENTO:</span>
      <span class="val" style="font-size:19px">CIUDAD EJEMPLO</span></div>
    <div class="nac">
      <div><span class="lbl">DIA</span><span>${casillas(p.dia)}</span></div>
      <div><span class="lbl">MES</span><span>${casillas(p.mes)}</span></div>
      <div><span class="lbl">AÑO</span><span>${casillas(p.anio)}</span></div>
    </div>
  </div>
  <div class="citas"></div>
  ${v.sello ? `<div class="sello">UMF 000<br>DE PRUEBA<br>${p.clave.toUpperCase()}</div><div class="rayon"></div>` : ""}
  ${v.sombra ? `<div class="sombra"></div>` : ""}
  ${v.selloGrande === "nombre" ? `<div class="sello-grande" style="left:150px;top:70px">UMF 000<br>RECIBIDO<br>${p.clave.toUpperCase()}</div>` : ""}
  ${v.selloGrande === "nss" ? `<div class="sello-grande" style="left:20px;top:-20px">UMF 000<br>VIGENTE<br>${p.clave.toUpperCase()}</div>` : ""}
  ${v.firma ? `<svg class="firma" viewBox="0 0 640 320"><path d="M10 250 C 60 120, 110 60, 150 140 S 210 260, 250 150 S 300 40, 340 120 S 380 230, 430 130 C 460 70, 500 90, 480 160 S 560 230, 630 60 M 120 200 C 220 170, 380 210, 560 150" fill="none" stroke="rgba(18,28,110,.82)" stroke-width="3.2" stroke-linecap="round"/></svg>` : ""}
  ${v.mano ? `<div class="mano"></div>` : ""}
  ${v.reflejo ? `<div class="reflejo"></div><div class="brillo"></div>` : ""}
  ${v.contraluz ? `<div class="contraluz"></div>` : ""}
</div></body></html>`;
}

const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";
const navegador = await chromium.launch({
  executablePath:
    process.env.PW_CHROMIUM ?? (existsSync(CHROMIUM_LOCAL) ? CHROMIUM_LOCAL : undefined),
});
const pagina = await navegador.newPage({ viewport: { width: 1240, height: 1660 } });
mkdirSync(SALIDA, { recursive: true });
/** Ruido, poca luz o resolución baja: se aplican a la captura en un canvas. */
async function postprocesar(png, { brillo = 1, ruido = 0, escala = 1, calidad = 0.55 }) {
  const url = await pagina.evaluate(
    async ({ datos, brillo, ruido, escala, calidad }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${datos}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * escala);
      c.height = Math.round(img.height * escala);
      const ctx = c.getContext("2d");
      ctx.imageSmoothingQuality = "medium";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      if (brillo !== 1 || ruido) {
        const d = ctx.getImageData(0, 0, c.width, c.height);
        let semilla = 12345;
        const azar = () => {
          semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
          return semilla / 0x7fffffff;
        };
        for (let i = 0; i < d.data.length; i += 4) {
          // Ruido gaussiano (Box-Muller), más fuerte en lo oscuro, como un sensor con poca luz.
          const g =
            Math.sqrt(-2 * Math.log(azar() + 1e-9)) * Math.cos(2 * Math.PI * azar()) * ruido;
          for (let k = 0; k < 3; k++)
            d.data[i + k] = d.data[i + k] * brillo + g + (azar() - 0.5) * ruido * 0.4;
        }
        ctx.putImageData(d, 0, 0);
      }
      return c.toDataURL("image/jpeg", calidad);
    },
    { datos: png.toString("base64"), brillo, ruido, escala, calidad },
  );
  return Buffer.from(url.split(",")[1], "base64");
}

const esperado = [];
for (const p of PERSONAS) {
  for (const v of [...VARIANTES, ...DIFICILES.map((d) => ({ ...d, dificil: true }))]) {
    await pagina.setContent(html(p, v));
    const archivo = `cartilla-${p.clave}-${v.clave}.jpg`;
    const bytes = v.post
      ? await postprocesar(await pagina.screenshot({ type: "png" }), v.post)
      : await pagina.screenshot({ type: "jpeg", quality: 55 });
    writeFileSync(join(SALIDA, archivo), bytes);
    esperado.push({
      archivo,
      variante: v.clave,
      ...(v.dificil ? { dificil: true } : {}),
      nombre: { apellidos: p.apellidos, nombres: p.nombres },
      nss: p.nss10,
      verificador: p.verificador,
      agregado: p.agregado,
    });
  }
}
await navegador.close();
writeFileSync(join(SALIDA, "esperado.json"), JSON.stringify(esperado, null, 2) + "\n");
console.log(`${esperado.length} cartillas ficticias en ${SALIDA}`);
