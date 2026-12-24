import { expect, test } from "@playwright/test";
import { ponerVigia } from "./apoyo/vigia";

/**
 * El vigía de «nada de la persona anterior, ni un instante» de verdad detecta: páginas de prueba, sin
 * la app ni la base.
 */
const NOMBRE = "Residente Prueba Uno";
const SITIO = "http://vigia.prueba";

test("el vigía ve un nombre que dura un cuadro, en cualquier documento, y no lo inventa", async ({
  page,
}) => {
  const paginas: Record<string, string> = {
    // Sale en el HTML y se quita en cuanto corre el primer guion.
    "/desde-el-inicio": `<p id="n">${NOMBRE}</p><script>requestAnimationFrame(() => n.remove())</script>`,
    // Se pone y se quita en la misma tarea de después: solo lo alcanza un cuadro.
    "/un-cuadro": `<p id="n"></p><script>setTimeout(() => {
        n.textContent = "${NOMBRE}"; requestAnimationFrame(() => { n.textContent = ""; });
      }, 300)</script>`,
    "/oculto": `<div style="display:none">${NOMBRE}</div><p>Otra persona</p>`,
    "/limpia": "<p>Otra persona</p>",
  };
  await page.route(`${SITIO}/**`, (ruta) =>
    ruta.fulfill({
      contentType: "text/html",
      body: `<!doctype html><body>${paginas[new URL(ruta.request().url()).pathname] ?? ""}</body>`,
    }),
  );
  const vigia = await ponerVigia(page, NOMBRE);

  for (const ruta of ["/desde-el-inicio", "/un-cuadro"]) {
    vigia.desdeAhora();
    await page.goto(SITIO + ruta);
    await expect(() => expect(vigia.visto()).toContain(ruta)).toPass({ timeout: 5_000 });
    await expect(page.getByText(NOMBRE)).toHaveCount(0);
    await vigia.exigirQueMiro();
    // Lo visto no se pierde al cargar otro documento.
    await page.goto(`${SITIO}/limpia`);
    expect(vigia.visto()).toContain(ruta);
  }

  // Al regresar con «atrás» también mira.
  vigia.desdeAhora();
  await page.goBack();
  await expect(() => expect(vigia.visto()).toContain("/un-cuadro")).toPass({ timeout: 5_000 });

  // Lo oculto o ausente no cuenta.
  await page.goto(`${SITIO}/limpia`);
  vigia.desdeAhora();
  await page.goto(`${SITIO}/oculto`);
  await vigia.exigirQueMiro();
  await page.waitForTimeout(300);
  expect(vigia.visto()).toEqual([]);
});

test("si el vigía no corrió, la prueba falla", async ({ page }) => {
  const vigia = await ponerVigia(page, NOMBRE);
  await page.route(`${SITIO}/**`, (ruta) =>
    ruta.fulfill({ contentType: "text/html", body: "<!doctype html><body>Hola</body>" }),
  );
  await page.goto(`${SITIO}/una`);
  await vigia.exigirQueMiro();
  // Otra pantalla que no miró.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    history.pushState(null, "", "/otra");
  });
  await page.waitForTimeout(300);
  vigia.desdeAhora();
  await expect(vigia.exigirQueMiro()).rejects.toThrow(/el vigía no miró/);
});
