"use client";

/**
 * Sube las fotos del estudio de imagen (1129) a su pendiente, cada una con su vista, y al final
 * decide el pendiente (lo cierra con las fotos). Mismo camino que «Agregar estudio» (reserva →
 * subida directa a Storage con URL firmada → confirmación; acciones-adjuntos.ts), una foto tras
 * otra.
 *
 * Nada se pierde en silencio: lo ya hecho de cada foto (reserva, subida, confirmación) se conserva
 * y «Reintentar» sigue desde donde quedó, sin duplicar. Las fotos viven solo en memoria: nunca en
 * el almacenamiento del navegador.
 */
import { useCallback, useRef, useState } from "react";
import {
  confirmarAdjuntoAccion,
  prepararAdjuntoAccion,
} from "@/app/(personal)/_piso/acciones-adjuntos";
import { noSabemos } from "@/lib/navegacion/acciones";
import { protegerSubida } from "@/lib/navegacion/proteger-subida";
import { SubidaInterrumpida, subirConProgreso } from "@/app/(personal)/_piso/subida";
import type { FotoTomada } from "./RanurasDeEstudio";
import { CONFIRMACION_PERDIDA } from "./useFotoComoPdf";

export type FaseFotosEstudio = "idle" | "subiendo" | "listo" | "error";

interface Avance {
  archivoId?: string;
  urlFirmada?: string;
  subida?: boolean;
  confirmada?: boolean;
}

/** Las fotos ya guardadas de este envío y la clave de su cierre (1406). */
export interface GuardadoDeFotos {
  archivos: string[];
  clave: string;
}

const confirmados = (m: ReadonlyMap<string, Avance>) =>
  [...m.values()].flatMap((a) => (a.confirmada ? [a.archivoId!] : []));

export function useFotosDeEstudio({
  refrescar = true,
}: {
  /**
   * Refrescar la ruta al confirmar cada foto (por omisión, sí). El cierre de la cirugía no: su
   * ruta ya cerrada mostraría «Cerrada» en lugar de la pantalla final del cierre.
   */
  refrescar?: boolean;
} = {}) {
  const [fase, setFase] = useState<FaseFotosEstudio>("idle");
  const [progreso, setProgreso] = useState(0);
  const [error, setError] = useState<{ texto: string; reintentable: boolean } | null>(null);
  /** Por foto (su clave) y pendiente: lo ya hecho. */
  const avance = useRef(new Map<string, Avance>());
  /** El cierre de estas fotos: reintentarlo va con la misma clave mientras sean las mismas. */
  const cierre = useRef<GuardadoDeFotos | null>(null);
  /** Cuándo quedó guardada la última, con el reloj de la base. */
  const subidoEn = useRef<string | null>(null);
  /** El último error, para quien lo necesita en cuanto `subir` responde (el estado llega después). */
  const ultimo = useRef<{ texto: string; reintentable: boolean } | null>(null);

  const fallar = useCallback((texto: string, reintentable = true) => {
    setFase("error");
    ultimo.current = { texto, reintentable };
    setError(ultimo.current);
    return false;
  }, []);

  /**
   * Sube las que falten y, con todas confirmadas, llama a `cerrar` (decidir el pendiente). Devuelve
   * true si todo quedó; si no, `error` dice por qué y se puede volver a llamar.
   */
  const subir = useCallback(
    async (
      destino: { estanciaId: string; pendienteId: string },
      fotos: readonly FotoTomada[],
      cerrar: (guardado: GuardadoDeFotos) => Promise<{ ok: true } | { ok: false; error: string }>,
    ): Promise<boolean> => {
      setError(null);
      ultimo.current = null;
      if (fotos.length === 0) return fallar("No hay fotos que guardar.", false);
      if (typeof navigator !== "undefined" && !navigator.onLine)
        return fallar(
          "Sin conexión. Las fotos se conservan: toca Reintentar cuando vuelva la señal. (ref.: subida · red)",
        );
      setFase("subiendo");
      setProgreso(0);
      const soltar = protegerSubida();
      try {
        let i = 0;
        for (const f of fotos) {
          const k = `${destino.pendienteId}:${f.clave}`;
          const a = avance.current.get(k) ?? {};
          avance.current.set(k, a);
          try {
            if (!a.archivoId || !a.urlFirmada) {
              const r = await prepararAdjuntoAccion(destino.estanciaId, {
                tipo: "estudio",
                mime: "image/jpeg",
                bytes: f.blob.size,
                modalidad: f.modalidad,
                pendienteId: destino.pendienteId,
                vista: f.vista,
              });
              if (!r.ok) {
                const conRef = /\(ref\.:/.test(r.error) ? r.error : `${r.error} (ref.: reserva)`;
                return fallar(conRef, !r.cuota && !r.sesionVencida);
              }
              a.archivoId = r.valor.archivoId;
              a.urlFirmada = r.valor.urlFirmada;
            }
            if (!a.subida) {
              await subirConProgreso(a.urlFirmada, f.blob, "image/jpeg", (p) =>
                setProgreso((i + p) / fotos.length),
              );
              a.subida = true;
            }
            if (!a.confirmada) {
              const c = await confirmarAdjuntoAccion(a.archivoId, refrescar).catch(noSabemos);
              if (!c.ok) {
                if ("codigo" in c)
                  return fallar(`${CONFIRMACION_PERDIDA} (ref.: confirmacion · red)`);
                const conRef = /\(ref\.:/.test(c.error)
                  ? c.error
                  : `${c.error} (ref.: confirmacion)`;
                return fallar(conRef, !c.sesionVencida);
              }
              a.confirmada = true;
              subidoEn.current = c.valor.subidoEn;
            }
          } catch (e) {
            const estado = e instanceof Error ? /\d{3}/.exec(e.message)?.[0] : undefined;
            return fallar(
              e instanceof SubidaInterrumpida ||
                (typeof navigator !== "undefined" && !navigator.onLine)
                ? "Se interrumpió la subida. Las fotos se conservan: toca Reintentar. (ref.: subida · red)"
                : `No se pudo subir la foto. Toca Reintentar. (ref.: subida · ${estado ?? "?"})`,
            );
          }
          i += 1;
          setProgreso(i / fotos.length);
        }
        try {
          const archivos = confirmados(avance.current);
          if (cierre.current?.archivos.join() !== archivos.join())
            cierre.current = { archivos, clave: crypto.randomUUID() };
          const r = await cerrar(cierre.current);
          if (!r.ok) return fallar(`${r.error} (ref.: estudio · cierre)`);
        } catch {
          return fallar("No hubo respuesta del servidor. Toca Reintentar. (ref.: estudio · red)");
        }
        setFase("listo");
        return true;
      } finally {
        soltar();
      }
    },
    [fallar, refrescar],
  );

  const reiniciar = useCallback(() => {
    avance.current.clear();
    cierre.current = null;
    setFase("idle");
    setProgreso(0);
    setError(null);
  }, []);

  const ultimoError = useCallback(() => ultimo.current, []);

  const guardadoEn = useCallback(() => subidoEn.current, []);

  return { fase, progreso, error, subir, reiniciar, ultimoError, guardadoEn };
}
