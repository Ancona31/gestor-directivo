import type { ReactNode } from "react";
import { clases, type Tono } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

const tonos: Record<Tono, { suave: string; fuerte: string }> = {
  neutro: { suave: "bg-relleno text-texto-secundario", fuerte: "bg-texto text-fondo" },
  acento: { suave: "bg-acento-suave text-acento", fuerte: "bg-acento-solido text-sobre-acento" },
  verde: { suave: "bg-verde-suave text-verde-texto", fuerte: "bg-verde text-sobre-verde" },
  amarillo: {
    suave: "bg-amarillo-suave text-amarillo-texto",
    fuerte: "bg-amarillo text-sobre-amarillo",
  },
  naranja: {
    suave: "bg-naranja-suave text-naranja-texto",
    fuerte: "bg-naranja text-sobre-naranja",
  },
  rojo: { suave: "bg-rojo-suave text-rojo-texto", fuerte: "bg-rojo text-sobre-rojo" },
  gris: { suave: "bg-gris-suave text-gris-texto", fuerte: "bg-gris text-sobre-gris" },
};

export interface PropsInsignia {
  tono?: Tono;
  /** suave (por omisión, tintada) o fuerte (relleno sólido). */
  intensidad?: "suave" | "fuerte";
  icono?: NombreIcono;
  className?: string;
  children: ReactNode;
}

/** Cápsula corta de estado o categoría ("Grave", "Urgencias", "Turno B"). */
export function Insignia({
  tono = "neutro",
  intensidad = "suave",
  icono,
  className,
  children,
}: PropsInsignia) {
  return (
    <span
      className={clases(
        "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-leyenda font-semibold whitespace-nowrap",
        tonos[tono][intensidad],
        className,
      )}
    >
      {icono ? <Icono nombre={icono} tamano={13} grosor={2.6} /> : null}
      {children}
    </span>
  );
}
