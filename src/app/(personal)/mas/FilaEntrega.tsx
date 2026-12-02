"use client";

import { FilaLista } from "@/componentes/ui";
import { useEntregaAbierta } from "@/componentes/navegacion/ventana-entrega";

/**
 * «Entrega de guardia» en «Más»: solo de las 05:00 a la hora de corte del servicio (ronda del 2
 * dic, punto 3); fuera de eso no se ve. La ventana la pide una vez y la guarda en memoria.
 */
export function FilaEntrega() {
  const abierta = useEntregaAbierta();
  if (!abierta) return null;
  return (
    <FilaLista
      href="/hoy/entrega"
      transicion="presentar"
      icono="portapapeles"
      colorIcono="indigo"
      titulo="Entrega de guardia"
    />
  );
}
