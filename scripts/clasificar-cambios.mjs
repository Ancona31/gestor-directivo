// Qué tan completo corre el CI según lo que cambia un PR (trabajo «cambios» de ci.yml).
//   solo_texto: solo .md                                      → corre «guardas»
//   ligero:     solo .md, docs/, .claude/, scripts/rendimiento/ → además «verificar»
//   otra cosa, un push, una lista vacía o un error            → todo
// Nada de e2e, de las pruebas de base ni del worker lee esas carpetas (lo vigila
// scripts/pruebas/clasificar-cambios.test.mjs). «verificar» sí: hay pruebas que leen CSV de docs/.
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./lib/git.mjs";

export const RE_LIGERO = /\.md$|^docs\/|^\.claude\/|^scripts\/rendimiento\//;

export function clasificar(archivos) {
  const hay = archivos.length > 0;
  return {
    solo_texto: hay && archivos.every((a) => a.endsWith(".md")),
    ligero: hay && archivos.every((a) => RE_LIGERO.test(a)),
  };
}

/** Archivos del PR. En su corrida, HEAD es la unión con la rama destino y HEAD^1 la rama destino.
 *  Sin renombres: cada uno cuenta por su nombre viejo y por el nuevo. */
export function archivosDelPR(cwd) {
  return git(["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], cwd)
    .split("\0")
    .filter(Boolean);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let archivos = [];
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    try {
      archivos = archivosDelPR();
    } catch (error) {
      console.log(`::warning::No se pudo saber qué cambió; corre todo. ${error.message}`);
    }
  }
  if (archivos.length) console.log(archivos.join("\n"));
  const salida = Object.entries(clasificar(archivos))
    .map(([clave, valor]) => `${clave}=${valor}\n`)
    .join("");
  process.stdout.write(salida);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, salida);
}
