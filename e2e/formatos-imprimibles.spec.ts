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
import { imprimirFormato, textoPorHoja } from "./apoyo/impresion";
import { nssFicticio } from "./apoyo/censo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  marcarOperado,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Formatos imprimibles (h2; ronda del 2 dic, puntos 5–7; entrevista del 2 dic, puntos 22–27):
// completar un pendiente de pedir estudios ofrece «Imprimir»; la hoja de captura trae lo habitual
// marcado, la vista previa es el PDF real y al imprimir queda registrado qué se pidió, quién y
// cuándo (folio del servicio). «Formatos» de la ficha emite sin pendiente y reimprime. El jefe sube
// el logo y sale en un formato y en el censo; el residente no cambia la identidad. Hojas en papel:
// nada se envía a ningún sistema. Datos ficticios. Con CAPTURAS_H2=1 deja capturas a 390 y 1280.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_H2 === "1";
const RAIZ = resolve("docs/capturas/h2-formatos-imprimibles");
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";

function textoPDF(pdf: Buffer): string {
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const dir = mkdtempSync(join(tmpdir(), "e2e-formatos-"));
  try {
    const archivo = join(dir, "f.pdf");
    writeFileSync(archivo, pdf);
    return execFileSync("pdftotext", [archivo, "-"], { encoding: "utf8" }).replace(/\s+/g, " ");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const hojas = (pdf: Buffer) =>
  pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0;
const conImagen = (pdf: Buffer) => /\/Subtype\s*\/Image/.test(pdf.toString("latin1"));

/** Servicio con jefe (cuenta), médicos y residente; un paciente ingresado por el residente. */
async function preparar(nombre: string) {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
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
  return { j, d, estanciaId };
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

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** La hoja de captura y vista previa, ya con su PDF (sin el indicador). */
async function hojaLista(page: Page, nombre: RegExp) {
  const hoja = page.getByRole("dialog", { name: nombre });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    {
      timeout: 45_000,
    },
  );
  await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled();
  return hoja;
}

/**
 * Toca «Imprimir» (abre el diálogo de impresión; t2-impresion) y devuelve el PDF registrado. Con
 * el diálogo abierto la hoja se cierra sola.
 */
async function imprimirYBajar(page: Page, hoja: ReturnType<Page["getByRole"]>): Promise<Buffer> {
  const pdf = await imprimirFormato(page, hoja);
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  return pdf;
}

function emitidas(estanciaId: string) {
  const filas = psql(`select coalesce(json_agg(json_build_object(
      'formato', formato, 'folio', folio, 'pendiente_id', pendiente_id, 'contenido', contenido,
      'reimpresion_de', reimpresion_de, 'emitido_por', emitido_por,
      'reciente', emitido_en > now() - interval '10 minutes') order by emitido_en), '[]')
    from public.formatos_emitidos where estancia_id = '${estanciaId}'`);
  return JSON.parse(filas) as {
    formato: string;
    folio: number;
    pendiente_id: string | null;
    contenido: { laboratorio?: { estudios: string[] } };
    reimpresion_de: string | null;
    emitido_por: string;
    reciente: boolean;
  }[];
}

test("completar «Hb posquirúrgica» → Imprimir solicitud → vista previa → queda registrado qué se pidió y cuándo", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Formatos Lab";
  const { j, d, estanciaId } = await preparar(nombre);
  marcarOperado(estanciaId); // 0640: la Hb posquirúrgica solo nace en un operado.
  const { data: p, error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "hb_posquirurgica",
    p_descripcion: "Hb posquirúrgica: biometría hemática y química sanguínea",
  } as never);
  if (error) throw new Error(error.message);
  const pendienteId = (p as { id: string }).id;

  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    acceptDownloads: true,
  });
  const page = await entrarResidente(ctx, j);
  const f = await ficha(page, estanciaId, nombre);
  // Primer tiempo del pendiente (0401): tocarlo abre su solicitud.
  await f.getByRole("button", { name: /^Imprimir solicitud: Hb posquirúrgica/ }).click();
  const hoja = await hojaLista(page, /Imprimir solicitud · Laboratorio y rayos X/);
  // Lo que el pendiente ya implica, marcado de entrada.
  await expect(
    hoja.getByRole("button", { name: "Biometría hemática", pressed: true }),
  ).toBeVisible();
  await expect(
    hoja.getByRole("button", { name: "Química sanguínea", pressed: true }),
  ).toBeVisible();
  // La prioridad es «elige uno»: segmentado (m2), con la urgente marcada.
  await expect(
    hoja.getByRole("radiogroup", { name: "Prioridad" }).getByRole("radio", { name: "Urgente" }),
  ).toBeChecked();
  // Un toque más: tiempos de coagulación (la vista previa se vuelve a generar).
  await hoja.getByRole("button", { name: "Tiempos de coagulación" }).click();
  await expect(
    hoja.getByRole("button", { name: "Tiempos de coagulación", pressed: true }),
  ).toBeVisible();
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    {
      timeout: 45_000,
    },
  );
  expect(emitidas(estanciaId)).toHaveLength(0); // la vista previa no registra nada

  const pdf = await imprimirYBajar(page, hoja);
  expect(hojas(pdf)).toBe(1);
  const t = textoPDF(pdf);
  expect(t).toContain("Solicitud de estudios de laboratorio clínico");
  expect(t).toContain("PACIENTE PRUEBA FORMATOS LAB");
  expect(t).toContain("folio 000001");
  expect(t).not.toContain("Solicitud de estudios radiográficos"); // solo la mitad pedida
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
  // El mismo pendiente pasa a «recabar» (sigue abierto hasta el resultado).
  expect(psql(`select estado from public.pendientes where id = '${pendienteId}'`)).toBe("abierto");

  const filas = emitidas(estanciaId);
  expect(filas).toHaveLength(1);
  expect(filas[0]).toMatchObject({
    formato: "estudios",
    folio: 1,
    pendiente_id: pendienteId,
    reciente: true,
  });
  expect(filas[0].contenido.laboratorio?.estudios).toEqual([
    "Biometría hemática",
    "Química sanguínea",
    "Tiempos de coagulación",
  ]);
  await ctx.close();
});

test("«Formatos» de la ficha: emitir un 4-30-200 sin pendiente y reimprimirlo con el mismo folio", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Formatos Ficha";
  const { j, estanciaId } = await preparar(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    acceptDownloads: true,
  });
  const page = await entrarResidente(ctx, j);
  const f = await ficha(page, estanciaId, nombre);
  await f.getByRole("button", { name: "Abrir todo" }).click();
  await f.getByRole("button", { name: /^Formatos/ }).click();
  const lista = page.getByRole("dialog", { name: "Formatos" });
  await expect(lista.getByText("Aún no se ha impreso ninguna.")).toBeVisible({ timeout: 15_000 });
  await lista.getByRole("button", { name: /^4-30-200/ }).click();

  const hoja = await hojaLista(page, /Imprimir · 4-30-200/);
  // «Para ser atendido por» es un renglón con su valor: se abre la lista en el sitio y un toque
  // elige (m2); la lista se cierra sola.
  await hoja.locator('[data-renglon="para"] > button').click();
  await hoja.getByRole("radio", { name: "Cardiología", exact: true }).click();
  await expect(hoja.locator('[data-renglon="para"] [data-valor]')).toHaveText("Cardiología");
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    {
      timeout: 45_000,
    },
  );
  const pdf = await imprimirYBajar(page, hoja);
  expect(hojas(pdf)).toBe(1);
  const t = textoPDF(pdf);
  expect(t).toContain("Solicitud de servicios");
  expect(t).toContain("Tanto 1 de 2");
  expect(t).toContain("Tanto 2 de 2");
  expect(t).toContain("Cardiología");
  let filas = emitidas(estanciaId);
  expect(filas).toHaveLength(1);
  expect(filas[0]).toMatchObject({ formato: "servicios", folio: 1, pendiente_id: null });

  // Reimprimir: mismo folio, leyenda «Reimpresión», una fila nueva que apunta al original.
  await f.getByRole("button", { name: /^Formatos/ }).click();
  await lista.getByRole("button", { name: /4-30-200 · folio 000001/ }).click();
  const re = await hojaLista(page, /Reimprimir 4-30-200/);
  const pdf2 = await imprimirYBajar(page, re);
  const t2 = textoPDF(pdf2);
  expect(t2).toContain("Reimpresión");
  expect(t2).toContain("folio 000001");
  filas = emitidas(estanciaId);
  expect(filas).toHaveLength(2);
  expect(filas[1].folio).toBe(1);
  expect(filas[1].reimpresion_de).not.toBeNull();
  await ctx.close();
});

test("la hoja sale a nombre del tratante, en su ausencia al de su suplente, y la reimpresión lo conserva", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Formatos Firma";
  const { j, estanciaId } = await preparar(nombre);
  const [tratante, suplente] = psql(`select t.nombre_completo || '|' || (
      select p.nombre_completo from public.personal p
       where p.servicio_id = e.servicio_id and p.tipo = 'medico_base' and p.id <> t.id
       order by p.nombre_completo limit 1)
    from public.estancias e join public.personal t on t.id = e.medico_tratante_id
   where e.id = '${estanciaId}'`).split("|");
  expect(tratante).toBeTruthy();
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    acceptDownloads: true,
  });
  const page = await entrarResidente(ctx, j);
  const imprimir = async (que: RegExp, titulo: RegExp) => {
    const f = await ficha(page, estanciaId, nombre);
    await f.getByRole("button", { name: "Abrir todo" }).click();
    await f.getByRole("button", { name: /^Formatos/ }).click();
    await page.getByRole("dialog", { name: "Formatos" }).getByRole("button", { name: que }).click();
    return textoPDF(await imprimirYBajar(page, await hojaLista(page, titulo)));
  };
  // Quien imprime es el residente: sale en el pie, no en la firma, que lleva la matrícula de quien firma.
  const firmada = (quien: string) => {
    const matricula = psql(
      `select m.matricula from public.medicos_base m join public.personal p on p.id = m.personal_id
        where p.nombre_completo = '${quien}'`,
    );
    expect(matricula).toMatch(/^\d+$/);
    return new RegExp(`${quien} · Médico de base · Mat\\. ${matricula}\\b`);
  };
  const primera = await imprimir(/^4-30-200/, /Imprimir · 4-30-200/);
  expect(primera).toMatch(firmada(tratante));
  expect(primera).toContain(`${j.residente}, R2`);
  expect(primera).not.toMatch(new RegExp(`${j.residente} · R2`));

  psql(`insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
    select e.unidad_id, e.servicio_id, e.medico_tratante_id, 'vacaciones', app.hoy_del_servicio(e.servicio_id),
           app.hoy_del_servicio(e.servicio_id) + 1,
           (select p.id from public.personal p where p.servicio_id = e.servicio_id and p.nombre_completo = '${suplente}')
      from public.estancias e where e.id = '${estanciaId}'`);
  const segunda = await imprimir(/^4-30-200(?!.*folio)/, /Imprimir · 4-30-200/);
  expect(segunda).toMatch(firmada(suplente));
  expect(segunda).not.toContain(tratante);

  const otraVez = await imprimir(/4-30-200 · folio 000001/, /Reimprimir 4-30-200/);
  expect(otraVez).toContain("Reimpresión");
  expect(otraVez).toMatch(firmada(tratante));
  expect(otraVez).not.toContain(suplente);
  await ctx.close();
});

test("el jefe sube el logo: sale en un formato y en el censo; el residente no cambia la identidad", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Formatos Logo";
  const { j, d, estanciaId } = await preparar(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrarJefe(page, j);
  await page.goto("/jefatura/identidad");
  await expect(
    page.getByRole("heading", { level: 1, name: "Identidad de la unidad" }),
  ).toBeVisible();
  await page.getByLabel("Renglón 1").fill("Institución de prueba");
  await page.getByLabel("Delegación").fill("Delegación de prueba");
  await page.getByLabel("Ciudad").fill("Ciudad de Prueba");
  await page.locator("[data-guardar-identidad]").click();
  await expect(page.getByText("Identidad guardada")).toBeVisible({ timeout: 15_000 });

  // Un logo ficticio (cuadro de color), como lo sube la jefatura.
  const logo = await sharp({
    create: { width: 240, height: 240, channels: 4, background: { r: 31, g: 78, b: 61, alpha: 1 } },
  })
    .png()
    .toBuffer();
  await page
    .locator("[data-archivo-logo]")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await expect(page.locator('[data-logo-previa="principal"]')).toBeVisible({ timeout: 20_000 });
  expect(
    psql(
      `select count(*) from storage.objects where bucket_id = 'identidad' and name like '${j.servicioId}/%'`,
    ),
  ).toBe("1");
  // Un archivo que no es imagen se rechaza con un mensaje para la persona.
  await page.locator("[data-archivo-logo]").setInputFiles({
    name: "x.png",
    mimeType: "image/png",
    buffer: Buffer.from("no soy una imagen"),
  });
  await expect(page.getByText("El logo debe ser PNG, JPG o SVG.")).toBeVisible({ timeout: 15_000 });
  await foto(page, "escritorio-1280-identidad");

  // El jefe imprime: el formato en blanco y el censo llevan el logo (en grises en el formato).
  const blanco = await page.request.post("/api/formatos", {
    data: { modo: "blanco", formato: "estudios" },
  });
  expect(blanco.status()).toBe(200);
  const pdfBlanco = Buffer.from(await blanco.body());
  expect(conImagen(pdfBlanco)).toBe(true);
  expect(textoPDF(pdfBlanco)).toContain("INSTITUCIÓN DE PRUEBA");
  // Hemoderivados en blanco: tres tantos en dos hojas, dos y uno.
  const bajada = page.waitForEvent("download", { timeout: 45_000 });
  await page.getByRole("button", { name: /^Hemoderivados/ }).click();
  const tantos = await textoPorHoja(readFileSync(await (await bajada).path()));
  expect(tantos.map((t) => t.match(/Tanto \d de 3/g))).toEqual([
    ["Tanto 1 de 3", "Tanto 2 de 3"],
    ["Tanto 3 de 3"],
  ]);
  const censo = await page.request.post("/api/censo/impreso", { data: {} });
  expect(censo.status()).toBe(200);
  const pdfCenso = Buffer.from(await censo.body());
  expect(conImagen(pdfCenso)).toBe(true);
  expect(textoPDF(pdfCenso)).toContain("INSTITUCIÓN DE PRUEBA");

  // El residente: imprime con el logo, pero no cambia la identidad (ni por la app ni por la base).
  const ctxR = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const pr = await entrarResidente(ctxR, j);
  const hoja = await pr.request.post("/api/formatos", {
    data: { modo: "vista", formato: "servicios", estanciaId, contenido: { para: "Cardiología" } },
  });
  expect(hoja.status()).toBe(200);
  expect(conImagen(Buffer.from(await hoja.body()))).toBe(true);
  const subir = await pr.request.post("/api/identidad/logo", {
    multipart: {
      ranura: "principal",
      archivo: { name: "logo.png", mimeType: "image/png", buffer: logo },
    },
  });
  expect(subir.status()).toBe(403);
  await pr.goto("/jefatura/identidad");
  await expect(pr).not.toHaveURL(/\/jefatura\/identidad$/);
  const { error } = await d.schema("app").rpc("fn_configurar_identidad", {
    p_identidad: { ciudad: "Otra" },
  } as never);
  expect(error?.code).toBe("42501");
  expect(
    psql(
      `select membrete ->> 'ciudad' from public.configuracion_servicio where servicio_id = '${j.servicioId}'`,
    ),
  ).toBe("Ciudad de Prueba");
  await ctxR.close();
  await ctx.close();
});

test("otra unidad no obtiene hojas ni datos ajenos", async ({ browser }) => {
  const { estanciaId } = await preparar("Paciente Prueba Formatos Ajeno");
  const otra = await sembrarJefatura();
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const page = await entrarResidente(ctx, otra);
  const r = await page.request.post("/api/formatos", {
    data: { modo: "vista", formato: "servicios", estanciaId, contenido: { para: "Cardiología" } },
  });
  expect(r.status()).toBe(404);
  const sinSesion = await (
    await browser.newContext()
  ).request.post(`http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}/api/formatos`, {
    data: { modo: "blanco", formato: "estudios" },
  });
  expect(sinSesion.status()).toBe(401);
  await ctx.close();
});

// ── Capturas (CAPTURAS_H2=1): Chromium completo, con visor de PDF ───────────────
test("capturas de la hoja de captura y la vista previa a 390 y 1280", async () => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_H2=1");
  const navegador: Browser = await chromium.launch(
    !process.env.CI ? { executablePath: CHROMIUM_LOCAL } : { channel: "chromium" },
  );
  const nombre = "Paciente Prueba Formatos Capturas";
  for (const ancho of [1280, 390]) {
    // Un servicio por ancho: cada uno con su pendiente abierto de Hb posquirúrgica.
    const { j, d, estanciaId } = await preparar(nombre);
    marcarOperado(estanciaId); // 0640: la Hb posquirúrgica solo nace en un operado.
    await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "hb_posquirurgica",
      p_descripcion: "Hb posquirúrgica: biometría hemática",
    } as never);
    const telefono = ancho < 600;
    const { defaultBrowserType: _m, ...iphone } = devices["iPhone 15"];
    void _m;
    const ctx = await navegador.newContext({
      ...(telefono ? iphone : {}),
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await entrarResidente(ctx, j);
    const f = await ficha(page, estanciaId, nombre);
    await f.getByRole("button", { name: /^Resolver: Hb posquirúrgica/ }).click();
    await page.getByRole("button", { name: "Imprimir solicitud: Laboratorio y rayos X" }).click();
    const hoja = await hojaLista(page, /Imprimir · Laboratorio y rayos X/);
    const n = telefono ? "telefono-390" : "escritorio-1280";
    await foto(page, `${n}-captura-y-vista-previa`);
    if (telefono) {
      await hoja.locator("[data-vista-previa-formato]").scrollIntoViewIfNeeded();
      await foto(page, `${n}-vista-previa`);
    }
    await ctx.close();
    if (telefono) {
      // Identidad a 390 (el jefe).
      const cj = await navegador.newContext({
        ...iphone,
        baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        colorScheme: "light",
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        serviceWorkers: "block",
      });
      const pj = await cj.newPage();
      await entrarJefe(pj, j);
      await pj.goto("/jefatura/identidad");
      await expect(
        pj.getByRole("heading", { level: 1, name: "Identidad de la unidad" }),
      ).toBeVisible();
      await foto(pj, "telefono-390-identidad");
      await cj.close();
    }
  }
  await navegador.close();
});
