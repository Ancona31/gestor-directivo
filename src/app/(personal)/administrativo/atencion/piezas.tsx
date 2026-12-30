import type { ReactNode } from "react";
import { telefonoLegible } from "@/lib/dominio/atencion";

/** Lo que escribió el paciente, tal cual. */
export const Cita = ({ children }: { children: string }) => (
  <blockquote className="rounded-md bg-relleno px-3.5 py-3 text-subencabezado whitespace-pre-line [overflow-wrap:anywhere]">
    {children}
  </blockquote>
);

export const Dato = ({ nombre, children }: { nombre: string; children: ReactNode }) => (
  <div className="rounded-md bg-relleno px-3.5 py-2.5">
    <dt className="text-pie text-texto-secundario">{nombre}</dt>
    <dd className="text-cuerpo font-semibold tabular-nums [overflow-wrap:anywhere]">{children}</dd>
  </div>
);

export const Telefono = ({
  numero,
  antes,
  otro,
}: {
  numero: string | null;
  antes?: string | null;
  /** El que dejaron desde otro aparato. */
  otro?: string | null;
}) => (
  <Dato nombre="Teléfono">
    {numero ? (
      <a href={`tel:${numero}`} className="text-acento">
        {telefonoLegible(numero)}
      </a>
    ) : (
      "No lo ha dejado"
    )}
    {antes ? (
      <small className="block text-pie font-normal text-texto-secundario">
        {`Cambió su teléfono. Antes: ${telefonoLegible(antes)}`}
      </small>
    ) : null}
    {otro ? (
      <small className="block text-pie font-normal text-texto-secundario">
        {`Desde otro teléfono dejaron: ${telefonoLegible(otro)}`}
      </small>
    ) : null}
  </Dato>
);
