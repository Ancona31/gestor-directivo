// Prueba del límite de sesión: node .claude/hooks/probar-limite.mjs
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const R = mkdtempSync(path.join(tmpdir(), "limite-"));
const T = path.join(R, "t.jsonl");
const git = (...a) => spawnSync("git", a, { cwd: R });
git("init", "-b", "mando");
mkdirSync(path.join(R, "docs/mando"), { recursive: true });
const uso = (n) =>
  JSON.stringify({ type: "assistant", message: { usage: { cache_read_input_tokens: n } } });
const resumen = JSON.stringify({
  type: "system",
  subtype: "compact_boundary",
  timestamp: new Date(Date.now() - 60000).toISOString(),
});
const relevo = (t) => writeFileSync(path.join(R, "docs/mando/RELEVO-PM.md"), t);
let fallas = 0;
const probar = (nombre, espera, lineas, extra = {}) => {
  writeFileSync(T, lineas.join("\n"));
  const s = spawnSync("node", [new URL("limite-sesion.mjs", import.meta.url).pathname], {
    input: JSON.stringify({ session_id: "s1", transcript_path: T, cwd: R, ...extra }),
    env: { PATH: process.env.PATH, TMPDIR: R, CLAUDE_PROJECT_DIR: R, CLAUDE_CODE_REMOTE_SESSION_ID: "cse_ABC" },
  }).status;
  if (s !== espera) fallas++;
  console.log(s === espera ? "bien " : "FALLA", nombre, s);
};
probar("PM con espacio", 0, [uso(249999)]);
probar("PM en su límite", 2, [uso(250000)]);
probar("PM resumido", 2, [uso(360000), resumen, uso(130000)]);
probar("PM, segunda vuelta del mismo turno", 0, [uso(260000)], { stop_hook_active: true });
relevo("Sesión: session_OTRA");
probar("PM con el relevo del anterior", 2, [uso(260000)]);
relevo("Sesión: session_ABC");
probar("PM con su relevo", 0, [resumen, uso(130000)]);
probar("PM resumido después del relevo", 2, [
  resumen.replace(/"timestamp":"[^"]+"/, `"timestamp":"${new Date(Date.now() + 60000).toISOString()}"`),
]);
git("symbolic-ref", "HEAD", "refs/heads/modulo");
probar("módulo con espacio", 0, [uso(399999)]);
probar("módulo en su límite", 2, [uso(400000)]);
probar("módulo ya avisado", 0, [uso(420000)]);
probar("módulo resumido", 2, [resumen, uso(130000)]);
probar("conversación ilegible no detiene", 1, [], { transcript_path: "/no/existe" });
rmSync(R, { recursive: true });
process.exit(fallas ? 1 : 0);
