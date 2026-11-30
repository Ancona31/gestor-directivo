import type { CSSProperties, ReactNode } from "react";
import {
  clases,
  EnlaceTransicion,
  Icono,
  IconoRecuadro,
  type ColorSistema,
  type NombreIcono,
  type TipoTransicion,
} from "@/componentes/ui";

/**
 * Piezas del tablero y de Configuración con las medidas de navegacion-bloques.html (.dcard,
 * .dcard-h, .drow, .go, .tile.sm, .crow). Un solo lugar para no repetir clases sueltas.
 */

/** Mosaico de 20 px (.tile.sm) o de 26 px (.tile) con ícono blanco. */
export function Mosaico({
  icono,
  color,
  grande = false,
}: {
  icono: NombreIcono;
  color: ColorSistema;
  grande?: boolean;
}) {
  return (
    <IconoRecuadro
      icono={icono}
      color={color}
      className={
        grande
          ? "size-[26px]! rounded-[7px]! [&_svg]:size-[15px]"
          : "size-5! rounded-[6px]! [&_svg]:size-3"
      }
    />
  );
}

/** Enlace pequeño de la esquina de cada tarjeta ("Piso ›", "Censo ›"). */
export function Ir({
  href,
  children,
  transicion = "pestana",
  etiqueta,
}: {
  href: string;
  children: ReactNode;
  transicion?: TipoTransicion;
  /** Nombre accesible completo cuando el texto visible es corto. */
  etiqueta?: string;
}) {
  return (
    <EnlaceTransicion
      href={href}
      transicion={transicion}
      aria-label={etiqueta}
      className="-mx-1.5 -my-1 inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-[0.78125rem] font-semibold whitespace-nowrap text-acento [@media(hover:hover)]:hover:bg-relleno-suave"
    >
      {children}
      <Icono nombre="chevron-derecha" tamano={13} grosor={2.4} />
    </EnlaceTransicion>
  );
}

/** Tarjeta del tablero (.dcard) con encabezado y enlace a su destino. */
export function TarjetaTablero({
  titulo,
  aparte,
  ir,
  children,
  relleno = true,
  etiqueta,
}: {
  titulo: string;
  aparte?: string;
  ir?: ReactNode;
  children: ReactNode;
  /** Deja 6 px abajo (.pad-b) para las tarjetas de renglones. */
  relleno?: boolean;
  etiqueta?: string;
}) {
  return (
    <section
      aria-label={etiqueta ?? titulo}
      className={clases(
        "esquina-continua min-w-0 overflow-hidden rounded-[18px] bg-superficie shadow-tarjeta",
        relleno && "pb-1.5",
      )}
    >
      <div className="flex items-center gap-2 px-3.5 pt-3 pb-2">
        <h2 className="min-w-0 flex-1 text-[0.9375rem] font-bold tracking-[-0.02em] text-texto">
          {titulo}
          {aparte ? (
            <span className="ml-1 text-[0.78125rem] font-medium text-texto-secundario">
              {aparte}
            </span>
          ) : null}
        </h2>
        {ir}
      </div>
      {children}
    </section>
  );
}

/** Renglón de tarjeta (.drow): mosaico, texto con detalle y cifra o botón. */
export function Renglon({
  inicio,
  titulo,
  detalle,
  fin,
  atenuado = false,
  separador = 44,
}: {
  inicio?: ReactNode;
  titulo: ReactNode;
  detalle?: ReactNode;
  fin?: ReactNode;
  atenuado?: boolean;
  /** Dónde empieza la línea que separa del renglón anterior (px). */
  separador?: number;
}) {
  return (
    <li
      style={{ "--sangria": `${separador}px` } as CSSProperties}
      className={clases(
        "renglon-tablero relative flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-[5px] text-[0.875rem]",
        atenuado ? "text-texto-secundario" : "text-texto",
      )}
    >
      {inicio}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{titulo}</span>
        {detalle ? (
          <small className="block truncate text-[0.75rem] text-texto-secundario">{detalle}</small>
        ) : null}
      </span>
      {fin}
    </li>
  );
}

/** Cifra a la derecha de un renglón (.drow .n). */
export function Cifra({ n, atenuado = false }: { n: number; atenuado?: boolean }) {
  return (
    <span
      className={clases(
        "tabular-nums",
        atenuado
          ? "text-[0.875rem] font-semibold"
          : "text-[1.0625rem] font-bold tracking-[-0.02em]",
      )}
    >
      {n}
    </span>
  );
}

/** Botón chico de la derecha (.mini-btn): "Revisar", "Desbloquear". */
export const CLASE_MINI_BOTON =
  "boton-resorte shrink-0 rounded-full bg-relleno-suave px-2.5 py-[5px] text-[0.78125rem] font-semibold whitespace-nowrap text-acento disabled:opacity-50 [@media(hover:hover)]:hover:bg-relleno";
