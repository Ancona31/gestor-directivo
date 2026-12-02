#!/usr/bin/env node
// Prueba de humo contra un despliegue (preview, staging, producción), a mano y sin credenciales:
//   npm run humo -- https://<dominio>
// Comprueba que la portada responde, que /api/salud dice "ok" y que la app habla con Supabase
// (app.salud() con la clave publicable). Sale con 1 si algo falla. No imprime datos de nadie.

const base = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\/[^/\s]+$/.test(base)) {
  console.error("uso: npm run humo -- https://<dominio>");
  process.exit(2);
}

const resultados = [];
async function comprobar(nombre, prueba) {
  try {
    const detalle = await prueba();
    resultados.push({ nombre, ok: true, detalle });
  } catch (e) {
    resultados.push({ nombre, ok: false, detalle: e instanceof Error ? e.message : String(e) });
  }
}

const pedir = (ruta) =>
  fetch(`${base}${ruta}`, { redirect: "manual", signal: AbortSignal.timeout(15_000) });

// La portada no tiene contenido: sin sesión manda a entrar (punto 36 del 2-dic).
await comprobar("portada", async () => {
  const r = await pedir("/");
  const destino = r.headers.get("location") ?? "";
  if (r.status !== 303 || !/\/entrar$/.test(destino))
    throw new Error(`HTTP ${r.status} ${destino}`);
  const entrar = await pedir("/entrar");
  if (entrar.status !== 200) throw new Error(`/entrar: HTTP ${entrar.status}`);
  const html = await entrar.text();
  if (!/<html/i.test(html)) throw new Error("la respuesta no es una página");
  return "303 → /entrar (200)";
});

await comprobar("/api/salud", async () => {
  const r = await pedir("/api/salud");
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  const cuerpo = await r.json();
  if (cuerpo.estado !== "ok") throw new Error(`estado: ${cuerpo.estado}`);
  if (cuerpo.supabase !== "ok") throw new Error(`supabase: ${cuerpo.supabase ?? "sin dato"}`);
  return `entorno ${cuerpo.entorno}, versión ${cuerpo.version}, supabase ok`;
});

await comprobar("sin sesión, el piso no se abre", async () => {
  const r = await pedir("/hoy");
  const destino = r.headers.get("location") ?? "";
  if (r.status !== 303 || !destino.includes("/sin-acceso"))
    throw new Error(`HTTP ${r.status} ${destino}`);
  return "303 → /sin-acceso";
});

for (const { nombre, ok, detalle } of resultados) {
  console.log(`${ok ? "✓" : "✗"} ${nombre}: ${detalle}`);
}
process.exit(resultados.every((r) => r.ok) ? 0 : 1);
