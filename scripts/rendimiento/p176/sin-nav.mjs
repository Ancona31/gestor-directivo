import { writeFileSync, unlinkSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import * as B from "./comun.mjs";
const A = await B.apoyo(); const s = B.servicio();
const quien = B.personas("residente")[0];
const d = await A.dispositivoDe(s, quien);
const { data } = await d.auth.getSession();
const v = "base64-" + Buffer.from(JSON.stringify(data.session)).toString("base64url");
const trozos = v.match(/.{1,3180}/g);
const cookie = trozos.map((t, i) => `sb-127-auth-token${trozos.length > 1 ? "." + i : ""}=${t}`).join("; ");
const av = (await d.schema("app").rpc("prioritarios")).data?.avisos ?? [];
console.log("avisos", av.length, JSON.stringify(av[0] ?? null).slice(0,200));
if (av.length) console.log((await d.schema("app").rpc("fn_prioridad_enterado", { p_avisos: av.flatMap((a) => a.claves ?? [{ prioridad_id: a.prioridad_id, ronda: a.ronda, desde: a.desde }]) })).error ?? "ok");
const est = B.psql(`select id from estancias where egreso_en is null and cama is not null and servicio_id='${s}' order by id limit 3`).split("\n");
const ip = "2001:db8:1:2::1";
const pedir = async (ruta, rsc) => {
  const t = performance.now();
  const r = await fetch(B.APP + ruta, { redirect: "manual", headers: { cookie, "x-forwarded-for": ip, ...(rsc ? { rsc: "1" } : {}) } });
  if (r.status === 307) { const l = r.headers.get("location"); if (!pedir.v?.has(l)) { (pedir.v ??= new Set()).add(l); console.log(ruta, "→", l); } if (/_rsc/.test(l)) return pedir(l.replace(B.APP, ""), rsc); }
  const b = Buffer.from(await r.arrayBuffer());
  return { ms: performance.now() - t, st: r.status, kb: gzipSync(b).length / 1024, cr: b.length / 1024, b };
};
const P = { hoy: ["/hoy", "hoyPorPaciente"], censo: ["/censo", "renglonesDelCenso"], pase: ["/hoy/pase", "pasePorPaciente"], modo: ["/pendientes?vista=modo", "modoPorPaciente"], pendientes: ["/pendientes", "pendientesPorPaciente"], quirofano: ["/quirofano", null], ficha: [`/censo?paciente=${est[2]}`, null] };
const lect = (n) => `/api/lecturas/${n}?d=${encodeURIComponent(JSON.stringify({ estancias: [est[0]] }))}`;
const med = (l) => l.sort((a, b) => a - b)[l.length >> 1];
B.latencia(0);
for (const [p, [ruta, n]] of Object.entries(P)) {
  const f = {};
  for (const [q, r] of [["pagina", [ruta, 1]], ...(n ? [["renglon", [lect(n), 0]]] : [])]) {
    const l = [], ini = Date.now(); for (let i = 0; i < 12; i++) l.push(await pedir(...r));
    const vj = B.viajes(ini); const u = l.at(-1);
    f[q] = `${u.st} ${med(l.slice(2).map((x) => x.ms)).toFixed(0)} ms · ${u.kb.toFixed(1)} KB gz (${u.cr.toFixed(0)}) · ${(vj.total / 12).toFixed(1)} consultas · ${(vj.kb / 12).toFixed(0)} KB de la base · ${(vj.lista.reduce((a, x) => a + x.base, 0) / 12).toFixed(0)} ms sumados`;
    if (q === "renglon" && u.b.length < 200) f[q] += " " + u.b.toString();
  }
  console.log(p, JSON.stringify(f, null, 1));
}
// grabación
B.latencia(15); const M = `${B.SALIDA}grabar`; writeFileSync(M, ""); const g = {};
const tomar = async (k, ruta, rsc) => { await B.dormir(300); const ini = Date.now(); await pedir(ruta, rsc); await B.dormir(300);
  g[k] = B.viajes(ini).lista.filter((v) => v.de === "servidor" && v.rutaCompleta && v.estado < 400).sort((a, b) => a.inicio - b.inicio).map((v) => ({ inicio: v.inicio - ini, fin: v.fin - ini, metodo: v.metodo, ruta: v.rutaCompleta, cuerpo: v.cuerpo, esquemaLee: v.esquemaLee, esquemaEscribe: v.esquemaEscribe, acepta: v.acepta, prefiere: v.prefiere, persona: v.persona })); console.log(k, g[k].length); };
for (const [p, [ruta, n]] of Object.entries(P)) { for (let i = 0; i < 2; i++) await tomar(`entrar_${p}`, ruta, 1); if (n) for (let i = 0; i < 2; i++) await tomar(`releer_${p}`, lect(n), 0); else if (p === "quirofano") g.releer_quirofano = g.entrar_quirofano; }
if (existsSync(M)) unlinkSync(M); B.latencia(0);
writeFileSync(`${B.SALIDA}grabacion.json`, JSON.stringify(g)); process.exit(0);
