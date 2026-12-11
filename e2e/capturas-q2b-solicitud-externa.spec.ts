import { resolve } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Capturas de Q2B (solicitud de consulta externa): el formulario con lo que falta, la solicitud
 * enviada, «Mis solicitudes» con su detalle y «Vigencias» del jefe; 390 y 1280, claro y oscuro.
 * Solo con CAPTURAS_Q2B=1 (no las regenera la suite). Datos ficticios.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_Q2B, "Solo con CAPTURAS_Q2B=1");
test.setTimeout(240_000);

const RAIZ = resolve("docs/capturas/q2b-solicitud-externa");
const TAMANOS = {
  390: { ...devices["iPhone 15"], viewport: { width: 390, height: 844 } },
  1280: { viewport: { width: 1280, height: 800 } },
} as const;
const PDF = Buffer.from("%PDF-1.4\n%%EOF\n");

function haceDias(dias: number): string {
  return new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
}

async function eleccion(page: Page, grupo: string, opcion: string) {
  await page
    .getByRole("radiogroup", { name: grupo })
    .locator("label")
    .filter({ hasText: new RegExp(`^${opcion}$`) })
    .click();
}

async function elegirCie(page: Page, catalogo: string, texto: string, codigo: string) {
  await page.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) }).fill(texto);
  await page.getByRole("option").filter({ hasText: codigo }).first().click();
}

async function llenar(page: Page) {
  await page.locator('[data-campo="nss"]').fill("4316207758");
  await page.locator('[data-campo="agregado"]').fill("1M1985OR");
  await page.locator('[data-campo="nombre"]').fill("Josué Prueba Canul");
  await elegirCie(page, "CIE-10", "fractura radio", "S52");
  await elegirCie(page, "CIE-9", "reduccion abierta radio", "79.");
  await eleccion(page, "¿Requiere material de osteosíntesis?", "Sí");
  // Q5A: al decir «Sí», el panel del pedido se abre solo; se toca un sistema y «Listo».
  await page.locator("[data-elegir-sistema] input[type=search]").fill("radio");
  await page.locator("[data-lista-sistemas] [data-sistema]").first().click();
  await expect(page.locator("[data-editor-opcion]")).toBeVisible();
  await page.locator("[data-listo-material]").click();
  await expect(page.locator("[data-panel-material]")).toHaveCount(0);
  await eleccion(page, "¿Está incapacitado?", "Sí");
  await eleccion(page, "Tipo de incapacidad", "Riesgo de trabajo");
  await page.locator('[data-campo="inicio-incapacidad"]').fill(haceDias(132));
  await eleccion(page, "Prioridad", "Prioritario");
  await eleccion(page, "Ruta", "Ambulatoria");
  for (const [k, d] of [
    ["laboratorios", 20],
    ["vpo", 30],
    ["vpa", 125],
  ] as const) {
    const fila = page.locator(`[data-punto="${k}"]`);
    await fila.getByRole("checkbox").click();
    await fila.locator(`[data-fecha="${k}"]`).fill(haceDias(d));
  }
  await page.locator('[data-subir="laboratorios"]').setInputFiles({
    name: "laboratorios-noviembre.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
}

async function entrar(page: Page, j: Jefatura, nombre: string) {
  await page.context().clearCookies();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

for (const ancho of [390, 1280] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`solicitud de consulta externa · ${ancho} · ${tema}`, async ({ browser }) => {
      const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
      const j = await sembrarJefatura();
      const contexto = await browser.newContext({
        ...TAMANOS[ancho],
        deviceScaleFactor: 2,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await contexto.newPage();
      await entrar(page, j, j.medicos[0]);
      await page.goto("/quirofano/solicitar");
      await expect(page.locator("[data-formulario-externa]")).toBeVisible();
      await page.waitForTimeout(500);
      await guardarCaptura(page, `${RAIZ}/solicitud-vacia-${sufijo}`, { completa: false });
      await llenar(page);
      await page.locator("[data-enviar]").click();
      await expect(page.locator("[data-faltas]")).toBeVisible();
      await page.waitForTimeout(600);
      await guardarCaptura(page, `${RAIZ}/solicitud-vencida-${sufijo}`);
      await page.locator('[data-fecha="vpa"]').fill(haceDias(10));
      await page.locator("[data-enviar]").click();
      await expect(page.locator("[data-solicitud-enviada]")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(400);
      await guardarCaptura(page, `${RAIZ}/solicitud-enviada-${sufijo}`, { completa: false });
      await page.goto("/quirofano/mis-solicitudes");
      await expect(page.locator("[data-mis-solicitudes]")).toBeVisible();
      await page.waitForTimeout(500);
      await guardarCaptura(page, `${RAIZ}/mis-solicitudes-${sufijo}`, { completa: false });
      await page.locator("[data-solicitud]").first().click();
      await expect(page.locator('[data-archivos-punto="laboratorios"]')).toContainText("Ver");
      await page.waitForTimeout(700);
      await guardarCaptura(page, `${RAIZ}/mis-solicitudes-detalle-${sufijo}`, { completa: false });
      // Vigencias: como las ve el médico (solo lectura) y como las ve el jefe (las cambia).
      await page.goto("/quirofano/configuracion/vigencias");
      await expect(page.locator("[data-vigencias]")).toBeVisible();
      await page.waitForTimeout(500);
      await guardarCaptura(page, `${RAIZ}/vigencias-medico-${sufijo}`, { completa: false });
      await page.context().clearCookies();
      await page.goto("/entrar");
      await page.getByLabel("Correo").fill(j.correo);
      await page.getByLabel("Contraseña").fill(j.contrasena);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);
      await page.goto("/quirofano/configuracion/vigencias");
      await expect(page.getByRole("button", { name: "Disminuir Laboratorios" })).toBeVisible();
      await page.waitForTimeout(500);
      await guardarCaptura(page, `${RAIZ}/vigencias-jefe-${sufijo}`, { completa: false });
      await contexto.close();
    });
  }
}
