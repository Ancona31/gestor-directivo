"use client";

import { useState } from "react";
import { Boton, copiarTexto, Modal } from "@/componentes/ui";
import type { EnlaceTrasCierre } from "@/lib/dominio/quirofano/acta-colegiada";
import { compartirEnlace } from "@/lib/dominio/quirofano/compartir-enlace";
import { fallaDeAccion } from "@/lib/navegacion/acciones";
import { enlacePublicoAccion } from "@/lib/servidor/quirofano/acta-colegiada";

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
 * encendido, «Copiar enlace» y «Compartir» ahí mismo (el envío automático llega después). Si el
 * moderador lo apagó para esa colegiada, cerrar no lo enciende (decidido por Ángel, 16-dic-2026):
 * el resumen lo dice en una línea y ofrece «Encender enlace»; encendido, aparecen los dos botones.
 * Solo cierra el moderador, que es quien puede encenderlo (la base lo vuelve a comprobar).
 */
export function ResumenCierre({
  abierto,
  autorizadas,
  cicloId,
  enlace,
  alCerrar,
  alAviso,
}: {
  abierto: boolean;
  autorizadas: number;
  cicloId: string | null;
  enlace: EnlaceTrasCierre | null;
  alCerrar: () => void;
  alAviso: (titulo: string, tono?: "verde" | "rojo") => void;
}) {
  // La dirección del enlace que se encendió desde aquí (de ESTE cierre).
  const [encendido, setEncendido] = useState<{ de: EnlaceTrasCierre; url: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const url = (encendido && encendido.de === enlace ? encendido.url : null) ?? enlace?.url ?? null;

  const encender = async () => {
    if (!cicloId || !enlace) return;
    setOcupado(true);
    const r = await enlacePublicoAccion(cicloId, "crear").catch(fallaDeAccion);
    setOcupado(false);
    if (!r?.ok || !r.enlace.url) {
      alAviso(r && !r.ok ? r.error : "No se pudo. Vuelve a intentarlo.", "rojo");
      return;
    }
    setEncendido({ de: enlace, url: r.enlace.url });
    alAviso("Enlace encendido");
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
        ) : enlace?.apagado ? (
          <>
            <p className="mb-3 text-pie text-texto-secundario" data-enlace-apagado="">
              El enlace está apagado.
            </p>
            <Boton
              ancho="completo"
              variante="tintado"
              cargando={ocupado}
              disabled={!cicloId}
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
