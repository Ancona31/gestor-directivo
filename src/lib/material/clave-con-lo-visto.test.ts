import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** Donde se guarda algo de Material con clave contra repetidos (`clave` de `useVisto`). */
const CARPETAS = [
  "src/app/(personal)/_material",
  "src/app/(personal)/configuracion/material",
  "src/app/(personal)/proveedor",
  "src/componentes/material",
];
/** Solo agregan, sin nada visto que comparar: la base revisa que lo agregado siga ahí. */
const SOLO_AGREGAN = [
  "clave({ desde, monto: m.valor, nota })",
  "clave([proveedor, contrato])",
  "clave(lista)",
  "clave([proveedor, contrato, lista])",
];

it("toda clave contra repetidos de Material incluye lo visto", () => {
  const sinVisto = CARPETAS.flatMap((c) =>
    (readdirSync(c, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
      .flatMap((f) =>
        [
          ...readFileSync(join(c, f), "utf8").matchAll(
            /(?<![\w])clave(?:De)?\((?!destino\)|(?:\s*envioHecho\.current,)?\s*loQueSeManda\()/g,
          ),
        ]
          .map((m) => ({ f, texto: m.input.slice(m.index, m.index + 80) }))
          .filter(({ texto }) => !SOLO_AGREGAN.some((x) => texto.startsWith(x))),
      ),
  );
  expect(sinVisto).toEqual([]);
});
