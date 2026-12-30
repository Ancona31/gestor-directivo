"use client";

import type { ReactNode } from "react";
import { Boton, Icono } from "@/componentes/ui";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import {
  Atras,
  Ayuda,
  Cuando,
  Cuidado,
  Delicado,
  EnProgramacion,
  EnRevision,
  Final,
  Informes,
  INFORMES,
  LoSuyo,
  SE_SUSPENDIO,
  Solo,
  Titulo,
  YA_PROGRAMADA,
  YaPasoSuDia,
} from "./piezas";
import { SinRed, useAlDia } from "./Revisar";
import type { Pedir } from "./usePaciente";

/** Cómo va su paciente en piso. Con fecha, abrirla cuenta como que ya la vio. */
export function Piso({
  inicio: { piso, delicado, nombre, turno, haySuTurno, sinTurno },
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
  const fecha = piso?.va?.fecha ?? null;
  const hora = piso?.va?.hora ?? null;
  const { queda, leer } = useAlDia(pedir, fecha && `${fecha} ${hora}`);

  const atras = <Atras alVolver={alVolver} />;
  if (!piso || queda === "sinRed")
    return (
      <>
        {atras}
        {queda === "sinRed" ? <SinRed alReintentar={leer} /> : queda === "listo" ? revisar : null}
      </>
    );
  if (delicado)
    return (
      <>
        {atras}
        <Delicado />
      </>
    );
  const { va } = piso;
  // Sin nada suyo que decir, solo que está en piso.
  const hay = va && (va.estado !== "espera" || va.ya.length || va.faltan.length || va.listo);
  const enProgramacion = va?.estado === "en_programacion";
  const suspendida = va?.estado === "suspendida";
  return (
    <>
      {atras}
      {hay ? (
        <>
          <div>
            <Titulo>{`Así va ${nombre}`}</Titulo>
            <Ayuda>{`Actualizado ${va.actualizado}`}</Ayuda>
          </div>
          {fecha ? (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-titulo-3 font-semibold">{YA_PROGRAMADA}</h2>
              <Cuando que="Fecha probable" fecha={fecha} hora={hora} />
              <Cuidado>Puede cambiar sin previo aviso, incluso un día antes.</Cuidado>
            </section>
          ) : enProgramacion ? (
            <EnProgramacion />
          ) : va.pasoEl ? (
            <YaPasoSuDia fecha={va.pasoEl} />
          ) : suspendida ? (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-titulo-3 font-semibold">{SE_SUSPENDIO}</h2>
              <EnRevision />
            </section>
          ) : null}
          {va.ya.length ? <LoSuyo titulo="Ya está" cuales={va.ya} ya /> : null}
          {va.faltan.length ? (
            <LoSuyo titulo="Falta" cuales={va.faltan} valoraciones={va.valoraciones} />
          ) : null}
          {va.listo ? (
            <p className="esquina-continua flex gap-2.5 rounded-grupo bg-verde-suave px-4 py-3.5 text-titulo-3 font-semibold text-verde-texto">
              <Icono nombre="cheque" tamano={24} className="mt-0.5 shrink-0" />
              Listo, en espera de que le asignen fecha
            </p>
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
