import { expect, test, type Page } from "@playwright/test";
import {
  adelantarTareasDelMinuto,
  abrirCola,
  abrirSemana,
  arrastrarRaton,
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { rutaAparte } from "./apoyo/red";
import { haySupabase, ipDePrueba, POR_CAMBIOS, motivoSinSupabase } from "./apoyo/supabase";

/**
 * «Mi servicio» en computadora: pasar de semana o de mes pide solo esa semana o ese mes.
 *  1. No necesita la página (aquí no contesta) y la dirección, «atrás», «adelante» y recargar abren lo
 *     mismo que se veía.
 *  2. Lo que cambia otro en la semana a la que se pasó llega solo, sin regresar a la de antes.
 *  3. Al guardar tampoco se recarga: se relee la semana, la cola y los pendientes.
 *  4. Sin red, se queda donde estaba y lo dice.
 * Datos ficticios; todo es alrededor de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

let e: Escenario;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  e = await sembrarMiServicio();
});

const RUTA = /\/quirofano(\?|$)/;
const T = { timeout: 20_000 };
const dia = (page: Page, f: string) => page.locator(`[data-ms-dia='${f}']`);
const direccion = (page: Page) => new URL(page.url()).searchParams;

/** La página (no sus acciones) deja de contestar hasta `soltar`. */
async function sinPagina(page: Page) {
  let soltar!: () => void;
  const libre = new Promise<void>((r) => (soltar = r));
  await page.route(RUTA, async (ruta) => {
    const p = ruta.request();
    if (p.method() === "GET" && !p.isNavigationRequest() && !p.headers()["next-router-prefetch"])
      await libre;
    await ruta.continue();
  });
  return soltar;
}

test("semana y mes: no recarga la página; dirección, atrás, adelante y recargar", async ({
  page,
}) => {
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  const soltar = await sinPagina(page);
  await page.locator("[data-ms-siguiente]").click();
  await expect(dia(page, e.dia(7))).toBeVisible(T);
  await expect(chip(page, e.prog.ana)).toHaveCount(0);
  await expect.poll(() => direccion(page).get("fecha")).toBe(e.dia(7));
  // Dos toques seguidos avanzan dos.
  await page.locator("[data-ms-siguiente]").dblclick();
  await expect(dia(page, e.dia(21))).toBeVisible(T);
  await page.goBack();
  await expect(dia(page, e.dia(7))).toBeVisible(T);
  await page.goBack();
  await expect(chip(page, e.prog.ana)).toBeVisible(T);
  expect(direccion(page).get("fecha")).toBe(e.lunes);
  await page.goForward();
  await expect(dia(page, e.dia(7))).toBeVisible(T);
  expect(direccion(page).get("fecha")).toBe(e.dia(7));

  // El mes, y de un día suyo a su Día.
  await page.locator("button[data-ms-vista='mes']").click();
  await expect(page.locator(`[data-ms-mes-dia='${e.dia(7)}']`)).toBeVisible(T);
  await page.locator("[data-ms-siguiente]").click();
  await expect(page.locator(`[data-ms-mes-dia='${e.dia(7)}']`)).toHaveCount(0, T);
  await expect(page.locator("[data-ms-rejilla='mes']")).toBeVisible();
  await page.goBack();
  await expect(page.locator(`[data-ms-mes-dia='${e.dia(7)}']`)).toBeVisible(T);
  await page.locator(`[data-ms-mes-dia='${e.dia(8)}']`).click();
  await expect(page.locator("[data-ms-rejilla='dia']")).toBeVisible(T);
  expect(direccion(page).get("vista")).toBe("dia");
  expect(direccion(page).get("fecha")).toBe(e.dia(8));
  soltar();
  await page.reload();
  await expect(page.locator("[data-ms-rejilla='dia']")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(`[data-ms-turno^='${e.sala1}|${e.dia(8)}|']`).first()).toBeVisible();
});

test("«atrás» en el instante en que llega la semana abre la que dice la dirección", async ({
  page,
}) => {
  // El tablero oye el «atrás» antes que el router, como cuando la página termina de cargar en ese
  // orden; y se vuelve justo al cambiar la dirección, antes de pintar.
  await page.addInitScript((f) => {
    const w = window as unknown as { __primero: number; __volvio: boolean };
    w.__primero = 0;
    const agregar = window.addEventListener.bind(window) as (...a: unknown[]) => void;
    const esperan: unknown[][] = [];
    window.addEventListener = ((...a: unknown[]) => {
      if (a[0] !== "popstate" || w.__primero) return agregar(...a);
      if (!/vista/.test(String(a[1]))) return void esperan.push(a);
      w.__primero = 1;
      for (const otra of [a, ...esperan]) agregar(...otra);
    }) as typeof window.addEventListener;
    const poner = History.prototype.pushState;
    History.prototype.pushState = function (...a) {
      poner.apply(this, a);
      if (w.__volvio || !String(a[2]).includes(f)) return;
      w.__volvio = true;
      this.back();
    };
  }, e.dia(21));
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await sinPagina(page);
  await page.locator("[data-ms-siguiente]").click();
  await expect(dia(page, e.dia(7))).toBeVisible(T);
  await expect.poll(() => direccion(page).get("fecha")).toBe(e.dia(7));
  await page.locator("[data-ms-siguiente]").dblclick();
  await page.waitForFunction(() => (window as unknown as { __volvio: boolean }).__volvio);
  expect(await page.evaluate(() => (window as unknown as { __primero: number }).__primero)).toBe(1);
  // Que alcance a pintarse la semana que llegó: antes de eso aún se ve la correcta.
  await page.waitForTimeout(1_000);
  expect(direccion(page).get("fecha")).toBe(e.dia(7));
  await expect(dia(page, e.dia(7))).toBeVisible(T);
  await expect(dia(page, e.dia(21))).toHaveCount(0);
});

test("lo que cambia otro en la semana a la que se pasó llega solo", async ({ page }) => {
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await page.locator("[data-ms-siguiente]").click();
  await expect(dia(page, e.dia(7))).toBeVisible(T);
  const k = clave(e.sala1, e.dia(8), "matutino", 1);
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
    p_programacion: e.prog.rosa,
    p_version: null,
    p_sala: e.sala1,
    p_fecha: e.dia(8),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();
  await expect(
    page.locator(`[data-ms-turno='${k.split("|").slice(0, 3).join("|")}'] [data-ms-chip]`),
  ).toContainText("Rosa", { timeout: 30_000 });
  await expect(dia(page, e.dia(7))).toBeVisible();
  expect(direccion(page).get("fecha")).toBe(e.dia(7));
});

/**
 * La página tarda como en un teléfono (las lecturas que salen juntas se encuentran). Devuelve los
 * documentos enteros que se pidan desde aquí: no debe haber ninguno.
 */
async function lecturasLentas(page: Page): Promise<string[]> {
  const documentos: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) documentos.push(r.url());
  });
  await page.route(/\/quirofano|miServicioDeUnos/, async (ruta) => {
    if (!ruta.request().headers()["next-router-prefetch"])
      await new Promise((r) => setTimeout(r, 600));
    await ruta.continue();
  });
  // Los dos canales ya oyen antes de que otro cambie nada.
  await page.waitForTimeout(2_500);
  return documentos;
}

/** Otra persona programa al de Piso: lo avisan el canal de Piso y el de Quirófano. */
async function otroProgramaAlDePiso(esc: Escenario, fecha: string) {
  const jefe = await clienteJefe(esc.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: esc.piso,
    p_sala: esc.sala1,
    p_fecha: fecha,
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_codigos: {
      procedimiento_cie9: "79.35",
      procedimiento_texto: "RAFI de prueba",
      diagnostico_cie10: "S72.3",
      diagnostico_texto: "Fractura de prueba",
    },
  } as never);
  expect(error).toBeNull();
}

test("un cambio que avisan Piso y Quirófano a la vez no recarga la página, y el que llega en medio no se pierde", async ({
  page,
}) => {
  const esc = await sembrarMiServicio();
  adelantarTareasDelMinuto(esc);
  await entrarJefe(page, esc.j);
  await abrirSemana(page, esc);
  // La dirección cambia sin pasar por la página: es cuando Next puede no reconocer lo que relee.
  await page.locator("[data-ms-siguiente]").click();
  await expect(dia(page, esc.dia(7))).toBeVisible(T);
  await expect.poll(() => direccion(page).get("fecha")).toBe(esc.dia(7));
  const documentos = await lecturasLentas(page);
  const turno = (n: number) =>
    page.locator(`[data-ms-turno='${esc.sala1}|${esc.dia(n)}|matutino'] [data-ms-chip]`);
  const relee = page.waitForRequest(
    (r) =>
      // Con el registro de cambios, Quirófano lee solo a quien cambió.
      POR_CAMBIOS
        ? rutaAparte("miServicioDeUnos").test(r.url())
        : RUTA.test(r.url()) && r.method() === "GET" && !r.headers()["next-router-prefetch"],
    T,
  );
  await otroProgramaAlDePiso(esc, esc.dia(9));
  // Mientras se relee, alguien mueve otra.
  await relee;
  const jefe = await clienteJefe(esc.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
    p_programacion: esc.prog.rosa,
    p_version: null,
    p_sala: esc.sala1,
    p_fecha: esc.dia(8),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();
  // Antes de los 10 s en que un refresco sin aterrizar se da por perdido.
  await expect(turno(8)).toContainText("Rosa", { timeout: 9_000 });
  await expect(turno(9)).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  expect(documentos).toEqual([]);
  expect(direccion(page).get("fecha")).toBe(esc.dia(7));
});

test("mover, deshacer y programar: se relee el tablero, no la página", async ({ page }) => {
  // Sin avisos del canal: lo que se ve sale de lo que se relee aquí.
  await page.routeWebSocket(/\/realtime\//, () => undefined);
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await sinPagina(page);
  const turno = (k: string) => page.locator(`[data-ms-turno='${k}'] [data-ms-chip]`);
  const k = `${e.sala2}|${e.dia(2)}|matutino`;
  const a = await arrastrarRaton(page, chip(page, e.prog.jose), () =>
    page.locator(`[data-ms-soltar='espacio|${k}|1']`),
  );
  await a.soltar();
  await expect(turno(k)).toContainText("José", T);
  await page.locator("button[data-ms-deshacer]").click();
  await expect(turno(k)).toHaveCount(0, T);
  // Programar: sale de la cola.
  await page.locator(`[data-ms-libre='${k}|1']`).click();
  await page.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
  await expect(turno(k)).toContainText("María", T);
  await abrirCola(page, "externa");
  await expect(page.locator(`[data-ms-cola-item='${e.cx.pedro}']`)).toBeVisible();
  await expect(page.locator(`[data-ms-cola-item='${e.cx.maria}']`)).toHaveCount(0);
});

test("sin red: se queda donde estaba y lo dice", async ({ page }) => {
  await page.routeWebSocket(/\/realtime\//, () => undefined);
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  let corte = true;
  await page.route(RUTA, (ruta) =>
    corte && ruta.request().method() === "POST" ? ruta.abort() : ruta.continue(),
  );
  await page.locator("[data-ms-siguiente]").click();
  await expect(page.locator("[role='status'].vidrio")).toContainText(
    "No se pudo abrir esa semana",
    T,
  );
  await expect(chip(page, e.prog.ana)).toBeVisible();
  expect(direccion(page).get("fecha")).toBe(e.lunes);
  corte = false;
  await page.locator("[data-ms-siguiente]").click();
  await expect(dia(page, e.dia(7))).toBeVisible(T);
});
