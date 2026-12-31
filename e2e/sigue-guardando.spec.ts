import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { entrarJefe } from "./apoyo/mi-servicio-bloques";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * «Sigue guardando. No cierres la app.»: solo cuando un guardado pasa de 5 s, sin toques, y se quita
 * solo. Con capturas si se pide (CAPTURAS_SIGUE). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const AVISO = "[data-sigue-guardando]";
const TEXTO = "Sigue guardando. No cierres la app.";

async function capturar(page: Page, nombre: string) {
  const raiz = process.env.CAPTURAS_SIGUE;
  if (!raiz) return;
  mkdirSync(raiz, { recursive: true });
  await page.screenshot({ path: `${raiz}/${nombre}.png` });
}

/** Cada guardado que trae `con` tarda `ms` en salir. */
const demorar = (page: Page, con: string, ms: number) =>
  page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (esAccion(r) && r.postData()?.includes(con)) await new Promise((ok) => setTimeout(ok, ms));
    await ruta.fallback().catch(() => {});
  });

/** ¿Salió alguna vez, aunque fuera un instante? */
async function vigilar(page: Page) {
  await page.evaluate((aviso) => {
    const w = window as unknown as { salio: boolean };
    w.salio = false;
    new MutationObserver(() => (w.salio ||= !!document.querySelector(aviso))).observe(document, {
      childList: true,
      subtree: true,
    });
  }, AVISO);
  return () => page.evaluate(() => (window as unknown as { salio: boolean }).salio);
}

/** Los botones y campos que se pueden tocar y el aviso tapa, aunque sea un poco. */
const tapados = (page: Page) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)!;
    const a = el.getBoundingClientRect();
    if (getComputedStyle(el).visibility !== "visible") return ["(escondido)"];
    return [
      ...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]'),
    ]
      .filter((x) => {
        if (x.matches(':disabled, [aria-disabled="true"]')) return false;
        const b = x.getBoundingClientRect();
        if (!b.width || !b.height) return false;
        if (!(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))
          return false;
        // Lo de la página, con una hoja encima, no se puede tocar.
        const hoja = el.closest("dialog");
        return !hoja || hoja.contains(x);
      })
      .map((x) => (x.getAttribute("aria-label") ?? x.textContent ?? "").trim().slice(0, 60));
  }, AVISO);

for (const [equipo, viewport] of [
  ["telefono", { width: 390, height: 844 }],
  ["computadora", { width: 1280, height: 800 }],
] as const)
  test.describe(equipo, () => {
    test.use({ viewport });

    test(`un guardado que tarda lo dice a los 5 s, no tapa botones y se quita solo (${equipo})`, async ({
      page,
    }) => {
      const s = await sembrarCensoIngreso();
      const nombre = `Paciente Prueba Sigue ${s.sufijo}`;
      const { estanciaId } = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 72 });
      await entrarComoResidente(page, s);
      await page.goto(`/censo?paciente=${estanciaId}`);
      const boton = tarjetaPaciente(page, nombre).getByRole("button", {
        name: "Agregar pendiente",
        exact: true,
      });
      await esperarHidratacion(boton);
      const salio = await vigilar(page);
      const agregar = async (texto: string) => {
        await boton.click();
        await agregarPendiente(page.getByRole("dialog", { name: "Agregar pendiente" }), { texto });
      };
      const cuantos = (texto: string) =>
        psql(`select count(*) from public.pendientes
               where estancia_id = '${estanciaId}' and descripcion = '${texto}'`);

      // Los de siempre, uno tras otro, y uno con red lenta: nunca sale.
      for (const texto of ["Normal uno", "Normal dos", "Normal tres"]) await agregar(texto);
      await demorar(page, "Con red lenta", 3_000);
      await agregar("Con red lenta");
      await expect.poll(() => cuantos("Con red lenta"), { timeout: 15_000 }).toBe("1");
      await page.waitForTimeout(1_000);
      expect(await salio()).toBe(false);

      await demorar(page, "Avisar al familiar", 9_000);
      const empezo = Date.now();
      await agregar("Avisar al familiar");
      const aviso = page.locator(AVISO);
      await expect(aviso).toHaveText(TEXTO, { timeout: 8_000 });
      expect(Date.now() - empezo).toBeGreaterThan(4_500);
      await expect(aviso).toHaveCount(1);
      await capturar(page, equipo);
      expect(await tapados(page)).toEqual([]);
      const caja = (await aviso.boundingBox())!;
      // Entero en la pantalla.
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.width).toBeLessThanOrEqual(viewport.width);

      await expect(aviso).toHaveCount(0, { timeout: 10_000 });
      expect(cuantos("Avisar al familiar")).toBe("1");
    });
  });

for (const [equipo, viewport] of [
  ["telefono", { width: 390, height: 844 }],
  ["telefono-chico", { width: 320, height: 568 }],
  ["computadora", { width: 1280, height: 800 }],
] as const)
  test(`nunca queda encima de un botón, y tocarlo no hace nada (${equipo})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Lugar ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: "205",
      ingresoHaceHoras: 72,
    });
    await entrarComoResidente(page, s);
    await page.goto(`/censo?paciente=${estanciaId}`);
    const boton = tarjetaPaciente(page, nombre).getByRole("button", {
      name: "Agregar pendiente",
      exact: true,
    });
    await esperarHidratacion(boton);
    await demorar(page, "Avisar al familiar", 60_000);
    const aviso = page.locator(AVISO);
    const bien = async (donde: string) => {
      await expect(aviso).toBeVisible({ timeout: 10_000 });
      // Al cambiar lo que se ve, busca otro lugar en menos de medio segundo.
      await expect.poll(() => tapados(page), { message: donde, timeout: 2_000 }).toEqual([]);
      await capturar(page, `${equipo}-${donde}`);
    };
    await boton.click();
    const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
    await agregarPendiente(hoja, { texto: "Avisar al familiar" });
    await bien("ficha");
    // Quieto, mira solo lo que tiene debajo: medir toda la pantalla cada vez ocupaba el procesador.
    const preguntas = await page.evaluate(async () => {
      let n = 0;
      const uno = document.elementFromPoint.bind(document);
      const pila = document.elementsFromPoint.bind(document);
      document.elementFromPoint = (x, y) => (n++, uno(x, y));
      document.elementsFromPoint = (x, y) => ((n += 10), pila(x, y));
      await new Promise((r) => setTimeout(r, 2_000));
      document.elementFromPoint = uno;
      document.elementsFromPoint = pila;
      return n;
    });
    expect(preguntas).toBeGreaterThan(0);
    expect(preguntas).toBeLessThanOrEqual(9 * 60);
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(600);
    await bien("ficha-abajo");
    await page.mouse.wheel(0, -2_000);
    await page.waitForTimeout(600);
    await boton.click();
    await expect(hoja).toBeVisible();
    await page.waitForTimeout(600);
    await bien("hoja");
    await page.keyboard.press("Escape");
    await expect(hoja).toBeHidden();

    await page
      .getByRole("link", { name: /^Egresar/ })
      .first()
      .click();
    await page
      .getByRole("button", { name: /^Defunción/ })
      .or(page.getByRole("radio", { name: /^Defunción/ }))
      .first()
      .click();
    await expect(page.getByText("Revisa y confirma").last()).toBeVisible();
    await page.waitForTimeout(600);
    await bien("defuncion");
    const c = (await aviso.boundingBox())!;
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
    await page.waitForTimeout(1_000);
    await expect(page.getByText("Revisa y confirma").last()).toBeVisible();
    expect(
      psql(
        `select count(*) from public.estancias where id = '${estanciaId}' and egreso_en is null`,
      ),
    ).toBe("1");
  });

test("también donde el botón ya gira, en Jefatura", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  await page.goto("/jefatura/turnos");
  const encender = page.getByRole("switch", { name: "Dar turnos" });
  await esperarHidratacion(encender);
  let demorado = false;
  await page.route("**/jefatura/turnos", async (ruta) => {
    if (esAccion(ruta.request()) && !demorado) {
      demorado = true;
      await new Promise((ok) => setTimeout(ok, 8_000));
    }
    await ruta.fallback().catch(() => {});
  });
  await encender.click();
  await expect(page.locator(AVISO)).toHaveText(TEXTO, { timeout: 8_000 });
  await expect(page.getByText("Turnos encendidos. Revisa días, horario y cupo.")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator(AVISO)).toHaveCount(0);
});
