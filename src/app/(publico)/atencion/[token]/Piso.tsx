"use client";

import { useEffect, type ReactNode } from "react";
import { Boton } from "@/componentes/ui";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import {
  Atras,
  Ayuda,
  Cuando,
  Cuidado,
  Final,
  Informes,
  INFORMES,
  LoSuyo,
  Solo,
  Titulo,
} from "./piezas";
import type { Pedir } from "./usePaciente";

/** Cómo va su paciente en piso. Con fecha, abrirla cuenta como que ya la vio. */
export function Piso({
  inicio: { piso, nombre, turno, haySuTurno, sinTurno },
  pedir,
  alVolver,
  alVerTurno,
  alSacarTurno,
  sacando,
  aviso,
}: {
  inicio: InicioDelPaciente;
  pedir: Pedir;
  alVolver: () => void;
  alVerTurno: () => void;
  alSacarTurno: () => void;
  sacando: boolean;
  aviso: ReactNode;
}) {
  const fecha = piso?.va?.fecha ?? null;
  const hora = piso?.va?.hora ?? null;
  useEffect(() => {
    if (fecha) void pedir({ que: "fecha" });
  }, [fecha, hora, pedir]);

  const atras = <Atras alVolver={alVolver} />;
  if (!piso)
    return (
      <>
        {atras}
        <Titulo>Su paciente en piso</Titulo>
        <Solo titulo="Hoy no aparece en piso" texto="Pregunte en el módulo de informes." />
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
              <Cuando que="Fecha probable de su cirugía" fecha={fecha} hora={hora} />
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
