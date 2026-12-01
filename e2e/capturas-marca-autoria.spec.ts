import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { TEXTO_MARCA } from "../src/lib/marca";
import { entrarJefeSemilla } from "./apoyo/semilla";
import {
  ampliarDispositivos,
  crearEnlace,
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
} from "./apoyo/supabase";

/**
 * Marca de autoría (f1-marca-autoria): capturas 390 (WebKit) y 1440 (Chromium), claro y oscuro,
 * con la semilla local, y medición del alto desplazable de cada pantalla en 390×844 (para
 * comparar con la rama sin la marca: MARCA_URL apunta a otra app y MARCA_MEDICION guarda el
 * JSON). Solo con CAPTURAS_MARCA=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_MARCA,
  "Solo con CAPTURAS_MARCA=1 y la semilla local",
);
test.setTimeout(300_000);
if (process.env.MARCA_URL) test.use({ baseURL: process.env.MARCA_URL });

const RAIZ = resolve("docs/capturas/f1-marca-autoria");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const RESIDENTE = "Residente Prueba Uno";
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const capturar = !process.env.MARCA_MEDICION;

type Tema = "light" | "dark";

async function contexto(navegador: Browser, ancho: number, tema: Tema) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    baseURL: process.env.MARCA_URL ?? `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(700);
}

async function foto(page: Page, nombre: string, completa = false) {
  if (!capturar) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.screenshot({
    path: `${RAIZ}/${nombre}.jpg`,
    type: "jpeg",
    quality: 78,
    fullPage: completa,
  });
}

/** Alto desplazable y posición de lo fijo abajo (barra de pestañas), en 390×844. */
async function medir(page: Page) {
  return page.evaluate(() => {
    const pestanas = [...document.querySelectorAll("nav")].find(
      (n) => getComputedStyle(n).position === "fixed" && n.getBoundingClientRect().height > 0,
    );
    const r = pestanas?.getBoundingClientRect();
    return {
      alto: document.documentElement.scrollHeight,
      ventana: window.innerHeight,
      fijoAbajo: r ? Math.round(r.top) : null,
    };
  });
}

const mediciones: Record<string, unknown> = {};

test.afterAll(() => {
  if (process.env.MARCA_MEDICION)
    writeFileSync(process.env.MARCA_MEDICION, JSON.stringify(mediciones, null, 2));
});

for (const tema of ["light", "dark"] as const) {
  const t = tema === "light" ? "claro" : "oscuro";

  test(`marca 390 ${t}`, async () => {
    const navegador = await webkit.launch({
      executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
    });
    ampliarDispositivos(SERVICIO);

    // Entrada (sin sesión).
    const ctxPublico = await contexto(navegador, 390, tema);
    const publico = await ctxPublico.newPage();
    for (const [n, r] of [
      ["entrar", "/entrar"],
      ["sin-acceso", "/sin-acceso"],
      ["recuperar", "/entrar/recuperar"],
    ] as const) {
      await abrir(publico, r);
      mediciones[`390-${t}-${n}`] = await medir(publico);
      await foto(publico, `390-${t}-${n}`);
    }
    await ctxPublico.close();

    // Canje de un enlace sin nombre: elige tu nombre.
    const ctxNombre = await contexto(navegador, 390, tema);
    const nombre = await ctxNombre.newPage();
    await nombre.goto(`/e/${await crearEnlace(SERVICIO, "quirofano")}`);
    await nombre.waitForLoadState("networkidle");
    if (new URL(nombre.url()).pathname === "/elige-nombre") {
      await nombre.waitForTimeout(700);
      mediciones[`390-${t}-elige-nombre`] = await medir(nombre);
      await foto(nombre, `390-${t}-elige-nombre`);
    }
    await ctxNombre.close();

    // Residente: Hoy, Censo, Más.
    const ctx = await contexto(navegador, 390, tema);
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    for (const [n, r] of [
      ["medico-hoy", "/hoy"],
      ["medico-censo", "/censo"],
      ["medico-mas", "/mas"],
    ] as const) {
      await abrir(page, r);
      mediciones[`390-${t}-${n}`] = await medir(page);
      await foto(page, `390-${t}-${n}`);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(400);
      await foto(page, `390-${t}-${n}-final`);
    }
    await ctx.close();

    // Jefe: Tablero y Configuración.
    const ctxJefe = await contexto(navegador, 390, tema);
    const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
    for (const [n, r] of [
      ["jefe-tablero", "/jefatura"],
      ["jefe-configuracion", "/jefatura/configuracion"],
    ] as const) {
      await abrir(jefe, r);
      mediciones[`390-${t}-${n}`] = await medir(jefe);
      await jefe.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await jefe.waitForTimeout(400);
      await foto(jefe, `390-${t}-${n}-final`);
    }
    await ctxJefe.close();
    await navegador.close();
  });

  test(`marca 1440 ${t}`, async ({ browser }) => {
    test.skip(!capturar, "Solo capturas");
    ampliarDispositivos(SERVICIO);
    const ctxJefe = await contexto(browser, 1440, tema);
    const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
    for (const [n, r] of [
      ["jefe-tablero", "/jefatura"],
      ["jefe-hoy", "/hoy"],
      ["jefe-configuracion", "/jefatura/configuracion"],
    ] as const) {
      await abrir(jefe, r);
      await expect(
        jefe.getByRole("navigation", { name: "Secciones" }).getByText(TEXTO_MARCA),
      ).toBeVisible();
      await foto(jefe, `1440-${t}-${n}`);
    }
    // Los cuatro temas y los tres niveles de efectos: el pie de la barra lateral.
    for (const tc of ["actual", "verde", "acero", "piedra"]) {
      for (const ef of ["completo", "ligero", "minimo"]) {
        await jefe.evaluate(
          ([a, b]) => {
            document.documentElement.setAttribute("data-tema", a);
            document.documentElement.setAttribute("data-efectos", b);
          },
          [tc, ef],
        );
        await jefe.waitForTimeout(150);
        mkdirSync(`${RAIZ}/variantes`, { recursive: true });
        await jefe
          .locator('nav[aria-label="Secciones"]')
          .screenshot({ path: `${RAIZ}/variantes/1440-${t}-${tc}-${ef}.jpg`, type: "jpeg" });
      }
    }
    await ctxJefe.close();

    const ctxPublico = await contexto(browser, 1440, tema);
    const publico = await ctxPublico.newPage();
    await abrir(publico, "/entrar");
    await foto(publico, `1440-${t}-entrar`);
    await ctxPublico.close();
  });
}
