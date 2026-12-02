import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { cierreAbiertoEnBD, relojALas, relojEnVentanaEntrega } from "./apoyo/entrega";
import { crearEnlacePersona, dispositivoDe, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas y toques de la entrega clínica (entrevista del 2 dic, puntos 10–12) con la demo de
 * staging sembrada en un Supabase LOCAL (`scripts/demo.sh simular` + `sembrar`): fuera del
 * horario, la tarjeta de un grave, «Qué vigilar», el «Recibido» pendiente y ya dado, a 390 y
 * 1280 px. Cuenta los toques reales de la entrega de la demo (abrir → «Entregar guardia») y los
 * de antes con portadas (calculados de la misma lectura). Cierra la entrega de la demo: solo en
 * una base local. Solo con CAPTURAS_ENTREGA_E2=1. Datos ficticios.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_ENTREGA_E2,
  "Solo con CAPTURAS_ENTREGA_E2=1 y la demo sembrada",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/e2-entrega-clinica");

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.jpg`, type: "jpeg", quality: 80 });
}

const actual = (page: Page) =>
  page.getByRole("dialog").first().locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const siguiente = (page: Page) =>
  actual(page).getByRole("button", { name: "Siguiente" }).first().click();

function residenteDe(servicio: string, cual: "entrega" | "recibe") {
  return psql(`select p.nombre_completo from app.relevo_de_entrega('${servicio}', now()) r
      join public.guardia_asignaciones a on a.guardia_id = r.${cual} and a.anulado_en is null
       and a.hasta is null
      join public.personal p on p.id = a.residente_id and p.activo
     order by p.nombre_completo limit 1`);
}

async function entrar(page: Page, servicio: string, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(servicio, nombre)}`);
  await page.waitForURL(/\/(hoy|inicio)$/);
}

test("entrega clínica con la demo: capturas y toques", async ({ browser }) => {
  // La demo: el servicio con más internados.
  const servicio = psql(`select servicio_id from public.estancias where egreso_en is null
                          group by servicio_id order by count(*) desc limit 1`);
  test.skip(!cierreAbiertoEnBD(servicio), "La base está fuera del horario de la entrega");
  const entrega = residenteDe(servicio, "entrega");
  const recibe = residenteDe(servicio, "recibe");

  // Antes y después, de la misma lectura (la de la base, como la ve quien entrega).
  const c = await dispositivoDe(servicio, entrega);
  const { data } = await c.schema("app").rpc("entrega_de_guardia");
  const secciones = (
    data as unknown as {
      secciones: { clave: string; pacientes: { estancia_id: string; tambien?: string[] }[] }[];
    }
  ).secciones;
  const graves = secciones.find((x) => x.clave === "graves")?.pacientes ?? [];
  const otras = secciones.filter((x) => x.clave !== "graves");
  const fueraVacia = !otras.find((x) => x.clave === "fuera")?.pacientes.length;
  // Antes: una portada por sección (fuera solo si tenía alguien), los pacientes de cada sección
  // (los graves solo donde caían) y ningún grave suelto.
  const portadas = otras.length - (fueraVacia ? 1 : 0);
  const pacientesAntes =
    otras.reduce((n, x) => n + x.pacientes.length, 0) +
    graves.reduce((n, g) => n + (g.tambien?.length ?? 0), 0);
  const gravesQueNoSalian = graves.filter((g) => !g.tambien?.length).length;

  // ── Fuera del horario (04:30): lectura con la última entrega ─────────────────
  for (const ancho of [390, 1280]) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await relojALas(page, servicio, "04:30");
    await entrar(page, servicio, entrega);
    await page.goto("/hoy/entrega");
    await expect(actual(page).locator("[data-aviso-fuera-de-horario]")).toBeVisible({
      timeout: 30_000,
    });
    await foto(page, `${ancho}-0-fuera-de-horario`);
    await ctx.close();
  }

  // ── 390: quien entrega recorre, anota qué vigilar y cierra; se cuentan los toques ──
  const ctx = await contexto(browser, 390);
  const page = await ctx.newPage();
  await relojEnVentanaEntrega(page, servicio);
  await entrar(page, servicio, entrega);
  await page.goto("/hoy/entrega");
  const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toBeVisible({ timeout: 30_000 });
  let toques = 1; // abrir la entrega desde Hoy
  await foto(page, "390-1-tarjeta-grave");
  await tarjeta.locator("[data-vigilar-abrir]").click();
  await tarjeta.locator("[data-sugerencia-vigilar='Sangrado']").click();
  await tarjeta.locator("[data-sugerencia-vigilar='Signos vitales']").click();
  await expect(tarjeta.locator("[data-vigilar-estado='guardado']")).toBeVisible();
  await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 12");
  await tarjeta.locator("[data-vigilar-texto]").blur();
  await expect(tarjeta.locator("[data-vigilar-estado='guardado']")).toBeVisible();
  await foto(page, "390-2-que-vigilar");
  let pantallas = 1; // tarjetas de paciente vistas
  for (let i = 0; i < 120; i++) {
    const t = (await pregunta(page).textContent()) ?? "";
    if (/ entrega a Guardia /.test(t)) break;
    await siguiente(page);
    toques++;
    await page.waitForTimeout(150);
    if (await actual(page).locator("[data-tarjeta-entrega]").count()) pantallas++;
  }
  await foto(page, "390-3-revision-final");
  await actual(page).getByRole("button", { name: "Entregar guardia" }).click();
  toques++;
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  await ctx.close();
  const concentrado = 1; // la demo siempre tiene pendientes
  const antes = 1 + portadas + pacientesAntes + concentrado + 1;
  mkdirSync(RAIZ, { recursive: true });
  writeFileSync(
    `${RAIZ}/toques.json`,
    `${JSON.stringify(
      {
        despues: { toques, tarjetas: pantallas, graves: graves.length },
        antes: { toques: antes, portadas, pacientes: pacientesAntes, gravesQueNoSalian },
      },
      null,
      2,
    )}\n`,
  );

  // ── 390: la guardia que entra da el «Recibido» ──────────────────────────────
  const ctxR = await contexto(browser, 390);
  const quien = await ctxR.newPage();
  await relojEnVentanaEntrega(quien, servicio);
  await entrar(quien, servicio, recibe);
  await quien.goto("/hoy/entrega");
  const recibido = quien.locator("[data-recibido]:visible");
  await expect(recibido).toBeVisible({ timeout: 30_000 });
  await foto(quien, "390-4-recibido-pendiente");
  await recibido.click();
  await expect(quien.locator("[data-acuse-entrega='recibida']:visible").first()).toBeVisible();
  await foto(quien, "390-5-recibida");
  await ctxR.close();

  // ── 1280: la tarjeta del grave con lo que vigilar (lectura) y la revisión con el acuse ──
  const ctxE = await contexto(browser, 1280);
  const esc = await ctxE.newPage();
  await relojEnVentanaEntrega(esc, servicio);
  await entrar(esc, servicio, recibe);
  await esc.goto("/hoy/entrega");
  await expect(actual(esc).locator("[data-vigilar-lectura]")).toBeVisible({ timeout: 30_000 });
  await foto(esc, "1280-1-tarjeta-grave-que-vigilar");
  for (let i = 0; i < 120; i++) {
    const t = (await pregunta(esc).textContent()) ?? "";
    if (/ entrega a Guardia /.test(t)) break;
    await siguiente(esc);
    await esc.waitForTimeout(80);
  }
  await foto(esc, "1280-2-revision-recibida");
  await ctxE.close();
});
