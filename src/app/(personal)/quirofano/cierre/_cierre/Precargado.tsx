"use client";

import { useState, type ReactNode } from "react";
import { Icono } from "@/componentes/ui";

export interface FilaPrecargada {
  clave: string;
  k: string;
  v: string;
  /** La pregunta completa, para cambiarlo. */
  cuerpo: ReactNode;
  /** Se abre sola: algo de ella falta y se intentó guardar. */
  abierta?: boolean;
}

/**
 * Lo que «Salió como se planeó» contestó y lo que ya venía puesto, a la vista en renglones (teléfono):
 * tocar uno abre su pregunta ahí mismo para cambiarla antes de guardar.
 */
export function Precargado({ filas }: { filas: FilaPrecargada[] }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <section className="cz-qb" aria-label="Ya contestado" data-precargado="">
      <h3 className="cz-qt">
        Ya contestado <small>toca para cambiar</small>
      </h3>
      <div className="cz-grp">
        {filas.map((f) => {
          const ver = abierta === f.clave || f.abierta === true;
          return (
            <div key={f.clave} className="cz-ya" data-fila={f.clave}>
              <button
                type="button"
                className="cz-set cz-ya-b"
                aria-expanded={ver}
                onClick={() => setAbierta((x) => (x === f.clave ? null : f.clave))}
              >
                <span className="cz-ya-k">{f.k}</span>
                <span className="cz-ya-v">{f.v}</span>
                <Icono nombre="chevron-abajo" tamano={14} grosor={2.4} />
              </button>
              {ver ? <div className="cz-ya-c">{f.cuerpo}</div> : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
