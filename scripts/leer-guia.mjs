#!/usr/bin/env node
// Imprime el texto completo de UNA página oficial de diseño, para los agentes de interfaz
// (.claude/agents/experto-*.md). No guarda copia: el texto de Apple no se puede redistribuir y
// este repo es público.
//   node scripts/leer-guia.mjs apple tab-bars
//   node scripts/leer-guia.mjs android design/ui/mobile/guides/layout-and-content/edge-to-edge
//   node scripts/leer-guia.mjs material components/navigation-bar/guidelines
//   node scripts/leer-guia.mjs expo router/advanced/native-tabs
//   … --indice              → solo los títulos y su tamaño
//   … --seccion "Texto"     → solo la sección cuyo título contiene ese texto
// Apple, Android y Expo publican cada página en Markdown. Material (m3.material.io) solo se arma
// con JavaScript: se abre con el Playwright que ya usa el repo.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Claude Code entrega hasta unos 30,000 caracteres por comando; con más, solo un adelanto.
export const MAXIMO = 28_000;

const SITIOS = {
  apple: (p) => `https://developer.apple.com/design/human-interface-guidelines/${p}.md`,
  android: (p) => `https://developer.android.com/${p}.md.txt`,
  expo: (p) => `https://docs.expo.dev/${p}.md`,
  material: (p) => `https://m3.material.io/${p}`,
};

/** Dirección oficial de una página. Solo acepta los cuatro sitios y rutas simples. */
export function direccion(sitio, pagina) {
  if (!Object.hasOwn(SITIOS, sitio)) throw new Error(`Sitio desconocido: ${sitio}`);
  const ruta = (pagina ?? "").replace(/^\/+|\/+$/g, "");
  if (!/^[a-z0-9_-]+(\/[a-z0-9_-]+)*$/i.test(ruta)) throw new Error(`Página inválida: ${pagina}`);
  return SITIOS[sitio](ruta);
}

/** Corta el Markdown por títulos: [{nivel, titulo, texto}]. El inicio sin título es nivel 0. */
export function secciones(md) {
  const partes = [{ nivel: 0, titulo: "(inicio)", texto: "" }];
  let enCodigo = false;
  for (const linea of md.split("\n")) {
    if (/^\s*```/.test(linea)) enCodigo = !enCodigo;
    const m = enCodigo ? null : /^(#{1,6})\s+(.*\S)\s*$/.exec(linea);
    if (m) partes.push({ nivel: m[1].length, titulo: m[2], texto: "" });
    partes.at(-1).texto += `${linea}\n`;
  }
  return partes.filter((p) => p.texto.trim());
}

/** Deja las secciones cuyo título contiene el texto, con sus subsecciones. */
export function tomarSeccion(partes, buscado) {
  let nivel = null; // nivel de la sección abierta
  return partes.filter((p) => {
    if (nivel !== null && p.nivel > nivel) return true;
    const coincide = p.titulo.toLowerCase().includes(buscado.toLowerCase());
    // El inicio (nivel 0) no contiene a las demás.
    nivel = coincide && p.nivel > 0 ? p.nivel : null;
    return coincide;
  });
}

const OTRA_PLATAFORMA = /^(macOS|tvOS|visionOS|watchOS)\b/;

/**
 * Quita lo que aquí no sirve: imágenes, comentarios, el código Kotlin de Android y, en Apple, las
 * secciones de Mac, TV, Vision y Watch, las ligas y el historial. Devuelve también qué plataformas
 * quitó y la fecha del último cambio de la página.
 */
export function limpiar(md, sitio) {
  const sinCodigo =
    sitio === "android"
      ? md.replace(/^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$/gm, "(código omitido)")
      : md;
  const sinImagenes = sinCodigo
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\n{3,}/g, "\n\n");
  let partes = secciones(sinImagenes);
  if (sitio !== "apple") return { partes, omitidas: [], actualizada: null };

  const cambios = partes.find((p) => p.titulo === "Change log");
  const actualizada = /^\|\s*([A-Z][a-z]+ \d{1,2}, \d{4})/m.exec(cambios?.texto ?? "")?.[1] ?? null;
  const omitidas = [];
  let nivelOmitido = null;
  partes = partes.filter((p) => {
    if (nivelOmitido !== null && p.nivel > nivelOmitido) return false;
    nivelOmitido = null;
    const sobra = OTRA_PLATAFORMA.test(p.titulo) && !/\b(iOS|iPadOS)\b/.test(p.titulo);
    if (sobra) omitidas.push(p.titulo);
    if (sobra || p.titulo === "Change log" || p.titulo === "Resources") nivelOmitido = p.nivel;
    return nivelOmitido === null;
  });
  return { partes, omitidas, actualizada };
}

/** Títulos con su tamaño en caracteres (unos 4 caracteres por token). */
export function indice(partes) {
  return partes
    .map((p) => `${"  ".repeat(Math.max(0, p.nivel - 1))}- ${p.titulo} (${p.texto.length})`)
    .join("\n");
}

function bajar(url) {
  return execFileSync("curl", ["-fsSL", "--max-time", "40", url], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
}

async function abrirEnNavegador(url) {
  const { chromium } = await import("@playwright/test");
  const local = "/opt/pw-browsers/chromium_headless_shell"; // igual que playwright.config.ts
  const navegador = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM ?? (existsSync(local) ? local : undefined),
  });
  try {
    const pagina = await navegador.newPage();
    await pagina.goto(url, { waitUntil: "domcontentloaded", timeout: 40_000 });
    const lista = () => (document.querySelector("main")?.innerText ?? "").length > 300;
    await pagina.waitForFunction(lista, undefined, { timeout: 30_000 });
    return await pagina.evaluate(() => {
      const main = document.querySelector("main");
      for (const t of main.querySelectorAll("h1,h2,h3,h4"))
        t.prepend(`${"#".repeat(+t.tagName[1])} `);
      return main.innerText;
    });
  } finally {
    await navegador.close();
  }
}

async function principal(args) {
  const [sitio, pagina] = args;
  const url = direccion(sitio, pagina);
  const i = args.indexOf("--seccion");
  const buscada = i < 0 ? null : args[i + 1];
  if (i >= 0 && !buscada) throw new Error("Falta el título después de --seccion");

  const md = sitio === "material" ? await abrirEnNavegador(url) : bajar(url);
  const { partes, omitidas, actualizada } = limpiar(md, sitio);
  const elegidas = buscada ? tomarSeccion(partes, buscada) : partes;
  const texto = elegidas.map((p) => p.texto).join("");

  console.log(`Fuente: ${url.replace(/\.md(\.txt)?$/, "")}`);
  if (actualizada) console.log(`Último cambio de la página: ${actualizada}`);
  if (omitidas.length) console.log(`Sin mostrar (otras plataformas): ${omitidas.join(" · ")}`);
  console.log("");
  if (args.includes("--indice")) return console.log(indice(partes));
  if (!elegidas.length)
    return console.log(`Ningún título contiene «${buscada}».\n${indice(partes)}`);
  if (texto.length <= MAXIMO) return console.log(texto);
  console.log(`Son ${texto.length} caracteres: pide por partes con --seccion "título".`);
  console.log(indice(elegidas));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(`No se pudo leer la página: ${e.message}`);
    process.exit(1);
  });
}
