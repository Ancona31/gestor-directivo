import { createHmac } from "node:crypto"; import { readFileSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { loadavg } from "node:os"; import http from "node:http"; import * as B from "./comun.mjs";
const N = 24, VUELTAS = Number(process.argv[2] ?? 8);
B.psql("update privado.actividad_sesiones set actividad_en=now(), desbloqueada_en=now(), bloqueada_en=null where sesion_id in (select usuario from medicion.sesiones)");
const s = B.servicio(), c64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fichas = B.psql(`select usuario, sesion from medicion.sesiones where servicio='${s}' order by n limit ${N}`).split("\n").map((l) => { const [sub, session_id] = l.split("|"); const b = `${c64({ alg: "HS256", typ: "JWT" })}.${c64({ sub, session_id, role: "authenticated", aud: "authenticated", is_anonymous: true, exp: Math.floor(Date.now() / 1000) + 7200 })}`; return `${b}.${createHmac("sha256", process.env.SUPABASE_JWT_SECRET).update(b).digest("base64url")}`; });
const g = JSON.parse(readFileSync(`${B.SALIDA}grabacion.json`, "utf8")); const nom = (c) => c.ruta.split("?")[0].split("/").pop();
const V = ["censo", "censo", "ficha", "hoy", "pase", "pendientes"];
const est = B.psql(`select id from estancias where servicio_id='${s}' and egreso_en is null and cama is not null order by id limit 1`);
const SINCLASE = { hoy: ["estado_entrega", "guardia_en"] };
const armar = (v, modo) => {
  const k = v === "ficha" ? "censo" : v; let l = g[(modo === "pagina" ? "entrar_" : "releer_") + k];
  const madreDe = (c) => { let m = null; for (const o of l) if (o.fin <= c.inicio && (!m || o.fin > m.fin)) m = o; return m; };
  const plan = l.map((c) => ({ c, m: madreDe(c) }));
  const fuera = new Set(modo === "porclase" ? [...(SINCLASE[k] ?? []), "antecedentes_sin_contestar", "ingresos_por_completar", "altas_iniciadas_vigentes", "demoras_de_alta"] : []);
  const vistos = new Set();
  return plan.filter(({ c }) => { if (modo === "pagina" || modo === "renglon") return true; const q = c.ruta + c.cuerpo; if (vistos.has(q) || fuera.has(nom(c))) return false; vistos.add(q); return true; }).map(({ c, m }) => {
    let d = { ...c, m, pausa: m ? c.inicio - m.fin : c.inicio - l[0].inicio };
    if (modo === "recorte" || modo === "porclase") { if (nom(c) === "novedades_del_pase") d = { ...d, metodo: "POST", ruta: "/rest/v1/rpc/z_novedades", esquemaEscribe: "app", cuerpo: JSON.stringify({ p_estancias: [est] }) }; if (nom(c) === "censo_del_dia") d.ruta = c.ruta.replace("censo_del_dia", "z_ligero"); }
    d.o = c; return d; });
};
const ag = new http.Agent({ keepAlive: true, maxSockets: 1000 }); let malas = 0, cuantas = 0;
const pedir = async (i, c) => { await B.dormir(15); cuantas++; return new Promise((ok) => { const h = { authorization: `Bearer ${fichas[i]}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, accept: c.acepta ?? "*/*" }; if (c.esquemaEscribe) h["content-profile"] = c.esquemaEscribe; if (c.esquemaLee) h["accept-profile"] = c.esquemaLee; if (c.prefiere) h.prefer = c.prefiere; if (c.cuerpo) { h["content-type"] = "application/json"; h["content-length"] = Buffer.byteLength(c.cuerpo); }
  const p = http.request({ host: "127.0.0.1", port: 61431, path: c.ruta, method: c.metodo, agent: ag, headers: h }, (r) => { let t = ""; r.on("data", (d) => (t += d)); r.on("end", () => { if (r.statusCode >= 400) { malas++; if (malas < 4) console.log(nom(c), r.statusCode, t.slice(0, 200)); } ok(); }); }); p.on("error", () => { malas++; ok(); }); p.end(c.cuerpo ?? undefined); }); };
const correr = async (i, plan) => { const t = performance.now(), h = new Map(); for (const d of plan) h.set(d.o, (async () => { let m = d.m; while (m && !h.has(m)) m = null; if (m) await h.get(m); await B.dormir(Math.max(0, d.pausa)); await pedir(i, d); })()); await Promise.all(h.values()); return performance.now() - t; };
const IDS = ["db", "rest", "kong"].map((x) => execFileSync("docker", ["inspect", `supabase_${x}_sb-p176`, "--format", "{{.Id}}"], { encoding: "utf8" }).trim());
const cpu = () => IDS.map((x) => Number(readFileSync(`/sys/fs/cgroup/cpuacct/docker/${x}/cpuacct.usage`, "utf8")) / 1e6);
const med = (l) => [...l].sort((a, b) => a - b)[l.length >> 1]; const R = {};
const modos = ["pagina", "renglon", "recorte", "porclase"];
for (let v = 0; v < VUELTAS; v++) for (const m of v % 2 ? [...modos].reverse() : modos) {
  const c0 = cpu(); const q0 = cuantas; const ms = await Promise.all(Array.from({ length: N }, (_, i) => correr(i, armar(V[i % V.length], m)))); const c1 = cpu();
  (R[m] ??= []).push({ med: med(ms), max: Math.max(...ms), cpu: c1.map((x, i) => x - c0[i]), carga: loadavg()[0], q: cuantas - q0 }); await B.dormir(1500);
}
for (const m of modos) { const l = R[m].slice(1); console.log(m, `mediana ${med(l.map((x) => x.med)).toFixed(0)} ms · último ${med(l.map((x) => x.max)).toFixed(0)} · CPU base ${med(l.map((x) => x.cpu[0])).toFixed(0)} · rest ${med(l.map((x) => x.cpu[1])).toFixed(0)} · kong ${med(l.map((x) => x.cpu[2])).toFixed(0)} ms · consultas ${l[0].q} · tomas ${l.map((x) => x.med.toFixed(0)).join(",")} · carga ${med(l.map((x) => x.carga)).toFixed(1)}`); }
for (const k of ["censo", "hoy", "pase", "modo", "pendientes"]) { const f = []; for (const m of modos) { const a = cpu(); for (let i = 0; i < 8; i++) await correr(0, armar(k, m)); const b = cpu(); f.push(`${m} ${((b[0] - a[0]) / 8).toFixed(0)}+${((b[1] + b[2] - a[1] - a[2]) / 8).toFixed(0)}`); } console.log("CPU por lectura", k, f.join(" · ")); }
console.log("malas", malas); process.exit(0);
