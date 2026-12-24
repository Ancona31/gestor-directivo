import { expect, test, type Page } from "@playwright/test";
import {
  abrirSemana,
  chip,
  clave,
  entrarJefe,
  sembrarMiServicio,
  uuid,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Mover a un día festivo, en computadora y teléfono: mientras se guarda, la pantalla lo dice (también al
 * tocar la cirugía); la base pide confirmar y, hasta que se contesta, nada cambia. «Cancelar» la deja
 * donde estaba; confirmar la mueve, y «Deshacer» la regresa. Datos ficticios; no depende del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Detiene el primer guardado hasta soltarlo. */
async function detenerGuardado(page: Page) {
  let soltar!: () => void;
  const espera = new Promise<void>((x) => (soltar = x));
  await page.route(/\/quirofano(\?|$)/, async (ruta) => {
    const p = ruta.request();
    if (p.method() === "POST" && /"lugar":/.test(p.postData() ?? "")) await espera;
    return ruta.continue();
  });
  return soltar;
}

for (const p of [
  { nombre: "computadora", telefono: false, confirmar: "Programar así" },
  { nombre: "teléfono", telefono: true, confirmar: "Mover" },
])
  test(`${p.nombre}: pregunta antes de guardar; cancelar no mueve y confirmar sí`, async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    const id = e.prog.ana;
    const donde = () =>
      psql(`select fecha || '|' || turno || '|' || espacio from public.programaciones_quirofano
             where id = '${uuid(id)}' and liberada_en is null`);
    const casa = donde();
    const festivo = clave(e.sala1, e.dia(4), "matutino", 1);
    const enFestivo = page.locator(
      `[data-ms-turno='${festivo.split("|").slice(0, 3).join("|")}'] [data-ms-chip='${id}']`,
    );
    const pregunta = page.getByRole("alertdialog");
    const deshacer = page.locator("[data-ms-deshacer]").filter({ visible: true });
    const dia = (n: number) =>
      page.getByRole("group", { name: "Día de la semana" }).getByRole("button").nth(n).click();
    const mover = async () => {
      await chip(page, id).click();
      await page.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
      if (p.telefono) await dia(4);
      await page.locator(`[data-ms-libre='${festivo}']`).click();
    };
    await page.setViewportSize(
      p.telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    );
    await entrarJefe(page, e.j);
    if (p.telefono) await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
    else await abrirSemana(page, e);
    await expect(chip(page, id)).toBeVisible({ timeout: 30_000 });

    const soltar = await detenerGuardado(page);
    await mover();
    await expect(enFestivo).toContainText("Guardando");
    await expect(deshacer).toBeDisabled();
    if (!p.telefono) await expect(deshacer).toHaveAttribute("aria-label", "Se está guardando");
    await enFestivo.click();
    await expect(page.locator("[role='status'].vidrio")).toContainText("Se está guardando");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    soltar();
    await expect(pregunta).toContainText("Día ficticio");
    expect(donde()).toBe(casa);
    await pregunta.getByRole("button", { name: "Cancelar" }).click();
    await expect(enFestivo).toHaveCount(0);
    // La pregunta termina de irse: debajo, la pantalla aún no responde.
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    if (p.telefono) await dia(0);
    await expect(chip(page, id)).toBeVisible();
    await expect(page.locator("[data-ms-guardando]")).toHaveCount(0);
    expect(donde()).toBe(casa);

    await mover();
    await pregunta.getByRole("button", { name: p.confirmar }).click();
    await expect.poll(donde).toBe(`${e.dia(4)}|matutino|1`);
    await expect(enFestivo).toBeVisible();
    await deshacer.click();
    await expect.poll(donde).toBe(casa);
  });
