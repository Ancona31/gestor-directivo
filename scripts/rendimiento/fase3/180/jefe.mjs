// El jefe lee Reportes cada N segundos, con el mes de hoy y el anterior. Renueva su sesión y reintenta entrar.
import { readFileSync } from "node:fs";
process.loadEnvFile(process.cwd() + "/.env.local");
const U = "http://127.0.0.1:54321", K = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const clave = readFileSync("scripts/rendimiento/.salida/contrasena", "utf8").trim();
const dormir = (s) => new Promise((r) => setTimeout(r, s * 1000));
let t = null, desde = 0;
const entrar = async () => { for (let k = 0; k < 20; k++) { const r = await fetch(`${U}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: K, "content-type": "application/json" }, body: JSON.stringify({ email: "jefe.staging@ejemplo.invalid", password: clave }) }).catch(() => null); t = r?.ok ? (await r.json()).access_token : null; if (t) { desde = Date.now(); return; } await dormir(2); } };
const [seg, cada] = process.argv.slice(2).map(Number), fin = Date.now() + seg * 1000, ms = [], mal = {};
for (let i = 0; Date.now() < fin; i++) {
  if (!t || Date.now() - desde > 80000) await entrar();
  const a = performance.now();
  const x = await fetch(`${U}/rest/v1/rpc/reportes_del_jefe`, { method: "POST", headers: { apikey: K, authorization: `Bearer ${t}`, "content-type": "application/json", "content-profile": "app" }, body: i % 2 ? '{"p_mes":"2026-12-01"}' : "{}" }).catch((e) => ({ ok: false, status: e.message, text: () => "" }));
  const b = await x.text(); if (x.ok) ms.push(performance.now() - a); else { const k = x.status + " " + b.slice(0, 80); mal[k] = (mal[k] ?? 0) + 1; }
  await dormir(cada);
}
ms.sort((a, b) => a - b); console.log(`  reportes: ${ms.length} lecturas, mediana ${Math.round(ms[ms.length >> 1])} ms`, mal);
