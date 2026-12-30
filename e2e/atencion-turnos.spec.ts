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
  await expect(tele.locator("header")).toContainText(
    "17lugares librespara cita con jefatura de servicio",
  );
  await expect(tele.locator("[data-estado=libre]")).toHaveCount(17);
  await expect(tele.getByText("Rosa M.")).toBeVisible();
  await expect(tele.locator("body")).not.toContainText("Marea");

  // Los anuncios: uno con letras y otro con imagen; el que se apaga deja de salir.
  const anuncio = page.getByRole("dialog", { name: "Nuevo anuncio" });
  await page.getByRole("button", { name: "Nuevo anuncio" }).click();
  await anuncio.getByRole("button", { name: "Cama" }).click();
  await anuncio.getByLabel("Anuncio", { exact: true }).fill("Hoy se atiende hasta las 12");
  await anuncio.getByRole("button", { name: "Guardar" }).click();
  await expect(anuncio).toBeHidden();
  await expect(tele.locator(".tele-marcas i")).toHaveCount(0, { timeout: 15_000 });
  await expect(tele.getByText("Hoy se atiende hasta las 12")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Nuevo anuncio" }).click();
  await anuncio.locator("input[type=file]").setInputFiles("public/iconos/icono-192.png");
  await expect(anuncio.getByRole("button", { name: "Cambiar imagen" })).toBeVisible();
  await anuncio.getByRole("button", { name: "Guardar" }).click();
  await expect(anuncio).toBeHidden();
  await expect(tele.locator(".tele-marcas i")).toHaveCount(2, { timeout: 15_000 });
  await expect(tele.getByRole("img", { name: "Anuncio con imagen" })).toBeVisible({
    timeout: 15_000,
  });

  // El que sigue, de un toque; «Ya entró» y «Terminó». La tele cambia sola.
  const llamado = tele.locator(".lista-ahora");
  const casilla = (quien: string) => tele.locator("li").filter({ hasText: quien });
  const enLaTele = { timeout: 15_000 };
  await page.getByText("Pacientes", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: "Siguiente paciente" }).click();
  const fila = (quien: string) => page.getByRole("listitem").filter({ hasText: quien });
  await expect(fila("Rosa Marea")).toContainText("Lo llamaste");
  await expect(llamado).toContainText("Pase, turnoRosa M.", enLaTele);
  await expect(casilla("Rosa M.")).toContainText("Pase");
  await page.getByRole("button", { name: "Ya entró" }).click();
  await expect(fila("Rosa Marea")).toContainText("En atención");
  await expect(llamado).toContainText("Turno 1 · Rosa M. está con el jefe", enLaTele);
  await page.getByRole("button", { name: "Terminó" }).click();
  await expect(page.getByText("Rosa Marea Sol")).toHaveCount(0);
  await expect(llamado).toHaveCount(0, enLaTele);
  await expect(casilla("Rosa M.").getByRole("img", { name: "Ya pasó" })).toBeVisible();

  // Otro, desde su caso; si no llega, se llama al siguiente.
  await fila("Elsa Palma").getByRole("button").click();
  await page.getByRole("button", { name: "Que pase" }).click();
  await expect(llamado).toContainText("Elsa P.", enLaTele);
  await page.getByRole("button", { name: "Siguiente paciente" }).click();
  await expect(llamado).toContainText("Iván C.", enLaTele);
  await expect(casilla("Elsa P.")).toContainText("No llegó");
  await expect(page.getByText("No hay nadie más en espera.")).toBeVisible();

  // Cómo va el día, y quiénes pasaron: al tocar un número se abre ese paciente.
  const hoy = page.getByRole("region", { name: "Los turnos de hoy" });
  await expect(hoy).toContainText("17lugares libres de 20");
  await expect(hoy.locator("ul")).toHaveText("1 ya pasó1 no llegó1 contigo17 libres");
  await hoy.getByRole("button", { name: "Turno 3, Elsa Palma Cruz, no llegó" }).click();
  await expect(page.getByRole("region", { name: "Turno 3" })).toContainText("No llegó");
  await expect(page.getByRole("button", { name: "Que pase" })).toHaveCount(0);
  await page.getByRole("button", { name: /^1 ya pasó, 1 no llegó/ }).click();
  await expect(fila("Rosa Marea")).toContainText("Ya pasó");

  // Con la lista apagada, solo quien pasa.
  await page.getByText("Tele", { exact: true }).click({ force: true });
  const lista = page.getByRole("switch", { name: "Sale en la tele: Lista de turnos" });
  await lista.click();
  await expect(tele.locator(".tele-pase")).toContainText("Pase, turno2Iván C.", enLaTele);
  await expect(tele.locator("body")).not.toContainText("Elsa");
  await expect(lista).toBeEnabled();
  await lista.click();
  await expect(casilla("Iván C.")).toBeVisible(enLaTele);

  // Otra dirección: la anterior deja de enseñar y la nueva sí enseña.
  await page.getByText("Tele", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: "Cambiar dirección" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cambiar" }).click();
  await expect(direccion).not.toContainText(vieja);
  const nueva = new URL((await direccion.textContent())!.trim()).pathname;
  await expect(tele.getByText("Esta dirección ya no enseña los turnos")).toBeVisible({
    timeout: 15_000,
  });
  await expect(tele.locator("body")).not.toContainText("Iván");
  await tele.goto(nueva);
  await expect(llamado).toContainText("Iván C.");
  await sala.close();
});
