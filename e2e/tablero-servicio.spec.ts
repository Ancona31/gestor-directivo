import { expect, test, type Page } from "@playwright/test";
import {
  haySupabase,
  horaLocalDelServicio,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Tablero del servicio (acomodo «Híbrido», 17 dic) contra el Supabase local, con datos ficticios:
// las cuatro cifras (la cuarta, los ingresos de la guardia previa y de la actual; «Urgencias de la
// guardia» ya no sale), el calendario (hoy por hora y los próximos 14 días), «Pide tu decisión»,
// Piso, Administrativo e Indicadores; un toque en una pastilla abre su burbuja y Escape la cierra.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

for (const [ancho, alto] of [
  [1280, 900],
  [390, 844],
] as const)
  test(`${ancho} px: las partes del tablero, sin scroll horizontal; una pastilla abre su burbuja`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    const j = await sembrarJefatura();
    // A mediodía: la línea «Ahora» cae dentro de 07:00–17:00 y la guardia que se debe no se ha
    // entregado (sale como evento de todo el día y en «Pide tu decisión»).
    horaLocalDelServicio(j.servicioId, 12);
    await entrarJefe(page, j);

    await expect(
      page.getByRole("heading", { level: 1, name: "Tablero del servicio" }),
    ).toBeVisible();
    for (const k of ["decision", "cirugias-hoy", "por-programar", "ingresos"])
      await expect(page.locator(`[data-kpi="${k}"]`)).toBeVisible();
    await expect(page.locator('[data-kpi="urgencias"]')).toHaveCount(0);
    const calendario = page.getByRole("region", { name: "Calendario del servicio" });
    await expect(calendario).toBeVisible();
    await expect(calendario).toContainText("Ahora");
    await expect(calendario.locator('[data-carril="urgencias"]')).toHaveCount(0);

    // «Ingresos de la guardia»: un toque abre la lista de la guardia previa y la de la actual.
    const ingresos = page.locator('[data-kpi="ingresos"]');
    await expect(ingresos).toContainText("previa");
    await expect(ingresos).toContainText("actual");
    await ingresos.click();
    const lista = page.locator("[data-ingresos-guardia]:visible");
    await expect(lista).toBeVisible();
    await expect(lista.locator('[data-grupo-ingresos="previa"]')).toBeVisible();
    await expect(lista.locator('[data-grupo-ingresos="actual"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(lista).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Pide tu decisión" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Mis prioritarios" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Piso", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Administrativo" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Indicadores: en construcción" })).toContainText(
      "En construcción",
    );

    // Sin scroll horizontal de la página (la línea y la tira se desplazan dentro de su tarjeta).
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(desborde).toBeLessThanOrEqual(0);

    // Un toque en una pastilla abre su burbuja; Escape la cierra y el foco vuelve a la pastilla.
    const pastilla = calendario.locator("[data-evento]:visible").first();
    await expect(pastilla).toBeVisible({ timeout: 20_000 });
    await pastilla.click();
    await expect(pastilla).toHaveAttribute("aria-expanded", "true");
    const burbuja = page.locator("[data-burbuja-evento]:visible");
    await expect(burbuja).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(burbuja).toHaveCount(0);
    await expect(pastilla).toBeFocused();
  });
