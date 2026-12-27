"use client";

/**
 * Compartir, descargar y anular un adjunto ya abierto: lo mismo en el visor de documentos
 * (VisorAdjuntos) y en el de fotos (VisorFotos). Antes de compartir o descargar, el aviso de
 * privacidad con un solo botón; compartir queda registrado antes de abrir el menú del teléfono;
 * descargar pide una URL nueva marcada como exportación; anular, solo el jefe, con motivo.
 * Movido de VisorAdjuntos sin cambiar su comportamiento (f1, 0660).
 */
import { useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Alerta, Boton, Campo, Modal, Notificacion } from "@/componentes/ui";
import type { Adjunto } from "@/lib/dominio/censo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  anularAdjunto,
  registrarCompartido,
  urlDeDescarga,
} from "@/app/(personal)/_piso/acciones-visor-adjuntos";

type Salida = "compartir" | "descargar" | "imprimir";

const SIN_CONEXION = "No hubo respuesta del servidor. Revisa la conexión.";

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

export function useAccionesDeArchivo({
  adjunto,
  blob,
  esJefe,
  alAnulado,
  oscuro = false,
  imprimir,
}: {
  adjunto: Adjunto | null;
  /** Lo ya abierto (sin él, los botones esperan). */
  blob: Blob | null;
  esJefe: boolean;
  /** Tras anular (para cerrar y recargar). */
  alAnulado: (a: Adjunto) => void;
  /** Botones para fondo negro (visor de fotos). */
  oscuro?: boolean;
  /** Solo el lector de PDF ofrece «Imprimir»; devuelve qué falló. */
  imprimir?: (a: Adjunto, blob: Blob) => Promise<string | null>;
}): {
  botones: ReactNode;
  capas: ReactNode;
  anulando: boolean;
  /** Para quien pone sus propios botones: cada salida pasa por el mismo aviso y registro. */
  pedir: (salida: Salida) => void;
  pedirAnular: () => void;
  puedeCompartir: boolean;
  ocupado: boolean;
} {
  const [aviso, setAviso] = useState<Salida | null>(null);
  const [anular, setAnular] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [nota, setNota] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const nombre = adjunto ? nombreNeutro(adjunto) : "";
  const puedeCompartir =
    typeof navigator !== "undefined" &&
    "canShare" in navigator &&
    blob !== null &&
    navigator.canShare({ files: [new File([blob], nombre, { type: blob.type })] });

  function continuar() {
    const tipo = aviso;
    setAviso(null);
    if (!adjunto || !blob) return;
    if (tipo === "imprimir") {
      iniciar(async () => setNota((await imprimir?.(adjunto, blob)) ?? null));
      return;
    }
    if (tipo === "compartir") {
      // El registro sale primero (queda aunque se cancele el menú); el menú se abre en el mismo
      // toque para no perder el permiso del gesto.
      const registro = registrarCompartido(adjunto.archivo_id).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION })),
      );
      const file = new File([blob], nombre, { type: blob.type });
      void navigator.share({ files: [file] }).catch(() => undefined);
      void registro.then((r) => {
        if (!r.ok) setNota(r.error);
      });
      return;
    }
    iniciar(async () => {
      // Descargar: una URL nueva marcada como exportación (queda registrada).
      const r = await urlDeDescarga(adjunto.archivo_id).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION })),
      );
      if (!r.ok) {
        setNota(r.error);
        return;
      }
      let descargado: Blob = blob;
      try {
        const resp = await fetch(r.valor.url, { cache: "no-store" });
        if (resp.ok) descargado = await resp.blob();
      } catch {
        // Sin red a medias: se entrega lo que ya estaba abierto.
      }
      const url = URL.createObjectURL(descargado);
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
      const r = await anularAdjunto(adjunto.archivo_id, motivo).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION })),
      );
      if (!r.ok) {
        setNota(r.error);
        return;
      }
      setAnular(false);
      setMotivo("");
      alAnulado(adjunto);
    });
  }

  const botones = (
    <>
      <Boton
        icono={puedeCompartir ? "compartir" : "documento"}
        variante={oscuro ? "gris" : undefined}
        disabled={!blob}
        onClick={() => setAviso(puedeCompartir ? "compartir" : "descargar")}
        cargando={ocupado}
        data-compartir-archivo=""
      >
        {puedeCompartir ? "Compartir" : "Descargar"}
      </Boton>
      {esJefe ? (
        <Boton variante="peligro-tintado" onClick={() => setAnular(true)}>
          Anular…
        </Boton>
      ) : null}
    </>
  );

  const capas = (
    <>
      <Alerta
        abierto={aviso !== null}
        alCerrar={() => setAviso(null)}
        icono="escudo"
        tonoIcono="naranja"
        titulo="Datos sensibles de un paciente"
        mensaje={`Este archivo contiene información clínica. Quien lo ${aviso === "imprimir" ? "imprime" : "comparte o lo descarga"} es responsable de su uso. Queda registrado.`}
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
            // Con un visor abierto el resto de la página está inerte: el aviso va dentro del
            // <dialog> de encima para verse y poder cerrarse. Nunca en la alerta de «Continuar»: si falla
            // enseguida, todavía se está cerrando y se lo llevaría con ella.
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
              typeof document !== "undefined"
                ? [
                    ...document.querySelectorAll(
                      "dialog[open]:not([data-cerrando], [role=alertdialog])",
                    ),
                  ].at(-1)
                : null;
            return destino ? createPortal(n, destino) : n;
          })()
        : null}
    </>
  );
  return {
    botones,
    capas,
    anulando: anular,
    pedir: setAviso,
    pedirAnular: () => setAnular(true),
    puedeCompartir,
    ocupado,
  };
}
