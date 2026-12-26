// Prueba del aviso al arrancar: node .claude/hooks/probar-al-arrancar.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const R = mkdtempSync(path.join(tmpdir(), "arrancar-"));
const rama = (r) => spawnSync("git", ["-C", R, "symbolic-ref", "HEAD", "refs/heads/" + r]);
spawnSync("git", ["init", "-q", R]);
let fallas = 0;
const probar = (nombre, input, espera, nunca, proyecto = R) => {
  const { status, stdout } = spawnSync(
    "node",
    [new URL("al-arrancar.mjs", import.meta.url).pathname],
    {
      input,
      cwd: R,
      env: { PATH: process.env.PATH, CLAUDE_PROJECT_DIR: proyecto },
      encoding: "utf8",
    },
  );
  const bien =
    status === 0 &&
    espera.every((t) => stdout.includes(t)) &&
    !nunca.some((t) => stdout.includes(t));
  if (!bien) fallas++;
  console.log(bien ? "bien " : "FALLA", nombre, status, bien ? "" : stdout);
};
const de = (source) => JSON.stringify({ hook_event_name: "SessionStart", source });
const RESUMIDA = "se acaba de resumir";
const PM = "Project Manager";
const LEE_PM = ["PROJECT-MANAGER.md", "TABLERO.md", "DECISIONES.md", "RELEVO-PM.md"];
const INDICE = "git show origin/mando:docs/mando/INDICE.md";
const SIN_FUENTE = [
  ["sin datos", ""],
  ["JSON roto", '{"source":"comp'],
  ["sin source", "{}"],
];

rama("mando");
for (const s of ["startup", "clear"])
  probar("PM, " + s, de(s), ["Eres el " + PM, "Al arrancar"], [RESUMIDA, INDICE]);
probar("PM, compact", de("compact"), [RESUMIDA, "Eres el " + PM, ...LEE_PM], [INDICE]);
for (const [n, d] of SIN_FUENTE) probar("PM, " + n, d, ["Eres el " + PM], [RESUMIDA]);

rama("rendimiento-x");
const MODULO = [INDICE, "el estado de tu módulo"];
for (const s of ["startup", "clear"])
  probar("módulo, " + s, de(s), MODULO, [RESUMIDA, "Eres el " + PM]);
probar(
  "módulo, compact",
  de("compact"),
  [RESUMIDA, ...MODULO, "tu pedido en curso"],
  ["Eres el " + PM],
);
for (const [n, d] of SIN_FUENTE) probar("módulo, " + n, d, MODULO, [RESUMIDA, "Eres el " + PM]);

// Solo la rama «mando» exacta es la del Project Manager.
rama("mando-2");
probar("rama parecida", de("startup"), MODULO, ["Eres el " + PM]);
probar("carpeta que no existe", de("startup"), MODULO, ["Eres el " + PM], "/no/existe");
rmSync(R, { recursive: true });
process.exit(fallas ? 1 : 0);
