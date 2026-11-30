// Aplicar la apariencia en el navegador (sin React). Hace lo mismo que el guion del <head>
// (guionApariencia) y además escribe la cookie espejo cuando la persona elige.
import {
  APARIENCIA_DE_FABRICA,
  COOKIE_APARIENCIA,
  COOKIE_APARIENCIA_SEGUNDOS,
  fondoClaro,
  fondoOscuro,
  leerApariencia,
  rutaDeFabrica,
  serializarApariencia,
  type PreferenciaApariencia,
} from "./apariencia";

/** Lo que dice la cookie espejo de este navegador (o la de fábrica). */
export function leerCookieApariencia(documento: Document = document): PreferenciaApariencia {
  const m = documento.cookie.match(new RegExp(`(?:^|; )${COOKIE_APARIENCIA}=([^;]*)`));
  return leerApariencia(m?.[1]);
}

/** La que toca en esta ruta: la de la cookie, salvo en las pantallas de fábrica. */
export function aparienciaParaRuta(ruta: string, documento: Document = document) {
  return rutaDeFabrica(ruta) ? APARIENCIA_DE_FABRICA : leerCookieApariencia(documento);
}

/** Lo último que se pidió aplicar (para que una transición en curso no lo pise). */
let ultima: PreferenciaApariencia | null = null;

/** Pone tema, apariencia e intensidad en <html> y el color de la barra del sistema. */
export function aplicarEnDocumento(p: PreferenciaApariencia, documento: Document = document) {
  ultima = p;
  const h = documento.documentElement;
  if (h.getAttribute("data-tema") !== p.tema) h.setAttribute("data-tema", p.tema);
  if (h.getAttribute("data-apariencia") !== p.apariencia)
    h.setAttribute("data-apariencia", p.apariencia);
  const k = String(p.intensidad / 100);
  if (h.style.getPropertyValue("--k") !== k) h.style.setProperty("--k", k);
  const claro = fondoClaro(p);
  documento.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const oscuro =
      p.apariencia === "oscura" ||
      (p.apariencia === "automatica" && (m.getAttribute("media") ?? "").includes("dark"));
    m.setAttribute("content", oscuro ? fondoOscuro(p) : claro);
  });
}

/** Guarda la cookie espejo (la base es la fuente; el servidor la vuelve a escribir igual). */
export function escribirCookieApariencia(p: PreferenciaApariencia, documento: Document = document) {
  // Mismos atributos que OPCIONES_COOKIE_APARIENCIA (sin Secure: ver allí).
  documento.cookie = `${COOKIE_APARIENCIA}=${encodeURIComponent(serializarApariencia(p))}; Path=/; Max-Age=${COOKIE_APARIENCIA_SEGUNDOS}; SameSite=Lax`;
}

/**
 * Cambio con un fundido corto (View Transitions, tipo "tema"); sin soporte o con movimiento
 * reducido, al instante. El deslizador no lo usa: aplica en vivo.
 */
export function aplicarConTransicion(p: PreferenciaApariencia) {
  ultima = p;
  // La transición aplica al final de su captura: si mientras tanto llegó otro cambio (p. ej.
  // el deslizador justo después de tocar una muestra), gana el más reciente.
  const aplicar = () => aplicarEnDocumento(ultima ?? p);
  const reducido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const iniciar = (
    document as Document & {
      startViewTransition?: (o: {
        update: () => void;
        types: string[];
      }) => { ready?: Promise<unknown>; finished?: Promise<unknown> } | undefined;
    }
  ).startViewTransition;
  if (!iniciar || reducido) return aplicar();
  try {
    const t = iniciar.call(document, { update: aplicar, types: ["tema"] });
    // Dos toques seguidos: la primera transición se salta (AbortError esperado, sin ruido).
    t?.ready?.catch(() => {});
    t?.finished?.catch(() => {});
  } catch {
    aplicar();
  }
}
