import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { comparticiones, simularCompartir, simularImpresora } from "./apoyo/impresion";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Tras imprimir o compartir una solicitud, la pantalla sigue al día: la hoja cerrada no deja su botón
 * «cargando», que detenía la puesta al día hasta recargar o cambiar de módulo.
 * Datos ficticios; nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const COMPUTADORA = { width: 1280, height: 860 };
const TELEFONO = { width: 390, height: 844 };

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
const impresa = (id: string) =>
  psql(`select count(*) from public.pendiente_solicitudes
         where pendiente_id = '${uuid(id)}' and deshecha_en is null`);

/** Un servicio con tres pacientes sin pendientes; los pendientes los agrega OTRA persona. */
async function escenario() {
  const otra = `Residente Prueba Otra ${randomUUID().slice(0, 6)}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }],
  });
  const d = await dispositivoDe(j.servicioId, otra);
  const estancias: Record<string, string> = {};
  for (const cama of ["501", "502", "503"]) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Al Dia ${cama}`,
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
  const otraAgrega = async (cama: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancias[cama],
      p_tipo: "actualizar_labs",
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { j, otraAgrega };
}

async function enPendientes(
  browser: Browser,
  vista: { width: number; height: number },
  guiones: (() => void)[],
  j: { servicioId: string; residente: string },
): Promise<{ ctx: BrowserContext; page: Page }> {
  const telefono = vista === TELEFONO;
  const ctx = await browser.newContext({
    viewport: vista,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  for (const g of guiones) await ctx.addInitScript(g);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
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
  await page.goto("/pendientes");
  return { ctx, page };
}

const renglon = (page: Page, id: string) => page.locator(`[data-vigente="${id}"]:visible`).first();
const hojaDe = (page: Page) => page.getByRole("dialog", { name: /Imprimir solicitud ·/ });

/** Antes de imprimir, lo de la otra persona ya llega solo: el en vivo está conectado. */
async function conectado(page: Page, otraAgrega: (cama: string) => Promise<string>, id: string) {
  await expect(renglon(page, id)).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(renglon(page, id).locator("[data-circulo]"));
  const previo = await otraAgrega("502");
  await expect(renglon(page, previo)).toBeVisible({ timeout: 20_000 });
}

async function tocarImprimir(page: Page, id: string) {
  await renglon(page, id).locator("[data-circulo]").click();
  const boton = hojaDe(page).locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
}

/** La hoja ya se cerró y quedó marcada: lo que agregue otra persona llega solo. */
async function loDeOtraLlegaSolo(
  page: Page,
  otraAgrega: (cama: string) => Promise<string>,
  id: string,
) {
  await expect(hojaDe(page)).toBeHidden({ timeout: 45_000 });
  await expect.poll(() => impresa(id), { timeout: 20_000 }).toBe("1");
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
  // La puesta al día propia, por haber marcado, ya pasó: lo que llegue después es por lo de la otra.
  await page.waitForTimeout(3_000);
  await page.evaluate(() => {
    (window as unknown as { __misma: boolean }).__misma = true;
  });
  const nuevo = await otraAgrega("503");
  await expect(renglon(page, nuevo)).toBeVisible({ timeout: 20_000 });
  // Llegó sin recargar la página.
  expect(await page.evaluate(() => "__misma" in window)).toBe(true);
  await expect(page.locator('button[aria-busy="true"]')).toHaveCount(0);
}

test("computadora: tras imprimir, lo que agrega otra persona aparece sin recargar", async ({
  browser,
}) => {
  const { j, otraAgrega } = await escenario();
  const id = await otraAgrega("501");
  const { ctx, page } = await enPendientes(browser, COMPUTADORA, [simularImpresora], j);
  await conectado(page, otraAgrega, id);
  await tocarImprimir(page, id);
  await loDeOtraLlegaSolo(page, otraAgrega, id);
  await ctx.close();
});

test("teléfono: tras compartir, lo que agrega otra persona aparece sin recargar", async ({
  browser,
}) => {
  const { j, otraAgrega } = await escenario();
  const id = await otraAgrega("501");
  const { ctx, page } = await enPendientes(browser, TELEFONO, [simularCompartir], j);
  await conectado(page, otraAgrega, id);
  await tocarImprimir(page, id);
  await expect.poll(async () => (await comparticiones(page)).llamadas, { timeout: 45_000 }).toBe(1);
  await loDeOtraLlegaSolo(page, otraAgrega, id);
  await ctx.close();
});

/** Una hoja de compartir que no termina hasta que la prueba la suelta (`__soltar`, en orden). */
function compartirEnEspera() {
  const soltar: (() => void)[] = [];
  (window as unknown as { __soltar: (() => void)[] }).__soltar = soltar;
  Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: () => true });
  Object.defineProperty(Navigator.prototype, "share", {
    configurable: true,
    value: () => new Promise<void>((listo) => soltar.push(listo)),
  });
}
const compartiendo = (page: Page, n: number) =>
  page.waitForFunction(
    (k) => (window as unknown as { __soltar: unknown[] }).__soltar.length === k,
    n,
    { timeout: 45_000 },
  );
const soltar = (page: Page, i: number) =>
  page.evaluate((k) => (window as unknown as { __soltar: (() => void)[] }).__soltar[k](), i);

test("teléfono: si la hoja se cierra mientras se comparte, tampoco se detiene", async ({
  browser,
}) => {
  const { j, otraAgrega } = await escenario();
  const id = await otraAgrega("501");
  const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirEnEspera], j);
  await conectado(page, otraAgrega, id);
  await tocarImprimir(page, id);
  await compartiendo(page, 1);
  await hojaDe(page).getByLabel("Cerrar").click();
  await expect(hojaDe(page)).toBeHidden();
  await soltar(page, 0);
  await loDeOtraLlegaSolo(page, otraAgrega, id);
  await ctx.close();
});

for (const primero of ["la cerrada", "la abierta"] as const)
  test(`teléfono: se cierra una mientras se comparte y se abre otra; sale primero ${primero} y las dos quedan por recabar`, async ({
    browser,
  }) => {
    const { j, otraAgrega } = await escenario();
    const [a, b] = [await otraAgrega("501"), await otraAgrega("502")];
    const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirEnEspera], j);
    await expect(renglon(page, b)).toBeVisible({ timeout: 20_000 });
    await esperarHidratacion(renglon(page, a).locator("[data-circulo]"));
    await tocarImprimir(page, a);
    await compartiendo(page, 1);
    await hojaDe(page).getByLabel("Cerrar").click();
    await expect(hojaDe(page)).toBeHidden();

    await renglon(page, b).locator("[data-circulo]").click();
    const boton = hojaDe(page).locator("[data-imprimir-formato]");
    await expect(boton).toBeEnabled({ timeout: 45_000 });
    if (primero === "la cerrada") {
      await soltar(page, 0);
      await expect.poll(() => impresa(a), { timeout: 20_000 }).toBe("1");
      // La que está abierta se queda, lista para imprimirse.
      await expect(boton).toBeEnabled();
    }
    await boton.click();
    await compartiendo(page, 2);
    await soltar(page, 1);
    await expect(hojaDe(page)).toBeHidden({ timeout: 20_000 });
    await expect.poll(() => impresa(b), { timeout: 20_000 }).toBe("1");
    if (primero === "la abierta") await soltar(page, 0);
    await expect.poll(() => impresa(a), { timeout: 20_000 }).toBe("1");
    expect(impresa(b)).toBe("1");
    await expect(page.locator('button[aria-busy="true"]')).toHaveCount(0);
    await ctx.close();
  });

for (const [caso, titulo, motivo] of [
  ["la base lo rechaza", "No se anotó como impresa", /501 · Ya se cerró/],
  ["se pierde la respuesta", "No sabemos si se guardó", /501 · Revísalo antes de repetir/],
] as const)
  test(`teléfono: si ya se cerró la hoja y ${caso}, un aviso dice de quién`, async ({
    browser,
  }) => {
    const { j, otraAgrega } = await escenario();
    const id = await otraAgrega("501");
    const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirEnEspera], j);
    await expect(renglon(page, id)).toBeVisible({ timeout: 20_000 });
    await esperarHidratacion(renglon(page, id).locator("[data-circulo]"));
    await tocarImprimir(page, id);
    await compartiendo(page, 1);
    await hojaDe(page).getByLabel("Cerrar").click();
    await expect(hojaDe(page)).toBeHidden();
    if (caso === "la base lo rechaza")
      psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(),
                   cierre_decision = 'no_aplica' where id = '${uuid(id)}'`);
    else
      await page.route("**/*", async (ruta) => {
        if (!esAccion(ruta.request())) return ruta.fallback();
        // Llega y se cumple, pero la respuesta se pierde.
        await ruta.fetch();
        await ruta.abort("connectionreset");
      });
    await soltar(page, 0);
    await expect(page.getByText(titulo, { exact: true })).toBeVisible();
    await expect(page.getByText(motivo)).toBeVisible();
    expect(impresa(id)).toBe(caso === "la base lo rechaza" ? "0" : "1");
    await ctx.close();
  });

/** Con la hoja abierta sale otra versión: la recarga queda esperando a que sea seguro. */
async function saleOtraVersion(page: Page) {
  await page.route("**/api/version", (r) => r.fulfill({ json: { version: "nueva-de-prueba" } }));
  await page.waitForTimeout(16_000); // antes de 15 s la app no vuelve a preguntar
  const pregunto = page.waitForResponse("**/api/version");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await pregunto;
}

test("computadora: con versión nueva esperando, las hojas del papel no se van hasta volver a tocar", async ({
  browser,
}) => {
  const { j, otraAgrega } = await escenario();
  const id = await otraAgrega("501");
  const { ctx, page } = await enPendientes(browser, COMPUTADORA, [simularImpresora], j);
  await conectado(page, otraAgrega, id);
  await renglon(page, id).locator("[data-circulo]").click();
  const boton = hojaDe(page).locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await saleOtraVersion(page);
  await boton.click();
  // La hoja se cierra y lo de otra persona sigue llegando, con el papel en su sitio.
  await loDeOtraLlegaSolo(page, otraAgrega, id);
  await expect(page.locator("div[data-impresion-argus] img").first()).toBeAttached();
  // Al volver a tocar la página, el diálogo ya se cerró: ahora sí se recarga.
  const recargo = page.waitForEvent("load");
  await page.mouse.click(2, 2);
  await recargo;
  await expect(renglon(page, id)).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

test("teléfono: con la marca en camino y la hoja cerrada, el siguiente guardado espera su turno", async ({
  browser,
}) => {
  const { j, otraAgrega } = await escenario();
  const [a, b] = [await otraAgrega("501"), await otraAgrega("502")];
  const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirEnEspera], j);
  await expect(renglon(page, b)).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(renglon(page, b).locator("[data-circulo]"));
  await tocarImprimir(page, a);
  await compartiendo(page, 1);
  await hojaDe(page).getByLabel("Cerrar").click();
  await expect(hojaDe(page)).toBeHidden();
  // Lo que la propia hoja puso a leer termina antes: formado detrás de la marca, taparía la falla.
  await page.waitForTimeout(5_000);

  // La marca de la primera se queda en camino hasta que la prueba la deja pasar.
  const hoja = uuid(
    psql(`select id from public.formatos_emitidos where pendiente_id = '${uuid(a)}'`),
  );
  const lleva = (r: Request, id: string) =>
    esAccion(r) && (r.postData() ?? "").startsWith(`["${id}"`);
  let dejarPasar = () => {};
  const permiso = new Promise<void>((r) => (dejarPasar = r));
  const orden: string[] = [];
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (lleva(r, b)) orden.push("segundo guardado");
    if (!lleva(r, hoja)) return ruta.fallback();
    orden.push("marca en camino");
    await permiso;
    orden.push("marca suelta");
    await ruta.fallback().catch(() => {});
  });
  await soltar(page, 0);
  await expect.poll(() => orden).toEqual(["marca en camino"]);

  // Otra persona cambia algo: la pantalla quiere leer mientras la marca sigue en camino.
  const nuevo = await otraAgrega("503");
  await page.waitForTimeout(5_000);
  await renglon(page, b).locator("[data-circulo]").click();
  await hojaDe(page)
    .getByRole("button", { name: /sin imprimir/ })
    .click();
  await page.waitForTimeout(3_000);
  expect(orden).toEqual(["marca en camino"]);

  dejarPasar();
  await expect
    .poll(() => orden, { timeout: 20_000 })
    .toEqual(["marca en camino", "marca suelta", "segundo guardado"]);
  await expect.poll(() => impresa(a), { timeout: 20_000 }).toBe("1");
  await expect.poll(() => impresa(b), { timeout: 20_000 }).toBe("1");
  // Y lo de la otra persona llega en cuanto termina.
  await expect(renglon(page, nuevo)).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

/** Una impresora que tarda en avisar: `print()` regresa y hasta 1.5 s después dice que se abrió. */
function impresoraTardada() {
  window.print = () => {
    (window as unknown as { __mando: boolean }).__mando = true;
    window.setTimeout(() => window.dispatchEvent(new Event("afterprint")), 1_500);
  };
}

for (const [aparato, vista, guion] of [
  ["teléfono: con la hoja de compartir abierta", TELEFONO, compartirEnEspera],
  ["computadora: con el diálogo por avisar", COMPUTADORA, impresoraTardada],
] as const)
  test(`${aparato} y versión nueva esperando, cerrar la de Argus no recarga antes de marcar`, async ({
    browser,
  }) => {
    const { j, otraAgrega } = await escenario();
    const id = await otraAgrega("501");
    const { ctx, page } = await enPendientes(browser, vista, [guion], j);
    await conectado(page, otraAgrega, id);
    await renglon(page, id).locator("[data-circulo]").click();
    const boton = hojaDe(page).locator("[data-imprimir-formato]");
    await expect(boton).toBeEnabled({ timeout: 45_000 });
    await saleOtraVersion(page);
    await boton.click();
    if (vista === TELEFONO) await compartiendo(page, 1);
    else await page.waitForFunction(() => "__mando" in window, null, { timeout: 45_000 });
    await page.evaluate(() => {
      (window as unknown as { __misma: boolean }).__misma = true;
    });
    await hojaDe(page).getByLabel("Cerrar").click();
    await expect(hojaDe(page)).toBeHidden();
    if (vista === TELEFONO) {
      // Lo de otra persona sí sigue llegando.
      const nuevo = await otraAgrega("503");
      await expect(renglon(page, nuevo)).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(4_000);
      expect(await page.evaluate(() => "__misma" in window)).toBe(true);
      await soltar(page, 0);
    }
    await expect.poll(() => impresa(id), { timeout: 20_000 }).toBe("1");
    // Ya marcada, la versión nueva entra (en la computadora, al volver a tocar la página).
    if (vista === TELEFONO)
      await expect
        .poll(() => page.evaluate(() => "__misma" in window).catch(() => true), { timeout: 20_000 })
        .toBe(false);
    await ctx.close();
  });

const quedo = (id: string) =>
  psql(`select string_agg(modo, ',') from public.pendiente_solicitudes
         where pendiente_id = '${uuid(id)}' and deshecha_en is null`);

for (const primero of ["impresa", "sin_imprimir"] as const)
  test(`teléfono: el mismo pendiente impreso y entregado sin imprimir queda «${primero}» y el aviso no dice otra cosa`, async ({
    browser,
  }) => {
    const { j, otraAgrega } = await escenario();
    const id = await otraAgrega("501");
    const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirEnEspera], j);
    await expect(renglon(page, id)).toBeVisible({ timeout: 20_000 });
    await esperarHidratacion(renglon(page, id).locator("[data-circulo]"));
    await tocarImprimir(page, id);
    await compartiendo(page, 1);
    await hojaDe(page).getByLabel("Cerrar").click();
    await expect(hojaDe(page)).toBeHidden();

    // La hoja se vuelve a abrir en el mismo renglón antes de que salga la primera.
    await renglon(page, id).locator("[data-circulo]").click();
    const sinImprimir = hojaDe(page).getByRole("button", { name: /sin imprimir/ });
    await expect(sinImprimir).toBeEnabled({ timeout: 20_000 });
    let dejarPasar = () => {};
    const permiso = new Promise<void>((s) => (dejarPasar = s));
    let enCamino = 0;
    const hoja = uuid(
      psql(`select id from public.formatos_emitidos where pendiente_id = '${uuid(id)}'`),
    );
    await page.route("**/*", async (ruta) => {
      const r = ruta.request();
      const suya = (x: string) => (r.postData() ?? "").startsWith(`["${x}"`);
      if (!esAccion(r) || !(suya(hoja) || suya(id))) return ruta.fallback();
      enCamino += 1;
      if (enCamino === 1) await permiso;
      await ruta.fallback().catch(() => {});
    });
    if (primero === "impresa") await soltar(page, 0);
    else await sinImprimir.click();
    await expect.poll(() => enCamino).toBe(1);
    if (primero === "impresa") await sinImprimir.click();
    else await soltar(page, 0);
    dejarPasar();
    await expect(page.getByText("Ya estaba pedida", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(quedo(id)).toBe(primero);
    await ctx.close();
  });

/** Una impresora con el diálogo abierto: avisa que se abrió, y que se cerró no lo avisa nunca. */
function dialogoAbierto() {
  window.print = () => void window.dispatchEvent(new Event("beforeprint"));
}

for (const [aparato, vista, guion] of [
  ["computadora: con el diálogo de impresión abierto", COMPUTADORA, dialogoAbierto],
  ["teléfono: con la hoja de compartir abierta", TELEFONO, compartirEnEspera],
] as const)
  test(`${aparato}, lo de otra persona sigue llegando`, async ({ browser }) => {
    const { j, otraAgrega } = await escenario();
    const id = await otraAgrega("501");
    const { ctx, page } = await enPendientes(browser, vista, [guion], j);
    await conectado(page, otraAgrega, id);
    await tocarImprimir(page, id);
    if (vista === TELEFONO) {
      await compartiendo(page, 1);
      await hojaDe(page).getByLabel("Cerrar").click();
    }
    await expect(hojaDe(page)).toBeHidden({ timeout: 45_000 });
    await page.waitForTimeout(3_000);
    const nuevo = await otraAgrega("503");
    await expect(renglon(page, nuevo)).toBeVisible({ timeout: 20_000 });
    // Seguía abierto: en el teléfono nada se marcó; en la computadora las hojas siguen en la página.
    if (vista === TELEFONO) expect(impresa(id)).toBe("0");
    else await expect(page.locator("div[data-impresion-argus]")).toHaveCount(1);
    await ctx.close();
  });
