import type { CSSProperties } from "react";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { iconoDe } from "./catalogo";

export interface PropsIconoServicio {
  /** Clave del catálogo (`servicios_hospital.icono`); null = «Sin icono» (no pinta nada). */
  icono: string | null;
  /** Lado en px (14 en el chip de Semana; 22 en Día; 20 cuando va solo en una lista). */
  tamano?: number;
  /** Nombre que se anuncia (el servicio). */
  etiqueta: string;
  /**
   * Va solo (sin chip): se pinta en el color del servicio, claro u oscuro según el tema. Sin él toma
   * el color del texto (blanco sobre el chip sólido).
   */
  enColor?: { color: number; opera: boolean };
  /** Ya lo anuncia el texto de al lado (siglas, nombre): no se lee dos veces. */
  decorativo?: boolean;
  className?: string;
}

/**
 * El icono de un servicio del hospital: una línea, monocromo (toma el color del texto o, solo, el
 * del servicio). Sin icono no pinta nada (quedan las siglas). La burbuja la pone quien lo usa cuando
 * va solo (sin texto). En impresos no se usa: ahí van solo las siglas.
 */
export function IconoServicio({
  icono,
  tamano = 16,
  etiqueta,
  enColor,
  decorativo = false,
  className,
}: PropsIconoServicio) {
  const i = iconoDe(icono);
  if (!i) return null;
  let estilo: CSSProperties | undefined;
  if (enColor) {
    const c = colorDe(enColor);
    estilo = { color: `light-dark(${c.claro}, ${c.oscuro})` };
  }
  return (
    <svg
      className={className}
      style={estilo}
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // A 14 px el trazo se engruesa un poco para que se lea igual que a 20.
      strokeWidth={tamano <= 15 ? 1.9 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={decorativo ? undefined : "img"}
      aria-label={decorativo ? undefined : etiqueta}
      aria-hidden={decorativo ? true : undefined}
      focusable="false"
      data-icono={i.clave}
    >
      <g transform={i.transforma}>
        {i.d.map((d, k) => (
          <path key={k} d={d} />
        ))}
      </g>
    </svg>
  );
}
