import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import {
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { nssFicticio, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import {
  bajarDelPanel,
  capturarPdfs,
  comparticiones,
  impresiones,
  impresoraDeIOS,
  IPAD,
  IPAD_INSTALADA,
  loQueSaleAlPapel,
  MAC,
  modoCompartir,
  PC_TACTIL,
  simularAparato,
  simularCompartir,
  simularImpresora,
  sinDialogo,
  textoDePdf,
  UA_IPAD,
  type Aparato,
} from "./apoyo/impresion";
import { esperarHidratacion, recibeToques } from "./apoyo/reposo";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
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

/**
 * Imprimir que no falla en silencio (t2-impresion, docs/estado/reportes/t2-impresion.md):
 *  - Escritorio (ficha, «Formatos», censo y modo pendientes): «Imprimir» llama a `window.print`
 *    (aquí contado, con sus `beforeprint`/`afterprint`) con las hojas a 300 ppp; con el diálogo
 *    abierto se marca sin preguntar; si el navegador no lo abre, no se marca y se dice.
 *  - Teléfono (hoja de compartir simulada, que exige el toque como la real): compartida → hecho;
 *    cancelada → no hecho y se dice; bloqueada → respaldo visible; sin hoja → pestaña.
 *  - La vista previa enseña TODAS las hojas (imágenes de pdf.js, no un <iframe>).
 *  - El modal del censo abre siempre: varias veces, a media salida y tras navegar sin recargar.
 *  - «Anexar recomendaciones»: 44 px, sin desbordar a 320/390/1280, y de verdad quita el anexo.
 * Con PW_WEBKIT=<ejecutable> las de teléfono corren además en WebKit con un iPhone emulado.
 * Datos ficticios; nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };
const WEBKIT = process.env.PW_WEBKIT;

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

function solicitud(pendienteId: string): string {
  return psql(`select coalesce(string_agg(s.modo || ' ' || coalesce(s.folio::text, '-'), ','), 'ninguna')
                 from public.pendiente_solicitudes s
                where s.pendiente_id = '${uuid(pendienteId)}' and s.deshecha_en is null`);
}
const hojasEmitidas = (pendienteId: string) =>
  psql(`select count(*) from public.formatos_emitidos where pendiente_id = '${uuid(pendienteId)}'`);

interface Escenario {
  j: Jefatura;
  estancias: Record<string, string>;
  crear: (cama: string, tipo: string) => Promise<string>;
}

/** Servicio nuevo con pacientes en las camas dadas y el piso limpio de pendientes. */
async function escenario(camas: string[]): Promise<Escenario> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const estancias: Record<string, string> = {};
  for (const cama of camas) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Impresion ${cama} ${sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1960OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_cama: cama,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias[cama] = (data as { estancia_id: string }).estancia_id;
  }
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(),
               cierre_decision = 'no_aplica'
         where servicio_id = '${uuid(j.servicioId)}' and estado = 'abierto'`);
  const crear = async (cama: string, tipo: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancias[cama],
      p_tipo: tipo,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { j, estancias, crear };
}

/** El navegador del teléfono: Chromium o, con PW_WEBKIT, WebKit (se cierra con el contexto). */
async function navegadorTelefono(browser: Browser, motor: "chromium" | "webkit") {
  return motor === "webkit" ? webkit.launch({ executablePath: WEBKIT }) : browser;
}

async function contexto(
  browser: Browser,
  vista: { width: number; height: number },
  guiones: (() => void)[],
): Promise<BrowserContext> {
  const telefono = vista.width < 640;
  const ctx = await browser.newContext({
    viewport: vista,
    hasTouch: telefono,
    isMobile: telefono && browser.browserType().name() !== "firefox",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
  for (const g of guiones) await ctx.addInitScript(g);
  return ctx;
}

async function entrar(ctx: BrowserContext, servicioId: string, nombre: string): Promise<Page> {
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(servicioId, nombre)}`);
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

async function abrirSolicitudEnFicha(page: Page, estanciaId: string, pendienteId: string) {
  // Tras marcar, la app refresca la ruta: si esa navegación interrumpe esta, se intenta otra vez.
  for (let i = 0; ; i++) {
    try {
      await page.goto(`/censo?paciente=${estanciaId}`);
      break;
    } catch (e) {
      if (i >= 2 || !/interrupted/.test(String(e))) throw e;
      await page.waitForTimeout(500);
    }
  }
  const r = page.locator(`[id="pendiente-${pendienteId}"] > button`).filter({ visible: true });
  await expect(r).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(r);
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  await expect(hoja.locator("[data-hoja-previa]").first()).toBeVisible({ timeout: 45_000 });
  return hoja;
}

// ── Escritorio ───────────────────────────────────────────────────────────────────────────────

/** 300 ppp en carta (8.5"): 2550 px de ancho. */
const ANCHO_CARTA_300 = 2550;

test("escritorio, desde el modo pendientes: «Imprimir» llama a window.print y, con el diálogo abierto, se marca", async ({
  browser,
}) => {
  const e = await escenario(["301"]);
  const id = await e.crear("301", "actualizar_labs");
  const ctx = await contexto(browser, ESCRITORIO, [simularImpresora]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes?vista=modo");
  const modo = page.locator("[data-modo-escritorio]");
  const empezar = modo.locator("[data-caja=mio] [data-empezar]");
  await expect(empezar).toBeVisible();
  await esperarHidratacion(empezar);
  await empezar.click();
  const hacer = modo.locator("[data-hacer]").filter({ visible: true }).first();
  await expect(hacer).toContainText("Imprimir solicitud", { timeout: 20_000 });
  await recibeToques(page);
  await hacer.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  // Abrir el modal no gasta folio: la vista previa no registra nada.
  expect(hojasEmitidas(id)).toBe("0");
  await hoja.locator("[data-imprimir-formato]").click();
  // El diálogo de impresión del sistema, con la hoja a 300 ppp. Sin preguntas: se cierra y marca.
  await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
  const im = await impresiones(page);
  expect(im.hojas).toEqual([1]);
  expect(im.anchos[0]).toBeGreaterThanOrEqual(ANCHO_CARTA_300);
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("impresa 1");
  expect(hojasEmitidas(id)).toBe("1");
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
  await expect(page.locator("[data-pregunta-impresa]")).toHaveCount(0);
  await ctx.close();
});

test("escritorio, ficha: si el navegador no abre el diálogo, no se marca y lo dice; «Imprimir otra vez» sí", async ({
  browser,
}) => {
  const e = await escenario(["302"]);
  const id = await e.crear("302", "actualizar_labs");
  const ctx = await contexto(browser, ESCRITORIO, [simularImpresora]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  // Abrir y cerrar no gasta folios.
  for (let i = 0; i < 2; i++) {
    const hoja = await abrirSolicitudEnFicha(page, e.estancias["302"], id);
    await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(hoja).toBeHidden();
  }
  expect(hojasEmitidas(id)).toBe("0");
  const hoja = await abrirSolicitudEnFicha(page, e.estancias["302"], id);
  await sinDialogo(page, true);
  await hoja.locator("[data-imprimir-formato]").click();
  const alerta = hoja.locator('[data-panel-entrega="atencion"]');
  await expect(alerta).toContainText("El navegador no abrió el diálogo de impresión", {
    timeout: 45_000,
  });
  expect((await impresiones(page)).llamadas).toBe(1);
  await expect(alerta.locator("[data-abrir-documento]")).toBeVisible();
  const pdf = await bajarDelPanel(page, alerta);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(solicitud(id)).toBe("ninguna");
  expect(hojasEmitidas(id)).toBe("1");
  // Otra vez, ahora el diálogo sí se abre: la MISMA hoja (sin otro folio), marcada.
  await sinDialogo(page, false);
  const otraVez = hoja.locator("[data-imprimir-formato]");
  await expect(otraVez).toHaveText(/Imprimir otra vez/);
  await otraVez.click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  expect((await impresiones(page)).llamadas).toBe(2);
  await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("impresa 1");
  expect(hojasEmitidas(id)).toBe("1");
  await ctx.close();
});

test("escritorio, «Formatos» de la ficha (4-30-200, sin pendiente): «Imprimir» llama a window.print", async ({
  browser,
}) => {
  const e = await escenario(["306"]);
  const ctx = await contexto(browser, ESCRITORIO, [simularImpresora]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto(`/censo?paciente=${e.estancias["306"]}`);
  const f = page.getByRole("dialog", { name: /Paciente Prueba Impresion 306/ });
  await expect(f).toBeVisible({ timeout: 20_000 });
  const mas = f.getByRole("button", { name: "Abrir todo" });
  await esperarHidratacion(mas);
  await mas.click();
  await f.getByRole("button", { name: /^Formatos/ }).click();
  const lista = page.getByRole("dialog", { name: "Formatos" });
  await lista.getByRole("button", { name: /^4-30-200/ }).click();
  const hoja = page.getByRole("dialog", { name: /Imprimir · 4-30-200/ });
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  // «Para ser atendido por» se abre en su renglón y un toque elige (m2).
  await hoja.locator('[data-renglon="para"] > button').click();
  await hoja.getByRole("radio", { name: "Cardiología", exact: true }).click();
  // La vista previa nueva sale 450 ms después del cambio: se espera a que empiece y termine (si
  // no, el clic puede caer justo cuando «Imprimir» se desactiva para la vista nueva).
  await page.waitForTimeout(700);
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled({ timeout: 20_000 });
  await hoja.locator("[data-imprimir-formato]").click();
  await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
  expect((await impresiones(page)).anchos[0]).toBeGreaterThanOrEqual(ANCHO_CARTA_300);
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await ctx.close();
});

// ── Teléfono: hoja de compartir ──────────────────────────────────────────────────────────────

for (const motor of WEBKIT ? (["chromium", "webkit"] as const) : (["chromium"] as const)) {
  test(`teléfono (${motor}): compartida → hecho; cancelada → no; bloqueada → respaldo; sin hoja → pestaña`, async ({
    browser,
  }) => {
    const e = await escenario(["303", "304", "305"]);
    const a = await e.crear("303", "actualizar_labs");
    const b = await e.crear("304", "actualizar_labs");
    const d = await e.crear("305", "actualizar_labs");
    const nav = await navegadorTelefono(browser, motor);
    const ctx = await contexto(nav, TELEFONO, [simularCompartir]);
    const page = await entrar(ctx, e.j.servicioId, e.j.residente);

    // 1) Se cierra la hoja de compartir sin elegir (AbortError): no se marca y se dice.
    let hoja = await abrirSolicitudEnFicha(page, e.estancias["303"], a);
    await modoCompartir(page, "AbortError");
    await hoja.locator("[data-imprimir-formato]").click();
    await expect(
      hoja
        .getByRole("status")
        .filter({ hasText: "No se compartió, así que no se marcó como hecho." }),
    ).toBeVisible({ timeout: 45_000 });
    expect(solicitud(a)).toBe("ninguna");
    let c = await comparticiones(page);
    expect(c.llamadas).toBe(1);
    expect(c.tipos).toEqual(["application/pdf"]);
    // Otro intento con la MISMA hoja (sin otro folio): se comparte y ahora sí se marca.
    await modoCompartir(page, "resolver");
    await hoja.locator("[data-compartir-formato]").click();
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    await expect.poll(() => solicitud(a), { timeout: 15_000 }).toBe("impresa 1");
    expect(hojasEmitidas(a)).toBe("1");
    await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();

    // 2) El navegador no la abre (NotAllowedError): respaldo visible, nada marcado.
    hoja = await abrirSolicitudEnFicha(page, e.estancias["304"], b);
    await modoCompartir(page, "NotAllowedError");
    await hoja.locator("[data-imprimir-formato]").click();
    const alerta = hoja.locator('[data-panel-entrega="atencion"]');
    await expect(alerta).toContainText("No se abrió la hoja de compartir", {
      timeout: 45_000,
    });
    await expect(alerta.locator("[data-abrir-documento]")).toBeVisible();
    await expect(alerta.locator("[data-descargar-documento]")).toBeVisible();
    await expect(hoja.locator("[data-compartir-formato]")).toBeVisible();
    expect(solicitud(b)).toBe("ninguna");
    await hoja.getByLabel("Cerrar").click();
    await expect(hoja).toBeHidden();
    expect(solicitud(b)).toBe("ninguna");

    // 3) Sin hoja de compartir: el PDF en otra pestaña; no se marca y se dice.
    hoja = await abrirSolicitudEnFicha(page, e.estancias["305"], d);
    await modoCompartir(page, "sin_compartir");
    const [pestana] = await Promise.all([
      ctx.waitForEvent("page", { timeout: 45_000 }),
      hoja.locator("[data-imprimir-formato]").click(),
    ]);
    // (Sin visor de PDF, la pestaña nueva lo descarga: basta con que se abrió.)
    expect(pestana).toBeTruthy();
    await pestana.close();
    await expect(hoja.locator('[data-panel-entrega="info"]')).toContainText(
      "no se marcó como hecho",
    );
    await expect(hoja.locator("[data-abrir-formato]")).toBeVisible();
    expect(solicitud(d)).toBe("ninguna");
    // La hoja de compartir se llamó siempre con el toque vigente.
    c = await comparticiones(page);
    expect(c.conToque.every(Boolean)).toBe(true);
    await ctx.close();
    if (nav !== browser) await nav.close();
  });
}

// ── Censo: vista previa con todas las hojas, imprimir y compartir ────────────────────────────

/** Un servicio con `n` pacientes ficticios (un solo dispositivo para todos los ingresos). */
async function censoGrande(n: number): Promise<ServicioCenso> {
  const s = await sembrarCensoIngreso();
  const d = await dispositivoDe(s.servicioId, s.residente);
  for (let i = 0; i < n; i++) {
    const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Hojas ${i + 1} ${s.sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1970OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_cama: `${i + 1}`,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
  }
  return s;
}

async function abrirCenso(page: Page, telefono: boolean): Promise<Locator> {
  if (telefono) {
    const b = page.getByRole("button", { name: "Opciones del censo" });
    await esperarHidratacion(b);
    await b.click();
    await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
  } else {
    const b = page.getByRole("button", { name: "Imprimir censo" });
    await esperarHidratacion(b);
    await b.click();
  }
  const modal = page.getByRole("dialog", { name: "Imprimir censo" });
  await expect(modal).toBeVisible({ timeout: 10_000 });
  return modal;
}

async function previaLista(modal: Locator): Promise<number> {
  await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
    timeout: 45_000,
  });
  const visor = modal.locator("[data-visor-pdf]");
  // Lista: sin indicador y con tantas hojas dibujadas como dice el servidor (X-Censo-Hojas).
  await expect
    .poll(
      async () => {
        const ocupado = await visor.getAttribute("aria-busy");
        const servidor = (await modal.locator("[data-hojas-impreso]").textContent())?.trim();
        const dibujadas = await visor.locator("[data-hoja-previa]").count();
        return ocupado !== "true" && servidor === String(dibujadas);
      },
      { timeout: 45_000 },
    )
    .toBe(true);
  const total = await visor.locator("[data-hoja-previa]").count();
  await expect(visor.locator("[data-hojas-previa]")).toHaveAttribute(
    "data-hojas-previa",
    String(total),
  );
  return total;
}

for (const [vista, motor] of [
  [ESCRITORIO, "chromium"],
  [TELEFONO, "chromium"],
  ...(WEBKIT ? [[TELEFONO, "webkit"] as const] : []),
] as const) {
  const telefono = vista.width < 640;
  test(`censo ${vista.width} (${motor}): la vista previa enseña todas las hojas y sale completo`, async ({
    browser,
  }) => {
    const s = await censoGrande(60);
    const nav = await navegadorTelefono(browser, motor);
    const ctx = await contexto(nav, vista, [simularImpresora, simularCompartir]);
    const page = await entrar(ctx, s.servicioId, s.residente);
    await page.goto("/censo");
    const modal = await abrirCenso(page, telefono);
    const total = await previaLista(modal);
    expect(total).toBeGreaterThan(1);
    await expect(modal.locator("[data-hojas-impreso]")).toHaveText(String(total));
    // Cada hoja es una imagen real (no la primera repetida) y se llega a la última desplazando.
    const anchos = await modal
      .locator("[data-hoja-previa]")
      .evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).naturalWidth));
    expect(anchos.every((a) => a > 100)).toBe(true);
    const ultima = modal.locator(`[data-hoja-previa="${total}"]`);
    await ultima.scrollIntoViewIfNeeded();
    await expect(ultima).toBeInViewport();
    await expect(modal.locator("[data-hoja-actual]")).toHaveText(`Hoja ${total} de ${total}`);

    if (telefono) {
      await modoCompartir(page, "AbortError");
      await modal.locator("[data-imprimir-modal]").click();
      await expect(modal.getByRole("status").filter({ hasText: "No se compartió" })).toBeVisible();
      await modoCompartir(page, "resolver");
      await modal.locator("[data-imprimir-modal]").click();
      await expect(page.getByText("Censo listo")).toBeVisible();
      expect((await comparticiones(page)).conToque).toEqual([true, true]);
    } else {
      await modal.locator("[data-imprimir-modal]").click();
      await expect
        .poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 })
        .toBe(1);
      // Al papel van TODAS las hojas.
      expect((await impresiones(page)).hojas).toEqual([total]);
      await expect(modal.locator('[data-panel-entrega="info"]')).toContainText(
        "Se abrió el diálogo de impresión",
      );
      const pdf = await bajarDelPanel(page, modal);
      expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    }
    await ctx.close();
    if (nav !== browser) await nav.close();
  });
}

// ── Censo: el modal abre siempre ─────────────────────────────────────────────────────────────

for (const vista of [ESCRITORIO, TELEFONO]) {
  const telefono = vista.width < 640;
  test(`censo ${vista.width}: el modal de impresión abre siempre (repetido, a media salida, tras navegar)`, async ({
    browser,
  }) => {
    const s = await censoGrande(2);
    const ctx = await contexto(browser, vista, []);
    const page = await entrar(ctx, s.servicioId, s.residente);
    await page.goto("/censo");
    await page.evaluate(() => ((window as unknown as { __sinRecargar: number }).__sinRecargar = 1));
    const cerrar = async (modal: Locator) => {
      await modal.getByRole("button", { name: "Cerrar", exact: true }).click();
      await expect(modal).toBeHidden();
    };
    for (let i = 0; i < 3; i++) await cerrar(await abrirCenso(page, telefono));

    // Reabrir a media salida (la animación de cierre aún corre): antes quedaba invisible.
    for (const espera of [60, 150, 300]) {
      const modal = await abrirCenso(page, telefono);
      await page.waitForTimeout(400);
      if (telefono) {
        await modal.getByRole("button", { name: "Cerrar", exact: true }).click();
        await page.getByRole("button", { name: "Opciones del censo" }).click();
        await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
      } else {
        await page.evaluate(async (ms) => {
          document
            .querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Cerrar"]')!
            .click();
          await new Promise((r) => setTimeout(r, ms));
          window.dispatchEvent(
            new KeyboardEvent("keydown", { key: "p", ctrlKey: true, bubbles: true }),
          );
        }, espera);
      }
      await expect(modal).toBeVisible();
      await expect(modal.locator("[data-imprimir-modal]")).toBeInViewport();
      await page.waitForTimeout(700);
      await expect(modal).toBeVisible();
      await cerrar(modal);
    }

    // Ir a Resumen y volver (sin recargar), varias veces. Next conserva oculta la ruta que se deja
    // (<Activity>), con su propio enlace «Censo» (aria-current): la dirección cambia antes de que
    // la pantalla de Resumen quede a la vista, y en ese instante el enlace «Censo» visible todavía
    // es el de la ruta que se va (y se oculta en seguida). Se espera a que Resumen sea la pantalla
    // visible y entonces se toca el «Censo» visible.
    const alCenso = async () => {
      await expect(page).toHaveURL(/\/hoy/);
      await expect(
        page.locator('a[href="/hoy"][aria-current="page"]:visible').first(),
      ).toBeVisible();
      await page
        .getByRole("link", { name: "Censo", exact: true })
        .filter({ visible: true })
        .first()
        .click();
    };
    for (let i = 0; i < 3; i++) {
      await page
        .getByRole("link", { name: telefono ? "Resumen" : "Resumen de piso", exact: true })
        .filter({ visible: true })
        .first()
        .click();
      await alCenso();
      await expect(page).toHaveURL(/\/censo$/);
      await cerrar(await abrirCenso(page, telefono));
    }

    // «Atrás» con el modal abierto y volver: sigue abriendo.
    await abrirCenso(page, telefono);
    await page.goBack();
    await alCenso();
    await expect(page).toHaveURL(/\/censo$/);
    // La ruta vuelve como se dejó (Next la conserva oculta): el modal puede reaparecer abierto.
    await page.waitForTimeout(1_500);
    const modal = page.getByRole("dialog", { name: "Imprimir censo" });
    if (await modal.isVisible()) await cerrar(modal);
    await cerrar(await abrirCenso(page, telefono));
    expect(
      await page.evaluate(() => (window as unknown as { __sinRecargar?: number }).__sinRecargar),
    ).toBe(1);
    await ctx.close();
  });
}

// ── «Anexar recomendaciones» ─────────────────────────────────────────────────────────────────

const ANEXO = /Recomendaciones de listos y programados/;

for (const ancho of [320, 390, 1280]) {
  test(`«Anexar recomendaciones» a ${ancho}: 44 px, sin desbordar, y quita o pone el anexo`, async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    const con = await pacienteEn(s, {
      nombre: `Paciente Prueba Anexo ${s.sufijo}`,
      cama: "1",
      protocolo: true,
    });
    await completarProtocolo(s, con.estanciaId);
    const d = await dispositivoDe(s.servicioId, s.residente);
    const r = await d.schema("app").rpc("fn_capturar_valoracion", {
      p_estancia: con.estanciaId,
      p_tipo: "vpa",
      p_resultado: "apto_con_recomendaciones",
      p_nota: "Reservar 2 paquetes globulares cruzados.",
    } as never);
    if (r.error) throw new Error(r.error.message);

    const telefono = ancho < 640;
    const ctx = await contexto(browser, { width: ancho, height: telefono ? 800 : 860 }, [
      simularImpresora,
    ]);
    const page = await entrar(ctx, s.servicioId, s.residente);
    await page.goto("/censo");
    // Cada PDF que pide el modal (vista previa), tomado al pasar por la red (no con
    // `response.body()`, que en el Chromium del CI llega vacío; ver apoyo/impresion.ts).
    const { servidos } = await capturarPdfs(page, "**/api/censo/impreso");
    /** El último PDF servido con el anexo pedido así (las peticiones canceladas pueden terminar
     * en el servidor fuera de orden). */
    const conAnexo = (valor: boolean) =>
      servidos.findLast(
        (x) =>
          (JSON.parse(x.pedido) as { opciones?: { anexoRecomendaciones?: boolean } }).opciones
            ?.anexoRecomendaciones === valor,
      )?.pdf;
    const modal = await abrirCenso(page, telefono);
    await previaLista(modal);
    const celda = modal.locator('[data-interruptor-impreso="anexo"]');
    const interruptor = celda.getByRole("switch", { name: /Anexar recomendaciones/ });
    await celda.scrollIntoViewIfNeeded();
    await expect(interruptor).toBeChecked();
    await expect.poll(() => conAnexo(true) !== undefined, { timeout: 30_000 }).toBe(true);
    expect(await textoDePdf(conAnexo(true)!)).toMatch(ANEXO);

    // Toque de 44 px como mínimo y nada se sale (ni la celda del modal, ni la página).
    const geo = await celda.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const fila = el.querySelector("label") ?? el;
      const dialogo = el.closest("dialog")!.getBoundingClientRect();
      return {
        altoFila: fila.getBoundingClientRect().height,
        izquierda: r.left - dialogo.left,
        derecha: dialogo.right - r.right,
        desborda: el.scrollWidth > el.clientWidth + 1,
        pagina: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geo.altoFila).toBeGreaterThanOrEqual(44);
    expect(geo.izquierda).toBeGreaterThanOrEqual(0);
    expect(geo.derecha).toBeGreaterThanOrEqual(0);
    expect(geo.desborda).toBe(false);
    expect(geo.pagina).toBeLessThanOrEqual(0);
    const caja = await interruptor.evaluate((el) => {
      const r = (el.closest("label") ?? el).getBoundingClientRect();
      return r.height;
    });
    expect(caja).toBeGreaterThanOrEqual(44);

    // Apagado: la siguiente vista previa (y lo que se imprime) ya no lleva el anexo.
    await celda.locator("label").click();
    await expect(interruptor).not.toBeChecked();
    await expect.poll(() => conAnexo(false) !== undefined, { timeout: 30_000 }).toBe(true);
    await previaLista(modal);
    expect(await textoDePdf(conAnexo(false)!)).not.toMatch(ANEXO);
    // Lo que sale al papel es esa misma vista previa.
    if (!telefono) {
      const pdf = await (async () => {
        await modal.locator("[data-imprimir-modal]").click();
        return bajarDelPanel(page, modal);
      })();
      expect(await textoDePdf(pdf)).not.toMatch(ANEXO);
    }
    // Encendido otra vez: vuelve.
    const antes = servidos.length;
    await celda.locator("label").click();
    await expect(interruptor).toBeChecked();
    await expect
      .poll(
        () => servidos.slice(antes).some((x) => x.pedido.includes('"anexoRecomendaciones":true')),
        {
          timeout: 30_000,
        },
      )
      .toBe(true);
    expect(await textoDePdf(conAnexo(true)!)).toMatch(ANEXO);
    await ctx.close();
  });
}

// ── iPad (u1-impresion-ipad, docs/estado/reportes/u1-impresion-ipad.md) ───────────────────────
//
// El iPad se presenta como un Mac de pantalla ancha; antes le tocaba `window.print()`, que en la
// app instalada no hace nada y en Safari imprimía la pantalla. Ahora comparte, como el iPhone.
// Corren en Chromium con el iPad simulado (lo que decide es JavaScript de la app) y, con
// PW_WEBKIT, también en WebKit. La impresora simulada es la de iOS: en la app instalada ignora
// `print()`; en Safari avisa `afterprint` con el diálogo aún abierto.

const IPAD_PARADO = { width: 820, height: 1180 };
const IPAD_ACOSTADO = { width: 1180, height: 820 };

async function contextoAparato(
  browser: Browser,
  vista: { width: number; height: number },
  aparato: Aparato,
  { compartir = true }: { compartir?: boolean } = {},
): Promise<BrowserContext> {
  const webkitMotor = browser.browserType().name() === "webkit";
  const apple = aparato.plataforma === "MacIntel";
  const ctx = await browser.newContext({
    viewport: vista,
    hasTouch: aparato.puntos > 0,
    isMobile: webkitMotor && aparato.puntos > 0,
    userAgent: apple ? UA_IPAD : undefined,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
  await ctx.addInitScript(simularAparato, aparato);
  await ctx.addInitScript(simularImpresora);
  await ctx.addInitScript(impresoraDeIOS);
  if (compartir) await ctx.addInitScript(simularCompartir);
  return ctx;
}

/**
 * Toca «Imprimir» de la hoja de un formato y espera a que se llame a la hoja de compartir. Si el
 * toque se gastó esperando a la red (el motor no conserva `userActivation`), la app pide un segundo
 * toque «Compartir o imprimir», como en el iPhone.
 */
async function compartirFormato(page: Page, hoja: Locator) {
  const antes = (await comparticiones(page)).llamadas;
  await hoja.locator("[data-imprimir-formato]").click();
  const segundo = hoja.locator("[data-compartir-formato]");
  await expect
    .poll(
      async () =>
        (await comparticiones(page)).llamadas > antes || ((await segundo.isVisible()) && "segundo"),
      { timeout: 45_000 },
    )
    .toBeTruthy();
  if ((await comparticiones(page)).llamadas === antes) await segundo.click();
  await expect.poll(async () => (await comparticiones(page)).llamadas).toBe(antes + 1);
}

const motoresIPad = WEBKIT ? (["chromium", "webkit"] as const) : (["chromium"] as const);

for (const motor of motoresIPad) {
  for (const [orientacion, vista] of [
    ["parado", IPAD_PARADO],
    ["acostado", IPAD_ACOSTADO],
  ] as const) {
    for (const aparato of [IPAD, IPAD_INSTALADA]) {
      const donde = aparato.standalone ? "app instalada" : "Safari";
      test(`iPad ${orientacion} (${motor}, ${donde}), ficha: comparte; cancelar no marca; compartido marca; nunca window.print`, async ({
        browser,
      }) => {
        const e = await escenario(["311"]);
        const id = await e.crear("311", "actualizar_labs");
        const nav = await navegadorTelefono(browser, motor);
        const ctx = await contextoAparato(nav, vista, aparato);
        const page = await entrar(ctx, e.j.servicioId, e.j.residente);
        const hoja = await abrirSolicitudEnFicha(page, e.estancias["311"], id);
        // El camino es el de compartir: sin el aviso del papel del diálogo de impresión.
        await expect(hoja.locator("[data-aviso-papel]")).toHaveCount(0);

        await modoCompartir(page, "AbortError");
        await compartirFormato(page, hoja);
        await expect(
          hoja
            .getByRole("status")
            .filter({ hasText: "No se compartió, así que no se marcó como hecho." }),
        ).toBeVisible({ timeout: 20_000 });
        expect(solicitud(id)).toBe("ninguna");
        // En la app instalada no hay «Abrir el documento» (callejón en iOS): compartir y descargar.
        const panel = hoja.locator("[data-panel-entrega]");
        if (aparato.standalone) {
          await expect(panel.locator("[data-abrir-documento]")).toHaveCount(0);
          await expect(panel.locator("[data-compartir-documento]")).toBeVisible();
        } else {
          await expect(panel.locator("[data-abrir-documento]")).toBeVisible();
        }
        await expect(panel.locator("[data-descargar-documento]")).toBeVisible();

        // Otra vez, ahora se comparte: misma hoja, marcada.
        await modoCompartir(page, "resolver");
        if (aparato.standalone) await panel.locator("[data-compartir-documento]").click();
        else await hoja.locator("[data-compartir-formato]").click();
        await expect(hoja).toBeHidden({ timeout: 20_000 });
        await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("impresa 1");
        expect(hojasEmitidas(id)).toBe("1");
        await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
        const c = await comparticiones(page);
        expect(c.llamadas).toBe(2);
        expect(c.tipos).toEqual(["application/pdf", "application/pdf"]);
        expect(c.conToque.every(Boolean)).toBe(true);
        expect((await impresiones(page)).llamadas).toBe(0);
        await expect(page.locator("[data-pregunta-impresa]")).toHaveCount(0);
        await ctx.close();
        if (nav !== browser) await nav.close();
      });

      test(`iPad ${orientacion} (${motor}, ${donde}), censo: comparte; cancelar lo dice; nunca window.print`, async ({
        browser,
      }) => {
        const s = await censoGrande(2);
        const nav = await navegadorTelefono(browser, motor);
        const ctx = await contextoAparato(nav, vista, aparato);
        const page = await entrar(ctx, s.servicioId, s.residente);
        await page.goto("/censo");
        // Parado (< 1024 px) el censo se ve como en el teléfono (menú); acostado, como escritorio.
        const modal = await abrirCenso(page, vista.width < 1024);
        await previaLista(modal);
        await expect(modal.locator("[data-aviso-papel]")).toHaveCount(0);
        await modoCompartir(page, "AbortError");
        await modal.locator("[data-imprimir-modal]").click();
        await expect(modal.getByRole("status").filter({ hasText: "No se compartió" })).toBeVisible({
          timeout: 20_000,
        });
        if (aparato.standalone)
          await expect(modal.locator("[data-abrir-documento]")).toHaveCount(0);
        await modoCompartir(page, "resolver");
        await modal.locator("[data-imprimir-modal]").click();
        await expect(page.getByText("Censo listo")).toBeVisible();
        expect((await comparticiones(page)).conToque).toEqual([true, true]);
        expect((await impresiones(page)).llamadas).toBe(0);
        await ctx.close();
        if (nav !== browser) await nav.close();
      });
    }
  }

  for (const aparato of [IPAD, IPAD_INSTALADA]) {
    const donde = aparato.standalone ? "app instalada" : "Safari";
    test(`iPad acostado (${motor}, ${donde}), modo pendientes: «Imprimir» comparte y marca solo si se compartió`, async ({
      browser,
    }) => {
      const e = await escenario(["312"]);
      const id = await e.crear("312", "actualizar_labs");
      const nav = await navegadorTelefono(browser, motor);
      const ctx = await contextoAparato(nav, IPAD_ACOSTADO, aparato);
      const page = await entrar(ctx, e.j.servicioId, e.j.residente);
      await page.goto("/pendientes?vista=modo");
      const modo = page.locator("[data-modo-escritorio]");
      const empezar = modo.locator("[data-caja=mio] [data-empezar]");
      await expect(empezar).toBeVisible();
      await esperarHidratacion(empezar);
      await empezar.click();
      const hacer = modo.locator("[data-hacer]").filter({ visible: true }).first();
      await expect(hacer).toContainText("Imprimir solicitud", { timeout: 20_000 });
      await recibeToques(page);
      await hacer.click();
      const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
      await expect(hoja).toBeVisible();
      await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
        "aria-busy",
        "true",
        { timeout: 45_000 },
      );
      await modoCompartir(page, "AbortError");
      await compartirFormato(page, hoja);
      await expect(hoja.getByRole("status").filter({ hasText: "No se compartió" })).toBeVisible({
        timeout: 20_000,
      });
      expect(solicitud(id)).toBe("ninguna");
      await modoCompartir(page, "resolver");
      await hoja.locator("[data-compartir-formato]").click();
      await expect(hoja).toBeHidden({ timeout: 20_000 });
      await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("impresa 1");
      expect((await impresiones(page)).llamadas).toBe(0);
      await ctx.close();
      if (nav !== browser) await nav.close();
    });
  }

  test(`iPad acostado (${motor}, «Formatos» sin pendiente): comparte`, async ({ browser }) => {
    const e = await escenario(["313"]);
    const nav = await navegadorTelefono(browser, motor);
    const ctx = await contextoAparato(nav, IPAD_ACOSTADO, IPAD);
    const page = await entrar(ctx, e.j.servicioId, e.j.residente);
    await page.goto(`/censo?paciente=${e.estancias["313"]}`);
    const f = page
      .getByRole("dialog", { name: /Paciente Prueba Impresion 313/, exact: true })
      .or(page.getByRole("region", { name: /Paciente Prueba Impresion 313/ }));
    await expect(f).toBeVisible({ timeout: 20_000 });
    const mas = f.getByRole("button", { name: "Abrir todo" });
    await esperarHidratacion(mas);
    await mas.click();
    await f.getByRole("button", { name: /^Formatos/ }).click();
    await page
      .getByRole("dialog", { name: "Formatos" })
      .getByRole("button", { name: /^4-30-200/ })
      .click();
    const hoja = page.getByRole("dialog", { name: /Imprimir · 4-30-200/ });
    await expect(hoja).toBeVisible();
    // «Para ser atendido por» se abre en su renglón y un toque elige (m2).
    await hoja.locator('[data-renglon="para"] > button').click();
    await hoja.getByRole("radio", { name: "Cardiología", exact: true }).click();
    // La vista previa nueva sale 450 ms después del cambio: se espera a que empiece y termine
    // (si no, el toque puede caer justo cuando «Imprimir» se desactiva para la vista nueva).
    await page.waitForTimeout(700);
    await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
      "aria-busy",
      "true",
      { timeout: 45_000 },
    );
    await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled({ timeout: 20_000 });
    await compartirFormato(page, hoja);
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    expect((await impresiones(page)).llamadas).toBe(0);
    await ctx.close();
    if (nav !== browser) await nav.close();
  });

  test(`iPad en Safari sin hoja de compartir (${motor}): el diálogo imprime las hojas, no la pantalla, aunque iOS avise antes afterprint`, async ({
    browser,
  }) => {
    const e = await escenario(["314"]);
    const id = await e.crear("314", "actualizar_labs");
    const nav = await navegadorTelefono(browser, motor);
    const ctx = await contextoAparato(nav, IPAD_ACOSTADO, IPAD, { compartir: false });
    // Sin hoja de compartir archivos (iPadOS viejo): queda el diálogo de impresión.
    await ctx.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "canShare", {
        configurable: true,
        value: () => false,
      });
    });
    const page = await entrar(ctx, e.j.servicioId, e.j.residente);
    const hoja = await abrirSolicitudEnFicha(page, e.estancias["314"], id);
    await hoja.locator("[data-imprimir-formato]").click();
    await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("impresa 1");
    // iOS ya avisó `afterprint`, pero el diálogo sigue abierto: al elegir impresora vuelve a
    // maquetar la página. Debe salir la hoja (una), nada de la pantalla.
    expect(await loQueSaleAlPapel(page)).toEqual({ hojas: 1, pantalla: false });
    // Con el diálogo cerrado, la persona vuelve a tocar la página: entonces se limpia.
    await page.mouse.click(5, 5);
    expect((await loQueSaleAlPapel(page)).hojas).toBe(0);
    await ctx.close();
    if (nav !== browser) await nav.close();
  });

  test(`iPad instalado sin hoja de compartir (${motor}): no llama a window.print; abre el documento y no marca`, async ({
    browser,
  }) => {
    const e = await escenario(["315"]);
    const id = await e.crear("315", "actualizar_labs");
    const nav = await navegadorTelefono(browser, motor);
    const ctx = await contextoAparato(nav, IPAD_ACOSTADO, IPAD_INSTALADA, { compartir: false });
    // iPadOS viejo: sin hoja de compartir archivos.
    await ctx.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "canShare", {
        configurable: true,
        value: () => false,
      });
    });
    const page = await entrar(ctx, e.j.servicioId, e.j.residente);
    const hoja = await abrirSolicitudEnFicha(page, e.estancias["315"], id);
    await expect(hoja.locator("[data-aviso-papel]")).toHaveCount(0);
    let pestana = false;
    ctx.once("page", (p) => {
      pestana = true;
      void p.close();
    });
    await hoja.locator("[data-imprimir-formato]").click();
    const abrir = hoja.locator("[data-abrir-formato]");
    await expect(abrir).toBeVisible({ timeout: 45_000 });
    // Si el toque se gastó esperando a la red, un segundo toque abre el documento.
    await page.waitForTimeout(800);
    if (!pestana) await abrir.click();
    await expect.poll(() => pestana, { timeout: 20_000 }).toBe(true);
    await expect(hoja.locator('[data-panel-entrega="info"]')).toContainText(
      "no se marcó como hecho",
    );
    expect(solicitud(id)).toBe("ninguna");
    expect((await impresiones(page)).llamadas).toBe(0);
    await ctx.close();
    if (nav !== browser) await nav.close();
  });
}

for (const [nombre, aparato] of [
  ["Mac con Safari (también comparte)", MAC],
  ["PC táctil con Edge (también comparte)", PC_TACTIL],
] as const) {
  test(`${nombre}: sigue con el diálogo de impresión (ficha y censo)`, async ({ browser }) => {
    const e = await escenario(["316"]);
    const id = await e.crear("316", "actualizar_labs");
    const ctx = await contextoAparato(browser, ESCRITORIO, aparato);
    // En estos la impresora es la del escritorio (Chrome/Edge/Safari de Mac), no la de iOS.
    await ctx.addInitScript(simularImpresora);
    const page = await entrar(ctx, e.j.servicioId, e.j.residente);
    const hoja = await abrirSolicitudEnFicha(page, e.estancias["316"], id);
    await expect(hoja.locator("[data-aviso-papel]")).toBeVisible();
    await hoja.locator("[data-imprimir-formato]").click();
    await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("impresa 1");
    expect((await comparticiones(page)).llamadas).toBe(0);
    await page.goto("/censo");
    const modal = await abrirCenso(page, false);
    await previaLista(modal);
    await modal.locator("[data-imprimir-modal]").click();
    await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
    expect((await comparticiones(page)).llamadas).toBe(0);
    await ctx.close();
  });
}

// ── Capturas (solo con CAPTURAS_T2=1): docs/capturas/t2-impresion/, a 390 y 1280 ───────────────

for (const vista of [TELEFONO, ESCRITORIO]) {
  test(`capturas t2-impresion ${vista.width}`, async ({ browser }) => {
    test.skip(process.env.CAPTURAS_T2 !== "1", "Solo con CAPTURAS_T2=1");
    const dir = "docs/capturas/t2-impresion";
    mkdirSync(dir, { recursive: true });
    const telefono = vista.width < 640;
    const s = await censoGrande(40);
    const e = await escenario(["301"]);
    const id = await e.crear("301", "actualizar_labs");
    const ctx = await browser.newContext({
      viewport: vista,
      deviceScaleFactor: telefono ? 2 : 1,
      hasTouch: telefono,
      isMobile: telefono,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    await ctx.addInitScript(simularImpresora);
    await ctx.addInitScript(simularCompartir);
    const foto = async (page: Page, nombre: string) => {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${dir}/${nombre}-${vista.width}.png` });
    };

    // Censo: la vista previa con todas las hojas (la segunda a la vista) y el anexo.
    const page = await entrar(ctx, s.servicioId, s.residente);
    await page.goto("/censo");
    const modal = await abrirCenso(page, telefono);
    await previaLista(modal);
    await foto(page, "01-censo-vista-previa");
    await modal.locator('[data-hoja-previa="2"]').scrollIntoViewIfNeeded();
    await foto(page, "02-censo-segunda-hoja");
    await modal.locator('[data-interruptor-impreso="anexo"]').scrollIntoViewIfNeeded();
    await foto(page, "03-censo-anexar-recomendaciones");
    if (telefono) {
      await modoCompartir(page, "AbortError");
      await modal.locator("[data-imprimir-modal]").click();
      await expect(modal.locator("[data-panel-entrega]")).toBeVisible();
      await modal.locator("[data-panel-entrega]").scrollIntoViewIfNeeded();
      await foto(page, "04-censo-no-se-compartio");
    } else {
      await sinDialogo(page, true);
      await modal.locator("[data-imprimir-modal]").click();
      await expect(modal.locator('[data-panel-entrega="atencion"]')).toBeVisible({
        timeout: 45_000,
      });
      await foto(page, "04-censo-sin-dialogo");
    }
    await page.close();

    // Formato de un pendiente: la hoja con su vista previa y, si no salió, la línea con la otra salida.
    const p2 = await entrar(ctx, e.j.servicioId, e.j.residente);
    const hoja = await abrirSolicitudEnFicha(p2, e.estancias["301"], id);
    await foto(p2, "05-solicitud-vista-previa");
    if (telefono) await modoCompartir(p2, "NotAllowedError");
    else await sinDialogo(p2, true);
    await hoja.locator("[data-imprimir-formato]").click();
    await expect(hoja.locator('[data-panel-entrega="atencion"]')).toBeVisible({ timeout: 45_000 });
    await hoja.locator('[data-panel-entrega="atencion"]').scrollIntoViewIfNeeded();
    await foto(p2, telefono ? "06-solicitud-no-se-abrio-compartir" : "06-solicitud-sin-dialogo");
    await ctx.close();
  });
}

// ── Pedido 115: cerrar mientras se prepara cancela; lo que llega tarde no se imprime ni se marca ──

/** Detiene la respuesta de una ruta hasta que se suelta. */
async function detener(page: Page, patron: string, cual: (pedido: string) => boolean) {
  let soltar = () => {};
  let llego = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  const pedido = new Promise<void>((r) => (llego = r));
  await page.route(patron, async (ruta) => {
    if (!cual(ruta.request().postData() ?? "")) return ruta.fallback();
    const r = await ruta.fetch();
    llego();
    await espera;
    await ruta.fulfill({ response: r }).catch(() => {});
  });
  return { soltar, pedido };
}

test("escritorio: se cierra la solicitud mientras se prepara y se abre la de otro paciente; no sale ni se marca nada", async ({
  browser,
}) => {
  const e = await escenario(["321", "322"]);
  const [uno, dos] = [
    await e.crear("321", "actualizar_labs"),
    await e.crear("322", "actualizar_labs"),
  ];
  const ctx = await contexto(browser, ESCRITORIO, [simularImpresora]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const circulo = (id: string) => page.locator(`[data-vigente="${id}"] [data-circulo]:visible`);
  await esperarHidratacion(circulo(uno));
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  const imprimir = hoja.locator("[data-imprimir-formato]");
  const previa = hoja.locator("[data-hoja-previa]").first();
  await circulo(uno).click();
  await expect(imprimir).toBeEnabled({ timeout: 45_000 });
  const red = await detener(page, "**/api/formatos", (p) => p.includes('"modo":"emitir"'));
  await imprimir.click();
  await red.pedido;
  await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(hoja).toBeHidden();
  await circulo(dos).click();
  await expect(previa).toBeVisible({ timeout: 45_000 });
  red.soltar();
  await page.waitForTimeout(6_000);
  expect((await impresiones(page)).llamadas).toBe(0);
  expect([solicitud(uno), solicitud(dos)]).toEqual(["ninguna", "ninguna"]);
  // La del segundo sigue abierta y sale la suya.
  await expect(hoja).toBeVisible();
  await imprimir.click();
  // (Folio 2: la cancelada ya había tomado el suyo en el servidor.)
  await expect.poll(() => solicitud(dos), { timeout: 45_000 }).toBe("impresa 2");
  expect(solicitud(uno)).toBe("ninguna");
  await ctx.close();
});

test("escritorio: se cierra «Imprimir solicitudes» mientras se preparan; no salen ni se marcan", async ({
  browser,
}) => {
  const e = await escenario(["323", "324"]);
  const varias = [await e.crear("323", "actualizar_labs"), await e.crear("324", "actualizar_labs")];
  const ctx = await contexto(browser, ESCRITORIO, [simularImpresora]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const abrir = page.locator('[data-documento="solicitudes"]');
  await esperarHidratacion(abrir);
  await abrir.click();
  const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
  const red = await detener(page, "**/api/formatos/todas", () => true);
  await hoja.locator("[data-imprimir-todas-boton]").click();
  await red.pedido;
  await page.keyboard.press("Escape");
  await expect(hoja).toBeHidden();
  red.soltar();
  await page.waitForTimeout(6_000);
  expect((await impresiones(page)).llamadas).toBe(0);
  expect(varias.map(solicitud)).toEqual(["ninguna", "ninguna"]);
  await ctx.close();
});

/** Las hojas para el papel (300 ppp) tardan 4 s; las de la vista previa, lo de siempre. */
function papelLento() {
  const original = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (...args) {
    window.setTimeout(() => original.apply(this, args), this.width > 2_400 ? 4_000 : 0);
  };
}

test("escritorio: se cierra «Imprimir censo» mientras se preparan las hojas; no abre el diálogo", async ({
  browser,
}) => {
  const e = await escenario(["325"]);
  const ctx = await contexto(browser, ESCRITORIO, [simularImpresora, papelLento]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/censo");
  const modal = await abrirCenso(page, false);
  await previaLista(modal);
  await modal.locator("[data-imprimir-modal]").click();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await page.waitForTimeout(8_000);
  expect((await impresiones(page)).llamadas).toBe(0);
  // Abierto otra vez, sí imprime.
  const otra = await abrirCenso(page, false);
  await previaLista(otra);
  await otra.locator("[data-imprimir-modal]").click();
  await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
  await ctx.close();
});
