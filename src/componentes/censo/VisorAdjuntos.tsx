"use client";

import { useEffect, useState } from "react";
import { useReloj } from "@/componentes/RelojDelHospital";
import { ControlesZoom } from "@/componentes/fotos/zoom/ControlesZoom";
import { SIN_SUBIR, teclaDeZoom } from "@/componentes/fotos/zoom/eventos";
import { LienzoZoom, VistaZoom } from "@/componentes/fotos/zoom/Capas";
import { useZoom } from "@/componentes/fotos/zoom/useZoom";
import { Aviso, Boton, Esqueleto, Icono, Modal } from "@/componentes/ui";
import { textoAdjunto, type Adjunto } from "@/lib/dominio/censo";
import { nombreNeutro, useAccionesDeArchivo } from "./fotos/acciones-de-archivo";
import { useAbrirArchivo } from "./fotos/ConservarFotos";

export { nombreNeutro };

/** Un día se escribe tal cual; un instante, en la hora del hospital (sin ella, la del aparato). */
const fechaCorta = (iso: string, zona: string | null) => {
  const dia = iso.length === 10;
  return new Date(dia ? `${iso}T12:00:00Z` : iso)
    .toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      timeZone: dia ? "UTC" : (zona ?? undefined),
    })
    .replace(".", "");
};

export interface PropsVisorAdjuntos {
  /** La lista donde se navega (‹ ›). Con un solo adjunto, una lista de uno. */
  adjuntos: readonly Adjunto[];
  /** id (de `adjuntos`) del que se muestra; null = cerrado. */
  abierto: string | null;
  alCerrar: () => void;
  /** Para pasar al anterior o siguiente de la lista. Sin él no hay flechas. */
  alCambiar?: (id: string) => void;
  /** Muestra "Anular…" (la base de todos modos lo exige al jefe). */
  esJefe?: boolean;
  /** Tras anular (para recargar la lista). */
  alAnular?: (a: Adjunto) => void;
}

/**
 * Visor de estudios y documentos del paciente, reutilizable (ficha, entrega de guardia…).
 * Abre con URL firmada de 60 s (la apertura queda registrada en la base) y muestra desde memoria
 * (blob:): imagen con la pieza única de zoom (pedido 91) o PDF con el visor del navegador.
 * "Compartir" usa el menú del teléfono con el archivo (registrado antes de abrirlo); sin Web
 * Share de archivos, "Descargar" con nombre neutro. Antes de compartir o descargar, un aviso de
 * privacidad con un solo botón. Nada se guarda en el navegador ni en el service worker.
 */
export function VisorAdjuntos({
  adjuntos,
  abierto,
  alCerrar,
  alCambiar,
  esJefe = false,
  alAnular,
}: PropsVisorAdjuntos) {
  const indice = abierto ? adjuntos.findIndex((a) => a.id === abierto) : -1;
  const adjunto = indice >= 0 ? adjuntos[indice] : null;
  const [archivo, setArchivo] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { zona } = useReloj();
  const [intento, setIntento] = useState(0);
  const id = adjunto?.archivo_id ?? null;
  const abrir = useAbrirArchivo();
  const zoom = useZoom(id);

  // Al abrir (queda registrado), el blob en memoria; al cerrar se libera su imagen. Dentro de una
  // ficha el blob se conserva: volver a abrirlo se registra, pero no lo baja otra vez.
  useEffect(() => {
    if (!id) return;
    let vigente = true;
    let local: string | null = null;
    abrir(id).then(
      (blob) => {
        if (!vigente) return;
        local = URL.createObjectURL(blob);
        setArchivo({ blob, url: local });
      },
      (e: unknown) => {
        if (vigente) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      vigente = false;
      if (local) URL.revokeObjectURL(local);
      setArchivo(null);
      setError(null);
    };
  }, [abrir, id, intento]);

  const acciones = useAccionesDeArchivo({
    adjunto,
    blob: archivo?.blob ?? null,
    esJefe,
    alAnulado: (a) => {
      alAnular?.(a);
      alCerrar();
    },
  });

  const esPdf = adjunto?.mime === "application/pdf";
  const anterior = indice > 0 ? adjuntos[indice - 1] : null;
  const siguiente = indice >= 0 && indice < adjuntos.length - 1 ? adjuntos[indice + 1] : null;
  return (
    // Lo que se toca aquí no sube a la tarjeta de atrás: bajar el dedo cierra solo este visor.
    <div
      className="contents"
      {...SIN_SUBIR}
      onKeyDown={(e) => archivo && !esPdf && teclaDeZoom(e, zoom)}
    >
      <Modal
        abierto={adjunto !== null && !acciones.anulando}
        alCerrar={alCerrar}
        titulo={adjunto ? textoAdjunto(adjunto) : ""}
        descripcion={
          adjunto
            ? [
                fechaCorta(adjunto.fecha ?? adjunto.subido_en, zona),
                adjunto.creado_por?.nombre,
                adjunto.paginas && adjunto.paginas > 1 ? `${adjunto.paginas} págs.` : null,
                alCambiar && adjuntos.length > 1 ? `${indice + 1} de ${adjuntos.length}` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        tamano="grande"
        acciones={acciones.botones}
      >
        <div className="flex flex-col gap-2">
          {error ? (
            <Aviso
              tono="error"
              accion={
                <Boton
                  variante="tintado"
                  tamano="compacto"
                  onClick={() => {
                    setError(null);
                    setIntento((n) => n + 1);
                  }}
                >
                  Reintentar
                </Boton>
              }
            >
              {error}
            </Aviso>
          ) : !archivo ? (
            <Esqueleto forma="bloque" className="h-[50dvh] w-full" etiqueta="Abriendo el archivo" />
          ) : esPdf ? (
            <iframe
              title={adjunto ? textoAdjunto(adjunto) : "Documento"}
              src={archivo.url}
              className="h-[60dvh] w-full rounded-[0.875rem] bg-superficie"
            />
          ) : (
            // Un dedo sin ampliar es del Modal (bajarlo lo cierra); ampliada o con dos, de la foto.
            <VistaZoom
              zoom={zoom}
              data-visor-adjunto=""
              onPointerDown={(e) => (!e.isPrimary || zoom.ocupada) && e.stopPropagation()}
              onPointerMove={(e) => zoom.ocupada && e.stopPropagation()}
              className="max-h-[60dvh] rounded-[0.875rem] bg-black"
            >
              <LienzoZoom zoom={zoom} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:) */}
                <img
                  src={archivo.url}
                  alt={adjunto ? textoAdjunto(adjunto) : "Estudio"}
                  draggable={false}
                  className="pointer-events-none mx-auto block h-auto max-h-[60dvh] w-full object-contain"
                />
              </LienzoZoom>
            </VistaZoom>
          )}
          <div className="flex items-center justify-between gap-2">
            {alCambiar && adjuntos.length > 1 ? (
              <BotonRedondo
                etiqueta="Anterior"
                icono="chevron-derecha"
                girar
                disabled={!anterior}
                onClick={() => anterior && alCambiar(anterior.id)}
              />
            ) : (
              <span />
            )}
            {archivo && !esPdf ? <ControlesZoom zoom={zoom} /> : <span />}
            {alCambiar && adjuntos.length > 1 ? (
              <BotonRedondo
                etiqueta="Siguiente"
                icono="chevron-derecha"
                disabled={!siguiente}
                onClick={() => siguiente && alCambiar(siguiente.id)}
              />
            ) : (
              <span />
            )}
          </div>
        </div>
      </Modal>

      {acciones.capas}
    </div>
  );
}

function BotonRedondo({
  etiqueta,
  icono,
  girar,
  onClick,
  disabled,
}: {
  etiqueta: string;
  icono: "chevron-derecha";
  girar?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      onClick={onClick}
      disabled={disabled}
      className="boton-resorte inline-flex size-9 items-center justify-center rounded-full bg-relleno text-encabezado text-texto disabled:opacity-30"
    >
      <Icono nombre={icono} tamano={16} grosor={2.4} className={girar ? "rotate-180" : undefined} />
    </button>
  );
}
