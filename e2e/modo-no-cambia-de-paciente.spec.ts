import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  COMPUTADORA,
  IPAD,
  TELEFONO,
  comoResidente,
  escenario,
  sinAviso,
  sinAvisoTardio,
  type Escenario,
} from "./apoyo/otro-paciente";
import { exigirATiempo, medida, ponerMedidor, tocarTrabada, type Medidor } from "./apoyo/a-tiempo";
import { modoCompartir, simularCompartir, simularImpresora } from "./apoyo/impresion";
import { traeLaLista } from "./apoyo/red";
import { esperarHidratacion, recibeToques } from "./apoyo/reposo";
import {
  clienteAnonimo,
  haySupabase,
  horaLocalDelServicio,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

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
const ZONA = (v: Aparato) =>
  v.width >= COMPUTADORA.width ? "[data-caja=mio]" : "[data-modo-telefono] main";
const PRINCIPAL = "[data-hacer], [data-empezar], [data-voy-yo], [data-seguir-con]";

async function modoEn(
  browser: Browser,
  e: Escenario,
  viewport: Aparato,
  guiones: (() => void)[] = [],
) {
  const page = await comoResidente(browser, e, viewport);
  for (const g of guiones) await page.addInitScript(g);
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
async function enTanda(
  browser: Browser,
  e: Escenario,
  viewport: Aparato,
  guiones: (() => void)[] = [],
) {
  const m = await modoEn(browser, e, viewport, guiones);
  // Si ya los llevaba, entra directo a ellos.
  const empezar = m.zona.locator("[data-empezar]");
  if (await empezar.isVisible()) await empezar.click();
  const hacer = m.zona.locator("[data-hacer]");
  await expect(hacer).toBeEnabled(EN_VIVO);
  if (viewport !== COMPUTADORA)
    await expect(m.zona.locator("[data-tarea]")).toContainText("la 301");
  await recibeToques(m.page);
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
        if (que === "toque")
          document
            .elementFromPoint(x, y)
            ?.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }),
            );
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

/** Todo lo que se mande falla (o solo lo de `ruta`); el latido, que no guarda nada, no cuenta. */
async function fallaTodo(page: Page, falla: Falla, ruta: string | null = null) {
  let cayo = () => {};
  const listo = new Promise<void>((r) => (cayo = r));
  await page.route("**/*", async (x) => {
    const p = x.request();
    if (p.method() !== "POST" || /^\["(telefono|computadora)"\]$/.test(p.postData() ?? ""))
      return x.fallback();
    if (ruta && new URL(p.url()).pathname !== ruta) return x.fallback();
    if (falla === "error 500") await x.fulfill({ status: 500, body: "x" });
    else await x.abort("failed");
    cayo();
  });
  return () => listo;
}

async function comoJefe(e: Escenario) {
  const c = clienteAnonimo();
  const s = await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  if (s.error) throw new Error(s.error.message);
  return c.schema("app");
}
/** El jefe los marca como prioritarios. */
async function priorizar(e: Escenario, cuales = e.pacientes) {
  const jefe = await comoJefe(e);
  for (const p of cuales) {
    const r = await jefe.rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
    if (r.error) throw new Error(r.error.message);
  }
}

const deOtros = (e: Escenario) => [e.huella(1), e.huella(2)];
/** Cambió sola: el siguiente toque no actúa; tras escogerlo, sí, y solo en ese. */
async function escogerYHacer(m: Modo, e: Escenario) {
  if (m.viewport === COMPUTADORA) await m.page.keyboard.press("ArrowDown");
  else await m.zona.locator("[data-seguir-con]").click();
  await m.page.waitForTimeout(900);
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
      await recibeToques(m.page);
      await actuar(m);
      await expect.poll(() => e.estado(1)).toBe("resuelto");
      const tercera = e.huella(2);
      await f.yaNo();
      await expect(m.zona).toContainText("301");
      await recibeToques(m.page);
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
          // Sin respuesta, la app lo pregunta otra vez sola: que fallen las dos.
          await expect(hoja.getByRole("alert")).toBeVisible();
        }
        await f?.yaNo();
        await page.waitForTimeout(900);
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

    test("«Deshacer» sin red: el que se veía no se toma ni se hace con el toque que ya venía", async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia");
      const m = await enTanda(browser, e, viewport);
      const { page } = m;
      const medida = await m.boton.boundingBox();
      await actuar(m);
      await expect.poll(() => e.estado(0)).toBe("resuelto");
      await page.waitForTimeout(800);
      const antes = deOtros(e);
      const cae = await fallaTodo(page, "sin red");
      await page.getByRole("button", { name: "Deshacer", exact: true }).click();
      await cae();
      // El toque que ya venía, en cuanto se supo que no se deshizo.
      await page.waitForTimeout(100);
      await page.evaluate(
        ([x, y]) =>
          document
            .elementFromPoint(x, y)
            ?.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }),
            ),
        [medida!.x + medida!.width / 2, medida!.y + medida!.height / 2] as const,
      );
      await page.waitForTimeout(1_500);
      expect([e.estado(0), ...deOtros(e)]).toEqual(["resuelto", ...antes]);
      await page.unroute("**/*");
      // Sigue en el que toca, y solo ese recibe.
      const seguir = m.zona.locator("[data-seguir-con]");
      if (await seguir.isVisible()) await seguir.click();
      await page.waitForTimeout(900);
      await actuar(m);
      await expect.poll(() => e.estado(1)).toBe("resuelto");
      expect(e.estado(2)).toBe("abierto");
      await page.context().close();
    });

    for (const [accion, pedido] of [
      ["Imprimir solicitud", false],
      ["Capturar resultados", true],
    ] as const)
      for (const falla of ["sin red", "error 500"] as const)
        test(`«${accion}» ${falla}: sigue en la 301; si la egresan, no cae en la 302`, async ({
          browser,
        }) => {
          const e = await escenario("actualizar_labs", undefined, "ABC", pedido);
          await e.tomarTodos();
          const m = await enTanda(browser, e, viewport, [
            simularImpresora,
            ...(viewport === TELEFONO ? [simularCompartir] : []),
          ]);
          const { page } = m;
          const propio = e.huella(0);
          const antes = deOtros(e);
          await actuar(m);
          const hoja = page.getByRole("dialog");
          await expect(hoja).toBeVisible();
          let cae: () => Promise<void>;
          if (pedido) {
            await hoja.getByRole("radio", { name: "Hoy", exact: true }).click();
            for (const [k, v] of Object.entries({ hb: "11.2", tp: "12.5", glucosa: "98" }))
              await hoja.locator(`input[data-bateria-campo="${k}"]`).fill(v);
            cae = await fallaTodo(page, falla);
            await hoja.getByRole("button", { name: "Guardar" }).click();
          } else {
            await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
              "aria-busy",
              "true",
              { timeout: 45_000 },
            );
            await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled();
            // Sin red no sale la hoja; con error 500, sale y lo que falla es marcarla.
            cae = await fallaTodo(page, falla, falla === "sin red" ? null : "/pendientes");
            if (viewport === TELEFONO) await modoCompartir(page, "resolver");
            await hoja.locator("[data-imprimir-formato]").click();
            const segundo = hoja.locator("[data-compartir-formato]");
            await expect(async () => {
              if (await segundo.isVisible()) await segundo.click();
              await expect(hoja.getByRole("alert")).toBeVisible({ timeout: 500 });
            }).toPass({ timeout: 45_000 });
          }
          await cae();
          await page.waitForTimeout(1_000);
          expect([e.huella(0), ...deOtros(e)]).toEqual([propio, ...antes]);
          await page.unroute("**/*");
          await page.keyboard.press("Escape");
          const descartar = page.getByRole("button", { name: /^(Descartar|Cerrar sin guardar)/ });
          if (await descartar.isVisible()) await descartar.click();
          await expect(hoja).toHaveCount(0);
          await expect(m.zona.locator("[data-tarea], [data-paso][aria-current]")).toContainText(
            "301",
          );
          await page.waitForTimeout(900);
          const actuo = await alCambiar(m, "301", 200);
          await e.egresar(0);
          await actuo();
          expect(deOtros(e)).toEqual(antes);
          await expect(hoja).toHaveCount(0);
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
        await page.waitForTimeout(900);
        await actuar(m);
        await expect.poll(() => e.huella(otra)).toBe("abierto|0|1");
        await page.context().close();
      });

    test("prioritario del jefe: «Voy yo» sin red y otra persona lo resuelve; no se toma el prioritario de otro", async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia", undefined, "AB");
      await priorizar(e);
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
  await recibeToques(m.page);
  await m.zona.locator("[data-hacer]").click();
  await expect.poll(() => e.estado(1)).toBe("resuelto");
  await recibeToques(m.page);
  await m.zona.locator("[data-hacer]").click();
  await expect.poll(() => e.estado(2)).toBe("resuelto");
  expect(
    psql(
      `select clase from public.pendiente_aplazamientos where pendiente_id = '${e.pacientes[0].pendiente}'`,
    ),
  ).toBe("mas_tarde");
  await m.page.context().close();
});

// El cursor ya está en el «Empezar» de un renglón y otra persona se lleva uno: sube el que sigue.
for (const cual of ["la propuesta de arriba", "ese mismo renglón"] as const)
  for (const ms of [0, 100, 200, 400])
    test(`computadora, «Lo que sigue»: se llevan ${cual}; el clic a los ${ms} ms no toma la de otro`, async ({
      browser,
    }) => {
      const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
      await e.actualizados();
      const { page, zona } = await modoEn(browser, e, COMPUTADORA);
      const renglon = page.locator("[data-caja=sigue] li[data-tanda]").first();
      const titulo = (await renglon.locator("b").textContent())!;
      const arriba = /30[123]/.exec((await zona.locator("[data-propuesta]").textContent())!)![0];
      const m = {
        page,
        boton: renglon.getByRole("button", { name: "Empezar" }),
        viewport: COMPUTADORA,
      };
      const TITULO = {
        solicitar_ambulancia: /ambulancia/i,
        transfundir: /transfu/i,
        curacion: /curaci/i,
      };
      const suyo = Object.values(TITULO).findIndex((r) => r.test(titulo));
      const n = cual === "ese mismo renglón" ? suyo : Number(arriba[2]) - 1;
      const actuo = await alCambiar(m, titulo, ms, "toque", {
        zona: "[data-caja=sigue] li[data-tanda]:first-child",
      });
      await e.egresar(n);
      await actuo();
      await expect(page).toHaveURL(/\/pendientes\?vista=modo$/);
      for (const x of [0, 1, 2].filter((x) => x !== n)) expect(e.huella(x)).toBe("abierto|0|0");
      // Pasado el momento, el clic a propósito sí la toma.
      await renglon.getByRole("button", { name: "Empezar" }).click();
      await expect
        .poll(() => [0, 1, 2].filter((x) => x !== n && e.huella(x) === "abierto|0|1").length)
        .toBe(1);
      await page.context().close();
    });

/**
 * La misma persona con dos aparatos y el mismo enlace: lo que hace en el otro no lo escogió en esta
 * pantalla. A los 1500 ms ya no protege ninguna espera, solo la regla.
 */
const EN_OTRO_APARATO = [0, 100, 200, 400, 1_500];
/** El otro aparato: siempre una computadora, ya en el modo. */
const otroAparato = (browser: Browser, e: Escenario) => modoEn(browser, e, COMPUTADORA);

for (const [aparato, viewport] of APARATOS)
  test.describe(`dos aparatos, ${aparato}`, () => {
    for (const ms of EN_OTRO_APARATO) {
      test(`en el otro empieza la que sigue; lo que iba a «Empezar» a los ${ms} ms no hace esa`, async ({
        browser,
      }) => {
        const e = await escenario(["solicitar_ambulancia", "transfundir"], undefined, "AB");
        await e.actualizados();
        const m = await modoEn(browser, e, viewport);
        const texto = (await m.zona.locator("[data-propuesta]").textContent())!;
        const cama = /30[12]/.exec(texto)![0];
        const n = Number(cama[2]) - 1;
        const dos = await otroAparato(browser, e);
        const actuo = await alCambiar(m, cama, ms);
        await dos.page
          .locator("[data-caja=sigue] li[data-tanda]")
          .first()
          .getByRole("button", { name: "Empezar" })
          .click();
        await expect.poll(() => e.huella(1 - n)).toBe("abierto|0|1");
        await actuo();
        await expect(m.page.getByRole("dialog")).toHaveCount(0);
        expect([e.huella(n), e.huella(1 - n)]).toEqual(["abierto|0|0", "abierto|0|1"]);
        // Al escogerla, sí.
        if (viewport === COMPUTADORA) await m.page.keyboard.press("ArrowDown");
        else await m.zona.locator("[data-seguir-con]").click();
        await m.page.waitForTimeout(900);
        await actuar(m);
        // La ambulancia se da por hecha con el toque; transfundir abre su hoja.
        await expect
          .poll(
            async () =>
              e.estado(1 - n) === "resuelto" || (await m.page.getByRole("dialog").count()) > 0,
          )
          .toBe(true);
        expect(e.huella(n)).toBe("abierto|0|0");
        for (const x of [m, dos]) await x.page.context().close();
      });

      test(`en el otro hace la 301; lo que iba a su «Hecho» a los ${ms} ms no hace la 302`, async ({
        browser,
      }) => {
        const e = await escenario("solicitar_ambulancia");
        await e.tomarTodos();
        const m = await enTanda(browser, e, viewport);
        const dos = await enTanda(browser, e, COMPUTADORA);
        const antes = deOtros(e);
        const actuo = await alCambiar(m, "301", ms);
        await actuar(dos);
        await expect.poll(() => e.estado(0)).toBe("resuelto");
        await actuo();
        expect(deOtros(e)).toEqual(antes);
        await escogerYHacer(m, e);
        for (const x of [m, dos]) await x.page.context().close();
      });
    }

    for (const ms of [200, 1_500])
      test(`en el otro empieza la misma; lo que iba a «Empezar» a los ${ms} ms no la da por hecha`, async ({
        browser,
      }) => {
        const e = await escenario("solicitar_ambulancia", undefined, "A");
        await e.actualizados();
        const m = await modoEn(browser, e, viewport);
        const dos = await otroAparato(browser, e);
        const actuo = await alCambiar(m, "Empezar", ms);
        await dos.zona.locator("[data-empezar]").click();
        await actuo();
        expect(e.huella(0)).toBe("abierto|0|1");
        for (const x of [m, dos]) await x.page.context().close();
      });

    // En computadora está en la franja de arriba, que espera 0.6 s; en lo demás, hasta que se escoja.
    for (const ms of viewport === COMPUTADORA ? [0, 400] : [0, 400, 1_500])
      test(`prioritario: en el otro toca «Voy yo»; el toque a los ${ms} ms no lo da por hecho`, async ({
        browser,
      }) => {
        const e = await escenario("solicitar_ambulancia", undefined, "A");
        await priorizar(e);
        const enModo = async (v: Aparato) => {
          const page = await comoResidente(browser, e, v);
          await page.goto("/pendientes?vista=modo");
          const zona =
            v === COMPUTADORA
              ? "[data-modo-escritorio] [data-franja-prioritarios]"
              : "[data-modo-prioritario]";
          const boton = page.locator(`${zona} [data-voy-yo]:visible`).first();
          await esperarHidratacion(boton);
          await page.waitForTimeout(800);
          await sinAvisoTardio(page);
          await expect(page.getByRole("dialog")).toHaveCount(0);
          return { page, boton, viewport: v, zona };
        };
        const m = await enModo(viewport);
        const dos = await enModo(COMPUTADORA);
        const actuo = await alCambiar(m, "Voy yo", ms, "toque", { zona: m.zona });
        await dos.boton.click();
        await actuo();
        expect(e.estado(0)).toBe("abierto");
        for (const x of [m, dos]) await x.page.context().close();
      });
  });

// La tanda abre en otro paciente del que se tocó: tampoco es suyo hasta que lo escoja.
for (const [aparato, viewport] of APARATOS)
  for (const ms of [0, 200, 1_500])
    test(`${aparato}: egresan al de la 301 justo al dar «Empezar»; el toque a los ${ms} ms no hace la 302`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia");
      await e.actualizados();
      const m = await modoEn(browser, e, viewport);
      const { page, zona } = m;
      await expect(zona.locator("[data-propuesta]")).toContainText("301");
      const medida = await m.boton.boundingBox();
      // «Empezar» sale del aparato y, antes de llegar, otra persona lo egresa.
      await page.route("**/pendientes**", async (ruta) => {
        const p = ruta.request();
        if (p.method() !== "POST" || !p.postData()?.includes(e.pacientes[0].pendiente))
          return ruta.fallback();
        await e.egresar(0);
        await ruta.fallback();
      });
      const actuo = await alCambiar(m, "Empezar", ms, undefined, { medida });
      await zona.locator("[data-empezar]").click();
      await actuo();
      expect(deOtros(e)).toEqual(["abierto|0|1", "abierto|0|1"]);
      // En teléfono, «Seguir con» sale donde estaba «Empezar»: el toque que ya venía tampoco lo escoge.
      const seguir = zona.locator("[data-seguir-con]");
      if (viewport !== COMPUTADORA && ms < 450) await expect(seguir).toBeVisible();
      if (viewport === COMPUTADORA || (await seguir.isVisible())) await escogerYHacer(m, e);
      await page.context().close();
    });

/** Cinco pendientes, cada uno en su renglón; la app le pone la cama al título. */
async function cincoRenglones(browser: Browser, texto: string) {
  const e = await escenario("otro", texto, "ABCDE");
  horaLocalDelServicio(e.j.servicioId, 12); // ya se puede pedir la entrega
  await e.actualizados();
  // En la app el texto no se edita: aquí solo sirve para que el renglón cambie de alto.
  const renombrar = (n: number, texto: string) =>
    psql(`set session_replication_role = replica;
          update public.pendientes set descripcion = '${texto}', actualizado_en = now()
           where id = '${e.pacientes[n].pendiente}'`);
  const { page } = await modoEn(browser, e, COMPUTADORA);
  const renglones = page.locator("[data-caja=sigue] li[data-tanda]");
  await expect(renglones).toHaveCount(4);
  /** De quién es el renglón (0 es el primero). */
  const de = async (i: number) =>
    Number(/30([1-5])/.exec((await renglones.nth(i).locator("b").textContent())!)![1]) - 1;
  const nadieLosTomo = () =>
    expect(e.pacientes.map((_, n) => e.huella(n))).toEqual(Array(5).fill("abierto|0|0"));
  const empezar = (i: number) => renglones.nth(i).getByRole("button", { name: "Empezar" });
  return { e, page, renombrar, de, nadieLosTomo, empezar };
}

// Vale cuándo cayó el dedo, no cuándo lo atendió la app; y se cuenta desde que el cambio se ve.
for (const [ms, trabada, tarda] of [
  [450, 300, 0],
  [700, 300, 0],
  [500, 0, 200],
  [700, 0, 200],
]) {
  const cuenta = ms > 600;
  medida(
    `computadora, «Lo que sigue»: un título crece y ${tarda ? "tarda en pintarse" : "la pantalla se traba"}; el clic a los ${ms} ms ${cuenta ? "sí cuenta" : "no toma la de otro"}`,
    async ({ browser }) => {
      const { e, page, renombrar, de, nadieLosTomo, empezar } = await cincoRenglones(
        browser,
        "Avisar al familiar",
      );
      const [crece, abajo] = [await de(0), empezar(2)];
      const c = (await abajo.boundingBox())!;
      await page.waitForTimeout(2_500); // el canal ya escucha
      await ponerMedidor(page, { tarda, renglon: "[data-caja=sigue]", texto: "apósito" });
      await page.evaluate(() => {
        const w = window as unknown as { medidor: Medidor; aLos?: number; en?: string | null };
        const caja = document.querySelector<HTMLElement>("[data-caja=sigue]")!;
        const mirar = () => {
          if (caja.innerText.includes("apósito")) w.medidor.marcar();
          else requestAnimationFrame(mirar);
        };
        mirar();
        window.addEventListener(
          "click",
          (ev) => {
            w.aLos = w.medidor.aLos(ev);
            const r = (ev.target as Element).closest("button")?.closest("li[data-tanda]");
            w.en = /30[1-5]/.exec(r?.querySelector("b")?.textContent ?? "")?.[0] ?? null;
          },
          { capture: true, once: true },
        );
      });
      const iba = await de(2);
      renombrar(
        crece,
        "Avisar al familiar que hoy retiran el apósito, revisan la herida y anotan cuánto drenó",
      );
      await expect(page.locator("[data-caja=sigue]")).toContainText("apósito", EN_VIVO);
      const punto = await page.evaluate(
        ([x, arriba, alto]) => {
          // Donde estaba ese botón, lo que ahora es de otro.
          for (let y = arriba + 1; y < arriba + alto; y++) {
            const b = document.elementFromPoint(x, y)?.closest("li[data-tanda] button");
            if (b) return [x, y] as const;
          }
          return null;
        },
        [c.x + c.width / 2, c.y, c.height] as const,
      );
      expect(punto).not.toBeNull();
      await tocarTrabada(page, punto!, { ms, trabada, dedo: false });
      const toco = () =>
        page.evaluate(() => {
          const w = window as unknown as { aLos?: number; en?: string | null };
          return w.aLos === undefined ? null : { aLos: w.aLos, en: w.en };
        });
      await expect.poll(toco).not.toBeNull();
      const { aLos, en } = (await toco())!;
      expect(en).not.toBeNull();
      const n = Number(en![2]) - 1;
      expect(n).not.toBe(iba);
      exigirATiempo(ms, aLos);
      if (cuenta) await expect.poll(() => e.huella(n)).toBe("abierto|0|1");
      else {
        await page.waitForTimeout(1_500);
        nadieLosTomo();
      }
      await page.context().close();
    },
  );
}

// Nada cambió en la lista: la mesa entera bajó, o un renglón creció y bajó a los de abajo.
for (const ms of [0, 100, 200, 400]) {
  for (const i of [1, 2])
    test(`computadora, «Lo que sigue»: el jefe pide la entrega y la mesa baja; el clic al ${i + 1}.º a los ${ms} ms no toma la de otro`, async ({
      browser,
    }) => {
      const { e, page, de, nadieLosTomo, empezar } = await cincoRenglones(
        browser,
        "Avisar al familiar",
      );
      const jefe = await comoJefe(e);
      const actuo = await alCambiar(
        { page, boton: empezar(i), viewport: COMPUTADORA },
        "Entregar la guardia",
        ms,
        "toque",
        { sale: false, zona: "[data-modo-escritorio]" },
      );
      const pedida = await jefe.rpc("fn_pedir_entrega", {
        p_nota: "",
        p_clave_idempotencia: randomUUID(),
      });
      expect(pedida.error).toBeNull();
      await actuo();
      await expect(
        page.locator("[data-modo-escritorio] [data-franja-entrega-pedida]"),
      ).toBeVisible();
      nadieLosTomo();
      // Pasado el momento, el clic a propósito sí la toma.
      const suya = await de(i);
      await empezar(i).click();
      await expect.poll(() => e.huella(suya)).toBe("abierto|0|1");
      await page.context().close();
    });

  test(`computadora, «Lo que sigue»: un título crece y baja a los de abajo; el clic a los ${ms} ms no toma la de otro`, async ({
    browser,
  }) => {
    const { e, page, renombrar, de, nadieLosTomo, empezar } = await cincoRenglones(
      browser,
      "Avisar al familiar",
    );
    const actuo = await alCambiar(
      { page, boton: empezar(2), viewport: COMPUTADORA },
      "apósito",
      ms,
      "toque",
      { sale: false, zona: "[data-caja=sigue]" },
    );
    const crece = await de(0);
    renombrar(
      crece,
      "Avisar al familiar que hoy retiran el apósito, revisan la herida y anotan cuánto drenó",
    );
    await actuo();
    nadieLosTomo();
    const suya = await de(2);
    await empezar(2).click();
    await expect.poll(() => e.huella(suya)).toBe("abierto|0|1");
    await page.context().close();
  });

  test(`computadora, prioritario: «Voy yo» sin red y luego lo toman en el otro; el clic a los ${ms} ms no lo da por hecho`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia", undefined, "A");
    await priorizar(e);
    const zona = "[data-modo-escritorio] [data-franja-prioritarios]";
    const enModo = async () => {
      // A este ancho, «Hecho» queda donde estaba «Voy yo»; más ancho, ahí queda «No se pudo».
      const page = await comoResidente(browser, e, COMPUTADORA);
      await page.setViewportSize({ width: 1100, height: 860 });
      await page.goto("/pendientes?vista=modo");
      const boton = page.locator(`${zona} [data-voy-yo]:visible`).first();
      await esperarHidratacion(boton);
      await page.waitForTimeout(800);
      await sinAvisoTardio(page);
      return { page, boton, viewport: COMPUTADORA };
    };
    const m = await enModo();
    const dos = await enModo();
    const cae = await fallaTodo(m.page, "sin red");
    await m.boton.click();
    await cae();
    await m.page.unroute("**/*");
    await expect(m.page.getByText("No hubo conexión").first()).toBeVisible();
    await expect(m.boton).toBeEnabled();
    expect(e.huella(0)).toBe("abierto|0|0");
    const actuo = await alCambiar(m, "Voy yo", ms, "toque", { zona });
    await dos.boton.click();
    await actuo();
    expect(e.estado(0)).toBe("abierto");
    for (const x of [m, dos]) await x.page.context().close();
  });
}

test("computadora: lo que la propia persona desliza o abre no frena su clic", async ({
  browser,
}) => {
  const { e, page, de } = await cincoRenglones(browser, "Avisar al familiar");
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.waitForTimeout(800);
  const suya = await de(3);
  const actuo = await page.evaluate(() => {
    scrollTo(0, 1e6);
    const b = document.querySelectorAll<HTMLElement>("[data-caja=sigue] li[data-tanda] button")[3];
    const r = b.getBoundingClientRect();
    const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
    document
      .elementFromPoint(clientX, clientY)!
      .dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
      );
    return scrollY;
  });
  expect(actuo).toBeGreaterThan(0);
  await expect.poll(() => e.huella(suya)).toBe("abierto|0|1");
  await page.context().close();
});

test("computadora, prioritarios: al abrir la cola, el siguiente clic ya sirve", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia", undefined, "AB");
  await priorizar(e);
  const { page } = await modoEn(browser, e, COMPUTADORA);
  const franja = page.locator("[data-modo-escritorio] [data-franja-prioritarios]");
  await franja.locator("[data-y-mas]").evaluate((mas: HTMLElement) => {
    const caja = mas.closest("[data-franja-prioritarios]")!;
    const clic = (b: Element) => {
      const r = b.getBoundingClientRect();
      const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
      b.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
      );
    };
    clic(mas);
    setTimeout(() => clic(caja.querySelector("[data-cola-prioritarios] [data-voy-yo]")!), 100);
  });
  await expect
    .poll(() => [0, 1].map((n) => e.huella(n)).sort())
    .toEqual(["abierto|0|0", "abierto|0|1"]);
  await page.context().close();
});

const ACOSTADO = { width: 1180, height: 820 };
const CON_TECLADO = { width: 820, height: 760 };
const HOJA = "[data-hoja-todos] li[data-tanda]:nth-child(2) button";
const MESA = "[data-modo-escritorio] [data-caja=sigue] li[data-tanda]:nth-child(2) button";
const FRANJA = "[data-tablero] [data-franja-prioritarios] [data-voy-yo]";

/** Toca `cual` donde se ve, `ms` después de que aparece o de que cambia el tamaño de la pantalla. */
async function tocarAlVerlo(page: Page, cual: string, ms: number, alGirar: boolean) {
  await page.evaluate(
    ([cual, ms, alGirar]) => {
      const w = window as unknown as { __toco?: boolean };
      w.__toco = false;
      const [ancho, alto] = [innerWidth, innerHeight];
      const mirar = () => {
        const giro = innerWidth !== ancho || innerHeight !== alto;
        const ver = () =>
          [...document.querySelectorAll<HTMLElement>(cual)].find((b) => b.offsetParent);
        if ((alGirar && !giro) || !ver()) return void requestAnimationFrame(mirar);
        setTimeout(() => {
          const b = ver()!;
          b.scrollIntoView({ block: "nearest" });
          const r = b.getBoundingClientRect();
          const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
          b.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
          );
          w.__toco = true;
        }, ms);
      };
      requestAnimationFrame(mirar);
    },
    [cual, ms, alGirar] as const,
  );
  return () =>
    page.waitForFunction(() => (window as unknown as { __toco?: boolean }).__toco, null, EN_VIVO);
}
const tomados = (e: Escenario) =>
  e.pacientes.filter((_, n) => e.huella(n) === "abierto|0|1").length;

// Lo que mueve la propia persona no frena su siguiente toque.
for (const ms of [100, 300]) {
  for (const [aparato, viewport] of APARATOS)
    test(`${aparato}: abrir «Ver todos» y a los ${ms} ms tocar «Empezar» sí empieza`, async ({
      browser,
    }) => {
      const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
      const { page } = await modoEn(browser, e, viewport);
      const toco = await tocarAlVerlo(page, HOJA, ms, false);
      await page.locator("[data-ver-todos]:visible").first().click();
      await toco();
      await expect.poll(() => tomados(e)).toBe(1);
      await page.context().close();
    });

  for (const [caso, a, de, despues] of [
    ["girar con «Ver todos» abierta", HOJA, IPAD, ACOSTADO],
    ["girar de regreso con «Ver todos» abierta", HOJA, ACOSTADO, IPAD],
    ["el teclado con «Ver todos» abierta", HOJA, IPAD, CON_TECLADO],
    ["girar en «Lo que sigue»", MESA, IPAD, ACOSTADO],
    ["girar en Resumen de piso", FRANJA, IPAD, ACOSTADO],
    ["girar de regreso en Resumen de piso", FRANJA, ACOSTADO, IPAD],
  ] as const)
    test(`iPad: ${caso} y a los ${ms} ms tocar sí empieza`, async ({ browser }) => {
      const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
      await e.actualizados();
      if (a === FRANJA) await priorizar(e);
      const { page } = await modoEn(browser, e, IPAD);
      await page.setViewportSize(de);
      if (a === FRANJA) {
        await page.goto("/hoy");
        await sinAviso(page);
        await esperarHidratacion(page.locator(`${FRANJA}:visible`).first());
      }
      await page.waitForTimeout(800);
      if (a === HOJA) await page.locator("[data-ver-todos]:visible").first().click();
      await page.waitForTimeout(1_200);
      const toco = await tocarAlVerlo(page, a, ms, true);
      await page.setViewportSize(despues);
      await toco();
      await expect.poll(() => tomados(e)).toBe(1);
      await page.context().close();
    });
}

/** Toca `uno` y, `ms` después, lo que se vea en `dos`. */
const tocarDos = (page: Page, uno: string, dos: string, ms: number) =>
  page.evaluate(
    async ([uno, dos, ms]) => {
      const tocar = (cual: string) => {
        const b = [...document.querySelectorAll<HTMLElement>(cual)].find((x) => x.offsetParent)!;
        const r = b.getBoundingClientRect();
        const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
        b.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
        );
      };
      tocar(uno);
      await new Promise((r) => setTimeout(r, ms));
      tocar(dos);
    },
    [uno, dos, ms] as const,
  );
const resueltos = (e: Escenario) => e.pacientes.filter((_, n) => e.estado(n) === "resuelto").length;

// Lo que cambia al guardar la propia persona espera solo 0.8 s, por el doble toque (`doble-toque-propio.spec.ts`); otro botón, nada.
for (const ms of [0, 100, 300]) {
  for (const [aparato, viewport] of APARATOS)
    test(`${aparato}: «Empezar» y a los ${900 + ms} ms de verlo, «Hecho» sí cuenta`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia");
      await e.actualizados();
      const { page, boton } = await modoEn(browser, e, viewport);
      const toco = await tocarAlVerlo(
        page,
        `${ZONA(viewport)} [data-hacer]:not(:disabled)`,
        900 + ms,
        false,
      );
      await boton.click();
      await toco();
      await expect.poll(() => resueltos(e)).toBe(1);
      await page.context().close();
    });

  test(`computadora: «Hecho» y a los ${ms} ms «Empezar» lo que sigue sí empieza`, async ({
    browser,
  }) => {
    const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
    await e.actualizados();
    const m = await modoEn(browser, e, COMPUTADORA);
    await m.boton.click();
    await expect(m.zona.locator("[data-hacer]")).toBeEnabled(EN_VIVO);
    await recibeToques(m.page);
    await tocarDos(m.page, "[data-caja=mio] [data-hacer]", MESA.replace(":nth-child(2)", ""), ms);
    await expect
      .poll(() => [0, 1, 2].filter((n) => /\|1$/.test(e.huella(n))).length, EN_VIVO)
      .toBe(2);
    await m.page.context().close();
  });

  for (const [aparato, viewport] of APARATOS)
    test(`${aparato}: «Más tarde» y a los ${900 + ms} ms de cerrarse la hoja, «Empezar» lo que sigue sí empieza`, async ({
      browser,
    }) => {
      const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
      await e.actualizados();
      const { page, zona } = await modoEn(browser, e, viewport);
      const cama = /30[123]/.exec((await zona.innerText())!)![0];
      await zona.locator("[data-no-ahora]").click();
      await page.getByRole("dialog").locator("[data-mas-tarde]").waitFor();
      await page.waitForTimeout(800);
      await page.evaluate(
        ([zona, cama, ms]) => {
          const mirar = () => {
            const b = [...document.querySelectorAll<HTMLElement>(`${zona} [data-empezar]`)].find(
              (x) => x.offsetParent,
            );
            const sigue =
              b &&
              !document.querySelector(zona)!.textContent!.includes(cama) &&
              !document.querySelector("dialog[open]");
            if (!sigue) return void requestAnimationFrame(mirar);
            setTimeout(() => {
              const r = b.getBoundingClientRect();
              const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
              b.dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
              );
            }, ms);
          };
          requestAnimationFrame(mirar);
        },
        [ZONA(viewport), cama, 900 + ms] as const,
      );
      await page.getByRole("dialog").locator("[data-mas-tarde]").click();
      await expect.poll(() => tomados(e), EN_VIVO).toBe(1);
      expect(e.huella(Number(cama[2]) - 1)).toBe("abierto|1|0");
      await page.context().close();
    });

  test(`computadora, prioritario: «Voy yo» y a los ${900 + ms} ms de verlo, «Hecho» sí cuenta`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia", undefined, "A");
    await priorizar(e);
    const { page } = await modoEn(browser, e, COMPUTADORA);
    const franja = "[data-modo-escritorio] [data-franja-prioritarios]";
    await page.evaluate(
      ([franja, ms]) => {
        const mirar = () => {
          const b = [...document.querySelectorAll<HTMLButtonElement>(`${franja} button`)].find(
            (x) => x.textContent?.trim() === "Hecho" && !x.disabled,
          );
          if (!b) return void requestAnimationFrame(mirar);
          setTimeout(() => {
            const r = b.getBoundingClientRect();
            const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
            b.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
            );
          }, ms);
        };
        requestAnimationFrame(mirar);
      },
      [franja, 900 + ms] as const,
    );
    await page.locator(`${franja} [data-voy-yo]:visible`).first().click();
    await expect.poll(() => e.estado(0), EN_VIVO).toBe("resuelto");
    await page.context().close();
  });
}

// Lo mismo, y en ese momento otra persona cierra uno: ahí sí se frena.
for (const que of ["girar", "abrir la hoja"] as const)
  for (const ms of [0, 200])
    test(`iPad: ${que} a la vez que egresan al del segundo renglón; el toque a los ${ms} ms no empieza el que sube`, async ({
      browser,
    }) => {
      const e = await escenario(["solicitar_ambulancia", "transfundir", "curacion"]);
      const { page } = await modoEn(browser, e, IPAD);
      const verTodos = page.locator("[data-ver-todos]:visible").first();
      const renglon = page.locator("[data-hoja-todos] li[data-tanda]").nth(1);
      await verTodos.click();
      const cama = /30[123]/.exec((await renglon.textContent())!)![0];
      const n = Number(cama[2]) - 1;
      if (que === "abrir la hoja") {
        await page.keyboard.press("Escape");
        await expect(renglon).toBeHidden();
      }
      await page.waitForTimeout(1_200);
      // Lo nuevo ya llegó al aparato, pero se pinta justo después de girar o de abrir.
      let soltar = () => {};
      const suelta = new Promise<void>((r) => (soltar = r));
      let llego = () => {};
      const leido = new Promise<void>((r) => (llego = r));
      await page.route(/\/(pendientes|api\/lecturas\/modoPorPaciente)(\?|$)/, async (ruta) => {
        if (!traeLaLista(ruta.request(), "/pendientes", "modoPorPaciente")) return ruta.continue();
        const r = await ruta.fetch();
        llego();
        await suelta;
        await ruta.fulfill({ response: r });
      });
      await e.egresar(n);
      await leido;
      if (que === "girar") await page.setViewportSize(ACOSTADO);
      else await verTodos.click();
      const actuo = await alCambiar(
        { page, boton: renglon.getByRole("button"), viewport: IPAD },
        cama,
        ms,
        "toque",
        { zona: "[data-hoja-todos] li[data-tanda]:nth-child(2)" },
      );
      soltar();
      await actuo();
      for (const x of [0, 1, 2].filter((x) => x !== n)) expect(e.huella(x)).toBe("abierto|0|0");
      await page.context().close();
    });

const camaDe = (texto: string | null | undefined) => Number(/30([1-5])/.exec(texto ?? "")?.[1]) - 1;
/** El dedo que iba al botón de ese renglón: toca ahí `ms` después de que la lista se mueve. Dice cuál quedó debajo. */
async function alMoverse(page: Page, lista: string, i: number, ms: number) {
  await page.evaluate(
    ([lista, i, ms]) => {
      const w = window as unknown as { __toco?: boolean; __bajo?: string | null };
      w.__toco = false;
      const caja = () => {
        const li = [...document.querySelectorAll<HTMLElement>(`${lista} li[data-tanda]`)][i];
        const r = li?.querySelector("button")?.getBoundingClientRect();
        return r && { de: li.dataset.tanda, x: r.x + r.width / 2, y: r.y + r.height / 2 };
      };
      const iba = caja()!;
      const mirar = () => {
        const c = caja();
        if (c && c.de === iba.de && Math.abs(c.y - iba.y) < 8)
          return void requestAnimationFrame(mirar);
        setTimeout(() => {
          const bajo = document.elementFromPoint(iba.x, iba.y);
          w.__bajo = bajo?.closest("li[data-tanda]")?.textContent;
          bajo?.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              clientX: iba.x,
              clientY: iba.y,
            }),
          );
          w.__toco = true;
        }, ms);
      };
      requestAnimationFrame(mirar);
    },
    [lista, i, ms] as const,
  );
  return async () => {
    await page.waitForFunction(
      () => (window as unknown as { __toco?: boolean }).__toco,
      null,
      EN_VIVO,
    );
    await page.waitForTimeout(1_500);
    return camaDe(await page.evaluate(() => (window as unknown as { __bajo?: string }).__bajo));
  };
}

// Lo que ya se tocó aquí, si después lo cambia otra persona (o la misma en su otro aparato), es ajeno: frena.
const LA_HOJA = "[data-hoja-todos]";
const LA_MESA = "[data-modo-escritorio] [data-caja=sigue]";
/** Aquí lo del jefe baja la mesa un renglón entero; a 1280, unos 22 px, y el dedo sigue sobre el mismo. */
const ANCHA = { width: 1440, height: 900 };
for (const [que, cambia] of [
  ["el jefe lo marca prioritario", (e: Escenario) => priorizar(e, [e.pacientes[0]])],
  ["en el otro aparato lo deja para más tarde", (e: Escenario) => e.masTarde(0)],
] as const)
  for (const [donde, viewport, lista, i] of [
    ["iPad, «Ver todos»", IPAD, LA_HOJA, 1],
    ["computadora, «Ver todos»", COMPUTADORA, LA_HOJA, 1],
    ["computadora, «Lo que sigue»", COMPUTADORA, LA_MESA, 2],
    ["computadora ancha, «Lo que sigue»", ANCHA, LA_MESA, 2],
  ] as const)
    for (const ms of [0, 160, 320, 480])
      test(`${donde}: empezó el de la 301 y ${que}; el toque a los ${ms} ms no toma el de otro`, async ({
        browser,
      }) => {
        const e = await escenario("otro", "Avisar al familiar", "ABCDE");
        await e.actualizados();
        const { page, zona, boton } = await modoEn(browser, e, viewport);
        await expect(zona).toContainText("301");
        await boton.click();
        await expect.poll(() => e.huella(0)).toBe("abierto|0|1");
        await expect(zona.locator("[data-hacer]")).toBeEnabled(EN_VIVO);
        if (lista === LA_HOJA) await page.locator("[data-ver-todos]:visible").first().click();
        await page.waitForTimeout(3_500);
        const suya = camaDe(await page.locator(`${lista} li[data-tanda]`).nth(i).textContent());
        const toco = await alMoverse(page, lista, i, ms);
        await cambia(e);
        const bajo = await toco();
        if (viewport === ANCHA && que === "el jefe lo marca prioritario")
          expect(bajo).not.toBe(suya);
        // Si quedó otra vez bajo el dedo el que buscaba, lo toma; si quedó otro, a nadie.
        const tomados = [1, 2, 3, 4].filter((n) => e.huella(n) !== "abierto|0|0");
        expect(tomados).toEqual(bajo === suya ? [suya] : []);
        await page.context().close();
      });

for (const ms of [0, 150, 350])
  test(`teléfono, franja de Resumen: «Voy yo» aquí y «No se pudo» en el otro aparato; el toque a los ${ms} ms no toma el de otro`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia", undefined, "AB");
    await e.actualizados();
    await priorizar(e);
    const page = await comoResidente(browser, e, TELEFONO);
    await page.goto("/hoy");
    const franja = page.locator("[data-franja-prioritarios]:visible").first();
    await esperarHidratacion(franja.locator("[data-voy-yo]").first());
    await page.waitForTimeout(800);
    await sinAviso(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(franja).toContainText("301");
    await franja.locator("[data-voy-yo]").first().click();
    const hecho = franja.locator("[data-hecho-prioritario]");
    await expect(hecho).toBeEnabled(EN_VIVO);
    await page.waitForTimeout(3_500);
    const caja = (await hecho.boundingBox())!;
    // Toca donde estaba «Hecho», `ms` después de que ese botón ya es de otro.
    await page.evaluate(
      ([x, y, ms]) => {
        const w = window as unknown as { __toco?: boolean };
        w.__toco = false;
        const era = document.elementFromPoint(x, y);
        const mirar = () => {
          if (era?.isConnected && document.elementFromPoint(x, y) === era)
            return void requestAnimationFrame(mirar);
          setTimeout(() => {
            document.elementFromPoint(x, y)?.dispatchEvent(
              new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
              }),
            );
            w.__toco = true;
          }, ms);
        };
        requestAnimationFrame(mirar);
      },
      [caja.x + caja.width / 2, caja.y + caja.height / 2, ms] as const,
    );
    await e.noSePudo(0);
    await page.waitForFunction(
      () => (window as unknown as { __toco?: boolean }).__toco,
      null,
      EN_VIVO,
    );
    await page.waitForTimeout(1_500);
    expect(e.huella(1)).toBe("abierto|0|0");
    // Pasado el momento, tomarlo a propósito sí se puede.
    await franja.locator("[data-voy-yo]").first().click();
    await expect.poll(() => e.huella(1)).toBe("abierto|0|1");
    await page.context().close();
  });
