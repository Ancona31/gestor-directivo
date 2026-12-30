import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import {
  COMPUTADORA,
  IPAD,
  TELEFONO,
  comoResidente,
  escenario,
  sinAviso,
  type Escenario,
} from "./apoyo/otro-paciente";
import { esperarHidratacion } from "./apoyo/reposo";
import { clienteAnonimo, haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Dos toques seguidos de la misma persona: el segundo no cae en lo que trajo el primero (otro paciente, u otro
 * botón del mismo) hasta que lleva 0.8 s a la vista. Quien completa varios al hilo no pierde ninguno. Toques reales
 * de dedo o ratón, y se comprueba en la base. La regla, en `pendientera/toque-propio.test.ts`. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };
const APARATOS = [
  ["teléfono", TELEFONO],
  ["iPad", IPAD],
  ["computadora", COMPUTADORA],
] as const;
type Aparato = (typeof APARATOS)[number][1];
const ENTRE = [80, 200, 300, 450, 600, 700] as const;

/** Un toque de verdad en ese punto. */
const enPunto = (page: Page, v: Aparato, [x, y]: readonly [number, number]) =>
  v === COMPUTADORA ? page.mouse.click(x, y) : page.touchscreen.tap(x, y);
async function centro(b: Locator) {
  const c = (await b.boundingBox())!;
  return [c.x + c.width * 0.4, c.y + c.height / 2] as const;
}
async function dosToques(page: Page, v: Aparato, b: Locator, entre: number) {
  const punto = await centro(b);
  await enPunto(page, v, punto);
  await page.waitForTimeout(entre);
  await enPunto(page, v, punto);
}
async function limpio(page: Page) {
  await page.waitForTimeout(1_000);
  await sinAviso(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}
async function modo(browser: Browser, e: Escenario, v: Aparato) {
  const page = await comoResidente(browser, e, v);
  await page.goto("/pendientes?vista=modo");
  const zona = page.locator(
    v === COMPUTADORA ? "[data-modo-escritorio]" : "[data-modo-telefono] main",
  );
  await esperarHidratacion(
    zona.locator("[data-empezar]:visible, [data-hacer]:visible, [data-voy-yo]:visible").first(),
  );
  await limpio(page);
  return { page, zona };
}
/** Con la tanda de todos empezada y ya asentada. */
async function enTanda(browser: Browser, e: Escenario, v: Aparato) {
  const m = await modo(browser, e, v);
  await m.zona.locator("[data-empezar]").click();
  const hacer = m.zona.locator("[data-hacer]");
  await expect(hacer).toBeEnabled(EN_VIVO);
  await m.page.waitForTimeout(1_500);
  return { ...m, hacer };
}
async function priorizar(e: Escenario) {
  const c = clienteAnonimo();
  await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  for (const p of e.pacientes) {
    const r = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
    if (r.error) throw new Error(r.error.message);
  }
}
const resueltos = (e: Escenario) => e.pacientes.filter((_, n) => e.estado(n) === "resuelto").length;
const tomados = (e: Escenario) => e.pacientes.filter((_, n) => !e.huella(n).endsWith("|0")).length;

for (const [aparato, v] of APARATOS) {
  for (const entre of ENTRE)
    test(`${aparato}: dos toques en «Hecho» a ${entre} ms completan solo al primero`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia", undefined, "ABCD");
      await e.actualizados();
      const { page, hacer } = await enTanda(browser, e, v);
      await dosToques(page, v, hacer, entre);
      await page.waitForTimeout(2_500);
      expect(e.pacientes.map((_, n) => e.estado(n))).toEqual([
        "resuelto",
        "abierto",
        "abierto",
        "abierto",
      ]);
      // Pasado el momento, un toque basta.
      await enPunto(page, v, await centro(hacer));
      await expect.poll(() => e.estado(1)).toBe("resuelto");
      expect(resueltos(e)).toBe(2);
      await page.context().close();
    });

  test(`${aparato}: cinco al hilo, uno por segundo, y los cinco quedan`, async ({ browser }) => {
    const e = await escenario("solicitar_ambulancia", undefined, "ABCDE");
    await e.actualizados();
    const { page, zona, hacer } = await enTanda(browser, e, v);
    const actual = zona.locator("[data-tarea], [data-paso][aria-current]");
    for (let n = 1; n <= 5; n++) {
      await expect(actual).toContainText(`30${n}`);
      await page.waitForTimeout(1_000);
      await enPunto(page, v, await centro(hacer));
    }
    await expect.poll(() => resueltos(e), EN_VIVO).toBe(5);
    await page.context().close();
  });

  for (const ms of [0, 300, 600])
    test(`${aparato}: «Voy yo» y otro toque a los ${ms} ms de ver «Hecho» no lo da por hecho`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia", undefined, "A");
      await e.actualizados();
      await priorizar(e);
      const { page, zona } = await modo(browser, e, v);
      const voyYo = zona.locator("[data-voy-yo]");
      const hecho = zona.locator("[data-hecho-prioritario]:not(:disabled)");
      // Desde la página: con la máquina cargada, el toque de fuera llega cientos de ms después.
      const toco = await voyYo.evaluateHandle((b, ms) => {
        const alVerlo = async () => {
          const ver = () =>
            [
              ...document.querySelectorAll<HTMLElement>("[data-hecho-prioritario]:not(:disabled)"),
            ].find((x) => x.offsetParent);
          while (!ver()) await new Promise((s) => requestAnimationFrame(s));
          await new Promise((s) => setTimeout(s, ms));
          const c = ver()!.getBoundingClientRect();
          const [clientX, clientY] = [c.x + c.width / 2, c.y + c.height / 2];
          document.elementFromPoint(clientX, clientY)!.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 1,
              clientX,
              clientY,
            }),
          );
        };
        return { listo: alVerlo() };
      }, ms);
      await voyYo.click();
      await toco.evaluate((t) => t.listo);
      await page.waitForTimeout(1_500);
      expect(e.estado(0)).toBe("abierto");
      await enPunto(page, v, await centro(hecho));
      await expect.poll(() => e.estado(0)).toBe("resuelto");
      await page.context().close();
    });

  test(`${aparato}: «Empezar» y otro toque al ver «Hecho» no lo da por hecho`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia");
    await e.actualizados();
    const { page, zona } = await modo(browser, e, v);
    await zona.locator("[data-empezar]").click();
    const hacer = zona.locator("[data-hacer]:not(:disabled)");
    await hacer.waitFor(EN_VIVO);
    await enPunto(page, v, await centro(hacer));
    await page.waitForTimeout(1_500);
    expect(resueltos(e)).toBe(0);
    await enPunto(page, v, await centro(hacer));
    await expect.poll(() => resueltos(e)).toBe(1);
    await page.context().close();
  });

  for (const entre of [200, 600])
    test(`${aparato}: en la franja de Resumen, dos toques en «Hecho» a ${entre} ms completan solo ese`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia", undefined, "AB");
      await e.actualizados();
      await priorizar(e);
      const page = await comoResidente(browser, e, v);
      await page.goto("/hoy");
      const franja = page.locator("[data-franja-prioritarios]:visible").first();
      await esperarHidratacion(franja.locator("[data-voy-yo]").first());
      await limpio(page);
      await franja.locator("[data-voy-yo]").first().click();
      const hecho = franja.locator("[data-hecho-prioritario]");
      await expect(hecho).toBeEnabled(EN_VIVO);
      await page.waitForTimeout(2_500);
      await dosToques(page, v, hecho, entre);
      await page.waitForTimeout(2_500);
      expect([resueltos(e), tomados(e)]).toEqual([1, 1]);
      await page.context().close();
    });
}

test("teléfono lento: vale la hora del toque, y el segundo no completa al siguiente", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia", undefined, "ABCD");
  await e.actualizados();
  const { page, hacer } = await enTanda(browser, e, TELEFONO);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await dosToques(page, TELEFONO, hacer, 500);
  await page.waitForTimeout(4_000);
  expect(resueltos(e)).toBe(1);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await page.context().close();
});

test("teléfono: el procesador ocupado más de 0.8 s no deja pasar el segundo toque", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia", undefined, "ABCD");
  await e.actualizados();
  const { page, hacer } = await enTanda(browser, e, TELEFONO);
  const punto = await centro(hacer);
  // Tras pintarse el siguiente, la página se traba 1.2 s: el toque se da en ese rato y se atiende después.
  await page.evaluate(() =>
    document.addEventListener(
      "click",
      () =>
        setTimeout(() => {
          const hasta = performance.now() + 1_200;
          while (performance.now() < hasta);
        }, 150),
      { once: true },
    ),
  );
  await page.touchscreen.tap(...punto);
  await page.waitForTimeout(400);
  await page.touchscreen.tap(...punto);
  await page.waitForTimeout(3_000);
  expect(resueltos(e)).toBe(1);
  await page.context().close();
});

test.describe("computadora, con el teclado", () => {
  for (const entre of [80, 300, 600])
    test(`Intro dos veces a ${entre} ms completa solo al primero; una flecha quita la espera`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia", undefined, "ABCD");
      await e.actualizados();
      const { page } = await enTanda(browser, e, COMPUTADORA);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("Enter");
      await page.waitForTimeout(entre);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(2_000);
      expect(resueltos(e)).toBe(1);
      // Escoger otro a propósito no espera.
      await page.keyboard.press("Enter");
      await expect.poll(() => resueltos(e)).toBe(2);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect.poll(() => resueltos(e)).toBe(3);
      await page.context().close();
    });

  test("con el foco en el botón, Intro lo activa pasado el momento", async ({ browser }) => {
    const e = await escenario("solicitar_ambulancia");
    await e.actualizados();
    const { page, hacer } = await enTanda(browser, e, COMPUTADORA);
    for (const n of [1, 2]) {
      await hacer.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => resueltos(e)).toBe(n);
      await page.waitForTimeout(900);
    }
    await page.context().close();
  });

  test("N dos veces en pasos que no son pendientes salta solo uno", async ({ browser }) => {
    // Sin pendientes: queda «Actualización de hoy», una propuesta por paciente.
    const e = await escenario("solicitar_ambulancia");
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
           where id in (${e.pacientes.map((p) => `'${p.pendiente}'`).join()})`);
    const { page, zona } = await modo(browser, e, COMPUTADORA);
    const siguen = zona.locator("[data-caja=sigue] li[data-tanda]");
    await expect(siguen).toHaveCount(2);
    await page.keyboard.press("n");
    await page.waitForTimeout(200);
    await page.keyboard.press("n");
    await page.waitForTimeout(1_200);
    await expect(siguen).toHaveCount(1);
    await page.keyboard.press("n");
    await expect(siguen).toHaveCount(0);
    await page.context().close();
  });
});

test("computadora, «Lo que sigue»: dos clics en «Empezar» no toman dos", async ({ browser }) => {
  for (const espera of ["al responder", 500] as const) {
    const e = await escenario("otro", "Avisar al familiar", "ABCDE");
    await e.actualizados();
    const { page, zona } = await modo(browser, e, COMPUTADORA);
    const punto = await centro(
      zona.locator("[data-caja=sigue] li[data-tanda]").nth(1).getByRole("button"),
    );
    await page.mouse.click(...punto);
    if (espera === "al responder")
      await zona.locator("[data-hacer]:not(:disabled)").waitFor(EN_VIVO);
    else await page.waitForTimeout(espera);
    await page.mouse.click(...punto);
    await page.waitForTimeout(2_500);
    expect(tomados(e)).toBe(1);
    await page.context().close();
  }
});
