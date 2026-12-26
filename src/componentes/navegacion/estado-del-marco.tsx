"use client";

import {
  createContext,
  startTransition,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ContextoJefatura } from "@/componentes/ui";
import type { PersonaMarco } from "./persona";

/** Lo que las barras del layout saben por las pantallas. */
export interface LoAnunciado {
  persona: PersonaMarco;
  servicio?: string | null;
  fecha?: ReactNode;
  contador?: ReactNode;
  cuentas?: Partial<Record<string, ReactNode>>;
}

interface Estado {
  anunciado: LoAnunciado | null;
  /** Pantallas con marco a la vista (Next oculta las demás y su efecto se va). */
  conMarco: number;
  /** Pantallas que fallaron y ocupan todo: sin barras. */
  sinMarco: number;
}

const ContextoEstado = createContext<Estado>({ anunciado: null, conMarco: 0, sinMarco: 0 });
const ContextoAvisar = createContext<{
  anunciar: (x: LoAnunciado) => void;
  contar: (que: "conMarco" | "sinMarco") => () => void;
} | null>(null);

/**
 * En el layout del personal, alrededor de las pantallas y de sus barras. Quién mira se sabe una vez
 * y se queda al cambiar de pantalla; vive solo en la memoria de React, y salir o cambiar de persona
 * es siempre carga completa (lib/navegacion/pestana.ts): lo de la anterior no llega a la siguiente.
 */
export function ProveedorDeBarras({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ anunciado: null, conMarco: 0, sinMarco: 0 });
  const avisar = useMemo(
    () => ({
      anunciar: (x: LoAnunciado) =>
        setEstado((e) => {
          // Lo que esta pantalla no trae se queda como estaba, solo si es de la misma persona.
          const antes = e.anunciado?.persona.id === x.persona.id ? e.anunciado : null;
          return {
            ...e,
            anunciado: {
              persona: x.persona,
              servicio: x.servicio ?? antes?.servicio,
              fecha: x.fecha || antes?.fecha,
              contador: x.contador ?? antes?.contador,
              cuentas: x.cuentas ?? antes?.cuentas,
            },
          };
        }),
      contar: (que: "conMarco" | "sinMarco") => {
        setEstado((e) => ({ ...e, [que]: e[que] + 1 }));
        return () => setEstado((e) => ({ ...e, [que]: e[que] - 1 }));
      },
    }),
    [],
  );
  return (
    <ContextoAvisar.Provider value={avisar}>
      <ContextoEstado.Provider value={estado}>
        <ContextoJefatura.Provider value={estado.anunciado?.persona.esJefe ?? null}>
          {children}
        </ContextoJefatura.Provider>
      </ContextoEstado.Provider>
    </ContextoAvisar.Provider>
  );
}

export const useEstadoDelMarco = () => useContext(ContextoEstado);

/** Le dice a las barras quién mira y sus números. Sin persona (la pantalla carga), no cambia nada. */
export function useAnunciar(x: LoAnunciado | null) {
  const avisar = useContext(ContextoAvisar);
  const conocida = useContext(ContextoEstado).anunciado !== null;
  const { persona, servicio, fecha, contador, cuentas } = x ?? {};
  useLayoutEffect(() => {
    if (!avisar || !persona) return;
    const decir = () => avisar.anunciar({ persona, servicio, fecha, contador, cuentas });
    // Ya se sabía quién es: los números nuevos entran cuando llegan, sin borrar los que hay.
    if (conocida) startTransition(decir);
    else decir();
    // Solo cuando la pantalla trae algo nuevo; no al enterarse de quién es.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisar, persona, servicio, fecha, contador, cuentas]);
}

/** Lo monta cada pantalla con marco (MarcoBloques). */
export function AnunciaMarco(x: LoAnunciado) {
  const avisar = useContext(ContextoAvisar);
  useLayoutEffect(() => avisar?.contar("conMarco"), [avisar]);
  useAnunciar(x);
  return null;
}

/** Una pantalla que falló ocupa todo: sin barras mientras se ve. */
export function useSinMarco() {
  const avisar = useContext(ContextoAvisar);
  useLayoutEffect(() => avisar?.contar("sinMarco"), [avisar]);
}
