"use client";

import type { ReactNode } from "react";
import { MiServicio } from "@/componentes/quirofano/mi-servicio/MiServicio";
import { useLlegadaDeProgramar } from "@/componentes/quirofano/useLlegadaDeProgramar";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import type { OpcionesPagina } from "@/lib/en-vivo/pantalla-por-cambios";
import { useRelecturas } from "../_piso/AlInstante";
import { BotonUrgencias } from "./_mi-servicio/BotonesBarra";
import { useCirujanosEnVivo, useOficialEnVivo, useQuirofanoEnVivo } from "./_mi-servicio/enVivo";

/**
 * «Mi servicio» con datos reales: UNA carga por visita (la del servidor) para escritorio, plegable y
 * teléfono. En escritorio, cuando otra persona cambia algo de Quirófano en los días que se vigilan (los
 * que se ven y sus vecinos, `useCargaMs`), se lee solo lo de quienes cambiaron (con el registro de cambios) o,
 * si no basta, de nuevo la página (tema `quirofano:<unidad>`; sin canal, el sondeo de la huella); el teléfono trae
 * su propia escucha (vuelve a leer solo la semana que muestra).
 */
export function MiServicioConectado({
  carga: deLaPagina,
  oficial,
  yo,
  programarInicial,
  ...props
}: {
  carga: CargaMiServicio;
  /** La programación oficial que toca, solo a moderadores. */
  oficial: LecturaOficial | null;
  /** Quien mira: lo suyo no se relee dos veces. */
  yo: string | null;
  solicitaExterna: boolean;
  programarInicial: string | null;
  inicioBarra?: ReactNode;
  rutaAjustes: string | null;
}) {
  const llegada = useLlegadaDeProgramar(programarInicial);
  // Al volver, mientras llega lo de ahora: lo que se releyó aquí después de que llegó la página.
  const { ultimo, alReleer } = useRelecturas<CargaMiServicio>();
  const carga = ultimo ?? deLaPagina;
  useCirujanosEnVivo(deLaPagina.huella, yo);
  const franja = useOficialEnVivo(oficial, deLaPagina.huella, yo);
  return (
    <MiServicio
      carga={carga}
      oficial={franja}
      yo={yo}
      alReleer={alReleer}
      enVivo={(v) => <Escucha {...v} yo={yo} carga={carga} />}
      urgencias={(u) =>
        u ? (
          <BotonUrgencias
            zona={u.zona}
            guardiaTexto={u.guardiaTexto}
            urgencias={u.urgencias}
            sinCerrar={u.sinCerrar}
          />
        ) : null
      }
      programarInicial={llegada.id}
      llegada={llegada.n}
      alSoltarLlegada={llegada.alSoltar}
      {...props}
    />
  );
}

function Escucha({
  huella,
  desde,
  hasta,
  releerUnos,
  yo,
  carga,
}: {
  huella: string | null;
  desde: string;
  hasta: string;
  releerUnos: OpcionesPagina["releerUnos"];
  yo: string | null;
  carga: CargaMiServicio;
}) {
  useQuirofanoEnVivo(huella, desde, hasta, yo, {
    pantalla: "miServicio",
    enPantalla: carga,
    releerUnos,
  });
  return null;
}
