import { iconoDe } from "./catalogo";

export interface PropsIconoServicio {
  /** Clave del catálogo (`servicios_hospital.icono`); null = «Sin icono» (no pinta nada). */
  icono: string | null;
  /** Lado en px (16 en Semana; 22 en Día). */
  tamano?: number;
  /** Nombre que se anuncia (el servicio). */
  etiqueta: string;
  className?: string;
}

/**
 * El icono de un servicio del hospital: una línea, monocromo (toma el color del texto). Sin icono
 * no pinta nada (quedan las siglas). La burbuja la pone quien lo usa cuando va solo (sin texto).
 */
export function IconoServicio({ icono, tamano = 16, etiqueta, className }: PropsIconoServicio) {
  const i = iconoDe(icono);
  if (!i) return null;
  return (
    <svg
      className={className}
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label={etiqueta}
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
