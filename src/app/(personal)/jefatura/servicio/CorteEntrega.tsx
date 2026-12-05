"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { HORA_CORTE_ENTREGA_FABRICA, HORAS_CORTE_ENTREGA } from "@/lib/dominio/tablero";
import { useCambios } from "../_componentes/useCambios";
import { corteEntregaAccion } from "./acciones-entrega";

const texto = (h: string) => `Hasta las ${h}`;

/**
 * Hora de corte de la entrega de guardia (0219, decisión del dueño; 0592): hasta esta hora la
 * entrega de las 07:00 es a tiempo; después la guardia todavía la entrega, como tardía, hasta las
 * 07:00 siguientes, y sigue en rojo para todos mientras tanto. Un toque, con aviso y Deshacer.
 */
export function CorteEntrega({ hora = HORA_CORTE_ENTREGA_FABRICA }: { hora?: string }) {
  const { guardar, ocupado, avisos } = useCambios();
  return (
    <div className="flex flex-col">
      {avisos}
      <Lista
        titulo="Entrega de guardia"
        pie="La entrega de las 07:00 es a tiempo hasta esta hora. Después la guardia todavía la entrega hasta las 07:00 siguientes, como tardía, y cuenta como entrega no hecha."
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
