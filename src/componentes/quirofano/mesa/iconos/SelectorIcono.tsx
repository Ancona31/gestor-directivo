"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { BarraBusqueda, Hoja } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { buscarIconos } from "./catalogo";
import { IconoServicio } from "./IconoServicio";
import "./iconos.css";

export interface PropsSelectorIcono {
  abierto: boolean;
  alCerrar(): void;
  /** El servicio al que se le pone el icono (su nombre y su color). */
  servicio: {
    nombre: string;
    abreviatura: string;
    color: number;
    opera: boolean;
    icono: string | null;
  };
  /** Se elige con un toque; null = «Sin icono» (quedan las siglas). */
  alElegir(icono: string | null): void;
  /** Arriba de la rejilla (p. ej. las siglas del servicio, junto al icono). */
  cabecera?: ReactNode;
}

/**
 * Selector del icono de un servicio (maqueta v10, «Icono de …»): buscador sin acentos («angio»,
 * «quemados»), «Sin icono» y la rejilla por categorías. Un toque elige y cierra; el elegido se ve
 * en el color del servicio, como en su chip.
 */
export function SelectorIcono({
  abierto,
  alCerrar,
  servicio,
  alElegir,
  cabecera,
}: PropsSelectorIcono) {
  const [q, setQ] = useState("");
  const categorias = useMemo(() => buscarIconos(q), [q]);
  const c = colorDe(servicio);
  const estilo = { "--sel-serv": `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
  const elegir = (icono: string | null) => {
    alElegir(icono);
    setQ("");
    alCerrar();
  };
  return (
    <Hoja
      abierto={abierto}
      alCerrar={() => {
        setQ("");
        alCerrar();
      }}
      titulo={`Icono de ${servicio.nombre}`}
      descripcion="Se ve en la mesa, la cola y el equilibrio. En lo impreso van solo las siglas."
      tamano="grande"
      detentes={["completa"]}
    >
      <div className="sel-icono" style={estilo} data-selector-icono="">
        {cabecera}
        <div className="sel-cabeza">
          <BarraBusqueda
            valor={q}
            alCambiar={setQ}
            marcador="Hueso, quemados…"
            etiqueta="Buscar icono"
            className="sel-buscar"
          />
          <button
            type="button"
            className="sel-op sel-sin"
            aria-pressed={servicio.icono === null}
            onClick={() => elegir(null)}
          >
            <span className="sel-siglas" aria-hidden="true">
              {servicio.abreviatura}
            </span>
            <span className="sel-nombre">Sin icono</span>
          </button>
        </div>
        {categorias.length === 0 ? (
          <p className="sel-vacio" role="status">
            Ningún icono se llama así. Prueba con la parte del cuerpo o la especialidad.
          </p>
        ) : (
          categorias.map((cat) => (
            <section key={cat.categoria} aria-label={cat.categoria}>
              <h3 className="sel-cat">{cat.categoria}</h3>
              <div className="sel-rejilla">
                {cat.iconos.map((i) => (
                  <button
                    key={i.clave}
                    type="button"
                    className="sel-op"
                    aria-pressed={servicio.icono === i.clave}
                    data-icono-opcion={i.clave}
                    onClick={() => elegir(i.clave)}
                  >
                    <IconoServicio icono={i.clave} tamano={26} etiqueta={i.nombre} decorativo />
                    <span className="sel-nombre">{i.nombre}</span>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </Hoja>
  );
}
