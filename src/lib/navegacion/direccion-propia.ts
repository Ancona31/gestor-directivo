/**
 * Cambiar la dirección sin navegar (el paciente del pase, el día de la mesa…) y sin que Next se entere.
 *
 * Con `history.replaceState(null, "", url)` Next adopta la dirección nueva pero conserva la página que
 * armó con la de antes. Al releer no reconoce lo que llega y, con dos lecturas a la vez (un guardado y lo
 * de otra persona), recarga el documento entero: se pierde lo que se estaba escribiendo. Con el estado de
 * Next tal cual (`window.history.state`) la barra cambia y Next sigue en la dirección que leyó.
 *
 * A cambio hay que cuidar tres cosas, y las cuida `useDireccionPropia` (componentes/navegacion):
 *  - en cada lectura Next vuelve a escribir la suya: se pone otra vez la de la pantalla;
 *  - `useSearchParams` da la de Next: la de la pantalla es `consulta`;
 *  - con «atrás», Next toma de la barra la que puso la pantalla: se le devuelve la que leyó (`sanar`).
 *
 * Aquí las direcciones van sin origen ni ancla, escritas igual que las da Next.
 */
export interface Puesta {
  /** La que puso la pantalla (la de la barra). */
  propia: string;
  /** La que Next leyó. */
  deNext: string;
}

let puesta: Puesta | null = null;
/** Cada dirección que puso una pantalla y la que Next había leído, para cuando se vuelva a ella. */
const leidaCon = new Map<string, string>();
/** Se le está devolviendo a Next esta dirección (ver `sanar`). */
let sanando: string | null = null;
/** A lo que se ve se llegó con «atrás» o «adelante», no con un toque a un enlace. */
let volviendo = false;
/** Lo que traía el último enlace que se tocó, mientras ninguna pantalla lo atienda (se salió antes de que cargara). */
let sinAtender: URLSearchParams | null = null;
const oyentes = new Set<() => void>();

function fijar(p: Puesta | null) {
  puesta = p;
  oyentes.forEach((f) => f());
}

export function normal(url: string): string {
  const u = new URL(url, window.location.href);
  const q = u.searchParams.toString();
  return u.pathname + (q ? `?${q}` : "");
}
const enLaBarra = () => normal(window.location.href);

export const verPuesta = () => puesta;
export function oirPuesta(f: () => void) {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

/** La que vale para la pantalla: la suya, si Next sigue en la que leyó; si no, la de Next. */
export const vigente = (p: Puesta | null, deNext: string) =>
  p?.deNext === deNext ? p.propia : deNext;

/** Cambia la barra sin que Next se entere. `nueva`: otra parada para el botón «atrás». */
export function ponerDireccion(url: string | URL, deNext: string, nueva = false) {
  const propia = normal(String(url));
  if (nueva) window.history.pushState(window.history.state, "", url);
  else window.history.replaceState(window.history.state, "", url);
  if (propia !== deNext) leidaCon.set(propia, deNext);
  fijar({ propia, deNext });
}

/** Tras cada pintado de Next, que pudo escribir su dirección en la barra. */
export function sostener(deNext: string) {
  if (enLaBarra() !== deNext || puesta?.deNext !== deNext || puesta.propia === deNext) return;
  window.history.replaceState(window.history.state, "", puesta.propia);
}

/**
 * Se volvió a una dirección que puso la pantalla: Next la toma de la barra con la página que leyó con
 * otra. Aquí sí se le avisa (con `null`), para devolverle la que corresponde a esa página. Es en cuanto
 * Next atendió el «atrás»: si antes llegara una lectura con la de la barra, se le devolvería la que no es.
 */
function sanar(leida: string) {
  const tal = window.location.href;
  sanando = leida;
  setTimeout(() => {
    if (sanando !== leida || window.location.href !== tal) return;
    window.history.replaceState(null, "", leida);
    window.history.replaceState(window.history.state, "", tal);
  }, 0);
}

/** Empieza una navegación (no «atrás») a `url`: esa página se leerá con su dirección. `reemplaza`: sin parada nueva. */
export function olvidarPropia(url: string, reemplaza = false) {
  leidaCon.delete(normal(url));
  // Releer la misma (al volver con «atrás») no es ir a otra; tocar su enlace, sí.
  if (!reemplaza || normal(url) !== enLaBarra())
    sinAtender = new URL(url, window.location.href).searchParams;
  sanando = null;
  volviendo = false;
  if (puesta?.deNext === normal(url)) fijar(null);
}

export const laPusoUnaPantalla = (url: string) => leidaCon.has(normal(url));

/**
 * Un dato de la dirección que se atiende una sola vez (`?programar=`): ¿ya se atendió? Sí, si se volvió con «atrás», o
 * si la pantalla ya lo quitó de la barra: Next conserva la dirección que leyó, que sí lo traía, y la escribe otra vez
 * en cada lectura. También si mientras cargaba se tocó otro enlace: vale el último. Un toque nuevo al enlace, aunque sea
 * el mismo, no se ha atendido. Tampoco el del último enlace, si se salió antes de que cargara y se vuelve a él sin tocar otro.
 */
export function yaSeQuito(dato: string, valor: string): boolean {
  if (typeof window === "undefined") return false;
  // Sin haber tocado ningún enlace se abrió con esa dirección: se atiende.
  if ((volviendo || sinAtender) && sinAtender?.get(dato)?.toLowerCase() !== valor.toLowerCase())
    return true;
  if (!puesta) return false;
  if (![puesta.propia, puesta.deNext].includes(enLaBarra())) return false;
  const de = (url: string) => new URL(url, window.location.href).searchParams.get(dato);
  return de(puesta.propia) === null && de(puesta.deNext)?.toLowerCase() === valor.toLowerCase();
}

/** Quita ese dato de la barra, recién escrita por Next. */
export function quitarDeLaBarra(dato: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete(dato);
  sinAtender?.delete(dato);
  ponerDireccion(url, enLaBarra());
}

/** Next llegó a `deNext`. «sanando» y «sanada»: es la vuelta de `sanar`, antes y después. */
export function llegoNext(deNext: string): "sanando" | "sanada" | null {
  if (sanando !== null && sanando !== deNext) return "sanando";
  const sanada = sanando !== null;
  sanando = null;
  if (puesta && puesta.deNext !== deNext) fijar(null);
  return sanada ? "sanada" : null;
}

/** «Atrás» y «adelante»: la barra ya cambió; la pantalla la sigue en el acto. */
export function alVolverEnLaBarra() {
  const propia = enLaBarra();
  const leida = leidaCon.get(propia);
  sanando = null;
  volviendo = true;
  fijar(leida ? { propia, deNext: leida } : null);
  if (leida) sanar(leida);
}
if (typeof window !== "undefined") window.addEventListener?.("popstate", alVolverEnLaBarra);
