import { existsSync } from "node:fs";
import { devices, expect, test, webkit, type BrowserContext, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import {
  esperarHidratacion,
  esperarInspectorVisible,
  esperarReposo,
  esperarTarjetaVisible,
  geometria,
  type Geometria,
} from "./apoyo/reposo";
import {
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Regresión del "censo contraído" (prueba de Ángel en staging; docs/estado/reportes/
// f1-censo-contraido.md): desde la SEGUNDA apertura del inspector en la misma pantalla (que
// sobrevive a la navegación), la ficha ya no se veía; la tabla quedaba angosta (sitio reservado
// al inspector) con la fila resaltada y sin panel hasta recargar. Recorre las vías de apertura y
// cierre y exige, tras cada una, la geometría de reposo exacta o un inspector que de verdad se
// ve; además, que una ficha que truena o un cliente desactualizado se recuperen. Datos ficticios.
// Desde el 18 dic la ficha del censo y de Hoy es la tarjeta flotante del paciente (modal): la
// tabla ya no se angosta, pero tras cada vía la tarjeta se ve de verdad o todo queda en reposo.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

/** Errores sin atrapar de la página: en el escritorio no debe haber ninguno. */
let erroresDePagina: string[] = [];

test.beforeEach(async ({ context, page }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  erroresDePagina = [];
  // Sin filtros: la View Transition saltada ya no deja su AbortError sin atrapar (611bf5e,
  // navegacion-transicion.tsx atrapa ready, finished y updateCallbackDone).
  page.on("pageerror", (e) => erroresDePagina.push(`${e.name}: ${e.message}`));
});

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const nss = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

const UNO = "Paciente Ficticio Uno";
const DOS = "Paciente Ficticio Dos";
/** Ingresado por "otro servicio" (cama "Otro"), como el de la captura. */
const OTRO = "Paciente Ficticio Otro";
const TABLA = "Pacientes del censo (datos de prueba)";

interface Escenario {
  j: Jefatura;
  ids: Record<string, string>;
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const pacientes = [
    { nombre: UNO, via: "urgencias" as const, cama: "A-1", grave: true },
    { nombre: DOS, via: "urgencias" as const, cama: "A-2", grave: false },
    { nombre: OTRO, via: "otro_servicio" as const, cama: undefined, grave: false },
  ];
  const ids: Record<string, string> = {};
  for (const p of pacientes) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: p.nombre,
      p_via_ingreso: p.via,
      p_nss: nss(),
      p_agregado: "1M1950OR",
      p_diagnostico_texto: "Fractura de prueba",
      p_cama: p.cama,
      p_via_ingreso_detalle: p.via === "otro_servicio" ? "Medicina interna, cama 12" : undefined,
      p_grave: p.grave,
      p_grave_motivo: p.grave ? "Motivo ficticio" : undefined,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    ids[p.nombre] = (data as { estancia_id: string }).estancia_id;
  }
  return { j, ids };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

const tabla = (page: Page) => page.getByRole("region", { name: TABLA });
const fila = (page: Page, nombre: string) =>
  tabla(page).locator("tr[data-clave]").filter({ hasText: nombre });
/** Celda del nombre: un clic en la fila completa (no en "+ Pendiente", la casilla ni el estado). */
const celda = (page: Page, nombre: string) =>
  fila(page, nombre).locator('td[data-columna="nombre"]');

/** La tarjeta del paciente abierta (no la que va saliendo). */
const tarjeta = (page: Page) =>
  page.locator("dialog[data-tarjeta-paciente][open]:not([data-cerrando])");

/** Abre la ficha con un clic en la fila (lo que hizo Ángel) y exige verla. */
async function abrir(page: Page, nombre: string) {
  await celda(page, nombre).click();
  await esperarTarjetaVisible(page);
  await expect(tarjeta(page).locator("[data-ficha-tarjeta] h2").first()).toHaveText(nombre);
}

const cerrarConBoton = (page: Page) => tarjeta(page).locator("[data-cerrar-tarjeta]").click();
/** El inspector que sigue en Plantilla (no es ficha de paciente). */
const cerrarInspector = (page: Page) =>
  page.getByRole("button", { name: "Cerrar el inspector" }).click();

/** Pasa al paciente vecino dentro de la tarjeta (el siguiente o, al final, el anterior). */
async function vecino(page: Page, teclado = false) {
  const antes = await tarjeta(page).getAttribute("data-tarjeta-paciente");
  const alFinal = await tarjeta(page).locator("[data-tarjeta-siguiente]").isDisabled();
  if (teclado) await page.keyboard.press(alFinal ? "ArrowLeft" : "ArrowRight");
  else
    await tarjeta(page)
      .locator(alFinal ? "[data-tarjeta-anterior]" : "[data-tarjeta-siguiente]")
      .click();
  await expect(tarjeta(page)).not.toHaveAttribute("data-tarjeta-paciente", antes!);
  await esperarTarjetaVisible(page);
}

/** Escape con el foco dentro de la tarjeta (el <dialog> lo convierte en «cancelar»). */
async function cerrarConEscape(page: Page) {
  await tarjeta(page).locator("[data-cerrar-tarjeta]").focus();
  await page.keyboard.press("Escape");
}

/** Cierra si quedó abierta (al volver por navegación la ficha puede seguir abierta). */
async function cerrarSiAbierta(page: Page) {
  if (await tarjeta(page).count()) await cerrarConBoton(page);
}

/** Con la tarjeta abierta, se ve; sin ella, todo en reposo. Nunca a medias. */
async function coherente(page: Page, reposo: Geometria) {
  if (await tarjeta(page).count()) await esperarTarjetaVisible(page);
  else await esperarReposo(tabla(page), reposo);
}

/**
 * Desde el tablero al censo. El tablero v2 (2 dic, puntos 28–31) ya no tiene la tarjeta «Carga por
 * tratante › Censo»: desde Inicio, el censo está a un clic en la sección Piso de la barra lateral.
 */
const enlaceCensoDelTablero = (page: Page) =>
  page
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("link", { name: "Censo", exact: true });

async function irAlCenso(page: Page, via: "tablero" | "lateral") {
  if (via === "tablero") await enlaceCensoDelTablero(page).click();
  else
    await page
      .getByRole("navigation", { name: "Secciones" })
      .getByRole("link", { name: "Censo", exact: true })
      .click();
  await expect(page).toHaveURL(/\/censo$/);
  await expect(fila(page, OTRO)).toBeVisible();
  await esperarHidratacion(fila(page, OTRO));
}

async function atajo(page: Page, tecla: string, ruta: RegExp) {
  // El escuchador se registra al hidratar: se repite (idempotente) hasta ver la ruta.
  await expect(async () => {
    await page.keyboard.press(tecla);
    await expect(page).toHaveURL(ruta, { timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
}

/** Todas las vías de abrir y cerrar del escritorio, comprobando el reposo tras cada una. */
async function recorrerVias(page: Page, e: Escenario) {
  const reposo = await geometria(tabla(page));
  await esperarReposo(tabla(page), reposo);

  // 1. La secuencia del defecto: abrir, cerrar, dejar que salga y abrir OTRA (la de otro
  //    servicio). Antes, desde aquí ninguna ficha volvía a verse.
  await abrir(page, UNO);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);
  await abrir(page, OTRO);
  await cerrarConEscape(page);
  await esperarReposo(tabla(page), reposo);
  await abrir(page, OTRO);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);

  // 2. Cambiar de paciente con la tarjeta abierta (su flecha) y doble clic en una fila.
  await abrir(page, DOS);
  await vecino(page);
  await cerrarConBoton(page);
  await celda(page, UNO).dblclick();
  await esperarTarjetaVisible(page);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);

  // 3. Volver a abrir a media salida (interrumpe el resorte) y cerrar dos veces seguidas.
  await abrir(page, UNO);
  await cerrarConBoton(page);
  await celda(page, DOS).click();
  await esperarTarjetaVisible(page);
  await cerrarConBoton(page);
  // Segundo Escape durante la salida: no debe dejar nada colgado.
  await page.keyboard.press("Escape");
  await esperarReposo(tabla(page), reposo);

  // 4. Teclado: → cambia de paciente dentro de la tarjeta, Escape cierra, Enter en la fila abre.
  await abrir(page, DOS);
  await vecino(page, true);
  await cerrarConEscape(page);
  await esperarReposo(tabla(page), reposo);
  await fila(page, OTRO).focus();
  await page.keyboard.press("Enter");
  await esperarTarjetaVisible(page);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);

  // 5. Navegación con la ficha abierta (Inicio; atrás y adelante; Ctrl 1 y Ctrl 2). Al volver,
  //    ficha visible o reposo, nunca a medias; y después se puede abrir otra.
  await abrir(page, OTRO);
  // Con la tarjeta abierta (modal) la barra lateral no se toca: se sale con el atajo.
  await atajo(page, "Control+1", /\/hoy$/);
  await irAlCenso(page, "lateral");
  await coherente(page, reposo);
  await cerrarSiAbierta(page);
  await esperarReposo(tabla(page), reposo);

  await abrir(page, UNO);
  // Atrás: a donde se salió con Ctrl 1 (antes se salía con «Inicio», al tablero).
  await page.goBack();
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/censo$/);
  await esperarHidratacion(fila(page, OTRO));
  await coherente(page, reposo);
  await cerrarSiAbierta(page);
  await esperarReposo(tabla(page), reposo);

  await abrir(page, DOS);
  await atajo(page, "Control+1", /\/hoy$/);
  await atajo(page, "Control+2", /\/censo$/);
  await esperarHidratacion(fila(page, OTRO));
  await coherente(page, reposo);
  await cerrarSiAbierta(page);
  await esperarReposo(tabla(page), reposo);
  await abrir(page, UNO);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);

  // 6. Llegar con ?paciente=<id> (enlace directo a la ficha), cerrar y abrir otra.
  await page.goto(`/censo?paciente=${e.ids[OTRO]}`);
  await esperarHidratacion(fila(page, OTRO));
  await esperarTarjetaVisible(page);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);
  await abrir(page, UNO);
  await cerrarConBoton(page);
  await esperarReposo(tabla(page), reposo);
}

const ALTOS = { 1440: 900, 1920: 1080, 2000: 1250 } as const;

for (const ancho of [1440, 1920, 2000] as const) {
  test.describe(`escritorio ${ancho}`, () => {
    // 2000: la ventana de la Mac del defecto (retina).
    test.use({
      viewport: { width: ancho, height: ALTOS[ancho] },
      deviceScaleFactor: ancho === 2000 ? 2 : 1,
    });

    test("la secuencia del defecto: abrir y cerrar, ir al tablero, volver y abrir la de otro servicio", async ({
      page,
    }) => {
      const e = await escenario();
      await entrarJefe(page, e.j);
      await esperarHidratacion(enlaceCensoDelTablero(page));
      await irAlCenso(page, "tablero");
      const reposo = await geometria(tabla(page));
      // Una ficha cualquiera abierta y cerrada en esta sesión del censo…
      await abrir(page, UNO);
      await cerrarConBoton(page);
      await esperarReposo(tabla(page), reposo);
      // …se va al tablero y vuelve por "Ver en el censo" (la pantalla del censo sobrevive)…
      await page.getByRole("link", { name: "Inicio" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);
      await esperarHidratacion(enlaceCensoDelTablero(page));
      await irAlCenso(page, "tablero");
      await esperarReposo(tabla(page), reposo);
      // …y el clic en la fila completa del paciente de otro servicio muestra su ficha.
      await abrir(page, OTRO);
      await expect(tarjeta(page).locator("[data-ficha-tarjeta]")).toContainText(/otro servicio/i);
      await cerrarConBoton(page);
      await esperarReposo(tabla(page), reposo);
      for (const n of [DOS, OTRO, UNO]) {
        await abrir(page, n);
        await cerrarConBoton(page);
        await esperarReposo(tabla(page), reposo);
      }
      expect(erroresDePagina).toEqual([]);
    });

    test("desde el tablero: toda vía de abrir y cerrar deja el censo en reposo", async ({
      page,
    }) => {
      const e = await escenario();
      await entrarJefe(page, e.j);
      await esperarHidratacion(enlaceCensoDelTablero(page));
      await irAlCenso(page, "tablero");
      await recorrerVias(page, e);
      expect(erroresDePagina).toEqual([]);
    });

    test("desde la barra lateral, con movimiento reducido", async ({ page }) => {
      test.skip(ancho === 2000, "La vía lateral con movimiento reducido basta en 1440 y 1920");
      await page.emulateMedia({ reducedMotion: "reduce" });
      const e = await escenario();
      await entrarJefe(page, e.j);
      await esperarHidratacion(
        page
          .getByRole("navigation", { name: "Secciones" })
          .getByRole("link", { name: "Censo", exact: true }),
      );
      await irAlCenso(page, "lateral");
      await recorrerVias(page, e);
      expect(erroresDePagina).toEqual([]);
    });
  });
}

/** ¿Es la respuesta de una acción de servidor (POST con cabecera next-action)? */
const esAccion = (r: { method(): string; headers(): Record<string, string> }) =>
  r.method() === "POST" && Boolean(r.headers()["next-action"]);
/** La lectura única de la ficha (historial, fotos, laboratorios…). */
const esFicha = (r: { url(): string }) => new URL(r.url()).pathname === "/api/censo/ficha";

test.describe("la ficha que falla al cargar", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("si la ficha truena: mensaje con referencia y Reintentar dentro del panel; cerrar deja el reposo", async ({
    page,
  }) => {
    const e = await escenario();
    await entrarJefe(page, e.j);
    await esperarHidratacion(enlaceCensoDelTablero(page));
    await irAlCenso(page, "tablero");
    const reposo = await geometria(tabla(page));

    // El historial de pendientes llega con una forma que la ficha no espera (como un servidor de
    // otra versión): la ficha truena al pintarse.
    const romper = async (ruta: import("@playwright/test").Route) => {
      if (!esFicha(ruta.request())) return ruta.fallback();
      const r = await ruta.fetch();
      const cuerpo = (await r.text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { parte: string; valor: object })
        .map((l) => (l.parte === "historial" ? { ...l, valor: { otros: 5 } } : l))
        .map((l) => `${JSON.stringify(l)}\n`)
        .join("");
      await ruta.fulfill({ response: r, body: cuerpo });
    };
    await page.route("**/censo**", romper);

    const panel = tarjeta(page);
    await celda(page, OTRO).click();
    await esperarTarjetaVisible(page);
    await expect(panel.locator("[data-ficha-error]")).toBeVisible();
    await expect(panel).toContainText("No se pudo mostrar la ficha");
    await expect(panel).toContainText(/referencia F-[0-9A-Z]{8}/);
    await expect(panel).toHaveAccessibleName(OTRO);
    // La tabla y su barra siguen vivas: cerrar deja el reposo y otra ficha (también rota) se
    // muestra con su mensaje, sin dejar la tabla angosta.
    await cerrarConBoton(page);
    await esperarReposo(tabla(page), reposo);
    await celda(page, UNO).click();
    await esperarTarjetaVisible(page);
    await expect(panel.locator("[data-ficha-error]")).toBeVisible();

    // Reintentar con el servidor ya sano: la ficha aparece en el mismo panel.
    await page.unroute("**/censo**", romper);
    const lectura = page.waitForResponse((r) => esFicha(r.request()));
    await panel.getByRole("button", { name: "Reintentar" }).click();
    await lectura;
    await page.waitForTimeout(500);
    await expect(panel.locator("[data-ficha-error]")).toHaveCount(0);
    await cerrarConBoton(page);
    await esperarReposo(tabla(page), reposo);
    await abrir(page, OTRO);
    await expect(panel.locator("[data-ficha-error]")).toHaveCount(0);
    await cerrarConBoton(page);
    await esperarReposo(tabla(page), reposo);
    // Lo que truena dentro del límite no llega a la página como error sin atrapar.
    expect(erroresDePagina).toEqual([]);
  });

  test("cliente de un despliegue anterior: avisa, recarga y todo vuelve a funcionar", async ({
    page,
  }) => {
    const e = await escenario();
    await entrarJefe(page, e.j);
    await esperarHidratacion(enlaceCensoDelTablero(page));
    await irAlCenso(page, "tablero");
    const reposo = await geometria(tabla(page));

    // El servidor ya no conoce las acciones de este cliente (lo que responde Next tras un
    // despliegue): 404 con x-nextjs-action-not-found.
    const desconocida = async (ruta: import("@playwright/test").Route) => {
      if (!esAccion(ruta.request()) && !esFicha(ruta.request())) return ruta.fallback();
      await ruta.fulfill({
        status: 404,
        headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" },
        body: "Server action not found.",
      });
    };
    await page.route("**/censo**", desconocida);
    // La app recarga SOLA 1.2 s después del aviso (temporizador). Con la máquina ocupada la
    // recarga llegaba antes de que la prueba mirara el aviso o de que empezara a esperar el
    // «load» (que ya había pasado: 15 s en vano). Se retiene la recarga hasta haber mirado el
    // aviso (la página vieja sigue a la vista mientras la navegación espera) y el «load» se
    // espera desde antes de soltarla.
    let soltar: () => void = () => undefined;
    const retenida = new Promise<void>((r) => (soltar = r));
    const recarga = async (ruta: import("@playwright/test").Route) => {
      if (!ruta.request().isNavigationRequest()) return ruta.fallback();
      await retenida;
      await ruta.fallback();
    };
    const esElCenso = (u: URL) => u.pathname === "/censo";
    await page.route(esElCenso, recarga);
    await celda(page, OTRO).click();
    await esperarTarjetaVisible(page);
    const aviso = page.locator("[data-version-nueva]");
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText("Hay una versión nueva de la app");
    // Momento seguro (decisión del jefe, 6 dic): con el inspector abierto NO recarga; espera y
    // lo dice. Al cerrarlo, se recarga sola.
    await expect(aviso).toHaveAttribute("data-version-nueva", "esperando");
    await expect(aviso).toContainText("Se actualizará sola al cerrar lo que tienes abierto");
    // Ya desplegada la versión "nueva", la recarga la trae.
    await page.unroute("**/censo**", desconocida);
    const cargo = page.waitForEvent("load", { timeout: 15_000 });
    soltar();
    await cerrarConBoton(page);
    await cargo;
    await page.unroute(esElCenso, recarga);
    await expect(page).toHaveURL(/\/censo$/);
    await esperarHidratacion(fila(page, OTRO));
    await expect(aviso).toHaveCount(0);
    await esperarReposo(tabla(page), reposo);
    await abrir(page, OTRO);
    await cerrarConBoton(page);
    await esperarReposo(tabla(page), reposo);
  });
});

test.describe("escritorio con CPU limitada", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("abrir y cerrar sin esperar, con la CPU 6× más lenta (interrupciones)", async ({ page }) => {
    const e = await escenario();
    await entrarJefe(page, e.j);
    await esperarHidratacion(enlaceCensoDelTablero(page));
    await irAlCenso(page, "tablero");
    const reposo = await geometria(tabla(page));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    for (const [a, b] of [
      [UNO, OTRO],
      [OTRO, DOS],
      [DOS, UNO],
    ] as const) {
      // Abrir, cerrar a medio entrar y abrir otra a medio salir, sin esperar a ningún resorte.
      await celda(page, a).click();
      await cerrarConBoton(page);
      await celda(page, b).click();
      await esperarTarjetaVisible(page);
      await cerrarConBoton(page);
      await esperarReposo(tabla(page), reposo);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  });
});

test.describe("las otras pantallas con inspector (mismo componente)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Hoy en el piso y Plantilla: abrir, cerrar y volver a abrir", async ({ page }) => {
    const e = await escenario();
    await entrarJefe(page, e.j);

    // Hoy en el piso: graves → ficha, dos veces.
    await page.goto("/hoy");
    await abrirSeccion(page, "atencion");
    const contenido = page.locator('[data-seccion="atencion"]');
    const graves = page.getByRole("button", { name: /^Pacientes graves: 1/ });
    await esperarHidratacion(graves);
    const reposoHoy = await geometria(contenido);
    for (let i = 0; i < 2; i++) {
      await graves.click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: new RegExp(UNO) })
        .click();
      await esperarTarjetaVisible(page);
      await expect(tarjeta(page)).toHaveAccessibleName(UNO);
      await cerrarConBoton(page);
      await esperarReposo(contenido, reposoHoy);
    }

    // Plantilla del jefe: cada persona abre su inspector.
    await page.goto("/jefatura/plantilla");
    const tablaPlantilla = page.locator("[data-reserva-inspector]:visible [role=region]").first();
    const filaPersona = (n: string) =>
      tablaPlantilla.locator("tr[data-clave]").filter({ hasText: n });
    await esperarHidratacion(tablaPlantilla.locator("tr[data-clave]").first());
    const reposoPlantilla = await geometria(tablaPlantilla);
    for (const n of [e.j.medicos[0], e.j.medicos[1]]) {
      await filaPersona(n).getByText(n, { exact: true }).click();
      await esperarInspectorVisible(tablaPlantilla);
      await cerrarInspector(page);
      await esperarReposo(tablaPlantilla, reposoPlantilla);
    }
  });
});

test.describe("teléfono (tarjeta a pantalla completa)", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Pixel 7"];
  test.use({
    viewport: { width: 412, height: 839 },
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
  });

  test("abrir, volver y navegar con la ficha encima deja la escena en su sitio", async ({
    page,
  }) => {
    const e = await escenario();
    await entrarJefe(page, e.j);
    await page.goto("/censo");
    const escena = page.locator("[data-escena]:visible");
    const filaTel = (n: string) => page.getByRole("button", { name: new RegExp(`^${n}`) });
    // El «‹ Censo» de la tarjeta (en el teléfono, a pantalla completa).
    const volver = () =>
      tarjeta(page)
        .getByRole("button", { name: /^Volver a Censo/ })
        .click();
    await esperarHidratacion(filaTel(OTRO));
    const reposo = await geometria(escena);
    for (const n of [UNO, OTRO, DOS]) {
      await filaTel(n).click();
      await expect(page.getByRole("dialog", { name: n, exact: true })).toBeVisible();
      await volver();
      await esperarReposo(escena, reposo);
    }
    // Atrás del navegador con la ficha encima, y de vuelta: la escena no queda corrida ni inerte.
    await filaTel(OTRO).click();
    await expect(page.getByRole("dialog", { name: OTRO, exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/jefatura$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/censo$/);
    await esperarHidratacion(filaTel(OTRO));
    if (await page.getByRole("dialog", { name: OTRO, exact: true }).isVisible()) await volver();
    await esperarReposo(escena, reposo);
    await filaTel(DOS).click();
    await expect(page.getByRole("dialog", { name: DOS, exact: true })).toBeVisible();
    await volver();
    await esperarReposo(escena, reposo);
  });
});

// WebKit (Safari en la Mac; E2E_WEBKIT=0 lo omite): la secuencia del defecto en escritorio.
test("WebKit escritorio: abrir, cerrar y abrir otra ficha", async ({ baseURL }) => {
  test.skip(process.env.E2E_WEBKIT === "0", "WebKit desactivado (E2E_WEBKIT=0)");
  // El proyecto fija el ejecutable de Chromium; WebKit lleva el suyo (o el de Playwright).
  const navegador = await webkit.launch({
    executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
  });
  let ctx: BrowserContext | null = null;
  try {
    ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const e = await escenario();
    await entrarJefe(page, e.j);
    await esperarHidratacion(enlaceCensoDelTablero(page));
    await irAlCenso(page, "tablero");
    const reposo = await geometria(tabla(page));
    for (const n of [UNO, OTRO, DOS, OTRO]) {
      await abrir(page, n);
      await cerrarConBoton(page);
      await esperarReposo(tabla(page), reposo);
    }
  } finally {
    await ctx?.close();
    await navegador.close();
  }
});

// Capas que entran y salen interrumpidas (f1-movimiento-limpio): abrir y cerrar a media
// animación, abrir otra mientras la anterior sale y doble clic. El estado visible del panel no
// puede depender de que una animación termine o se cancele (resorte-compositor.ts): al final,
// o hay inspector que de verdad se ve, o reposo exacto. Chromium y WebKit de escritorio.
for (const motor of ["chromium", "webkit"] as const)
  test(`${motor} escritorio: abrir y cerrar interrumpidos y doble clic`, async ({
    browser,
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const navegador =
      motor === "webkit"
        ? await webkit.launch({
            executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : webkit.executablePath(),
          })
        : browser;
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    try {
      const page = await ctx.newPage();
      const errores: string[] = [];
      page.on("pageerror", (x) => errores.push(`${x.name}: ${x.message}`));
      const e = await escenario();
      await entrarJefe(page, e.j);
      await esperarHidratacion(enlaceCensoDelTablero(page));
      await irAlCenso(page, "tablero");
      const reposo = await geometria(tabla(page));
      const cerrar = () => tarjeta(page).locator("[data-cerrar-tarjeta]").click();
      for (let i = 0; i < 3; i++) {
        // Abrir y, sin esperar a que llegue, cerrar: sale desde donde iba.
        await celda(page, UNO).click();
        await cerrar();
        // Abrir otra mientras la anterior aún sale (la tarjeta que sale ya no tapa la tabla), y
        // con doble clic: el segundo clic no cierra la que acaba de abrir.
        await celda(page, OTRO).click();
        await cerrar();
        await celda(page, DOS).dblclick();
        await esperarTarjetaVisible(page);
        await expect(tarjeta(page)).toHaveAccessibleName(DOS);
        // Cerrar y reabrir de inmediato la misma: debe quedar abierta y visible.
        await cerrar();
        await celda(page, DOS).click();
        await esperarTarjetaVisible(page);
        await cerrar();
        await esperarReposo(tabla(page), reposo);
      }
      // Ni siquiera el AbortError de una View Transition saltada (ya se atiende).
      expect(errores).toEqual([]);
    } finally {
      await ctx.close();
      if (motor === "webkit") await navegador.close();
    }
  });
