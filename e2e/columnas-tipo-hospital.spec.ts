import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  chromium,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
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

// Orden de las columnas del censo (lo dicta solo el jefe: arrastrando encabezados, con flechas o
// desde el panel «Columnas»; se guarda solo, con deshacer) y el impreso en ese orden; un residente
// o un médico de base no pueden reordenar (ni en pantalla ni en la base). Tipo de hospital en
// Configuración › Servicio, con lo que se deriva. Chromium y WebKit a 1440; datos ficticios.
// Capturas en docs/capturas/f1-columnas-tipo-hospital/ con CAPTURAS_COLUMNAS=1.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_COLUMNAS === "1";
const RAIZ = resolve("docs/capturas/f1-columnas-tipo-hospital");
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
type Motor = "chromium" | "webkit";

async function lanzar(motor: Motor): Promise<Browser> {
  if (motor === "webkit")
    return webkit.launch({
      executablePath: !process.env.CI && existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
    });
  return chromium.launch({
    executablePath: !process.env.CI && existsSync(SHELL_LOCAL) ? SHELL_LOCAL : undefined,
  });
}

async function contexto(
  navegador: Browser,
  baseURL: string | undefined,
  oscuro = false,
): Promise<BrowserContext> {
  return navegador.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

const nss = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

/** Servicio con jefe (cuenta), médicos de base, residente y dos pacientes. */
async function escenario(): Promise<{ j: Jefatura; nombres: string[] }> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const nombres: string[] = [];
  for (const [i, dx] of ["Fractura de cadera derecha", "Fractura de tibia izquierda"].entries()) {
    const nombre = `Paciente Prueba Columnas ${i + 1} ${j.servicioId.slice(0, 6)}`;
    const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1950OR",
      p_diagnostico_texto: dx,
      p_cama: `C-${i + 1}`,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    nombres.push(nombre);
  }
  return { j, nombres };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function entrarPersona(page: Page, j: Jefatura, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
}

async function abrirCenso(page: Page) {
  await page.goto("/censo");
  await expect(page.getByRole("table")).toBeVisible();
  await esperarHidratacion(page.getByRole("button", { name: "Columnas", exact: true }));
}

/**
 * «Tarea» va apagada de fábrica (ronda del 2 dic, punto 16). Estas pruebas del orden se escribieron
 * con ella prendida (justo después de la cama): el jefe la prende en «Columnas» y se cierra.
 */
async function prenderTarea(page: Page) {
  await page.getByRole("button", { name: "Columnas", exact: true }).click();
  await page.getByRole("checkbox", { name: "Mostrar Tarea" }).check();
  await page.keyboard.press("Escape");
  await expect(encabezado(page, "tarea")).toHaveCount(1);
}

/** Claves de las columnas en el encabezado de la tabla, en orden. */
function columnasEnPantalla(page: Page): Promise<string[]> {
  return page
    .locator("thead th[data-columna]")
    .evaluateAll((ths) => ths.map((t) => (t as HTMLElement).dataset.columna ?? ""));
}

function encabezado(page: Page, clave: string): Locator {
  return page.locator(`thead th[data-columna="${clave}"]`);
}

function apagadasGuardadas(j: Jefatura): string[] | null {
  const v = psql(`select banderas #> '{censo,columnas_apagadas}' from public.configuracion_servicio
                   where servicio_id = '${j.servicioId}'`);
  return v ? (JSON.parse(v) as string[]) : null;
}

function ordenGuardado(j: Jefatura): string[] | null {
  const v = psql(`select banderas #> '{censo,orden_columnas}' from public.configuracion_servicio
                   where servicio_id = '${j.servicioId}'`);
  return v ? (JSON.parse(v) as string[]) : null;
}

/**
 * Punto de un encabezado donde el ratón lo toca DE VERDAD: el centro (`"centro"`) o 3 px después
 * de su borde izquierdo (`"inicio"`), con su caja quieta durante dos cuadros y con ese punto
 * dentro de lo que se ve de él (`elementFromPoint` cae en el encabezado). La tabla se desplaza a
 * lo ancho y un encabezado puede quedar cortado por el borde del área con scroll: la caja de
 * `boundingBox()` sigue midiendo la parte oculta, y su centro puede caer fuera, en el margen de la
 * página. Así fallaba el arrastre en WebKit del CI (PR 24): con sus fuentes el centro de
 * «Diagnóstico» caía entre 3 px antes y 3 px después del borde derecho visible (según lo ancho del
 * nombre ficticio), el ratón bajaba fuera de la tabla y no había arrastre.
 */
async function puntoTocable(
  el: Locator,
  donde: "centro" | "inicio",
): Promise<{ x: number; y: number }> {
  let punto: { x: number; y: number } | null = null;
  await expect
    .poll(
      async () => {
        punto = await el.evaluate(
          (th, d) =>
            new Promise<{ x: number; y: number } | null>((listo) => {
              const r0 = th.getBoundingClientRect();
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  const r = th.getBoundingClientRect();
                  if (r.x !== r0.x || r.y !== r0.y || r.width !== r0.width) return listo(null);
                  const x = d === "centro" ? r.x + r.width / 2 : r.x + 3;
                  const y = r.y + r.height / 2;
                  const tocado = document.elementFromPoint(x, y);
                  listo(tocado && th.contains(tocado) ? { x, y } : null);
                }),
              );
            }),
          donde,
        );
        return punto;
      },
      { message: "el encabezado no está quieto y a la vista donde el ratón lo tocaría" },
    )
    .not.toBeNull();
  return punto!;
}

/**
 * Arrastre real con el ratón, como el jefe: primero ve entero el encabezado que toma (la tabla se
 * desplaza a lo ancho), lo toma por el centro y lo suelta 3 px después del borde izquierdo de
 * `hasta`. Los dos puntos se comprueban tocables (ver `puntoTocable`).
 */
async function arrastrar(page: Page, desde: Locator, hasta: Locator, foto?: string) {
  await desde.scrollIntoViewIfNeeded();
  const a = await puntoTocable(desde, "centro");
  const b = await puntoTocable(hasta, "inicio");
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  const pasos = 14;
  for (let i = 1; i <= pasos; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / pasos, a.y);
  if (foto) await captura(page, foto);
  await page.mouse.up();
}

function textoPDF(pdf: Buffer): string {
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const dir = mkdtempSync(join(tmpdir(), "e2e-columnas-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    return execFileSync("pdftotext", [archivo, "-"], { encoding: "utf8" }).replace(/\s+/g, " ");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function pdfDelCenso(page: Page): Promise<Buffer> {
  const r = await page.request.get("/api/censo/impreso");
  expect(r.status()).toBe(200);
  return Buffer.from(await r.body());
}

/**
 * Posición horizontal (xMin, en puntos) de cada título de columna en el encabezado de la tabla
 * del impreso: la primera palabra igual al título después de la de «Cama» del encabezado (mismo
 * renglón). Con pdftotext -bbox, que da cada palabra con su caja.
 */
function columnasDelPDF(pdf: Buffer, titulos: string[]): number[] {
  const dir = mkdtempSync(join(tmpdir(), "e2e-columnas-bbox-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    const html = execFileSync("pdftotext", ["-bbox", "-f", "1", "-l", "1", archivo, "-"], {
      encoding: "utf8",
    });
    const palabras = [
      ...html.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g),
    ].map((m) => ({ x: Number(m[1]), y: Number(m[2]), t: m[3] }));
    // La fila de encabezados: la de «Cama» que tiene a «Nombre» casi a la misma altura.
    const cama = palabras.find(
      (w) => w.t === "Cama" && palabras.some((o) => o.t === "Nombre" && Math.abs(o.y - w.y) < 6),
    );
    if (!cama) return titulos.map(() => -1);
    return titulos
      .map((t) => palabras.find((w) => w.t === t && Math.abs(w.y - cama.y) < 6)?.x ?? -1)
      .map((x) => (x > cama.x || x < 0 ? x : -2));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Elige una opción de la pregunta «Tipo de hospital» tocando su TEXTO: un toque guarda, también en
 * WebKit (antes ahí el clic que la etiqueta reenvía al radio llegaba con detail 0 y la tarjeta se
 * quedaba abierta; cierre de Piso 3).
 */
async function elegirTipo(page: Page, texto: string) {
  const tarjeta = page.getByRole("dialog", { name: "Tipo de hospital" });
  await tarjeta.getByText(texto, { exact: true }).click();
  await expect(tarjeta).toBeHidden();
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  // Que asienten las entradas (panel, aviso) antes de la foto.
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(RAIZ, `${nombre}.png`) });
}

function guardarPDFComoImagen(pdf: Buffer, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "e2e-columnas-png-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    execFileSync("pdftoppm", [
      "-png",
      "-r",
      "110",
      "-f",
      "1",
      "-l",
      "1",
      "-singlefile",
      archivo,
      join(RAIZ, nombre),
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const motor of ["chromium", "webkit"] as const)
  test(`${motor}: el jefe ordena las columnas arrastrando y con flechas; se guarda solo, con deshacer, y el impreso sale igual`, async ({
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const { j, nombres } = await escenario();
    const navegador = await lanzar(motor);
    try {
      const ctx = await contexto(navegador, baseURL);
      const page = await ctx.newPage();
      await entrarJefe(page, j);
      await abrirCenso(page);
      await prenderTarea(page);

      // Fábrica (0350): la cama fija al inicio; luego lo que dice qué falta (nombre, diagnóstico,
      // estado, pendientes, médico) y lo demás.
      const fabrica = await columnasEnPantalla(page);
      expect(fabrica.slice(0, 6)).toEqual([
        "cama",
        "tarea",
        "nombre",
        "diagnostico",
        "estado",
        "pendientes",
      ]);
      await expect(encabezado(page, "cama")).not.toHaveAttribute("data-movible", /.*/);
      await expect(encabezado(page, "nombre")).toHaveAttribute("data-movible", "true");
      await captura(page, `${motor}-01-censo-jefe-fabrica-1440`);

      // Arrastrar «Estado» antes de «Nombre» (un clic corto sigue ordenando por la columna).
      await esperarHidratacion(encabezado(page, "estado").getByRole("button"));
      await arrastrar(
        page,
        encabezado(page, "estado"),
        encabezado(page, "nombre"),
        motor === "chromium" ? `${motor}-02-arrastrando-estado` : undefined,
      );
      await expect
        .poll(() => columnasEnPantalla(page))
        .toEqual(["cama", "tarea", "estado", ...fabrica.slice(2).filter((c) => c !== "estado")]);
      // El soltar no cambió el orden de las filas (siguen por estado, como abre la oficial).
      await expect(encabezado(page, "estado")).toHaveAttribute("aria-sort", "ascending");
      // Se guarda solo, sin botón, con aviso y Deshacer.
      await expect(page.getByText("Orden de columnas guardado")).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => ordenGuardado(j)?.[0]).toBe("estado");
      await captura(page, `${motor}-03-guardado-con-deshacer`);

      // Teclado: desde el encabezado «Pendientes», flecha a la izquierda dos veces (un guardado).
      const pendientes = encabezado(page, "pendientes").getByRole("button");
      await pendientes.focus();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect(pendientes).toBeFocused();
      await expect
        .poll(() => columnasEnPantalla(page).then((c) => c.slice(2, 6)))
        .toEqual(["estado", "pendientes", "nombre", "diagnostico"]);
      await expect
        .poll(() => ordenGuardado(j)?.slice(0, 4))
        .toEqual(["estado", "pendientes", "nombre", "diagnostico"]);

      // El impreso del jefe sale en ese orden (la cama primero) y con todas las columnas.
      const pdf = await pdfDelCenso(page);
      const pos = columnasDelPDF(pdf, ["Estado", "Pendientes", "Nombre", "Diagnóstico", "NSS"]);
      expect(
        pos.every((p) => p > 0),
        String(pos),
      ).toBe(true);
      expect([...pos].sort((a, b) => a - b)).toEqual(pos);
      const texto = textoPDF(pdf);
      // El nombre parte renglón junto a Pendientes: basta su final («Columnas 1 abc123»).
      for (const n of nombres) expect(texto).toContain(n.split(" ").slice(-3).join(" "));

      // Deshacer (el aviso del último guardado) vuelve al orden anterior y lo guarda.
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect
        .poll(() => columnasEnPantalla(page).then((c) => c.slice(2, 5)))
        .toEqual(["estado", "nombre", "diagnostico"]);
      await expect
        .poll(() => ordenGuardado(j)?.slice(0, 3))
        .toEqual(["estado", "nombre", "diagnostico"]);

      // Escape a media arrastrada: no cambia nada.
      // (Antes se tomaba el centro de «Médico» sin mirar si se veía: quedaba fuera de la tabla
      // y la comprobación pasaba sin arrastre. Ahora se toma donde se ve y se exige que arranque.)
      await encabezado(page, "medico").scrollIntoViewIfNeeded();
      const a = await puntoTocable(encabezado(page, "medico"), "centro");
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(a.x - 200, a.y, { steps: 6 });
      await expect(page.locator("thead th[data-arrastrada]")).toHaveCount(1);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect
        .poll(() => columnasEnPantalla(page).then((c) => c.slice(2, 5)))
        .toEqual(["estado", "nombre", "diagnostico"]);
      await expect(page.locator("[data-arrastrada], thead th[style*='translate']")).toHaveCount(0);
    } finally {
      await navegador.close();
    }
  });

for (const motor of ["chromium", "webkit"] as const)
  test(`${motor}: el panel «Columnas» del jefe ordena (lista con asa y flechas) y restablece el de fábrica`, async ({
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const { j } = await escenario();
    const navegador = await lanzar(motor);
    try {
      const ctx = await contexto(navegador, baseURL, motor === "webkit");
      const page = await ctx.newPage();
      await entrarJefe(page, j);
      await abrirCenso(page);
      await prenderTarea(page);
      await page.getByRole("button", { name: "Columnas", exact: true }).click();
      const panel = page.getByRole("dialog", { name: "Columnas del censo" });
      await expect(panel).toBeVisible();
      await expect(panel.getByText("Fija al inicio")).toBeVisible();
      await esperarHidratacion(panel.getByRole("button", { name: "Mover Pendientes" }));
      await captura(page, `${motor}-04-panel-columnas-jefe${motor === "webkit" ? "-oscuro" : ""}`);

      // Arrastrar el asa de «Pendientes» hasta arriba (antes de Nombre).
      const asa = panel.getByRole("button", { name: "Mover Pendientes" });
      const caja = (await asa.boundingBox())!;
      const destino = (await panel.getByRole("button", { name: "Mover Nombre" }).boundingBox())!;
      await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja.x + caja.width / 2, destino.y + 2, { steps: 10 });
      await page.mouse.up();
      await expect.poll(() => ordenGuardado(j)?.slice(0, 2)).toEqual(["pendientes", "nombre"]);
      await expect
        .poll(() => columnasEnPantalla(page).then((c) => c.slice(2, 4)))
        .toEqual(["pendientes", "nombre"]);

      // Teclado en el asa: «Estado» una posición arriba.
      await panel.getByRole("button", { name: "Mover Estado" }).focus();
      await page.keyboard.press("ArrowUp");
      await expect
        .poll(() => ordenGuardado(j)?.slice(0, 3))
        .toEqual(["pendientes", "nombre", "estado"]);

      // «#» viene apagada de fábrica (decisión del 1 dic): ni en pantalla ni en el impreso.
      await expect(encabezado(page, "numero")).toHaveCount(0);
      await expect(panel.getByLabel("Mostrar Número (#)")).not.toBeChecked();
      expect(columnasDelPDF(await pdfDelCenso(page), ["#"])).toEqual([-1]);

      // El jefe no tiene casillas «solo para su pantalla» (confirmado el 1 dic): las suyas son las
      // del servicio.
      await expect(panel.getByText(/solo cambia tu pantalla/)).toHaveCount(0);
      // La casilla del jefe apaga la columna para todo el servicio (y el impreso sale igual).
      await panel.getByLabel("Mostrar Estado").uncheck();
      await expect(encabezado(page, "estado")).toHaveCount(0);
      await expect.poll(() => apagadasGuardadas(j)).toEqual(["estado", "numero"]);
      expect(columnasDelPDF(await pdfDelCenso(page), ["Estado"])).toEqual([-1]);
      await expect.poll(() => ordenGuardado(j)).toContain("estado");

      // Restablecer: el orden y las columnas de fábrica salen de la configuración.
      await panel.getByRole("button", { name: "Restablecer de fábrica" }).click();
      await expect.poll(() => ordenGuardado(j)).toBeNull();
      await expect.poll(() => apagadasGuardadas(j)).toBeNull();
      await expect(panel.getByRole("button", { name: "Como de fábrica" })).toBeDisabled();
      await expect(encabezado(page, "estado")).toHaveCount(1);
      await expect
        .poll(() => columnasEnPantalla(page).then((c) => c.slice(0, 5)))
        .toEqual(["cama", "tarea", "nombre", "diagnostico", "estado"]);

      // Con el orden movido, la celda del estado sigue mostrando el chip (ya no abre «Cambiar
      // estado»: el estado cambia solo, 0422). Escape cierra el panel desde dentro (el foco quedó
      // en el botón ya deshabilitado).
      await panel.getByRole("button", { name: "Mover NSS" }).focus();
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await encabezado(page, "estado").getByRole("button").focus();
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => ordenGuardado(j)).not.toBeNull();
      await expect(page.locator("table [data-chip-estado]").first()).toBeVisible();
      await expect(page.getByRole("link", { name: /^Cambiar estado de/ })).toHaveCount(0);
    } finally {
      await navegador.close();
    }
  });

for (const motor of ["chromium", "webkit"] as const)
  test(`${motor}: un residente y un médico de base NO pueden reordenar; ven y reciben impreso el orden del jefe`, async ({
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const { j } = await escenario();
    // El jefe ya puso un orden (por la base, con su sesión no hace falta aquí: dueño).
    psql(`update public.configuracion_servicio
             set banderas = jsonb_set(banderas, '{censo}', coalesce(banderas -> 'censo', '{}') ||
                                      '{"orden_columnas": ["pendientes", "nombre"]}')
           where servicio_id = '${j.servicioId}'`);
    // La base rechaza el cambio de quien no es jefe (el servicio sale de la sesión).
    for (const quien of [j.residente, j.medicos[0]]) {
      const d = await dispositivoDe(j.servicioId, quien);
      const { error } = await d
        .schema("app")
        .rpc("fn_ordenar_columnas_censo", { p_orden: ["nss", "nombre"] });
      expect(error?.code).toBe("42501");
    }
    expect(ordenGuardado(j)?.slice(0, 2)).toEqual(["pendientes", "nombre"]);

    const navegador = await lanzar(motor);
    try {
      for (const quien of [j.residente, j.medicos[0]]) {
        const ctx = await contexto(navegador, baseURL);
        const page = await ctx.newPage();
        await entrarPersona(page, j, quien);
        await abrirCenso(page);
        // Ve el orden del jefe (la cama primero, sin columna de tareas) y nada se arrastra.
        const cols = await columnasEnPantalla(page);
        expect(cols.slice(0, 3)).toEqual(["cama", "pendientes", "nombre"]);
        await expect(page.locator("thead th[data-movible]")).toHaveCount(0);
        const antes = await columnasEnPantalla(page);
        await arrastrar(page, encabezado(page, "diagnostico"), encabezado(page, "pendientes"));
        expect(await columnasEnPantalla(page)).toEqual(antes);
        await page.getByRole("button", { name: "Columnas", exact: true }).click();
        const panel = page.getByRole("dialog", { name: "Columnas del censo" });
        // La oficial es de solo lectura para quien no es el jefe (ronda del 2 dic, punto 19):
        // ni mover ni ocultar; para acomodarla a su gusto, «Mi vista».
        await expect(
          panel.getByText("La vista oficial la define la jefatura", { exact: false }),
        ).toBeVisible();
        await expect(panel.getByRole("button", { name: /^Mover / })).toHaveCount(0);
        await expect(panel.getByRole("button", { name: /Restablecer/ })).toHaveCount(0);
        // Lo que apagó la jefatura («#», de fábrica) no lo puede prender, ni ocultar lo demás.
        await expect(panel.getByLabel("Mostrar Número (#)")).toBeDisabled();
        await expect(panel.getByLabel("Mostrar Pendientes")).toBeDisabled();
        if (quien === j.residente) await captura(page, `${motor}-05-panel-columnas-residente`);
        // Ocultar en «Mi vista» no toca la base del servicio ni el impreso de la oficial.
        await panel.getByRole("button", { name: "Ir a «Mi vista»" }).click();
        await page.getByRole("button", { name: "Columnas", exact: true }).click();
        const propio = page.getByRole("dialog", { name: "Columnas de mi vista" });
        await propio.getByLabel("Mostrar Pendientes").uncheck();
        await expect(encabezado(page, "pendientes")).toHaveCount(0);
        expect(apagadasGuardadas(j)).toBeNull();
        await page.keyboard.press("Escape");
        await page
          .locator("label:visible")
          .filter({ hasText: /^Oficial$/ })
          .click();
        await expect(encabezado(page, "pendientes")).toHaveCount(1);

        // Su impreso también va en el orden del jefe.
        const pos = columnasDelPDF(await pdfDelCenso(page), ["Pendientes", "Nombre", "NSS"]);
        expect(
          pos.every((p) => p > 0),
          String(pos),
        ).toBe(true);
        expect([...pos].sort((a, b) => a - b)).toEqual(pos);
        if (quien === j.residente && motor === "chromium")
          guardarPDFComoImagen(await pdfDelCenso(page), "06-impreso-orden-del-jefe");
        await ctx.close();
      }
      expect(ordenGuardado(j)?.slice(0, 2)).toEqual(["pendientes", "nombre"]);
    } finally {
      await navegador.close();
    }
  });

for (const motor of ["chromium", "webkit"] as const)
  test(`${motor}: tipo de hospital en Configuración › Servicio; deriva nivel, indicadores y espera en urgencias`, async ({
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const j = await sembrarJefatura();
    const navegador = await lanzar(motor);
    try {
      const ctx = await contexto(navegador, baseURL, motor === "webkit");
      const page = await ctx.newPage();
      await entrarJefe(page, j);

      // Configuración invita a elegirlo (en la parte Hospital e identidad).
      await page.goto("/configuracion");
      await expect(page.getByText("Falta elegir el tipo de hospital")).toBeVisible();

      await page.goto("/jefatura/servicio");
      await expect(page.getByText("Elige el tipo de hospital")).toBeVisible();
      const fila = page.getByRole("button", { name: /Tipo de hospital/ });
      await esperarHidratacion(fila);
      await expect(fila).toContainText("Sin elegir");
      await captura(page, `${motor}-07-servicio-sin-tipo${motor === "webkit" ? "-oscuro" : ""}`);

      // Un toque: UMAE de Traumatología y Ortopedia → tercer nivel, CUMAE, 8 h.
      await fila.click();
      const opcion = page.getByText("UMAE · Traumatología y Ortopedia", { exact: true });
      await expect(opcion).toBeVisible();
      await captura(page, `${motor}-08-elegir-tipo${motor === "webkit" ? "-oscuro" : ""}`);
      await elegirTipo(page, "UMAE · Traumatología y Ortopedia");
      await expect(
        page.getByText(/Tipo de hospital: UMAE · Traumatología y Ortopedia/),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /Tipo de hospital/ })).toContainText("UMAE");
      await expect(page.getByText("Tercer nivel", { exact: true })).toBeVisible();
      await expect(page.getByText("CUMAE", { exact: true })).toBeVisible();
      await expect(page.getByText("8 h", { exact: true })).toBeVisible();
      await expect(page.getByText("Elige el tipo de hospital")).toHaveCount(0);
      expect(
        psql(`select u.tipo_hospital || ' ' || u.nivel_atencion from public.unidades u
                join public.servicios s on s.unidad_id = u.id where s.id = '${j.servicioId}'`),
      ).toBe("umae_traumatologia 3");
      await captura(page, `${motor}-09-servicio-umae${motor === "webkit" ? "-oscuro" : ""}`);

      // Deshacer: vuelve a sin elegir (segundo nivel de fábrica).
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect(page.getByRole("button", { name: /Tipo de hospital/ })).toContainText(
        "Sin elegir",
      );
      expect(
        psql(`select coalesce(u.tipo_hospital::text, '-') || ' ' || u.nivel_atencion from public.unidades u
                join public.servicios s on s.unidad_id = u.id where s.id = '${j.servicioId}'`),
      ).toBe("- 2");

      // HGZ → segundo nivel, CAISN, 12 h.
      await page.getByRole("button", { name: /Tipo de hospital/ }).click();
      await elegirTipo(page, "HGZ · Hospital General de Zona");
      await expect(page.getByText("12 h", { exact: true })).toBeVisible();
      await expect(page.getByText("CAISN", { exact: true })).toBeVisible();
      await expect(page.getByText("Segundo nivel", { exact: true })).toBeVisible();

      await page.goto("/configuracion");
      await expect(page.getByText("Falta elegir el tipo de hospital")).toHaveCount(0);
      // Su lugar nuevo: Hospital e identidad, con la misma pieza.
      await page.goto("/configuracion/hospital");
      await expect(page.getByRole("button", { name: /Tipo de hospital/ })).toContainText("HGZ");
    } finally {
      await navegador.close();
    }
  });

test("teléfono 390: Configuración › Servicio con el tipo de hospital", async ({ baseURL }) => {
  const j = await sembrarJefatura();
  const navegador = await lanzar("webkit");
  try {
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    await entrarJefe(page, j);
    await page.goto("/jefatura/servicio");
    const fila = page.getByRole("button", { name: /Tipo de hospital/ });
    await esperarHidratacion(fila);
    await fila.click();
    await elegirTipo(page, "HGR · Hospital General Regional");
    await expect(page.getByText("12 h", { exact: true })).toBeVisible();
    await captura(page, "10-servicio-hgr-390");
  } finally {
    await navegador.close();
  }
});
