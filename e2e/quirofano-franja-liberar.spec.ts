import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  arrastrarRaton,
  chip,
  clave,
  entrarJefe,
  espacio,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import { quitarSesion } from "./apoyo/sesion";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * La franja «Liberar la de mañana» (maqueta aprobada por Ángel el 25-dic) en Mi servicio y la
 * Colegiada, en computadora y teléfono:
 *  1. Sus estados, con la hora de la unidad puesta: aún no es hora, falta, ya liberada, con cambios y
 *     atrasada.
 *  2. Dos toques para liberar, contados, sin salir de la pantalla; si faltan las dos, la de hoy también
 *     se libera desde ahí.
 *  3. Quien no modera no la ve, y el hospital de al lado no ve ni mueve nada.
 *  4. Mientras se arrastra una cirugía la franja no cambia: el calendario no se mueve.
 * Datos ficticios. Nada depende del día ni de la hora en que corra: `ponerHora` fija las dos.
 *
 * CAPTURAS_FRANJA=<carpeta> guarda las pantallas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
// Cada una con su hospital: a la vez y sin estorbarse.
test.describe.configure({ mode: "parallel" });
const CAPTURAS = process.env.CAPTURAS_FRANJA ?? "";

let e: Escenario;
test.beforeAll(async () => {
  conRelojDeLaOficial();
  e = await sembrarMiServicio();
  // Lo de la colegiada, confirmado: sale en la oficial del martes junto con lo de Mi servicio.
  psql(`update public.programaciones_quirofano set estado = 'programada'
         where unidad_id = '${e.unidadId}' and liberada_en is null`);
});
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const franja = (page: Page) => page.locator("[data-franja-oficial]");
const enEstado = (page: Page, estado: string) => page.locator(`[data-franja-oficial='${estado}']`);
const versiones = (unidad = e.unidadId) =>
  psql(`select coalesce(string_agg((fecha - '${e.lunes}'::date) || ':' || version, ' ' order by fecha, version), '')
          from public.mesa_liberaciones where unidad_id = '${unidad}'`);
/** Como si no se hubiera liberado nada (cada prueba empieza igual). */
const sinLiberar = () =>
  psql(`begin; set local session_replication_role = replica;
        delete from public.mesa_liberaciones where unidad_id = '${e.unidadId}'; commit;`);

const PANTALLAS = [
  ["Mi servicio", () => `/quirofano?vista=semana&fecha=${e.lunes}`],
  ["Colegiada", () => `/quirofano/colegiada?semana=${e.lunes}`],
] as const;

/** Cuenta los toques de verdad: cada clic que recibe la página. */
async function contarToques(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { toques: number };
    w.toques = 0;
    window.addEventListener("click", (x) => x.isTrusted && w.toques++, true);
  });
  return () => page.evaluate(() => (window as unknown as { toques: number }).toques);
}

/** Publicar solo publica: ni el papel ni la hoja para compartir se abren. */
async function soloPublico(page: Page, dice: string) {
  await expect(page.getByText(dice, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}
/** «Imprimir» y «Compartir», cada uno lo suyo, desde donde estén a la vista. */
async function imprimirYCompartir(page: Page, abrir: () => Promise<void>, dia: string) {
  await abrir();
  await page.locator("[data-franja-imprimir]:visible").click();
  await expect(page.locator(`[data-papel-oficial='${dia}']`)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await abrir();
  await page.locator("[data-abrir-compartir]:visible").click();
  await expect(page.locator("[data-compartir-dia]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

/** Sin encimados ni desplazamiento lateral, claro y oscuro (y su captura). */
async function revisar(page: Page, nombre: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(400);
    if (CAPTURAS) {
      mkdirSync(CAPTURAS, { recursive: true });
      await page.screenshot({ path: `${CAPTURAS}/${nombre}-${colorScheme}.png` });
    }
    expect(await colisiones(page), `${nombre} · ${colorScheme}`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${nombre}: sin desplazamiento lateral`,
    ).toBe(true);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

for (const [tamano, width, height] of [
  ["1366", 1366, 768],
  ["plegable", 760, 900],
  ["390", 390, 844],
] as const)
  test(`${tamano}: estados y dos toques para liberar, en Mi servicio y en la Colegiada`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await entrarJefe(page, e.j);
    for (const [pantalla, ruta] of PANTALLAS) {
      const cap = (n: string) => `${tamano}-${pantalla === "Colegiada" ? "mesa" : "ms"}-${n}`;
      sinLiberar();
      ponerHora(e.unidadId, e.dia(0), "11:20");
      await page.goto(ruta());
      // La de hoy tampoco se liberó: en la mañana, eso es lo primero.
      await expect(enEstado(page, "tarde")).toContainText("La de hoy no se liberó");
      await revisar(page, cap("1-atrasada"));

      // 14:05, faltan las dos: la de mañana, y la de hoy se libera desde la misma hoja.
      ponerHora(e.unidadId, e.dia(0), "14:05");
      await page.goto(ruta());
      await expect(enEstado(page, "lista")).toContainText("Falta liberar la de mañana");
      await expect(franja(page)).toContainText("la de hoy también falta");
      await franja(page).getByRole("button").click();
      const hoja = page.locator("[data-hoja-liberar]");
      await expect(hoja.locator(`[data-dia-por-liberar='${e.dia(1)}']`)).toContainText(
        "2 cirugías",
      );
      await revisar(page, cap("2-faltan-las-dos"));
      await hoja.locator("[data-liberar-hoy]").click();
      await soloPublico(page, "Programación liberada");
      expect(versiones()).toBe("0:1");

      // Con la de hoy liberada, antes de las 14:00 dice a qué hora sale la de mañana.
      ponerHora(e.unidadId, e.dia(0), "11:20");
      await page.goto(ruta());
      await expect(enEstado(page, "espera")).toContainText("La de mañana se libera a las 14:00");
      await revisar(page, cap("3-todavia-no"));
      await franja(page).getByRole("button").click();
      await expect(page.locator("[data-franja-borrador]")).toBeVisible();
      await expect(page.locator("[data-franja-liberar]")).toHaveCount(0);

      // 14:05: dos toques, sin salir de la pantalla.
      ponerHora(e.unidadId, e.dia(0), "14:05");
      await page.goto(ruta());
      await expect(enEstado(page, "lista")).not.toContainText("la de hoy también falta");
      await revisar(page, cap("4-lista"));
      const toques = await contarToques(page);
      await franja(page).getByRole("button").click();
      await expect(hoja).toContainText("2 cirugías · 2 salas");
      await expect(hoja).toContainText("R.M.K.");
      await expect(hoja).not.toContainText("Rosa May");
      await revisar(page, cap("5-hoja"));
      await page.locator("[data-franja-liberar]").click();
      await soloPublico(page, "Programación liberada");
      expect(await toques(), "toques para liberar").toBe(2);
      expect(versiones()).toBe("0:1 1:1");
      expect(new URL(page.url()).pathname).toBe(new URL(ruta(), page.url()).pathname);

      // Ya liberada: su versión y «Compartir» (la dirección pública: quirofano-enlace-dia.spec.ts).
      await expect(enEstado(page, "hecha")).toContainText("La de mañana ya está liberada");
      await expect(franja(page)).toContainText("Versión 1 · hoy 14:05");
      await revisar(page, cap("6-liberada"));
      await imprimirYCompartir(page, async () => {}, e.dia(1));
      expect(versiones(), "imprimir y compartir no publican").toBe("0:1 1:1");

      // Cambia la hora de una: se saca la versión 2 desde la misma franja.
      psql(`update public.programaciones_quirofano set inicio = inicio + interval '15 minutes',
                   fin = fin + interval '15 minutes' where id = '${e.prog.rosa}'`);
      await page.goto(ruta());
      await expect(enEstado(page, "cambio")).toContainText(
        "La de mañana tiene 1 cambio sin publicar",
      );
      await expect(franja(page)).toContainText("En el enlace sigue la versión 1.");
      await expect(franja(page)).toContainText(
        pantalla === "Colegiada" ? "R.M.K. pasó de las" : "Rosa M. K. pasó de las",
      );
      await revisar(page, cap("7-con-cambio"));
      // En el teléfono los tres no caben en la franja: imprimir y compartir van en su hoja.
      await imprimirYCompartir(
        page,
        async () => {
          if (tamano === "390") await page.locator("[data-abrir-liberar]").click();
        },
        e.dia(1),
      );
      expect(versiones(), "imprimir y compartir no publican").toBe("0:1 1:1");
      await page.locator("[data-abrir-liberar]").click();
      await expect(hoja).toContainText("Antes:");
      await revisar(page, cap("8-hoja-con-cambio"));
      await page.locator("[data-franja-liberar]").click();
      await soloPublico(page, "Versión 2 publicada");
      expect(versiones()).toBe("0:1 1:1 1:2");
      await expect(enEstado(page, "hecha")).toContainText("Versión 2");
      await expect(franja(page).getByRole("button")).toHaveCount(2);
      psql(`update public.programaciones_quirofano set inicio = inicio - interval '15 minutes',
                   fin = fin - interval '15 minutes' where id = '${e.prog.rosa}'`);
    }
  });

test("quien no modera no la ve, ni el hospital de al lado", async ({ page }) => {
  sinLiberar();
  ponerHora(e.unidadId, e.dia(0), "14:05");
  const ruta = `/quirofano?vista=semana&fecha=${e.lunes}`;
  for (const nombre of [e.j.medicos[0], e.j.residente]) {
    await quitarSesion(page);
    await page.goto(`/e/${await crearEnlacePersona(e.servicioId, nombre)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(ruta);
    await expect(chip(page, e.prog.ana)).toBeVisible();
    await expect(franja(page)).toHaveCount(0);
  }
  // El moderador vecino, a la misma hora: lo suyo, no lo de este hospital; y liberar lo suyo no toca esto.
  const vecino = await sembrarMiServicio();
  ponerHora(vecino.unidadId, vecino.dia(0), "14:05");
  psql(`update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida'
         where unidad_id = '${vecino.unidadId}' and liberada_en is null and fecha <> '${vecino.dia(1)}'`);
  await entrarJefe(page, vecino.j);
  await page.goto(ruta);
  await expect(enEstado(page, "lista")).toContainText("1 cirugía");
  await franja(page).getByRole("button").click();
  await page.locator("[data-franja-liberar]").click();
  await expect.poll(() => versiones(vecino.unidadId)).toBe("1:1");
  expect(versiones()).toBe("");
});

test("mientras se arrastra, la franja no cambia y el calendario no se mueve", async ({
  page,
  browser,
}) => {
  sinLiberar();
  ponerHora(e.unidadId, e.dia(0), "14:05");
  await page.setViewportSize({ width: 1366, height: 768 });
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await expect(enEstado(page, "lista")).toBeVisible();
  const destino = () => espacio(page, clave(e.sala1, e.dia(0), "vespertino", 1));
  const a = await arrastrarRaton(page, chip(page, e.prog.jose), destino);
  const antes = await page.locator("[data-ms-lienzo]").boundingBox();
  // Otro moderador libera las dos mientras tanto.
  const otro = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const p2 = await otro.newPage();
  await entrarJefe(p2, e.j);
  await p2.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await franja(p2).getByRole("button").click();
  await p2.locator("[data-franja-liberar]").click();
  await expect.poll(() => versiones()).toBe("1:1");
  await page.waitForTimeout(1500);
  await expect(enEstado(page, "lista")).toBeVisible();
  expect(await page.locator("[data-ms-lienzo]").boundingBox()).toEqual(antes);
  await a.soltar();
  // Al soltar se pone al día sola: queda la de hoy.
  await expect(enEstado(page, "tarde")).toBeVisible({ timeout: 20_000 });
  await otro.close();
});
