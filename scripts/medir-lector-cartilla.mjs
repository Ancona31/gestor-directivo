#!/usr/bin/env node
// Mide un motor del lector local (OCR en el navegador) con las cartillas FICTICIAS de
// src/lib/cartilla/__fixtures__/: aciertos por campo, cuántos quedan dudosos, cuántos errores
// salen como "segura" (debe ser cero), tiempo por lectura con la CPU frenada (×4 por omisión,
// como un celular de gama media) o sin freno (--cpu 1), memoria pico del navegador y peso de la
// primera descarga del lector. Las imágenes son sintéticas: la precisión con fotos reales de
// celular está por probarse.
//
// Uso (con la app compilada corriendo: npm run build && npm run start -- --port 3200):
//   node scripts/medir-lector-cartilla.mjs --motor tesseract|paddle [--url …] [--cpu 4]
//        [--solo p1-limpia] [--json salida.json]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const arg = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const URL_BASE = arg("url", "http://127.0.0.1:3200");
const CPU = Number(arg("cpu", "4"));
const SOLO = arg("solo", "");
const MOTOR = arg("motor", "tesseract");
const SALIDA = arg("json", "");
const DIR = "src/lib/cartilla/__fixtures__";
const esperado = JSON.parse(readFileSync(join(DIR, "esperado.json"), "utf8")).filter(
  (e) => !SOLO || e.archivo.includes(SOLO),
);
const OPCION = `local-${MOTOR}`;

const titulo = (t) =>
  t
    .split(" ")
    .map((p, i) =>
      i > 0 && ["DE", "LA", "DEL", "LOS", "LAS", "Y"].includes(p)
        ? p.toLowerCase()
        : p[0] + p.slice(1).toLowerCase(),
    )
    .join(" ");

// ── Memoria: RSS sumado de los procesos del navegador (página, workers, GPU) ──
function rssArbol(raiz) {
  const filas = execFileSync("ps", ["-A", "-o", "pid=,ppid=,rss="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((l) => l.trim().split(/\s+/).map(Number));
  const hijos = new Map();
  for (const [pid, ppid] of filas) hijos.set(ppid, [...(hijos.get(ppid) ?? []), pid]);
  const rss = new Map(filas.map(([pid, , r]) => [pid, r]));
  let total = 0;
  const pila = [raiz];
  while (pila.length) {
    const p = pila.pop();
    total += rss.get(p) ?? 0;
    pila.push(...(hijos.get(p) ?? []));
  }
  return total * 1024;
}

const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";
const servidor = await chromium.launchServer({
  executablePath:
    process.env.PW_CHROMIUM ?? (existsSync(CHROMIUM_LOCAL) ? CHROMIUM_LOCAL : undefined),
});
const pidNavegador = servidor.process().pid;
const navegador = await chromium.connect(servidor.wsEndpoint());
// Sin service worker: así CDP ve (y cuenta) las descargas del lector; la caché la escribe la
// página igual (src/lib/cartilla/ocr/preparacion.ts).
const contexto = await navegador.newContext({
  viewport: { width: 420, height: 900 },
  serviceWorkers: "block",
});
const pagina = await contexto.newPage();
const cdp = await contexto.newCDPSession(pagina);
await cdp.send("Network.enable");

await pagina.goto(`${URL_BASE}/muestra/lector-cartilla`);
await pagina.getByLabel("Proveedor de la muestra").selectOption(OPCION);
await pagina.waitForTimeout(500);
const rssBase = rssArbol(pidNavegador);
let rssPico = rssBase;
const muestreo = setInterval(() => {
  try {
    rssPico = Math.max(rssPico, rssArbol(pidNavegador));
  } catch {
    // el proceso pudo terminar
  }
}, 200);

// Bytes por la red (ya comprimidos) desde que se elige el motor hasta la primera lectura.
const bajadas = new Map();
let contar = true;
cdp.on("Network.responseReceived", (e) => {
  if (contar)
    bajadas.set(e.requestId, {
      url: new URL(e.response.url).pathname,
      bytes: 0,
      codificacion:
        e.response.headers["content-encoding"] ?? e.response.headers["Content-Encoding"] ?? "",
    });
});
cdp.on("Network.loadingFinished", (e) => {
  const b = bajadas.get(e.requestId);
  if (b) b.bytes = e.encodedDataLength;
});

const filas = [];
let primera = true;
let configuracionVista = false;
for (const e of esperado) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: primera ? 1 : CPU });
  const t0 = Date.now();
  await pagina.locator('[data-prueba="entrada-cartilla"]').setInputFiles(join(DIR, e.archivo));
  if (primera) {
    configuracionVista = await pagina
      .locator('[data-prueba="configurando-lector"]')
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
  }
  await pagina.getByText("Revisa lo que se leyó").waitFor({ timeout: 300_000 });
  const ms = Date.now() - t0;
  if (primera) contar = false;
  const campo = async (n) => ({
    valor: await pagina.locator(`[data-campo="${n}"] input`).inputValue(),
    confianza: await pagina.locator(`[data-campo="${n}"]`).getAttribute("data-confianza"),
  });
  const nombre = await campo("nombre");
  const nss = await campo("nss");
  const agregado = await campo("agregado");
  const nombreEsperado = `${titulo(e.nombre.nombres)} ${titulo(e.nombre.apellidos)}`;
  filas.push({
    archivo: e.archivo,
    dificil: Boolean(e.dificil),
    ms: primera ? null : ms,
    msPrimera: primera ? ms : null,
    nombre: { ...nombre, ok: nombre.valor === nombreEsperado },
    nss: { ...nss, ok: nss.valor.replace(/\D/g, "").slice(0, 10) === e.nss },
    agregado: { ...agregado, ok: agregado.valor === e.agregado },
  });
  primera = false;
  // Volver al inicio para la siguiente foto (el motor queda cargado en la pestaña).
  await pagina.getByLabel("Proveedor de la muestra").selectOption("limpia");
  await pagina.getByLabel("Proveedor de la muestra").selectOption(OPCION);
}
clearInterval(muestreo);
await navegador.close();
await servidor.close();

const campos = ["nombre", "nss", "agregado"];
const resumir = (lista) => {
  const r = {};
  for (const c of campos) {
    const fs = lista.map((f) => f[c]);
    r[c] = {
      correctos: fs.filter((x) => x.ok).length,
      correctosYSeguros: fs.filter((x) => x.ok && x.confianza === "segura").length,
      dudosos: fs.filter((x) => x.confianza === "dudosa").length,
      noLeidos: fs.filter((x) => x.confianza === "no_leida").length,
      // Lo peligroso: valor equivocado marcado como seguro.
      erroneosSeguros: fs.filter((x) => !x.ok && x.confianza === "segura").length,
      total: fs.length,
    };
  }
  return r;
};
const tiempos = filas
  .map((f) => f.ms)
  .filter((x) => x !== null)
  .sort((a, b) => a - b);
const mediana = tiempos.length ? tiempos[Math.floor(tiempos.length / 2)] : null;
for (const f of filas) {
  console.log(
    f.archivo.padEnd(34),
    String(f.ms ?? `${f.msPrimera} (1.ª)`).padStart(11),
    ...campos.map((c) => `${c}:${f[c].ok ? "ok" : "MAL"}/${f[c].confianza} «${f[c].valor}»`),
  );
}
const red = [...bajadas.values()].filter((b) => b.bytes > 0);
const resultado = {
  motor: MOTOR,
  cpu: CPU,
  medianaMs: mediana,
  minMs: tiempos[0],
  maxMs: tiempos.at(-1),
  primeraLecturaMs: filas[0]?.msPrimera,
  configuracionVista,
  memoriaPicoMB: Math.round((rssPico - rssBase) / 1048576),
  memoriaBaseMB: Math.round(rssBase / 1048576),
  descargaInicialMB: Number((red.reduce((s, b) => s + b.bytes, 0) / 1048576).toFixed(2)),
  descargaOcrMB: Number(
    (
      red.filter((b) => b.url.startsWith("/ocr/")).reduce((s, b) => s + b.bytes, 0) / 1048576
    ).toFixed(2),
  ),
  resumen: resumir(filas),
  resumenBasicas: resumir(filas.filter((f) => !f.dificil)),
  resumenDificiles: resumir(filas.filter((f) => f.dificil)),
  red: red.filter((b) => b.bytes > 20_000),
};
console.log(JSON.stringify(resultado, null, 2));
if (SALIDA) writeFileSync(SALIDA, JSON.stringify({ ...resultado, filas }, null, 2));
