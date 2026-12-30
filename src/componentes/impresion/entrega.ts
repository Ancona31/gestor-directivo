"use client";

import { MARCA_IMPRESION } from "@/lib/navegacion/momento-seguro";
import { aceptaArchivo } from "./camino";
import type { HojaDibujada } from "./pdf";

/**
 * Cómo sale un PDF ya generado, en el teléfono y en el escritorio, sin depender del visor de PDF
 * del navegador (ver pdf.ts) y sin silencios: cada camino dice si salió, si se canceló o si el
 * navegador no lo dejó, para que la pantalla lo diga y ofrezca otra salida.
 */

/** ¿El navegador comparte archivos (Safari de iOS, Chrome de Android, Safari de macOS…)? */
export function puedeCompartir(archivo: File): boolean {
  return aceptaArchivo(archivo);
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
  const soltar = papelAfuera();
  return promesa
    .then(
      () => "compartido" as const,
      (e: unknown) => clasificar(e),
    )
    .finally(soltar);
}

/** Hay navegadores que nunca dicen si la hoja de compartir se cerró: pasado esto, se da por cerrada. */
const COMPARTIR_MAX_MS = 5 * 60_000;
const AFUERA = "data-compartiendo";

/**
 * Mientras la hoja de compartir está abierta no hay papel en la página, y recargarla por una versión
 * nueva perdería la respuesta: saldría en papel sin quedar anotada. Un lugar vacío con la marca de la
 * impresión detiene la recarga, y solo eso: los datos frescos siguen llegando (momento-seguro.ts).
 */
function papelAfuera(): () => void {
  const lugar = document.createElement("div");
  lugar.setAttribute(MARCA, "");
  lugar.setAttribute(AFUERA, "");
  lugar.setAttribute("aria-hidden", "true");
  lugar.hidden = true;
  document.body.append(lugar);
  const tope = window.setTimeout(() => lugar.remove(), COMPARTIR_MAX_MS);
  return () => {
    window.clearTimeout(tope);
    lugar.remove();
  };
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

const MARCA = MARCA_IMPRESION;

/** Quita lo que dejó una impresión anterior (contenedor y estilo de papel). */
export function limpiarImpresion() {
  soltarLimpiezaDiferida?.();
  enElDialogo = false;
  document.querySelectorAll(`[${MARCA}]:not([${AFUERA}])`).forEach((n) => n.remove());
}

/** Ya se llamó a `print()` con las hojas que están en la página: el diálogo puede seguir abierto. */
let enElDialogo = false;

/**
 * Se cerró la pantalla que imprimía: quita lo que se estaba preparando. Lo que ya pasó al diálogo se
 * queda (Safari y Firefox lo tienen abierto fuera de `print()` y vuelven a usar sus hojas): se quita
 * solo cuando la persona vuelve a tocar la página, o en la impresión siguiente.
 */
export function soltarImpresion() {
  if (!enElDialogo) limpiarImpresion();
}

/**
 * El papel de una pantalla que se puede cerrar: cerrarla cancela lo que se preparaba. Quien imprime
 * toma `senal()` antes de esperar nada y la revisa después de cada espera; cancelada, ni imprime ni
 * escribe en la pantalla, que ya puede ser la de otro paciente. Lo que sí llegó al diálogo salió: eso
 * se marca aunque la pantalla se haya cerrado.
 */
export function controlDePapel() {
  let turno = new AbortController();
  return {
    senal: () => turno.signal,
    cerrar() {
      turno.abort();
      turno = new AbortController();
      soltarImpresion();
    },
  };
}

let soltarLimpiezaDiferida: (() => void) | null = null;

/**
 * Quita las hojas de impresión cuando la persona vuelve a tocar la página (señal de que el diálogo
 * de impresión ya se cerró), no al recibir `afterprint`: en iPadOS e iOS, `afterprint` llega en
 * cuanto se dibuja la vista previa, con el diálogo aún abierto (WebKit, error 245171), y al elegir
 * impresora o papel iOS vuelve a dibujar la página para imprimir. Si las hojas ya no estaban, salía
 * la pantalla («una captura de la ventana»). Mientras tanto no estorban: en pantalla están ocultas.
 */
function limpiarAlVolver() {
  soltarLimpiezaDiferida?.();
  const alTocar = () => limpiarImpresion();
  window.addEventListener("pointerdown", alTocar, { capture: true, once: true });
  window.addEventListener("keydown", alTocar, { capture: true, once: true });
  soltarLimpiezaDiferida = () => {
    window.removeEventListener("pointerdown", alTocar, { capture: true });
    window.removeEventListener("keydown", alTocar, { capture: true });
    soltarLimpiezaDiferida = null;
  };
}

/**
 * Imprime las hojas ya dibujadas con el diálogo de impresión del sistema (`window.print()` de la
 * página, no de un marco): un contenedor propio con una imagen por hoja, del tamaño del papel del
 * PDF (`@page`), y en la impresión se oculta todo lo demás. Es el camino de Chrome, Edge, Firefox y
 * Safari de escritorio; el iPad y el iPhone comparten (ver camino.ts), aunque si un iPad llega aquí
 * también imprime las hojas y no la pantalla. Las imágenes se esperan decodificadas antes de
 * llamar a `print()`.
 *
 * Devuelve «abierto» cuando el navegador avisó que abrió el diálogo (`beforeprint`/`afterprint`):
 * con eso basta para dar la hoja por impresa, sin preguntar nada más (Ángel, 4 dic). «sin_dialogo»
 * si no avisó: quien llama lo dice y ofrece abrir o descargar el documento. Lanza si falló, si
 * `senal` avisó que ya no se quiere, o si las hojas ya no están en la página: el diálogo nunca se
 * abre con otra cosa que las hojas pedidas.
 */
export async function imprimirHojas(
  hojas: readonly HojaDibujada[],
  senal?: AbortSignal,
): Promise<"abierto" | "sin_dialogo"> {
  if (!hojas.length || senal?.aborted) throw new Error("Sin hojas");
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
  /* Por si acaso: un <dialog> modal abierto vive en la capa superior. (Con su ancestro oculto ya
     no se dibuja en WebKit ni en Chromium; comprobado, no era la causa de lo del iPad.) */
  dialog, dialog::backdrop, [popover] { display: none !important; }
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
  const listas = await Promise.all(
    imagenes.map((i) =>
      i.decode().then(
        () => true,
        // Safari a veces no la decodifica antes, pero ya la cargó.
        () => i.complete && i.naturalWidth > 0,
      ),
    ),
  );
  if (senal?.aborted || !contenedor.isConnected || listas.includes(false)) {
    // Solo lo propio: otra impresión pudo empezar mientras tanto.
    estilo.remove();
    contenedor.remove();
    throw new Error("Sin hojas");
  }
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
    // No se quitan aquí: iOS avisa `afterprint` con el diálogo todavía abierto y vuelve a dibujar
    // la página al elegir impresora. Se quitan cuando la persona vuelve a tocar la página.
    limpiarAlVolver();
  };
  window.addEventListener("beforeprint", alAbrir);
  window.addEventListener("afterprint", despues);
  enElDialogo = true;
  try {
    window.print();
  } catch (e) {
    window.removeEventListener("beforeprint", alAbrir);
    window.removeEventListener("afterprint", despues);
    limpiarImpresion();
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
