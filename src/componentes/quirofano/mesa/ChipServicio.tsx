import type { CSSProperties } from "react";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import type { EstadoLugar, ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { IconoServicio } from "./iconos/IconoServicio";

export interface PropsChipServicio {
  servicio: ServicioMesa;
  /** Apartado = aro interior; propuesto = contorno punteado; por autorizar = rayado; confirmado = sólido. */
  estado?: EstadoLugar;
  tamano: "semana" | "dia";
}

const ROTULO: Record<EstadoLugar, string> = {
  apartado: "apartado",
  propuesto: "propuesto",
  confirmado: "confirmado",
  por_autorizar: "por autorizar",
};

/**
 * El chip del servicio en la mesa: sólido del color del servicio, siglas en blanco (también en
 * oscuro) y su icono a la izquierda (pequeño en Semana, grande en Día). El estado lo dibuja el CSS
 * de la mesa (P1) con `data-estado`.
 */
export function ChipServicio({ servicio, estado = "confirmado", tamano }: PropsChipServicio) {
  const c = colorDe({ color: servicio.color, opera: servicio.opera });
  const estilo = {
    ["--mesa-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})`,
    ["--mesa-solido" as string]: c.claro,
  } as CSSProperties;
  return (
    <span
      className="mesa-chip"
      data-estado={estado}
      data-tamano={tamano}
      style={estilo}
      aria-label={`${servicio.nombre} · ${ROTULO[estado]}`}
    >
      <IconoServicio
        icono={servicio.icono}
        tamano={tamano === "dia" ? 22 : 14}
        etiqueta={servicio.nombre}
      />
      <span className="mesa-chip-siglas" aria-hidden="true">
        {servicio.abreviatura}
      </span>
    </span>
  );
}
