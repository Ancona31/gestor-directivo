import type { ReactNode, SVGProps } from "react";
import type { NombreIcono } from "@/lib/dominio/iconos";

export type { NombreIcono };

/**
 * Íconos de línea en SVG, 24×24, trazo 2. Heredan el color del texto.
 * Decorativos por defecto (aria-hidden); pasa `titulo` si el ícono es
 * el único portador del significado.
 */
const trazos = {
  cheque: <path d="M5 12.5 10 17.5 19 7" />,
  cruz: <path d="M6 6l12 12M18 6 6 18" />,
  copiar: (
    <>
      <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" />
      <path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  filtro: (
    <>
      <path d="M4 7h9M18 7h2M4 17h3M11 17h9" />
      <circle cx="15.5" cy="7" r="2.3" />
      <circle cx="8.8" cy="17" r="2.3" />
    </>
  ),
  imprimir: (
    <>
      <path d="M7 9V3.5h10V9" />
      <rect x="3.5" y="9" width="17" height="8" rx="2.5" />
      <path d="M7 14.5h10v6H7z" />
    </>
  ),
  grafica: <path d="M5 19.5V11M12 19.5V5M19 19.5v-6" />,
  bandera: <path d="M5.5 21V4M5.5 4h11.5l-2.2 4 2.2 4H5.5" />,
  densidad: <path d="M4 5.5h16M4 10h16M4 14.5h16M4 19h16" />,
  bisturi: <path d="M4 20 14.5 9.5l2 2L6.5 21.5ZM14.5 9.5l5-5a1.8 1.8 0 0 1 2.5 2.5l-5 5" />,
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
  /** Asa para arrastrar una fila (listas reordenables). */
  asa: <path d="M5 8.5h14M5 12h14M5 15.5h14" />,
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
  lupa: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5" />
    </>
  ),
  "mas-opciones": (
    <>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  ajustes: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    </>
  ),
  lista: <path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  cuadricula: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" />
    </>
  ),
  "persona-mas": (
    <>
      <circle cx="10" cy="8" r="4" />
      <path d="M3 20.5a7 7 0 0 1 12.5-4.3M18.5 14v6M15.5 17h6" />
    </>
  ),
  cama: <path d="M3 18.5V6.5M3 14h18v4.5M21 14v-2.5a3 3 0 0 0-3-3h-7V14M6.8 11.2h.01" />,
  calendario: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  basura: (
    <path d="M4.5 6.5h15M9.5 6.5V4.8a1.3 1.3 0 0 1 1.3-1.3h2.4a1.3 1.3 0 0 1 1.3 1.3v1.7M6.5 6.5l.8 12.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-12.2" />
  ),
  documento: (
    <>
      <path d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9Z" />
      <path d="M13.5 3.5V9H19M9 13h6M9 16.5h4" />
    </>
  ),
  escudo: <path d="M12 3.2 5 6v5.5c0 4.4 3 8 7 9.3 4-1.3 7-4.9 7-9.3V6Z" />,
  candado: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  telefono: (
    <>
      <rect x="6.5" y="2.8" width="11" height="18.4" rx="2.6" />
      <path d="M10.5 18h3" />
    </>
  ),
  corazon: (
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" />
  ),
  ojo: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  luna: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />,
  enviar: <path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4Z" />,
  "barra-lateral": (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M9.5 4.5v15" />
    </>
  ),
  "borrar-circulo": (
    <>
      <circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" />
      <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" stroke="var(--color-superficie)" />
    </>
  ),
  compartir: (
    <path d="M12 3.5v11M8 7.5l4-4 4 4M6.5 11H5.5a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V12a1 1 0 0 0-1-1h-1" />
  ),
  // Censo: pendientes por tipo, salidas y piso.
  matraz: (
    <path d="M9.5 3.5h5M10.5 3.5v5.2L5 18.6A1.6 1.6 0 0 0 6.4 21h11.2a1.6 1.6 0 0 0 1.4-2.4l-5.5-9.9V3.5M7.6 14.5h8.8" />
  ),
  radiografia: (
    <>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" />
      <path d="M12 6.5v11M9 9h6M8.8 12h6.4M9.4 15h5.2" />
    </>
  ),
  electro: <path d="M3 12.5h4l2-5 3.5 10 2.5-7 1.5 2H21" />,
  estetoscopio: (
    <path d="M6 3.5v5a4.5 4.5 0 0 0 9 0v-5M10.5 13v2.5a4.5 4.5 0 0 0 9 0V13M19.5 13a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z" />
  ),
  vendaje: (
    <>
      <rect x="2.6" y="8.2" width="18.8" height="7.6" rx="3.8" transform="rotate(-45 12 12)" />
      <path d="M10.6 10.6h.01M13.4 13.4h.01M13.4 10.6h.01M10.6 13.4h.01" />
    </>
  ),
  entrar: (
    <path d="M10 4.5h7.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H10M3.5 12h11M11 8.5l3.5 3.5-3.5 3.5" />
  ),
  salir: (
    <path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M9.5 12h11M17 8.5l3.5 3.5-3.5 3.5" />
  ),
  pausa: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M10 9v6M14 9v6" />
    </>
  ),
  // Lo que se repite (pendientes recurrentes, 0599): dos flechas en ciclo.
  repetir: (
    <path d="M4.5 11V9.5a3 3 0 0 1 3-3h11M16 3.5l3 3-3 3M19.5 13v1.5a3 3 0 0 1-3 3h-11M8 20.5l-3-3 3-3" />
  ),
  ambulancia: (
    <>
      <path d="M3.5 16.5V7.5a1 1 0 0 1 1-1h9.5v10M14 9.5h3.6l2.9 3.3v3.7h-2" />
      <circle cx="7.5" cy="17" r="1.8" />
      <circle cx="16.8" cy="17" r="1.8" />
      <path d="M9.3 16.5h5.7M8.8 9v4M6.8 11h4" />
    </>
  ),
  edificio: (
    <path d="M4.5 20.5v-15a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M14.5 10.5h4a1 1 0 0 1 1 1v9M3 20.5h18M8 8.5h3M8 12h3M8 15.5h3" />
  ),
  pregunta: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4M12 16.6h.01" />
    </>
  ),
  tijeras: (
    <>
      <circle cx="6.5" cy="6.5" r="2.8" />
      <circle cx="6.5" cy="17.5" r="2.8" />
      <path d="M8.8 8.2 20 18M8.8 15.8 20 6" />
    </>
  ),
  clip: (
    <path d="M20 11.5 12.4 19a5 5 0 0 1-7.1-7.1l7.8-7.7a3.3 3.3 0 0 1 4.7 4.7l-7.7 7.7a1.7 1.7 0 0 1-2.4-2.4l7.1-7" />
  ),
  deshacer: <path d="M9 14.5 4.5 10 9 5.5M4.5 10h10a5 5 0 0 1 0 10H11" />,
  // Embudo de ingreso (teclado, cámara, salida del operado).
  camara: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </>
  ),
  "reloj-arena": <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />,
  ecg: <path d="M2.5 12h4l2-5 3.5 11 2.5-8 1.5 2h5.5" />,
  "tecla-borrar": (
    <>
      <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z" />
      <path d="m12 9.5 5 5M17 9.5l-5 5" />
    </>
  ),
  capas: (
    <>
      <path d="M12 3l9 5-9 5-9-5z" />
      <path d="M3 13l9 5 9-5" />
    </>
  ),
  actividad: <path d="M2.5 12h4l3-8 4.5 16 3-8h4.5" />,
  pastilla: (
    <>
      <path d="M10.6 20.1a5 5 0 0 1-7-7l9.5-9.5a5 5 0 0 1 7 7z" />
      <path d="m8.3 8.3 7.4 7.4" />
    </>
  ),
  puerta: <path d="M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7M10 12h11M17.5 8.5 21 12l-3.5 3.5" />,
  portapapeles: (
    <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="2.5" />
      <path d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h3" />
    </>
  ),
  sello: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.3 2.8 2.8 5.2-5.6" />
    </>
  ),
  // Navegación por bloques (maqueta navegacion-bloques.html).
  casa: (
    <>
      <path d="M3.5 11.2 12 4l8.5 7.2" />
      <path d="M6 9.5V20h4.5v-5.5h3V20H18V9.5" />
    </>
  ),
  engrane: (
    <>
      <circle cx="12" cy="12" r="2.8" />
      <path d="m12 3.2 1.6 2.4 2.8-.7.5 2.8 2.7 1-1 2.7 1.6 2.3-2.4 1.6.2 2.9-2.9-.1-1.3 2.6-2.4-1.6-2.4 1.6-1.3-2.6-2.9.1.2-2.9-2.4-1.6 1.6-2.3-1-2.7 2.7-1 .5-2.8 2.8.7z" />
    </>
  ),
  personas: (
    <>
      <circle cx="9" cy="8" r="3.4" />
      <path d="M2.8 20a6.2 6.2 0 0 1 12.4 0M15.5 4.8a3.3 3.3 0 0 1 0 6.4M17.6 14.2A6 6 0 0 1 21.2 20" />
    </>
  ),
  deslizadores: (
    <>
      <path d="M4 7h9M18 7h2M4 17h3M12 17h8" />
      <circle cx="15.5" cy="7" r="2.3" />
      <circle cx="9.5" cy="17" r="2.3" />
    </>
  ),
  // Acceso, «Mi acceso» (maqueta H: i-huella, i-llave, i-pc).
  huella: (
    <>
      <path d="M5.5 8.5A7.5 7.5 0 0 1 19 9M4 13v-1.5M19.5 12.5c0 2-.3 3.6-.8 5" />
      <path d="M8 11.5a4 4 0 0 1 8 0V13c0 2.6-.6 4.9-1.6 6.9M8 14.5c0 2.2-.6 4.1-1.6 5.6M12 11.5v2c0 3-.8 5.5-2.2 7.5" />
    </>
  ),
  llave: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8M16 7l2.5 2.5M13.5 9.5l2 2" />
    </>
  ),
  computadora: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  // Material de osteosíntesis (1265): la etiqueta de una clave y «es la misma pieza».
  etiqueta: (
    <>
      <path d="M20.5 12.5 12.5 20.5a1.6 1.6 0 0 1-2.3 0L3.5 13.8V3.5h10.3l6.7 6.7a1.6 1.6 0 0 1 0 2.3Z" />
      <circle cx="8" cy="8" r="1.4" />
    </>
  ),
  igual: <path d="M5 9h14M5 15h14" />,
  /** Mover a otro lado (flecha doble horizontal). */
  mover: <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />,
  /** Subir un archivo. */
  subir: <path d="M12 15V4M7 9l5-5 5 5M5 20h14" />,
  descargar: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  /** Cambio de manos (material que pasa de un proveedor a otro): dos flechas encontradas. */
  intercambio: <path d="M4 8h14.5M15 4.5 18.5 8 15 11.5M20 16H5.5M9 12.5 5.5 16 9 19.5" />,
} as const satisfies Record<NombreIcono, ReactNode>;

export interface PropsIcono extends Omit<SVGProps<SVGSVGElement>, "children"> {
  nombre: NombreIcono;
  /** Texto accesible. Si se omite, el ícono es decorativo. */
  titulo?: string;
  tamano?: number;
  grosor?: number;
}

export function Icono({
  nombre,
  titulo,
  tamano = 20,
  grosor = 2,
  className,
  ...resto
}: PropsIcono) {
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
