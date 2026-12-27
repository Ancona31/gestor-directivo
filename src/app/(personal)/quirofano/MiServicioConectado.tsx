"use client";

import { useState, type ReactNode } from "react";
import { MiServicio } from "@/componentes/quirofano/mi-servicio/MiServicio";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { yaSeQuito } from "@/lib/navegacion/direccion-propia";
import { useQuirofanoEnVivo } from "./_mi-servicio/enVivo";

/**
 * «Mi servicio» con datos reales: UNA carga por visita (la del servidor) para escritorio, plegable y
 * teléfono. En escritorio, cuando otra persona cambia algo de Quirófano en los días que se vigilan (los
 * que se ven y sus vecinos, `useCargaMs`), se lee de nuevo la página (tema `quirofano:<unidad>`; sin canal, el sondeo de la huella); el teléfono trae
 * su propia escucha (vuelve a leer solo la semana que muestra).
 */
export function MiServicioConectado({
  carga,
  yo,
  programarInicial,
  ...props
}: {
  carga: CargaMiServicio;
  /** La programación oficial que toca, solo a moderadores. */
  oficial: LecturaOficial | null;
  /** Quien mira: lo suyo no se relee dos veces. */
  yo: string | null;
  urgencias: ReactNode;
  solicitaExterna: boolean;
  programarInicial: string | null;
  inicioBarra?: ReactNode;
  rutaAjustes: string | null;
}) {
  // `?programar=` se toma una vez: al volver con «atrás» no, aunque la página guardada lo traiga. Se decide aquí
  // porque en el teléfono Mi servicio se monta dos veces.
  const [atendida] = useState(() =>
    programarInicial && yaSeQuito("programar", programarInicial) ? programarInicial : null,
  );
  return (
    <MiServicio
      carga={carga}
      yo={yo}
      enVivo={(v) => <Escucha {...v} yo={yo} />}
      programarInicial={programarInicial === atendida ? null : programarInicial}
      {...props}
    />
  );
}

function Escucha({
  huella,
  desde,
  hasta,
  yo,
}: {
  huella: string | null;
  desde: string;
  hasta: string;
  yo: string | null;
}) {
  useQuirofanoEnVivo(huella, desde, hasta, yo);
  return null;
}
