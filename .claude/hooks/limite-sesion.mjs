// Al terminar un turno: si la conversación pasó su límite o ya se resumió, no deja cerrar sin relevo.
// Project Manager (rama mando): exige docs/mando/RELEVO-PM.md con su id. Las demás: un aviso por límite o resumen.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const LIMITE_PM = 250_000;
const LIMITE = 400_000;

try {
  const datos = JSON.parse(readFileSync(0, "utf8"));
  if (datos.stop_hook_active) process.exit(0);

  let usado = 0;
  let resumenes = 0;
  let ultimoResumen = 0;
  for (const linea of readFileSync(datos.transcript_path, "utf8").split("\n")) {
    if (!linea.includes('"usage"') && !linea.includes('"compact_boundary"')) continue;
    let e;
    try {
      e = JSON.parse(linea);
    } catch {
      continue;
    }
    if (e.isSidechain) continue;
    if (e.subtype === "compact_boundary") {
      resumenes++;
      ultimoResumen = Date.parse(e.timestamp) || 0;
      usado = 0;
    }
    const u = e.type === "assistant" && e.message?.usage;
    if (u)
      usado =
        (u.input_tokens ?? 0) +
        (u.cache_read_input_tokens ?? 0) +
        (u.cache_creation_input_tokens ?? 0);
  }

  const raiz = process.env.CLAUDE_PROJECT_DIR ?? datos.cwd;
  const rama = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], {
    cwd: raiz,
    encoding: "utf8",
  }).stdout?.trim();
  const pm = rama === "mando";
  if (!resumenes && usado < (pm ? LIMITE_PM : LIMITE)) process.exit(0);
  const motivo = resumenes ? "tu conversación ya se resumió" : "tu conversación llegó a su límite";

  if (pm) {
    const id = (process.env.CLAUDE_CODE_REMOTE_SESSION_ID ?? datos.session_id).replace(/^cse_/, "");
    const relevo = path.join(raiz, "docs/mando/RELEVO-PM.md");
    const vigente =
      existsSync(relevo) &&
      readFileSync(relevo, "utf8").includes(id) &&
      statSync(relevo).mtimeMs > ultimoResumen;
    if (vigente) process.exit(0);
    console.error(
      `Límite de sesión: ${motivo}. Antes de cerrar este turno pon al día TABLERO.md y DECISIONES.md, escribe docs/mando/RELEVO-PM.md con el formato de FORMATOS.md y el renglón «Sesión: session_${id}», súbelo, y dile a Ángel que toca abrir el Project Manager siguiente. No repartas pedidos nuevos.`,
    );
    process.exit(2);
  }

  const marca = path.join(tmpdir(), `limite-${datos.session_id}-${resumenes}`);
  if (existsSync(marca)) process.exit(0);
  writeFileSync(marca, "");
  console.error(
    `Límite de sesión: ${motivo}. Si el tablero de la rama mando te nombra como sesión vigente, termina solo el pedido en curso, escribe tu relevo en el estado de tu módulo y avísale al Project Manager que toca abrir tu relevo. Si no te nombra, ignora este aviso.`,
  );
  process.exit(2);
} catch (error) {
  console.error(`No pude revisar el límite de la sesión (${error.message}).`);
  process.exit(1);
}
