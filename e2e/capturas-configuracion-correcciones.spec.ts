import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de la ronda del 2-dic, puntos 31–34 y 36 (Configuración y navegación), con la demo
 * sembrada en un Supabase LOCAL (`scripts/demo.sh simular` + `sembrar`). 390 px (iPhone 15) y
 * 1440 px. Solo con CAPTURAS_C4=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_C4, "Solo con CAPTURAS_C4=1 y la demo sembrada");
test.setTimeout(300_000);

const RAIZ = resolve("docs/capturas/c4-configuracion-correcciones");

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

function servicioDemo() {
  return psql("select id from servicios order by creado_en limit 1");
}

test("teléfono 390 px", async ({ browser }) => {
  const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
  const ctx = await browser.newContext({
    userAgent,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const servicio = servicioDemo();
  psql(`update public.personal set requiere_segundo_factor = false
         where servicio_id = '${servicio}' and tipo = 'jefe'`);
  const page = await entrarJefeSemilla(ctx, servicio);

  await page.goto("/jefatura/residentes");
  await foto(page, "390-residentes");
  await page.goto("/jefatura/accesos");
  await foto(page, "390-accesos");
  await page.goto("/configuracion/personas/residentes/guardias");
  await foto(page, "390-guardias-boton-atras");
  await page.getByText("Registrar ausencia…").click();
  await foto(page, "390-ausencia-quien");
  const nombre = psql(
    `select nombre_completo from personal where servicio_id = '${servicio}' and tipo = 'residente'
        and activo and not exists (select 1 from ausentismos a
                                    where a.personal_id = personal.id and a.anulado_en is null)
      order by nombre_completo limit 1`,
  );
  await page.getByRole("dialog").getByText(nombre, { exact: true }).click();
  await page.waitForURL(/\/ausencia/);
  await foto(page, "390-ausencia-embudo");
  await page.getByRole("form").getByText("Vacaciones", { exact: true }).click();
  await page.getByRole("heading", { name: "¿Desde qué día?" }).waitFor();
  await page.getByRole("button", { name: /Siguiente/ }).click();
  await page.getByRole("heading", { name: "¿Hasta qué día?" }).waitFor();
  const fecha = page.getByRole("form").locator("input[type=date]");
  await fecha.fill((await fecha.getAttribute("min"))!);
  await page.getByRole("button", { name: /Revisar/ }).click();
  await foto(page, "390-ausencia-revision");
  await page.getByRole("button", { name: /Guardar ausencia/ }).click();
  await page.getByRole("heading", { name: "Ausencia guardada" }).waitFor();
  await foto(page, "390-ausencia-guardada");
  await page.getByRole("link", { name: "Volver a Guardias" }).click();
  await page.waitForURL(/\/jefatura\/guardias$/);
  await foto(page, "390-guardias-tras-ausencia");
  await page.goto("/jefatura");
  await foto(page, "390-tablero-altas", true);
  await ctx.close();
});

test("escritorio 1440 px", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrarJefeSemilla(ctx, servicioDemo());
  await page.goto("/jefatura/residentes");
  await foto(page, "1440-residentes", true);
  await page.goto("/jefatura/accesos");
  await foto(page, "1440-accesos");
  await page.goto("/jefatura");
  await foto(page, "1440-tablero-altas", true);
  await ctx.close();
});
