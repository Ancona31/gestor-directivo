import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Aserciones reutilizables de "pantalla en reposo" para las pantallas con ficha o inspector
 * (censo, Hoy en el piso, plantilla, muestra): tras CUALQUIER vía de apertura y cierre, el
 * contenido debe volver exactamente a su geometría de reposo, sin animaciones de script vivas,
 * sin data-moviendo ni inert colgados, sin sitio reservado para un inspector que no está y, si
 * el inspector está abierto, visible de verdad.
 */

export interface Geometria {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Rectángulo del contenedor (redondeado a 1/100 de px para comparar exacto). */
export async function geometria(contenedor: Locator): Promise<Geometria> {
  return contenedor.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const k = (n: number) => Math.round(n * 100) / 100;
    return { x: k(r.x), y: k(r.y), ancho: k(r.width), alto: k(r.height) };
  });
}

interface Diagnostico {
  geometria: Geometria;
  transformContenedor: string;
  transformEscena: string | null;
  animacionesDeScript: number;
  /** Animaciones de la transición entre pantallas: mientras duran, los toques no llegan al contenido. */
  transicion: number;
  moviendo: number;
  escenaInerte: boolean;
  reserva: string | null;
  inspectores: { estado: string | null; visibilidad: string; opacidad: string; dentro: boolean }[];
  filaActiva: number;
}

async function diagnosticar(contenedor: Locator): Promise<Diagnostico> {
  return contenedor.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const k = (n: number) => Math.round(n * 100) / 100;
    const escena = el.closest<HTMLElement>("[data-escena]");
    // Solo las de script (Web Animations de los resortes); las transiciones y animaciones de CSS
    // (indicadores, presión de botones) no cuentan.
    const deScript = document
      .getAnimations()
      .filter(
        (a) =>
          !(typeof CSSAnimation !== "undefined" && a instanceof CSSAnimation) &&
          !(typeof CSSTransition !== "undefined" && a instanceof CSSTransition),
      );
    const reserva = el.closest<HTMLElement>("[data-reserva-inspector]") ?? el;
    return {
      geometria: { x: k(r.x), y: k(r.y), ancho: k(r.width), alto: k(r.height) },
      transformContenedor: getComputedStyle(el).transform,
      transformEscena: escena ? getComputedStyle(escena).transform : null,
      animacionesDeScript: deScript.length,
      // Con `activeViewTransition`: tapa la pantalla desde que cambia el contenido, antes de animarse.
      transicion: Math.max(
        Number(!!(document as { activeViewTransition?: unknown }).activeViewTransition),
        document
          .getAnimations()
          .filter((a) =>
            (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith("::view-transition"),
          ).length,
      ),
      moviendo: document.querySelectorAll("[data-moviendo]").length,
      escenaInerte: Boolean(el.closest("[inert]")),
      reserva: reserva.getAttribute("data-reserva-inspector"),
      inspectores: [...document.querySelectorAll<HTMLElement>("aside[data-inspector]")].map((a) => {
        const e = getComputedStyle(a);
        const ra = a.getBoundingClientRect();
        return {
          estado: a.getAttribute("data-inspector"),
          visibilidad: e.visibility,
          opacidad: e.opacity,
          dentro: ra.width > 0 && ra.right <= window.innerWidth + 0.5 && ra.left >= 0,
        };
      }),
      filaActiva: el.querySelectorAll("[data-activa]").length,
    };
  });
}

/**
 * El contenedor quedó en reposo y SIN inspector: misma geometría que `referencia`, transform
 * none (él y su escena), sin animaciones de script, sin data-moviendo, sin inert, sin reserva
 * de inspector ni fila activa, y sin inspector montado.
 */
export async function esperarReposo(contenedor: Locator, referencia: Geometria) {
  await expect
    .poll(
      async () => {
        const d = await diagnosticar(contenedor);
        return {
          geometria: d.geometria,
          transformContenedor: d.transformContenedor,
          transformEscena: d.transformEscena ?? "none",
          animacionesDeScript: d.animacionesDeScript,
          transicion: d.transicion,
          moviendo: d.moviendo,
          escenaInerte: d.escenaInerte,
          reserva: d.reserva ?? "no",
          inspectores: d.inspectores.length,
          filaActiva: d.filaActiva,
        };
      },
      { timeout: 10_000, message: "la pantalla no volvió a su reposo" },
    )
    .toEqual({
      geometria: referencia,
      transformContenedor: "none",
      transformEscena: "none",
      animacionesDeScript: 0,
      transicion: 0,
      moviendo: 0,
      escenaInerte: false,
      reserva: "no",
      inspectores: 0,
      filaActiva: 0,
    });
}

/**
 * Con ficha abierta en escritorio: el sitio que reserva el contenido corresponde a un inspector
 * que SE VE (abierto, visible, opaco y dentro de la ventana), ya quieto. Es justo lo que faltaba
 * en el defecto: tabla angosta y fila activa sin panel.
 */
export async function esperarInspectorVisible(contenedor: Locator) {
  await expect
    .poll(
      async () => {
        const d = await diagnosticar(contenedor);
        return {
          reserva: d.reserva,
          inspectores: d.inspectores,
          animacionesDeScript: d.animacionesDeScript,
          moviendo: d.moviendo,
        };
      },
      { timeout: 10_000, message: "hay sitio reservado para la ficha pero no se ve" },
    )
    .toEqual({
      reserva: "si",
      inspectores: [{ estado: "abierto", visibilidad: "visible", opacidad: "1", dentro: true }],
      animacionesDeScript: 0,
      moviendo: 0,
    });
}

/**
 * La tarjeta flotante del paciente (censo, pase y resumen; 18 dic) abierta de verdad y quieta:
 * un solo <dialog> modal abierto (no a media salida), su tarjeta visible, opaca, dentro de la
 * ventana y sin resortes vivos.
 */
export async function esperarTarjetaVisible(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const dialogos = [
            ...document.querySelectorAll<HTMLDialogElement>("dialog[data-tarjeta-paciente]"),
          ];
          const abiertos = dialogos.filter((d) => d.open && !d.hasAttribute("data-cerrando"));
          const d = abiertos[0];
          const t = d?.children[1] as HTMLElement | undefined;
          const e = t ? getComputedStyle(t) : null;
          const r = t?.getBoundingClientRect();
          return {
            abiertas: abiertos.length,
            modal: d ? d.matches(":modal") : false,
            visibilidad: e?.visibility ?? null,
            opacidad: e?.opacity ?? null,
            dentro: r ? r.width > 0 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5 : false,
            animaciones: t ? t.getAnimations().length : -1,
          };
        }),
      { timeout: 10_000, message: "la tarjeta del paciente no se ve" },
    )
    .toEqual({
      abiertas: 1,
      modal: true,
      visibilidad: "visible",
      opacidad: "1",
      dentro: true,
      animaciones: 0,
    });
}

/**
 * Espera a que React hidrate ESE elemento (ya tiene sus manejadores): actuar antes pierde el
 * clic o el atajo. Con streaming, cada parte hidrata a su tiempo; por eso se mira el elemento.
 */
export async function esperarHidratacion(elemento: Locator) {
  await expect
    .poll(
      () =>
        elemento
          .first()
          .evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$")))
          .catch(() => false),
      { timeout: 20_000, message: "el elemento no hidrató" },
    )
    .toBe(true);
}

/**
 * Se abrió o plegó algo y ese punto era del pendiente de al lado: ahí no recibe toques por 0.3 s. Solo hace falta
 * cuando el punto cambió de pendiente.
 */
export const seAlcanzaALeer = (page: Page) => page.waitForTimeout(350);

/**
 * Lo que trae el toque propio (el siguiente paciente, «Hecho» donde estaba «Voy yo») recibe toques a los 0.8 s de
 * pintarse: con la máquina cargada, se pinta después de que ya está en la página.
 */
export async function recibeToques(page: Page) {
  await page.evaluate(
    () => new Promise<void>((s) => requestAnimationFrame(() => requestAnimationFrame(() => s()))),
  );
  await page.waitForTimeout(900);
}
