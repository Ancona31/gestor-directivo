"use client";

import { useId } from "react";
import { clases } from "@/componentes/ui";
import { FECHA } from "./AutorizarResidente";

/** «Rota del … al …»: el primer y el último día de una rotación, y lo que no cuadra. */
export function CamposPeriodo({
  inicio,
  fin,
  hoy,
  problema,
  ocupado,
  alInicio,
  alFin,
}: {
  inicio: string;
  fin: string;
  hoy: string;
  problema: string | null;
  ocupado: boolean;
  alInicio: (dia: string) => void;
  alFin: (dia: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <span className="flex min-w-0 flex-col gap-1">
        <label htmlFor={`${id}-inicio`} className="text-pie text-texto-secundario">
          Rota del
        </label>
        <input
          id={`${id}-inicio`}
          type="date"
          value={inicio}
          disabled={ocupado}
          aria-describedby={`${id}-problema`}
          onChange={(e) => alInicio(e.target.value)}
          className={clases(FECHA, "w-full min-w-0")}
        />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <label htmlFor={`${id}-fin`} className="text-pie text-texto-secundario">
          al
        </label>
        <input
          id={`${id}-fin`}
          type="date"
          aria-label="Último día de su rotación"
          value={fin}
          min={inicio > hoy ? inicio : hoy}
          disabled={ocupado}
          aria-invalid={problema !== null}
          aria-describedby={`${id}-problema`}
          onChange={(e) => alFin(e.target.value)}
          className={clases(FECHA, "w-full min-w-0")}
        />
      </span>
      <span
        id={`${id}-problema`}
        role="status"
        className="col-span-2 text-pie text-rojo-texto empty:hidden"
      >
        {problema}
      </span>
    </div>
  );
}
