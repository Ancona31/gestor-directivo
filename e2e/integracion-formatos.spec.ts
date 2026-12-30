import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  chromium,
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { imprimirFormato } from "./apoyo/impresion";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion, recibeToques } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  marcarOperado,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Costura de la integración h1 + h2 (prioritarios del jefe × formatos imprimibles), con el ciclo de
// i1 (0401): el «Hecho» de un pendiente PRIORITARIO de pedir estudios abre su solicitud; imprimirla
// (o «Ya la entregué sin imprimir») lo pasa a «recabar» y sigue prioritario hasta el resultado, con
// un solo botón relleno en la pantalla. Desde Resumen de piso y desde la ficha. Con CAPTURAS_INTEG=1 deja capturas a 390 y 1280 de
// la costura y del censo impreso con logo y un prioritario. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_INTEG === "1";
const RAIZ = resolve("docs/capturas/integracion-formatos");
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";

const rellenos = (page: Page) =>
  page.locator("#contenido :is(button, a).bg-acento-solido:not(.sr-only):visible");

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
  pendienteId: string;
  prioridadId: string;
}

/** Paciente con «Hb posquirúrgica» marcado prioritario por el jefe y dirigido al residente. */
async function escenario(nombre: string, otroPrioritario = false): Promise<Escenario> {
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = `${nombre} ${s}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_cama: "312",
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const crear = async (tipo: string, texto: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      p_descripcion: texto,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  // Operado (0640): la Hb posquirúrgica solo nace en un operado.
  marcarOperado(estanciaId);
  const pendienteId = await crear("hb_posquirurgica", "Biometría hemática y química sanguínea");
  const jefe = clienteAnonimo();
  const { error: e } = await jefe.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (e) throw new Error(`jefe: ${e.message}`);
  const marcar = async (pendiente: string, para?: string) => {
    const r = await jefe.schema("app").rpc("fn_prioridad_marcar", {
      p_pendiente: pendiente,
      ...(para ? { p_para: await idDe(j.servicioId, para) } : {}),
    });
    if (r.error) throw new Error(`marcar: ${r.error.message}`);
    return (r.data as { prioridad_id: string }).prioridad_id;
  };
  const prioridadId = await marcar(pendienteId, j.residente);
  // Otro prioritario (no se resuelve): el que sale en el censo impreso de las capturas.
  if (otroPrioritario) await marcar(await crear("otro", "Interconsulta a Hematología"));
  return { j, estanciaId, paciente, pendienteId, prioridadId };
}

async function entrarResidente(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return page;
}

/** Resumen de piso con el aviso respondido («Enterado»). */
async function hoyEnterado(page: Page) {
  await page.goto("/hoy");
  const hoja = page
    .getByRole("dialog")
    .filter({ has: page.locator("[data-aviso-prioritario]") })
    .last();
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  const enterado = hoja.getByRole("button", { name: "Enterado" });
  await esperarHidratacion(enterado);
  await enterado.click();
  await expect(hoja).toBeHidden();
}

function estado(e: Escenario) {
  return psql(`select p.estado || ' ' || (pp.retirada_en is null)::text
                 from public.pendientes p
                 join public.pendiente_prioridades pp on pp.pendiente_id = p.id
                where pp.id = '${e.prioridadId}'`);
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** «Voy yo» y «Hecho» en la franja de Resumen de piso (la tarjeta «Ahora»). */
async function hechoDesdeLaFranja(page: Page) {
  const franja = page.locator("[data-franja-prioritarios]");
  await expect(franja).toHaveAttribute("data-franja-prioritarios", "tarjeta");
  await expect(rellenos(page)).toHaveCount(1);
  const voy = franja.getByRole("button", { name: "Voy yo" });
  await esperarHidratacion(voy);
  await voy.click();
  await expect(page.getByText("Es tuyo")).toBeVisible();
  const hecho = franja.getByRole("button", { name: "Hecho" });
  await expect(hecho).toBeVisible();
  await recibeToques(page);
  await hecho.click();
}

test("prioritario de pedir estudios desde Resumen de piso: «Hecho» abre «Imprimir solicitud»; impresa, pasa a recabar y sigue prioritario", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Costura Hoy");
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
  const page = await entrarResidente(ctx, e.j);
  await hoyEnterado(page);
  await hechoDesdeLaFranja(page);

  // Un pendiente de pedir estudios en su primer tiempo (0401): «Hecho» abre su solicitud, con lo
  // que implica marcado y la vista previa.
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(
    hoja.getByRole("button", { name: "Biometría hemática", pressed: true }),
  ).toBeVisible();
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  // «Imprimir» abre el diálogo de impresión; con él abierto se marca sin preguntar (t2-impresion).
  const pdf = await imprimirFormato(page, hoja);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
  expect(
    psql(`select formato || ' ' || folio from public.formatos_emitidos
           where pendiente_id = '${e.pendienteId}'`),
  ).toBe("estudios 1");
  // El MISMO pendiente pasa a «recabar»: sigue abierto y sigue prioritario hasta el resultado.
  expect(estado(e)).toBe("abierto true");
  expect(
    psql(`select modo || ' ' || folio from public.pendiente_solicitudes
           where pendiente_id = '${e.pendienteId}' and deshecha_en is null`),
  ).toBe("impresa 1");
  const franja = page.locator("[data-franja-prioritarios]");
  await expect(franja).toContainText("Recabar Hb posquirúrgica", { timeout: 20_000 });
  // Nunca dos rellenos (ya cerrada la hoja de la solicitud).
  await expect(hoja).toBeHidden();
  await expect.poll(() => rellenos(page).count()).toBeLessThanOrEqual(1);
  await ctx.close();
});

test("prioritario de pedir estudios desde la ficha: «Hecho» → «Ya la entregué sin imprimir», sin sumar rellenos", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Costura Ficha");
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await entrarResidente(ctx, e.j);
  await hoyEnterado(page);
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  const f = page.getByRole("dialog", { name: e.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  const bloque = f.locator(`[data-prioritario-ficha="${e.pendienteId}"]`);
  // «Formatos» (h2) y el bloque del prioritario (h1) conviven en la ficha.
  await expect(bloque).toBeVisible();
  const voy = bloque.getByRole("button", { name: "Voy yo" });
  await esperarHidratacion(voy);
  const antes = await rellenos(page).count();
  await voy.click();
  await expect(page.getByText("Es tuyo")).toBeVisible();
  // «Hecho» sale después del aviso; desde que se ve cuenta la espera.
  await expect(bloque.getByRole("button", { name: "Hecho" })).toBeEnabled({ timeout: 20_000 });
  await recibeToques(page);
  await bloque.getByRole("button", { name: "Hecho" }).click();

  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText("Entregada sin imprimir")).toBeVisible();
  expect(estado(e)).toBe("abierto true");
  expect(
    psql(`select modo from public.pendiente_solicitudes
           where pendiente_id = '${e.pendienteId}' and deshecha_en is null`),
  ).toBe("sin_imprimir");
  // El bloque sigue (prioritario) y se lee en su segundo tiempo.
  await expect(bloque).toContainText("Recabar Hb posquirúrgica", { timeout: 20_000 });
  // Nada suma un relleno: en la ficha sigue solo el azul de «qué sigue» (la barra de
  // herramientas del censo tiene el suyo, «Ingresar», antes y después).
  // (En la ficha: la fila del paciente en la lista de la tarjeta también va en azul sólido.)
  await expect(
    f.locator("[data-ficha-tarjeta] :is(button, a).bg-acento-solido:not(.sr-only):visible"),
  ).toHaveCount(1);
  await expect(rellenos(page)).toHaveCount(antes);
  await f.getByRole("button", { name: "Abrir todo" }).click();
  await expect(f.getByRole("button", { name: /^Formatos/ })).toBeVisible();
  await ctx.close();
});

// ── Capturas (CAPTURAS_INTEG=1): Chromium completo, con visor de PDF ────────────
function pdfAPng(pdf: Buffer, destino: string) {
  const dir = mkdtempSync(join(tmpdir(), "integ-censo-"));
  try {
    writeFileSync(join(dir, "c.pdf"), pdf);
    execFileSync("pdftoppm", [
      "-png",
      "-r",
      "110",
      "-f",
      "1",
      "-l",
      "1",
      join(dir, "c.pdf"),
      join(dir, "p"),
    ]);
    const png = execFileSync("sh", ["-c", `ls ${dir}/p*.png | head -n1`], {
      encoding: "utf8",
    }).trim();
    writeFileSync(destino, readFileSync(png));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("capturas: costura «Hecho → Imprimir» y censo impreso con logo y un prioritario, a 390 y 1280", async () => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_INTEG=1");
  test.setTimeout(400_000);
  const navegador: Browser = await chromium.launch(
    !process.env.CI ? { executablePath: CHROMIUM_LOCAL } : { channel: "chromium" },
  );
  const { defaultBrowserType: _m, ...iphone } = devices["iPhone 15"];
  void _m;
  for (const ancho of [1280, 390]) {
    const telefono = ancho < 600;
    const n = telefono ? "telefono-390" : "escritorio-1280";
    const e = await escenario("Paciente Prueba Costura Capturas", true);
    const ctx = await navegador.newContext({
      ...(telefono ? iphone : {}),
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await entrarResidente(ctx, e.j);
    await hoyEnterado(page);
    await page.goto(`/censo?paciente=${e.estanciaId}`);
    const f = page.getByRole("dialog", { name: e.paciente, exact: true });
    await expect(f).toBeVisible({ timeout: 20_000 });
    const bloque = f.locator(`[data-prioritario-ficha="${e.pendienteId}"]`);
    const voy = bloque.getByRole("button", { name: "Voy yo" });
    await esperarHidratacion(voy);
    await voy.click();
    await expect(page.getByText("Es tuyo")).toBeVisible();
    await foto(page, `${n}-ficha-prioritario-de-estudios`);
    await expect(bloque.getByRole("button", { name: "Hecho" })).toBeEnabled();
    await recibeToques(page);
    await bloque.getByRole("button", { name: "Hecho" }).click();
    const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
    await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
      "aria-busy",
      "true",
      { timeout: 45_000 },
    );
    await foto(page, `${n}-solicitud-tras-hecho`);

    // El jefe sube un logo ficticio y completa la identidad.
    const pj = await ctx.browser()!.newContext({
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const jefe = await pj.newPage();
    await jefe.goto("/entrar");
    await jefe.getByLabel("Correo").fill(e.j.correo);
    await jefe.getByLabel("Contraseña").fill(e.j.contrasena);
    await jefe.getByRole("button", { name: "Entrar" }).click();
    await expect(jefe).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
    await jefe.goto("/jefatura/identidad");
    await jefe.getByLabel("Renglón 1").fill("Institución de prueba");
    await jefe.getByLabel("Delegación").fill("Delegación de prueba");
    await jefe.getByLabel("Ciudad").fill("Ciudad de Prueba");
    await jefe.locator("[data-guardar-identidad]").click();
    await expect(jefe.getByText("Identidad guardada")).toBeVisible({ timeout: 15_000 });
    const logo = await sharp({
      create: {
        width: 240,
        height: 240,
        channels: 4,
        background: { r: 31, g: 78, b: 61, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    await jefe
      .locator("[data-archivo-logo]")
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
    await expect(jefe.locator('[data-logo-previa="principal"]')).toBeVisible({ timeout: 20_000 });
    await pj.close();

    // El residente imprime el censo: logo en la cabecera y «PRIORITARIO: …» en la celda.
    await page.goto("/censo");
    await page.waitForLoadState("load");
    if (telefono) {
      const menu = page.getByRole("button", { name: "Opciones del censo" });
      await esperarHidratacion(menu);
      await menu.click();
      await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
    } else {
      const boton = page.getByRole("button", { name: "Imprimir censo" });
      await esperarHidratacion(boton);
      await boton.click();
    }
    const modal = page.getByRole("dialog", { name: "Imprimir censo" });
    await expect(modal).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(4000);
    await foto(page, `${n}-censo-impreso-con-logo-y-prioritario`);
    const r = await page.request.post("/api/censo/impreso", { data: {} });
    expect(r.status()).toBe(200);
    const pdf = Buffer.from(await r.body());
    const texto = execFileSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" });
    expect(texto).toContain("PRIORITARIO");
    expect(texto).toContain("INSTITUCIÓN DE PRUEBA");
    expect(/\/Subtype\s*\/Image/.test(pdf.toString("latin1"))).toBe(true);
    if (!telefono) pdfAPng(pdf, `${RAIZ}/censo-impreso-hoja-1.png`);
    await ctx.close();
  }
  await navegador.close();
});
