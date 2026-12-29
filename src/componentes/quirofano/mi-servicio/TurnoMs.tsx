"use client";

import type { CSSProperties, ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { espaciosALaVista, hayLugar } from "@/lib/dominio/quirofano/mesa/lleno";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import type { TurnoMs as DatosTurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { IconoTurnoCompleto } from "../mesa/TiempoDeSala";
import { diaLargo, jornadaDeFecha } from "../mesa/util";
import { ChipMs, NoRealizadaMs } from "./ChipMs";
import { useMiServicio } from "./contexto";
import { RanuraPrestado } from "./RanuraPrestado";
import { duracionCorta } from "./util";

type Espacio = DatosTurnoMs["espacios"][number];

export interface PropsTurnoMs {
  /** El turno leído (undefined: la sala no abre ese turno ese día). */
  turno: DatosTurnoMs | undefined;
  salaId: string;
  salaNombre: string;
  fecha: string;
  nombreTurno: Turno;
  grande?: boolean;
  /** Columna de la rejilla y primer renglón; cuántos renglones tiene el turno. */
  col: number;
  fila: number;
  renglones: number;
  /** Renglón de las no realizadas de este turno (si la rejilla lo reservó). */
  filaNr?: number;
}

const en = (col: number, fila: number, span = 1): CSSProperties => ({
  gridColumn: col,
  gridRow: span > 1 ? `${fila} / span ${span}` : fila,
});

/**
 * Un turno de una sala propia en la rejilla por renglones (S1): cada espacio en su renglón (todos de
 * la misma medida en la fila de la sala, así nada se encima entre días); turno completo, un chip
 * alto; «Sin turno» y «Cerrada», una celda gris. Las suspendidas y canceladas de hoy y de días
 * pasados van debajo, atenuadas. Con algo tomado o arrastrándose, los «+» dicen si cabe o por qué no
 * y, en un turno vacío, aparece la pastilla «Turno completo».
 */
export function TurnoMs(p: PropsTurnoMs) {
  const m = useMiServicio();
  const { turno: t, col, fila, renglones, grande = false } = p;
  const lugar = `${p.salaNombre}, ${diaLargo(p.fecha).toLowerCase()} ${Number(p.fecha.slice(8))}, ${rotuloTurno(p.nombreTurno, jornadaDeFecha(p.fecha)).toLowerCase()}`;
  const colocando = !!m.destinos;
  const celdas: ReactNode[] = [];
  const base = `${p.salaId}-${p.fecha}-${p.nombreTurno}`;
  if (!t || !t.abierto) {
    const texto = colocando ? "Turno cerrado" : t?.cerrado ? "Cerrada" : "Sin turno";
    celdas.push(
      <div
        key={`${base}-sin`}
        className="ms-bl"
        data-sin
        data-cerrada={t?.cerrado || undefined}
        data-grande={grande || undefined}
        data-ms-turno={`${p.salaId}|${p.fecha}|${p.nombreTurno}`}
        style={en(col, fila, renglones)}
        role="img"
        aria-label={`${lugar}: ${t?.cerrado ? "sala cerrada ese día" : "sin turno"}`}
        data-mesa-pista={t?.cerrado ? "Sala cerrada ese día" : "La sala no abre este turno"}
      >
        {texto}
      </div>,
    );
    return <>{celdas}</>;
  }
  const llave = `${t.salaId}|${t.fecha}|${t.turno}`;
  if (t.turnoCompleto) {
    const e = t.espacios[0];
    celdas.push(
      <div
        key={`${base}-c`}
        className="ms-cel"
        data-ms-turno={llave}
        style={en(col, fila, renglones)}
      >
        <EspacioMs turno={t} e={e} grande={grande} lugar={`${lugar}, turno completo`} />
      </div>,
    );
  } else {
    // Lleno o con 0 minutos no se ofrece lugar; la última cirugía ocupa lo que queda de la celda.
    const lugares = espaciosALaVista(t);
    const alto = (i: number) =>
      !hayLugar(t) && i === lugares.length - 1 ? Math.max(1, renglones - i) : 1;
    lugares.forEach((e, i) =>
      celdas.push(
        <div
          key={`${base}-${e.espacio}-${e.extra ? "x" : "b"}`}
          className="ms-cel"
          data-ms-turno={llave}
          style={en(col, fila + i, alto(i))}
        >
          <EspacioMs
            turno={t}
            e={e}
            grande={grande}
            lugar={`${lugar}, ${e.extra ? `espacio ${e.espacio} (extra)` : `espacio ${e.espacio}`}`}
          />
        </div>,
      ),
    );
    // La pastilla «Turno completo» sobre un turno vacío mientras se coloca algo.
    const dc = m.destinosCompleto?.get(claveDestino(t.salaId, t.fecha, t.turno, 1));
    if (dc?.ok)
      celdas.push(
        <div
          key={`${base}-pc`}
          className="ms-pastilla-w"
          style={en(col, fila, Math.min(renglones, Math.max(2, t.espacios.length)))}
        >
          <button
            type="button"
            className="ms-pastilla"
            data-ms-soltar={`completo|${claveDestino(t.salaId, t.fecha, t.turno, 1)}`}
            data-ms-completo={llave}
            aria-label={`${lugar}: poner como turno completo`}
            data-mesa-pista="Suelta aquí para ocupar el turno completo"
            onClick={() => m.tocarCompleto(t)}
          >
            <IconoTurnoCompleto activo={false} n={2} chico />
            Turno completo
          </button>
        </div>,
      );
  }
  if (p.filaNr && t.noRealizadas.length)
    celdas.push(
      <div key={`${base}-nr`} className="ms-nrs" style={en(col, p.filaNr)}>
        {t.noRealizadas.map((c) => (
          <NoRealizadaMs key={c.programacionId} cirugia={c} />
        ))}
      </div>,
    );
  return <>{celdas}</>;
}

function EspacioMs({
  turno: t,
  e,
  grande,
  lugar,
}: {
  turno: DatosTurnoMs;
  e: Espacio;
  grande: boolean;
  lugar: string;
}) {
  // Lo prestado va primero: ya tomado trae también la cirugía de otro servicio (en lectura).
  if (e.prestamo) return <RanuraPrestado prestamo={e.prestamo} grande={grande} />;
  if (e.cirugia) return <ChipMs cirugia={e.cirugia} grande={grande} turno={t} lugar={lugar} />;
  if (e.bloqueo) {
    const texto = "Lugar guardado mientras se autoriza un cambio";
    return (
      <span
        className="ms-bl"
        data-bloqueo
        data-grande={grande || undefined}
        role="img"
        aria-label={`${lugar}: ${texto}`}
        data-mesa-pista={texto}
      >
        <Icono nombre="candado" tamano={14} />
      </span>
    );
  }
  return <Libre turno={t} e={e} grande={grande} lugar={lugar} />;
}

function Libre({
  turno: t,
  e,
  grande,
  lugar,
}: {
  turno: DatosTurnoMs;
  e: Espacio;
  grande: boolean;
  lugar: string;
}) {
  const m = useMiServicio();
  const clave = claveDestino(t.salaId, t.fecha, t.turno, e.espacio);
  const pasado = t.fecha < m.hoy;
  const quedan = duracionCorta(t.quedanMin);
  const desde = e.inicioMin !== null ? hhmm(e.inicioMin) : null;
  if (m.destinos) {
    // Colocando (tomada o arrastrando): válido en verde; si no, su motivo.
    const d = m.destinos.get(clave) ?? {
      ok: false as const,
      motivo: pasado ? "Día pasado" : "No disponible",
    };
    if (!d.ok)
      return (
        <span
          className="ms-bl"
          data-libre
          data-ms-destino="no"
          data-ms-soltar={`espacio|${clave}`}
          data-grande={grande || undefined}
          role="img"
          aria-label={`${lugar}: ${d.motivo}`}
          data-mesa-pista={d.motivo}
        >
          <span className="ms-bl-t">{d.motivo}</span>
        </span>
      );
    return (
      <button
        type="button"
        className="ms-bl"
        data-libre
        data-ms-libre={clave}
        data-ms-destino="ok"
        data-ms-soltar={`espacio|${clave}`}
        data-grande={grande || undefined}
        aria-label={`${lugar}: cabe aquí`}
        data-mesa-pista={desde ? `Cabe · desde ${desde}` : "Cabe aquí"}
        onClick={() => m.tocarLibre(t, e.espacio)}
      >
        <Icono nombre="mas" tamano={16} grosor={1.9} />
      </button>
    );
  }
  if (m.copia) {
    const texto = `Libre · quedan ${quedan}`;
    return (
      <span
        className="ms-bl"
        data-libre
        data-grande={grande || undefined}
        role="img"
        aria-label={`${lugar}: ${texto}`}
      >
        <span className="ms-bl-lt">{texto}</span>
      </span>
    );
  }
  if (pasado || !m.puede) {
    const texto = pasado ? "Libre · el día ya pasó" : "Libre";
    return (
      <span
        className="ms-bl"
        data-libre
        data-tenue
        data-grande={grande || undefined}
        role="img"
        aria-label={`${lugar}: ${texto}`}
        data-mesa-pista={texto}
      >
        <span className="ms-bl-t">Libre</span>
      </span>
    );
  }
  const pista = e.extra
    ? `Espacio extra · quedan ${quedan} en el turno`
    : `Libre${desde ? ` · desde ${desde}` : ""} · quedan ${quedan}`;
  return (
    <button
      type="button"
      className="ms-bl"
      data-libre
      data-ms-libre={clave}
      data-extra={e.extra || undefined}
      data-grande={grande || undefined}
      aria-label={`${lugar}: ${pista}. Toca para programar`}
      data-mesa-pista={pista}
      onClick={() => m.tocarLibre(t, e.espacio)}
    >
      <Icono nombre="mas" tamano={16} grosor={1.9} />
      {grande ? <span className="ms-bl-lt">{pista}</span> : null}
    </button>
  );
}
