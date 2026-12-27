import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { relojEnVentanaEntrega } from "./apoyo/entrega";
import {
  entrarComoResidente,
  prepararCirugia,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo } from "./apoyo/salidas";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de la integración de la ronda de correcciones de Piso (2 dic: c1 censo, c2 ingreso, c3
 * entrega, c4 configuración y navegación) con la demo de datos ficticios sembrada en un Supabase
 * LOCAL (`scripts/demo.sh simular` + `sembrar`). 390 px (iPhone 15) y 1280 px, modo claro, en
 * Chromium. La Hb posquirúrgica se captura en un servicio de prueba propio (la demo no trae una
 * cirugía externa ya realizada para el ingreso posquirúrgico). Solo con CAPTURAS_INTEGRACION=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_INTEGRACION,
  "Solo con CAPTURAS_INTEGRACION=1 y la demo sembrada",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/integracion-correcciones-piso");
const MEDICO = "Dr. Ernesto Baeza Novelo";
const ANCHOS = [390, 1280] as const;

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' order by s.creado_en limit 1`,
  );
}

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function foto(page: Page, ancho: number, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${ancho}-${nombre}.png`, fullPage: completa });
}

const embudo = (page: Page) => page.getByRole("dialog").first();
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

/** Las pestañas del censo son radios dentro de su etiqueta: se toca la etiqueta visible. */
function pestana(page: Page, nombre: "Oficial" | "Mi vista") {
  return page
    .locator("label:visible")
    .filter({ hasText: new RegExp(`^${nombre}$`) })
    .click();
}

for (const ancho of ANCHOS) {
  test(`censo, ficha e ingreso con la demo · ${ancho}`, async ({ browser }) => {
    const servicio = servicioDemo();
    psql(`update public.vistas_de_censo set vista = null, pestana = 'oficial'
           where servicio_id = '${servicio}'`);
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(`/e/${await crearEnlacePersona(servicio, MEDICO)}`);
    await page.waitForURL(/\/(hoy|inicio)$/);
    await page.goto("/censo");
    await page.getByRole("radio", { name: "Oficial" }).first().waitFor({ state: "attached" });
    if (ancho >= 600) {
      await esperarHidratacion(page.getByRole("button", { name: "Columnas", exact: true }));
    }
    await foto(page, ancho, "01-censo-oficial");

    await pestana(page, "Mi vista");
    if (ancho < 600) {
      await page.getByRole("button", { name: /^Filtros/ }).click();
      await page.getByRole("button", { name: "Días", exact: true }).click();
      await page.getByLabel("Más de").first().fill("7");
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("button", { name: /Filtrar y ordenar Médico tratante/ }).click();
      const menu = page.getByRole("dialog", { name: /Filtrar y ordenar: Médico tratante/ });
      await menu.getByRole("checkbox", { name: "Todos" }).uncheck();
      await menu.getByRole("checkbox").nth(1).check();
      await page.keyboard.press("Escape");
    }
    await page.locator("[data-aviso-filtro]:visible").first().waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await foto(page, ancho, "02-censo-mi-vista-filtro");

    // Ficha de un paciente de la demo con «Agregar pendiente» a la vista.
    const estancia = psql(`select e.id from public.estancias e
        join public.pacientes p on p.id = e.paciente_id
        where e.servicio_id = '${servicio}' and e.egreso_en is null and e.invalidada_en is null
          and p.nombre_completo not ilike '%prueba%'
        order by e.ingreso_en desc limit 1`);
    await page.goto(`/censo?paciente=${estancia}`);
    const agregar = page.getByRole("button", { name: "Agregar pendiente" }).first();
    await expect(agregar).toBeVisible();
    await foto(page, ancho, "03-ficha-agregar-pendiente");

    // Ingreso por urgencias hasta el paso de la cama.
    await page.goto("/censo/ingresar?via=urgencias");
    await page.waitForLoadState("load");
    await embudo(page).getByLabel("NSS").fill("1234567890");
    await opcion(page, "Continuar").click();
    await embudo(page).getByLabel("Agregado").fill("1M1960OR");
    await opcion(page, "Continuar").click();
    await page.getByLabel("Nombre completo").fill("Paciente Ficticio Integración");
    await opcion(page, "Continuar").click();
    await opcion(page, /Fractura de la epífisis inferior del radio/).click();
    await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
    await opcion(page, "Continuar").click();
    // Con la configuración de la demo, el lado se pregunta antes de la cama.
    await expect(pregunta(page)).toHaveText(/¿De qué lado\?|¿En qué cama queda\?/);
    if ((await pregunta(page).textContent())?.includes("lado")) {
      await opcion(page, /^Izquierd/).click();
    }
    await estudioDeImagen(page);
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
    await foto(page, ancho, "04-ingreso-paso-de-cama");
    await ctx.close();
  });

  test(`paso de cama con camas libres · ${ancho}`, async ({ browser }) => {
    // La demo llena todas las camas: en un servicio de prueba con dos libres del catálogo.
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["101", "102"]);
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto("/censo/ingresar?via=urgencias");
    await page.waitForLoadState("load");
    await embudo(page).getByLabel("NSS").fill("1234567891");
    await opcion(page, "Continuar").click();
    await embudo(page).getByLabel("Agregado").fill("1M1960OR");
    await opcion(page, "Continuar").click();
    await page.getByLabel("Nombre completo").fill("Paciente Ficticio Cama Libre");
    await opcion(page, "Continuar").click();
    await opcion(page, /Fractura de la epífisis inferior del radio/).click();
    await embudo(page)
      .getByLabel("Complemento diagnóstico")
      .fill("Fractura de radio distal izquierdo");
    await opcion(page, "Continuar").click();
    await estudioDeImagen(page);
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
    await expect(actual(page).locator('[data-cama="101"]')).toBeVisible();
    await foto(page, ancho, "04b-ingreso-paso-de-cama-con-libres");
    await ctx.close();
  });

  test(`Hb posquirúrgica · ${ancho}`, async ({ browser }) => {
    const s = await sembrarCensoIngreso();
    const cx = await prepararCirugia(s);
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto("/censo/ingresar?via=posquirurgico");
    await page.waitForLoadState("load");
    await opcion(page, new RegExp(cx.nombre)).click();
    await estudioDeImagen(page);
    await estudioDeImagen(page, "en_espera", "resultado");
    await embudo(page).locator('[data-cama="305-A"]').click();
    await expect(pregunta(page)).toHaveText("¿Fue cirugía mayor?");
    await opcion(page, /Sí, cirugía mayor/).click();
    await expect(pregunta(page)).toHaveText("Hemoglobina posquirúrgica");
    await foto(page, ancho, "05-hb-posquirurgica");
    await ctx.close();
  });

  test(`entrega de guardia con la demo · ${ancho}`, async ({ browser }) => {
    const servicio = servicioDemo();
    const residente =
      psql(`select p.nombre_completo from app.relevo_para('${servicio}', null, now()) r
        join public.guardia_asignaciones a on a.guardia_id = r.entrega and a.anulado_en is null and a.hasta is null
        join public.personal p on p.id = a.residente_id and p.activo
       order by p.nombre_completo limit 1`);
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    await relojEnVentanaEntrega(page, servicio);
    await page.goto(`/e/${await crearEnlacePersona(servicio, residente)}`);
    await page.waitForURL(/\/hoy$/);
    await page.goto("/hoy/entrega");
    await pregunta(page).waitFor();
    await opcion(page, "Siguiente").click();
    await actual(page).locator("[data-tarjeta-entrega]").first().waitFor();
    await foto(page, ancho, "06-entrega-tarjeta");
    for (let i = 0; i < 120; i++) {
      const t = (await pregunta(page).textContent()) ?? "";
      if (/^Pendientes · \d+$/.test(t)) break;
      await opcion(page, "Siguiente").click();
      await page.waitForTimeout(120);
    }
    await foto(page, ancho, "07-entrega-concentrado");
    await opcion(page, "Siguiente").click();
    await expect(pregunta(page)).toHaveText(/ entrega a Guardia /);
    await actual(page).locator("[data-franja-guardias] button").first().click();
    await page.waitForTimeout(500);
    await foto(page, ancho, "08-entrega-franja-de-guardias");
    await ctx.close();
  });

  test(`jefe: Residentes, tablero con altas y pantalla interior · ${ancho}`, async ({
    browser,
  }) => {
    const servicio = servicioDemo();
    psql(`update public.personal set requiere_segundo_factor = false
           where servicio_id = '${servicio}' and tipo = 'jefe'`);
    const sinLeer = Number(
      psql(`select count(*) from public.notificaciones n
             where n.servicio_id = '${servicio}' and n.tipo = 'egreso_alta' and n.leida_en is null`) ||
        "0",
    );
    if (!sinLeer) {
      psql(`select app.fn_notificar('${servicio}', 'egreso_alta', 'info',
              'Alta del paciente de la cama 12', 'egreso_alta:integracion:${ancho}',
              'Egresó por alta (demo ficticia).', null, 'estancia', null)`);
    }
    const ctx = await contexto(browser, ancho);
    const page = await entrarJefeSemilla(ctx, servicio);
    await page.goto("/jefatura/residentes");
    await foto(page, ancho, "09-residentes", true);
    await page.goto("/jefatura");
    // «Pide tu decisión»: el renglón de las altas recientes, con su panel abierto.
    await page
      .locator("[data-decision='altas']:visible")
      .getByRole("button", { name: /Enterado/ })
      .click();
    await page.locator("[data-panel-decision='altas']").waitFor();
    await foto(page, ancho, "10-tablero-altas-recientes", true);
    // Interior: un destino de Configuración. A 390 lleva «‹ Configuración»; a 1280 no (la barra
    // lateral ya lo lista): se comprueba que no se duplique ni tape el encabezado.
    await page.goto("/configuracion/personas/residentes/guardias");
    await foto(page, ancho, "11-pantalla-interior-con-atras");
    await ctx.close();
  });
}
