import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { nssFicticio } from "./apoyo/censo";
import { capturarPdfs, imprimirFormato, textoDePdf, textoPorHoja } from "./apoyo/impresion";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// u2 (Ángel, 4 dic; docs/especificacion/origen/pendientes-con-categoria.md):
//  · «Valoración o interconsulta» pregunta a qué servicio y si es dentro (4-30-200) o fuera (4-30-8)
//    de la unidad; se llama con el servicio y su hoja sale con el servicio ya escrito.
//  · El pendiente escrito lleva su categoría: «Solicitar PCR de tuberculosis» como Laboratorio sale
//    con ese nombre, imprime la solicitud de laboratorio con el texto y pasa a «Recabar resultado».
//  · Donadores: cuántos paquetes (y el tipo de sangre si no está); su hoja es la «Solicitud de
//    donación» con «Se requieren N paquetes globulares · gestionar donación de sangre».
//  · Un nombre largo no rompe la tarjeta del pase, el modo pendientes ni el censo impreso.
// No depende de la hora del día. Con CAPTURAS_U2=1 deja capturas a 390 y 1280. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_U2 === "1";
const RAIZ = resolve("docs/capturas/u2-pendientes-con-categoria");

interface Paciente {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
}

/** Fractura de C6 estable, sin protocolo, sin tipo de sangre y sin nada abierto. */
async function paciente(j: Jefatura, nombre: string, cama?: string): Promise<Paciente> {
  const s = Math.random().toString(16).slice(2, 6);
  const nombreCompleto = `${nombre} ${s}`;
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombreCompleto,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1968OR",
    p_diagnostico_cie10: "S12.2",
    p_diagnostico_texto: "Fractura de C6 estable, manejo con collarín",
    p_cama: cama ?? `C-${s.slice(0, 3)}`,
    p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  return { j, estanciaId, paciente: nombreCompleto };
}

async function contexto(
  browser: Browser,
  viewport: { width: number; height: number } = { width: 1280, height: 860 },
): Promise<BrowserContext> {
  const telefono = viewport.width < 900;
  return browser.newContext({
    viewport,
    hasTouch: telefono,
    isMobile: telefono,
    acceptDownloads: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrar(ctx: BrowserContext, j: Jefatura, nombre = j.residente): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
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

async function ficha(page: Page, p: Paciente): Promise<Locator> {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  const f = page.getByRole("dialog", { name: p.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function abrirAgregar(page: Page, f: Locator): Promise<Locator> {
  const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.click();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(modal).toBeVisible();
  return modal;
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** La primera hoja del PDF como imagen (lo que sale en papel), si hay capturas y pdftoppm. */
function fotoPdf(pdf: Buffer, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  const archivo = `${RAIZ}/${nombre}.pdf`;
  writeFileSync(archivo, pdf);
  try {
    execFileSync("pdftoppm", [
      "-png",
      "-r",
      "80",
      "-f",
      "1",
      "-l",
      "1",
      "-singlefile",
      archivo,
      `${RAIZ}/${nombre}`,
    ]);
  } catch {
    // Sin pdftoppm no hay imagen; la prueba ya revisó el texto.
  } finally {
    execFileSync("rm", ["-f", archivo]);
  }
}

/** El último pendiente abierto del paciente con ese tipo: id · descripción · datos. */
function ultimo(p: Paciente, tipo: string): { id: string; descripcion: string; datos: string } {
  const [id, descripcion, datos] = psql(
    `select id || '|' || coalesce(descripcion, '') || '|' || datos::text from public.pendientes
      where estancia_id = '${p.estanciaId}' and tipo = '${tipo}' and estado = 'abierto'
      order by creado_en desc limit 1`,
  ).split("|");
  return { id, descripcion, datos };
}

/** Folio de la hoja con que se cumplió el primer tiempo: «formato» o vacío si sigue en «pedir». */
const hojaDe = (id: string) =>
  psql(`select coalesce((select f.formato from public.pendiente_solicitudes s
                           join public.formatos_emitidos f on f.id = s.formato_emitido_id
                          where s.pendiente_id = '${id}' and s.deshecha_en is null), '')`);

// ── A. Interconsulta con su servicio ─────────────────────────────────────────────
test("1280 interconsulta: texto, tipo y servicio de un toque; fuera de la unidad → 4-30-8 con el servicio", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Interconsulta");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  const f = await ficha(page, p);
  let modal = await abrirAgregar(page, f);
  // n1: un solo camino. Al elegir «Valoración o interconsulta», «Servicio» se abre solo.
  await agregarPendiente(modal, {
    texto: "Valorar riesgo de sangrado",
    tipo: "interconsulta",
    agregar: false,
  });
  // Dentro de la unidad por omisión.
  await expect(modal.locator('[data-ambito="dentro"]').locator("xpath=..")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(modal.locator('[data-servicio="Medicina interna"]')).toBeVisible();
  await foto(page, "1280-1-interconsulta-servicio");
  await modal.locator('[data-servicio="Medicina interna"]').click();
  await modal.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "interconsulta").descripcion, { timeout: 15_000 })
    .toBe("Valorar riesgo de sangrado");
  // … y Cardiología fuera: varias a la vez (por texto).
  modal = await abrirAgregar(page, f);
  await agregarPendiente(modal, {
    texto: "Valoración de la arritmia",
    tipo: "interconsulta",
    fuera: true,
    servicio: "Cardiología",
  });
  await expect(modal).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "interconsulta").descripcion, { timeout: 15_000 })
    .toBe("Valoración de la arritmia");
  const fuera = ultimo(p, "interconsulta");
  expect(JSON.parse(fuera.datos)).toMatchObject({
    escrito: true,
    servicio: "Cardiología",
    ambito: "fuera",
    formato: "referencia",
  });
  const r = f.locator(`[id="pendiente-${fuera.id}"] > button`);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: Valoración de la arritmia/, {
    timeout: 20_000,
  });
  await expect(f).toContainText("Valorar riesgo de sangrado");
  await foto(page, "1280-2-dos-interconsultas");
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  const pdf = await imprimirFormato(page, hoja);
  fotoPdf(pdf, "1280-2b-hoja-4-30-8");
  const texto = await textoDePdf(pdf);
  expect(texto).toContain("Cardiología");
  expect(texto).toMatch(/4-30-8/);
  expect(hojaDe(fuera.id)).toBe("referencia");
  await expect(f.locator(`[id="pendiente-${fuera.id}"]`)).toContainText(
    "Revisar si ya contestó: Valoración de la arritmia",
    { timeout: 20_000 },
  );
  await ctx.close();
});

// ── B. Escrito con su categoría ─────────────────────────────────────────────────
test("1280 escrito: «Solicitar PCR de tuberculosis» como Laboratorio → solicitud con el texto → recabar", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Escrito");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  const f = await ficha(page, p);
  const modal = await abrirAgregar(page, f);
  // Sin texto no hay «Tipo»; la primera letra lo trae con su lista abierta y «Pendiente simple».
  await expect(modal.locator('[data-renglon="tipo"]')).toHaveCount(0);
  await modal.getByLabel("Pendiente", { exact: true }).fill("S");
  await expect(modal.getByRole("radio", { name: /^Pendiente simple/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await agregarPendiente(modal, {
    texto: "Solicitar PCR de tuberculosis",
    tipo: "laboratorio",
    agregar: false,
  });
  await foto(page, "1280-3-escrito-con-categoria");
  await modal.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "lab_especial").descripcion, { timeout: 15_000 })
    .toBe("Solicitar PCR de tuberculosis");
  const lab = ultimo(p, "lab_especial");
  expect(JSON.parse(lab.datos)).toMatchObject({ escrito: true });
  const r = f.locator(`[id="pendiente-${lab.id}"] > button`);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: Solicitar PCR de tuberculosis/, {
    timeout: 20_000,
  });
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  const pdfLab = await imprimirFormato(page, hoja);
  fotoPdf(pdfLab, "1280-3b-hoja-laboratorio");
  const texto = await textoDePdf(pdfLab);
  expect(texto).toContain("Solicitar PCR de tuberculosis");
  expect(hojaDe(lab.id)).toBe("estudios");
  await expect(f.locator(`[id="pendiente-${lab.id}"]`)).toContainText(
    "Recabar resultado: Solicitar PCR de tuberculosis",
    { timeout: 20_000 },
  );

  // Pendiente simple: sin categoría; se cierra con un toque (p9), sin hoja.
  const otra = await abrirAgregar(page, f);
  await agregarPendiente(otra, { texto: "Llamar a trabajo social" });
  await expect(otra).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "otro").descripcion, { timeout: 15_000 })
    .toBe("Llamar a trabajo social");
  const simple = ultimo(p, "otro");
  await f.locator(`[id="pendiente-${simple.id}"] > button`).click();
  await expect(page.getByRole("dialog", { name: "¿Quedó hecho?" })).toHaveCount(0);
  await expect
    .poll(() => psql(`select estado from public.pendientes where id = '${simple.id}'`), {
      timeout: 15_000,
    })
    .toBe("resuelto");
  await ctx.close();
});

// ── B2. Hb posquirúrgica: un tipo más de la lista (n1) ───────────────────────────
test("1280 Hb posquirúrgica: «Tipo» → Hb posquirúrgica se guarda con su tipo y su texto; con una abierta se puede pedir otra", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Hb Manual");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  let f = await ficha(page, p);
  // Sin operar (0640): «Hb posquirúrgica» se ve, apagada, con «No está operado».
  const antes = await abrirAgregar(page, f);
  await antes.getByLabel("Pendiente", { exact: true }).fill("Hb de control");
  const hb = antes.locator('[data-categoria="hb_posquirurgica"]');
  await expect(hb).toBeDisabled();
  await expect(hb).toContainText("No está operado");
  await antes.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(antes).toBeHidden();
  // Operado (cirugía realizada, como la deja la programación): ya se pide.
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                     entrada_quirofano, salida_quirofano)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
               now() - interval '5 hours', now() - interval '3 hours'
          from public.estancias e where e.id = '${p.estanciaId}'`);
  f = await ficha(page, p);
  const modal = await abrirAgregar(page, f);
  // n1: ya no hay rápidos.
  await expect(modal.locator("[data-rapido]")).toHaveCount(0);
  await agregarPendiente(modal, { texto: "Hb de control a las 6 h", tipo: "hb_posquirurgica" });
  await expect(modal).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "hb_posquirurgica").descripcion, { timeout: 15_000 })
    .toBe("Hb de control a las 6 h");
  expect(JSON.parse(ultimo(p, "hb_posquirurgica").datos)).toMatchObject({ escrito: true });
  // Con una abierta se puede pedir otra (q1, Ángel 6-dic: «tiene que haber varios»).
  const otra = await abrirAgregar(page, f);
  await otra.getByLabel("Pendiente", { exact: true }).fill("Otra Hb");
  await expect(otra.locator('[data-categoria="hb_posquirurgica"]')).toBeEnabled();
  await expect(otra.locator('[data-categoria="hb_posquirurgica"]')).not.toContainText(
    "Ya hay uno abierto",
  );
  await agregarPendiente(otra, { texto: "Hb de control a las 24 h", tipo: "hb_posquirurgica" });
  await expect(otra).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(
      () =>
        psql(
          `select count(*) from public.pendientes where estancia_id = '${p.estanciaId}' and tipo = 'hb_posquirurgica' and estado = 'abierto'`,
        ),
      { timeout: 15_000 },
    )
    .toBe("2");
  await ctx.close();
});

// ── C. Donadores: cuántos paquetes y su solicitud de donación ─────────────────────
test("390 → 1280 donadores: tipo de sangre y paquetes de un toque; «Solicitud de donación» con la leyenda", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Donacion", "311");
  const tel = await contexto(browser, { width: 390, height: 844 });
  const page = await entrar(tel, j);
  await page.goto(`/hoy/pase?paciente=${p.estanciaId}&filtro=todos`);
  const pase = page.locator("[data-pase-telefono]");
  const agregar = pase.locator("[data-agregar-pase]");
  await esperarHidratacion(agregar);
  await agregar.tap();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await agregarPendiente(modal, {
    texto: "Donadores para la cirugía del lunes",
    tipo: "donadores",
    tipoSangre: "O+",
    paquetes: 3,
    toque: true,
    agregar: false,
  });
  await foto(page, "390-1-donadores-paquetes");
  await modal.getByRole("button", { name: "Agregar", exact: true }).tap();
  await expect(modal).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "donadores").datos, { timeout: 15_000 })
    .toContain('"paquetes": 3');
  const d = ultimo(p, "donadores");
  expect(JSON.parse(d.datos)).toEqual({ escrito: true, paquetes: 3, tipo_sangre: "O+" });
  await expect(pase).toContainText(
    "Donadores para la cirugía del lunes · 3 paquetes globulares · O+",
    {
      timeout: 20_000,
    },
  );
  await foto(page, "390-2-pase-donadores");
  await tel.close();

  const ctx = await contexto(browser);
  const esc = await entrar(ctx, j);
  const f = await ficha(esc, p);
  const r = f.locator(`[id="pendiente-${d.id}"] > button`);
  await expect(r).toHaveAccessibleName(
    /^Imprimir solicitud: Donadores para la cirugía del lunes · 3 paquetes/,
    {
      timeout: 20_000,
    },
  );
  await r.click();
  const hoja = esc.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  await expect(
    hoja.getByText(/^Salen tres tantos en dos hojas: familiar y trabajo social/).first(),
  ).toBeAttached();
  await foto(esc, "1280-4-solicitud-de-donacion");
  const pdfDon = await imprimirFormato(esc, hoja);
  fotoPdf(pdfDon, "1280-4b-hoja-solicitud-de-donacion");
  const texto = await textoDePdf(pdfDon);
  expect(texto).toContain("Solicitud de donación");
  expect(texto).toContain(
    "Se requieren 3 paquetes globulares · gestionar donación de sangre · tipo O+",
  );
  // Tres tantos en dos hojas: dos en la primera y el tercero, entero, en la segunda.
  const hojasDon = await textoPorHoja(pdfDon);
  expect(hojasDon).toHaveLength(2);
  expect(hojasDon[0]).toMatch(/para el familiar.*Tanto 1 de 3.*para trabajo social.*Tanto 2 de 3/i);
  expect(hojasDon[0]).not.toMatch(/para banco de sangre/i);
  expect(hojasDon[1]).toMatch(/para banco de sangre.*Transfusiones previas.*Firma.*Tanto 3 de 3/i);
  expect(hojaDe(d.id)).toBe("transfusion");
  expect(
    psql(`select f.contenido ->> 'donacion' from public.pendiente_solicitudes s
            join public.formatos_emitidos f on f.id = s.formato_emitido_id
           where s.pendiente_id = '${d.id}' and s.deshecha_en is null`),
  ).toBe("true");
  await expect(f.locator(`[id="pendiente-${d.id}"]`)).toContainText(
    "Confirmar que llegaron: Donadores para la cirugía del lunes",
    { timeout: 20_000 },
  );

  // La reimpresión sale igual: dos tantos y uno.
  await f.getByRole("button", { name: "Abrir todo" }).click();
  await f.getByRole("button", { name: /^Formatos/ }).click();
  const lista = esc.getByRole("dialog", { name: "Formatos" });
  await lista.getByRole("button", { name: /folio 000001/ }).click();
  const re = esc.getByRole("dialog", { name: /^Reimprimir/ });
  await expect(re).toBeVisible({ timeout: 20_000 });
  const hojasRe = await textoPorHoja(await imprimirFormato(esc, re));
  expect(hojasRe.map((t) => t.match(/Tanto \d de 3/g))).toEqual([
    ["Tanto 1 de 3", "Tanto 2 de 3"],
    ["Tanto 3 de 3"],
  ]);
  expect(hojasRe[0]).toContain("Reimpresión");
  await ctx.close();
});

// ── Un nombre largo no rompe nada ────────────────────────────────────────────────
const LARGO =
  "Solicitar a Medicina interna la valoración de la anemia crónica con sangrado digestivo alto reciente, biometría de control, ferritina, perfil de hierro y transferrina antes de la cirugía programada";

test("nombre largo: tarjeta del pase (390), modo pendientes (390 y 1280) y censo impreso", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Nombre Largo", "312");
  const dsp = await dispositivoDe(j.servicioId, j.residente);
  const { error } = await dsp.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: p.estanciaId,
    p_tipo: "interconsulta",
    p_descripcion: LARGO,
    p_datos: { escrito: true, servicio: "Medicina interna", ambito: "dentro" },
  } as never);
  if (error) throw new Error(`pendiente: ${error.message}`);

  for (const ancho of [390, 1280]) {
    const ctx = await contexto(browser, { width: ancho, height: ancho < 900 ? 844 : 860 });
    const page = await entrar(ctx, j);
    const sinDesborde = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    if (ancho < 900) {
      await page.goto(`/hoy/pase?paciente=${p.estanciaId}&filtro=todos`);
      const pase = page.locator("[data-pase-telefono]");
      await expect(pase).toContainText("Solicitar a Medicina interna la valoración", {
        timeout: 20_000,
      });
      expect(await sinDesborde()).toBe(true);
      await foto(page, "390-3-pase-nombre-largo");
    }
    await page.goto("/pendientes?vista=modo");
    // El modo lo recorta con «…» donde no cabe: lo visible empieza igual.
    await expect(
      page
        .getByText(/Solicitar a Medicina interna la valoración/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: 20_000 });
    expect(await sinDesborde()).toBe(true);
    await foto(page, `${ancho}-modo-pendientes-nombre-largo`);
    if (ancho >= 900) {
      await page.goto("/censo");
      const boton = page.getByRole("button", { name: "Imprimir censo" });
      await esperarHidratacion(boton);
      const { servidos, soltar } = await capturarPdfs(page, "**/api/censo/impreso");
      try {
        await boton.click();
        await expect.poll(() => servidos.length, { timeout: 45_000 }).toBeGreaterThan(0);
      } finally {
        await soltar();
      }
      const modal = page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-vista-previa]") })
        .last();
      await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
        timeout: 45_000,
      });
      const censo = servidos[servidos.length - 1].pdf;
      fotoPdf(censo, "1280-censo-impreso-nombre-largo");
      const texto = await textoDePdf(censo);
      expect(texto).toContain("Solicitar a Medicina interna");
    }
    await ctx.close();
  }
});
