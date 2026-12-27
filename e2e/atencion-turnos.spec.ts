import { expect, test, type Page } from "@playwright/test";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Turnos de atención y su tele (fase 11, 118): el jefe agrega turnos y llama al que sigue; la tele,
 * sin cuenta, enseña número, nombre e inicial; al cambiar su dirección, la anterior deja de enseñar.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1280, height: 860 } });

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

test("el jefe agrega, llama y termina; la tele lo enseña y al cambiar su dirección se apaga la anterior", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const j = await sembrarJefatura();
  // Todos los días y a toda hora: la prueba no depende de cuándo corra.
  psql(`update public.configuracion_servicio
           set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":20}'
         where servicio_id = '${j.servicioId}'`);
  await entrarJefe(page, j);
  await page.goto("/administrativo/atencion");

  const hoja = page.getByRole("dialog", { name: "Agregar turno" });
  for (const nombre of ["Rosa Marea Sol", "Iván Costa Peña", "Elsa Palma Cruz"]) {
    await page.getByRole("button", { name: "Agregar turno" }).click();
    await hoja.getByLabel("Nombre del paciente").fill(nombre);
    await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(hoja).toBeHidden();
    await expect(page.getByText(new RegExp(`para ${nombre}`))).toBeVisible();
  }

  // La tele, en otro aparato y sin cuenta.
  await page.getByText("Tele", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: "Crear la dirección" }).first().click();
  const direccion = page.locator("[data-direccion=tele]");
  await expect(direccion).toContainText("/tele/");
  const vieja = new URL((await direccion.textContent())!.trim()).pathname;
  const sala = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const tele = await sala.newPage();
  await tele.goto(vieja);
  await expect(tele.getByText("En un momento pasa el siguiente")).toBeVisible();
  await expect(tele.getByText("Rosa M.")).toBeVisible();
  await expect(tele.locator("body")).not.toContainText("Marea");

  // Los anuncios: uno con letras y otro con imagen; el que se apaga deja de salir.
  const anuncio = page.getByRole("dialog", { name: "Nuevo anuncio" });
  await page.getByRole("button", { name: "Nuevo anuncio" }).click();
  await anuncio.getByRole("button", { name: "Cama" }).click();
  await anuncio.getByLabel("Anuncio", { exact: true }).fill("Hoy se atiende hasta las 12");
  await anuncio.getByRole("button", { name: "Guardar" }).click();
  await expect(anuncio).toBeHidden();
  await expect(tele.locator(".tele-marcas i")).toHaveCount(2, { timeout: 15_000 });
  await page.getByRole("button", { name: "Nuevo anuncio" }).click();
  await anuncio.locator("input[type=file]").setInputFiles("public/iconos/icono-192.png");
  await expect(anuncio.getByRole("button", { name: "Cambiar imagen" })).toBeVisible();
  await anuncio.getByRole("button", { name: "Guardar" }).click();
  await expect(anuncio).toBeHidden();
  await expect(tele.locator(".tele-marcas i")).toHaveCount(3, { timeout: 15_000 });
  await page.getByRole("switch", { name: /Quedan/ }).click();
  await expect(tele.locator(".tele-marcas i")).toHaveCount(2, { timeout: 15_000 });
  await expect(tele.getByRole("img", { name: "Anuncio con imagen" })).toBeVisible({
    timeout: 15_000,
  });

  // El que sigue, de un toque; otro, desde su caso; la tele cambia sola.
  const pase = tele.locator(".tele-pase");
  await page.getByText("Pacientes", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: "Siguiente paciente" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Rosa Marea" })).toContainText(
    "Con usted",
  );
  await expect(pase).toContainText("Rosa M.", { timeout: 15_000 });
  await page.getByRole("listitem").filter({ hasText: "Elsa Palma" }).getByRole("button").click();
  await page.getByRole("button", { name: "Que pase" }).click();
  await expect(page.getByText("Rosa Marea Sol")).toHaveCount(0);
  await expect(pase).toContainText("Elsa P.", { timeout: 15_000 });

  // Otra dirección: la anterior deja de enseñar y la nueva sí enseña.
  await page.getByText("Tele", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: "Cambiar dirección" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cambiar" }).click();
  await expect(direccion).not.toContainText(vieja);
  const nueva = new URL((await direccion.textContent())!.trim()).pathname;
  await expect(tele.getByText("Esta dirección ya no enseña los turnos")).toBeVisible({
    timeout: 15_000,
  });
  await expect(tele.locator("body")).not.toContainText("Elsa");
  await tele.goto(nueva);
  await expect(pase).toContainText("Elsa P.");
  await sala.close();
});
