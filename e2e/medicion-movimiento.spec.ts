import { appendFileSync, existsSync } from "node:fs";
import {
  chromium,
  expect,
  firefox,
  test,
  webkit,
  type Browser,
  type CDPSession,
  type Page,
} from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { enLaEntrega } from "./apoyo/entrega";

/**
 * Medición (no es prueba de regresión) de la fluidez de las transiciones principales a 2× (o 3×
 * en el teléfono), en claro y oscuro, con el navegador elegido. Corre solo con MEDIR_MOVIMIENTO=1.
 *
 *   MEDIR_NAVEGADOR  chromium (por omisión) · webkit · firefox
 *   MEDIR_VENTANAS   "1728x1117,2560x1440,390x844" (el ancho < 1024 es teléfono táctil a 3×)
 *   MEDIR_TEMAS      "light,dark"
 *   MEDIR_CPU        limitación de CPU de Chromium (CDP), 1 por omisión
 *   MEDIR_SIN_LIMITE 1: Chromium sin tope de cuadros (--disable-frame-rate-limit): cuántos
 *                    cuadros por segundo PUEDE producir (capacidad; ≥ 120 = cabe en 8.3 ms)
 *   MEDIR_SOFTWARE   1: Chromium sin GPU (rasterizado y composición por software)
 *   MEDIR_SALIDA     archivo JSONL donde agrega cada medida; MEDIR_ETIQUETA, p. ej. "antes"
 *   MEDIR_NIVEL      completo · ligero · minimo: fija el nivel de efectos del dispositivo
 *                    (localStorage gd_efectos) para medir el costo de cada nivel
 *
 * En Chromium mide con la traza del navegador (CDP Tracing), no con requestAnimationFrame: los
 * cuadros que el compositor presentó (DrawFrame) y perdió (DroppedFrame) durante el movimiento,
 * el intervalo más largo entre cuadros presentados y el tiempo de rasterizado, pintura y
 * composición en esa ventana. WebKit y Firefox no exponen esa traza: ahí cuenta los cuadros de
 * requestAnimationFrame (hilo principal) y su peor intervalo, que es un piso de lo que se ve
 * (las animaciones del compositor pueden seguir fluidas aunque el hilo principal se trabe).
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.skip(!process.env.MEDIR_MOVIMIENTO, "solo con MEDIR_MOVIMIENTO=1");
test.describe.configure({ timeout: 900_000 });

const NAVEGADOR = process.env.MEDIR_NAVEGADOR ?? "chromium";
const VENTANAS = (process.env.MEDIR_VENTANAS ?? "1728x1117,2560x1440")
  .split(",")
  .map((v) => v.split("x").map(Number) as [number, number]);
const TEMAS = (process.env.MEDIR_TEMAS ?? "light,dark").split(",") as ("light" | "dark")[];
const CPU = Number(process.env.MEDIR_CPU ?? 1);
const ETIQUETA = process.env.MEDIR_ETIQUETA ?? "";
const VENTANA_MS = 650;
const NIVEL = process.env.MEDIR_NIVEL ?? "";

interface Medida {
  transicion: string;
  /** Cuadros presentados por segundo durante la ventana del movimiento. */
  fps: number;
  /** Cuadros perdidos (DroppedFrame) o, sin traza, intervalos > 1.5 cuadros. */
  perdidos: number;
  /** Intervalo más largo entre cuadros presentados (ms). */
  peorMs: number;
  /** Tiempo de hilos en la ventana (ms): rasterizado, pintura y composición/GPU. */
  rasterMs?: number;
  pinturaMs?: number;
  composicionMs?: number;
  /** Trabajo del hilo principal en la ventana (ms): estilo, diseño, script. */
  hiloMs?: number;
  /** Animaciones que no corrieron en el compositor (traza "Animation"). */
  fueraCompositor?: number;
  fuente: "traza" | "raf";
}

const SUMAS: Record<string, keyof Medida> = {
  RasterTask: "rasterMs",
  ImageDecodeTask: "rasterMs",
  Paint: "pinturaMs",
  PrePaint: "pinturaMs",
  Layerize: "pinturaMs",
  "Graphics.Pipeline.DrawAndSwap": "composicionMs",
  "SkiaOutputSurfaceImplOnGpu::SwapBuffers": "composicionMs",
  "DirectRenderer::DrawFrame": "composicionMs",
  "SkiaRenderer::FinishDrawingFrame": "composicionMs",
  ActivateLayerTree: "composicionMs",
  "LayerTreeHostImpl::PrepareToDraw": "composicionMs",
  FunctionCall: "hiloMs",
  EvaluateScript: "hiloMs",
  UpdateLayoutTree: "hiloMs",
  Layout: "hiloMs",
  RunMicrotasks: "hiloMs",
};

type Ev = {
  name: string;
  ts: number;
  dur?: number;
  ph: string;
  args?: Record<string, unknown>;
};

async function medirTraza(page: Page, cdp: CDPSession, nombre: string, hacer: () => Promise<void>) {
  const eventos: Ev[] = [];
  const alDato = (d: { value: object[] }) => eventos.push(...(d.value as Ev[]));
  cdp.on("Tracing.dataCollected", alDato);
  const listo = new Promise<void>((r) => cdp.once("Tracing.tracingComplete", () => r()));
  await cdp.send("Tracing.start", {
    traceConfig: {
      includedCategories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
        "disabled-by-default-devtools.timeline.frame",
        "blink.animations",
        "cc",
        "viz",
        "gpu",
        "benchmark",
      ],
    },
    transferMode: "ReportEvents",
  });
  await page.evaluate(() => console.timeStamp("medicion-t0"));
  await hacer();
  await page.waitForTimeout(VENTANA_MS + 250);
  await cdp.send("Tracing.end");
  await listo;
  cdp.off("Tracing.dataCollected", alDato);
  const t0 = eventos.find(
    (e) => e.name === "TimeStamp" && JSON.stringify(e.args ?? {}).includes("medicion-t0"),
  )?.ts;
  if (t0 === undefined) throw new Error("sin marca en la traza");
  const fin = t0 + VENTANA_MS * 1000;
  const dentro = (e: Ev) => e.ts >= t0 && e.ts <= fin;
  const dibujados = eventos
    .filter((e) => e.name === "DrawFrame" && dentro(e))
    .map((e) => e.ts)
    .sort((a, b) => a - b);
  const unicos = dibujados.filter((t, i) => i === 0 || t - dibujados[i - 1] > 500);
  const perdidos = eventos.filter((e) => e.name === "DroppedFrame" && dentro(e)).length;
  const huecos = unicos.slice(1).map((t, i) => (t - unicos[i]) / 1000);
  const m: Medida = {
    transicion: nombre,
    fps: Math.round((unicos.length / VENTANA_MS) * 1000),
    perdidos,
    peorMs: Math.round(Math.max(0, ...huecos)),
    rasterMs: 0,
    pinturaMs: 0,
    composicionMs: 0,
    hiloMs: 0,
    fueraCompositor: eventos.filter(
      (e) => e.name === "Animation" && /"compositeFailed":[1-9]/.test(JSON.stringify(e.args ?? {})),
    ).length,
    fuente: "traza",
  };
  for (const e of eventos) {
    const clave = SUMAS[e.name];
    if (!clave || e.ph !== "X" || !dentro(e)) continue;
    (m[clave] as number) += (e.dur ?? 0) / 1000;
  }
  for (const k of ["rasterMs", "pinturaMs", "composicionMs", "hiloMs"] as const)
    m[k] = Math.round(m[k]!);
  if (process.env.MEDIR_VOLCAR) {
    const porNombre = new Map<string, number>();
    for (const e of eventos)
      if (e.ph === "X" && dentro(e))
        porNombre.set(e.name, (porNombre.get(e.name) ?? 0) + (e.dur ?? 0) / 1000);
    console.log(
      nombre,
      [...porNombre.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 30)
        .map(([n, d]) => `${n}=${d.toFixed(1)}`)
        .join(" "),
    );
  }
  return m;
}

/** Sin traza (WebKit, Firefox): cuadros de requestAnimationFrame en la ventana. */
async function medirRaf(page: Page, nombre: string, hacer: () => Promise<void>) {
  await page.evaluate((ventana) => {
    const w = window as unknown as { __m: number[] | null; __listo: boolean };
    const marcas: number[] = [];
    w.__m = null;
    w.__listo = false;
    const t0 = performance.now();
    const c = (t: number) => {
      marcas.push(t);
      if (t - t0 < ventana) requestAnimationFrame(c);
      else w.__m = marcas;
    };
    requestAnimationFrame(c);
  }, VENTANA_MS);
  await hacer();
  await page.waitForFunction(() => (window as unknown as { __m: unknown }).__m, null, {
    timeout: 20_000,
  });
  const marcas = (await page.evaluate(
    () => (window as unknown as { __m: number[] }).__m,
  )) as number[];
  const dif = marcas.slice(1).map((t, i) => t - marcas[i]);
  const cuadro = [...dif].sort((a, b) => a - b)[Math.floor(dif.length / 2)] || 16.7;
  return {
    transicion: nombre,
    fps: Math.round((marcas.length / VENTANA_MS) * 1000),
    perdidos: dif.reduce((a, d) => a + Math.max(0, Math.round(d / cuadro) - 1), 0),
    peorMs: Math.round(Math.max(0, ...dif)),
    fuente: "raf",
  } satisfies Medida;
}

async function lanzar(): Promise<Browser> {
  // Con su propio ejecutable: el proyecto fija el de Chromium para todos los launch().
  if (NAVEGADOR === "webkit") return webkit.launch({ executablePath: webkit.executablePath() });
  if (NAVEGADOR === "firefox") return firefox.launch({ executablePath: firefox.executablePath() });
  const args: string[] = [];
  if (process.env.MEDIR_SIN_LIMITE) args.push("--disable-frame-rate-limit", "--disable-gpu-vsync");
  if (process.env.MEDIR_SOFTWARE) args.push("--disable-gpu", "--disable-gpu-compositing");
  // Composición con GL (SwiftShader, en CPU) en lugar del compositor por software de headless.
  if (process.env.MEDIR_GL)
    args.push(
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--enable-gpu-rasterization",
    );
  if (process.env.MEDIR_ARGS) args.push(...process.env.MEDIR_ARGS.split(" "));
  const local = "/opt/pw-browsers/chromium";
  return chromium.launch({
    args,
    executablePath: !process.env.CI && existsSync(local) ? local : undefined,
  });
}

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  page.getByRole("dialog").getByRole("button", { name: n }).first();

for (const [ancho, alto] of VENTANAS)
  for (const tema of TEMAS)
    test(`movimiento ${NAVEGADOR} ${ancho}x${alto} ${tema} cpu${CPU}`, async () => {
      const telefono = ancho < 1024;
      const navegador = await lanzar();
      const ctx = await navegador.newContext({
        viewport: { width: ancho, height: alto },
        deviceScaleFactor: telefono ? 3 : 2,
        isMobile: telefono && NAVEGADOR !== "firefox",
        hasTouch: telefono,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      if (NIVEL)
        await ctx.addInitScript((n) => {
          try {
            localStorage.setItem("gd_efectos", n);
          } catch {
            /* sin almacenamiento */
          }
        }, NIVEL);
      const page = await ctx.newPage();
      const s = await sembrarCensoIngreso();
      for (const [i, nombre] of ["Paciente Prueba Alfa", "Paciente Prueba Beta"].entries())
        await pacienteEn(s, {
          nombre,
          cama: `30${i + 1}-A`,
          pendientes: ["rx_control"],
          // En la guardia que se entrega (0331): la medición recorre la entrega.
          ingresoEn: enLaEntrega(s.servicioId, 20 - i),
        });
      await entrarComoResidente(page, s);
      const cdp = NAVEGADOR === "chromium" ? await ctx.newCDPSession(page) : null;
      if (cdp && CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
      const medidas: Medida[] = [];
      const medir = async (nombre: string, hacer: () => Promise<void>) => {
        await page.waitForTimeout(500);
        medidas.push(
          cdp ? await medirTraza(page, cdp, nombre, hacer) : await medirRaf(page, nombre, hacer),
        );
      };

      // Entrega de guardia (sin portadas, 2 dic): paciente → paciente → siguiente → atrás → cerrar.
      await page.goto("/hoy/entrega");
      await expect(actual(page).locator("article")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(900);
      await medir("entrega: paciente → paciente", () => boton(page, "Siguiente").click());
      await expect(actual(page).locator("article")).toBeVisible();
      await medir("entrega: paciente → revisión", () => boton(page, "Siguiente").click());
      await medir("entrega: atrás", () => boton(page, "Atrás").click());
      await medir("embudo: cerrar (✕)", () => boton(page, "Cerrar y guardar borrador").click());

      // Censo: abrir y cerrar la tarjeta del paciente (modal; en el teléfono, a pantalla completa).
      await page.goto("/censo");
      const fila = page.getByText("Paciente Prueba Alfa").locator("visible=true").first();
      await expect(fila).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(900);
      await medir("ficha: abrir", () => fila.click());
      await medir("ficha: cerrar", async () => {
        if (telefono)
          await page
            .getByRole("button", { name: /^Volver a Censo/ })
            .first()
            .click();
        else await page.keyboard.press("Escape");
      });

      // Ingreso: abrir el embudo (pantalla presentada) y un cambio de paso con campo.
      await page.goto("/censo/ingresar?via=urgencias");
      await expect(pregunta(page)).toHaveText("Número de seguridad social", { timeout: 30_000 });
      await page.getByRole("dialog").getByLabel("NSS").fill("9912345678");
      await expect(boton(page, "Continuar")).toBeEnabled();
      await page.waitForTimeout(900);
      await medir("ingreso: paso con campo", () => boton(page, "Continuar").click());

      console.log(
        `\n${NAVEGADOR} ${ancho}x${alto} ${tema} cpu${CPU}${process.env.MEDIR_SIN_LIMITE ? " sin-limite" : ""}${process.env.MEDIR_SOFTWARE ? " software" : ""} ${NIVEL} ${ETIQUETA}`,
      );
      console.table(medidas);
      if (process.env.MEDIR_SALIDA)
        for (const m of medidas)
          appendFileSync(
            process.env.MEDIR_SALIDA,
            JSON.stringify({
              etiqueta: ETIQUETA,
              navegador: NAVEGADOR,
              ventana: `${ancho}x${alto}`,
              tema,
              cpu: CPU,
              nivel: NIVEL || "auto",
              sinLimite: Boolean(process.env.MEDIR_SIN_LIMITE),
              software: Boolean(process.env.MEDIR_SOFTWARE),
              ...m,
            }) + "\n",
          );
      await navegador.close();
    });
