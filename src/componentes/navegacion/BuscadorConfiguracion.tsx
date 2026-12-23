"use client";

import { useState, type ReactNode } from "react";
import { BarraBusqueda, FilaLista, Lista } from "@/componentes/ui";
import { buscarAjustes, parte } from "@/lib/navegacion/configuracion";

export const MARCADOR_BUSCAR = "Buscar en configuración";

/**
 * «Buscar en configuración» de la página (teléfono): con algo escrito, los ajustes que coinciden
 * (cada uno lleva a su lugar); sin nada, la lista de partes que recibe. En escritorio el buscador
 * vive en la barra lateral, así que aquí se esconde (`soloTelefono`).
 */
export function BuscadorConfiguracion({
  children,
  soloTelefono = true,
}: {
  children: ReactNode;
  soloTelefono?: boolean;
}) {
  const [consulta, setConsulta] = useState("");
  const hallados = buscarAjustes(consulta);
  return (
    <>
      <div className={soloTelefono ? "md:hidden" : undefined}>
        <BarraBusqueda
          valor={consulta}
          alCambiar={setConsulta}
          marcador={MARCADOR_BUSCAR}
          etiqueta={MARCADOR_BUSCAR}
        />
      </div>
      {consulta.trim() ? (
        <Lista titulo="Ajustes">
          {hallados.length ? (
            hallados.map((a) => (
              <FilaLista
                key={`${a.titulo}|${a.href}`}
                href={a.href}
                icono={parte(a.parte).icono}
                colorIcono={parte(a.parte).color}
                titulo={a.titulo}
                detalle={a.donde}
              />
            ))
          ) : (
            <FilaLista
              titulo={
                <span className="text-texto-secundario">Nada coincide con «{consulta.trim()}»</span>
              }
            />
          )}
        </Lista>
      ) : (
        children
      )}
    </>
  );
}
