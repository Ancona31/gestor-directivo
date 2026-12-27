/**
 * El adelanto de la programación pública (1334): pide los datos en cuanto llega la página, sin esperar a que
 * cargue su programa, y los pinta con el mismo dibujo (`DiaPublicado`, hecho en el servidor). En un 4G lento
 * es lo que separa ver los nombres en un segundo de verlos en más de dos. Cuando el programa carga, usa esta
 * misma respuesta y quita el adelanto.
 *
 * Los datos no vienen en el código de la página, y el adelanto se quita solo: al salir de ella, a la medianoche
 * o si el programa no toma el control en 15 segundos («Reintentar» vuelve a abrirla). No depende de la red.
 *
 * Con el enlace apagado, o si no llegó respuesta, lo dice con las mismas palabras que la página: sin su
 * programa, el bloque de espera no se quedaría puesto.
 */
import { AVISOS_PUBLICOS } from "../../_publico/AvisoPublico";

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
  /** Lo que se eligió antes de que cargara el programa. */
  tocado: { fecha?: string; sala?: string; servicio?: string; soloCambios?: boolean };
}

declare global {
  interface Window {
    adelantoDelDia?: Adelanto;
  }
}

const SIN_PROGRAMA_MS = 15_000;
const sinConexion = (texto: string) =>
  `<div class="dp-vacio" role="status"><h1>${AVISOS_PUBLICOS.sin_red.titulo}</h1>` +
  `<p>${texto}</p><a class="dp-boton" href="">Reintentar</a></div>`;
const NO_CARGO = sinConexion("La página no terminó de cargar.");
const SIN_RESPUESTA = sinConexion(AVISOS_PUBLICOS.sin_red.texto);

/** Texto fijo: el token sale de la dirección, no se escribe aquí. */
export const GUION_ADELANTO = `(function () {
  var w = window, d = document;
  var caja = function () { return d.getElementById("${ID_ADELANTO}"); };
  var poner = function (html) { if (caja()) caja().innerHTML = html; };
  // Un aviso (apagado, sin conexión) no trae datos: se queda aunque se salga de la página.
  var aviso = false, tarde = false;
  var a = (w.adelantoDelDia = { listo: false, tapado: false, en: 0, tocado: {} });
  var tapar = function (html) {
    if (a.listo) return;
    a.tapado = true;
    a.peticion = Promise.resolve();
    aviso = !!html;
    poner(html);
  };
  var sinRespuesta = function () {
    if (tarde && !a.listo && caja() && !caja().innerHTML) tapar(${JSON.stringify(SIN_RESPUESTA)});
  };
  setTimeout(function () { tarde = true; sinRespuesta(); }, ${SIN_PROGRAMA_MS});
  a.peticion = fetch("${RUTA_ADELANTO}" + location.pathname.split("/")[2], {
    priority: "high", signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
  }).then(function (r) { return r.ok ? r.json() : undefined; }).then(function (r) {
    a.en = Date.now();
    if (!r || a.tapado) return;
    if (r.html && !a.listo && r.programacion.estado !== "publicada") {
      aviso = true;
      poner(r.html);
    } else if (r.html && !a.listo && d.visibilityState === "visible") {
      poner(r.html);
      setTimeout(function () { tapar(${JSON.stringify(NO_CARGO)}); }, Math.min(${SIN_PROGRAMA_MS}, r.programacion.faltanMs));
    }
    return { programacion: r.programacion };
  }).catch(function () {});
  d.addEventListener("visibilitychange", function () {
    if (d.visibilityState === "visible") sinRespuesta();
    else if (!aviso) tapar("");
  });
  w.addEventListener("pagehide", function () { if (!aviso) tapar(""); });
  // Lo elegido antes de tiempo se marca ya y se aplica en cuanto carga el programa.
  d.addEventListener("click", function (e) {
    var b = !a.listo && e.target.closest && e.target.closest("#${ID_ADELANTO} button");
    if (!b) return;
    if (b.hasAttribute("data-fecha")) {
      a.tocado = { fecha: b.getAttribute("data-fecha") };
      b.parentNode.childNodes.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    } else if (b.hasAttribute("data-solo-cambios")) a.tocado.soloCambios = !a.tocado.soloCambios;
  });
  d.addEventListener("change", function (e) {
    var q = !a.listo && e.target.getAttribute && e.target.getAttribute("data-filtro");
    if (q) a.tocado[q] = e.target.value;
  });
})();`;
