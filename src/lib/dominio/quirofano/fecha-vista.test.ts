import { expect, it } from "vitest";
import { textoDeVista } from "./fecha-vista";

it("dice cuándo la vio, en la hora del hospital", () => {
  const zona = "America/Tijuana";
  expect(textoDeVista("2026-12-28T06:30:00Z", "2026-12-27", zona)).toBe(
    "Vio esta fecha hoy, 22:30",
  );
  expect(textoDeVista("2026-12-26T18:55:00Z", "2026-12-27", zona)).toBe(
    "Vio esta fecha el 26 dic, 10:55",
  );
});
