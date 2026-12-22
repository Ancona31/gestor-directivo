"use client";

import type { CirugiaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { NoRealizadaMs } from "./ChipMs";

/** Las suspendidas y canceladas de un turno (hoy y días pasados), atenuadas debajo de sus espacios. */
export function NoRealizadasMs({ cirugias }: { cirugias: CirugiaMs[] }) {
  if (!cirugias.length) return null;
  return (
    <div className="ms-nrs">
      {cirugias.map((c) => (
        <NoRealizadaMs key={c.programacionId} cirugia={c} />
      ))}
    </div>
  );
}
