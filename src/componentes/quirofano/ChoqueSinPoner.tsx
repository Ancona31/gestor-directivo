"use client";

import type { ReactNode } from "react";
import { Boton, Modal } from "@/componentes/ui";
import { quienYCuando, type Choque } from "@/lib/dominio/guardado";

/**
 * La tarjeta de choque cuando la persona no puede poner lo suyo encima (el código de una cirugía de otro servicio): qué
 * hay, quién lo puso y qué escribió ella. Solo se deja el de ahora.
 */
export function ChoqueSinPoner({
  choque,
  zona,
  titulo,
  descripcion,
  ahora,
  tuyo,
  porque,
  textoDejar,
  alDejar,
  alCerrar,
}: {
  choque: Choque | null;
  zona?: string | null;
  titulo: string;
  descripcion?: string;
  ahora: string;
  tuyo: string;
  porque: string;
  textoDejar: string;
  alDejar: () => void;
  alCerrar: () => void;
}) {
  const dato = choque && choque.tipo !== "egresado" ? choque.datos[0] : null;
  const fila = (cual: string, etiqueta: string, valor: ReactNode, nota: string) => (
    <div
      className="flex gap-3 border-separador px-4 py-3 not-last:border-b"
      data-choque-renglon={cual}
    >
      <dt className="w-18 shrink-0 text-subencabezado leading-[1.375rem] text-texto-secundario">
        {etiqueta}
      </dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-encabezado wrap-anywhere whitespace-pre-line text-texto">
          {valor}
        </span>
        {nota ? <span className="text-pie text-texto-secundario">{nota}</span> : null}
      </dd>
    </div>
  );
  return (
    <Modal
      abierto={choque !== null}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={descripcion}
      tamano="medio"
      acciones={<Boton onClick={alDejar}>{textoDejar}</Boton>}
    >
      <dl
        className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
        data-prueba="choque-de-guardado"
      >
        {fila("ahora", "Ahora", ahora, dato ? quienYCuando(dato, zona) : "")}
        {fila("tuyo", "Lo tuyo", tuyo, `Sin guardar. ${porque}`)}
      </dl>
    </Modal>
  );
}
