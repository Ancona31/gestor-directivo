"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  Alerta,
  Aviso,
  Boton,
  Campo,
  clases,
  Esqueleto,
  Icono,
  Modal,
  Notificacion,
} from "@/componentes/ui";
import { textoAdjunto, type Adjunto } from "@/lib/dominio/censo";
import { anularAdjunto, registrarCompartido, urlAdjunto } from "./adjuntos-acciones";

/**
 * Nombre neutro para descargar o compartir: sin nombre, NSS ni cama del paciente (el archivo
 * puede reenviarse fuera de la plataforma). "estudio-rx-2026-11-29.jpg", "documento-2026-11-29.pdf".
 */
export function nombreNeutro(
  a: Pick<Adjunto, "tipo" | "modalidad" | "fecha" | "subido_en" | "mime">,
): string {
  const fecha = (a.fecha ?? a.subido_en).slice(0, 10);
  const ext = a.mime === "application/pdf" ? "pdf" : a.mime === "image/png" ? "png" : "jpg";
  return a.tipo === "estudio"
    ? `estudio-${a.modalidad ?? "otro"}-${fecha}.${ext}`
    : `documento-${fecha}.${ext}`;
}

const fechaCorta = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
    .toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/Merida" })
    .replace(".", "");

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
 * (blob:): imagen con zoom (botones, doble toque o pellizco) o PDF con el visor del navegador.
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
  const [zoom, setZoom] = useState(1);
  const [aviso, setAviso] = useState<"compartir" | "descargar" | null>(null);
  const [anular, setAnular] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [nota, setNota] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [intento, setIntento] = useState(0);
  const id = adjunto?.archivo_id ?? null;

  // URL firmada al abrir (la apertura queda registrada) → blob en memoria; al cerrar se libera.
  useEffect(() => {
    if (!id) return;
    let vigente = true;
    let local: string | null = null;
    void (async () => {
      const r = await urlAdjunto(id);
      if (!vigente) return;
      if (!r.ok) {
        setError(r.error);
        return;
      }
      try {
        const resp = await fetch(r.valor.url, { cache: "no-store" });
        if (!resp.ok) throw new Error(String(resp.status));
        const blob = await resp.blob();
        if (!vigente) return;
        local = URL.createObjectURL(blob);
        setArchivo({ blob, url: local });
      } catch {
        if (vigente) setError("No se pudo abrir el archivo. Revisa la conexión y reintenta.");
      }
    })();
    return () => {
      vigente = false;
      if (local) URL.revokeObjectURL(local);
      setArchivo(null);
      setError(null);
      setZoom(1);
    };
  }, [id, intento]);

  const nombre = adjunto ? nombreNeutro(adjunto) : "";
  const puedeCompartir =
    typeof navigator !== "undefined" &&
    "canShare" in navigator &&
    archivo !== null &&
    navigator.canShare({ files: [new File([archivo.blob], nombre, { type: archivo.blob.type })] });

  function continuar() {
    const tipo = aviso;
    setAviso(null);
    if (!adjunto || !archivo) return;
    if (tipo === "compartir") {
      // El registro sale primero (queda aunque se cancele el menú); el menú se abre en el mismo
      // toque para no perder el permiso del gesto.
      const registro = registrarCompartido(adjunto.archivo_id);
      const file = new File([archivo.blob], nombre, { type: archivo.blob.type });
      void navigator.share({ files: [file] }).catch(() => undefined);
      void registro.then((r) => {
        if (!r.ok) setNota(r.error);
      });
      return;
    }
    iniciar(async () => {
      // Descargar: una URL nueva marcada como exportación (queda registrada).
      const r = await urlAdjunto(adjunto.archivo_id, true);
      if (!r.ok) {
        setNota(r.error);
        return;
      }
      const resp = await fetch(r.valor.url, { cache: "no-store" }).catch(() => null);
      const blob = resp?.ok ? await resp.blob() : archivo.blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNota(`Descargado: ${nombre}`);
    });
  }

  function confirmarAnular() {
    if (!adjunto) return;
    iniciar(async () => {
      const r = await anularAdjunto(adjunto.archivo_id, motivo);
      if (!r.ok) {
        setNota(r.error);
        return;
      }
      setAnular(false);
      setMotivo("");
      alAnular?.(adjunto);
      alCerrar();
    });
  }

  const esPdf = adjunto?.mime === "application/pdf";
  const anterior = indice > 0 ? adjuntos[indice - 1] : null;
  const siguiente = indice >= 0 && indice < adjuntos.length - 1 ? adjuntos[indice + 1] : null;
  return (
    <>
      <Modal
        abierto={adjunto !== null && !anular}
        alCerrar={alCerrar}
        titulo={adjunto ? textoAdjunto(adjunto) : ""}
        descripcion={
          adjunto
            ? [
                fechaCorta(adjunto.fecha ?? adjunto.subido_en),
                adjunto.creado_por?.nombre,
                adjunto.paginas && adjunto.paginas > 1 ? `${adjunto.paginas} págs.` : null,
                alCambiar && adjuntos.length > 1 ? `${indice + 1} de ${adjuntos.length}` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        tamano="grande"
        acciones={
          <>
            <Boton
              icono={puedeCompartir ? "compartir" : "documento"}
              disabled={!archivo}
              onClick={() => setAviso(puedeCompartir ? "compartir" : "descargar")}
              cargando={ocupado}
            >
              {puedeCompartir ? "Compartir" : "Descargar"}
            </Boton>
            {esJefe ? (
              <Boton variante="peligro-tintado" onClick={() => setAnular(true)}>
                Anular…
              </Boton>
            ) : null}
          </>
        }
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
            <div
              className="max-h-[60dvh] overflow-auto rounded-[0.875rem] bg-black [touch-action:pan-x_pan-y_pinch-zoom]"
              onDoubleClick={() => setZoom((z) => (z >= 3 ? 1 : z + 1))}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:) */}
              <img
                src={archivo.url}
                alt={adjunto ? textoAdjunto(adjunto) : "Estudio"}
                style={{ width: `${zoom * 100}%`, maxWidth: "none" }}
                className={clases(
                  "mx-auto block h-auto",
                  zoom === 1 && "max-h-[60dvh] object-contain",
                )}
              />
            </div>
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
            {archivo && !esPdf ? (
              <div className="flex items-center gap-2" role="group" aria-label="Zoom">
                <BotonRedondo
                  etiqueta="Alejar"
                  texto="−"
                  disabled={zoom === 1}
                  onClick={() => setZoom((z) => Math.max(1, z - 1))}
                />
                <span className="w-12 text-center text-pie text-texto-secundario tabular-nums">
                  {zoom * 100} %
                </span>
                <BotonRedondo
                  etiqueta="Acercar"
                  texto="+"
                  disabled={zoom === 3}
                  onClick={() => setZoom((z) => Math.min(3, z + 1))}
                />
              </div>
            ) : (
              <span />
            )}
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

      <Alerta
        abierto={aviso !== null}
        alCerrar={() => setAviso(null)}
        icono="escudo"
        tonoIcono="naranja"
        titulo="Datos sensibles de un paciente"
        mensaje="Este archivo contiene información clínica. Quien lo comparte o lo descarga es responsable de su uso. Queda registrado."
        acciones={[{ etiqueta: "Continuar", alElegir: continuar }]}
      />

      <Modal
        abierto={anular}
        alCerrar={() => setAnular(false)}
        titulo="Anular adjunto"
        descripcion="Deja de verse para el equipo y libera espacio. Es definitivo y queda registrado."
        tamano="chico"
        acciones={
          <>
            <Boton
              variante="peligro"
              onClick={confirmarAnular}
              cargando={ocupado}
              disabled={!motivo.trim()}
            >
              Anular
            </Boton>
            <Boton variante="gris" onClick={() => setAnular(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <Campo
          variante="area"
          etiqueta="Motivo"
          rows={2}
          placeholder="Ej. Foto de otro paciente"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={300}
        />
      </Modal>

      {nota !== null
        ? (() => {
            // Con el visor abierto el resto de la página está inerte: el aviso va dentro del
            // <dialog> abierto para verse y poder cerrarse.
            const n = (
              <Notificacion
                visible
                alCerrar={() => setNota(null)}
                titulo={nota}
                icono="documento"
                tono="acento"
                duracion={3200}
              />
            );
            const destino =
              typeof document !== "undefined" ? document.querySelector("dialog[open]") : null;
            return destino ? createPortal(n, destino) : n;
          })()
        : null}
    </>
  );
}

function BotonRedondo({
  etiqueta,
  texto,
  icono,
  girar,
  onClick,
  disabled,
}: {
  etiqueta: string;
  texto?: string;
  icono?: "chevron-derecha";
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
      {icono ? (
        <Icono
          nombre={icono}
          tamano={16}
          grosor={2.4}
          className={girar ? "rotate-180" : undefined}
        />
      ) : (
        texto
      )}
    </button>
  );
}
