import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { esperarHidratacion } from "./apoyo/reposo";

/**
 * De las ausencias ajenas solo «ausente» (f1-ausencias-sin-motivo, 0270): la misma guardia vista
 * por un residente de la otra guardia y por el jefe. El residente de la Guardia A está de
 * vacaciones: el otro residente lee «ausente» (Hoy en el piso) y «Ausente» (entrega); el jefe lee
 * «vacaciones» (tablero) y «Falta · Vacaciones» (entrega). 1440 px en Chromium y 390 px en WebKit
 * (iPhone 15). Solo con CAPTURAS_AUSENCIAS=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_AUSENCIAS,
  "Solo con CAPTURAS_AUSENCIAS=1 y el Supabase local",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/f1-ausencias-sin-motivo");
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${RAIZ}/${nombre}.jpg`, type: "jpeg", quality: 78 });
}

async function hastaElFinal(page: Page) {
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  await esperarHidratacion(actual.getByRole("button", { name: "Siguiente" }).first());
  for (let i = 0; i < 40; i++) {
    const t = (await actual.locator("[data-pregunta]").textContent()) ?? "";
    if (/ entrega a Guardia |^Faltan las guardias$/.test(t)) break;
    await actual.getByRole("button", { name: "Siguiente" }).first().click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(400);
  return actual;
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

test("la misma guardia: el residente lee «ausente»; el jefe, el motivo", async ({ browser }) => {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const residenteB = `Residente Guardia B ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: residenteB, grado: "R4", guardia: "B" }],
  });
  const id = await idDe(j.servicioId, j.residente);
  psql(`insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
        select unidad_id, servicio_id, id, 'vacaciones', app.dia_de_guardia(now()) - 1,
               app.dia_de_guardia(now()) + 3
          from public.personal where id = '${id}'`);
  const wk = await webkit.launch({ executablePath: WEBKIT_LOCAL });

  for (const [navegador, ancho] of [
    [browser, 1440],
    [wk, 390],
  ] as const) {
    // Residente de la otra guardia: «ausente», sin el porqué.
    const cr = await contexto(navegador, ancho);
    const r = await cr.newPage();
    await r.goto(`/e/${await crearEnlacePersona(j.servicioId, residenteB)}`);
    await expect(r).toHaveURL(/\/hoy$/);
    // Resumen de piso (tablero, 16 dic): quien falta va en «Requiere atención», sin el motivo.
    const linea = r.locator("[data-atencion='falta']").first();
    await expect(linea).toContainText(new RegExp(`${j.residente}( \\(R\\d\\))? · ausente`));
    await expect(linea).not.toContainText("vacaciones");
    await foto(r, `${ancho}-residente-hoy`);
    await r.goto("/hoy/entrega");
    const ur = await hastaElFinal(r);
    const ausenteR = ur.locator("[data-ausente]").first();
    await expect(ausenteR).toContainText("Ausente");
    await expect(ausenteR).not.toContainText("Vacaciones");
    await foto(r, `${ancho}-residente-entrega`);
    await cr.close();

    // Jefe: el motivo.
    const cj = await contexto(navegador, ancho);
    const p = await cj.newPage();
    await entrarJefe(p, j);
    await expect(p.locator("[data-guardia-hoy='A']:visible").first()).toContainText(
      `Falta: ${j.residente} (vacaciones)`,
    );
    await foto(p, `${ancho}-jefe-tablero`);
    await p.goto("/hoy/entrega");
    const uj = await hastaElFinal(p);
    await expect(uj.locator("[data-ausente]").first()).toContainText("Falta · Vacaciones");
    await foto(p, `${ancho}-jefe-entrega`);
    await cj.close();
  }
  await wk.close();
});
