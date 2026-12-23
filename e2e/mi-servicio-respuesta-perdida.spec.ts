import { expect, test, type Page } from "@playwright/test";
import {
  abrirSemana,
  arrastrarRaton,
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  espacio,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Mi servicio» cuando se corta la conexión (computadora y teléfono):
 *  1. Respuesta perdida: la base sí guardó y la respuesta no llegó. Se relee y dice lo que pasó de
 *     verdad («Movida», «Programada»), con su «Deshacer».
 *  2. Sin red: no afirma nada; el aviso se queda hasta que se revisa, y «Revisar» dice cómo quedó.
 *  3. Rechazo por versión: si ya quedó donde se pidió, lo dice; si otro la movió, pide revisarla.
 * Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Lo que dura el aviso más largo de los que se van solos (5 s), con margen. */
const MAS_QUE_UN_AVISO = 6_500;

type Modo =
  /** Todo pasa. */
  | "normal"
  /** Lo que se guarda llega a la base, pero su respuesta no vuelve; lo demás sí. */
  | "pierde"
  /** Igual, y desde ahí no hay red. */
  | "pierde-y-corta"
  /** Nada sale. */
  | "sin-red"
  /** La pantalla no se entera de lo que cambian otros (para llegar con la versión vieja). */
  | "atrasada";

async function red(page: Page) {
  const r = { modo: "normal" as Modo, guardados: 0 };
  await page.route(/\/quirofano(\?|$)/, async (ruta) => {
    const p = ruta.request();
    const esAccion = p.method() === "POST";
    const guarda = esAccion && /"lugar":/.test(p.postData() ?? "");
    if (r.modo === "normal") return ruta.continue();
    if (r.modo === "atrasada") return guarda ? ruta.continue() : ruta.abort();
    if (guarda && r.modo !== "sin-red") {
      r.modo = r.modo === "pierde" ? "normal" : "sin-red";
      await ruta.fetch();
      r.guardados++;
      return ruta.abort();
    }
    return r.modo === "sin-red" ? ruta.abort() : ruta.continue();
  });
  return r;
}

const aviso = (page: Page) => page.locator("[role='status'].vidrio");
const donde = (cx: string) =>
  psql(`select coalesce(string_agg(sala_id || '|' || fecha || '|' || turno || '|' || espacio, ','), '')
          from public.programaciones_quirofano where cirugia_id = '${uuid(cx)}' and liberada_en is null`);
const enLugar = (page: Page, k: string, texto: string) =>
  page.locator(`[data-ms-turno='${k.split("|").slice(0, 3).join("|")}'] [data-ms-chip]`, {
    hasText: texto,
  });

interface Pantalla {
  nombre: string;
  tamano: { width: number; height: number };
  abrir(page: Page, e: Escenario): Promise<void>;
  /** Lleva la de Rosa (martes, Sala 2) al miércoles, Sala 2 (u otro lugar). */
  mover(page: Page, e: Escenario, k: string): Promise<void>;
  programar(page: Page, e: Escenario, k: string): Promise<void>;
}

const PANTALLAS: Pantalla[] = [
  {
    nombre: "computadora",
    tamano: { width: 1440, height: 900 },
    abrir: abrirSemana,
    async mover(page, e, k) {
      const a = await arrastrarRaton(page, chip(page, e.prog.rosa), () => espacio(page, k));
      await expect(espacio(page, k)).toHaveAttribute("data-ms-encima", "ok");
      await a.soltar();
    },
    async programar(page, e, k) {
      await page.locator(`[data-ms-libre='${k}']`).click();
      await page.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
    },
  },
  {
    nombre: "teléfono",
    tamano: { width: 390, height: 844 },
    async abrir(page, e) {
      await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}`);
      await expect(page.locator(`[data-ms='telefono']`)).toBeVisible({ timeout: 30_000 });
      await expect(chip(page, e.prog.rosa)).toBeVisible();
    },
    async mover(page, e, k) {
      if (await aviso(page).isVisible()) await aviso(page).click({ position: { x: 20, y: 20 } });
      await expect(aviso(page)).toBeHidden();
      if (!(await page.locator("[data-ms-toma='mover']").isVisible())) {
        await chip(page, e.prog.rosa).click();
        await page.getByRole("dialog").getByRole("button", { name: "Mover" }).click();
      }
      await page.locator(`[data-ms-libre='${k}']`).click();
    },
    async programar(page, e, k) {
      await page.locator(`[data-ms-libre='${k}']`).click();
      const hoja = page.getByRole("dialog", { name: "¿A quién pones?" });
      await hoja.getByRole("tab", { name: /Externa/ }).click();
      await hoja.locator(`[data-ms-cola-item='${e.cx.maria}']`).click();
    },
  },
];

for (const p of PANTALLAS) {
  /**
   * `enVivo: false`: sin el canal de avisos (sin red tampoco llegan; y así la pantalla se queda con la
   * versión vieja cuando otro cambia algo). Mismo día (el teléfono ve uno a la vez): la Sala 1 del martes, vespertino.
   */
  const preparar = async (page: Page, { enVivo = true } = {}) => {
    if (!enVivo) await page.routeWebSocket(/\/realtime\//, () => undefined);
    const e = await sembrarMiServicio();
    await page.setViewportSize(p.tamano);
    await entrarJefe(page, e.j);
    const r = await red(page);
    await p.abrir(page, e);
    return { e, r, k: clave(e.sala1, e.dia(1), "vespertino", 1) };
  };

  test(`${p.nombre}: se pierde la respuesta y sí quedó: lo dice, con «Deshacer»`, async ({
    page,
  }) => {
    const { e, r, k } = await preparar(page);
    // Mover.
    const estaba = donde(e.cx.rosa);
    r.modo = "pierde";
    await p.mover(page, e, k);
    await expect(aviso(page)).toContainText("Movida", { timeout: 15_000 });
    await expect(aviso(page)).not.toContainText("No se pudo");
    expect(r.guardados).toBe(1);
    expect(donde(e.cx.rosa)).toBe(k);
    await expect(enLugar(page, k, "Rosa")).toBeVisible({ timeout: 20_000 });
    // El de la barra: el del aviso se quita solo a los 5 s.
    await page.locator("[data-ms-deshacer]").click();
    await expect.poll(() => donde(e.cx.rosa)).toBe(estaba);
    // Programar.
    await expect(aviso(page)).toContainText("Deshecho");
    r.modo = "pierde";
    await p.programar(page, e, k);
    await expect(aviso(page)).toContainText(/Programada|Listo/, { timeout: 15_000 });
    expect(r.guardados).toBe(2);
    expect(donde(e.cx.maria)).toBe(k);
    await expect(enLugar(page, k, "María")).toBeVisible({ timeout: 20_000 });
    // El de la barra: el del aviso se quita solo a los 5 s.
    await page.locator("[data-ms-deshacer]").click();
    await expect.poll(() => donde(e.cx.maria)).toBe("");
  });

  test(`${p.nombre}: sin red no afirma nada, el aviso se queda y «Revisar» dice cómo quedó`, async ({
    page,
  }) => {
    const { e, r, k } = await preparar(page, { enVivo: false });
    const estaba = donde(e.cx.rosa);
    // No salió: no se guardó.
    r.modo = "sin-red";
    await p.mover(page, e, k);
    await expect(aviso(page)).toContainText("Revisa si ya quedó", { timeout: 20_000 });
    await expect(aviso(page)).not.toContainText("No se pudo");
    await page.waitForTimeout(MAS_QUE_UN_AVISO);
    await expect(aviso(page)).toBeVisible();
    await expect(aviso(page)).toContainText("Revisa si ya quedó");
    r.modo = "normal";
    await aviso(page).getByRole("button", { name: "Revisar" }).click();
    await expect(aviso(page)).toContainText("No quedó guardado", { timeout: 20_000 });
    expect(donde(e.cx.rosa)).toBe(estaba);
    await page.waitForTimeout(MAS_QUE_UN_AVISO);
    await expect(aviso(page)).toBeVisible();
    // Se guardó y ahí se fue la red.
    r.modo = "pierde-y-corta";
    await p.mover(page, e, k);
    await expect(aviso(page)).toContainText("Revisa si ya quedó", { timeout: 20_000 });
    expect(donde(e.cx.rosa)).toBe(k);
    r.modo = "normal";
    await aviso(page).getByRole("button", { name: "Revisar" }).click();
    await expect(aviso(page)).toContainText("Movida", { timeout: 20_000 });
    await expect(enLugar(page, k, "Rosa")).toBeVisible({ timeout: 20_000 });
    // El de la barra: el del aviso se quita solo a los 5 s.
    await page.locator("[data-ms-deshacer]").click();
    await expect.poll(() => donde(e.cx.rosa)).toBe(estaba);
  });

  test(`${p.nombre}: rechazo por versión: dice si ya quedó o que otro la movió`, async ({
    page,
  }) => {
    const { e, r, k } = await preparar(page, { enVivo: false });
    const jefe = await clienteJefe(e.j);
    const otro = async (destino: string) => {
      const [sala, fecha, turno, esp] = destino.split("|");
      const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
        p_programacion: e.prog.rosa,
        p_version: null,
        p_sala: sala,
        p_fecha: fecha,
        p_turno: turno,
        p_espacio: Number(esp),
      } as never);
      expect(error).toBeNull();
    };
    // El primer intento sí se guardó y la pantalla no se enteró: el segundo lo rechaza la base.
    r.modo = "atrasada";
    await otro(k);
    const soloLee = page.waitForRequest((x) => /"lugar":/.test(x.postData() ?? ""));
    await p.mover(page, e, k);
    await soloLee;
    r.modo = "normal";
    await expect(aviso(page)).toContainText("Movida", { timeout: 20_000 });
    await expect(enLugar(page, k, "Rosa")).toBeVisible({ timeout: 20_000 });
    // Otro la llevó a otra parte.
    const k2 = clave(e.sala1, e.dia(1), "matutino", 1);
    const k3 = clave(e.sala2, e.dia(1), "matutino", 1);
    r.modo = "atrasada";
    await otro(k2);
    const pedido = page.waitForRequest((x) => /"lugar":/.test(x.postData() ?? ""));
    await p.mover(page, e, k3);
    await pedido;
    r.modo = "normal";
    await expect(aviso(page)).toContainText("Revisa si ya quedó", { timeout: 20_000 });
    await expect(aviso(page)).not.toContainText("No se pudo");
    expect(donde(e.cx.rosa)).toBe(k2);
    await expect(enLugar(page, k2, "Rosa")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(MAS_QUE_UN_AVISO);
    await expect(aviso(page)).toBeVisible();
  });
}
