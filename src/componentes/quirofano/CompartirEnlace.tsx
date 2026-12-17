"use client";

import { useState } from "react";
import { Boton, copiarTexto, Modal } from "@/componentes/ui";
import { compartirEnlace } from "@/lib/dominio/quirofano/compartir-enlace";

/**
 * «Copiar» y «Compartir» del enlace público de la programación (quirofano-colegiada.md §6.7: el
 * moderador puede copiarlo y compartirlo). Compartir abre la hoja del teléfono; en computadora,
 * copia con su aviso. La app solo comparte el enlace: no envía nada a ningún sistema.
 */
export function BotonesEnlace({
  url,
  titulo = "Programación quirúrgica",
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
 * encendido, «Copiar enlace» y «Compartir» ahí mismo (el envío automático llega después).
 */
export function ResumenCierre({
  abierto,
  autorizadas,
  url,
  alCerrar,
  alAviso,
}: {
  abierto: boolean;
  autorizadas: number;
  url: string | null;
  alCerrar: () => void;
  alAviso: (titulo: string, tono?: "verde" | "rojo") => void;
}) {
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
        ) : (
          <p className="text-pie text-texto-secundario">
            El enlace público está apagado. Lo enciendes en Configuración › Colegiada.
          </p>
        )}
      </div>
    </Modal>
  );
}
