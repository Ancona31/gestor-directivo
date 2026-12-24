import { clases } from "@/componentes/ui";
import { IndicadorActividad } from "@/componentes/ui/Boton";
import type { PendienteEnCamino } from "./pendientes-en-camino";

/**
 * Un pendiente recién agregado que la base aún no confirma, en su lista. No es un botón: no se
 * palomea, no abre nada y no entra en la cuenta. En su lugar llega el de verdad.
 */
export function RenglonGuardando({
  x,
  className,
  columna,
}: {
  x: PendienteEnCamino;
  className?: string;
  /** Ancho de la columna del indicador, para alinear el texto con los demás renglones. */
  columna: string;
}) {
  return (
    <li
      data-en-camino={x.id}
      className={clases("flex items-center text-texto-secundario", className)}
    >
      <span className={clases("inline-flex shrink-0 items-center justify-center", columna)}>
        <IndicadorActividad className="size-5" />
      </span>
      <span role="status" className="min-w-0 py-1.5">
        <span className="block text-cuerpo leading-tight text-pretty escritorio:text-subencabezado">
          {x.descripcion}
        </span>
        <span className="block text-pie">
          {x.prioritario ? "Guardando · Prioritario" : "Guardando"}
        </span>
      </span>
    </li>
  );
}
