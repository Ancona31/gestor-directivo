"use client";

import type { CSSProperties, ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import {
  DIAS_SEMANA_CORTOS,
  diaSemana,
  esFinDeSemana,
  fechaLarga,
  inicioDeMes,
  lunesDe,
  mayuscula,
  sumarDias,
} from "@/lib/dominio/quirofano/dia";
import { disposicionDia, PX_POR_MINUTO } from "@/lib/dominio/quirofano/tablero/disposicion-dia";
import {
  franjasDeLaPieza,
  noRealizadasDelTurno,
  piezasDeLaCelda,
  type PiezaCelda,
} from "@/lib/dominio/quirofano/tablero/no-realizadas";
import {
  elementosDelTurno,
  estadisticasDia,
  ventanaEnSala,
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
import { TarjetaCirugia } from "./TarjetaCirugia";
import { FranjaNoRealizadas } from "./NoRealizadas";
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
  /**
   * 1139: suspendidas y canceladas de hoy y de días pasados (solo informativas: no ocupan nada; se
   * dibujan atenuadas en el borde de lo que hay en su lugar) y qué pasa al tocarlas.
   */
  noRealizadas?: readonly CirugiaTablero[];
  alTocarNoRealizadas?: (lista: CirugiaTablero[], ancla: HTMLElement) => void;
}

const horarioDe = (ctx: ContextoTablero, t: TurnoQuirurgico) =>
  ctx.turnos.find((h) => h.turno === t);
const textoTurno = (ctx: ContextoTablero, t: TurnoQuirurgico) => {
  const h = horarioDe(ctx, t);
  return h ? textoHorario(h) : "";
};
/**
 * El horario del turno en dos piezas («08:00–» y «14:00»): en la columna angosta del teléfono parte
 * renglón después del guion y nunca a media hora.
 */
function HorarioTurno({ ctx, t }: { ctx: ContextoTablero; t: TurnoQuirurgico }) {
  const h = horarioDe(ctx, t);
  if (!h) return null;
  return (
    <small aria-label={textoHorario(h)}>
      <span>{h.inicio}–</span>
      <span>{h.fin}</span>
    </small>
  );
}
/** Marcas de un día: ya pasó (atenuado y no recibe), hoy (resaltado). */
const marcasDia = (ctx: ContextoTablero, fecha: string) => ({
  "data-pasado": fecha < ctx.hoy ? "" : undefined,
  "data-hoy": fecha === ctx.hoy ? "" : undefined,
});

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
  // Tablero colegiado (E4B): «Libre», «Disponible» (lo ofrece otro servicio) o «Solo GIN», con el
  // dueño del tramo en la semana.
  const d = p.contexto.colegiado?.dueno(salaId, fecha, turno) ?? null;
  const nombre = d?.hueco ?? "Libre";
  const largo = `${nombre} de ${horaDeMinuto(inicio)} a ${horaDeMinuto(fin)} (${duracionCorta(fin - inicio)})${d ? ` · ${d.largo}` : ""}`;
  const texto = corto
    ? `${nombre === "Disponible" ? "Disp." : nombre} ${duracionCorta(fin - inicio)}${d && d.clase !== "ajeno" ? ` · ${d.corto}` : ""}`
    : `${nombre} ${horaDeMinuto(inicio)}–${horaDeMinuto(fin)}`;
  // Hoy también se programa (decisión del jefe, 11 dic); un día que ya pasó, no.
  const activo =
    p.contexto.puedeProgramar &&
    fecha >= p.contexto.hoy &&
    p.alTocarHueco &&
    (p.contexto.colegiado?.huecoActivo({ salaId, fecha, turno, inicioMin: inicio }) ?? true);
  // «Libre» lleva el azul grisáceo (1139) también cuando solo se ve.
  const datos = {
    "data-hueco": `${fecha}|${salaId}|${turno}|${inicio}`,
    "data-libre": nombre === "Libre" ? "" : undefined,
  };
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

/** Marcas de la celda del tablero colegiado: dueño del tramo y su color (E4B). */
function marcasDueno(
  ctx: ContextoTablero,
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
): { "data-dueno"?: string; style?: CSSProperties } {
  const d = ctx.colegiado?.dueno(salaId, fecha, turno);
  if (!d) return {};
  return {
    "data-dueno": d.clase,
    style:
      d.claro && d.oscuro
        ? ({ ["--qc-dueno" as string]: `light-dark(${d.claro}, ${d.oscuro})` } as CSSProperties)
        : undefined,
  };
}

/** La clave de una pieza de la celda (cirugía, hueco o no realizadas solas). */
const clavePieza = (e: PiezaCelda) =>
  e.tipo === "cirugia"
    ? e.cirugia.id
    : e.tipo === "hueco"
      ? `h${e.inicio}`
      : `n${e.noRealizadas[0]?.id ?? e.inicio}`;

/** Una pieza y, en su borde de abajo, la franja de las no realizadas que caen en ella (1139). */
function Elemento(props: {
  p: PropsVistaTablero;
  e: PiezaCelda;
  sala: SalaTablero;
  fecha: string;
  turno: TurnoQuirurgico;
  corto?: boolean;
}) {
  const { p, e } = props;
  const franja = p.alTocarNoRealizadas
    ? franjasDeLaPieza(e).map((l) => (
        <FranjaNoRealizadas
          key={l[0].id}
          lista={l}
          sola={e.tipo === "no_realizada"}
          alTocar={p.alTocarNoRealizadas!}
        />
      ))
    : null;
  if (e.tipo === "no_realizada") return <>{franja}</>;
  return (
    <>
      <Principal {...props} e={e} />
      {franja}
    </>
  );
}

function Principal({
  p,
  e,
  sala,
  fecha,
  turno,
  corto,
}: {
  p: PropsVistaTablero;
  e: Exclude<PiezaCelda, { tipo: "no_realizada" }>;
  sala: SalaTablero;
  fecha: string;
  turno: TurnoQuirurgico;
  corto?: boolean;
}) {
  return e.tipo === "cirugia" ? (
    <TarjetaCirugia
      cirugia={e.cirugia}
      movible={p.movible(e.cirugia)}
      nueva={p.nuevas?.has(e.cirugia.id)}
      alTocar={p.alTocarCirugia}
      hoy={p.contexto.hoy}
      prolongadaDias={p.contexto.prolongadaDias}
      conFin={!corto}
    />
  ) : (
    <Hueco
      p={p}
      fecha={fecha}
      salaId={sala.id}
      turno={turno}
      inicio={e.inicio}
      fin={e.fin}
      corto={corto}
    />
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
    c.estado === "autorizada" ? "Autorizada" : c.estado === "realizada" ? "Operada" : "Propuesta";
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
        <span className="qx-mis">
          {c.labsAlterados?.length ? (
            <IconoConBurbuja
              titulo="Laboratorios alterados"
              texto={c.labsAlterados.join(" · ")}
              tono="rojo"
            >
              <Icono nombre="atencion" />
            </IconoConBurbuja>
          ) : null}
          {c.compromisos?.length ? (
            <IconoConBurbuja
              titulo="Compromiso de la colegiada"
              texto={c.compromisos.map((k) => `${k.responsable}: ${k.texto}`).join(" · ")}
              tono="amarillo"
            >
              <Icono nombre="bandera" />
            </IconoConBurbuja>
          ) : null}
          {c.cambioEnColegiada ? (
            <IconoConBurbuja
              titulo="Cambió en la colegiada"
              texto={`De ${c.cambioEnColegiada.de} a ${c.cambioEnColegiada.a}`}
              tono="naranja"
            >
              <Icono nombre="lapiz" />
            </IconoConBurbuja>
          ) : null}
        </span>
      </span>
      <span className="qx-cl-p">{c.paciente}</span>
      <span
        className="qx-pl"
        data-tono={
          c.estado === "realizada" ? "verde" : c.estado === "autorizada" ? "gris" : "linea"
        }
      >
        {estado}
      </span>
    </button>
  );
}

const colegiadasDe = (p: PropsVistaTablero, fecha: string) =>
  p.cirugias
    .filter((c) => c.salaId === null && c.fecha === fecha)
    .sort((a, b) => a.inicioMin - b.inicioMin);

/** Las propias suspendidas o canceladas en sala colegiada ese día (1139), cada una en su franja. */
function NoRealizadasColegiada({ p, fecha }: { p: PropsVistaTablero; fecha: string }) {
  if (!p.alTocarNoRealizadas) return null;
  return (
    <>
      {(p.noRealizadas ?? [])
        .filter((c) => c.salaId === null && c.fecha === fecha)
        .sort((a, b) => a.inicioMin - b.inicioMin)
        .map((c) => (
          <FranjaNoRealizadas key={c.id} lista={[c]} alTocar={p.alTocarNoRealizadas!} />
        ))}
    </>
  );
}

/** Renglón aparte «En sala colegiada»: solo las propias, con su estado (fuera del tablero). */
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

/* ── Semana: los siete días en columnas y los turnos en renglones ──────────── */

function resumenDia(ctx: ContextoTablero, st: ReturnType<typeof estadisticasDia>, fecha: string) {
  if (ctx.sinQuirofano?.[fecha]) return "Sin quirófano";
  if (!st.cirugias) return "Sin cirugías";
  const n = `${st.cirugias} ${st.cirugias === 1 ? "cirugía" : "cirugías"}`;
  return st.total && fecha >= ctx.hoy && st.libre ? `${n} · libre ${duracionCorta(st.libre)}` : n;
}

function EncabezadoDia({
  p,
  fecha,
  columna,
}: {
  p: PropsVistaTablero;
  fecha: string;
  columna: number;
}) {
  const ctx = p.contexto;
  const st = estadisticasDia(ctx, p.salas, p.cirugias, fecha);
  const fest = ctx.festivos[fecha];
  return (
    <div
      className="qy-sem-h"
      style={{ gridRow: 1, gridColumn: columna }}
      data-col-dia={fecha}
      {...marcasDia(ctx, fecha)}
    >
      <button
        type="button"
        className="qy-dia-b"
        data-dia={fecha}
        aria-label={`${mayuscula(fechaLarga(fecha))}${fecha === ctx.hoy ? " (hoy)" : ""}${fecha < ctx.hoy ? " (ya pasó)" : ""}: ${fest ? `festivo, ${fest}; ` : ""}${st.cirugias} cirugías. Ver el día`}
        onClick={() => p.alVerDia(fecha)}
      >
        <b>
          {mayuscula(DIAS_SEMANA_CORTOS[diaSemana(fecha)])} {Number(fecha.slice(8))}
          {fecha === ctx.hoy ? <span className="qy-hoy-m">Hoy</span> : null}
        </b>
        <small>{resumenDia(ctx, st, fecha)}</small>
        {fest ? <small className="qy-fest">Festivo · {fest}</small> : null}
        {esFinDeSemana(fecha) && !fest && !ctx.sinQuirofano?.[fecha] ? (
          <small className="qx-ja">Jornada acumulada</small>
        ) : null}
      </button>
    </div>
  );
}

export function TableroSemana(props: PropsVistaTablero & { fecha: string }) {
  const { contexto: ctx, salas } = props;
  const lunes = lunesDe(props.fecha);
  const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => sumarDias(lunes, i));
  const varias = salas.length > 1;
  const filas: string[] = ["max-content"];
  const piezas: ReactNode[] = [
    <div key="esq" className="qy-esq" style={{ gridRow: 1, gridColumn: 1 }}>
      {varias ? "Turno" : (salas[0]?.nombre ?? "")}
    </div>,
    ...dias.map((k, d) => <EncabezadoDia key={k} p={props} fecha={k} columna={d + 2} />),
  ];
  for (const s of salas) {
    if (varias) {
      filas.push("max-content");
      piezas.push(
        <div
          key={`b${s.id}`}
          className="qy-banda"
          style={{ gridRow: filas.length, gridColumn: "1 / -1" }}
        >
          <span>
            {s.nombre}
            <small>{descripcionSala(s)}</small>
          </span>
        </div>,
      );
    }
    for (const t of ctx.turnos.map((h) => h.turno).filter((x) => s.turnos.includes(x))) {
      filas.push("minmax(var(--qy-fila-turno), auto)");
      const r = filas.length;
      piezas.push(
        <div key={`t${s.id}${t}`} className="qy-turno" style={{ gridRow: r, gridColumn: 1 }}>
          <b>{NOMBRE_TURNO[t]}</b>
          <HorarioTurno ctx={ctx} t={t} />
        </div>,
      );
      dias.forEach((k, d) => {
        const pos: CSSProperties = { gridRow: r, gridColumn: d + 2 };
        if (!ventanaEnSala(ctx, s, k, t)) {
          piezas.push(
            <div
              key={`${s.id}${t}${k}`}
              className="qy-celda qx-celda-no"
              style={pos}
              {...marcasDia(ctx, k)}
              role="img"
              aria-label={`${NOMBRE_TURNO[t]} del ${fechaLarga(k)}: ${ctx.sinQuirofano?.[k] ?? "sin quirófano"}`}
            />,
          );
          return;
        }
        const L = piezasDeLaCelda(
          elementosDelTurno(ctx, s, props.cirugias, k, t).filter(
            (e) => e.tipo === "cirugia" || k >= ctx.hoy,
          ),
          noRealizadasDelTurno(ctx, props.noRealizadas, s.id, k, t),
        );
        const md = marcasDueno(ctx, s.id, k, t);
        piezas.push(
          <div
            key={`${s.id}${t}${k}`}
            className="qy-celda"
            style={{ ...pos, ...md.style }}
            data-celda={`${k}|${s.id}|${t}`}
            data-dueno={md["data-dueno"]}
            {...marcasDia(ctx, k)}
          >
            {L.map((e) => (
              <Elemento key={clavePieza(e)} p={props} e={e} sala={s} fecha={k} turno={t} corto />
            ))}
          </div>,
        );
      });
    }
  }
  // El tablero colegiado ya tiene todas las salas: no lleva el renglón «En sala colegiada».
  if (ctx.colegiado)
    return (
      <div
        className="qy-sem"
        style={{ gridTemplateRows: filas.join(" ") }}
        data-vista="semana"
        data-colegiado=""
      >
        {piezas}
      </div>
    );
  filas.push("max-content");
  const rc = filas.length;
  piezas.push(
    <div key="colh" className="qy-turno qy-turno-col" style={{ gridRow: rc, gridColumn: 1 }}>
      <b>En sala colegiada</b>
      <small>Solo las propias</small>
    </div>,
    ...dias.map((k, d) => (
      <div
        key={`col${k}`}
        className="qy-celda qy-celda-col"
        style={{ gridRow: rc, gridColumn: d + 2 }}
        {...marcasDia(ctx, k)}
      >
        {colegiadasDe(props, k).map((c) => (
          <ChipColegiada key={c.id} c={c} alTocar={props.alTocarCirugia} />
        ))}
        <NoRealizadasColegiada p={props} fecha={k} />
      </div>
    )),
  );
  return (
    <div className="qy-sem" style={{ gridTemplateRows: filas.join(" ") }} data-vista="semana">
      {piezas}
    </div>
  );
}

/** « · Colegiada» o « · mañana Ortopedia, tarde Colegiada» (tablero colegiado, E4B). */
function duenosDelDia(ctx: ContextoTablero, s: SalaTablero, fecha: string): string {
  if (!ctx.colegiado) return "";
  const l = ctx.turnos
    .map((h) => ({ t: h.turno, d: ctx.colegiado!.dueno(s.id, fecha, h.turno) }))
    .filter((x) => x.d);
  if (!l.length) return " · sin turno";
  const unicos = [...new Set(l.map((x) => x.d!.largo))];
  if (unicos.length === 1) return ` · ${unicos[0]}`;
  return ` · ${l.map((x) => `${CORTO_TURNO[x.t]} ${x.d!.corto}`).join(", ")}`;
}
const CORTO_TURNO: Record<TurnoQuirurgico, string> = {
  matutino: "mañana",
  vespertino: "tarde",
  nocturno: "noche",
};

function descripcionSala(s: SalaTablero) {
  const t =
    s.turnos.length === 3
      ? "Mañana, tarde y noche"
      : s.turnos.length === 2
        ? "Mañana y tarde"
        : "Mañana";
  return s.finDeSemana ? `${t}, también sábado y domingo` : t;
}

/* ── Día: las salas en columnas y las horas en renglones ───────────────────── */

export function TableroDia(props: PropsVistaTablero & { fecha: string }) {
  const { contexto: ctx, salas, fecha } = props;
  const secciones = disposicionDia(ctx, salas, props.cirugias, fecha, props.noRealizadas);
  const festivo = ctx.festivos[fecha];
  const marcas = marcasDia(ctx, fecha);
  if (!secciones.length)
    return (
      <div className="qy-vacio" {...marcas}>
        <Icono nombre="calendario" />
        <b>Sin quirófano</b>
        <small>{ctx.sinQuirofano?.[fecha] ?? "Ese día no se programa."}</small>
      </div>
    );
  const filas: string[] = ["max-content"];
  const piezas: ReactNode[] = [
    <div key="esq" className="qy-esq" style={{ gridRow: 1, gridColumn: 1 }} {...marcas}>
      {festivo ? <span className="qy-fest">Festivo</span> : null}
    </div>,
    ...salas.map((s, i) => {
      const n = props.cirugias.filter((c) => c.salaId === s.id && c.fecha === fecha).length;
      return (
        <div
          key={`h${s.id}`}
          className="qy-sala-h"
          style={{ gridRow: 1, gridColumn: i + 2 }}
          {...marcas}
        >
          <b>{s.nombre}</b>
          <small>
            {n ? `${n} cirugía${n === 1 ? "" : "s"}` : "Sin cirugías"}
            {duenosDelDia(ctx, s, fecha)}
            {festivo ? ` · festivo, ${festivo}` : ""}
            {esFinDeSemana(fecha) && !festivo ? (
              <span className="qx-ja"> · jornada acumulada</span>
            ) : null}
          </small>
        </div>
      );
    }),
  ];
  for (const sec of secciones) {
    filas.push("max-content");
    piezas.push(
      <div
        key={`t${sec.turno}`}
        className="qy-dia-t"
        style={{ gridRow: filas.length, gridColumn: "1 / -1" }}
      >
        <span>
          {NOMBRE_TURNO[sec.turno]}
          <small>{textoTurno(ctx, sec.turno)}</small>
        </span>
      </div>,
    );
    const primera = filas.length + 1;
    for (let i = 0; i < sec.cortes.length - 1; i++)
      filas.push(
        `minmax(${Math.max(12, Math.round((sec.cortes[i + 1] - sec.cortes[i]) * PX_POR_MINUTO))}px, auto)`,
      );
    const ultima = filas.length + 1;
    // Las horas a la izquierda (cada una hasta la siguiente) y su raya a lo ancho.
    sec.horas.forEach((h, j) => {
      const hasta = sec.horas[j + 1] ?? sec.cortes.length - 1;
      piezas.push(
        <div
          key={`hr${sec.turno}${h}`}
          className="qy-hora"
          style={{ gridRow: `${primera + h} / ${primera + hasta}`, gridColumn: 1 }}
        >
          {horaDeMinuto(sec.cortes[h])}
        </div>,
        <div
          key={`ln${sec.turno}${h}`}
          className="qy-raya"
          style={{ gridRow: primera + h, gridColumn: "2 / -1" }}
          aria-hidden="true"
        />,
      );
    });
    salas.forEach((s, i) => {
      const enSala = sec.salas.find((x) => x.salaId === s.id);
      const pos: CSSProperties = { gridRow: `${primera} / ${ultima}`, gridColumn: i + 2 };
      if (!enSala?.ventana) {
        piezas.push(
          <div
            key={`x${sec.turno}${s.id}`}
            className="qy-pista qx-celda-no"
            style={pos}
            role="img"
            aria-label={`${s.nombre}: sin turno ${NOMBRE_TURNO[sec.turno].toLowerCase()}`}
            {...marcas}
          />,
        );
        return;
      }
      const md = marcasDueno(ctx, s.id, fecha, sec.turno);
      piezas.push(
        <div
          key={`c${sec.turno}${s.id}`}
          className="qy-pista"
          style={{ ...pos, ...md.style }}
          data-celda={`${fecha}|${s.id}|${sec.turno}`}
          data-dueno={md["data-dueno"]}
          {...marcas}
        >
          {enSala.grupos.map((g) => (
            <div
              key={`${g.desde}`}
              className="qy-grupo"
              style={{ gridRow: `${g.desde + 1} / ${g.hasta + 1}` }}
            >
              {g.elementos.map((e) => (
                <Elemento
                  key={clavePieza(e)}
                  p={props}
                  e={e}
                  sala={s}
                  fecha={fecha}
                  turno={sec.turno}
                />
              ))}
            </div>
          ))}
        </div>,
      );
    });
  }
  if (ctx.colegiado)
    return (
      <div
        className="qy-dia"
        style={{ gridTemplateRows: filas.join(" "), ["--ns" as string]: salas.length }}
        data-vista="dia"
        data-colegiado=""
        {...marcas}
      >
        {piezas}
      </div>
    );
  const colegiadas = colegiadasDe(props, fecha);
  const nrColegiada = (props.noRealizadas ?? []).some(
    (c) => c.salaId === null && c.fecha === fecha,
  );
  filas.push("max-content");
  piezas.push(
    <div
      key="colh"
      className="qy-turno qy-turno-col"
      style={{ gridRow: filas.length, gridColumn: 1 }}
    >
      <b>En sala colegiada</b>
    </div>,
    <div
      key="colb"
      className="qy-celda qy-celda-col qy-colb"
      style={{ gridRow: filas.length, gridColumn: "2 / -1" }}
    >
      {colegiadas.map((c) => (
        <ChipColegiada key={c.id} c={c} alTocar={props.alTocarCirugia} />
      ))}
      <NoRealizadasColegiada p={props} fecha={fecha} />
      {colegiadas.length || nrColegiada ? null : <span className="qy-nada">Ninguna</span>}
    </div>,
  );
  return (
    <div
      className="qy-dia"
      style={{ gridTemplateRows: filas.join(" "), ["--ns" as string]: salas.length }}
      data-vista="dia"
      {...marcas}
    >
      {piezas}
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
    <div className="qx-mes qy-mes" role="grid" aria-label="Mes">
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
        const etiqueta = `${mayuscula(fechaLarga(f))}${f === ctx.hoy ? " (hoy)" : ""}${f < ctx.hoy ? " (ya pasó)" : ""}: ${fest ? `festivo, ${fest}; ` : ""}${st.piso} de piso · ${st.externa} de consulta externa · ocupado ${oc} %`;
        return (
          <button
            key={f}
            type="button"
            className="qx-md"
            data-dia={f}
            data-festivo={fest ? "" : undefined}
            {...marcasDia(ctx, f)}
            aria-label={etiqueta}
            onClick={() => props.alVerDia(f)}
          >
            <span className="qx-md-n">
              {Number(f.slice(8))}
              {f === ctx.hoy ? <span className="qy-hoy-m">Hoy</span> : null}
            </span>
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
  );
}
