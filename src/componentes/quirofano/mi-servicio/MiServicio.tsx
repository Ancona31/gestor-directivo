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
  type PointerEvent,
  type ReactNode,
} from "react";
import { duracionDeAviso } from "@/lib/dominio/quirofano/duracion-aviso";
import { RUTA_ANTERIORES } from "@/lib/dominio/quirofano/copias";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { Alerta, Boton, Icono, Modal, Notificacion, type ElementoMenu } from "@/componentes/ui";
import type { CargaMiServicio, VistaMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { CodigosMs } from "@/lib/datos/quirofano/mi-servicio/operaciones";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { esLaQueLlega } from "@/lib/dominio/quirofano/mi-servicio/directo";
import type { ConDejo } from "@/lib/dominio/quirofano/guardar-sin-pisar";
import type { CodigosDejados } from "@/lib/dominio/quirofano/choque-codigo";
import {
  CAPTURA_VACIA,
  codigosParaProgramar,
  faltaParaProgramar,
  type CapturaCodigos,
  type FaltaCodigo,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import {
  diaSemana,
  inicioDeMes,
  lunesDe,
  sumarDias,
  sumarMeses,
} from "@/lib/dominio/quirofano/dia";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import {
  apilar,
  pasosQueSePueden,
  cambiarIdEnPila,
  completarPaso,
  idCreado,
  inverso,
  type PasoDeshacer,
} from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import { destinosValidos, type Destino } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino, filasMs } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { horasTrasOrden, ordenTrasSoltar } from "@/lib/dominio/quirofano/mi-servicio/reordenar";
import type {
  CirugiaMs,
  ItemColaMs,
  LugarMs,
  ResultadoMs,
  TurnoMs as DatosTurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { reacomodar } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { pistaDePaso } from "@/lib/dominio/quirofano/mi-servicio/comprobar";
import {
  RUTA_MIS_SOLICITUDES,
  RUTA_QUIROFANO_COLEGIADA,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import {
  cambiarDuracionMsAccion,
  desprogramarMsAccion,
  moverMsAccion,
  ordenarTurnoMsAccion,
  prestarMsAccion,
  programarMsAccion,
  recuperarMsAccion,
  reprogramarMsAccion,
} from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { useReleerPantalla } from "@/app/(personal)/_material/useReleerPantalla";
import { useGuardarCodigo } from "../useGuardarCodigo";
import { completarCodigoAccion } from "@/lib/servidor/quirofano/programar";
import { adelantoDeMover, adelantoDeProgramar } from "@/lib/dominio/quirofano/mi-servicio/adelanto";
import { cirugiasDeLectura } from "@/lib/datos/quirofano/mi-servicio/carga";
import { PedirCodigo } from "../PedirCodigo";
import type { ModoPanel } from "../mesa/contexto";
import { Pistas } from "../mesa/Pistas";
import { PREF_PANEL_MS, usePreferencia } from "../mesa/preferencias";
import { ControlTiempoSala } from "../mesa/TiempoDeSala";
import { enlaceCirugias, fechaTitulo, rangoSemana, tituloDelMes } from "../mesa/util";
import { CapaArrastre } from "./arrastre/CapaArrastre";
import {
  useArrastreMs,
  type DestinoArrastreMs,
  type OrigenArrastreMs,
} from "./arrastre/useArrastreMs";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { FranjaLiberar } from "../mesa/oficial/FranjaLiberar";
import { BarraMiServicio } from "./BarraMiServicio";
import { ColaMs, ORDENES_INICIALES } from "./ColaMs";
import {
  conComprobacion,
  NO_QUEDO,
  REVISANDO,
  SE_GUARDA,
  seQueda,
  SIN_SABER,
  sinRespuesta,
} from "./conComprobacion";
import { PendientesMs } from "./PendientesMs";
import { useAdelantos } from "./useAdelantos";
import { useSinPisar, type ConVisto, type LoVisto } from "./useSinPisar";
import { useAlSoltarLlegada } from "./useAlSoltarLlegada";
import { DeMemoriaMs } from "./DeMemoriaMs";
import type { PintarUrgencias } from "./tipos-urgencias";
import type { ReleerUnos } from "@/lib/en-vivo/pantalla-por-cambios";
import { useCargaMs, type AlReleer, type VigiladoMs } from "./useCargaMs";
import {
  ContextoMs,
  type ContextoMiServicio,
  type HojaMs,
  type OpMs,
  type OpcionesEjecutarMs,
  type TomadaMs,
} from "./contexto";
import { HojaDelDiaMs, HojasQuirurgicasMs } from "./DiaPublicacion";
import { FichaMs } from "./FichaMs";
import { HojaElegir } from "./HojaElegir";
import { AvisoJuntaMs } from "./prestamos/Etiquetas";
import { FichaPrestado } from "./prestamos/FichaPrestado";
import { RetirarMs } from "./RetirarMs";
import { MiServicioTelefono } from "./telefono/MiServicioTelefono";
import {
  claveTurnoMs,
  duracionCorta,
  mapaTurnos,
  ordenarCola,
  porQueNoSeToma,
  porQueNoQuedo,
  trasElDobleToque,
  type PestanaCola,
} from "./util";
import { VistaDiaMs } from "./VistaDiaMs";
import { VistaMesMs } from "./VistaMesMs";
import { VistaSemanaMs } from "./VistaSemanaMs";
import "../quirofano.css";
import "../mesa/mesa.css";
import "./mi-servicio.css";

/** Teléfono, plegable abierto y tableta: bajo 1000 px va `telefono/MiServicioTelefono` (S3). */
const TELEFONO = "(max-width: 999px)";
const suscribirAncho = (cb: () => void) => {
  const q = window.matchMedia(TELEFONO);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};
const esAngosto = () => window.matchMedia(TELEFONO).matches;

const ANCHO_FIJO = 1500;
/** La barra del calendario se ve al moverse (y al llevar el puntero a su orilla, para tomarla). */
let ocultarBarra = 0;
const mostrarBarra = (e: { currentTarget: HTMLElement }) => {
  const el = e.currentTarget;
  el.setAttribute("data-desplazando", "");
  window.clearTimeout(ocultarBarra);
  ocultarBarra = window.setTimeout(() => el.removeAttribute("data-desplazando"), 900);
};
const barraAlAcercarse = (e: PointerEvent<HTMLElement>) => {
  const b = e.currentTarget.getBoundingClientRect();
  if (b.bottom - e.clientY < 18 || b.right - e.clientX < 18) mostrarBarra(e);
};

const CORTE_AL_PONER_CODIGO =
  "Se cortó la conexión al guardar el código: no se programó. Vuelve a intentarlo.";

export interface ExtrasMiServicio {
  /** Médico de base y jefe: «Solicitar cirugía» y «Mis solicitudes» en el menú. */
  solicitaExterna?: boolean;
  /** `?programar=<estancia|cirugía>`: llega tomada. */
  programarInicial?: string | null;
  /** Sube con cada «Programar» que llega con la pantalla ya armada: se suelta la anterior y se toma la nueva. */
  llegada?: number;
  /** La que llegó ya no está tomada. */
  alSoltarLlegada?: () => void;
  /** Lo que va al inicio de la barra (la píldora del marco en tableta). */
  inicioBarra?: ReactNode;
  /** El engrane: «Salas y horario» de Configuración (quien puede configurar; si no, no sale). */
  rutaAjustes?: string | null;
  /** La programación oficial que toca, solo a moderadores (la franja «Liberar la de mañana»). */
  oficial?: LecturaOficial | null;
  /** Escucha los cambios de otros en esos días (solo en escritorio: el teléfono trae el suyo). */
  enVivo?: (vigilado: VigiladoMs & { releerUnos: ReleerUnos }) => ReactNode;
  /** Quien mira, para la escucha del teléfono. */
  yo?: string | null;
  /** Recuerda lo que se relee aquí, para enseñarlo al volver. */
  alReleer?: AlReleer;
}

/**
 * «Mi servicio» por bloques. En escritorio (≥ 1000 px), este tablero; debajo (teléfono, plegable
 * abierto, tableta), `telefono/MiServicioTelefono`, con la misma carga. Solo las salas propias del servicio: Semana (por defecto),
 * Día y Mes; la cola «Por programar»; programar por toques («+» → cola, o tomar de la cola → «+») y
 * arrastrando (ratón y dedo); ficha; Deshacer.
 */
export function MiServicio({
  carga,
  urgencias,
  ...extras
}: {
  carga: CargaMiServicio;
  urgencias: PintarUrgencias;
} & ExtrasMiServicio) {
  const angosto = useSyncExternalStore(suscribirAncho, esAngosto, () => false);
  if (angosto)
    return (
      <MiServicioTelefono
        carga={carga}
        urgencias={urgencias}
        programar={extras.programarInicial}
        llegada={extras.llegada}
        alSoltarLlegada={extras.alSoltarLlegada}
        solicitaExterna={extras.solicitaExterna}
        rutaAjustes={extras.rutaAjustes}
        oficial={extras.oficial}
        yo={extras.yo}
        alReleer={extras.alReleer}
      />
    );
  return <MiServicioEscritorio carga={carga} urgencias={urgencias} {...extras} />;
}

type Confirmar = { titulo: string; mensaje: string; boton: string; resolver(v: boolean): void };
type PedirCodigoMs = {
  item: Pick<ItemColaMs, "paciente" | "complemento">;
  falta: FaltaCodigo;
  /** Lo que ya se había escrito. */
  inicial?: CapturaCodigos;
  /** El que otra persona ya puso. */
  ahora?: CodigosDejados;
  resolver(v: CapturaCodigos | null): void;
};

const codigosMs = (falta: FaltaCodigo, x: CapturaCodigos): CodigosMs => {
  const c = codigosParaProgramar(falta, x);
  return {
    ...(c.operacion
      ? { procedimientoCie9: c.operacion.codigo, procedimientoTexto: c.operacion.complemento }
      : {}),
    ...(c.diagnostico
      ? { diagnosticoCie10: c.diagnostico.codigo, diagnosticoTexto: c.diagnostico.complemento }
      : {}),
  };
};

function MiServicioEscritorio({
  carga: deLaPagina,
  urgencias,
  solicitaExterna = false,
  programarInicial = null,
  llegada = 0,
  alSoltarLlegada,
  inicioBarra,
  rutaAjustes = null,
  oficial = null,
  enVivo,
  alReleer,
}: {
  carga: CargaMiServicio;
  urgencias: PintarUrgencias;
} & ExtrasMiServicio) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{
    texto: string;
    n: number;
    deshacer: boolean;
    /** Se queda hasta que se toca o llega otro. */
    fijo?: boolean;
    revisar?: () => void;
    /** De qué paciente es: puede haber ya otra tomada. */
    deQuien?: string;
  } | null>(null);
  const avisar = useCallback(
    (texto: string, deshacer = false, deQuien?: string) =>
      setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1, deshacer, deQuien })),
    [],
  );
  const numeroAviso = aviso?.n;
  /** Solo ese: «Revisar» ya puso otro en su lugar. Estable: si cambiara en cada repintado, su tiempo volvería a empezar. */
  const cerrarAviso = useCallback(
    () => setAviso((a) => (a?.n === numeroAviso ? null : a)),
    [numeroAviso],
  );
  const { carga, vigilado, camino, deMemoria, ir, releer, releerUnos, vueltas } = useCargaMs(
    deLaPagina,
    avisar,
    alReleer,
  );
  const { hoy, zona, vista, dia } = carga;
  const avisarFijo = (texto: string, revisar?: () => void, deQuien?: string) =>
    setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1, deshacer: false, fijo: true, revisar, deQuien }));
  /** Lo que se ve: lo leído con lo que se está guardando ya en su lugar. */
  const { lectura, cola, acomodar, tarjetaDeCola, correr, guardando } = useAdelantos({
    lectura: carga.lectura,
    cola: carga.cola,
    releer,
    alFallarCola: (r, revisar) => {
      if (seQueda(r)) avisarFijo(r.mensaje, r.pista === SIN_SABER ? revisar : undefined);
      else avisar(r.mensaje);
    },
  });
  // Al Mes se entra al tocarlo; sus días llegan enseguida.
  const vistaYa = camino?.vista === "mes" ? "mes" : vista;
  const [senalHoy, setSenalHoy] = useState(0);
  const turnos = useMemo(
    () => (lectura ? mapaTurnos(lectura) : new Map<string, DatosTurnoMs>()),
    [lectura],
  );
  const puede = !!lectura?.puedeProgramar;

  // La que llega de «Programar» del censo o de Solicitudes (?programar=): tomada.
  const tomadaAlLlegar = (): TomadaMs | null => {
    if (!programarInicial) return null;
    const { piso, externa, suspendidas } = deLaPagina.cola;
    const i = [...piso, ...externa, ...suspendidas].find((x) => esLaQueLlega(x, programarInicial));
    // Si algo la detiene no se toma: la cola se abre para decir por qué.
    return i && !porQueNoSeToma(i)
      ? {
          tipo: "cola",
          item: i,
          duracionMin: i.duracionMin ?? i.duracionSugeridaMin,
          completo: false,
        }
      : null;
  };
  const [tomada, setTomada] = useState(tomadaAlLlegar);
  const [hoja, setHoja] = useState<HojaMs | null>(null);
  const [pasos, setPila] = useState<PasoDeshacer[]>([]);
  const pila = pasosQueSePueden(pasos, hoy, !!aviso?.deshacer);
  const [ocupado, setOcupado] = useState(false);
  /** Lo que se mandó y no se supo si quedó. */
  const dudas = useRef(new Set<string>());
  const [confirmar, setConfirmar] = useState<Confirmar | null>(null);
  const { guardarCodigo, tarjeta: tarjetaDeChoque } = useGuardarCodigo(carga.zona);
  const { sinPisar, tarjeta: tarjetaDeLugar } = useSinPisar(carga.zona);
  const [pedirCodigo, setPedirCodigo] = useState<PedirCodigoMs | null>(null);
  const [cajon, setCajon] = useState(() => !!programarInicial && !tomada);
  const [reabrir, setReabrir] = useState(false);
  // Mantiene la dirección propia: `?programar=` se quita al llegar (MiServicioConectado).
  useDireccionPropia();
  const pestanaAlLlegar = (): PestanaCola => {
    const id = programarInicial;
    if (id && deLaPagina.cola.externa.some((i) => esLaQueLlega(i, id))) return "externa";
    if (id && deLaPagina.cola.suspendidas.some((i) => esLaQueLlega(i, id))) return "suspendidas";
    return "piso";
  };
  const [pestana, setPestana] = useState(pestanaAlLlegar);
  const [llegadaVista, setLlegadaVista] = useState(llegada);
  if (llegada !== llegadaVista) {
    setLlegadaVista(llegada);
    const nueva = tomadaAlLlegar();
    setTomada(nueva);
    setReabrir(false);
    setCajon(!!programarInicial && !nueva);
    setPestana(pestanaAlLlegar());
    setHoja(null);
    setConfirmar(null);
    setPedirCodigo(null);
  }
  /** La llegada de ahora, para lo que se quedó a medias con la anterior: ya no sigue. */
  const llegadaDeAhora = useRef(llegada);
  /** Contestan «no» a lo que se estaba preguntando. */
  const dejarPregunta = useRef<(() => void)[]>([]);
  useLayoutEffect(() => {
    if (llegadaDeAhora.current === llegada) return;
    llegadaDeAhora.current = llegada;
    for (const dejar of dejarPregunta.current.splice(0)) dejar();
  }, [llegada]);
  useAlSoltarLlegada(
    programarInicial,
    tomada?.tipo === "cola"
      ? programarInicial && esLaQueLlega(tomada.item, programarInicial)
        ? programarInicial
        : tomada.item.ref.id
      : null,
    alSoltarLlegada,
  );
  const [arrastre, setArrastre] = useState<{
    origen: OrigenArrastreMs;
    destinos: Map<string, Destino>;
    completo: Map<string, Destino>;
    fantasma: { titulo: string; sub: string };
  } | null>(null);
  const copia = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [prefPanel, ponerPrefPanel] = usePreferencia(PREF_PANEL_MS);
  const modo: ModoPanel =
    prefPanel === "fijo" || prefPanel === "tira"
      ? prefPanel
      : ancho >= ANCHO_FIJO
        ? "fijo"
        : "tira";
  const encima = modo !== "fijo" && cajon;

  const refrescar = useCallback(() => void releer(), [releer]);
  const releerPantalla = useReleerPantalla();
  const [ordenes, setOrdenes] = useState(ORDENES_INICIALES);
  const preguntar = (c: Omit<Confirmar, "resolver">) =>
    new Promise<boolean>((resolver) => {
      dejarPregunta.current = [() => resolver(false)];
      setConfirmar({ ...c, resolver });
    });
  const capturarCodigo = (
    item: PedirCodigoMs["item"],
    falta: FaltaCodigo,
    inicial?: CapturaCodigos,
    ahora?: CodigosDejados,
  ) =>
    new Promise<CapturaCodigos | null>((resolver) => {
      dejarPregunta.current = [() => resolver(null)];
      setPedirCodigo({ item, falta, inicial, ahora, resolver });
    });

  const todas = useMemo(() => (lectura ? cirugiasDeLectura(lectura) : []), [lectura]);
  const cirugiaDe = useCallback(
    (id: string) => todas.find((c) => c.programacionId === id) ?? null,
    [todas],
  );
  const itemDe = useCallback(
    (refId: string) =>
      [...cola.piso, ...cola.externa, ...cola.suspendidas].find((i) => i.ref.id === refId) ?? null,
    [cola],
  );

  /**
   * Guarda el código de una cirugía sin él; si la base pide también el diagnóstico, lo captura. Si otra persona ya lo
   * puso: al dejar el suyo se sigue con ese; al cerrar la tarjeta, vuelve la hoja con lo escrito.
   */
  const ponerCodigo = async (
    cirugiaId: string,
    item: PedirCodigoMs["item"],
    faltaba: FaltaCodigo,
    captura: CapturaCodigos,
    llegoOtra: () => boolean,
  ): Promise<string | null> => {
    let falta = faltaba;
    let c = captura;
    for (;;) {
      const r = await guardarCodigo({
        de: cirugiaId,
        falta,
        codigos: c,
        descripcion: item.paciente.nombre ?? item.paciente.iniciales,
        completar: (d) => completarCodigoAccion(cirugiaId, d).catch(fallaDeAccionCallada),
        alDejar: (d) => {
          falta = { ...falta, [d.dato]: false };
        },
      });
      if (r.fin === "listo") return null;
      if (r.fin === "no_se_sabe") return CORTE_AL_PONER_CODIGO;
      const faltaDiagnostico =
        r.fin === "error" && !falta.diagnostico && /diagn[oó]stico/i.test(r.mensaje);
      // Ya llegó otra de «Programar»: de esta no se pregunta nada más.
      if (llegoOtra()) {
        refrescar();
        return r.fin === "error" && !faltaDiagnostico ? r.mensaje : "Sin código";
      }
      if (r.fin === "cerro") {
        const otra = await capturarCodigo(item, falta, c, r.ahora);
        if (!otra) {
          refrescar();
          return "Sin código";
        }
        c = otra;
        continue;
      }
      if (!faltaDiagnostico) return r.mensaje;
      const mas = await capturarCodigo(item, { operacion: false, diagnostico: true });
      if (!mas) return "Sin código";
      c = { ...c, diagnostico: mas.diagnostico };
      falta = { ...falta, diagnostico: true };
    }
  };

  const ejecutar = async (
    op0: OpMs,
    opciones: OpcionesEjecutarMs = {},
  ): Promise<ResultadoMs<object>> => {
    let op = op0;
    // Si a medio preguntar llega otra de «Programar», esta ya no se programa.
    const suya = llegadaDeAhora.current;
    const llegoOtra = () => suya !== llegadaDeAhora.current;
    const paciente =
      op.op === "programar"
        ? (op.item ?? itemDe(op.ref.id))?.paciente
        : "programacionId" in op
          ? cirugiaDe(op.programacionId)?.paciente
          : undefined;
    const deQuien = paciente && (paciente.nombre ?? paciente.iniciales);
    // El código que falta se pide en el mismo paso (1138). A una que ya es cirugía (suspendida o de
    // consulta externa) se le guarda antes de darle lugar; a la de Piso lo guarda programar.
    if (op.op === "programar" && op.item?.sinCodigo && !op.codigos && !opciones.soloRevisar) {
      const falta = {
        operacion: op.ref.tipo === "estancia" || !op.item.codigo,
        diagnostico: op.ref.tipo === "cirugia" && !!op.item.codigo,
      };
      const captura = await capturarCodigo(op.item, falta);
      if (!captura) return { ok: false, mensaje: "Sin código", codigo: null };
      if (op.ref.tipo === "cirugia") {
        const fallo = await ponerCodigo(op.ref.id, op.item, falta, captura, llegoOtra);
        if (fallo) {
          if (fallo === CORTE_AL_PONER_CODIGO) avisarFijo(fallo, undefined, deQuien);
          else if (fallo !== "Sin código" || !llegoOtra()) avisar(fallo, false, deQuien);
          return { ok: false, mensaje: fallo, codigo: null };
        }
      } else op = { ...op, codigos: codigosMs(falta, captura) };
      if (llegoOtra()) {
        refrescar();
        return { ok: false, mensaje: "Sin programar", codigo: null };
      }
    }
    const lanzar = (
      o: OpMs,
      /** La versión de ahora de una que esperó su turno (`useAdelantos`). */
      version: (id: string, vista?: number) => number | undefined,
      v: ConVisto,
    ): Promise<ResultadoMs<object>> => {
      switch (o.op) {
        case "programar":
          return o.suspendida || o.item?.cola === "suspendidas"
            ? reprogramarMsAccion({
                cirugiaId: o.ref.id,
                lugar: o.lugar,
                duracionMin: o.duracionMin,
                sinProtocolo: o.sinProtocolo,
                festivoOk: o.festivoOk,
                ...v,
              }).catch(sinRespuesta)
            : programarMsAccion({
                ref: o.ref,
                lugar: o.lugar,
                duracionMin: o.duracionMin,
                sinProtocolo: o.sinProtocolo,
                festivoOk: o.festivoOk,
                codigos: o.codigos,
                deshacer: o.deshacer,
                ...v,
              }).catch(sinRespuesta);
        case "mover":
          return moverMsAccion({
            programacionId: o.programacionId,
            version: version(o.programacionId, o.version),
            lugar: o.lugar,
            festivoOk: o.festivoOk,
            deshacer: o.deshacer,
            ...v,
          }).catch(sinRespuesta);
        case "ordenarTurno":
          return ordenarTurnoMsAccion({
            salaId: o.salaId,
            fecha: o.fecha,
            turno: o.turno,
            orden: o.orden,
            arrastrada: o.arrastrada,
            espacios: o.espacios,
            ...v,
            versiones:
              o.versiones &&
              Object.fromEntries(
                Object.entries(o.versiones).map(([id, v]) => [id, version(id, v) ?? v]),
              ),
          }).catch(sinRespuesta);
        case "desprogramar":
          return desprogramarMsAccion({
            programacionId: o.programacionId,
            version: version(o.programacionId, o.version),
            deshacer: o.deshacer,
            ...v,
          }).catch(sinRespuesta);
        case "duracion":
          return cambiarDuracionMsAccion({
            programacionId: o.programacionId,
            version: version(o.programacionId, o.version),
            duracionMin: o.duracionMin,
            ...v,
          }).catch(sinRespuesta);
        case "recuperar":
          return recuperarMsAccion({ prestamoId: o.prestamoId, ...v }).catch(sinRespuesta);
        case "prestar":
          return prestarMsAccion({
            salaId: o.salaId,
            fecha: o.fecha,
            turno: o.turno,
            espacio: o.espacio,
            completo: o.completo,
            ...v,
          }).catch(sinRespuesta);
      }
    };
    const colocada = op.op === "mover" ? cirugiaDe(op.programacionId) : null;
    const deLaCola = op.op === "programar" ? (op.item ?? itemDe(op.ref.id)) : null;
    const adelanto =
      opciones.soloRevisar || !lectura
        ? null
        : op.op === "mover" && colocada
          ? adelantoDeMover(crypto.randomUUID(), colocada, op.lugar)
          : op.op === "programar" && deLaCola
            ? adelantoDeProgramar(
                crypto.randomUUID(),
                deLaCola,
                op.lugar,
                op.duracionMin,
                lectura.servicio.id,
              )
            : null;
    let cancelada = false;
    const loVisto: LoVisto = {};
    const quien = {
      lectura,
      nombre: deQuien,
      deshaciendo: !!opciones.deshaciendo,
      visto: loVisto,
    };
    const r: ConDejo<ResultadoMs<object>> = await correr(adelanto, async (version) => {
      const intentar = async (o: OpMs): Promise<ResultadoMs<object>> => {
        setOcupado(true);
        try {
          return await sinPisar(o, quien, (v) =>
            conComprobacion({
              op: o,
              lanzar: () =>
                lanzar(
                  o,
                  (id, vista) => {
                    const c = vista === undefined ? null : cirugiaDe(id);
                    return c && vista !== undefined ? version({ ...c, version: vista }) : vista;
                  },
                  v,
                ),
              antes: carga.lectura,
              pista: opciones.deshaciendo && pistaDePaso(opciones.deshaciendo),
              dudas: dudas.current,
              soloRevisar: opciones.soloRevisar,
              alRevisar: () => avisarFijo(REVISANDO, undefined, deQuien),
            }),
          );
        } finally {
          setOcupado(false);
        }
      };
      let x = await intentar(op);
      // Confirmaciones de la base: festivo, Piso sin protocolo o labs alterados, código.
      for (let vuelta = 0; !x.ok && vuelta < 3 && !llegoOtra(); vuelta++) {
        if (x.codigo === "festivo" && (op.op === "programar" || op.op === "mover")) {
          const si = await preguntar({
            titulo: "Día festivo",
            mensaje: deQuien ? `${deQuien}. ${x.mensaje}` : x.mensaje,
            boton: "Programar así",
          });
          if (!si) {
            cancelada = true;
            return x;
          }
          op = { ...op, festivoOk: true };
        } else if (
          (x.codigo === "sin_protocolo" || x.codigo === "labs_alterados") &&
          op.op === "programar"
        ) {
          const si = await preguntar({
            titulo:
              x.codigo === "sin_protocolo" ? "Sin protocolo completo" : "Laboratorios alterados",
            mensaje: deQuien ? `${deQuien}. ${x.mensaje}` : x.mensaje,
            boton: "Programar de todos modos",
          });
          if (!si) {
            cancelada = true;
            return x;
          }
          op = { ...op, sinProtocolo: true };
        } else if (
          (x.codigo === "procedimiento" || x.codigo === "diagnostico") &&
          op.op === "programar"
        ) {
          const codigos = await capturarCodigo(
            op.item ?? {
              paciente: { nombre: null, iniciales: "", edad: null, nss: null },
              complemento: "",
            },
            {
              operacion: x.codigo === "procedimiento",
              diagnostico: x.codigo === "diagnostico",
            },
          );
          if (!codigos) {
            cancelada = true;
            return x;
          }
          op = { ...op, codigos: { ...op.codigos, ...codigos } };
        } else break;
        x = await intentar(op);
      }
      return x;
    });
    if (cancelada) return r;
    // La tarjeta ya dijo qué hay y quién la cambió.
    if (!r.ok && r.choque) return r;
    const { deshaciendo } = opciones;
    if (!r.ok && seQueda(r)) {
      const sinSaber = r.pista === SIN_SABER;
      avisarFijo(
        r.mensaje,
        sinSaber ? () => void ejecutar(op, { ...opciones, soloRevisar: true }) : undefined,
        deQuien,
      );
      if (r.pista === NO_QUEDO && deshaciendo) setPila((p) => apilar(p, deshaciendo));
      return r;
    }
    if (!r.ok) {
      const motivo =
        deshaciendo && (r.codigo === "ocupado" || r.codigo === "no_cabe")
          ? "Ya no se puede deshacer: ese lugar se ocupó"
          : porQueNoQuedo(r);
      // La que ya se veía en su lugar regresó: el motivo se queda hasta que se lea.
      if (adelanto) avisarFijo(motivo, undefined, deQuien);
      else avisar(motivo, false, deQuien);
      return r;
    }
    // La lista de urgencias viene con la página: solo si se tocó una de ellas.
    const tocada =
      "programacionId" in op
        ? cirugiaDe(op.programacionId)?.cirugiaId
        : op.op === "programar"
          ? op.ref.id
          : null;
    const { urgencias: hoyUrgen = [], sinCerrar = [] } = carga.urgencias ?? {};
    if (tocada && [...hoyUrgen, ...sinCerrar].some((u) => u.cirugiaId === tocada)) releerPantalla();
    const hecho: PasoDeshacer | undefined =
      opciones.deshacer ??
      (op.op === "programar"
        ? {
            tipo: "programar",
            programacionId: "",
            ref: op.ref,
            lugar: op.lugar,
            duracionMin: op.duracionMin,
          }
        : undefined);
    // Lo que ese guardado reemplazó en la base; null si ya estaba así.
    const paso = hecho && completarPaso(hecho, r);
    if (paso && !deshaciendo) setPila((p) => apilar(p, paso));
    const nuevo = deshaciendo && idCreado(deshaciendo, r);
    if (nuevo) setPila((p) => cambiarIdEnPila(p, nuevo.viejo, nuevo.nuevo));
    const volvio =
      !deshaciendo && op.op === "desprogramar" && (r as { suspendida?: boolean }).suspendida;
    const exito = volvio ? opciones.exito?.replace("la cola", "«Suspendidas»") : opciones.exito;
    const textos = [exito, ...r.avisos].filter(Boolean) as string[];
    if (textos.length || (paso && !deshaciendo))
      avisar(textos.join(" · ") || "Listo", !!paso && !deshaciendo, deQuien);
    else setAviso((a) => (a?.texto === REVISANDO ? null : a));
    return r;
  };

  /** Un toque deshace uno: el segundo de un doble toque no sigue con el de antes. */
  const deshaciendoYa = useRef(false);
  const deshacerUltimo = async () => {
    const paso = pila[pila.length - 1];
    if (!paso || deshaciendoYa.current) return;
    deshaciendoYa.current = true;
    const inicio = Date.now();
    setPila((p) => p.filter((x) => x !== paso));
    const inv = inverso(paso);
    // Lo que se deshace ya se había confirmado (festivo).
    await ejecutar(
      inv.op === "programar"
        ? { ...inv, item: itemDe(inv.ref.id) ?? undefined, festivoOk: true }
        : ({ ...inv, ...(inv.op === "mover" ? { festivoOk: true } : {}) } as OpMs),
      { deshaciendo: paso, exito: "Deshecho" },
    ).finally(() => trasElDobleToque(inicio).then(() => (deshaciendoYa.current = false)));
  };

  const lugarDeClave = (clave: string, completo = false): LugarMs => {
    const [salaId, fecha, turno, espacio] = clave.split("|");
    return {
      salaId,
      fecha,
      turno: turno as LugarMs["turno"],
      espacio: completo ? 1 : Number(espacio),
      completo,
    };
  };
  const lugarDe = (c: CirugiaMs): LugarMs | null =>
    c.turno
      ? {
          salaId: c.salaId,
          fecha: c.fecha,
          turno: c.turno,
          espacio: c.espacio ?? 1,
          completo: c.turnoCompleto,
        }
      : null;
  const nombreSala = (id: string) => lectura?.salas.find((s) => s.id === id)?.nombre ?? "Sala";

  /** Coloca lo tomado o lo arrastrado en un lugar (programar o mover). */
  const colocar = async (
    x:
      | { tipo: "cola"; item: ItemColaMs; duracionMin: number }
      | { tipo: "mover"; cirugia: CirugiaMs },
    lugar: LugarMs,
  ) => {
    const exito = `${nombreSala(lugar.salaId)} · ${fechaTitulo(lugar.fecha).split(" de ")[0]}`;
    if (x.tipo === "cola") {
      return ejecutar(
        {
          op: "programar",
          ref: x.item.ref,
          item: x.item,
          lugar,
          duracionMin: x.duracionMin,
        },
        { exito: `Programada · ${exito}` },
      );
    }
    const desde = lugarDe(x.cirugia);
    return ejecutar(
      {
        op: "mover",
        programacionId: x.cirugia.programacionId,
        version: x.cirugia.version,
        lugar,
      },
      {
        exito: `Movida · ${exito}`,
        deshacer: desde
          ? { tipo: "mover", programacionId: x.cirugia.programacionId, desde, hacia: lugar }
          : undefined,
      },
    );
  };

  // ── Tomar por toques ──
  const destinosTomada = useMemo(() => {
    if (!tomada || !lectura) return null;
    const excluir = tomada.tipo === "mover" ? tomada.cirugia.programacionId : undefined;
    return {
      espacio: destinosValidos(lectura, tomada.duracionMin, "espacio", excluir),
      completo: destinosValidos(lectura, tomada.duracionMin, "completo", excluir),
    };
  }, [tomada, lectura]);

  const soltarTomada = useCallback(() => {
    setTomada(null);
    if (reabrir) setCajon(true);
    setReabrir(false);
  }, [reabrir]);

  const tocarLibre = (t: DatosTurnoMs, espacio: number) => {
    if (!lectura) return;
    const lugar: LugarMs = { salaId: t.salaId, fecha: t.fecha, turno: t.turno, espacio };
    if (!tomada) {
      if (!puede) return;
      setHoja({ tipo: "elegir", turno: t, lugar });
      return;
    }
    const clave = claveDestino(t.salaId, t.fecha, t.turno, tomada.completo ? 1 : espacio);
    const d = (tomada.completo ? destinosTomada?.completo : destinosTomada?.espacio)?.get(clave);
    if (!d?.ok) {
      avisar(d && !d.ok ? d.motivo : "No se puede poner aquí");
      return;
    }
    const x = tomada;
    setTomada(null);
    setReabrir(false);
    void colocar(
      x.tipo === "mover"
        ? { tipo: "mover", cirugia: x.cirugia }
        : { tipo: "cola", item: x.item, duracionMin: x.duracionMin },
      { ...lugar, espacio: x.completo ? 1 : espacio, completo: x.completo },
    );
  };
  const tocarCompleto = (t: DatosTurnoMs) => {
    if (!tomada) return;
    const x = tomada;
    setTomada(null);
    setReabrir(false);
    void colocar(
      x.tipo === "mover"
        ? { tipo: "mover", cirugia: x.cirugia }
        : { tipo: "cola", item: x.item, duracionMin: x.duracionMin },
      { salaId: t.salaId, fecha: t.fecha, turno: t.turno, espacio: 1, completo: true },
    );
  };

  // ── Arrastre (S1b) ──
  const duracionDeOrigen = (o: OrigenArrastreMs) => {
    if (o.tipo === "cola") {
      const i = itemDe(o.refId);
      return i ? (i.duracionMin ?? i.duracionSugeridaMin) : null;
    }
    return cirugiaDe(o.programacionId)?.duracionMin ?? null;
  };
  const turnoDeChip = (id: string): DatosTurnoMs | null => {
    const c = cirugiaDe(id);
    if (!c?.turno) return null;
    return turnos.get(claveTurnoMs(c.salaId, c.fecha, c.turno)) ?? null;
  };
  const arrastreMs = useArrastreMs({
    habilitado: puede && !!lectura,
    copia,
    alIniciar: (o) => {
      if (!lectura) return;
      const dur = duracionDeOrigen(o) ?? lectura.reglas.tiempoSalaMin;
      const excluir = o.tipo === "chip" ? o.programacionId : undefined;
      let fantasma = { titulo: "", sub: "" };
      if (o.tipo === "cola") {
        const i = itemDe(o.refId);
        fantasma = {
          titulo: i?.paciente.nombre ?? i?.paciente.iniciales ?? "",
          sub: `${duracionCorta(dur)}${i?.complemento ? ` · ${i.complemento}` : ""}`,
        };
      } else {
        const c = cirugiaDe(o.programacionId);
        fantasma = {
          titulo: c?.paciente.nombre ?? c?.paciente.iniciales ?? "",
          sub: `${duracionCorta(dur)}${c?.complemento ? ` · ${c.complemento}` : ""}`,
        };
      }
      setTomada(null);
      setArrastre({
        origen: o,
        destinos: destinosValidos(lectura, dur, "espacio", excluir),
        completo: destinosValidos(lectura, dur, "completo", excluir),
        fantasma,
      });
    },
    evaluar: (o, d) => evaluarSoltar(o, d),
    alSoltar: (o, d) => {
      void soltar(o, d);
    },
    alRechazar: (_o, e) => avisar(e.mensaje),
    alTerminar: () => setArrastre(null),
    alSalirDeCajon: () => {
      if (modo !== "fijo") setCajon(false);
    },
  });
  // El último arrastre calculado (lo lee `evaluar` sin esperar a que React pinte).
  const arrastreRef = useRef(arrastre);
  useEffect(() => {
    arrastreRef.current = arrastre;
  });

  function evaluarSoltar(
    o: OrigenArrastreMs,
    d: DestinoArrastreMs,
  ): { ok: boolean; mensaje: string } {
    const a = arrastreRef.current;
    if (!lectura) return { ok: false, mensaje: "" };
    const dur = duracionDeOrigen(o) ?? lectura.reglas.tiempoSalaMin;
    const excluir = o.tipo === "chip" ? o.programacionId : undefined;
    const mapa = (modo: "espacio" | "completo") =>
      a
        ? modo === "espacio"
          ? a.destinos
          : a.completo
        : destinosValidos(lectura, dur, modo, excluir);
    if (d.tipo === "cola") {
      const misma = o.tipo === "cola" && itemDe(o.refId)?.cola === d.cola;
      return { ok: misma, mensaje: misma ? "Acomodar aquí" : "Solo se acomoda en su cola" };
    }
    if (d.tipo === "orden") {
      if (o.tipo !== "chip") return { ok: false, mensaje: "Ese espacio ya está ocupado" };
      const t = turnoDeChip(o.programacionId);
      const k = t ? claveTurnoMs(t.salaId, t.fecha, t.turno) : "";
      if (!t || !d.clave.startsWith(`${k}|`))
        return { ok: false, mensaje: "Ese espacio ya está ocupado" };
      if (t.espacios.some((e) => e.cirugia?.guardando))
        return { ok: false, mensaje: "Se está guardando" };
      if (t.fecha < hoy) return { ok: false, mensaje: "Día pasado" };
      const orden = ordenTrasSoltar(t, o.programacionId, Number(d.clave.split("|")[3]));
      const horas = horasTrasOrden(
        t.horario,
        filasMs(t, lectura.reglas.tiempoSalaMin),
        lectura.reglas.espaciosPorTurno,
        orden,
      ).get(o.programacionId);
      return {
        ok: true,
        mensaje: horas
          ? `Reordenar · quedaría ${textoHoras(horas.inicio, horas.fin)}`
          : "Reordenar aquí",
      };
    }
    const x = mapa(d.tipo === "completo" ? "completo" : "espacio").get(d.clave);
    if (!x) return { ok: false, mensaje: "No se puede poner aquí" };
    if (!x.ok) return { ok: false, mensaje: x.motivo };
    return { ok: true, mensaje: d.tipo === "completo" ? "Turno completo" : "Cabe aquí" };
  }

  async function soltar(o: OrigenArrastreMs, d: DestinoArrastreMs) {
    if (!lectura) return;
    if (d.tipo === "cola") {
      if (o.tipo !== "cola") return;
      const ids = ordenarCola(cola[d.cola], ordenes[d.cola]).map((i) => i.ref.id);
      setOrdenes((x) => ({ ...x, [d.cola]: { modo: "sugerido" } }));
      acomodar(d.cola, reacomodar(ids, o.refId, d.refId, d.despues));
      return;
    }
    if (d.tipo === "orden" && o.tipo === "chip") {
      const t = turnoDeChip(o.programacionId);
      if (!t) return;
      const antes = t.espacios
        .filter((e) => e.cirugia && !e.prestamo)
        .sort((a, b) => a.espacio - b.espacio)
        .map((e) => e.cirugia!.programacionId);
      const orden = ordenTrasSoltar(t, o.programacionId, Number(d.clave.split("|")[3]));
      const versiones = Object.fromEntries(
        t.espacios
          .filter((e) => e.cirugia)
          .map((e) => [e.cirugia!.programacionId, e.cirugia!.version]),
      );
      await ejecutar(
        {
          op: "ordenarTurno",
          salaId: t.salaId,
          fecha: t.fecha,
          turno: t.turno,
          orden,
          arrastrada: o.programacionId,
          versiones,
        },
        {
          exito: "Turno reordenado",
          deshacer: {
            tipo: "ordenar",
            salaId: t.salaId,
            fecha: t.fecha,
            turno: t.turno,
            antes,
            despues: orden,
          },
        },
      );
      return;
    }
    const lugar = lugarDeClave(d.clave, d.tipo === "completo");
    if (o.tipo === "cola") {
      const i = itemDe(o.refId);
      if (!i) return;
      await colocar(
        { tipo: "cola", item: i, duracionMin: i.duracionMin ?? i.duracionSugeridaMin },
        lugar,
      );
    } else {
      const c = cirugiaDe(o.programacionId);
      if (c) await colocar({ tipo: "mover", cirugia: c }, lugar);
    }
  }

  // ── Navegación ──
  // Lo siguiente sale de a dónde se va: dos toques seguidos avanzan dos.
  const desde = camino ?? { vista, dia };
  const irAVista = (v: VistaMs, fecha?: string) => ir({ vista: v, dia: fecha ?? desde.dia });
  const irADia = (f: string) => irAVista("dia", f);
  const moverPeriodo = (s: -1 | 1) =>
    irAVista(
      desde.vista,
      desde.vista === "mes"
        ? sumarMeses(inicioDeMes(desde.dia), s)
        : desde.vista === "dia"
          ? sumarDias(desde.dia, s)
          : sumarDias(lunesDe(desde.dia), 7 * s),
    );
  const irHoy = () => {
    setSenalHoy((n) => n + 1);
    irAVista(vista, diaSemana(hoy) === 0 && vista === "semana" ? sumarDias(hoy, 1) : hoy);
  };

  // Esc suelta lo tomado; si no, cierra el cajón.
  useEffect(() => {
    if (!tomada && !encima) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (document.body.hasAttribute("data-ms-arrastrando")) return;
      if (tomada) soltarTomada();
      else setCajon(false);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [tomada, encima, soltarTomada]);

  // Disparadores ocultos de las hojas de imprimir de mañana (los abre el menú).
  const manana = sumarDias(hoy, 1);
  const hojaDiaRef = useRef<HTMLButtonElement>(null);
  const hojasQxRef = useRef<HTMLButtonElement>(null);
  const [leyenda, setLeyenda] = useState(false);
  const imprimir = (boton: HTMLButtonElement | null) => {
    if (guardando) avisar("Se está guardando un cambio. Imprime en un momento.");
    else if (deMemoria) avisar("Se está actualizando. Imprime en un momento.");
    else boton?.click();
  };

  const contexto: ContextoMiServicio = {
    lectura,
    cola,
    carga,
    vista,
    dia,
    hoy,
    zona,
    turnos,
    puede,
    tomada,
    hoja,
    pilaDeshacer: pila,
    ocupado,
    guardando: guardando || deMemoria,
    destinos: arrastre?.destinos ?? destinosTomada?.espacio ?? null,
    destinosCompleto: arrastre?.completo ?? destinosTomada?.completo ?? null,
    arrastrando: arrastreMs.activo,
    tomar: (x) => {
      setTomada(x);
      if (x) {
        setHoja(null);
        if (encima) {
          setCajon(false);
          setReabrir(true);
        }
        if (desde.vista === "mes") irAVista("semana");
      }
    },
    abrir: (h) => {
      // La que se está guardando aún no tiene ficha; un aviso que se queda no se tapa con esto.
      if (h?.tipo === "ficha" && cirugiaDe(h.programacionId)?.guardando)
        setAviso((a) => (a?.fijo ? a : { texto: SE_GUARDA, n: (a?.n ?? 0) + 1, deshacer: false }));
      else setHoja(h);
    },
    ejecutar,
    deshacerUltimo,
    avisar,
    refrescar,
    irADia,
    irAVista,
    tocarLibre,
    tocarCompleto,
    cirugiaDe,
  };

  if (!lectura)
    return (
      <div className="mesa ms" data-ms="tablero" data-ms-vacio="">
        <p className="mesa-calma">Todavía no hay salas que mostrar.</p>
      </div>
    );

  const ultimo = pila[pila.length - 1];
  const textoDeshacer = !ultimo
    ? ""
    : ultimo.tipo === "programar"
      ? "programar"
      : ultimo.tipo === "desprogramar"
        ? "quitar la fecha"
        : ultimo.tipo === "ordenar"
          ? "reordenar"
          : ultimo.tipo;
  const periodo =
    vistaYa === "mes"
      ? tituloDelMes(inicioDeMes(dia))
      : vistaYa === "dia"
        ? fechaTitulo(dia)
        : rangoSemana(lectura.dias[0], lectura.dias[6]);
  const salasTexto = lectura.salas.map((s) => s.nombre).join(", ");
  const ayuda = lectura.salas.length
    ? `Solo las salas propias de ${lectura.servicio.abreviatura} (${salasTexto}). Aquí se programa directo: toca un «+» o arrastra desde «Por programar». Lo tuyo en salas de la colegiada va abajo, en lectura.`
    : `${lectura.servicio.abreviatura} no tiene salas propias: lo tuyo se aparta en la mesa de la colegiada.`;
  const menu: ElementoMenu[] = [
    { etiqueta: "Ver hoy", icono: "calendario", alElegir: () => irAVista("dia", hoy) },
    { etiqueta: "Ver mañana", icono: "calendario", alElegir: () => irAVista("dia", manana) },
    "separador",
    { etiqueta: "Hoja del día", icono: "documento", alElegir: () => imprimir(hojaDiaRef.current) },
    ...(puede
      ? ([
          {
            etiqueta: "Hojas quirúrgicas",
            icono: "imprimir",
            alElegir: () => imprimir(hojasQxRef.current),
          },
        ] satisfies ElementoMenu[])
      : []),
    {
      etiqueta: "Programaciones anteriores",
      icono: "reloj",
      alElegir: () => router.push(RUTA_ANTERIORES),
    },
    "separador",
    ...(solicitaExterna
      ? ([
          {
            etiqueta: "Solicitar cirugía",
            icono: "mas",
            alElegir: () => router.push(RUTA_SOLICITAR_EXTERNA),
          },
          {
            etiqueta: "Mis solicitudes",
            icono: "lista",
            alElegir: () => router.push(RUTA_MIS_SOLICITUDES),
          },
        ] satisfies ElementoMenu[])
      : []),
    {
      etiqueta: "Mesa de la colegiada",
      icono: "cuadricula",
      alElegir: () => router.push(RUTA_QUIROFANO_COLEGIADA),
    },
    "separador",
    { etiqueta: "Qué significa cada color", icono: "info", alElegir: () => setLeyenda(true) },
  ];

  let cuerpo: ReactNode;
  if (vistaYa === "dia") cuerpo = <VistaDiaMs />;
  else if (vistaYa === "mes")
    cuerpo = <VistaMesMs mes={carga.mes} cargando={!!camino} alReintentar={refrescar} />;
  else if (!lectura.salas.length)
    cuerpo = (
      <div className="ms-vacio" data-ms-sin-salas="">
        <p>
          <b>Tu servicio no tiene salas propias.</b> Lo tuyo se aparta en la mesa de la colegiada.
        </p>
        <Boton tamano="compacto" onClick={() => router.push(RUTA_QUIROFANO_COLEGIADA)}>
          Ver la mesa
        </Boton>
      </div>
    );
  else cuerpo = <VistaSemanaMs senalHoy={senalHoy} />;

  const controles =
    modo === "fijo" ? (
      <button
        type="button"
        className="mesa-ib"
        data-chico
        onClick={() => {
          ponerPrefPanel("tira");
          setCajon(false);
        }}
        aria-label="Plegar el panel"
        data-mesa-pista="Plegar: más espacio para el calendario"
        data-ms-plegar=""
      >
        <Icono nombre="barra-lateral" tamano={18} />
      </button>
    ) : (
      <>
        {modo === "tira" ? (
          <button
            type="button"
            className="mesa-ib"
            data-chico
            onClick={() => {
              ponerPrefPanel("fijo");
              setCajon(false);
            }}
            aria-label="Fijar el panel"
            data-mesa-pista="Fijar «Por programar» a la izquierda"
            data-ms-fijar=""
          >
            <Icono nombre="barra-lateral" tamano={18} />
          </button>
        ) : null}
        <button
          type="button"
          className="mesa-ib"
          data-chico
          onClick={() => setCajon(false)}
          aria-label="Cerrar el panel"
          data-mesa-pista="Cerrar el panel"
        >
          <Icono nombre="cruz" tamano={17} />
        </button>
      </>
    );

  const hojaAbierta = (() => {
    if (!hoja) return null;
    if (hoja.tipo === "elegir") {
      const t =
        turnos.get(claveTurnoMs(hoja.turno.salaId, hoja.turno.fecha, hoja.turno.turno)) ??
        hoja.turno;
      return <HojaElegir turno={t} lugar={hoja.lugar} alCerrar={() => setHoja(null)} />;
    }
    if (hoja.tipo === "ficha") {
      const c = cirugiaDe(hoja.programacionId);
      return c && !c.guardando ? (
        <FichaMs key={c.programacionId} cirugia={c} alCerrar={() => setHoja(null)} />
      ) : null;
    }
    if (hoja.tipo === "prestado") {
      const k = lectura.turnos
        .flatMap((t) => t.espacios.map((e) => e.prestamo))
        .find((x) => x?.id === hoja.prestamoId);
      return k ? <FichaPrestado prestamo={k} alCerrar={() => setHoja(null)} /> : null;
    }
    return null;
  })();

  return (
    <ContextoMs.Provider value={contexto}>
      <div
        ref={raiz}
        className="mesa ms"
        data-ms="tablero"
        data-ms-vista={vistaYa}
        data-sosteniendo={tomada || arrastre ? "" : undefined}
        data-modo-panel={ancho > 0 ? modo : undefined}
        data-ms-escritorio=""
      >
        <BarraMiServicio
          inicio={inicioBarra}
          ayuda={ayuda}
          periodo={periodo}
          vista={vistaYa}
          alVista={(v) => irAVista(v)}
          alMover={moverPeriodo}
          alHoy={irHoy}
          pastillas={
            <>
              <AvisoJuntaMs fase={lectura.faseJunta} />
              {urgencias(carga.urgencias)}
              <PendientesMs avisos={carga} zona={zona} alGuardar={refrescar} />
            </>
          }
          guardando={ocupado || guardando}
          puedeDeshacer={!!ultimo && !ocupado && !guardando}
          textoDeshacer={textoDeshacer}
          alDeshacer={() => void deshacerUltimo()}
          menu={menu}
          rutaAjustes={rutaAjustes}
          rutaCirugias={lectura.puedeProgramar ? enlaceCirugias(lunesDe(dia)) : null}
        />
        <FranjaLiberar
          inicial={oficial}
          rutaMesa={RUTA_QUIROFANO_COLEGIADA}
          conNombre
          clave={vueltas}
          quieto={!!arrastre}
        />
        <div className="mesa-cuerpo" data-izq data-modo={modo}>
          <ColaMs
            modo={modo}
            abierto={cajon}
            pestana={pestana}
            alPestana={setPestana}
            alAbrir={setCajon}
            controles={controles}
            ordenes={ordenes}
            alOrdenes={setOrdenes}
            alSugerido={(p) => acomodar(p, [])}
          />
          <section className="mesa-cen" aria-label="Calendario">
            {tomada ? (
              <BandaTomada
                tomada={tomada}
                n={lectura.reglas.espaciosPorTurno}
                alSoltar={soltarTomada}
                alCambiar={setTomada}
                alRetirada={() => {
                  soltarTomada();
                  refrescar();
                }}
              />
            ) : null}
            <div
              className="mesa-lienzo mesa-scroll ms-lienzo"
              data-ms-lienzo=""
              data-ms-desplaza=""
              data-vista={vistaYa}
              aria-busy={(!!camino && !deMemoria) || undefined}
              data-ms-leyendo={deMemoria ? "" : undefined}
              onScroll={mostrarBarra}
              onPointerMove={barraAlAcercarse}
            >
              {cuerpo}
            </div>
          </section>
          {encima ? (
            <div
              className="mesa-velo"
              data-modo={modo}
              data-capa-encima
              aria-hidden="true"
              onClick={() => setCajon(false)}
            />
          ) : null}
        </div>
        <span hidden>
          <HojaDelDiaMs
            fecha={manana}
            disparador={<button ref={hojaDiaRef} type="button" tabIndex={-1} aria-hidden="true" />}
          />
          <HojasQuirurgicasMs
            fecha={manana}
            disparador={<button ref={hojasQxRef} type="button" tabIndex={-1} aria-hidden="true" />}
          />
        </span>
        {hojaAbierta}
        {deMemoria ? <DeMemoriaMs /> : null}
        {enVivo?.({ ...vigilado, releerUnos })}
        {leyenda ? <Leyenda alCerrar={() => setLeyenda(false)} /> : null}
        <Alerta
          abierto={!!confirmar}
          alCerrar={() => {
            confirmar?.resolver(false);
            setConfirmar(null);
          }}
          icono="atencion"
          tonoIcono="naranja"
          titulo={confirmar?.titulo ?? ""}
          mensaje={confirmar?.mensaje}
          acciones={[
            {
              etiqueta: "Cancelar",
              estilo: "cancelar",
              alElegir: () => {
                confirmar?.resolver(false);
                setConfirmar(null);
              },
            },
            {
              etiqueta: confirmar?.boton ?? "Sí",
              alElegir: () => {
                confirmar?.resolver(true);
                setConfirmar(null);
              },
            },
          ]}
        />
        {tarjetaDeChoque}
        {tarjetaDeCola}
        {tarjetaDeLugar}
        {pedirCodigo ? (
          <HojaCodigo
            pedir={pedirCodigo}
            alTerminar={(v) => {
              pedirCodigo.resolver(v);
              setPedirCodigo(null);
            }}
          />
        ) : null}
        <CapaArrastre
          ref={copia}
          titulo={arrastre?.fantasma.titulo ?? ""}
          sub={arrastre?.fantasma.sub ?? ""}
        />
        <Notificacion
          key={aviso?.n ?? 0}
          visible={!!aviso}
          alCerrar={cerrarAviso}
          titulo={aviso?.texto ?? ""}
          deQuien={aviso?.deQuien}
          icono="info"
          duracion={aviso?.fijo ? 0 : duracionDeAviso(aviso?.deshacer ? 5000 : 3200, aviso?.texto)}
          posicion="pantalla"
          accion={
            aviso?.deshacer
              ? {
                  etiqueta: "Deshacer",
                  alElegir: () => {
                    setAviso(null);
                    void deshacerUltimo();
                  },
                }
              : aviso?.revisar
                ? { etiqueta: "Revisar", alElegir: aviso.revisar }
                : undefined
          }
        />
        <Pistas />
      </div>
    </ContextoMs.Provider>
  );
}

/** «Toca un lugar»: lo tomado, con su tiempo de sala − / + y «Turno completo». */
function BandaTomada({
  tomada,
  n,
  alSoltar,
  alCambiar,
  alRetirada,
}: {
  tomada: TomadaMs;
  n: number;
  alSoltar(): void;
  alCambiar(t: TomadaMs): void;
  alRetirada(): void;
}) {
  const nombre =
    tomada.tipo === "mover"
      ? (tomada.cirugia.paciente.nombre ?? tomada.cirugia.paciente.iniciales)
      : (tomada.item.paciente.nombre ?? tomada.item.paciente.iniciales);
  return (
    <div className="mesa-banda" data-ms-banda="tomada" role="status">
      <Icono nombre="asa" tamano={18} />
      <span className="mesa-banda-t">
        {tomada.tipo === "mover" ? "Toca a dónde la mueves" : "Toca un lugar"} · <b>{nombre}</b>
        {tomada.completo ? " · solo turnos vacíos" : ""}
      </span>
      <ControlTiempoSala
        duracion={tomada.duracionMin}
        alDuracion={
          tomada.tipo === "mover" ? undefined : (v) => alCambiar({ ...tomada, duracionMin: v })
        }
        completo={tomada.completo}
        alCompleto={(v) => alCambiar({ ...tomada, completo: v })}
        n={n}
      />
      {tomada.tipo !== "mover" ? <RetirarMs item={tomada.item} alHecho={alRetirada} /> : null}
      <Boton tamano="compacto" variante="gris" onClick={alSoltar}>
        Cancelar
      </Boton>
    </div>
  );
}

/** El código que falta, pedido en el mismo paso de programar (1138). */
function HojaCodigo({
  pedir,
  alTerminar,
}: {
  pedir: PedirCodigoMs;
  alTerminar(v: CapturaCodigos | null): void;
}) {
  const [valor, setValor] = useState<CapturaCodigos>(pedir.inicial ?? CAPTURA_VACIA);
  const falta = faltaParaProgramar(pedir.falta, valor);
  return (
    <Modal
      abierto
      alCerrar={() => alTerminar(null)}
      titulo="Falta el código"
      descripcion={`${pedir.item.paciente.nombre ?? pedir.item.paciente.iniciales}${pedir.item.complemento ? ` · ${pedir.item.complemento}` : ""}`}
      acciones={
        <div className="ms-ficha-acc">
          <Boton variante="gris" onClick={() => alTerminar(null)}>
            Cancelar
          </Boton>
          <Boton disabled={!!falta} onClick={() => alTerminar(valor)} data-ms-guardar-codigo="">
            Programar
          </Boton>
        </div>
      }
    >
      <div className="qx ms-hoja flex flex-col gap-2" data-ms-hoja="codigo">
        <p className="mesa-nota">El código es obligatorio: elígelo con su complemento.</p>
        <PedirCodigo
          falta={pedir.falta}
          ahora={pedir.ahora}
          textoOperacion={pedir.item.complemento}
          textoDiagnostico=""
          valor={valor}
          alCambiar={setValor}
          alCompletar
        />
        {falta ? <p className="mx-1 text-pie text-texto-secundario">{falta}</p> : null}
      </div>
    </Modal>
  );
}

/** «Qué significa cada color». */
function Leyenda({ alCerrar }: { alCerrar(): void }) {
  const fila = (estado: string, texto: string) => (
    <div className="mesa-ley-f">
      <span className="ms-chip ms-ley-m" data-estado={estado} aria-hidden="true">
        <span className="ms-chip-h">08:00</span>
      </span>
      <span>{texto}</span>
    </div>
  );
  return (
    <Modal abierto alCerrar={alCerrar} titulo="Qué significa cada color" tamano="chico">
      <div className="mesa-hoja mesa-ley" data-ms-hoja="leyenda">
        {fila("programada", "Programada")}
        {fila("operada", "Operada (con ✓)")}
        {fila("suspendida", "Suspendida: atenuada debajo de su turno")}
        {fila("cancelada", "Cancelada: tachada debajo de su turno")}
        <div className="mesa-ley-f">
          <span className="ms-bl ms-ley-m" data-libre aria-hidden="true">
            <Icono nombre="mas" tamano={15} />
          </span>
          <span>Libre: tócalo para programar</span>
        </div>
        <div className="mesa-ley-f">
          <span className="ms-bl ms-ley-m" data-sin aria-hidden="true">
            Sin turno
          </span>
          <span>La sala no abre ese turno (o está cerrada)</span>
        </div>
        <p className="mesa-nota">
          Triángulo naranja: protocolo incompleto (avisa, no bloquea en tu sala). Reloj: hora puesta
          antes de los espacios.
        </p>
      </div>
    </Modal>
  );
}
