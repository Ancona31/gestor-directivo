#!/usr/bin/env node
// Copia los archivos del OCR local (Tesseract.js: worker, núcleo WebAssembly y modelo de
// español) de node_modules a public/ocr/<versión>/, para servirlos desde el propio sitio y no
// desde un CDN (frontera). Corre solo antes de `next dev` y `next build` (predev/prebuild).
// La versión vive en src/lib/cartilla/ocr/recursos.ts (VERSION_OCR) y debe ser la instalada.
// public/ocr/ está en .gitignore: no se versionan binarios de terceros.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export const ARCHIVOS_OCR = [
  { origen: "tesseract.js/dist/worker.min.js", destino: "worker.min.js" },
  // Solo LSTM (OEM 1): una variante por capacidad del procesador; el navegador baja una.
  ...["", "-simd", "-relaxedsimd"].map((v) => ({
    origen: `tesseract.js-core/tesseract-core${v}-lstm.wasm.js`,
    destino: `nucleo/tesseract-core${v}-lstm.wasm.js`,
  })),
  // Modelo de español "best_int" (LSTM entero): ~2 MB comprimido.
  {
    origen: "@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
    destino: "idioma/spa.traineddata.gz",
  },
];

const fuente = readFileSync("src/lib/cartilla/ocr/recursos.ts", "utf8");
const version = /VERSION_OCR = "([^"]+)"/.exec(fuente)?.[1];
if (!version) throw new Error("No se encontró VERSION_OCR en src/lib/cartilla/ocr/recursos.ts");

const requerir = createRequire(join(process.cwd(), "package.json"));
const instalada = JSON.parse(
  readFileSync(requerir.resolve("tesseract.js/package.json"), "utf8"),
).version;
if (instalada !== version) {
  throw new Error(
    `tesseract.js instalado (${instalada}) no coincide con VERSION_OCR (${version}).`,
  );
}

const raiz = join("public", "ocr");
if (existsSync(raiz)) {
  for (const carpeta of readdirSync(raiz)) {
    if (carpeta !== version) rmSync(join(raiz, carpeta), { recursive: true, force: true });
  }
}
let total = 0;
for (const { origen, destino } of ARCHIVOS_OCR) {
  const desde = requerir.resolve(origen);
  const hacia = join(raiz, version, destino);
  mkdirSync(dirname(hacia), { recursive: true });
  if (!existsSync(hacia) || statSync(hacia).size !== statSync(desde).size)
    copyFileSync(desde, hacia);
  total += statSync(hacia).size;
}
console.log(`OCR local en ${join(raiz, version)} (${(total / 1048576).toFixed(1)} MB en disco).`);
