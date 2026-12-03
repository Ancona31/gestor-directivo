import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { entrarComoResidente, nssFicticio, sembrarCensoIngreso } from "./apoyo/censo";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Medición (no es prueba de regresión): fluidez de las transiciones del embudo de ingreso en un
 * teléfono con la CPU limitada (CDP Emulation.setCPUThrottlingRate, 6× por omisión; MEDIR_CPU
 * lo cambia). Para cada cambio de paso registra:
 *   - cuánto tardó la pantalla nueva en empezar a moverse desde el toque;
 *   - en los 400 ms de movimiento, los cuadros del hilo principal (requestAnimationFrame), cuántos
 *     tardaron > 50 ms y el peor: con un resorte en requestAnimationFrame cada cuadro perdido del
 *     hilo principal es un tirón del movimiento;
 *   - cuántas animaciones corrieron en el compositor y cuántas no (traza "Animation" de
 *     Chromium): las del compositor siguen fluidas aunque el hilo principal se trabe.
 * Corre solo con MEDIR_EMBUDO=1 (p. ej. `MEDIR_EMBUDO=1 npx playwright test e2e/medicion-embudo`)
 * e imprime una tabla. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.skip(!process.env.MEDIR_EMBUDO, "solo con MEDIR_EMBUDO=1");
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.describe.configure({ timeout: 240_000 });

const FACTOR = Number(process.env.MEDIR_CPU ?? 6);
const VENTANA_MS = 900;
/** El resorte del paso (1 · 0.38 s) se ve moverse ~400 ms. */
const MOVIMIENTO_MS = 400;

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

interface Medida {
  paso: string;
  /** Cuadros del hilo principal mientras se mueve (MOVIMIENTO_MS desde que empieza). */
  cuadrosHilo: number;
  largos: number;
  peorMs: number;
  inicioMs: number;
  /** Animaciones de la página: cuántas corrieron en el compositor y cuántas no. */
  enCompositor: number;
  fueraDelCompositor: number;
}

/** Empieza a medir en la página: rAF y el primer cuadro en que la pantalla nueva se movió. */
async function armar(page: Page) {
  await page.evaluate(
    ([ventana, movimiento]) => {
      const w = window as unknown as { __medida: unknown };
      const marcas: number[] = [];
      const t0 = performance.now();
      let inicio = -1;
      const pasoAntes = document
        .querySelector("[data-paso]:not([data-saliente])")
        ?.getAttribute("data-paso");
      const cuadro = (t: number) => {
        marcas.push(t);
        if (inicio < 0) {
          const nuevo = document.querySelector<HTMLElement>("[data-paso]:not([data-saliente])");
          if (
            nuevo &&
            nuevo.getAttribute("data-paso") !== pasoAntes &&
            (document.querySelector("[data-saliente]") ||
              nuevo.getAnimations().length > 0 ||
              nuevo.style.transform)
          ) {
            inicio = t - t0;
            // Marca en la traza: desde aquí se cuentan los cuadros del compositor.
            console.timeStamp("medicion-inicio");
          }
        }
        if (t - t0 < ventana) requestAnimationFrame(cuadro);
        else {
          // Solo el tramo en que la pantalla se mueve: con un resorte en requestAnimationFrame,
          // cada cuadro del hilo principal es un cuadro del movimiento.
          const enMov = marcas.filter((m) => m - t0 >= inicio && m - t0 <= inicio + movimiento);
          const dif = enMov.slice(1).map((m, i) => m - enMov[i]);
          w.__medida = {
            cuadrosHilo: enMov.length,
            largos: dif.filter((d) => d > 50).length,
            peorMs: Math.round(Math.max(0, ...dif)),
            inicioMs: Math.round(inicio),
          };
        }
      };
      w.__medida = null;
      requestAnimationFrame(cuadro);
    },
    [VENTANA_MS, MOVIMIENTO_MS],
  );
}

async function medir(
  page: Page,
  cdp: CDPSession,
  nombre: string,
  hacer: () => Promise<void>,
): Promise<Medida> {
  const eventos: { name: string; ts: number }[] = [];
  const alDato = (d: { value: Record<string, unknown>[] }) => {
    for (const e of d.value)
      eventos.push({ name: String(e.name), ts: Number(e.ts), args: e.args } as never);
  };
  cdp.on("Tracing.dataCollected", alDato);
  const listo = new Promise<void>((r) => cdp.once("Tracing.tracingComplete", () => r()));
  await cdp.send("Tracing.start", {
    traceConfig: {
      includedCategories: ["devtools.timeline", "blink.animations"],
    },
    transferMode: "ReportEvents",
  });
  await armar(page);
  await hacer();
  await page.waitForFunction(() => (window as unknown as { __medida: unknown }).__medida, null, {
    timeout: 20_000,
  });
  const m = (await page.evaluate(
    () => (window as unknown as { __medida: unknown }).__medida,
  )) as Omit<Medida, "paso" | "enCompositor" | "fueraDelCompositor">;
  await cdp.send("Tracing.end");
  await listo;
  cdp.off("Tracing.dataCollected", alDato);
  // Chromium deja un evento "Animation" al empezar cada animación (con el nodo) y, si no pudo
  // correrla en el compositor, otro con compositeFailed distinto de 0.
  const animaciones = eventos.filter(
    (e) => e.name === "Animation" && JSON.stringify(e).includes('"nodeName"'),
  );
  const fallidas = eventos.filter(
    (e) => e.name === "Animation" && /"compositeFailed":[1-9]/.test(JSON.stringify(e)),
  );
  return {
    paso: nombre,
    ...m,
    enCompositor: animaciones.length - fallidas.length,
    fueraDelCompositor: fallidas.length,
  };
}

test("fluidez del embudo de ingreso con CPU limitada", async ({ page, context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await page.goto("/censo/ingresar?via=urgencias");
  await expect(pregunta(page)).toHaveText("Número de seguridad social");
  await page.waitForTimeout(800);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: FACTOR });

  const medidas: Medida[] = [];
  await embudo(page).getByLabel("NSS").fill(nssFicticio());
  await expect(opcion(page, "Continuar")).toBeEnabled();
  medidas.push(await medir(page, cdp, "NSS → Agregado", () => opcion(page, "Continuar").click()));
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await expect(opcion(page, "Continuar")).toBeEnabled();
  medidas.push(
    await medir(page, cdp, "Agregado → Nombre", () => opcion(page, "Continuar").click()),
  );
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Medición");
  medidas.push(
    await medir(page, cdp, "Nombre → Diagnóstico", () => opcion(page, "Continuar").click()),
  );
  medidas.push(
    await medir(page, cdp, "Diagnóstico (auto) → Lado", () =>
      opcion(page, /Fractura de la epífisis inferior del radio/).click(),
    ),
  );
  medidas.push(
    await medir(page, cdp, "Lado (auto) → Cama", () => opcion(page, /Izquierdo/).click()),
  );
  medidas.push(
    await medir(page, cdp, "← Atrás", () =>
      embudo(page).getByRole("button", { name: "Atrás" }).click(),
    ),
  );
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  console.log(`\nCPU ${FACTOR}× · ventana ${VENTANA_MS} ms · ${process.env.MEDIR_ETIQUETA ?? ""}`);
  console.table(
    medidas.map((m) => ({
      paso: m.paso,
      "inicio (ms)": m.inicioMs,
      "FPS hilo en movimiento": Math.round((m.cuadrosHilo / MOVIMIENTO_MS) * 1000),
      "cuadros >50ms": m.largos,
      "peor cuadro (ms)": m.peorMs,
      "anim. en compositor": m.enCompositor,
      "anim. fuera": m.fueraDelCompositor,
    })),
  );
  const prom = (f: (m: Medida) => number) =>
    Math.round(medidas.reduce((a, m) => a + f(m), 0) / medidas.length);
  console.log(
    `PROMEDIO inicio ${prom((m) => m.inicioMs)} ms · FPS hilo en movimiento ${Math.round((prom((m) => m.cuadrosHilo) / MOVIMIENTO_MS) * 1000)} · cuadros >50 ms ${medidas.reduce((a, m) => a + m.largos, 0)} en total · peor ${Math.max(...medidas.map((m) => m.peorMs))} ms · animaciones en compositor ${medidas.reduce((a, m) => a + m.enCompositor, 0)}, fuera ${medidas.reduce((a, m) => a + m.fueraDelCompositor, 0)}`,
  );
});
