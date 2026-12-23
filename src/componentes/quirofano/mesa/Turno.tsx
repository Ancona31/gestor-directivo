"use client";

import type { CSSProperties } from "react";
import { espaciosALaVista, hayLugar } from "@/lib/dominio/quirofano/mesa/lleno";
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
  /** Raya de arriba: separa esta sala de la anterior. */
  division: boolean;
}

/**
 * La celda de un turno: un renglón por espacio (1, 2, 3… = extras), que crece si el procedimiento
 * pide más. Turno completo: un solo chip alto. La sala que no abre: «Sin turno».
 */
export function Turno({
  salaId,
  fecha,
  turno,
  grande,
  estilo,
  franja,
  separador,
  division,
}: PropsTurno) {
  const m = useMesa();
  const n = m.lectura.reglas.espaciosPorTurno;
  const clave = claveTurno(salaId, fecha, turno);
  const t = m.turnos.get(clave);
  // Los destinos al arrastrar: todos los lugares, también los que no se pueden (dicen por qué).
  const soltar = (espacio: number) => `espacio|${clave}|${espacio}`;
  const sala = m.salas.get(salaId)?.nombre ?? "Sala";
  const lugar = `${sala}, ${diaLargo(fecha).toLowerCase()} ${Number(fecha.slice(8))}, ${rotuloTurno(turno, jornadaDeFecha(fecha)).toLowerCase()}`;
  const comun = {
    className: "mesa-tu",
    "data-franja": franja || undefined,
    "data-sep": separador || undefined,
    "data-division": division || undefined,
    "data-grande": grande || undefined,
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
          data-ms-soltar={soltar(1)}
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
        <div
          className="mesa-cel"
          style={{ gridRow: `1 / span ${n}` }}
          data-ms-soltar={soltar(e.espacio)}
        >
          <Espacio turno={t} e={e} grande={grande} lugar={lugar} completo />
        </div>
      </div>
    );
  }
  // Sin tiempo no hay «+»: lo último puesto se estira hasta llenar el turno.
  const visibles = espaciosALaVista(t);
  const filas = Math.max(n, visibles.length);
  return (
    <div {...comun} style={{ ...estilo, ["--ne" as string]: filas }}>
      {visibles.map((e, i) => (
        <div
          key={`${e.espacio}-${e.extra ? "x" : "b"}`}
          className="mesa-cel"
          style={{
            gridRow: !hayLugar(t) && i === visibles.length - 1 ? `${i + 1} / -1` : i + 1,
          }}
          data-ms-soltar={soltar(e.espacio)}
        >
          <Espacio turno={t} e={e} grande={grande} lugar={lugar} />
        </div>
      ))}
    </div>
  );
}
