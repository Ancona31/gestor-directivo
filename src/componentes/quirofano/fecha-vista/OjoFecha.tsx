"use client";

import { BurbujaIcono, Icono } from "@/componentes/ui";
import { textoDeVista } from "@/lib/dominio/quirofano/fecha-vista";
import "./ojo-fecha.css";

/** El paciente ya vio esta fecha desde Atención a pacientes; al tocarlo dice cuándo. Sin `vistaEn` no pinta nada. */
export function OjoFecha({
  vistaEn,
  hoy,
  zona,
  dentroDeControl = true,
}: {
  vistaEn: string | undefined;
  hoy: string;
  zona: string;
  dentroDeControl?: boolean;
}) {
  if (!vistaEn) return null;
  return (
    // La pista vacía: con el cursor en el ojito, la de la tarjeta se quita.
    <span className="ojo-fecha" data-fecha-vista="" data-mesa-pista="">
      <BurbujaIcono
        titulo={textoDeVista(vistaEn, hoy, zona)}
        enTarjeta
        dentroDeControl={dentroDeControl}
        className="ojo-fecha-t"
        datos={{ "data-burbuja-de": "fecha-vista" }}
      >
        <span role="img" aria-label="El paciente ya vio esta fecha">
          <Icono nombre="ojo" tamano={14} grosor={2.2} />
        </span>
      </BurbujaIcono>
    </span>
  );
}
