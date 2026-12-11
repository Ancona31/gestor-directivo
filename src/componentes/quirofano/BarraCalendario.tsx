"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Icono } from "@/componentes/ui";

export type VistaTablero = "dia" | "semana" | "mes";

/** Pantallas pequeñas (≤ 760 px, como la maqueta): sin vista de mes, cola y tablero en pestañas. */
export const CONSULTA_TELEFONO = "(max-width: 760px)";

function suscribir(cb: () => void) {
  const m = window.matchMedia(CONSULTA_TELEFONO);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

/** ¿Pantalla pequeña? (en el servidor, no). */
export function useEsTelefono(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA_TELEFONO).matches,
    () => false,
  );
}

export interface PropsBarraCalendario {
  vista: VistaTablero;
  alCambiarVista: (v: VistaTablero) => void;
  /** «Semana del 14 al 20 de diciembre», «Lunes 14 de diciembre», «Diciembre 2026». */
  titulo: string;
  alAnterior: () => void;
  alSiguiente: () => void;
  puedeAnterior: boolean;
  puedeSiguiente: boolean;
  /** Sin «Mes» (pantallas pequeñas: Ángel, 10-dic). */
  sinMes: boolean;
  /** «Ir a la semana que se programa». */
  alIrASemanaProgramable?: () => void;
  /** «Solo las salas y las cirugías de Ortopedia.» */
  nota?: string;
  /** Atajos junto a «Ir a la semana…» (Q3A: «Hoy» y «Mañana»). */
  extra?: ReactNode;
}

const ETIQUETAS: Record<VistaTablero, [string, string]> = {
  dia: ["Día anterior", "Día siguiente"],
  semana: ["Semana anterior", "Semana siguiente"],
  mes: ["Mes anterior", "Mes siguiente"],
};

/** Barra del calendario: flechas, título y Día | Semana | Mes (misma del modo colegiado). */
export function BarraCalendario({
  vista,
  alCambiarVista,
  titulo,
  alAnterior,
  alSiguiente,
  puedeAnterior,
  puedeSiguiente,
  sinMes,
  alIrASemanaProgramable,
  nota,
  extra,
}: PropsBarraCalendario) {
  const [ant, sig] = ETIQUETAS[vista];
  const vistas: { v: VistaTablero; t: string }[] = [
    { v: "dia", t: "Día" },
    { v: "semana", t: "Semana" },
    ...(sinMes ? [] : [{ v: "mes" as const, t: "Mes" }]),
  ];
  return (
    <div>
      <div className="qx-calb">
        <div className="qx-calnav">
          <button
            type="button"
            className="qx-cnb"
            onClick={alAnterior}
            disabled={!puedeAnterior}
            aria-label={ant}
            data-pista={ant}
          >
            <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
          </button>
          <button
            type="button"
            className="qx-cnb"
            onClick={alSiguiente}
            disabled={!puedeSiguiente}
            aria-label={sig}
            data-pista={sig}
          >
            <Icono nombre="chevron-derecha" tamano={18} />
          </button>
          <h2 aria-live="polite">{titulo}</h2>
        </div>
        <div className="qx-calseg" role="group" aria-label="Vista del calendario">
          {vistas.map(({ v, t }) => (
            <button
              key={v}
              type="button"
              aria-pressed={vista === v}
              onClick={() => alCambiarVista(v)}
            >
              {v === "semana" ? <Icono nombre="calendario" tamano={15} /> : null}
              {t}
            </button>
          ))}
        </div>
      </div>
      {alIrASemanaProgramable || nota || extra ? (
        <div className="qx-calx">
          {extra}
          {alIrASemanaProgramable ? (
            <button type="button" onClick={alIrASemanaProgramable}>
              Ir a la semana que se programa
            </button>
          ) : null}
          {nota ? <span>{nota}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
