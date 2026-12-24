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
 * «Mi servicio»: la cirugía aparece en su lugar al soltarla, marcada «Guardando», en computadora y
 * teléfono. Mientras la base no confirme no se levanta, no cuenta ni se imprime.
 *  1. Dos movimientos seguidos: los dos se ven al soltarlos y los dos quedan.
 *  2. Rechazo (el turno se llenó): regresa a su lugar con el motivo, y el aviso no se quita solo.
 *  3. Sin red: regresa, no afirma nada. Programar otra vez lo mismo manda la MISMA clave.
 *  4. Respuesta perdida: se queda en su lugar, una sola vez.
 *  5. Un aviso en vivo a medio guardar no la regresa ni la duplica.
 *  6. La semana vecina se abre de memoria, y nunca una vieja como si fuera la actual.
 * Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const MAS_QUE_UN_AVISO = 6_500;
const T = { timeout: 20_000 };
/** «Al soltarla»: sin esperar a nadie (la acción está detenida). */
const YA = { timeout: 1_500 };
type Modo = "normal" | "detiene" | "pierde" | "sin-red";

async function red(page: Page) {
  const r = { modo: "normal" as Modo, claves: [] as (string | null)[], soltar: () => {} };
  let espera = Promise.resolve();
  const detener = () => {
    r.modo = "detiene";
    espera = new Promise<void>((x) => {
      r.soltar = () => {
        r.modo = "normal";
        x();
      };
    });
  };
  await page.route(/\/quirofano(\?|$)/, async (ruta) => {
    const p = ruta.request();
    const cuerpo = p.postData() ?? "";
    const guarda = p.method() === "POST" && /"lugar":/.test(cuerpo);
    if (guarda) r.claves.push(/"clave":"([^"]+)"/.exec(cuerpo)?.[1] ?? null);
    if (r.modo === "sin-red") return ruta.abort();
    if (guarda && r.modo === "detiene") await espera;
    if (guarda && r.modo === "pierde") {
      r.modo = "normal";
      await ruta.fetch();
      return ruta.abort();
    }
    return ruta.continue();
  });
  return Object.assign(r, { detener });
}

const aviso = (page: Page) => page.locator("[role='status'].vidrio");
const guardando = (page: Page) => page.locator("[data-ms-guardando]");
const donde = (cx: string) =>
  psql(`select coalesce(string_agg(sala_id || '|' || fecha || '|' || turno || '|' || espacio, ','), '')
          from public.programaciones_quirofano where cirugia_id = '${uuid(cx)}' and liberada_en is null`);
const enTurno = (page: Page, k: string, texto: string) =>
  page.locator(`[data-ms-turno='${k.split("|").slice(0, 3).join("|")}'] [data-ms-chip]`, {
    hasText: texto,
  });
const deTexto = (page: Page, texto: string) => page.locator("[data-ms-chip]", { hasText: texto });

interface Pantalla {
  nombre: string;
  tamano: { width: number; height: number };
  abrir(page: Page, e: Escenario): Promise<void>;
  mover(page: Page, id: string, k: string): Promise<void>;
  programar(page: Page, e: Escenario, k: string): Promise<void>;
}

const quitarAviso = async (page: Page) => {
  if (await aviso(page).isVisible()) await aviso(page).click({ position: { x: 20, y: 20 } });
  await expect(aviso(page)).toBeHidden();
};

const PANTALLAS: Pantalla[] = [
  {
    nombre: "computadora",
    tamano: { width: 1440, height: 900 },
    abrir: abrirSemana,
    async mover(page, id, k) {
      const a = await arrastrarRaton(page, chip(page, id), () => espacio(page, k));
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
      await expect(page.locator("[data-ms='telefono']")).toBeVisible({ timeout: 30_000 });
      await expect(chip(page, e.prog.rosa)).toBeVisible();
    },
    async mover(page, id, k) {
      await quitarAviso(page);
      await chip(page, id).click();
      await page.getByRole("dialog").getByRole("button", { name: "Mover" }).click();
      await page.locator(`[data-ms-libre='${k}']`).click();
    },
    async programar(page, e, k) {
      await quitarAviso(page);
      await page.locator(`[data-ms-libre='${k}']`).click();
      const hoja = page.getByRole("dialog", { name: "¿A quién pones?" });
      await hoja.getByRole("tab", { name: /Externa/ }).click();
      await hoja.locator(`[data-ms-cola-item='${e.cx.maria}']`).click();
    },
  },
];

for (const p of PANTALLAS) {
  const preparar = async (page: Page, { enVivo = false } = {}) => {
    if (!enVivo) await page.routeWebSocket(/\/realtime\//, () => undefined);
    const e = await sembrarMiServicio();
    const jefe = await clienteJefe(e.j);
    /** Otra persona (u otro equipo) coloca una de la cola. */
    const otro = async (cx: string, k: string, duracion = 60) => {
      const [sala, fecha, turno, esp] = k.split("|");
      const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
        p_ref_tipo: "cirugia",
        p_ref_id: cx,
        p_sala: sala,
        p_fecha: fecha,
        p_turno: turno,
        p_espacio: Number(esp),
        p_duracion_min: duracion,
        p_clave: crypto.randomUUID(),
      } as never);
      expect(error).toBeNull();
    };
    await page.setViewportSize(p.tamano);
    await entrarJefe(page, e.j);
    const r = await red(page);
    await p.abrir(page, e);
    return { e, r, otro };
  };

  test(`${p.nombre}: dos movimientos seguidos se ven al soltarlos y los dos quedan`, async ({
    page,
  }) => {
    const { e, r } = await preparar(page);
    const k1 = clave(e.sala1, e.dia(1), "vespertino", 1);
    const k2 = clave(e.sala1, e.dia(1), "matutino", 1);
    r.detener();
    await p.mover(page, e.prog.rosa, k1);
    await expect(enTurno(page, k1, "Rosa")).toBeVisible(YA);
    await expect(enTurno(page, k1, "Rosa")).toContainText("Guardando");
    await expect(deTexto(page, "Rosa")).toHaveCount(1);
    // Aún no es: no se levanta ni abre su ficha.
    await expect(enTurno(page, k1, "Rosa")).not.toHaveAttribute("data-ms-arrastrable");
    await enTurno(page, k1, "Rosa").click();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    // La segunda, sin esperar a la primera.
    await p.programar(page, e, k2);
    await expect(enTurno(page, k2, "María")).toBeVisible(YA);
    await expect(guardando(page)).toHaveCount(2);
    expect(donde(e.cx.maria)).toBe("");
    r.soltar();
    await expect(guardando(page)).toHaveCount(0, T);
    await expect(enTurno(page, k1, "Rosa")).toHaveAttribute("data-ms-arrastrable", /^chip:/);
    await expect(enTurno(page, k2, "María")).toBeVisible();
    await expect(aviso(page)).not.toContainText(/No se pudo|Revisa/);
    expect(donde(e.cx.rosa)).toBe(k1);
    expect(donde(e.cx.maria)).toBe(k2);
  });

  test(`${p.nombre}: el turno se llenó: regresa a su lugar con el motivo, y el aviso se queda`, async ({
    page,
  }) => {
    const { e, r, otro } = await preparar(page);
    const estaba = donde(e.cx.rosa);
    const k = clave(e.sala1, e.dia(1), "vespertino", 1);
    // Alguien más lo ocupó entero y esta pantalla aún no lo sabe.
    r.detener();
    await p.mover(page, e.prog.rosa, k);
    await expect(enTurno(page, k, "Rosa")).toBeVisible(YA);
    await otro(e.cx.pedro, k, 300);
    r.soltar();
    await expect(enTurno(page, k, "Rosa")).toHaveCount(0, T);
    await expect(enTurno(page, estaba, "Rosa")).toBeVisible();
    await expect(aviso(page)).toContainText(/ocup|cabe|lleno/i);
    await expect(enTurno(page, k, "Pedro")).toBeVisible(T);
    await page.waitForTimeout(MAS_QUE_UN_AVISO);
    await expect(aviso(page)).toBeVisible();
    expect(donde(e.cx.rosa)).toBe(estaba);
  });

  test(`${p.nombre}: sin red regresa; programar otra vez lo mismo manda la misma clave`, async ({
    page,
  }) => {
    const { e, r } = await preparar(page);
    const k = clave(e.sala1, e.dia(1), "vespertino", 1);
    r.modo = "sin-red";
    await p.programar(page, e, k);
    await expect(enTurno(page, k, "María")).toBeVisible(YA);
    await expect(aviso(page)).toContainText("Revisa si ya quedó", T);
    await expect(enTurno(page, k, "María")).toHaveCount(0);
    r.modo = "normal";
    await p.programar(page, e, k);
    await expect(enTurno(page, k, "María")).toBeVisible(YA);
    await expect(guardando(page)).toHaveCount(0, T);
    await expect(enTurno(page, k, "María")).toHaveCount(1);
    expect(donde(e.cx.maria)).toBe(k);
    expect(r.claves).toHaveLength(2);
    expect(r.claves[0]).toBeTruthy();
    expect(r.claves[1]).toBe(r.claves[0]);
  });

  test(`${p.nombre}: se pierde la respuesta: se queda en su lugar, una sola vez`, async ({
    page,
  }) => {
    const { e, r } = await preparar(page);
    const k = clave(e.sala1, e.dia(1), "vespertino", 1);
    r.modo = "pierde";
    await p.mover(page, e.prog.rosa, k);
    await expect(enTurno(page, k, "Rosa")).toBeVisible(YA);
    await expect(aviso(page)).toContainText("Movida", T);
    await expect(guardando(page)).toHaveCount(0, T);
    await expect(deTexto(page, "Rosa")).toHaveCount(1);
    await expect(enTurno(page, k, "Rosa")).toBeVisible();
    expect(donde(e.cx.rosa)).toBe(k);
  });

  test(`${p.nombre}: un aviso en vivo a medio guardar no la regresa ni la duplica`, async ({
    page,
  }) => {
    const { e, r, otro } = await preparar(page, { enVivo: true });
    const k = clave(e.sala1, e.dia(1), "vespertino", 1);
    const suyo = donde(e.cx.rosa);
    // Con el canal ya escuchando.
    await page.waitForTimeout(3_000);
    r.detener();
    await p.mover(page, e.prog.rosa, k);
    await expect(enTurno(page, k, "Rosa")).toBeVisible(YA);
    // Desde aquí, cada cuadro: nunca de regreso, nunca dos.
    await page.evaluate((casa) => {
      const w = window as unknown as { malas: string[] };
      w.malas = [];
      const mirar = () => {
        const l = [...document.querySelectorAll("[data-ms-chip]")].filter((x) =>
          x.textContent?.includes("Rosa"),
        );
        const t = l[0]?.closest("[data-ms-turno]")?.getAttribute("data-ms-turno") ?? "";
        if (l.length !== 1) w.malas.push(`${l.length} veces`);
        else if (casa.startsWith(t)) w.malas.push("de regreso");
        requestAnimationFrame(mirar);
      };
      mirar();
    }, suyo);
    await otro(e.cx.pedro, clave(e.sala1, e.dia(1), "matutino", 1));
    await page.waitForTimeout(4_000);
    r.soltar();
    await expect(guardando(page)).toHaveCount(0, T);
    await expect(deTexto(page, "Pedro")).toBeVisible({ timeout: 30_000 });
    expect(donde(e.cx.rosa)).toBe(k);
    expect(
      await page.evaluate(() => [...new Set((window as unknown as { malas: string[] }).malas)]),
    ).toEqual([]);
  });

  test(`${p.nombre}: la semana vecina se abre de memoria; la que cambió no se enseña vieja`, async ({
    page,
  }) => {
    const { e, r, otro } = await preparar(page, { enVivo: true });
    void r;
    const siguiente = "Semana siguiente";
    const anterior = "Semana anterior";
    const ir = (n: string) => page.getByRole("button", { name: n, exact: true }).click();
    /** Las vecinas ya llegaron a la memoria (y traen a Pedro). */
    const enMemoria = (con: RegExp) =>
      page.waitForResponse(
        async (x) =>
          x.url().includes("/api/quirofano/mi-servicio/vecinas") &&
          con.test(await x.text().catch(() => "")),
        { timeout: 30_000 },
      );
    // La que sigue se guarda en memoria; luego otro la cambia.
    await page.waitForTimeout(5_000);
    const k = clave(e.sala1, e.dia(8), "vespertino", 1);
    // El aviso llega y tira lo que estaba en memoria; se vuelve a adelantar.
    const conPedro = enMemoria(/Pedro Ek/);
    await otro(e.cx.pedro, k);
    await conPedro;
    let detenidas = 0;
    let libre!: () => void;
    const espera = new Promise<void>((x) => (libre = x));
    await page.route(/\/quirofano(\?|$)/, async (ruta) => {
      detenidas++;
      await espera;
      await ruta.fallback();
    });
    await ir(siguiente);
    // Nadie contesta y ya se ve, con lo que cambió, y dice que se está poniendo al día.
    await expect(enTurno(page, k, "Pedro")).toBeVisible(YA);
    await expect(page.locator("[data-ms-de-memoria]")).toBeVisible();
    libre();
    await expect(page.locator("[data-ms-de-memoria]")).toHaveCount(0, T);
    expect(detenidas).toBeGreaterThan(0);
    await expect(enTurno(page, k, "Pedro")).toBeVisible();
    const otraVez = enMemoria(/Pedro Ek|"igual":true/);
    await ir(anterior);
    await expect(chip(page, e.prog.rosa)).toBeVisible(T);
    // Sin red no se queda lo de memoria como si fuera lo de hoy.
    await expect(page.locator("[data-ms-de-memoria]")).toHaveCount(0, T);
    await otraVez;
    let soltar!: () => void;
    const otraEspera = new Promise<void>((x) => (soltar = x));
    await page.route(/\/quirofano(\?|$)/, async (ruta) => {
      await otraEspera;
      await ruta.abort();
    });
    await ir(siguiente);
    await expect(enTurno(page, k, "Pedro")).toBeVisible(YA);
    await expect(page.locator("[data-ms-de-memoria]")).toBeVisible();
    if (process.env.FOTO) await page.screenshot({ path: `${process.env.FOTO}/${p.nombre}.png` });
    soltar();
    await expect(page.getByText("No se pudo abrir esa semana.")).toBeVisible(T);
    await expect(page.locator("[data-ms-de-memoria]")).toHaveCount(0);
    await expect(deTexto(page, "Pedro")).toHaveCount(0);
  });
}
