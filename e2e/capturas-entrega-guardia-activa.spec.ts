import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, webkit, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Solo la guardia que entrega cierra la entrega y el arranque es un ancla
 * (f1-entrega-guardia-activa, 0186–0187). Capturas con la semilla local
 * (`npm run supabase:semilla`), con la entrega del relevo de ahora PENDIENTE al empezar:
 * el último paso para un residente de la guardia que entrega (con botón) y para uno de otra
 * guardia y el jefe (en lectura, «La cierra la Guardia A»), Configuración › Guardias con el
 * arranque, el tablero pendiente; luego se cierra y se ven «Hecho» y el tablero cerrado. 1440 px
 * en Chromium y 390 px en WebKit (iPhone 15), claro y oscuro. Solo con CAPTURAS_GUARDIA_ACTIVA=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_GUARDIA_ACTIVA,
  "Solo con CAPTURAS_GUARDIA_ACTIVA=1 y la semilla local",
);
test.setTimeout(900_000);

const RAIZ = resolve("docs/capturas/f1-entrega-guardia-activa");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

type Tema = "light" | "dark";

/** Un residente presente de la guardia que entrega (o la que recibe) según el relevo de ahora. */
function residenteDe(papel: "entrega" | "recibe"): string {
  return psql(`select p.nombre_completo
                 from app.relevo_para('${SERVICIO}', null, now()) r
                 join public.guardia_asignaciones a on a.guardia_id = r.${papel} and a.anulado_en is null
                  and a.desde <= app.dia_de_guardia(now()) and (a.hasta is null or a.hasta >= app.dia_de_guardia(now()))
                 join public.personal p on p.id = a.residente_id and p.activo
                where not exists (select from public.ausentismos x where x.personal_id = p.id
                                    and x.anulado_en is null and app.dia_de_guardia(now()) between x.desde and x.hasta)
                order by p.nombre_completo limit 1`);
}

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

/** Avanza la entrega hasta el último paso ("Guardia A entrega a Guardia B"). */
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

const sufijo = (ancho: number, tema: Tema) => `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;

async function entrarResidente(navegador: Browser, ancho: number, tema: Tema, nombre: string) {
  const ctx = await contexto(navegador, ancho, tema);
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(SERVICIO, nombre)}`);
  await page.waitForURL(/\/hoy$/);
  return { ctx, page };
}

/** Con la entrega pendiente: quien la cierra, quien solo la ve, el jefe y la configuración. */
async function pendiente(navegador: Browser, ancho: number, tema: Tema) {
  const s = sufijo(ancho, tema);
  const a = await entrarResidente(navegador, ancho, tema, residenteDe("entrega"));
  await a.page.goto("/hoy/entrega");
  await hastaElFinal(a.page);
  await foto(a.page, `${s}-1-residente-de-la-guardia-que-entrega`);
  await a.ctx.close();

  const b = await entrarResidente(navegador, ancho, tema, residenteDe("recibe"));
  await b.page.locator("[data-entrega-estado]").first().waitFor();
  await foto(b.page, `${s}-2a-hoy-residente-de-otra-guardia`);
  await b.page.goto("/hoy/entrega");
  await hastaElFinal(b.page);
  await foto(b.page, `${s}-2b-lectura-residente-de-otra-guardia`);
  await b.ctx.close();

  const ctxJefe = await contexto(navegador, ancho, tema);
  const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
  await jefe.goto("/jefatura");
  await jefe.locator("[data-entrega-estado]:visible").first().waitFor();
  await foto(jefe, `${s}-5-tablero-pendiente`);
  await jefe.goto("/hoy/entrega");
  await hastaElFinal(jefe);
  await foto(jefe, `${s}-3-lectura-jefe`);
  await jefe.goto("/configuracion/personas/residentes/guardias");
  const fila = jefe.getByRole("button", { name: /Arranque en Argus/ });
  await fila.waitFor();
  await fila.evaluate((n) => n.scrollIntoView({ block: "center" }));
  await foto(jefe, `${s}-4a-guardias-arranque`);
  await fila.click();
  const dialogo = jefe.getByRole("dialog");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await dialogo.getByRole("heading", { name: /^¿Con qué guardia arrancan el / }).waitFor();
  await foto(jefe, `${s}-4b-arranque-guardia`);
  await ctxJefe.close();
}

/** Se cierra y se ve «Hecho» y el tablero con la entrega cerrada. */
async function cerrada(navegador: Browser, ancho: number, tema: Tema) {
  const s = sufijo(ancho, tema);
  const a = await entrarResidente(navegador, ancho, tema, residenteDe("entrega"));
  await a.page.goto("/hoy/entrega");
  const actual = await hastaElFinal(a.page);
  await actual.getByRole("button", { name: "Entregar guardia" }).click();
  await a.page.locator("[data-prueba=resultado-salida]:visible").waitFor();
  await foto(a.page, `${s}-6-hecho`);
  await a.ctx.close();

  const ctxJefe = await contexto(navegador, ancho, tema);
  const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
  await jefe.goto("/jefatura");
  await jefe.locator("[data-entrega-estado='cerrada']:visible").first().waitFor();
  await foto(jefe, `${s}-7-tablero-cerrada`);
  await ctxJefe.close();
}

test("capturas: solo la guardia que entrega la cierra; arranque como ancla", async ({
  browser,
}) => {
  const wk = await webkit.launch({ executablePath: process.env.CI ? undefined : WEBKIT_LOCAL });
  const series: [Browser, number, Tema][] = [
    [browser, 1440, "light"],
    [browser, 1440, "dark"],
    [wk, 390, "light"],
    [wk, 390, "dark"],
  ];
  for (const [n, ancho, tema] of series) await pendiente(n, ancho, tema);
  for (const [n, ancho, tema] of series) await cerrada(n, ancho, tema);
  await wk.close();
});
