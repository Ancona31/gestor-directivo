import type { SVGProps } from "react";

/**
 * Íconos de línea en SVG, 24×24, trazo 2. Heredan el color del texto.
 * Decorativos por defecto (aria-hidden); pasa `titulo` si el ícono es
 * el único portador del significado.
 */
const trazos = {
  cheque: <path d="M5 12.5 10 17.5 19 7" />,
  cruz: <path d="M6 6l12 12M18 6 6 18" />,
  mas: <path d="M12 5v14M5 12h14" />,
  menos: <path d="M5 12h14" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5v.01" />
    </>
  ),
  exito: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.5 9.5" />
    </>
  ),
  atencion: (
    <>
      <path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4.5M12 17.2v.01" />
    </>
  ),
  error: (
    <>
      <path d="M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2Z" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  gota: <path d="M12 3.2c3.3 4 6 7.4 6 10.6a6 6 0 0 1-12 0c0-3.2 2.7-6.6 6-10.6Z" />,
  "flecha-izquierda": <path d="M19 12H5m6-6-6 6 6 6" />,
  "flecha-derecha": <path d="M5 12h14m-6-6 6 6-6 6" />,
  "chevron-abajo": <path d="m6 9 6 6 6-6" />,
  "chevron-arriba": <path d="m6 15 6-6 6 6" />,
  "chevron-derecha": <path d="m9 6 6 6-6 6" />,
  ordenar: <path d="m8 9 4-4 4 4M8 15l4 4 4-4" />,
  columnas: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15M14.5 4.5v15" />
    </>
  ),
  bandeja: (
    <>
      <path d="M3.5 13.5 6 5.5h12l2.5 8" />
      <path d="M3.5 13.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5H15a3 3 0 0 1-6 0Z" />
    </>
  ),
  campana: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  reloj: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  persona: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  lapiz: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z" />,
} as const;

export type NombreIcono = keyof typeof trazos;

export interface PropsIcono extends Omit<SVGProps<SVGSVGElement>, "children"> {
  nombre: NombreIcono;
  /** Texto accesible. Si se omite, el ícono es decorativo. */
  titulo?: string;
  tamano?: number;
  grosor?: number;
}

export function Icono({ nombre, titulo, tamano = 20, grosor = 2, className, ...resto }: PropsIcono) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={tamano}
      height={tamano}
      fill="none"
      stroke="currentColor"
      strokeWidth={grosor}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `shrink-0 ${className}` : "shrink-0"}
      role={titulo ? "img" : undefined}
      aria-hidden={titulo ? undefined : true}
      aria-label={titulo}
      focusable="false"
      {...resto}
    >
      {titulo ? <title>{titulo}</title> : null}
      {trazos[nombre]}
    </svg>
  );
}
