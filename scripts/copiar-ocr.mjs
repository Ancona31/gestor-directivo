#!/usr/bin/env node
// Deja en public/ocr/ los archivos del OCR local para servirlos desde el propio sitio, nunca
// desde un CDN (frontera). Corre antes de `next dev` y `next build` (predev/prebuild).
// public/ocr/ está en .gitignore: no se versionan binarios de terceros.
//
//   Tesseract.js (motor por omisión): worker, núcleo WebAssembly y modelo de español, copiados
//     de node_modules. SIN ninguna petición externa: con Tesseract el build queda como siempre.
//   PaddleOCR (opcional, solo si se pide): runtime de onnxruntime-web (de node_modules) y los
//     modelos PP-OCRv5 móviles en ONNX (Apache-2.0), que NO vienen en npm. Se bajan AL COMPILAR
//     de la página oficial de PaddlePaddle en Hugging Face, a una revisión fija y comprobando su
//     SHA-256, y se guardan en node_modules/.cache/ocr-paddle/. Se piden con
//     NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR=paddle (motor de la app) o OCR_PADDLE_EN_BUILD=1 (solo
//     para evaluarlo en /muestra/lector-cartilla o medirlo). Si se piden y no se pueden bajar,
//     el build FALLA: no se publica un lector roto. Hugging Face es solo de compilación: no está
//     en ninguna lista blanca de la app en ejecución (scripts/verificar-frontera.mjs revisa src/
//     y worker/, y este script vive en scripts/).
//
// Escribe public/ocr/manifiesto.json con el tamaño de cada archivo (para el progreso real de la
// primera descarga en el teléfono) y copia AVISOS-DE-TERCEROS.md como public/ocr/AVISOS-DE-
// TERCEROS.txt. Las versiones viven en src/lib/cartilla/ocr/recursos.ts.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const fuente = readFileSync("src/lib/cartilla/ocr/recursos.ts", "utf8");
const constante = (nombre) => {
  const v = new RegExp(`${nombre} = "([^"]+)"`).exec(fuente)?.[1];
  if (!v) throw new Error(`No se encontró ${nombre} en src/lib/cartilla/ocr/recursos.ts`);
  return v;
};
const VERSION_OCR = constante("VERSION_OCR");
const VERSION_ORT = constante("VERSION_ORT");
const VERSION_PADDLE = constante("VERSION_PADDLE");

// Se lee el package.json del disco: onnxruntime-web no lo expone en "exports".
const versionInstalada = (paquete) =>
  JSON.parse(readFileSync(join("node_modules", paquete, "package.json"), "utf8")).version;
for (const [paquete, esperada] of [
  ["tesseract.js", VERSION_OCR],
  ["onnxruntime-web", VERSION_ORT],
]) {
  if (versionInstalada(paquete) !== esperada) {
    throw new Error(`${paquete} instalado no coincide con recursos.ts (${esperada}).`);
  }
}

/** Origen en node_modules → destino bajo public/ocr/. */
const CONPADDLE =
  process.env.NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR === "paddle" ||
  process.env.OCR_PADDLE_EN_BUILD === "1";

const LOCALES = [
  { origen: "tesseract.js/dist/worker.min.js", destino: `${VERSION_OCR}/worker.min.js` },
  // Solo LSTM (OEM 1): con SIMD o básica; el navegador baja una.
  ...["", "-simd"].map((v) => ({
    origen: `tesseract.js-core/tesseract-core${v}-lstm.wasm.js`,
    destino: `${VERSION_OCR}/nucleo/tesseract-core${v}-lstm.wasm.js`,
  })),
  {
    origen: "@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
    destino: `${VERSION_OCR}/idioma/spa.traineddata.gz`,
  },
];
const LOCALES_PADDLE = [
  {
    origen: "onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
    destino: `ort/${VERSION_ORT}/ort-wasm-simd-threaded.mjs`,
  },
  {
    origen: "onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
    destino: `ort/${VERSION_ORT}/ort-wasm-simd-threaded.wasm`,
  },
];

/**
 * Modelos PP-OCRv5 móviles en ONNX, publicados por PaddlePaddle (licencia Apache-2.0, permite uso
 * comercial y redistribución). Revisión y SHA-256 fijos.
 */
const HUB = ["https:/", "huggingface.co"].join("/");
const REMOTOS = [
  {
    repo: "PaddlePaddle/PP-OCRv5_mobile_det_onnx",
    revision: "e6f4fa85f00e168c862bc462aebca69eef9b3d3d",
    sha256: "a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d",
    destino: `paddle/${VERSION_PADDLE}/det.onnx`,
  },
  {
    repo: "PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx",
    revision: "89d3a50e2c27e2e7cceeab0e944c25c807d5db4f",
    sha256: "7888113072263cb471b93f66dd5e2ad70548dc526fa1ace760d0d973dd121498",
    destino: `paddle/${VERSION_PADDLE}/rec-latin.onnx`,
  },
];

const raiz = join("public", "ocr");
const vigentes = new Set([
  VERSION_OCR,
  "manifiesto.json",
  "AVISOS-DE-TERCEROS.txt",
  ...(CONPADDLE ? ["ort", "paddle"] : []),
]);
if (existsSync(raiz)) {
  for (const c of readdirSync(raiz))
    if (!vigentes.has(c)) rmSync(join(raiz, c), { recursive: true });
  for (const [sub, vigente] of [
    ["ort", VERSION_ORT],
    ["paddle", VERSION_PADDLE],
  ]) {
    const dir = join(raiz, sub);
    if (!existsSync(dir)) continue;
    for (const c of readdirSync(dir)) if (c !== vigente) rmSync(join(dir, c), { recursive: true });
  }
}

const manifiesto = { version: `${VERSION_OCR}+${VERSION_ORT}+${VERSION_PADDLE}`, archivos: {} };
const anotar = (destino) => {
  manifiesto.archivos[`/ocr/${destino}`] = statSync(join(raiz, destino)).size;
};

for (const { origen, destino } of [...LOCALES, ...(CONPADDLE ? LOCALES_PADDLE : [])]) {
  const desde = join("node_modules", origen);
  const hacia = join(raiz, destino);
  mkdirSync(dirname(hacia), { recursive: true });
  if (!existsSync(hacia) || statSync(hacia).size !== statSync(desde).size)
    copyFileSync(desde, hacia);
  anotar(destino);
}

const sha = (ruta) => createHash("sha256").update(readFileSync(ruta)).digest("hex");
const cache = join("node_modules", ".cache", "ocr-paddle");
for (const m of CONPADDLE ? REMOTOS : []) {
  const guardado = join(cache, `${m.sha256}.onnx`);
  try {
    if (!existsSync(guardado) || sha(guardado) !== m.sha256) {
      const url = `${HUB}/${m.repo}/resolve/${m.revision}/inference.onnx`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const bytes = Buffer.from(await r.arrayBuffer());
      const obtenido = createHash("sha256").update(bytes).digest("hex");
      if (obtenido !== m.sha256) throw new Error(`SHA-256 distinto (${obtenido})`);
      mkdirSync(cache, { recursive: true });
      writeFileSync(guardado, bytes);
    }
  } catch (e) {
    console.error(
      `ERROR: se pidió el motor PaddleOCR y no se pudo obtener el modelo ${m.repo} ` +
        `(revisión ${m.revision.slice(0, 7)}): ${e.message}. No se publica un lector roto: ` +
        "revisa la conexión a Hugging Face o quita NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR=paddle / " +
        "OCR_PADDLE_EN_BUILD.",
    );
    process.exit(1);
  }
  const hacia = join(raiz, m.destino);
  mkdirSync(dirname(hacia), { recursive: true });
  if (!existsSync(hacia) || statSync(hacia).size !== statSync(guardado).size)
    copyFileSync(guardado, hacia);
  anotar(m.destino);
}

copyFileSync("AVISOS-DE-TERCEROS.md", join(raiz, "AVISOS-DE-TERCEROS.txt"));
writeFileSync(join(raiz, "manifiesto.json"), JSON.stringify(manifiesto, null, 2) + "\n");
const total = Object.values(manifiesto.archivos).reduce((s, b) => s + b, 0);
console.log(
  `OCR local en ${raiz} (${(total / 1048576).toFixed(1)} MB en disco; ` +
    `${CONPADDLE ? "con" : "sin"} PaddleOCR).`,
);
