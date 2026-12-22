"use client";

import { Icono } from "@/componentes/ui";
import type { PrestamoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { useMiServicio } from "./contexto";

/**
 * Ranura de S4 en el calendario: un espacio (o el turno) que el dueño prestó a la mesa. S1 lo pinta
 * en lectura («Prestado · libre en la mesa» / «Prestado a otro servicio») y, al tocarlo, abre la hoja
 * «prestado» (`prestamos/FichaPrestado`, de S4, con «Recuperar»).
 */
export function RanuraPrestado({
  prestamo: k,
  grande,
  lugar,
}: {
  prestamo: PrestamoMs;
  grande: boolean;
  lugar: string;
}) {
  const m = useMiServicio();
  const titulo = k.tomado ? "Prestado · tomado" : "Prestado";
  const sub = k.tomado
    ? `${k.tomado.cirugia.paciente.iniciales}${k.tomado.cirugia.complemento ? ` · ${k.tomado.cirugia.complemento}` : ""}`
    : "Libre en la mesa";
  const pista = k.tomado
    ? "Prestado: ya lo apartó otro servicio (en lectura)"
    : "Prestado: está libre en la mesa de la colegiada";
  return (
    <button
      type="button"
      className="ms-bl"
      data-prestado={k.tomado ? "tomado" : "libre"}
      data-ms-prestado={k.id}
      data-ms-soltar={
        m.destinos ? `espacio|${k.salaId}|${k.fecha}|${k.turno}|${k.espacio}` : undefined
      }
      data-ms-destino={m.destinos ? "no" : undefined}
      data-grande={grande || undefined}
      aria-label={`${lugar}: ${pista}`}
      data-mesa-pista={pista}
      onClick={() => m.abrir({ tipo: "prestado", prestamoId: k.id })}
    >
      <span className="ms-bl-pr">
        <small>{titulo}</small>
        <b>{sub}</b>
      </span>
      <Icono nombre={k.tomado ? "candado" : "flecha-derecha"} tamano={13} />
    </button>
  );
}
