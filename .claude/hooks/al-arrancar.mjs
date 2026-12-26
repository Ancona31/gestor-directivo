// Al arrancar o después de un resumen: le recuerda a cada sesión qué leer. Lo que imprime entra a su conversación.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

let datos = {};
try {
  datos = JSON.parse(readFileSync(0, "utf8"));
} catch {
  // Sin datos se usa el aviso general.
}
const rama = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], {
  cwd: process.env.CLAUDE_PROJECT_DIR ?? process.cwd(),
  encoding: "utf8",
}).stdout?.trim();
const resumida = datos.source === "compact";

if (rama === "mando")
  console.log(
    resumida
      ? "Tu conversación se acaba de resumir. Eres el Project Manager y sigues en esta misma sesión. Antes de contestar o repartir, lee PROJECT-MANAGER.md, TABLERO.md, DECISIONES.md y RELEVO-PM.md (si existe) de docs/mando/. Si el resumen y esos archivos no coinciden, valen los archivos, salvo lo que Ángel haya dicho después."
      : "Eres el Project Manager: sigue «Al arrancar» de docs/mando/PROJECT-MANAGER.md.",
  );
else
  console.log(
    resumida
      ? "Tu conversación se acaba de resumir y sigues en esta misma sesión. Lo primero, antes de cualquier otra herramienta: relee docs/mando/INDICE.md de la rama mando (git fetch origin mando && git show origin/mando:docs/mando/INDICE.md), el estado de tu módulo en docs/estado/modulos/ y tu pedido en curso. Si el resumen y tu estado no coinciden, vale tu estado, salvo lo que se haya dicho después. Luego termina lo que traes y sigue tomando pedidos: no hace falta otra sesión."
      : "Antes de seguir, lee docs/mando/INDICE.md de la rama mando (git fetch origin mando && git show origin/mando:docs/mando/INDICE.md) y el estado de tu módulo. Al Project Manager escríbele solo si terminaste, te detuviste o necesitas una decisión.",
  );
