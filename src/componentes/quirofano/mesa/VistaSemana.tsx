"use client";

import { libresEnLaMesa } from "@/lib/dominio/quirofano/mesa/contadores";
import { servicioUnicoDeSala } from "@/lib/dominio/quirofano/mesa/salas";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  HORARIO_DE_FABRICA,
  aMinutos,
  abrevTurno,
  rotuloTurno,
} from "@/lib/dominio/quirofano/mesa/horario";
import type { HorarioMin, Turno as TurnoNombre } from "@/lib/dominio/quirofano/mesa/tipos";
import { Tocable } from "../Tocable";
import { useMesa, type ContextoMesa } from "./contexto";
import { Turno } from "./Turno";
import {
  TURNOS_MESA,
  anchoDeTurno,
  claveTurno,
  diaCortoTitulo,
  esFinDeSemana,
  fechaTitulo,
  horasCortas,
  horasLargas,
  horasPapel,
  jornadaDeFecha,
  plural,
} from "./util";

/** Libres de un día (o de un turno del día) en todas las salas. */
export function libresDelDia(m: ContextoMesa, fecha: string, turno?: TurnoNombre): number {
  const n = m.lectura.reglas.espaciosPorTurno;
  let total = 0;
  for (const s of m.lectura.salas)
    for (const t of turno ? [turno] : TURNOS_MESA) {
      const x = m.turnos.get(claveTurno(s.id, fecha, t));
      if (x) total += libresEnLaMesa(x, n);
    }
  return total;
}

/** Cirugías puestas en el día (un turno completo cuenta una). */
export function programadasDelDia(m: ContextoMesa, fecha: string): number {
  let total = 0;
  for (const s of m.lectura.salas)
    for (const t of TURNOS_MESA) {
      const x = m.turnos.get(claveTurno(s.id, fecha, t));
      if (x) total += x.espacios.filter((e) => e.cirugia).length;
    }
  return total;
}

/** El horario que se rotula en el encabezado: el de la primera sala que abre ese turno. */
function horarioDe(m: ContextoMesa, fecha: string, turno: TurnoNombre): HorarioMin {
  for (const s of m.lectura.salas) {
    const x = m.turnos.get(claveTurno(s.id, fecha, turno));
    if (x?.abierto) return x.horario;
  }
  return aMinutos(HORARIO_DE_FABRICA[turno]);
}

/** «propia de TyO» si los chips de la sala admiten a un solo servicio (sala propia, S4). */
function soloDe(m: ContextoMesa, salaId: string, dias: string[]): string | null {
  const sh = servicioUnicoDeSala(
    dias.flatMap((f) => TURNOS_MESA.map((t) => m.turnos.get(claveTurno(salaId, f, t)))),
  );
  return sh ? (m.servicios.get(sh)?.abreviatura ?? null) : null;
}

/**
 * La rejilla de la mesa: una columna de salas fija a la izquierda y, por día, sus tres turnos. En
 * Semana cada día es una tarjeta; en Día, una sola tarjeta más ancha. Los renglones de cada sala
 * miden lo del turno con más espacios: las franjas coinciden entre días y nada se encima.
 *
 * En Semana el ancho de cada día sale del ancho disponible: caben N días ENTEROS (nunca uno cortado),
 * todos de la misma medida y con un mínimo legible por turno; el resto se alcanza desplazando de
 * lado, que se detiene al inicio de cada día.
 */
export function Rejilla({ dias, grande }: { dias: string[]; grande: boolean }) {
  const m = useMesa();
  const ref = useRef<HTMLDivElement>(null);
  const [tw, setTw] = useState<number | null>(null);
  const nDias = dias.length;
  useLayoutEffect(() => {
    const rej = ref.current;
    const lienzo = rej?.parentElement;
    if (grande || !rej || !lienzo) return;
    const calcular = () => {
      const cs = getComputedStyle(rej);
      const v = (k: string) => parseFloat(cs.getPropertyValue(k)) || 0;
      setTw(
        anchoDeTurno(lienzo.clientWidth, nDias, {
          g: v("--mesa-g"),
          sw: v("--mesa-sw"),
          dg: v("--mesa-dg"),
          min: v("--mesa-tw-min"),
          max: v("--mesa-tw-max"),
        }),
      );
    };
    const ro = new ResizeObserver(calcular);
    ro.observe(lienzo);
    ro.observe(rej);
    return () => ro.disconnect();
  }, [grande, nDias]);
  const salas = [...m.lectura.salas].sort(
    (a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre),
  );
  const cols = [grande ? "var(--mesa-sw)" : "calc(var(--mesa-g) + var(--mesa-sw))"];
  for (let i = 0; i < dias.length; i++) {
    if (!grande) cols.push("var(--mesa-dg)");
    for (let k = 0; k < 3; k++)
      cols.push(grande ? "minmax(var(--mesa-tw), 1fr)" : "var(--mesa-tw)");
  }
  const filas = 2 + salas.length;
  const celdas: React.ReactNode[] = [];
  const en = (col: string | number, fila: string | number): CSSProperties => ({
    gridColumn: col,
    gridRow: fila,
  });
  celdas.push(
    <div
      key="tarjeta-salas"
      className="mesa-tarjeta"
      data-salas
      style={en(1, `1 / span ${filas}`)}
      aria-hidden="true"
    />,
    <div key="esq" className="mesa-esq" style={en(1, 1)} aria-hidden="true" />,
    <div key="esq2" className="mesa-esq" data-dos style={en(1, 2)} aria-hidden="true" />,
  );
  if (!grande)
    celdas.push(
      <div
        key="canal"
        className="mesa-canal"
        style={en(1, `1 / span ${filas}`)}
        aria-hidden="true"
      />,
    );
  let c = 2;
  const columnas: { fecha: string; turno: TurnoNombre; col: number; ti: number }[] = [];
  for (const fecha of dias) {
    if (!grande) c++;
    const c0 = c;
    const libres = libresDelDia(m, fecha);
    const jornada = esFinDeSemana(fecha) ? "Jornada acumulada" : "Entre semana";
    const hoy = !m.copia && fecha === m.hoy;
    if (!grande) {
      celdas.push(
        <div
          key={`t-${fecha}`}
          className="mesa-tarjeta"
          data-hoy={hoy || undefined}
          style={en(`${c0} / span 3`, `1 / span ${filas}`)}
          aria-hidden="true"
        />,
        <Tocable
          key={`h-${fecha}`}
          quieta={m.copia}
          className="mesa-hd"
          data-hoy={hoy || undefined}
          style={en(`${c0} / span 3`, 1)}
          onClick={() => m.irADia(fecha)}
          aria-label={
            m.copia
              ? `${fechaTitulo(fecha)}, ${jornada.toLowerCase()}`
              : `${fechaTitulo(fecha)}, ${jornada.toLowerCase()}, ${libres} ${plural(libres, "libre", "libres")}: ver el día`
          }
          data-mesa-pista={m.copia ? undefined : `Ver el ${fechaTitulo(fecha).toLowerCase()}`}
        >
          <span className="mesa-hd-in">
            <span className="mesa-hd-dn">{diaCortoTitulo(fecha)}</span>
            <span className="mesa-hd-sb">{jornada}</span>
            {m.copia ? null : (
              <span className="mesa-hd-lb" data-cero={libres === 0 || undefined}>
                {libres} {plural(libres, "libre", "libres")}
              </span>
            )}
          </span>
        </Tocable>,
      );
    } else {
      const prog = programadasDelDia(m, fecha);
      celdas.push(
        <div
          key={`h-${fecha}`}
          className="mesa-hd"
          data-grande
          style={en(`1 / span ${1 + 3 * dias.length}`, 1)}
        >
          <span className="mesa-hd-l1">
            <span className="mesa-hd-dn">{fechaTitulo(fecha)}</span>
            <span className="mesa-hd-sb">{jornada}</span>
          </span>
          <span className="mesa-hd-res">
            <span className="mesa-pildora" data-verde={libres > 0 || undefined}>
              <b>{libres}</b> {plural(libres, "libre", "libres")}
            </span>
            <span className="mesa-pildora">
              <b>{prog}</b> {plural(prog, "programada", "programadas")}
            </span>
          </span>
        </div>,
      );
    }
    TURNOS_MESA.forEach((turno, ti) => {
      const col = c0 + ti;
      columnas.push({ fecha, turno, col, ti });
      const h = horarioDe(m, fecha, turno);
      const j = jornadaDeFecha(fecha);
      const lt = libresDelDia(m, fecha, turno);
      const pista = `${rotuloTurno(turno, j)}: aprovechable ${horasLargas(h)} · en papel ${horasPapel(h)}${m.copia ? "" : ` · ${lt} ${plural(lt, "libre", "libres")}`}`;
      celdas.push(
        <div
          key={`ht-${fecha}-${turno}`}
          className="mesa-ht"
          data-grande={grande || undefined}
          data-sep={ti > 0 || undefined}
          style={en(col, 2)}
          data-mesa-pista={pista}
          aria-label={pista}
          tabIndex={-1}
        >
          {grande ? (
            <>
              <span className="mesa-ht-tn">
                <b>{rotuloTurno(turno, j)}</b>
                <span>{horasLargas(h)}</span>
              </span>
              <span className="mesa-ht-lt" data-cero={lt === 0 || undefined}>
                {lt} {plural(lt, "libre", "libres")}
              </span>
            </>
          ) : (
            <>
              <b>{abrevTurno(turno, j)}</b>
              {j === "entre_semana" ? <span>{horasCortas(h)}</span> : null}
            </>
          )}
        </div>,
      );
    });
    c += 3;
  }
  salas.forEach((sala, k) => {
    const fila = 3 + k;
    const franja = k % 2 === 1;
    const solo = soloDe(m, sala.id, dias);
    let libres = 0;
    if (grande)
      for (const f of dias)
        for (const t of TURNOS_MESA) {
          const x = m.turnos.get(claveTurno(sala.id, f, t));
          if (x) libres += libresEnLaMesa(x, m.lectura.reglas.espaciosPorTurno);
        }
    celdas.push(
      <div
        key={`s-${sala.id}`}
        className="mesa-rl"
        data-franja={franja || undefined}
        data-division={k > 0 || undefined}
        data-grande={grande || undefined}
        style={en(1, fila)}
      >
        <b>{sala.nombre}</b>
        {grande ? (
          <span className="mesa-rl-lb" data-cero={libres === 0 || undefined}>
            {libres} {plural(libres, "libre", "libres")}
          </span>
        ) : null}
        {solo ? <small className="mesa-rl-solo">propia de {solo}</small> : null}
      </div>,
    );
    for (const o of columnas)
      celdas.push(
        <Turno
          key={`c-${sala.id}-${o.fecha}-${o.turno}`}
          salaId={sala.id}
          fecha={o.fecha}
          turno={o.turno}
          grande={grande}
          franja={franja}
          separador={o.ti > 0}
          division={k > 0}
          estilo={en(o.col, fila)}
        />,
      );
  });
  return (
    <div
      className="mesa-rej"
      data-grande={grande || undefined}
      ref={ref}
      style={{
        gridTemplateColumns: cols.join(" "),
        ...(tw && !grande ? { ["--mesa-tw" as string]: `${tw}px` } : {}),
      }}
      data-mesa-rejilla
    >
      {celdas}
    </div>
  );
}

export function VistaSemana() {
  const m = useMesa();
  return <Rejilla dias={m.lectura.dias} grande={false} />;
}
