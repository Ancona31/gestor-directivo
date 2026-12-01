import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, webkit, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * La entrega es de guardia a guardia (f1-entrega-por-guardia, 0185): capturas con la semilla local
 * (`npm run supabase:semilla`): el último paso como residente ("Guardia D entrega a Guardia A" con
 * los integrantes y un solo botón), la lectura del jefe (sin botón, con la línea que lo explica),
 * "Hecho" y el tablero. 1440 px en Chromium y 390 px en WebKit (iPhone 15), claro y oscuro. Solo
 * con CAPTURAS_ENTREGA=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_ENTREGA,
  "Solo con CAPTURAS_ENTREGA=1 y la semilla local",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/f1-entrega-por-guardia");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
/** Desde 0187 solo la guardia que entrega la cierra: un residente de ella según el relevo de ahora. */
const residente = () =>
  psql(`select p.nombre_completo from app.relevo_de_entrega('${SERVICIO}', now()) r
          join public.guardia_asignaciones a on a.guardia_id = r.entrega and a.anulado_en is null and a.hasta is null
          join public.personal p on p.id = a.residente_id and p.activo
         order by p.nombre_completo limit 1`);
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

type Tema = "light" | "dark";

async function contexto(navegador: Browser, ancho: number, tema: Tema) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${RAIZ}/${nombre}.jpg`, type: "jpeg", quality: 78 });
}

/** Avanza la entrega hasta el último paso ("Guardia D entrega a Guardia A"). */
async function hastaElFinal(page: Page) {
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  await actual.getByRole("button", { name: "Siguiente" }).first().waitFor();
  for (let i = 0; i < 80; i++) {
    const t = (await actual.locator("[data-pregunta]").textContent()) ?? "";
    if (/ entrega a Guardia |^Faltan las guardias$/.test(t)) break;
    await actual.getByRole("button", { name: "Siguiente" }).first().click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(400);
  return actual;
}

async function serie(navegador: Browser, ancho: number, tema: Tema) {
  const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;

  // El residente: último paso y "Hecho".
  const ctxRes = await contexto(navegador, ancho, tema);
  const res = await ctxRes.newPage();
  await res.goto(`/e/${await crearEnlacePersona(SERVICIO, residente())}`);
  await res.waitForURL(/\/hoy$/);
  await res.goto("/hoy/entrega");
  const actual = await hastaElFinal(res);
  await foto(res, `${sufijo}-1-paso-final-residente`);
  await actual.getByRole("button", { name: "Entregar guardia" }).click();
  await res.locator("[data-prueba=resultado-salida]:visible").waitFor();
  await foto(res, `${sufijo}-3-hecho`);
  await ctxRes.close();

  // El jefe: la misma entrega en lectura y el tablero.
  const ctxJefe = await contexto(navegador, ancho, tema);
  const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
  await jefe.goto("/hoy/entrega");
  await hastaElFinal(jefe);
  await foto(jefe, `${sufijo}-2-lectura-jefe`);
  await jefe.goto("/jefatura");
  // La tarjeta (escritorio) o el renglón (teléfono) de la entrega, al centro de la pantalla.
  const entrega = jefe
    .locator("[data-ultima-entrega]:visible, small:has-text('→ Guardia'):visible")
    .first();
  await entrega.waitFor();
  await entrega.evaluate((n) => n.scrollIntoView({ block: "center" }));
  await foto(jefe, `${sufijo}-4-tablero`);
  await ctxJefe.close();
}

test("capturas de la entrega de guardia a guardia", async ({ browser }) => {
  for (const tema of ["light", "dark"] as Tema[]) await serie(browser, 1440, tema);
  const wk = await webkit.launch({
    executablePath: process.env.CI ? undefined : WEBKIT_LOCAL,
  });
  for (const tema of ["light", "dark"] as Tema[]) await serie(wk, 390, tema);
  await wk.close();
});
