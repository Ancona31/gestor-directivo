"use client";

import { Icono } from "@/componentes/ui";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { duracionTexto } from "./util";

/**
 * «Tiempo de sala» y «Turno completo» juntos (correcciones de Ángel, 19-dic): la misma opción, con
 * el mismo icono (los cuadros del turno que se funden en uno), en los tres sitios donde se decide
 * cuánto ocupa una cirugía: la hoja del «+» (la cola de un turno vacío), el detalle de una de la
 * cola y el aviso de arriba al tomarla, y la ficha de una ya colocada.
 */

/** Los N espacios del turno; prendido, fundidos en uno. */
export function IconoTurnoCompleto({
  activo,
  n = 2,
  chico = false,
}: {
  activo: boolean;
  n?: number;
  chico?: boolean;
}) {
  return (
    <span
      className="mesa-prev"
      data-completo={activo || undefined}
      data-chico={chico || undefined}
      aria-hidden="true"
    >
      {Array.from({ length: Math.max(2, Math.min(n, 4)) }, (_, k) => (
        <i key={k} />
      ))}
    </span>
  );
}

/**
 * El interruptor «Turno completo» compacto (un toque). `motivo`: por qué no se puede (deshabilitado
 * y en su burbuja); sin él, la burbuja dice qué hace.
 */
export function BotonTurnoCompleto({
  activo,
  alCambiar,
  n = 2,
  motivo = null,
  deshabilitado = false,
}: {
  activo: boolean;
  alCambiar(v: boolean): void;
  n?: number;
  motivo?: string | null;
  deshabilitado?: boolean;
}) {
  const pista =
    motivo ??
    (activo
      ? `Ocupará los ${n} espacios del turno. Toca para volver a un espacio`
      : `Junta los ${n} espacios del turno en uno, para una cirugía larga`);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      className="mesa-tc"
      disabled={deshabilitado || (!!motivo && !activo)}
      onClick={() => alCambiar(!activo)}
      aria-label={`Turno completo: ${pista}`}
      data-mesa-pista={pista}
      data-turno-completo=""
    >
      <IconoTurnoCompleto activo={activo} n={n} chico />
      <span>Turno completo</span>
    </button>
  );
}

/** «− 2 h +» de 15 en 15 (15 a 960 min). */
export function PasoDuracion({ valor, alCambiar }: { valor: number; alCambiar(v: number): void }) {
  return (
    <span className="mesa-paso" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
      <button
        type="button"
        aria-label="Quitar 15 minutos"
        data-mesa-pista="Quitar 15 minutos"
        disabled={valor <= 15}
        onClick={() => alCambiar(Math.max(15, valor - 15))}
      >
        <Icono nombre="menos" tamano={14} />
      </button>
      <b>{duracionTexto(valor)}</b>
      <button
        type="button"
        aria-label="Agregar 15 minutos"
        data-mesa-pista="Agregar 15 minutos"
        disabled={valor >= 960}
        onClick={() => alCambiar(Math.min(960, valor + 15))}
      >
        <Icono nombre="mas" tamano={14} />
      </button>
    </span>
  );
}

/**
 * El control completo: el tiempo de sala con «− / +» (o fijo, si no se puede cambiar) y, a su lado,
 * «Turno completo».
 */
export function ControlTiempoSala({
  duracion,
  alDuracion,
  completo,
  alCompleto,
  n,
  motivoCompleto = null,
}: {
  duracion: number;
  /** Sin él, el tiempo se ve fijo. */
  alDuracion?: (v: number) => void;
  completo: boolean;
  /** Sin él, no se ofrece «Turno completo». */
  alCompleto?: (v: boolean) => void;
  n: number;
  motivoCompleto?: string | null;
}) {
  return (
    <span className="mesa-ts" data-tiempo-sala="">
      {alDuracion ? (
        <PasoDuracion valor={duracion} alCambiar={alDuracion} />
      ) : (
        <b className="tabular-nums">{duracionTexto(duracion)}</b>
      )}
      {alCompleto ? (
        <BotonTurnoCompleto
          activo={completo}
          alCambiar={alCompleto}
          n={n}
          motivo={motivoCompleto}
        />
      ) : null}
    </span>
  );
}
