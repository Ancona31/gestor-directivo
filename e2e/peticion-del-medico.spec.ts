import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  entrarComoResidente,
  estanciaDe,
  estudioDeImagen,
  irAlCensoTrasIngresar,
  prepararCirugia,
  sembrarCensoIngreso,
} from "./apoyo/censo";
import { destapado } from "./apoyo/destapado";
import { estancia, pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * «Por petición del médico de base» en «Salida del operado» y al ingresar a quien llega ya operado: obliga a escribir la razón y
 * queda con la misma frase que el cierre de Quirófano. Contra el Supabase local y con datos ficticios.
 *
 * Capturas para Ángel: CAPTURAS_PETICION=<carpeta> deja, a 390 y a 1280 px, `salida-opciones`, `salida-razon`, `salida-resumen`,
 * `salida-ficha`, `ingreso-razon` e `ingreso-resumen`.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const razon = (page: Page) => embudo(page).getByLabel("Razón del médico de base");
const OPCION = "Por petición del médico de base";
const FRASE = `${OPCION}: Vigilar el colgajo`;
const irAlResumen = (page: Page) => embudo(page).getByRole("button", { name: "Ir al resumen" });

/** El ingreso de quien llega ya operado, hasta «¿Por qué queda en evolución?». */
async function hastaElMotivo(page: Page) {
  const s = await sembrarCensoIngreso();
  const cx = await prepararCirugia(s);
  await entrarComoResidente(page, s);
  await page.goto("/censo/ingresar?via=posquirurgico");
  await page.waitForLoadState("load");
  await opcion(page, new RegExp(cx.nombre)).click();
  await estudioDeImagen(page);
  await estudioDeImagen(page, "en_espera", "resultado");
  await embudo(page).locator('[data-cama="305-A"]').click();
  await expect(pregunta(page)).toHaveText("¿Fue cirugía mayor?");
  await opcion(page, /Sí, cirugía mayor/).click();
  await opcion(page, "Pedir Hb posquirúrgica").click();
  await expect(pregunta(page)).toHaveText("¿Pidieron algún laboratorio especial?");
  await opcion(page, /^Ninguno/).click();
  await opcion(page, /^En evolución/).click();
  await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?");
  return { s, cx };
}
/** Recupera el borrador desde el inicio; con `sinRazon`, uno que se guardó sin ella. */
async function continuarBorrador(page: Page, sinRazon = false) {
  await page.goto("/hoy");
  if (sinRazon)
    expect(
      await page.evaluate(() => {
        const clave = Object.keys(sessionStorage).find((k) => k.includes("gd:borradores:"))!;
        const antes = sessionStorage.getItem(clave)!;
        const despues = antes.replace(/"razonBase":"[^"]*"/, '"razonBase":"   "');
        sessionStorage.setItem(clave, despues);
        return antes !== despues;
      }),
    ).toBe(true);
  await page
    .getByRole("button", { name: "Continuar" })
    .or(page.getByRole("link", { name: "Continuar" }))
    .locator("visible=true")
    .first()
    .click();
}

for (const ancho of [390, 1280]) {
  const foto = async (page: Page, nombre: string, queVe: Locator) => {
    const carpeta = process.env.CAPTURAS_PETICION;
    if (!carpeta) return;
    mkdirSync(carpeta, { recursive: true });
    await page.waitForTimeout(900);
    await destapado(queVe);
    await page.screenshot({ path: `${carpeta}/${nombre}-${ancho}.png` });
  };

  test.describe(`${ancho} px`, () => {
    test.use({
      viewport: { width: ancho, height: ancho < 1024 ? 844 : 900 },
      // El teléfono, táctil: el campo sube sobre el teclado.
      hasTouch: ancho < 1024,
      isMobile: ancho < 1024,
    });

    test("salida del operado: no sigue sin la razón, y se guarda con ella", async ({ page }) => {
      const s = await sembrarCensoIngreso();
      const { estanciaId } = await pacienteEn(s, {
        nombre: `Paciente Prueba Peticion ${s.sufijo}`,
        cama: "206",
        operado: { sangradoMl: 80 },
      });
      await entrarComoResidente(page, s);
      await page.goto(`/censo/${estanciaId}/salida`);
      await opcion(page, /^En evolución/).click();
      await expect(opcion(page, OPCION)).toBeVisible();
      await foto(page, "salida-opciones", opcion(page, OPCION));
      await opcion(page, OPCION).click();
      await expect(pregunta(page)).toHaveText("¿Por qué lo pidió?");
      await expect(opcion(page, "Continuar")).toBeDisabled();
      await razon(page).fill("   ");
      await expect(opcion(page, "Continuar")).toBeDisabled();
      await razon(page).fill("Vigilar el colgajo");
      await foto(page, "salida-razon", razon(page));
      await opcion(page, "Continuar").click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await expect(actual(page).first()).toContainText("Vigilar el colgajo");
      await foto(page, "salida-resumen", actual(page).getByText("Vigilar el colgajo"));
      await opcion(page, "Guardar · En evolución").click();
      await expect
        .poll(async () => (await estancia(estanciaId))?.estado_motivo, { timeout: 20_000 })
        .toBe(FRASE);
      expect((await estancia(estanciaId))?.estado).toBe("en_evolucion");
      await page.goto(`/censo?paciente=${estanciaId}`);
      await expect(page.getByText(/Vigilar el colgajo/).first()).toBeVisible({ timeout: 20_000 });
      await foto(page, "salida-ficha", page.getByText(/Vigilar el colgajo/));
    });

    test("ingreso de quien llega ya operado: igual", async ({ page }) => {
      const { s, cx } = await hastaElMotivo(page);
      await opcion(page, OPCION).click();
      await expect(opcion(page, "Continuar")).toBeDisabled();
      // Sin tocarlo, el campo queda completo y libre del degradado del pie (20 px).
      await expect
        .poll(async () => {
          const campo = await razon(page).boundingBox();
          const pie = await embudo(page).locator("[data-pie]").boundingBox();
          return pie!.y - (campo!.y + campo!.height);
        })
        .toBeGreaterThanOrEqual(23);
      // El cursor ya está en el campo; en el teléfono, donde el teclado no lo tapa.
      await expect(razon(page)).toBeFocused();
      if (ancho < 1024) {
        const campo = await razon(page).boundingBox();
        expect(campo!.y).toBeGreaterThan(130);
        expect(campo!.y + campo!.height).toBeLessThanOrEqual(844 * 0.4 + 1);
      }
      await page.keyboard.type("Vigilar el colgajo");
      await expect(razon(page)).toHaveValue("Vigilar el colgajo");
      await foto(page, "ingreso-razon", razon(page));
      // Con «Atrás» y al recuperar el borrador sigue escrito, sin meter el cursor (ni abrir el teclado).
      const sinCursor = async () => {
        await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?", {
          timeout: 20_000,
        });
        await expect(razon(page)).toHaveValue("Vigilar el colgajo");
        await page.waitForTimeout(500);
        await expect(razon(page)).not.toBeFocused();
      };
      await opcion(page, "Continuar").click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await embudo(page).getByRole("button", { name: "Atrás", exact: true }).click();
      await sinCursor();
      await continuarBorrador(page);
      await sinCursor();
      await opcion(page, "Continuar").click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await expect(embudo(page).locator("#s-salida")).toContainText(FRASE);
      await foto(page, "ingreso-resumen", embudo(page).locator("#s-salida"));
      await opcion(page, "Ingresar al censo").click();
      await irAlCensoTrasIngresar(page);
      const e = (await estanciaDe(cx.nss, s.unidadId))!.estancias!.find((x) => !x.egreso_en)!;
      const quedo = await estancia(e.id);
      expect(quedo?.estado).toBe("en_evolucion");
      expect(quedo?.estado_motivo).toBe(FRASE);
    });

    test("ingreso: sin la razón no hay «Ir al resumen» ni se ingresa", async ({ page }) => {
      await hastaElMotivo(page);
      // Antes de elegirlo, y con cualquier otro motivo, el resumen se ofrece como siempre.
      await expect(irAlResumen(page)).toBeVisible();
      await opcion(page, OPCION).click();
      await expect(irAlResumen(page)).toHaveCount(0);
      await razon(page).pressSequentially("   ");
      await expect(irAlResumen(page)).toHaveCount(0);

      // Al escribirla reaparece: el campo no se mueve y el cursor sigue ahí. Al borrarla, se va.
      await page.waitForTimeout(600); // termina de subir sobre el teclado
      const antes = await razon(page).boundingBox();
      await page.keyboard.type("Vigilar");
      await expect(irAlResumen(page)).toBeVisible();
      await expect(razon(page)).toBeFocused();
      expect(await razon(page).boundingBox()).toEqual(antes);
      await page.keyboard.type(" el colgajo");
      await expect(razon(page)).toHaveValue("   Vigilar el colgajo");
      await foto(page, "ingreso-resumen-reaparece", razon(page));
      await razon(page).fill("");
      await expect(irAlResumen(page)).toHaveCount(0);

      // Con «Atrás» y al recuperar el borrador tampoco sale.
      await embudo(page).getByRole("button", { name: "Atrás", exact: true }).click();
      await expect(pregunta(page)).toHaveText("¿Cómo sigue?");
      await expect(irAlResumen(page)).toHaveCount(0);
      await opcion(page, /^En evolución/).click();
      await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?");
      await page.waitForTimeout(500); // el borrador se guarda con espera
      await continuarBorrador(page);
      await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?", { timeout: 20_000 });
      await expect(irAlResumen(page)).toHaveCount(0);

      // En el resumen con la razón, y borrada después al regresar.
      await razon(page).fill("Vigilar el colgajo");
      await irAlResumen(page).click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await expect(opcion(page, "Ingresar al censo")).toBeEnabled();
      // Un borrador que quedó en el resumen sin ella: la vuelve a preguntar y el resumen no deja ingresar.
      await continuarBorrador(page, true);
      await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?", { timeout: 20_000 });
      await expect(irAlResumen(page)).toHaveCount(0);
      await embudo(page).getByRole("button", { name: "Atrás", exact: true }).click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await expect(opcion(page, "Faltan datos obligatorios")).toBeDisabled();
      await embudo(page).locator("#s-salida").click();
      await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?");
      await razon(page).fill("Vigilar el colgajo");
      await opcion(page, "Continuar").click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await expect(opcion(page, "Ingresar al censo")).toBeEnabled();
      await embudo(page).getByRole("button", { name: "Atrás", exact: true }).click();
      await expect(pregunta(page)).toHaveText("¿Por qué queda en evolución?");
      await razon(page).fill("");
      await expect(irAlResumen(page)).toHaveCount(0);
      await expect(opcion(page, "Continuar")).toBeDisabled();
      // Otro motivo: como siempre.
      await opcion(page, "Se agravó").click();
      await expect(irAlResumen(page)).toBeVisible();
    });
  });
}
