// La regla de ESLint que confina src/lib/servidor/privilegiado/ (AUDITORIA §5.2).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const raiz = fileURLToPath(new URL("../..", import.meta.url));
const caso = (nombre) => readFileSync(new URL(`./casos/eslint/${nombre}`, import.meta.url), "utf8");
const eslint = new ESLint({ cwd: raiz });

// La primera lintText carga la configuración (eslint-config-next, el analizador de TypeScript y
// sus complementos): con la máquina ocupada pasa de los 5 s de una prueba y la primera fallaba
// sin ser culpa suya (f1-cierre-piso). Se carga una sola vez aquí, con su propio plazo; cada caso
// conserva el suyo.
beforeAll(async () => {
  await eslint.lintText("export {};\n", { filePath: `${raiz}/src/lib/dominio/calentar.ts` });
}, 120_000);

/** Lint del texto como si viviera en `ruta`; devuelve solo los avisos de la regla. */
async function avisos(texto, ruta) {
  const [resultado] = await eslint.lintText(texto, { filePath: `${raiz}/${ruta}` });
  return resultado.messages.filter((m) =>
    ["no-restricted-imports", "no-restricted-syntax"].includes(m.ruleId),
  );
}

describe("regla: solo el servidor importa privilegiado/", () => {
  const prohibido = caso("importa-privilegiado.ts");
  const limpio = caso("sin-privilegiado.ts");

  it.each([
    "src/componentes/ui/Tarjeta.tsx",
    "src/app/(personal)/censo/page.tsx",
    "src/lib/datos/cliente.ts",
    "src/lib/dominio/semaforo.ts",
    "e2e/humo.spec.ts",
    // Junto al canje, solo route.ts está permitido.
    "src/app/(publico)/e/[token]/page.tsx",
    "src/app/(publico)/e/[token]/acciones.ts",
    "src/app/(publico)/e/route.ts",
    "src/app/(publico)/c/[token]/route.ts",
    "src/app/(personal)/e/[token]/route.ts",
  ])("dispara en %s (estático, alias, relativo, reexport, import() y require)", async (ruta) => {
    const lista = await avisos(prohibido, ruta);
    expect(lista.map((m) => m.line)).toEqual([2, 3, 4, 5, 8, 9]);
  });

  it.each([
    "src/lib/servidor/privilegiado/acceso.ts",
    "src/lib/servidor/sesion.ts",
    "src/app/api/salud/route.ts",
    "src/app/api/pdf/[id]/route.ts",
    "src/app/(publico)/e/[token]/route.ts",
  ])("no dispara en la ruta permitida %s", async (ruta) => {
    expect(await avisos(prohibido, ruta)).toEqual([]);
  });

  it("no da falso positivo con nombres parecidos fuera del servidor", async () => {
    expect(await avisos(limpio, "src/componentes/ui/Tarjeta.tsx")).toEqual([]);
  });
});
