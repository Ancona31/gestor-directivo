import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { clases } from "./clases";

export interface PropsBarraHerramientas {
  /** Título de la ventana (p. ej. "Censo"). */
  titulo: string;
  /** Línea pequeña bajo el título (fecha, conteo). */
  subtitulo?: ReactNode;
  /** Búsqueda, segmentado, filtros: ocupan el centro y se encogen primero. */
  children?: ReactNode;
  /** Botones a la derecha (columnas, densidad, imprimir, nuevo). */
  acciones?: ReactNode;
  className?: string;
}

/**
 * Barra de herramientas unificada de escritorio, estilo macOS con Liquid
 * Glass: una sola franja de vidrio flotante que se queda arriba mientras el
 * contenido pasa por debajo. El título va en su propio renglón; la búsqueda,
 * el segmentado y las acciones, en el de abajo (envuelven, nunca se enciman).
 * Se pega por debajo de la franja del sistema y de la barra superior del jefe
 * (--alto-barra-superior; sin marco por bloques, la zona superior).
 * La base del vidrio sube al 62 % aquí porque lleva texto de 13 px (AA).
 */
export function BarraHerramientas({
  titulo,
  subtitulo,
  children,
  acciones,
  className,
}: PropsBarraHerramientas) {
  return (
    <header
      className={clases(
        "vidrio vidrio-herramientas esquina-continua sticky top-[calc(var(--alto-barra-superior,var(--zona-superior))+0.5rem)] z-20 flex min-h-[3.25rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-[1.125rem] py-2 pr-2 pl-4",
        className,
      )}
    >
      <div
        data-encabezado-pantalla=""
        className="texto-sobre-vidrio flex min-w-0 basis-full flex-col leading-tight"
      >
        <h1 className="text-encabezado text-texto">{titulo}</h1>
        {subtitulo ? <p className="text-leyenda text-texto-secundario">{subtitulo}</p> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
      {acciones ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">{acciones}</div>
      ) : null}
    </header>
  );
}

/** Botón cuadrado de barra de herramientas (ícono + etiqueta accesible + atajo opcional). */
export function BotonHerramienta({
  etiqueta,
  atajo,
  activo,
  children,
  ref,
  ...resto
}: {
  ref?: Ref<HTMLButtonElement>;
  etiqueta: string;
  /** Texto del atajo para el título emergente (p. ej. "⌘P"). */
  atajo?: string;
  activo?: boolean;
  children: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={etiqueta}
      title={atajo ? `${etiqueta} (${atajo})` : etiqueta}
      aria-pressed={activo}
      {...resto}
      className={clases(
        "boton-resorte texto-sobre-vidrio relative inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-[0.5rem] px-2 text-pie font-medium text-texto",
        "after:absolute after:-inset-1.5 after:content-[''] [@media(hover:hover)]:hover:bg-relleno",
        activo && "bg-relleno-fuerte",
        resto.className,
      )}
    >
      {children}
    </button>
  );
}
