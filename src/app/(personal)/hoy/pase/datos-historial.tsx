"use client";

/**
 * Lecturas del internamiento del paciente a la vista (p16). Una lectura por paciente sirve a
 * «Hecho desde el último pase» (Pendientes) y a «Resultados»; el «Historial» completo se lee aparte,
 * por páginas (1001, `app.historial_de_estancia`): la primera al llegar a la cama y las siguientes
 * al desplazarse («cargar más»). Se pide solo del paciente actual; lo leído se guarda mientras el pase está abierto
 * (al volver a una cama ya vista se pinta al instante) y se vuelve a pedir cuando ESE paciente
 * cambia (en vivo), se guarda una foto o cambian sus pendientes abiertos. Mientras llega la lectura
 * nueva, se queda la anterior.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { versionDe } from "@/lib/en-vivo/aplicador";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  unirPaginas,
  type DatosHistorialPase,
  type EntradaCruda,
  type PaginaHistorial,
} from "@/lib/dominio/pase/historial";
import { usePiso } from "../../_piso/contexto";
import { useEnVivoDelPiso } from "../../_piso/EnVivo";
import { leerAparte } from "@/lib/navegacion/fila";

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

/** El historial completo cargado hasta ahora (1001). */
export interface HistorialCargado {
  entradas: EntradaCruda[];
  /** Hay más páginas: el `antes` de la que sigue. */
  siguiente: string | null;
  meta: Omit<PaginaHistorial, "entradas" | "siguiente"> | null;
  error: string | null;
  /** Una página siguiente en camino. */
  cargandoMas: boolean;
  version: string;
}

const Contexto = createContext<{
  lecturas: ReadonlyMap<string, Lectura>;
  historiales: ReadonlyMap<string, HistorialCargado>;
  vigente: { id: string | null; version: string };
  releer: (id: string) => void;
  cargarMas: (id: string) => void;
}>({
  lecturas: new Map(),
  historiales: new Map(),
  vigente: { id: null, version: "" },
  releer: () => {},
  cargarMas: () => {},
});

const SIN_RESPUESTA = "No hubo respuesta del servidor. Revisa la conexión.";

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
  const [historiales, setHistoriales] = useState<ReadonlyMap<string, HistorialCargado>>(
    () => new Map(),
  );
  const pedidas = useRef(new Map<string, string>());
  const pedidasHistorial = useRef(new Map<string, string>());
  const masEnCamino = useRef(new Set<string>());
  const [vuelta, setVuelta] = useState(0);
  const version = estanciaId
    ? `${versionDe(versiones, estanciaId)}:${piso.versionFotos}:${firma}:${vuelta}`
    : "";
  useEffect(() => {
    if (!estanciaId) return;
    const id = estanciaId;
    if (pedidas.current.get(id) === version) return;
    pedidas.current.set(id, version);
    void leerAparte("historialDelPase", { estanciaId: id })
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
  // La primera página del historial completo: al llegar y cuando el paciente cambia. Lo más viejo
  // que ya se había cargado se queda (unirPaginas).
  useEffect(() => {
    if (!estanciaId) return;
    const id = estanciaId;
    if (pedidasHistorial.current.get(id) === version) return;
    pedidasHistorial.current.set(id, version);
    void leerAparte("paginaDelHistorial", { estanciaId: id, antes: null })
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (pedidasHistorial.current.get(id) !== version) return;
        setHistoriales((m) => {
          const previo = m.get(id);
          if (!r?.ok)
            return new Map(m).set(id, {
              entradas: previo?.entradas ?? [],
              siguiente: previo?.siguiente ?? null,
              meta: previo?.meta ?? null,
              error: r?.error ?? SIN_RESPUESTA,
              cargandoMas: false,
              version,
            });
          const { entradas, siguiente, ...meta } = r.valor;
          const unidas = unirPaginas(previo?.entradas ?? [], entradas, { primera: true });
          // Si ya se había cargado más allá de esta página, se sigue desde donde iba.
          const masViejas = unidas.length > entradas.length;
          return new Map(m).set(id, {
            entradas: unidas,
            siguiente: masViejas ? (previo?.siguiente ?? null) : siguiente,
            meta,
            error: null,
            cargandoMas: false,
            version,
          });
        });
        if (!r?.ok) pedidasHistorial.current.delete(id);
      });
  }, [estanciaId, version]);
  const releer = (id: string) => {
    pedidas.current.delete(id);
    pedidasHistorial.current.delete(id);
    setVuelta((v) => v + 1);
  };
  const cargarMas = (id: string) => {
    const h = historiales.get(id);
    if (!h?.siguiente || masEnCamino.current.has(id)) return;
    const antes = h.siguiente;
    masEnCamino.current.add(id);
    setHistoriales((m) => {
      const x = m.get(id);
      return x ? new Map(m).set(id, { ...x, cargandoMas: true }) : m;
    });
    void leerAparte("paginaDelHistorial", { estanciaId: id, antes })
      .catch(fallaDeAccionCallada)
      .then((r) => {
        masEnCamino.current.delete(id);
        setHistoriales((m) => {
          const x = m.get(id);
          // Una relectura de la primera página llegó en medio y ya cambió el corte: se descarta.
          if (!x || x.siguiente !== antes)
            return x ? new Map(m).set(id, { ...x, cargandoMas: false }) : m;
          if (!r?.ok)
            return new Map(m).set(id, {
              ...x,
              cargandoMas: false,
              error: r?.error ?? SIN_RESPUESTA,
            });
          return new Map(m).set(id, {
            ...x,
            entradas: unirPaginas(x.entradas, r.valor.entradas, { primera: false }),
            siguiente: r.valor.siguiente,
            error: null,
            cargandoMas: false,
          });
        });
      });
  };
  return (
    <Contexto.Provider
      value={{
        lecturas,
        historiales,
        vigente: { id: estanciaId, version },
        releer,
        cargarMas,
      }}
    >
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

/** El historial completo de un paciente (1001), por páginas: lo cargado y cómo pedir más. */
export function useHistorialCompleto(estanciaId: string): {
  historial: HistorialCargado | null;
  cargando: boolean;
  releer: () => void;
  cargarMas: () => void;
} {
  const { historiales, vigente, releer, cargarMas } = useContext(Contexto);
  const h = historiales.get(estanciaId) ?? null;
  return {
    historial: h,
    cargando: !h || (vigente.id === estanciaId && h.version !== vigente.version && !h.error),
    releer: () => releer(estanciaId),
    cargarMas: () => cargarMas(estanciaId),
  };
}
