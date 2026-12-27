#!/usr/bin/env node
// Deja en public/pdfjs/<versión>/ el worker de pdf.js (build «legacy», para Safari de iOS no tan
// reciente) para servirlo desde el propio sitio, nunca desde un CDN (frontera). Corre antes de
// `next dev` y `next build` (predev/prebuild). public/pdfjs/ está en .gitignore: no se versionan
// archivos de terceros. La versión vive en src/componentes/impresion/recursos.ts.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

const fuente = readFileSync("src/componentes/impresion/recursos.ts", "utf8");
const VERSION = /VERSION_PDFJS = "([^"]+)"/.exec(fuente)?.[1];
if (!VERSION)
  throw new Error("No se encontró VERSION_PDFJS en src/componentes/impresion/recursos.ts");
const instalada = JSON.parse(
  readFileSync(join("node_modules", "pdfjs-dist", "package.json"), "utf8"),
).version;
if (instalada !== VERSION) {
  throw new Error(`pdfjs-dist instalado (${instalada}) no coincide con recursos.ts (${VERSION}).`);
}

const raiz = join("public", "pdfjs");
if (existsSync(raiz))
  for (const c of readdirSync(raiz)) if (c !== VERSION) rmSync(join(raiz, c), { recursive: true });
const desde = join("node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs");
const hacia = join(raiz, VERSION, "pdf.worker.min.mjs");
mkdirSync(join(raiz, VERSION), { recursive: true });
if (!existsSync(hacia) || statSync(hacia).size !== statSync(desde).size) copyFileSync(desde, hacia);
// Los decodificadores de imágenes de los escáneres (JBIG2, JPEG 2000) y del color, con su respaldo sin
// WebAssembly y sus licencias. pdf.js los pide solo si el documento los usa.
const decodificadores = join("node_modules", "pdfjs-dist", "wasm");
mkdirSync(join(raiz, VERSION, "wasm"), { recursive: true });
for (const f of readdirSync(decodificadores))
  if (!f.includes("quickjs") && !f.includes("QUICKJS"))
    copyFileSync(join(decodificadores, f), join(raiz, VERSION, "wasm", f));
console.log(`pdf.js local en ${hacia} (${(statSync(hacia).size / 1048576).toFixed(1)} MB).`);
