import { execFileSync } from "node:child_process";
import { enLaEntrega } from "./apoyo/entrega";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  devices,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import {
  HOJA_EN_PERSPECTIVA,
  elegirCamara,
  enderezarHoja,
  fotoDeHoja,
  jpegDePdf,
  pasoRecorte,
  pdfSinMargen,
  revisarDocumento,
  usarRecorte,
} from "./apoyo/recorte";
import { esperarHidratacion } from "./apoyo/reposo";
import { abrirBloque } from "./apoyo/tarjeta";

// Recorte del documento después de la foto y foto al completar VPO, VPA y ECG
// (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md), contra el Storage REAL del
// Supabase local. Fotos sintéticas (hoja clara en perspectiva sobre fondo oscuro), nunca reales.
// Lo guardado se descarga de Storage y se revisa: solo el documento (sin la mesa) y enderezado
// (cada celda de la cuadrícula en su lugar). Escritorio en Chromium; teléfono en Chromium
// (toque real por CDP) y en WebKit emulando un iPhone de 390 px (E2E_WEBKIT=0 lo omite).
// Capturas en docs/capturas/f1-recorte-fotos/ solo con CAPTURAS_RECORTE=1.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_RECORTE === "1";
const RAIZ = resolve(process.env.CAPTURAS_DIR ?? "docs/capturas/f1-recorte-fotos");
const bd = () => clienteDePruebas();
const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);

async function servicio(nombre: string) {
  const j = await sembrarJefatura();
  const dispositivo = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "RC-1",
    // En la guardia que se entrega (0331): la prueba de la VPA lo busca en la entrega.
    p_ingreso_en: enLaEntrega(j.servicioId),
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, dispositivo, estanciaId: (data as { estancia_id: string }).estancia_id };
}

async function pendiente(
  dispositivo: Awaited<ReturnType<typeof dispositivoDe>>,
  estanciaId: string,
  tipo: "vpa" | "vpo" | "ecg" | "rx_control",
) {
  const { data, error } = await dispositivo
    .schema("app")
    .rpc("fn_crear_pendiente", { p_estancia: estanciaId, p_tipo: tipo } as never);
  if (error) throw new Error(`pendiente: ${error.message}`);
  return (data as { id: string }).id;
}

/** Entra con el enlace del residente; en el teléfono, protege con PIN si lo pide. */
async function entrar(ctx: BrowserContext, j: Jefatura) {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|proteger)$/);
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

/** La ficha del paciente (panel en escritorio, hoja en el teléfono). */
async function ficha(page: Page, estanciaId: string, nombre: string, pestana?: "estudios") {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page.getByRole("dialog", { name: nombre, exact: true });
  // La ficha (inspector en escritorio, hoja empujada en el teléfono) se pinta en el cliente, al
  // hidratar: el servidor entrega el censo y la ficha entra después. En CI, WebKit con 2 vCPU y
  // tres trabajadores puede tardar más de los 5 s por omisión en hidratar la página (la prueba
  // fallaba aquí con "element(s) not found" y pasaba al reintento). Se espera a que el documento
  // termine de cargar y se le da a la hidratación un margen propio; la aserción no cambia.
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  if (pestana) {
    await abrirBloque(f, "estudios");
  }
  return f;
}

async function adjuntosDe(estanciaId: string) {
  const { data } = await bd()
    .from("adjuntos")
    .select("id, tipo, titulo, paginas, archivo_id, pendiente_id")
    .eq("estancia_id", estanciaId);
  return data ?? [];
}

async function descargar(archivoId: string): Promise<{ bytes: Buffer; mime: string }> {
  const { data: a } = await bd()
    .from("archivos")
    .select("bucket, ruta, mime, sha256")
    .eq("id", archivoId)
    .single();
  expect(a?.sha256, "confirmado por el servidor").not.toBeNull();
  const { data, error } = await bd().storage.from(a!.bucket).download(a!.ruta);
  if (error || !data) throw new Error(`descarga: ${error?.message}`);
  return { bytes: Buffer.from(await data.arrayBuffer()), mime: a!.mime };
}

/** Estudio: se muestra la foto COMPLETA; "Recortar" abre el paso de recorte desde la original. */
async function recortarEstudio(page: Page) {
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await expect(tarjeta.getByText("Foto completa.", { exact: false })).toBeVisible({
    timeout: 20_000,
  });
  await tarjeta.getByRole("button", { name: "Recortar" }).click();
}

/** Lo guardado es solo el documento y está enderezado. */
async function soloDocumento(page: Page, jpeg: Buffer) {
  const r = await revisarDocumento(page, jpeg);
  expect(r.bordeOscuro, `contorno con la mesa: ${JSON.stringify(r)}`).toBe(0);
  expect(r.celdasEnSuLugar, `cuadrícula: ${JSON.stringify(r)}`).toBe(r.celdas);
  return r;
}

/** Centro de cada esquina en fracción de la foto mostrada. */
async function esquinas(page: Page) {
  const caja = await pasoRecorte(page).locator("canvas[data-vista-recorte]").boundingBox();
  const r: { x: number; y: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const b = await pasoRecorte(page).locator(`[data-esquina="${i}"]`).boundingBox();
    r.push({
      x: (b!.x + b!.width / 2 - caja!.x) / caja!.width,
      y: (b!.y + b!.height / 2 - caja!.y) / caja!.height,
    });
  }
  return { r, caja: caja! };
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** Página del PDF a PNG (pdftoppm), para ver el resultado tal como lo abre cualquiera. */
function capturaPdf(pdf: Buffer, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "recorte-pdf-"));
  writeFileSync(join(dir, "doc.pdf"), pdf);
  execFileSync("pdftoppm", [
    "-png",
    "-r",
    "60",
    "-singlefile",
    join(dir, "doc.pdf"),
    join(dir, "p"),
  ]);
  writeFileSync(`${RAIZ}/${nombre}.png`, readFileSync(join(dir, "p.png")));
}

// ── Escritorio (Chromium) ──────────────────────────────────────────────────────

test("estudio: propone las esquinas de la hoja, endereza y guarda solo el documento", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte Estudio";
  const { j, estanciaId } = await servicio(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre, "estudios");
  await f.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  const foto = await fotoDeHoja(page);
  await tarjeta.locator('input[data-entrada="camara"]').setInputFiles({
    name: "foto.jpg",
    mimeType: "image/jpeg",
    buffer: foto,
  });
  // Por omisión la foto completa (radiografía en pantalla); "Recortar" está a un toque.
  await recortarEstudio(page);
  // Estudio de imagen: abre en el marco recto, sin buscar la hoja (Ángel, 18 dic).
  const paso = pasoRecorte(page);
  await expect(paso.getByRole("heading", { name: "Recortar el estudio" })).toBeVisible();
  await expect(paso.locator("[data-marco]")).toBeVisible({ timeout: 20_000 });
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toHaveCount(0);
  // «Enderezar hoja»: la hoja se encontró y las esquinas están sobre ella (< 2.5 %).
  await enderezarHoja(page);
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toBeVisible();
  const { r } = await esquinas(page);
  r.forEach((p, i) => {
    expect(Math.abs(p.x - HOJA_EN_PERSPECTIVA[i].x), `esquina ${i} x`).toBeLessThan(0.025);
    expect(Math.abs(p.y - HOJA_EN_PERSPECTIVA[i].y), `esquina ${i} y`).toBeLessThan(0.025);
  });
  await usarRecorte(page);
  await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeVisible();
  await expect(tarjeta.getByText("Recortada.", { exact: false })).toBeVisible();
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });

  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const { bytes, mime } = await descargar((await adjuntosDe(estanciaId))[0].archivo_id);
  expect(mime).toBe("image/jpeg");
  const rev = await soloDocumento(page, bytes);
  // Lado mayor ≤ 2000 px (objetivo del estudio) y en vertical, como la hoja.
  expect(Math.max(rev.ancho, rev.alto)).toBeLessThanOrEqual(2000);
  expect(rev.alto).toBeGreaterThan(rev.ancho);
  await ctx.close();
});

test("gestos del recorte: arrastre 1:1 con lupa, flechas, toda la foto y tomar otra", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte Gestos";
  const { j, estanciaId } = await servicio(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre, "estudios");
  await f.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="galeria"]').setInputFiles({
    name: "foto.jpg",
    mimeType: "image/jpeg",
    buffer: await fotoDeHoja(page),
  });
  await recortarEstudio(page);
  const paso = pasoRecorte(page);
  // Estudio: abre en el marco; los cuatro puntos, con «Enderezar hoja».
  await enderezarHoja(page);
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toBeVisible();
  const antes = await esquinas(page);
  const b = await paso.locator('[data-esquina="0"]').boundingBox();
  // Se toma 6 px fuera del centro: la esquina conserva ese desfase (no salta al dedo).
  const x0 = b!.x + b!.width / 2 + 6;
  const y0 = b!.y + b!.height / 2 + 6;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 20, y0 + 15, { steps: 4 });
  await page.mouse.move(x0 + 40, y0 + 30, { steps: 4 });
  await expect(paso.locator("canvas[data-lupa]")).toBeVisible();
  await page.mouse.up();
  await expect(paso.locator("canvas[data-lupa]")).toHaveCount(0);
  const despues = await esquinas(page);
  expect((despues.r[0].x - antes.r[0].x) * antes.caja.width).toBeCloseTo(40, -0.5);
  expect((despues.r[0].y - antes.r[0].y) * antes.caja.height).toBeCloseTo(30, -0.5);
  // Las demás no se movieron.
  for (const i of [1, 2, 3]) expect(despues.r[i]).toEqual(antes.r[i]);

  // Teclado: flechas mueven la esquina con foco.
  await paso.getByRole("button", { name: "Esquina superior derecha" }).focus();
  for (let k = 0; k < 5; k++) await page.keyboard.press("ArrowLeft");
  const tecla = await esquinas(page);
  expect(tecla.r[1].x).toBeLessThan(despues.r[1].x - 0.015);

  // Toda la foto ↔ ajustar a la hoja.
  await paso.getByRole("button", { name: "Toda la foto" }).click();
  await expect(paso.getByText("Se usará la foto completa.")).toBeVisible();
  const toda = await esquinas(page);
  expect(toda.r[0].x).toBeCloseTo(0, 2);
  expect(toda.r[2].y).toBeCloseTo(1, 2);
  await paso.getByRole("button", { name: "Ajustar a la hoja" }).click();
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toBeVisible();

  // Tomar otra: la cámara se abre desde el mismo paso y sigue en «Enderezar hoja»; una foto sin
  // hoja arranca en el margen.
  const [selector] = await Promise.all([
    page.waitForEvent("filechooser"),
    paso.getByRole("button", { name: "Tomar otra" }).click(),
  ]);
  const pareja = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 1000;
    const x = c.getContext("2d")!;
    x.fillStyle = "#8a8a8a";
    x.fillRect(0, 0, 800, 1000);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  await selector.setFiles({
    name: "otra.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(pareja, "base64"),
  });
  await expect(paso.getByText(/No se encontró la hoja con certeza/)).toBeVisible();
  const margen = await esquinas(page);
  expect(margen.r[0].x).toBeCloseTo(0.08, 2);

  // Cancelar: se queda la foto completa de antes y no se guarda nada.
  await paso.getByRole("button", { name: "Cancelar" }).click();
  await expect(paso).toHaveCount(0);
  await expect(tarjeta.getByText("Foto completa.", { exact: false })).toBeVisible();
  expect(await adjuntosDe(estanciaId)).toHaveLength(0);
  await ctx.close();
});

/** El marco recto en px de pantalla, relativo a la foto mostrada (y la foto). */
async function marco(page: Page) {
  const caja = (await pasoRecorte(page).locator("canvas[data-vista-recorte]").boundingBox())!;
  const m = (await pasoRecorte(page).locator("[data-marco]").boundingBox())!;
  return { x: m.x - caja.x, y: m.y - caja.y, ancho: m.width, alto: m.height, caja };
}

test("estudio en marco recto: mover, estirar, teclado, Cuadrado 1:1, Enderezar hoja ↔ Volver al marco y Usar así guarda el recorte", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte Marco";
  const { j, estanciaId } = await servicio(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre, "estudios");
  await f.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="camara"]').setInputFiles({
    name: "foto.jpg",
    mimeType: "image/jpeg",
    buffer: await fotoDeHoja(page),
  });
  await recortarEstudio(page);
  const paso = pasoRecorte(page);

  // Abre en el marco recto con el margen de siempre (8 %), forma Libre y sin puntos ni lupa.
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco");
  await expect(paso.locator("[data-marco]")).toBeVisible({ timeout: 20_000 });
  await expect(paso.getByText("Arrastra el marco para moverlo", { exact: false })).toBeVisible();
  await expect(paso.locator("[data-esquina]")).toHaveCount(0);
  await expect(paso.getByRole("button", { name: "Libre" })).toHaveAttribute("aria-pressed", "true");
  await esperarHidratacion(paso.locator("[data-marco]"));
  const m0 = await marco(page);
  expect(m0.x / m0.caja.width).toBeCloseTo(0.08, 2);
  expect(m0.y / m0.caja.height).toBeCloseTo(0.08, 2);
  expect(m0.ancho / m0.caja.width).toBeCloseTo(0.84, 2);

  // Mover: se arrastra desde dentro y sigue al dedo 1:1, sin cambiar de tamaño; tercios a la vista.
  const cx = m0.caja.x + m0.x + m0.ancho / 2;
  const cy = m0.caja.y + m0.y + m0.alto / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 15, cy + 10, { steps: 4 });
  await page.mouse.move(cx + 30, cy + 20, { steps: 4 });
  await page.mouse.up();
  const m1 = await marco(page);
  expect(m1.x - m0.x).toBeCloseTo(30, -0.5);
  expect(m1.y - m0.y).toBeCloseTo(20, -0.5);
  expect(m1.ancho).toBeCloseTo(m0.ancho, 0);
  expect(m1.alto).toBeCloseTo(m0.alto, 0);

  // Estirar desde la esquina inferior derecha: la superior izquierda queda fija.
  const se = (await paso.locator('[data-esquina-marco="2"]').boundingBox())!;
  const sx = se.x + se.width / 2;
  const sy = se.y + se.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx - 40, sy - 30, { steps: 6 });
  await page.mouse.up();
  const m2 = await marco(page);
  expect(m2.x).toBeCloseTo(m1.x, 0);
  expect(m2.y).toBeCloseTo(m1.y, 0);
  expect(m1.ancho - m2.ancho).toBeCloseTo(40, -0.5);
  expect(m1.alto - m2.alto).toBeCloseTo(30, -0.5);

  // Teclado: el marco se mueve con las flechas y una esquina lo estira.
  await paso.getByRole("button", { name: "Marco de recorte" }).focus();
  for (let k = 0; k < 5; k++) await page.keyboard.press("ArrowLeft");
  const m3 = await marco(page);
  expect(m3.x).toBeLessThan(m2.x - 5);
  expect(m3.ancho).toBeCloseTo(m2.ancho, 0);
  await paso.getByRole("button", { name: "Esquina superior izquierda del marco" }).focus();
  for (let k = 0; k < 5; k++) await page.keyboard.press("ArrowUp");
  const m4 = await marco(page);
  expect(m4.alto).toBeGreaterThan(m3.alto + 5);

  // Toda la foto ↔ Restablecer (regresa al marco de antes).
  await paso.getByRole("button", { name: "Toda la foto" }).click();
  await expect(paso.getByText("Se usará la foto completa.")).toBeVisible();
  const toda = await marco(page);
  expect(toda.x).toBeCloseTo(0, 0);
  expect(toda.ancho).toBeCloseTo(toda.caja.width, 0);
  await paso.getByRole("button", { name: "Restablecer" }).click();
  await expect(paso.getByText("Arrastra el marco", { exact: false })).toBeVisible();
  expect((await marco(page)).ancho).toBeCloseTo(m4.ancho, 0);

  // Cuadrado: el más grande que cabe en el marco, centrado, y sigue 1:1 al estirar.
  await paso.getByRole("button", { name: "Cuadrado" }).click();
  await expect(paso.getByRole("button", { name: "Cuadrado" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(paso.getByText("Arrastra el cuadro para moverlo", { exact: false })).toBeVisible();
  const c0 = await marco(page);
  expect(c0.ancho).toBeCloseTo(c0.alto, 0);
  expect(c0.ancho).toBeCloseTo(Math.min(m4.ancho, m4.alto), 0);
  const ne = (await paso.locator('[data-esquina-marco="1"]').boundingBox())!;
  await page.mouse.move(ne.x + ne.width / 2, ne.y + ne.height / 2);
  await page.mouse.down();
  await page.mouse.move(ne.x + ne.width / 2 - 30, ne.y + ne.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  const c1 = await marco(page);
  expect(c1.ancho).toBeCloseTo(c1.alto, 0);
  expect(c0.ancho - c1.ancho).toBeCloseTo(30, -0.5);

  // «Enderezar hoja»: los cuatro puntos con la hoja encontrada; «Volver al marco» lo deja igual.
  await enderezarHoja(page);
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toBeVisible();
  await expect(paso.locator("[data-marco]")).toHaveCount(0);
  await expect(paso.getByRole("button", { name: "Cuadrado" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await paso.getByRole("button", { name: "Volver al marco" }).click();
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco");
  await expect(paso.getByRole("button", { name: "Cuadrado" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const c2 = await marco(page);
  expect(c2.ancho).toBeCloseTo(c1.ancho, 0);
  // Tocar Libre o Cuadrado desde la hoja también regresa al marco.
  await paso.getByRole("button", { name: "Enderezar hoja" }).click();
  await expect(paso).toHaveAttribute("data-modo-recorte", "hoja");
  await paso.getByRole("button", { name: "Cuadrado" }).click();
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco");
  await expect(paso.locator("[data-marco]")).toBeVisible();

  // «Usar así»: guarda el recorte recto, cuadrado (sin perspectiva).
  await usarRecorte(page);
  await expect(tarjeta.getByText("Recortada.", { exact: false })).toBeVisible();
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const { bytes, mime } = await descargar((await adjuntosDe(estanciaId))[0].archivo_id);
  expect(mime).toBe("image/jpeg");
  const r = await revisarDocumento(page, bytes);
  expect(Math.abs(r.ancho - r.alto), JSON.stringify(r)).toBeLessThanOrEqual(2);
  expect(Math.max(r.ancho, r.alto)).toBeLessThanOrEqual(2000);
  // Del tamaño del cuadro en la foto (1500 × 2000), no de la foto entera.
  expect(r.ancho / 1500).toBeCloseTo(c2.ancho / c2.caja.width, 1);
  await ctx.close();
});

test("documento: cada página se recorta al tomarla y el PDF lleva solo el documento", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte Documento";
  const { j, estanciaId } = await servicio(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre, "estudios");
  await f.getByRole("button", { name: "Agregar documento" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar documento" });
  const foto = await fotoDeHoja(page);
  for (const n of [1, 2]) {
    await tarjeta.locator('input[data-entrada="camara"]').setInputFiles({
      name: `p${n}.jpg`,
      mimeType: "image/jpeg",
      buffer: foto,
    });
    await expect(pasoRecorte(page).getByRole("heading")).toHaveText(`Recortar la página ${n}`);
    await expect(pasoRecorte(page)).toHaveAttribute("data-modo-recorte", "hoja");
    await usarRecorte(page, { detectada: true });
    await expect(
      tarjeta.getByRole("list", { name: "Páginas" }).getByText(/^Página \d$/),
    ).toHaveCount(n);
  }
  await tarjeta.getByRole("textbox", { name: "Título" }).fill("Hoja de prueba");
  await tarjeta.getByRole("button", { name: "Guardar documento" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const { bytes, mime } = await descargar((await adjuntosDe(estanciaId))[0].archivo_id);
  expect(mime).toBe("application/pdf");
  expect(bytes.toString("latin1")).toContain("/Type /Pages /Count 2");
  for (const n of [0, 1]) {
    await soloDocumento(page, jpegDePdf(bytes, n));
    await pdfSinMargen(page, bytes, n);
  }
  await ctx.close();
});

test("VPA desde la ficha: ✓ → Foto → recorte → PDF ligado al pendiente, en Estudios y labs y en la entrega", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte VPA";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const vpa = await pendiente(dispositivo, estanciaId, "vpa");
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  // Ya se pidió (0401): está en «recabar»; se cierra con la valoración y el aviso ofrece la foto.
  const s1 = await dispositivo.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: vpa });
  if (s1.error) throw new Error(s1.error.message);
  const page = await entrar(ctx, j);
  let f = await ficha(page, estanciaId, nombre);
  await f
    .getByRole("button", { name: "Cerrar: Revisar si ya valoró Anestesiología (VPA)" })
    .click();
  const hojaVpa = page.getByRole("dialog", { name: "Revisar si ya valoró Anestesiología (VPA)" });
  await hojaVpa.getByRole("button", { name: "Apto", exact: true }).click();
  const aviso = page.getByRole("status").filter({ hasText: "VPA: apto" });
  await expect(aviso).toBeVisible();
  const foto = await fotoDeHoja(page);
  const [selector] = await Promise.all([
    page.waitForEvent("filechooser"),
    aviso
      .getByRole("button", { name: "Tomar foto: Valoración preanestésica (VPA)" })
      .click()
      .then(() => elegirCamara(page)),
  ]);
  await selector.setFiles({ name: "vpa.jpg", mimeType: "image/jpeg", buffer: foto });
  await expect(pasoRecorte(page).getByRole("heading")).toHaveText("Recortar · VPA");
  // Papel: abre en la hoja (cuatro puntos), como siempre.
  await expect(pasoRecorte(page)).toHaveAttribute("data-modo-recorte", "hoja");
  await usarRecorte(page, { detectada: true });
  await expect(page.getByRole("status").filter({ hasText: "Foto guardada" })).toBeVisible({
    timeout: 20_000,
  });

  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const adj = (await adjuntosDe(estanciaId))[0];
  expect(adj).toMatchObject({
    tipo: "documento",
    titulo: "Valoración preanestésica (VPA)",
    paginas: 1,
    pendiente_id: vpa,
  });
  const { bytes } = await descargar(adj.archivo_id);
  await soloDocumento(page, jpegDePdf(bytes));
  await pdfSinMargen(page, bytes);
  // El pendiente quedó resuelto con el toque (la foto no lo bloqueó).
  const { data: p } = await bd().from("pendientes").select("estado").eq("id", vpa).single();
  expect(p?.estado).toBe("resuelto");

  // Estudios y labs: ahí está, se abre en el visor (con descargar y compartir).
  f = await ficha(page, estanciaId, nombre, "estudios");
  await f.getByRole("button", { name: /^Abrir Valoración preanestésica \(VPA\)/ }).click();
  const visor = page.getByRole("dialog", { name: "Valoración preanestésica (VPA)" });
  await expect(visor).toBeVisible();
  await expect(visor.getByRole("button", { name: /Descargar/ })).toBeVisible();
  await visor.getByRole("button", { name: "Cerrar" }).first().click();

  // Entrega de guardia: el ingreso lleva su documento, como los demás adjuntos. La foto de la
  // VPA (lugar fijo del pendiente) sale como «Fotos 1» (ronda del 2 dic, punto 27).
  await page.goto("/hoy/entrega");
  const paso = page.locator("[data-paso]:not([data-saliente])");
  const fotos = paso.getByRole("button", { name: "Ver fotos (1)" });
  for (let i = 0; i < 12; i++) {
    if (await paso.locator("[data-adjuntos-entrega]").count()) break;
    await page.getByRole("button", { name: "Siguiente" }).first().click();
  }
  await fotos.click();
  await expect(page.getByRole("dialog", { name: "Valoración preanestésica (VPA)" })).toBeVisible();
  await ctx.close();
});

test("ECG desde Hoy en el piso (lista en diálogo): si la subida falla lo dice con referencia, conserva la foto y Reintentar la guarda", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte ECG";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const ecg = await pendiente(dispositivo, estanciaId, "ecg");
  // Ya se pidió (0401): en «recabar», se cierra con «Ya está» y el aviso ofrece la foto.
  await dispositivo.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: ecg });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  await abrirSeccion(page, "pendientes");
  await page.getByRole("button", { name: /^Electrocardiograma: 1/ }).click();
  const lista = page.getByRole("dialog", { name: /Electrocardiograma pendientes/ });
  await lista.getByRole("button", { name: new RegExp(`^Cerrar: .* de ${nombre}$`) }).click();
  await page
    .getByRole("dialog", { name: /Recabar electrocardiograma/ })
    .getByRole("button", { name: "Ya está" })
    .click();
  const aviso = page.getByRole("status").filter({ hasText: "Listo" });
  await expect(aviso).toBeVisible();
  const foto = await fotoDeHoja(page);
  const [selector] = await Promise.all([
    page.waitForEvent("filechooser"),
    aviso
      .getByRole("button", { name: "Tomar foto: Electrocardiograma" })
      .click()
      .then(() => elegirCamara(page)),
  ]);
  // La primera subida se corta.
  let cortes = 0;
  await page.route("**/storage/v1/object/upload/sign/**", async (ruta) => {
    if (cortes++ === 0) return ruta.abort("connectionreset");
    return ruta.continue();
  });
  await selector.setFiles({ name: "ecg.jpg", mimeType: "image/jpeg", buffer: foto });
  await expect(pasoRecorte(page).getByRole("heading")).toHaveText("Recortar · ECG");
  await usarRecorte(page);
  const fallo = page.getByRole("dialog", { name: "No se guardó la foto" });
  await expect(fallo).toBeVisible({ timeout: 20_000 });
  await expect(fallo.getByText(/ref\.: subida · red/)).toBeInViewport();
  await fallo.getByRole("button", { name: "Reintentar" }).click();
  await expect(fallo).toBeHidden({ timeout: 20_000 });
  await expect(page.getByRole("status").filter({ hasText: "Foto guardada" })).toBeVisible();
  await page.unroute("**/storage/v1/object/upload/sign/**");
  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const adj = (await adjuntosDe(estanciaId))[0];
  expect(adj).toMatchObject({ titulo: "Electrocardiograma", pendiente_id: ecg });
  const pdfEcg = (await descargar(adj.archivo_id)).bytes;
  await soloDocumento(page, jpegDePdf(pdfEcg));
  await pdfSinMargen(page, pdfEcg);
  await ctx.close();
});

test("curación: la foto de la herida abre el recorte en el marco recto y se guarda ligada al pendiente", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte Curacion";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  // Antes de entrar: al entrar el residente, la sesión del dispositivo deja de valer.
  const { data, error } = await dispositivo.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "curacion",
    p_descripcion: "Curación de la herida",
    p_datos: { escrito: true },
  } as never);
  if (error) throw new Error(`curación: ${error.message}`);
  const curacion = (data as { id: string }).id;
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre);
  // Se cierra con un toque y la barra «Sigue» ofrece la foto (opcional).
  const renglon = f.getByRole("button", { name: /Curación de la herida/ }).first();
  await esperarHidratacion(renglon);
  await renglon.click();
  const tomar = page.getByRole("button", { name: "Tomar foto: Curación" });
  await expect(tomar).toBeVisible({ timeout: 15_000 });
  const espera = page.waitForEvent("filechooser");
  await tomar.click();
  await elegirCamara(page);
  await (
    await espera
  ).setFiles({ name: "curacion.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  // La herida no es un papel: abre en el marco recto, sin buscar la hoja.
  const paso = pasoRecorte(page);
  await expect(paso.getByRole("heading")).toHaveText("Recortar · Curación");
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco");
  await expect(paso.locator("[data-marco]")).toBeVisible({ timeout: 20_000 });
  await expect(paso.locator("[data-esquina]")).toHaveCount(0);
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toHaveCount(0);
  await usarRecorte(page);
  await expect
    .poll(
      async () => (await adjuntosDe(estanciaId)).filter((a) => a.pendiente_id === curacion).length,
      { timeout: 30_000 },
    )
    .toBe(1);
  await ctx.close();
});

test("sin foto: resolver VPO sigue siendo un toque y no crea nada", async ({ browser }) => {
  const nombre = "Paciente Prueba Recorte VPO";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const vpo = await pendiente(dispositivo, estanciaId, "vpo");
  await dispositivo.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: vpo });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre);
  // En «recabar» (0401): la valoración lo cierra.
  await f
    .getByRole("button", { name: "Cerrar: Revisar si ya valoró Medicina interna (VPO)" })
    .click();
  const hojaVpo = page.getByRole("dialog", { name: "Revisar si ya valoró Medicina interna (VPO)" });
  await hojaVpo.getByRole("button", { name: "Apto", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "VPO: apto" })).toBeVisible();
  // Se ofrece la foto, pero no hace falta: el aviso se va solo y no queda nada. (En el aviso: la
  // tarjeta ya muestra también «Tomar foto» en su sección de fotos de valoraciones y estudios.)
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "VPO: apto" })
      .getByRole("button", { name: "Tomar foto: Valoración preoperatoria (VPO)" }),
  ).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "VPO: apto" })).toBeHidden({
    timeout: 15_000,
  });
  expect(await adjuntosDe(estanciaId)).toHaveLength(0);
  await ctx.close();
});

test("lugar fijo: la VPA ya resuelta (sin aviso) se fotografía desde Estudios y labs; luego Ver y agregar otra; la tarjeta de valoraciones ya no la ofrece", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Lugar Fijo VPA";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const vpa = await pendiente(dispositivo, estanciaId, "vpa");
  // Resuelta antes (el aviso de 9 s ya se fue), con su resultado: desde 0670 (g1) la VPA ya no
  // se cierra con «Ya está».
  const cierre = await dispositivo.schema("app").rpc("fn_capturar_valoracion", {
    p_estancia: estanciaId,
    p_tipo: "vpa",
    p_resultado: "apto",
    p_pendiente: vpa,
  } as never);
  if (cierre.error) throw new Error(`VPA: ${cierre.error.message}`);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre, "estudios");
  const seccion = f.getByRole("region", { name: "Fotos de valoraciones y estudios" });
  await expect(seccion.locator('[data-foto-pendiente="vpa"]')).toContainText(
    /Resuelto .* · sin foto/,
  );
  await captura(page, "10-lugar-fijo-sin-foto");
  const foto = await fotoDeHoja(page);
  const tomar = async (nombreBoton: string) => {
    const espera = page.waitForEvent("filechooser");
    await seccion.getByRole("button", { name: nombreBoton }).click();
    await elegirCamara(page);
    await (await espera).setFiles({ name: "vpa.jpg", mimeType: "image/jpeg", buffer: foto });
    await usarRecorte(page, { detectada: true });
    await expect(page.getByRole("status").filter({ hasText: "Foto guardada" })).toBeVisible({
      timeout: 20_000,
    });
  };
  // Un toque en la fila abre la cámara.
  await tomar("Tomar foto: Valoración preanestésica (VPA)");
  await expect(seccion.locator('[data-foto-pendiente="vpa"]')).toContainText("1 foto");
  await captura(page, "11-lugar-fijo-con-foto");
  // Ver: el visor de siempre (descargar y compartir registrado).
  await seccion.getByRole("button", { name: "Ver foto: Valoración preanestésica (VPA)" }).click();
  const visor = page.getByRole("dialog", { name: "Valoración preanestésica (VPA)" });
  await expect(visor).toBeVisible();
  await expect(visor.getByRole("button", { name: /Descargar/ })).toBeVisible();
  await visor.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(visor).toBeHidden();
  // Agregar otra (reemplazar = agregar y que el jefe anule la anterior; sin borrar).
  await tomar("Agregar otra foto: Valoración preanestésica (VPA)");
  await expect(seccion.locator('[data-foto-pendiente="vpa"]')).toContainText("2 fotos");
  // También aparecen en "Estudios y documentos".
  await expect(
    f.getByRole("region", { name: "Estudios y documentos" }).getByRole("button", {
      name: /^Abrir Valoración preanestésica \(VPA\)/,
    }),
  ).toHaveCount(2);
  const adjuntos = await adjuntosDe(estanciaId);
  expect(adjuntos.filter((a) => a.pendiente_id === vpa)).toHaveLength(2);
  for (const a of adjuntos) await pdfSinMargen(page, (await descargar(a.archivo_id)).bytes);

  // La tarjeta de valoraciones (en "Más") ya no es un lugar de la foto (f1-fotos-ajustes): solo
  // quedan el renglón del protocolo (y su detalle) y "Estudios y labs".
  await f.getByRole("button", { name: "Abrir todo" }).click();
  // exact: «Fotos de valoraciones y estudios» también contiene «Valoraciones».
  await expect(f.getByRole("region", { name: "Valoraciones", exact: true })).toBeVisible();
  await expect(
    f
      .getByRole("region", { name: "Valoraciones", exact: true })
      .getByRole("button", { name: /foto/i }),
  ).toHaveCount(0);
  await ctx.close();
});

test("Rx de control desde Hoy en el piso: la cámara del renglón guarda la foto COMPLETA como estudio Rx ligado al pendiente", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Lugar Fijo Rx";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const rx = await pendiente(dispositivo, estanciaId, "rx_control");
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  await abrirSeccion(page, "pendientes");
  await page.getByRole("button", { name: /^Rayos X: \d/ }).click();
  const lista = page.getByRole("dialog", { name: /Rayos X pendientes/ });
  await captura(page, "12-hoy-rayos-x-camara");
  const foto = await fotoDeHoja(page);
  const espera = page.waitForEvent("filechooser");
  await lista
    .getByRole("button", {
      name: new RegExp(`^Tomar foto: Estudio de imagen.* de ${nombre}$`),
    })
    .click();
  await elegirCamara(page);
  await (await espera).setFiles({ name: "rx.jpg", mimeType: "image/jpeg", buffer: foto });
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await expect(tarjeta).toContainText("Estudio de imagen");
  await expect(tarjeta.getByText("Foto completa.", { exact: false })).toBeVisible({
    timeout: 20_000,
  });
  await expect(tarjeta.getByRole("radio", { name: "Radiografía" })).toBeChecked();
  await expect(tarjeta.getByRole("button", { name: "Recortar" })).toBeVisible();
  await captura(page, "13-rx-foto-completa");
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const { data: adj } = await bd()
    .from("adjuntos")
    .select("tipo, modalidad, descripcion, pendiente_id, archivo_id")
    .eq("estancia_id", estanciaId)
    .single();
  expect(adj).toMatchObject({
    tipo: "estudio",
    modalidad: "rx",
    descripcion: "Estudio de imagen",
    pendiente_id: rx,
  });
  // Foto completa: misma proporción que la original (1500 × 2000) y con la mesa en la orilla.
  const { bytes } = await descargar(adj!.archivo_id);
  const r = await revisarDocumento(page, bytes);
  expect(r.ancho / r.alto).toBeCloseTo(0.75, 2);
  expect(r.bordeOscuro).toBeGreaterThan(0);
  // El pendiente sigue abierto: tomar la foto no lo resuelve.
  const { data: p } = await bd().from("pendientes").select("estado").eq("id", rx).single();
  expect(p?.estado).toBe("abierto");
  await ctx.close();
});

// ── Teléfono ───────────────────────────────────────────────────────────────────

test("teléfono (Chromium, toque real): arrastrar una esquina no desplaza la página", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Recorte Toque";
  const { j, estanciaId } = await servicio(nombre);
  const ctx = await browser.newContext({
    ...devices["Pixel 7"],
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre, "estudios");
  await f.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="camara"]').setInputFiles({
    name: "foto.jpg",
    mimeType: "image/jpeg",
    buffer: await fotoDeHoja(page),
  });
  await recortarEstudio(page);
  const paso = pasoRecorte(page);
  await enderezarHoja(page);
  await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toBeVisible();
  const antes = await esquinas(page);
  const b = await paso.locator('[data-esquina="2"]').boundingBox();
  const x = b!.x + b!.width / 2;
  const y = b!.y + b!.height / 2;
  const scrollAntes = await page.evaluate(() => [
    window.scrollY,
    document.scrollingElement?.scrollTop,
  ]);
  const cdp = await ctx.newCDPSession(page);
  const toque = (type: "touchStart" | "touchMove" | "touchEnd", px: number, py: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py, id: 1 }],
    });
  await toque("touchStart", x, y);
  for (let k = 1; k <= 8; k++) await toque("touchMove", x - 3 * k, y - 5 * k);
  await expect(paso.locator("canvas[data-lupa]")).toBeVisible();
  await toque("touchEnd", x - 24, y - 40);
  const despues = await esquinas(page);
  expect((antes.r[2].x - despues.r[2].x) * antes.caja.width).toBeCloseTo(24, -0.5);
  expect((antes.r[2].y - despues.r[2].y) * antes.caja.height).toBeCloseTo(40, -0.5);
  expect(await page.evaluate(() => [window.scrollY, document.scrollingElement?.scrollTop])).toEqual(
    scrollAntes,
  );
  await ctx.close();
});

test("iPhone (WebKit, 390 px): estudio, documento y VPA con foto → recorte → Storage, solo el documento", async ({
  baseURL,
}) => {
  test.skip(process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
  const nombre = "Paciente Prueba Recorte iPhone";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const vpa = await pendiente(dispositivo, estanciaId, "vpa");
  // Ya se pidió (0401): en «recabar», la valoración lo cierra y el aviso ofrece la foto.
  await dispositivo.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: vpa });
  const navegador: Browser = await webkit.launch({ executablePath: webkit.executablePath() });
  try {
    for (const tema of ["light", "dark"] as const) {
      const ctx = await navegador.newContext({
        ...devices["iPhone 13"],
        baseURL,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await entrar(ctx, j);
      const sufijo = tema === "light" ? "claro" : "oscuro";
      const foto = await fotoDeHoja(page);
      if (CAPTURAS && tema === "light") {
        mkdirSync(RAIZ, { recursive: true });
        writeFileSync(`${RAIZ}/00-foto-sintetica.jpg`, foto);
      }

      // Estudio.
      let f = await ficha(page, estanciaId, nombre, "estudios");
      await f.getByRole("button", { name: "Agregar estudio" }).click();
      const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
      await tarjeta.locator('input[data-entrada="camara"]').setInputFiles({
        name: "IMG_0001.jpg",
        mimeType: "image/jpeg",
        buffer: foto,
      });
      await expect(tarjeta.getByText("Foto completa.", { exact: false })).toBeVisible({
        timeout: 20_000,
      });
      await captura(page, `00-estudio-foto-completa-${sufijo}`);
      await tarjeta.getByRole("button", { name: "Recortar" }).click();
      const paso = pasoRecorte(page);
      await captura(page, `01-recorte-estudio-marco-${sufijo}`);
      // Cambiar de modo no mueve ni cambia de tamaño la foto (antes crecía un renglón y la esquina
      // se iba 0.04 de donde se acababa de ver).
      await expect(paso.locator("[data-marco]")).toBeVisible({ timeout: 20_000 });
      const enElMarco = await paso.locator("canvas[data-vista-recorte]").boundingBox();
      await enderezarHoja(page);
      await expect(paso.getByText("Se encontró la hoja.", { exact: false })).toBeVisible({
        timeout: 20_000,
      });
      const { r, caja } = await esquinas(page);
      expect(caja).toEqual(enElMarco);
      r.forEach((p, i) => {
        expect(Math.abs(p.x - HOJA_EN_PERSPECTIVA[i].x)).toBeLessThan(0.03);
        expect(Math.abs(p.y - HOJA_EN_PERSPECTIVA[i].y)).toBeLessThan(0.03);
      });
      await captura(page, `01-recorte-estudio-${sufijo}`);
      // Arrastre (puntero) con la lupa a la vista: captura y regreso al mismo lugar.
      const b = await paso.locator('[data-esquina="1"]').boundingBox();
      const cx = b!.x + b!.width / 2;
      const cy = b!.y + b!.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - 12, cy + 10, { steps: 3 });
      await expect(paso.locator("canvas[data-lupa]")).toBeVisible();
      await captura(page, `02-recorte-lupa-${sufijo}`);
      await page.mouse.move(cx, cy, { steps: 3 });
      await page.mouse.up();
      await usarRecorte(page);
      await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeVisible();
      await captura(page, `03-vista-previa-estudio-${sufijo}`);
      if (tema === "dark") {
        // En oscuro solo se miran las pantallas: no se guarda otro estudio.
        await ctx.close();
        continue;
      }
      await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
      await expect(tarjeta).toBeHidden({ timeout: 30_000 });
      await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
      const estudio = await descargar((await adjuntosDe(estanciaId))[0].archivo_id);
      await soloDocumento(page, estudio.bytes);
      if (CAPTURAS) writeFileSync(`${RAIZ}/04-estudio-guardado.jpg`, estudio.bytes);

      // Documento de una página.
      await f.getByRole("button", { name: "Agregar documento" }).click();
      const doc = page.getByRole("dialog", { name: "Agregar documento" });
      await doc.locator('input[data-entrada="camara"]').setInputFiles({
        name: "IMG_0002.jpg",
        mimeType: "image/jpeg",
        buffer: foto,
      });
      await usarRecorte(page, { detectada: true });
      await doc.getByRole("textbox", { name: "Título" }).fill("Hoja de prueba iPhone");
      await doc.getByRole("button", { name: "Guardar documento" }).click();
      await expect(doc).toBeHidden({ timeout: 30_000 });
      await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(2);
      const documento = (await adjuntosDe(estanciaId)).find((a) => a.tipo === "documento")!;
      const pdf = (await descargar(documento.archivo_id)).bytes;
      await soloDocumento(page, jpegDePdf(pdf));
      await pdfSinMargen(page, pdf);
      capturaPdf(pdf, "05-pdf-documento");

      // VPA: ✓ → Foto → recorte → guardada y ligada.
      f = await ficha(page, estanciaId, nombre);
      await f
        .getByRole("button", { name: "Cerrar: Revisar si ya valoró Anestesiología (VPA)" })
        .click();
      const hojaVpa = page.getByRole("dialog", {
        name: "Revisar si ya valoró Anestesiología (VPA)",
      });
      await hojaVpa.getByRole("button", { name: "Apto", exact: true }).click();
      const aviso = page.getByRole("status").filter({ hasText: "VPA: apto" });
      await expect(aviso).toBeVisible();
      await captura(page, `06-aviso-foto-vpa-${sufijo}`);
      const espera = page.waitForEvent("filechooser");
      await aviso
        .getByRole("button", { name: "Tomar foto: Valoración preanestésica (VPA)" })
        .click();
      await elegirCamara(page);
      const selector = await espera;
      await selector.setFiles({ name: "IMG_0003.jpg", mimeType: "image/jpeg", buffer: foto });
      await usarRecorte(page, { detectada: true });
      await expect(page.getByRole("status").filter({ hasText: "Foto guardada" })).toBeVisible({
        timeout: 30_000,
      });
      await captura(page, `07-foto-vpa-guardada-${sufijo}`);
      await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(3);
      const delVpa = (await adjuntosDe(estanciaId)).find((a) => a.pendiente_id === vpa)!;
      expect(delVpa.titulo).toBe("Valoración preanestésica (VPA)");
      const pdfVpa = (await descargar(delVpa.archivo_id)).bytes;
      await soloDocumento(page, jpegDePdf(pdfVpa));
      await pdfSinMargen(page, pdfVpa);
      capturaPdf(pdfVpa, "08-pdf-vpa");
      await ctx.close();
    }
  } finally {
    await navegador.close();
  }
});
