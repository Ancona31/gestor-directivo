// Qué corre el CI (trabajo «cambios» de ci.yml).
//   solo_texto: solo .md                          → nada más «guardas»; con otra cosa, también «verificar»
//   sql:        supabase/, worker/, los guiones .sh o el propio CI → además «base-de-datos»
//   completa:   la de cada noche, una a mano o un push a main
//               → todo: además e2e, «supabase» y «base-de-datos-horas»
// Un .md que lee la app o una prueba cuenta como código (RE_MD_LEIDO).
// Si no se puede saber qué cambió, corre también «base-de-datos».
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./lib/git.mjs";

/** Lo que usa «base-de-datos»: la base, el worker y los guiones que los prueban (verificar-guardados y lo
 *  que importa, por supabase/tests/1309_guardados_revisados.sh). */
export const RE_SQL =
  /^supabase\/|^worker\/|^scripts\/([^/]+\.sh|lib\/.*|verificar-(guardados|capas)\.mjs|guardados-permitidos\.json)$|^\.github\/workflows\/ci\.yml$/;

/** AVISOS-DE-TERCEROS.md se publica con la app (scripts/copiar-ocr.mjs) y los .md dentro del código son
 *  casos de prueba, salvo los que solo explican la carpeta. */
export const RE_MD_LEIDO =
  /^AVISOS-DE-TERCEROS\.md$|^docs\/especificacion\/quirofano-codigos-con-lado\.md$|^scripts\/pruebas\/casos\/.*\.md$|^(src|e2e|public|scripts|supabase|worker)\/(?!(.*\/)?(README|LEEME)\.md$).*\.md$/;

const esTexto = (archivo) => archivo.endsWith(".md") && !RE_MD_LEIDO.test(archivo);

export function clasificar(archivos, { completa = false } = {}) {
  const hay = archivos.length > 0;
  return {
    solo_texto: !completa && hay && archivos.every(esTexto),
    completa,
    sql: completa || !hay || archivos.some((a) => RE_SQL.test(a) && !esTexto(a)),
  };
}

/** De noche y a mano, siempre; un push, solo a main; un PR, nunca. */
export function esCompleta({ GITHUB_EVENT_NAME, GITHUB_REF_NAME }) {
  if (GITHUB_EVENT_NAME === "pull_request") return false;
  return GITHUB_EVENT_NAME !== "push" || GITHUB_REF_NAME === "main";
}

/** Archivos que cambian. En la corrida de un PR, HEAD es la unión con la rama destino y HEAD^1 la rama
 *  destino; al unirlo, HEAD^1 es lo que había. Un push de varios commits (`antes` es otro) no se puede
 *  saber aquí. Sin renombres: cada uno cuenta por su nombre viejo y por el nuevo. */
export function archivosQueCambian(antes, cwd) {
  if (antes && git(["rev-parse", "HEAD^1"], cwd).trim() !== antes)
    throw new Error("El push trae más de un commit.");
  return git(["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], cwd)
    .split("\0")
    .filter(Boolean);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let archivos = [];
  if (["pull_request", "push"].includes(process.env.GITHUB_EVENT_NAME)) {
    try {
      archivos = archivosQueCambian(process.env.ANTES);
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
