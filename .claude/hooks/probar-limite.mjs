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
    env: { PATH: process.env.PATH, TMPDIR: R, CLAUDE_PROJECT_DIR: R },
  }).status;
  if (s !== espera) fallas++;
  console.log(s === espera ? "bien " : "FALLA", nombre, s);
};
const PASADO = new Date(Date.now() - 60000).toISOString();
const FUTURO = new Date(Date.now() + 60000).toISOString();
const usoEn = (n, t) => uso(n).replace("{", `{"timestamp":"${t}",`);
probar("PM con espacio", 0, [usoEn(299999, PASADO)]);
probar("PM en su límite", 2, [usoEn(300000, PASADO)]);
probar("PM, segunda vuelta del mismo turno", 0, [usoEn(310000, PASADO)], { stop_hook_active: true });
relevo("x");
probar("PM que ya guardó", 0, [usoEn(310000, PASADO), usoEn(320000, FUTURO)]);
probar("PM que guardó antes de este límite", 2, [usoEn(310000, FUTURO)]);
probar("PM resumido sigue trabajando", 0, [usoEn(360000, FUTURO), resumen, usoEn(165000, FUTURO)]);
git("symbolic-ref", "HEAD", "refs/heads/modulo");
probar("módulo con espacio", 0, [uso(399999)]);
probar("módulo en su límite", 2, [uso(400000)]);
probar("módulo ya avisado", 0, [uso(420000)]);
probar("módulo resumido", 2, [resumen, uso(130000)]);
probar("conversación ilegible no detiene", 1, [], { transcript_path: "/no/existe" });
rmSync(R, { recursive: true });
process.exit(fallas ? 1 : 0);
