import type { CSSProperties } from "react";
import { clases, Icono, type NombreIcono } from "@/componentes/ui";
import { ETIQUETA_ESTADO, type EstadoEstancia } from "@/lib/dominio/censo";

/**
 * Estado del paciente como chip de color (ronda del 2 dic, punto 11), con los colores y los íconos
 * de la maqueta aprobada (docs/maquetas/censo.html, `.stt`): fondo tenue del color del estado,
 * texto del mismo tono y un mosaico sólido con su ícono. El color nunca va solo: el texto dice el
 * estado y el ícono lo refuerza.
 */
const ESTILO: Record<EstadoEstancia, { color: string; icono: NombreIcono }> = {
  recien_ingresado: { color: "var(--color-sistema-cian)", icono: "persona-mas" },
  listo_para_programar: { color: "var(--color-sistema-indigo)", icono: "calendario" },
  programado: { color: "var(--color-sistema-azul)", icono: "tijeras" },
  en_evolucion: { color: "var(--color-sistema-naranja)", icono: "actividad" },
  prealta: { color: "var(--color-sistema-turquesa)", icono: "reloj" },
  listo_para_alta: { color: "var(--color-sistema-verde)", icono: "sello" },
  alta_demorada: { color: "var(--color-sistema-cafe)", icono: "pausa" },
};

export function ChipEstado({
  estado,
  atencion = false,
  className,
}: {
  estado: EstadoEstancia;
  /** Lleva demasiado tiempo en el estado: el texto va en naranja y negrita. */
  atencion?: boolean;
  className?: string;
}) {
  const e = ESTILO[estado];
  return (
    <span
      data-chip-estado={estado}
      style={{ "--chip": e.color } as CSSProperties}
      className={clases(
        "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[7px] py-[2px] pr-[7px] pl-[3px] text-pie leading-[18px] font-semibold",
        "bg-[color-mix(in_srgb,var(--chip)_14%,var(--color-superficie))]",
        atencion
          ? "text-naranja-texto"
          : "text-[color-mix(in_srgb,var(--chip)_62%,var(--color-texto))]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-[5px] bg-(--chip) text-white"
      >
        <Icono nombre={e.icono} tamano={11} grosor={2.6} />
      </span>
      <span className="truncate">{ETIQUETA_ESTADO[estado]}</span>
    </span>
  );
}
