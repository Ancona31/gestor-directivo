import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("el estilo de la ficha no alcanza a la tarjeta de choque, que vive dentro", () => {
  const css = readFileSync(new URL("./proveedor.css", import.meta.url), "utf8");
  expect(css).toMatch(/\.prv-detalle > dl \{/);
  expect(css).not.toMatch(/\.prv-detalle (dl|dt|dd)\b/);
});
