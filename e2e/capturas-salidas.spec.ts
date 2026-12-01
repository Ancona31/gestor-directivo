import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { estudioFicticio, pacienteEn } from "./apoyo/salidas";

/**
 * Capturas de los embudos de salida (docs/capturas/f1-salidas/) y comparaciones lado a lado con
 * la maqueta aprobada. Solo con CAPTURAS_SALIDAS=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_SALIDAS, "Solo con CAPTURAS_SALIDAS=1");
test.setTimeout(300_000);
const DIR = resolve("docs/capturas/f1-salidas");
mkdirSync(DIR, { recursive: true });
const MAQUETA = `file://${resolve("docs/maquetas/embudos-salida.html")}`;

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
async function foto(page: Page, n: string) {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${DIR}/${n}.jpg`, type: "jpeg", quality: 72 });
}

for (const [ancho, alto, tema] of [
  [390, 844, "light"],
  [390, 844, "dark"],
  [1440, 900, "light"],
] as const) {
  test(`capturas ${ancho} ${tema}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: ancho === 390 ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const n = (x: string) => `${ancho}-${tema === "light" ? "claro" : "oscuro"}-${x}`;
    const s = await sembrarCensoIngreso();
    const operado = await pacienteEn(s, {
      nombre: "Paciente Prueba Operado",
      cama: "301-A",
      operado: { sangradoMl: 180, procedimiento: "Osteosíntesis de radio distal con placa" },
    });
    const cadera = await pacienteEn(s, {
      nombre: "Paciente Prueba Cadera",
      cie10: "S72.0",
      complemento: "Fractura de cuello femoral izquierdo",
      cama: "302-A",
      estado: "listo_para_alta",
      pendientes: ["rx_control"],
    });
    const listo = await pacienteEn(s, {
      nombre: "Paciente Prueba Listo",
      cama: "303-A",
      estado: "listo_para_alta",
    });
    const evolucion = await pacienteEn(s, {
      nombre: "Paciente Prueba Evolución",
      cama: "304-A",
      estado: "en_evolucion",
      motivo: "Manejo médico",
    });
    // Una "radiografía" generada (cuadro gris con trazos): nada de una persona.
    const jpeg = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 900;
      c.height = 1200;
      const x = c.getContext("2d")!;
      x.fillStyle = "#111";
      x.fillRect(0, 0, 900, 1200);
      x.strokeStyle = "#cfcfcf";
      x.lineCap = "round";
      x.lineWidth = 70;
      x.beginPath();
      x.moveTo(380, 1150);
      x.lineTo(430, 300);
      x.moveTo(560, 1150);
      x.lineTo(520, 320);
      x.stroke();
      return c.toDataURL("image/jpeg", 0.8).split(",")[1];
    });
    await estudioFicticio(s, operado.estanciaId, Buffer.from(jpeg, "base64"));
    await entrarComoResidente(page, s);

    // Salida del operado.
    await page.goto(`/censo/${operado.estanciaId}/salida`);
    await expect(pregunta(page)).toHaveText("¿Cómo sale?");
    await foto(page, n("01-salida-como-sale"));
    await boton(page, /^En evolución/).click();
    await expect(pregunta(page)).toHaveText("¿Por qué sigue en evolución?");
    await foto(page, n("02-salida-motivo"));
    await boton(page, /^Complicación/).click();
    await boton(page, /^Infección de sitio quirúrgico/).click();
    await expect(pregunta(page)).toHaveText("¿Pedimos Hb posquirúrgica?");
    await foto(page, n("03-salida-hb"));
    await boton(page, /^Sí, agregar pendiente/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("04-salida-resumen"));

    // Egreso con ambulancia sugerida y un pendiente.
    await page.goto(`/censo/${cadera.estanciaId}/egreso`);
    await expect(pregunta(page)).toHaveText("¿Cómo se va?");
    await foto(page, n("10-egreso-como-se-va"));
    await boton(page, /^En ambulancia/).click();
    await expect(pregunta(page)).toHaveText("¿Ya está la ambulancia?");
    await foto(page, n("11-egreso-ambulancia"));
    await boton(page, /^Sí, ya está/).click();
    await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
    await foto(page, n("12-egreso-pendientes"));
    await boton(page, /^Ya se resolvieron/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("13-egreso-resumen"));
    await boton(page, "Egresar · Alta").click();
    await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
      "Egresado · Alta",
    );
    await page.locator("main").last().dispatchEvent("pointerdown");
    await foto(page, n("14-egreso-hecho"));

    // Defunción (tono sobrio).
    await page.goto(`/censo/${listo.estanciaId}/egreso`);
    await actual(page).getByRole("button", { name: "No es alta: cambiar tipo de egreso" }).click();
    await boton(page, /^Defunción/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("15-defuncion-resumen"));

    if (ancho === 390) {
      await page.goto(`/censo/${listo.estanciaId}/alta-demorada`);
      await expect(pregunta(page)).toHaveText("¿Por qué sigue en piso?");
      await foto(page, n("20-alta-demorada"));
      await page.goto(`/censo/${evolucion.estanciaId}/actualizar`);
      await expect(pregunta(page)).toHaveText("¿Cómo sigue hoy?");
      await foto(page, n("30-actualizar-hoy"));
      await page.goto(`/censo/${evolucion.estanciaId}/cama`);
      await expect(pregunta(page)).toHaveText("¿A qué cama?");
      await foto(page, n("40-cama"));
      // El envío pregunta primero la unidad que lo recibe (lista del jefe, 0094); su texto lo
      // cambia el renombre a «Traslados a otra unidad»: aquí solo se exige que esté el paso.
      await page.goto(`/censo/${evolucion.estanciaId}/tercer-nivel`);
      await expect(pregunta(page)).toBeVisible();
      await foto(page, n("50-tercer-nivel-unidad"));
      await page.goto(`/censo/${evolucion.estanciaId}/otro-servicio`);
      // Textos de hoy (catálogo del servicio y «Conserva su cama»), como en salidas.spec.
      await boton(page, /^Medicina interna/).click();
      await boton(page, /^Sepsis/).click();
      await boton(page, /^Conserva su cama/).click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await foto(page, n("60-otro-servicio-resumen"));
      await page.goto(`/censo/${evolucion.estanciaId}/grave`);
      await expect(pregunta(page)).toHaveText("¿Por qué está grave?");
      await foto(page, n("65-grave"));
    }

    // Entrega de guardia.
    await page.goto("/hoy/entrega");
    await expect(pregunta(page)).toHaveText(/^Ingresos de la guardia · \d+$/);
    await foto(page, n("70-entrega-portada"));
    await boton(page, "Siguiente").click();
    await expect(actual(page).locator("article")).toBeVisible();
    await foto(page, n("71-entrega-paciente"));
    await actual(page)
      .getByRole("button", { name: /^Ver estudios/ })
      .click();
    const visor = page.getByRole("dialog", { name: /^Radiografía/ });
    await expect(visor.getByRole("img")).toBeVisible();
    await foto(page, n("73-entrega-ver-imagen"));
    await visor.getByRole("button", { name: "Cerrar" }).first().click();
    await expect(visor).toHaveCount(0);
    // El último paso ya no dice «Entrega completa»: es «Guardia X entrega a Guardia Y» con
    // «Entregar guardia» (0185–0187, la cierra la guardia que entrega).
    const entregar = actual(page).getByRole("button", { name: "Entregar guardia" });
    for (let i = 0; i < 30; i++) {
      if (await entregar.isVisible()) break;
      await boton(page, "Siguiente").click();
      await page.waitForTimeout(250);
    }
    await expect(pregunta(page)).toHaveText(/entrega a/);
    await expect(entregar).toBeVisible();
    await foto(page, n("72-entrega-resumen"));
    await ctx.close();
  });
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
    const toma = () => m.screenshot({ type: "jpeg", quality: 72 });
    // El guion de la maqueta vive en una función anónima: se abre cada embudo con su propio
    // despachador de clics (data-act="go:<embudo>:<paciente>").
    const abrir = async (accion: string) => {
      await m.keyboard.press("Escape");
      await m.waitForTimeout(400);
      await m.evaluate((a) => {
        document.getElementById("captura-abrir")?.remove();
        const b = document.createElement("button");
        b.id = "captura-abrir";
        b.dataset.act = a;
        b.style.cssText = "position:fixed;left:-99px;top:0";
        document.body.append(b);
        b.click();
      }, accion);
      await m.waitForTimeout(900);
    };
    await abrir("go:salida:p16");
    const salida = await toma();
    await abrir("go:egreso:p17");
    const egreso = await toma();
    await abrir("go:entrega");
    const portada = await toma();
    await m.getByRole("button", { name: "Siguiente" }).first().click();
    await m.waitForTimeout(900);
    const voz = await toma();
    await ctx.close();
    const app = (x: string) => readFileSync(`${DIR}/${ancho}-claro-${x}.jpg`);
    const pares: [string, Buffer, Buffer][] = [
      ["salida", salida, app("01-salida-como-sale")],
      ["egreso", egreso, app("10-egreso-como-se-va")],
      ["entrega-portada", portada, app("70-entrega-portada")],
      ["entrega-paciente", voz, app("71-entrega-paciente")],
    ];
    const c = await browser.newContext({ viewport: { width: ancho * 2 + 48, height: alto + 64 } });
    const p = await c.newPage();
    for (const [nombre, izq, der] of ancho === 390
      ? pares
      : pares.slice(1, 2).concat(pares.slice(3))) {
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
