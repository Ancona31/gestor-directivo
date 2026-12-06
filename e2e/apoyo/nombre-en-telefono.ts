import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Browser, type Page } from "@playwright/test";
import { entrarComoResidente, nssFicticio, sembrarCensoIngreso } from "./censo";
import { dispositivoDe, horaLocalDelServicio, ipDePrueba } from "./supabase";

/**
 * El nombre en la tarjeta del censo del teléfono (el jefe, 6 dic, con captura del iPhone: la 304
 * «salía sin nombre» con tres insignias). Un paciente ficticio de nombre largo con las tres
 * insignias a la vez —«Recién ingresado», el reloj de cadera y la gota de alergia— a 390 px:
 * el nombre va en su renglón, se lee al menos «Nombre PrimerApellido» sin cortarse y no se
 * encima con las insignias, que van debajo. En claro y en oscuro.
 *
 * Capturas: CAPTURAS_C1=antes|despues las guarda en docs/estado/reportes/c1-capturas/.
 */
export const NOMBRE = "Marco Antonio Interián Chablé";
export const CORTO = "Marco Antonio Interián";
const RAIZ = resolve(__dirname, "../../docs/estado/reportes/c1-capturas");

export async function sembrarNombreLargo() {
  const s = await sembrarCensoIngreso();
  // Mediodía en la unidad: el de hace una hora es de la guardia de hoy («Recién ingresado»).
  horaLocalDelServicio(s.servicioId, 12);
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const { error } = await cliente.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: NOMBRE,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1950OR",
    // Fractura de cadera: lleva el reloj de la meta de tiempo.
    p_diagnostico_cie10: "S72.0",
    p_diagnostico_texto: "Fractura de cuello femoral derecho",
    p_lado: "derecho",
    p_cama: "304",
    p_comorbilidades: [],
    p_alergias: ["Penicilina"],
    p_sin_alergias_conocidas: false,
    p_anticoagulante: false,
    p_requiere_protocolo: true,
    p_ingreso_en: new Date(Date.now() - 3_600_000).toISOString(),
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return s;
}

export async function revisarTarjeta(
  navegador: Browser,
  s: Awaited<ReturnType<typeof sembrarNombreLargo>>,
  tema: "light" | "dark",
  sufijo = "",
) {
  const ctx = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: navegador.browserType().name() !== "firefox",
    hasTouch: true,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  try {
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    const tarjeta = page
      .locator("li")
      .filter({ hasText: NOMBRE })
      .filter({ visible: true })
      .first();
    await expect(tarjeta).toBeVisible({ timeout: 15_000 });
    await tarjeta.scrollIntoViewIfNeeded();
    await foto(page, tema, sufijo);
    // «Antes» solo deja las capturas del defecto (sus aserciones fallarían, que es el punto).
    if (process.env.CAPTURAS_C1 === "antes") return;
    await expect(tarjeta.locator("[data-marca-recien-ingresado]")).toBeVisible();
    await expect(tarjeta.locator("[data-reloj-cadera]")).toBeVisible();
    await expect(tarjeta.locator('[data-burbuja-de="alergia"]')).toBeVisible();

    const nombre = tarjeta.locator("[data-nombre-paciente]");
    await expect(nombre).toBeVisible();
    // Se lee al menos «Nombre PrimerApellido», completo y sin elipsis.
    const medida = await nombre.evaluate((el) => {
      // Lo que se ve: sin el texto que queda solo para el lector de pantalla.
      const nodos = [...el.childNodes].filter(
        (n) => n.nodeType === Node.TEXT_NODE || !(n as Element).matches(".sr-only"),
      );
      const visible = nodos
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      // Cortado con elipsis: el texto, a lo ancho sin recortar, no cabe en la caja.
      const rango = document.createRange();
      rango.setStartBefore(nodos[0]);
      rango.setEndAfter(nodos[nodos.length - 1]);
      return { visible, cortado: rango.getBoundingClientRect().width > el.clientWidth + 1 };
    });
    expect(medida.visible).toContain(CORTO);
    // A 390 px el completo no cabe: se ve el corto, y el completo sigue para el lector.
    await expect(nombre).toHaveAttribute("data-nombre-corto", "");
    await expect(nombre).toHaveText(NOMBRE);
    expect(medida.cortado).toBe(false);
    // El nombre arriba, las insignias debajo: sin encimarse.
    const cajaNombre = (await nombre.boundingBox())!;
    for (const insignia of [
      "[data-marca-recien-ingresado]",
      "[data-reloj-cadera]",
      '[data-burbuja-de="alergia"]',
    ]) {
      const c = (await tarjeta.locator(insignia).boundingBox())!;
      expect(c.y).toBeGreaterThanOrEqual(cajaNombre.y + cajaNombre.height - 1);
    }
    expect(cajaNombre.width).toBeGreaterThan(120);
  } finally {
    await ctx.close();
  }
}

async function foto(page: Page, tema: string, sufijo: string) {
  const etapa = process.env.CAPTURAS_C1;
  if (!etapa) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({
    path: `${RAIZ}/${etapa}-390-${tema === "dark" ? "oscuro" : "claro"}${sufijo}.png`,
  });
}
