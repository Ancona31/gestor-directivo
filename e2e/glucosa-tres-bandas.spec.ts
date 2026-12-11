import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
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

/**
 * s1 · Glucosa en tres bandas (Ángel, 9 dic; docs/estado/reportes/s1-glucosa-tres-bandas.md),
 * contra el Supabase local y con datos ficticios. De fábrica: < 60 hipoglucemia (rojo), 60–125
 * normal, 126–190 alerta (amarillo, no bloquea) y > 190 descontrol metabólico, no operable (rojo).
 *   - 86: normal en la ficha y en el pase (antes salía «baja» con el normal 100–180);
 *   - 150: amarilla en el mosaico de la ficha, en la tarjeta del pase y en la gráfica;
 *   - 195: roja y «no operable» en la ficha y en el pase.
 * Las tomas son relativas a «ahora»: nada depende de la hora del día.
 * Con CAPTURAS_S1=1 deja capturas en docs/capturas/s1-glucosa-tres-bandas/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_S1 === "1";
const RAIZ = resolve("docs/capturas/s1-glucosa-tres-bandas");
const HORA = 3_600_000;
const hace = (h: number) => new Date(Date.now() - h * HORA).toISOString();

interface Paciente {
  estanciaId: string;
  nombre: string;
}

interface Escenario {
  j: Jefatura;
  /** Glucosas 86 → 195 → 150: la última en alerta y las tres bandas en su gráfica. */
  alerta: Paciente;
  /** Una sola glucosa de 86. */
  normal: Paciente;
  /** Una sola glucosa de 195. */
  descontrol: Paciente;
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = async (
    nombre: string,
    cama: string,
    glucosas: [number, number][],
  ): Promise<Paciente> => {
    const ing = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "2F1956OR",
      p_diagnostico_cie10: "S72.0",
      p_diagnostico_texto: "Fractura de cuello femoral derecho",
      p_lado: "derecho",
      p_cama: cama,
      p_requiere_protocolo: false,
      p_comorbilidades: ["diabetes"],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_ingreso_en: hace(96),
    } as never);
    if (ing.error) throw new Error(`ingreso de ${nombre}: ${ing.error.message}`);
    const estanciaId = (ing.data as unknown as { estancia_id: string }).estancia_id;
    for (const [horas, glucosa] of glucosas) {
      const b = await d.schema("app").rpc("fn_capturar_bateria", {
        p_estancia: estanciaId,
        p_tomado_en: hace(horas),
        p_con_hora: true,
        p_clave_idempotencia: randomUUID(),
        p_fijos: { hb: 12.1, glucosa },
        p_otros: [],
      } as never);
      if (b.error) throw new Error(`batería de ${nombre}: ${b.error.message}`);
    }
    return { estanciaId, nombre };
  };
  return {
    j,
    alerta: await paciente(`Rosa Prueba Canul ${s}`, "401", [
      [50, 86],
      [30, 195],
      [6, 150],
    ]),
    normal: await paciente(`Luis Prueba Dzib ${s}`, "402", [[6, 86]]),
    descontrol: await paciente(`Ana Prueba Uc ${s}`, "403", [[6, 195]]),
  };
}

async function entrar(browser: Browser, j: Jefatura, ancho: number) {
  const tactil = ancho < 1000;
  const ctx: BrowserContext = await browser.newContext({
    viewport: { width: ancho, height: tactil ? 844 : 900 },
    hasTouch: tactil,
    isMobile: tactil,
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
  await page.waitForLoadState("load");
  return { ctx, page };
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** La ficha del paciente en «Estudios y laboratorios». */
async function fichaEstudios(page: Page, p: Paciente) {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page
    .getByRole("complementary", { name: p.nombre })
    .or(page.getByRole("region", { name: p.nombre, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  const r = f.getByRole("radio", { name: /^Estudios y laboratorios/ });
  await r.evaluate((x: HTMLInputElement) => x.click());
  await expect(r).toBeChecked();
  await expect(f.locator("[data-baterias]")).toBeVisible();
  return f;
}

async function tarjetaPase(page: Page, p: Paciente) {
  await page.goto(`/hoy/pase?paciente=${p.estanciaId}&filtro=todos`);
  const t = page.locator("[data-tarjeta-pase][data-actual]:visible");
  await expect(t).toHaveAttribute("data-tarjeta-pase", p.estanciaId, { timeout: 20_000 });
  return t;
}

const hoja = (page: Page) => page.getByRole("dialog", { name: "Histórico de laboratorios" });

for (const ancho of [390, 1440] as const) {
  test(`glucosa en tres bandas (${ancho} px): 86 normal, 150 amarilla, 195 roja y no operable`, async ({
    browser,
  }) => {
    const e = await escenario();
    const { ctx, page } = await entrar(browser, e.j, ancho);

    // ── Ficha ──────────────────────────────────────────────────────────────────
    // 86: sin color ni aviso (antes, «baja»).
    let f = await fichaEstudios(page, e.normal);
    let mosaico = f.locator('[data-mosaico-lab="glucosa"]');
    await expect(mosaico).toContainText("86");
    await expect(mosaico).not.toHaveAttribute("data-nivel", /.*/);
    await expect(f).not.toContainText(/hipoglucemia|Glucosa menor|Glucosa mayor/);

    // 195: roja y no operable.
    f = await fichaEstudios(page, e.descontrol);
    mosaico = f.locator('[data-mosaico-lab="glucosa"]');
    await expect(mosaico).toHaveAttribute("data-nivel", "rojo");
    await expect(f).toContainText("Glucosa mayor de 190: descontrol metabólico, no operable");

    // 150: amarilla, con su aviso de alerta (no de no operable).
    f = await fichaEstudios(page, e.alerta);
    mosaico = f.locator('[data-mosaico-lab="glucosa"]');
    await expect(mosaico).toContainText("150");
    await expect(mosaico).toHaveAttribute("data-nivel", "amarillo");
    await expect(f).toContainText("Glucosa mayor de 125: alerta");
    await expect(f).not.toContainText("no operable");
    await mosaico.scrollIntoViewIfNeeded();
    await captura(page, `01-ficha-${ancho}`);

    // ── Gráfica ────────────────────────────────────────────────────────────────
    await esperarHidratacion(mosaico);
    await mosaico.click();
    await expect(hoja(page).locator('[data-chip="glucosa"]')).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const grafica = hoja(page).locator('[data-grafica="glucosa"]');
    await expect(grafica).toBeVisible();
    await expect(grafica.locator("[data-banda]")).toHaveCount(1); // verde: 60–125
    await expect(grafica.locator("[data-banda-alerta]")).toHaveCount(1); // amarilla: hasta 190
    const niveles = await grafica
      .locator("[data-punto]")
      .evaluateAll((xs) => xs.map((x) => x.getAttribute("data-nivel")));
    expect(niveles).toEqual(["normal", "rojo", "alerta"]);
    await expect(hoja(page).locator("[data-ultimo]")).toHaveAttribute("data-nivel", "alerta");
    await hoja(page).locator('[data-punto="2"]').click();
    await expect(hoja(page).locator("[data-lectura-nivel]")).toHaveAttribute(
      "data-lectura-nivel",
      "alerta",
    );
    await captura(page, `02-grafica-${ancho}`);
    await hoja(page).getByRole("button", { name: "Cerrar" }).first().click();
    await expect(hoja(page)).toBeHidden();

    // ── Pase ───────────────────────────────────────────────────────────────────
    let lab = (await tarjetaPase(page, e.normal)).locator('[data-lab="glucosa"]');
    await expect(lab).toContainText("86");
    await expect(lab).not.toHaveAttribute("data-fuera", /.*/);
    await expect(lab).not.toHaveAttribute("data-alerta", /.*/);

    lab = (await tarjetaPase(page, e.descontrol)).locator('[data-lab="glucosa"]');
    await expect(lab).toHaveAttribute("data-fuera", "");
    await expect(lab).not.toHaveAttribute("data-alerta", /.*/);

    const t = await tarjetaPase(page, e.alerta);
    lab = t.locator('[data-lab="glucosa"]');
    await expect(lab).toContainText("150");
    await expect(lab).toHaveAttribute("data-alerta", "");
    await expect(lab).not.toHaveAttribute("data-fuera", /.*/);
    await captura(page, `03-pase-${ancho}`);
    await ctx.close();
  });
}
