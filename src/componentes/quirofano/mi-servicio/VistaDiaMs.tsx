"use client";

import type { CSSProperties, ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import {
  cirugiasFueraDeTurno,
  FUERA_DE_TURNO,
} from "@/lib/dominio/quirofano/mi-servicio/fuera-de-turno";
import { diaCortoTitulo, fechaTitulo, jornadaDeFecha, plural } from "../mesa/util";
import { useMiServicio } from "./contexto";
import { CambiosDelDiaMs, EstadoDelDia, HojaDelDiaMs, HojasQuirurgicasMs } from "./DiaPublicacion";
import { FranjaColegiada } from "./FranjaColegiada";
import { FueraDeTurnoMs } from "./FueraDeTurnoMs";
import { EtiquetaOfrecido } from "./prestamos/Etiquetas";
import { TurnoMs } from "./TurnoMs";
import { TURNOS, claveTurnoMs, libresDe, renglonesDeTurno, resumenDia, textoSalaDia } from "./util";

const en = (col: number | string, fila: number | string): CSSProperties => ({
  gridColumn: col,
  gridRow: fila,
});

/**
 * Día: los días de la semana arriba (con su número de cirugías), la franja del día (Tentativa o
 * Publicada —lo publica la colegiada al liberar la programación oficial—, «Hoja del día» y «Hojas
 * quirúrgicas»; ninguna en una copia guardada) y la rejilla: los turnos que abre
 * el día en columnas (divididos por una línea) y una tarjeta por sala propia; el chip grande lleva nombre, edad, código,
 * procedimiento y lo que falta. Abajo, «Fuera de turno» (solo si hay alguna) y «En la colegiada» en lectura.
 */
export function VistaDiaMs() {
  const m = useMiServicio();
  const l = m.lectura!;
  const f = l.dias.includes(m.dia) ? m.dia : l.dias[0];
  const n = l.reglas.espaciosPorTurno;
  const salas = [...l.salas].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  const turnos = TURNOS.filter((tn) =>
    salas.some((s) => m.turnos.get(claveTurnoMs(s.id, f, tn))?.abierto),
  );
  const cols = turnos.length ? turnos : (["matutino"] as const);
  const festivo = l.festivos[f] ?? null;
  const publicada = l.publicados[f] ?? null;
  const publicacion = l.publicaciones?.[f] ?? null;
  const pasado = f < m.hoy;
  const r = resumenDia(l, f);

  const celdas: ReactNode[] = [
    <div
      key="th"
      className="ms-th-f"
      style={en(`1 / span ${1 + cols.length}`, 1)}
      aria-hidden="true"
    />,
  ];
  cols.forEach((tn, k) => {
    const ts = salas.map((s) => m.turnos.get(claveTurnoMs(s.id, f, tn)));
    const h = ts.find((t) => t?.abierto)?.horario;
    const libres = pasado ? 0 : ts.reduce((a, t) => a + libresDe(t), 0);
    celdas.push(
      <div key={`ht-${tn}`} className="ms-th" style={en(2 + k, 1)}>
        <b>{rotuloTurno(tn, jornadaDeFecha(f))}</b>
        <span>
          {h ? `${hhmm(h.P)}–${hhmm(h.F)}` : "no abre"}
          {!pasado ? (
            <>
              {" · "}
              <b data-cero={libres === 0 || undefined}>
                {libres} {plural(libres, "libre", "libres")}
              </b>
            </>
          ) : null}
        </span>
      </div>,
    );
  });
  let fila = 2;
  for (const s of salas) {
    const ts = cols.map((tn) => m.turnos.get(claveTurnoMs(s.id, f, tn)));
    const renglones = Math.max(...ts.map((t) => renglonesDeTurno(t, n)));
    const conNr = ts.some((t) => t && t.noRealizadas.length > 0);
    const alto = renglones + (conNr ? 1 : 0);
    // La tarjeta de la sala: un renglón sin contenido de aire arriba y otro abajo.
    const arriba = fila++;
    celdas.push(
      <div
        key={`f-${s.id}`}
        className="ms-sala-f"
        style={en(`1 / span ${1 + cols.length}`, `${arriba} / span ${alto + 2}`)}
        aria-hidden="true"
      />,
      ...cols
        .slice(1)
        .map((tn, k) => (
          <div
            key={`d-${s.id}-${tn}`}
            className="ms-div-t"
            style={en(3 + k, `${arriba} / span ${alto + 2}`)}
            aria-hidden="true"
          />
        )),
    );
    celdas.push(
      <div
        key={`s-${s.id}`}
        className="ms-rl"
        data-ms-sala={s.id}
        style={{ gridColumn: 1, gridRow: `${arriba} / span ${alto + 2}` }}
      >
        <b>{s.nombre}</b>
        <small>{textoSalaDia(m.turnos, s.id, f)}</small>
        <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} compacta />
      </div>,
    );
    cols.forEach((tn, k) =>
      celdas.push(
        <TurnoMs
          key={`c-${s.id}-${tn}`}
          turno={ts[k]}
          salaId={s.id}
          salaNombre={s.nombre}
          fecha={f}
          nombreTurno={tn}
          grande
          col={2 + k}
          fila={fila}
          renglones={renglones}
          filaNr={conNr ? fila + renglones : undefined}
        />,
      ),
    );
    // El renglón de abajo y uno más: la separación con la siguiente sala.
    fila += alto + 2;
  }
  const fuera = cirugiasFueraDeTurno(l, f);
  if (fuera.length) {
    celdas.push(
      <div key="fu" className="ms-rl" data-ms-fuera-titulo style={en(1, fila)}>
        <b>{FUERA_DE_TURNO}</b>
      </div>,
      <FueraDeTurnoMs
        key="fu-c"
        cirugias={fuera}
        fecha={f}
        grande
        estilo={en(`2 / span ${cols.length}`, fila)}
      />,
    );
    fila++;
  }
  const franja = l.franjaColegiada.filter((c) => c.fecha === f);
  if (franja.length) {
    celdas.push(
      <div key="fr" className="ms-rl" data-ms-franja-titulo style={en(1, fila)}>
        <b>En la colegiada</b>
        <small>solo lectura</small>
      </div>,
      <div
        key="fr-c"
        className="ms-fr-cel"
        style={{ gridColumn: `2 / span ${cols.length}`, gridRow: fila }}
      >
        <FranjaColegiada fecha={f} grande />
      </div>,
    );
    fila++;
  }
  const hayCirugias = r.cirugias > 0;
  return (
    <div className="ms-dia-v" data-ms-rejilla="dia">
      {m.copia ? null : (
        <>
          <div className="ms-dias" role="group" aria-label="Días de la semana">
            {l.dias.map((d) => {
              const x = resumenDia(l, d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === f}
                  data-festivo={l.festivos[d] ? "" : undefined}
                  data-ms-dia-pastilla={d}
                  onClick={() => m.irADia(d)}
                  aria-label={`${fechaTitulo(d)}: ${x.cirugias} ${plural(x.cirugias, "cirugía", "cirugías")}`}
                >
                  {diaCortoTitulo(d)} <b>{x.cirugias}</b>
                </button>
              );
            })}
          </div>
          <div className="ms-dia-cab" data-ms-dia-cab={f}>
            <h2>{fechaTitulo(f)}</h2>
            <EstadoDelDia
              publicada={publicada}
              version={publicacion?.version}
              zona={m.zona}
              pasado={pasado}
            />
            {festivo ? (
              <span className="ms-tag" data-tono="naranja">
                {festivo}
              </span>
            ) : null}
            <span className="mesa-gap" />
            {hayCirugias || publicada ? (
              <HojaDelDiaMs
                fecha={f}
                disparador={
                  <button type="button" className="ms-boton" data-hoja-dia="">
                    <Icono nombre="documento" tamano={16} />
                    Hoja del día
                  </button>
                }
              />
            ) : null}
            {m.puede && hayCirugias ? (
              <HojasQuirurgicasMs
                fecha={f}
                disparador={
                  <button type="button" className="ms-boton" data-hojas-quirurgicas="">
                    <Icono nombre="imprimir" tamano={16} />
                    Hojas quirúrgicas
                  </button>
                }
              />
            ) : null}
          </div>
          <CambiosDelDiaMs fecha={f} publicacion={publicacion} puede={m.puede} />
        </>
      )}
      <div
        className="ms-rej"
        data-grande
        style={{ gridTemplateColumns: `var(--ms-lw) repeat(${cols.length}, minmax(0, 1fr))` }}
      >
        {celdas}
      </div>
    </div>
  );
}
