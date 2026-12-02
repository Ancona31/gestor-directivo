import { expect, test, type Page } from "@playwright/test";
import {
  PIN_DE_PRUEBA,
  envejecerSesion,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sesionesDe,
} from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { enLaEntrega } from "./apoyo/entrega";
import { estancia, pacienteEn } from "./apoyo/salidas";

/**
 * Los embudos con el vigilante del bloqueo (0080): si la sesión se bloquea a mitad de un embudo,
 * lo capturado queda en el borrador y, al desbloquear, el embudo vuelve al mismo paso.
 * El bloqueo se provoca como lo hace la base (sesión sin uso 16 min) y la salida de la página
 * como la hace el vigilante (navegación completa a /desbloquear?siguiente=<ruta>).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(90_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

/** Bloquea la sesión del navegador y sale de la página como el vigilante; luego desbloquea con PIN. */
async function bloquearYDesbloquear(page: Page, s: ServicioCenso, ruta: string) {
  const sesiones = await sesionesDe(s.servicioId);
  envejecerSesion(sesiones[sesiones.length - 1].id, 16);
  await page.evaluate(
    (r) => window.location.replace(`/desbloquear?siguiente=${encodeURIComponent(r)}`),
    ruta,
  );
  await expect(page).toHaveURL(/\/desbloquear/);
  await page.getByLabel("PIN", { exact: true }).fill(PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(`${ruta.replace(/\//g, "\\/")}$`));
}

test("ingreso a medias: tras el bloqueo vuelve a la misma pregunta con lo capturado", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await page.goto("/censo/ingresar?via=urgencias");
  await opcion(page, /Escribir a mano/).click();
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Bloqueo");
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("Número de seguridad social");
  await bloquearYDesbloquear(page, s, "/censo/ingresar");
  await expect(pregunta(page)).toHaveText("Número de seguridad social");
  // Atrás regresa al nombre, que sigue escrito.
  await embudo(page).getByRole("button", { name: "Atrás" }).click();
  await expect(page.getByLabel("Nombre completo")).toHaveValue("Paciente Prueba Bloqueo");
});

test("egreso a medias: tras el bloqueo vuelve al mismo paso con lo elegido", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Bloqueo Egreso ${s.sufijo}`,
    cama: "240",
    estado: "listo_para_alta",
    pendientes: ["rx_control"],
  });
  await entrarComoResidente(page, s);
  const ruta = `/censo/${estanciaId}/egreso`;
  await page.goto(ruta);
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  await bloquearYDesbloquear(page, s, ruta);
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  // Listo para alta: la última respuesta egresa (sin revisión, e3-embudos-cortos) con lo que se
  // eligió antes del bloqueo.
  await opcion(page, /^Ya se resolvieron/).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Egresado · Alta",
  );
  await expect.poll(async () => (await estancia(estanciaId))?.egreso_medio).toBe("propios_medios");
});

test("entrega a medias: tras el bloqueo vuelve al mismo paciente", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  // En la guardia que se entrega (0331), en este orden, a cualquier hora en que corra la prueba.
  await pacienteEn(s, {
    nombre: `Paciente Prueba Entrega A ${s.sufijo}`,
    cama: "241",
    ingresoEn: enLaEntrega(s.servicioId, 20),
  });
  await pacienteEn(s, {
    nombre: `Paciente Prueba Entrega B ${s.sufijo}`,
    cama: "242",
    ingresoEn: enLaEntrega(s.servicioId, 10),
  });
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");
  // Sin portada (2 dic): el primer «Siguiente» ya lleva al segundo paciente.
  await opcion(page, "Siguiente").click();
  const tarjeta = actual(page).locator("article");
  await expect(tarjeta).toContainText(`Paciente Prueba Entrega B ${s.sufijo}`);
  await bloquearYDesbloquear(page, s, "/hoy/entrega");
  await expect(tarjeta).toContainText(`Paciente Prueba Entrega B ${s.sufijo}`);
});
