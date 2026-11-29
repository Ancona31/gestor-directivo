import type { ReactNode } from "react";
import { clases } from "./clases";

export interface PropsBurbuja {
  cantidad: number;
  /** Arriba de este número se muestra "99+". */
  maximo?: number;
  /** Texto accesible, p. ej. "3 pendientes". Por omisión: "N sin atender". */
  etiqueta?: string;
  mostrarCero?: boolean;
  /**
   * rojo: exige acción hoy (presupuesto de rojo, jerarquía visual 29-nov) · acento · neutro:
   * contadores de lista (pendientes por paciente), que no deben gritar.
   */
  tono?: "rojo" | "acento" | "neutro";
  /** Elemento al que se le pone la burbuja encima (botón, ícono). */
  children?: ReactNode;
  className?: string;
}

/**
 * Contador tipo notificación. Con `children` se coloca en la esquina superior
 * derecha del elemento; sin `children` se muestra en línea.
 *
 * Si el elemento es un botón, pon el conteo también en su aria-label: la
 * burbuja anuncia su texto aparte.
 */
export function Burbuja({
  cantidad,
  maximo = 99,
  etiqueta,
  mostrarCero = false,
  tono = "rojo",
  children,
  className,
}: PropsBurbuja) {
  const visible = cantidad > 0 || mostrarCero;
  const texto = cantidad > maximo ? `${maximo}+` : String(cantidad);
  const burbuja = visible ? (
    <span
      className={clases(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-leyenda-2 font-semibold tabular-nums leading-none",
        "ring-2 ring-fondo",
        tono === "rojo"
          ? "bg-rojo text-sobre-rojo"
          : tono === "neutro"
            ? "bg-relleno-fuerte text-texto"
            : "bg-acento-solido text-sobre-acento",
        children ? "pointer-events-none absolute -top-1 -right-1.5" : null,
        !children && className,
      )}
    >
      <span aria-hidden="true">{texto}</span>
      <span className="sr-only">{etiqueta ?? `${cantidad} sin atender`}</span>
    </span>
  ) : null;

  if (!children) return burbuja;
  return (
    <span className={clases("relative inline-flex", className)}>
      {children}
      {burbuja}
    </span>
  );
}
