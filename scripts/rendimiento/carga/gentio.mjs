// Muchas personas a la vez contra el Supabase local: repite lo grabado con grabar.mjs.
//   taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs <personas> [pantalla] [guardado] [segundos] [reparto]
//   pantalla: cada cuántos segundos abre una pantalla cada persona (60)
//   guardado: cada cuántos segundos guarda algo cada persona (300; 0 = nadie guarda)
//   segundos: cuánto se mide, tras 12 s de calentamiento (45)
//   reparto:  ms en que se reparten las relecturas tras un guardado (0)
// Con POR_CAMBIOS=1 (fase 3): oye de verdad los canales de cambios con una sola conexión, reparte el aviso a
// todas las pantallas y cada una relee solo si su cursor no trae ese guardado y le importa; pregunta cada 60 s.
// Cada guardado hace que todas las demás pantallas relean, como los avisos en vivo. No incluye el
// servidor de Next ni el navegador: mide la base y PostgREST. Resultados en .salida/gentio.jsonl.
import { createHmac, randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import http from "node:http";
import * as B from "../comun.mjs";

const [personas, cada = 60, guarda = 300, segundos = 45, reparto = 0] = process.argv
  .slice(2)
  .map(Number);
if (!(personas >= 1 && personas <= 100)) {
  console.error("Uso: gentio.mjs <1 a 100 personas> [pantalla] [guardado] [segundos] [reparto]");
  process.exit(1);
}

B.psql(`update privado.actividad_sesiones
           set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null
         where sesion_id in (select usuario from medicion.sesiones)`);
const cifrar = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fichas = B.psql("select usuario, sesion from medicion.sesiones order by n")
  .split("\n")
  .map((l) => {
    const [sub, session_id] = l.split("|");
    const datos = {
      sub,
      session_id,
      role: "authenticated",
      aud: "authenticated",
      is_anonymous: true,
    };
    const cuerpo = `${cifrar({ alg: "HS256", typ: "JWT" })}.${cifrar({ ...datos, exp: Math.floor(Date.now() / 1000) + 3600 })}`;
    const firma = createHmac("sha256", process.env.SUPABASE_JWT_SECRET).update(cuerpo);
    return `${cuerpo}.${firma.digest("base64url")}`;
  });
if (fichas.length < personas) throw new Error("Faltan sesiones: corre carga/gente.sql");
const dichas = B.psql(`select left(translate(encode(sha256(convert_to('pestana:'||s.personal_declarado_id::text,'UTF8')),'base64'),'+/','-_'),22) from medicion.sesiones m join sesiones_dispositivo s on s.id=m.usuario order by m.n`).split("\n");
const estancias = B.psql(
  `select id from estancias where egreso_en is null and cama is not null
                            and servicio_id = '${B.servicio()}' order by id`,
).split("\n");

// Cada consulta grabada espera a su «madre» (la última que ya había terminado cuando salió), así
// una base lenta retrasa toda la cadena. `ver` = las que hacen falta para que se vean los datos.
const nombre = (c) => c.ruta.split("?")[0].split("/").pop();
const ANCLAS = ["censo_del_dia", "ms_semana", "pase_de_visita", "pendientes_del_servicio"];
const guiones = {};
// Al comparar dos grabaciones, «se ven los datos» debe querer decir lo mismo: VER_DE = la otra grabación.
const enVer = (lista) => {
  const ancla = lista.find((c) => ANCLAS.includes(nombre(c))) ?? lista.at(-1);
  return (c) => c.inicio >= ancla.inicio - 120 && c.inicio <= ancla.inicio + 100;
};
const otra = process.env.VER_DE ? JSON.parse(readFileSync(process.env.VER_DE, "utf8")) : null;
const grabacion = JSON.parse(readFileSync(`${B.SALIDA}grabacion.json`, "utf8"));
for (const [pantalla, lista] of Object.entries(grabacion)) {
  if (!lista.length) continue;
  const seVe = enVer(lista);
  const nombres = otra?.[pantalla]
    ? new Set(otra[pantalla].filter(enVer(otra[pantalla])).map(nombre))
    : null;
  guiones[pantalla] = lista.map((c) => {
    let madre = -1;
    lista.forEach((o, j) => {
      if (o.fin <= c.inicio && (madre < 0 || o.fin > lista[madre].fin)) madre = j;
    });
    const pausa = madre < 0 ? c.inicio - lista[0].inicio : c.inicio - lista[madre].fin;
    const ver = seVe(c) && (!nombres || nombres.has(nombre(c)));
    return { ...c, madre, pausa, ver };
  });
}
// VISTAS=a,b,a: qué abre la gente, con repeticiones.
const VISTAS = (process.env.VISTAS?.split(",") ?? ["hoy", "censo", "pase", "censo", "quirofano", "ficha", "pendientes"]).filter(
  (v) => guiones[`entrar_${v}`],
);
const releer = (v) => guiones[`releer_${v === "ficha" ? "censo" : v}`];

const agente = new http.Agent({ keepAlive: true, maxSockets: 1000 });
const errores = {};
let midiendo = false;
let vivo = true;
let consultas = 0;
const fallo = (clave) => {
  if (midiendo) errores[clave] = (errores[clave] ?? 0) + 1;
};

/** Una consulta, con 15 ms de red. */
const pedir = async (quien, c) => {
  await B.dormir(15);
  if (midiendo) consultas++;
  return new Promise((listo) => {
    const headers = {
      authorization: `Bearer ${fichas[quien]}`,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      accept: c.acepta ?? "*/*",
    };
    if (c.esquemaEscribe) headers["content-profile"] = c.esquemaEscribe;
    if (c.esquemaLee) headers["accept-profile"] = c.esquemaLee;
    if (c.prefiere) headers.prefer = c.prefiere;
    if (c.persona) headers["x-persona-de-la-pestana"] = dichas[quien];
    if (c.cuerpo) {
      headers["content-type"] = "application/json";
      headers["content-length"] = Buffer.byteLength(c.cuerpo);
    }
    const destino = { host: "127.0.0.1", port: 54321, path: c.ruta, method: c.metodo };
    const p = http.request({ ...destino, agent: agente, headers }, (r) => {
      let texto = "";
      r.on("data", (d) => (texto += d));
      r.on("end", () => {
        if (r.statusCode >= 400) fallo(`${nombre(c)} ${r.statusCode} ${texto.slice(0, 70)}`);
        listo(texto);
      });
    });
    p.on("error", (e) => {
      fallo(e.code);
      listo("");
    });
    p.end(c.cuerpo ?? undefined);
  });
};
const llamar = (quien, funcion, datos = {}) =>
  pedir(quien, {
    metodo: "POST",
    ruta: `/rest/v1/rpc/${funcion}`,
    esquemaEscribe: "app",
    cuerpo: JSON.stringify(datos),
    persona: process.env.CON_PERSONA === "1" && funcion.startsWith("fn_") && funcion !== "fn_estado_sesion",
  });

/** Repite una pantalla. Devuelve cuándo se vieron los datos y la promesa de que terminó todo. */
async function pantalla(quien, guion) {
  const inicio = performance.now();
  const hechas = [];
  let cursor = null;
  guion.forEach((c, i) => {
    hechas[i] = (async () => {
      if (c.madre >= 0) await hechas[c.madre];
      await B.dormir(Math.max(0, c.pausa));
      const texto = await pedir(quien, c);
      // El primero de la pantalla: con el que se pintó. Cuenta al terminar de leerla.
      if (nombre(c) === "huella_de_la_pantalla") cursor ??= texto.replaceAll('"', "");
    })();
  });
  await Promise.all(hechas.filter((_, i) => guion[i].ver));
  const ms = performance.now() - inicio;
  const todo = Promise.all(hechas).then(() => {
    if (!POR_CAMBIOS || !cursor) return;
    cursores[quien] = cursor;
    for (const tx of faltan[quien].keys()) if (incluye(cursor, tx)) faltan[quien].delete(tx);
  });
  return { ms, todo };
}

const porVista = {};
const medidas = { abrir: [], ver: [], guardar: [] };
const azar = (l) => l[Math.floor(Math.random() * l.length)];
const espera = (media) => -Math.log(1 - Math.random() * 0.98) * media * 1000;
const POR_CAMBIOS = process.env.POR_CAMBIOS === "1";
const cursores = Array(personas).fill(null);
const faltan = Array.from({ length: personas }, () => new Map());
const MAXIMO_RENGLONES = 8; // el de renglones.ts
const medio = { renglones: 0, paginas: 0 };
const incluye = (cursor, tx) => {
  const m = /^[0-9a-f]{16}\.(\d+):(\d+):([\d,]*)$/.exec(cursor ?? "");
  return !!m && BigInt(tx) < BigInt(m[2]) && !m[3].split(",").includes(tx);
};
let saltadas = 0;
const vista = Array.from({ length: personas }, (_, i) => VISTAS[i % VISTAS.length]);

async function persona(i) {
  await B.dormir(Math.random() * cada * 1000);
  while (vivo) {
    vista[i] = azar(VISTAS);
    const cuenta = midiendo;
    const { ms, todo } = await pantalla(i, guiones[`entrar_${vista[i]}`]);
    if (cuenta && vivo) {
      medidas.abrir.push(ms);
      (porVista[vista[i]] ??= []).push(ms);
    }
    await todo;
    await B.dormir(espera(cada));
  }
}

/** Lo que cada pestaña pregunta sola cada 25 s. */
async function sondeo(i) {
  await B.dormir(Math.random() * 25000);
  while (vivo) {
    await llamar(i, "fn_estado_sesion");
    await llamar(i, "prioritarios_version");
    await B.dormir(25000);
  }
}

// 0 = quieta, 1 = releyendo, 2 = releyendo y llegó otro aviso (relee otra vez al terminar).
const releyendo = Array(personas).fill(0);
/** El censo lee solo los renglones si la grabación así lo hizo, se sabe de quiénes son y son pocos. */
function comoRelee(i) {
  const g = releer(vista[i]);
  const conLista = g.some((c) => nombre(c) === "censo_del_dia" && c.cuerpo?.includes("p_estancias"));
  if (!conLista) return g;
  const de = [...faltan[i].values()];
  const ids = [...new Set(de.flatMap((x) => x ?? []))];
  if (!de.length || de.some((x) => !x) || ids.length > MAXIMO_RENGLONES) {
    medio.paginas++;
    return guiones.entrar_censo;
  }
  medio.renglones++;
  return g.map((c) =>
    c.cuerpo?.includes("p_estancias") ? { ...c, cuerpo: JSON.stringify({ ...JSON.parse(c.cuerpo), p_estancias: ids }) } : c,
  );
}
async function relectura(i, propia, aviso) {
  // Los embudos no se releen solos.
  if (!releer(vista[i])) return;
  if (releyendo[i]) {
    releyendo[i] = 2;
    return;
  }
  releyendo[i] = 1;
  await B.dormir(400 + (propia ? 0 : Math.random() * reparto));
  // Mientras esperaba pudo pasar a una pantalla que no se relee sola.
  const guion = releer(vista[i]) ? comoRelee(i) : null;
  if (!guion) {
    releyendo[i] = 0;
    return;
  }
  const cuenta = midiendo;
  const { todo } = await pantalla(i, guion);
  if (cuenta && vivo) medidas.ver.push(performance.now() - aviso);
  await todo;
  const otraVez = POR_CAMBIOS ? faltan[i].size > 0 : releyendo[i] === 2;
  releyendo[i] = 0;
  if (otraVez && vivo) relectura(i, propia, performance.now());
}

const abiertos = [];
let turno = 0;
async function guardado() {
  const quien = Math.floor(Math.random() * personas);
  const cuenta = midiendo;
  const inicio = performance.now();
  if (turno++ % 2 && abiertos.length) {
    const p_pendiente = abiertos.shift();
    await llamar(quien, "fn_decidir_pendiente", {
      p_pendiente,
      p_decision: "hecho",
      p_nota: "listo",
    });
  } else {
    const r = await llamar(quien, "fn_crear_pendiente", {
      p_estancia: azar(estancias),
      p_tipo: "otro",
      p_descripcion: `Carga ${randomUUID()}`,
      p_datos: { escrito: true },
      p_clave: randomUUID(),
    });
    try {
      const j = JSON.parse(r);
      if (j?.id ?? typeof j === "string") abiertos.push(j.id ?? j);
    } catch {
      // Falló: ya quedó contado en errores.
    }
  }
  const aviso = performance.now();
  if (cuenta) medidas.guardar.push(aviso - inicio);
  if (POR_CAMBIOS) {
    // Quien guarda: su propia acción vuelve a pintar. A los demás les llega por el canal.
    propios.set(yos[quien], aviso);
    relectura(quien, true, aviso);
    return;
  }
  for (let i = 0; i < personas; i++) relectura(i, i === quien, aviso);
}
const propios = new Map();
const yos = B.psql(
  `select s.personal_declarado_id from medicion.sesiones m join sesiones_dispositivo s on s.id=m.usuario order by m.n`,
).split("\n");
let avisos = 0;
// Las pantallas del piso miran «pendiente», que es lo que aquí se guarda (CLASES_DE).
const IMPORTA = new Set(["paciente", "pendiente", "estudio", "guardia", "ajuste"]);
function llego({ tx, por, completa, cambios }) {
  if (midiendo) avisos++;
  if (completa === false && !cambios.some((c) => IMPORTA.has(c.clase))) return;
  // Con el censo por paciente: de quiénes. Si algo no dice de quién, la página entera.
  const suyos = (cambios ?? []).filter((c) => IMPORTA.has(c.clase));
  const deQuienes = completa === false && suyos.every((c) => c.sujeto) ? suyos.map((c) => c.sujeto) : null;
  // El aviso puede ganarle a la respuesta del guardado: entonces cuenta desde que llega.
  const dicho = propios.get(por) ?? 0;
  const desde = performance.now() - dicho < 2000 ? dicho : performance.now();
  for (let i = 0; i < personas; i++) {
    if (incluye(cursores[i], tx)) {
      saltadas++;
      continue;
    }
    faltan[i].set(tx, deQuienes);
    if (yos[i] !== por) relectura(i, false, desde);
  }
}
async function oir() {
  const { createClient } = await import("@supabase/supabase-js");
  const r = JSON.parse(await llamar(0, "cambios_de_la_sesion"));
  if (!r.modulos?.includes("piso")) throw new Error("El interruptor «piso» está apagado");
  const c = createClient("http://127.0.0.1:54321", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    accessToken: async () => fichas[0],
  });
  await c.realtime.setAuth();
  // El de la persona, no: cada guardado trae a lo más uno del servicio y uno del hospital.
  const vistos = new Set();
  await Promise.all(
    r.canales.map(
      (t) =>
        new Promise((listo, mal) =>
          c
            .channel(t, { config: { private: true } })
            .on("broadcast", { event: "cambios" }, (m) => {
              const k = `${t}/${m.payload.tx}`;
              if (vistos.has(k)) return;
              vistos.add(k);
              llego(m.payload);
            })
            .subscribe((s, e) => (s === "SUBSCRIBED" ? listo() : s === "CHANNEL_ERROR" && mal(e ?? new Error(s)))),
        ),
    ),
  );
}
/** La pregunta de cada pestaña aunque el canal parezca vivo. */
async function preguntas(i) {
  await B.dormir(Math.random() * 60000);
  while (vivo) {
    if (cursores[i]) await llamar(i, "cambios_desde", { p_cursor: cursores[i] });
    await B.dormir(60000 * (0.8 + 0.4 * Math.random()));
  }
}
async function guardados() {
  while (vivo && guarda > 0) {
    await B.dormir(espera(guarda / personas));
    if (vivo) guardado();
  }
}

if (POR_CAMBIOS) await oir();
for (let i = 0; i < personas; i++) {
  if (POR_CAMBIOS) preguntas(i);
  persona(i);
  sondeo(i);
}
guardados();
await B.dormir(12000);
midiendo = true;
await B.dormir(segundos * 1000);
midiendo = false;
vivo = false;

const segundosDe = (l) => {
  const o = [...l].sort((a, b) => a - b);
  const en = (p) => (o[Math.min(o.length - 1, Math.floor(o.length * p))] / 1000).toFixed(2);
  return o.length ? `${en(0.5)} s (95 %: ${en(0.95)}; ${o.length} tomas)` : "ninguna terminó";
};
const malas = Object.values(errores).reduce((a, b) => a + b, 0);
console.log(`${personas} personas · pantalla cada ${cada} s · guardado cada ${guarda} s`);
console.log(`  abrir ${segundosDe(medidas.abrir)}`);
if (POR_CAMBIOS) console.log(`  avisos ${avisos} · pantallas que no releyeron porque ya lo traían ${saltadas}`);
console.log(`  por pantalla: ${Object.entries(porVista).sort().map(([v, l]) => `${v} ${segundosDe(l).split(" (")[0]} (${l.length})`).join(" · ")}`);
if (POR_CAMBIOS) console.log(`  el censo releyó por renglones ${medio.renglones} veces, entero ${medio.paginas}`);
if (guarda > 0) {
  console.log(`  ver lo de otra persona ${segundosDe(medidas.ver)}`);
  console.log(`  guardar ${segundosDe(medidas.guardar)}`);
  console.log(`  siguen releyendo al final: ${releyendo.filter(Boolean).length}`);
}
console.log(
  `  ${Math.round(consultas / segundos)} consultas por segundo · con error ${malas} de ${consultas} (${((100 * malas) / consultas).toFixed(1)} %)`,
);
for (const [k, n] of Object.entries(errores)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 5))
  console.log(`    ${n} × ${k}`);
appendFileSync(
  `${B.SALIDA}gentio.jsonl`,
  `${JSON.stringify({ personas, cada, guarda, segundos, reparto, ...medidas, consultas, errores })}\n`,
);
process.exit(0);
