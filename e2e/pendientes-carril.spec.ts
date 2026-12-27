import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Pendientes en el celular, por cama: la flecha y los puntos van directo a su cama, sin pasar de
 * regreso por la anterior, y la cama a la vista siempre es la que dice abajo.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const CAMAS = ["301", "302", "303", "304", "305"];
const siguiente = (page: Page) => page.locator("[data-cama-siguiente]");
const punto = (page: Page, cama: string) =>
  page.getByRole("button", { name: `Ir a cama ${cama}`, exact: true });

/** Abre el carril en la primera cama y apunta cada cama que se va diciendo abajo. */
async function abrirCarril(page: Page) {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const s = await sembrarCensoIngreso();
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  for (const cama of CAMAS) {
    const p = await pacienteEn(s, { nombre: `Paciente Prueba Carril ${cama} ${s.sufijo}`, cama });
    const { error } = await cliente.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: p.estanciaId,
      p_tipo: "otro",
      p_descripcion: "Revisar férula",
    });
    if (error) throw new Error(`pendiente: ${error.message}`);
  }
  await entrarComoResidente(page, s);
  await page.goto("/pendientes");
  await esperarHidratacion(siguiente(page));
  await expect(page.locator("[data-tarjeta-cama]")).toHaveCount(CAMAS.length);
  await page.evaluate(() => {
    const donde = document.querySelector("[data-donde]")!;
    const w = window as unknown as { dichas: string[] };
    const decir = () => {
      const cama = donde.querySelector("b")!.textContent!;
      if (w.dichas.at(-1) !== cama) w.dichas.push(cama);
    };
    w.dichas = [];
    decir();
    new MutationObserver(decir).observe(donde, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
}

const dichas = (page: Page) =>
  page.evaluate(() => (window as unknown as { dichas: string[] }).dichas);

/** Con el carril detenido: la cama que se ve y la que dice abajo. */
async function alDetenerse(page: Page) {
  return page.evaluate(async () => {
    const c = document.querySelector<HTMLElement>("[data-carrusel] [role=region]")!;
    let x = c.scrollLeft;
    let desde = performance.now();
    while (performance.now() - desde < 700) {
      await new Promise((r) => requestAnimationFrame(r));
      if (c.scrollLeft !== x) {
        x = c.scrollLeft;
        desde = performance.now();
      }
    }
    const centro = innerWidth / 2;
    const vista = [...c.querySelectorAll<HTMLElement>("[data-tarjeta-cama]")].find((t) => {
      const r = t.getBoundingClientRect();
      return r.left <= centro && r.right >= centro;
    });
    return {
      vista: /Cama (\S+),/.exec(vista?.getAttribute("aria-label") ?? "")?.[1],
      dice: document.querySelector("[data-donde] b")?.textContent,
    };
  });
}

/** Un deslizamiento con el dedo sobre el carril; `dx` negativo va a la cama siguiente. */
async function deslizador(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const caja = (await page.locator("[data-carrusel] [role=region]").boundingBox())!;
  const y = caja.y + caja.height / 2;
  return async (dx: number) => {
    const x0 = dx < 0 ? 300 : 90;
    const en = (x: number) => [{ x, y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: en(x0) });
    for (let k = 1; k <= 6; k++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: en(x0 + (dx * k) / 6),
      });
      await page.waitForTimeout(12);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
}

test("la flecha y el punto lejano van directo, sin regresarse", async ({ page }) => {
  await abrirCarril(page);
  await siguiente(page).tap();
  expect(await alDetenerse(page)).toEqual({ vista: "302", dice: "302" });
  expect(await dichas(page)).toEqual(["301", "302"]);

  await punto(page, "305").tap();
  expect(await alDetenerse(page)).toEqual({ vista: "305", dice: "305" });
  await punto(page, "301").tap();
  expect(await alDetenerse(page)).toEqual({ vista: "301", dice: "301" });
  expect(await dichas(page)).toEqual(["301", "302", "305", "301"]);
});

test("dos toques seguidos a la flecha avanzan dos camas", async ({ page }) => {
  await abrirCarril(page);
  await siguiente(page).evaluate(async (b: HTMLElement) => {
    b.click();
    await new Promise((r) => setTimeout(r, 90));
    b.click();
  });
  expect(await alDetenerse(page)).toEqual({ vista: "303", dice: "303" });
  expect(await dichas(page)).toEqual(["301", "302", "303"]);
});

test("deslizar y tocar la flecha enseguida: la cama a la vista es la que dice abajo", async ({
  page,
}) => {
  await abrirCarril(page);
  const deslizar = await deslizador(page);
  // Con el dedo solo también se sigue la cama.
  await deslizar(-220);
  expect(await alDetenerse(page)).toEqual({ vista: "302", dice: "302" });

  for (let k = 0; k < 20; k++) {
    await punto(page, "302").evaluate((b: HTMLElement) => b.click());
    expect(await alDetenerse(page)).toEqual({ vista: "302", dice: "302" });
    const espera = Math.round((k * 100) / 19);
    await deslizar(k % 2 ? 220 : -220);
    await page.waitForTimeout(espera);
    await siguiente(page).evaluate((b: HTMLElement) => b.click());
    const fin = await alDetenerse(page);
    expect(fin.dice, `a los ${espera} ms`).toBe(fin.vista);
  }
});

test("el dedo a media animación suelta el destino", async ({ page }) => {
  await abrirCarril(page);
  const deslizar = await deslizador(page);
  for (const espera of [0, 40, 80, 120, 200]) {
    await punto(page, "301").evaluate((b: HTMLElement) => b.click());
    expect(await alDetenerse(page)).toEqual({ vista: "301", dice: "301" });
    await punto(page, "305").evaluate((b: HTMLElement) => b.click());
    await page.waitForTimeout(espera);
    await deslizar(220);
    const fin = await alDetenerse(page);
    expect(fin.dice, `a los ${espera} ms`).toBe(fin.vista);
  }
});
