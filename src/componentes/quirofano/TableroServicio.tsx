"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as EventoRaton,
  type ReactNode,
} from "react";
import { createPortal, flushSync } from "react-dom";
import {
  Alerta,
  Boton,
  BurbujaIcono,
  Hoja,
  Icono,
  Menu,
  Notificacion,
  type ElementoMenu,
} from "@/componentes/ui";
import { reacomodar, type OrdenExterna, type OrdenPiso } from "@/lib/dominio/quirofano/colas";
import {
  DIAS_SEMANA,
  MESES,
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
  sePuedeDesprogramar,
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
import { objetivoDe, useArrastre, type Evaluacion, type Origen } from "./arrastre";
import { useEsTelefono, type VistaTablero } from "./BarraCalendario";
import { Desplazable } from "./Desplazable";
import { BurbujaDetalle } from "./BurbujaDetalle";
import {
  ColaPorProgramar,
  pacienteMovible,
  vistaDeCola,
  type AcomodoColas,
  type FiltroIncapacidad,
} from "./ColaPorProgramar";
import { DetalleCirugia, DetallePaciente, tituloCirugia, tituloPaciente } from "./Detalles";
import { LeyendaColores } from "./LeyendaColores";
import { DetalleNoRealizadas, tituloNoRealizadas } from "./NoRealizadas";
import { ElegirAlSoltar, type SoltarEncima } from "./ElegirAlSoltar";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { HojaProgramar } from "./HojaProgramar";
import { RetirarSolicitud } from "./RetirarSolicitud";
import { TableroDia, TableroMes, TableroSemana, type PropsVistaTablero } from "./Tableros";
import { ContenidoCopia } from "./TarjetaCirugia";
import { CodigoYTexto } from "./CodigoYTexto";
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
  /**
   * Soltar una cirugía encima de otra (E4B): «Intercambiar las dos» o «Recorrer las siguientes» (la
   * que se mueve queda en el lugar de la otra y las siguientes se recorren). Sin ellas, soltar
   * encima busca el primer lugar libre del turno, como antes.
   */
  intercambiar?: (a: string, b: string) => Promise<ResultadoAccion>;
  recorrer?: (id: string, lugar: LugarSala) => Promise<ResultadoAccion>;
  /** Quitarle la fecha (vuelve a su cola; en Piso, sale de «Programado»). Las de hoy no (se suspenden). */
  desprogramar?: (id: string) => Promise<ResultadoAccion>;
  /** El jefe o su suplente marca el material como confirmado. */
  confirmarMaterial?: (id: string) => Promise<ResultadoAccion>;
  /**
   * El jefe o su suplente pide el material de un paciente de Piso (0980): el «Detenido · Falta pedir
   * el material» deja de estarlo. «» es «Material a medida».
   */
  pedirMaterial?: (pacienteId: string, material: string) => Promise<ResultadoAccion>;
  /** Retirar de la cola una solicitud de consulta externa sin fecha, con motivo (QX, 0891). */
  retirar?: (id: string, motivo: string) => Promise<ResultadoAccion>;
  /**
   * «Cerrar a mano» (Q3B): abre el cierre de una cirugía de hoy o de un día anterior que aún no se
   * cierra. Todo el servicio (también el residente). Ya cerrada de un internado sin «¿Cómo sale?»,
   * abre lo mismo para decirlo («Falta decir cómo sale»).
   */
  cerrar?: (id: string) => void;
}

export interface PropsTableroServicio {
  contexto: ContextoTablero;
  salas: readonly SalaTablero[];
  cirugias: readonly CirugiaTablero[];
  /**
   * 1141: suspendidas y canceladas de hoy y de días pasados, en su lugar (solo informativas: no
   * ocupan nada). Van aparte de `cirugias`.
   */
  noRealizadas?: readonly CirugiaTablero[];
  colas: ColasTablero;
  acciones: AccionesTablero;
  /** Día que se abre (la semana que se programa). */
  fechaInicial: string;
  vistaInicial?: VistaTablero;
  /** Acomodo a mano ya guardado (Q2A, `cola_orden`); sin él, el orden sugerido. */
  acomodoInicial?: AcomodoColas;
  /**
   * Lo que va sobre el tablero en vista Día (Q3A: la banda del día con «Publicar» y los impresos),
   * como una franja delgada. Recibe el día que se ve.
   */
  bandaDelDia?: (fecha: string) => ReactNode;
  /** Atajos «Ver hoy» y «Ver mañana» en el menú (abren la vista Día de ese día). */
  atajosDia?: boolean;
  /** Título de la barra (h1). */
  titulo?: string;
  /** Antes del título (la píldora del bloque del jefe en el teléfono). */
  inicioBarra?: ReactNode;
  /** «Urgencias N» (Q3C): en la barra; en el teléfono, flotante abajo. */
  urgencias?: ReactNode;
  /** Más botones compactos de la barra («Sin cierre»). */
  extrasBarra?: ReactNode;
  /**
   * Solo en el teléfono, junto a «Por programar» y «Urgencias»: la entrada a la colegiada del jefe
   * y su suplente (en la computadora ya está en la barra lateral).
   */
  colegiadaTelefono?: ReactNode;
  /** Opciones del menú «Más» de la barra (p. ej. «Mis solicitudes» en el teléfono). */
  opcionesMenu?: ElementoMenu[];
  /**
   * Paciente que llega «tomado» (`?programar=<id>`): de Piso por su estancia (desde el censo) o una
   * cirugía de consulta externa en cola o suspendida (desde «Solicitudes», E4D). Si se puede
   * programar, arranca en «toca el turno» en la semana con lugar; si no, abre «Por programar» en su
   * pestaña y dice por qué.
   */
  programarInicial?: string | null;
}

/** Lo que pasa al llegar con un paciente «tomado» (`programarInicial`). */
interface Llegada {
  /** La pestaña de «Por programar» donde está (Piso, Consulta externa o Suspendidas). */
  pestana: Pestana;
  eligiendo: string | null;
  cajon: boolean;
  resaltado: string | null;
  fecha: string | null;
  aviso: Omit<Aviso, "clave"> | null;
}

function llegadaDe(
  id: string | null | undefined,
  ctx: ContextoTablero,
  salas: readonly SalaTablero[],
  cirugias: readonly CirugiaTablero[],
  colas: ColasTablero,
): Llegada {
  const nada: Llegada = {
    pestana: "piso",
    eligiendo: null,
    cajon: false,
    resaltado: null,
    fecha: null,
    aviso: null,
  };
  if (!id) return nada;
  // El id es la estancia (Piso) o la cirugía (consulta externa y suspendidas): no se repiten.
  const [pestana, p] = ((): [Pestana, PacienteCola | undefined] => {
    const piso = colas.piso.find((x) => x.id === id);
    if (piso) return ["piso", piso];
    const externa = colas.externa.find((x) => x.id === id);
    if (externa) return ["externa", externa];
    return ["suspendidas", colas.suspendidas.find((x) => x.id === id)];
  })();
  if (!p)
    return {
      ...nada,
      cajon: true,
      aviso: {
        titulo: "No está en «Por programar»",
        mensaje: "Ya se programó, salió de la cola o egresó. Revisa su estado.",
        tono: "naranja",
        icono: "atencion",
      },
    };
  nada.pestana = pestana;
  if (!ctx.puedeProgramar)
    return {
      ...nada,
      cajon: true,
      resaltado: p.id,
      aviso: {
        titulo: "Solo el jefe y su suplente programan",
        mensaje: `${p.paciente} está en «Por programar».`,
        tono: "naranja",
        icono: "atencion",
      },
    };
  if (!pacienteMovible(p, ctx))
    return {
      ...nada,
      cajon: true,
      resaltado: p.id,
      aviso: {
        titulo: `${p.paciente} · ${p.detenido?.titulo ?? "Detenido"}`,
        mensaje: p.detenido?.porMaterial
          ? "Tócalo para pedir el material y luego programarlo."
          : (p.detenido?.detalle ?? "Todavía no se puede programar."),
        tono: "naranja",
        icono: "atencion",
      },
    };
  // La semana (o el día) del primer lugar libre: ahí se puede programar.
  const l = proponerLugares(ctx, salas, cirugias, { cuantos: 1 })[0];
  return { ...nada, eligiendo: p.id, fecha: l?.fecha ?? null };
}

type Detalle =
  | { tipo: "cirugia"; id: string; ancla: HTMLElement }
  | { tipo: "paciente"; id: string; ancla: HTMLElement }
  /** 1141: las suspendidas o canceladas de una franja. */
  | { tipo: "no_realizadas"; ids: string[]; ancla: HTMLElement }
  | null;

type Aviso = {
  titulo: string;
  mensaje?: string;
  tono: "verde" | "naranja" | "rojo" | "acento";
  icono: "exito" | "atencion" | "error";
  accion?: { etiqueta: string; alElegir: () => void };
  clave: number;
};

/** El rango corto para la barra del teléfono: «14–20 dic», «Lun 14 dic», «Dic 2026». */
function tituloCorto(vista: VistaTablero, fecha: string): string {
  if (vista === "dia") return mayuscula(fechaCorta(fecha));
  if (vista === "mes") return mayuscula(tituloMes(fecha).replace(/^(\S{3})\S*/, "$1"));
  const a = lunesDe(fecha);
  const b = sumarDias(a, 6);
  const mes = (f: string) => MESES[Number(f.slice(5, 7)) - 1].slice(0, 3);
  return a.slice(5, 7) === b.slice(5, 7)
    ? `${Number(a.slice(8))}–${Number(b.slice(8))} ${mes(b)}`
    : `${Number(a.slice(8))} ${mes(a)} – ${Number(b.slice(8))} ${mes(b)}`;
}

const textoLugar = (salas: readonly SalaTablero[], ctx: ContextoTablero) => (l: LugarSala) => {
  const t = turnoDelMinuto(l.inicioMin, ctx.turnos);
  const sala = salas.length > 1 ? ` · ${salas.find((s) => s.id === l.salaId)?.nombre ?? ""}` : "";
  return `${mayuscula(DIAS_SEMANA[diaSemana(l.fecha)])} ${Number(l.fecha.slice(8))}${sala} · ${
    t ? NOMBRE_TURNO[t].toLowerCase() : "fuera de turno"
  } · ${horaDeMinuto(l.inicioMin)}`;
};

/**
 * Tablero del servicio (quirofano-servicio.md §3–§6; maqueta aprobada
 * «quirofano-mi-servicio-tablero.html», QY): el tablero manda. Una sola barra delgada arriba (título,
 * ‹ ›, rango, «Hoy», Día | Semana | Mes, «Por programar N» y «Urgencias N») y todo lo demás es el
 * calendario, a todo el ancho y alto, que se desplaza por dentro. «Por programar» es un cajón que se
 * abre y se oculta; al sacar a un paciente de él se quita solo. Se programa arrastrando o tocando al
 * paciente y luego el turno. Mover una cirugía es al instante con «Deshacer». En el teléfono, «Por
 * programar» y «Urgencias» flotan abajo y el cajón es una hoja que sube. Recibe todo por
 * propiedades: los datos y las acciones los pone quien lo usa (la muestra, o las de servidor de Q2A).
 */
export function TableroServicio({
  contexto: ctx,
  salas,
  cirugias,
  noRealizadas = [],
  colas,
  acciones,
  fechaInicial,
  vistaInicial,
  acomodoInicial,
  bandaDelDia,
  atajosDia,
  titulo: tituloPantalla = "Mi servicio",
  inicioBarra,
  urgencias,
  extrasBarra,
  colegiadaTelefono,
  opcionesMenu = [],
  programarInicial,
}: PropsTableroServicio) {
  const telefono = useEsTelefono();
  // Llegó con un paciente «tomado» desde el censo: se calcula una vez, al montar.
  const [llegada] = useState(() => llegadaDe(programarInicial, ctx, salas, cirugias, colas));
  const [vistaElegida, setVista] = useState<VistaTablero | null>(vistaInicial ?? null);
  // Sin vista pedida: Semana en la computadora; Día en el teléfono (como la maqueta).
  const vistaBase: VistaTablero = vistaElegida ?? (telefono ? "dia" : "semana");
  const vista: VistaTablero = telefono && vistaBase === "mes" ? "semana" : vistaBase;
  const [fecha, setFecha] = useState(llegada.fecha ?? fechaInicial);
  const [cajon, setCajon] = useState(llegada.cajon);
  const [pestana, setPestana] = useState<Pestana>(llegada.pestana);
  const [ordenPiso, setOrdenPiso] = useState<OrdenPiso>({ modo: "sugerido" });
  const [ordenExterna, setOrdenExterna] = useState<OrdenExterna>({ modo: "sugerido" });
  const [acomodo, setAcomodo] = useState<AcomodoColas>(
    acomodoInicial ?? { piso: null, externa: null },
  );
  const [filtro, setFiltro] = useState<FiltroIncapacidad>({ RT: false, EG: false });
  const [resaltado, setResaltado] = useState<string | null>(llegada.resaltado);
  const [detalle, setDetalle] = useState<Detalle>(null);
  /** «Qué significa cada color» (1141): la leyenda, en una hoja. */
  const [verColores, setVerColores] = useState(false);
  const [hoja, setHoja] = useState<{ pacienteId: string; lugar: LugarSala } | null>(null);
  const [elegir, setElegir] = useState<LugarSala | null>(null);
  /** «Toca al paciente y luego el turno»: el paciente elegido en el cajón. */
  const [eligiendo, setEligiendo] = useState<string | null>(llegada.eligiendo);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(
    llegada.aviso ? { ...llegada.aviso, clave: 0 } : null,
  );
  /** «Pedir material» abierto en el detalle de un «Detenido · Falta pedir el material» (0980). */
  const [pidiendo, setPidiendo] = useState<string | null>(null);
  /** Festivo: no bloquea; se pregunta antes de programar o mover ahí (quirofano-dia.md §6). */
  const [confirmarFestivo, setConfirmarFestivo] = useState<{ seguir: () => void } | null>(null);
  const [desprogramando, setDesprogramando] = useState<CirugiaTablero | null>(null);
  /** Se soltó una cirugía encima de otra: «Intercambiar» o «Recorrer» (E4B). */
  const [encima, setEncima] = useState<SoltarEncima | null>(null);
  /** Paciente de consulta externa cuyo retiro se está confirmando en su detalle (QX). */
  const [retirando, setRetirando] = useState<string | null>(null);
  const siEsFestivo = (fechaDestino: string, seguir: () => void) => {
    if (ctx.festivos[fechaDestino]) setConfirmarFestivo({ seguir });
    else seguir();
  };
  const [nuevas, setNuevas] = useState<ReadonlySet<string>>(new Set());
  const [enMano, setEnMano] = useState<Origen | null>(null);
  const copia = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const guia = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const botonColaRef = useRef<HTMLElement | null>(null);
  // El cajón y los botones flotantes van en una capa fija sobre el tablero (en el cuerpo de la
  // página): lo que tapan no cuenta como encimado y no los recorta ningún contenedor.
  const enCliente = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  /** El arrastre en curso salió del cajón (si no se suelta, el cajón vuelve). */
  const sacadoDelCajon = useRef(false);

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
  const enHoy =
    vista === "dia"
      ? fecha === ctx.hoy
      : vista === "semana"
        ? lunesDe(fecha) === lunesDe(ctx.hoy)
        : inicioDeMes(fecha) === inicioDeMes(ctx.hoy);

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
    setEligiendo(null);
    setCajon(false);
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

  /* ── Arrastrar y soltar (y tocar paciente → tocar turno) ── */
  /**
   * ¿Se soltó encima de otra cirugía que también se puede mover (sala del servicio, mismo día si es
   * de hoy)? Entonces se pregunta «Intercambiar» o «Recorrer» (E4B).
   */
  const sobreOtra = (c: CirugiaTablero, obj: ObjetivoSoltar): CirugiaTablero | null => {
    if (obj.tipo !== "turno" || !obj.sobre || obj.sobre === c.id) return null;
    if (!acciones.intercambiar || !acciones.recorrer) return null;
    const s = cirugiaDe(obj.sobre);
    if (!s || !movible(s) || s.salaId === null) return null;
    if ((c.fecha === ctx.hoy || s.fecha === ctx.hoy) && c.fecha !== s.fecha) return null;
    return s;
  };
  const tras = (titulo: string, r: ResultadoAccion, ids: readonly string[]) => {
    if (!r.ok) {
      avisar({ titulo: r.mensaje, tono: "naranja", icono: "atencion" });
      return;
    }
    if (ids[0]) marcarNueva(ids[0]);
    const extra = r.avisos ?? [];
    avisar({
      titulo,
      mensaje: extra.length ? mayuscula(extra.join(" · ")) : undefined,
      tono: extra.length ? "naranja" : "verde",
      icono: extra.length ? "atencion" : "exito",
    });
  };
  const intercambiarYa = async (e: SoltarEncima) => {
    setEncima(null);
    if (!acciones.intercambiar) return;
    tras("Intercambiadas", await acciones.intercambiar(e.mueve.id, e.sobre.id), [e.mueve.id]);
  };
  const recorrerYa = async (e: SoltarEncima) => {
    setEncima(null);
    const s = cirugiaDe(e.sobre.id);
    if (!acciones.recorrer || !s?.salaId) return;
    const l: LugarSala = { fecha: s.fecha, salaId: s.salaId, inicioMin: s.inicioMin };
    tras(
      `Movida a ${lugarTxt(l)}; las siguientes se recorrieron`,
      await acciones.recorrer(e.mueve.id, l),
      [e.mueve.id],
    );
  };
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
    const sobre = arr.tipo === "cirugia" ? sobreOtra(arr.cirugia, obj) : null;
    if (sobre) return { ok: true, mensaje: `Encima de ${sobre.paciente}: intercambiar o recorrer` };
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
      const s = sobreOtra(c, obj);
      if (s) {
        setEncima({ mueve: c, sobre: s });
        return;
      }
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
  const rechazar = (o: Origen, e: Evaluacion) =>
    avisar({
      titulo: e.mensaje
        ? e.mensaje.startsWith("No alcanza")
          ? e.mensaje
          : `${e.mensaje}. No se ${o.tipo === "cirugia" ? "movió" : "programó"}.`
        : "No se puede soltar ahí.",
      tono: "naranja",
      icono: "atencion",
    });
  const visiblesDe = (cola: "piso" | "externa") =>
    vistaDeCola(cola, { colas, ordenPiso, ordenExterna, acomodo, filtro, contexto: ctx }).map(
      (p) => p.id,
    );

  useArrastre({
    habilitado: ctx.puedeProgramar,
    copia,
    alIniciar: (o) => {
      setDetalle(null);
      setEligiendo(null);
      sacadoDelCajon.current = false;
      flushSync(() => setEnMano(o));
    },
    evaluar,
    alSoltar,
    alRechazar: rechazar,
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
    // Al sacar al paciente del cajón, el cajón se quita solo: el tablero queda libre.
    alLevantarDeCola: () => {
      sacadoDelCajon.current = true;
      flushSync(() => setCajon(false));
    },
    // No se soltó en ningún lado: el cajón vuelve para intentarlo otra vez.
    alFinalizar: (_o, soltado) => {
      if (!soltado && sacadoDelCajon.current) setCajon(true);
      sacadoDelCajon.current = false;
    },
  });

  /* ── Tocar al paciente y luego el turno (teléfono, teclado, sin arrastre) ── */
  const pacienteEligiendo = eligiendo ? pacienteDe(eligiendo) : null;
  const alClicLienzo = (ev: EventoRaton<HTMLDivElement>) => {
    if (!eligiendo) return;
    const t = ev.target as Element;
    if (guia.current?.contains(t)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const d = objetivoDe(t);
    if (!d) return;
    const o: Origen = { tipo: "paciente", id: eligiendo };
    const r = evaluar(o, d.objetivo);
    if (!r.ok) {
      rechazar(o, r);
      return;
    }
    setEligiendo(null);
    alSoltar(o, d.objetivo);
  };
  // Mientras se elige el turno, los destinos se iluminan como al arrastrar.
  useEffect(() => {
    const raiz = lienzo.current;
    if (!raiz) return;
    const marcas = [...raiz.querySelectorAll<HTMLElement>("[data-celda],[data-dia]")];
    if (!eligiendo) {
      marcas.forEach((el) => el.removeAttribute("data-destino"));
      return;
    }
    const o: Origen = { tipo: "paciente", id: eligiendo };
    for (const el of marcas) {
      const d = objetivoDe(el);
      if (d) el.setAttribute("data-destino", evaluar(o, d.objetivo).ok ? "ok" : "no");
    }
    return () => marcas.forEach((el) => el.removeAttribute("data-destino"));
  });
  // Esc: deja de elegir o cierra el cajón (si no hay un diálogo encima).
  useEffect(() => {
    if (!eligiendo && !cajon) return;
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (eligiendo) setEligiendo(null);
      else setCajon(false);
    };
    document.addEventListener("keydown", alTecla);
    return () => document.removeEventListener("keydown", alTecla);
  }, [eligiendo, cajon]);

  // La capa fija sigue al lienzo del tablero (su lugar y su tamaño).
  useLayoutEffect(() => {
    const el = lienzo.current;
    if (!el || !enCliente) return;
    const medir = () => {
      const c = capa.current;
      if (!c) return;
      const r = el.getBoundingClientRect();
      c.style.setProperty("--cj-x", `${Math.round(r.left)}px`);
      c.style.setProperty("--cj-y", `${Math.round(r.top)}px`);
      c.style.setProperty("--cj-w", `${Math.round(r.width)}px`);
      c.style.setProperty("--cj-h", `${Math.round(r.height)}px`);
      c.style.setProperty("--cj-b", `${Math.round(window.innerHeight - r.bottom)}px`);
    };
    medir();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir);
    };
  }, [enCliente]);
  // Al abrir el cajón, el foco entra; al cerrarlo, vuelve a su botón.
  const cajonAbierto = useRef(false);
  useEffect(() => {
    const c = capa.current?.querySelector<HTMLElement>("[data-cajon]");
    if (cajon && !cajonAbierto.current)
      c?.querySelector<HTMLElement>(".qx-tabs button[aria-pressed='true']")?.focus({
        preventScroll: true,
      });
    else if (!cajon && cajonAbierto.current && c?.contains(document.activeElement))
      botonColaRef.current?.focus({ preventScroll: true });
    cajonAbierto.current = cajon;
  }, [cajon]);

  /* ── Hoy a la vista: la columna de hoy se ve al abrir la semana ── */
  const lunes = lunesDe(fecha);
  useLayoutEffect(() => {
    const c = caja.current;
    if (!c || vista !== "semana") return;
    const h = c.querySelector<HTMLElement>(`[data-col-dia="${ctx.hoy}"]`);
    if (!h) return;
    const fija = c.querySelector<HTMLElement>(".qy-esq")?.offsetWidth ?? 0;
    const visible =
      h.offsetLeft >= c.scrollLeft + fija &&
      h.offsetLeft + h.offsetWidth <= c.scrollLeft + c.clientWidth;
    if (!visible) c.scrollLeft = Math.max(0, h.offsetLeft - fija);
  }, [vista, lunes, ctx.hoy, telefono]);

  /* ── Detalle ── */
  // Imprimir o reimprimir la hoja quirúrgica de una cirugía: todo el servicio (0966 la reimpresión;
  // 0972 también la primera). Solo en salas del servicio y mientras no se haya realizado.
  const reimprimible = (c: CirugiaTablero) => c.salaId !== null && c.estado !== "realizada";
  const detCirugia = detalle?.tipo === "cirugia" ? cirugiaDe(detalle.id) : null;
  const detPaciente = detalle?.tipo === "paciente" ? pacienteDe(detalle.id) : null;
  const detNoRealizadas =
    detalle?.tipo === "no_realizadas" ? noRealizadas.filter((c) => detalle.ids.includes(c.id)) : [];
  const lugaresDe = (p: PacienteCola): LugarPropuesto[] =>
    pacienteMovible(p, ctx) ? proponerLugares(ctx, salas, cirugias, { cuantos: 3 }) : [];
  /**
   * «Reprogramar» de una suspendida que se ve en su lugar (1141): queda tomada para tocar el turno,
   * como al llegar de «Solicitudes»; si todavía no se puede, se abre «Suspendidas» con ella.
   */
  function reprogramarSuspendida(p: PacienteCola) {
    setDetalle(null);
    if (pacienteMovible(p, ctx)) {
      setEligiendo(p.id);
      setCajon(false);
    } else {
      setPestana("suspendidas");
      setResaltado(p.id);
      setCajon(true);
    }
  }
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
          alFaltaComoSale={
            acciones.cerrar && detCirugia.faltaComoSale
              ? () => acciones.cerrar!(detCirugia.id)
              : undefined
          }
          acciones={
            (movible(detCirugia) && (acciones.desprogramar || acciones.confirmarMaterial)) ||
            cerrable(detCirugia) ||
            reimprimible(detCirugia) ? (
              <div className="mt-3 flex flex-wrap justify-end gap-2 px-2">
                {reimprimible(detCirugia) ? <HojaDeLaCirugia cirugia={detCirugia} /> : null}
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
                {movible(detCirugia) &&
                acciones.desprogramar &&
                sePuedeDesprogramar(detCirugia, ctx.hoy) ? (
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
  else if (detNoRealizadas.length)
    det = {
      ...tituloNoRealizadas(detNoRealizadas),
      cuerpo: (
        <DetalleNoRealizadas
          lista={detNoRealizadas}
          salas={salas}
          accion={(c) => {
            // Reprogramar la suspendida: la misma cirugía, tomada de «Suspendidas» (sin recapturar).
            const id = c.noRealizada?.reprogramable ? c.noRealizada.cirugiaId : null;
            const p = id && ctx.puedeProgramar ? colas.suspendidas.find((x) => x.id === id) : null;
            if (!p) return null;
            return (
              <div className="mt-2 flex justify-end px-2">
                <Boton
                  variante="relleno"
                  tamano="compacto"
                  data-reprogramar-no-realizada=""
                  onClick={() => reprogramarSuspendida(p)}
                >
                  Reprogramar
                </Boton>
              </div>
            );
          }}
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
          acciones={
            // Pedir el material (0980): la jefatura, un detenido por material de Piso.
            acciones.pedirMaterial &&
            ctx.puedeProgramar &&
            detPaciente.origen === "piso" &&
            detPaciente.detenido?.porMaterial ? (
              <PedirMaterial
                key={detPaciente.id}
                abierto={pidiendo === detPaciente.id}
                alAbrir={() => setPidiendo(detPaciente.id)}
                alCancelar={() => setPidiendo(null)}
                alPedir={async (material) => {
                  const p = detPaciente;
                  const r = await acciones.pedirMaterial!(p.id, material);
                  if (!r.ok) return r.mensaje;
                  setPidiendo(null);
                  setDetalle(null);
                  // Ya no lo detiene el material: queda tomado para tocar el turno.
                  setEligiendo(p.id);
                  setCajon(false);
                  avisar({
                    titulo: `${p.paciente} · material pedido`,
                    mensaje: "Toca el turno para programarlo.",
                    tono: "verde",
                    icono: "exito",
                  });
                  return null;
                }}
              />
            ) : acciones.retirar &&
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
                      setEligiendo(null);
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
    noRealizadas,
    alTocarNoRealizadas: (l, ancla) =>
      setDetalle({ tipo: "no_realizadas", ids: l.map((c) => c.id), ancla }),
    alTocarHueco: (l) => setElegir({ fecha: l.fecha, salaId: l.salaId, inicioMin: l.inicioMin }),
    alVerDia: verDia,
  };

  const totalCola = colas.piso.length + colas.externa.length + colas.suspendidas.length;
  const elegibles = [
    ...colas.piso.filter((p) => !p.detenido),
    ...colas.externa,
    ...colas.suspendidas.filter((p) => p.suspension?.reprogramable),
  ];
  const enManoCirugia = enMano?.tipo === "cirugia" ? cirugiaDe(enMano.id) : null;
  const enManoPaciente = enMano?.tipo === "paciente" ? pacienteDe(enMano.id) : null;

  const botonCola = (flotante: boolean) => (
    <button
      ref={(b) => {
        if (b && b.offsetParent) botonColaRef.current = b;
      }}
      type="button"
      className={flotante ? "qy-pill qy-flota" : "qy-pill"}
      aria-expanded={cajon}
      aria-controls="qy-cajon"
      onClick={() => {
        setEligiendo(null);
        setCajon((v) => !v);
      }}
      data-boton-por-programar=""
    >
      Por programar <b className="qy-cuenta">{totalCola}</b>
    </button>
  );

  const menu: ElementoMenu[] = [
    ...(atajosDia
      ? [
          { etiqueta: "Ver hoy", icono: "calendario" as const, alElegir: () => verDia(ctx.hoy) },
          {
            etiqueta: "Ver mañana",
            icono: "calendario" as const,
            alElegir: () => verDia(sumarDias(ctx.hoy, 1)),
          },
        ]
      : []),
    ...(atajosDia && opcionesMenu.length ? (["separador"] as const) : []),
    ...opcionesMenu,
    // La leyenda de colores (1141), al final del menú de siempre (la muestra no lo lleva).
    ...(atajosDia || opcionesMenu.length
      ? [
          "separador" as const,
          {
            etiqueta: "Qué significa cada color",
            icono: "info" as const,
            alElegir: () => setVerColores(true),
          },
        ]
      : []),
  ];

  const vistas: { v: VistaTablero; t: string }[] = [
    { v: "dia", t: "Día" },
    { v: "semana", t: "Semana" },
    ...(telefono ? [] : [{ v: "mes" as const, t: "Mes" }]),
  ];
  const [ant, sig] =
    vista === "dia"
      ? ["Día anterior", "Día siguiente"]
      : vista === "semana"
        ? ["Semana anterior", "Semana siguiente"]
        : ["Mes anterior", "Mes siguiente"];

  return (
    <div className="qx qy" data-tablero-servicio="" data-telefono={telefono ? "" : undefined}>
      <div className="qy-barra">
        <div className="qy-barra-t">
          {inicioBarra}
          <h1>{tituloPantalla}</h1>
          <BurbujaIcono
            titulo={ctx.servicio}
            texto={`Solo las salas y las cirugías de ${ctx.servicio}.`}
            datos={{ "data-burbuja-de": "servicio" }}
          >
            <Icono nombre="info" tamano={16} className="text-texto-terciario" />
          </BurbujaIcono>
        </div>
        <div className="qy-barra-nav">
          <button
            type="button"
            className="qy-ico"
            onClick={() => navegar(-1)}
            disabled={!puedeAnterior}
            aria-label={ant}
            data-pista={ant}
          >
            <Icono nombre="chevron-derecha" tamano={17} className="rotate-180" />
          </button>
          <button
            type="button"
            className="qy-ico"
            onClick={() => navegar(1)}
            disabled={!puedeSiguiente}
            aria-label={sig}
            data-pista={sig}
          >
            <Icono nombre="chevron-derecha" tamano={17} />
          </button>
          <h2 className="qy-rango" aria-live="polite" aria-label={titulo}>
            {telefono ? tituloCorto(vista, fecha) : titulo}
          </h2>
          <button
            type="button"
            className="qy-hoy"
            aria-pressed={enHoy}
            onClick={() => setFecha(ctx.hoy)}
            aria-label={vista === "dia" ? "Ir a hoy" : "Ir a la semana de hoy"}
            data-ir-a-hoy=""
          >
            Hoy
          </button>
        </div>
        <div className="qy-barra-der">
          <div className="qy-seg" role="group" aria-label="Vista del calendario">
            {vistas.map(({ v, t }) => (
              <button
                key={v}
                type="button"
                aria-pressed={vista === v}
                onClick={() => {
                  setVista(v);
                  if (v === "mes" || v === "semana") setDetalle(null);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {telefono ? null : botonCola(false)}
          {telefono ? null : urgencias}
          {extrasBarra}
          {menu.length ? (
            <Menu
              etiqueta="Más opciones de Mi servicio"
              opciones={menu}
              compacto={!telefono}
              claseDisparador="qy-ico"
              disparador={<Icono nombre="mas-opciones" tamano={18} />}
            />
          ) : null}
        </div>
      </div>

      {vista === "dia" && bandaDelDia ? bandaDelDia(fecha) : null}

      <div
        ref={lienzo}
        className="qy-lienzo"
        data-eligiendo={eligiendo ? "" : undefined}
        onClickCapture={alClicLienzo}
      >
        {pacienteEligiendo ? (
          <div ref={guia} className="qy-guia" role="status">
            <span>
              Toca un turno para <b>{pacienteEligiendo.paciente}</b>
            </span>
            <button
              type="button"
              onClick={(e) =>
                setDetalle({ tipo: "paciente", id: pacienteEligiendo.id, ancla: e.currentTarget })
              }
            >
              Detalle
            </button>
            <button type="button" onClick={() => setEligiendo(null)}>
              Cancelar
            </button>
          </div>
        ) : null}

        <Desplazable
          key={`${vista}|${vista === "semana" ? lunes : vista === "mes" ? inicioDeMes(fecha) : fecha}`}
          ref={caja}
          llenar
          fija={vista === "mes" ? 0 : telefono ? 60 : 92}
          fijaArriba={vista === "mes" ? 0 : 52}
          className="qy-tablero"
          claseInterior="qy-tablero-in"
          aria-label="Tablero de programación"
          datos={{ "data-tablero": "" }}
        >
          {vista === "dia" ? (
            <TableroDia {...propsVista} fecha={fecha} />
          ) : vista === "semana" ? (
            <TableroSemana {...propsVista} fecha={fecha} />
          ) : (
            <TableroMes {...propsVista} mes={fecha} diaElegido={fecha} />
          )}
        </Desplazable>

        {/* Teléfono: «Por programar» y «Urgencias» abajo, flotando en su propia franja (no tapan
            nada del tablero). */}
        {telefono ? (
          <div className="qy-flotantes">
            {botonCola(true)}
            {urgencias}
            {colegiadaTelefono}
          </div>
        ) : null}
      </div>

      {enCliente
        ? createPortal(
            <div ref={capa} className="qx qy-capa" data-telefono={telefono ? "" : undefined}>
              <section
                id="qy-cajon"
                className="qy-cajon"
                data-abierto={cajon ? "" : undefined}
                data-cajon=""
                aria-label="Por programar"
                inert={!cajon}
              >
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
                  alTocarPaciente={(p, ancla) => {
                    // Quien programa: tocar al paciente y luego el turno. Si no, su detalle.
                    if (pacienteMovible(p, ctx)) {
                      setDetalle(null);
                      setEligiendo(p.id);
                      setCajon(false);
                      return;
                    }
                    setDetalle({ tipo: "paciente", id: p.id, ancla });
                  }}
                  alOcultar={() => setCajon(false)}
                  pie={
                    ctx.puedeProgramar
                      ? telefono
                        ? "Toca un paciente y luego el turno, o mantenlo apretado y arrástralo."
                        : "Arrastra al tablero, o toca un paciente y luego el turno."
                      : undefined
                  }
                />
              </section>
            </div>,
            document.body,
          )
        : null}

      <BurbujaDetalle
        abierto={!!det}
        ancla={detalle?.ancla ?? null}
        titulo={det?.titulo ?? ""}
        subtitulo={det?.subtitulo}
        alCerrar={() => {
          setDetalle(null);
          setRetirando(null);
          setPidiendo(null);
        }}
        telefono={telefono}
      >
        {det?.cuerpo}
      </BurbujaDetalle>

      <Hoja
        abierto={verColores}
        alCerrar={() => setVerColores(false)}
        titulo="Colores del tablero"
        tamano="chico"
      >
        <div className="qx px-1 pb-3">
          <LeyendaColores modo="servicio" />
        </div>
      </Hoja>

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
                    <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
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

      <ElegirAlSoltar
        encima={encima}
        alIntercambiar={(e) => void intercambiarYa(e)}
        alRecorrer={(e) => void recorrerYa(e)}
        alCancelar={() => setEncima(null)}
      />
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

/**
 * «Imprimir hoja» / «Reimprimir hoja» de una cirugía (0966; 0972: también la primera, todo el
 * servicio): la hoja quirúrgica con el QR de su cirugía (uno solo: el mismo en cada impresión); la
 * reimpresión sustituye a la que ya se entregó. Cada una queda en la bitácora de impresos.
 */
function HojaDeLaCirugia({ cirugia: c }: { cirugia: CirugiaTablero }) {
  const q = new URLSearchParams({ tipo: "hoja_quirurgica", fecha: c.fecha, programaciones: c.id });
  const re = !!c.hojaImpresa;
  return (
    <HojaImprimirPDF
      ruta={`/api/quirofano/pdf?${q.toString()}`}
      titulo={re ? "Reimprimir su hoja" : "Imprimir su hoja"}
      descripcion={
        re
          ? "Lleva la marca «Reimpresa»: sustituye a la que ya se entregó. Su QR es el mismo de siempre."
          : "Carta vertical, con su QR para registrar cómo terminó y el código de barras de su folio. Se entrega a la jefatura de anestesia."
      }
      orientacion="vertical"
      sujeto="La hoja"
      tituloVista="Vista previa de la hoja quirúrgica"
      archivo={`hoja-quirurgica-${c.fecha}.pdf`}
      errorGenerico="No se pudo generar la hoja quirúrgica. Vuelve a intentarlo."
      disparador={
        <Boton
          variante="gris"
          tamano="compacto"
          icono="imprimir"
          data-reimprimir-hoja={c.id}
          data-hoja-impresa={re ? "" : undefined}
        >
          {re ? "Reimprimir hoja" : "Imprimir hoja"}
        </Boton>
      }
      datosBoton={{ "data-imprimir-hojas-quirurgicas": "" }}
    />
  );
}

/**
 * «Pedir material» de un «Detenido · Falta pedir el material» (0980): un toque abre «¿Qué material?»
 * y «Pedir» lo pide; sin texto, «Material a medida». Devuelve el error en llano o null.
 */
function PedirMaterial({
  abierto,
  alAbrir,
  alCancelar,
  alPedir,
}: {
  abierto: boolean;
  alAbrir: () => void;
  alCancelar: () => void;
  alPedir: (material: string) => Promise<string | null>;
}) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  if (!abierto)
    return (
      <div className="mt-3 flex justify-end px-2">
        <Boton variante="relleno" tamano="compacto" onClick={alAbrir} data-pedir-material="">
          Pedir material
        </Boton>
      </div>
    );
  return (
    <form
      className="mt-3"
      data-pedir-material-form=""
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        const r = await alPedir(texto);
        setOcupado(false);
        setError(r);
      }}
    >
      <div className="qx-grp">
        <div className="qx-set" data-columna="">
          <input
            type="text"
            className="qx-campo"
            aria-label="¿Qué material?"
            placeholder="¿Qué material? Por ejemplo: DHS 135°"
            maxLength={200}
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
      </div>
      {error ? (
        <p className="mx-2 mt-2 text-pie text-rojo-texto" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex justify-end gap-2 px-2">
        <Boton variante="gris" tamano="compacto" type="button" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton variante="relleno" tamano="compacto" type="submit" cargando={ocupado}>
          Pedir
        </Boton>
      </div>
    </form>
  );
}
