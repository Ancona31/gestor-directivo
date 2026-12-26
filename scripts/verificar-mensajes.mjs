#!/usr/bin/env node
// Ningún commit de un PR (ni su título) lleva la marca con que GitHub se salta los flujos. Al unir, el
// mensaje junta los de todos los commits: con una sola marca, develop se queda sin pruebas y staging sin
// migraciones (pasó el 26-dic-2026).
//
// Uso: BASE_REF=<base> [PUNTA=<rama>] [TITULO=<título del PR>] node scripts/verificar-mensajes.mjs
// Si la marca viene en el último commit del PR, GitHub no corre nada: un PR sin pruebas no está en verde.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { baseDeComparacion, git } from "./lib/git.mjs";

// https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs
export const RE_MARCA =
  /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:\s*true\s*$/im;

/** Los commits de `punta` que no están en `base` y llevan la marca. */
export function commitsConMarca(base, punta, cwd) {
  return git(["log", "-z", "--format=%h%n%B", `${base}..${punta}`], cwd)
    .split("\0")
    .filter((c) => RE_MARCA.test(c))
    .map((c) => c.split("\n").slice(0, 2).join(" "));
}

function principal() {
  const base = baseDeComparacion(process.cwd());
  if (!base) {
    console.error("✗ No hay con qué comparar (BASE_REF u origin/develop).");
    return 1;
  }
  const hallazgos = commitsConMarca(base, process.env.PUNTA || "HEAD").map((c) => `commit ${c}`);
  if (RE_MARCA.test(process.env.TITULO ?? "")) hallazgos.push("el título del PR");
  for (const h of hallazgos) console.error(`  ✗ ${h}: trae la marca que se salta las pruebas`);
  if (hallazgos.length) {
    console.error(
      "✗ Al unir, develop se quedaría sin pruebas ni migraciones. Rehaz esos commits sin la marca; " +
        "un cambio de puro texto ya corre solo la revisión rápida.",
    );
    return 1;
  }
  console.log("✓ Ningún mensaje se salta las pruebas.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
