import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { desbloqueoLento, vigilarALaVista } from "./apoyo/a-la-vista";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
  envejecerSesion,
  revocarSesion,
  sesionesDe,
} from "./apoyo/supabase";
import { abrirBloque } from "./apoyo/tarjeta";

// Subir fotos sin bloquear la hoja: la foto se ve al elegirla, sigue subiendo con la hoja cerrada o
// en otro paciente, y solo es «Guardado» cuando el servidor confirma. Imágenes sintéticas.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const A = "Paciente Prueba Subida A";
const B = "Paciente Prueba Subida B";
const SUBIDA = "**/storage/v1/object/upload/sign/**";

async function servicio() {
  const j = await sembrarJefatura();
  const dispositivo = await dispositivoDe(j.servicioId, j.residente);
  const estancias: string[] = [];
  for (const [i, nombre] of [A, B].entries()) {
    const { data, error } = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
      p_agregado: "1M1980OR",
      p_diagnostico_texto: "Fractura de prueba",
      p_cama: `SF-${i + 1}`,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias.push((data as { estancia_id: string }).estancia_id);
  }
  return { j, a: estancias[0], b: estancias[1] };
}

async function entrar(browser: Browser, j: Jefatura) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    // Sin él, la red que la prueba retiene es la de verdad.
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/censo");
  return { ctx, page };
}

async function abrirFicha(page: Page, nombre: string) {
  const celda = page
    .getByRole("region", { name: "Pacientes del censo (datos de prueba)" })
    .locator("tr[data-clave]", { hasText: nombre })
    .locator('td[data-columna="edad"]');
  await esperarHidratacion(celda);
  await celda.click();
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(ficha).toBeVisible();
  await abrirBloque(ficha, "estudios");
  return ficha;
}

/** «Agregar estudio» con la foto elegida y a la vista. */
async function elegirFoto(page: Page, ficha: Locator, foto: Buffer) {
  const boton = ficha.getByRole("button", { name: "Agregar estudio" });
  await expect(boton).toBeEnabled();
  await boton.click();
  const hoja = page.getByRole("dialog", { name: "Agregar estudio" });
  await hoja
    .locator('input[data-entrada="galeria"]')
    .setInputFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: foto });
  const vista = hoja.getByRole("img", { name: "Vista previa del estudio" });
  await expect
    .poll(() => vista.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  return hoja;
}

/** Detiene la subida a Storage hasta que la prueba la suelta. */
async function detenerSubida(page: Page) {
  let soltar!: () => void;
  const espera = new Promise<void>((r) => (soltar = r));
  await page.route(SUBIDA, async (ruta) => {
    await espera;
    await ruta.continue();
  });
  return soltar;
}

/** Lo que solo puede decir una ficha que sí se leyó. */
const VACIO = /^Sin (estudios ni documentos|laboratorios)/;
const aviso = (page: Page, estado: string) => page.locator(`[data-subida="${estado}"]`);
const guardados = async (estanciaId: string) => {
  const { data } = await clienteDePruebas()
    .from("adjuntos")
    .select("id, descripcion, archivos!inner(subido_en)")
    .eq("estancia_id", estanciaId)
    .not("archivos.subido_en", "is", null);
  return data ?? [];
};

test("la foto se ve al elegirla, antes de terminar de comprimirse", async ({ browser }) => {
  const { j } = await servicio();
  const { ctx, page } = await entrar(browser, j);
  // El taller nunca contesta: lo que se ve no puede ser la comprimida.
  await page.addInitScript(() => {
    const quitar = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...a: unknown[]) {
      if ((a[0] as { trabajo?: string } | null)?.trabajo) return;
      return (quitar as (...x: unknown[]) => void).apply(this, a);
    };
  });
  await page.reload();
  const hoja = await elegirFoto(page, await abrirFicha(page, A), await fotoDeHoja(page));
  await expect(hoja.getByText("Preparando…", { exact: false })).toBeVisible();
  await expect(hoja.getByRole("button", { name: "Guardar estudio" })).toBeEnabled();
  await ctx.close();
});

test("cerrar la hoja a media subida: sigue, lo dice y queda guardada en su paciente", async ({
  browser,
}) => {
  const { j, a, b } = await servicio();
  const { ctx, page } = await entrar(browser, j);
  const ficha = await abrirFicha(page, A);
  const hoja = await elegirFoto(page, ficha, await fotoDeHoja(page));
  const soltar = await detenerSubida(page);
  await hoja.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(hoja.getByText(/Subiendo… sin guardar aún/)).toBeVisible();
  await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(hoja).toBeHidden();
  await expect(aviso(page, "subiendo")).toContainText("sin guardar aún");
  await expect(aviso(page, "subiendo")).toContainText(A);
  expect(await guardados(a)).toHaveLength(0);
  soltar();
  await expect(aviso(page, "guardado")).toContainText(A, { timeout: 20_000 });
  expect(await guardados(a)).toHaveLength(1);
  expect(await guardados(b)).toHaveLength(0);
  // Y la lista de la ficha, que siguió abierta, ya la tiene.
  const fila = ficha.getByRole("button", { name: /^Abrir Radiografía/ });
  await expect(fila).toHaveCount(1);
  // Con su miniatura, hecha al confirmar la subida.
  await fila.scrollIntoViewIfNeeded();
  await expect(fila.locator('[data-miniatura-lista="lista"]')).toBeVisible();
  await expect(aviso(page, "guardado")).toHaveCount(0, { timeout: 10_000 });
  await ctx.close();
});

/**
 * Cómo se entera la app del bloqueo: al pedir la ficha de otro (401), o al releer la pantalla, que redirige
 * a desbloquear. En la primera, la relectura de fondo puede adelantarse y llevarse la tarjeta antes del clic:
 * también está bien. Lo que no puede quedar es lo mismo por donde llegue.
 */
const SE_ENTERA = {
  "al pasar de paciente": async (page: Page) => {
    await page
      .locator("[data-tarjeta-siguiente]:visible")
      .click({ timeout: 15_000 })
      .catch(async (e: unknown) => {
        // Solo vale no alcanzarla si ya se está desbloqueando.
        if (new URL(page.url()).pathname !== "/desbloquear") throw e;
      });
  },
  "al releer la pantalla": async (page: Page) => {
    await page.evaluate(() =>
      (window as unknown as { next: { router: { refresh(): void } } }).next.router.refresh(),
    );
    await expect(page).toHaveURL(/\/desbloquear/);
  },
};
for (const [como, enterarse] of Object.entries(SE_ENTERA))
  test(`la sesión se bloquea con la ficha abierta y una foto a medio subir: no queda nada a la vista (${como})`, async ({
    browser,
  }) => {
    const { j, a } = await servicio();
    const { ctx, page } = await entrar(browser, j);
    const ficha = await abrirFicha(page, A);
    const hoja = await elegirFoto(page, ficha, await fotoDeHoja(page));
    await detenerSubida(page);
    await hoja.getByRole("button", { name: "Guardar estudio" }).click();
    await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(aviso(page, "subiendo")).toContainText(A);
    // El desbloqueo tarda en llegar (mala red): aun así, lo de memoria se suelta en el acto.
    const cargas = await desbloqueoLento(page);
    const visto = await vigilarALaVista(page, A);
    await expect.poll(() => visto()?.nombres).toBeGreaterThan(0);
    for (const s of await sesionesDe(j.servicioId)) if (!s.revocada_en) envejecerSesion(s.id, 16);
    // Bloqueada, ninguna lectura de la ficha contesta datos.
    const fichas: number[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/censo/ficha")
        void r.response().then(
          (x) => x && fichas.push(x.status()),
          () => undefined,
        );
    });
    await enterarse(page);
    await expect.poll(visto).toEqual({ nombres: 0, fotos: 0 });
    await expect(page).toHaveURL(/\/desbloquear/);
    expect(cargas()).toBeLessThanOrEqual(1);
    const abierta = page.locator("dialog[data-tarjeta-paciente]");
    await expect(page.getByText("Pasó un rato sin uso", { exact: false })).toBeVisible();
    await expect(page.getByText(A).filter({ visible: true })).toHaveCount(0);
    await expect(aviso(page, "subiendo")).toHaveCount(0);
    await expect(page.locator('dialog img[src^="blob:"], dialog img[src^="data:"]')).toHaveCount(0);
    await expect(abierta.getByText(VACIO).filter({ visible: true })).toHaveCount(0);
    expect(fichas.filter((x) => x !== 401)).toEqual([]);
    expect(await guardados(a)).toHaveLength(0);
    await ctx.close();
  });

test("cambiar de paciente a media subida: la foto va al suyo, no al que se está viendo", async ({
  browser,
}) => {
  const { j, a, b } = await servicio();
  const { ctx, page } = await entrar(browser, j);
  const deA = await abrirFicha(page, A);
  const hoja = await elegirFoto(page, deA, await fotoDeHoja(page));
  const soltar = await detenerSubida(page);
  await hoja.getByRole("button", { name: "Guardar estudio" }).click();
  await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(hoja).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(deA).toBeHidden();
  const deB = await abrirFicha(page, B);
  await expect(aviso(page, "subiendo")).toContainText(A);
  // La hoja del otro paciente empieza vacía.
  await deB.getByRole("button", { name: "Agregar estudio" }).click();
  const hojaDeB = page.getByRole("dialog", { name: "Agregar estudio" });
  await expect(hojaDeB).toContainText(B);
  await expect(hojaDeB.getByRole("img", { name: "Vista previa del estudio" })).toHaveCount(0);
  soltar();
  await expect(aviso(page, "guardado")).toContainText(A, { timeout: 20_000 });
  expect(await guardados(a)).toHaveLength(1);
  expect(await guardados(b)).toHaveLength(0);
  await ctx.close();
});

test("respuesta perdida: no afirma que se guardó y reintentar no la duplica", async ({
  browser,
}) => {
  const { j, a } = await servicio();
  const { ctx, page } = await entrar(browser, j);
  const hoja = await elegirFoto(page, await abrirFicha(page, A), await fotoDeHoja(page));
  // La reserva pasa; se pierde la respuesta a la confirmación (lleva el id del archivo).
  const subida = page.waitForResponse((r) => r.url().includes("/object/upload/sign/"));
  const archivo = new Promise<string>((listo) => {
    void page.route(SUBIDA, async (ruta) => {
      const { data } = await clienteDePruebas()
        .from("adjuntos")
        .select("archivo_id")
        .eq("estancia_id", a)
        .single();
      const { ocurrio } = await perderLaSiguienteRespuesta(page, data!.archivo_id);
      void ocurrio.then(() => listo(data!.archivo_id));
      await ruta.continue();
    });
  });
  await hoja.getByRole("button", { name: "Guardar estudio" }).click();
  await subida;
  const id = await archivo;
  await expect(hoja.getByText("No sabemos si se guardó")).toBeVisible();
  await expect(hoja.getByText("No se guardó", { exact: true })).toHaveCount(0);
  await hoja.getByRole("button", { name: "Reintentar" }).click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect(async () => {
    const { data } = await clienteDePruebas()
      .from("adjuntos")
      .select("archivo_id")
      .eq("estancia_id", a);
    expect(data).toEqual([{ archivo_id: id }]);
  }).toPass({ timeout: 10_000 });
  await ctx.close();
});

test("sin red: «No se guardó · Reintentar», también con la hoja cerrada", async ({ browser }) => {
  const { j, a } = await servicio();
  const { ctx, page } = await entrar(browser, j);
  const hoja = await elegirFoto(page, await abrirFicha(page, A), await fotoDeHoja(page));
  await expect(hoja.getByText(/\d+ KB/)).toBeVisible({ timeout: 20_000 });
  await ctx.setOffline(true);
  await hoja.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(hoja.getByText("No se guardó", { exact: true })).toBeVisible();
  await expect(hoja.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await hoja.getByRole("button", { name: "Cerrar", exact: true }).click();
  const falla = aviso(page, "no-guardado");
  await expect(falla).toContainText(A);
  await ctx.setOffline(false);
  await falla.getByRole("button", { name: "Reintentar" }).click();
  await expect(aviso(page, "guardado")).toBeVisible({ timeout: 20_000 });
  expect(await guardados(a)).toHaveLength(1);
  await ctx.close();
});

test("si la página se va a media subida, lo dice al volver sin nombrar al paciente", async ({
  browser,
}) => {
  const { j } = await servicio();
  const { ctx, page } = await entrar(browser, j);
  const ficha = await abrirFicha(page, A);
  await ficha.getByRole("button", { name: "Agregar documento" }).click();
  const hoja = page.getByRole("dialog", { name: "Agregar documento" });
  await hoja.locator('input[data-entrada="galeria"]').setInputFiles({
    name: "hoja.jpg",
    mimeType: "image/jpeg",
    buffer: await fotoDeHoja(page),
  });
  await usarRecorte(page);
  await hoja.getByRole("textbox", { name: "Título" }).fill("Hoja de prueba");
  await detenerSubida(page);
  await hoja.getByRole("button", { name: "Guardar documento" }).click();
  await expect(hoja.getByText(/Subiendo… sin guardar aún/)).toBeVisible();
  // El navegador pregunta antes de irse; se acepta.
  const pregunta = page.waitForEvent("dialog").then(async (d) => {
    expect(d.type()).toBe("beforeunload");
    await d.accept();
  });
  await Promise.all([pregunta, page.reload()]);
  const dicho = aviso(page, "sin-terminar");
  await expect(dicho).toContainText("Una foto no terminó de guardarse");
  await expect(dicho).not.toContainText(A);
  await dicho.getByRole("button", { name: "Entendido" }).click();
  await expect(dicho).toHaveCount(0);
  await ctx.close();
});

test.describe("cerrar sesión con una foto a medio subir", () => {
  async function conFotoSubiendo(browser: Browser) {
    const { j, a } = await servicio();
    const { ctx, page } = await entrar(browser, j);
    const hoja = await elegirFoto(page, await abrirFicha(page, A), await fotoDeHoja(page));
    const soltar = await detenerSubida(page);
    await hoja.getByRole("button", { name: "Guardar estudio" }).click();
    await expect(hoja.getByText(/Subiendo… sin guardar aún/)).toBeVisible();
    // Sin recargar: la subida vive en esta página.
    await page.evaluate(() =>
      (window as unknown as { next: { router: { push(a: string): void } } }).next.router.push(
        "/mas",
      ),
    );
    const cerrar = page.getByRole("button", { name: /^Cerrar sesión/ });
    await cerrar.click();
    await expect(page.getByRole("alertdialog", { name: "Hay fotos subiendo" })).toBeVisible();
    return { ctx, page, a, soltar, cerrar };
  }

  test("pregunta antes; si se espera, la foto se guarda y ya se puede salir", async ({
    browser,
  }) => {
    const { ctx, page, a, soltar, cerrar } = await conFotoSubiendo(browser);
    await page.getByRole("button", { name: "Esperar" }).click();
    await expect(page.getByRole("alertdialog", { name: "Hay fotos subiendo" })).toBeHidden();
    await expect(aviso(page, "subiendo")).toContainText(A);
    await cerrar.click();
    soltar();
    const yaEsta = page.getByRole("alertdialog", { name: "Ya se guardó todo" });
    await expect(yaEsta).toBeVisible({ timeout: 20_000 });
    expect(await guardados(a)).toHaveLength(1);
    await yaEsta.getByRole("button", { name: "Salir" }).click();
    await expect(page).toHaveURL(/\/desbloquear/);
    await ctx.close();
  });

  test("si aun así se sale, sale sin otra pregunta y la foto no se guarda", async ({ browser }) => {
    const { ctx, page, a } = await conFotoSubiendo(browser);
    await page.getByRole("button", { name: "Salir", exact: true }).click();
    await expect(page).toHaveURL(/\/desbloquear/);
    expect(await guardados(a)).toHaveLength(0);
    await ctx.close();
  });
});

for (const [quien, ancho] of [
  ["la misma persona", 1440],
  ["la misma persona", 390],
  ["otra persona", 1440],
] as const)
  test(`la sesión termina sola con una foto a medio subir y vuelve a entrar ${quien} (${ancho})`, async ({
    browser,
  }) => {
    const { j } = await servicio();
    const { ctx, page } = await entrar(browser, j);
    const hoja = await elegirFoto(page, await abrirFicha(page, A), await fotoDeHoja(page));
    await detenerSubida(page);
    await hoja.getByRole("button", { name: "Guardar estudio" }).click();
    await expect(hoja.getByText(/Subiendo… sin guardar aún/)).toBeVisible();
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const s of await sesionesDe(j.servicioId)) if (!s.revocada_en) await revocarSesion(s.id);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page).toHaveURL(/\/sin-acceso/, { timeout: 30_000 });
    await expect(aviso(page, "sin-terminar")).toHaveCount(0);

    const suya = quien === "la misma persona";
    await page.goto(
      `/e/${await crearEnlacePersona(j.servicioId, suya ? j.residente : j.medicos[0])}`,
    );
    await expect(page).toHaveURL(/\/hoy$/);
    await expect(page.getByText("Resumen de piso").filter({ visible: true }).first()).toBeVisible();
    if (suya) {
      await expect(aviso(page, "sin-terminar")).toContainText("Una foto no terminó de guardarse");
      await expect(aviso(page, "sin-terminar")).not.toContainText(A);
    } else {
      await expect(aviso(page, "sin-terminar")).toHaveCount(0);
      expect(await page.evaluate(() => sessionStorage.getItem("gd_foto_sin_terminar"))).toBeNull();
    }
    await ctx.close();
  });
