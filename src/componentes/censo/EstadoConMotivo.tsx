import type { ReactNode } from "react";
import { clases } from "@/componentes/ui";
import type { EstadoVisible } from "@/lib/dominio/censo";
import { partesDelMotivo } from "@/lib/dominio/censo/motivo-del-estado";
import { ChipEstado } from "./ChipEstado";

/** Hasta aquí el motivo sin «quién» comparte renglón con el chip; más largo, va debajo. */
const CABE_JUNTO = 60;

/**
 * El estado del paciente y su motivo COMPLETO, siempre en el mismo orden (Ángel, 26 dic, pedido
 * 99): chip de color, quién y, debajo, el motivo. Nunca se corta: crece hacia abajo. La usan la
 * tarjeta del paciente, «Sin actualizar hoy» del Resumen de piso y la franja «Sigue» del pase
 * (ahí sin chip: la tarjeta del pase ya lo lleva arriba). Solo `span`: también va dentro de botones.
 */
export function EstadoConMotivo({
  estado = null,
  frase,
  marca = null,
  className,
  ...resto
}: {
  /** El chip; sin él, solo el motivo. */
  estado?: EstadoVisible | null;
  /** El motivo como viene de la base; se separa en `partesDelMotivo`. */
  frase: string | null | undefined;
  /** Lo que convive con el estado («Recién ingresado»), junto al chip. */
  marca?: ReactNode;
  className?: string;
} & Record<`data-${string}`, string>) {
  const { quien, motivo } = partesDelMotivo(frase);
  const junto = !quien && !!motivo && motivo.length <= CABE_JUNTO;
  const fila = !!estado || !!marca || !!quien || junto;
  if (!fila && !motivo) return null;
  const texto = motivo ? (
    <span
      data-motivo-estado=""
      suppressHydrationWarning
      className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-line"
    >
      {motivo}
    </span>
  ) : null;
  return (
    <span
      {...resto}
      className={clases("flex min-w-0 flex-col gap-0.5 text-pie text-texto", className)}
    >
      {fila ? (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          {estado ? <ChipEstado estado={estado} /> : null}
          {marca}
          {quien ? (
            <span data-quien-estado="" className="min-w-0 font-semibold [overflow-wrap:anywhere]">
              {quien}
            </span>
          ) : null}
          {junto ? texto : null}
        </span>
      ) : null}
      {junto ? null : texto}
    </span>
  );
}
