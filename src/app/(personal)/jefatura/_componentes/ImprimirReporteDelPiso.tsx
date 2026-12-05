"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Boton, Hoja, Icono } from "@/componentes/ui";
import {
  compartir,
  imprimirHojas,
  limpiarImpresion,
  puedeCompartir,
} from "@/componentes/impresion/entrega";
import { caminoDeEntrega, leerEntorno, type Camino } from "@/componentes/impresion/camino";
import { PanelEntrega } from "@/componentes/impresion/PanelEntrega";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "@/componentes/impresion/pdf";
import { VisorPDF } from "@/componentes/impresion/VisorPDF";

/** El PDF del reporte del piso: la sesión (jefe o suplente, lo exige la base) decide el servicio. */
export const RUTA_REPORTE_DEL_PISO = "/api/reporte-del-piso/impreso";

/** Resolución del papel en escritorio (como el censo impreso, en carta vertical). */
const PPP_PAPEL = 300;
const MAX_LADO_PAPEL = 3400;

type Aviso = { mensaje: string; tono: "info" | "atencion" };

/**
 * «Imprimir reporte del piso» del bloque Piso del tablero (Ángel, 5 dic): la hoja para la gestión
 * de camas y las juntas de gobierno. Un toque abre la vista previa del PDF que arma el servidor y
 * un solo botón «Imprimir»: en Mac y PC, el diálogo de impresión con la hoja ya dibujada; en el
 * teléfono y el iPad, la hoja de compartir (el camino lo decide `camino.ts`, como el censo impreso
 * y Pendientes de hoy). Si algo falla, se dice y «Abrir el documento» / «Descargar» quedan a la
 * mano. Sin opciones: es una sola hoja carta vertical.
 */
export function ImprimirReporteDelPiso() {
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<{ blob: Blob; url: string; nombre: string } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entrega, setEntrega] = useState<Aviso | null>(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [camino, setCamino] = useState<Camino>("imprimir");
  const control = useRef<AbortController | null>(null);
  const paraImprimir = useRef<{ blob: Blob; hojas: Promise<HojaDibujada[]> } | null>(null);
  const urlActual = useRef<string | null>(null);

  const soltar = useCallback(() => {
    const previa = paraImprimir.current;
    paraImprimir.current = null;
    void previa?.hojas.then(liberarHojas, () => undefined);
  }, []);
  useEffect(
    () => () => {
      control.current?.abort();
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
      soltar();
      limpiarImpresion();
    },
    [soltar],
  );

  const hojasDe = useCallback(
    (blob: Blob) => {
      if (paraImprimir.current?.blob !== blob) {
        soltar();
        const hojas = dibujarHojas(blob, { ppp: PPP_PAPEL, maxLado: MAX_LADO_PAPEL });
        hojas.catch(() => {
          if (paraImprimir.current?.hojas === hojas) paraImprimir.current = null;
        });
        paraImprimir.current = { blob, hojas };
      }
      return paraImprimir.current.hojas;
    },
    [soltar],
  );

  const generar = useCallback(async () => {
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    setCargando(true);
    setError(null);
    try {
      const r = await fetch(RUTA_REPORTE_DEL_PISO, { signal: c.signal, cache: "no-store" });
      if (!r.ok) throw new Error((await r.text()) || "No se pudo generar el reporte.");
      const blob = await r.blob();
      if (c.signal.aborted) return;
      const nombre =
        /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ??
        "reporte-del-piso.pdf";
      const url = URL.createObjectURL(blob);
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
      urlActual.current = url;
      setVista({ blob, url, nombre });
      setEntrega(null);
    } catch (e) {
      if (c.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      setError(
        e instanceof TypeError
          ? "Revisa la conexión y vuelve a intentarlo."
          : e instanceof Error
            ? e.message
            : "No se pudo generar el reporte.",
      );
    } finally {
      if (control.current === c) setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (abierto && vista && !cargando && camino === "imprimir")
      void hojasDe(vista.blob).catch(() => undefined);
  }, [abierto, vista, cargando, camino, hojasDe]);

  const abrir = () => {
    setCamino(caminoDeEntrega(leerEntorno(!window.matchMedia("(min-width: 1024px)").matches)));
    setAbierto(true);
    void generar();
  };
  const cerrar = () => {
    control.current?.abort();
    setCargando(false);
    setAbierto(false);
    setEntrega(null);
    limpiarImpresion();
  };

  const entregar = async () => {
    if (!vista || imprimiendo) return;
    const { blob, nombre, url } = vista;
    if (camino !== "imprimir") {
      const archivo = new File([blob], nombre, { type: "application/pdf" });
      if (!puedeCompartir(archivo)) {
        const ventana = window.open(url, "_blank");
        setEntrega(
          ventana
            ? { mensaje: "El reporte se abrió en otra pestaña: imprímelo desde ahí.", tono: "info" }
            : {
                mensaje: "El navegador no abrió la pestaña. Ábrelo o descárgalo aquí:",
                tono: "atencion",
              },
        );
        return;
      }
      setEntrega(null);
      const r = await compartir(archivo, nombre);
      if (r === "compartido") return;
      setEntrega(
        r === "cancelado"
          ? { mensaje: "No se compartió. Toca «Imprimir» cuando quieras.", tono: "info" }
          : {
              mensaje:
                "No se abrió la hoja de compartir. Toca «Imprimir» otra vez, o abre o descarga el documento.",
              tono: "atencion",
            },
      );
      return;
    }
    setImprimiendo(true);
    setEntrega(null);
    try {
      const r = await imprimirHojas(await hojasDe(blob));
      setEntrega(
        r === "abierto"
          ? {
              mensaje: "Se abrió el diálogo de impresión. ¿No salió? Ábrelo o descárgalo:",
              tono: "info",
            }
          : {
              mensaje:
                "El navegador no abrió el diálogo de impresión. Toca «Imprimir» otra vez, o ábrelo o descárgalo:",
              tono: "atencion",
            },
      );
    } catch {
      setEntrega({
        mensaje: "No se pudo abrir el diálogo de impresión. Ábrelo o descárgalo para imprimirlo:",
        tono: "atencion",
      });
    } finally {
      setImprimiendo(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        data-imprimir-reporte-piso=""
        className="boton-resorte inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-acento-suave px-4 text-[0.9375rem] font-semibold whitespace-nowrap text-acento md:min-h-[30px] md:w-auto md:px-3 md:text-[0.8125rem]"
      >
        <Icono nombre="imprimir" tamano={15} grosor={2.2} />
        Imprimir reporte del piso
      </button>
      <Hoja
        abierto={abierto}
        alCerrar={cerrar}
        titulo="Reporte del piso"
        tamano="amplio"
        acciones={
          <Boton
            variante="relleno"
            icono="imprimir"
            ancho="movil"
            onClick={() => void entregar()}
            disabled={!vista || cargando}
            cargando={imprimiendo}
            data-imprimir-reporte-modal=""
          >
            Imprimir
          </Boton>
        }
      >
        {abierto ? (
          <div className="flex flex-col gap-3 lg:grid lg:h-[min(66dvh,700px)] lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-5">
            <div
              className="min-h-0 lg:h-full"
              data-vista-previa-reporte=""
              aria-busy={cargando || undefined}
            >
              <VisorPDF
                documento={vista?.blob ?? null}
                cargando={cargando}
                titulo="Vista previa del reporte del piso"
                orientacion="vertical"
              />
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-subencabezado text-texto-secundario">
                Una hoja carta vertical para la gestión de camas y las juntas de gobierno: las
                cifras del tablero con sus camas, sin nombres de pacientes ni de médicos.
              </p>
              {error ? (
                <p role="alert" className="text-subencabezado font-semibold text-rojo-texto">
                  {error}{" "}
                  <button
                    type="button"
                    onClick={() => void generar()}
                    className="text-acento underline"
                  >
                    Reintentar
                  </button>
                </p>
              ) : null}
              {entrega && vista ? (
                <PanelEntrega
                  mensaje={entrega.mensaje}
                  tono={entrega.tono}
                  url={vista.url}
                  nombre={vista.nombre}
                  alCompartir={() => void entregar()}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </Hoja>
    </>
  );
}
