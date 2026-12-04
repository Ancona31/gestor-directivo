"use client";

import type { HojaDibujada } from "./pdf";

/**
 * Cómo sale un PDF ya generado, en el teléfono y en el escritorio, sin depender del visor de PDF
 * del navegador (ver pdf.ts) y sin silencios: cada camino dice si salió, si se canceló o si el
 * navegador no lo dejó, para que la pantalla lo diga y ofrezca otra salida.
 */

/** ¿El navegador comparte archivos (Safari de iOS, Chrome de Android, Safari de macOS…)? */
export function puedeCompartir(archivo: File): boolean {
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

/**
 * ¿El toque de la persona sigue vigente? (`navigator.share` y abrir pestañas lo exigen; Safari lo
 * pierde si antes se esperó a la red). `null` si el navegador no lo dice.
 */
export function toqueVigente(): boolean | null {
  const a = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return a ? a.isActive : null;
}

export type ResultadoCompartir = "compartido" | "cancelado" | "bloqueado" | "fallo";

/**
 * Abre la hoja de compartir del sistema (con «Imprimir», «Guardar en Archivos», AirDrop…).
 * IMPORTANTE: llama a `navigator.share` en el mismo instante (sin esperar nada antes), así que debe
 * llamarse directo desde el toque. «cancelado»: la persona cerró la hoja sin elegir (AbortError);
 * «bloqueado»: el navegador no la abrió (NotAllowedError: el toque ya no vale, u otra abierta).
 */
export function compartir(archivo: File, titulo: string): Promise<ResultadoCompartir> {
  let promesa: Promise<void>;
  try {
    promesa = navigator.share({ files: [archivo], title: titulo });
  } catch (e) {
    return Promise.resolve(clasificar(e));
  }
  return promesa.then(
    () => "compartido" as const,
    (e: unknown) => clasificar(e),
  );
}

function clasificar(e: unknown): ResultadoCompartir {
  const nombre = e instanceof Error || e instanceof DOMException ? e.name : "";
  if (nombre === "AbortError") return "cancelado";
  if (nombre === "NotAllowedError" || nombre === "InvalidStateError") return "bloqueado";
  return "fallo";
}

export function descargar(url: string, nombre: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

const MARCA = "data-impresion-argus";

/** Quita lo que dejó una impresión anterior (contenedor y estilo de papel). */
export function limpiarImpresion() {
  document.querySelectorAll(`[${MARCA}]`).forEach((n) => n.remove());
}

/**
 * Imprime las hojas ya dibujadas con el diálogo de impresión del sistema (`window.print()` de la
 * página, no de un marco): un contenedor propio con una imagen por hoja, del tamaño del papel del
 * PDF (`@page`), y en la impresión se oculta todo lo demás. Funciona igual en Chrome, Edge, Firefox
 * y Safari (escritorio y iPad). Las imágenes se esperan decodificadas antes de llamar a `print()`.
 *
 * Devuelve «abierto» cuando el navegador avisó que abrió el diálogo (`beforeprint`/`afterprint`):
 * con eso basta para dar la hoja por impresa, sin preguntar nada más (Ángel, 4 dic). «sin_dialogo»
 * si no avisó: quien llama lo dice y ofrece abrir o descargar el documento. Lanza si falló.
 */
export async function imprimirHojas(
  hojas: readonly HojaDibujada[],
): Promise<"abierto" | "sin_dialogo"> {
  if (!hojas.length) throw new Error("Sin hojas");
  limpiarImpresion();
  const { anchoPt, altoPt } = hojas[0];
  const estilo = document.createElement("style");
  estilo.setAttribute(MARCA, "");
  estilo.textContent = `
[${MARCA}] { display: none; }
@media print {
  @page { size: ${anchoPt}pt ${altoPt}pt; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important;
    height: auto !important; min-height: 0 !important; overflow: visible !important; }
  body > *:not([${MARCA}]) { display: none !important; }
  div[${MARCA}] { display: block !important; }
  div[${MARCA}] img { display: block; width: ${anchoPt}pt; height: ${altoPt}pt;
    break-after: page; page-break-after: always; }
  div[${MARCA}] img:last-child { break-after: auto; page-break-after: auto; }
}`;
  const contenedor = document.createElement("div");
  contenedor.setAttribute(MARCA, "");
  contenedor.setAttribute("aria-hidden", "true");
  const imagenes = hojas.map((h, i) => {
    const img = document.createElement("img");
    img.src = h.url;
    img.alt = `Hoja ${i + 1}`;
    contenedor.append(img);
    return img;
  });
  document.head.append(estilo);
  document.body.append(contenedor);
  await Promise.all(imagenes.map((i) => i.decode().catch(() => undefined)));
  // ¿Se abrió de verdad el diálogo? Chrome, Edge, Firefox y Safari avisan con `beforeprint` (y
  // `afterprint` al cerrarlo). Chrome y Edge lo hacen dentro de `print()` (que espera al diálogo);
  // Firefox y Safari, un momento después: se espera un poco antes de decir que no se abrió.
  let abierto = false;
  const alAbrir = () => {
    abierto = true;
  };
  const despues = () => {
    abierto = true;
    window.removeEventListener("beforeprint", alAbrir);
    window.removeEventListener("afterprint", despues);
    // Firefox y Safari pueden volver de print() antes de tomar la página: se limpia al terminar.
    limpiarImpresion();
  };
  window.addEventListener("beforeprint", alAbrir);
  window.addEventListener("afterprint", despues);
  try {
    window.print();
  } catch (e) {
    despues();
    throw e;
  }
  for (let t = 0; !abierto && t < ESPERA_DIALOGO_MS; t += 100)
    await new Promise((r) => window.setTimeout(r, 100));
  if (abierto) return "abierto";
  window.removeEventListener("beforeprint", alAbrir);
  window.removeEventListener("afterprint", despues);
  limpiarImpresion();
  return "sin_dialogo";
}

/** Cuánto se espera a que el navegador avise que abrió el diálogo de impresión. */
const ESPERA_DIALOGO_MS = 2_000;
