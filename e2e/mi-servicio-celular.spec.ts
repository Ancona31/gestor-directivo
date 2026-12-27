import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  clave,
  clienteJefe,
  entrarJefe,
  quieto as quietoDelTodo,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { colisiones } from "./apoyo/colisiones";
import { recortes } from "./apoyo/recortes";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";
import { cajaVisible } from "./apoyo/caja-visible";
import { abierta, icono } from "./apoyo/alergias";
import { esperarHidratacion } from "./apoyo/reposo";

/**
 * «Mi servicio» en el teléfono (maqueta «Quirófano en celular», 23-dic):
 *  1. A 360, 390 y 430, claro y oscuro, en cada pantalla: la página no se desplaza de lado, ningún
 *     texto se recorta ni se encima, y todo lo que se toca mide 44 px.
 *  2. Con el dedo: mover a otro día quedándose sobre la tira, a otra semana con su flecha, y «Deshacer»;
 *     soltarla donde estaba no cambia nada.
 *  3. Deslizar: la Semana cambia el día elegido y la tira pasa de semana.
 *  4. A 360 (también en un teléfono bajito), con «sin código» presente, la barra de abajo no tapa ningún
 *     espacio ni destino: ni al desplazar, ni al arrastrar, ni al colocar.
 *  5. Con el dedo, el centro de una tarjeta con alergias abre la cirugía.
 *  6. La barra y «Más» dicen solo lo que cada quien puede abrir.
 * Datos ficticios; nada depende de la hora.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(420_000);
test.use({ actionTimeout: 15_000 });

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrarMiServicio();
});

async function abrir(browser: Browser, ancho: number, esquema: "light" | "dark" = "light") {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: ancho === 360 ? 740 : ancho === 390 ? 844 : 932 },
    hasTouch: true,
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  ctx.setDefaultTimeout(15_000);
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}

/** Quieta, sin esperar una animación que no termina (una página recién abierta). */
const quieto = (page: Page) => Promise.race([quietoDelTodo(page), page.waitForTimeout(1500)]);

/** Lo que se toca y mide menos de 44 px (cuenta su área ampliada con `::after`). */
const chicos = (page: Page) =>
  page.evaluate(() => {
    const dialogos = [...document.querySelectorAll<HTMLElement>("dialog[open]")].filter(
      (d) => !d.inert,
    );
    const raiz = dialogos.at(-1) ?? document.body;
    return [
      ...raiz.querySelectorAll<HTMLElement>(
        "button, a[href], [role='switch'], [role='tab'], input, select, label",
      ),
    ]
      .filter((x) => {
        if (x.closest("[inert], .sr-only, [aria-hidden='true']")) return false;
        if (x.matches("input") && x.closest("label")) return false;
        if (x.matches("label") && !x.querySelector("input")) return false;
        const r = x.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight) return false;
        const a = getComputedStyle(x, "::after");
        const amplia = a.content !== "none" && a.position === "absolute";
        const mas = (l: string) => (amplia ? Math.max(0, -parseFloat(l) || 0) : 0);
        return (
          r.height + mas(a.top) + mas(a.bottom) < 43.5 ||
          r.width + mas(a.left) + mas(a.right) < 43.5
        );
      })
      .map((x) => {
        const r = x.getBoundingClientRect();
        return `${(x.getAttribute("aria-label") ?? x.textContent ?? "").trim().slice(0, 40)} (${Math.round(r.width)}×${Math.round(r.height)})`;
      });
  });

async function revisar(page: Page, nombre: string) {
  await quieto(page);
  if (process.env.MS_CAPTURAS)
    await page.screenshot({ path: `${process.env.MS_CAPTURAS}/${nombre}.png` });
  const f = {
    lado: await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    recortes: await recortes(page, "[data-ms], nav[data-fijo-abajo]"),
    colisiones: await colisiones(page),
    chicos: await chicos(page),
  };
  expect.soft(f, nombre).toEqual({ lado: 0, recortes: [], colisiones: [], chicos: [] });
}

for (const ancho of [360, 390, 430] as const)
  for (const esquema of ["light", "dark"] as const)
    test(`${ancho} ${esquema}: cada pantalla sin recortes, encimados ni toques chicos`, async ({
      browser,
    }) => {
      const { ctx, page } = await abrir(browser, ancho, esquema);
      const n = (x: string) => `${ancho}-${esquema}-${x}`;
      const ir = async (vista: string, dia: string) => {
        await page.goto(`/quirofano?vista=${vista}&fecha=${dia}`);
        await expect(page.locator(`[data-ms='telefono'][data-ms-vista='${vista}']`)).toBeVisible({
          timeout: 30_000,
        });
      };
      await ir("dia", e.dia(0));
      await expect(page.locator(`[data-ms-chip='${e.prog.ana}']`)).toBeVisible();
      await revisar(page, n("dia"));
      await page.locator("[data-qt-calendario]").evaluate((x) => x.scrollTo(0, 9999));
      await revisar(page, n("dia-abajo"));
      await ir("dia", e.dia(1));
      await expect(page.locator("[data-ms-franja]")).toHaveCount(1);
      await page.locator("[data-qt-calendario]").evaluate((x) => x.scrollTo(9999, 0));
      await revisar(page, n("dia-colegiada"));
      await ir("semana", e.dia(0));
      await expect(page.locator(`[data-ms-chip='${e.prog.ana}']`)).toBeVisible();
      await revisar(page, n("semana"));
      await ir("semana", e.dia(-7));
      await expect(page.locator(".mst-nr").first()).toBeVisible();
      await revisar(page, n("semana-pasada"));
      await ir("mes", e.dia(0));
      await expect(page.locator(".qt-mes-c [data-ms-chip]")).toHaveCount(2, { timeout: 20_000 });
      await expect(
        page.locator(`.qt-mes-d[data-fecha='${e.dia(0)}'] i[data-turno='matutino']`),
      ).toHaveCount(1);
      await revisar(page, n("mes"));

      await ir("dia", e.dia(0));
      await page.locator("[data-boton-por-programar]").click();
      const hoja = page.getByRole("dialog");
      await expect(hoja.locator("[data-ms-cola-item]").first()).toBeVisible();
      await revisar(page, n("cola-piso"));
      await page.locator("[data-ms-pestana='externa']").click();
      await revisar(page, n("cola-externa"));
      await page.locator("[data-ms-pestana='suspendidas']").click();
      await revisar(page, n("cola-suspendidas"));
      await page.locator("[data-ms-pestana='externa']").click();
      await page.locator(`[data-ms-cola-item='${e.cx.pedro}']`).click();
      await expect(page.locator("[data-ms-toma='colocar']")).toBeVisible();
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      // Al colocar se ve al menos un lugar verde.
      await expect(page.locator("[data-ms-destino='ok']").first()).toBeInViewport();
      await revisar(page, n("colocar"));
      await page.getByRole("button", { name: "Cancelar" }).click();
      await page.locator(`[data-ms-libre='${clave(e.sala1, e.dia(0), "vespertino", 1)}']`).click();
      await expect(page.getByRole("dialog", { name: "¿A quién pones?" })).toBeVisible();
      await expect(
        page.getByRole("dialog").getByRole("button", { name: "Prestar espacio 1" }),
      ).toBeInViewport();
      await revisar(page, n("elegir"));
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await page.locator(`[data-ms-chip='${e.prog.luis}']`).click();
      await expect(page.locator("[data-ms-ficha]")).toBeVisible();
      await revisar(page, n("ficha"));
      await page.locator("[data-ms-mas-datos]").click();
      await revisar(page, n("ficha-datos"));
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      for (const [boton, x] of [
        ["[data-ms-pendientes]", "pendientes"],
        ["[data-ms-hojas]", "hojas"],
        ["[data-boton-urgencias]", "urgencias"],
      ] as const) {
        await page.locator(boton).click();
        await expect(page.locator("dialog[open]")).toHaveCount(1);
        await revisar(page, n(x));
        await page.keyboard.press("Escape");
        await expect(page.locator("dialog[open]")).toHaveCount(0);
      }
      await page.goto("/quirofano/mas");
      await expect(page.getByRole("link", { name: "Ajustes de quirófano" })).toBeVisible();
      await revisar(page, n("mas"));
      await ctx.close();
    });

for (const ancho of [360, 390, 430] as const)
  test(`${ancho}: tocar con el dedo el centro de una tarjeta con alergias abre la cirugía`, async ({
    browser,
  }) => {
    // Con el dedo el navegador busca el botón más cercano: el ratón no lo descubre.
    const { ctx, page } = await abrir(browser, ancho);
    for (const vista of ["dia", "semana"] as const) {
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.dia(0)}`);
      for (const quien of ["ana", "luis"] as const) {
        const tarjeta = page.locator(`[data-ms-chip='${e.prog[quien]}']:visible`);
        await esperarHidratacion(tarjeta);
        await expect(icono(tarjeta)).toHaveCount(1);
        await quieto(page);
        await tarjeta.scrollIntoViewIfNeeded();
        const c = await cajaVisible(tarjeta);
        await page.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2);
        await expect(page.locator("[data-ms-ficha]"), `${vista} ${quien}`).toBeVisible();
        await expect(abierta(page)).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(page.locator("dialog[open]")).toHaveCount(0);
      }
    }
    await ctx.close();
  });

const vivo = (cx: string) =>
  psql(`select coalesce(string_agg(fecha || '|' || turno || '|' || espacio, ','), '')
          from public.programaciones_quirofano where cirugia_id = '${cx}' and liberada_en is null`);

test("Con el dedo: a otro día por la tira, a otra semana por su flecha, y «Deshacer»", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 390);
  const cdp = await ctx.newCDPSession(page);
  const tocar = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const centro = async (sel: string) => {
    const b = await cajaVisible(page.locator(sel).first());
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  let en = { x: 0, y: 0 };
  const levantar = async (sel: string) => {
    await quieto(page);
    en = await centro(sel);
    await tocar("touchStart", en.x, en.y);
    await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  };
  const llevar = async (b: { x: number; y: number }) => {
    for (let i = 1; i <= 10; i++)
      await tocar("touchMove", en.x + ((b.x - en.x) * i) / 10, en.y + ((b.y - en.y) * i) / 10);
    en = b;
  };
  const chip = `[data-ms-chip='${e.prog.luis}']`;
  const antes = `${e.dia(0)}|matutino|2`;
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
  await expect(page.locator(chip)).toBeVisible({ timeout: 30_000 });

  // Soltarla donde está: nada.
  await levantar(chip);
  await llevar({ x: en.x + 4, y: en.y + 6 });
  await tocar("touchEnd");
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
  expect(vivo(e.cx.luis)).toBe(antes);

  // Al miércoles, quedándose sobre él.
  await levantar(chip);
  await llevar(await centro(`[data-dia='${e.dia(2)}']`));
  await expect(page.locator(`[data-ms-vista-dia='${e.dia(2)}']`)).toBeVisible();
  const mie = `[data-qt-celda='${e.sala1}|${e.dia(2)}|matutino']`;
  await llevar(await centro(mie));
  await expect(page.locator(mie)).toHaveAttribute("data-ms-encima", "ok");
  if (process.env.MS_CAPTURAS)
    await page.screenshot({ path: `${process.env.MS_CAPTURAS}/arrastre-otro-dia.png` });
  await tocar("touchEnd");
  await expect.poll(() => vivo(e.cx.luis)).toBe(`${e.dia(2)}|matutino|1`);
  await expect(page.locator(chip)).toBeVisible();
  await page.locator("[data-ms-deshacer]").click();
  await expect.poll(() => vivo(e.cx.luis)).toBe(antes);

  // A la semana siguiente, por la flecha.
  await page.locator(`[data-dia='${e.dia(0)}']`).click();
  await expect(page.locator(chip)).toBeVisible();
  await levantar(chip);
  await llevar(await centro("[data-ms-sobrevolar='paso|1']"));
  await expect(page.locator(`[data-dia='${e.dia(7)}']`)).toBeVisible();
  const lun = `[data-qt-celda='${e.sala1}|${e.dia(7)}|vespertino']`;
  await llevar({ x: 200, y: 420 });
  await expect(page.locator(lun)).toBeVisible();
  await llevar(await centro(lun));
  await expect(page.locator(lun)).toHaveAttribute("data-ms-encima", "ok");
  await tocar("touchEnd");
  await expect.poll(() => vivo(e.cx.luis)).toBe(`${e.dia(7)}|vespertino|1`);
  await page.locator("[data-ms-deshacer]").click();
  await expect.poll(() => vivo(e.cx.luis)).toBe(antes);

  // En Semana, deslizar elige el día; en la tira, pasa de semana.
  await page.goto(`/quirofano?vista=semana&fecha=${e.dia(0)}`);
  await expect(page.locator(chip)).toBeVisible({ timeout: 30_000 });
  await quieto(page);
  await cdp.send("Input.synthesizeScrollGesture", { x: 300, y: 500, xDistance: -255 });
  await expect(page.locator(`[data-dia='${e.dia(1)}']`)).toHaveAttribute("aria-pressed", "true");
  // La tira no siempre está a la misma altura: a quien modera le sale antes la franja de liberar.
  const tira = await cajaVisible(page.locator(`[data-dia='${e.dia(1)}']`));
  await cdp.send("Input.synthesizeScrollGesture", {
    x: 300,
    y: tira.y + tira.height / 2,
    xDistance: -300,
  });
  await expect(page.locator(`[data-dia='${e.dia(8)}']`)).toHaveAttribute("aria-pressed", "true");
  await ctx.close();
});

for (const alto of [740, 640] as const)
  test(`360×${alto} con «sin código»: la barra no tapa espacios ni destinos al desplazar, arrastrar ni colocar`, async ({
    browser,
  }) => {
    // Una de Piso, programada antes de pedir el código.
    const dx = psql(`select cie10 from public.cat_diagnosticos order by cie10 limit 1`);
    if (!Number(psql(`select count(*) from public.cirugias where estancia_id = '${e.piso}'`))) {
      const { error } = await (await clienteJefe(e.j)).schema("app").rpc("fn_ms_programar", {
        p_ref_tipo: "estancia",
        p_ref_id: e.piso,
        p_sala: e.sala1,
        p_fecha: e.dia(3),
        p_turno: "matutino",
        p_espacio: 1,
        p_duracion_min: 60,
        p_codigos: {
          procedimiento_cie9: "81.54",
          procedimiento_texto: "Rodilla der.",
          diagnostico_cie10: dx,
          diagnostico_texto: "Dolor ficticio",
        },
        p_clave: randomUUID(),
      } as never);
      expect(error).toBeNull();
      psql(`update public.cirugias set diagnostico_cie10 = null where estancia_id = '${e.piso}'`);
    }
    const { ctx, page } = await abrir(browser, 360);
    await page.setViewportSize({ width: 360, height: alto });
    const cdp = await ctx.newCDPSession(page);
    const tocar = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    const chip = page.locator(`[data-ms-chip='${e.prog.luis}']`);
    const calendario = page.locator("[data-qt-calendario]");
    const ultimo = page.locator(`[data-qt-celda='${e.sala1}|${e.dia(0)}|vespertino']`);
    /** Lo que se ve del calendario termina donde empieza lo de abajo, y su final se alcanza entero. */
    const libreDeBarra = async (donde: string) => {
      const r = await page.evaluate(() => {
        const cal = document.querySelector<HTMLElement>("[data-qt-calendario]")!;
        const barra = [...document.querySelectorAll("nav[data-fijo-abajo]")]
          .map((x) => x.getBoundingClientRect())
          .find((x) => x.height > 0)!;
        const c = cal.getBoundingClientRect();
        const pie = [...document.querySelectorAll("[data-ms-toma], .qt-pie")]
          .map((x) => x.getBoundingClientRect())
          .find((x) => x.height > 0);
        // Píxeles enteros: la línea de la barra mide medio píxel.
        return {
          tapaCalendario: Math.max(0, Math.floor(c.bottom - barra.top)),
          tapaPie: pie ? Math.max(0, Math.floor(pie.bottom - barra.top)) : "sin pie",
          pieEncima: pie ? Math.max(0, Math.floor(c.bottom - pie.top)) : "sin pie",
        };
      });
      expect(r, donde).toEqual({ tapaCalendario: 0, tapaPie: 0, pieEncima: 0 });
    };
    /** El último espacio, entero a la vista y sin nada encima. */
    const ultimoEntero = async (donde: string) => {
      const r = await ultimo.evaluate((x) => {
        const b = x.getBoundingClientRect();
        return [
          [b.left + 8, b.top + 4],
          [b.left + b.width / 2, b.top + b.height / 2],
          [b.left + b.width / 2, b.bottom - 4],
        ].map(([px, py]) => !!document.elementFromPoint(px, py)?.closest("[data-qt-celda]"));
      });
      expect(r, donde).toEqual([true, true, true]);
    };

    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
    await expect(chip).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-ms-pendientes]")).not.toHaveAttribute(
      "data-ms-pendientes",
      "0",
    );
    await quieto(page);
    await libreDeBarra("día");
    await calendario.evaluate((x) => x.scrollTo(0, 9999));
    await ultimoEntero("día, hasta abajo");

    // Con el dedo, de la mañana al último espacio de la tarde.
    await calendario.evaluate((x) => x.scrollTo(0, 0));
    await quieto(page);
    const a = await cajaVisible(chip);
    const [x0, y0] = [a.x + a.width / 2, a.y + a.height / 2];
    await tocar("touchStart", x0, y0);
    await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
    await libreDeBarra("arrastrando");
    // A la orilla de abajo del calendario: se desplaza solo hasta el final.
    const c = await cajaVisible(calendario);
    const orilla = c.y + c.height - 6;
    for (let i = 1; i <= 10; i++) await tocar("touchMove", x0, y0 + ((orilla - y0) * i) / 10);
    await expect
      .poll(() => calendario.evaluate((x) => x.scrollHeight - x.clientHeight - x.scrollTop), {
        timeout: 8_000,
      })
      .toBeLessThan(2);
    await ultimoEntero("arrastrando, hasta abajo");
    if (process.env.MS_CAPTURAS)
      await page.screenshot({ path: `${process.env.MS_CAPTURAS}/360x${alto}-arrastrando.png` });
    const b = await cajaVisible(ultimo);
    for (let i = 1; i <= 5; i++)
      await tocar("touchMove", x0, orilla + ((b.y + b.height / 2 - orilla) * i) / 5);
    await expect(ultimo).toHaveAttribute("data-ms-encima", "ok");
    await tocar("touchEnd");
    await expect.poll(() => vivo(e.cx.luis)).toContain(`${e.dia(0)}|vespertino|`);
    await page.locator("[data-ms-deshacer]").click();
    await expect.poll(() => vivo(e.cx.luis)).toBe(`${e.dia(0)}|matutino|2`);

    // Al colocar desde la cola, la barra de la toma tampoco tapa el último.
    await page.locator("[data-boton-por-programar]").click();
    await page.locator("[data-ms-pestana='externa']").click();
    await page.locator(`[data-ms-cola-item='${e.cx.pedro}']`).click();
    await expect(page.locator("[data-ms-toma='colocar']")).toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await quieto(page);
    await libreDeBarra("colocar");
    await calendario.evaluate((x) => x.scrollTo(0, 9999));
    await ultimoEntero("colocar, hasta abajo");
    if (process.env.MS_CAPTURAS)
      await page.screenshot({ path: `${process.env.MS_CAPTURAS}/360x${alto}-colocar.png` });
    await ctx.close();
  });

test("Médico de base y residente: ven sin tocar, y su barra solo trae lo suyo", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 360);
  for (const quien of [e.j.medicos[0], e.j.residente]) {
    await quitarSesion(page);
    await page.goto(`/e/${await crearEnlacePersona(e.servicioId, quien)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
    await expect(page.locator(`[data-ms-chip='${e.prog.ana}']`)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("button[data-ms-libre], [data-ms-arrastrable]")).toHaveCount(0);
    await expect(page.locator("[data-ms-pendientes], [data-ms-deshacer]")).toHaveCount(0);
    const rol = quien === e.j.residente ? "residente" : "medico";
    await revisar(page, `360-${rol}`);
    await page
      .getByRole("navigation", { name: "Secciones" })
      .getByRole("link", { name: "Más" })
      .click();
    await expect(page).toHaveURL(/\/quirofano\/mas$/);
    await expect(page.getByRole("link", { name: "Piso", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ajustes de quirófano" })).toHaveCount(0);
    await revisar(page, `360-${rol}-mas`);
  }
  await ctx.close();
});
