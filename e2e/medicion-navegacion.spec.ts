import { appendFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { dispositivoDe, haySupabase, ipDePrueba, sembrarJefatura } from "./apoyo/supabase";

/**
 * Línea de tiempo de una navegación del jefe desde el tablero (o la barra lateral) al censo:
 * cuándo sale el clic, cuándo arranca la View Transition y su `update`, cuándo parte cada
 * petición (precarga o navegación RSC), cuándo responde el servidor, cuándo cambia la URL y
 * cuándo se pinta el esqueleto y la tabla. Diagnóstico de docs/estado/reportes/
 * f1-navegacion-webkit.md; corre solo con MEDIR_NAVEGACION=1. Variables:
 *   MEDIR_MOTOR=chromium|webkit   MEDIR_VIA=tablero|lateral
 *   MEDIR_VT=0       quita document.startViewTransition (navegación sin View Transition)
 *   MEDIR_PRECARGA=0 aborta las precargas (sin prefetch)
 *   MEDIR_SALIDA=<archivo>  agrega una línea JSON por corrida
 *   MEDIR_CACHE_VACIA=1  el navegador arranca con la caché de sombreadores (Mesa) vacía, como
 *                    en un CI recién creado
 * Datos ficticios.
 */
test.skip(!process.env.MEDIR_NAVEGACION || !haySupabase, "solo con MEDIR_NAVEGACION=1");
test.describe.configure({ timeout: 120_000 });

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const motor = process.env.MEDIR_MOTOR === "chromium" ? "chromium" : "webkit";
const via = process.env.MEDIR_VIA === "lateral" ? "lateral" : "tablero";
const sinVT = process.env.MEDIR_VT === "0";
const sinPrecarga = process.env.MEDIR_PRECARGA === "0";

/** Marcas dentro de la página, con el reloj de pared (Date.now) para cruzarlas con las de red. */
function instrumentar(quitarVT: boolean) {
  type Marca = { e: string; t: number; x?: string };
  const w = window as unknown as { __marcas: Marca[]; __vigilar: boolean };
  w.__marcas = [];
  const marcar = (e: string, x?: string) => w.__marcas.push({ e, t: Date.now(), x });
  if (quitarVT) {
    // @ts-expect-error se quita a propósito
    delete Document.prototype.startViewTransition;
  }
  for (const k of ["pushState", "replaceState"] as const) {
    const original = history[k].bind(history);
    history[k] = (d: unknown, u: string, url?: string | URL | null) => {
      marcar(k, String(url ?? ""));
      return original(d, u, url);
    };
  }
  const doc = document as unknown as {
    startViewTransition?: (o: unknown) => {
      ready: Promise<unknown>;
      finished: Promise<unknown>;
      updateCallbackDone: Promise<unknown>;
    };
  };
  const svt = doc.startViewTransition;
  if (typeof svt === "function") {
    doc.startViewTransition = function (o: unknown) {
      marcar("vt:inicio");
      // Mientras no llega `update`: ¿hay cuadros (rAF) y el hilo principal responde (latido)?
      let esperando = true;
      const raf = () => {
        if (!esperando) return;
        marcar("vt:espera-raf");
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
      const latido = () => {
        if (!esperando) return;
        marcar("vt:espera-latido");
        setTimeout(latido, 50);
      };
      setTimeout(latido, 50);
      const opciones = o as { update?: () => Promise<void> };
      const update = opciones.update;
      if (update)
        opciones.update = () => {
          esperando = false;
          marcar("vt:update-llamado");
          return update().then(() => {
            marcar("vt:update-resuelto");
          });
        };
      const t = svt.call(this, opciones);
      t.ready.then(
        () => marcar("vt:ready"),
        (e) => marcar("vt:ready-rechazo", String(e)),
      );
      t.finished.then(
        () => marcar("vt:fin"),
        (e) => marcar("vt:fin-rechazo", String(e)),
      );
      return t;
    };
  }
  document.addEventListener("pointerdown", () => marcar("pointerdown"), true);
  document.addEventListener(
    "click",
    () => {
      marcar("clic");
      // Cada cuadro tras el clic: URL, esqueleto y tabla.
      let url = location.pathname;
      let esqueleto = false;
      let tabla = false;
      const t0 = Date.now();
      const cuadro = () => {
        if (location.pathname !== url) {
          url = location.pathname;
          marcar("cuadro:url", url);
        }
        const ahoraEsq = [...document.querySelectorAll("[role=status]")].some(
          (s) => s.textContent === "Cargando Censo",
        );
        if (ahoraEsq !== esqueleto) {
          esqueleto = ahoraEsq;
          marcar(ahoraEsq ? "cuadro:esqueleto" : "cuadro:sin-esqueleto");
        }
        const ahoraTabla = !!document.querySelector(
          '[aria-label="Pacientes del censo (datos de prueba)"]',
        );
        if (ahoraTabla && !tabla) {
          tabla = true;
          marcar("cuadro:tabla");
        }
        if (Date.now() - t0 < 30_000 && !tabla) requestAnimationFrame(cuadro);
      };
      requestAnimationFrame(cuadro);
    },
    true,
  );
}

test(`navegación ${via} → censo (${motor}${sinVT ? ", sin VT" : ""}${sinPrecarga ? ", sin precarga" : ""})`, async ({
  baseURL,
}, info) => {
  const env = process.env.MEDIR_CACHE_VACIA
    ? { ...process.env, XDG_CACHE_HOME: mkdtempSync(join(tmpdir(), "medir-cache-")) }
    : undefined;
  const navegador: Browser =
    motor === "webkit"
      ? await webkit.launch({
          executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
          env,
        })
      : await chromium.launch({
          executablePath: existsSync("/opt/pw-browsers/chromium")
            ? "/opt/pw-browsers/chromium"
            : undefined,
        });
  const ctx = await navegador.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    // En WebKit, lo que pasa por el service worker no lo intercepta page.route.
    serviceWorkers: process.env.MEDIR_RETARDO_RSC || sinPrecarga ? "block" : "allow",
  });
  try {
    const page: Page = await ctx.newPage();
    await page.addInitScript(instrumentar, sinVT);
    const red: { e: string; t: number; url: string; tipo: string; ms?: number }[] = [];
    const tipoDe = (h: Record<string, string>) =>
      h["next-router-segment-prefetch"]
        ? `precarga-segmento ${h["next-router-segment-prefetch"]}`
        : h["next-router-prefetch"]
          ? "precarga"
          : h["rsc"]
            ? "rsc"
            : (h["accept"] ?? "").includes("text/html")
              ? "documento"
              : "otro";
    if (sinPrecarga)
      await page.route(/\/censo/, (r) =>
        r.request().headers()["next-router-prefetch"] ? r.abort() : r.fallback(),
      );
    // Servidor lento: la navegación RSC a /censo (no las precargas) tarda lo indicado.
    const retardo = Number(process.env.MEDIR_RETARDO_RSC ?? 0);
    if (retardo > 0)
      await page.route(/\/censo(\?|$)/, async (r) => {
        const h = r.request().headers();
        if (!h["rsc"] || h["next-router-prefetch"]) return r.fallback();
        await new Promise((ok) => setTimeout(ok, retardo));
        await r.fallback();
      });
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/_next/static")) return;
      red.push({ e: "pide", t: Date.now(), url: u.pathname, tipo: tipoDe(r.headers()) });
    });
    page.on("response", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/_next/static")) return;
      red.push({
        e: `responde ${r.status()}`,
        t: Date.now(),
        url: u.pathname,
        tipo: tipoDe(r.request().headers()),
      });
    });
    page.on("requestfinished", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/_next/static")) return;
      const tm = r.timing();
      red.push({
        e: "termina",
        t: Date.now(),
        url: u.pathname,
        tipo: tipoDe(r.headers()),
        ms: Math.round(tm.responseEnd),
      });
    });

    const j = await sembrarJefatura();
    const d = await dispositivoDe(j.servicioId, j.residente);
    const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: "Paciente Ficticio Uno",
      p_via_ingreso: "urgencias",
      p_nss: `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      p_agregado: "1M1950OR",
      p_diagnostico_texto: "Fractura de prueba",
      p_cama: "A-1",
    });
    if (error) throw new Error(error.message);

    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    const enlace =
      via === "tablero"
        ? page.getByRole("link", { name: "Ver en el censo" })
        : page
            .getByRole("navigation", { name: "Secciones" })
            .getByRole("link", { name: "Censo", exact: true });
    await esperarHidratacion(enlace);
    const tHidratado = Date.now();
    await enlace.click();
    const tClicPw = Date.now();
    // Con una espera corta: ¿la página contesta las consultas de Playwright mientras tanto?
    // (registro de llamadas vacío = el hilo principal no respondió en todo ese tiempo).
    const esperaCorta = Number(process.env.MEDIR_ESPERA_URL ?? 0);
    if (esperaCorta > 0)
      await expect(page)
        .toHaveURL(/\/censo$/, { timeout: esperaCorta })
        .catch((e: Error) =>
          console.log(`[espera corta ${esperaCorta} ms]\n${e.message.split("Call log:")[1]}`),
        );
    let urlMs = -1;
    await expect(page)
      .toHaveURL(/\/censo$/, { timeout: 30_000 })
      .then(() => (urlMs = Date.now() - tClicPw))
      .catch(() => {});
    await expect(page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" }))
      .toBeVisible({ timeout: 30_000 })
      .catch(() => {});
    const marcas = await page.evaluate(
      () => (window as unknown as { __marcas: unknown[] }).__marcas,
    );
    // El último clic es el del enlace (el primero fue "Entrar").
    const t0 =
      (marcas as { e: string; t: number }[]).filter((m) => m.e === "clic").at(-1)?.t ?? tClicPw;
    const linea = [
      ...(marcas as { e: string; t: number; x?: string }[]).map((m) => ({
        ms: m.t - t0,
        e: m.e,
        x: m.x ?? "",
      })),
      ...red
        .filter((r) => r.t >= tHidratado - 1000)
        .map((r) => ({
          ms: r.t - t0,
          e: `red:${r.e}`,
          x: `${r.tipo} ${r.url}${r.ms != null ? ` (${r.ms} ms)` : ""}`,
        })),
    ].sort((a, b) => a.ms - b.ms);
    const resumen = {
      motor,
      via,
      vt: !sinVT,
      precarga: !sinPrecarga,
      repeticion: info.repeatEachIndex,
      urlMs,
      lineaDeTiempo: linea,
    };
    if (process.env.MEDIR_SALIDA)
      appendFileSync(process.env.MEDIR_SALIDA, `${JSON.stringify(resumen)}\n`);
    console.log(
      `[${motor}${sinVT ? " sinVT" : ""}${sinPrecarga ? " sinPrecarga" : ""}] URL a los ${urlMs} ms`,
    );
  } finally {
    await ctx.close();
    await navegador.close();
  }
});

/**
 * Costo de la captura de una View Transition: tiempo desde startViewTransition hasta que el
 * navegador llama a `update` (sin cambiar nada), en una pantalla simple (/entrar) y en el
 * tablero del jefe con cada nivel de efectos. Solo con MEDIR_VT_CAPTURA=1.
 */
test("captura de View Transition por pantalla y nivel de efectos", async ({ baseURL }) => {
  test.skip(!process.env.MEDIR_VT_CAPTURA, "solo con MEDIR_VT_CAPTURA=1");
  const navegador =
    motor === "webkit"
      ? await webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined })
      : await chromium.launch({
          executablePath: existsSync("/opt/pw-browsers/chromium")
            ? "/opt/pw-browsers/chromium"
            : undefined,
        });
  const ctx = await navegador.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const medir = (page: Page, tipos?: string[]) =>
    page.evaluate(async (tipos) => {
      const r: number[] = [];
      for (let i = 0; i < 5; i++) {
        await new Promise((ok) => setTimeout(ok, 300));
        const t = performance.now();
        const doc = document as Document & {
          startViewTransition: (f: (() => void) | { update: () => void; types: string[] }) => {
            finished: Promise<void>;
          };
        };
        let llamado = 0;
        const update = () => {
          llamado = performance.now() - t;
        };
        const vt = doc.startViewTransition(tipos ? { update, types: tipos } : update);
        await vt.finished.catch(() => {});
        r.push(Math.round(llamado));
      }
      return r;
    }, tipos);
  try {
    const page = await ctx.newPage();
    await page.goto("/entrar");
    await esperarHidratacion(page.getByRole("button", { name: "Entrar" }));
    const filas: string[] = [`${motor} /entrar: ${(await medir(page)).join(" ")}`];
    const j = await sembrarJefatura();
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    await esperarHidratacion(page.getByRole("link", { name: "Ver en el censo" }));
    for (const nivel of ["completo", "ligero", "minimo"]) {
      await page.evaluate((n) => document.documentElement.setAttribute("data-efectos", n), nivel);
      filas.push(`${motor} /jefatura ${nivel}: ${(await medir(page)).join(" ")}`);
    }
    // Qué se captura: solo la raíz, o además un elemento con nombre propio (la barra lateral, el
    // contenido o un título pequeño).
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-efectos", "completo");
      const s = document.createElement("style");
      s.id = "medir-nombres";
      document.head.append(s);
    });
    const variantes: [string, string][] = [
      ["solo raíz", "* { view-transition-name: none !important; }"],
      [
        "raíz + título h1",
        "* { view-transition-name: none !important; } h1 { view-transition-name: medir-h1 !important; }",
      ],
      [
        "raíz + contenido",
        "* { view-transition-name: none !important; } #contenido { view-transition-name: medir-contenido !important; }",
      ],
      ["raíz + barra lateral (como hoy)", ""],
    ];
    for (const [nombre, css] of variantes) {
      await page.evaluate((c) => {
        document.getElementById("medir-nombres")!.textContent = c;
      }, css);
      filas.push(`${motor} /jefatura completo, ${nombre}: ${(await medir(page)).join(" ")}`);
    }
    // Con el tipo "pestana" (el CSS de navegación elige la animación por tipo).
    filas.push(
      `${motor} /jefatura completo, barra lateral + tipo pestana: ${(await medir(page, ["pestana"])).join(" ")}`,
    );
    console.log(filas.join("\n"));
    if (process.env.MEDIR_SALIDA) appendFileSync(process.env.MEDIR_SALIDA, filas.join("\n") + "\n");
  } finally {
    await ctx.close();
    await navegador.close();
  }
});

/**
 * Captura EN FRÍO: la primera View Transition de una página recién cargada (lo que hace la
 * primera navegación del jefe desde el tablero). Cada variante en una página nueva; CSS opcional
 * antes de la captura. Solo con MEDIR_VT_FRIO=1.
 */
test("captura en frío por variante", async ({ baseURL }) => {
  test.skip(!process.env.MEDIR_VT_FRIO, "solo con MEDIR_VT_FRIO=1");
  const navegador =
    motor === "webkit"
      ? await webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined })
      : await chromium.launch({
          executablePath: existsSync("/opt/pw-browsers/chromium")
            ? "/opt/pw-browsers/chromium"
            : undefined,
        });
  const ctx = await navegador.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const variantes: [string, string][] = [
    ["como hoy", ""],
    ["solo raíz", "* { view-transition-name: none !important; }"],
    [
      "sin backdrop-filter",
      "* { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }",
    ],
    ["nivel mínimo", "@@minimo"],
    [
      "raíz + h1",
      "* { view-transition-name: none !important; } h1 { view-transition-name: medir-h1 !important; }",
    ],
    [
      "barra sin sombras",
      "[style*=barra-lateral], [style*=barra-lateral] * { box-shadow: none !important; filter: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }",
    ],
    [
      "barra sin vidrio ni radios",
      "[style*=barra-lateral], [style*=barra-lateral] * { box-shadow: none !important; filter: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; border-radius: 0 !important; background-image: none !important; }",
    ],
    ["barra sin svg", "[style*=barra-lateral] svg { display: none !important; }"],
  ];
  // MEDIR_VT_PRIMERO=<n>: esa variante va primero (la que paga la captura en frío).
  const primero = Number(process.env.MEDIR_VT_PRIMERO ?? 0);
  if (primero) variantes.unshift(...variantes.splice(primero, 1));
  const filas: string[] = [];
  try {
    const page = await ctx.newPage();
    const j = await sembrarJefatura();
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    for (const [nombre, css] of variantes) {
      for (let i = 0; i < 3; i++) {
        await page.goto("/jefatura");
        await esperarHidratacion(page.getByRole("link", { name: "Ver en el censo" }));
        await page.waitForTimeout(500);
        const ms = await page.evaluate(async (css) => {
          if (css === "@@minimo") document.documentElement.setAttribute("data-efectos", "minimo");
          else if (css) {
            const s = document.createElement("style");
            s.textContent = css;
            document.head.append(s);
          }
          await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 100)));
          const doc = document as Document & {
            startViewTransition: (o: { update: () => void; types: string[] }) => {
              finished: Promise<void>;
            };
          };
          const t = performance.now();
          let llamado = -1;
          const vt = doc.startViewTransition({
            update: () => {
              llamado = performance.now() - t;
            },
            types: ["avanzar"],
          });
          await vt.finished.catch(() => {});
          return Math.round(llamado);
        }, css);
        filas.push(`${motor} frío ${nombre}: ${ms}`);
      }
    }
    console.log(filas.join("\n"));
  } finally {
    await ctx.close();
    await navegador.close();
  }
});
