"use client";

import type { ReactNode } from "react";
import { Boton } from "@/componentes/ui";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import { Atras, Final } from "./piezas";
import { SinRed, useAlDia } from "./Revisar";
import { SuPaciente } from "./SuPaciente";
import type { Pedir } from "./usePaciente";

/** Cómo va su paciente en piso. Con fecha, abrirla cuenta como que ya la vio. */
export function Piso({
  inicio: { piso, nombre, turno, haySuTurno, sinTurno },
  servicio,
  revisar,
  pedir,
  alVolver,
  alVerTurno,
  alSacarTurno,
  sacando,
  aviso,
}: {
  inicio: InicioDelPaciente;
  servicio: string;
  /** Lo que sale si no hay nada que mostrar. */
  revisar: ReactNode;
  pedir: Pedir;
  alVolver: () => void;
  alVerTurno: () => void;
  alSacarTurno: () => void;
  sacando: boolean;
  aviso: ReactNode;
}) {
  const fecha = piso?.va?.fecha ?? null;
  const { queda, leer } = useAlDia(pedir, fecha && `${fecha} ${piso?.va?.hora}`);

  const atras = <Atras alVolver={alVolver} />;
  // Lo de antes no se enseña como si fuera de ahora.
  if (queda === "espera") return atras;
  if (!piso || queda === "sinRed")
    return (
      <>
        {atras}
        {queda === "sinRed" ? <SinRed alReintentar={leer} /> : revisar}
      </>
    );
  // Grave, o ya no lo lleva este servicio: no hay turno que ofrecer.
  const sinPie =
    piso.aviso === "delicado" || piso.aviso === "otro_servicio" || piso.aviso === "egreso";
  return (
    <>
      {atras}
      <SuPaciente piso={piso} nombre={nombre} servicio={servicio} />
      {sinPie ? null : (
        <>
          {aviso}
          <Final>
            {turno ? (
              <Boton variante="gris" tamano="grande" ancho="completo" onClick={alVerTurno}>
                {`Ver mi turno: ${turno.numero}`}
              </Boton>
            ) : haySuTurno ? (
              <Boton
                variante="gris"
                tamano="grande"
                ancho="completo"
                cargando={sacando}
                onClick={alSacarTurno}
              >
                Sacar turno con el jefe
              </Boton>
            ) : (
              <p className="px-2 text-center text-cuerpo text-texto-secundario">{sinTurno}</p>
            )}
          </Final>
        </>
      )}
    </>
  );
}
