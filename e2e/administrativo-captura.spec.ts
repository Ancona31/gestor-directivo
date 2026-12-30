import { expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Capturar en el calendario del servicio (fase 11, 117): el jefe pone una ausencia con suplente y un
 * evento, los deshace, y quien no es jefe solo lee «Ausente» y no tiene «Agregar».
 */
test.skip(!haySupabase, "Necesita el Supabase local");
test.use({ viewport: { width: 1280, height: 860 } });

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

test("el jefe captura una ausencia con suplente y un evento; los demás solo ven «Ausente»", async ({
  page,
  browser,
}) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const j = await sembrarJefatura();
  const [ausente, suplente] = j.medicos;
  await entrarJefe(page, j);
  await page.goto("/administrativo?vista=mes");
  // La hoja entera: «Guardar» va en su pie, fuera del cuerpo.
  const hoja = page.getByRole("dialog").filter({ has: page.locator("[data-captura]") });
  const vigentes = (tabla: string) =>
    psql(`select count(*) from public.${tabla}
           where servicio_id = '${j.servicioId}' and anulado_en is null`);

  // Ausencia de hoy, sin suplente; se le pone desde el aviso de arriba.
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await hoja.getByRole("button", { name: ausente }).click();
  await hoja.getByRole("button", { name: "Permiso", exact: true }).click();
  await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Ausencia guardada")).toBeVisible();
  await expect(hoja).toBeHidden();
  const poner = page.locator("[data-avisos]").getByRole("button", { name: /^Poner suplente:/ });
  await poner.click();
  await hoja.getByRole("button", { name: suplente }).click();
  await expect(page.getByText("Suplente guardado")).toBeVisible();
  await expect(poner).toHaveCount(0);
  const suplenteId = await idDe(j.servicioId, suplente);
  expect(
    psql(`select tipo || ' ' || suplente_id from public.ausentismos
           where servicio_id = '${j.servicioId}' and anulado_en is null`),
  ).toBe(`permiso ${suplenteId}`);

  // Un evento, y se deshace desde el aviso.
  await expect(hoja).toBeHidden();
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await hoja.getByRole("button", { name: "Evento", exact: true }).click();
  await hoja.getByLabel("Nombre (opcional)").fill("Revisión de casos");
  await hoja.getByLabel("Empieza").selectOption("08:00");
  await hoja.getByLabel("Dura").selectOption("90");
  await expect(hoja.getByText("De 08:00 a 09:30")).toBeVisible();
  await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Evento guardado")).toBeVisible();
  expect(vigentes("eventos_servicio")).toBe("1");
  expect(
    psql(`select nombre || ' ' || duracion from public.eventos_servicio
           where servicio_id = '${j.servicioId}' and anulado_en is null`),
  ).toBe("Revisión de casos 90");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByText("Se quitó el evento")).toBeVisible();
  expect(vigentes("eventos_servicio")).toBe("0");

  // Un residente: «Ausente», sin el motivo, y sin capturar.
  const otro = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const r = await otro.newPage();
  await r.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(r).toHaveURL(/\/hoy$/);
  await r.goto("/administrativo?vista=mes");
  await r.locator(".ca-ev.ausencia").first().click();
  await expect(r.getByText("Ausente", { exact: true }).first()).toBeVisible();
  await expect(r.getByRole("button", { name: "Agregar", exact: true })).toHaveCount(0);
  await expect(r.locator("body")).not.toContainText("Permiso");
  await otro.close();
});
