import { expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * El piso como lo deja «vaciar» (supabase/demo/vaciar-pacientes.sql): servicio con su jefe,
 * médicos de base, residente, guardia y configuración, y ni un paciente ni historial. Ninguna
 * pantalla del día a día se rompe: el jefe y el residente recorren Hoy, el censo, el pase de visita,
 * el modo pendientes, el tablero del servicio, la entrega de guardia e Ingresar.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const ERRORES = [
  /No se pudo cargar/i,
  /Algo salió mal/i,
  /Application error/i,
  /Internal Server Error/i,
  /Unhandled Runtime Error/i,
];

/** Abre la ruta y comprueba que respondió sin error y sin pantalla de falla. */
async function recorrer(page: Page, ruta: string) {
  const fallas: string[] = [];
  page.on("pageerror", (e) => fallas.push(`${ruta}: ${e.message}`));
  const respuesta = await page.goto(ruta);
  expect(respuesta?.status(), `estado de ${ruta}`).toBeLessThan(500);
  await page.waitForLoadState("networkidle").catch(() => {});
  const texto = await page.locator("body").innerText();
  for (const patron of ERRORES)
    expect(texto, `${ruta} muestra «${patron.source}»`).not.toMatch(patron);
  expect(fallas, `errores de la página en ${ruta}`).toEqual([]);
  return texto;
}

const RUTAS = [
  "/hoy",
  "/censo",
  "/hoy/pase",
  "/hoy/pendientes",
  "/pendientes",
  "/hoy/entrega",
  "/censo/ingresar",
];

test("el piso vacío: el jefe recorre sus pantallas sin errores", async ({ page }) => {
  const j: Jefatura = await sembrarJefatura();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await recorrer(page, "/jefatura");
  for (const ruta of RUTAS) await recorrer(page, ruta);
  // El censo vacío lo dice, no queda en blanco.
  const censo = await recorrer(page, "/censo");
  expect(censo).toMatch(/sin pacientes|no hay pacientes|ningún paciente|0 pacientes/i);
});

test("el piso vacío: el residente recorre sus pantallas sin errores", async ({ page }) => {
  const j = await sembrarJefatura();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await page.waitForURL(/\/hoy$/);
  for (const ruta of RUTAS) await recorrer(page, ruta);
});
