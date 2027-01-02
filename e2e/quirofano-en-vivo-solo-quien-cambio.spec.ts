import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  abrirSemana,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esAccion, releeLaPagina, rutaAparte } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, leerPorCambios, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Mi servicio» con el registro de cambios encendido: cuando otra sesión guarda algo de un paciente o de una
 * cirugía, la pantalla lee solo sus renglones y sus días, y queda igual que si se hubiera vuelto a abrir. Lo que
 * no es de alguien (una sala) la relee completa. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

/** Cuántas veces leyó solo a quienes cambiaron, y cuántas la pantalla completa (o la página). */
function contar(page: Page) {
  const n = { cortas: 0, completas: 0 };
  page.on("request", (r) => {
    if (rutaAparte("miServicioDeUnos").test(r.url())) n.cortas += 1;
    if (rutaAparte("miServicio").test(r.url())) n.completas += 1;
    if (esAccion(r) && /"rango":.*"programa":/.test(r.postData() ?? "")) n.completas += 1;
  });
  page.on("response", (r) => void (releeLaPagina(r, "/quirofano") && (n.completas += 1)));
  return n;
}

async function abrir(browser: Browser, e: Escenario, ancho: number) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: ancho < 700 ? 844 : 900 },
    hasTouch: ancho < 700,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  const n = contar(page);
  await entrarJefe(page, e.j);
  if (ancho < 700) {
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
    await esperarHidratacion(chip(page, e.prog.ana));
  } else await abrirSemana(page, e);
  // La comparación de la entrada termina antes de contar.
  await page.waitForTimeout(3_000);
  return { ctx, page, n };
}

/** Lo que dice la pantalla, para compararla con la misma recién abierta; sin la hora ni los letreros de paso. */
async function loQueDice(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator("[role='tooltip']:visible")).toHaveCount(0);
  const texto = await page.locator("body").innerText();
  return texto.replace(/\s+/g, " ").replace(/ · \d\d:\d\d(?= Mi servicio)/, "");
}

for (const [nombre, ancho] of [
  ["computadora", 1440],
  ["teléfono", 390],
] as const)
  test(`${nombre}: programar, mover, suspender y cambiar de cama leen solo lo de ese paciente`, async ({
    browser,
  }) => {
    const e = await sembrarMiServicio();
    leerPorCambios(e.servicioId, true, ["piso", "quirofano"]);
    // Las tareas de cada minuto tocan por primera vez al hospital recién sembrado: se adelantan para que no
    // caigan mientras se cuenta.
    psql(`select app.colegiada_al_dia('${e.unidadId}', now())`);
    psql("select app.guardar_programaciones()");
    const d = await clienteJefe(e.j);
    const llamar = async (fn: string, args: Record<string, unknown>) => {
      const { data, error } = await d.schema("app").rpc(fn as never, args as never);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data as unknown as Record<string, unknown>;
    };
    const { ctx, page, n } = await abrir(browser, e, ancho);
    /** Guarda la otra sesión: solo sale la lectura corta. */
    const solo = async (
      que: string,
      guardar: () => Promise<unknown>,
      seVe: () => Promise<void>,
    ) => {
      n.cortas = n.completas = 0;
      await guardar();
      await seVe();
      await page.waitForTimeout(3_000);
      expect({ ...n }, que).toEqual({ cortas: expect.any(Number), completas: 0 });
      expect(n.cortas, que).toBeGreaterThan(0);
      expect(n.cortas, que).toBeLessThanOrEqual(2);
      const antes = await loQueDice(page);
      await page.reload();
      await esperarHidratacion(chip(page, e.prog.ana));
      await page.waitForTimeout(3_000);
      expect(await loQueDice(page), `${que}: igual que recién abierta`).toBe(antes);
    };

    let prog = "";
    await solo(
      "programan a uno de Piso",
      async () => {
        const r = await llamar("fn_ms_programar", {
          p_ref_tipo: "estancia",
          p_ref_id: e.piso,
          p_sala: e.sala1,
          p_fecha: e.dia(0),
          p_turno: "vespertino",
          p_espacio: 1,
          p_duracion_min: 60,
          p_codigos: {
            procedimiento_cie9: "79.35",
            procedimiento_texto: "RAFI de prueba",
            diagnostico_cie10: "S72.3",
            diagnostico_texto: "Fractura de prueba",
          },
          p_clave: randomUUID(),
        });
        prog = String(r.programacion_id);
      },
      async () => void (await expect(chip(page, prog)).toBeVisible({ timeout: 10_000 })),
    );
    await solo(
      "lo cambian de cama",
      () => llamar("fn_cambiar_cama", { p_estancia: e.piso, p_cama: "318" }),
      async () => {
        // La cama sale en su ficha.
        await expect(() => expect(n.cortas).toBeGreaterThan(0)).toPass({ timeout: 10_000 });
        await chip(page, prog).click();
        const ficha = page.locator("dialog[open]");
        await expect(ficha).toContainText(/cama 318/i, { timeout: 10_000 });
        await page.keyboard.press("Escape");
        await expect(ficha).toHaveCount(0);
      },
    );
    await solo(
      "mueven otra a otro día",
      () =>
        llamar("fn_ms_mover", {
          p_programacion: e.prog.luis,
          p_version: null,
          p_sala: e.sala1,
          p_fecha: e.dia(2),
          p_turno: "matutino",
          p_espacio: 1,
        }),
      async () => {
        const suya = chip(page, e.prog.luis);
        if (ancho < 700) await expect(suya).toHaveCount(0, { timeout: 10_000 });
        else await expect(suya).toHaveAttribute("aria-label", /miércoles/, { timeout: 10_000 });
      },
    );
    await solo(
      "suspenden la de Piso",
      () =>
        llamar("fn_suspender", {
          p_cirugia: psql(
            `select cirugia_id from public.programaciones_quirofano where id = '${prog}'`,
          ),
          p_tipo: "suspendida",
          p_causa: "falta_insumos",
          p_que_falta: "Una placa",
        }),
      async () => void (await expect(chip(page, prog)).toHaveCount(0, { timeout: 10_000 })),
    );

    // Uno más, y la pregunta de cada minuto, que lo vuelve a nombrar, ya no lo lee otra vez.
    n.cortas = n.completas = 0;
    await llamar("fn_cambiar_cama", { p_estancia: e.piso, p_cama: "319" });
    await expect(() => expect(n.cortas).toBe(1)).toPass({ timeout: 10_000 });
    const pregunta = page.waitForResponse((r) => rutaAparte("cambiosDesde").test(r.url()), {
      timeout: 90_000,
    });
    await pregunta;
    await page.waitForTimeout(3_000);
    expect({ ...n }).toEqual({ cortas: 1, completas: 0 });

    // Lo de una sala no es de nadie: se lee completa.
    n.cortas = n.completas = 0;
    await llamar("fn_ms_cerrar_fecha", {
      p_sala: e.sala2,
      p_fecha: e.dia(0),
      p_motivo: "Mantenimiento",
    });
    await expect(() => expect(n.completas).toBeGreaterThan(0)).toPass({ timeout: 10_000 });
    await ctx.close();
  });
