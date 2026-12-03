import { existsSync } from "node:fs";
import { chromium, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, motivoSinSupabase, sembrarJefatura } from "./apoyo/supabase";

// Un clic de navegación siempre responde en el acto (docs/estado/reportes/f1-navegacion-webkit.md).
// Antes, la navegación se pedía DENTRO del `update` de una View Transition: en WebKit esperaba a
// que el navegador pintara la captura de las barras en el hilo principal (2 s la primera vez,
// 8 s con la CPU del CI: la URL seguía en /jefatura y la página no contestaba), y con el servidor
// lento la pantalla se quedaba congelada 1.2 s y luego animaba la vieja sobre sí misma.
// Aquí el servidor tarda 4 s y la pantalla destino NO está precargada (el peor caso): el destino
// se marca en la barra lateral en el acto, la página sigue respondiendo y ninguna transición
// retiene la pantalla. Chromium y WebKit de escritorio. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 90_000 });

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";
const RETARDO = 4_000;

interface Marcas {
  clic?: number;
  /** Cuándo la barra lateral marcó el Censo y en qué ruta estaba la página entonces. */
  marcado?: { t: number; ruta: string };
  /** Cuándo cambió la URL a /censo. */
  url?: number;
  vt: { inicio: number; fin?: number }[];
}

/** Marcas con el reloj de la página: lo que tarde Playwright en hacer el clic no cuenta. */
function instrumentar() {
  const m: Marcas = { vt: [] };
  (window as unknown as { __m: Marcas }).__m = m;
  // El último clic (el primero fue "Entrar", en este mismo documento).
  document.addEventListener("click", () => (m.clic = Date.now()), true);
  const push = history.pushState.bind(history);
  history.pushState = (d: unknown, u: string, url?: string | URL | null) => {
    if (String(url ?? "").includes("/censo")) m.url ??= Date.now();
    return push(d, u, url);
  };
  new MutationObserver(() => {
    if (m.marcado || m.clic === undefined) return;
    const censo = [...document.querySelectorAll('nav[aria-label="Secciones"] a')].find(
      (a) => a.textContent?.trim() === "Censo" && a.getAttribute("aria-current") === "page",
    );
    if (censo) m.marcado = { t: Date.now(), ruta: location.pathname };
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
  const doc = document as unknown as {
    startViewTransition?: (o: unknown) => { finished: Promise<unknown> };
  };
  const original = doc.startViewTransition;
  if (typeof original !== "function") return;
  doc.startViewTransition = function (o: unknown) {
    const registro: { inicio: number; fin?: number } = { inicio: Date.now() };
    m.vt.push(registro);
    const t = original.call(this, o);
    const fin = () => {
      registro.fin = Date.now();
    };
    t.finished.then(fin, fin);
    return t;
  };
}

for (const motor of ["chromium", "webkit"] as const)
  test(`${motor}: con el servidor lento y sin precarga, el clic responde en el acto`, async ({
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const navegador: Browser =
      motor === "webkit"
        ? await webkit.launch({
            executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
          })
        : await chromium.launch({
            executablePath:
              !process.env.CI && existsSync(CHROMIUM_LOCAL) ? CHROMIUM_LOCAL : undefined,
          });
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      // Lo que pasa por el service worker no lo intercepta page.route (WebKit).
      serviceWorkers: "block",
    });
    try {
      const page: Page = await ctx.newPage();
      await page.addInitScript(instrumentar);
      // /censo sin precarga (desde antes de que el tablero la pida) y con el servidor lento.
      await page.route(/\/censo(\?|$)/, async (r) => {
        const h = r.request().headers();
        if (h["next-router-prefetch"]) return r.abort();
        if (h["rsc"]) await new Promise((ok) => setTimeout(ok, RETARDO));
        await r.fallback();
      });
      const j = await sembrarJefatura();
      await page.goto("/entrar");
      await page.getByLabel("Correo").fill(j.correo);
      await page.getByLabel("Contraseña").fill(j.contrasena);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);

      // El tablero v2 ya no tiene «Ver en el censo» (una puerta por bloque): desde Inicio, el censo
      // está en la sección Piso de la barra lateral.
      const censoLateral = page
        .getByRole("navigation", { name: "Secciones" })
        .getByRole("link", { name: "Censo", exact: true });
      const enlace = censoLateral;
      await esperarHidratacion(enlace);
      await expect(censoLateral).not.toHaveAttribute("aria-current", "page");

      await enlace.click();
      // Y la pantalla llega al responder el servidor.
      await expect(page).toHaveURL(/\/censo$/, { timeout: RETARDO + 15_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Censo" })).toBeVisible({
        timeout: 15_000,
      });
      const m = await page.evaluate(() => (window as unknown as { __m: Marcas }).__m);
      expect(m.clic).toBeDefined();
      expect(m.url).toBeDefined();
      // Respuesta visible inmediata: el destino quedó marcado en la barra lateral antes de que el
      // servidor contestara (la página seguía en el tablero) y a menos de un segundo del clic.
      expect(m.marcado?.ruta).toBe("/jefatura");
      expect(m.marcado!.t - m.clic!).toBeLessThan(1_000);
      if (motor === "webkit") {
        // En WebKit no se captura antes de navegar (la captura detenía la página).
        expect(m.vt).toEqual([]);
      } else {
        // Ninguna transición retuvo la pantalla esperando al servidor.
        for (const v of m.vt) {
          expect(v.fin).toBeDefined();
          expect(v.fin!).toBeLessThan(m.url!);
          expect(v.fin! - m.clic!).toBeLessThan(1_000);
        }
      }
    } finally {
      await ctx.close();
      await navegador.close();
    }
  });
