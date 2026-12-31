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

/** Lo que tarda en soltarse el freno de las listas desde el último movimiento, según `docs/especificacion/censo.md`. */
const FRENO_MS = {
  "se movió": 600,
  /** «Egresos de hoy»: se fue el que regresó quien mira, y nadie más cambió nada. */
  "movió quien mira": 300,
  "cambió de pestaña": 300,
} as const;
/** Lo que se le perdona, en tiempo quieto (abajo). Un freno de 750 donde van 600, o de 450 donde van 300, no pasa. */
const MARGEN_MS = 100;

/**
 * Llámala antes de lo que mueve la lista: apunta dentro de la página cuánto llevan quietos los renglones desde que de
 * verdad se movieron. De cada cuadro cuenta 34 ms cuando mucho: con la máquina atorada, el freno (que va por reloj) se
 * suelta antes de que aquí se junte el tiempo, así que la lentitud no se confunde con un freno mal puesto. Se pierde al
 * cargar otra página.
 */
export async function vigilarLista(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { listaQuieta?: () => number };
    if (w.listaQuieta) return;
    const numero = new WeakMap<Element, number>();
    let cuantos = 0;
    let [quieta, antes, visto] = [0, "", performance.now()];
    const mirar = () => {
      const van = [...document.querySelectorAll("li, tr, article")]
        .filter((e) => e.getClientRects().length)
        .map((e) => {
          if (!numero.has(e)) numero.set(e, cuantos++);
          const { left, top, height } = e.getBoundingClientRect();
          return [numero.get(e), ...[left, top, height].map(Math.round)].join();
        })
        .join(" ");
      const ahora = performance.now();
      quieta = van === antes ? quieta + Math.min(34, ahora - visto) : 0;
      [antes, visto] = [van, ahora];
      requestAnimationFrame(mirar);
    };
    w.listaQuieta = () => quieta;
    mirar();
  });
}

/**
 * Espera a que el toque en `boton` cuente en su lista (el freno de `recien-movido.tsx`: si la lista se movió, por un
 * momento no cuenta el que cae donde había otro). No espera un tiempo: le pregunta al freno de verdad por el punto donde
 * va a caer el toque. Falla si con la lista quieta tarda más de lo que dice `censo.md`, si la lista no tiene freno y en
 * un botón que abre o pliega algo (ahí, preguntar cambia a la app). No manda ningún clic, que para la app sería un
 * gesto: el toque de la prueba sigue siendo uno y de verdad. Antes de lo que mueve la lista va `vigilarLista`.
 *
 * `useRecienMovidos` solo contesta. `BajoElDedo` (la mesa y la franja de prioritarios) sí vuelve a medir cuando se le
 * pregunta: antes de usarla ahí, comprueba que preguntar no cambie el resultado.
 */
export async function elToqueCuenta(boton: Locator, porque: keyof typeof FRENO_MS) {
  await boton.scrollIntoViewIfNeeded();
  const resultado = await boton.evaluate(async (b, limite) => {
    const { listaQuieta } = window as unknown as { listaQuieta?: () => number };
    if (!listaQuieta) return "falta vigilarLista antes de lo que mueve la lista";
    if (b.closest("button, a")?.hasAttribute("aria-expanded"))
      return "no se puede usar en un botón que abre o pliega algo (aria-expanded)";
    const cuadro = () => new Promise<void>((s) => requestAnimationFrame(() => s()));
    // Lo que se acaba de pintar se revisa en el siguiente cuadro.
    await cuadro();
    await cuadro();
    const empezo = performance.now();
    for (;;) {
      const frenos: ((e: object) => void)[] = [];
      for (let e = b.parentElement; e; e = e.parentElement) {
        const clave = Object.keys(e).find((k) => k.startsWith("__reactProps$"));
        const props = clave && (e as unknown as Record<string, Record<string, unknown>>)[clave];
        if (props && typeof props.onClickCapture === "function")
          frenos.push(props.onClickCapture as (e: object) => void);
      }
      if (!frenos.length) return "esta lista no tiene freno";
      const { left, top, width, height } = b.getClientRects()[0] ?? new DOMRect();
      const [clientX, clientY] = [left + width / 2, top + height / 2];
      const target = document.elementFromPoint(clientX, clientY);
      const tapado = !target || !b.contains(target);
      if (!tapado) {
        let cuenta = true;
        const no = () => (cuenta = false);
        for (const alTocar of frenos)
          alTocar({ target, clientX, clientY, detail: 1, preventDefault: no, stopPropagation: no });
        if (cuenta) return "cuenta";
        const quieta = Math.round(listaQuieta());
        if (quieta > limite)
          return `la lista lleva ${quieta} ms quieta y el toque sigue sin contar`;
      }
      if (performance.now() - empezo > 10_000)
        return tapado ? "está tapado" : "la lista no deja de moverse";
      await cuadro();
    }
  }, FRENO_MS[porque] + MARGEN_MS);
  expect(resultado, `el toque en la lista que ${porque}`).toBe("cuenta");
}
