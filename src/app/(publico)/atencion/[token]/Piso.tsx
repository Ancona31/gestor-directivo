"use client";

import { useEffect, type ReactNode } from "react";
import { Boton } from "@/componentes/ui";
import { diaCompleto } from "@/lib/dominio/atencion";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import {
  Atras,
  Ayuda,
  Cuidado,
  Final,
  Informes,
  INFORMES,
  LoSuyo,
  Solo,
  Tarjeta,
  Titulo,
} from "./piezas";
import { useAlDia } from "./Revisar";
import type { Pedir } from "./usePaciente";

/** Cómo va su paciente en piso. Con fecha, abrirla cuenta como que ya la vio. */
export function Piso({
  inicio: { piso, nombre, turno, haySuTurno, sinTurno },
  revisar,
  pedir,
  alVolver,
  alVerTurno,
  alSacarTurno,
  sacando,
  aviso,
}: {
  inicio: InicioDelPaciente;
  /** Lo que sale si no hay nada que mostrar. */
  revisar: ReactNode;
  pedir: Pedir;
  alVolver: () => void;
  alVerTurno: () => void;
  alSacarTurno: () => void;
  sacando: boolean;
  aviso: ReactNode;
}) {
  const listo = useAlDia(pedir);
  const fecha = piso?.va?.fecha ?? null;
  useEffect(() => {
    if (fecha) void pedir({ que: "fecha" });
  }, [fecha, pedir]);

  const atras = <Atras alVolver={alVolver} />;
  if (!piso)
    return (
      <>
        {atras}
        {listo ? revisar : null}
      </>
    );
  const { va } = piso;
  const hay = va && (va.ya.length || va.faltan.length || fecha);
  return (
    <>
      {atras}
      {hay ? (
        <>
          <div>
            <Titulo>{`Así va ${nombre}`}</Titulo>
            <Ayuda>{`Actualizado ${va.actualizado}`}</Ayuda>
          </div>
          {va.ya.length ? <LoSuyo titulo="Ya está" cuales={va.ya} ya /> : null}
          {va.faltan.length ? <LoSuyo titulo="Falta" cuales={va.faltan} /> : null}
          {fecha ? (
            <>
              <Tarjeta>
                <p className="text-cuerpo text-texto-secundario">Fecha probable de su cirugía</p>
                <p className="text-titulo-grande font-bold text-balance">{diaCompleto(fecha)}</p>
              </Tarjeta>
              <Cuidado>Puede cambiar sin previo aviso, incluso un día antes.</Cuidado>
            </>
          ) : null}
          <Informes />
        </>
      ) : (
        <Solo titulo={`${nombre} está en piso`} texto={INFORMES} />
      )}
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
  );
}
