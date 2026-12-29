"use client";

/**
 * Foto (ya recortada) → PDF de una página → documento del paciente, para los flujos de UN toque
 * que no viven en la pestaña de adjuntos: el formato de alta voluntaria firmado y la foto de
 * VPO, VPA o electrocardiograma al completar el pendiente. Mismo camino que "Agregar documento"
 * (reserva → subida directa a Storage con URL firmada → confirmación; acciones-adjuntos.ts).
 *
 * Nunca se queda mudo ni pierde lo capturado: cada paso hecho se conserva (el PDF armado, la
 * reserva con su URL firmada, la subida), el error dice el paso con una referencia corta y
 * "Reintentar" sigue desde donde quedó.
 */
import { useCallback, useRef, useState } from "react";
import { comprimirFoto } from "@/lib/archivos/comprimir";
import {
  confirmarAdjuntoAccion,
  prepararAdjuntoAccion,
} from "@/app/(personal)/_piso/acciones-adjuntos";
import { noSabemos } from "@/lib/navegacion/acciones";
import { protegerSubida } from "@/lib/navegacion/proteger-subida";
import { SubidaInterrumpida, subirConProgreso } from "@/app/(personal)/_piso/subida";

/** Reintentar vuelve a confirmar el mismo archivo: no se guarda dos veces. */
export const CONFIRMACION_PERDIDA =
  "No sabemos si se guardó: no llegó la respuesta. Toca Reintentar; si ya estaba, no se repite.";

export type FaseFoto = "idle" | "preparando" | "subiendo" | "listo" | "error";

export interface DatosFotoPdf {
  titulo: string;
  /** Pendiente (VPO, VPA, ECG) al que queda ligado el documento. */
  pendienteId?: string;
  /** Batería de laboratorio a la que queda ligada la hoja (0145). */
  bateriaId?: string;
  /** Internamiento, si el hook se creó sin él (embudo de ingreso: se sabe al confirmar). */
  estanciaId?: string;
}

export function useFotoComoPdf(estanciaId: string) {
  const [fase, setFase] = useState<FaseFoto>("idle");
  const [progreso, setProgreso] = useState(0);
  // `dudoso`: se perdió la respuesta a la confirmación; pudo quedar guardada.
  const [error, setError] = useState<{
    texto: string;
    reintentable: boolean;
    dudoso?: boolean;
  } | null>(null);
  const pdf = useRef<Blob | null>(null);
  const paginas = useRef(1);
  const datos = useRef<DatosFotoPdf | null>(null);
  const preparada = useRef<{ archivoId: string; urlFirmada: string } | null>(null);
  const subido = useRef(false);
  const subidoEn = useRef<string | null>(null);

  const reiniciar = useCallback(() => {
    pdf.current = null;
    paginas.current = 1;
    datos.current = null;
    preparada.current = null;
    subido.current = false;
    setFase("idle");
    setProgreso(0);
    setError(null);
  }, []);

  const fallar = useCallback((texto: string, reintentable = true, dudoso = false) => {
    setFase("error");
    setError({ texto, reintentable, dudoso });
    return false;
  }, []);

  /**
   * Sube lo que ya está armado (reintento) o arma primero con `recortada`: una foto o varias (de la
   * galería, p9), una por página del mismo PDF.
   */
  const guardar = useCallback(
    async (recortada?: Blob | readonly Blob[], d?: DatosFotoPdf): Promise<boolean> => {
      setError(null);
      const fotos =
        recortada === undefined ? [] : Array.isArray(recortada) ? recortada : [recortada];
      if (fotos.length) {
        pdf.current = null;
        preparada.current = null;
        subido.current = false;
        datos.current = d ?? datos.current;
        setFase("preparando");
        try {
          const jpegs = await Promise.all(
            fotos.map((f) => comprimirFoto(f as Blob, { ladoMaximo: 1600, calidad: 0.72 })),
          );
          const { pdfDeJpegs } = await import("@/lib/archivos/pdf-fotos");
          const paginasPdf = await Promise.all(
            jpegs.map(async (j) => ({ bytes: new Uint8Array(await j.arrayBuffer()) })),
          );
          paginas.current = paginasPdf.length;
          pdf.current = new Blob([pdfDeJpegs(paginasPdf) as BlobPart], {
            type: "application/pdf",
          });
        } catch {
          return fallar("No se pudo preparar la foto. Tómala de nuevo. (ref.: foto · pdf)", false);
        }
      }
      const archivo = pdf.current;
      const meta = datos.current;
      if (!archivo || !meta) return fallar("No hay foto que guardar. (ref.: foto · vacía)", false);
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return fallar(
          "Sin conexión. La foto se conserva: toca Reintentar cuando vuelva la señal. (ref.: subida · red)",
        );
      }
      setFase("subiendo");
      const soltar = protegerSubida();
      try {
        if (!preparada.current) {
          const r = await prepararAdjuntoAccion(meta.estanciaId ?? estanciaId, {
            tipo: "documento",
            mime: "application/pdf",
            bytes: archivo.size,
            titulo: meta.titulo,
            paginas: paginas.current,
            pendienteId: meta.pendienteId,
            bateriaId: meta.bateriaId,
          });
          if (!r.ok) {
            const conRef = /\(ref\.:/.test(r.error) ? r.error : `${r.error} (ref.: reserva)`;
            return fallar(conRef, !r.cuota && !r.sesionVencida);
          }
          preparada.current = r.valor;
        }
        if (!subido.current) {
          await subirConProgreso(
            preparada.current.urlFirmada,
            archivo,
            "application/pdf",
            setProgreso,
          );
          subido.current = true;
        }
        const c = await confirmarAdjuntoAccion(preparada.current.archivoId).catch(noSabemos);
        if (!c.ok) {
          if ("codigo" in c)
            return fallar(`${CONFIRMACION_PERDIDA} (ref.: confirmacion · red)`, true, true);
          const conRef = /\(ref\.:/.test(c.error) ? c.error : `${c.error} (ref.: confirmacion)`;
          return fallar(conRef, !c.sesionVencida);
        }
        subidoEn.current = c.valor.subidoEn;
        setFase("listo");
        return true;
      } catch (e) {
        const estado = e instanceof Error ? /\d{3}/.exec(e.message)?.[0] : undefined;
        return fallar(
          e instanceof SubidaInterrumpida || (typeof navigator !== "undefined" && !navigator.onLine)
            ? "Se interrumpió la subida. La foto se conserva: toca Reintentar. (ref.: subida · red)"
            : `No se pudo subir la foto. Toca Reintentar. (ref.: subida · ${estado ?? "?"})`,
        );
      } finally {
        soltar();
      }
    },
    [estanciaId, fallar],
  );

  /** El archivo de la última que se guardó, para poder deshacerla. */
  const archivoGuardado = useCallback(() => preparada.current?.archivoId ?? null, []);

  /** Cuándo quedó guardada, con el reloj de la base. */
  const guardadoEn = useCallback(() => subidoEn.current, []);

  return { fase, progreso, error, guardar, reiniciar, archivoGuardado, guardadoEn };
}
