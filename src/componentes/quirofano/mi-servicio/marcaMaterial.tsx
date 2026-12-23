import type { ReactNode } from "react";
import { MarcaFaltaUsado, MarcaMaterial, textoDeMarca } from "@/componentes/material";
import type { CirugiaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

/**
 * La marca del material de una cirugía en su bloque: su estado mientras está programada; ya operada,
 * solo si falta anotar lo que se usó. null: no lleva.
 */
export function marcaMaterial(
  c: Pick<CirugiaMs, "estadoChip" | "materialPedido">,
  faltaUsado: boolean,
  tamano = 16,
): { texto: string; nodo: ReactNode } | null {
  if (faltaUsado)
    return { texto: "Falta material usado", nodo: <MarcaFaltaUsado tamano={tamano} /> };
  const m = c.materialPedido;
  if (c.estadoChip !== "programada" || !m || m.estado === "no_requiere") return null;
  return { texto: textoDeMarca(m), nodo: <MarcaMaterial {...m} tamano={tamano} /> };
}
