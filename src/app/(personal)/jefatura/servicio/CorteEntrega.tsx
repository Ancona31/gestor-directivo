"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { HORA_CORTE_ENTREGA_FABRICA, HORAS_CORTE_ENTREGA } from "@/lib/dominio/tablero";
import { useCambios } from "../_componentes/useCambios";
import { corteEntregaAccion } from "./acciones-entrega";

const texto = (h: string) =>
  h === "19:00" ? "Todo el relevo (hasta las 19:00)" : `Hasta las ${h}`;

/**
 * Hora de corte de la entrega de guardia (0219, decisión del dueño): la guardia saliente cierra la
 * entrega de las 07:00 hasta esta hora; después el tablero y Hoy la muestran «No se entregó». Un
 * toque, con aviso y Deshacer.
 */
export function CorteEntrega({ hora = HORA_CORTE_ENTREGA_FABRICA }: { hora?: string }) {
  const { guardar, ocupado, avisos } = useCambios();
  return (
    <div className="flex flex-col">
      {avisos}
      <Lista
        titulo="Entrega de guardia"
        pie="La guardia que sale cierra la entrega de las 07:00 hasta esta hora. Después ya no se puede y se ve «No se entregó»."
      >
        {[...new Set<string>([...HORAS_CORTE_ENTREGA, hora])].sort().map((h) => (
          <FilaLista
            key={h}
            titulo={texto(h)}
            detalle={h === HORA_CORTE_ENTREGA_FABRICA ? "De fábrica" : undefined}
            seleccionada={hora === h}
            deshabilitada={ocupado}
            chevron={false}
            onClick={() =>
              hora !== h &&
              guardar(
                () => corteEntregaAccion(h),
                () => ({
                  mensaje: `Entrega de guardia: ${texto(h).toLowerCase()}.`,
                  deshacer: () => corteEntregaAccion(hora),
                }),
              )
            }
          />
        ))}
      </Lista>
    </div>
  );
}
