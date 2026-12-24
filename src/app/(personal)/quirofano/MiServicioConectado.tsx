"use client";

import type { ReactNode } from "react";
import { MiServicio } from "@/componentes/quirofano/mi-servicio/MiServicio";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { useQuirofanoEnVivo } from "./_mi-servicio/enVivo";

/**
 * «Mi servicio» con datos reales: UNA carga por visita (la del servidor) para escritorio, plegable y
 * teléfono. En escritorio, cuando otra persona cambia algo de Quirófano en los días que se vigilan (los
 * que se ven y sus vecinos, `useCargaMs`), se lee de nuevo la página (tema `quirofano:<unidad>`; sin canal, el sondeo de la huella); el teléfono trae
 * su propia escucha (vuelve a leer solo la semana que muestra).
 */
export function MiServicioConectado({
  carga,
  ...props
}: {
  carga: CargaMiServicio;
  urgencias: ReactNode;
  solicitaExterna: boolean;
  programarInicial: string | null;
  inicioBarra?: ReactNode;
  rutaAjustes: string | null;
}) {
  return <MiServicio carga={carga} enVivo={(v) => <Escucha {...v} />} {...props} />;
}

function Escucha({
  huella,
  desde,
  hasta,
}: {
  huella: string | null;
  desde: string;
  hasta: string;
}) {
  useQuirofanoEnVivo(huella, desde, hasta);
  return null;
}
