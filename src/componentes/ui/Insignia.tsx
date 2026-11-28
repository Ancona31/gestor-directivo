import type { ReactNode } from "react";
import { clases, type Tono } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

const tonos: Record<Tono, { suave: string; fuerte: string }> = {
  neutro: { suave: "bg-superficie-hundida text-texto-secundario border-borde", fuerte: "bg-texto text-superficie border-transparent" },
  acento: { suave: "bg-acento-suave text-acento border-acento-borde", fuerte: "bg-acento-solido text-sobre-acento border-transparent" },
  verde: { suave: "bg-verde-suave text-verde-texto border-verde-borde", fuerte: "bg-verde text-sobre-verde border-transparent" },
  amarillo: {
    suave: "bg-amarillo-suave text-amarillo-texto border-amarillo-borde",
    fuerte: "bg-amarillo text-sobre-amarillo border-transparent",
  },
  rojo: { suave: "bg-rojo-suave text-rojo-texto border-rojo-borde", fuerte: "bg-rojo text-sobre-rojo border-transparent" },
  gris: { suave: "bg-gris-suave text-gris-texto border-gris-borde", fuerte: "bg-gris text-sobre-gris border-transparent" },
};

export interface PropsInsignia {
  tono?: Tono;
  /** suave (por omisión) o fuerte (relleno sólido). */
  intensidad?: "suave" | "fuerte";
  icono?: NombreIcono;
  className?: string;
  children: ReactNode;
}

/** Etiqueta corta de estado o categoría ("Grave", "Urgencias", "Turno B"). */
export function Insignia({ tono = "neutro", intensidad = "suave", icono, className, children }: PropsInsignia) {
  return (
    <span
      className={clases(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-mini font-semibold whitespace-nowrap",
        tonos[tono][intensidad],
        className,
      )}
    >
      {icono ? <Icono nombre={icono} tamano={14} grosor={2.4} /> : null}
      {children}
    </span>
  );
}
