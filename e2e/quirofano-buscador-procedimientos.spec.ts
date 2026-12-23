import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
} from "./apoyo/supabase";

// QB · Buscador de procedimientos que entiende al cirujano, SIN llave de la API (capa 1): se
// escribe como habla el cirujano y sale el código del diccionario; solo cirugías; al elegir queda
// el código con su nombre del catálogo y el «Complemento» VACÍO, con lo escrito ofrecido a un toque
// (1134, decisión de Ángel 18-dic); sin llave las sugerencias avisan en corto y nada se rompe.
// En la solicitud de consulta externa (el mismo componente de urgencias y del cierre). Contra el
// Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const campo = (page: Page) => page.getByRole("combobox", { name: /código CIE-9/ });
const opciones = (page: Page) =>
  page.getByRole("listbox", { name: "Opciones CIE-9" }).getByRole("option");

for (const caso of [
  {
    nombre: "escritorio 1280 claro",
    viewport: { width: 1280, height: 800 },
    telefono: false,
    tema: "light",
  },
  {
    nombre: "teléfono 390 oscuro",
    viewport: { width: 390, height: 844 },
    telefono: true,
    tema: "dark",
  },
] as const) {
  test.describe(caso.nombre, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use({
      colorScheme: caso.tema,
      ...(caso.telefono
        ? { userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: caso.viewport }
        : { viewport: caso.viewport }),
    });

    test("jerga del cirujano → código, solo cirugías, lo escrito se ofrece al complemento", async ({
      page,
    }) => {
      const j = await sembrarJefatura();
      await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
      await expect(page).toHaveURL(/\/hoy$/);
      await page.goto("/quirofano/solicitar");
      // En el teléfono la operación va en el segundo paso del formulario.
      if (caso.telefono)
        await expect(async () => {
          await page.locator('[data-paso="1"]').click();
          await expect(campo(page)).toBeVisible({ timeout: 500 });
        }).toPass();
      await expect(campo(page)).toBeVisible();

      // Un código exacto que no es cirugía (radiografía de tórax) no se ofrece.
      await campo(page).fill("87.44");
      await expect(page.getByText("Sin resultados en CIE-9.")).toBeVisible();
      await expect(opciones(page)).toHaveCount(0);

      // Nada útil y sin llave: las sugerencias avisan en corto; el buscador sigue.
      await campo(page).fill("zzqx procedimiento inexistente");
      await expect(page.locator('[data-sugerencias="no"]')).toHaveText(
        "Sugerencias inteligentes no disponibles.",
      );
      await expect(page.getByText("Sin resultados en CIE-9.")).toBeVisible();

      // Con opciones del diccionario: «Buscar con sugerencias» a un toque (sin llave, avisa).
      await campo(page).fill("artroscopia de rodilla");
      await expect(opciones(page).first()).toContainText("80.26");
      await page.getByRole("button", { name: "Buscar con sugerencias" }).click();
      await expect(page.locator('[data-sugerencias="no"]')).toBeVisible();

      // Lo que dijo el jefe: sale la fusión dorsal posterior primero, y nada diagnóstico.
      const escrito = "instrumentación transpedicular de T9 a T11";
      await campo(page).fill(escrito);
      await expect(opciones(page).first()).toContainText("81.05");
      const codigos = await opciones(page).evaluateAll((li) =>
        li.map((x) => x.getAttribute("data-codigo") ?? ""),
      );
      expect(codigos.filter((c) => Number(c.slice(0, 2)) >= 87)).toEqual([]);
      expect(await colisiones(page)).toEqual([]);

      await opciones(page).first().click();
      await expect(campo(page)).toHaveCount(0);
      const bloque = page.locator('[data-buscador-cie="cie9"]');
      await expect(bloque.getByText("81.05", { exact: true })).toBeVisible();
      // El nombre del catálogo, no lo tecleado; el complemento vacío y con el cursor.
      const nombre = bloque.locator("[data-nombre-catalogo]");
      await expect(nombre).not.toHaveText(escrito);
      await expect(nombre).toHaveText(/fusi[oó]n/i);
      const complemento = bloque.getByLabel("Complemento");
      await expect(complemento).toHaveValue("");
      await expect(complemento).toBeFocused();
      // Lo escrito se ofrece; con un toque pasa al complemento (y el ofrecimiento se va).
      const ofrecido = bloque.locator("[data-resto-complemento]");
      await expect(ofrecido).toContainText(`También escribiste: ${escrito}`);
      expect(await colisiones(page)).toEqual([]);
      await ofrecido.getByRole("button", { name: "Añadir al complemento" }).click();
      await expect(complemento).toHaveValue(escrito);
      await expect(ofrecido).toHaveCount(0);
      expect(await colisiones(page)).toEqual([]);
    });
  });
}
