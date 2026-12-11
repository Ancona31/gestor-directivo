"use client";

import { useId, useState } from "react";
import { buscarServicios } from "@/lib/dominio/quirofano/pantalla-configuracion";
import type { ServicioHospital } from "@/lib/dominio/quirofano/servicios-hospital";
import { Abreviatura } from "./Piezas";

/**
 * Buscador del catálogo de servicios (maqueta `svPicker`): busca al escribir, por nombre o
 * abreviatura y sin importar acentos; Enter elige el primero. Los de `primero` (los que ya
 * tienen casillas en la sala) van arriba.
 */
export function BuscadorServicio({
  servicios,
  marcador,
  alElegir,
  abierto = false,
  primero = [],
  deshabilitado,
}: {
  servicios: readonly ServicioHospital[];
  marcador: string;
  alElegir: (id: string) => void;
  /** Muestra la lista aunque no se haya escrito nada. */
  abierto?: boolean;
  primero?: readonly string[];
  deshabilitado?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const id = useId();
  const hallados = buscarServicios(servicios, texto);
  const lista = [
    ...hallados.filter((s) => primero.includes(s.id)),
    ...hallados.filter((s) => !primero.includes(s.id)),
  ];
  const mostrar = abierto || texto.trim() !== "";
  return (
    <div className="cq-buscador">
      <input
        type="search"
        className="cq-campo"
        placeholder={marcador}
        aria-label={marcador}
        aria-controls={id}
        autoComplete="off"
        spellCheck={false}
        value={texto}
        disabled={deshabilitado}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && lista[0]) {
            e.preventDefault();
            alElegir(lista[0].id);
            setTexto("");
          }
        }}
      />
      {mostrar ? (
        <div className="cq-opciones" id={id} role="listbox" aria-label="Servicios del hospital">
          {lista.length ? (
            lista.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="option"
                aria-selected={i === 0 && texto.trim() !== ""}
                className="cq-opcion"
                onClick={() => {
                  alElegir(s.id);
                  setTexto("");
                }}
              >
                <Abreviatura servicio={s} />
                <span>{s.nombre}</span>
              </button>
            ))
          ) : (
            <p className="cq-pie" style={{ padding: "10px 12px", margin: 0 }}>
              Ningún servicio con «{texto.trim()}».
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
