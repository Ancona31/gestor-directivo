import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba } from "./apoyo/supabase";
import {
  entrarComoResidente,
  prepararCirugia,
  prepararRecienIngresado,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";

/**
 * Capturas del embudo de ingreso (docs/capturas/f1-ingreso/) y comparaciones lado a lado con la
 * maqueta aprobada. No corre en la batería normal: CAPTURAS_INGRESO=1 npm run e2e -- capturas-ingreso
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_INGRESO,
  "Solo con CAPTURAS_INGRESO=1 y Supabase local",
);
test.setTimeout(240_000);

const DIR = resolve("docs/capturas/f1-ingreso");
mkdirSync(DIR, { recursive: true });
const FIXTURES = "src/lib/cartilla/__fixtures__";
const MAQUETA = `file://${resolve("docs/maquetas/embudos-ingreso.html")}`;

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

async function quieto(page: Page) {
  await page.waitForTimeout(650);
}
async function foto(page: Page, nombre: string) {
  await quieto(page);
  await page.screenshot({ path: `${DIR}/${nombre}.jpg`, type: "jpeg", quality: 72 });
}

for (const [ancho, alto, etiqueta] of [
  [390, 844, "390"],
  [1440, 900, "1440"],
] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`capturas ${etiqueta} ${tema}`, async ({ browser }) => {
      const contexto = await browser.newContext({
        viewport: { width: ancho, height: alto },
        deviceScaleFactor: ancho === 390 ? 2 : 1,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await contexto.newPage();
      const t = tema === "light" ? "claro" : "oscuro";
      const n = (x: string) => `${etiqueta}-${t}-${x}`;
      const completo = ancho === 390 && tema === "light";
      const s = await sembrarCensoIngreso();
      const cx = await prepararCirugia(s);
      const { estanciaId } = await prepararRecienIngresado(s);
      await entrarComoResidente(page, s);

      // Urgencias: vía, foto, revisar, diagnóstico, resumen
      await page.goto("/censo/ingresar");
      await expect(page.getByRole("heading", { name: "Ingresar paciente" })).toBeVisible();
      await foto(page, n("00-via"));
      await page.getByRole("button", { name: /^Urgencias/ }).click();
      await expect(pregunta(page)).toHaveText("Número de seguridad social");
      if (completo || ancho === 1440) await foto(page, n("01-urg-foto"));
      const elegir = page.waitForEvent("filechooser");
      await boton(page, /Tomar foto de la cartilla/).click();
      await (await elegir).setFiles(`${FIXTURES}/cartilla-p1-limpia.jpg`);
      await expect(pregunta(page)).toHaveText("Revisa lo que se leyó", { timeout: 30_000 });
      if (completo || tema === "dark") await foto(page, n("02-urg-revisar"));
      await boton(page, "Sí, están correctos").click();
      await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
      if (completo) await foto(page, n("03-urg-dx"));
      await boton(page, /Fractura del cuello del fémur/).click();
      await page
        .getByRole("dialog")
        .getByLabel("Complemento diagnóstico")
        .fill("Fractura subcapital de cadera");
      await boton(page, "Continuar").click();
      if (completo) await foto(page, n("03b-urg-complemento"));
      await boton(page, /Derecho/).click();
      await estudioDeImagen(page);
      await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
      if (completo) await foto(page, n("04-urg-cama"));
      // Glucosa > 190: bloque rojo una vez (camino largo: protocolo y laboratorios)
      await boton(page, /^Espera cama en urgencias/).click();
      await boton(page, /^Acaba de llegar/).click();
      await boton(page, /Diabetes/).click();
      await boton(page, "Listo").click();
      await boton(page, /Sin alergias conocidas/).click();
      await boton(page, /No toma/).click();
      await expect(pregunta(page)).toHaveText("¿Requiere protocolo prequirúrgico?");
      if (completo) await foto(page, n("05-urg-protocolo"));
      await boton(page, /^Sí, se va a operar/).click();
      // Queda para cirugía: «¿Requiere material de osteosíntesis?» Sí / No (0968).
      await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
      await boton(page, /^No requiere material/).click();
      // Batería (30-nov): fecha de un toque y los renglones en una pantalla.
      await actual(page).getByRole("radio", { name: "Hoy", exact: true }).click();
      await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
      await page.keyboard.type("9.4");
      await page.waitForTimeout(900);
      if (completo || ancho === 1440) await foto(page, n("06-urg-hb-baja"));
      for (const k of ["Enter", "Enter", "Enter"]) await page.keyboard.press(k);
      await page.keyboard.type("245");
      await expect(actual(page).locator("[data-riesgo]")).toBeVisible();
      if (completo || tema === "dark") await foto(page, n("07-urg-glucosa-riesgo"));
      await page.keyboard.press("Enter");
      await expect(pregunta(page)).toHaveText(/estudios/, { timeout: 5_000 });
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /Ir al resumen/ })
        .click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await foto(page, n("08-urg-resumen"));
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Cerrar y guardar borrador" })
        .click();
      await expect(page.getByRole("button", { name: "Retomar" })).toBeVisible();
      if (completo) await foto(page, n("09-borrador"));

      if (completo || ancho === 1440) {
        // Posquirúrgico: lista de cirugías con suplencia y Hb posquirúrgica < 8
        await page.goto("/censo/ingresar?via=posquirurgico");
        await expect(pregunta(page)).toHaveText("¿De qué cirugía viene?");
        await foto(page, n("10-posqx-cirugia"));
        await boton(page, new RegExp(cx.nombre)).click();
        await estudioDeImagen(page);
        await estudioDeImagen(page, "en_espera", "resultado");
        await boton(page, /^Espera cama en urgencias/).click();
        await boton(page, /^Acaba de llegar/).click();
        await boton(page, /Sí, cirugía mayor/).click();
        await expect(pregunta(page)).toHaveText("Hemoglobina posquirúrgica");
        await actual(page).getByRole("button", { name: "Ya tiene resultados" }).click();
        await actual(page).getByRole("radio", { name: "Hoy", exact: true }).click();
        await page.keyboard.type("7.6");
        await expect(actual(page).locator("[data-riesgo]")).toBeVisible();
        if (completo) await foto(page, n("11-posqx-transfusion"));
        await page.keyboard.press("Enter");
        await expect(pregunta(page)).toHaveText("¿Pidieron algún laboratorio especial?");
        await boton(page, /^Ninguno/).click();
        await boton(page, /^En evolución/).click();
        await boton(page, /Complicación posquirúrgica/).click();
        await expect(pregunta(page)).toHaveText("Revisa y confirma");
        await foto(page, n("12-posqx-resumen"));
      }
      if (completo) {
        // De otro servicio: cama escrita
        await page.goto("/censo/ingresar?via=otro_servicio");
        await page.getByRole("dialog").getByLabel("NSS").fill("9912345678");
        await boton(page, "Continuar").click();
        await page.getByRole("dialog").getByLabel("Agregado").fill("1M1970OR");
        await boton(page, "Continuar").click();
        await page.getByLabel("Nombre completo").fill("Paciente Prueba Otro");
        await boton(page, "Continuar").click();
        await boton(page, /Fractura de la diáfisis de la tibia/).click();
        await page
          .getByRole("dialog")
          .getByLabel("Complemento diagnóstico")
          .fill("Fractura de diáfisis tibial");
        await boton(page, "Continuar").click();
        await boton(page, /Izquierdo/).click();
        await estudioDeImagen(page);
        await boton(page, /Medicina Interna/).click();
        await page.getByRole("dialog").getByLabel("Cama del otro servicio").fill("214-B");
        await foto(page, n("20-otro-cama-escrita"));
        // Completar protocolo y aterrizaje
        await page.goto(`/censo/${estanciaId}/protocolo`);
        await expect(pregunta(page)).toHaveText(/^Faltan/);
        await foto(page, n("30-protocolo-faltan"));
        for (let i = 0; i < 5; i++) {
          await boton(page, /^Aún no/).click();
          await page.waitForTimeout(450);
        }
        await expect(pregunta(page)).toHaveText("Revisa y guarda");
        await foto(page, n("31-protocolo-resumen"));
        await boton(page, "Guardar protocolo").click();
        await expect(page).toHaveURL(/\/censo\?paciente=[0-9a-f-]{36}$/, { timeout: 15_000 });
        await foto(page, n("32-censo-tras-guardar"));
      }
      await contexto.close();
    });
  }
}

/** Maqueta y app en las mismas pantallas, lado a lado (390 claro y 1440 claro). */
test("comparaciones con la maqueta", async ({ browser }) => {
  for (const [ancho, alto] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      colorScheme: "light",
    });
    const m = await ctx.newPage();
    await m.goto(MAQUETA);
    await m.addStyleTag({ content: "#meter{display:none!important}" });
    await m.click("#btn-plus");
    await m.waitForTimeout(700);
    const maquetaVia = await m.screenshot({ type: "jpeg", quality: 72 });
    await m.click("#via-urg");
    await m.waitForTimeout(900);
    const maquetaFoto = await m.screenshot({ type: "jpeg", quality: 72 });
    await m.click("#o-foto-foto");
    await m.waitForTimeout(1900);
    await m.click("#f-ok");
    await m.waitForTimeout(700);
    await m.click("#o-dx-s72-0");
    await m.waitForTimeout(700);
    await m.click("#o-lado-derecho");
    await m.waitForTimeout(700);
    await m.click("#f-skip");
    await m.waitForTimeout(900);
    const maquetaResumen = await m.screenshot({ type: "jpeg", quality: 72 });
    await ctx.close();
    const app = (x: string) => readFileSync(`${DIR}/${ancho}-claro-${x}.jpg`);
    const pares: [string, Buffer, Buffer][] = [
      ["via", maquetaVia, app("00-via")],
      ["foto", maquetaFoto, app("01-urg-foto")],
      ["resumen", maquetaResumen, app("08-urg-resumen")],
    ];
    const c = await browser.newContext({ viewport: { width: ancho * 2 + 48, height: alto + 64 } });
    const p = await c.newPage();
    for (const [nombre, izq, der] of ancho === 390
      ? pares
      : pares.slice(0, 1).concat(pares.slice(2))) {
      const src = (b: Buffer) => `data:image/jpeg;base64,${b.toString("base64")}`;
      await p.setContent(
        `<body style="margin:0;background:#888;font:600 14px -apple-system,system-ui;color:#fff;display:flex;gap:16px;padding:16px">
          <figure style="margin:0"><figcaption>Maqueta aprobada</figcaption><img src="${src(izq)}" style="width:${ancho}px;display:block;margin-top:6px"></figure>
          <figure style="margin:0"><figcaption>App real</figcaption><img src="${src(der)}" style="width:${ancho}px;display:block;margin-top:6px"></figure></body>`,
      );
      await p.screenshot({
        path: `${DIR}/comparacion-${ancho}-${nombre}.jpg`,
        type: "jpeg",
        quality: 70,
        fullPage: true,
      });
    }
    await c.close();
  }
});
