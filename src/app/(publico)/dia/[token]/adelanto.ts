/**
 * El adelanto de la página del día (1334): pide los datos en cuanto llega la página, sin esperar a que
 * cargue su programa, y los pinta con el mismo dibujo (`DiaPublicado`, hecho en el servidor). En un 4G lento
 * es lo que separa ver los nombres en un segundo de verlos en más de dos. Cuando el programa carga, usa esta
 * misma respuesta y quita el adelanto.
 *
 * Los datos no vienen en el código de la página, y el adelanto se quita solo: al salir de ella, a la medianoche
 * o si el programa no toma el control en 15 segundos («Reintentar» vuelve a abrirla). No depende de la red.
 */
/** La primera lectura; la página se la anuncia al navegador para que la pida desde el principio. */
export const RUTA_ADELANTO = "/api/quirofano/dia/";
export const ID_ADELANTO = "dia-adelanto";

export interface Adelanto {
  /** La respuesta; sin nada en cuanto el programa la toma o el adelanto se quita. */
  peticion: Promise<{ programacion?: unknown } | undefined>;
  /** Cuándo llegó la respuesta. */
  en: number;
  /** El programa ya tomó el control: él pinta. */
  listo: boolean;
  /** Se quitó antes de que cargara el programa: hay que volver a leer antes de enseñar. */
  tapado: boolean;
  /** El servicio que se tocó antes de que cargara el programa. */
  servicio: string | null;
}

declare global {
  interface Window {
    adelantoDelDia?: Adelanto;
  }
}

const SIN_PROGRAMA_MS = 15_000;
const AVISO =
  '<div class="dp-vacio" role="status"><h1>Sin conexión</h1>' +
  "<p>La página no terminó de cargar.</p>" +
  '<a class="dp-boton" href="">Reintentar</a></div>';

/** Texto fijo: el token sale de la dirección, no se escribe aquí. */
export const GUION_ADELANTO = `(function () {
  var w = window, d = document;
  var caja = function () { return d.getElementById("${ID_ADELANTO}"); };
  var poner = function (html) { if (caja()) caja().innerHTML = html; };
  var a = (w.adelantoDelDia = { listo: false, tapado: false, en: 0, servicio: null });
  var tapar = function (html) {
    if (a.listo) return;
    a.tapado = true;
    a.peticion = Promise.resolve();
    poner(html);
  };
  a.peticion = fetch("${RUTA_ADELANTO}" + location.pathname.split("/")[2], {
    priority: "high", signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
  }).then(function (r) { return r.ok ? r.json() : undefined; }).then(function (r) {
    a.en = Date.now();
    if (!r || a.tapado) return;
    if (r.html && !a.listo && d.visibilityState === "visible") {
      poner(r.html);
      setTimeout(function () { tapar(${JSON.stringify(AVISO)}); }, Math.min(${SIN_PROGRAMA_MS}, r.programacion.faltanMs));
    }
    return { programacion: r.programacion };
  }).catch(function () {});
  d.addEventListener("visibilitychange", function () { if (d.visibilityState !== "visible") tapar(""); });
  w.addEventListener("pagehide", function () { tapar(""); });
  // Un servicio tocado antes de tiempo se marca ya y se aplica en cuanto carga el programa.
  d.addEventListener("click", function (e) {
    var b = !a.listo && e.target.closest && e.target.closest("#${ID_ADELANTO} [data-servicio]");
    if (!b) return;
    a.servicio = b.getAttribute("data-servicio") || null;
    b.parentNode.childNodes.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
  });
})();`;
