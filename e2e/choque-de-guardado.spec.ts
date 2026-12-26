import { expect, test, type Page } from "@playwright/test";

// La tarjeta de cuando alguien cambió antes el mismo dato (maqueta aprobada el 25-dic-2026), en la muestra: datos
// ficticios, sin sesión. Lo que decide la base se prueba en supabase/tests/1309_guardados_revisar.sql.

const tarjeta = (page: Page) => page.getByRole("dialog");
const quedo = (page: Page) => page.locator("[data-prueba=quedo]");
const abrir = async (page: Page, caso: string) => {
  await page.getByRole("button", { name: caso }).click();
  await expect(tarjeta(page)).toBeVisible();
};

for (const [equipo, viewport] of [
  ["teléfono", { width: 390, height: 844 }],
  ["computadora", { width: 1280, height: 800 }],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${equipo}, ${colorScheme === "light" ? "claro" : "oscuro"}`, () => {
      test.use({ viewport, colorScheme });

      test("los cinco casos caben, dicen qué hay y no pierden lo escrito", async ({ page }) => {
        await page.goto("/muestra/guardados");
        for (const [caso, titulo, ahora, tuyo, botones] of [
          ["El mismo dato", "La cama ya cambió", "208", "214", ["Dejar 208", "Poner 214"]],
          [
            "«Sin alergias» cuando ya hay una",
            "Ya tiene una alergia anotada",
            "Penicilina",
            "Sin alergias conocidas",
            ["Dejar Penicilina", "Quitar Penicilina"],
          ],
          [
            "Un texto",
            "Alguien más ya lo escribió",
            "Sangrado en el apósito",
            "Fiebre en la noche, avisar si pasa de 38",
            ["Guardar los dos", "Dejar solo el de ahora", "Poner solo el mío"],
          ],
          [
            "El paciente egresó",
            "El paciente ya egresó",
            "Alta a su casa",
            "Fiebre en la noche, avisar si pasa de 38",
            ["Copiar lo que escribí", "Entendido"],
          ],
          ["Deshacer tarde", "Ya no se puede deshacer", "209", "208", ["Entendido"]],
        ] as const) {
          await abrir(page, caso);
          const t = tarjeta(page);
          await expect(t.getByRole("heading", { name: titulo })).toBeVisible();
          await expect(t.locator("[data-choque-renglon=ahora]")).toContainText(ahora);
          await expect(t.locator("[data-choque-renglon=ahora]")).toContainText(/hace [12] min/);
          await expect(t.locator("[data-choque-renglon=tuyo]")).toContainText(tuyo);
          await expect(t.locator("button:not([aria-label=Cerrar])")).toHaveText([...botones]);
          // Todo cabe sin desplazar.
          expect(
            await t.locator("[data-desplazable]").evaluate((e) => e.scrollHeight - e.clientHeight),
          ).toBeLessThanOrEqual(1);
          await t.getByRole("button", { name: "Cerrar" }).click();
          await expect(tarjeta(page)).toBeHidden();
        }
        await expect(quedo(page)).toHaveText("Nada guardado");
      });
    });
  }
}

test("dejar no guarda; poner y guardar los dos, sí", async ({ page }) => {
  await page.goto("/muestra/guardados");
  await abrir(page, "El mismo dato");
  await tarjeta(page).getByRole("button", { name: "Dejar 208" }).click();
  await expect(tarjeta(page)).toBeHidden();
  await expect(quedo(page)).toHaveText("Nada guardado");
  await abrir(page, "El mismo dato");
  await tarjeta(page).getByRole("button", { name: "Poner 214" }).click();
  await expect(quedo(page)).toHaveText("Quedó: 214");
  await abrir(page, "Un texto");
  await tarjeta(page).getByRole("button", { name: "Guardar los dos" }).click();
  await expect(quedo(page)).toContainText("Sangrado en el apósito");
  await expect(quedo(page)).toContainText("Fiebre en la noche");
});

test("la X deja lo escrito en la ficha; «Dejar…» lo quita, y sin su acción solo cierra", async ({
  page,
}) => {
  await page.goto("/muestra/guardados");
  const enFicha = page.locator("[data-prueba=en-ficha]");
  await abrir(page, "El mismo dato");
  await tarjeta(page).getByRole("button", { name: "Cerrar" }).click();
  await expect(tarjeta(page)).toBeHidden();
  await expect(enFicha).toHaveText("En la ficha, sin guardar: 214");
  await abrir(page, "El mismo dato");
  await tarjeta(page).getByRole("button", { name: "Dejar 208" }).click();
  await expect(tarjeta(page)).toBeHidden();
  await expect(enFicha).toHaveText("Nada escrito en la ficha");
  await expect(quedo(page)).toHaveText("Nada guardado");
  await abrir(page, "Un texto");
  await tarjeta(page).getByRole("button", { name: "Dejar solo el de ahora" }).click();
  await expect(tarjeta(page)).toBeHidden();
});

test("copiar lo escrito cuando el paciente egresó", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/muestra/guardados");
  await abrir(page, "El paciente egresó");
  await tarjeta(page).getByRole("button", { name: "Copiar lo que escribí" }).click();
  await expect(tarjeta(page).getByText("Copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Fiebre en la noche, avisar si pasa de 38",
  );
});

test("lo visto no cambia aunque la pantalla se refresque; reabrir lo pone al día", async ({
  page,
}) => {
  await page.goto("/muestra/guardados");
  const visto = page.locator("[data-prueba=visto]");
  const vivo = page.locator("[data-prueba=en-vivo]");
  await page.getByRole("button", { name: "Abrir la hoja" }).click();
  const primero = Number(await visto.textContent());
  await expect.poll(async () => Number(await vivo.textContent())).toBeGreaterThan(primero + 2);
  await expect(visto).toHaveText(String(primero));
  await page.getByRole("button", { name: "Pedir claves" }).click();
  await expect(page.locator("[data-prueba=claves]")).toHaveText(
    "Repetir usa la misma; cambiar el dato usa otra",
  );
  await page.getByRole("button", { name: "Cerrar la hoja" }).click();
  await page.getByRole("button", { name: "Abrir la hoja" }).click();
  expect(Number(await visto.textContent())).toBeGreaterThan(primero);
});

test("al cerrarse, la tarjeta conserva lo que decía aunque la ficha ya se haya vaciado", async ({
  page,
}) => {
  await page.goto("/muestra/guardados");
  for (const boton of ["Dejar 208", "Poner 214"]) {
    await abrir(page, "El mismo dato");
    // Todo lo que se alcanza a leer en «Lo tuyo», cuadro por cuadro, hasta que desaparece.
    const leido = page.evaluate(
      () =>
        new Promise<string[]>((listo) => {
          const vistos = new Set<string>();
          const mirar = () => {
            const r = document.querySelector("[data-choque-renglon=tuyo]");
            if (!r) return listo([...vistos]);
            vistos.add(r.textContent ?? "");
            requestAnimationFrame(mirar);
          };
          mirar();
        }),
    );
    await tarjeta(page).getByRole("button", { name: boton }).click();
    expect(await leido).toEqual([expect.stringContaining("214")]);
  }
});
