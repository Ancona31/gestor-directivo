"use client";

import { useContext } from "react";
import { clases } from "@/componentes/ui";
import { ContextoCompromisos } from "./contexto";

/**
 * El número de compromisos de una cirugía (maqueta: el circulito abajo a la derecha del chip, y el
 * «2» junto al paciente en la ficha y en el paso 4). Con `n` pinta ese número; si no, lo toma del
 * `ProveedorCompromisos` por `programacionId`. Cero: no pinta nada. Lleva su texto accesible y la
 * pista al pasar el cursor (no es un botón: va dentro del chip, que sí lo es).
 */
export function ContadorCompromisos({
  programacionId,
  n,
  variante = "chip",
  className,
}: {
  programacionId?: string | null;
  n?: number;
  /** chip: circulito sobre el chip de la mesa · lista: cápsula tintada junto al paciente. */
  variante?: "chip" | "lista";
  className?: string;
}) {
  const ctx = useContext(ContextoCompromisos);
  const cuenta = n ?? (programacionId ? (ctx?.porCirugia.get(programacionId) ?? 0) : 0);
  if (!cuenta) return null;
  const texto = `${cuenta} ${cuenta === 1 ? "compromiso" : "compromisos"}`;
  return (
    <span
      role="img"
      aria-label={texto}
      title={texto}
      data-contador-compromisos={cuenta}
      className={clases(
        "inline-grid shrink-0 place-items-center rounded-full font-bold tabular-nums leading-none",
        variante === "chip"
          ? "size-4 bg-superficie text-[10px] text-texto shadow-[0_0_0_1px_var(--mesa-serv,var(--color-separador))]"
          : "h-[18px] min-w-[18px] bg-acento-suave px-1.5 text-[11px] text-acento",
        className,
      )}
    >
      {cuenta}
    </span>
  );
}
