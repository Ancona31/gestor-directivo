import { Fragment } from "react";

/**
 * Un texto cuyas palabras no se parten: «Hernández-Villanueva» o «L4-L5» baja entera al siguiente renglón en
 * vez de cortarse en su guion (regla de colisiones del jefe en el teléfono).
 */
export function PalabrasEnteras({ texto }: { texto: string }) {
  return texto.split(" ").map((p, i) => (
    <Fragment key={i}>
      {i ? " " : null}
      {p.includes("-") ? <span className="inline-block max-w-full">{p}</span> : p}
    </Fragment>
  ));
}
