import Link from "next/link";
import type { ReactNode } from "react";
import { Boton, clases, clasesBoton } from "@/componentes/ui";
import {
  detalleDeLaAlerta,
  tituloDeLaAlerta,
  type CirugiaDelEgreso,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";

/** Lo común de la tarjeta de quien tiene cirugía programada: al egresar (1461) y al retirar o anular (1464). */
export const cajaDesplazable =
  "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-5 pb-3";
export const pieFijo = "flex shrink-0 flex-col gap-2 px-4 pt-2 pb-5";

export function Encabezado({
  id,
  titulo,
  grande,
  children,
}: {
  id: string;
  titulo: string;
  grande?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="px-1">
      <h2
        id={id}
        data-titulo
        tabIndex={-1}
        className={clases(
          "text-balance text-texto outline-none",
          grande ? "text-titulo-1" : "text-titulo-2",
        )}
      >
        {titulo}
      </h2>
      <p className="mt-1 text-subencabezado text-texto-secundario">{children}</p>
    </div>
  );
}

export function Cancelar({
  texto,
  alCancelar,
  disabled,
}: {
  texto: string;
  alCancelar: () => void;
  disabled?: boolean;
}) {
  return (
    <Boton
      variante="gris"
      ancho="completo"
      tamano="grande"
      forma="redondeada"
      onClick={alCancelar}
      disabled={disabled}
    >
      <span className="flex flex-col items-center py-1">
        Cancelar
        <span className="text-pie font-normal text-texto">{texto}</span>
      </span>
    </Boton>
  );
}

/** Ya pasó su hora y nadie la cerró: primero se dice si se operó. */
export function PorCerrar({
  paciente,
  cirugia,
  idTitulo,
  antes,
  alCancelar,
}: {
  paciente: string;
  cirugia: CirugiaDelEgreso;
  idTitulo: string;
  /** «Antes de egresarlo». */
  antes: string;
  alCancelar: () => void;
}) {
  return (
    <>
      <div data-desplazable className={cajaDesplazable}>
        <Encabezado id={idTitulo} titulo={tituloDeLaAlerta(cirugia)}>
          {detalleDeLaAlerta(paciente, cirugia)}
        </Encabezado>
        <p className="px-1 text-cuerpo text-texto">
          Puede que ya lo operaran. {antes}, cierra la cirugía. Si no se operó, ahí mismo lo dices.
        </p>
      </div>
      <div className={pieFijo}>
        <Link
          href={`${RUTA_CIERRE}/${cirugia.id}`}
          className={clasesBoton({ ancho: "completo", tamano: "grande", forma: "redondeada" })}
        >
          Cerrar la cirugía
        </Link>
        <Cancelar texto="No cambia nada" alCancelar={alCancelar} />
      </div>
    </>
  );
}
