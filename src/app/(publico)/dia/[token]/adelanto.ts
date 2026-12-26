/**
 * El adelanto de la página del día (1334): pide los datos en cuanto llega la página, sin esperar a que
 * cargue su programa, y los pinta con el mismo dibujo (`DiaPublicado`, hecho en el servidor). En un 4G lento
 * es lo que separa ver los nombres en un segundo de verlos en más de dos. Cuando el programa carga, usa esta
 * misma respuesta y quita el adelanto.
 *
 * Los datos no vienen en el código de la página, y al salir de ella el adelanto también se vacía.
 */
/** La primera lectura; la página se la anuncia al navegador para que la pida desde el principio. */
export const RUTA_ADELANTO = "/api/quirofano/dia/";
export const ID_ADELANTO = "dia-adelanto";

export interface Adelanto {
  peticion: Promise<{ programacion?: unknown; html?: string } | undefined>;
  /** Cuándo llegó la respuesta. */
  en: number;
  /** El programa ya cargó: él pinta. */
  listo: boolean;
  /** Se salió de la página antes de que cargara el programa: hay que comprobar antes de enseñar. */
  tapado: boolean;
}

declare global {
  interface Window {
    adelantoDelDia?: Adelanto;
  }
}

/** Texto fijo: el token sale de la dirección, no se escribe aquí. */
export const GUION_ADELANTO = `(function () {
  var w = window, d = document;
  var caja = function () { return d.getElementById("${ID_ADELANTO}"); };
  var a = (w.adelantoDelDia = { listo: false, tapado: false, en: 0 });
  a.peticion = fetch("${RUTA_ADELANTO}" + location.pathname.split("/")[2], {
    priority: "high", signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
  }).then(function (r) { return r.ok ? r.json() : undefined; }).catch(function () {});
  a.peticion.then(function (r) {
    a.en = Date.now();
    if (r && r.html && !a.listo && !a.tapado && d.visibilityState === "visible" && caja()) caja().innerHTML = r.html;
    if (r) delete r.html;
  });
  var tapar = function () {
    if (a.listo) return;
    a.tapado = true;
    if (caja()) caja().innerHTML = "";
  };
  d.addEventListener("visibilitychange", function () { if (d.visibilityState !== "visible") tapar(); });
  w.addEventListener("pagehide", tapar);
})();`;
