// Qué corre el CI (trabajo «cambios» de ci.yml).
//   solo_texto: solo .md                          → nada más «guardas»; con otra cosa, también «verificar»
//   sql:        supabase/, worker/, los guiones .sh o el propio CI → además «base-de-datos»
//   completa:   la de cada noche, una a mano, un push a main o un PR con la etiqueta «pruebas-completas» recién puesta
//               → todo: además e2e, «supabase» y «base-de-datos-horas»
// Un .md que lee la app o una prueba cuenta como código (RE_MD_LEIDO).
// Si no se puede saber qué cambió un PR, corre también «base-de-datos».
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./lib/git.mjs";

export const ETIQUETA_COMPLETA = "pruebas-completas";

/** Lo que usa «base-de-datos»: la base, el worker y los guiones que los prueban. */
export const RE_SQL = /^supabase\/|^worker\/|^scripts\/[^/]+\.sh$|^\.github\/workflows\/ci\.yml$/;

/** AVISOS-DE-TERCEROS.md se publica con la app (scripts/copiar-ocr.mjs) y los .md dentro del código son
 *  casos de prueba, salvo los que solo explican la carpeta. */
export const RE_MD_LEIDO =
  /^AVISOS-DE-TERCEROS\.md$|^scripts\/pruebas\/casos\/.*\.md$|^(src|e2e|public|scripts|supabase|worker)\/(?!(.*\/)?(README|LEEME)\.md$).*\.md$/;

const esTexto = (archivo) => archivo.endsWith(".md") && !RE_MD_LEIDO.test(archivo);

export function clasificar(archivos, { completa = false } = {}) {
  const hay = archivos.length > 0;
  return {
    solo_texto: !completa && hay && archivos.every(esTexto),
    completa,
    sql: completa || !hay || archivos.some((a) => RE_SQL.test(a) && !esTexto(a)),
  };
}

/** Todo lo que no es un PR corre completo; un PR, solo cuando se le pone la etiqueta. */
export function esCompleta({ GITHUB_EVENT_NAME, ETIQUETA }) {
  return GITHUB_EVENT_NAME !== "pull_request" || ETIQUETA === ETIQUETA_COMPLETA;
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
      console.log(
        `::warning::No se pudo saber qué cambió; corre también la base. ${error.message}`,
      );
    }
  }
  if (archivos.length) console.log(archivos.join("\n"));
  const salida = Object.entries(clasificar(archivos, { completa: esCompleta(process.env) }))
    .map(([clave, valor]) => `${clave}=${valor}\n`)
    .join("");
  process.stdout.write(salida);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, salida);
}
