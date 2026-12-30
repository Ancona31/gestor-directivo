import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Pedido 127 d (Ángel, 29-dic): en el pase, «Agregar» abre la hoja completa con lo escrito y siempre
 * se elige el tipo. Cancelar devuelve lo escrito, con «atrás» se conserva y no se guarda dos veces.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const LADO = { telefono: [390, 844], computadora: [1280, 860] } as const;
type Aparato = keyof typeof LADO;
const TEXTO = "Tomar química";

async function abrir(browser: Browser, aparato: Aparato) {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const pacientes: { id: string; nombre: string }[] = [];
  for (const letra of "AB") {
    const nombre = `Paciente Prueba ${letra} ${randomUUID().slice(0, 4)}`;
    const r = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1968OR",
      p_diagnostico_cie10: "S12.2",
      p_diagnostico_texto: "Fractura de C6 estable, manejo con collarín",
      p_cama: `30${pacientes.length + 1}`,
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    } as never);
    if (r.error) throw new Error(r.error.message);
    pacientes.push({ id: (r.data as { estancia_id: string }).estancia_id, nombre });
  }
  const [width, height] = LADO[aparato];
  const dedo = aparato === "telefono";
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: dedo,
    isMobile: dedo,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  const pase = `/hoy/pase?paciente=${pacientes[0].id}&filtro=todos`;
  await page.goto(pase);
  if (/\/proteger/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.goto(pase);
  }
  const tarjeta = page.locator("[data-tarjeta-pase][data-actual]:visible");
  await expect(tarjeta).toHaveAttribute("data-tarjeta-pase", pacientes[0].id, { timeout: 20_000 });
  await esperarHidratacion(page.locator("[data-visto]:visible"));
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
  const p = {
    page,
    pacientes,
    tarjeta,
    hoja,
    renglon: page.getByRole("textbox", { name: `Agregar pendiente a ${pacientes[0].nombre}` }),
    abre: tarjeta.locator("[data-agregar-en-linea]").getByRole("button", { name: "Agregar" }),
    campo: hoja.getByRole("textbox", { name: "Pendiente", exact: true }),
    agregar: hoja.getByRole("button", { name: "Agregar", exact: true }),
    irA: async (n: 0 | 1) => {
      if (dedo)
        await page
          .getByRole("button", { name: n ? "Paciente siguiente" : "Paciente anterior" })
          .click();
      else await page.locator(`[data-cama-lista="${pacientes[n].id}"]:visible`).click();
      await expect(tarjeta).toHaveAttribute("data-tarjeta-pase", pacientes[n].id);
    },
    /** tipo · texto de lo que hay en la base con ese texto, en cualquier paciente. */
    guardados: () =>
      psql(
        `select coalesce(string_agg(tipo || ' · ' || descripcion, ', ' order by creado_en), '')
           from public.pendientes where estancia_id in ('${pacientes[0].id}', '${pacientes[1].id}')
            and descripcion ilike '%química%'`,
      ),
  };
  await p.renglon.fill(TEXTO);
  return p;
}

const quieta = (page: Page) => page.waitForTimeout(1_000); // pasa el rato en que la hoja recién abierta no recibe toques

for (const aparato of ["telefono", "computadora"] as const)
  test.describe(aparato, () => {
    test("abre con lo escrito, los tipos a la vista y ninguno elegido", async ({ browser }) => {
      const p = await abrir(browser, aparato);
      // Enter en el renglón hace lo mismo, y dejarlo apretado no cierra la hoja.
      await p.renglon.focus();
      for (let n = 0; n < 5; n++) await p.page.keyboard.down("Enter"); // sin soltar: repite
      await p.page.keyboard.up("Enter");
      await expect(p.campo).toHaveValue(TEXTO);
      await expect(p.campo).not.toBeFocused(); // el teclado no tapa los tipos
      const tipos = p.hoja.getByRole("radiogroup", { name: "Tipo del pendiente" });
      await expect(tipos.getByRole("radio")).toHaveCount(10);
      await expect(tipos.getByRole("radio", { checked: true })).toHaveCount(0);
      await expect(p.hoja).toContainText("Elige el tipo");
      await expect(p.agregar).toBeDisabled();
      await p.campo.press("Enter");
      await quieta(p.page);
      await expect(p.hoja).toBeVisible();
      await tipos.locator('[data-categoria="curacion"]').click();
      await expect(p.agregar).toBeEnabled();
      await p.agregar.click();
      await expect(p.hoja).toBeHidden();
      await expect(p.renglon).toHaveValue("");
      await expect.poll(p.guardados, { timeout: 15_000 }).toMatch(/^curacion · [^,]*química$/i);
      await p.page.context().close();
    });

    for (const como of ["Cancelar", "Cerrar", "Escape"] as const)
      test(`con «${como}», lo escrito y lo corregido regresan al renglón`, async ({ browser }) => {
        const p = await abrir(browser, aparato);
        await p.abre.click();
        await quieta(p.page);
        await p.campo.fill(`${TEXTO} de control`);
        if (como === "Escape") await p.page.keyboard.press("Escape");
        else await p.hoja.getByRole("button", { name: como, exact: true }).click();
        await expect(p.hoja).toBeHidden();
        await expect(p.renglon).toHaveValue(`${TEXTO} de control`);
        // Es de ese paciente: el siguiente no lo tiene, y al regresar sigue ahí.
        await p.irA(1);
        await expect(p.tarjeta.locator("[data-agregar-en-linea] input")).toHaveValue("");
        await p.irA(0);
        await expect(p.renglon).toHaveValue(`${TEXTO} de control`);
        expect(p.guardados()).toBe("");
        await p.page.context().close();
      });

    test("con «atrás» se conserva, en el renglón y en la hoja abierta", async ({ browser }) => {
      const p = await abrir(browser, aparato);
      const irYVolver = async () => {
        await p.page.evaluate(() =>
          (
            window as unknown as { next: { router: { push: (a: string) => void } } }
          ).next.router.push("/mas"),
        );
        await expect(p.page).toHaveURL(/\/mas$/, { timeout: 20_000 });
        await p.page.goBack();
        await expect(p.tarjeta).toBeVisible({ timeout: 20_000 });
      };
      await irYVolver();
      await expect(p.renglon).toHaveValue(TEXTO);
      await p.abre.click();
      await quieta(p.page);
      await p.campo.fill(`${TEXTO} de control`);
      await p.hoja.locator('[data-categoria="curacion"]').click();
      await irYVolver();
      await expect(p.hoja).toBeVisible();
      await expect(p.campo).toHaveValue(`${TEXTO} de control`);
      await expect(p.hoja.locator('[data-tipo-elegido="curacion"]')).toBeVisible();
      await p.hoja.getByRole("button", { name: "Cancelar" }).click();
      await expect(p.renglon).toHaveValue(`${TEXTO} de control`);
      expect(p.guardados()).toBe("");
      await p.page.context().close();
    });

    test("el segundo toque no cae en la hoja; uno a propósito, sí", async ({ browser }) => {
      const p = await abrir(browser, aparato);
      const tipos = p.hoja.getByRole("radiogroup", { name: "Tipo del pendiente" });
      const b = (await p.abre.boundingBox())!;
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      const tocar = () =>
        aparato === "telefono" ? p.page.touchscreen.tap(x, y) : p.page.mouse.click(x, y);
      for (const espera of [0, 60, 120, 200, 300, 400]) {
        await tocar();
        await p.page.waitForTimeout(espera);
        await tocar();
        await quieta(p.page);
        await expect(p.hoja).toBeVisible();
        await expect(p.campo).not.toBeFocused();
        await expect(tipos.getByRole("radio", { checked: true })).toHaveCount(0);
        await expect(p.hoja).toContainText("Elige el tipo");
        await p.hoja.getByRole("button", { name: "Cancelar" }).click();
        await expect(p.hoja).toBeHidden();
        await expect(p.renglon).toHaveValue(TEXTO);
      }
      await tocar();
      await quieta(p.page);
      await tipos.locator('[data-categoria="curacion"]').click();
      await expect(p.agregar).toBeEnabled();
      expect(p.guardados()).toBe("");
      await p.page.context().close();
    });

    for (const como of ["cancelar", "reenviar"] as const)
      test(`si el primero no se guardó y su hoja regresa, ${como} no toca lo nuevo del renglón`, async ({
        browser,
      }) => {
        const p = await abrir(browser, aparato);
        const SEGUNDO = "Química del segundo";
        let soltar = () => {};
        const detenida = new Promise<void>((r) => (soltar = r));
        let primera = true;
        await p.page.route("**/*", async (ruta) => {
          const r = ruta.request();
          const suya = r.headers()["next-action"] && r.postData()?.includes(TEXTO);
          if (!primera || !suya) return ruta.fallback();
          primera = false;
          await detenida;
          await ruta.abort("connectionreset").catch(() => undefined);
        });
        await p.abre.click();
        await quieta(p.page);
        await p.hoja.locator('[data-categoria="curacion"]').click();
        await p.agregar.click();
        await expect(p.hoja).toBeHidden();
        await expect(p.renglon).toHaveValue("");
        // Mientras se manda, se escribe otro y se cancela.
        await p.renglon.fill(SEGUNDO);
        await p.abre.click();
        await quieta(p.page);
        await expect(p.campo).toHaveValue(SEGUNDO);
        await p.hoja.getByRole("button", { name: "Cancelar" }).click();
        await expect(p.hoja).toBeHidden();
        await expect(p.renglon).toHaveValue(SEGUNDO);
        // Una hoja no regresa sobre quien acaba de escribir (3 s, `momento-seguro.ts`).
        await p.page.waitForTimeout(6_000);
        soltar();
        await expect(p.hoja).toBeVisible({ timeout: 20_000 });
        await expect(p.campo).toHaveValue(TEXTO);
        await expect(p.hoja.locator('[data-tipo-elegido="curacion"]')).toBeVisible();
        if (como === "cancelar") await p.hoja.getByRole("button", { name: "Cancelar" }).click();
        else await p.agregar.click();
        await expect(p.hoja).toBeHidden();
        await expect(p.renglon).toHaveValue(SEGUNDO);
        if (como === "reenviar")
          await expect.poll(p.guardados, { timeout: 15_000 }).toMatch(/^curacion · [^,]*química$/i);
        else expect(p.guardados()).toBe("");
        await expect(p.renglon).toHaveValue(SEGUNDO);
        await p.page.context().close();
      });

    test("dos toques seguidos y Enter guardan uno solo", async ({ browser }) => {
      const p = await abrir(browser, aparato);
      // Dos toques en «Agregar» del renglón: una hoja, sin tipo elegido.
      await p.abre.dblclick();
      await expect(p.hoja).toHaveCount(1);
      await quieta(p.page);
      await expect(p.hoja).toContainText("Elige el tipo");
      await p.hoja.locator('[data-categoria="simple"]').click();
      await p.agregar.evaluate((b: HTMLButtonElement) => {
        b.click();
        b.click();
        b.closest("dialog")!.querySelector("form")!.requestSubmit();
      });
      await expect(p.hoja).toBeHidden();
      await expect.poll(p.guardados, { timeout: 15_000 }).toBe(`otro · ${TEXTO}`);
      await p.page.waitForTimeout(3_000);
      expect(p.guardados()).toBe(`otro · ${TEXTO}`);
      await expect(p.renglon).toHaveValue("");
      await p.page.context().close();
    });
  });
