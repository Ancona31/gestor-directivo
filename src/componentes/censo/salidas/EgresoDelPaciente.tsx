"use client";

/**
 * El egreso: con cirugía programada, la alerta y su hoja; sin ella, el embudo de siempre (1590). Si otra persona la programa o la
 * quita mientras esto está abierto, se cambia de uno a otro y se dice por qué: lo contestado era para lo que se veía antes. Si el
 * motivo ya se había dicho y su cirugía sigue igual, no se vuelve a preguntar; si cambió, se avisa.
 */
import { useEffect, useState } from "react";
import { Aviso, leerBorradores, quitarBorrador } from "@/componentes/ui";
import {
  avisoCirugiaCambio,
  avisoDelPrevisto,
  type CirugiaDelEgreso,
  type MotivoPrevisto,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import { BORRADOR_CON_CIRUGIA, EgresoConCirugia } from "./EgresoConCirugia";
import { VERSION_BORRADOR_SALIDA } from "./EmbudoPasos";
import { EmbudoEgreso, type PacienteSalida } from "./EmbudosSalida";
import type { ContextoEgreso } from "./flujo-salidas";

export function EgresoDelPaciente(props: {
  p: PacienteSalida;
  contexto: ContextoEgreso;
  cirugias: readonly CirugiaDelEgreso[];
  previsto: MotivoPrevisto | null;
}) {
  const { p, contexto, cirugias, previsto } = props;
  const tiene = cirugias.length > 0;
  const [alAbrir] = useState(tiene);
  const [cambio, setCambio] = useState(false);
  if (tiene !== alAbrir && !cambio) setCambio(true);
  // Al volver ya no tiene cirugía: lo que se contestó con ella no aplica, y se dice.
  useEffect(() => {
    const id = `${BORRADOR_CON_CIRUGIA}:${p.estanciaId}`;
    if (tiene || !leerBorradores(p.espacio, VERSION_BORRADOR_SALIDA).some((b) => b.id === id))
      return;
    quitarBorrador(p.espacio, id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
    setCambio(true);
  }, [tiene, p.espacio, p.estanciaId]);
  const texto = cambio
    ? avisoCirugiaCambio(tiene)
    : previsto && !previsto.igual
      ? avisoDelPrevisto(previsto, tiene)
      : null;
  const aviso = texto ? (
    <div data-prueba="cirugia-cambio" className="mb-3">
      <Aviso tono="atencion" titulo={texto.titulo} anunciar="cortes">
        {texto.detalle}
      </Aviso>
    </div>
  ) : null;
  return tiene ? (
    <EgresoConCirugia
      p={p}
      contexto={contexto}
      cirugias={cirugias}
      previsto={previsto}
      aviso={aviso}
    />
  ) : (
    <EmbudoEgreso p={p} contexto={contexto} aviso={aviso} />
  );
}
