"use client";

import type { CSSProperties } from "react";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import type { Turno as TurnoNombre } from "@/lib/dominio/quirofano/mesa/tipos";
import { useMesa } from "./contexto";
import { Espacio } from "./Espacio";
import { claveTurno, diaLargo, jornadaDeFecha } from "./util";

export interface PropsTurno {
  salaId: string;
  fecha: string;
  turno: TurnoNombre;
  grande: boolean;
  /** Atributos de la celda en la rejilla (columna, renglón, franja). */
  estilo: CSSProperties;
  franja: boolean;
  separador: boolean;
}

/**
 * La celda de un turno: renglones fijos (1 = espacio 1, 2 = espacio 2, 3… = extras), todos de la
 * misma medida. Turno completo: un solo chip alto. La sala que no abre: «Sin turno».
 */
export function Turno({ salaId, fecha, turno, grande, estilo, franja, separador }: PropsTurno) {
  const m = useMesa();
  const n = m.lectura.reglas.espaciosPorTurno;
  const t = m.turnos.get(claveTurno(salaId, fecha, turno));
  const sala = m.salas.get(salaId)?.nombre ?? "Sala";
  const lugar = `${sala}, ${diaLargo(fecha).toLowerCase()} ${Number(fecha.slice(8))}, ${rotuloTurno(turno, jornadaDeFecha(fecha)).toLowerCase()}`;
  const comun = {
    className: "mesa-tu",
    "data-franja": franja || undefined,
    "data-sep": separador || undefined,
  };
  if (!t || !t.abierto) {
    return (
      <div {...comun} style={{ ...estilo, ["--ne" as string]: n }}>
        <span
          className="mesa-bl"
          data-sin
          data-grande={grande || undefined}
          style={{ gridRow: `1 / span ${n}` }}
          role="img"
          aria-label={`${lugar}: sin turno`}
          data-mesa-pista={`${sala}: no abre este turno`}
        >
          Sin turno
        </span>
      </div>
    );
  }
  if (t.turnoCompleto) {
    const e = t.espacios[0];
    return (
      <div {...comun} style={{ ...estilo, ["--ne" as string]: n }}>
        <div className="mesa-cel" style={{ gridRow: `1 / span ${n}` }}>
          <Espacio turno={t} e={e} grande={grande} lugar={lugar} completo />
        </div>
      </div>
    );
  }
  const filas = Math.max(n, t.espacios.length);
  return (
    <div {...comun} style={{ ...estilo, ["--ne" as string]: filas }}>
      {t.espacios.map((e, i) => (
        <div
          key={`${e.espacio}-${e.extra ? "x" : "b"}`}
          className="mesa-cel"
          style={{ gridRow: i + 1 }}
        >
          <Espacio turno={t} e={e} grande={grande} lugar={lugar} />
        </div>
      ))}
    </div>
  );
}
