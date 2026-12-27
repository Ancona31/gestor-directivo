"use client";

/**
 * El egreso: con cirugía programada, la alerta y su hoja; sin ella, el embudo de siempre (1461). Si otra persona la programa o la
 * quita mientras esto está abierto, se cambia de uno a otro y se dice por qué: lo contestado era para lo que se veía antes.
 */
import { useState } from "react";
import { Aviso } from "@/componentes/ui";
import { avisoCirugiaCambio, type CirugiaDelEgreso } from "@/lib/dominio/censo/egreso-con-cirugia";
import { EgresoConCirugia } from "./EgresoConCirugia";
import { EmbudoEgreso, type PacienteSalida } from "./EmbudosSalida";
import type { ContextoEgreso } from "./flujo-salidas";

export function EgresoDelPaciente(props: {
  p: PacienteSalida;
  contexto: ContextoEgreso;
  cirugias: readonly CirugiaDelEgreso[];
}) {
  const { p, contexto, cirugias } = props;
  const tiene = cirugias.length > 0;
  const [alAbrir] = useState(tiene);
  const [cambio, setCambio] = useState(false);
  if (tiene !== alAbrir && !cambio) setCambio(true);
  const texto = cambio ? avisoCirugiaCambio(tiene) : null;
  const aviso = texto ? (
    <div data-prueba="cirugia-cambio" className="mb-3">
      <Aviso tono="atencion" titulo={texto.titulo} anunciar="cortes">
        {texto.detalle}
      </Aviso>
    </div>
  ) : null;
  return tiene ? (
    <EgresoConCirugia p={p} contexto={contexto} cirugias={cirugias} aviso={aviso} />
  ) : (
    <EmbudoEgreso p={p} contexto={contexto} aviso={aviso} />
  );
}
