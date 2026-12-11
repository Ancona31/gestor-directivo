import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Locator, type Page } from "@playwright/test";
import { crearEnlacePersona, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { prepararRecienIngresado, sembrarCensoIngreso } from "./apoyo/censo";

/**
 * Campos de fecha y hora en WebKit (iPhone y plegable abierto): defecto visto en un iPhone
 * plegable, «Corregir laboratorio» en oscuro, donde la fecha se metía bajo la hora y la hora se
 * salía del diálogo. En iOS/WebKit los <input type="date|time"> tienen un ancho mínimo propio y
 * no se encogen dentro de una rejilla. Se comprueba por geometría (getBoundingClientRect) que:
 *   - ningún campo se encima con otro;
 *   - todos quedan dentro del panel del diálogo y nada desborda a lo ancho.
 * Lo cubren el diálogo de corrección y la batería («Otra fecha» con hora opcional).
 *
 * El WebKit de Playwright en Linux no trae el ancho mínimo propio que iOS da a estos campos, así
 * que aquí se modela: una hoja inyectada les fija un min-width de 12rem con especificidad cero y
 * sin capa (gana a las utilidades de Tailwind, que van en capas; es más estricto que la hoja del
 * navegador de iOS, que pierde contra cualquier estilo del autor). Sin la corrección, la hora de
 * 7.5rem de «Corregir laboratorio» se desborda igual que en el iPhone.
 * Capturas en docs/capturas/f1-labs-bateria/ solo con CAPTURAS_BATERIA=1 (CAPTURAS_SUFIJO
 * distingue «antes» y «despues»).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.skip(process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_BATERIA === "1";
const SUFIJO = process.env.CAPTURAS_SUFIJO ?? "despues";
const RAIZ = resolve(process.env.CAPTURAS_DIR ?? "docs/capturas/f1-labs-bateria");

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}-${SUFIJO}.png` });
}

type Caja = { x: number; y: number; ancho: number; alto: number };
const caja = async (l: Locator): Promise<Caja> =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, ancho: r.width, alto: r.height };
  });
const seEnciman = (a: Caja, b: Caja) =>
  a.x < b.x + b.ancho - 0.5 &&
  b.x < a.x + a.ancho - 0.5 &&
  a.y < b.y + b.alto - 0.5 &&
  b.y < a.y + a.alto - 0.5;

/** Ancho mínimo propio de los campos de fecha y hora en iOS (ver arriba). */
const MINIMO_IOS =
  ':where(input[type="date"], input[type="time"], input[type="datetime-local"]) { min-width: 12rem; }';

/**
 * Espera a que el diálogo termine de entrar (lo anima JavaScript, no CSS): el panel opaco del
 * todo y su caja quieta entre dos lecturas. Las medidas y las capturas, en reposo.
 */
async function quieto(dialogo: Locator) {
  const panel = dialogo.locator("header").first().locator("xpath=..");
  let antes = "";
  await expect
    .poll(
      async () => {
        const ahora = await panel.evaluate((e) => {
          let opacidad = 1;
          for (let x: Element | null = e; x; x = x.parentElement)
            opacidad *= Number(getComputedStyle(x).opacity);
          const r = e.getBoundingClientRect();
          return `${opacidad.toFixed(3)} ${r.x.toFixed(1)} ${r.y.toFixed(1)} ${r.width.toFixed(1)}`;
        });
        const listo = ahora === antes && ahora.startsWith("1.000 ");
        antes = ahora;
        return listo;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

/** Los campos no se enciman entre sí, caben en el panel y nada desborda a lo ancho. */
async function sinChoques(dialogo: Locator, campos: Locator[]) {
  // El panel es el padre del encabezado; el cuerpo desplazable es el que tiene overflow-y.
  const panel = dialogo.locator("header").first().locator("xpath=..");
  const p = await caja(panel);
  const cajas = await Promise.all(campos.map(caja));
  for (const [i, c] of cajas.entries()) {
    expect(c.ancho, `campo ${i} sin ancho`).toBeGreaterThan(0);
    expect(
      c.x,
      `campo ${i} se sale por la izquierda: ${JSON.stringify({ c, p })}`,
    ).toBeGreaterThanOrEqual(p.x - 0.5);
    expect(
      c.x + c.ancho,
      `campo ${i} se sale por la derecha: ${JSON.stringify({ c, p })}`,
    ).toBeLessThanOrEqual(p.x + p.ancho + 0.5);
    for (const [j, d] of cajas.entries())
      if (j > i)
        expect(seEnciman(c, d), `campos ${i} y ${j} se enciman: ${JSON.stringify({ c, d })}`).toBe(
          false,
        );
  }
  // Contenedores (no los propios campos, cuyo texto largo se recorta dentro) que desbordan a lo
  // ancho: el diálogo tendría desplazamiento lateral o cortaría un campo.
  const desbordes = await panel.evaluate((e) =>
    [e, ...Array.from(e.querySelectorAll<HTMLElement>("*"))]
      .filter((x) => !["INPUT", "TEXTAREA", "SELECT"].includes(x.tagName))
      .filter(
        (x) =>
          x.scrollWidth > x.clientWidth + 1 &&
          getComputedStyle(x).overflowX !== "visible" &&
          getComputedStyle(x).textOverflow !== "ellipsis",
      )
      .map(
        (x) =>
          `${x.tagName}.${x.className.toString().slice(0, 60)} ${x.scrollWidth}>${x.clientWidth}`,
      ),
  );
  expect(desbordes, "algo desborda a lo ancho dentro del diálogo").toEqual([]);
}

const ANCHOS = [
  { nombre: "iphone-390", viewport: { width: 390, height: 844 } },
  { nombre: "plegable-720", viewport: { width: 720, height: 860 } },
] as const;

for (const tema of ["dark", "light"] as const)
  for (const a of ANCHOS)
    test(`fecha y hora no se enciman ni salen del diálogo (WebKit, ${a.nombre}, ${tema === "dark" ? "oscuro" : "claro"})`, async ({
      baseURL,
    }) => {
      const navegador = await webkit.launch({ executablePath: webkit.executablePath() });
      try {
        const s = await sembrarCensoIngreso();
        const { estanciaId } = await prepararRecienIngresado(s);
        const ctx = await navegador.newContext({
          ...devices["iPhone 13"],
          viewport: a.viewport,
          locale: "es-MX",
          timezoneId: "America/Merida",
          baseURL,
          colorScheme: tema,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
        await ctx.addInitScript((css: string) => {
          document.addEventListener("DOMContentLoaded", () => {
            const hoja = document.createElement("style");
            hoja.dataset.simulaIos = "";
            hoja.textContent = css;
            document.head.append(hoja);
          });
        }, MINIMO_IOS);
        const page = await ctx.newPage();
        await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
        await expect(page).toHaveURL(/\/(hoy|proteger)$/, { timeout: 20_000 });
        await page.waitForLoadState("load");
        if (/\/proteger$/.test(page.url())) {
          await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
          await page.getByLabel("PIN nuevo").fill("583920");
          await page.getByLabel("Escríbelo otra vez").fill("583920");
          await page.getByRole("button", { name: "Guardar PIN" }).click();
          await expect(page).toHaveURL(/\/hoy$/);
          await page.waitForLoadState("load");
        }
        const nombre = `Paciente Prueba Protocolo ${s.sufijo}`;
        await page.goto(`/censo?paciente=${estanciaId}`);
        await page.waitForLoadState("load");
        const f = page
          .getByRole("complementary", { name: nombre })
          .or(page.getByRole("region", { name: nombre, exact: true }));
        await expect(f).toBeVisible({ timeout: 20_000 });
        const r = f.getByRole("radio", { name: /^Estudios y laboratorios/ });
        await r.evaluate((x: HTMLInputElement) => x.click());
        await expect(f.locator("[data-baterias]")).toBeVisible();
        const sufijo = `${a.nombre}-${tema === "dark" ? "oscuro" : "claro"}`;

        // 1) La batería: «Otra fecha» (día) y la hora opcional, en el mismo diálogo.
        await f.getByRole("button", { name: "Capturar laboratorios" }).click();
        const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
        await expect(modal).toBeVisible();
        await modal.getByRole("radio", { name: "Otra fecha", exact: true }).click();
        const dia = modal.locator("input[data-bateria-dia]");
        await expect(dia).toBeVisible();
        expect(await page.locator("style[data-simula-ios]").count(), "modelo de iOS activo").toBe(
          1,
        );
        const ayer = new Date(Date.now() - 864e5).toLocaleDateString("en-CA", {
          timeZone: "America/Merida",
        });
        await dia.fill(ayer);
        await modal.getByRole("button", { name: "Agregar hora" }).click();
        const horaBateria = modal.getByLabel("Hora de la toma (opcional)");
        await horaBateria.fill("08:00");
        await modal.getByRole("button", { name: "Agregar otro" }).click();
        await modal.getByLabel("Nombre del laboratorio").fill("Troponina I");
        await modal.getByLabel("Valor").fill("0.02");
        await modal.getByLabel("Unidad").fill("ng/mL");
        await quieto(modal);
        await captura(page, `13-bateria-otra-fecha-${sufijo}`);
        await sinChoques(modal, [dia, horaBateria]);
        await modal.getByRole("button", { name: "Guardar" }).click();
        await expect(modal).toBeHidden({ timeout: 30_000 });

        // 2) «Corregir laboratorio»: Valor/Unidad arriba, Fecha de la toma y Hora abajo.
        await f.getByRole("button", { name: /^Troponina I: 0\.02 ng\/mL/ }).click();
        const corregir = page.getByRole("dialog", { name: "Corregir laboratorio" });
        await expect(corregir).toBeVisible();
        const campos = [
          corregir.getByRole("textbox", { name: "Valor" }),
          corregir.getByLabel("Unidad", { exact: true }),
          corregir.getByLabel("Fecha de la toma"),
          corregir.getByLabel("Hora", { exact: true }),
        ];
        await expect(campos[3]).toHaveValue("08:00");
        await quieto(corregir);
        await captura(page, `14-corregir-lab-${sufijo}`);
        await sinChoques(corregir, campos);
        await ctx.close();
      } finally {
        await navegador.close();
      }
    });
