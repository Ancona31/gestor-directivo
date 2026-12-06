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
import { nssFicticio } from "./apoyo/censo";
import { capturarPdfs, imprimirFormato, textoDePdf } from "./apoyo/impresion";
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
    await page.getByLabel("PIN nuevo").fill("3141");
    await page.getByLabel("Escríbelo otra vez").fill("3141");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return page;
}

async function ficha(page: Page, p: Paciente): Promise<Locator> {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  const f = page
    .getByRole("complementary", { name: p.paciente })
    .or(page.getByRole("region", { name: p.paciente, exact: true }));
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
test("1280 interconsulta: servicio de un toque, fuera de la unidad → 4-30-8 con el servicio", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Interconsulta");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  const f = await ficha(page, p);
  let modal = await abrirAgregar(page, f);
  await modal.locator('[data-rapido="interconsulta"]').click();
  const inter = page.getByRole("dialog", { name: "Valoración o interconsulta" });
  await expect(inter.locator("[data-elegir-interconsulta]")).toBeVisible();
  // Dentro de la unidad por omisión.
  await expect(inter.getByRole("radio", { name: /Dentro de la unidad/ })).toBeChecked();
  await foto(page, "1280-1-interconsulta-servicio");
  // Medicina interna dentro (un toque) …
  await inter.locator('[data-servicio="Medicina interna"]').click();
  await expect(inter).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "interconsulta").descripcion, { timeout: 15_000 })
    .toBe("Medicina interna");
  // … y Cardiología fuera: el chip no se esconde (varias a la vez).
  modal = await abrirAgregar(page, f);
  await modal.locator('[data-rapido="interconsulta"]').click();
  await inter.locator("label").filter({ hasText: "Fuera · 4-30-8" }).click();
  await expect(inter.getByRole("radio", { name: /Fuera de la unidad/ })).toBeChecked();
  await inter.locator('[data-servicio="Cardiología"]').click();
  await expect(inter).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "interconsulta").descripcion, { timeout: 15_000 })
    .toBe("Cardiología");
  const fuera = ultimo(p, "interconsulta");
  expect(JSON.parse(fuera.datos)).toMatchObject({
    servicio: "Cardiología",
    ambito: "fuera",
    formato: "referencia",
  });
  const r = f.locator(`[id="pendiente-${fuera.id}"] > button`);
  await expect(r).toHaveAccessibleName(
    /^Imprimir solicitud: Interconsulta a Cardiología · fuera de la unidad/,
    { timeout: 20_000 },
  );
  await expect(f).toContainText("Interconsulta a Medicina interna");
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
    "Revisar si ya contestó la interconsulta a Cardiología",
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
  await modal.getByLabel("Pendiente", { exact: true }).fill("Solicitar PCR de tuberculosis");
  // Pendiente simple elegido al abrir; «¿Qué es?» abre la lista y un toque cambia la categoría.
  await expect(modal.locator('[data-renglon="categoria"] [data-valor]')).toHaveText(
    "Pendiente simple",
  );
  await modal.locator('[data-renglon="categoria"] > button').click();
  await expect(modal.getByRole("radio", { name: /^Pendiente simple/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await modal.locator('[data-categoria="laboratorio"]').click();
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

  // Pendiente simple: sin categoría, un solo paso; se cierra sin nota.
  const otra = await abrirAgregar(page, f);
  await otra.getByLabel("Pendiente", { exact: true }).fill("Llamar a trabajo social");
  await otra.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(otra).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "otro").descripcion, { timeout: 15_000 })
    .toBe("Llamar a trabajo social");
  const simple = ultimo(p, "otro");
  await f.locator(`[id="pendiente-${simple.id}"] > button`).click();
  const hecho = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  await expect(hecho).toBeVisible();
  await hecho.getByRole("button", { name: "Hecho", exact: true }).click();
  await expect
    .poll(() => psql(`select estado from public.pendientes where id = '${simple.id}'`), {
      timeout: 15_000,
    })
    .toBe("resuelto");
  await ctx.close();
});

// ── B2. Hb posquirúrgica a mano: dentro de «¿Qué es?» → Laboratorio (z1) ───────────
test("1280 Hb posquirúrgica a mano: «¿Qué es?» → Hb posquirúrgica se guarda con su tipo de siempre", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Hb Manual");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  const f = await ficha(page, p);
  const modal = await abrirAgregar(page, f);
  // Ya no es rápido; «Laboratorios» sigue de un toque.
  await expect(modal.locator('[data-rapido="hb_posquirurgica"]')).toHaveCount(0);
  await expect(modal.locator('[data-rapido="actualizar_labs"]')).toBeVisible();
  await modal.getByLabel("Pendiente", { exact: true }).fill("Hb de control");
  await modal.locator('[data-renglon="categoria"] > button').click();
  await modal.locator('[data-categoria="hb_posquirurgica"]').click();
  await expect(modal.locator('[data-renglon="categoria"] [data-valor]')).toHaveText(
    "Hb posquirúrgica",
  );
  await modal.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => ultimo(p, "hb_posquirurgica").id, { timeout: 15_000 }).not.toBe("");
  // Con una abierta, ya no se ofrece.
  const otra = await abrirAgregar(page, f);
  await otra.getByLabel("Pendiente", { exact: true }).fill("Otra Hb");
  await otra.locator('[data-renglon="categoria"] > button').click();
  await expect(otra.locator('[data-categoria="laboratorio"]')).toBeVisible();
  await expect(otra.locator('[data-categoria="hb_posquirurgica"]')).toHaveCount(0);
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
  // Los 8 rápidos a la vista, sin «Más» (z1).
  await modal.locator('[data-rapido="donadores"]').tap();
  const don = page.getByRole("dialog", { name: "Donadores de sangre" });
  await expect(don.locator("[data-elegir-donacion]")).toBeVisible();
  await don.locator('[data-tipo-sangre="O+"]').tap();
  await foto(page, "390-1-donadores-paquetes");
  await don.locator('[data-paquetes="3"]').tap();
  await expect(don).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => ultimo(p, "donadores").datos, { timeout: 15_000 })
    .toContain('"paquetes": 3');
  const d = ultimo(p, "donadores");
  expect(JSON.parse(d.datos)).toEqual({ paquetes: 3, tipo_sangre: "O+" });
  await expect(pase).toContainText("Donadores de sangre · 3 paquetes globulares · O+", {
    timeout: 20_000,
  });
  await foto(page, "390-2-pase-donadores");
  await tel.close();

  const ctx = await contexto(browser);
  const esc = await entrar(ctx, j);
  const f = await ficha(esc, p);
  const r = f.locator(`[id="pendiente-${d.id}"] > button`);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: Donadores de sangre · 3 paquetes/, {
    timeout: 20_000,
  });
  await r.click();
  const hoja = esc.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  await foto(esc, "1280-4-solicitud-de-donacion");
  const pdfDon = await imprimirFormato(esc, hoja);
  fotoPdf(pdfDon, "1280-4b-hoja-solicitud-de-donacion");
  const texto = await textoDePdf(pdfDon);
  expect(texto).toContain("Solicitud de donación");
  expect(texto).toContain(
    "Se requieren 3 paquetes globulares · gestionar donación de sangre · tipo O+",
  );
  expect(texto).toMatch(/para el familiar/i);
  expect(hojaDe(d.id)).toBe("transfusion");
  expect(
    psql(`select f.contenido ->> 'donacion' from public.pendiente_solicitudes s
            join public.formatos_emitidos f on f.id = s.formato_emitido_id
           where s.pendiente_id = '${d.id}' and s.deshecha_en is null`),
  ).toBe("true");
  await expect(f.locator(`[id="pendiente-${d.id}"]`)).toContainText(
    "Confirmar donadores · 3 paquetes globulares",
    { timeout: 20_000 },
  );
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
    await page.goto("/pendientes");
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
      const modal = page.getByRole("dialog").filter({ has: page.locator("[data-vista-previa]") });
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
