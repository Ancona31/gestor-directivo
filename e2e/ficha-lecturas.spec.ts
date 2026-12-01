import { expect, test, type Page, type Request } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Lecturas de la ficha (f1-cierre-piso, punto 2):
 *  - una sola lectura por cosa: en escritorio la ficha se montaba dos veces (inspector y la hoja
 *    del teléfono oculta con CSS) y leía doble historial, fotos, laboratorios y adjuntos;
 *  - si una lectura falla (sin red), su parte lo dice con «Reintentar» y el resto de la ficha
 *    sigue a la vista (antes se quedaba vacía o «Cargando…» para siempre).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const esAccion = (r: Request) => r.method() === "POST" && Boolean(r.headers()["next-action"]);

/** Pestaña de la ficha visible (radio del control segmentado; el clic va a su etiqueta). */
async function pestana(page: Page, nombre: string | RegExp) {
  const r = page.getByRole("radio", { name: nombre });
  await page.locator("label:visible").filter({ has: r }).first().click();
}
const pestanaEstudios = (page: Page) => pestana(page, /^Estudios y laboratorios/);

/** Cuenta las llamadas a acciones del servidor (por id) mientras corre `hacer`. */
async function contarAcciones(page: Page, hacer: () => Promise<void>) {
  const cuenta = new Map<string, number>();
  const anotar = (r: Request) => {
    if (!esAccion(r)) return;
    const id = r.headers()["next-action"];
    cuenta.set(id, (cuenta.get(id) ?? 0) + 1);
  };
  page.on("request", anotar);
  await hacer();
  await page.waitForLoadState("networkidle");
  // Las lecturas de la ficha salen en efectos: un respiro para que no quede ninguna en camino.
  await page.waitForTimeout(1_500);
  await page.waitForLoadState("networkidle");
  page.off("request", anotar);
  return cuenta;
}

for (const [nombreVista, viewport] of [
  ["escritorio", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const) {
  test.describe(nombreVista, () => {
    test.use({ viewport });

    test(`abrir la ficha lee cada cosa una sola vez (${nombreVista})`, async ({ page }) => {
      const s = await sembrarCensoIngreso();
      const nombre = `Paciente Prueba Lecturas ${s.sufijo}`;
      await pacienteEn(s, { nombre, cama: "201", pendientes: ["curacion"] });
      await entrarComoResidente(page, s);
      await page.goto("/censo");
      await page.waitForLoadState("networkidle");

      const alAbrir = await contarAcciones(page, async () => {
        if (nombreVista === "escritorio")
          await page
            .locator("tr[data-clave]", { hasText: nombre })
            .locator('td[data-columna="numero"]')
            .click();
        else await page.getByRole("button", { name: new RegExp(nombre) }).click();
        await expect(page.getByRole("button", { name: /^Más/ }).first()).toBeVisible();
      });
      const estudios = await contarAcciones(page, async () => {
        await pestanaEstudios(page);
        await expect(
          page.getByRole("button", { name: "Capturar laboratorios" }).first(),
        ).toBeVisible();
      });
      const resumen = (m: Map<string, number>) => [...m.values()].join(", ");
      console.log(
        `[${nombreVista}] llamadas por acción · al abrir: ${resumen(alAbrir)} · Estudios y labs: ${resumen(estudios)}`,
      );
      expect(alAbrir.size, "la ficha leyó algo").toBeGreaterThan(0);
      for (const [id, n] of [...alAbrir, ...estudios])
        expect(n, `acción ${id.slice(0, 8)}`).toBe(1);
      // Una sola ficha montada en el DOM (en escritorio, además, la celda del estado en la tabla).
      await expect(page.getByRole("button", { name: /^Más/ })).toHaveCount(1);
      await expect(page.locator("[data-cambiar-estado]")).toHaveCount(
        nombreVista === "escritorio" ? 2 : 1,
      );
    });
  });
}

test.describe("sin red", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("historial, laboratorios y fotos fallan solos con «Reintentar»; el resto se ve", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Sin Red ${s.sufijo}`;
    await pacienteEn(s, { nombre, cama: "202", pendientes: ["curacion"] });
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    await page.waitForLoadState("networkidle");

    // Toda acción del servidor falla como sin red.
    await page.route("**/*", (r) => (esAccion(r.request()) ? r.abort() : r.continue()));
    await page.getByRole("button", { name: new RegExp(nombre) }).click();
    const errores = page.locator("[data-error-lectura]:visible");
    await expect(errores.filter({ hasText: "lo ya hecho de sus pendientes" })).toBeVisible();
    // El resto de la ficha sigue: pendientes abiertos y acciones.
    await expect(page.getByRole("button", { name: /Resolver: Curación/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Más/ })).toBeVisible();

    await pestanaEstudios(page);
    await expect(errores.filter({ hasText: "los laboratorios" })).toBeVisible();
    await expect(errores.filter({ hasText: "las fotos de valoraciones" })).toBeVisible();

    // Vuelve la red: «Reintentar» lee solo esa parte.
    await page.unroute("**/*");
    await errores
      .filter({ hasText: "los laboratorios" })
      .getByRole("button", { name: "Reintentar" })
      .click();
    await expect(page.getByText("Sin laboratorios capturados.")).toBeVisible();
    await expect(errores.filter({ hasText: "los laboratorios" })).toHaveCount(0);
    await errores
      .filter({ hasText: "las fotos de valoraciones" })
      .getByRole("button", { name: "Reintentar" })
      .click();
    await expect(errores.filter({ hasText: "las fotos de valoraciones" })).toHaveCount(0);

    await pestana(page, "Resumen");
    await errores.getByRole("button", { name: "Reintentar" }).click();
    await expect(errores).toHaveCount(0);
  });
});
