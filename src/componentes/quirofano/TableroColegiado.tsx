"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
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
import {
  avisoHospitalizado,
  claveTramo,
  indiceTramos,
  permisoEn,
  servicioDe,
  type CirugiaColegiada,
  type TableroColegiado as DatosTablero,
} from "@/lib/dominio/quirofano/colegiada/tablero";
import type { PanelColegiada } from "@/lib/dominio/quirofano/colegiada/panel";
import {
  cuantosFiltros,
  SIN_FILTROS,
  vistaColegiado,
  type FiltrosColegiado,
} from "@/lib/dominio/quirofano/colegiada/vista";
import {
  DIAS_SEMANA,
  diaSemana,
  fechaCorta,
  fechaLarga,
  lunesDe,
  mayuscula,
  MESES,
  sumarDias,
  tituloSemana,
} from "@/lib/dominio/quirofano/dia";
import type { FaseCiclo } from "@/lib/dominio/quirofano/tipos";
import { NOMBRE_FASE } from "@/lib/dominio/quirofano/ciclo";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { evaluarSoltar, type ObjetivoSoltar } from "@/lib/dominio/quirofano/tablero/ocupacion";
import type {
  CirugiaTablero,
  DatosProgramar,
  LugarSala,
  PacienteCola,
} from "@/lib/dominio/quirofano/tablero/tipos";
import type { ReferenciaCola } from "@/lib/dominio/quirofano/tablero/adaptador";
import { horaDeMinuto, NOMBRE_TURNO, turnoDelMinuto } from "@/lib/dominio/quirofano/tiempo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  buscarCie10ColegiadaAccion,
  buscarCie9ColegiadaAccion,
  cancelarColegiadaAccion,
  cargarColegiadaAccion,
  intercambiarColegiadaAccion,
  moverColegiadaAccion,
  recorrerColegiadaAccion,
  solicitarCambioAccion,
  sugerirProcedimientoColegiadaAccion,
  type ResultadoColegiada,
} from "@/lib/servidor/quirofano/colegiada-tablero";
import { programarAccion } from "@/lib/servidor/quirofano/programar";
import {
  programarPendienteAccion,
  quitarPendienteAccion,
  regresarAPendientesAccion,
  restaurarPendienteAccion,
  solicitarPendienteAccion,
} from "@/lib/servidor/quirofano/colegiada-pendientes";
import type { PendienteColegiada } from "@/lib/dominio/quirofano/colegiada/pendientes";
import { duracionCorta } from "@/lib/dominio/quirofano/tiempo";
import {
  CajonPendientes,
  cuantasPendientes,
  type PendientesTablero,
} from "./pendientes/CajonPendientes";
import { AlertaQuitarPendiente, HojaPendiente } from "./pendientes/HojaPendiente";
import { HojaProgramarPendiente, type LugarPendiente } from "./pendientes/HojaProgramarPendiente";
import "./pendientes/pendientes.css";
import { objetivoDe, useArrastre, type Evaluacion, type Origen } from "./arrastre";
import { useEsTelefono, type VistaTablero } from "./BarraCalendario";
import { BurbujaDetalle } from "./BurbujaDetalle";
import { LeyendaColores } from "./LeyendaColores";
import { DetalleNoRealizadas, tituloNoRealizadas } from "./NoRealizadas";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { Desplazable } from "./Desplazable";
import { DetalleColegiada } from "./DetalleColegiada";
import { ElegirAlSoltar, type SoltarEncima } from "./ElegirAlSoltar";
import { HojaCargarColegiada, type ModoCarga } from "./HojaCargarColegiada";
import { HojaProgramar } from "./HojaProgramar";
import { HojaSolicitarAgregar } from "./HojaSolicitarAgregar";
import { Resultado } from "./Piezas";
import { PanelJunta, type PestanaJunta } from "./PanelJunta";
import { TableroDia, TableroSemana, type PropsVistaTablero } from "./Tableros";
import { ContenidoCopia } from "./TarjetaCirugia";
import { CodigoYTexto } from "./CodigoYTexto";
import "./quirofano.css";
import "./colegiada.css";

/** La lista de «listos» del jefe o su suplente (solo la de su servicio: nunca la de otro). */
export interface ListosDelServicio {
  piso: readonly PacienteCola[];
  externa: readonly PacienteCola[];
  referencias: ReadonlyMap<string, ReferenciaCola>;
  /**
   * Las de consulta externa con una solicitud de «agregar» pendiente: no se piden otra vez hasta
   * que el moderador conteste (decidido por Ángel, 16-dic-2026; la base lo impide, 1007).
   */
  solicitados?: ReadonlySet<string>;
}

export interface PropsTableroColegiado {
  tablero: DatosTablero;
  /** El panel de la junta del ciclo vigente (null si no hay ciclo). */
  panel: PanelColegiada | null;
  /** El momento del ciclo para la píldora de la barra. */
  momento: { fase: FaseCiclo; texto: string } | null;
  listos?: ListosDelServicio | null;
  fechaInicial: string;
  vistaInicial?: VistaTablero;
  /** Algo cambió: leer de nuevo (la pantalla). */
  alCambio: () => void;
  /** Una fecha fuera de lo leído: la pantalla lee otro rango. */
  alIrA: (fecha: string, vista: VistaTablero) => void;
  titulo?: string;
  inicioBarra?: ReactNode;
  /**
   * E4K: las cirugías pendientes de programar: las de su servicio del hospital (médico de la
   * colegiada, que las arrastra a un hueco) o las de todos los servicios (moderador, solo consulta).
   */
  pendientes?: PendientesTablero | null;
  /** `?pendiente=<id>`: al abrir, elegir el hueco de esa pendiente. */
  pendienteInicial?: string | null;
  /** `?pendientes=1`: al abrir, el cajón de las pendientes. */
  cajonPendientesInicial?: boolean;
}

type Aviso = {
  titulo: string;
  mensaje?: string;
  tono: "verde" | "naranja" | "rojo";
  icono: "exito" | "atencion" | "error";
  clave: number;
  deshacer?: () => void;
};

/** La clase del tramo para el servicio de la sesión (ya revisado con `permisoEn`). */
const claseParaMi = (
  tramo: { asignacion: string; servicioHospitalId: string | null } | null,
  servicio: string | null,
): LugarPendiente["clase"] =>
  tramo?.asignacion === "servicio" && tramo.servicioHospitalId === servicio
    ? "propio"
    : tramo?.asignacion === "colegiada"
      ? "colegiada"
      : "disponible";

/** Lo que espera un motivo o la confirmación del hospitalizado antes de hacerse. */
type Pendiente =
  | { tipo: "hospitalizado"; texto: string; seguir: () => void }
  | { tipo: "motivo"; titulo: string; seguir: (motivo: string) => void };

const VISTAS: { v: VistaTablero; t: string }[] = [
  { v: "dia", t: "Día" },
  { v: "semana", t: "Semana" },
];

function tituloCorto(vista: VistaTablero, fecha: string): string {
  if (vista === "dia") return mayuscula(fechaCorta(fecha));
  const a = lunesDe(fecha);
  const b = sumarDias(a, 6);
  const mes = (f: string) => MESES[Number(f.slice(5, 7)) - 1].slice(0, 3);
  return a.slice(5, 7) === b.slice(5, 7)
    ? `${Number(a.slice(8))}–${Number(b.slice(8))} ${mes(b)}`
    : `${Number(a.slice(8))} ${mes(a)} – ${Number(b.slice(8))} ${mes(b)}`;
}

/**
 * El tablero colegiado (quirofano-colegiada.md §4–§7; maqueta aprobada `quirofano-colegiada.html`;
 * el jefe, 16 dic: el mismo lenguaje de «Mi servicio»): todas las salas del hospital con lo que
 * programaron todos los servicios, como un calendario evidente. Una sola barra (título y momento del
 * ciclo, ‹ ›, rango, «Hoy», Semana | Día, filtros, «Junta», ⋯) y el tablero a todo el panel, que se
 * desplaza por dentro con columnas de ancho seguro y encabezados fijos.
 *
 *  - Cada cirugía con el color y la abreviatura de su servicio (la abreviatura identifica); la
 *    propuesta, rayada; la autorizada y el hospitalizado, sólidas; el letrero rojo de laboratorios.
 *  - Tocar un hueco: «Agregar cirugía» (formulario corto) o, el jefe, un paciente de su lista.
 *  - Mover: arrastrar con su copia en la mano, o «Mover a…» y tocar el lugar. Encima de otra:
 *    «Intercambiar» o «Recorrer». Al hospitalizado se le pregunta antes; después del cierre, motivo.
 *  - La junta en el cajón (asistentes, compromisos, pendientes, solicitudes, cerrar).
 *
 * Quién puede qué lo decide la base (fase del ciclo, servicio, moderador); la pantalla solo ofrece
 * lo que la base aceptaría y dice en llano lo que no.
 */
export function TableroColegiado({
  tablero: t,
  panel,
  momento,
  listos,
  fechaInicial,
  vistaInicial,
  alCambio,
  alIrA,
  titulo: tituloPantalla = "Colegiada",
  inicioBarra,
  pendientes = null,
  pendienteInicial = null,
  cajonPendientesInicial = false,
}: PropsTableroColegiado) {
  const telefono = useEsTelefono();
  const router = useRouter();
  const [vistaElegida, setVista] = useState<VistaTablero | null>(vistaInicial ?? null);
  const vista: VistaTablero = vistaElegida ?? (telefono ? "dia" : "semana");
  const [fecha, setFecha] = useState(fechaInicial);
  const [filtros, setFiltros] = useState<FiltrosColegiado>(SIN_FILTROS);
  const [verFiltros, setVerFiltros] = useState(false);
  const [detalle, setDetalle] = useState<{ id: string; ancla: HTMLElement } | null>(null);
  /** 1139: las suspendidas o canceladas de una franja que se tocó. */
  const [detalleNr, setDetalleNr] = useState<{ ids: string[]; ancla: HTMLElement } | null>(null);
  const [cargar, setCargar] = useState<{
    lugar: LugarSala;
    modo: ModoCarga;
    servicio: string | null;
  } | null>(null);
  /** Elegir de la lista de listos; `solicitud`: tras el cierre, se pide (solo consulta externa). */
  const [elegir, setElegir] = useState<{
    lugar: LugarSala;
    servicio: string | null;
    solicitud?: boolean;
  } | null>(null);
  /** «Solicitar agregar» a un paciente de la cola de consulta externa (tras el cierre). */
  const [pedir, setPedir] = useState<{ pacienteId: string; lugar: LugarSala } | null>(null);
  const [hoja, setHoja] = useState<{ pacienteId: string; lugar: LugarSala } | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  /** «Solicitar cambio · mover» (tras el cierre): el motivo, mientras se toca el lugar nuevo. */
  const [solicitando, setSolicitando] = useState<string | null>(null);
  const [encima, setEncima] = useState<SoltarEncima | null>(null);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [motivo, setMotivo] = useState("");
  const [cajon, setCajon] = useState(false);
  /* ── E4K: las pendientes ── */
  const misPendientes = pendientes?.modo === "mias" ? pendientes.lista : null;
  const pendienteDe = useCallback(
    (id: string | null) => (id && misPendientes?.find((p) => p.id === id)) || null,
    [misPendientes],
  );
  const [cajonP, setCajonP] = useState(() => !!pendientes && cajonPendientesInicial);
  /** Elegir el hueco de una pendiente tocando el tablero (teléfono, «Programar en el tablero»). */
  const [eligiendoP, setEligiendoP] = useState<string | null>(() =>
    pendienteInicial &&
    pendientes?.modo === "mias" &&
    pendientes.lista.some((p) => p.id === pendienteInicial && !p.solicitada)
      ? pendienteInicial
      : null,
  );
  const [tocadaP, setTocadaP] = useState<string | null>(null);
  const [verP, setVerP] = useState<PendienteColegiada | null>(null);
  const [quitarP, setQuitarP] = useState<PendienteColegiada | null>(null);
  const [programarP, setProgramarP] = useState<{ id: string; lugar: LugarPendiente } | null>(null);
  const sacadoDelCajon = useRef(false);
  const [pestana, setPestana] = useState<PestanaJunta>("compromisos");
  const [enMano, setEnMano] = useState<Origen | null>(null);
  const [nuevas, setNuevas] = useState<ReadonlySet<string>>(new Set());
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [guardando, setGuardando] = useState(false);
  const copia = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const guia = useRef<HTMLDivElement>(null);
  const enCliente = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const v = useMemo(() => vistaColegiado(t, filtros), [t, filtros]);
  const ctx = v.contexto;
  const indice = useMemo(() => indiceTramos(t), [t]);
  const bd = useCallback((id: string) => t.cirugias.find((c) => c.id === id) ?? null, [t]);
  const vistaDe = useCallback((id: string) => v.cirugias.find((c) => c.id === id) ?? null, [v]);
  const avisar = (a: Omit<Aviso, "clave">) => setAviso({ ...a, clave: Date.now() });
  const marcarNueva = (id: string) => {
    setNuevas(new Set([id]));
    window.setTimeout(() => setNuevas(new Set()), 900);
  };
  const movible = useCallback(
    (c: CirugiaTablero) => {
      const x = bd(c.id);
      return !!x && x.movible && x.fecha >= t.hoy && x.estado !== "realizada";
    },
    [bd, t.hoy],
  );
  const lugarTxt = (l: LugarSala) => {
    const tr = turnoDelMinuto(l.inicioMin, t.turnos);
    return `${mayuscula(DIAS_SEMANA[diaSemana(l.fecha)])} ${Number(l.fecha.slice(8))} · ${t.salas.find((s) => s.id === l.salaId)?.nombre ?? ""} · ${tr ? NOMBRE_TURNO[tr].toLowerCase() : "fuera de turno"} · ${horaDeMinuto(l.inicioMin)}`;
  };

  /* ── Navegación ── */
  const lunes = lunesDe(fecha);
  const irA = (f: string) => {
    const dentro =
      vista === "dia"
        ? f >= t.desde && f <= t.hasta
        : lunesDe(f) >= t.desde && sumarDias(lunesDe(f), 6) <= t.hasta;
    if (dentro) setFecha(f);
    else alIrA(f, vista);
  };
  const navegar = (dir: 1 | -1) =>
    irA(vista === "dia" ? sumarDias(fecha, dir) : sumarDias(lunes, 7 * dir));
  const enHoy = vista === "dia" ? fecha === t.hoy : lunes === lunesDe(t.hoy);
  const titulo = vista === "dia" ? mayuscula(fechaLarga(fecha)) : tituloSemana(fecha);
  const verDia = (f: string) => {
    setFecha(f);
    setVista("dia");
    setDetalle(null);
  };

  /* ── Resultado de una acción ── */
  const tras = (r: ResultadoColegiada | null, hecho: string, id?: string): boolean => {
    if (!r || !r.ok) {
      if (r && !r.ok && r.pista === "motivo") return false;
      avisar({
        titulo: r?.mensaje ?? "No se pudo. Vuelve a intentarlo.",
        tono: "naranja",
        icono: "atencion",
      });
      return true;
    }
    if (id) marcarNueva(id);
    avisar({
      titulo: hecho,
      mensaje: r.avisos.length ? r.avisos.join(" ") : undefined,
      tono: r.avisos.length ? "naranja" : "verde",
      icono: r.avisos.length ? "atencion" : "exito",
    });
    alCambio();
    return true;
  };
  /**
   * Corre una acción que, después del cierre, pide motivo: primero sin motivo; si la base lo pide,
   * se pregunta y se repite con él. Antes, si es un hospitalizado, la pregunta del moderador.
   */
  const conMotivo = (
    tituloMotivo: string,
    hacer: (motivo: string | null) => Promise<ResultadoColegiada | null>,
    hecho: string,
    id?: string,
  ) => {
    void (async () => {
      const r = await hacer(null);
      if (!tras(r, hecho, id))
        setPendiente({
          tipo: "motivo",
          titulo: tituloMotivo,
          seguir: (m) => void hacer(m).then((r2) => tras(r2, hecho, id)),
        });
    })();
  };
  const siHospitalizado = (ids: readonly string[], seguir: () => void) => {
    const h = t.sesion.moderador ? ids.map(bd).find((c) => c?.hospitalizado) : null;
    const texto = h ? avisoHospitalizado(h) : null;
    if (texto) setPendiente({ tipo: "hospitalizado", texto, seguir });
    else seguir();
  };

  /* ── Mover, intercambiar, recorrer, quitar ── */
  const moverA = (c: CirugiaColegiada, l: LugarSala) =>
    siHospitalizado([c.id], () =>
      conMotivo(
        "¿Por qué se mueve después del cierre?",
        (m) => moverColegiadaAccion(c.id, l, c.version, m).catch(fallaDeAccionCallada),
        `Movida a ${lugarTxt(l)}`,
        c.id,
      ),
    );
  const intercambiar = (e: SoltarEncima) => {
    setEncima(null);
    const a = bd(e.mueve.id);
    const b = bd(e.sobre.id);
    if (!a || !b) return;
    siHospitalizado([a.id, b.id], () =>
      conMotivo(
        "¿Por qué se intercambian después del cierre?",
        (m) =>
          intercambiarColegiadaAccion(
            { id: a.id, version: a.version },
            { id: b.id, version: b.version },
            m,
          ).catch(fallaDeAccionCallada),
        "Intercambiadas",
        a.id,
      ),
    );
  };
  const recorrer = (e: SoltarEncima) => {
    setEncima(null);
    const a = bd(e.mueve.id);
    const b = bd(e.sobre.id);
    if (!a || !b) return;
    const l: LugarSala = { fecha: b.fecha, salaId: b.salaId, inicioMin: b.inicioMin };
    siHospitalizado([a.id], () =>
      conMotivo(
        "¿Por qué se recorren después del cierre?",
        (m) => recorrerColegiadaAccion(a.id, l, a.version, m).catch(fallaDeAccionCallada),
        `Movida a ${lugarTxt(l)}; las siguientes se recorrieron`,
        a.id,
      ),
    );
  };

  /* ── Arrastrar y soltar, y «Mover a…» (tocar la cirugía y luego el lugar) ── */
  const tramoEn = (salaId: string, f: string, inicioMin: number) => {
    const tr = turnoDelMinuto(inicioMin, t.turnos);
    return tr ? (indice.get(claveTramo(salaId, f, tr)) ?? null) : null;
  };
  const sobreOtra = (c: CirugiaTablero, obj: ObjetivoSoltar): CirugiaTablero | null => {
    if (!t.sesion.moderador || obj.tipo !== "turno" || !obj.sobre || obj.sobre === c.id)
      return null;
    const s = vistaDe(obj.sobre);
    return s && movible(s) ? s : null;
  };
  /**
   * ¿Cabe la pendiente ahí? La misma revisión que mover una cirugía (nada se encima, la primera
   * hora libre del turno) y el permiso del tramo para su servicio (su tramo, colegiada o
   * disponible según la fase; tras el cierre, en sala colegiada, se pide al moderador).
   */
  const lugarParaPendiente = (
    p: PendienteColegiada,
    obj: ObjetivoSoltar,
  ): { ok: false; mensaje: string } | { ok: true; mensaje: string; lugar: LugarPendiente } => {
    if (obj.tipo === "dia") return { ok: false, mensaje: "Suéltala en un turno de una sala" };
    const fantasma = {
      id: `pendiente:${p.id}`,
      salaId: obj.salaId,
      fecha: obj.fecha,
      inicioMin: 0,
      duracionMin: p.duracionMin,
      estado: "propuesta",
      origen: "externa",
      paciente: p.paciente,
      edad: p.edad,
      nss: p.nss,
      agregado: p.agregado,
      diagnostico: p.diagnostico,
      diagnosticoCie10: p.diagnosticoCie10,
      procedimiento: p.procedimiento,
      procedimientoCie9: p.procedimientoCie9,
      cirujano: p.cirujano,
      version: 1,
    } as CirugiaTablero;
    const tramo = indice.get(claveTramo(obj.salaId, obj.fecha, obj.turno)) ?? null;
    const servicio = t.sesion.servicioHospitalId;
    const perm = permisoEn(t, tramo, servicio);
    if (!perm.ok && !perm.solicitud) {
      const ajeno =
        tramo?.asignacion === "servicio" &&
        tramo.servicioHospitalId !== servicio &&
        !tramo.ofrecido;
      return {
        ok: false,
        mensaje: ajeno
          ? `Ese tramo es de otro servicio (${servicioDe(t, tramo.servicioHospitalId)?.nombre ?? "otro"})`
          : (perm.motivo ?? "Ahí no").replace(/\.$/, ""),
      };
    }
    const r = evaluarSoltar(
      ctx,
      v.salas,
      v.cirugias,
      obj,
      { tipo: "cirugia", cirugia: fantasma },
      lugarTxt,
    );
    if (!r.ok || r.inicioMin === undefined) return { ok: false, mensaje: r.ok ? "" : r.mensaje };
    return {
      ok: true,
      mensaje: `${perm.solicitud ? "Pedir" : "Suelta"}: ${horaDeMinuto(r.inicioMin)} a ${horaDeMinuto(r.inicioMin + p.duracionMin)}`,
      lugar: {
        fecha: obj.fecha,
        salaId: obj.salaId,
        turno: obj.turno,
        // Soltar en un hueco con hora la pide; en el turno, el primer momento libre.
        inicioMin: obj.tipo === "hueco" ? obj.inicioMin : null,
        clase: claseParaMi(tramo, servicio),
        solicitud: !!perm.solicitud,
      },
    };
  };
  const evaluar = (o: Origen, obj: ObjetivoSoltar): Evaluacion => {
    if (o.tipo === "paciente") {
      const p = pendienteDe(o.id);
      if (!p) return { ok: false, mensaje: "" };
      const r = lugarParaPendiente(p, obj);
      return { ok: r.ok, mensaje: r.mensaje };
    }
    const c = o.tipo === "cirugia" ? vistaDe(o.id) : null;
    const x = c ? bd(c.id) : null;
    if (!c || !x) return { ok: false, mensaje: "" };
    const s = sobreOtra(c, obj);
    if (s) return { ok: true, mensaje: `Encima de ${s.paciente}: intercambiar o recorrer` };
    const r = evaluarSoltar(
      ctx,
      v.salas,
      v.cirugias,
      obj,
      { tipo: "cirugia", cirugia: c },
      lugarTxt,
    );
    if (!r.ok) return { ok: false, mensaje: r.mensaje };
    if (!r.salaId || r.inicioMin === undefined) return { ok: false, mensaje: "" };
    const p = permisoEn(
      t,
      tramoEn(r.salaId, r.fecha, r.inicioMin),
      x.servicioHospitalId,
      !!x.hospitalizado,
    );
    if (!p.ok) return { ok: false, mensaje: p.motivo ?? "Ahí no" };
    return { ok: true, mensaje: r.mensaje };
  };
  const alSoltar = (o: Origen, obj: ObjetivoSoltar) => {
    if (o.tipo === "paciente") {
      const p = pendienteDe(o.id);
      const r = p ? lugarParaPendiente(p, obj) : null;
      if (p && r?.ok) setProgramarP({ id: p.id, lugar: r.lugar });
      return;
    }
    const c = o.tipo === "cirugia" ? vistaDe(o.id) : null;
    const x = c ? bd(c.id) : null;
    if (!c || !x) return;
    const s = sobreOtra(c, obj);
    if (s) {
      setEncima({ mueve: c, sobre: s });
      return;
    }
    const r = evaluarSoltar(
      ctx,
      v.salas,
      v.cirugias,
      obj,
      { tipo: "cirugia", cirugia: c },
      lugarTxt,
    );
    if (r.ok && r.salaId && r.inicioMin !== undefined)
      moverA(x, { fecha: r.fecha, salaId: r.salaId, inicioMin: r.inicioMin });
  };
  const rechazar = (o: Origen, e: Evaluacion) =>
    avisar({
      titulo: e.mensaje
        ? e.mensaje.startsWith("No alcanza") || o.tipo === "paciente"
          ? e.mensaje
          : `${e.mensaje.replace(/\.$/, "")}. No se movió.`
        : "No se puede soltar ahí.",
      tono: "naranja",
      icono: "atencion",
    });
  useArrastre({
    habilitado: ctx.puedeProgramar,
    copia,
    alIniciar: (o) => {
      setDetalle(null);
      setMoviendo(null);
      // Una pendiente: el cajón se quita en cuanto empieza el arrastre (deja libre el tablero).
      if (o.tipo === "paciente") {
        sacadoDelCajon.current = true;
        setEligiendoP(null);
        flushSync(() => {
          setEnMano(o);
          setCajonP(false);
        });
        return;
      }
      flushSync(() => setEnMano(o));
    },
    evaluar,
    alSoltar,
    alRechazar: rechazar,
    alReacomodar: () => {},
    alTerminar: () => setEnMano(null),
    // Al sacar una pendiente del cajón, el cajón se quita solo; si no se soltó, vuelve.
    alLevantarDeCola: () => {
      sacadoDelCajon.current = true;
      flushSync(() => setCajonP(false));
    },
    alFinalizar: (_o, soltado) => {
      if (!soltado && sacadoDelCajon.current) setCajonP(true);
      sacadoDelCajon.current = false;
    },
  });
  const alClicLienzo = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (eligiendoP) {
      const el = ev.target as Element;
      if (guia.current?.contains(el)) return;
      ev.preventDefault();
      ev.stopPropagation();
      const d = objetivoDe(el);
      const p = pendienteDe(eligiendoP);
      if (!d || !p) return;
      const r = lugarParaPendiente(p, d.objetivo);
      if (!r.ok) {
        rechazar({ tipo: "paciente", id: p.id }, r);
        return;
      }
      setProgramarP({ id: p.id, lugar: r.lugar });
      return;
    }
    if (!moviendo) return;
    const el = ev.target as Element;
    if (guia.current?.contains(el)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const d = objetivoDe(el);
    if (!d) return;
    const o: Origen = { tipo: "cirugia", id: moviendo };
    if (solicitando !== null) {
      // Solicitar mover: el lugar lo revisa el moderador al aprobar (nada se encima: la base).
      const c = vistaDe(moviendo);
      if (!c) return;
      const r = evaluarSoltar(
        ctx,
        v.salas,
        v.cirugias,
        d.objetivo,
        { tipo: "cirugia", cirugia: c },
        lugarTxt,
      );
      if (!r.ok || !r.salaId || r.inicioMin === undefined) {
        rechazar(o, { ok: false, mensaje: r.ok ? "" : r.mensaje });
        return;
      }
      const lugar: LugarSala = { fecha: r.fecha, salaId: r.salaId, inicioMin: r.inicioMin };
      const motivoSol = solicitando;
      setMoviendo(null);
      setSolicitando(null);
      void solicitarCambioAccion({
        tipo: "mover",
        programacionId: c.id,
        lugar,
        motivo: motivoSol,
        clave: crypto.randomUUID(),
      })
        .catch(fallaDeAccionCallada)
        .then((x) => tras(x, `Solicitud enviada: mover a ${lugarTxt(lugar)}`));
      return;
    }
    const r = evaluar(o, d.objetivo);
    if (!r.ok) {
      rechazar(o, r);
      return;
    }
    setMoviendo(null);
    alSoltar(o, d.objetivo);
  };

  /* ── E4K: programar una pendiente, quitarla y regresarla ── */
  const lugarDePendiente = (l: LugarPendiente, inicioMin: number) => ({
    fecha: l.fecha,
    salaId: l.salaId,
    inicioMin,
  });
  const confirmarPendiente = async (d: {
    inicioMin: number;
    duracionMin: number;
    motivo: string;
  }): Promise<string | null> => {
    const x = programarP;
    const p = x ? pendienteDe(x.id) : null;
    if (!x || !p) return "Esa cirugía ya no está en tus pendientes.";
    const lugar = lugarDePendiente(x.lugar, d.inicioMin);
    if (x.lugar.solicitud) {
      const r = await solicitarPendienteAccion({
        id: p.id,
        lugar,
        duracionMin: d.duracionMin,
        motivo: d.motivo,
        clave: crypto.randomUUID(),
      }).catch(fallaDeAccionCallada);
      if (!r) return "No se pudo. Vuelve a intentarlo.";
      if (!r.ok) return r.mensaje;
      setProgramarP(null);
      setEligiendoP(null);
      tras(r, "Solicitud enviada al moderador");
      return null;
    }
    const r = await programarPendienteAccion({
      id: p.id,
      lugar,
      duracionMin: d.duracionMin,
      version: p.version,
      clave: crypto.randomUUID(),
    }).catch(fallaDeAccionCallada);
    if (!r) return "No se pudo. Vuelve a intentarlo.";
    if (!r.ok) return r.mensaje;
    setProgramarP(null);
    setEligiendoP(null);
    setTocadaP(null);
    marcarNueva(r.programacionId);
    const dia = `${DIAS_SEMANA[diaSemana(lugar.fecha)].slice(0, 3)} ${Number(lugar.fecha.slice(8))}`;
    const sala = t.salas.find((s) => s.id === lugar.salaId)?.nombre ?? "";
    setAviso({
      titulo: `${r.estado === "propuesta" ? "Propuesta" : "Programada"}: ${dia}, ${horaDeMinuto(d.inicioMin)} · ${sala}`,
      mensaje: r.avisos.length ? r.avisos.join(" ") : undefined,
      tono: r.avisos.length ? "naranja" : "verde",
      icono: r.avisos.length ? "atencion" : "exito",
      clave: Date.now(),
      deshacer: () =>
        void regresarAPendientesAccion(r.programacionId)
          .catch(fallaDeAccionCallada)
          .then((y) => {
            if (y?.ok) alCambio();
            else
              avisar({
                titulo: y?.mensaje ?? "No se pudo deshacer.",
                tono: "naranja",
                icono: "atencion",
              });
          }),
    });
    alCambio();
    return null;
  };
  const quitarPendiente = (p: PendienteColegiada) => {
    setQuitarP(null);
    setVerP(null);
    void quitarPendienteAccion(p.id, p.version)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (!r || !r.ok) {
          avisar({
            titulo: r?.mensaje ?? "No se pudo. Vuelve a intentarlo.",
            tono: "naranja",
            icono: "atencion",
          });
          return;
        }
        alCambio();
        setAviso({
          titulo: "Quitada de tus pendientes",
          tono: "verde",
          icono: "exito",
          clave: Date.now(),
          deshacer: () =>
            void restaurarPendienteAccion(p.id)
              .catch(fallaDeAccionCallada)
              .then((y) => {
                if (y?.ok) alCambio();
              }),
        });
      });
  };
  const empezarElegir = (p: PendienteColegiada) => {
    setVerP(null);
    setTocadaP(null);
    setCajonP(false);
    setCajon(false);
    setDetalle(null);
    setMoviendo(null);
    setEligiendoP(p.id);
  };
  // Mientras se elige el hueco de una pendiente, los destinos se iluminan como al arrastrar.
  useEffect(() => {
    const raiz = lienzo.current;
    if (!raiz) return;
    const marcas = [...raiz.querySelectorAll<HTMLElement>("[data-celda]")];
    const p = eligiendoP ? pendienteDe(eligiendoP) : null;
    if (!p) {
      marcas.forEach((el) => el.removeAttribute("data-destino"));
      return;
    }
    for (const el of marcas) {
      const d = objetivoDe(el);
      if (d) el.setAttribute("data-destino", lugarParaPendiente(p, d.objetivo).ok ? "ok" : "no");
    }
    return () => marcas.forEach((el) => el.removeAttribute("data-destino"));
  });
  // La pendiente que se eligía ya no está (se programó en otro equipo): se deja de elegir.
  const eligiendoPC = eligiendoP ? pendienteDe(eligiendoP) : null;

  /* ── Tocar un hueco: agregar ── */
  const alTocarHueco: PropsVistaTablero["alTocarHueco"] = (l) => {
    const tramo = indice.get(claveTramo(l.salaId, l.fecha, l.turno)) ?? null;
    const lugar: LugarSala = { fecha: l.fecha, salaId: l.salaId, inicioMin: l.inicioMin };
    const servicio = t.sesion.moderador
      ? (tramo?.servicioHospitalId ?? t.sesion.servicioHospitalId)
      : t.sesion.servicioHospitalId;
    const deLista = !!listos && (listos.piso.length > 0 || listos.externa.length > 0);
    const corto = t.sesion.moderador || t.sesion.grupo === "colegiada_medico";
    const p = permisoEn(t, tramo, servicio);
    const modo: ModoCarga = p.solicitud ? "solicitud" : p.trasCierre ? "posterior" : "cargar";
    // Tras el cierre, el jefe o su suplente de un servicio de Argus piden agregar de su cola de
    // consulta externa (0988: fn_solicitar_cambio con cirugia_id); los de piso van a sus salas.
    if (p.solicitud && !t.sesion.moderador && listos)
      setElegir({ lugar, servicio, solicitud: true });
    else if (deLista) setElegir({ lugar, servicio });
    else if (corto) setCargar({ lugar, modo, servicio });
  };

  /* ── Detalle ── */
  const detC = detalle ? bd(detalle.id) : null;
  const detV = detalle ? vistaDe(detalle.id) : null;
  const cerrarDetalle = () => setDetalle(null);
  const nrDetalle = detalleNr ? v.noRealizadas.filter((c) => detalleNr.ids.includes(c.id)) : [];

  const propsVista: PropsVistaTablero = {
    contexto: ctx,
    salas: v.salas,
    cirugias: v.cirugias,
    movible,
    nuevas,
    alTocarCirugia: (c, ancla) => {
      setDetalleNr(null);
      setDetalle({ id: c.id, ancla });
    },
    alTocarHueco,
    noRealizadas: v.noRealizadas,
    alTocarNoRealizadas: (l, ancla) => {
      setDetalle(null);
      setDetalleNr({ ids: l.map((c) => c.id), ancla });
    },
    alVerDia: verDia,
  };

  // La capa fija (el cajón de la junta y el de las pendientes) sigue al lienzo del tablero.
  const hayPanel = !!panel || !!pendientes;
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
    // La capa nace con la junta (puede llegar después, al abrirse el ciclo en vivo).
  }, [enCliente, hayPanel]);

  // Hoy a la vista al abrir la semana.
  useLayoutEffect(() => {
    const c = caja.current;
    if (!c || vista !== "semana") return;
    const h = c.querySelector<HTMLElement>(`[data-col-dia="${t.hoy}"]`);
    if (!h) return;
    const fija = c.querySelector<HTMLElement>(".qy-esq")?.offsetWidth ?? 0;
    const visible =
      h.offsetLeft >= c.scrollLeft + fija &&
      h.offsetLeft + h.offsetWidth <= c.scrollLeft + c.clientWidth;
    if (!visible) c.scrollLeft = Math.max(0, h.offsetLeft - fija);
  }, [vista, lunes, t.hoy, telefono]);

  const nFiltros = cuantosFiltros(filtros);
  const operan = t.servicios.filter((s) => s.opera);
  const enManoC = enMano?.tipo === "cirugia" ? vistaDe(enMano.id) : null;
  const moviendoC = moviendo ? vistaDe(moviendo) : null;
  const puedeAgregar =
    t.sesion.moderador ||
    t.sesion.grupo === "colegiada_medico" ||
    (!!listos && !!t.sesion.servicioHospitalId);
  const menu: ElementoMenu[] = [
    { etiqueta: "Ver hoy", icono: "calendario", alElegir: () => verDia(t.hoy) },
    {
      etiqueta: "Ver mañana",
      icono: "calendario",
      alElegir: () => {
        const m = sumarDias(t.hoy, 1);
        if (m <= t.hasta) verDia(m);
        else alIrA(m, "dia");
      },
    },
  ];
  const [ant, sig] =
    vista === "dia" ? ["Día anterior", "Día siguiente"] : ["Semana anterior", "Semana siguiente"];
  const botonJunta = (flotante: boolean) =>
    panel ? (
      <button
        type="button"
        className={flotante ? "qy-pill qy-flota" : "qy-pill"}
        aria-expanded={cajon}
        aria-controls="qc-cajon"
        onClick={() => {
          setCajon((x) => !x);
          setCajonP(false);
        }}
        data-boton-junta=""
      >
        {t.sesion.moderador ? "Junta" : "Compromisos"}{" "}
        <b className="qy-cuenta">
          {t.sesion.moderador
            ? panel.solicitudes.filter((s) => s.estado === "pendiente").length +
              panel.revision.filter((k) => k.estado === "pendiente").length
            : panel.compromisos.length}
        </b>
      </button>
    ) : null;

  const botonPendientes = (flotante: boolean) =>
    pendientes ? (
      <button
        type="button"
        className={flotante ? "qy-pill qy-flota" : "qy-pill"}
        aria-expanded={cajonP}
        aria-controls="qc-cajon-pendientes"
        onClick={() => {
          setCajonP((x) => !x);
          setCajon(false);
          setTocadaP(null);
        }}
        data-boton-pendientes=""
        data-pista={
          flotante
            ? undefined
            : pendientes.modo === "mias"
              ? "Tus cirugías sin fecha; arrástralas a tu tramo"
              : "Lo que cada servicio anotó sin fecha"
        }
      >
        {pendientes.modo === "mias" ? "Mis pendientes" : "Pendientes"}{" "}
        <b className="qy-cuenta">{cuantasPendientes(pendientes)}</b>
      </button>
    ) : null;

  return (
    <div className="qx qy qc" data-tablero-colegiado="" data-telefono={telefono ? "" : undefined}>
      <div className="qy-barra">
        <div className="qy-barra-t">
          {inicioBarra}
          <h1>{tituloPantalla}</h1>
          {momento ? (
            <BurbujaIcono
              titulo={NOMBRE_FASE[momento.fase]}
              texto={momento.texto}
              datos={{ "data-burbuja-de": "fase" }}
            >
              <span className="qc-fase" data-fase={momento.fase} data-fase-colegiada={momento.fase}>
                {momento.fase === "en_sesion" ? <i className="qc-vivo" aria-hidden="true" /> : null}
                {NOMBRE_FASE[momento.fase]}
              </span>
            </BurbujaIcono>
          ) : null}
        </div>
        <div className="qy-barra-nav">
          <button
            type="button"
            className="qy-ico"
            onClick={() => navegar(-1)}
            aria-label={ant}
            data-pista={ant}
          >
            <Icono nombre="chevron-derecha" tamano={17} className="rotate-180" />
          </button>
          <button
            type="button"
            className="qy-ico"
            onClick={() => navegar(1)}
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
            onClick={() => irA(t.hoy)}
            aria-label={vista === "dia" ? "Ir a hoy" : "Ir a la semana de hoy"}
          >
            Hoy
          </button>
        </div>
        <div className="qy-barra-der">
          <div className="qy-seg" role="group" aria-label="Vista del calendario">
            {VISTAS.map(({ v: x, t: txt }) => (
              <button
                key={x}
                type="button"
                aria-pressed={vista === x}
                onClick={() => {
                  setVista(x);
                  setDetalle(null);
                }}
              >
                {txt}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="qy-pill"
            aria-pressed={nFiltros > 0}
            onClick={() => setVerFiltros(true)}
            aria-label={nFiltros ? `Filtros: ${nFiltros}` : "Filtros"}
            data-pista={telefono ? "Filtros" : undefined}
            data-boton-filtros=""
          >
            <Icono nombre="filtro" tamano={15} />
            {telefono ? null : "Filtros"}
            {nFiltros ? <b className="qy-cuenta">{nFiltros}</b> : null}
          </button>
          {puedeAgregar && !telefono ? (
            <button
              type="button"
              className="qy-pill"
              onClick={() =>
                avisar({
                  titulo: "Toca un hueco libre del tablero para agregar ahí",
                  tono: "verde",
                  icono: "exito",
                })
              }
              data-pista="Agregar cirugía"
              aria-label="Agregar cirugía: toca un hueco libre"
            >
              <Icono nombre="mas" tamano={15} />
              Agregar
            </button>
          ) : null}
          {telefono ? null : botonJunta(false)}
          {telefono ? null : botonPendientes(false)}
          <Menu
            etiqueta="Más opciones de la colegiada"
            opciones={menu}
            compacto={!telefono}
            claseDisparador="qy-ico"
            disparador={<Icono nombre="mas-opciones" tamano={18} />}
          />
        </div>
      </div>

      <div
        ref={lienzo}
        className="qy-lienzo"
        data-eligiendo={moviendo || eligiendoPC ? "" : undefined}
        onClickCapture={alClicLienzo}
      >
        {eligiendoPC && !moviendoC ? (
          <div ref={guia} className="qy-guia qp-banner" role="status" data-guia-pendiente="">
            <span>
              Toca un hueco de tu tramo para <b>{eligiendoPC.paciente}</b>
            </span>
            <button
              type="button"
              onClick={() => {
                setEligiendoP(null);
                setCajonP(true);
              }}
            >
              Cancelar
            </button>
          </div>
        ) : null}
        {moviendoC ? (
          <div ref={guia} className="qy-guia" role="status">
            <span>
              {solicitando !== null ? "Toca adónde pides moverla:" : "Toca dónde va"}{" "}
              <b>{moviendoC.paciente}</b>
            </span>
            <button
              type="button"
              onClick={() => {
                setMoviendo(null);
                setSolicitando(null);
              }}
            >
              Cancelar
            </button>
          </div>
        ) : null}
        <Desplazable
          key={`${vista}|${vista === "semana" ? lunes : fecha}|${filtros.sala ?? ""}`}
          ref={caja}
          llenar
          fija={telefono ? 60 : 92}
          fijaArriba={52}
          className="qy-tablero"
          claseInterior="qy-tablero-in"
          aria-label="Tablero colegiado"
          datos={{ "data-tablero": "" }}
        >
          {vista === "dia" ? (
            <TableroDia {...propsVista} fecha={fecha} />
          ) : (
            <TableroSemana {...propsVista} fecha={fecha} />
          )}
        </Desplazable>
        {telefono && (panel || pendientes) ? (
          <div className="qy-flotantes">
            {botonJunta(true)}
            {botonPendientes(true)}
          </div>
        ) : null}
      </div>

      {enCliente && (panel || pendientes)
        ? createPortal(
            <div ref={capa} className="qx qy-capa" data-telefono={telefono ? "" : undefined}>
              {pendientes ? (
                <section
                  id="qc-cajon-pendientes"
                  className="qy-cajon"
                  data-abierto={cajonP ? "" : undefined}
                  data-cajon={pendientes.modo === "mias" ? "" : undefined}
                  data-seccion-pendientes=""
                  aria-label={pendientes.modo === "mias" ? "Mis pendientes" : "Pendientes"}
                  inert={!cajonP}
                >
                  <CajonPendientes
                    pendientes={pendientes}
                    telefono={telefono}
                    elegida={tocadaP}
                    alElegir={setTocadaP}
                    alVer={setVerP}
                    alElegirHueco={empezarElegir}
                    alOcultar={() => setCajonP(false)}
                  />
                </section>
              ) : null}
              {panel ? (
                <section
                  id="qc-cajon"
                  className="qy-cajon"
                  data-abierto={cajon ? "" : undefined}
                  data-cajon=""
                  aria-label="Junta"
                  inert={!cajon}
                >
                  <PanelJunta
                    panel={panel}
                    tablero={t}
                    pestana={pestana}
                    alCambiarPestana={setPestana}
                    alCambio={alCambio}
                    alAviso={(a) =>
                      avisar({ ...a, icono: a.tono === "verde" ? "exito" : "atencion" })
                    }
                    alOcultar={() => setCajon(false)}
                  />
                </section>
              ) : null}
            </div>,
            document.body,
          )
        : null}

      <BurbujaDetalle
        abierto={!!detC && !!detV}
        ancla={detalle?.ancla ?? null}
        titulo={detV?.paciente ?? ""}
        subtitulo={
          detC && detV
            ? `${detV.colegiada?.servicio ?? ""} · ${mayuscula(fechaCorta(detC.fecha))} · ${t.salas.find((s) => s.id === detC.salaId)?.nombre ?? ""} · ${horaDeMinuto(detC.inicioMin)}–${horaDeMinuto(detC.inicioMin + detC.duracionMin)}`
            : undefined
        }
        alCerrar={cerrarDetalle}
        telefono={telefono}
      >
        {detC && detV ? (
          <DetalleColegiada
            cirugia={detC}
            vista={detV}
            tablero={t}
            movible={movible(detV)}
            alMoverA={() => {
              setDetalle(null);
              setMoviendo(detC.id);
            }}
            alQuitar={() => {
              setDetalle(null);
              conMotivo(
                "¿Por qué se quita después del cierre?",
                (m) =>
                  cancelarColegiadaAccion(detC.id, m, detC.version).catch(fallaDeAccionCallada),
                detC.tipo === "otro" ? "Se quitó del tablero" : "Volvió a la cola de su servicio",
              );
            }}
            alSolicitarCancelar={async (m) => {
              const r = await solicitarCambioAccion({
                tipo: "cancelar",
                programacionId: detC.id,
                motivo: m,
                clave: crypto.randomUUID(),
              }).catch(fallaDeAccionCallada);
              if (!r) return "No se pudo. Vuelve a intentarlo.";
              if (!r.ok) return r.mensaje;
              setDetalle(null);
              tras(r, "Solicitud enviada al moderador");
              return null;
            }}
            alSolicitarMover={(m) => {
              setDetalle(null);
              setMoviendo(detC.id);
              setSolicitando(m);
            }}
            alRegresar={
              pendientes?.modo === "mias" &&
              detC.tipo === "otro" &&
              detC.servicioHospitalId === t.sesion.servicioHospitalId
                ? () => {
                    setDetalle(null);
                    void regresarAPendientesAccion(detC.id, detC.version)
                      .catch(fallaDeAccionCallada)
                      .then((r) => tras(r, "Regresó a tus pendientes, sin fecha"));
                  }
                : undefined
            }
          />
        ) : null}
      </BurbujaDetalle>

      <BurbujaDetalle
        abierto={!!nrDetalle.length}
        ancla={detalleNr?.ancla ?? null}
        titulo={nrDetalle.length ? tituloNoRealizadas(nrDetalle).titulo : ""}
        subtitulo={nrDetalle.length ? tituloNoRealizadas(nrDetalle).subtitulo : undefined}
        alCerrar={() => setDetalleNr(null)}
        telefono={telefono}
      >
        {nrDetalle.length ? (
          <DetalleNoRealizadas
            lista={nrDetalle}
            salas={v.salas}
            accion={(c) =>
              // Reprogramar: el jefe o su suplente, la suspendida de SU servicio, en «Mi servicio»
              // con la cirugía tomada (la misma, sin recapturar).
              t.sesion.listos && c.noRealizada?.delServicio && c.noRealizada.reprogramable ? (
                <div className="mt-2 flex justify-end px-2">
                  <Boton
                    variante="relleno"
                    tamano="compacto"
                    data-reprogramar-no-realizada=""
                    onClick={() => {
                      setDetalleNr(null);
                      router.push(`${RUTA_QUIROFANO}?programar=${c.noRealizada!.cirugiaId}`);
                    }}
                  >
                    Reprogramar en Mi servicio
                  </Boton>
                </div>
              ) : null
            }
          />
        ) : null}
      </BurbujaDetalle>

      <HojaCargarColegiada
        abierto={!!cargar}
        tablero={t}
        lugar={cargar?.lugar ?? null}
        modo={cargar?.modo ?? "cargar"}
        servicioInicial={cargar?.servicio ?? null}
        buscarDiagnostico={buscarCie10ColegiadaAccion}
        buscarOperacion={buscarCie9ColegiadaAccion}
        sugerir={sugerirProcedimientoColegiadaAccion}
        alCancelar={() => setCargar(null)}
        alGuardar={async (d) => {
          const r =
            cargar?.modo === "solicitud"
              ? await solicitarCambioAccion({
                  tipo: "agregar",
                  lugar: d.lugar,
                  cirugia: d.cirugia,
                  motivo: d.motivo ?? "",
                  clave: crypto.randomUUID(),
                }).catch(fallaDeAccionCallada)
              : await cargarColegiadaAccion({
                  cirugia: d.cirugia,
                  servicioHospitalId: d.servicioHospitalId,
                  lugar: d.lugar,
                  motivo: d.motivo,
                  clave: crypto.randomUUID(),
                }).catch(fallaDeAccionCallada);
          if (!r) return "No se pudo. Vuelve a intentarlo.";
          if (!r.ok) return r.mensaje;
          setCargar(null);
          tras(
            r,
            cargar?.modo === "solicitud"
              ? "Solicitud enviada al moderador"
              : `${d.cirugia.paciente} · agregada en ${lugarTxt(d.lugar)}`,
          );
          return null;
        }}
      />

      <Hoja
        abierto={!!elegir}
        alCerrar={() => setElegir(null)}
        titulo={elegir?.solicitud ? "¿A quién pides agregar?" : "¿A quién programas aquí?"}
        descripcion={elegir ? lugarTxt(elegir.lugar) : undefined}
      >
        <div className="qx" data-elegir-paciente="">
          {elegir?.solicitud ? (
            <div data-elegir-solicitud="">
              <Resultado tono="aviso" titulo="La colegiada ya se cerró">
                Se pide al moderador.
              </Resultado>
              {listos?.externa.length ? (
                <>
                  <div className="qx-gt">Consulta externa</div>
                  <div className="qx-grp">
                    {listos.externa.map((p) => {
                      const pedido = !!listos.solicitados?.has(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="qx-set"
                          disabled={pedido}
                          data-solicitado={pedido ? "" : undefined}
                          onClick={() => {
                            setPedir({ pacienteId: p.id, lugar: elegir.lugar });
                            setElegir(null);
                          }}
                        >
                          <span className="qx-k">
                            {p.paciente}
                            <small>{p.procedimiento || "Consulta externa"}</small>
                          </span>
                          {pedido ? (
                            <span className="qx-pl" data-tono="gris">
                              Ya solicitado
                            </span>
                          ) : (
                            <Icono
                              nombre="chevron-derecha"
                              tamano={16}
                              className="text-texto-cuaternario"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="qx-qempty">Tu cola de consulta externa está vacía.</div>
              )}
            </div>
          ) : listos && listos.piso.length + listos.externa.length ? (
            <>
              <div className="qx-gt">Tu lista de listos</div>
              <div className="qx-grp">
                {[...listos.piso.filter((p) => !p.detenido), ...listos.externa].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="qx-set"
                    onClick={() => {
                      if (!elegir) return;
                      setHoja({ pacienteId: p.id, lugar: elegir.lugar });
                      setElegir(null);
                    }}
                  >
                    <span className="qx-k">
                      {p.paciente}
                      <small>
                        {p.origen === "piso" ? `Piso · cama ${p.cama}` : "Consulta externa"} ·{" "}
                        <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
                      </small>
                    </span>
                    <Icono
                      nombre="chevron-derecha"
                      tamano={16}
                      className="text-texto-cuaternario"
                    />
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {t.sesion.moderador ? (
            <div className="mt-3 flex justify-end">
              <Boton
                variante="gris"
                onClick={() => {
                  if (!elegir) return;
                  const tramo = tramoEn(
                    elegir.lugar.salaId,
                    elegir.lugar.fecha,
                    elegir.lugar.inicioMin,
                  );
                  const p = permisoEn(t, tramo, elegir.servicio);
                  setCargar({
                    lugar: elegir.lugar,
                    modo: p.trasCierre ? "posterior" : "cargar",
                    servicio: elegir.servicio,
                  });
                  setElegir(null);
                }}
              >
                Otro servicio (formulario corto)
              </Boton>
            </div>
          ) : null}
        </div>
      </Hoja>

      <HojaSolicitarAgregar
        abierto={!!pedir}
        tablero={t}
        paciente={
          pedir && listos ? (listos.externa.find((p) => p.id === pedir.pacienteId) ?? null) : null
        }
        lugar={pedir?.lugar ?? null}
        alCancelar={() => setPedir(null)}
        alSolicitar={async (d) => {
          const ref = pedir ? listos?.referencias.get(pedir.pacienteId) : null;
          if (!ref || ref.origen !== "externa") return "Ese paciente ya no está en tu cola.";
          const r = await solicitarCambioAccion({
            tipo: "agregar",
            lugar: d.lugar,
            cirugiaId: ref.cirugiaId,
            duracionMin: d.duracionMin,
            motivo: d.motivo,
            clave: crypto.randomUUID(),
          }).catch(fallaDeAccionCallada);
          if (!r) return "No se pudo. Vuelve a intentarlo.";
          if (!r.ok) return r.mensaje;
          setPedir(null);
          tras(r, "Solicitud enviada al moderador");
          return null;
        }}
      />

      <HojaProgramar
        abierto={!!hoja}
        paciente={
          hoja && listos
            ? ([...listos.piso, ...listos.externa].find((p) => p.id === hoja.pacienteId) ?? null)
            : null
        }
        lugar={hoja?.lugar ?? null}
        contexto={ctx}
        salas={v.salas}
        cirugias={v.cirugias}
        alCancelar={() => setHoja(null)}
        guardando={guardando}
        alProgramar={async (d: DatosProgramar) => {
          const ref = listos?.referencias.get(d.pacienteId);
          if (!ref || ref.origen === "suspendida") return;
          setGuardando(true);
          const r = await programarAccion({
            salaId: d.salaId,
            fecha: d.fecha,
            inicioMin: d.inicioMin,
            duracionMin: d.duracionMin,
            estanciaId: ref.origen === "piso" ? ref.estanciaId : null,
            cirugiaId: ref.origen === "externa" ? ref.cirugiaId : null,
            sangre: d.sangre,
            notas: d.notas,
            sinProtocolo: ref.origen === "piso" && ref.sinProtocolo,
            // 1138: el código que la hoja pidió (solo si le faltaba al paciente de Piso).
            operacion: ref.origen === "piso" ? (d.operacion ?? null) : null,
            diagnostico: ref.origen === "piso" ? (d.diagnostico ?? null) : null,
            clave: crypto.randomUUID(),
          }).catch(fallaDeAccionCallada);
          setGuardando(false);
          if (!r) {
            avisar({ titulo: "No se pudo. Vuelve a intentarlo.", tono: "rojo", icono: "error" });
            return;
          }
          if (!r.ok) {
            avisar({ titulo: r.mensaje, tono: "rojo", icono: "error" });
            return;
          }
          setHoja(null);
          avisar({ titulo: `Programada en ${lugarTxt(d)}`, tono: "verde", icono: "exito" });
          alCambio();
        }}
      />

      <Hoja
        abierto={verFiltros}
        alCerrar={() => setVerFiltros(false)}
        titulo="Filtros"
        tamano="chico"
      >
        <div className="qx" data-filtros-colegiada="">
          <div className="qx-grp">
            <label className="qx-set">
              <span className="qx-k">Servicio</span>
              <select
                aria-label="Servicio"
                value={filtros.servicio ?? ""}
                onChange={(e) => setFiltros({ ...filtros, servicio: e.target.value || null })}
              >
                <option value="">Todos ({operan.length})</option>
                {operan.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.abreviatura} · {s.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="qx-set">
              <span className="qx-k">Sala</span>
              <select
                aria-label="Sala"
                value={filtros.sala ?? ""}
                onChange={(e) => setFiltros({ ...filtros, sala: e.target.value || null })}
              >
                <option value="">Todas ({t.salas.length})</option>
                {t.salas.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="qx-set">
              <span className="qx-k">
                {t.sesion.servicioHospitalId ? "Mis cirugías" : "Con mis compromisos"}
              </span>
              <input
                type="checkbox"
                className="qc-check"
                checked={filtros.mias}
                onChange={(e) => setFiltros({ ...filtros, mias: e.target.checked })}
              />
            </label>
            {t.sesion.servicioHospitalId ? (
              <label className="qx-set">
                <span className="qx-k">
                  Resaltar mi servicio
                  <small>
                    {servicioDe(t, t.sesion.servicioHospitalId)?.nombre ?? ""} a color; lo demás en
                    gris
                  </small>
                </span>
                <input
                  type="checkbox"
                  className="qc-check"
                  checked={filtros.resaltar}
                  onChange={(e) => setFiltros({ ...filtros, resaltar: e.target.checked })}
                />
              </label>
            ) : null}
          </div>
          <LeyendaColores
            modo="colegiado"
            servicio={servicioDe(t, t.sesion.servicioHospitalId) ?? operan[0] ?? null}
          />
          <div className="mt-3 flex justify-between gap-2">
            <Boton variante="gris" disabled={!nFiltros} onClick={() => setFiltros(SIN_FILTROS)}>
              Quitar filtros
            </Boton>
            <Boton onClick={() => setVerFiltros(false)}>Listo</Boton>
          </div>
        </div>
      </Hoja>

      <ElegirAlSoltar
        encima={encima}
        alIntercambiar={intercambiar}
        alRecorrer={recorrer}
        alCancelar={() => setEncima(null)}
      />
      <Alerta
        abierto={pendiente?.tipo === "hospitalizado"}
        alCerrar={() => setPendiente(null)}
        titulo="Paciente hospitalizado"
        mensaje={pendiente?.tipo === "hospitalizado" ? pendiente.texto : undefined}
        icono="cama"
        tonoIcono="naranja"
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setPendiente(null) },
          {
            etiqueta: "Moverlo",
            alElegir: () => {
              const p = pendiente;
              setPendiente(null);
              if (p?.tipo === "hospitalizado") p.seguir();
            },
          },
        ]}
      />
      <Hoja
        abierto={pendiente?.tipo === "motivo"}
        alCerrar={() => setPendiente(null)}
        titulo={pendiente?.tipo === "motivo" ? pendiente.titulo : ""}
        descripcion="La colegiada ya se cerró: queda marcado como cambio posterior."
        tamano="chico"
      >
        <div className="qx" data-motivo-posterior="">
          <div className="qx-grp">
            <div className="qx-set">
              <textarea
                aria-label="Motivo"
                className="min-h-16 w-full resize-y bg-transparent text-subencabezado outline-none"
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Boton variante="gris" onClick={() => setPendiente(null)}>
              Cancelar
            </Boton>
            <Boton
              disabled={!motivo.trim()}
              onClick={() => {
                const p = pendiente;
                const m = motivo.trim();
                setPendiente(null);
                setMotivo("");
                if (p?.tipo === "motivo") p.seguir(m);
              }}
            >
              Hacer el cambio
            </Boton>
          </div>
        </div>
      </Hoja>

      <div ref={copia} className="qx qx-copia" aria-hidden="true" hidden>
        {enMano?.tipo === "paciente" ? (
          <CopiaPendiente
            p={pendienteDe(enMano.id)}
            servicio={pendientes?.modo === "mias" ? pendientes.servicio : null}
          />
        ) : (
          <ContenidoCopia cirugia={enManoC} />
        )}
      </div>

      <HojaPendiente
        pendiente={verP}
        alCerrar={() => setVerP(null)}
        principal={
          verP && pendientes?.modo === "mias"
            ? { etiqueta: "Elegir hueco", alElegir: () => empezarElegir(verP) }
            : null
        }
        alEditar={
          verP && pendientes?.modo === "mias"
            ? () => {
                setVerP(null);
                router.push(`/colegiada/anotar?editar=${verP.id}`);
              }
            : null
        }
        alQuitar={verP && pendientes?.modo === "mias" ? () => setQuitarP(verP) : null}
      />
      <AlertaQuitarPendiente
        pendiente={quitarP}
        alCancelar={() => setQuitarP(null)}
        alQuitar={quitarPendiente}
      />
      <HojaProgramarPendiente
        tablero={t}
        pendiente={programarP ? pendienteDe(programarP.id) : null}
        lugar={programarP?.lugar ?? null}
        alCancelar={() => {
          setProgramarP(null);
          if (!eligiendoP) setCajonP(true);
        }}
        alConfirmar={confirmarPendiente}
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
          duracion={aviso.deshacer ? 6000 : 4200}
          accion={
            aviso.deshacer
              ? {
                  etiqueta: "Deshacer",
                  alElegir: () => {
                    aviso.deshacer?.();
                    setAviso(null);
                  },
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

/** El chip del servicio: su abreviatura sobre su color (claro y oscuro). */
function estiloServicio(s: { color: number; opera?: boolean }): CSSProperties {
  const c = colorDe({ color: s.color, opera: s.opera ?? true });
  return { ["--qc-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/** La tarjeta que se lleva en la mano al arrastrar una pendiente (sin hora todavía). */
function CopiaPendiente({
  p,
  servicio,
}: {
  p: PendienteColegiada | null;
  servicio: { abreviatura: string; color: number } | null;
}) {
  if (!p) return null;
  return (
    <div className="qx-cx" data-origen="externa" data-tono-evento="propuesta" data-tam="s">
      <span className="qx-cx-h">
        <span className="qx-cx-t">Sin fecha · {duracionCorta(p.duracionMin)}</span>
        {servicio ? (
          <span className="qc-ab" style={estiloServicio(servicio)}>
            {servicio.abreviatura}
          </span>
        ) : null}
      </span>
      <span className="qx-cx-n">{p.paciente}</span>
      <span className="qx-cx-d">
        <CodigoYTexto codigo={p.diagnosticoCie10} texto={p.diagnostico} />
      </span>
      <span className="qx-cx-o">
        <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
      </span>
      <span className="qx-copia-s" data-copia-estado="">
        Suelta en un hueco de tu tramo
      </span>
    </div>
  );
}
