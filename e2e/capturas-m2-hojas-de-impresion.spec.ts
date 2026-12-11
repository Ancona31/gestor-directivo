import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Capturas de las 8 hojas de «Imprimir» ordenadas (m2, modales ordenados): los siete formatos de
// la ficha y «Imprimir censo», en iPad horizontal (1180 × 820) y teléfono (375), claro y oscuro.
// Mide además si la columna de captura cabe sin deslizar en el iPad y que nada desborde a lo
// ancho. Datos ficticios. Solo corre con CAPTURAS_M2=<carpeta>.
test.skip(!haySupabase, motivoSinSupabase);
test.skip(!process.env.CAPTURAS_M2, "Solo con CAPTURAS_M2=<carpeta>");
test.describe.configure({ timeout: 600_000 });

const RAIZ = resolve(process.env.CAPTURAS_M2 ?? "docs/capturas/m2-hojas-de-impresion");
const FORMATOS = [
  ["estudios", "Laboratorio y rayos X"],
  ["transfusion", "Hemoderivados"],
  ["hoja_quirurgica", "Hoja quirúrgica"],
  ["referencia", "4-30-8"],
  ["servicios", "4-30-200"],
  ["consentimiento", "Consentimiento"],
  ["material", "Vale de material"],
] as const;
const PANTALLAS = [
  { n: "ipad", w: 1180, h: 820 },
  { n: "375", w: 375, h: 812 },
] as const;

async function preparar(nombre: string) {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_cama: "312",
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, estanciaId: (data as { estancia_id: string }).estancia_id };
}

async function entrar(browser: Browser, j: Jefatura, w: number, h: number, tema: "light" | "dark") {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    colorScheme: tema,
    hasTouch: w < 640,
    isMobile: w < 640,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  return { ctx, page };
}

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

/** Cuánto le sobra a la columna de captura (px que hay que deslizar) y si algo se sale a lo ancho. */
async function medir(hoja: Locator, selector: string) {
  return hoja.locator(selector).evaluate((el) => {
    const dialogo = el.closest("dialog")!;
    const cuerpo = dialogo.querySelector(".overflow-y-auto") as HTMLElement | null;
    const anchos = [...el.querySelectorAll("*")].filter((x) => {
      const r = x.getBoundingClientRect();
      const c = el.getBoundingClientRect();
      return r.width > 0 && (r.right > c.right + 1 || r.left < c.left - 1);
    }).length;
    return {
      columnaSobra: el.scrollHeight - el.clientHeight,
      cuerpoSobra: cuerpo ? cuerpo.scrollHeight - cuerpo.clientHeight : null,
      seSalen: anchos,
      pagina: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test("las 8 hojas de imprimir, ordenadas", async ({ browser }) => {
  const nombre = "Paciente Prueba Hojas Ordenadas";
  const { j, estanciaId } = await preparar(nombre);
  const medidas: Record<string, unknown> = {};
  for (const p of PANTALLAS)
    for (const tema of ["light", "dark"] as const) {
      const t = tema === "light" ? "claro" : "oscuro";
      const { ctx, page } = await entrar(browser, j, p.w, p.h, tema);
      for (const [clave, nombreFormato] of FORMATOS) {
        const f = await ficha(page, estanciaId, nombre);
        // «Más» se recuerda abierta en el aparato (u1): solo se toca si está plegada.
        const mas = f.getByRole("button", { name: /^Más/ });
        if ((await mas.getAttribute("aria-expanded")) !== "true") await mas.click();
        await f.getByRole("button", { name: /^Formatos/ }).click();
        const lista = page.getByRole("dialog", { name: "Formatos" });
        await lista.getByRole("button", { name: new RegExp(`^${nombreFormato}`) }).click();
        const hoja = page.getByRole("dialog", { name: `Imprimir · ${nombreFormato}` });
        await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
          "aria-busy",
          "true",
          { timeout: 45_000 },
        );
        await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled();
        medidas[`${clave}-${p.n}-${t}`] = await medir(hoja, "[data-captura-formato]");
        await foto(page, `${clave}-${p.n}-${t}`);
        // Estados que la maqueta enseña abiertos.
        // M2_ANTES=1: medir la versión anterior (sin los renglones nuevos), solo para comparar.
        if (tema === "light" && !process.env.M2_ANTES) {
          if (clave === "referencia") {
            await hoja.locator('[data-renglon="motivo"] > button').click();
            await foto(page, `${clave}-${p.n}-${t}-motivo-abierto`);
          }
          if (clave === "transfusion") {
            await hoja
              .getByRole("switch", { name: "Transfusiones previas" })
              .click({ force: true });
            await expect(hoja.getByLabel("¿Reacciones postransfusionales?")).toBeVisible();
            await hoja.getByLabel("¿Reacciones postransfusionales?").scrollIntoViewIfNeeded();
            await foto(page, `${clave}-${p.n}-${t}-previas-si`);
          }
          if (clave === "estudios") {
            await hoja.locator('[data-renglon="region"] > button').click();
            await hoja.getByRole("checkbox", { name: "Tórax PA" }).click();
            await hoja.locator('[data-renglon="region"] > button').click();
            await hoja.getByRole("group", { name: "Proyecciones" }).scrollIntoViewIfNeeded();
            await foto(page, `${clave}-${p.n}-${t}-con-rayos`);
          }
          if (p.n === "375") {
            await hoja.locator("[data-captura-formato]").evaluate((el) => {
              el.closest(".overflow-y-auto")?.scrollTo({ top: 99999 });
            });
            await foto(page, `${clave}-${p.n}-${t}-abajo`);
          }
        }
        await hoja.getByRole("button", { name: "Cerrar sin imprimir" }).click();
        await expect(hoja).toBeHidden();
      }
      // Imprimir censo.
      await page.goto("/censo");
      const disparador =
        p.w < 640
          ? page.getByRole("button", { name: "Opciones del censo" })
          : page.getByRole("button", { name: "Imprimir censo" });
      await esperarHidratacion(disparador);
      await disparador.click();
      if (p.w < 640) await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
      const modal = page.getByRole("dialog", { name: "Imprimir censo" });
      await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
        timeout: 45_000,
      });
      medidas[`censo-${p.n}-${t}`] = await medir(modal, "[data-vista-previa] + div");
      await foto(page, `censo-${p.n}-${t}`);
      if (p.n === "375" && tema === "light" && !process.env.M2_ANTES) {
        await modal.locator('[data-interruptor-impreso="anexo"]').scrollIntoViewIfNeeded();
        await foto(page, `censo-${p.n}-${t}-abajo`);
      }
      await ctx.close();
    }
  writeFileSync(`${RAIZ}/medidas.json`, JSON.stringify(medidas, null, 2));
});
