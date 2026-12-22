"use client";

import type { ReactNode } from "react";
import { MiServicio } from "@/componentes/quirofano/mi-servicio/MiServicio";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { useQuirofanoEnVivo } from "./_mi-servicio/enVivo";

/**
 * «Mi servicio» con datos reales: UNA carga por visita (la del servidor) para escritorio, plegable y
 * teléfono. En escritorio, cuando otra persona cambia algo de Quirófano en el rango que se ve, se lee
 * de nuevo la página (tema `quirofano:<unidad>`; sin canal, el sondeo de la huella); el teléfono trae
 * su propia escucha (vuelve a leer solo la semana que muestra).
 */
export function MiServicioConectado({
  carga,
  ...props
}: {
  carga: CargaMiServicio;
  urgencias: ReactNode;
  extrasBarra: ReactNode;
  solicitaExterna: boolean;
  programarInicial: string | null;
  inicioBarra?: ReactNode;
  rutaAjustes: string | null;
}) {
  const lunes = lunesDe(carga.dia || carga.hoy);
  const desde = carga.vista === "mes" ? [lunes, inicioDeMes(carga.dia)].sort()[0] : lunes;
  const hasta = carga.vista === "mes" ? sumarDias(inicioDeMes(carga.dia), 41) : sumarDias(lunes, 6);
  return (
    <MiServicio
      carga={carga}
      enVivo={<Escucha huella={carga.huella} desde={desde} hasta={hasta} />}
      {...props}
    />
  );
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
