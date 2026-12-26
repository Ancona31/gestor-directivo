#!/usr/bin/env node
// Un PR a main pasa solo si su último commit ya tiene la corrida completa en verde y si unirlo deja
// exactamente ese mismo código (main no le suma nada que nadie probó).
//
// Uso (en el PR): COMMIT=<sha> GITHUB_REPOSITORY=… GITHUB_TOKEN=… node scripts/main-con-verde.mjs
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./lib/git.mjs";
import { corridasEnVerde, crearApi, fueCompleta, trabajosDe } from "./lib/github.mjs";

/** La corrida completa en verde de ese commit, o null. */
export async function corridaCompletaDe(api, commit) {
  for (const corrida of await corridasEnVerde(api, `head_sha=${commit}`)) {
    if (corrida.head_sha === commit && fueCompleta(await trabajosDe(api, corrida.id)))
      return corrida;
  }
  return null;
}

/** ¿Unir (HEAD) deja el mismo código que el commit probado (HEAD^2)? */
export function dejaLoMismo(cwd) {
  return git(["rev-parse", "HEAD^{tree}"], cwd) === git(["rev-parse", "HEAD^2^{tree}"], cwd);
}

async function principal() {
  const { COMMIT, GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
  const corrida = await corridaCompletaDe(crearApi({ repo, token }), COMMIT);
  if (!corrida) {
    console.error(
      `::error::${COMMIT} no tiene una corrida completa en verde. Espera la de la noche o pídela en ` +
        "Actions → CI → «Run workflow» sobre develop, y repite este trabajo cuando esté en verde.",
    );
    return 1;
  }
  if (!dejaLoMismo()) {
    console.error(
      "::error::main tiene cambios que ese commit no trae: lo que quedaría no se probó.",
    );
    return 1;
  }
  console.log(`✓ Corrida completa en verde: ${corrida.html_url}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await principal();
}
