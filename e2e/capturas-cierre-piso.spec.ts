import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  devices,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import {
  ampliarDispositivos,
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  psql,
} from "./apoyo/supabase";

/**
 * Barrido final de Piso (f1-cierre-piso, puntos 5 y 8): capturas de Hoy en el piso, Censo, ficha
 * (Resumen, Estudios y labs, Más), Ingresar, Entrega, Tablero y Configuración, a 1440 (Chromium)
 * y 390 (WebKit, iPhone 15), claro y oscuro, como jefe, médico de base y residente, con la
 * semilla local (`npm run supabase:semilla`). Incluye el encabezado del teléfono a media
 * desplazada en los tres niveles de efectos (el aviso «Datos de prueba» no se encima con el
 * título). Anota errores de consola por pantalla en <carpeta>/consola-<ancho>-<tema>.json.
 * Solo con CAPTURAS_CIERRE=<carpeta> (p. ej. «antes» o «despues»).
 */
const ETAPA = process.env.CAPTURAS_CIERRE;
test.skip(!haySupabase || !ETAPA, "Solo con CAPTURAS_CIERRE=<carpeta> y la semilla local");
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/f1-cierre-piso");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const RESIDENTE = "Residente Prueba Uno";
const MEDICO = "Dr. Prueba Uno";
const FICHA = "Paciente Prueba 02";
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

const consola: Record<string, string[]> = {};

async function contexto(navegador: Browser, ancho: number, tema: "light" | "dark") {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

function escuchar(page: Page, clave: string) {
  const anotar = (t: string) => {
    // El aviso de React DevTools y los de recursos de terceros no son defectos de la app.
    if (/Download the React DevTools/.test(t)) return;
    (consola[clave] ??= []).push(t.slice(0, 400));
  };
  page.on("console", (m) => {
    if (m.type() === "error") anotar(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => anotar(`pageerror: ${e.message}`));
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(`${RAIZ}/${ETAPA}`, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({
    path: `${RAIZ}/${ETAPA}/${nombre}.jpg`,
    type: "jpeg",
    quality: 72,
    fullPage: completa,
  });
}

async function ir(page: Page, ruta: string) {
  await page.goto(ruta);
  await page.waitForLoadState("networkidle");
}

/** Ficha abierta: Resumen, Estudios y labs y Más. */
async function fichas(page: Page, idFicha: string, base: string) {
  await ir(page, `/censo?paciente=${idFicha}`);
  await foto(page, `${base}-ficha-resumen`);
  const r = page.getByRole("radio", { name: /^Estudios y laboratorios/ });
  await page.locator("label:visible").filter({ has: r }).first().click();
  await page.waitForLoadState("networkidle");
  await foto(page, `${base}-ficha-estudios`);
  const resumen = page.getByRole("radio", { name: "Resumen" });
  await page.locator("label:visible").filter({ has: resumen }).first().click();
  const mas = page.getByRole("button", { name: /^Más/ });
  await mas.click();
  await mas.scrollIntoViewIfNeeded();
  await foto(page, `${base}-ficha-mas`);
}

/** Encabezado del teléfono a media desplazada (el título grande pasa bajo la barra). */
async function desplazada(page: Page, base: string, y: number) {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(400);
  await foto(page, `${base}-desplazada-${y}`);
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function entrarPersonal(ctx: BrowserContext, nombre: string) {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(SERVICIO, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.waitForLoadState("networkidle");
  return page;
}

for (const ancho of [1440, 390] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`barrido ${ancho} ${tema}`, async ({ browser }) => {
      const navegador =
        ancho < 600
          ? await webkit.launch({
              executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
            })
          : browser;
      const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
      ampliarDispositivos(SERVICIO);
      const idFicha = psql(
        `select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
          where p.nombre_completo = '${FICHA}' and e.egreso_en is null limit 1`,
      );

      // Residente: el recorrido completo del piso.
      const ctx = await contexto(navegador, ancho, tema);
      const page = await entrarPersonal(ctx, RESIDENTE);
      escuchar(page, `${sufijo}-residente`);
      const base = `${sufijo}-residente`;
      await ir(page, "/hoy");
      await foto(page, `${base}-hoy`);
      if (ancho < 600) {
        for (const y of [24, 60]) await desplazada(page, `${base}-hoy`, y);
        for (const nivel of ["ligero", "minimo"]) {
          await page.evaluate((n) => localStorage.setItem("gd_efectos", n), nivel);
          await ir(page, "/hoy");
          await desplazada(page, `${base}-hoy-${nivel}`, 24);
        }
        await page.evaluate(() => localStorage.removeItem("gd_efectos"));
      }
      await ir(page, "/censo");
      await foto(page, `${base}-censo`);
      if (ancho < 600) await desplazada(page, `${base}-censo`, 24);
      await fichas(page, idFicha, base);
      await ir(page, `/censo/${idFicha}/estado`);
      await foto(page, `${base}-cambiar-estado`);
      await ir(page, "/censo/ingresar");
      await foto(page, `${base}-ingresar`);
      await ir(page, "/hoy/entrega");
      await foto(page, `${base}-entrega`);
      await ctx.close();

      // Médico de base: Hoy, censo y ficha.
      const ctxM = await contexto(navegador, ancho, tema);
      const med = await entrarPersonal(ctxM, MEDICO);
      escuchar(med, `${sufijo}-medico`);
      await ir(med, "/hoy");
      await foto(med, `${sufijo}-medico-hoy`);
      await ir(med, "/censo");
      await foto(med, `${sufijo}-medico-censo`);
      await fichas(med, idFicha, `${sufijo}-medico`);
      await ctxM.close();

      // Jefe: tablero, configuración, censo y Hoy en el piso.
      const ctxJ = await contexto(navegador, ancho, tema);
      const jefe = await entrarJefeSemilla(ctxJ, SERVICIO);
      escuchar(jefe, `${sufijo}-jefe`);
      for (const [n, ruta] of [
        ["tablero", "/jefatura"],
        ["configuracion", "/jefatura/configuracion"],
        ["servicio", "/jefatura/servicio"],
        ["censo", "/censo"],
        ["hoy", "/hoy"],
      ] as const) {
        await ir(jefe, ruta);
        await foto(jefe, `${sufijo}-jefe-${n}`);
        if (ancho < 600 && (n === "hoy" || n === "censo" || n === "configuracion"))
          await desplazada(jefe, `${sufijo}-jefe-${n}`, 24);
      }
      await fichas(jefe, idFicha, `${sufijo}-jefe`);
      await ctxJ.close();
      if (navegador !== browser) await navegador.close();
      writeFileSync(`${RAIZ}/${ETAPA}/consola-${sufijo}.json`, JSON.stringify(consola, null, 2));
    });
  }
}
