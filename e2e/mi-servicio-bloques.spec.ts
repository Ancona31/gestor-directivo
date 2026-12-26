import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  abrirCola,
  abrirSemana,
  arrastrarRaton,
  capturar,
  chip,
  clave,
  diasALaVista,
  entrarJefe,
  espacio,
  fecha,
  quieto,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * S1 · «Mi servicio» por bloques en escritorio (miservicio-decisiones §5–§6; maqueta aprobada v2):
 *  1. Semana, Día y Mes con SOLO las salas propias, a 1280, 1440 y 1920, claro y oscuro: la página
 *     no se desplaza de lado, nada se recorta ni se encima; la franja «En la colegiada» en lectura.
 *  2. Programar por toques: «+» → «Elige la cirugía» (un paso) y tomar de la cola → «+»; ficha con
 *     «Subida a la cola» y «Programada … por …»; «Deshacer» desde la barra.
 *  3. Arrastre con ratón: cola → «+», mover a otro día, reordenar dentro del turno, destino inválido
 *     con su motivo, «Turno completo» al soltar en un turno vacío, y «Deshacer».
 *  4. Arrastre con el dedo (pulsación larga).
 * Datos ficticios. Nada depende de la hora: todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.MS_CAPTURAS ?? "";
/** Sin desborde lateral de la página, sin recortes ni palabras encimadas en el tablero. */
async function revisarAcabado(page: Page, donde: string) {
  await quieto(page);
  const lado = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cuerpo: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(lado.doc, `${donde}: la página se desplaza de lado`).toBeLessThanOrEqual(0);
  expect(lado.cuerpo, `${donde}: la página se desplaza de lado`).toBeLessThanOrEqual(0);
  expect(await recortes(page, "[data-ms='tablero']"), `${donde}: recortes`).toEqual([]);
  expect(await encimados(page), `${donde}: encimados`).toEqual([]);
}

/**
 * Dos bloques del tablero que se cruzan (chips, espacios, encabezados, etiquetas, pastillas de la
 * barra): nada se encima. Lo pegado (sticky) que tapa lo desplazado no cuenta.
 */
async function encimados(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sel =
      "[data-ms='tablero'] :is(.ms-chip, .ms-bl, .ms-hd, .ms-rl, .ms-tl, .ms-sc, .ms-col, .ms-nr, .ms-th, .ms-barra > *, .ms-mdia, .ms-dias button, .ms-dia-cab > *)";
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden";
    });
    const visibleEn = (el: HTMLElement) => {
      const lienzo = el.closest<HTMLElement>("[data-ms-lienzo]");
      const r = el.getBoundingClientRect();
      if (!lienzo) return r;
      const c = lienzo.getBoundingClientRect();
      if (r.right <= c.left || r.left >= c.right || r.bottom <= c.top || r.top >= c.bottom)
        return null;
      return r;
    };
    const fallas: string[] = [];
    for (let i = 0; i < els.length; i++)
      for (let k = i + 1; k < els.length; k++) {
        const a = els[i];
        const b = els[k];
        if (a.contains(b) || b.contains(a)) continue;
        const sa = getComputedStyle(a).position === "sticky";
        const sb = getComputedStyle(b).position === "sticky";
        if (sa || sb) continue;
        const ra = visibleEn(a);
        const rb = visibleEn(b);
        if (!ra || !rb) continue;
        const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (x > 1 && y > 1)
          fallas.push(
            `«${a.textContent?.trim().slice(0, 30)}» con «${b.textContent?.trim().slice(0, 30)}»`,
          );
      }
    return fallas;
  });
}

test.describe.configure({ mode: "serial" });

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrarMiServicio();
});

test("Semana, Día y Mes: solo salas propias, sin desborde, recorte ni encimados (1280–1920, claro y oscuro)", async ({
  browser,
}) => {
  for (const tema of ["light", "dark"] as const) {
    const ctx: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: CAPTURAS ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    for (const ancho of [1280, 1440, 1920]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await abrirSemana(page, e);
      // Solo las salas propias; la de la colegiada, en la franja (lectura).
      await expect(page.locator(`[data-ms-sala='${e.sala1}']`)).toBeVisible();
      await expect(page.locator(`[data-ms-sala='${e.sala2}']`)).toBeVisible();
      await expect(page.locator(`[data-ms-sala='${e.sala3}']`)).toHaveCount(0);
      await expect(page.locator(`[data-ms-colegiada]`)).toHaveCount(1);
      await expect(page.locator(`[data-ms-colegiada]`)).toContainText("Sala 3");
      // Días enteros y legibles (≥ 224 px); los demás, de lado dentro del calendario.
      await expect
        .poll(() => diasALaVista(page), { message: `${ancho}: días enteros a la vista` })
        .toEqual({ enteros: ancho === 1920 ? 5 : 3, cortados: 0 });
      // Festivo, cerrada, estado del chip.
      await expect(page.locator(`[data-ms-dia='${e.dia(4)}']`)).toContainText("Día ficticio");
      await expect(page.locator(`[data-ms-turno='${e.sala2}|${e.dia(3)}|matutino']`)).toContainText(
        "Cerrada",
      );
      await expect(chip(page, e.prog.ana)).toHaveAttribute("data-estado", "programada");
      await expect(chip(page, e.prog.ana)).toContainText("08:00–10:29");
      await expect(chip(page, e.prog.luis)).toContainText("10:30–11:59");
      await revisarAcabado(page, `semana ${ancho} ${tema}`);
      await capturar(page, `${ancho}-${tema}-semana`);
      // Cajón de la cola abierto encima.
      if (ancho < 1500) {
        await abrirCola(page, "externa");
        await revisarAcabado(page, `cajón ${ancho} ${tema}`);
        await capturar(page, `${ancho}-${tema}-semana-cajon`);
        await page.keyboard.press("Escape");
      } else await capturar(page, `${ancho}-${tema}-semana-cola-fija`);
      // Día.
      await page.locator(`[data-ms-dia='${e.dia(0)}']`).click();
      await expect(page.locator("[data-ms-rejilla='dia']")).toBeVisible();
      await expect(chip(page, e.prog.ana)).toContainText("Ana Sofía Pech Tzuc");
      await expect(page.locator("[data-ms-estado-dia]")).toContainText("Tentativa");
      await revisarAcabado(page, `día ${ancho} ${tema}`);
      await capturar(page, `${ancho}-${tema}-dia`);
      // Mes.
      await page.locator("[data-ms-vista='mes']").click();
      await expect(page.locator("[data-ms-rejilla='mes']")).toBeVisible({ timeout: 20_000 });
      await revisarAcabado(page, `mes ${ancho} ${tema}`);
      await capturar(page, `${ancho}-${tema}-mes`);
    }
    // La semana pasada: operada con ✓ y suspendida atenuada bajo su turno; nada se toca.
    await page.goto(
      `/quirofano?vista=semana&fecha=${fecha(psql(`select '${e.lunes}'::date - 7`))}`,
    );
    await expect(page.locator("[data-ms-no-realizada]")).toHaveCount(1);
    await expect(page.locator("[data-ms-chip][data-estado='operada']")).toHaveCount(1);
    await revisarAcabado(page, `semana pasada ${tema}`);
    await capturar(page, `1920-${tema}-semana-pasada`);
    await ctx.close();
  }
});

test("Programar por toques: «+» → Elige la cirugía; tomar de la cola → «+»; ficha; Deshacer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  // «+» del martes (Sala 1, matutino, espacio 1) → «Elige la cirugía» → un toque programa.
  const k1 = clave(e.sala1, e.dia(1), "matutino", 1);
  await page.locator(`[data-ms-libre='${k1}']`).click();
  const hoja = page.locator("[data-ms-hoja='elegir']");
  await expect(hoja).toBeVisible();
  await expect(hoja.locator(`[data-ms-elegir='${e.cx.maria}']`)).toBeEnabled();
  // La de 6 h no cabe: lo dice el renglón.
  await expect(hoja.locator(`[data-ms-elegir='${e.cx.larga}']`)).toBeDisabled();
  await expect(hoja.locator(`[data-ms-elegir='${e.cx.larga}']`)).toContainText("No cabe");
  await capturar(page, "toques-elige-la-cirugia");
  await hoja.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
  const turno1 = page.locator(`[data-ms-turno='${e.sala1}|${e.dia(1)}|matutino']`);
  await expect(turno1.locator("[data-ms-chip]")).toContainText("María");
  await expect(turno1.locator("[data-ms-chip]")).toContainText("08:00–");
  // Deshacer desde la barra: vuelve a la cola.
  await page.locator("[data-ms-deshacer]").click();
  await expect(turno1.locator("[data-ms-chip]")).toHaveCount(0);
  // Tomar de la cola → «+» resaltado.
  await abrirCola(page, "externa");
  await page.locator(`[data-ms-cola-item='${e.cx.maria}']`).click();
  await expect(page.locator("[data-ms-banda='tomada']")).toBeVisible();
  await expect(page.locator(`[data-ms-libre='${k1}']`)).toHaveAttribute("data-ms-destino", "ok");
  await capturar(page, "toques-tomada");
  await page.locator(`[data-ms-libre='${k1}']`).click();
  await expect(turno1.locator("[data-ms-chip]")).toContainText("María");
  await expect(page.locator("[data-ms-banda='tomada']")).toHaveCount(0);
  // Ficha: subida y «Programada … por …».
  // Mientras se guarda todavía no hay ficha: se toca cuando ya quedó.
  await expect(turno1.locator("[data-ms-chip]")).not.toHaveAttribute("data-ms-guardando");
  await turno1.locator("[data-ms-chip]").click();
  const ficha = page.locator("[data-ms-ficha]");
  await expect(ficha).toBeVisible();
  await expect(ficha).toContainText("Subida a la cola");
  await expect(ficha.locator("[data-ms-colocada]")).toContainText(e.j.jefe);
  await revisarAcabado(page, "ficha");
  await capturar(page, "toques-ficha");
  await page.keyboard.press("Escape");
});

test("Arrastre con ratón: cola → «+», mover, reordenar, inválido, turno completo y Deshacer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  // 1. De la cola a un «+» (jueves, Sala 1, matutino).
  await abrirCola(page, "externa");
  const kJue = clave(e.sala1, e.dia(3), "matutino", 1);
  let a = await arrastrarRaton(page, page.locator(`[data-ms-cola-item='${e.cx.pedro}']`), () =>
    espacio(page, kJue),
  );
  await expect(espacio(page, kJue)).toHaveAttribute("data-ms-encima", "ok");
  await expect(page.locator("[data-ms-fantasma]")).toContainText("Cabe");
  await capturar(page, "raton-cola-a-mas");
  await a.soltar();
  const jueves = page.locator(`[data-ms-turno='${e.sala1}|${e.dia(3)}|matutino']`);
  await expect(jueves.locator("[data-ms-chip]")).toContainText("Pedro");
  // 2. Mover un chip a otro día (miércoles vespertino → lunes vespertino).
  const kLunTv = clave(e.sala1, e.dia(0), "vespertino", 1);
  a = await arrastrarRaton(page, chip(page, e.prog.jose), () => espacio(page, kLunTv));
  await a.soltar();
  await expect(
    page.locator(
      `[data-ms-turno='${e.sala1}|${e.dia(0)}|vespertino'] [data-ms-chip='${e.prog.jose}']`,
    ),
  ).toBeVisible();
  // 3. Reordenar: la de 90 encima de la de 150 (caso M4): 08:00–09:29 y 09:30–11:59.
  a = await arrastrarRaton(page, chip(page, e.prog.luis), () => chip(page, e.prog.ana));
  await expect(page.locator("[data-ms-fantasma]")).toContainText("quedaría 08:00–09:29");
  await a.soltar();
  await expect(chip(page, e.prog.luis)).toContainText("08:00–09:29");
  await expect(chip(page, e.prog.ana)).toContainText("09:30–11:59");
  // 4. Inválido con su motivo: la de 6 h no cabe en un turno de 5 h 30.
  await abrirCola(page, "externa");
  const kMie = clave(e.sala2, e.dia(2), "matutino", 1);
  a = await arrastrarRaton(page, page.locator(`[data-ms-cola-item='${e.cx.larga}']`), () =>
    espacio(page, kMie),
  );
  await expect(espacio(page, kMie)).toHaveAttribute("data-ms-destino", "no");
  await expect(page.locator("[data-ms-fantasma]")).toContainText("No cabe: terminaría a las");
  await capturar(page, "raton-invalido-no-cabe");
  await a.soltar();
  await expect(
    page.locator(`[data-ms-turno='${e.sala2}|${e.dia(2)}|matutino'] [data-ms-chip]`),
  ).toHaveCount(0);
  // 5. Turno completo: soltar en la pastilla de un turno vacío.
  await abrirCola(page, "externa");
  const completo = `${e.sala2}|${e.dia(2)}|matutino`;
  a = await arrastrarRaton(page, page.locator(`[data-ms-cola-item='${e.cx.karla}']`), () =>
    page.locator(`[data-ms-completo='${completo}']`),
  );
  await capturar(page, "raton-turno-completo");
  await a.soltar();
  const cTurno = page.locator(`[data-ms-turno='${completo}'] [data-ms-chip]`);
  await expect(cTurno).toHaveAttribute("data-completo");
  // 6. Deshacer (pila): el turno completo se deshace.
  await page.locator("[data-ms-deshacer]").click();
  await expect(cTurno).toHaveCount(0);
  await revisarAcabado(page, "tras el arrastre");
});

test("Arrastre con el dedo: pulsación larga de la cola a un «+»", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await abrirCola(page, "piso");
  const fila = page.locator(`[data-ms-cola-item='${e.piso}']`);
  const kMieS1 = clave(e.sala1, e.dia(2), "matutino", 1);
  const a = await cajaVisible(fila);
  const cdp = await ctx.newCDPSession(page);
  const tocar = (type: string, x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const x0 = a.x + a.width / 2;
  const y0 = a.y + a.height / 2;
  await tocar("touchStart", x0, y0);
  await page.waitForTimeout(500);
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  const destino = espacio(page, kMieS1);
  const b = await cajaVisible(destino);
  for (let i = 1; i <= 14; i++)
    await tocar(
      "touchMove",
      x0 + ((b.x + b.width / 2 - x0) * i) / 14,
      y0 + ((b.y + b.height / 2 - y0) * i) / 14,
    );
  await expect(destino).toHaveAttribute("data-ms-encima", "ok");
  await capturar(page, "dedo-arrastre");
  await tocar("touchEnd", 0, 0);
  // Paciente de Piso: confirma lo de Piso si la base lo pide (sin protocolo, labs).
  const alerta = page.getByRole("alertdialog");
  if (await alerta.isVisible().catch(() => false)) await alerta.getByRole("button").last().click();
  // Sin código (Piso): se pide en el mismo paso.
  const codigo = page.locator("[data-ms-hoja='codigo']");
  if (await codigo.isVisible({ timeout: 3000 }).catch(() => false)) {
    await codigo.getByRole("combobox").first().fill("79.35");
    await codigo.locator('[role="option"][data-codigo="79.35"]').first().click();
    await codigo.getByRole("textbox", { name: /Complemento/ }).fill("Fijación con DHS de prueba");
    await page.locator("[data-ms-guardar-codigo]").click();
  }
  await expect(
    page.locator(`[data-ms-turno='${e.sala1}|${e.dia(2)}|matutino'] [data-ms-chip]`),
  ).toContainText("Teodoro");
  await ctx.close();
});
