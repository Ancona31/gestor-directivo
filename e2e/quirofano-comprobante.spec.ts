import { execFileSync } from "node:child_process";
import { devices, expect, test, type Page } from "@playwright/test";
import { pimientas } from "../src/lib/servidor/privilegiado/pimienta";
import { colisiones } from "./apoyo/colisiones";
import { quitarSesion } from "./apoyo/sesion";
import { llenarSolicitud } from "./apoyo/solicitud-externa";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/** Con CAPTURAS_COMPROBANTE=<carpeta>, capturas. */
const CAPTURAS = process.env.CAPTURAS_COMPROBANTE;

/**
 * El comprobante que se lleva el paciente (1591): se imprime al mandar la solicitud y otra vez desde «Mis solicitudes». Trae el
 * código solo si el hospital ya abrió su dirección para el paciente. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

/** Lo que dice el papel, pedido con la sesión de la página. */
async function papel(page: Page, solicitudId: string) {
  const r = await page.request.get(`/api/quirofano/pdf?tipo=comprobante&solicitud=${solicitudId}`);
  if (r.status() !== 200) return `${r.status()} ${await r.text()}`;
  return execFileSync("pdftotext", ["-raw", "-", "-"], { input: await r.body() })
    .toString()
    .replace(/\s+/g, " ")
    .trim();
}

test("se imprime al mandar la solicitud y desde «Mis solicitudes»; en computadora y en teléfono", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  await page.setViewportSize({ width: 1280, height: 900 });
  await entrarComo(page, j, j.medicos[0]);
  await page.goto("/quirofano/solicitar");
  await llenarSolicitud(page, "9915910001", "Paciente Ficticio Comprobante");
  await page.locator("[data-enviar]").click();
  const enviada = page.locator("[data-solicitud-enviada]");
  await expect(enviada).toContainText("Entrégale su comprobante", { timeout: 30_000 });
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/enviada-1280.png` });
  await enviada.locator("[data-imprimir-comprobante]").click();
  await expect(page.locator("[data-vista-previa-comprobante]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-imprimir-comprobante-modal]")).toBeEnabled();
  await page.waitForTimeout(400);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/comprobante-1280.png` });
  expect(await colisiones(page, "dialog[open]")).toEqual([]);
  await page.keyboard.press("Escape");

  const solicitud = psql(
    `select id from public.solicitudes_externa where servicio_id = '${j.servicioId}'`,
  );
  const sin = await papel(page, solicitud);
  expect(sin).toContain("Tu cirugía ya está solicitada");
  expect(sin).toContain("Paciente Ficticio Comprobante");
  expect(sin).toContain("Reduccion abierta radio de prueba");
  expect(sin).not.toContain("9915910001");
  expect(sin).not.toContain("Escanea");
  psql(`insert into privado.atencion_enlaces (id, unidad_id, servicio_id, version_clave, token_hash)
        select gen_random_uuid(), unidad_id, id, ${pimientas().vigente.version}, sha256(gen_random_uuid()::text::bytea) from public.servicios where id = '${j.servicioId}'`);
  expect(await papel(page, solicitud)).toContain(
    "Escanea este código para ver si ya tienes fecha tentativa.",
  );

  const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
  const contexto = await browser.newContext({
    userAgent,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const telefono = await contexto.newPage();
  await entrarComo(telefono, j, j.medicos[0]);
  await telefono.goto("/quirofano/mis-solicitudes");
  await telefono.locator("[data-grupo] [data-solicitud]").click();
  const detalle = telefono.locator("[data-detalle-solicitud]");
  if (CAPTURAS) await telefono.screenshot({ path: `${CAPTURAS}/mia-390.png` });
  await detalle.locator("[data-imprimir-comprobante]").click();
  await expect(telefono.locator("[data-vista-previa-comprobante]")).toBeVisible({
    timeout: 30_000,
  });
  await contexto.close();

  // Otro médico no imprime la que no mandó.
  await entrarComo(page, j, j.medicos[1]);
  expect(await papel(page, solicitud)).toMatch(/^403 Solo quien mandó/);
});
