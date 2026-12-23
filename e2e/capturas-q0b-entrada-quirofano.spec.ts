import { resolve } from "node:path";
import { devices, expect, test } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import { relojEnVentanaEntrega } from "./apoyo/entrega";
import { crearEnlacePersona, haySupabase, ipDePrueba, sembrarJefatura } from "./apoyo/supabase";

/**
 * Capturas de Q0B: el renglón «Quirófano» en «Más» de un residente (390 y 1280, claro y oscuro) y
 * la pantalla a la que lleva. Solo con CAPTURAS_Q0B=1 (no las regenera la suite). Datos ficticios.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_Q0B, "Solo con CAPTURAS_Q0B=1");
test.setTimeout(180_000);

const RAIZ = resolve("docs/capturas/q0b-entrada-quirofano");
const TAMANOS = {
  390: { ...devices["iPhone 15"], viewport: { width: 390, height: 844 } },
  1280: { viewport: { width: 1280, height: 800 } },
} as const;

for (const ancho of [390, 1280] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`«Más» con Quirófano · ${ancho} · ${tema}`, async ({ browser }) => {
      const j = await sembrarJefatura();
      const contexto = await browser.newContext({
        ...TAMANOS[ancho],
        deviceScaleFactor: 2,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await contexto.newPage();
      // Con la entrega abierta, para ver «Más» completo.
      await relojEnVentanaEntrega(page, j.servicioId);
      await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
      await expect(page).toHaveURL(/\/hoy$/);
      await page.goto("/mas");
      const fila = page.locator("#contenido").getByRole("link", { name: "Quirófano", exact: true });
      await expect(fila).toBeVisible();
      await expect(page.getByRole("link", { name: "Entrega de guardia" }).last()).toBeVisible();
      await page.waitForTimeout(600);
      const nombre = `mas-${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
      await guardarCaptura(page, `${RAIZ}/${nombre}`, { completa: false });
      if (tema === "light") {
        await fila.click();
        await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
        await page.waitForTimeout(600);
        await guardarCaptura(page, `${RAIZ}/quirofano-${ancho}-claro`, { completa: false });
      }
      await contexto.close();
    });
  }
}
