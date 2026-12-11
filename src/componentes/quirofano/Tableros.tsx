"use client";

import { Fragment, useState } from "react";
import { Icono } from "@/componentes/ui";
import {
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  diaSemana,
  esFinDeSemana,
  fechaLarga,
  inicioDeMes,
  lunesDe,
  mayuscula,
  sumarDias,
} from "@/lib/dominio/quirofano/dia";
import {
  elementosDelTurno,
  estadisticasDia,
  ventanaEnSala,
  type ElementoTurno,
} from "@/lib/dominio/quirofano/tablero/ocupacion";
import type {
  CirugiaTablero,
  ContextoTablero,
  SalaTablero,
} from "@/lib/dominio/quirofano/tablero/tipos";
import {
  duracionCorta,
  horaDeMinuto,
  NOMBRE_TURNO,
  textoHorario,
  type TurnoQuirurgico,
} from "@/lib/dominio/quirofano/tiempo";
import { Desplazable } from "./Desplazable";
import { TarjetaCirugia } from "./TarjetaCirugia";
import { IconoConBurbuja } from "./Piezas";

/** Lo que comparten las tres vistas. */
export interface PropsVistaTablero {
  contexto: ContextoTablero;
  salas: readonly SalaTablero[];
  cirugias: readonly CirugiaTablero[];
  /** ¿Esta cirugía se puede arrastrar? */
  movible: (c: CirugiaTablero) => boolean;
  /** Ids recién movidos o programados (aparecen con un pulso). */
  nuevas?: ReadonlySet<string>;
  alTocarCirugia: (c: CirugiaTablero, ancla: HTMLElement) => void;
  alTocarHueco?: (lugar: {
    fecha: string;
    salaId: string;
    turno: TurnoQuirurgico;
    inicioMin: number;
  }) => void;
  /** Abrir un día en la vista Día. */
  alVerDia: (fecha: string) => void;
}

const horarioDe = (ctx: ContextoTablero, t: TurnoQuirurgico) =>
  ctx.turnos.find((h) => h.turno === t);
const textoTurno = (ctx: ContextoTablero, t: TurnoQuirurgico) => {
  const h = horarioDe(ctx, t);
  return h ? textoHorario(h) : "";
};

function Hueco({
  p,
  fecha,
  salaId,
  turno,
  inicio,
  fin,
  corto,
}: {
  p: PropsVistaTablero;
  fecha: string;
  salaId: string;
  turno: TurnoQuirurgico;
  inicio: number;
  fin: number;
  corto?: boolean;
}) {
  const largo = `Libre de ${horaDeMinuto(inicio)} a ${horaDeMinuto(fin)} (${duracionCorta(fin - inicio)})`;
  const texto = corto
    ? `Libre ${duracionCorta(fin - inicio)}`
    : `Libre ${horaDeMinuto(inicio)}–${horaDeMinuto(fin)}`;
  const activo = p.contexto.puedeProgramar && fecha > p.contexto.hoy && p.alTocarHueco;
  const datos = { "data-hueco": `${fecha}|${salaId}|${turno}|${inicio}` };
  if (!activo)
    return (
      <div className="qx-lx" data-solo-lectura="" {...datos} aria-label={largo}>
        <span>{texto}</span>
      </div>
    );
  return (
    <button
      type="button"
      className="qx-lx"
      {...datos}
      aria-label={`${largo}. Elegir a quién`}
      onClick={() => p.alTocarHueco?.({ fecha, salaId, turno, inicioMin: inicio })}
    >
      <Icono nombre="mas" />
      <span>{texto}</span>
    </button>
  );
}

function Elementos({
  p,
  sala,
  fecha,
  turno,
  corto,
}: {
  p: PropsVistaTablero;
  sala: SalaTablero;
  fecha: string;
  turno: TurnoQuirurgico;
  corto?: boolean;
}) {
  const L: ElementoTurno[] = elementosDelTurno(p.contexto, sala, p.cirugias, fecha, turno);
  return (
    <>
      {L.map((e) =>
        e.tipo === "cirugia" ? (
          <TarjetaCirugia
            key={e.cirugia.id}
            cirugia={e.cirugia}
            movible={p.movible(e.cirugia)}
            nueva={p.nuevas?.has(e.cirugia.id)}
            alTocar={p.alTocarCirugia}
          />
        ) : (
          <Hueco
            key={`h${e.inicio}`}
            p={p}
            fecha={fecha}
            salaId={sala.id}
            turno={turno}
            inicio={e.inicio}
            fin={e.fin}
            corto={corto}
          />
        ),
      )}
    </>
  );
}

/** Chip de una cirugía propia en sala colegiada (ahí no se suelta nada). */
function ChipColegiada({
  c,
  alTocar,
}: {
  c: CirugiaTablero;
  alTocar: PropsVistaTablero["alTocarCirugia"];
}) {
  const estado =
    c.estado === "autorizada" ? "Autorizada" : c.estado === "realizada" ? "Realizada" : "Propuesta";
  return (
    <button
      type="button"
      className="qx-cl"
      data-cirugia={c.id}
      data-burbuja-fila=""
      aria-label={`En sala colegiada: ${c.salaColegiada}, ${horaDeMinuto(c.inicioMin)}, ${c.paciente}, ${estado}. Ver detalle`}
      onClick={(e) => alTocar(c, e.currentTarget)}
    >
      <span className="qx-cl-r1">
        <span>
          {horaDeMinuto(c.inicioMin)} · {c.salaColegiada}
        </span>
        {c.cambioEnColegiada ? (
          <IconoConBurbuja titulo="Cambió en la colegiada" tono="naranja">
            <Icono nombre="lapiz" />
          </IconoConBurbuja>
        ) : null}
      </span>
      <span className="qx-cl-p">{c.paciente}</span>
      <span
        className="qx-pl"
        data-tono={
          c.estado === "autorizada" ? "verde" : c.estado === "realizada" ? "gris" : "linea"
        }
      >
        {estado}
      </span>
    </button>
  );
}

/** Renglón aparte «En sala colegiada»: solo las propias, con su estado. */
export function RenglonColegiada({
  p,
  fechas,
}: {
  p: PropsVistaTablero;
  fechas: readonly string[];
}) {
  const L = p.cirugias
    .filter((c) => c.salaId === null && fechas.includes(c.fecha))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.inicioMin - b.inicioMin));
  return (
    <section className="qx-colr" aria-label="Cirugías del servicio en salas colegiadas">
      <div className="qx-colr-h">En sala colegiada</div>
      <div className="qx-colr-b">
        {L.length ? (
          L.map((c) => <ChipColegiada key={c.id} c={c} alTocar={p.alTocarCirugia} />)
        ) : (
          <span className="text-pie text-texto-secundario">
            Ninguna cirugía del servicio en salas colegiadas.
          </span>
        )}
      </div>
    </section>
  );
}

/* ── Día ───────────────────────────────────────────────────────────────── */

export function TableroDia(props: PropsVistaTablero & { fecha: string; telefono: boolean }) {
  const { contexto: ctx, salas, fecha, telefono } = props;
  const lunes = lunesDe(fecha);
  const festivo = ctx.festivos[fecha];
  const turnos = ctx.turnos
    .map((h) => h.turno)
    .filter((t) => salas.some((s) => ventanaEnSala(ctx, s, fecha, t)));
  return (
    <div>
      <div className="qx-days" role="group" aria-label="Día">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const k = sumarDias(lunes, i);
          const st = estadisticasDia(ctx, salas, props.cirugias, k);
          const f = ctx.festivos[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === fecha}
              data-dia={k}
              disabled={k < ctx.desde || k > ctx.hasta}
              aria-label={`${fechaLarga(k)}: ${f ? `festivo, ${f}, ` : ""}${st.cirugias} cirugías`}
              onClick={() => props.alVerDia(k)}
            >
              {mayuscula(DIAS_SEMANA_CORTOS[diaSemana(k)])}
              <b>{Number(k.slice(8))}</b>
              <small>{st.cirugias || (f ? "Festivo" : "·")}</small>
            </button>
          );
        })}
      </div>
      {festivo ? (
        <p className="qx-festivo" data-festivo-dia="">
          Festivo · {festivo}. Se puede programar: se pide confirmar.
        </p>
      ) : null}
      {!turnos.length ? (
        <div className="qx-res" data-tono="gris">
          <Icono nombre="calendario" />
          <div>
            <b>Sin quirófano</b>
            <small>{ctx.sinQuirofano?.[fecha] ?? "Ese día no se programa."}</small>
          </div>
        </div>
      ) : telefono ? (
        <DiaTelefono p={props} fecha={fecha} turnos={turnos} />
      ) : (
        <Desplazable fija={124} aria-label="Salas del servicio">
          <div className="qx-dv" style={{ ["--ns" as string]: salas.length }}>
            <div className="qx-dv-c0" style={{ gridRow: 1, gridColumn: 1 }} />
            {turnos.map((t, r) => (
              <div key={t} className="qx-dv-th" style={{ gridRow: r + 2, gridColumn: 1 }}>
                <b>{NOMBRE_TURNO[t]}</b>
                <small>{textoTurno(ctx, t)}</small>
              </div>
            ))}
            {salas.map((s, i) => {
              const n = props.cirugias.filter((c) => c.salaId === s.id && c.fecha === fecha).length;
              return (
                <Fragment key={s.id}>
                  <div className="qx-dv-sh" style={{ gridRow: 1, gridColumn: i + 2 }}>
                    <b>{s.nombre}</b>
                    <small>
                      {n ? `${n} cirugía${n === 1 ? "" : "s"}` : "Sin cirugías"}
                      {esFinDeSemana(fecha) ? (
                        <span className="qx-ja"> · jornada acumulada</span>
                      ) : null}
                    </small>
                  </div>
                  {turnos.map((t, r) => {
                    const pos = { gridRow: r + 2, gridColumn: i + 2 };
                    if (!ventanaEnSala(ctx, s, fecha, t))
                      return (
                        <div key={t} className="qx-dv-x qx-celda-no" style={pos}>
                          Sin turno {t}
                        </div>
                      );
                    return (
                      <div
                        key={t}
                        className="qx-dv-x"
                        style={pos}
                        data-celda={`${fecha}|${s.id}|${t}`}
                      >
                        <div className="qx-dv-f">
                          <Elementos p={props} sala={s} fecha={fecha} turno={t} />
                        </div>
                      </div>
                    );
                  })}
                </Fragment>
              );
            })}
          </div>
        </Desplazable>
      )}
      <RenglonColegiada p={props} fechas={[fecha]} />
    </div>
  );
}

function DiaTelefono({
  p,
  fecha,
  turnos,
}: {
  p: PropsVistaTablero;
  fecha: string;
  turnos: TurnoQuirurgico[];
}) {
  return (
    <div className="qx-wkl">
      {p.salas.map((s) => {
        const n = p.cirugias.filter((c) => c.salaId === s.id && c.fecha === fecha).length;
        return (
          <section key={s.id} className="qx-wkd" aria-label={s.nombre}>
            <div className="qx-wkd-hd" style={{ cursor: "default" }}>
              <span>
                <b>{s.nombre}</b>
                <small>{n ? `${n} cirugía${n === 1 ? "" : "s"}` : "Sin cirugías"}</small>
              </span>
            </div>
            <div className="qx-wks">
              {turnos
                .filter((t) => ventanaEnSala(p.contexto, s, fecha, t))
                .map((t) => (
                  <div
                    key={t}
                    className="qx-wkr"
                    data-celda={`${fecha}|${s.id}|${t}`}
                    style={{ gridTemplateColumns: "1fr" }}
                  >
                    <div className="qx-wks-h">
                      {NOMBRE_TURNO[t]} · {textoTurno(p.contexto, t)}
                    </div>
                    <div className="qx-wkr-b">
                      <Elementos p={p} sala={s} fecha={fecha} turno={t} />
                    </div>
                  </div>
                ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ── Semana ────────────────────────────────────────────────────────────── */

function resumenDia(ctx: ContextoTablero, st: ReturnType<typeof estadisticasDia>, fecha: string) {
  if (ctx.sinQuirofano?.[fecha]) return "Sin quirófano";
  const base = !st.cirugias
    ? "Sin cirugías"
    : `${st.cirugias} cir.${st.total && fecha > ctx.hoy ? ` · libre ${duracionCorta(st.libre)}` : ""}`;
  return ctx.festivos[fecha] ? `Festivo · ${base}` : base;
}

export function TableroSemana(props: PropsVistaTablero & { fecha: string; telefono: boolean }) {
  const { contexto: ctx, salas, telefono } = props;
  const lunes = lunesDe(props.fecha);
  const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => sumarDias(lunes, i));
  if (telefono) return <SemanaTelefono p={props} dias={dias} />;
  let fila = 2;
  return (
    <Desplazable fija={104} aria-label="Semana">
      <div className="qx-wk">
        <div className="qx-wk-cn" style={{ gridRow: 1, gridColumn: 1 }}>
          Turno
        </div>
        {dias.map((k, d) => {
          const st = estadisticasDia(ctx, salas, props.cirugias, k);
          return (
            <div
              key={k}
              className="qx-wk-hd"
              style={{ gridRow: 1, gridColumn: d + 2 }}
              data-pasado={k < ctx.hoy ? "" : undefined}
            >
              <button
                type="button"
                className="qx-wk-hb"
                data-dia={k}
                aria-label={`${fechaLarga(k)}: ${st.cirugias} cirugías. Ver el día`}
                onClick={() => props.alVerDia(k)}
              >
                <b>
                  {mayuscula(DIAS_SEMANA_CORTOS[diaSemana(k)])} {Number(k.slice(8))}
                </b>
                <small>{resumenDia(ctx, st, k)}</small>
                {esFinDeSemana(k) && !ctx.festivos[k] ? (
                  <small className="qx-ja">Jornada acumulada</small>
                ) : null}
              </button>
            </div>
          );
        })}
        {salas.map((s) => {
          const filaSala = fila++;
          const turnos = ctx.turnos.map((h) => h.turno).filter((t) => s.turnos.includes(t));
          return (
            <Fragment key={s.id}>
              <div className="qx-wk-sb" style={{ gridRow: filaSala, gridColumn: "1 / -1" }}>
                <span className="qx-wk-sb-in">
                  {s.nombre}
                  <span>{descripcionSala(s)}</span>
                </span>
              </div>
              {turnos.map((t) => {
                const r = fila++;
                return (
                  <Fragment key={t}>
                    <div className="qx-wk-tl" style={{ gridRow: r, gridColumn: 1 }}>
                      <b>{NOMBRE_TURNO[t]}</b>
                      <small>{textoTurno(ctx, t)}</small>
                    </div>
                    {dias.map((k, d) => {
                      const pos = { gridRow: r, gridColumn: d + 2 };
                      if (!ventanaEnSala(ctx, s, k, t))
                        return (
                          <div
                            key={k}
                            className="qx-wk-x qx-celda-no"
                            style={pos}
                            aria-label={ctx.festivos[k] ?? "Sin quirófano"}
                          />
                        );
                      return (
                        <div
                          key={k}
                          className="qx-wk-x"
                          style={pos}
                          data-celda={`${k}|${s.id}|${t}`}
                          data-pasado={k < ctx.hoy ? "" : undefined}
                        >
                          <Elementos p={props} sala={s} fecha={k} turno={t} corto />
                        </div>
                      );
                    })}
                  </Fragment>
                );
              })}
            </Fragment>
          );
        })}
        <div className="qx-wk-tl" style={{ gridRow: fila, gridColumn: 1 }}>
          <b>En sala colegiada</b>
          <small>Solo las propias</small>
        </div>
        {dias.map((k, d) => (
          <div key={k} className="qx-wk-x" style={{ gridRow: fila, gridColumn: d + 2 }}>
            {props.cirugias
              .filter((c) => c.salaId === null && c.fecha === k)
              .sort((a, b) => a.inicioMin - b.inicioMin)
              .map((c) => (
                <ChipColegiada key={c.id} c={c} alTocar={props.alTocarCirugia} />
              ))}
          </div>
        ))}
      </div>
    </Desplazable>
  );
}

function descripcionSala(s: SalaTablero) {
  const t =
    s.turnos.length === 3
      ? "Mañana, tarde y noche"
      : s.turnos.length === 2
        ? "Mañana y tarde"
        : "Mañana";
  return s.finDeSemana ? `${t}, también sábado y domingo` : t;
}

function SemanaTelefono({ p, dias }: { p: PropsVistaTablero & { fecha: string }; dias: string[] }) {
  const ctx = p.contexto;
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(
    () => new Set([dias.includes(p.fecha) ? p.fecha : dias[0]]),
  );
  const alternar = (k: string) =>
    setAbiertos((a) => {
      const n = new Set(a);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return (
    <div className="qx-wkl">
      {dias.map((k) => {
        const st = estadisticasDia(ctx, p.salas, p.cirugias, k);
        const abierto = abiertos.has(k);
        const colegiadas = p.cirugias.filter((c) => c.salaId === null && c.fecha === k);
        return (
          <section key={k} className="qx-wkd">
            <div className="qx-wkd-hdw">
              <button
                type="button"
                className="qx-wkd-hd"
                data-dia={k}
                aria-expanded={abierto}
                onClick={() => alternar(k)}
              >
                <span>
                  <b>
                    {mayuscula(DIAS_SEMANA[diaSemana(k)])} {Number(k.slice(8))}
                  </b>
                  <small>
                    {ctx.festivos[k] ? `Festivo · ${ctx.festivos[k]} · ` : ""}
                    {ctx.sinQuirofano?.[k]
                      ? "Sin quirófano"
                      : st.cirugias
                        ? `${st.cirugias} cirugía${st.cirugias === 1 ? "" : "s"}${st.libre && k > ctx.hoy ? ` · libre ${duracionCorta(st.libre)}` : ""}`
                        : "Sin cirugías"}
                    {esFinDeSemana(k) && !ctx.festivos[k] ? " · jornada acumulada" : ""}
                  </small>
                </span>
                <Icono nombre="chevron-abajo" tamano={18} />
              </button>
              <button
                type="button"
                className="qx-wkd-dia"
                aria-label={`Ver el ${fechaLarga(k)}`}
                onClick={() => p.alVerDia(k)}
              >
                Día
                <Icono nombre="chevron-derecha" tamano={14} />
              </button>
            </div>
            {abierto ? (
              <>
                {p.salas.map((s) => {
                  const turnos = ctx.turnos
                    .map((h) => h.turno)
                    .filter((t) => ventanaEnSala(ctx, s, k, t));
                  if (!turnos.length) return null;
                  return (
                    <div key={s.id} className="qx-wks">
                      {p.salas.length > 1 ? <div className="qx-wks-h">{s.nombre}</div> : null}
                      {turnos.map((t) => (
                        <div key={t} className="qx-wkr" data-celda={`${k}|${s.id}|${t}`}>
                          <span className="qx-wkr-tn">{NOMBRE_TURNO[t].slice(0, 3)}.</span>
                          <div className="qx-wkr-b">
                            <Elementos p={p} sala={s} fecha={k} turno={t} corto />
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
                {colegiadas.length ? (
                  <div className="qx-wks">
                    <div className="qx-wks-h">En sala colegiada</div>
                    <div className="qx-wkr-b">
                      {colegiadas.map((c) => (
                        <ChipColegiada key={c.id} c={c} alTocar={p.alTocarCirugia} />
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/* ── Mes (solo pantallas grandes) ──────────────────────────────────────── */

export function TableroMes(props: PropsVistaTablero & { mes: string; diaElegido: string }) {
  const ctx = props.contexto;
  const m0 = inicioDeMes(props.mes);
  const mesNum = m0.slice(5, 7);
  const celdas: string[] = [];
  let k = lunesDe(m0);
  for (let w = 0; w < 6; w++) {
    if (w > 0 && k.slice(5, 7) !== mesNum) break;
    for (let i = 0; i < 7; i++, k = sumarDias(k, 1)) celdas.push(k);
  }
  return (
    <Desplazable aria-label="Mes">
      <div className="qx-mes" role="grid" aria-label="Mes">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
          <div key={d} className="qx-mes-dh">
            {d}
          </div>
        ))}
        {celdas.map((f) => {
          if (f.slice(5, 7) !== mesNum)
            return (
              <div key={f} className="qx-md" data-otro="">
                <span className="qx-md-n">{Number(f.slice(8))}</span>
              </div>
            );
          const st = estadisticasDia(ctx, props.salas, props.cirugias, f);
          const fest = ctx.festivos[f];
          const oc = st.total ? Math.round((1 - st.libre / st.total) * 100) : 0;
          const etiqueta = `${mayuscula(fechaLarga(f))}: ${fest ? `festivo, ${fest}; ` : ""}${st.piso} de piso · ${st.externa} de consulta externa · ocupado ${oc} %`;
          return (
            <button
              key={f}
              type="button"
              className="qx-md"
              data-dia={f}
              data-hoy={f === ctx.hoy ? "" : undefined}
              data-pasado={f < ctx.hoy ? "" : undefined}
              data-festivo={fest ? "" : undefined}
              aria-label={etiqueta}
              onClick={() => props.alVerDia(f)}
            >
              <span className="qx-md-n">{Number(f.slice(8))}</span>
              {fest ? <span className="qx-md-fz">Festivo · {fest}</span> : null}
              {ctx.sinQuirofano?.[f] ? (
                <span className="qx-md-fz">Sin quirófano</span>
              ) : (
                <>
                  <span className="qx-cnt3">
                    {st.piso ? (
                      <span>
                        <i className="qx-dp" />
                        {st.piso}
                      </span>
                    ) : null}
                    {st.externa ? (
                      <span>
                        <i className="qx-de" />
                        {st.externa}
                      </span>
                    ) : null}
                  </span>
                  <span className="qx-obar">
                    <i style={{ width: `${oc}%` }} />
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </Desplazable>
  );
}
