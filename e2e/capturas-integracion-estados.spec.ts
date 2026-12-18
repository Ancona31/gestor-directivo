import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Integración de «Estados automáticos» (l1) con «Pendientes con ciclo» (i1), «Espera cama» (k1) y
 * «Censo impreso centrado» (j1), con la demo de staging sembrada en un Supabase LOCAL «estilo
 * staging» (`scripts/demo.sh simular` + `scripts/demo.sh sembrar`). 390 y 1280 px, Chromium, claro
 * (con PW_CHROMIUM=/opt/pw-browsers/chromium, el completo, el modal muestra la vista previa y el aviso).
 * Solo con CAPTURAS_INTEG_ESTADOS=1. Datos ficticios.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_INTEG_ESTADOS,
  "Solo con CAPTURAS_INTEG_ESTADOS=1 y la demo sembrada",
);
test.setTimeout(300_000);

const RAIZ = resolve("docs/capturas/integracion-estados");

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

/** Una estancia de la demo que cumpla la condición (SQL fijo de esta prueba, sin datos de fuera). */
const estancia = (donde: string) =>
  psql(`select e.id from public.estancias e
         where e.egreso_en is null and e.invalidada_en is null and ${donde}
         order by e.ingreso_en limit 1`);
const PROTOCOLO_ABIERTO = `exists (select from public.pendientes p where p.estancia_id = e.id
  and p.estado = 'abierto' and p.tipo in ('labs_prequirurgicos','labs_tomados','ecg','rx_lesion','rx_torax','vpo','vpa','tomar_tsh'))`;
const ESPERA = `exists (select from public.esperas_de_cama w where w.estancia_id = e.id and w.hasta is null)`;

/** El aviso de prioritarios del jefe (h1) se cierra una vez: queda visto para esa persona. */
async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible({ timeout: 3000 }).catch(() => false)) {
    await enterado.click();
    await enterado.waitFor({ state: "hidden" });
  }
}

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    isMobile: telefono,
    hasTouch: telefono,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

test("capturas de la integración de estados con la demo", async ({ browser }) => {
  const servicio = psql("select id from public.servicios");
  psql(`update public.personal set requiere_segundo_factor = false where tipo = 'jefe'`);
  const residente = psql(`select nombre_completo from public.personal
                           where servicio_id = '${servicio}' and tipo = 'residente' and activo
                           order by nombre_completo limit 1`);
  const conProtocolo = estancia(
    `e.estado = 'recien_ingresado' and e.ingreso_en <= now() - interval '12 hours' and e.cama is not null
     and ${PROTOCOLO_ABIERTO} and not ${ESPERA}`,
  );
  const enEspera = estancia(
    `e.estado = 'recien_ingresado' and e.ingreso_en <= now() - interval '12 hours' and ${PROTOCOLO_ABIERTO} and ${ESPERA}`,
  );
  if (!conProtocolo || !enEspera) throw new Error("La demo no trae los pacientes esperados");

  for (const ancho of [390, 1280]) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(servicio, residente)}`);
    await page.waitForURL(/\/(hoy|inicio)$/);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1500);
    await sinAviso(page);

    // 1. Censo con los estados (recién ingresado, completar protocolo, listo para programar,
    //    alta demorada). Página completa para ver todos los grupos.
    await page.goto("/censo");
    await sinAviso(page);
    await page.getByText("Completar protocolo").filter({ visible: true }).first().waitFor();
    await foto(page, `${ancho}-01-censo-estados`, true);

    // 2. Ficha: el estado en texto (sin «Cambiar»), «Más» sin «Cambiar estado a mano» y con
    //    «Alta voluntaria».
    await page.goto(`/censo?paciente=${conProtocolo}`);
    await sinAviso(page);
    await page.locator("[data-estado-ficha]:visible").first().waitFor();
    await foto(page, `${ancho}-02-ficha-completar-protocolo`);
    await page.getByRole("button", { name: "Abrir todo" }).first().click();
    const voluntaria = page.getByRole("link", { name: /^Alta voluntaria/ }).first();
    await voluntaria.waitFor();
    await voluntaria.scrollIntoViewIfNeeded();
    await foto(page, `${ancho}-03-ficha-mas-alta-voluntaria`);
    await page.keyboard.press("Escape");

    // 3. El candado: egreso «Alta» con el protocolo abierto.
    await page.goto(`/censo/${conProtocolo}/egreso`);
    const paso = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
    await paso
      .getByRole("button", { name: /^Alta\b/ })
      .first()
      .click();
    await page
      .getByText("¿Por qué se va sin operarse?")
      .filter({ visible: true })
      .first()
      .waitFor();
    await foto(page, `${ancho}-04-candado-sin-operarse`);

    // 4. Espera cama con el protocolo incompleto: «Completar protocolo».
    await page.goto(`/censo?paciente=${enEspera}`);
    await page.locator("[data-tarjeta-espera]:visible").first().waitFor();
    await foto(page, `${ancho}-05-ficha-espera-cama-completar-protocolo`);
    await ctx.close();
  }

  // 5. El modal del impreso: papel, aviso y «Filas» (escritorio) y el PDF «como en pantalla» de
  //    «Mi vista» ordenada por cama (a PNG).
  const ctx = await contexto(browser, 1280);
  const jefe = await entrarJefeSemilla(ctx, servicio);
  await jefe.goto("/censo");
  await sinAviso(jefe);
  const boton = jefe.getByRole("button", { name: "Imprimir censo" });
  await boton.waitFor();
  await boton.click();
  const modal = jefe.getByRole("dialog");
  await modal.locator("[data-pacientes-impreso]").waitFor();
  await foto(jefe, "1280-06-modal-impreso-por-grupos");
  await modal.getByRole("radio", { name: "Como en pantalla" }).first().check({ force: true });
  await modal
    .locator("[data-ayuda-filas]")
    .getByText(/^Como en pantalla/)
    .waitFor();
  await foto(jefe, "1280-07-modal-impreso-como-en-pantalla");

  const respuesta = await jefe.request.post("/api/censo/impreso", {
    data: {
      pestana: "mi_vista",
      rapidos: { busqueda: "", segmento: "todos", estado: null, medico: null },
      vista: { ordenFilas: { clave: "cama", direccion: "asc" } },
      opciones: { filas: "pantalla" },
    },
  });
  const pdf = await respuesta.body();
  for (const [nombre, datos] of [
    ["pdf-como-en-pantalla-por-cama", pdf],
    [
      "pdf-por-grupos",
      await (
        await jefe.request.post("/api/censo/impreso", {
          data: {
            pestana: "oficial",
            rapidos: { busqueda: "", segmento: "todos", estado: null, medico: null },
            opciones: { filas: "grupos" },
          },
        })
      ).body(),
    ],
  ] as const) {
    writeFileSync(`${RAIZ}/${nombre}.pdf`, datos);
    execFileSync("pdftoppm", ["-r", "80", "-png", `${RAIZ}/${nombre}.pdf`, `${RAIZ}/${nombre}`]);
    rmSync(`${RAIZ}/${nombre}.pdf`);
  }
  await ctx.close();
});
