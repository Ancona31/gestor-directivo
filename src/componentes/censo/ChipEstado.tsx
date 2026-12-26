import type { CSSProperties } from "react";
import { clases, Icono, type NombreIcono } from "@/componentes/ui";
import {
  ETIQUETA_ESTADO,
  ETIQUETA_ESTADO_CORTA,
  textoEstadoConFecha,
  type EstadoVisible,
} from "@/lib/dominio/censo";

/**
 * Color e ícono de cada estado del paciente (ronda del 2 dic, punto 11), con los de la maqueta
 * aprobada (docs/maquetas/censo.html, `.stt`). Única fuente: la usan el censo y la tarjeta de la
 * entrega de guardia (punto 26), que antes tenía su propia copia.
 */
export const ESTILO_ESTADO: Record<
  EstadoVisible,
  {
    color: string;
    icono: NombreIcono;
    /** Texto del chip si la mezcla de siempre no da contraste (amarillo). */
    texto?: string;
    /** Ícono sobre el mosaico si el blanco no da contraste (amarillo). */
    tinta?: string;
  }
> = {
  recien_ingresado: { color: "var(--color-sistema-cian)", icono: "persona-mas" },
  // «Le falta algo»: el amarillo del semáforo («Le falta») y el portapapeles del protocolo.
  en_protocolo: {
    color: "var(--color-sistema-amarillo)",
    icono: "portapapeles",
    texto: "var(--color-amarillo-texto)",
    tinta: "rgb(0 0 0 / 0.78)",
  },
  listo_para_programar: { color: "var(--color-sistema-indigo)", icono: "calendario" },
  programado: { color: "var(--color-sistema-azul)", icono: "tijeras" },
  en_evolucion: { color: "var(--color-sistema-naranja)", icono: "actividad" },
  prealta: { color: "var(--color-sistema-turquesa)", icono: "reloj" },
  listo_para_alta: { color: "var(--color-sistema-verde)", icono: "sello" },
  alta_demorada: { color: "var(--color-sistema-cafe)", icono: "pausa" },
};

/**
 * Estado del paciente como chip de color: fondo tenue del color del estado, texto del mismo tono y
 * un mosaico sólido con su ícono. El color nunca va solo: el texto dice el estado y el ícono lo
 * refuerza. `tamano="tarjeta"` lo iguala en alto a los demás chips de la tarjeta de la entrega.
 */
export function ChipEstado({
  estado,
  atencion = false,
  tamano = "compacto",
  cirugia = null,
  corto = false,
  className,
  ...resto
}: {
  estado: EstadoVisible;
  /** Nombre corto donde lo hay («En protocolo»), para chips angostos. */
  corto?: boolean;
  /** Lleva demasiado tiempo en el estado: el texto va en naranja y negrita. */
  atencion?: boolean;
  tamano?: "compacto" | "tarjeta";
  /** Programado: la fecha de su cirugía («Programado · mañana»), con la hora de la lectura. */
  cirugia?: { fecha: string | null | undefined; ahora: Date; zona?: string | null } | null;
  className?: string;
} & Record<`data-${string}`, string>) {
  const e = ESTILO_ESTADO[estado];
  const tarjeta = tamano === "tarjeta";
  return (
    <span
      {...resto}
      data-chip-estado={estado}
      title={corto && ETIQUETA_ESTADO_CORTA[estado] ? ETIQUETA_ESTADO[estado] : undefined}
      style={
        {
          "--chip": e.color,
          "--chip-texto": e.texto ?? "color-mix(in srgb, var(--chip) 62%, var(--color-texto))",
          "--chip-tinta": e.tinta ?? "white",
        } as CSSProperties
      }
      className={clases(
        "inline-flex max-w-full min-w-0 items-center gap-1.5 text-pie font-semibold",
        tarjeta
          ? "h-7 rounded-[8px] pr-2 pl-1 whitespace-nowrap"
          : "rounded-[7px] py-[2px] pr-[7px] pl-[3px] leading-[18px]",
        "bg-[color-mix(in_srgb,var(--chip)_14%,var(--color-superficie))]",
        atencion ? "text-naranja-texto" : "text-[color:var(--chip-texto)]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={clases(
          "inline-flex shrink-0 items-center justify-center bg-(--chip) text-[color:var(--chip-tinta)]",
          tarjeta ? "size-5 rounded-[6px]" : "size-[18px] rounded-[5px]",
        )}
      >
        <Icono nombre={e.icono} tamano={tarjeta ? 12 : 11} grosor={tarjeta ? 2.4 : 2.6} />
      </span>
      <span className="truncate" suppressHydrationWarning>
        {cirugia
          ? textoEstadoConFecha(
              (corto && ETIQUETA_ESTADO_CORTA[estado]) || ETIQUETA_ESTADO[estado],
              estado,
              cirugia.fecha,
              cirugia.ahora,
              true,
              cirugia.zona,
            )
          : (corto && ETIQUETA_ESTADO_CORTA[estado]) || ETIQUETA_ESTADO[estado]}
      </span>
    </span>
  );
}
