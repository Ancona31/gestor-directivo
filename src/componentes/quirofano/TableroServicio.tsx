"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Alerta, Boton, Hoja, Icono, Notificacion } from "@/componentes/ui";
import { reacomodar, type OrdenExterna, type OrdenPiso } from "@/lib/dominio/quirofano/colas";
import {
  DIAS_SEMANA,
  diaSemana,
  fechaCorta,
  fechaLarga,
  inicioDeMes,
  lunesDe,
  mayuscula,
  sumarDias,
  sumarMeses,
  tituloMes,
  tituloSemana,
} from "@/lib/dominio/quirofano/dia";
import {
  evaluarSoltar,
  nombreDeCirugia,
  proponerLugares,
  sePuedeMover,
  type LugarPropuesto,
  type ObjetivoSoltar,
} from "@/lib/dominio/quirofano/tablero/ocupacion";
import type {
  CirugiaTablero,
  ColaPorProgramar as Pestana,
  ColasTablero,
  ContextoTablero,
  DatosProgramar,
  LugarSala,
  PacienteCola,
  ResultadoAccion,
  SalaTablero,
} from "@/lib/dominio/quirofano/tablero/tipos";
import {
  horaDeMinuto,
  NOMBRE_TURNO,
  turnoDelMinuto,
  type TurnoQuirurgico,
} from "@/lib/dominio/quirofano/tiempo";
import { useArrastre, type Evaluacion, type Origen } from "./arrastre";
import { BarraCalendario, useEsTelefono, type VistaTablero } from "./BarraCalendario";
import { BurbujaDetalle } from "./BurbujaDetalle";
import {
  ColaPorProgramar,
  pacienteMovible,
  vistaDeCola,
  type AcomodoColas,
  type FiltroIncapacidad,
} from "./ColaPorProgramar";
import { DetalleCirugia, DetallePaciente, tituloCirugia, tituloPaciente } from "./Detalles";
import { HojaProgramar } from "./HojaProgramar";
import { RetirarSolicitud } from "./RetirarSolicitud";
import { TableroDia, TableroMes, TableroSemana, type PropsVistaTablero } from "./Tableros";
import { ContenidoCopia } from "./TarjetaCirugia";
import "./quirofano.css";

export interface AccionesTablero {
  /** Programar por primera vez (hoja de programar). */
  programar: (d: DatosProgramar) => Promise<ResultadoAccion>;
  /** Mover al instante: misma duración y mismos datos. */
  mover: (id: string, lugar: LugarSala) => Promise<ResultadoAccion>;
  /** «Deshacer» del aviso: regresar a donde estaba. */
  deshacerMover: (id: string, anterior: LugarSala) => Promise<ResultadoAccion>;
  /** Acomodo a mano de una cola (ids en orden). */
  reacomodar?: (cola: "piso" | "externa", ids: readonly string[]) => void;
  /** Quitarle la fecha (vuelve a su cola; en Piso, sale de «Programado»). Solo de mañana en adelante. */
  desprogramar?: (id: string) => Promise<ResultadoAccion>;
  /** El jefe o su suplente marca el material como confirmado. */
  confirmarMaterial?: (id: string) => Promise<ResultadoAccion>;
  /** Retirar de la cola una solicitud de consulta externa sin fecha, con motivo (QX, 0891). */
  retirar?: (id: string, motivo: string) => Promise<ResultadoAccion>;
  /**
   * «Cerrar a mano» (Q3B): abre el cierre de una cirugía de hoy o de un día anterior que aún no se
   * cierra. Todo el servicio (también el residente).
   */
  cerrar?: (id: string) => void;
  /**
   * Abre el pedido de material (Q5A) de una cirugía programada o de un paciente de la cola: verlo,
   * pedirlo («Detenidos · Falta pedir el material») o cambiarlo. Todo el servicio.
   */
  material?: (ref: { tipo: "cirugia" | "paciente"; id: string }) => void;
}

export interface PropsTableroServicio {
  contexto: ContextoTablero;
  salas: readonly SalaTablero[];
  cirugias: readonly CirugiaTablero[];
  colas: ColasTablero;
  acciones: AccionesTablero;
  /** Día que se abre (la semana que se programa). */
  fechaInicial: string;
  vistaInicial?: VistaTablero;
  /** Acomodo a mano ya guardado (Q2A, `cola_orden`); sin él, el orden sugerido. */
  acomodoInicial?: AcomodoColas;
  /**
   * Lo que va sobre el tablero en vista Día (Q3A: la banda del día con «Publicar» y los impresos).
   * Recibe el día que se ve.
   */
  bandaDelDia?: (fecha: string) => ReactNode;
  /** Atajos «Hoy» y «Mañana» (abren la vista Día de ese día). */
  atajosDia?: boolean;
}

type Detalle =
  | { tipo: "cirugia"; id: string; ancla: HTMLElement }
  | { tipo: "paciente"; id: string; ancla: HTMLElement }
  | null;

type Aviso = {
  titulo: string;
  mensaje?: string;
  tono: "verde" | "naranja" | "rojo" | "acento";
  icono: "exito" | "atencion" | "error";
  accion?: { etiqueta: string; alElegir: () => void };
  clave: number;
};

const textoLugar = (salas: readonly SalaTablero[], ctx: ContextoTablero) => (l: LugarSala) => {
  const t = turnoDelMinuto(l.inicioMin, ctx.turnos);
  const sala = salas.length > 1 ? ` · ${salas.find((s) => s.id === l.salaId)?.nombre ?? ""}` : "";
  return `${mayuscula(DIAS_SEMANA[diaSemana(l.fecha)])} ${Number(l.fecha.slice(8))}${sala} · ${
    t ? NOMBRE_TURNO[t].toLowerCase() : "fuera de turno"
  } · ${horaDeMinuto(l.inicioMin)}`;
};

/**
 * Tablero del servicio (quirofano-servicio.md §3–§6; maqueta aprobada «quirofano-servicio.html»):
 * la cola «Por programar» a un lado y el tablero Día | Semana | Mes al otro (en teléfono, en dos
 * pestañas y sin Mes). Arrastrar de la cola abre la hoja de programar; arrastrar una cirugía la mueve
 * al instante con «Deshacer». Recibe todo por propiedades: los datos y las acciones los pone quien lo
 * usa (la muestra, o las lecturas y acciones de servidor de Q2A).
 */
export function TableroServicio({
  contexto: ctx,
  salas,
  cirugias,
  colas,
  acciones,
  fechaInicial,
  vistaInicial = "semana",
  acomodoInicial,
  bandaDelDia,
  atajosDia,
}: PropsTableroServicio) {
  const telefono = useEsTelefono();
  const [vistaElegida, setVista] = useState<VistaTablero>(vistaInicial);
  const vista: VistaTablero = telefono && vistaElegida === "mes" ? "semana" : vistaElegida;
  const [fecha, setFecha] = useState(fechaInicial);
  const [panel, setPanel] = useState<"cola" | "tablero">("tablero");
  const [pestana, setPestana] = useState<Pestana>("piso");
  const [ordenPiso, setOrdenPiso] = useState<OrdenPiso>({ modo: "sugerido" });
  const [ordenExterna, setOrdenExterna] = useState<OrdenExterna>({ modo: "sugerido" });
  const [acomodo, setAcomodo] = useState<AcomodoColas>(
    acomodoInicial ?? { piso: null, externa: null },
  );
  const [filtro, setFiltro] = useState<FiltroIncapacidad>({ RT: false, EG: false });
  const [resaltado, setResaltado] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<Detalle>(null);
  const [hoja, setHoja] = useState<{ pacienteId: string; lugar: LugarSala } | null>(null);
  const [elegir, setElegir] = useState<LugarSala | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  /** Festivo: no bloquea; se pregunta antes de programar o mover ahí (quirofano-dia.md §6). */
  const [confirmarFestivo, setConfirmarFestivo] = useState<{ seguir: () => void } | null>(null);
  const [desprogramando, setDesprogramando] = useState<CirugiaTablero | null>(null);
  /** Paciente de consulta externa cuyo retiro se está confirmando en su detalle (QX). */
  const [retirando, setRetirando] = useState<string | null>(null);
  const siEsFestivo = (fechaDestino: string, seguir: () => void) => {
    if (ctx.festivos[fechaDestino]) setConfirmarFestivo({ seguir });
    else seguir();
  };
  const [nuevas, setNuevas] = useState<ReadonlySet<string>>(new Set());
  const [enMano, setEnMano] = useState<Origen | null>(null);
  const copia = useRef<HTMLDivElement>(null);

  const todos = useMemo(() => [...colas.piso, ...colas.externa, ...colas.suspendidas], [colas]);
  const pacienteDe = useCallback((id: string) => todos.find((p) => p.id === id) ?? null, [todos]);
  const cirugiaDe = useCallback(
    (id: string) => cirugias.find((c) => c.id === id) ?? null,
    [cirugias],
  );
  const movible = useCallback(
    (c: CirugiaTablero) => ctx.puedeProgramar && sePuedeMover(c, ctx.hoy),
    [ctx],
  );
  const lugarTxt = useMemo(() => textoLugar(salas, ctx), [salas, ctx]);
  /** Se cierra el día de la cirugía o después, mientras no esté cerrada (Q3B). */
  const cerrable = (c: CirugiaTablero) =>
    !!acciones.cerrar && c.fecha <= ctx.hoy && c.estado !== "realizada";

  const avisar = (a: Omit<Aviso, "clave">) => setAviso({ ...a, clave: Date.now() });
  const marcarNueva = (id: string) => {
    setNuevas(new Set([id]));
    window.setTimeout(() => setNuevas(new Set()), 900);
  };

  /* ── Navegación del calendario ── */
  const navegar = (dir: 1 | -1) => {
    if (vista === "dia") setFecha((f) => sumarDias(f, dir));
    else if (vista === "semana") setFecha((f) => sumarDias(lunesDe(f), 7 * dir));
    else setFecha((f) => sumarMeses(inicioDeMes(f), dir));
  };
  const titulo =
    vista === "dia"
      ? mayuscula(fechaLarga(fecha))
      : vista === "semana"
        ? tituloSemana(fecha)
        : tituloMes(fecha);
  const puedeAnterior =
    vista === "dia"
      ? fecha > ctx.desde
      : vista === "semana"
        ? lunesDe(fecha) > ctx.desde
        : inicioDeMes(fecha) > inicioDeMes(ctx.desde);
  const puedeSiguiente =
    vista === "dia"
      ? fecha < ctx.hasta
      : vista === "semana"
        ? sumarDias(lunesDe(fecha), 7) <= ctx.hasta
        : inicioDeMes(fecha) < inicioDeMes(ctx.hasta);
  const verDia = (f: string) => {
    setFecha(f);
    setVista("dia");
    setDetalle(null);
  };

  /* ── Mover al instante ── */
  const moverAhora = async (c: CirugiaTablero, l: LugarSala) => {
    if (c.fecha === l.fecha && c.salaId === l.salaId && c.inicioMin === l.inicioMin) return;
    const anterior: LugarSala = { fecha: c.fecha, salaId: c.salaId!, inicioMin: c.inicioMin };
    const ev = evaluarSoltar(
      ctx,
      salas,
      cirugias,
      {
        tipo: "hueco",
        fecha: l.fecha,
        salaId: l.salaId,
        turno: turnoDelMinuto(l.inicioMin, ctx.turnos) ?? "matutino",
        inicioMin: l.inicioMin,
      },
      { tipo: "cirugia", cirugia: c },
      lugarTxt,
    );
    const avisosCortos = ev.ok ? ev.avisos : [];
    const r = await acciones.mover(c.id, l);
    if (!r.ok) {
      avisar({ titulo: r.mensaje, tono: "naranja", icono: "atencion" });
      return;
    }
    if (vista === "dia") setFecha(l.fecha);
    else if (vista === "semana" && lunesDe(l.fecha) !== lunesDe(fecha)) setFecha(l.fecha);
    marcarNueva(c.id);
    const extra = [...avisosCortos, ...(r.avisos ?? [])];
    avisar({
      titulo: `Movida a ${lugarTxt(l)}`,
      mensaje: extra.length ? mayuscula(extra.join(" · ")) : undefined,
      tono: extra.length ? "naranja" : "verde",
      icono: extra.length ? "atencion" : "exito",
      accion: {
        etiqueta: "Deshacer",
        alElegir: async () => {
          const d = await acciones.deshacerMover(c.id, anterior);
          if (!d.ok) {
            avisar({ titulo: d.mensaje, tono: "naranja", icono: "atencion" });
            return;
          }
          if (vista === "dia") setFecha(anterior.fecha);
          marcarNueva(c.id);
          avisar({ titulo: `Regresó a ${lugarTxt(anterior)}`, tono: "verde", icono: "exito" });
        },
      },
    });
  };

  /* ── Programar (primera vez) ── */
  const abrirHoja = (pacienteId: string, lugar: LugarSala) => {
    setDetalle(null);
    setElegir(null);
    setHoja({ pacienteId, lugar });
  };
  const programar = (d: DatosProgramar) => siEsFestivo(d.fecha, () => void programarYa(d));
  const programarYa = async (d: DatosProgramar) => {
    setGuardando(true);
    const r = await acciones.programar(d);
    setGuardando(false);
    if (!r.ok) {
      avisar({ titulo: r.mensaje, tono: "rojo", icono: "error" });
      return;
    }
    const p = pacienteDe(d.pacienteId);
    setHoja(null);
    if (vista === "dia") setFecha(d.fecha);
    else if (lunesDe(d.fecha) !== lunesDe(fecha)) setFecha(d.fecha);
    if (telefono) setPanel("tablero");
    const extra = r.avisos ?? [];
    avisar({
      titulo: `${p?.paciente ?? "Paciente"} · Programada`,
      mensaje: [
        `${lugarTxt(d)}. ${p?.origen === "piso" ? "En la ficha ya dice «Programado»." : "El médico que la mandó ya la ve."}`,
        ...extra.map((a) => `${mayuscula(a)}.`),
      ].join(" "),
      tono: extra.length ? "naranja" : "verde",
      icono: extra.length ? "atencion" : "exito",
    });
  };

  /* ── Arrastrar y soltar ── */
  const objetivoATurno = (o: ObjetivoSoltar): TurnoQuirurgico | null =>
    o.tipo === "dia" ? null : o.turno;
  const evaluar = (o: Origen, obj: ObjetivoSoltar): Evaluacion => {
    const arr =
      o.tipo === "cirugia"
        ? (() => {
            const c = cirugiaDe(o.id);
            return c ? ({ tipo: "cirugia", cirugia: c } as const) : null;
          })()
        : ({ tipo: "paciente" } as const);
    if (!arr) return { ok: false, mensaje: "" };
    const r = evaluarSoltar(ctx, salas, cirugias, obj, arr, lugarTxt);
    if (!r.ok) return { ok: false, mensaje: r.mensaje };
    if (o.tipo === "paciente" && obj.tipo !== "dia") {
      const s = salas.find((x) => x.id === obj.salaId);
      const t = objetivoATurno(obj);
      return {
        ok: true,
        mensaje: `${s?.nombre ?? ""} · ${t ? NOMBRE_TURNO[t].toLowerCase() : ""} · desde las ${horaDeMinuto(r.inicioMin ?? 0)}`,
      };
    }
    return { ok: true, mensaje: r.mensaje };
  };
  const alSoltar = (o: Origen, obj: ObjetivoSoltar) => {
    if (o.tipo === "cirugia") {
      const c = cirugiaDe(o.id);
      if (!c) return;
      const r = evaluarSoltar(ctx, salas, cirugias, obj, { tipo: "cirugia", cirugia: c }, lugarTxt);
      if (r.ok && r.salaId && r.inicioMin !== undefined)
        siEsFestivo(r.fecha, () => {
          if (r.salaId && r.inicioMin !== undefined)
            void moverAhora(c, { fecha: r.fecha, salaId: r.salaId, inicioMin: r.inicioMin });
        });
      return;
    }
    if (obj.tipo === "dia") {
      const l = proponerLugares(ctx, salas, cirugias, {
        soloFecha: obj.fecha,
        cuantos: 1,
        duracionMin: 30,
      })[0];
      if (l) abrirHoja(o.id, l);
      return;
    }
    const r = evaluarSoltar(ctx, salas, cirugias, obj, { tipo: "paciente" }, lugarTxt);
    if (r.ok && r.inicioMin !== undefined)
      abrirHoja(o.id, { fecha: obj.fecha, salaId: obj.salaId, inicioMin: r.inicioMin });
  };
  const visiblesDe = (cola: "piso" | "externa") =>
    vistaDeCola(cola, { colas, ordenPiso, ordenExterna, acomodo, filtro, contexto: ctx }).map(
      (p) => p.id,
    );

  useArrastre({
    habilitado: ctx.puedeProgramar,
    copia,
    alIniciar: (o) => {
      setDetalle(null);
      flushSync(() => setEnMano(o));
    },
    evaluar,
    alSoltar,
    alRechazar: (o, e) =>
      avisar({
        titulo: e.mensaje
          ? e.mensaje.startsWith("No alcanza")
            ? e.mensaje
            : `${e.mensaje}. No se ${o.tipo === "cirugia" ? "movió" : "programó"}.`
          : "No se puede soltar ahí.",
        tono: "naranja",
        icono: "atencion",
      }),
    alReacomodar: (cola, id, refId, despues) => {
      if (cola !== "piso" && cola !== "externa") return;
      const ids = reacomodar(visiblesDe(cola), id, refId, despues);
      setAcomodo((a) => ({ ...a, [cola]: ids }));
      if (cola === "piso") setOrdenPiso({ modo: "sugerido" });
      else setOrdenExterna({ modo: "sugerido" });
      setResaltado(id);
      acciones.reacomodar?.(cola, ids);
    },
    alTerminar: () => setEnMano(null),
    alLevantarDeCola: telefono ? () => setPanel("tablero") : undefined,
  });

  /* ── Detalle ── */
  const detCirugia = detalle?.tipo === "cirugia" ? cirugiaDe(detalle.id) : null;
  const detPaciente = detalle?.tipo === "paciente" ? pacienteDe(detalle.id) : null;
  const lugaresDe = (p: PacienteCola): LugarPropuesto[] =>
    pacienteMovible(p, ctx) ? proponerLugares(ctx, salas, cirugias, { cuantos: 3 }) : [];
  let det: { titulo: string; subtitulo?: string; cuerpo: ReactNode } | null = null;
  if (detCirugia)
    det = {
      ...tituloCirugia(detCirugia, salas),
      cuerpo: (
        <DetalleCirugia
          cirugia={detCirugia}
          contexto={ctx}
          salas={salas}
          nombre={nombreDeCirugia(ctx, cirugias, detCirugia)}
          movible={movible(detCirugia)}
          alMaterial={
            acciones.material && detCirugia.estado !== "realizada"
              ? () => {
                  setDetalle(null);
                  acciones.material!({ tipo: "cirugia", id: detCirugia.id });
                }
              : undefined
          }
          acciones={
            (movible(detCirugia) && (acciones.desprogramar || acciones.confirmarMaterial)) ||
            cerrable(detCirugia) ? (
              <div className="mt-3 flex flex-wrap justify-end gap-2 px-2">
                {cerrable(detCirugia) ? (
                  <Boton
                    variante="relleno"
                    tamano="compacto"
                    onClick={() => acciones.cerrar!(detCirugia.id)}
                  >
                    Cerrar a mano
                  </Boton>
                ) : null}
                {movible(detCirugia) &&
                acciones.confirmarMaterial &&
                detCirugia.material?.estado === "solicitado" ? (
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    onClick={async () => {
                      const r = await acciones.confirmarMaterial!(detCirugia.id);
                      avisar(
                        r.ok
                          ? { titulo: "Material confirmado", tono: "verde", icono: "exito" }
                          : { titulo: r.mensaje, tono: "naranja", icono: "atencion" },
                      );
                    }}
                  >
                    Material confirmado
                  </Boton>
                ) : null}
                {movible(detCirugia) && acciones.desprogramar && detCirugia.fecha > ctx.hoy ? (
                  <Boton
                    variante="peligro-tintado"
                    tamano="compacto"
                    onClick={() => setDesprogramando(detCirugia)}
                  >
                    Desprogramar
                  </Boton>
                ) : null}
              </div>
            ) : null
          }
        />
      ),
    };
  else if (detPaciente)
    det = {
      ...tituloPaciente(detPaciente),
      cuerpo: (
        <DetallePaciente
          paciente={detPaciente}
          contexto={ctx}
          salas={salas}
          lugares={lugaresDe(detPaciente)}
          alElegirLugar={(l) => abrirHoja(detPaciente.id, l)}
          alMaterial={
            acciones.material
              ? () => {
                  setDetalle(null);
                  acciones.material!({ tipo: "paciente", id: detPaciente.id });
                }
              : undefined
          }
          acciones={
            // Retirar de la cola (QX): la jefatura, una de consulta externa sin fecha.
            acciones.retirar &&
            ctx.puedeProgramar &&
            detPaciente.origen === "externa" &&
            !detPaciente.suspension ? (
              retirando === detPaciente.id ? (
                <div className="mt-2">
                  <RetirarSolicitud
                    paciente={detPaciente.paciente}
                    quien="jefatura"
                    alCancelar={() => setRetirando(null)}
                    alRetirar={async (motivo) => {
                      const p = detPaciente;
                      const r = await acciones.retirar!(p.id, motivo);
                      if (!r.ok) return r.mensaje;
                      setRetirando(null);
                      setDetalle(null);
                      avisar({ titulo: `${p.paciente} · retirada`, tono: "verde", icono: "exito" });
                      return null;
                    }}
                  />
                </div>
              ) : (
                <div className="mt-3 flex justify-end px-2">
                  <Boton
                    variante="peligro-tintado"
                    tamano="compacto"
                    onClick={() => setRetirando(detPaciente.id)}
                    data-retirar-solicitud=""
                  >
                    Retirar de la cola
                  </Boton>
                </div>
              )
            ) : null
          }
        />
      ),
    };

  const propsVista: PropsVistaTablero = {
    contexto: ctx,
    salas,
    cirugias,
    movible,
    nuevas,
    alTocarCirugia: (c, ancla) => setDetalle({ tipo: "cirugia", id: c.id, ancla }),
    alTocarHueco: (l) => setElegir({ fecha: l.fecha, salaId: l.salaId, inicioMin: l.inicioMin }),
    alVerDia: verDia,
  };

  const cola = (
    <ColaPorProgramar
      contexto={ctx}
      colas={colas}
      pestana={pestana}
      alCambiarPestana={setPestana}
      ordenPiso={ordenPiso}
      ordenExterna={ordenExterna}
      alCambiarOrdenPiso={(o) => {
        setOrdenPiso(o);
        if (o.modo === "sugerido" && ordenPiso.modo === "sugerido")
          setAcomodo((a) => ({ ...a, piso: null }));
      }}
      alCambiarOrdenExterna={(o) => {
        setOrdenExterna(o);
        if (o.modo === "sugerido" && ordenExterna.modo === "sugerido")
          setAcomodo((a) => ({ ...a, externa: null }));
      }}
      acomodo={acomodo}
      alVolverSugerido={(c) => {
        setAcomodo((a) => ({ ...a, [c]: null }));
        if (c === "piso") setOrdenPiso({ modo: "sugerido" });
        else setOrdenExterna({ modo: "sugerido" });
        acciones.reacomodar?.(c, []);
      }}
      filtro={filtro}
      alCambiarFiltro={setFiltro}
      resaltado={resaltado}
      alTocarPaciente={(p, ancla) => setDetalle({ tipo: "paciente", id: p.id, ancla })}
      altoLista={telefono ? undefined : "calc(100dvh - 240px)"}
    />
  );

  const tablero = (
    <section className="min-w-0" aria-label="Tablero">
      <BarraCalendario
        vista={vista}
        alCambiarVista={(v) => {
          setVista(v);
          if (v === "mes" || v === "semana") setDetalle(null);
        }}
        titulo={titulo}
        alAnterior={() => navegar(-1)}
        alSiguiente={() => navegar(1)}
        puedeAnterior={puedeAnterior}
        puedeSiguiente={puedeSiguiente}
        sinMes={telefono}
        alIrASemanaProgramable={() => setFecha(fechaInicial)}
        nota={`Solo las salas y las cirugías de ${ctx.servicio}.`}
        extra={
          atajosDia ? (
            <span className="qx-atajos" role="group" aria-label="Día de quirófano">
              {(
                [
                  ["Hoy", ctx.hoy],
                  ["Mañana", sumarDias(ctx.hoy, 1)],
                ] as const
              ).map(([texto, f]) => (
                <button
                  key={texto}
                  type="button"
                  aria-pressed={vista === "dia" && fecha === f}
                  onClick={() => verDia(f)}
                >
                  {texto}
                </button>
              ))}
            </span>
          ) : null
        }
      />
      {vista === "dia" ? (
        <>
          {bandaDelDia ? bandaDelDia(fecha) : null}
          <TableroDia {...propsVista} fecha={fecha} telefono={telefono} />
        </>
      ) : vista === "semana" ? (
        <TableroSemana key={lunesDe(fecha)} {...propsVista} fecha={fecha} telefono={telefono} />
      ) : (
        <TableroMes {...propsVista} mes={fecha} diaElegido={fecha} />
      )}
    </section>
  );

  const totalCola = colas.piso.length + colas.externa.length + colas.suspendidas.length;
  const elegibles = [
    ...colas.piso.filter((p) => !p.detenido),
    ...colas.externa,
    ...colas.suspendidas.filter((p) => p.suspension?.reprogramable),
  ];
  const enManoCirugia = enMano?.tipo === "cirugia" ? cirugiaDe(enMano.id) : null;
  const enManoPaciente = enMano?.tipo === "paciente" ? pacienteDe(enMano.id) : null;

  return (
    <div className="qx" data-tablero-servicio="">
      {telefono ? (
        <>
          <div className="qx-tabs qx-ptabs" role="group" aria-label="Sección">
            <button type="button" aria-pressed={panel === "cola"} onClick={() => setPanel("cola")}>
              Por programar <i>{totalCola}</i>
            </button>
            <button
              type="button"
              aria-pressed={panel === "tablero"}
              onClick={() => setPanel("tablero")}
            >
              Tablero
            </button>
          </div>
          {/* Los dos quedan montados: el renglón que se arrastra sigue vivo al pasar al tablero. */}
          <div hidden={panel !== "cola"}>{cola}</div>
          <div hidden={panel !== "tablero"}>{tablero}</div>
        </>
      ) : (
        <div className="qx-ms">
          {cola}
          {tablero}
        </div>
      )}

      <BurbujaDetalle
        abierto={!!det}
        ancla={detalle?.ancla ?? null}
        titulo={det?.titulo ?? ""}
        subtitulo={det?.subtitulo}
        alCerrar={() => {
          setDetalle(null);
          setRetirando(null);
        }}
        telefono={telefono}
      >
        {det?.cuerpo}
      </BurbujaDetalle>

      <HojaProgramar
        abierto={!!hoja}
        paciente={hoja ? pacienteDe(hoja.pacienteId) : null}
        lugar={hoja?.lugar ?? null}
        contexto={ctx}
        salas={salas}
        cirugias={cirugias}
        alCancelar={() => setHoja(null)}
        alProgramar={programar}
        guardando={guardando}
      />

      <Hoja
        abierto={!!elegir}
        alCerrar={() => setElegir(null)}
        titulo="¿A quién programas aquí?"
        descripcion={
          elegir
            ? `${mayuscula(fechaCorta(elegir.fecha))} · ${salas.find((s) => s.id === elegir.salaId)?.nombre ?? ""} · desde las ${horaDeMinuto(elegir.inicioMin)}. La duración la eliges en el siguiente paso.`
            : undefined
        }
      >
        <div className="qx">
          <div className="qx-grp">
            {elegibles.map((p) => (
              <button
                key={p.id}
                type="button"
                className="qx-set"
                onClick={() => elegir && abrirHoja(p.id, elegir)}
              >
                <span className="qx-k">
                  {p.paciente}
                  <small>
                    {p.origen === "piso" ? `Piso · cama ${p.cama}` : "Consulta externa"} ·{" "}
                    {p.procedimiento}
                  </small>
                </span>
                <Icono nombre="chevron-derecha" tamano={16} className="text-texto-cuaternario" />
              </button>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <Boton variante="gris" onClick={() => setElegir(null)}>
              Cancelar
            </Boton>
          </div>
        </div>
      </Hoja>

      <div ref={copia} className="qx qx-copia" aria-hidden="true" hidden>
        <ContenidoCopia cirugia={enManoCirugia} paciente={enManoPaciente} />
      </div>

      <Alerta
        abierto={!!confirmarFestivo}
        alCerrar={() => setConfirmarFestivo(null)}
        titulo="Es día festivo. ¿Seguro que quieres programar aquí?"
        icono="calendario"
        tonoIcono="naranja"
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarFestivo(null) },
          {
            etiqueta: "Programar",
            alElegir: () => {
              const s2 = confirmarFestivo;
              setConfirmarFestivo(null);
              s2?.seguir();
            },
          },
        ]}
      />
      <Alerta
        abierto={!!desprogramando}
        alCerrar={() => setDesprogramando(null)}
        titulo={`¿Quitarle la fecha a ${desprogramando?.paciente ?? ""}?`}
        mensaje={
          desprogramando?.origen === "piso"
            ? "Vuelve a la cola de Piso y deja de estar «Programado»."
            : "Vuelve a la cola de consulta externa."
        }
        icono="calendario"
        tonoIcono="rojo"
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setDesprogramando(null) },
          {
            etiqueta: "Desprogramar",
            estilo: "destructiva",
            alElegir: async () => {
              const c = desprogramando;
              setDesprogramando(null);
              if (!c || !acciones.desprogramar) return;
              const r = await acciones.desprogramar(c.id);
              setDetalle(null);
              avisar(
                r.ok
                  ? { titulo: `${c.paciente} · sin fecha`, tono: "verde", icono: "exito" }
                  : { titulo: r.mensaje, tono: "naranja", icono: "atencion" },
              );
            },
          },
        ]}
      />
      {aviso ? (
        <Notificacion
          key={aviso.clave}
          visible
          alCerrar={() => setAviso(null)}
          titulo={aviso.titulo}
          mensaje={aviso.mensaje}
          icono={aviso.icono}
          tono={aviso.tono}
          duracion={aviso.accion ? 6000 : 4200}
          accion={aviso.accion}
        />
      ) : null}
    </div>
  );
}
