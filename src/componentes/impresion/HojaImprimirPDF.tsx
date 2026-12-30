"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Boton, Hoja } from "@/componentes/ui";
import { compartir, controlDePapel, imprimirHojas, puedeCompartir } from "./entrega";
import { caminoDeEntrega, leerEntorno, type Camino } from "./camino";
import { PanelEntrega } from "./PanelEntrega";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "./pdf";
import { VisorPDF } from "./VisorPDF";

type Aviso = { mensaje: string; tono: "info" | "atencion" };

export interface PropsHojaImprimirPDF {
  /** El PDF que arma el servidor (GET, sin caché); la sesión decide qué puede ver. */
  ruta: string;
  /** Título de la hoja («Reporte del piso», «Censo del 6 de diciembre de 2026»). */
  titulo: string;
  /** Una o dos líneas junto a la vista previa: qué es esta hoja. */
  descripcion: ReactNode;
  orientacion: "horizontal" | "vertical";
  /** Cómo se nombra en los avisos: «El reporte», «El censo». */
  sujeto: string;
  /** Nombre accesible de la vista previa. */
  tituloVista: string;
  /** Nombre del archivo si el servidor no lo dice. */
  archivo: string;
  /** Lo que se dice si el servidor falla sin mensaje. */
  errorGenerico: string;
  /** Cambia cuando cambia lo que imprime: con la hoja abierta, el PDF se vuelve a generar. */
  alDia?: unknown;
  /** Resolución del papel en escritorio (como el censo impreso). */
  ppp?: number;
  maxLado?: number;
  /**
   * El botón que abre la hoja (un `<button type="button">` sin manejador propio): su clic sube
   * hasta aquí y abre la hoja. Sin él, con `abrirAlMontar` (otra acción ya la pidió).
   */
  disparador?: ReactNode;
  /** Abre la hoja al montarse. */
  abrirAlMontar?: boolean;
  /**
   * Con el PDF listo, abre sola el diálogo de impresión («Imprimir vale», un toque). En el
   * teléfono no se puede (el sistema pide otro toque para compartir): ahí queda «Imprimir».
   */
  imprimirAlAbrir?: boolean;
  /** Atributos de datos para las pruebas: el botón «Imprimir» y la vista previa. */
  datosBoton?: Record<`data-${string}`, string>;
  datosVista?: Record<`data-${string}`, string>;
  /** Llegó un PDF y es el que se ve: las cabeceras de su respuesta. */
  alMostrar?: (cabeceras: Headers) => void;
  /** La hoja salió: se compartió o se abrió el diálogo de impresión (0540). Con las cabeceras del PDF que salió. */
  alImprimir?: (cabeceras: Headers) => void;
  /** Se llama al cerrar la hoja (p. ej. para volver a leer «Última impresión»). */
  alCerrar?: () => void;
}

/**
 * Hoja de imprimir un PDF del servidor sin opciones (reporte del piso, copia del historial de
 * censos): un toque abre la vista previa del PDF real y un solo botón «Imprimir»: en Mac y PC, el
 * diálogo de impresión con la hoja ya dibujada (de ahí, «Guardar como PDF»); en el teléfono y el
 * iPad, la hoja de compartir (el camino lo decide `camino.ts`, como el censo impreso y Pendientes
 * de hoy). Si algo falla, se dice y «Abrir el documento» / «Descargar» quedan a la mano.
 */
export function HojaImprimirPDF({
  ruta,
  titulo,
  descripcion,
  orientacion,
  sujeto,
  tituloVista,
  archivo,
  errorGenerico,
  alDia,
  ppp = 300,
  maxLado = 3400,
  disparador,
  abrirAlMontar = false,
  imprimirAlAbrir = false,
  datosBoton,
  datosVista,
  alMostrar,
  alImprimir,
  alCerrar,
}: PropsHojaImprimirPDF) {
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<{
    blob: Blob;
    url: string;
    nombre: string;
    cabeceras: Headers;
  } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entrega, setEntrega] = useState<Aviso | null>(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [camino, setCamino] = useState<Camino>("imprimir");
  const [papel] = useState(controlDePapel);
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
      papel.cerrar();
    },
    [soltar, papel],
  );

  const hojasDe = useCallback(
    (blob: Blob) => {
      if (paraImprimir.current?.blob !== blob) {
        soltar();
        const hojas = dibujarHojas(blob, { ppp, maxLado });
        hojas.catch(() => {
          if (paraImprimir.current?.hojas === hojas) paraImprimir.current = null;
        });
        paraImprimir.current = { blob, hojas };
      }
      return paraImprimir.current.hojas;
    },
    [soltar, ppp, maxLado],
  );

  const generar = useCallback(async () => {
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    setCargando(true);
    setError(null);
    // El panel ofrece el PDF anterior: se quita antes de pedir el nuevo, y no vuelve si éste falla.
    setEntrega(null);
    try {
      const r = await fetch(ruta, { signal: c.signal, cache: "no-store" });
      if (!r.ok) throw new Error((await r.text()) || errorGenerico);
      const blob = await r.blob();
      if (c.signal.aborted) return;
      const nombre =
        /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? archivo;
      const url = URL.createObjectURL(blob);
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
      urlActual.current = url;
      setVista({ blob, url, nombre, cabeceras: r.headers });
      alMostrar?.(r.headers);
      setEntrega(null);
    } catch (e) {
      if (c.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      setError(
        e instanceof TypeError
          ? "Revisa la conexión y vuelve a intentarlo."
          : e instanceof Error
            ? e.message
            : errorGenerico,
      );
    } finally {
      if (control.current === c) setCargando(false);
    }
  }, [ruta, archivo, errorGenerico, alMostrar]);

  // Cambió lo que se pide con la hoja abierta (otro alcance, o alguien completó o deshizo algo): se vuelve a generar.
  const rutaVista = useRef(ruta);
  const alDiaVista = useRef(alDia);
  useEffect(() => {
    if (!abierto || (rutaVista.current === ruta && alDiaVista.current === alDia)) return;
    rutaVista.current = ruta;
    alDiaVista.current = alDia;
    void generar();
  }, [abierto, ruta, alDia, generar]);

  useEffect(() => {
    if (abierto && vista && !cargando && camino === "imprimir")
      void hojasDe(vista.blob).catch(() => undefined);
  }, [abierto, vista, cargando, camino, hojasDe]);

  const abrir = () => {
    rutaVista.current = ruta;
    alDiaVista.current = alDia;
    setCamino(caminoDeEntrega(leerEntorno(!window.matchMedia("(min-width: 1024px)").matches)));
    setAbierto(true);
    void generar();
  };
  const cerrar = () => {
    control.current?.abort();
    papel.cerrar();
    setCargando(false);
    setImprimiendo(false);
    setAbierto(false);
    setEntrega(null);
    alCerrar?.();
  };

  const entregar = async () => {
    if (!vista || imprimiendo) return;
    const { blob, nombre, url, cabeceras } = vista;
    const senal = papel.senal();
    if (camino !== "imprimir") {
      const pdf = new File([blob], nombre, { type: "application/pdf" });
      if (!puedeCompartir(pdf)) {
        const ventana = window.open(url, "_blank");
        setEntrega(
          ventana
            ? { mensaje: `${sujeto} se abrió en otra pestaña: imprímelo desde ahí.`, tono: "info" }
            : {
                mensaje: "El navegador no abrió la pestaña. Ábrelo o descárgalo aquí:",
                tono: "atencion",
              },
        );
        return;
      }
      setEntrega(null);
      const r = await compartir(pdf, nombre);
      if (r === "compartido") return alImprimir?.(cabeceras);
      if (senal.aborted) return;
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
      const r = await imprimirHojas(await hojasDe(blob), senal);
      if (r === "abierto") alImprimir?.(cabeceras);
      if (senal.aborted) return;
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
      if (senal.aborted) return;
      setEntrega({
        mensaje: "No se pudo abrir el diálogo de impresión. Ábrelo o descárgalo para imprimirlo:",
        tono: "atencion",
      });
    } finally {
      if (!senal.aborted) setImprimiendo(false);
    }
  };

  const solos = useRef({ abrir, entregar });
  useEffect(() => {
    solos.current = { abrir, entregar };
  });
  // Una sola vez: si Next oculta y vuelve a mostrar la pantalla, los efectos corren de nuevo.
  const yaAbrio = useRef(false);
  useEffect(() => {
    if (!abrirAlMontar || yaAbrio.current) return;
    yaAbrio.current = true;
    solos.current.abrir();
  }, [abrirAlMontar]);
  const yaImprimio = useRef(false);
  useEffect(() => {
    if (!imprimirAlAbrir || !vista || camino !== "imprimir" || yaImprimio.current) return;
    yaImprimio.current = true;
    void solos.current.entregar();
  }, [imprimirAlAbrir, vista, camino]);

  return (
    <>
      {disparador ? (
        <span className="contents" onClick={abrir}>
          {disparador}
        </span>
      ) : null}
      <Hoja
        abierto={abierto}
        alCerrar={cerrar}
        titulo={titulo}
        tamano="amplio"
        acciones={
          <Boton
            variante="relleno"
            icono="imprimir"
            ancho="movil"
            onClick={() => void entregar()}
            disabled={!vista || cargando}
            cargando={imprimiendo}
            {...datosBoton}
          >
            Imprimir
          </Boton>
        }
      >
        {abierto ? (
          <div className="flex flex-col gap-3 lg:grid lg:h-[min(66dvh,700px)] lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-5">
            <div className="min-h-0 lg:h-full" aria-busy={cargando || undefined} {...datosVista}>
              <VisorPDF
                documento={vista?.blob ?? null}
                cargando={cargando}
                titulo={tituloVista}
                orientacion={orientacion}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-subencabezado text-texto-secundario">{descripcion}</p>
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
              {entrega && vista && !cargando ? (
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
