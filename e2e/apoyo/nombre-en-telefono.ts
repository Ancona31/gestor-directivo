import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Browser, type Page } from "@playwright/test";
import { entrarComoResidente, nssFicticio, sembrarCensoIngreso } from "./censo";
import { dispositivoDe, horaLocalDelServicio, ipDePrueba } from "./supabase";

/**
 * El nombre en la tarjeta del censo del teléfono (el jefe, 6 dic, con captura del iPhone: la 304
 * «salía sin nombre» con tres insignias). Un paciente ficticio de nombre largo con las tres
 * insignias a la vez —«Recién ingresado», el reloj de cadera y la gota de alergia— a 390 px:
 * el nombre va en su renglón, se lee al menos «Nombre PrimerApellido» sin cortarse y no se
 * encima con las insignias, que van debajo. En claro y en oscuro.
 *
 * La comprobación no depende de la fuente (cada navegador y sistema pinta con la suya: el
 * WebKit del CI resuelve la pila del sistema a DejaVu Sans, más ancha): o se ve el completo sin
 * cortar, o el corto sin cortar (en uno o dos renglones), y cada forma más corta solo cuando la
 * más larga de verdad no cabe. Con `fuente` se ensancha a propósito.
 *
 * Capturas: CAPTURAS_C1=antes|despues las guarda en docs/estado/reportes/c1-capturas/.
 */
export const NOMBRE = "Marco Antonio Interián Chablé";
export const CORTO = "Marco Antonio Interián";
const RAIZ = resolve(__dirname, "../../docs/estado/reportes/c1-capturas");

/**
 * Fuentes ensanchadas a propósito, inyectadas en la hoja de estilos de la app (están desde el
 * primer pintado, antes de hidratar). «ancha»: DejaVu Sans, la que usa el WebKit del CI; con ella
 * el corto ya no cabe en un renglón a 390 px. «muy-ancha»: además, espaciado de 0.15em en el
 * nombre: el corto no cabe en un renglón con ninguna fuente.
 */
export type FuenteDePrueba = "ancha" | "muy-ancha";
const CSS_FUENTE: Record<FuenteDePrueba, string> = {
  ancha: `*{font-family:"DejaVu Sans",sans-serif!important}`,
  "muy-ancha":
    `*{font-family:"DejaVu Sans",sans-serif!important}` +
    `[data-nombre-paciente],[data-nombre-paciente] *{letter-spacing:.15em!important}`,
};

export async function sembrarNombreLargo() {
  const s = await sembrarCensoIngreso();
  // Mediodía en la unidad: el de hace una hora es de la guardia de hoy («Recién ingresado»).
  horaLocalDelServicio(s.servicioId, 12);
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const { error } = await cliente.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: NOMBRE,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1950OR",
    // Fractura de cadera: lleva el reloj de la meta de tiempo.
    p_diagnostico_cie10: "S72.0",
    p_diagnostico_texto: "Fractura de cuello femoral derecho",
    p_lado: "derecho",
    p_cama: "304",
    p_comorbilidades: [],
    p_alergias: ["Penicilina"],
    p_sin_alergias_conocidas: false,
    p_anticoagulante: false,
    p_requiere_protocolo: true,
    p_ingreso_en: new Date(Date.now() - 3_600_000).toISOString(),
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return s;
}

/**
 * Lo que se ve del nombre y si respeta la regla, medido en la página con la maquetación real.
 * Corre dentro del navegador: no usa nada de fuera.
 */
function leerNombre(el: Element, { nombre, corto }: { nombre: string; corto: string }) {
  const caja = el as HTMLElement;
  // Lo que se ve: sin el texto que queda solo para el lector de pantalla.
  const nodos = [...caja.childNodes].filter(
    (n) => n.nodeType === Node.TEXT_NODE || !(n as Element).matches(".sr-only"),
  );
  const visible = nodos
    .map((n) => n.textContent ?? "")
    .join("")
    .trim();
  const rango = document.createRange();
  rango.setStartBefore(nodos[0]);
  rango.setEndAfter(nodos[nodos.length - 1]);
  // Cortado: algún trozo del texto, ya maquetado, se sale de la caja (elipsis o renglón de más).
  const r = caja.getBoundingClientRect();
  const trozos = [...rango.getClientRects()].filter((t) => t.width > 0);
  const cortado = trozos.some(
    (t) => t.left < r.left - 1 || t.right > r.right + 1 || t.bottom > r.bottom + 1,
  );
  const renglones = new Set(trozos.map((t) => Math.round(t.top))).size;
  // Cuánto mide cada forma en una sola línea, con la misma tipografía, en una sonda que se quita
  // en el acto, y cuánto hay a lo ancho del contenedor.
  const contenedor = caja.parentElement!;
  const cs = getComputedStyle(contenedor);
  const disponible =
    contenedor.getBoundingClientRect().width -
    parseFloat(cs.paddingLeft) -
    parseFloat(cs.paddingRight) -
    parseFloat(cs.borderLeftWidth) -
    parseFloat(cs.borderRightWidth);
  const tipo = getComputedStyle(caja);
  const ancho = (texto: string) => {
    const sonda = document.createElement("span");
    sonda.style.cssText =
      "position:absolute;visibility:hidden;display:block;width:max-content;max-width:none;" +
      "white-space:nowrap;padding:0;border:0";
    sonda.style.font = tipo.font;
    sonda.style.fontFamily = tipo.fontFamily;
    sonda.style.fontWeight = tipo.fontWeight;
    sonda.style.fontSize = tipo.fontSize;
    sonda.style.letterSpacing = tipo.letterSpacing;
    sonda.style.wordSpacing = tipo.wordSpacing;
    sonda.style.fontFeatureSettings = tipo.fontFeatureSettings;
    sonda.style.fontVariationSettings = tipo.fontVariationSettings;
    sonda.style.fontOpticalSizing = tipo.fontOpticalSizing;
    sonda.textContent = texto;
    contenedor.appendChild(sonda);
    const a = sonda.getBoundingClientRect().width;
    sonda.remove();
    return a;
  };
  const anchoCompleto = ancho(nombre);
  const anchoCorto = ancho(corto);
  const forma = caja.getAttribute("data-nombre-forma");
  const problemas: string[] = [];
  if (visible !== nombre && visible !== corto) problemas.push(`se ve «${visible}»`);
  if (cortado) problemas.push("cortado");
  if (visible === nombre && renglones !== 1) problemas.push("completo en más de un renglón");
  if (visible === corto && anchoCompleto + 1 <= disponible)
    problemas.push("corto aunque el completo cabe");
  if (renglones > 1 && anchoCorto + 1 <= disponible)
    problemas.push("dos renglones aunque el corto cabe en uno");
  return {
    ok: problemas.length === 0,
    problemas,
    visible,
    forma,
    renglones,
    medido: caja.hasAttribute("data-nombre-medido"),
    anchos: {
      completo: +anchoCompleto.toFixed(2),
      corto: +anchoCorto.toFixed(2),
      disponible: +disponible.toFixed(2),
    },
    fuente: getComputedStyle(caja).fontFamily,
  };
}

export async function revisarTarjeta(
  navegador: Browser,
  s: Awaited<ReturnType<typeof sembrarNombreLargo>>,
  tema: "light" | "dark",
  { sufijo = "", fuente }: { sufijo?: string; fuente?: FuenteDePrueba } = {},
) {
  const ctx = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: navegador.browserType().name() !== "firefox",
    hasTouch: true,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    // Con la fuente inyectada, sin el service worker: si él sirve la hoja, `route` no la ve.
    serviceWorkers: fuente ? "block" : "allow",
  });
  if (fuente) {
    await ctx.route("**/_next/static/**/*.css", async (ruta) => {
      const respuesta = await ruta.fetch();
      const cuerpo = `${await respuesta.text()}\n${CSS_FUENTE[fuente]}`;
      await ruta.fulfill({ response: respuesta, body: cuerpo });
    });
  }
  const page = await ctx.newPage();
  try {
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    const tarjeta = page
      .locator("li")
      .filter({ hasText: NOMBRE })
      .filter({ visible: true })
      .first();
    await expect(tarjeta).toBeVisible({ timeout: 15_000 });
    await tarjeta.scrollIntoViewIfNeeded();
    const nombre = tarjeta.locator("[data-nombre-paciente]");
    // «Antes» solo deja las capturas del defecto (sus aserciones fallarían, que es el punto).
    if (process.env.CAPTURAS_C1 === "antes") {
      await foto(page, tema, sufijo);
      return;
    }
    // Ya hidratado y medido (antes de eso sale el completo con elipsis, como del servidor).
    await expect(nombre).toHaveAttribute("data-nombre-medido", "", { timeout: 15_000 });
    await foto(page, tema, sufijo);
    await expect(tarjeta.locator("[data-marca-recien-ingresado]")).toBeVisible();
    await expect(tarjeta.locator("[data-reloj-cadera]")).toBeVisible();
    await expect(tarjeta.locator('[data-burbuja-de="alergia"]')).toBeVisible();
    await expect(nombre).toBeVisible();

    // La regla, sea cual sea la fuente: completo sin cortar, o el corto sin cortar; nunca una
    // inicial ni vacío; nunca el completo con elipsis si el corto cabe.
    await expect
      .poll(() => nombre.evaluate(leerNombre, { nombre: NOMBRE, corto: CORTO }), {
        timeout: 10_000,
      })
      .toMatchObject({ ok: true });
    const lectura = await nombre.evaluate(leerNombre, { nombre: NOMBRE, corto: CORTO });
    console.log(`nombre (${navegador.browserType().name()}, ${fuente ?? "propia"}):`, lectura);
    // Con el corto a la vista, el completo sigue en el DOM para el lector de pantalla.
    if (lectura.visible === CORTO) await expect(nombre).toHaveAttribute("data-nombre-corto", "");
    await expect(nombre).toHaveText(NOMBRE);
    // La fuente ensanchada de verdad llegó a la página.
    if (fuente) expect(lectura.fuente, JSON.stringify(lectura)).toContain("DejaVu Sans");
    if (fuente === "muy-ancha") {
      // El corto no cabe en un renglón: dos renglones, entero, en vez de elipsis.
      expect(lectura.forma, JSON.stringify(lectura)).toBe("dos-renglones");
      expect(lectura.renglones).toBe(2);
    }
    // El nombre arriba, las insignias debajo: sin encimarse.
    const cajaNombre = (await nombre.boundingBox())!;
    for (const insignia of [
      "[data-marca-recien-ingresado]",
      "[data-reloj-cadera]",
      '[data-burbuja-de="alergia"]',
    ]) {
      const c = (await tarjeta.locator(insignia).boundingBox())!;
      expect(c.y).toBeGreaterThanOrEqual(cajaNombre.y + cajaNombre.height - 1);
    }
    expect(cajaNombre.width).toBeGreaterThan(120);
  } finally {
    await ctx.close();
  }
}

async function foto(page: Page, tema: string, sufijo: string) {
  const etapa = process.env.CAPTURAS_C1;
  if (!etapa) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({
    path: `${RAIZ}/${etapa}-390-${tema === "dark" ? "oscuro" : "claro"}${sufijo}.png`,
  });
}
