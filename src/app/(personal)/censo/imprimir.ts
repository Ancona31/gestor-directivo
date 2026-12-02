"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hayFiltrosRapidos, type PresentacionImpreso } from "@/lib/dominio/censo/vista";
import { usePiso } from "../_piso/contexto";

export type { PresentacionImpreso };

/** El PDF del censo del servicio de la sesión (src/app/api/censo/impreso/route.ts). */
export const RUTA_CENSO_IMPRESO = "/api/censo/impreso";

/**
 * Cómo se entrega el PDF ya generado:
 *  - "pestana": escritorio. La pestaña se abre en el mismo toque (antes de pedir el PDF, para que
 *    el navegador no la bloquee) con "Generando el censo…" y luego muestra el PDF incrustado con
 *    «Imprimir» (también ⌘P) y «Descargar» (`mostrarEnPestana`).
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

const ESTILO_PESTANA = `
:root{color-scheme:light dark;font:15px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
body{margin:0;height:100vh;display:flex;flex-direction:column;background:Canvas;color:CanvasText}
.espera{flex:1;display:grid;place-items:center;color:GrayText}
.barra{display:flex;align-items:center;gap:12px;padding:8px 16px;border-bottom:1px solid color-mix(in srgb,CanvasText 15%,transparent)}
.barra h1{flex:1;margin:0;font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.barra button,.barra a{font:inherit;font-weight:600;min-height:36px;padding:0 14px;border-radius:9px;display:inline-flex;align-items:center;text-decoration:none;cursor:pointer}
.barra button{border:0;background:#0a84ff;color:#fff}
.barra a{border:1px solid color-mix(in srgb,CanvasText 25%,transparent);color:inherit}
iframe{flex:1;width:100%;border:0}
.sin-visor{flex:1;display:grid;place-content:center;gap:8px;padding:24px;text-align:center;color:GrayText}
@media print{.barra{display:none}}
`;

/** Vacía la pestaña nueva y le pone idioma, estilo y título. */
function lienzo(v: Window, titulo: string): Document {
  const d = v.document;
  d.documentElement.lang = "es";
  d.head.replaceChildren();
  const meta = d.createElement("meta");
  meta.name = "viewport";
  meta.content = "width=device-width,initial-scale=1";
  const estilo = d.createElement("style");
  estilo.textContent = ESTILO_PESTANA;
  d.head.append(meta, estilo);
  d.title = titulo;
  d.body.replaceChildren();
  return d;
}

/** La pestaña nueva, mientras se genera: un texto sobrio en lugar de una página en blanco. */
function prepararPestana(v: Window) {
  try {
    const d = lienzo(v, "Generando el censo…");
    const p = d.createElement("p");
    p.className = "espera";
    p.setAttribute("role", "status");
    p.textContent = "Generando el censo…";
    d.body.append(p);
  } catch {
    // Pestaña ya cerrada: no importa, solo es el texto de espera.
  }
}

/**
 * Entrega el PDF en la pestaña nueva (del mismo origen, abierta con `window.open("")`): un
 * documento propio con el PDF incrustado, «Imprimir» y «Descargar». No se navega la pestaña al
 * `blob:`: sin visor de PDF (desactivado, Chromium sin interfaz, algunos WebKit) el navegador lo
 * descarga o lo ignora y la pestaña se quedaba en «Generando el censo…». Así la pestaña siempre
 * muestra algo útil, y el PDF es el mismo que ya se pidió una vez (no hay segunda petición ni
 * segundo registro en la bitácora). La URL del PDF se crea en la propia pestaña: vive lo que ella,
 * aunque el censo se cierre o cambie de pantalla.
 */
export function mostrarEnPestana(v: Window, blob: Blob, nombre: string): void {
  const url = (v as Window & typeof globalThis).URL.createObjectURL(blob);
  const d = lienzo(v, nombre);

  const barra = d.createElement("header");
  barra.className = "barra";
  const titulo = d.createElement("h1");
  titulo.textContent = nombre;
  const bajar = d.createElement("a");
  bajar.href = url;
  bajar.download = nombre;
  bajar.textContent = "Descargar";
  barra.append(titulo);

  // `pdfViewerEnabled` es el estándar para saber si el navegador muestra PDF incrustados.
  if (v.navigator.pdfViewerEnabled === false) {
    const aviso = d.createElement("div");
    aviso.className = "sin-visor";
    const p1 = d.createElement("p");
    p1.textContent = "Este navegador no muestra PDF dentro de la página.";
    const p2 = d.createElement("p");
    p2.textContent = "Toca «Descargar» y ábrelo para imprimirlo.";
    aviso.append(p1, p2);
    barra.append(bajar);
    d.body.append(barra, aviso);
    return;
  }

  const marco = d.createElement("iframe");
  marco.title = "Censo en PDF";
  marco.src = url;
  const imprimirPDF = () => {
    try {
      marco.contentWindow?.focus();
      marco.contentWindow?.print();
    } catch {
      v.print();
    }
  };
  const boton = d.createElement("button");
  boton.type = "button";
  boton.textContent = "Imprimir";
  boton.addEventListener("click", imprimirPDF);
  // ⌘P / Ctrl+P en esta pestaña imprime el PDF, no la página que lo contiene.
  d.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "p") {
      e.preventDefault();
      imprimirPDF();
    }
  });
  barra.append(bajar, boton);
  d.body.append(barra, marco);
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

  // Las URL del PDF que se descarga viven lo que la pantalla del censo.
  useEffect(() => {
    const lista = urls.current;
    return () => lista.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const imprimir = useCallback(
    (eleccion: "escritorio" | "telefono", presentacion?: PresentacionImpreso) => {
      // Imprimir = lo que está en pantalla (ronda del 2 dic, punto 18): la oficial sin filtros va
      // como siempre (GET); con filtros o en «Mi vista», la presentación viaja en el cuerpo.
      // También con columnas colapsadas en la oficial: no salen en el papel (punto 19, 2 dic).
      const conPresentacion =
        !!presentacion &&
        (presentacion.pestana === "mi_vista" ||
          hayFiltrosRapidos(presentacion.rapidos) ||
          (presentacion.colapsadas?.length ?? 0) > 0);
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
          const r = await fetch(
            RUTA_CENSO_IMPRESO,
            conPresentacion
              ? {
                  method: "POST",
                  cache: "no-store",
                  credentials: "same-origin",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(presentacion),
                }
              : { cache: "no-store", credentials: "same-origin" },
          );
          if (!r.ok) {
            const texto = r.headers.get("Content-Type")?.startsWith("text/plain")
              ? (await r.text()).slice(0, 200)
              : "";
            throw new Error(texto || "No se pudo generar el censo. Vuelve a intentarlo.");
          }
          const blob = await r.blob();
          const nombre = nombreDeArchivo(r);
          const archivo = new File([blob], nombre, { type: "application/pdf" });
          const entrega = entregaPara(pantalla, pantalla === "telefono" && puedeCompartir(archivo));

          if (entrega === "pestana") {
            if (ventana && !ventana.closed) {
              mostrarEnPestana(ventana, blob, nombre);
            } else {
              // Bloqueador de ventanas (o la cerró): el aviso ofrece abrirla con un toque nuevo.
              piso.avisar({
                titulo: "Censo listo",
                mensaje: "El navegador no dejó abrir la pestaña.",
                icono: "imprimir",
                tono: "verde",
                accion: {
                  etiqueta: "Abrir",
                  alElegir: () => {
                    const otra = window.open("", "_blank");
                    if (otra) mostrarEnPestana(otra, blob, nombre);
                  },
                },
              });
            }
            return;
          }
          const url = URL.createObjectURL(blob);
          urls.current.push(url);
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
