// Al terminar un turno: si la conversación pasó su límite, no deja cerrar sin guardar lo que solo está en ella.
// Project Manager (rama mando): no se cambia de sesión; al llegar a su límite guarda todo en docs/mando/ y sigue.
// Las demás: un aviso por límite o resumen, para que toque su relevo.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const LIMITE_PM = 300_000;
const LIMITE = 400_000;

try {
  const datos = JSON.parse(readFileSync(0, "utf8"));
  if (datos.stop_hook_active) process.exit(0);

  let usado = 0;
  let resumenes = 0;
  let cruce = 0; // Cuándo pasó el límite del PM desde el último resumen.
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
      cruce = 0;
      usado = 0;
    }
    const u = e.type === "assistant" && e.message?.usage;
    if (u) {
      usado =
        (u.input_tokens ?? 0) +
        (u.cache_read_input_tokens ?? 0) +
        (u.cache_creation_input_tokens ?? 0);
      if (usado >= LIMITE_PM) cruce ||= Date.parse(e.timestamp) || 1;
    }
  }

  const raiz = process.env.CLAUDE_PROJECT_DIR ?? datos.cwd;
  const rama = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], {
    cwd: raiz,
    encoding: "utf8",
  }).stdout?.trim();
  if (rama === "mando") {
    const relevo = path.join(raiz, "docs/mando/RELEVO-PM.md");
    if (!cruce || (existsSync(relevo) && statSync(relevo).mtimeMs > cruce)) process.exit(0);
    console.error(
      "Límite de sesión: tu conversación se va a resumir pronto. Antes de cerrar este turno pon al día TABLERO.md y DECISIONES.md, escribe en docs/mando/RELEVO-PM.md lo que solo está en tu conversación (sin secretos, fallas de seguridad ni datos de pacientes) y súbelo. Después sigue igual en esta misma sesión: no propongas abrir otro Project Manager.",
    );
    process.exit(2);
  }

  if (!resumenes && usado < LIMITE) process.exit(0);
  const motivo = resumenes ? "tu conversación ya se resumió" : "tu conversación llegó a su límite";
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
