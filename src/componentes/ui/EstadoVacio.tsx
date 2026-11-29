import type { ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

export interface PropsEstadoVacio {
  titulo: ReactNode;
  descripcion?: ReactNode;
  icono?: NombreIcono;
  /** Lo siguiente que la persona puede hacer, normalmente un Boton. */
  accion?: ReactNode;
  className?: string;
}

/** Lo que se ve cuando no hay nada: dice por qué y qué hacer. */
export function EstadoVacio({
  titulo,
  descripcion,
  icono = "bandeja",
  accion,
  className,
}: PropsEstadoVacio) {
  return (
    <div className={clases("flex flex-col items-center gap-2 px-6 py-12 text-center", className)}>
      <Icono nombre={icono} tamano={52} grosor={1.5} className="mb-2 text-texto-secundario" />
      <div className="flex max-w-sm flex-col gap-1.5">
        <p className="text-titulo-3 font-bold text-texto">{titulo}</p>
        {descripcion ? (
          <p className="text-subencabezado text-texto-secundario">{descripcion}</p>
        ) : null}
      </div>
      {accion ? <div className="mt-3">{accion}</div> : null}
    </div>
  );
}
