#!/usr/bin/env node
// Prettier solo sobre los archivos que cambió esta rama (respecto a BASE_REF u origin/develop),
// para no reformatear de golpe el trabajo de otros escritores.
//   node scripts/formato.mjs              → verifica (falla si algo está sin formato)
//   node scripts/formato.mjs --escribir   → aplica el formato
//   node scripts/formato.mjs --todo       → sobre todo el repo (formateo global)
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { archivosCambiados, baseDeComparacion } from "./lib/git.mjs";

const args = process.argv.slice(2);
const escribir = args.includes("--escribir");
const todo = args.includes("--todo");

let archivos;
if (todo) {
  archivos = ["."];
} else {
  const base = baseDeComparacion(process.cwd());
  archivos = archivosCambiados(base, process.cwd()).filter((a) => existsSync(a));
  console.log(
    `Base: ${base ?? "(ninguna; solo cambios sin confirmar)"} · ${archivos.length} archivos`,
  );
  if (archivos.length === 0) process.exit(0);
}

const prettier = createRequire(import.meta.url).resolve("prettier/bin/prettier.cjs");
try {
  execFileSync(
    process.execPath,
    [prettier, escribir ? "--write" : "--check", "--ignore-unknown", ...archivos],
    { stdio: "inherit" },
  );
} catch {
  console.error(escribir ? "Prettier falló." : "Hay archivos sin formato: npm run formato");
  process.exit(1);
}
