#!/usr/bin/env node
// Prueba de humo contra un despliegue (preview, staging, producción), a mano y sin credenciales:
//   npm run humo -- https://<dominio>
// Comprueba que la portada responde, que /api/salud dice "ok", que la app habla con Supabase
// (app.salud() con la clave publicable) y que alguien puede entrar (acceso: ACCESO_PIMIENTA,
// inicios anónimos de Supabase, dirección de cada hospital y la tarea diaria programada). Sale con
// 1 si algo falla. No imprime datos de nadie ni secretos: solo el nombre de lo que falta.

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

// Qué hacer con cada cosa que falte (docs/operacion/primer-arranque.md, «Lista de arranque»).
const QUE_HACER = {
  pimienta_falta: "pon ACCESO_PIMIENTA en Vercel (openssl rand -base64 32) y haz Redeploy",
  pimienta_mal_formada: "ACCESO_PIMIENTA debe ser 32 bytes en base64; corrígela y haz Redeploy",
  pimienta_anterior_mal_formada: "corrige o quita ACCESO_PIMIENTA_ANTERIOR y haz Redeploy",
  pimienta_misma_version: "genera otra ACCESO_PIMIENTA (choca con la anterior) y haz Redeploy",
  anonimos_apagados: "enciende «Allow anonymous sign-ins» en Supabase › Authentication",
  anonimos_desconocido: "no se pudo leer /auth/v1/settings de Supabase; vuelve a correr la prueba",
  base_desconocida: "la base no respondió a tiempo; vuelve a correr la prueba",
  sin_direccion: "hay hospitales sin dirección: aplica las migraciones (0822)",
  tarea_sin_programar: "programa app.mantener_accesos() con pg_cron (migración 0083)",
  base: "el servidor no pudo leer app.salud_acceso(): revisa SUPABASE_SECRET_KEY y las migraciones",
};

let salud = null;
// Si Supabase no respondió a tiempo («desconocido», o la base de acceso sin respuesta), se vuelve a
// preguntar dos veces más; si sigue sin saberse, la prueba FALLA (cuarta auditoría, K): un despliegue
// que no se puede comprobar no pasa.
const sinSaber = (s) =>
  s?.supabase === "desconocido" ||
  (Array.isArray(s?.acceso_advertencias) && s.acceso_advertencias.includes("base_desconocida"));
await comprobar("/api/salud", async () => {
  for (let intento = 1; intento <= 3; intento++) {
    const r = await pedir("/api/salud");
    salud = await r.json().catch(() => null);
    if (!salud) throw new Error(`HTTP ${r.status}, sin cuerpo`);
    if (!sinSaber(salud)) break;
    if (intento < 3) await new Promise((listo) => setTimeout(listo, 3000));
  }
  if (sinSaber(salud))
    throw new Error("Supabase no respondió a tiempo tres veces seguidas: no se pudo comprobar");
  if (salud.supabase !== "ok") throw new Error(`supabase: ${salud.supabase ?? "sin dato"}`);
  return `entorno ${salud.entorno}, versión ${salud.version}, supabase ok`;
});

await comprobar("acceso", async () => {
  if (!salud) throw new Error("sin respuesta de /api/salud");
  const advertencias = Array.isArray(salud.acceso_advertencias) ? salud.acceso_advertencias : [];
  if (salud.acceso === "ok")
    return advertencias.length
      ? `ok, con advertencias: ${advertencias.map((a) => `${a} (${QUE_HACER[a] ?? "revísalo"})`).join("; ")}`
      : "pimienta, inicios anónimos, direcciones y tarea diaria ok";
  const faltan = Array.isArray(salud.acceso_faltan) ? salud.acceso_faltan : [];
  throw new Error(
    `${salud.acceso ?? "sin dato"}: ` +
      (faltan.length
        ? faltan.map((f) => `${f} (${QUE_HACER[f] ?? "revisa el despliegue"})`).join("; ")
        : "sin detalle"),
  );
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
// Quinta auditoría: no saber si los inicios anónimos están encendidos no hace fallar la prueba (la
// base y la pimienta sí se comprobaron), pero se dice aparte y claro: sin ellos nadie entra en un
// equipo nuevo.
if (
  Array.isArray(salud?.acceso_advertencias) &&
  salud.acceso_advertencias.includes("anonimos_desconocido")
) {
  console.log(
    "⚠ ADVERTENCIA: no se pudo saber si Supabase tiene encendidos los inicios anónimos " +
      "(anonimos_desconocido). Revísalo a mano en Supabase › Authentication › Sign In / Providers › " +
      "«Allow anonymous sign-ins» o vuelve a correr la prueba: sin ellos nadie entra en un equipo nuevo.",
  );
}
process.exit(resultados.every((r) => r.ok) ? 0 : 1);
