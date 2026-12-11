import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * t1 · La cama escrita admite hasta 8 caracteres (0500). Las más anchas posibles («WWWWWWWW») y
 * las de siempre («AISLADO3») caben enteras en el recuadro azul de la cama: tarjeta del censo en
 * teléfono, tabla en computadora, ficha y pase de visita. Al escribir otra cama, el campo no deja
 * pasar de 8 y lo dice («8/8»). Datos ficticios; nada depende de la hora.
 * Con CAPTURAS_T1=1 deja capturas en docs/capturas/t1-pase-colisiones/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_T1 === "1";
const RAIZ = resolve("docs/capturas/t1-pase-colisiones");
const CAMAS = ["WWWWWWWW", "AISLADO3"] as const;

async function escenario() {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = Math.random().toString(16).slice(2, 6);
  const ids: string[] = [];
  for (const [i, cama] of CAMAS.entries()) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Cama${i} ${s}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S82.6",
      p_diagnostico_texto: "Fractura de tobillo, Weber B",
      p_lado: "izquierdo",
      p_cama: cama,
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    ids.push((data as { estancia_id: string }).estancia_id);
  }
  return { j, ids };
}

async function entrar(browser: Browser, j: Jefatura, telefono: boolean): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: telefono,
    isMobile: telefono,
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
  return page;
}

/** Cada texto de cama visible con estas camas: entero (sin «…») y dentro de su recuadro. */
async function camasEnteras(page: Page, donde: string, minimo = 1) {
  await expect(page.locator("[data-texto-cama]:visible").first()).toBeVisible({ timeout: 20_000 });
  const r = await page.evaluate(
    (camas) => {
      const vistos = [...document.querySelectorAll<HTMLElement>("[data-texto-cama]")].filter(
        (x) => x.getClientRects().length > 0 && camas.includes((x.textContent ?? "").trim()),
      );
      return {
        vistos: vistos.length,
        cortados: vistos
          .filter((x) => {
            const caja = x.closest("[data-caja-cama]") ?? x.parentElement!;
            const a = x.getBoundingClientRect();
            const b = caja.getBoundingClientRect();
            return (
              x.scrollWidth > x.clientWidth + 1 || a.left < b.left - 0.5 || a.right > b.right + 0.5
            );
          })
          .map(
            (x) => `${x.textContent} (${x.dataset.textoCama}) ${x.scrollWidth}>${x.clientWidth}`,
          ),
        anchoPagina: document.scrollingElement!.scrollWidth <= window.innerWidth + 1,
      };
    },
    CAMAS as unknown as string[],
  );
  expect(r.vistos, `${donde}: camas a la vista`).toBeGreaterThanOrEqual(minimo);
  expect(r.cortados, `${donde}: ninguna cama cortada`).toEqual([]);
  expect(r.anchoPagina, `${donde}: nada se sale a lo ancho`).toBe(true);
}

async function capturar(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test("390: «WWWWWWWW» y «AISLADO3» caben en el censo, la ficha y el pase", async ({ browser }) => {
  const { j, ids } = await escenario();
  const page = await entrar(browser, j, true);

  await page.goto("/censo");
  await camasEnteras(page, "censo en teléfono", 2);
  await capturar(page, "cama-censo-390");

  await page.goto(`/censo/${ids[0]}`);
  await camasEnteras(page, "ficha en teléfono");
  await capturar(page, "cama-ficha-390");

  await page.goto(`/hoy/pase?paciente=${ids[0]}&filtro=todos`);
  await expect(page.locator("[data-tarjeta-pase][data-actual]:visible")).toHaveAttribute(
    "data-tarjeta-pase",
    ids[0],
    { timeout: 20_000 },
  );
  await camasEnteras(page, "pase en teléfono");
  await capturar(page, "cama-pase-390");
  await page.context().close();
});

test("1440: caben en la tabla del censo y la ficha", async ({ browser }) => {
  const { j, ids } = await escenario();
  const page = await entrar(browser, j, false);
  await page.goto("/censo");
  await camasEnteras(page, "tabla del censo", 2);
  await capturar(page, "cama-censo-1440");
  await page.goto(`/censo/${ids[1]}`);
  await camasEnteras(page, "ficha en computadora");
  await page.context().close();
});

test("cambio de cama: el campo no pasa de 8 y lo dice", async ({ browser }) => {
  const { j, ids } = await escenario();
  const page = await entrar(browser, j, true);
  await page.goto(`/censo/${ids[1]}/cama`);
  await page.waitForLoadState("load");
  const paso = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  await expect(paso.locator("[data-pregunta]")).toHaveText("¿A qué cama?", { timeout: 20_000 });
  await paso.getByRole("button", { name: "Otra", exact: true }).click();
  await expect(paso.locator("[data-pregunta]")).toHaveText("¿Qué cama?");
  const campo = paso.locator("[data-campo=c_txt]");
  await campo.pressSequentially("aislado de tercer piso");
  await expect(campo).toHaveValue("aislado ");
  await expect(paso.locator("[data-contador=c_txt]")).toContainText("8/8");
  await campo.fill("");
  await campo.pressSequentially("aisl3");
  await expect(paso.locator("[data-contador=c_txt]")).toContainText("5/8");
  await capturar(page, "cama-contador-390");
  await page.context().close();
});
