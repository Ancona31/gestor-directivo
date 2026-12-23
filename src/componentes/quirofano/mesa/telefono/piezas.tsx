import type { CSSProperties, ReactNode } from "react";
import { Icono, type NombreIcono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import type { PacienteMesa, ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";

/** El color del servicio como variable de CSS (claro y oscuro). */
export function estiloDeServicio(s: ServicioMesa | null): CSSProperties {
  const c = colorDe({ color: s?.color ?? 0, opera: s?.opera ?? true });
  return { ["--mt-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/** Las siglas del servicio en su color («URO»); el nombre completo, para el lector de pantalla. */
export function Siglas({ servicio }: { servicio: ServicioMesa | null }) {
  if (!servicio) return null;
  return (
    <b className="mt-sg" style={estiloDeServicio(servicio)} data-pista={servicio.nombre}>
      <span aria-hidden="true">{servicio.abreviatura}</span>
      <span className="sr-only">{servicio.nombre}</span>
    </b>
  );
}

/** «R.C.P., 58 a»; con `completo`, el nombre si la base lo da (su servicio y el moderador). */
export const quienEs = (p: PacienteMesa, completo = false): string =>
  `${(completo && p.nombre) || p.iniciales}${p.edad !== null ? `, ${p.edad} a` : ""}`;

/** Un renglón de menú: abre algo (`alTocar`) o va a otra pantalla (`href`). */
export function FilaMenu({
  icono,
  texto,
  detalle,
  href,
  alTocar,
  datos,
}: {
  icono: NombreIcono;
  texto: string;
  detalle?: ReactNode;
  href?: string;
  alTocar?: () => void;
  datos?: Record<`data-${string}`, string>;
}) {
  const cuerpo = (
    <>
      <Icono nombre={icono} tamano={21} className="mt-fila-ic" />
      <span className="mt-fila-t">
        {texto}
        {detalle ? <small>{detalle}</small> : null}
      </span>
      <Icono nombre="chevron-derecha" tamano={15} className="mt-fila-cv" />
    </>
  );
  return href ? (
    <EnlaceTransicion href={href} transicion="avanzar" className="mt-fila" {...datos}>
      {cuerpo}
    </EnlaceTransicion>
  ) : (
    <button type="button" className="mt-fila" onClick={alTocar} {...datos}>
      {cuerpo}
    </button>
  );
}

/** Lo que el teléfono no hace: dónde está. */
export function EnPantallaGrande({ children }: { children: ReactNode }) {
  return (
    <p className="mt-grande" data-en-pantalla-grande="">
      <Icono nombre="computadora" tamano={18} />
      <span>{children}</span>
    </p>
  );
}
