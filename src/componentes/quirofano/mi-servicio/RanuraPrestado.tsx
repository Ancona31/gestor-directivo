"use client";

import type { PrestamoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { useMiServicio } from "./contexto";
import { CeldaPrestado } from "./prestamos/CeldaPrestado";

/**
 * Un espacio (o el turno) prestado a la mesa en el calendario de escritorio: `CeldaPrestado` (S4), que
 * al tocarla abre su ficha («Recuperar»). Al arrastrar o colocar algo dice por qué ahí no.
 */
export function RanuraPrestado({ prestamo: k, grande }: { prestamo: PrestamoMs; grande: boolean }) {
  const m = useMiServicio();
  return (
    <div
      className="ms-pr-w"
      data-ms-soltar={
        m.destinos ? `espacio|${k.salaId}|${k.fecha}|${k.turno}|${k.espacio}` : undefined
      }
      data-ms-destino={m.destinos ? "no" : undefined}
    >
      <CeldaPrestado
        prestamo={k}
        tam={grande ? "dia" : "semana"}
        zona={m.zona}
        alTocar={m.copia ? undefined : () => m.abrir({ tipo: "prestado", prestamoId: k.id })}
      />
    </div>
  );
}
