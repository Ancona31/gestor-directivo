"use client";

import { useId, useRef } from "react";
import { useAdoptarValor } from "@/componentes/ui/useAdoptarValor";
import { OBSERVACIONES_MAX } from "@/lib/dominio/quirofano/solicitud-externa";

/**
 * Lo que el médico quiere que sepa la jefatura (Ángel, 29-dic): opcional, al final de la solicitud.
 * El proveedor no lo ve.
 */
export function ObservacionesJefatura({
  valor,
  alCambiar,
}: {
  valor: string;
  alCambiar: (v: string) => void;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  useAdoptarValor(ref, valor, alCambiar);
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
        <label htmlFor={id}>Observaciones para la jefatura</label>
      </h3>
      <textarea
        ref={ref}
        id={id}
        rows={3}
        maxLength={OBSERVACIONES_MAX}
        autoComplete="off"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        aria-describedby={`${id}-ayuda`}
        className="esquina-continua block field-sizing-content max-h-72 min-h-24 w-full resize-none rounded-grupo border-0 bg-superficie px-4 py-3 text-cuerpo text-texto outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foco"
        data-campo="observaciones"
      />
      <p id={`${id}-ayuda`} className="px-4 text-pie text-texto-secundario">
        Opcional. Lo lee la jefatura; el proveedor no lo ve. Lo del material se escribe en Material.
      </p>
    </section>
  );
}
