import { expect, test } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Grado y guardia junto al nombre del residente en la ficha (f1-cierre-piso, punto 4; pendiente de
 * f1-residentes-guardias): «Ingresó: Residente E2E … · R2 · Guardia A», como ya se lee al elegir
 * nombre y en la entrega. Lectura ligera aparte (personal_lista); el censo no cambia.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

test("la ficha dice quién ingresó, con su grado y su guardia", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Grado ${s.sufijo}`,
    cama: "201",
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.getByRole("button", { name: "Abrir todo" }).click();
  const ingreso = page.getByRole("listitem").filter({ hasText: /^Ingresó/ });
  await expect(ingreso).toContainText(s.residente);
  await expect(ingreso).toContainText("R2 · Guardia A");
});
