import { createHash } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { pdfDeJpegs } from "../src/lib/archivos/pdf-fotos";
import { dedosEn, puntoDe } from "./apoyo/dedos";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { abrirBloque } from "./apoyo/tarjeta";

// El lector de PDF (pedido 91; maqueta aprobada el 26 dic) sobre documentos del paciente guardados en
// el Storage del Supabase local. Todo es inventado: hojas dibujadas aquí.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });

type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;
const PACIENTE = "Paciente Prueba Lector";
const CAPTURAS = process.env.CAPTURAS;

/** Hojas numeradas en JPEG; con `ruido`, pesadas como las de un escáner. */
async function hojas(page: Page, formas: readonly ("v" | "h")[], ruido = 0): Promise<Buffer[]> {
  const b64 = await page.evaluate(
    ({ formas, ruido }) =>
      formas.map((f, i) => {
        const c = document.createElement("canvas");
        [c.width, c.height] = f === "v" ? [1224, 1584] : [1584, 1224];
        const g = c.getContext("2d")!;
        g.fillStyle = "#fbf8ef";
        g.fillRect(0, 0, c.width, c.height);
        if (ruido) {
          const d = g.getImageData(0, 0, c.width, c.height);
          for (let p = 0; p < d.data.length; p += 4) d.data[p + 1] -= Math.random() * ruido;
          g.putImageData(d, 0, 0);
        }
        g.fillStyle = "#111";
        g.font = "bold 60px sans-serif";
        g.fillText(`Hoja de prueba ${i + 1}`, 90, 140);
        g.font = "28px sans-serif";
        for (let k = 0; k < 30; k++)
          g.fillText(`${k + 1}. Texto inventado para probar la lectura.`, 90, 220 + k * 34);
        return c.toDataURL("image/jpeg", 0.9).split(",")[1];
      }),
    { formas, ruido },
  );
  return b64.map((b) => Buffer.from(b, "base64"));
}
const pdfDe = (h: Buffer[]) => Buffer.from(pdfDeJpegs(h.map((bytes) => ({ bytes }))));

const l = (s: string) => Buffer.from(s, "latin1");

/** Un PDF de escáner: una hoja por imagen, con los formatos que PDF.js decodifica aparte. */
function pdfDeEscaner(): Buffer {
  const imagenes = [
    { filtro: "JPXDecode", color: "DeviceRGB", bits: 8, datos: JPX },
    { filtro: "JBIG2Decode", color: "DeviceGray", bits: 1, datos: JBIG2 },
  ];
  const objetos: Buffer[] = [
    l("<< /Type /Catalog /Pages 2 0 R >>"),
    l("<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>"),
  ];
  for (const [i, m] of imagenes.entries()) {
    const n = 3 + i * 3;
    const datos = Buffer.from(m.datos, "base64");
    const dibuja = "q 612 0 0 792 0 0 cm /I Do Q";
    objetos.push(
      l(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /I ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`,
      ),
      Buffer.concat([
        l(
          `<< /Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /${m.color} /BitsPerComponent ${m.bits} /Filter /${m.filtro} /Length ${datos.length} >>\nstream\n`,
        ),
        datos,
        l("\nendstream"),
      ]),
      l(`<< /Length ${dibuja.length} >>\nstream\n${dibuja}\nendstream`),
    );
  }
  return archivoPdf(objetos);
}

/** El archivo con esos objetos, numerados desde 1; el 1 es el catálogo. */
function archivoPdf(objetos: Buffer[]): Buffer {
  let archivo = l("%PDF-1.7\n");
  const lugares: number[] = [];
  objetos.forEach((o, i) => {
    lugares.push(archivo.length);
    archivo = Buffer.concat([archivo, l(`${i + 1} 0 obj\n`), o, l("\nendobj\n")]);
  });
  const tabla = lugares.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
  return Buffer.concat([
    archivo,
    l(
      `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${tabla}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${archivo.length}\n%%EOF`,
    ),
  ]);
}
/** Un PDF sin hojas, y uno de dos al que le falta la segunda. */
const sinHojas = () =>
  archivoPdf([l("<< /Type /Catalog /Pages 2 0 R >>"), l("<< /Type /Pages /Count 0 /Kids [] >>")]);
const conHojaRota = () =>
  archivoPdf([
    l("<< /Type /Catalog /Pages 2 0 R >>"),
    l("<< /Type /Pages /Count 2 /Kids [3 0 R 9 0 R] >>"),
    l("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>"),
    l("<< /Length 26 >>\nstream\n1 0 0 rg 0 0 612 792 re f \nendstream"),
  ]);
const JPX =
  "/0//UQAvAAAAAABAAAAAQAAAAAAAAAAAAAAAQAAAAEAAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEABQQEAAH/XAATQEBISFBISFBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjT/kAAKAAAAAAAyAAH/k8+0EAHXiUPPtBAIhZ9Tz7QQCIWfU4CAgICAgICAgICAgICAgP/Z";
const JBIG2 =
  "AAAAADAAAQAAABMAAABAAAAAQAAAAAAAAAAAAQAAAAAAASYAAQAAACoAAABAAAAAQAAAAAAAAAAAAAAD//3/Av7+/v9l8KAc4j//MFkuDZp//6w=";

async function subir(d: Dispositivo, estanciaId: string, titulo: string, pdf: Buffer, n: number) {
  const { data, error } = await d.schema("app").rpc("fn_reservar_adjunto", {
    p_estancia: estanciaId,
    p_mime: "application/pdf",
    p_bytes: pdf.length,
    p_tipo: "documento",
    p_titulo: titulo,
    p_paginas: n,
  } as never);
  if (error) throw new Error(`reserva: ${error.message}`);
  const r = data as unknown as { archivo_id: string; bucket: string; ruta: string };
  const bd = clienteDePruebas();
  const s = await bd.storage
    .from(r.bucket)
    .upload(r.ruta, pdf, { contentType: "application/pdf", upsert: true });
  if (s.error) throw new Error(`subida: ${s.error.message}`);
  const c = await bd
    .from("archivos")
    .update({
      subido_en: new Date().toISOString(),
      sha256: `\\x${createHash("sha256").update(pdf).digest("hex")}`,
    } as never)
    .eq("id", r.archivo_id);
  if (c.error) throw new Error(`confirmar: ${c.error.message}`);
  return r.archivo_id;
}

async function servicio() {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: PACIENTE,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "LP-1",
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, d, estanciaId: (data as { estancia_id: string }).estancia_id };
}

async function entrar(browser: Browser, j: Jefatura, telefono: boolean, comoJefe = false) {
  const ctx = await browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    hasTouch: telefono,
    isMobile: telefono,
    deviceScaleFactor: 2,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  if (comoJefe) {
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    return { ctx, page };
  }
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  return { ctx, page };
}

async function abrirFicha(page: Page) {
  await page.goto("/censo");
  const region = page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });
  const fila = region.locator("tr[data-clave]", { hasText: PACIENTE });
  if ((page.viewportSize()?.width ?? 0) > 700)
    await fila.locator('td[data-columna="edad"]').click();
  else await page.getByText(PACIENTE).first().click();
  const ficha = page.getByRole("dialog", { name: PACIENTE, exact: true });
  await expect(ficha).toBeVisible();
  await abrirBloque(ficha, "estudios");
  return ficha;
}

const foto = async (page: Page, nombre: string) => {
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
};

/** El color del centro de una hoja ya dibujada (null mientras está en blanco). */
const colorDe = (page: Page, hoja: number, fy = 0.5) =>
  page.locator(`[data-lector-pdf] [data-hoja="${hoja}"]`).evaluate((h: HTMLElement, y) => {
    const c = h.querySelector("canvas");
    return c
      ? [
          ...c
            .getContext("2d")!
            .getImageData(c.width / 2, c.height * y, 1, 1)
            .data.slice(0, 3),
        ]
      : null;
  }, fy);

test("se lee hacia abajo, se amplía con los dedos y cierra solo el documento; PDF.js, hasta abrirlo", async ({
  browser,
  page: taller,
}) => {
  const { j, d, estanciaId } = await servicio();
  await subir(
    d,
    estanciaId,
    "Valoración de prueba",
    pdfDe(await hojas(taller, [..."vvhvvv"] as ("v" | "h")[])),
    6,
  );
  const { ctx, page } = await entrar(browser, j, true);
  const pedidos: string[] = [];
  page.on("request", (r) => pedidos.push(r.url()));
  const ficha = await abrirFicha(page);
  await page.waitForLoadState("networkidle");
  expect(pedidos.filter((u) => u.includes("/pdfjs/"))).toEqual([]);

  const abrir = ficha.getByRole("button", { name: /^Abrir Valoración de prueba/ });
  await abrir.click();
  const lector = page.getByRole("dialog", { name: "Valoración de prueba" });
  const numero = lector.locator("[data-hoja-actual]");
  await expect(numero).toHaveText("Hoja 1 de 6");
  await expect.poll(() => colorDe(page, 1)).not.toBeNull();
  expect(pedidos.some((u) => u.includes("/pdfjs/"))).toBe(true);
  const rollo = lector.locator("[data-rollo]");
  const ancho = () => rollo.evaluate((r) => r.scrollWidth - r.clientWidth);
  expect(await ancho()).toBe(0);
  await foto(page, "lector-390");

  // Con los dedos: pellizcar amplía donde están; un dedo desplaza; dos toques regresan.
  const dedos = await dedosEn(page);
  const zoom = lector.locator("[data-porcentaje-zoom]");
  await dedos.pellizcar(await puntoDe(rollo), 70, 175);
  await expect(zoom).toHaveText(/^2\d\d %$/);
  expect(await ancho()).toBeGreaterThan(300);
  await page.waitForTimeout(700);
  await foto(page, "lector-390-ampliado");
  await dedos.tocarDosVeces(await puntoDe(rollo));
  await expect(zoom).toHaveText("100 %");
  // Dos toques amplían donde se tocó: lo que estaba bajo el dedo sigue ahí.
  await page.waitForTimeout(400);
  const h1 = lector.locator('[data-hoja="1"]');
  const p = await puntoDe(h1, 0.7, 0.4);
  await dedos.tocarDosVeces(p);
  await expect(zoom).toHaveText("250 %");
  await page.waitForTimeout(400);
  const caja = (await h1.boundingBox())!;
  expect(Math.abs((p.x - caja.x) / caja.width - 0.7)).toBeLessThan(0.02);
  expect(Math.abs((p.y - caja.y) / caja.height - 0.4)).toBeLessThan(0.02);
  for (let i = 0; i < 3; i++) await lector.getByRole("button", { name: "Acercar" }).tap();
  await expect(zoom).toHaveText("400 %");
  await lector.getByRole("button", { name: "Regresar a 100 %" }).tap();
  await expect(zoom).toHaveText("100 %");

  // Hasta el final: el número sigue, y solo quedan dibujadas la que se ve y la que sigue.
  await page.waitForTimeout(400);
  for (let i = 0; i < 12; i++) {
    const q = await puntoDe(rollo, 0.5, 0.7);
    await dedos.deslizar(q, { x: q.x, y: q.y - 420 });
  }
  await expect(numero).toHaveText("Hoja 6 de 6");
  await expect.poll(() => colorDe(page, 6)).not.toBeNull();
  await expect.poll(() => lector.locator("canvas").count()).toBeLessThanOrEqual(3);
  expect(await colorDe(page, 1)).toBeNull();

  // Cerrar regresa a la ficha; volver a abrir no lo baja otra vez.
  await lector.getByRole("button", { name: "Cerrar" }).tap();
  await expect(lector).toBeHidden();
  await expect(ficha).toBeVisible();
  const antes = pedidos.filter((u) => u.includes("/storage/v1/object/sign/")).length;
  await abrir.click();
  await expect(numero).toHaveText("Hoja 1 de 6");
  expect(pedidos.filter((u) => u.includes("/storage/v1/object/sign/")).length).toBe(antes);
  await ctx.close();
});

test("en la computadora: teclas, Ctrl con la rueda, arrastrar e imprimir con su aviso", async ({
  browser,
  page: taller,
}) => {
  const { j, d, estanciaId } = await servicio();
  const [a, b] = [await hojas(taller, ["h", "h", "h"]), await hojas(taller, ["v"])];
  const censo = await subir(d, estanciaId, "Censo de prueba", pdfDe(a), 3);
  await subir(d, estanciaId, "Nota de prueba", pdfDe(b), 1);
  const { ctx, page } = await entrar(browser, j, false);
  await page.addInitScript(() => {
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      (window as unknown as { hojasImpresas: number }).hojasImpresas = document.querySelectorAll(
        "div[data-impresion-argus] img",
      ).length;
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  const ficha = await abrirFicha(page);
  await ficha.getByRole("button", { name: /^Abrir Censo de prueba/ }).click();
  const lector = page.getByRole("dialog", { name: "Censo de prueba" });
  const zoom = lector.locator("[data-porcentaje-zoom]");
  const rollo = lector.locator("[data-rollo]");
  await expect(lector.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 3");
  await expect.poll(() => colorDe(page, 1)).not.toBeNull();
  await foto(page, "lector-1280");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(300);
  await foto(page, "lector-1280-oscuro");

  await page.keyboard.press("+");
  await expect(zoom).toHaveText("150 %");
  await page.keyboard.press("0");
  await expect(zoom).toHaveText("100 %");
  await rollo.hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -200);
  await page.keyboard.up("Control");
  await expect(zoom).not.toHaveText("100 %");
  const y = () => rollo.evaluate((r) => r.scrollTop);
  const antes = await y();
  const p = await puntoDe(rollo, 0.5, 0.6);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x, p.y - 200, { steps: 5 });
  await page.mouse.up();
  expect(Math.round((await y()) - antes)).toBe(200);
  await page.keyboard.press("End");
  await expect(lector.locator("[data-hoja-actual]")).toHaveText("Hoja 3 de 3");

  // Imprimir: primero el aviso; salen todas las hojas.
  await lector.getByRole("button", { name: "Imprimir" }).click();
  const aviso = page.getByRole("alertdialog", { name: "Datos sensibles de un paciente" });
  await expect(aviso).toContainText("Quien lo imprime es responsable");
  await aviso.getByRole("button", { name: "Continuar" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { hojasImpresas: number }).hojasImpresas))
    .toBe(3);
  // En la bitácora queda «imprimir», no «compartir».
  expect(
    psql(`select string_agg(accion::text, ',') from auditoria.lecturas
           where objeto_id = '${censo}' and accion in ('imprimir', 'compartir')`),
  ).toBe("imprimir");

  // Sin red falla enseguida: lo que dice no se va con la alerta que se cierra.
  await ctx.setOffline(true);
  await lector.getByRole("button", { name: "Imprimir" }).click();
  await aviso.getByRole("button", { name: "Continuar" }).click();
  const falla = page.getByText("No hubo respuesta del servidor. Revisa la conexión.");
  await expect(falla).toBeVisible();
  await expect(aviso).toBeHidden();
  await page.waitForTimeout(1500);
  await expect(falla).toBeVisible();
  await ctx.setOffline(false);
  await expect(falla).toBeHidden();

  // Descargar, con su aviso y el nombre neutro.
  await lector.getByRole("button", { name: "Descargar" }).click();
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    aviso.getByRole("button", { name: "Continuar" }).click(),
  ]);
  expect(descarga.suggestedFilename()).toMatch(/^documento-\d{4}-\d{2}-\d{2}\.pdf$/);

  // El otro documento de la lista, y Escape cierra solo el lector.
  const otra = lector.getByRole("button", { name: /^(Siguiente|Anterior)$/ });
  await otra.and(page.locator(":not([aria-disabled])")).click();
  const nota = page.getByRole("dialog", { name: "Nota de prueba" });
  await expect(nota.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 1");
  await page.keyboard.press("Escape");
  await expect(nota).toBeHidden();
  await expect(ficha).toBeVisible();
  await ctx.close();
});

test("cerrar o pasar a otro documento cancela la impresión que se preparaba", async ({
  browser,
  page: taller,
}) => {
  const { j, d, estanciaId } = await servicio();
  await subir(d, estanciaId, "Documento Alfa", pdfDe(await hojas(taller, ["v", "v", "v"])), 3);
  await subir(d, estanciaId, "Documento Beta", pdfDe(await hojas(taller, ["v", "v"])), 2);
  const { ctx, page } = await entrar(browser, j, false);
  type Ventana = { impresas: number[]; pedidas: number; pasar?: () => void; detener: boolean };
  // Preparar las hojas se detiene cuando la prueba lo pide.
  await page.addInitScript(() => {
    const w = window as unknown as Ventana;
    w.impresas = [];
    w.pedidas = 0;
    w.detener = false;
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      w.impresas.push(document.querySelectorAll("div[data-impresion-argus] img").length);
      window.dispatchEvent(new Event("afterprint"));
    };
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...a) {
      w.pedidas += 1;
      if (w.detener) w.pasar = () => original.apply(this, a);
      else original.apply(this, a);
    };
  });
  const ficha = await abrirFicha(page);
  const ventana = () =>
    page.evaluate(() => {
      const { impresas, pedidas } = window as unknown as Ventana;
      return { impresas, pedidas };
    });
  const lector = (n: string) => page.getByRole("dialog", { name: n });
  const imprimir = async (n: string) => {
    await lector(n).getByRole("button", { name: "Imprimir" }).click();
    await page
      .getByRole("alertdialog", { name: "Datos sensibles de un paciente" })
      .getByRole("button", { name: "Continuar" })
      .click();
  };
  for (const salida of ["cerrar", "flecha"] as const) {
    await ficha.getByRole("button", { name: /^Abrir Documento Alfa/ }).click();
    const alfa = lector("Documento Alfa");
    await expect(alfa.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 3");
    const antes = await ventana();
    await page.evaluate(() => void ((window as unknown as Ventana).detener = true));
    await imprimir("Documento Alfa");
    await expect.poll(async () => (await ventana()).pedidas).toBe(antes.pedidas + 1);
    if (salida === "cerrar") {
      await alfa.getByRole("button", { name: "Cerrar" }).click();
      await ficha.getByRole("button", { name: /^Abrir Documento Beta/ }).click();
    } else {
      const otra = alfa.getByRole("button", { name: /^(Siguiente|Anterior)$/ });
      await otra.and(page.locator(":not([aria-disabled])")).click();
    }
    const beta = lector("Documento Beta");
    await expect(beta.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 2");
    await page.evaluate(() => {
      const w = window as unknown as Ventana;
      w.detener = false;
      w.pasar?.();
    });
    await page.waitForTimeout(1_500);
    expect((await ventana()).impresas).toEqual(antes.impresas);
    // Beta sí se imprime, con sus hojas.
    await imprimir("Documento Beta");
    await expect.poll(async () => (await ventana()).impresas).toEqual([...antes.impresas, 2]);
    await beta.getByRole("button", { name: "Cerrar" }).click();
    await expect(beta).toBeHidden();
  }
  await ctx.close();
});

test("dice cuánto va, se cancela, y explica lo que no abre", async ({ browser, page: taller }) => {
  const { j, d, estanciaId } = await servicio();
  const pesado = pdfDe(await hojas(taller, ["v", "v", "v"], 90));
  expect(pesado.length).toBeGreaterThan(1024 * 1024);
  await subir(d, estanciaId, "Expediente pesado", pesado, 3);
  await subir(d, estanciaId, "Archivo roto", Buffer.from("%PDF-1.4\nesto no es un documento"), 1);
  await subir(d, estanciaId, "Hojas de escáner", pdfDeEscaner(), 2);
  await subir(d, estanciaId, "Archivo vacío", sinHojas(), 1);
  await subir(d, estanciaId, "Con hoja rota", conHojaRota(), 2);
  const { ctx, page } = await entrar(browser, j, true);
  const ficha = await abrirFicha(page);

  // Red lenta: el avance sube y «Cancelar» deja de bajarlo.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  const red = (kbps: number, offline = false) =>
    cdp.send("Network.emulateNetworkConditions", {
      offline,
      latency: 0,
      downloadThroughput: kbps < 0 ? -1 : (kbps * 1024) / 8,
      uploadThroughput: -1,
    });
  // El lector ya bajó: lo lento es el documento.
  await ficha.getByRole("button", { name: /^Abrir Hojas de escáner/ }).click();
  const escaner = page.getByRole("dialog", { name: "Hojas de escáner" });
  await expect.poll(() => colorDe(page, 1)).toEqual([200, 30, 30]);
  await expect.poll(() => colorDe(page, 2, 0.25)).toEqual([0, 0, 0]);
  await expect.poll(() => colorDe(page, 2, 0.75)).toEqual([255, 255, 255]);
  await escaner.getByRole("button", { name: "Cerrar" }).tap();

  // Sin hojas se dice; con una dañada, las demás se leen.
  await ficha.getByRole("button", { name: /^Abrir Archivo vacío/ }).click();
  const vacio = page.getByRole("dialog", { name: "Archivo vacío" });
  await expect(vacio.getByText("Puede estar dañado")).toBeVisible();
  await vacio.getByRole("button", { name: "Cerrar" }).tap();
  await ficha.getByRole("button", { name: /^Abrir Con hoja rota/ }).click();
  const rota = page.getByRole("dialog", { name: "Con hoja rota" });
  await expect(rota.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 2");
  await expect.poll(() => colorDe(page, 1)).toEqual([255, 0, 0]);
  await expect(rota.locator('[data-hoja="2"]')).toHaveAttribute("data-fallo", "");
  await rota.getByRole("button", { name: "Cerrar" }).tap();

  await red(2_000);
  const abrir = ficha.getByRole("button", { name: /^Abrir Expediente pesado/ });
  await abrir.click();
  const pesada = page.getByRole("dialog", { name: "Expediente pesado" });
  const barra = pesada.getByRole("progressbar", { name: "Descarga" });
  const va = async () => Number(await barra.getAttribute("aria-valuenow"));
  await expect.poll(va).toBeGreaterThan(5);
  await foto(page, "lector-390-bajando");
  const cortada = page.waitForEvent("requestfailed");
  await pesada.getByRole("button", { name: "Cancelar" }).click();
  await expect(pesada).toBeHidden();
  expect((await cortada).failure()?.errorText).toContain("ABORTED");

  // Sin conexión, y al volver la red.
  await red(-1, true);
  await abrir.click();
  await expect(pesada.getByText("Sin conexión")).toBeVisible();
  await foto(page, "lector-390-sin-conexion");
  await red(-1);
  await pesada.getByRole("button", { name: "Reintentar" }).click();
  await expect(pesada.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 3");
  await pesada.getByRole("button", { name: "Cerrar" }).tap();

  await ficha.getByRole("button", { name: /^Abrir Archivo roto/ }).click();
  const roto = page.getByRole("dialog", { name: "Archivo roto" });
  await expect(roto.getByText("No se pudo abrir el archivo")).toBeVisible();
  await foto(page, "lector-390-roto");
  await roto.getByRole("alert").getByRole("button", { name: "Descargar" }).click();
  await expect(
    page.getByRole("alertdialog", { name: "Datos sensibles de un paciente" }),
  ).toBeVisible();
  await ctx.close();
});

test("el jefe anula el documento desde el lector, con motivo", async ({
  browser,
  page: taller,
}) => {
  const { j, d, estanciaId } = await servicio();
  const id = await subir(d, estanciaId, "Hoja equivocada", pdfDe(await hojas(taller, ["v"])), 1);
  const { ctx, page } = await entrar(browser, j, true, true);
  const ficha = await abrirFicha(page);
  await ficha.getByRole("button", { name: /^Abrir Hoja equivocada/ }).click();
  const lector = page.getByRole("dialog", { name: "Hoja equivocada" });
  await expect(lector.locator("[data-hoja-actual]")).toHaveText("Hoja 1 de 1");
  await foto(page, "lector-390-jefe");
  // Mantener el toque enseña el nombre y, al soltar, no hace nada.
  const botonAnular = lector.getByRole("button", { name: "Anular…" });
  const dedo = await dedosEn(page);
  const centro = await puntoDe(botonAnular);
  await dedo.manda("touchStart", [centro]);
  await expect(botonAnular.locator("[data-nombre-del-boton]")).toBeInViewport({ ratio: 0.99 });
  await foto(page, "lector-390-nombre");
  await dedo.manda("touchEnd", []);
  await expect(botonAnular.locator("[data-nombre-del-boton]")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Anular adjunto" })).toBeHidden();
  await lector.getByRole("button", { name: "Anular…" }).tap();
  const anular = page.getByRole("dialog", { name: "Anular adjunto" });
  // Arrepentirse regresa al documento, donde iba.
  await anular.getByRole("button", { name: "Cancelar" }).click();
  await expect(anular).toBeHidden();
  await expect(lector.locator("[data-hoja-actual]")).toBeVisible();
  await lector.getByRole("button", { name: "Anular…" }).tap();
  await anular.getByLabel("Motivo").fill("Documento de otro paciente (prueba)");
  await anular.getByRole("button", { name: "Anular", exact: true }).click();
  await expect(lector).toBeHidden();
  await expect(ficha.getByRole("button", { name: /^Abrir Hoja equivocada/ })).toHaveCount(0);
  const { data } = await clienteDePruebas()
    .from("archivos")
    .select("anulado_en")
    .eq("id", id)
    .single();
  expect(data?.anulado_en).toEqual(expect.any(String));
  await ctx.close();
});
