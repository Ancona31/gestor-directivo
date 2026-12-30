import { expect, test, type Browser, type Page } from "@playwright/test";
import { comoResidente, escenario, sinAvisoTardio, type Escenario } from "./apoyo/otro-paciente";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Con la lista bajada hasta el final, si otra persona quita el último, la página se acorta y el navegador la regresa:
 * todo baja un renglón bajo el dedo. El toque que ya venía no cae en otro paciente; pasado el momento, sí cuenta. Con
 * toque real (`click()` de Playwright desliza solo). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };
// Bajitos: que nueve pacientes no quepan.
const APARATOS = [
  ["teléfono", { width: 390, height: 640 }],
  ["iPad", { width: 820, height: 560 }],
  ["computadora", { width: 1280, height: 420 }],
] as const;
type Pantalla = { width: number; height: number };

async function pendientes(browser: Browser, e: Escenario, viewport: Pantalla) {
  // Alguien ya completó uno: «Hechos» ya está abajo y no compensa al que se va.
  await e.resolver(0);
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/pendientes");
  await sinAvisoTardio(page);
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
  return page;
}
async function censo(browser: Browser, e: Escenario, viewport: Pantalla) {
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/censo");
  await sinAvisoTardio(page);
  return page;
}

type Sonda = { cambio: number; toco?: { ms: number; en: string | null } };
/**
 * Baja hasta el final todo lo que se desliza, apunta al penúltimo y vigila cuándo se mueve. `renglon` son los de
 * pacientes; `dentro`, a qué se le toca.
 */
async function apuntarAlFinal(page: Page, renglon: string, dentro: string | null) {
  await page.waitForTimeout(2_500); // el canal ya escucha
  await page.evaluate((sel) => {
    const uno = [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((r) => r.offsetParent && r.innerText.includes("Paciente Prueba"))
      .at(-1)!;
    for (let x: HTMLElement | null = uno; x; x = x.parentElement)
      if (x.scrollHeight > x.clientHeight) x.scrollTop = x.scrollHeight;
  }, renglon);
  await page.waitForTimeout(1_000);
  return page.evaluate(
    ([sel, dentro]) => {
      const w = window as unknown as { sonda: Sonda };
      const letra = (r?: Element | null) =>
        /Paciente Prueba ([A-Z])/.exec((r as HTMLElement)?.innerText ?? "")?.[1] ?? null;
      const filas = [...document.querySelectorAll<HTMLElement>(sel)].filter(
        (r) => r.offsetParent && letra(r),
      );
      const [r, ultimo] = filas.slice(-2);
      const c = (dentro ? r.querySelector(dentro)! : r).getBoundingClientRect();
      const punto = [
        dentro ? c.x + c.width / 2 : c.x + Math.min(160, c.width / 2),
        c.y + c.height / 2,
      ] as const;
      const alto = r.getBoundingClientRect().top;
      const s: Sonda = (w.sonda = { cambio: 0 });
      const mirar = () => {
        if (Math.abs(r.getBoundingClientRect().top - alto) > 8) s.cambio = performance.now();
        else requestAnimationFrame(mirar);
      };
      mirar();
      window.addEventListener(
        "click",
        (e) => {
          if (e.isTrusted)
            s.toco ??= {
              ms: Math.round(performance.now() - s.cambio),
              en: letra((e.target as Element).closest(sel)),
            };
        },
        true,
      );
      return { punto, iba: letra(r)!, sale: letra(ultimo)! };
    },
    [renglon, dentro] as const,
  );
}
async function tocarTras(page: Page, [x, y]: readonly [number, number], ms: number, dedo: boolean) {
  await page.waitForFunction(
    (ms) => {
      const { cambio } = (window as unknown as { sonda: Sonda }).sonda;
      return cambio && performance.now() - cambio >= ms;
    },
    ms,
    { polling: "raf", ...EN_VIVO },
  );
  if (dedo) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const toco = () =>
    page.evaluate(() => (window as unknown as { sonda: Sonda }).sonda.toco ?? null);
  await expect.poll(toco).not.toBeNull();
  return (await toco())!;
}
const cual = (e: Escenario, letra: string) =>
  e.pacientes.findIndex((p) => p.nombre.startsWith(`Paciente Prueba ${letra} `));

for (const [aparato, viewport] of APARATOS)
  for (const ms of [100, 220, 400, 540, 1_000]) {
    const cuenta = ms > 600;
    test(`Pendientes por tipo en ${aparato}, al final: otra persona completa el último; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no completa a otro"}`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
      const page = await pendientes(browser, e, viewport);
      const { punto, iba, sale } = await apuntarAlFinal(page, "[data-vigente]", "[data-circulo]");
      const antes = e.pacientes.map((_, n) => e.estado(n));
      await e.resolver(cual(e, sale));
      const toco = await tocarTras(page, punto, ms, aparato !== "computadora");
      console.log(`MED ${aparato} pend ${ms} ${JSON.stringify({ iba, sale, toco })}`);
      expect(toco.en).not.toBe(iba);
      expect(toco.en).not.toBeNull();
      await page.waitForTimeout(2_000);
      const cambiaron = e.pacientes.filter((_, n) => e.estado(n) !== antes[n]).map((p) => p.nombre);
      expect(cambiaron.map((n) => n.slice(16, 17)).sort()).toEqual(
        [sale, ...(cuenta ? [toco.en] : [])].sort(),
      );
      await page.context().close();
    });

    test(`Censo en ${aparato}, al final: egresan al último; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no abre a otro"}`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
      const page = await censo(browser, e, viewport);
      const { punto, iba, sale } = await apuntarAlFinal(page, "li, tbody tr", null);
      await e.egresar(cual(e, sale));
      const toco = await tocarTras(page, punto, ms, aparato !== "computadora");
      console.log(`MED ${aparato} censo ${ms} ${JSON.stringify({ iba, sale, toco })}`);
      expect(toco.en).not.toBe(iba);
      expect(toco.en).not.toBeNull();
      await page.waitForTimeout(1_500);
      const ficha = page.locator("[data-tarjeta-paciente]:visible");
      if (cuenta)
        await expect(ficha.first()).toHaveAttribute(
          "data-tarjeta-paciente",
          e.pacientes[cual(e, toco.en!)].id,
        );
      else await expect(ficha).toHaveCount(0);
      await page.context().close();
    });
  }

// Lo que desliza la persona no espera, aunque la lista se detenga en el final y siga moviéndose sola.
for (const [aparato, viewport] of APARATOS.slice(0, 2))
  for (const como of ["con el dedo", "con inercia"] as const)
    test(`Pendientes por tipo en ${aparato}: deslizar ${como} hasta el final no frena el toque siguiente`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
      const page = await pendientes(browser, e, viewport);
      await page.waitForTimeout(2_500);
      const cdp = await page.context().newCDPSession(page);
      const x = viewport.width - 24;
      const dedo = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y === undefined ? [] : [{ x, y }],
        });
      const [de, a, paso] = [viewport.height - 160, 90, como === "con inercia" ? 40 : 12];
      const baja = () => page.evaluate(() => document.scrollingElement!.scrollTop);
      for (let antes = -1; antes !== (await baja());) {
        antes = await baja();
        await dedo("touchStart", de);
        for (let y = de; y > a; y -= paso) await dedo("touchMove", y);
        // Sin inercia: el dedo se queda quieto antes de soltar.
        if (como === "con el dedo") {
          for (let i = 0; i < 8; i++) {
            await dedo("touchMove", a + (i % 2));
            await page.waitForTimeout(20);
          }
        }
        await dedo("touchEnd");
        if (como === "con el dedo") continue;
        // Con inercia, a que casi se detenga.
        await page.waitForFunction(
          () => {
            const w = window as unknown as { ultimo?: number };
            const y = document.scrollingElement!.scrollTop;
            const quieto = w.ultimo === y;
            w.ultimo = y;
            return quieto;
          },
          null,
          { polling: "raf" },
        );
      }
      expect(await baja()).toBeGreaterThan(100);
      const {
        x: cx,
        y: cy,
        letra,
      } = await page.evaluate(() => {
        const r = [...document.querySelectorAll<HTMLElement>("[data-vigente]")]
          .filter((r) => r.offsetParent)
          .at(-2)!;
        const c = r.querySelector("[data-circulo]")!.getBoundingClientRect();
        return {
          x: c.x + c.width / 2,
          y: c.y + c.height / 2,
          letra: /Paciente Prueba ([A-Z])/.exec(r.innerText)![1],
        };
      });
      await page.touchscreen.tap(cx, cy);
      await expect.poll(() => e.estado(cual(e, letra))).toBe("resuelto");
      await page.context().close();
    });
