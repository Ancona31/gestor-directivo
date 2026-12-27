"use client";

import {
  createContext,
  startTransition,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { ContextoJefatura } from "@/componentes/ui";
import type { VentanaEntrega } from "@/lib/dominio/entrega";
import type { PersonaMarco } from "./persona";

/** Lo que las barras del layout saben por las pantallas. */
export interface LoAnunciado {
  persona: PersonaMarco;
  servicio?: string | null;
  fecha?: ReactNode;
  contador?: ReactNode;
  cuentas?: Partial<Record<string, ReactNode>>;
  /** La ventana de la entrega de guardia, con la hora en que se leyó: solo la trae el layout. */
  entrega?: { ventana: VentanaEntrega | null; leida: string };
}

interface Estado {
  anunciado: LoAnunciado | null;
  /** Pantallas con marco a la vista (Next oculta las demás y su efecto se va). */
  conMarco: number;
  /** Pantallas que fallaron y ocupan todo: sin barras. */
  sinMarco: number;
}

const VACIO: Estado = { anunciado: null, conMarco: 0, sinMarco: 0 };

/** Lo que se sabe del marco, fuera del estado de React. */
function crearAlmacen() {
  let estado = VACIO;
  const oyentes = new Set<() => void>();
  const poner = (nuevo: Estado) => {
    estado = nuevo;
    oyentes.forEach((o) => o());
  };
  return {
    leer: () => estado,
    esJefe: () => estado.anunciado?.persona.esJefe ?? null,
    suscribir: (o: () => void) => {
      oyentes.add(o);
      return () => void oyentes.delete(o);
    },
    anunciar: (x: LoAnunciado) => {
      // Lo que esta pantalla no trae se queda como estaba, solo si es de la misma persona.
      const antes = estado.anunciado?.persona.id === x.persona.id ? estado.anunciado : null;
      poner({
        ...estado,
        anunciado: {
          persona: x.persona,
          servicio: x.servicio ?? antes?.servicio,
          fecha: x.fecha || antes?.fecha,
          contador: x.contador ?? antes?.contador,
          cuentas: x.cuentas ?? antes?.cuentas,
        },
      });
    },
    contar: (que: "conMarco" | "sinMarco") => {
      poner({ ...estado, [que]: estado[que] + 1 });
      return () => poner({ ...estado, [que]: estado[que] - 1 });
    },
  };
}

const ContextoAlmacen = createContext<ReturnType<typeof crearAlmacen> | null>(null);

/**
 * En el layout del personal, alrededor de las pantallas y de sus barras. Quién mira se sabe una vez
 * y se queda al cambiar de pantalla; vive solo en la memoria, y salir o cambiar de persona es
 * siempre carga completa (lib/navegacion/pestana.ts): lo de la anterior no llega a la siguiente.
 *
 * El contexto da siempre el mismo almacén y nunca cambia de valor: si cambiara mientras una pantalla
 * todavía llega del servidor, React la tiraría para armarla otra vez (con lo ya escrito en ella).
 */
export function ProveedorDeBarras({ children }: { children: ReactNode }) {
  const [almacen] = useState(crearAlmacen);
  return (
    <ContextoAlmacen.Provider value={almacen}>
      <ContextoJefatura.Provider value={almacen}>{children}</ContextoJefatura.Provider>
    </ContextoAlmacen.Provider>
  );
}

/** Lo vigente, para las barras. Empieza vacío, como lo pintó el servidor, y se pone al montar. */
export function useEstadoDelMarco(): Estado {
  const almacen = useContext(ContextoAlmacen);
  const [estado, setEstado] = useState(VACIO);
  useLayoutEffect(() => {
    if (!almacen) return;
    // Con la misma prisa de quien avisa: lo que llega en una transición no enseña esperas.
    const poner = () => setEstado(almacen.leer());
    poner();
    return almacen.suscribir(poner);
  }, [almacen]);
  return estado;
}

/** Le dice a las barras quién mira y sus números. Sin persona (la pantalla carga), no cambia nada. */
export function useAnunciar(x: LoAnunciado | null) {
  const almacen = useContext(ContextoAlmacen);
  const { persona, servicio, fecha, contador, cuentas } = x ?? {};
  useLayoutEffect(() => {
    if (!almacen || !persona) return;
    const decir = () => almacen.anunciar({ persona, servicio, fecha, contador, cuentas });
    // Ya se sabía quién es: los números nuevos entran cuando llegan, sin borrar los que hay.
    if (almacen.leer().anunciado) startTransition(decir);
    else decir();
  }, [almacen, persona, servicio, fecha, contador, cuentas]);
}

/** Lo monta cada pantalla con marco (MarcoBloques). */
export function AnunciaMarco(x: LoAnunciado) {
  const almacen = useContext(ContextoAlmacen);
  useLayoutEffect(() => almacen?.contar("conMarco"), [almacen]);
  useAnunciar(x);
  return null;
}

/** Una pantalla que falló ocupa todo: sin barras mientras se ve. */
export function useSinMarco() {
  const almacen = useContext(ContextoAlmacen);
  useLayoutEffect(() => almacen?.contar("sinMarco"), [almacen]);
}
