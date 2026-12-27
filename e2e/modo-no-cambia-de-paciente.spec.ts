import { expect, test, type Browser, type Page } from "@playwright/test";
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
 * Modo pendientes (pedido 115): cada acción × computadora, iPad y teléfono × cancelada, sin red, error
 * del servidor u otra persona a la vez. Lo que sigue (Intro, N o el dedo en el mismo punto) nunca cae en
 * otro paciente; se comprueba en la base. La tabla completa, en `pendientera/elegido.test.ts`.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };
const APARATOS = [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const;
type Aparato = (typeof APARATOS)[number][1];
const ZONA = (v: Aparato) => (v === COMPUTADORA ? "[data-caja=mio]" : "[data-modo-telefono] main");
const PRINCIPAL = "[data-hacer], [data-empezar], [data-voy-yo], [data-seguir-con]";

async function modoEn(browser: Browser, e: Escenario, viewport: Aparato) {
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/pendientes?vista=modo");
  const zona = page.locator(ZONA(viewport));
  const boton = zona.locator(PRINCIPAL).first();
  await esperarHidratacion(boton);
  await page.waitForTimeout(800);
  await sinAviso(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return { page, zona, boton, viewport };
}
type Modo = Awaited<ReturnType<typeof modoEn>>;

/** Con la tanda de los tres empezada, en la 301. */
async function enTanda(browser: Browser, e: Escenario, viewport: Aparato) {
  const m = await modoEn(browser, e, viewport);
  // Si ya los llevaba, entra directo a ellos.
  const empezar = m.zona.locator("[data-empezar]");
  if (await empezar.isVisible()) await empezar.click();
  const hacer = m.zona.locator("[data-hacer]");
  await expect(hacer).toBeEnabled(EN_VIVO);
  if (viewport !== COMPUTADORA)
    await expect(m.zona.locator("[data-tarea]")).toContainText("la 301");
  await m.page.waitForTimeout(800);
  return m;
}

/** Intro en computadora; en lo demás, el dedo en el botón. */
async function actuar(m: Modo) {
  if (m.viewport !== COMPUTADORA) return m.boton.click();
  await m.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await m.page.keyboard.press("Enter");
}

type Caja = { x: number; y: number; width: number; height: number };
/**
 * El dedo o la tecla que ya venía: `ms` después de que la cama sale de la vista (o vuelve a ella), en el
 * punto donde estaba el botón.
 */
async function alCambiar(
  { page, boton, viewport }: Pick<Modo, "page" | "boton" | "viewport">,
  cama: string,
  ms: number,
  que = viewport === COMPUTADORA ? "Enter" : "toque",
  { sale = true, zona = ZONA(viewport), medida = null as Caja | null } = {},
) {
  const caja = medida ?? (await boton.boundingBox())!;
  const punto = [caja.x + caja.width / 2, caja.y + caja.height / 2] as const;
  await page.evaluate(
    ([zona, cama, ms, que, [x, y], sale]) => {
      const w = window as unknown as { __actuo?: boolean };
      w.__actuo = false;
      const actuar = () => {
        if (que === "toque") (document.elementFromPoint(x, y) as HTMLElement | null)?.click();
        else {
          (document.activeElement as HTMLElement | null)?.blur();
          document.body.dispatchEvent(
            new KeyboardEvent("keydown", { key: que, bubbles: true, cancelable: true }),
          );
        }
        w.__actuo = true;
      };
      const mirar = () => {
        const esta = document.querySelector(zona)?.textContent?.includes(cama) ?? true;
        if (esta === sale) return void requestAnimationFrame(mirar);
        if (ms) setTimeout(actuar, ms);
        else actuar();
      };
      requestAnimationFrame(mirar);
    },
    [zona, cama, ms, que, punto, sale] as const,
  );
  return async () => {
    await page.waitForFunction(
      () => (window as unknown as { __actuo?: boolean }).__actuo,
      null,
      EN_VIVO,
    );
    await page.waitForTimeout(1_500);
  };
}

type Falla = "sin red" | "error 500" | "tarda y falla";
/** Lo que se mande de ese pendiente no llega; lo demás (la lectura, el latido), sí. */
async function queFalle(page: Page, pendiente: string, falla: Falla) {
  let cayo = () => {};
  const listo = new Promise<void>((r) => (cayo = r));
  await page.route("**/pendientes**", async (ruta) => {
    const p = ruta.request();
    if (p.method() !== "POST" || !p.postData()?.includes(pendiente)) return ruta.fallback();
    if (falla === "tarda y falla") await page.waitForTimeout(2_500);
    if (falla === "error 500") await ruta.fulfill({ status: 500, body: "x" });
    else await ruta.abort("failed");
    cayo();
  });
  return {
    cayo: () => listo,
    async yaNo() {
      await listo;
      await page.unroute("**/pendientes**");
    },
  };
}

const deOtros = (e: Escenario) => [e.huella(1), e.huella(2)];
/** Cambió sola: el siguiente toque no actúa; tras escogerlo, sí, y solo en ese. */
async function escogerYHacer(m: Modo, e: Escenario) {
  if (m.viewport === COMPUTADORA) await m.page.keyboard.press("ArrowDown");
  else await m.zona.locator("[data-seguir-con]").click();
  await m.page.waitForTimeout(600);
  await actuar(m);
  await expect.poll(() => e.estado(1)).toBe("resuelto");
  expect(e.estado(2)).toBe("abierto");
}

for (const [aparato, viewport] of APARATOS)
  test.describe(aparato, () => {
    for (const falla of ["sin red", "error 500", "tarda y falla"] as const)
      test(`«Hecho» ${falla}: lo que sigue cae en el mismo, no en la 302`, async ({ browser }) => {
        const e = await escenario("solicitar_ambulancia");
        const m = await enTanda(browser, e, viewport);
        const antes = deOtros(e);
        const f = await queFalle(m.page, e.pacientes[0].pendiente, falla);
        const medida = await m.boton.boundingBox(); // después se recambia: no siempre se deja medir
        await actuar(m);
        // Al volver, el toque que ya venía a la 302.
        await f.cayo();
        const actuo = await alCambiar(m, "301", 100, undefined, { sale: false, medida });
        await f.yaNo();
        await actuo();
        expect(deOtros(e)).toEqual(antes);
        // Insiste: la 301.
        if (e.estado(0) === "abierto") await actuar(m);
        await expect.poll(() => e.estado(0)).toBe("resuelto");
        expect(deOtros(e)).toEqual(antes);
        await m.page.context().close();
      });

    test("dos «Hecho» seguidos y falla el primero: el segundo queda y se regresa a la 301", async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia");
      const m = await enTanda(browser, e, viewport);
      const f = await queFalle(m.page, e.pacientes[0].pendiente, "tarda y falla");
      await actuar(m);
      await expect(m.zona.locator("[data-tarea], [data-paso][aria-current]")).toContainText(
        viewport === COMPUTADORA ? "302" : "la 302",
      );
      await actuar(m);
      await expect.poll(() => e.estado(1)).toBe("resuelto");
      const tercera = e.huella(2);
      await f.yaNo();
      await expect(m.zona).toContainText("301");
      await m.page.waitForTimeout(800);
      expect(e.estado(0)).toBe("abierto");
      await actuar(m);
      await expect.poll(() => e.estado(0)).toBe("resuelto");
      expect([e.estado(1), e.huella(2)]).toEqual(["resuelto", tercera]);
      await m.page.context().close();
    });

    test("«Hecho» deshecho: regresa a ese; si lo egresan, el toque que ya venía no cae en la 302", async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia");
      const m = await enTanda(browser, e, viewport);
      await actuar(m);
      await expect.poll(() => e.estado(0)).toBe("resuelto");
      await m.page.getByRole("button", { name: "Deshacer", exact: true }).click();
      await expect(m.zona.locator("[data-tarea], [data-paso][aria-current]")).toContainText(
        "301",
        EN_VIVO,
      );
      const antes = deOtros(e);
      const actuo = await alCambiar(m, "301", 200);
      await e.egresar(0);
      await actuo();
      expect(deOtros(e)).toEqual(antes);
      await m.page.context().close();
    });

    // Lo que abre una hoja: se cancela o falla, y luego otra persona egresa al de la 301.
    for (const [accion, tipo, pedido] of [
      ["«No ahora» cancelado", "solicitar_ambulancia", false],
      ["«Más tarde» sin red", "solicitar_ambulancia", false],
      ["«No se pudo» con error 500", "solicitar_ambulancia", false],
      ["«Imprimir solicitud» cerrada", "actualizar_labs", false],
      ["«Capturar resultados» cerrada", "actualizar_labs", true],
    ] as const)
      test(`${accion}, y egresan al de la 301: no cae en la 302`, async ({ browser }) => {
        const e = await escenario(tipo, undefined, "ABC", pedido);
        if (tipo !== "solicitar_ambulancia") await e.tomarTodos();
        const m = await enTanda(browser, e, viewport);
        const { page } = m;
        const hoja = page.getByRole("dialog");
        const f = /sin red|500/.test(accion)
          ? await queFalle(
              page,
              e.pacientes[0].pendiente,
              accion.includes("500") ? "error 500" : "sin red",
            )
          : null;
        if (/Imprimir|Capturar/.test(accion)) await actuar(m);
        else await m.zona.locator("[data-no-ahora]").click();
        await expect(hoja).toBeVisible();
        if (accion.includes("Más tarde")) await hoja.locator("[data-mas-tarde]").click();
        if (accion.includes("No se pudo")) {
          await hoja.getByText("Sin material", { exact: true }).click();
          await hoja.locator("[data-seguir]").click();
        }
        await f?.yaNo();
        await page.waitForTimeout(600);
        await page.keyboard.press("Escape");
        await expect(hoja).toHaveCount(0);
        await page.waitForTimeout(500);
        const antes = deOtros(e);
        const actuo = await alCambiar(m, "301", 200);
        await e.egresar(0);
        await actuo();
        expect(deOtros(e)).toEqual(antes);
        await expect(hoja).toHaveCount(0);
        if (tipo === "solicitar_ambulancia") {
          if (m.viewport === COMPUTADORA) {
            // Tampoco después: el teclado espera a que se escoja.
            for (const t of ["Enter", "n"]) await page.keyboard.press(t);
            await page.waitForTimeout(1_000);
            expect(deOtros(e)).toEqual(antes);
            await expect(hoja).toHaveCount(0);
          }
          await escogerYHacer(m, e);
        }
        await page.context().close();
      });

    // La propuesta: dos urgentes que no se juntan, de un paciente cada una.
    for (const [caso, que, ms] of [
      ["«Empezar» sin red", undefined, 200],
      ["«Empezar» con error 500", undefined, 2_000],
      ["«No ahora» cancelado", viewport === COMPUTADORA ? "n" : undefined, 2_000],
      ["«No ahora» cancelado", "toque", 0],
    ] as const)
      test(`propuesta, ${caso}, y la egresan: ${que ?? "lo que sigue"} a los ${ms} ms no toma la de otro`, async ({
        browser,
      }) => {
        const e = await escenario(["solicitar_ambulancia", "transfundir"], undefined, "AB");
        const m = await modoEn(browser, e, viewport);
        const { page, zona } = m;
        const propuesta = zona.locator("[data-propuesta]");
        const cama = /30[12]/.exec((await propuesta.textContent())!)![0];
        const n = Number(cama[2]) - 1;
        const otra = 1 - n;
        if (caso.includes("Empezar")) {
          const f = await queFalle(
            page,
            e.pacientes[n].pendiente,
            caso.includes("500") ? "error 500" : "sin red",
          );
          await zona.locator("[data-empezar]").click();
          await f.yaNo();
          await expect(zona.locator("[data-empezar]")).toBeEnabled();
        } else {
          await zona.locator("[data-no-ahora]").click();
          await expect(page.getByRole("dialog")).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog")).toHaveCount(0);
        }
        await page.waitForTimeout(800);
        const actuo = await alCambiar(m, cama, ms, que);
        await e.egresar(n);
        await actuo();
        expect(e.huella(otra)).toBe("abierto|0|0");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(propuesta).toContainText(`30${otra + 1}`);
        // Escogida a propósito, sí. (El dedo que ya venía pudo haberla escogido: no la empieza.)
        const seguir = zona.locator("[data-seguir-con]");
        if (await seguir.isVisible()) await seguir.click();
        await page.waitForTimeout(600);
        await actuar(m);
        await expect.poll(() => e.huella(otra)).toBe("abierto|0|1");
        await page.context().close();
      });

    test("prioritario del jefe: «Voy yo» sin red y otra persona lo resuelve; no se toma el prioritario de otro", async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia", undefined, "AB");
      const c = clienteAnonimo();
      const s = await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
      if (s.error) throw new Error(s.error.message);
      for (const p of e.pacientes) {
        const r = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
        if (r.error) throw new Error(r.error.message);
      }
      const page = await comoResidente(browser, e, viewport);
      await page.goto("/pendientes?vista=modo");
      // En computadora son renglones de la franja de arriba; en lo demás, uno a la vez.
      const zona =
        viewport === COMPUTADORA
          ? "[data-modo-escritorio] [data-franja-prioritarios]"
          : "[data-modo-prioritario]";
      const boton = page.locator(`${zona} [data-voy-yo]:visible`).first();
      await esperarHidratacion(boton);
      await expect(page.getByRole("button", { name: "Enterado" })).toBeVisible();
      await sinAviso(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const cama = /30[12]/.exec((await page.locator(zona).first().textContent())!)![0];
      const n = Number(cama[2]) - 1;
      const otra = 1 - n;
      await page.route("**/pendientes**", (r) =>
        r.request().method() === "POST" &&
        !/telefono|computadora/.test(r.request().postData() ?? "")
          ? r.abort("failed")
          : r.fallback(),
      );
      await boton.click();
      await page.waitForTimeout(1_500);
      await page.unroute("**/pendientes**");
      expect(e.huella(n)).toBe("abierto|0|0");
      const actuo = await alCambiar({ page, boton, viewport }, cama, 200, "toque", { zona });
      await e.resolver(n);
      await actuo();
      expect(e.huella(otra)).toBe("abierto|0|0");
      await page.context().close();
    });

    test("«Ver todos»: egresan al del segundo renglón; el toque que ya venía no empieza el que sube", async ({
      browser,
    }) => {
      const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
      const { page } = await modoEn(browser, e, viewport);
      await page.locator("[data-ver-todos]:visible").first().click();
      const renglon = page.locator("[data-hoja-todos] li[data-tanda]").nth(1);
      const cama = /30[123]/.exec((await renglon.textContent())!)![0];
      const n = Number(cama[2]) - 1;
      await page.waitForTimeout(800);
      const actuo = await alCambiar(
        { page, boton: renglon.getByRole("button"), viewport },
        cama,
        200,
        "toque",
        { zona: "[data-hoja-todos] li[data-tanda]:nth-child(2)" },
      );
      await e.egresar(n);
      await actuo();
      await expect(page).toHaveURL(/\/pendientes\?vista=modo$/);
      await expect(page.locator("[data-hoja-todos]")).toBeVisible();
      for (const x of [0, 1, 2].filter((x) => x !== n)) expect(e.huella(x)).toBe("abierto|0|0");
      await page.context().close();
    });
  });

test("«No se pudo» y «Más tarde» guardados pasan solos al que sigue, sin toques de más", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia");
  const m = await enTanda(browser, e, TELEFONO);
  await m.zona.locator("[data-no-ahora]").click();
  await m.page.getByRole("dialog").locator("[data-mas-tarde]").click();
  await expect(m.zona.locator("[data-tarea]")).toContainText("la 302", EN_VIVO);
  await expect(m.page.getByRole("dialog")).toHaveCount(0);
  await m.zona.locator("[data-hacer]").click();
  await expect.poll(() => e.estado(1)).toBe("resuelto");
  await m.zona.locator("[data-hacer]").click();
  await expect.poll(() => e.estado(2)).toBe("resuelto");
  expect(
    psql(
      `select clase from public.pendiente_aplazamientos where pendiente_id = '${e.pacientes[0].pendiente}'`,
    ),
  ).toBe("mas_tarde");
  await m.page.context().close();
});
