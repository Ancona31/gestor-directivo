import type { ReactNode } from "react";
import { Icono } from "@/componentes/ui";

/** Una pregunta del cierre: título, nota corta y, tras intentar guardar, lo que falta en rojo. */
export function Pregunta({
  titulo,
  nota,
  pendiente,
  falta,
  children,
  id,
}: {
  titulo: ReactNode;
  nota?: ReactNode;
  pendiente?: boolean;
  /** Mensaje en rojo (solo tras intentar guardar). */
  falta?: string | null;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      className="cz-qb"
      data-pendiente={pendiente ? "" : undefined}
      data-falta={falta ? "" : undefined}
      data-pregunta={id}
    >
      <h3 className="cz-qt">
        {titulo}
        {nota ? <small>{nota}</small> : null}
      </h3>
      {children}
      {falta ? (
        <p className="cz-qf" role="alert">
          <Icono nombre="atencion" tamano={15} />
          {falta}
        </p>
      ) : null}
    </section>
  );
}
