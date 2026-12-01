import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, webkit, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * f1-fuera-cama con la demo de staging sembrada en un Supabase LOCAL «estilo staging»
 * (`scripts/demo.sh simular` + `scripts/demo.sh sembrar`): el tablero del jefe con los dos números
 * de ocupación y los que esperan cama, el censo con «En espera de cama», la ficha de una cadera
 * que pasó el umbral (contador y reloj desde la llegada), la de una llegada aproximada y la hoja
 * impresa del censo con su grupo. 1440 px en Chromium y 390 px en WebKit (iPhone 15), claro y
 * oscuro. Solo con CAPTURAS_FUERA_CAMA_DEMO=1. Datos ficticios.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_FUERA_CAMA_DEMO,
  "Solo con CAPTURAS_FUERA_CAMA_DEMO=1 y la demo sembrada",
);
test.setTimeout(900_000);

const RAIZ = resolve("docs/capturas/f1-fuera-cama");
const MEDICO = "Dr. Ernesto Baeza Novelo";
const CADERA = "Leticia Balam Noh"; // 11 h en Pasillo 1 (más de 8 h), fractura de cuello femoral
const APROXIMADA = "Bernardo Caamal Yam"; // varios días en Camilla 4, llegada desconocida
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
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${RAIZ}/${nombre}.jpg`, type: "jpeg", quality: 78 });
}

const estanciaDe = (nombre: string) =>
  psql(`select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
         where p.nombre_completo = '${nombre.replace(/'/g, "")}' and e.egreso_en is null
           and e.invalidada_en is null limit 1`);

async function serie(navegador: Browser, ancho: number, tema: Tema, servicio: string) {
  const s = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
  const ctx = await contexto(navegador, ancho, tema);
  const jefe = await entrarJefeSemilla(ctx, servicio);
  await jefe.goto("/jefatura");
  const ocupacion = jefe.locator("[data-carga-real]:visible").first();
  await ocupacion.waitFor({ timeout: 60_000 });
  await ocupacion.scrollIntoViewIfNeeded();
  await foto(jefe, `${s}-11-tablero-dos-numeros`);
  await ctx.close();

  const ctxMedico = await contexto(navegador, ancho, tema);
  const medico = await ctxMedico.newPage();
  await medico.goto(`/e/${await crearEnlacePersona(servicio, MEDICO)}`);
  await medico.waitForURL(/\/hoy$/);
  await medico.goto("/censo");
  // Teléfono: el grupo «En espera de cama»; escritorio: la tabla con su celda de espera.
  const grupo = medico.locator("[data-espera-cama]:visible, [data-celda-espera]:visible").first();
  await grupo.waitFor({ timeout: 60_000 });
  if (ancho < 600) await grupo.scrollIntoViewIfNeeded();
  await foto(medico, `${s}-12-censo-en-espera-de-cama`);
  await medico.goto(`/censo?paciente=${estanciaDe(CADERA)}`);
  await medico.locator("[data-tarjeta-espera]:visible").waitFor({ timeout: 60_000 });
  await foto(medico, `${s}-13-ficha-urgencias-pasado-el-umbral`);
  await medico.goto(`/censo?paciente=${estanciaDe(APROXIMADA)}`);
  await medico.locator("[data-tarjeta-espera]:visible").waitFor({ timeout: 60_000 });
  await foto(medico, `${s}-14-ficha-llegada-aproximada`);
  if (ancho === 1440 && tema === "light") {
    // La hoja impresa (el PDF de la sesión) a PNG por hoja.
    const pdf = await (await medico.request.get("/api/censo/impreso")).body();
    for (const f of readdirSync(RAIZ).filter((x) => x.startsWith("impreso-")))
      rmSync(`${RAIZ}/${f}`);
    writeFileSync(`${RAIZ}/impreso-censo.pdf`, pdf);
    execFileSync("pdftoppm", [
      "-r",
      "110",
      "-png",
      `${RAIZ}/impreso-censo.pdf`,
      `${RAIZ}/impreso-censo`,
    ]);
    rmSync(`${RAIZ}/impreso-censo.pdf`);
  }
  await ctxMedico.close();
}

test("capturas de f1-fuera-cama con la demo", async ({ browser }) => {
  const servicio = psql("select id from public.servicios");
  // Solo en el Supabase local: el jefe de la instalación simulada entra sin passkey.
  psql(`update public.personal set requiere_segundo_factor = false where tipo = 'jefe'`);
  for (const tema of ["light", "dark"] as Tema[]) await serie(browser, 1440, tema, servicio);
  const wk = await webkit.launch({ executablePath: process.env.CI ? undefined : WEBKIT_LOCAL });
  for (const tema of ["light", "dark"] as Tema[]) await serie(wk, 390, tema, servicio);
  await wk.close();
});
