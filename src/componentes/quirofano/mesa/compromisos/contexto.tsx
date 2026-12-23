"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { compromisosPorCirugia, type CompromisoJunta } from "@/lib/dominio/quirofano/mesa/junta";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerCompromisosJuntaAccion } from "@/lib/servidor/quirofano/mesa/junta";

/**
 * Los compromisos de la junta, una sola lectura para toda la mesa (P3). P6 envuelve la mesa con
 * `ProveedorCompromisos` y así la ficha, el chip (contador), los pasos 1 y 4 y la vista Compromisos
 * comparten lo mismo. Sin proveedor, cada pieza los lee por su cuenta (sirve igual, lee más).
 * Se vuelven a leer cuando la mesa se refresca (cambia `lectura.generadoEn`).
 */
export interface EstadoCompromisos {
  cicloId: string | null;
  actuales: CompromisoJunta[];
  pasados: CompromisoJunta[];
  cargado: boolean;
  /** Compromisos por cirugía (programación). */
  porCirugia: Map<string, number>;
  recargar: () => Promise<void>;
}

const Contexto = createContext<EstadoCompromisos | null>(null);
/** Para quien solo lee del proveedor sin pedir nada (el contador del chip). */
export const ContextoCompromisos = Contexto;

function useCarga(activo: boolean, clave: string | null | undefined): EstadoCompromisos {
  const [datos, setDatos] = useState<{
    cicloId: string | null;
    actuales: CompromisoJunta[];
    pasados: CompromisoJunta[];
  } | null>(null);
  const turno = useRef(0);
  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    const r = await leerCompromisosJuntaAccion({}).catch(fallaDeAccionCallada);
    if (mio !== turno.current || !r) return;
    setDatos(r);
  }, []);
  useEffect(() => {
    if (!activo) return;
    const t = setTimeout(() => void recargar(), 0);
    return () => clearTimeout(t);
  }, [activo, clave, recargar]);
  return useMemo(
    () => ({
      cicloId: datos?.cicloId ?? null,
      actuales: datos?.actuales ?? [],
      pasados: datos?.pasados ?? [],
      cargado: datos !== null,
      porCirugia: compromisosPorCirugia(datos?.actuales ?? [], datos?.pasados ?? []),
      recargar,
    }),
    [datos, recargar],
  );
}

export function ProveedorCompromisos({
  lectura,
  children,
}: {
  lectura: Pick<LecturaMesa, "generadoEn" | "rol"> | null;
  children: ReactNode;
}) {
  // Médico de base y residente no leen compromisos (la base lo niega): no se pide.
  const estado = useCarga(!!lectura && lectura.rol !== "lector", lectura?.generadoEn);
  return <Contexto.Provider value={estado}>{children}</Contexto.Provider>;
}

/** Los compromisos: los del proveedor o, sin él, una lectura propia. */
export function useCompromisosMesa(
  lectura?: Pick<LecturaMesa, "generadoEn" | "rol"> | null,
): EstadoCompromisos {
  const delProveedor = useContext(Contexto);
  const propio = useCarga(
    !delProveedor && !!lectura && lectura.rol !== "lector",
    lectura?.generadoEn,
  );
  return delProveedor ?? propio;
}
