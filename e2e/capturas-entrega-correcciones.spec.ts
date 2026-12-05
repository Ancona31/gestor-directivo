import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { relojEnVentanaEntrega } from "./apoyo/entrega";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  psql,
} from "./apoyo/supabase";

/**
 * Capturas de la ronda de correcciones del 2 dic (entrega de guardia, puntos 3 y 26 a 30) con la
 * demo de staging sembrada en un Supabase LOCAL (`scripts/demo.sh simular` + `sembrar`): Hoy en el
 * piso con el acceso dentro de la ventana, la tarjeta con chips y lo que tiene en la ficha, el
 * visor, el concentrado de pendientes y la revisión final con la franja plegada y desplegada.
 * 390 y 1280 px (Chromium), claro; la tarjeta también en oscuro. Solo con CAPTURAS_ENTREGA_C3=1.
 * Las imágenes son cuadros grises generados aquí: datos ficticios.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_ENTREGA_C3,
  "Solo con CAPTURAS_ENTREGA_C3=1 y la demo sembrada",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/c3-entrega-correcciones");

type Tema = "light" | "dark";

async function contexto(navegador: Browser, ancho: number, tema: Tema) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    deviceScaleFactor: 2,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.jpg`, type: "jpeg", quality: 80 });
}

/** Un JPEG gris con una línea (nada de una persona), hecho en el navegador. */
async function jpegFicticio(page: Page, texto: string): Promise<Buffer> {
  const b64 = await page.evaluate((t) => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 600;
    const x = c.getContext("2d")!;
    x.fillStyle = "#2b2b2b";
    x.fillRect(0, 0, 480, 600);
    x.strokeStyle = "#d8d8d8";
    x.lineWidth = 10;
    x.beginPath();
    x.moveTo(140, 560);
    x.lineTo(330, 60);
    x.stroke();
    x.fillStyle = "#d8d8d8";
    x.font = "24px sans-serif";
    x.fillText(t, 24, 40);
    return c.toDataURL("image/jpeg", 0.8).split(",")[1];
  }, texto);
  return Buffer.from(b64, "base64");
}

/** Un PDF de una página con una línea de texto (ficticio), escrito a mano. */
function pdfFicticio(texto: string): Buffer {
  const contenido = `BT /F1 24 Tf 72 720 Td (${texto}) Tj ET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const pos: number[] = [];
  objetos.forEach((o, i) => {
    pos.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const x of pos) pdf += `${String(x).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

async function adjuntar(
  servicio: string,
  residente: string,
  estanciaId: string,
  jpeg: Buffer,
  o: { tipo: "estudio" | "documento"; descripcion?: string; titulo?: string },
) {
  const cliente = await dispositivoDe(servicio, residente);
  const { data, error } = await cliente.schema("app").rpc("fn_reservar_adjunto", {
    p_estancia: estanciaId,
    p_tipo: o.tipo,
    p_mime: o.tipo === "estudio" ? "image/jpeg" : "application/pdf",
    p_bytes: jpeg.length,
    p_paginas: o.tipo === "estudio" ? null : 1,
    p_modalidad: o.tipo === "estudio" ? "rx" : null,
    p_descripcion: o.descripcion ?? null,
    p_titulo: o.titulo ?? null,
  } as never);
  if (error) throw new Error(`reserva: ${error.message}`);
  const r = data as unknown as { archivo_id: string; bucket: string; ruta: string };
  const b = clienteDePruebas();
  const subida = await b.storage.from(r.bucket).upload(r.ruta, jpeg, {
    contentType: o.tipo === "estudio" ? "image/jpeg" : "application/pdf",
    upsert: true,
  });
  if (subida.error) throw new Error(`subida: ${subida.error.message}`);
  const conf = await b
    .from("archivos")
    .update({
      subido_en: new Date().toISOString(),
      sha256: `\\x${createHash("sha256").update(jpeg).digest("hex")}`,
    } as never)
    .eq("id", r.archivo_id)
    .select("id");
  if (conf.error) throw new Error(`confirmar: ${conf.error.message}`);
}

const embudo = (page: Page) => page.getByRole("dialog").first();
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const siguiente = (page: Page) =>
  actual(page).getByRole("button", { name: "Siguiente" }).first().click();

async function serie(
  navegador: Browser,
  ancho: number,
  tema: Tema,
  servicio: string,
  residente: string,
) {
  const s = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
  const ctx = await contexto(navegador, ancho, tema);
  const page = await ctx.newPage();
  await relojEnVentanaEntrega(page, servicio);
  await page.goto(`/e/${await crearEnlacePersona(servicio, residente)}`);
  await page.waitForURL(/\/hoy$/);
  if (tema === "light") {
    await expect(page.locator("[data-acceso-entrega]")).toBeVisible({ timeout: 30_000 });
    await foto(page, `${s}-0-hoy-acceso-en-la-ventana`);
  }
  await page.goto("/hoy/entrega");
  await pregunta(page).waitFor();
  await siguiente(page);
  // La primera tarjeta con lo que tiene en la ficha (radiografías, fotos y documentos).
  for (let i = 0; i < 40; i++) {
    if (await actual(page).locator("[data-grupo-adjuntos]").count()) break;
    await siguiente(page);
    await page.waitForTimeout(250);
  }
  await actual(page).locator("[data-grupo-adjuntos]").first().waitFor();
  await foto(page, `${s}-1-tarjeta-con-chips`);
  if (tema === "dark") {
    await ctx.close();
    return;
  }
  await actual(page).locator("[data-grupo-adjuntos='estudios']").click();
  const visor = page.getByRole("dialog", { name: /Radiografía/ });
  await expect(visor.getByRole("img").first()).toBeVisible({ timeout: 30_000 });
  await foto(page, `${s}-2-visor-desde-la-entrega`);
  await visor.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(visor).toHaveCount(0);
  // Una tarjeta de un grave, si la hay en la entrega.
  for (let i = 0; i < 60; i++) {
    const t = (await pregunta(page).textContent()) ?? "";
    if (/^Pendientes · \d+$/.test(t) || / entrega a Guardia /.test(t)) break;
    if (await actual(page).locator("[data-chip='grave']").count()) {
      await foto(page, `${s}-1b-tarjeta-grave`);
      break;
    }
    await siguiente(page);
    await page.waitForTimeout(200);
  }
  for (let i = 0; i < 80; i++) {
    const t = (await pregunta(page).textContent()) ?? "";
    if (/^Pendientes · \d+$/.test(t)) break;
    await siguiente(page);
    await page.waitForTimeout(150);
  }
  await foto(page, `${s}-3-concentrado-de-pendientes`);
  await siguiente(page);
  await expect(pregunta(page)).toHaveText(/ entrega a Guardia /);
  await foto(page, `${s}-4-revision-final-franja-plegada`);
  await actual(page).locator("[data-franja-guardias] button").first().click();
  await page.waitForTimeout(500);
  await foto(page, `${s}-5-revision-final-franja-desplegada`);
  await actual(page).locator("[data-resumen-pendientes]").scrollIntoViewIfNeeded();
  await foto(page, `${s}-6-revision-final-pendientes`);
  await ctx.close();
}

test("capturas de la entrega (ronda del 2 dic) con la demo", async ({ browser }) => {
  const servicio = psql("select id from public.servicios order by creado_en limit 1");
  // Un residente de la guardia que entrega (la cierra): ve «Entregar guardia».
  const residente =
    psql(`select p.nombre_completo from app.relevo_para('${servicio}', null, now()) r
      join public.guardia_asignaciones a on a.guardia_id = r.entrega and a.anulado_en is null and a.hasta is null
      join public.personal p on p.id = a.residente_id and p.activo
     order by p.nombre_completo limit 1`);
  // Lo que tiene en la ficha el primero de los ingresos de la guardia (y unos más).
  const estancias = psql(`select e.id from public.estancias e
      where e.servicio_id = '${servicio}' and e.egreso_en is null and e.invalidada_en is null
      order by e.ingreso_en desc limit 6`).split("\n");
  const ya = Number(
    psql(
      `select count(*) from public.adjuntos where servicio_id = '${servicio}' and tipo = 'documento'`,
    ) || "0",
  );
  if (!ya) {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    for (const e of estancias) {
      await adjuntar(servicio, residente, e, await jpegFicticio(p, "Rx ficticia AP"), {
        tipo: "estudio",
        descripcion: "Muñeca izquierda AP",
      });
      await adjuntar(servicio, residente, e, await jpegFicticio(p, "Rx ficticia lateral"), {
        tipo: "estudio",
        descripcion: "Muñeca izquierda lateral",
      });
      await adjuntar(servicio, residente, e, pdfFicticio("Hoja ficticia de referencia"), {
        tipo: "documento",
        titulo: "Hoja de referencia",
      });
    }
    await ctx.close();
  }
  for (const ancho of [390, 1280]) await serie(browser, ancho, "light", servicio, residente);
  await serie(browser, 390, "dark", servicio, residente);
});
