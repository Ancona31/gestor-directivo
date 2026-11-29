#!/usr/bin/env node
// Mide el lector local (OCR en el navegador) con las cartillas FICTICIAS de
// src/lib/cartilla/__fixtures__/: aciertos por campo, cuántos quedan dudosos y tiempo de
// lectura en Chromium con la CPU frenada (×4 por omisión, como un celular de gama media).
// Las imágenes son sintéticas: la precisión con fotos reales de celular está por probarse.
//
// Uso (con la app corriendo: npm run build && npm run start -- --port 3200):
//   node scripts/medir-lector-cartilla.mjs [--url http://127.0.0.1:3200] [--cpu 4] [--solo p1-limpia]
import { existsSync, readFileSync } from "node:fs";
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
const DIR = "src/lib/cartilla/__fixtures__";
const esperado = JSON.parse(readFileSync(join(DIR, "esperado.json"), "utf8")).filter(
  (e) => !SOLO || e.archivo.includes(SOLO),
);

const titulo = (t) =>
  t
    .split(" ")
    .map((p, i) =>
      i > 0 && ["DE", "LA", "DEL", "LOS", "LAS", "Y"].includes(p)
        ? p.toLowerCase()
        : p[0] + p.slice(1).toLowerCase(),
    )
    .join(" ");

const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";
const navegador = await chromium.launch({
  executablePath:
    process.env.PW_CHROMIUM ?? (existsSync(CHROMIUM_LOCAL) ? CHROMIUM_LOCAL : undefined),
});
const contexto = await navegador.newContext({ viewport: { width: 420, height: 900 } });
const pagina = await contexto.newPage();
const cdp = await contexto.newCDPSession(pagina);

await pagina.goto(`${URL_BASE}/muestra/lector-cartilla`);
await pagina.getByLabel("Proveedor de la muestra").selectOption("local");

// Primera carga del lector (descarga de worker, núcleo y modelo), sin freno de CPU.
const bajadas = [];
pagina.on("response", async (r) => {
  if (r.url().includes("/ocr/")) {
    const largo = Number((await r.allHeaders())["content-length"] ?? 0);
    bajadas.push({
      url: new URL(r.url()).pathname,
      bytes: largo,
      codificacion: (await r.allHeaders())["content-encoding"] ?? "",
    });
  }
});

const filas = [];
let primera = true;
for (const e of esperado) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: primera ? 1 : CPU });
  const t0 = Date.now();
  await pagina.locator('[data-prueba="entrada-cartilla"]').setInputFiles(join(DIR, e.archivo));
  await pagina.getByText("Revisa lo que se leyó").waitFor({ timeout: 180_000 });
  const ms = Date.now() - t0;
  const campo = async (n) => ({
    valor: await pagina.locator(`[data-campo="${n}"] input`).inputValue(),
    confianza: await pagina.locator(`[data-campo="${n}"]`).getAttribute("data-confianza"),
    ayuda: (await pagina.locator(`[data-campo="${n}"] p`).allInnerTexts()).join(" "),
  });
  const nombre = await campo("nombre");
  const nss = await campo("nss");
  const agregado = await campo("agregado");
  const nombreEsperado = `${titulo(e.nombre.nombres)} ${titulo(e.nombre.apellidos)}`;
  filas.push({
    archivo: e.archivo,
    ms: primera ? null : ms,
    msPrimera: primera ? ms : null,
    nombre: { ...nombre, ok: nombre.valor === nombreEsperado },
    nss: { ...nss, ok: nss.valor.replace(/\D/g, "").slice(0, 10) === e.nss },
    agregado: { ...agregado, ok: agregado.valor === e.agregado },
  });
  primera = false;
  // Volver al inicio para la siguiente foto.
  await pagina.getByLabel("Proveedor de la muestra").selectOption("limpia");
  await pagina.getByLabel("Proveedor de la muestra").selectOption("local");
}
await navegador.close();

const campos = ["nombre", "nss", "agregado"];
const resumen = {};
for (const c of campos) {
  const fs = filas.map((f) => f[c]);
  resumen[c] = {
    correctos: fs.filter((x) => x.ok).length,
    correctosYSeguros: fs.filter((x) => x.ok && x.confianza === "segura").length,
    dudosos: fs.filter((x) => x.confianza === "dudosa").length,
    noLeidos: fs.filter((x) => x.confianza === "no_leida").length,
    // Lo peligroso: valor equivocado marcado como seguro.
    erroneosSeguros: fs.filter((x) => !x.ok && x.confianza === "segura").length,
    total: fs.length,
  };
}
const tiempos = filas
  .map((f) => f.ms)
  .filter((x) => x !== null)
  .sort((a, b) => a - b);
const mediana = tiempos.length ? tiempos[Math.floor(tiempos.length / 2)] : null;
for (const f of filas) {
  console.log(
    f.archivo.padEnd(30),
    String(f.ms ?? `${f.msPrimera} (1.ª)`).padStart(11),
    ...campos.map((c) => `${c}:${f[c].ok ? "ok" : "MAL"}/${f[c].confianza} «${f[c].valor}»`),
  );
}
console.log(
  JSON.stringify(
    { cpu: CPU, medianaMs: mediana, maxMs: tiempos.at(-1), resumen, bajadas },
    null,
    2,
  ),
);
