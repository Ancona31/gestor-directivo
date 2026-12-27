import { expect, test, type Page } from "@playwright/test";

/*
 * El calendario y la rejilla deben mostrar SIEMPRE hora de Mérida (UTC−6),
 * aunque el navegador esté en otra zona. Se fija el reloj en un instante en
 * que Mérida todavía va un día atrás: 2026-12-01T05:30Z = 30-nov 23:30 en
 * Mérida, pero ya 1-dic en Madrid (06:30) y en Tokio (14:30).
 */
const AHORA = new Date("2026-12-01T05:30:00Z");

/** La muestra trae su propia hora del servidor (AHORA); si la app la pregunta, es la misma. */
const conLaHoraDelServidor = (page: Page) =>
  page.route("**/api/version", (r) =>
    r.fulfill({ json: {}, headers: { date: AHORA.toUTCString() } }),
  );

for (const zona of ["Europe/Madrid", "Asia/Tokyo"]) {
  test.describe(`calendario en ${zona}`, () => {
    test.use({ timezoneId: zona, viewport: { width: 1280, height: 800 } });

    test.beforeEach(async ({ page }) => {
      await conLaHoraDelServidor(page);
      await page.clock.install({ time: AHORA });
      await page.goto("/muestra-calendario");
      await expect(page.locator(".fc-timegrid-event").first()).toBeVisible();
    });

    test("el navegador de verdad está en otra zona", async ({ page }) => {
      const fechaLocal = await page.evaluate(() => new Date().getDate());
      expect(fechaLocal).toBe(1); // 1-dic en la zona del navegador
    });

    test("una cirugía de 08:00 de Mérida se ve a las 08:00 en su día", async ({ page }) => {
      // Paciente Prueba 01: lunes 30-nov 08:00 Mérida = 2026-11-30T14:00Z.
      const evento = page.locator(".fc-timegrid-event", { hasText: "Paciente Prueba 01" });
      await expect(evento.locator(".cal-ev-hora")).toHaveText("08:00 - 10:00");
      const dia = await evento.evaluate((el) =>
        el.closest(".fc-timegrid-col")?.getAttribute("data-date"),
      );
      expect(dia).toBe("2026-11-30");
    });

    test('"hoy" es el de Mérida en el calendario y en la rejilla', async ({ page }) => {
      await expect(page.locator(".fc-col-header-cell.fc-day-today")).toHaveAttribute(
        "data-date",
        "2026-11-30",
      );
      await expect(page.locator(".cal-rejilla")).toHaveAttribute("data-hoy", "2026-11-30");
      await expect(page.locator("th.cal-rejilla-dia--hoy")).toContainText("30");
    });

    test("elegir un lugar libre devuelve el instante del inicio del turno", async ({ page }) => {
      // Vespertino (14:00 Mérida) del miércoles 2-dic = 2026-12-02T20:00Z.
      await page
        .getByRole("button", { name: /Quirófano 1, turno vespertino, miércoles/ })
        .first()
        .click();
      await expect(page.locator(".muestra-accion")).toHaveText(
        "Lugar libre: 2026-12-02, q1, vespertino (2026-12-02T20:00:00.000Z), posición 1.",
      );
    });

    test("elegir una hora del calendario devuelve el instante correcto", async ({ page }) => {
      const franja = await page
        .locator('.fc-timegrid-slot-lane[data-time="10:00:00"]')
        .boundingBox();
      const columna = await page.locator('.fc-timegrid-col[data-date="2026-12-01"]').boundingBox();
      if (!franja || !columna) throw new Error("No se encontró la franja");
      await page.mouse.click(columna.x + columna.width - 6, franja.y + franja.height / 2);
      await expect(page.locator(".muestra-accion")).toHaveText(
        "Fecha elegida: 2026-12-01, instante 2026-12-01T16:00:00.000Z.",
      );
    });
  });
}

/* El reloj del aparato no cuenta: ni atrasado ni adelantado cambia el «hoy» del hospital. */
for (const [caso, aparato] of [
  ["atrasado dos días", "2026-11-29T05:30:00Z"],
  ["adelantado tres días", "2026-12-04T05:30:00Z"],
] as const) {
  test(`con el aparato ${caso}, "hoy" es el del servidor`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await conLaHoraDelServidor(page);
    await page.clock.install({ time: new Date(aparato) });
    await page.goto("/muestra-calendario");
    await expect(page.locator(".fc-col-header-cell.fc-day-today")).toHaveAttribute(
      "data-date",
      "2026-11-30",
    );
    await expect(page.locator(".cal-rejilla")).toHaveAttribute("data-hoy", "2026-11-30");
    await expect(page.locator("th.cal-rejilla-dia--hoy")).toContainText("30");
  });
}
