"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { paredEnZona } from "@/lib/dominio/fechas";
import { lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { abrevTurno, rotuloTurno, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { nombreCorto } from "@/lib/dominio/quirofano/mi-servicio/chip";
import type { Destino } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import type {
  CirugiaMs,
  ColegiadaMs,
  DiaMesMs,
  LecturaMiServicio,
  SalaMs,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { CeldaPrestado } from "../prestamos/CeldaPrestado";
import { EtiquetaOfrecido } from "../prestamos/Etiquetas";
import { cambioTrasPublicar } from "../util";
import { anchoDeDia } from "../util";
import {
  cirugiasDelDia,
  diaCorto,
  libresDelDia,
  libresDeTurno,
  plural,
  salaAbreElDia,
  textoLibre,
  turnosALaVista,
  turnosDeSalaDia,
  type ModoPantalla,
} from "./logica";

/** Lo que cada vista necesita para tocar: chips, «+», prestados, días y soltar (`useArrastreMs`). */
export interface PropsInteraccion {
  lectura: LecturaMiServicio;
  modo: ModoPantalla;
  /** Con una cirugía tomada (o moviéndose): qué «+» la reciben y por qué no los demás. */
  destinos: Map<string, Destino> | null;
  /** Lo tomado va como turno completo (solo cuentan los turnos vacíos). */
  completo: boolean;
  /** La que se está moviendo (su chip se ve levantado). */
  moviendo: string | null;
  alTocarChip: (c: CirugiaMs) => void;
  alTocarLibre: (t: TurnoMs, espacio: number, extra: boolean) => void;
  alTocarPrestado: (t: TurnoMs, espacio: number) => void;
}

const enlaceColegiada = (fecha: string) =>
  `${RUTA_QUIROFANO_COLEGIADA}?vista=dia&dia=${encodeURIComponent(fecha)}`;

const esPasado = (l: LecturaMiServicio, fecha: string) => fecha < l.hoy;

/** Las salas propias que abren (o cierran por fecha) ese día, en su orden. */
const salasDelDia = (l: LecturaMiServicio, fecha: string): SalaMs[] =>
  l.salas.filter((s) => salaAbreElDia(l, s.id, fecha));

// ── Piezas: chip, libre, prestado ─────────────────────────────────────────────

function IconosChip({ c, cambio }: { c: CirugiaMs; cambio: string | null }) {
  const marcas: ReactNode[] = [];
  if (cambio)
    marcas.push(
      <span key="cambio" className="mst-ic-cambio" data-cambio-chip="" data-pista={cambio}>
        <Icono nombre="lapiz" tamano={13} className="mst-ic-nar" />
      </span>,
    );
  if (c.estadoChip === "operada")
    marcas.push(<Icono key="ok" nombre="cheque" tamano={14} className="mst-ic-ok" />);
  if (c.horaFija)
    marcas.push(<Icono key="reloj" nombre="reloj" tamano={13} className="mst-ic-gris" />);
  if (c.sinCodigo || c.protocoloIncompleto.length)
    marcas.push(<Icono key="av" nombre="atencion" tamano={14} className="mst-ic-nar" />);
  if (c.protocolo.material === "sin_confirmar" && c.estadoChip === "programada")
    marcas.push(<Icono key="mat" nombre="bandeja" tamano={13} className="mst-ic-nar" />);
  return marcas.length ? (
    <span className="mst-chip-ics" aria-hidden="true">
      {marcas}
    </span>
  ) : null;
}

/** Lo que se lee en voz alta de un chip (y su burbuja corta). */
function etiquetaChip(c: CirugiaMs, cambio: string | null = null): string {
  const estado = {
    programada: "Programada",
    operada: "Operada",
    suspendida: "Suspendida",
    cancelada: "Cancelada",
  }[c.estadoChip];
  return [
    textoHoras(c.inicioMin, c.finMin),
    c.paciente.nombre ?? c.paciente.iniciales,
    c.paciente.edad !== null ? `${c.paciente.edad} años` : null,
    c.codigo,
    c.complemento,
    estado,
    c.turnoCompleto ? "turno completo" : null,
    c.horaFija ? "hora fija" : null,
    c.sinCodigo ? "sin código" : null,
    c.protocoloIncompleto.length ? `falta ${c.protocoloIncompleto.join(", ")}` : null,
    cambio,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ChipTel({
  c,
  tam,
  p,
  clave,
  completo = c.turnoCompleto,
}: {
  c: CirugiaMs;
  tam: "dia" | "semana";
  /** Su turno cuenta como completo (marcado, o esta cirugía lo llena). */
  completo?: boolean;
  p: Pick<PropsInteraccion, "alTocarChip" | "lectura" | "moviendo">;
  /** Su espacio («sala|fecha|turno|espacio»): soltar otro chip del turno encima lo reordena. */
  clave?: string;
}) {
  const movible =
    p.lectura.puedeProgramar &&
    c.estadoChip === "programada" &&
    c.fecha >= p.lectura.hoy &&
    c.servicioHospitalId === p.lectura.servicio.id;
  const cambio = cambioTrasPublicar(p.lectura, c);
  const atenuada = c.estadoChip === "suspendida" || c.estadoChip === "cancelada";
  return (
    <button
      type="button"
      className="mst-chip"
      data-ms-chip={c.programacionId}
      data-estado={c.estadoChip}
      data-tam={tam}
      data-completo={completo || undefined}
      data-atenuada={atenuada || undefined}
      data-ms-arrastrable={movible ? `chip:${c.programacionId}` : undefined}
      data-ms-soltar={movible && clave ? `orden|${clave}|${c.programacionId}` : undefined}
      data-moviendo={p.moviendo === c.programacionId || undefined}
      aria-label={etiquetaChip(c, cambio)}
      onClick={() => p.alTocarChip(c)}
    >
      {tam === "dia" ? (
        <>
          <span className="mst-chip-h">
            <span className="tabular-nums">{textoHoras(c.inicioMin, c.finMin)}</span>
            <IconosChip c={c} cambio={cambio} />
          </span>
          <span className="mst-chip-n">
            <b>{c.paciente.nombre ?? c.paciente.iniciales}</b>
            {c.paciente.edad !== null ? <span> · {c.paciente.edad} a</span> : null}
          </span>
          <span className="mst-chip-p">
            {c.codigo ? <b>{c.codigo} </b> : <span className="mst-sincod">Sin código </span>}
            {c.complemento}
          </span>
        </>
      ) : (
        <>
          <span className="mst-chip-h">
            <span className="tabular-nums">{hhmm(c.inicioMin)}</span>
            <IconosChip c={c} cambio={cambio} />
          </span>
          <span className="mst-chip-n">
            <b>{nombreCorto(c)}</b>
          </span>
          {c.complemento ? <span className="mst-chip-p">{c.complemento}</span> : null}
        </>
      )}
    </button>
  );
}

function NoRealizada({ c, p }: { c: CirugiaMs; p: Pick<PropsInteraccion, "alTocarChip"> }) {
  return (
    <button
      type="button"
      className="mst-nr"
      data-ms-chip={c.programacionId}
      data-estado={c.estadoChip}
      aria-label={etiquetaChip(c)}
      onClick={() => p.alTocarChip(c)}
    >
      <Icono nombre={c.estadoChip === "cancelada" ? "cruz" : "pausa"} tamano={13} />
      <span>
        {c.paciente.nombre ?? c.paciente.iniciales} ·{" "}
        {c.estadoChip === "cancelada" ? "cancelada" : "suspendida"}
      </span>
    </button>
  );
}

// ── Un turno: sus espacios apilados ───────────────────────────────────────────

export function CeldaTurno({
  t,
  tam,
  p,
  tamChip = tam,
}: {
  t: TurnoMs;
  tam: "dia" | "semana";
  /** Los datos de cada cirugía (la rejilla del plegable los trae todos). */
  tamChip?: "dia" | "semana";
  p: PropsInteraccion;
}) {
  const l = p.lectura;
  const pasado = esPasado(l, t.fecha);
  if (!t.abierto)
    return (
      <div
        className="mst-celda"
        data-tipo="sin"
        data-ms-turno={`${t.salaId}|${t.fecha}|${t.turno}`}
      >
        {t.cerrado ? "Cerrada" : "Sin turno"}
      </div>
    );
  const puede = l.puedeProgramar && !pasado;
  const nodos: ReactNode[] = [];
  for (const e of [...t.espacios].sort((a, b) => a.espacio - b.espacio)) {
    const clave = claveDestino(t.salaId, t.fecha, t.turno, e.espacio);
    // Lo prestado va primero: ya tomado trae también la cirugía de otro servicio (en lectura).
    if (e.prestamo) {
      nodos.push(
        <CeldaPrestado
          key={clave}
          prestamo={e.prestamo}
          tam={tam}
          zona={l.zona}
          alTocar={() => p.alTocarPrestado(t, e.espacio)}
        />,
      );
      continue;
    }
    if (e.cirugia) {
      nodos.push(
        <ChipTel
          key={clave}
          c={e.cirugia}
          tam={tamChip}
          p={p}
          clave={clave}
          completo={t.turnoCompleto}
        />,
      );
      continue;
    }
    if (e.bloqueo) {
      nodos.push(
        <span
          key={clave}
          className="mst-celda"
          data-tipo="bloqueo"
          role="img"
          aria-label={`Espacio ${e.espacio}: apartado mientras se decide un cambio`}
          data-pista="Apartado mientras se decide un cambio"
        >
          <Icono nombre="candado" tamano={15} />
        </span>,
      );
      continue;
    }
    if (!puede) {
      if (!e.extra)
        nodos.push(
          <span
            key={clave}
            className="mst-celda"
            data-tipo="libre-fijo"
            data-ms-libre={clave}
            role="img"
            aria-label={`Espacio ${e.espacio} libre${pasado ? " · día pasado" : ""}`}
          >
            Libre
          </span>,
        );
      continue;
    }
    // Con una tomada: el turno completo solo entra por el espacio 1 de un turno vacío.
    const d = p.destinos
      ? (p.destinos.get(clave) ??
        ({
          ok: false,
          motivo: p.completo ? "Solo con el turno vacío" : "No disponible",
        } as Destino))
      : null;
    const motivo = d && !d.ok ? d.motivo : null;
    nodos.push(
      <button
        key={clave}
        type="button"
        className="mst-celda"
        data-tipo="mas"
        data-extra={e.extra || undefined}
        data-ms-libre={clave}
        data-ms-soltar={`espacio|${clave}`}
        data-ms-destino={d ? (d.ok ? "ok" : "no") : undefined}
        aria-label={`${d ? (d.ok ? "Colocar aquí" : `No: ${motivo}`) : "Programar aquí"} · espacio ${e.espacio}${e.extra ? " extra" : ""}`}
        data-pista={motivo ?? (e.extra ? "Espacio extra" : undefined)}
        onClick={() => p.alTocarLibre(t, e.espacio, e.extra)}
      >
        <Icono nombre="mas" tamano={tam === "dia" ? 18 : 17} />
        {tam === "dia" ? (
          <span className="mst-libre-t">
            <b>{motivo ? motivo : "Libre"}</b>
            {!motivo ? <small>{textoLibre(e.inicioMin, t.quedanMin, hhmm)}</small> : null}
          </span>
        ) : null}
      </button>,
    );
  }
  return (
    <div
      className="mst-pila"
      data-ms-turno={`${t.salaId}|${t.fecha}|${t.turno}`}
      data-completo={t.turnoCompleto || undefined}
    >
      {nodos.length ? nodos : <span className="mst-celda" data-tipo="vacio" aria-hidden="true" />}
      {t.noRealizadas.map((c) => (
        <NoRealizada key={c.programacionId} c={c} p={p} />
      ))}
    </div>
  );
}

// ── Franja «En la colegiada» (solo lectura) ───────────────────────────────────

function ChipColegiada({ c, zona, tam }: { c: ColegiadaMs; zona: string; tam: "dia" | "semana" }) {
  const hora = paredEnZona(new Date(c.inicio), zona).slice(11, 16);
  const fin = paredEnZona(new Date(new Date(c.fin).getTime() - 60_000), zona).slice(11, 16);
  const quien = c.paciente.nombre ?? c.paciente.iniciales;
  const apartada = textoMarca(c.apartadaEn, zona);
  return (
    <EnlaceTransicion
      href={enlaceColegiada(c.fecha)}
      transicion="avanzar"
      className="mst-col"
      data-ms-franja={c.programacionId}
      aria-label={`En la colegiada: ${tam === "dia" ? `${hora}–${fin}` : hora} · ${quien} · ${c.salaNombre}${apartada ? ` · apartada ${apartada}` : ""}. Abrir la mesa`}
    >
      <span className="mst-chip-h">
        <span className="tabular-nums">{tam === "dia" ? `${hora}–${fin}` : hora}</span>
        <Icono nombre="candado" tamano={12} className="mst-ic-gris" />
      </span>
      <span className="mst-chip-n">
        <b>{tam === "dia" ? quien : nombreCorto(c)}</b>
      </span>
      <span className="mst-chip-p">
        {c.salaNombre}
        {tam === "dia" && c.complemento ? ` · ${c.complemento}` : ""}
      </span>
      {tam === "dia" && apartada ? <span className="mst-chip-p">Apartada {apartada}</span> : null}
    </EnlaceTransicion>
  );
}

function FranjaDelDia({
  l,
  fecha,
  tam,
}: {
  l: LecturaMiServicio;
  fecha: string;
  tam: "dia" | "semana";
}) {
  const lista = l.franjaColegiada.filter((c) => c.fecha === fecha);
  if (!lista.length) return null;
  return (
    <div className="mst-franja" data-ms-franja-dia={fecha}>
      <div className="mst-franja-t">
        <b>En la colegiada</b>
        <small>solo lectura</small>
      </div>
      <div className="mst-franja-l">
        {lista.map((c) => (
          <ChipColegiada key={c.programacionId} c={c} zona={l.zona} tam={tam} />
        ))}
      </div>
    </div>
  );
}

// ── Selector de 7 días (libres por día) ───────────────────────────────────────

export function SelectorDias({
  l,
  dia,
  alElegir,
}: {
  l: LecturaMiServicio;
  dia: string;
  alElegir: (d: string) => void;
}) {
  return (
    <div className="mt-dias mst-dias" role="group" aria-label="Día de la semana">
      {l.dias.map((d) => {
        const libres = libresDelDia(l, d);
        const fest = l.festivos[d];
        return (
          <button
            key={d}
            type="button"
            className="mt-dia"
            aria-pressed={d === dia}
            data-dia={d}
            data-fest={fest ? "" : undefined}
            data-hoy={d === l.hoy ? "" : undefined}
            aria-label={`${diaCorto(d)}${fest ? ` (${fest})` : ""}: ${plural(libres, "libre", "libres")}`}
            onClick={() => alElegir(d)}
          >
            <span>{diaCorto(d)}</span>
            <b data-cero={libres ? undefined : ""}>{libres}</b>
          </button>
        );
      })}
    </div>
  );
}

// ── Día ───────────────────────────────────────────────────────────────────────

export function VistaDiaTel({
  p,
  dia,
  banda,
  vacio,
}: {
  p: PropsInteraccion;
  dia: string;
  banda: ReactNode;
  vacio: ReactNode;
}) {
  const l = p.lectura;
  const salas = salasDelDia(l, dia);
  const fuera = l.fueraDeTurno.filter((c) => c.fecha === dia);
  return (
    <div className="mst-dia" data-ms-vista-dia={dia}>
      {banda}
      {!l.salas.length ? vacio : null}
      {l.salas.length && !salas.length ? (
        <p className="mt-calma">Ninguna sala propia abre este día.</p>
      ) : null}
      {salas.map((s) => {
        const turnos = turnosALaVista(l, s.id, dia);
        const libres = turnos.reduce((n, t) => n + libresDeTurno(t, l.hoy), 0);
        return (
          <section key={s.id} className="mst-sala" data-ms-sala={s.id} aria-label={s.nombre}>
            <header className="mst-sala-h">
              <h3>{s.nombre}</h3>
              <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} />
              {libres ? (
                <span className="mst-libres">{plural(libres, "libre", "libres")}</span>
              ) : null}
            </header>
            <div className="mst-turnos" data-n={turnos.length}>
              {turnos.map((t) => {
                const lib = libresDeTurno(t, l.hoy);
                return (
                  <div key={t.turno} className="mst-turno" data-turno={t.turno}>
                    <div className="mst-turno-h">
                      <b>
                        {t.cerrado && turnos.length === 1
                          ? "Todo el día"
                          : rotuloTurno(t.turno, t.jornada)}
                      </b>
                      {t.abierto ? (
                        <span className="tabular-nums">
                          {hhmm(t.horario.P)}–{hhmm(t.horario.F)}
                        </span>
                      ) : null}
                      {lib ? (
                        <span className="mst-libres">{plural(lib, "libre", "libres")}</span>
                      ) : null}
                    </div>
                    <CeldaTurno t={t} tam="dia" p={p} />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {fuera.length ? (
        <section className="mst-sala" aria-label="Fuera de turno">
          <header className="mst-sala-h">
            <h3>Fuera de turno</h3>
          </header>
          <div className="mst-pila">
            {fuera.map((c) => (
              <ChipTel key={c.programacionId} c={c} tam="dia" p={p} />
            ))}
          </div>
        </section>
      ) : null}
      <FranjaDelDia l={l} fecha={dia} tam="dia" />
    </div>
  );
}

// ── Semana en el teléfono: un renglón por día ─────────────────────────────────

export function VistaSemanaLista({
  p,
  alVerDia,
  vacio,
}: {
  p: PropsInteraccion;
  alVerDia: (d: string) => void;
  vacio: ReactNode;
}) {
  const l = p.lectura;
  if (!l.salas.length) return <>{vacio}</>;
  return (
    <div className="mst-semana-l">
      {l.dias.map((d) => {
        const salas = salasDelDia(l, d);
        const fest = l.festivos[d];
        const libres = libresDelDia(l, d);
        return (
          <section key={d} className="mst-sala" data-ms-dia={d} data-fest={fest ? "" : undefined}>
            <header className="mst-sala-h">
              <button
                type="button"
                className="mst-dia-b"
                onClick={() => alVerDia(d)}
                aria-label={`Ver ${diaCorto(d)} en Día`}
              >
                <h3>{diaCorto(d)}</h3>
                <Icono nombre="chevron-derecha" tamano={14} />
              </button>
              {d === l.hoy ? (
                <span className="mst-tag" data-tono="hoy">
                  Hoy
                </span>
              ) : null}
              {fest ? (
                <span className="mst-tag" data-tono="fest">
                  {fest}
                </span>
              ) : null}
              {esPasado(l, d) ? <span className="mst-tag">Pasado</span> : null}
              {!esPasado(l, d) && salas.length ? (
                <span className="mst-libres">{plural(libres, "libre", "libres")}</span>
              ) : null}
            </header>
            {!salas.length ? <p className="mst-nota">Ninguna sala propia abre.</p> : null}
            {salas.map((s) => {
              const turnos = turnosALaVista(l, s.id, d);
              return (
                <div key={s.id} className="mst-ssala" data-ms-sala={s.id}>
                  <div className="mst-ssala-n">
                    {s.nombre}
                    <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} />
                  </div>
                  <div className="mst-sturnos" style={{ "--nt": turnos.length } as CSSProperties}>
                    {turnos.map((t) => (
                      <div key={t.turno} className="mst-sturno" data-turno={t.turno}>
                        <div className="mst-sturno-h">
                          {t.cerrado && turnos.length === 1
                            ? "Todo el día"
                            : rotuloTurno(t.turno, t.jornada)}
                        </div>
                        <CeldaTurno t={t} tam="semana" p={p} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            <FranjaDelDia l={l} fecha={d} tam="semana" />
          </section>
        );
      })}
    </div>
  );
}

// ── Semana en el plegable: rejilla con la columna de salas fija ───────────────

export function VistaSemanaRejilla({
  p,
  dia,
  alVerDia,
  vacio,
}: {
  p: PropsInteraccion;
  /** El día elegido (hoy, al abrir): queda a la vista. */
  dia: string;
  alVerDia: (d: string) => void;
  vacio: ReactNode;
}) {
  const l = p.lectura;
  const caja = useRef<HTMLDivElement>(null);
  const [anchoDia, setAnchoDia] = useState<number | null>(null);
  // Solo días ENTEROS a la vista (nunca uno partido): cada día mide lo que cabe.
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const calcular = () =>
      setAnchoDia(
        anchoDeDia(el.clientWidth, { etiqueta: 92 + 8, hueco: 8, min: 236, max: 480 }) || null,
      );
    calcular();
    const ro = new ResizeObserver(calcular);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lunes = l.dias[0];
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || !anchoDia) return;
    const k = Math.max(0, l.dias.indexOf(dia));
    el.scrollTo({ left: k * (anchoDia + 8), behavior: "instant" });
    // Solo al abrir, al cambiar de semana o de día (no con cada lectura nueva).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dia, lunes, !anchoDia]);
  if (!l.salas.length) return <>{vacio}</>;
  const filas: ReactNode[] = [];
  for (const s of l.salas) {
    // Los turnos que la sala abre algún día; cerrada toda la semana, al menos el matutino.
    const abre = TURNOS.filter((tn) =>
      l.turnos.some((t) => t.salaId === s.id && t.turno === tn && t.abierto),
    );
    const turnosSala = abre.length ? abre : (["matutino"] as const);
    filas.push(
      <div key={`${s.id}-n`} className="mst-rj-sala" data-ms-sala={s.id}>
        <b>{s.nombre}</b>
        <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} compacta />
      </div>,
    );
    for (const d of l.dias)
      filas.push(
        <div
          key={`${s.id}-n-${d}`}
          className="mst-rj-sum"
          data-pasado={esPasado(l, d) || undefined}
        >
          {(() => {
            const n = turnosDeSalaDia(l, s.id, d).reduce(
              (k, t) => k + t.espacios.filter((e) => e.cirugia && !e.prestamo).length,
              0,
            );
            return salaAbreElDia(l, s.id, d) ? plural(n, "cirugía", "cirugías") : "no abre";
          })()}
        </div>,
      );
    for (const tn of turnosSala) {
      const muestra = l.turnos.find((t) => t.salaId === s.id && t.turno === tn);
      const j = muestra?.jornada ?? "entre_semana";
      filas.push(
        <div key={`${s.id}-${tn}`} className="mst-rj-tur">
          <b>{abrevTurno(tn, j)}</b>
          {muestra?.abierto ? (
            <small className="tabular-nums">
              {hhmm(muestra.horario.P)}
              <br />
              {hhmm(muestra.horario.F)}
            </small>
          ) : null}
        </div>,
      );
      for (const d of l.dias) {
        const t = l.turnos.find((x) => x.salaId === s.id && x.fecha === d && x.turno === tn);
        filas.push(
          <div
            key={`${s.id}-${tn}-${d}`}
            className="mst-rj-cel"
            data-pasado={esPasado(l, d) || undefined}
            data-fest={l.festivos[d] ? "" : undefined}
          >
            {t ? (
              <CeldaTurno t={t} tam="semana" tamChip="dia" p={p} />
            ) : (
              <div className="mst-celda" data-tipo="sin">
                Sin turno
              </div>
            )}
          </div>,
        );
      }
    }
  }
  const hayFranja = l.franjaColegiada.length > 0;
  return (
    <div
      ref={caja}
      className="mst-rj"
      data-ms-desplaza=""
      data-ms-semana-rejilla=""
      tabIndex={0}
      aria-label="Semana: desliza para ver más días"
    >
      <div
        className="mst-rj-g"
        style={
          {
            "--nd": l.dias.length,
            ...(anchoDia ? { "--ad": `${anchoDia}px` } : {}),
          } as CSSProperties
        }
      >
        <div className="mst-rj-esq" aria-hidden="true" />
        {l.dias.map((d) => {
          const fest = l.festivos[d];
          const pasado = esPasado(l, d);
          const n = cirugiasDelDia(l, d).length;
          return (
            <div
              key={d}
              className="mst-rj-dia"
              data-hoy={d === l.hoy ? "" : undefined}
              data-fest={fest ? "" : undefined}
            >
              <button
                type="button"
                onClick={() => alVerDia(d)}
                aria-label={`Ver ${diaCorto(d)} en Día`}
              >
                <b>{diaCorto(d)}</b>
                {d === l.hoy ? (
                  <span className="mst-tag" data-tono="hoy">
                    Hoy
                  </span>
                ) : null}
                {fest ? (
                  <span className="mst-tag" data-tono="fest">
                    {fest}
                  </span>
                ) : null}
              </button>
              <small>
                {pasado ? (
                  plural(n, "cirugía", "cirugías")
                ) : (
                  <>
                    <span className="mst-libres">
                      {plural(libresDelDia(l, d), "libre", "libres")}
                    </span>
                    {` · ${plural(n, "cirugía", "cirugías")}`}
                  </>
                )}
              </small>
            </div>
          );
        })}
        {filas}
        {hayFranja ? (
          <>
            <div className="mst-rj-sala">
              <b>En la colegiada</b>
              <small>solo lectura</small>
            </div>
            {l.dias.map((d) => (
              <div key={`f-${d}`} className="mst-rj-cel" data-pasado={esPasado(l, d) || undefined}>
                <div className="mst-franja-l">
                  {l.franjaColegiada
                    .filter((c) => c.fecha === d)
                    .map((c) => (
                      <ChipColegiada key={c.programacionId} c={c} zona={l.zona} tam="semana" />
                    ))}
                </div>
              </div>
            ))}
          </>
        ) : null}
      </div>
    </div>
  );
}

// ── Mes (plegable) ────────────────────────────────────────────────────────────

export function VistaMesTel({
  mes,
  dias,
  hoy,
  cargando,
  alVerDia,
}: {
  mes: string;
  dias: DiaMesMs[] | null;
  hoy: string;
  cargando: boolean;
  alVerDia: (d: string) => void;
}) {
  const porFecha = new Map((dias ?? []).map((d) => [d.fecha, d]));
  const inicio = lunesDe(mes);
  const celdas: string[] = [];
  for (let i = 0; i < 42; i++) {
    const f = sumarDias(inicio, i);
    if (i >= 35 && f.slice(0, 7) !== mes.slice(0, 7)) break;
    celdas.push(f);
  }
  return (
    <div className="mst-mes" aria-busy={cargando || undefined} data-ms-mes={mes}>
      {["L", "M", "X", "J", "V", "S", "D"].map((x) => (
        <span key={x} className="mst-mes-cab" aria-hidden="true">
          {x}
        </span>
      ))}
      {celdas.map((f) => {
        const d = porFecha.get(f);
        const fuera = f.slice(0, 7) !== mes.slice(0, 7);
        return (
          <button
            key={f}
            type="button"
            className="mst-mes-d"
            data-fecha={f}
            data-fuera={fuera || undefined}
            data-hoy={f === hoy ? "" : undefined}
            data-fest={d?.festivo ? "" : undefined}
            onClick={() => alVerDia(f)}
            aria-label={`${diaCorto(f)}${d ? `: ${plural(d.cirugias, "cirugía", "cirugías")}, ${plural(d.libres, "libre", "libres")}${d.festivo ? `, ${d.festivo}` : ""}${d.publicado ? ", publicada" : ""}` : ""}`}
          >
            <span className="mst-mes-n">
              <b>{Number(f.slice(8))}</b>
              {d?.publicado ? <Icono nombre="cheque" tamano={12} className="mst-ic-ok" /> : null}
            </span>
            {d?.festivo ? (
              <span className="mst-tag" data-tono="fest">
                {d.festivo}
              </span>
            ) : null}
            {d && (d.cirugias || d.libres) ? (
              <span className="mst-mes-c">
                {d.cirugias ? <span>{plural(d.cirugias, "cirugía", "cirugías")}</span> : null}
                {d.libres && f >= hoy ? (
                  <span className="mst-libres">{plural(d.libres, "libre", "libres")}</span>
                ) : null}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
