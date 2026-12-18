import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";

// Buscador de operaciones con sugerencias (pedido del jefe, 17-dic: «quiero que las sugerencias
// aparezcan al principio y no al final»), montado con datos fijos en la muestra de componentes
// (/muestra, sección «Buscador de operaciones»: sin base ni API; las sugerencias tardan 1.5 s como
// en la app). Lo del catálogo solo «se parece» (SAFENECTOMIA → bunionectomía, tendonectomía…).

const BLOQUE = '[data-demo="buscador-operacion"]';
const campo = (page: Page) => page.locator(BLOQUE).getByRole("combobox");
const opciones = (page: Page) =>
  page.locator(BLOQUE).getByRole("listbox", { name: "Opciones CIE-9" }).getByRole("option");
const esperando = (page: Page) => page.locator(`${BLOQUE} [data-sugerencias="cargando"]`);

for (const caso of [
  { nombre: "teléfono 390 claro", viewport: { width: 390, height: 844 }, tema: "light" },
  { nombre: "teléfono 390 oscuro", viewport: { width: 390, height: 844 }, tema: "dark" },
  { nombre: "escritorio 1280 claro", viewport: { width: 1280, height: 800 }, tema: "light" },
  { nombre: "escritorio 1280 oscuro", viewport: { width: 1280, height: 800 }, tema: "dark" },
  { nombre: "escritorio 1440 claro", viewport: { width: 1440, height: 900 }, tema: "light" },
  { nombre: "escritorio 1440 oscuro", viewport: { width: 1440, height: 900 }, tema: "dark" },
] as const) {
  test.describe(caso.nombre, () => {
    test.use({ viewport: caso.viewport, colorScheme: caso.tema });

    test("las sugeridas arriba, el aviso de espera arriba y la selección no brinca", async ({
      page,
    }) => {
      await page.goto("/muestra#buscador-operacion");
      await campo(page).scrollIntoViewIfNeeded();
      await campo(page).fill("SAFENECTOMIA");

      // Primero lo del catálogo; mientras llegan las sugerencias, el aviso va ARRIBA de la lista.
      await expect(opciones(page)).toHaveCount(7);
      await expect(esperando(page)).toBeVisible();
      await expect(esperando(page)).toHaveText("Buscando sugerencias…");
      const avisoY = (await esperando(page).boundingBox())!.y;
      expect(avisoY).toBeLessThan((await opciones(page).first().boundingBox())!.y);

      // Se elige con el teclado una opción mientras tanto (la segunda: 83.42).
      await campo(page).press("ArrowDown");
      await campo(page).press("ArrowDown");
      const seleccionada = page.locator(`${BLOQUE} [role="option"][aria-selected="true"]`);
      await expect(seleccionada).toHaveAttribute("data-codigo", "83.42");

      // Llegan: las sugeridas primero, con su encabezado; el catálogo debajo, con el suyo.
      await expect(esperando(page)).toHaveCount(0, { timeout: 10_000 });
      await expect(opciones(page).first()).toHaveAttribute("data-codigo", "38.59");
      await expect(opciones(page).nth(1)).toHaveAttribute("data-codigo", "38.69");
      await expect(opciones(page).nth(1)).toHaveAttribute("data-confianza", "baja");
      const encabezados = page.locator(`${BLOQUE} [role="group"] > div`);
      await expect(encabezados).toHaveText(["Sugeridas", "Otras coincidencias"]);
      // Los renglones bajo «Sugeridas» no repiten la palabra (pedido de Ángel, 17-dic); conservan
      // la marca de confianza baja y la burbuja del motivo.
      await expect(opciones(page).filter({ hasText: /sugerida/i })).toHaveCount(0);
      await expect(page.locator(`${BLOQUE} [data-motivo="38.59"]`)).toHaveCount(1);
      // El código ya sugerido no se repite abajo.
      await expect(page.locator(`${BLOQUE} [data-codigo="38.59"]`)).toHaveCount(1);
      await expect(opciones(page)).toHaveCount(8);

      // La selección con el teclado y el foco siguen donde estaban.
      await expect(seleccionada).toHaveCount(1);
      await expect(seleccionada).toHaveAttribute("data-codigo", "83.42");
      await expect(seleccionada).toBeInViewport();
      await expect(campo(page)).toBeFocused();
      await expect(campo(page)).toHaveAttribute("aria-activedescendant", /.+/);

      // Sin choques con la lista abierta y las sugerencias presentes.
      expect(await colisiones(page, BLOQUE)).toEqual([]);

      // Enter elige la resaltada (no la que llegó arriba).
      await campo(page).press("Enter");
      await expect(page.locator(BLOQUE).getByText("83.42", { exact: true })).toBeVisible();
      expect(await colisiones(page, BLOQUE)).toEqual([]);

      // 1134 (código y complemento): queda el código con su nombre del catálogo; el complemento,
      // vacío y con el cursor (se sigue tecleando ahí); lo escrito se ofrece, no se mete solo.
      const bloque = page.locator(BLOQUE);
      const nombre = bloque.locator("[data-nombre-catalogo]");
      const complemento = bloque.getByLabel("Complemento");
      const ofrecido = bloque.locator("[data-resto-complemento]");
      await expect(nombre).toHaveText("Otra tendonectomía");
      await expect(complemento).toHaveValue("");
      await expect(complemento).toBeFocused();
      await expect(ofrecido).toContainText("También escribiste: SAFENECTOMIA");
      await page.keyboard.type("Pierna izquierda");
      await expect(complemento).toHaveValue("Pierna izquierda");
      await ofrecido.getByRole("button", { name: "Añadir al complemento" }).click();
      await expect(complemento).toHaveValue("Pierna izquierda; SAFENECTOMIA");
      await expect(ofrecido).toHaveCount(0);

      // «Cambiar»: el campo de búsqueda vacío y con el cursor; Esc vuelve sin tocar nada.
      await bloque.getByRole("button", { name: "Cambiar" }).click();
      await expect(campo(page)).toBeFocused();
      await expect(campo(page)).toHaveValue("");
      await campo(page).press("Escape");
      await expect(nombre).toHaveText("Otra tendonectomía");

      // Elegir otro (por código): código y nombre se reemplazan; el complemento del médico se queda.
      await bloque.getByRole("button", { name: "Cambiar" }).click();
      await campo(page).fill("80.76");
      await opciones(page).filter({ hasText: "80.76" }).click();
      await expect(bloque.getByText("80.76", { exact: true })).toBeVisible();
      await expect(nombre).toHaveText("Sinovectomía, rodilla");
      await expect(bloque.getByText("83.42", { exact: true })).toHaveCount(0);
      await expect(bloque.getByText("Otra tendonectomía")).toHaveCount(0);
      await expect(complemento).toHaveValue("Pierna izquierda; SAFENECTOMIA");
      // Un código tecleado no se ofrece como complemento.
      await expect(ofrecido).toHaveCount(0);
      expect(await colisiones(page, BLOQUE)).toEqual([]);
    });
  });
}
