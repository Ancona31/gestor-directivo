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
export function EstadoVacio({ titulo, descripcion, icono = "bandeja", accion, className }: PropsEstadoVacio) {
  return (
    <div className={clases("flex flex-col items-center gap-3 px-6 py-10 text-center", className)}>
      <span className="flex size-14 items-center justify-center rounded-full bg-superficie-hundida text-texto-secundario">
        <Icono nombre={icono} tamano={28} grosor={1.8} />
      </span>
      <div className="flex max-w-sm flex-col gap-1">
        <p className="text-subtitulo text-texto">{titulo}</p>
        {descripcion ? <p className="text-nota text-texto-secundario">{descripcion}</p> : null}
      </div>
      {accion ? <div className="mt-1">{accion}</div> : null}
    </div>
  );
}
