"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { abrevTurno, rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  cirugiasFueraDeTurno,
  FUERA_DE_TURNO,
} from "@/lib/dominio/quirofano/mi-servicio/fuera-de-turno";
import { diaCortoTitulo, fechaTitulo, jornadaDeFecha, plural } from "../mesa/util";
import { useMiServicio } from "./contexto";
import { FranjaColegiada } from "./FranjaColegiada";
import { FueraDeTurnoMs } from "./FueraDeTurnoMs";
import { EtiquetaOfrecido } from "./prestamos/Etiquetas";
import { TurnoMs } from "./TurnoMs";
import {
  anchoDeDia,
  claveTurnoMs,
  renglonesDeTurno,
  resumenDia,
  textoSalaDia,
  turnosDeSala,
} from "./util";

const en = (col: number | string, fila: number | string): CSSProperties => ({
  gridColumn: col,
  gridRow: fila,
});

/**
 * Los días que se ven a la vez, a lo más (los demás, de lado): tres en laptop, cinco en proyector o
 * monitor grande. Así cada procedimiento se lee completo.
 */
const diasALaVista = (ancho: number) => (ancho < 1200 ? 3 : 5);

/**
 * Semana (por defecto): una tarjeta por día (L–D, todas de la misma medida: días enteros a la vista,
 * unos tres en laptop y cinco en proyector, y los demás de lado dentro del calendario; abre en hoy o
 * en el día elegido) y, por sala propia, sus turnos en renglones (cada
 * espacio un renglón, igual en todos los días: nada se encima). Debajo, «Fuera de turno» (solo si hay
 * alguna) y la franja «En la colegiada»
 * en lectura. Encabezados de día y columna de salas fijos al desplazar.
 */
export function VistaSemanaMs({ senalHoy }: { senalHoy: number }) {
  const m = useMiServicio();
  const l = m.lectura!;
  const ref = useRef<HTMLDivElement>(null);
  const [dw, setDw] = useState<number | null>(null);
  useLayoutEffect(() => {
    const rej = ref.current;
    const lienzo = rej?.parentElement;
    if (!rej || !lienzo) return;
    const calcular = () => {
      const cs = getComputedStyle(rej);
      const v = (k: string) => parseFloat(cs.getPropertyValue(k)) || 0;
      setDw(
        anchoDeDia(
          lienzo.clientWidth - v("--ms-pad") - v("--ms-hueco") + 2,
          {
            etiqueta: v("--ms-lw") + v("--ms-hueco"),
            hueco: v("--ms-hueco"),
            min: v("--ms-dw-min"),
            max: v("--ms-dw-max"),
          },
          diasALaVista(lienzo.clientWidth),
        ),
      );
    };
    calcular();
    const ro = new ResizeObserver(calcular);
    ro.observe(lienzo);
    return () => ro.disconnect();
  }, []);
  // Hoy (o el día elegido) a la vista: al abrir, al cambiar de semana y al tocar «Hoy».
  const vistoHoy = useRef(senalHoy);
  const listo = dw !== null;
  const lunes = l.dias[0];
  const elegido = l.dias.includes(m.dia) ? m.dia : lunes;
  useLayoutEffect(() => {
    const lienzo = ref.current?.parentElement;
    if (!listo || !lienzo) return;
    const dia = (f: string) =>
      ref.current?.querySelector<HTMLElement>(`.ms-dia[data-dia="${f}"]`)?.offsetLeft ?? 0;
    const suave =
      vistoHoy.current !== senalHoy &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    vistoHoy.current = senalHoy;
    lienzo.scrollTo({
      left: dia(elegido) - dia(lunes),
      behavior: suave ? "smooth" : "instant",
    });
  }, [listo, lunes, elegido, senalHoy]);

  const n = l.reglas.espaciosPorTurno;
  const dias = l.dias;
  const salas = [...l.salas].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  const celdas: ReactNode[] = [];
  let fila = 2;
  for (const s of salas) {
    const filaSala = fila++;
    celdas.push(
      <div key={`s-${s.id}`} className="ms-rl" data-ms-sala={s.id} style={en(1, filaSala)}>
        <b>{s.nombre}</b>
        <small>propia de {l.servicio.abreviatura}</small>
        <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} compacta />
      </div>,
    );
    dias.forEach((f, k) =>
      celdas.push(
        <div key={`sc-${s.id}-${f}`} className="ms-sc" style={en(2 + k, filaSala)}>
          {textoSalaDia(m.turnos, s.id, f)}
        </div>,
      ),
    );
    for (const tn of turnosDeSala(m.turnos, s.id, dias)) {
      const ts = dias.map((f) => m.turnos.get(claveTurnoMs(s.id, f, tn)));
      const renglones = Math.max(...ts.map((t) => renglonesDeTurno(t, n)));
      const conNr = ts.some((t) => t && t.noRealizadas.length > 0);
      const h = ts.find((t) => t?.abierto)?.horario;
      celdas.push(
        <EtiquetaTurno
          key={`t-${s.id}-${tn}`}
          turno={tn}
          fecha={dias[0]}
          inicio={h ? hhmm(h.P) : null}
          fin={h ? hhmm(h.F) : null}
          estilo={{ gridColumn: 1, gridRow: `${fila} / span ${renglones}` }}
        />,
      );
      dias.forEach((f, k) =>
        celdas.push(
          <TurnoMs
            key={`c-${s.id}-${f}-${tn}`}
            turno={ts[k]}
            salaId={s.id}
            salaNombre={s.nombre}
            fecha={f}
            nombreTurno={tn}
            col={2 + k}
            fila={fila}
            renglones={renglones}
            filaNr={conNr ? fila + renglones : undefined}
          />,
        ),
      );
      fila += renglones + (conNr ? 1 : 0);
    }
  }
  // Solo si hay alguna: lo que no tiene un turno abierto donde pintarse.
  const fuera = cirugiasFueraDeTurno(l);
  if (fuera.length) {
    const filaFuera = fila++;
    celdas.push(
      <div key="fu" className="ms-rl" data-ms-fuera-titulo style={en(1, filaFuera)}>
        <b>{FUERA_DE_TURNO}</b>
      </div>,
    );
    dias.forEach((f, k) =>
      celdas.push(
        <FueraDeTurnoMs
          key={`fu-${f}`}
          cirugias={fuera.filter((c) => c.fecha === f)}
          fecha={f}
          estilo={en(2 + k, filaFuera)}
        />,
      ),
    );
  }
  const filaFranja = fila++;
  celdas.push(
    <div key="fr" className="ms-rl" data-ms-franja-titulo style={en(1, filaFranja)}>
      <b>En la colegiada</b>
      <small>solo lectura</small>
    </div>,
  );
  dias.forEach((f, k) =>
    celdas.push(
      <div key={`fr-${f}`} className="ms-fr-cel" style={en(2 + k, filaFranja)}>
        <FranjaColegiada fecha={f} />
      </div>,
    ),
  );
  const filas = fila - 1;
  // Tarjetas de los días (detrás) y encabezados.
  const fondos: ReactNode[] = [];
  dias.forEach((f, k) => {
    const hoy = f === m.hoy;
    const festivo = l.festivos[f] ?? null;
    const r = resumenDia(l, f);
    fondos.push(
      <div
        key={`d-${f}`}
        className="ms-dia"
        data-dia={f}
        data-hoy={hoy || undefined}
        data-festivo={festivo ? "" : undefined}
        style={en(2 + k, `1 / span ${filas}`)}
        aria-hidden="true"
      />,
    );
    const sub = f < m.hoy ? `${r.operadas} ${plural(r.operadas, "operada", "operadas")}` : null;
    celdas.push(
      <button
        key={`h-${f}`}
        type="button"
        className="ms-hd"
        data-hoy={hoy || undefined}
        data-festivo={festivo ? "" : undefined}
        data-ms-dia={f}
        style={en(2 + k, 1)}
        onClick={() => m.irADia(f)}
        aria-label={`${fechaTitulo(f)}${festivo ? `, ${festivo}` : ""}: ver el día`}
        data-mesa-pista={`Ver el ${fechaTitulo(f).toLowerCase()}`}
      >
        <span className="ms-hd-l1">
          <b>{diaCortoTitulo(f)}</b>
          {hoy ? <span className="ms-hoy">Hoy</span> : null}
          {festivo ? (
            <span className="ms-tag" data-tono="naranja">
              {festivo}
            </span>
          ) : null}
        </span>
        <span className="ms-hd-l2">
          {sub ?? (
            <>
              <b data-cero={r.libres === 0 || undefined}>
                {r.libres} {plural(r.libres, "libre", "libres")}
              </b>{" "}
              <span className="ms-nw">
                · {r.cirugias} {plural(r.cirugias, "cirugía", "cirugías")}
              </span>
            </>
          )}
        </span>
      </button>,
    );
  });
  return (
    <div
      ref={ref}
      className="ms-rej"
      data-ms-rejilla="semana"
      style={{
        gridTemplateColumns: `var(--ms-lw) repeat(${dias.length}, var(--ms-dw))`,
        ...(dw ? { ["--ms-dw" as string]: `${dw}px` } : {}),
      }}
    >
      <div className="ms-esq" style={en(1, 1)} aria-hidden="true" />
      <div className="ms-canal" style={en(1, `1 / span ${filas}`)} aria-hidden="true" />
      {fondos}
      {celdas}
    </div>
  );
}

export function EtiquetaTurno({
  turno,
  fecha,
  inicio,
  fin,
  estilo,
}: {
  turno: Turno;
  fecha: string;
  inicio: string | null;
  fin: string | null;
  estilo: CSSProperties;
}) {
  const j = jornadaDeFecha(fecha);
  const pista = `${rotuloTurno(turno, j)}${inicio && fin ? `: ${inicio}–${fin}` : ""}`;
  return (
    <div className="ms-tl" style={estilo} aria-label={pista} data-mesa-pista={pista} tabIndex={-1}>
      <b>{abrevTurno(turno, j)}</b>
      {inicio ? <span>{inicio}</span> : null}
      {fin ? <span>{fin}</span> : null}
    </div>
  );
}
