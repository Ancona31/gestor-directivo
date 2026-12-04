/**
 * Por dónde sale un PDF ya generado (u1-impresion-ipad, 4 dic): la hoja de compartir del sistema
 * (que trae «Imprimir»), el diálogo de impresión de la página (`window.print()`) o, si no hay
 * ninguna de las dos, el documento en otra pestaña.
 *
 * Por qué no basta el ancho de la pantalla (lo que se usaba): un iPad mide 768–1366 px y, desde
 * iPadOS 13, Safari se presenta como un Mac de escritorio, así que la app le daba el camino del
 * escritorio (`window.print()`). En el iPad ese camino falla de dos formas:
 *  - Con la app instalada en la pantalla de inicio (modo «standalone»), iOS ignora
 *    `window.print()`: no abre nada y no avisa.
 *  - En Safari sí abre el diálogo, pero iOS dispara `afterprint` en cuanto dibuja la vista previa,
 *    con el diálogo todavía abierto (WebKit, error 245171), y al elegir impresora vuelve a dibujar
 *    la página. La app quitaba las hojas al recibir `afterprint`, así que lo que se volvía a
 *    dibujar era la pantalla.
 * El iPhone ya usaba la hoja de compartir y funciona; el iPad (y las tabletas Android) ahora
 * también. Un Mac (Safari también comparte) y una PC (táctil o no) siguen con el diálogo.
 *
 * Esta parte es pura (sin `window`) para probarla; `leerEntorno` junta los datos del navegador.
 */

export type Camino = "compartir" | "imprimir" | "abrir";

export interface Entorno {
  /** La distribución de teléfono (la que ya decidía cada pantalla; el iPhone no cambia). */
  telefono: boolean;
  /** `navigator.canShare({ files: [pdf] })`: la hoja de compartir acepta el PDF. */
  compartirArchivos: boolean;
  /** `navigator.maxTouchPoints` (0 en un Mac o una PC sin pantalla táctil; 5 en un iPad). */
  puntosTactiles: number;
  /**
   * La plataforma que declara el navegador: `navigator.userAgentData.platform` (Chrome, Edge:
   * «Windows», «Android», «macOS»…) o, si no lo tiene (Safari, Firefox), `navigator.platform`
   * («iPhone», «iPad», «MacIntel» —también el iPad desde iPadOS 13—, «Win32»…). No es el texto
   * completo del agente de usuario.
   */
  plataforma: string;
  /** La app abierta desde la pantalla de inicio (`display-mode: standalone` o `navigator.standalone`). */
  standalone: boolean;
}

/**
 * iPhone o iPad (cualquier navegador: en iOS todos son WebKit). El iPad se presenta como «MacIntel»
 * igual que un Mac; lo distingue que tiene pantalla táctil (un Mac tiene 0 puntos táctiles).
 */
export function esAppleTactil(e: Pick<Entorno, "plataforma" | "puntosTactiles">): boolean {
  const p = e.plataforma.toLowerCase();
  if (/^(iphone|ipad|ipod)/.test(p)) return true;
  return (p === "macintel" || p === "macos") && e.puntosTactiles > 1;
}

/** Teléfono o tableta Android (ahí la hoja de compartir también trae «Imprimir»). */
export function esAndroid(e: Pick<Entorno, "plataforma">): boolean {
  return /android/i.test(e.plataforma);
}

/**
 * El camino de entrega:
 *  - Teléfono (como hasta hoy): compartir; sin hoja de compartir, abrir en otra pestaña.
 *  - iPad / iPhone / Android de pantalla ancha con hoja de compartir: compartir.
 *  - iPad o iPhone en la app instalada SIN hoja de compartir (iPadOS < 15): abrir, porque ahí
 *    `window.print()` no hace nada.
 *  - Lo demás (Mac, PC con o sin pantalla táctil, Linux): el diálogo de impresión.
 */
export function caminoDeEntrega(e: Entorno): Camino {
  if (e.telefono) return e.compartirArchivos ? "compartir" : "abrir";
  const movil = esAppleTactil(e) || esAndroid(e);
  if (movil && e.compartirArchivos) return "compartir";
  if (esAppleTactil(e) && e.standalone) return "abrir";
  return "imprimir";
}

/**
 * Apple táctil en la app instalada: ahí ni `window.print()` ni abrir el PDF en otra ventana sirven
 * (la ventana que abre iOS no imprime ni comparte un documento `blob:`), así que el panel de
 * entrega ofrece compartir en lugar de «Abrir el documento».
 */
export function sinVentanasUtiles(
  e: Pick<Entorno, "plataforma" | "puntosTactiles" | "standalone">,
) {
  return e.standalone && esAppleTactil(e);
}

// ── Lectura del navegador ────────────────────────────────────────────────────────────────────

type NavegadorExtendido = Navigator & {
  userAgentData?: { platform?: string };
  standalone?: boolean;
};

/** ¿La hoja de compartir acepta este archivo? (Safari de iOS y macOS, Chrome de Android, Edge…) */
export function aceptaArchivo(archivo: File): boolean {
  try {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [archivo] })
    );
  } catch {
    return false;
  }
}

/** Lo que hace falta para decidir, leído del navegador. `archivo`: el PDF a entregar. */
export function leerEntorno(telefono: boolean, archivo?: File): Entorno {
  const nav = navigator as NavegadorExtendido;
  const pdf =
    archivo ??
    new File([new Uint8Array([37, 80, 68, 70])], "hoja.pdf", { type: "application/pdf" });
  let standalone = nav.standalone === true;
  try {
    standalone ||= window.matchMedia("(display-mode: standalone)").matches;
  } catch {
    // Sin matchMedia: basta navigator.standalone.
  }
  return {
    telefono,
    compartirArchivos: aceptaArchivo(pdf),
    puntosTactiles: nav.maxTouchPoints ?? 0,
    plataforma: nav.userAgentData?.platform || nav.platform || "",
    standalone,
  };
}
