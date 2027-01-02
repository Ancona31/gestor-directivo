"use client";

/**
 * Entre la pantalla del piso que se pone al día por paciente (`por-paciente.ts`) y la hoja del aviso del jefe
 * (`VigiaPrioritarios`), que vive en el marco, fuera de ella:
 *  - La pantalla deja aquí los prioritarios que leyó después que su página, para que la hoja salga sin releerla.
 *  - La hoja le pide lo del servicio, sin ningún renglón, cuando su sondeo ve que algo cambió.
 */
import { useSyncExternalStore } from "react";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";

/** Lo leído después que la página y cómo volver a leerlo: true si ya se ve; null, ni se intenta. */
export interface PantallaConAvisos {
  leidos: LecturaPrioritarios | null;
  releer: () => Promise<boolean> | null;
}

export function crearAvisosDelJefe() {
  let actual: { de: object; p: PantallaConAvisos } | null = null;
  const oyentes = new Set<() => void>();
  const cambiar = (nuevo: typeof actual) => {
    const antes = actual?.p.leidos ?? null;
    actual = nuevo;
    if ((nuevo?.p.leidos ?? null) !== antes) oyentes.forEach((f) => f());
  };
  return {
    poner: (de: object, p: PantallaConAvisos) => cambiar({ de, p }),
    /** Otra pantalla ya puso lo suyo: no se quita. */
    quitar: (de: object) => {
      if (actual?.de === de) cambiar(null);
    },
    leidos: () => actual?.p.leidos ?? null,
    releer: () => actual?.p.releer() ?? null,
    oir(f: () => void) {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
  };
}

export const avisosDelJefe = crearAvisosDelJefe();

/** Los prioritarios leídos después que la página; null: valen los de ella. */
export const useAvisosLeidos = () =>
  useSyncExternalStore(avisosDelJefe.oir, avisosDelJefe.leidos, () => null);
