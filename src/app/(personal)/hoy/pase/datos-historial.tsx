"use client";

/**
 * Lectura del historial del internamiento del paciente a la vista (p16). Una sola lectura por
 * paciente sirve a sus tres usos: «Hecho desde el último pase» (Pendientes), «Resultados» y el
 * «Historial». Se pide solo del paciente actual; lo leído se guarda mientras el pase está abierto
 * (al volver a una cama ya vista se pinta al instante) y se vuelve a pedir cuando ESE paciente
 * cambia (en vivo), se guarda una foto o cambian sus pendientes abiertos. Mientras llega la lectura
 * nueva, se queda la anterior.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { versionDe } from "@/lib/en-vivo/aplicador";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import type { DatosHistorialPase } from "@/lib/dominio/pase/historial";
import { usePiso } from "../../_piso/contexto";
import { useEnVivoDelPiso } from "../../_piso/EnVivo";
import { leerHistorialDelPaseAccion } from "./acciones";

interface EstadoLectura {
  datos: DatosHistorialPase | null;
  error: string | null;
  cargando: boolean;
}

interface Lectura {
  datos: DatosHistorialPase | null;
  error: string | null;
  /** La versión que respondió (si no es la vigente, hay una lectura en camino). */
  version: string;
}

const Contexto = createContext<{
  lecturas: ReadonlyMap<string, Lectura>;
  vigente: { id: string | null; version: string };
  releer: (id: string) => void;
}>({ lecturas: new Map(), vigente: { id: null, version: "" }, releer: () => {} });

export function ProveedorHistorialPase({
  estanciaId,
  firma,
  children,
}: {
  /** El paciente a la vista (null al final del pase). */
  estanciaId: string | null;
  /** Cambia cuando cambian sus pendientes abiertos. */
  firma: string;
  children: ReactNode;
}) {
  const piso = usePiso();
  const { versiones } = useEnVivoDelPiso();
  const [lecturas, setLecturas] = useState<ReadonlyMap<string, Lectura>>(() => new Map());
  const pedidas = useRef(new Map<string, string>());
  const [vuelta, setVuelta] = useState(0);
  const version = estanciaId
    ? `${versionDe(versiones, estanciaId)}:${piso.versionFotos}:${firma}:${vuelta}`
    : "";
  useEffect(() => {
    if (!estanciaId) return;
    const id = estanciaId;
    if (pedidas.current.get(id) === version) return;
    pedidas.current.set(id, version);
    void leerHistorialDelPaseAccion(id)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (pedidas.current.get(id) !== version) return;
        setLecturas((m) =>
          new Map(m).set(
            id,
            r?.ok
              ? { datos: r.valor, error: null, version }
              : {
                  datos: m.get(id)?.datos ?? null,
                  error: r?.error ?? "No hubo respuesta del servidor. Revisa la conexión.",
                  version,
                },
          ),
        );
        if (!r?.ok) pedidas.current.delete(id);
      });
  }, [estanciaId, version]);
  const releer = (id: string) => {
    pedidas.current.delete(id);
    setVuelta((v) => v + 1);
  };
  return (
    <Contexto.Provider value={{ lecturas, vigente: { id: estanciaId, version }, releer }}>
      {children}
    </Contexto.Provider>
  );
}

/** El historial leído de un paciente (vacío y «cargando» si aún no llega). */
export function useHistorialPase(estanciaId: string): EstadoLectura & { releer: () => void } {
  const { lecturas, vigente, releer } = useContext(Contexto);
  const l = lecturas.get(estanciaId);
  return {
    datos: l?.datos ?? null,
    error: l?.error ?? null,
    cargando: !l || (vigente.id === estanciaId && l.version !== vigente.version && !l.error),
    releer: () => releer(estanciaId),
  };
}
