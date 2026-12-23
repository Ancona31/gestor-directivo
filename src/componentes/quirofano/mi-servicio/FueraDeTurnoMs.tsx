"use client";

import type { CSSProperties } from "react";
import type { CirugiaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { FUERA_DE_TURNO } from "@/lib/dominio/quirofano/mi-servicio/fuera-de-turno";
import { diaLargo } from "../mesa/util";
import { ChipMs } from "./ChipMs";
import { useMiServicio } from "./contexto";

/** Las cirugías de un día sin un turno abierto donde pintarse: el chip de siempre; tocarlo abre su ficha. */
export function FueraDeTurnoMs({
  cirugias,
  fecha,
  grande = false,
  estilo,
}: {
  cirugias: CirugiaMs[];
  fecha: string;
  grande?: boolean;
  estilo: CSSProperties;
}) {
  const l = useMiServicio().lectura!;
  const dia = `${diaLargo(fecha).toLowerCase()} ${Number(fecha.slice(8))}`;
  return (
    <div className="ms-fuera" data-ms-fuera={fecha} style={estilo}>
      {cirugias.map((c) => (
        <div key={c.programacionId} className="ms-cel">
          <ChipMs
            cirugia={c}
            grande={grande}
            lugar={`${l.salas.find((s) => s.id === c.salaId)?.nombre ?? "Sala"}, ${dia}, ${FUERA_DE_TURNO.toLowerCase()}`}
          />
        </div>
      ))}
    </div>
  );
}
