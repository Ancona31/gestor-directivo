"use client";

import type { ReactNode } from "react";
import { MiServicio } from "@/componentes/quirofano/mi-servicio/MiServicio";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { useQuirofanoEnVivo } from "./_mi-servicio/enVivo";

/**
 * «Mi servicio» por bloques con datos reales (S1): lo que leyó el servidor y, en vivo, «leer de
 * nuevo» cuando otra persona cambia algo de Quirófano en el rango que se ve (tema
 * `quirofano:<unidad>`; sin canal, el sondeo de la huella).
 */
export function MiServicioConectado({
  carga,
  urgencias,
  extrasBarra,
  solicitaExterna,
  programarInicial,
  inicioBarra,
}: {
  carga: CargaMiServicio;
  urgencias: ReactNode;
  extrasBarra: ReactNode;
  solicitaExterna: boolean;
  programarInicial: string | null;
  inicioBarra?: ReactNode;
}) {
  const lunes = lunesDe(carga.dia || carga.hoy);
  const desde = carga.vista === "mes" ? [lunes, inicioDeMes(carga.dia)].sort()[0] : lunes;
  const hasta = carga.vista === "mes" ? sumarDias(inicioDeMes(carga.dia), 41) : sumarDias(lunes, 6);
  useQuirofanoEnVivo(carga.huella, desde, hasta);
  return (
    <MiServicio
      carga={carga}
      urgencias={urgencias}
      extrasBarra={extrasBarra}
      solicitaExterna={solicitaExterna}
      programarInicial={programarInicial}
      inicioBarra={inicioBarra}
    />
  );
}
