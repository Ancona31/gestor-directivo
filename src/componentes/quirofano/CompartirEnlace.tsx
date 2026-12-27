"use client";

import { useState } from "react";
import { Boton, copiarTexto, Modal, useZona } from "@/componentes/ui";
import { enlaceDelDiaAccion } from "@/app/(personal)/quirofano/colegiada/enlace-dia-acciones";
import { compartirEnlace } from "@/lib/dominio/quirofano/compartir-enlace";
import { avisoDeChoque, type EnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

/**
 * «Copiar» y «Compartir» del enlace público de la programación (quirofano-colegiada.md §6.7: el
 * moderador puede copiarlo y compartirlo). Compartir abre la hoja del teléfono; en computadora,
 * copia con su aviso. La app solo comparte el enlace: no envía nada a ningún sistema.
 */
export function BotonesEnlace({
  url,
  titulo = "Programación de la colegiada",
  alAviso,
  ancho,
}: {
  url: string;
  titulo?: string;
  alAviso: (titulo: string, tono?: "verde" | "rojo") => void;
  /** «completo»: uno sobre otro a todo el ancho (hojas angostas). */
  ancho?: "completo";
}) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <div
      className={ancho ? "flex w-full flex-col gap-2" : "ml-auto flex flex-wrap gap-2"}
      data-botones-enlace=""
    >
      <Boton
        variante="tintado"
        tamano={ancho ? undefined : "compacto"}
        ancho={ancho}
        icono="copiar"
        onClick={async () => {
          if (await copiarTexto(url)) alAviso("Enlace copiado");
          else alAviso("No se pudo copiar el enlace.", "rojo");
        }}
      >
        {ancho ? "Copiar enlace" : "Copiar"}
      </Boton>
      <Boton
        variante="tintado"
        tamano={ancho ? undefined : "compacto"}
        ancho={ancho}
        icono="compartir"
        cargando={ocupado}
        data-compartir-enlace=""
        onClick={async () => {
          setOcupado(true);
          const r = await compartirEnlace(
            { titulo, url },
            typeof navigator === "undefined" ? null : navigator,
            copiarTexto,
          );
          setOcupado(false);
          if (r === "copiado") alAviso("Enlace copiado");
          else if (r === "fallo") alAviso("No se pudo compartir el enlace.", "rojo");
        }}
      >
        Compartir
      </Boton>
    </div>
  );
}

/**
 * El resumen al cerrar la colegiada: cuántas quedaron autorizadas y, si el enlace público está
 * encendido, «Copiar enlace» y «Compartir» ahí mismo. Es siempre el mismo (1415). Si el
 * moderador lo apagó, cerrar no lo enciende (decidido por Ángel, 16-dic-2026): el resumen lo dice en una línea y ofrece «Encender enlace»; encendido, aparecen los dos botones.
 * Solo cierra el moderador, que es quien puede encenderlo (la base lo vuelve a comprobar).
 */
export function ResumenCierre({
  abierto,
  autorizadas,
  enlace,
  alCerrar,
  alAviso,
}: {
  abierto: boolean;
  autorizadas: number;
  /** Null: no se pudo saber cómo quedó. */
  enlace: EnlaceDia | null;
  alCerrar: () => void;
  alAviso: (titulo: string, tono?: "verde" | "rojo") => void;
}) {
  // Cómo quedó el enlace después de tocarlo aquí (en ESTE cierre).
  const [tocado, setTocado] = useState<{ de: EnlaceDia; ahora: EnlaceDia } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const zona = useZona();
  const e = tocado && tocado.de === enlace ? tocado.ahora : enlace;
  const url = e?.url ?? null;

  const encender = async () => {
    if (!enlace || !e) return;
    setOcupado(true);
    const r = await enlaceDelDiaAccion({
      que: "colegiada",
      accion: "encender",
      visto: e.visto,
    }).catch(fallaDeAccionCallada);
    setOcupado(false);
    if (!r?.ok) return alAviso(r?.mensaje ?? noSabemosSi("se encendió"), "rojo");
    setTocado({ de: enlace, ahora: r.enlace });
    if (r.enlace.choque) alAviso(avisoDeChoque(r.enlace, e.visto, zona), "rojo");
    else alAviso("Enlace encendido. Es el mismo de siempre");
  };

  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      tamano="chico"
      titulo="Colegiada cerrada"
      descripcion={
        autorizadas === 0
          ? "No quedó ninguna cirugía autorizada."
          : autorizadas === 1
            ? "Quedó autorizada 1 cirugía."
            : `Quedaron autorizadas ${autorizadas} cirugías.`
      }
      acciones={
        <Boton ancho="completo" variante="gris" onClick={alCerrar}>
          Listo
        </Boton>
      }
    >
      <div data-resumen-cerrada="">
        {url ? (
          <>
            <p className="mb-3 text-pie text-texto-secundario">
              Comparte el enlace de la programación.
            </p>
            <BotonesEnlace url={url} alAviso={alAviso} ancho="completo" />
          </>
        ) : e?.apagado ? (
          <>
            <p className="mb-3 text-pie text-texto-secundario" data-enlace-apagado="">
              El enlace está apagado.
            </p>
            <Boton
              ancho="completo"
              variante="tintado"
              cargando={ocupado}
              onClick={() => void encender()}
            >
              Encender enlace
            </Boton>
          </>
        ) : (
          <p className="text-pie text-texto-secundario">
            El enlace no está listo. Lo ves en Configuración › Colegiada.
          </p>
        )}
      </div>
    </Modal>
  );
}
