"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePiso } from "../_piso/contexto";

/** El PDF del censo del servicio de la sesión (src/app/api/censo/impreso/route.ts). */
export const RUTA_CENSO_IMPRESO = "/api/censo/impreso";

/**
 * Cómo se entrega el PDF ya generado:
 *  - "pestana": escritorio. La pestaña se abre en el mismo toque (antes de pedir el PDF, para que
 *    el navegador no la bloquee) con "Generando el censo…" y luego muestra el PDF, listo para ⌘P.
 *  - "compartir": teléfono con hoja de compartir de archivos (Safari iOS, también instalada en la
 *    pantalla de inicio, y Chrome Android). La hoja trae «Imprimir», «Guardar en Archivos»,
 *    AirDrop… Abrir una pestaña nueva con un blob no sirve en la app instalada de iOS.
 *  - "descargar": teléfono sin hoja de compartir archivos: se descarga el archivo.
 */
export type EntregaImpreso = "pestana" | "compartir" | "descargar";

export function entregaPara(
  pantalla: "escritorio" | "telefono",
  puedeCompartirArchivos: boolean,
): EntregaImpreso {
  if (pantalla === "escritorio") return "pestana";
  return puedeCompartirArchivos ? "compartir" : "descargar";
}

function puedeCompartir(archivo: File): boolean {
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [archivo] });
  } catch {
    return false;
  }
}

function nombreDeArchivo(r: Response): string {
  const m = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "");
  return m?.[1] ?? "censo.pdf";
}

function descargar(url: string, nombre: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

/** La pestaña nueva, mientras se genera: un texto sobrio en lugar de una página en blanco. */
function prepararPestana(v: Window) {
  try {
    v.document.title = "Generando el censo…";
    v.document.body.style.cssText =
      "font:15px -apple-system,system-ui,sans-serif;color:#555;display:grid;place-items:center;height:100vh;margin:0";
    v.document.body.textContent = "Generando el censo…";
  } catch {
    // Otro origen o pestaña ya cerrada: no importa, solo es el texto de espera.
  }
}

/**
 * «Imprimir» del censo: un toque genera el PDF real del servicio en el servidor (con la sesión de
 * quien lo pide) y lo entrega listo para imprimir. Mientras tanto `generando` (el botón lo
 * muestra); si falla, un aviso rojo con «Reintentar».
 */
export function useImprimirCenso() {
  const piso = usePiso();
  const [generando, setGenerando] = useState(false);
  const enCurso = useRef(false);
  const urls = useRef<string[]>([]);

  // Las URL del PDF viven lo que la pantalla del censo (la pestaña nueva las necesita al cargar).
  useEffect(() => {
    const lista = urls.current;
    return () => lista.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const imprimir = useCallback(
    (eleccion: "escritorio" | "telefono") => {
      const ejecutar = async (pantalla: "escritorio" | "telefono"): Promise<void> => {
        if (enCurso.current) return;
        enCurso.current = true;
        setGenerando(true);
        const ventana = pantalla === "escritorio" ? window.open("", "_blank") : null;
        if (ventana) prepararPestana(ventana);
        if (pantalla === "telefono") {
          piso.avisar({ titulo: "Generando el censo…", icono: "reloj-arena", tono: "acento" });
        }
        try {
          const r = await fetch(RUTA_CENSO_IMPRESO, {
            cache: "no-store",
            credentials: "same-origin",
          });
          if (!r.ok) {
            const texto = r.headers.get("Content-Type")?.startsWith("text/plain")
              ? (await r.text()).slice(0, 200)
              : "";
            throw new Error(texto || "No se pudo generar el censo. Vuelve a intentarlo.");
          }
          const blob = await r.blob();
          const nombre = nombreDeArchivo(r);
          const url = URL.createObjectURL(blob);
          urls.current.push(url);
          const archivo = new File([blob], nombre, { type: "application/pdf" });
          const entrega = entregaPara(pantalla, pantalla === "telefono" && puedeCompartir(archivo));

          if (entrega === "pestana") {
            if (ventana && !ventana.closed) {
              ventana.location.href = url;
            } else if (!window.open(url, "_blank")) {
              // Bloqueador de ventanas: el aviso ofrece abrirlo con un toque nuevo.
              piso.avisar({
                titulo: "Censo listo",
                mensaje: "El navegador no dejó abrir la pestaña.",
                icono: "imprimir",
                tono: "verde",
                accion: { etiqueta: "Abrir", alElegir: () => window.open(url, "_blank") },
              });
            }
            return;
          }
          if (entrega === "compartir") {
            try {
              await navigator.share({ files: [archivo], title: nombre });
              piso.avisar({ titulo: "Censo listo", icono: "imprimir", tono: "verde" });
            } catch (e) {
              if (e instanceof DOMException && e.name === "AbortError") return; // lo cerró
              // El permiso del toque ya venció (generación lenta): otro toque lo abre.
              piso.avisar({
                titulo: "Censo listo",
                mensaje: "Toca «Abrir» para imprimirlo o compartirlo.",
                icono: "imprimir",
                tono: "verde",
                accion: {
                  etiqueta: "Abrir",
                  alElegir: () => {
                    navigator.share({ files: [archivo], title: nombre }).catch(() => {
                      descargar(url, nombre);
                    });
                  },
                },
              });
            }
            return;
          }
          descargar(url, nombre);
          piso.avisar({
            titulo: "Censo descargado",
            mensaje: nombre,
            icono: "imprimir",
            tono: "verde",
          });
        } catch (e) {
          if (ventana && !ventana.closed) ventana.close();
          piso.avisar({
            titulo: "No se pudo imprimir el censo",
            mensaje:
              e instanceof TypeError
                ? "Revisa la conexión y vuelve a intentarlo."
                : e instanceof Error
                  ? e.message
                  : undefined,
            icono: "atencion",
            tono: "rojo",
            accion: { etiqueta: "Reintentar", alElegir: () => void ejecutar(pantalla) },
          });
        } finally {
          enCurso.current = false;
          setGenerando(false);
        }
      };
      return ejecutar(eleccion);
    },
    [piso],
  );

  return { generando, imprimir };
}
