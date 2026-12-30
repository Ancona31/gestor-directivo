import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Lo que se deshizo no queda como hecho en ninguna pantalla, y el aviso siempre dice de quién es y deja deshacer, también
// con letra grande (1386). Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_CIRCULO;
const LARGO =
  "Avisar a la hija que mañana traiga los estudios de la clínica y las radiografías anteriores";

async function piso() {
  const j = await sembrarJefatura();
  const d = (await dispositivoDe(j.servicioId, j.residente)).schema("app");
  const nombre = `Guadalupe Hernández Prueba ${randomUUID().slice(0, 4)}`;
  const { data, error } = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "izquierdo",
    p_cama: "301",
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (error) throw new Error(error.message);
  const estancia = (data as { estancia_id: string }).estancia_id;
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estancia}' and estado = 'abierto'`);
  const llamar = async (de: typeof d, f: string, args: object) => {
    const r = await de.rpc(f as never, args as never);
    if (r.error) throw new Error(`${f}: ${r.error.message}`);
    return r.data as never as Record<string, string>;
  };
  const pedir = async (tipo: string, texto?: string, datos?: object) => {
    const { id } = await llamar(d, "fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: tipo,
      p_descripcion: texto ?? null,
      ...(datos ? { p_datos: datos } : {}),
    });
    return id;
  };
  return { j, d, estancia, nombre, llamar, pedir };
}

async function entrar(
  browser: Browser,
  j: Jefatura,
  nombre: string,
  viewport: { width: number; height: number },
  letra?: string,
) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 600,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  if (letra)
    await ctx.addInitScript((l) => {
      const poner = () => document.documentElement?.style.setProperty("font-size", l);
      poner();
      document.addEventListener("DOMContentLoaded", poner);
    }, letra);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}
async function aPendientes(page: Page) {
  await page.goto("/pendientes");
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
}
async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}
/** Todo su texto está a la vista: ni cortado con puntos ni fuera de la pantalla. */
const seLeeCompleto = (page: Page, selector: string, texto: string) =>
  page
    .locator(selector)
    .filter({ hasText: texto })
    .first()
    .evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const t = r.getBoundingClientRect();
      const c = el.getBoundingClientRect();
      return (
        el.scrollWidth <= el.clientWidth + 1 &&
        t.right <= c.right + 1 &&
        t.bottom <= c.bottom + 2 &&
        t.left >= 0 &&
        t.right <= window.innerWidth
      );
    });

for (const [ancho, letra] of [
  [390, undefined],
  [390, "150%"],
  [320, "150%"],
] as const)
  test(`aviso y tarjeta a ${ancho} px${letra ? ` con letra al ${letra}` : ""}: se lee de quién es y «Deshacer» se puede tocar`, async ({
    browser,
  }) => {
    const p = await piso();
    await p.pedir("otro", LARGO);
    const page = await entrar(browser, p.j, p.j.residente, { width: ancho, height: 844 }, letra);
    await aPendientes(page);
    await expect(page.locator("[data-nombre-grupo]").filter({ hasText: p.nombre })).toBeVisible();
    expect(await seLeeCompleto(page, "[data-nombre-grupo]", p.nombre)).toBe(true);
    await foto(page, `aviso-${ancho}-${letra ? 150 : 100}-tarjeta`);
    await page.locator("[data-circulo]").first().click();
    const aviso = page.getByRole("status").filter({ hasText: "Resuelto" });
    await expect(aviso.locator("[data-de-quien]")).toHaveText(p.nombre);
    await page.waitForTimeout(500);
    expect(await seLeeCompleto(page, "[data-de-quien]", p.nombre)).toBe(true);
    await foto(page, `aviso-${ancho}-${letra ? 150 : 100}`);
    const deshacer = aviso.getByRole("button", { name: "Deshacer", exact: true });
    const evidencia = aviso.getByRole("button", { name: /^Agregar evidencia/ });
    const texto = (await aviso.locator("[data-mensaje]").boundingBox())!;
    for (const b of [deshacer, evidencia]) {
      const c = (await b.boundingBox())!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(ancho);
      expect(c.y).toBeGreaterThanOrEqual(texto.y + texto.height - 1);
    }
    await deshacer.click();
    await expect(page.locator('[data-situacion="pendiente"]')).toHaveCount(1);
    await page.context().close();
  });

test("con ratón, el círculo se ve de 36 px y recibe el clic en 44", async ({ browser }) => {
  const p = await piso();
  await p.pedir("otro", "Avisar al familiar");
  await p.pedir("otro", "Pedir su expediente");
  const page = await entrar(browser, p.j, p.j.residente, { width: 1280, height: 860 });
  await aPendientes(page);
  const primero = page.locator("[data-circulo]").first();
  const r = await primero.evaluate((el) => {
    const c = el.getBoundingClientRect();
    const m = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
    const es = (dx: number, dy: number) =>
      document.elementFromPoint(m.x + dx, m.y + dy)?.closest("[data-circulo]") === el;
    return {
      lado: [c.width, c.height],
      llega: [es(-21.5, 0), es(21.5, 0), es(0, -21.5), es(0, 21.5)],
    };
  });
  expect(r).toEqual({ lado: [36, 36], llega: [true, true, true, true] });
  // El de abajo sigue recibiendo lo suyo en todo su dibujo.
  expect(
    await page
      .locator("[data-circulo]")
      .nth(1)
      .evaluate((el) => {
        const c = el.getBoundingClientRect();
        return (
          document.elementFromPoint(c.x + c.width / 2, c.y + 1)?.closest("[data-circulo]") === el
        );
      }),
  ).toBe(true);
  await page.context().close();
});

test("un número deshecho no queda en el historial del pase, ni en el registro de la ficha, ni en lo asignado", async ({
  browser,
}) => {
  const p = await piso();
  const labs = await p.pedir("lab_especial", "Hb de control", { escrito: true, estudios: ["hb"] });
  await p.llamar(p.d, "fn_pendiente_solicitar", { p_pendiente: labs });
  const { bateria_id } = await p.llamar(p.d, "fn_capturar_bateria", {
    p_estancia: p.estancia,
    p_tomado_en: new Date().toISOString(),
    p_clave_idempotencia: randomUUID(),
    p_fijos: { hb: 6.5 },
    p_pendiente: labs,
  });
  const corregir = psql(
    `select id from public.pendientes where estancia_id = '${p.estancia}' and datos ? 'lab_grave' and estado = 'abierto'`,
  );
  // Asignado a la misma residente por su médico de base.
  const base = (await dispositivoDe(p.j.servicioId, p.j.medicos[0])).schema("app");
  await p.llamar(base, "fn_asignar_pendiente", {
    p_pendiente: corregir,
    p_para: psql(
      `select id from public.personal where servicio_id = '${p.j.servicioId}' and nombre_completo = '${p.j.residente}'`,
    ),
  });
  await p.llamar(p.d, "fn_deshacer_bateria", { p_bateria: bateria_id });

  const page = await entrar(browser, p.j, p.j.residente, { width: 1280, height: 860 });
  await page.goto("/hoy/pase");
  const panel = page.locator("[data-panel-historial]");
  const entrada = panel.locator('[data-entrada-historial="lab"]');
  await expect(entrada).toContainText("Se hizo y se deshizo", { timeout: 20_000 });
  await expect(panel).not.toContainText("6.5");
  await foto(page, "pase-se-deshizo");
  await entrada.click();
  const detalle = page.getByRole("dialog", { name: /Hb de control/ });
  await expect(detalle).toContainText("Se hizo y se deshizo");
  await expect(detalle).toContainText("Se deshizo");
  await expect(detalle).not.toContainText("6.5");
  await expect(detalle.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
  await foto(page, "pase-se-deshizo-detalle");

  await aPendientes(page);
  await page.locator("[data-plegados]").click();
  await page.waitForTimeout(350); // lo recién abierto espera 0.3 s
  const cerrado = page.locator(`[data-vigente="${corregir}"]`);
  await expect(cerrado).toHaveAttribute("data-situacion", "anulado");
  await expect(cerrado).toContainText("Se deshizo la captura: ese número ya no vale");
  await foto(page, "corregir-anulado");
  await page.context().close();
});

test("un PDF abierto se pone al día cuando otra persona deshace", async ({ browser }) => {
  const p = await piso();
  const id = await p.pedir("otro", "Avisar al familiar");
  await p.llamar(p.d, "fn_resolver_pendiente", { p_pendiente: id });
  const page = await entrar(browser, p.j, p.j.medicos[0], { width: 1280, height: 860 });
  let veces = 0;
  page.on("response", (r) => {
    if (r.url().includes("/api/pendientes-de-hoy/impreso") && r.ok()) veces++;
  });
  await aPendientes(page);
  await page.locator('[data-documento="compartir"]').click();
  await expect.poll(() => veces, { timeout: 30_000 }).toBe(1);
  await p.llamar(p.d, "fn_deshacer_pendiente", { p_pendiente: id, p_clave: randomUUID() });
  await expect.poll(() => veces, { timeout: 30_000 }).toBeGreaterThan(1);
  await page.context().close();
});
