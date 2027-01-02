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
import {
  Alerta,
  BurbujaIcono,
  ControlSegmentado,
  Icono,
  Menu,
  Modal,
  Notificacion,
  type ElementoMenu,
  useZona,
} from "@/componentes/ui";
import { duracionDeAviso } from "@/lib/dominio/quirofano/duracion-aviso";
import { RUTA_ANTERIORES } from "@/lib/dominio/quirofano/copias";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { EnlaceTransicion, useNavegar } from "@/componentes/ui/navegacion-transicion";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { paredEn } from "@/lib/dominio/fechas";
import type { FaltaCodigo } from "@/lib/dominio/quirofano/codigo-al-programar";
import {
  DIAS_SEMANA,
  diaSemana,
  lunesDe,
  mayuscula,
  sumarDias,
  sumarMeses,
} from "@/lib/dominio/quirofano/dia";
import { porReimprimir } from "@/lib/dominio/quirofano/publicacion";
import { textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import type { ItemCola, PacienteMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  apilar,
  pasosQueSePueden,
  completarPaso,
  cambiarIdEnPila,
  idCreado,
  inverso,
  type PasoDeshacer,
  type RefMs,
} from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import { destinosValidos, type Destino } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { pistaDePaso, type PistaMs } from "@/lib/dominio/quirofano/mi-servicio/comprobar";
import {
  adelantoDeMover,
  adelantoDeProgramar,
  type Adelanto,
} from "@/lib/dominio/quirofano/mi-servicio/adelanto";
import { ordenTrasSoltar } from "@/lib/dominio/quirofano/mi-servicio/reordenar";
import type {
  CirugiaMs,
  ItemColaMs,
  LugarMs,
  DiaMesMs,
  PrestamoMs,
  ResultadoMs,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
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
import { CapturaCodigo } from "../../mesa/CapturaCodigo";
import { BotonTurnoCompleto, PasoDuracion } from "../../mesa/TiempoDeSala";
import {
  conComprobacion,
  NO_QUEDO,
  REVISANDO,
  SE_GUARDA,
  seQueda,
  SIN_SABER,
  sinRespuesta,
} from "../conComprobacion";
import { CambiosDelDiaMs } from "../DiaPublicacion";
import { FichaPrestado } from "../prestamos/FichaPrestado";
import { RetirarMs } from "../RetirarMs";
import { AvisoJuntaMs } from "../prestamos/Etiquetas";
import { mapaTurnos as mapa } from "../util";
import { enlaceCirugias } from "../../mesa/util";
import {
  BarraToma,
  BotonIcono,
  CabeceraTelefono,
  CalendarioTelefono,
  MesTelefono,
  PieTelefono,
  RenglonDia,
  TiraDias,
  type DiaMesCal,
} from "../../telefono";
import { CapaArrastre } from "../arrastre/CapaArrastre";
import {
  useArrastreMs,
  type DestinoArrastreMs,
  type EvaluacionMs,
  type OrigenArrastreMs,
} from "../arrastre/useArrastreMs";
import {
  ContextoMs,
  type ContextoMiServicio,
  type HojaMs,
  type OpMs,
  type TomadaMs,
} from "../contexto";
import {
  BotonesHojasDelDia,
  FichaTel,
  HojaElegir,
  HojaHojasDelDia,
  HojaLeyenda,
  HojaPorProgramar,
  type LugarElegir,
} from "./Hojas";
import {
  calendarioDelDia,
  calendarioDeSemana,
  diasDeTira,
  tarjetasDelDia,
  type PropsCalendarioMs,
} from "./Calendario";
import { CampanaMs } from "./CampanaMs";
import {
  colaVisible,
  cirugiaPorId,
  diaCorto,
  duracionDeItem,
  FILTRO_INICIAL,
  ordenAlSubirBajar,
  plural,
  totalCola,
  tituloPeriodo,
  turnoDeProgramacion,
  type FiltroCola,
  type ModoPantalla,
  type PestanaCola,
  type VistaTel,
} from "./logica";
import type { PintarUrgencias } from "../tipos-urgencias";
import type { AlReleer } from "../useCargaMs";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { FranjaLiberar } from "../../mesa/oficial/FranjaLiberar";
import { DeMemoriaMs } from "../DeMemoriaMs";
import { useDatosMs, useMesMs } from "./useDatosMs";
import { reacomodar } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { PendientesMs } from "../PendientesMs";
import { useAdelantos } from "../useAdelantos";
import { useSinPisar, type ConVisto, type LoVisto } from "../useSinPisar";
import { vistoDeLugar } from "@/lib/dominio/quirofano/lugar";
import { esLaQueLlega } from "@/lib/dominio/quirofano/mi-servicio/directo";
import type { OpSinPisar } from "@/lib/dominio/quirofano/mi-servicio/sin-pisar";
import { useAlSoltarLlegada } from "../useAlSoltarLlegada";
import { useEnCurso } from "../useEnCurso";
import { porQueNoQuedo, trasElDobleToque } from "../util";
import {
  SelectorDias,
  VistaDiaTel,
  VistaMesTel,
  VistaSemanaRejilla,
  type PropsInteraccion,
} from "./Vistas";
import "../../quirofano.css";
import "../../mesa/mesa.css";
import "../../mesa/telefono/telefono.css";
import "./telefono.css";

/** Bajo 700 px, el teléfono; de ahí a 999 px, el plegable abierto o la tableta. */
const CONSULTA_TELEFONO = "(max-width: 699px)";
const suscribirAncho = (cb: () => void) => {
  const q = window.matchMedia(CONSULTA_TELEFONO);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};
export function useModoMs(): ModoPantalla {
  const tel = useSyncExternalStore(
    suscribirAncho,
    () => window.matchMedia(CONSULTA_TELEFONO).matches,
    () => true,
  );
  return tel ? "telefono" : "plegable";
}

type Aviso = {
  titulo: string;
  mensaje?: string;
  /** De qué paciente es: puede haber ya otra tomada. */
  deQuien?: string;
  tono: "verde" | "naranja" | "rojo" | "acento";
  deshacer?: boolean;
  /** Se queda hasta que se toca o llega otro. */
  fijo?: boolean;
  /** Mira si quedó lo que se mandó cuando se perdió la respuesta (sin volver a mandarlo). */
  revisar?: () => void;
  n: number;
};
type Pregunta = {
  titulo: string;
  mensaje: string;
  etiqueta: string;
  destructiva?: boolean;
  hacer: () => void;
};
type PideCodigo = {
  ref: RefMs;
  paciente: PacienteMesa;
  complemento: string;
  falta: FaltaCodigo;
  seguir: () => void;
};
/** Al contestarla puede haber ya otra tomada: dice de quién es. */
const preguntaDe = (quien: string | undefined, texto: string) =>
  quien ? `${quien}. ${texto}` : texto;
const nombreDe = (p: PacienteMesa) => p.nombre ?? p.iniciales;
type Moviendo = { c: CirugiaMs; completo: boolean };
type Levantada = {
  paciente: PacienteMesa;
  complemento: string;
  duracionMin: number;
  completo: boolean;
};
/** `soloRevisar`: se perdió la respuesta; no vuelve a mandar nada, solo mira si quedó. */
type SoloRevisar = { soloRevisar?: boolean };
type OpcionesProgramar = SoloRevisar & {
  festivoOk?: boolean;
  sinProtocolo?: boolean;
  /** Lo que ya se enseñó en la tarjeta: sigue valiendo tras confirmar. */
  visto?: LoVisto;
};

export interface PropsMiServicioTelefono {
  carga: CargaMiServicio;
  /** «Urgencias N» con su hoja (lo arma la página). */
  urgencias?: PintarUrgencias;
  /** «N sin cierre», «N sin código» (lo arma la página). */
  /** `?programar=<estancia|cirugía>`: llega tomada (una vez). */
  programar?: string | null;
  /** Sube con cada «Programar» que llega con la pantalla ya armada: se suelta la anterior y se toma la nueva. */
  llegada?: number;
  /** La que llegó ya no está tomada. */
  alSoltarLlegada?: () => void;
  /** La programación oficial que toca, solo a moderadores (la franja «Liberar la de mañana»). */
  oficial?: LecturaOficial | null;
  /** Manda pacientes de consulta externa: «Mis solicitudes» y «Solicitar cirugía» en el menú. */
  solicitaExterna?: boolean;
  /** «Salas y horario» de Configuración, en el menú (quien puede configurar). */
  rutaAjustes?: string | null;
  /** Quien mira: lo suyo no se relee dos veces. */
  yo?: string | null;
  /** Recuerda lo que se relee aquí, para enseñarlo al volver. */
  alReleer?: AlReleer;
}

const vistaDeLaDireccion = (modo: ModoPantalla, carga: CargaMiServicio): VistaTel => {
  const pedida =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("vista");
  if (pedida === "dia" || pedida === "semana" || pedida === "mes") return pedida;
  // Teléfono: abre en Día (hoy). Plegable: como el escritorio (la semana).
  return modo === "telefono" ? "dia" : carga.vista === "mes" ? "mes" : "semana";
};

/**
 * «Mi servicio» en el teléfono (< 700 px) y en el plegable abierto o la tableta (700–999 px), solo
 * con las salas propias (miservicio-decisiones §5–§6; maqueta v2, pantallas «Teléfono» y
 * «Plegable»). Teléfono: Día por defecto con el selector de siete días (libres por día), o Semana
 * por día; tarjeta por sala con sus turnos y espacios apilados (≥ 44 px), «Por programar» con un
 * toque abajo (hoja con Piso, Externa y Suspendidas). Plegable: el calendario a todo el ancho (Semana
 * con la columna de salas fija y desplazamiento propio, Día, Mes) y la cola como hoja desde abajo.
 *
 * Programar: tocar «+» → «Elige la cirugía», o tomar una de la cola → tocar un «+» verde. Mover y
 * reordenar con toques en la ficha («Mover a…», «Subir», «Bajar») o con el dedo: pulsación larga sobre
 * un chip o una de la cola y soltar en un «+» o sobre otra del turno (`useArrastreMs`). Deshacer: pila de 10 en la pestaña.
 */
export function MiServicioTelefono({
  carga,
  urgencias,
  programar = null,
  llegada = 0,
  alSoltarLlegada,
  solicitaExterna = false,
  rutaAjustes = null,
  oficial = null,
  yo = null,
  alReleer,
}: PropsMiServicioTelefono) {
  const modo = useModoMs();
  const router = useRouter();
  const navegar = useNavegar();
  const datos = useDatosMs(carga, yo, alReleer);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const avisar = useCallback(
    (a: Omit<Aviso, "n">) => setAviso((v) => ({ ...a, n: (v?.n ?? 0) + 1 })),
    [],
  );
  const numeroAviso = aviso?.n;
  /** Solo ese: «Revisar» ya puso otro en su lugar. Estable: si cambiara en cada repintado, su tiempo volvería a empezar. */
  const cerrarAviso = useCallback(
    () => setAviso((a) => (a?.n === numeroAviso ? null : a)),
    [numeroAviso],
  );

  const fallo = useCallback(
    (
      r: ResultadoMs<object> & { ok: false },
      revisar?: () => void,
      /** La que ya se veía en su lugar regresó: el motivo se queda hasta que se lea. */
      regreso = false,
      deQuien?: string,
    ) =>
      seQueda(r)
        ? avisar({
            titulo: r.mensaje,
            deQuien,
            tono: "naranja",
            fijo: true,
            revisar: r.pista === SIN_SABER ? revisar : undefined,
          })
        : avisar({
            titulo: "No se pudo",
            mensaje: r.mensaje,
            deQuien,
            tono: "rojo",
            fijo: regreso,
          }),
    [avisar],
  );
  /** Lo que se ve: lo leído con lo que se está guardando ya en su lugar. */
  const {
    lectura,
    cola,
    acomodar,
    tarjetaDeCola,
    correr: enFila,
    guardando: hayGuardando,
  } = useAdelantos({
    lectura: datos.lectura,
    cola: datos.cola,
    releer: datos.recargar,
    alFallarCola: fallo,
  });
  const zona = useZona();
  const { sinPisar, tarjeta: tarjetaDeLugar } = useSinPisar(zona);
  /** Nada se imprime ni se deshace sobre lo que aún no es firme. */
  const guardando = hayGuardando || datos.deMemoria;
  const hoy = lectura?.hoy ?? carga.hoy;

  const [vista, setVistaCruda] = useState<VistaTel>(() => vistaDeLaDireccion(modo, carga));
  const telefono = modo === "telefono";
  const vistaReal = vista;
  const [dia, setDia] = useState(() =>
    lectura && lectura.dias.includes(carga.dia) ? carga.dia : carga.dia || hoy,
  );
  // `?programar=` de una detenida: la cola se abre en su pestaña para que se vea por qué.
  const detenidaAlLlegar = (): PestanaCola | null => {
    if (!programar) return null;
    for (const p of ["piso", "externa", "suspendidas"] as const) {
      const i = carga.cola[p].find((x) => esLaQueLlega(x, programar));
      if (i?.detenido) return p;
    }
    return null;
  };
  const [detenidoInicial] = useState(detenidaAlLlegar);
  const [pestana, setPestana] = useState<PestanaCola>(detenidoInicial ?? "piso");
  const [filtro, setFiltro] = useState<FiltroCola>(FILTRO_INICIAL);
  const [colaAbierta, setColaAbierta] = useState(!!detenidoInicial);
  const tomadaAlLlegar = (): TomadaMs | null => {
    if (!programar) return null;
    const i = [...carga.cola.piso, ...carga.cola.externa, ...carga.cola.suspendidas].find((x) =>
      esLaQueLlega(x, programar),
    );
    return i && !i.detenido ? { item: i, duracionMin: duracionDeItem(i), completo: false } : null;
  };
  const [tomada, setTomada] = useState(tomadaAlLlegar);
  const [moviendo, setMoviendo] = useState<Moviendo | null>(null);
  const [elegir, setElegir] = useState<LugarElegir | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [prestado, setPrestado] = useState<PrestamoMs | null>(null);
  const [leyenda, setLeyenda] = useState(false);
  const [hojasFecha, setHojasFecha] = useState<string | null>(null);
  const [pregunta, setPregunta] = useState<Pregunta | null>(null);
  const [pideCodigo, setPideCodigo] = useState<PideCodigo | null>(null);
  const [errorFicha, setErrorFicha] = useState<string | null>(null);
  const [pasos, setPila] = useState<PasoDeshacer[]>([]);
  const conAviso = !!aviso?.deshacer;
  const pila = useMemo(() => pasosQueSePueden(pasos, hoy, conAviso), [pasos, hoy, conAviso]);
  const [ocupado, iniciar] = useEnCurso();
  const conCodigo = useRef(new Set<string>());
  const cuerpo = useRef<HTMLDivElement>(null);

  // Mantiene la dirección propia: `?programar=` se quita al llegar (MiServicioConectado).
  useDireccionPropia();
  const [llegadaVista, setLlegadaVista] = useState(llegada);
  if (llegada !== llegadaVista) {
    setLlegadaVista(llegada);
    const detenida = detenidaAlLlegar();
    setTomada(tomadaAlLlegar());
    setMoviendo(null);
    setColaAbierta(!!detenida);
    setPestana(detenida ?? "piso");
    setElegir(null);
    setFichaId(null);
    setPrestado(null);
    setHojasFecha(null);
    setPregunta(null);
    setPideCodigo(null);
    setErrorFicha(null);
    // Como al abrirla: en el Mes no hay dónde ponerla.
    setVistaCruda(vistaDeLaDireccion(modo, carga));
    setDia(carga.dia || hoy);
  }
  /** La llegada de ahora, para lo que se quedó a medias con la anterior: ya no pregunta nada. */
  const llegadaDeAhora = useRef(llegada);
  /** La hoja del código que sigue abierta: si se cerró mientras se guardaba, esa cirugía ya no se programa. */
  const pideAhora = useRef(pideCodigo);
  useLayoutEffect(() => {
    llegadaDeAhora.current = llegada;
    pideAhora.current = pideCodigo;
  }, [llegada, pideCodigo]);
  useAlSoltarLlegada(
    programar,
    tomada && tomada.tipo !== "mover"
      ? programar && esLaQueLlega(tomada.item, programar)
        ? programar
        : tomada.item.ref.id
      : null,
    alSoltarLlegada,
  );

  // La semana del día que se ve. El Mes del plegable no la pide; el del teléfono sí (lista del día).
  const lunesVer = lunesDe(dia);
  const { irASemana } = datos;
  const lunesLeido = lectura?.lunes ?? null;
  useEffect(() => {
    if (lunesLeido && (telefono || vistaReal !== "mes") && lunesLeido !== lunesVer)
      irASemana(lunesVer);
  }, [lunesLeido, lunesVer, vistaReal, telefono, irASemana]);
  const mes = useMesMs(carga, vistaReal === "mes", dia, datos.version);

  // ── Escrituras ──────────────────────────────────────────────────────────────

  /** Lo que se mandó y no se supo si quedó. */
  const dudas = useRef(new Set<string>());
  /**
   * Guarda sin afirmar lo que no se sabe (si se pierde la respuesta, primero mira si quedó), en su turno,
   * y vuelve a leer. Con `adelanto`, la cirugía ya se ve en su lugar.
   */
  const leida = datos.lectura;
  const deQuien = useCallback(
    (op: OpSinPisar): string | undefined => {
      const p =
        op.op === "programar"
          ? [...cola.piso, ...cola.externa, ...cola.suspendidas].find((x) => x.ref.id === op.ref.id)
              ?.paciente
          : "programacionId" in op && lectura
            ? cirugiaPorId(lectura, op.programacionId)?.paciente
            : undefined;
      return p && nombreDe(p);
    },
    [cola, lectura],
  );
  const guardar = useCallback(
    <T extends object>(
      op: OpSinPisar,
      lanzar: (version: (c: CirugiaMs) => number, v: ConVisto) => Promise<ResultadoMs<T>>,
      o: SoloRevisar & {
        pista?: PistaMs;
        adelanto?: Adelanto | null;
        /** De quién es: si otra persona ya la programó, no está en lo leído. */
        nombre?: string;
        deshaciendo?: boolean;
        visto?: LoVisto;
      } = {},
    ) =>
      enFila(o.soloRevisar ? null : (o.adelanto ?? null), (version) =>
        sinPisar(op, { lectura, ...o }, (v) =>
          conComprobacion({
            op,
            lanzar: () => lanzar(version, v),
            antes: leida,
            pista: o.pista,
            dudas: dudas.current,
            soloRevisar: o.soloRevisar,
            alRevisar: () =>
              avisar({
                titulo: REVISANDO,
                deQuien: o.nombre ?? deQuien(op),
                tono: "naranja",
                fijo: true,
              }),
          }),
        ),
      ),
    [leida, lectura, enFila, sinPisar, avisar, deQuien],
  );
  /** Cómo se pinta esa operación mientras se guarda; null si no mueve nada a la vista. */
  const adelantoDe = useCallback(
    (op: OpMs): Adelanto | null => {
      if (!lectura) return null;
      if (op.op === "mover") {
        const c = cirugiaPorId(lectura, op.programacionId);
        return c && adelantoDeMover(crypto.randomUUID(), c, op.lugar);
      }
      if (op.op !== "programar") return null;
      const i = [...cola.piso, ...cola.externa, ...cola.suspendidas].find(
        (x) => x.ref.id === op.ref.id,
      );
      return i
        ? adelantoDeProgramar(crypto.randomUUID(), i, op.lugar, op.duracionMin, lectura.servicio.id)
        : null;
    },
    [lectura, cola],
  );

  /** Corre una operación (también las de «Deshacer» y las de préstamos) y vuelve a leer. */
  const correr = useCallback(
    async (
      op: OpMs,
      o: SoloRevisar & { pista?: PistaMs; deshaciendo?: boolean } = {},
    ): Promise<ResultadoMs<object>> => {
      const lanzar = (
        version: (c: CirugiaMs) => number,
        v: ConVisto,
      ): Promise<ResultadoMs<object>> => {
        // «Deshacer» va sin versión: la base mira si todavía se puede.
        const conVersion = (id: string, vista?: number) => {
          const c = vista === undefined || !lectura ? null : cirugiaPorId(lectura, id);
          return c && vista !== undefined ? version({ ...c, version: vista }) : vista;
        };
        switch (op.op) {
          case "desprogramar":
            return desprogramarMsAccion({
              programacionId: op.programacionId,
              version: conVersion(op.programacionId, op.version),
              deshacer: op.deshacer,
              ...v,
            }).catch(sinRespuesta);
          case "programar": {
            const d = {
              lugar: op.lugar,
              duracionMin: op.duracionMin,
              sinProtocolo: op.sinProtocolo,
              festivoOk: op.festivoOk,
              ...v,
            };
            return op.suspendida || cola.suspendidas.some((x) => x.ref.id === op.ref.id)
              ? reprogramarMsAccion({ cirugiaId: op.ref.id, ...d }).catch(sinRespuesta)
              : programarMsAccion({
                  ref: op.ref,
                  codigos: op.codigos,
                  deshacer: op.deshacer,
                  ...d,
                }).catch(sinRespuesta);
          }
          case "mover":
            return moverMsAccion({
              programacionId: op.programacionId,
              version: conVersion(op.programacionId, op.version),
              lugar: op.lugar,
              festivoOk: op.festivoOk,
              deshacer: op.deshacer,
              ...v,
            }).catch(sinRespuesta);
          case "ordenarTurno":
            return ordenarTurnoMsAccion({
              salaId: op.salaId,
              fecha: op.fecha,
              turno: op.turno,
              orden: op.orden,
              arrastrada: op.arrastrada,
              versiones: op.versiones,
              espacios: op.espacios,
              ...v,
            }).catch(sinRespuesta);
          case "duracion":
            return cambiarDuracionMsAccion({
              programacionId: op.programacionId,
              version: conVersion(op.programacionId, op.version),
              duracionMin: op.duracionMin,
              ...v,
            }).catch(sinRespuesta);
          case "recuperar":
            return recuperarMsAccion({ prestamoId: op.prestamoId, ...v }).catch(sinRespuesta);
          case "prestar":
            return prestarMsAccion({
              salaId: op.salaId,
              fecha: op.fecha,
              turno: op.turno,
              espacio: op.espacio,
              completo: op.completo,
              ...v,
            }).catch(sinRespuesta);
        }
      };
      return guardar(op, lanzar, { ...o, adelanto: adelantoDe(op) });
    },
    [lectura, cola, guardar, adelantoDe],
  );

  const deshacer = useCallback(
    async (paso: PasoDeshacer, sinProtocolo = false, soloRevisar = false) => {
      const inv = inverso(paso);
      const suya = llegadaDeAhora.current;
      const quien = deQuien(inv);
      // El festivo ya se había confirmado; lo clínico (sin protocolo, laboratorios) se vuelve a preguntar.
      const r = await correr(
        inv.op === "programar"
          ? { ...inv, festivoOk: true, sinProtocolo }
          : inv.op === "mover"
            ? { ...inv, festivoOk: true }
            : inv,
        { pista: pistaDePaso(paso), soloRevisar, deshaciendo: true },
      );
      if (r.ok) {
        const x = idCreado(paso, r);
        if (x) setPila((p) => cambiarIdEnPila(p, x.viejo, x.nuevo));
        avisar({ titulo: "Deshecho", deQuien: quien, tono: "acento" });
      } else if (r.choque) {
        // La tarjeta ya dijo qué hay y quién la cambió.
      } else if (
        (r.codigo === "sin_protocolo" || r.codigo === "labs_alterados") &&
        !sinProtocolo &&
        suya === llegadaDeAhora.current
      )
        setPregunta({
          titulo:
            r.codigo === "labs_alterados" ? "Laboratorios alterados" : "Sin protocolo completo",
          mensaje: preguntaDe(quien, `${r.mensaje} ¿La programas de todos modos?`),
          etiqueta: "Programar",
          hacer: () => void deshacerRef.current(paso, true),
        });
      else if (seQueda(r)) {
        fallo(r, () => void deshacerRef.current(paso, sinProtocolo, true), false, quien);
        if (r.pista === NO_QUEDO) setPila((p) => apilar(p, paso));
      } else
        avisar({
          titulo: "Ya no se puede deshacer",
          mensaje: r.codigo === "ocupado" ? "Ese lugar se ocupó." : r.mensaje,
          deQuien: quien,
          tono: "rojo",
        });
    },
    [correr, avisar, fallo, deQuien],
  );
  const deshacerRef = useRef(deshacer);
  useEffect(() => {
    deshacerRef.current = deshacer;
  }, [deshacer]);
  /** Un toque deshace uno: el segundo de un doble toque no sigue con el de antes. */
  const deshaciendo = useRef(false);
  const [seDeshace, setSeDeshace] = useState(false);
  const deshacerUltimo = useCallback(async () => {
    const paso = pila[pila.length - 1];
    if (!paso || deshaciendo.current) return;
    deshaciendo.current = true;
    setSeDeshace(true);
    const inicio = Date.now();
    setPila((p) => p.filter((x) => x !== paso));
    try {
      await deshacer(paso);
    } finally {
      await trasElDobleToque(inicio);
      deshaciendo.current = false;
      setSeDeshace(false);
    }
  }, [pila, deshacer]);

  const hecho = useCallback(
    (
      paso: PasoDeshacer | null,
      titulo: string,
      mensaje?: string,
      avisos: string[] = [],
      quien?: string,
    ) => {
      if (paso) setPila((p) => apilar(p, paso));
      avisar({
        titulo,
        mensaje: [mensaje, ...avisos].filter(Boolean).join(" · ") || undefined,
        deQuien: quien,
        tono: avisos.length ? "naranja" : "verde",
        deshacer: !!paso,
      });
    },
    [avisar],
  );

  const sala = (id: string) => lectura?.salas.find((s) => s.id === id)?.nombre ?? "Sala";

  function programarItem(
    item: ItemColaMs,
    lugar: LugarMs,
    duracionMin: number,
    o: OpcionesProgramar = {},
  ) {
    if (!lectura) return;
    if (item.sinCodigo && !conCodigo.current.has(item.ref.id) && !o.soloRevisar) {
      setPideCodigo({
        ref: item.ref,
        paciente: item.paciente,
        complemento: item.complemento,
        falta: { operacion: true, diagnostico: false },
        seguir: () => programarItem(item, lugar, duracionMin, o),
      });
      return;
    }
    const op = { op: "programar", ref: item.ref, lugar, duracionMin } as const;
    const visto = o.visto ?? {};
    const quien = nombreDe(item.paciente);
    const guardado = guardar(
      op,
      (_version, v) =>
        item.cola === "suspendidas"
          ? reprogramarMsAccion({
              cirugiaId: item.ref.id,
              lugar,
              duracionMin,
              festivoOk: o.festivoOk,
              sinProtocolo: o.sinProtocolo,
              ...v,
            }).catch(sinRespuesta)
          : programarMsAccion({
              ref: item.ref,
              lugar,
              duracionMin,
              festivoOk: o.festivoOk,
              sinProtocolo: o.sinProtocolo,
              ...v,
            }).catch(sinRespuesta),
      {
        soloRevisar: o.soloRevisar,
        visto,
        nombre: quien,
        adelanto: adelantoDeProgramar(
          crypto.randomUUID(),
          item,
          lugar,
          duracionMin,
          lectura.servicio.id,
        ),
      },
    );
    if (!o.soloRevisar) {
      setTomada(null);
      setElegir(null);
    }
    const suya = llegadaDeAhora.current;
    iniciar(async () => {
      const r = await guardado;
      if (!r.ok) {
        if (r.choque) return;
        // Ya llegó otra de «Programar»: de esta solo se dice por qué no quedó.
        if (suya !== llegadaDeAhora.current && !seQueda(r))
          return fallo({ ...r, mensaje: porQueNoQuedo(r) }, undefined, true, quien);
        if (r.codigo === "festivo")
          return setPregunta({
            titulo: `Es ${lectura.festivos[lugar.fecha] ?? "día festivo"}`,
            mensaje: preguntaDe(quien, "Se puede, pero confírmalo."),
            etiqueta: "Programar",
            hacer: () => programarItem(item, lugar, duracionMin, { ...o, festivoOk: true, visto }),
          });
        if (r.codigo === "sin_protocolo" || r.codigo === "labs_alterados")
          return setPregunta({
            titulo:
              r.codigo === "labs_alterados" ? "Laboratorios alterados" : "Sin protocolo completo",
            mensaje: preguntaDe(quien, `${r.mensaje} ¿La programas de todos modos?`),
            etiqueta: "Programar",
            hacer: () =>
              programarItem(item, lugar, duracionMin, { ...o, sinProtocolo: true, visto }),
          });
        if (r.codigo === "procedimiento" || r.codigo === "diagnostico")
          return setPideCodigo({
            ref: item.ref,
            paciente: item.paciente,
            complemento: item.complemento,
            falta: {
              operacion: r.codigo === "procedimiento",
              diagnostico: r.codigo === "diagnostico",
            },
            seguir: () => programarItem(item, lugar, duracionMin, { ...o, visto }),
          });
        return fallo(
          r,
          () => programarItem(item, lugar, duracionMin, { ...o, visto, soloRevisar: true }),
          true,
          quien,
        );
      }
      hecho(
        completarPaso(
          {
            tipo: "programar",
            programacionId: r.programacionId,
            ref: item.ref,
            lugar,
            duracionMin,
          },
          r,
        ),
        "Programada",
        `${sala(lugar.salaId)} · ${r.inicio ? textoHorasIso(r.inicio, r.fin, lectura.zona) : ""}`,
        r.avisos,
        quien,
      );
    });
  }

  function moverA(
    m: Moviendo,
    lugar: LugarMs,
    o: SoloRevisar & { festivoOk?: boolean; visto?: LoVisto } = {},
  ) {
    if (!lectura) return;
    // Como se veía al tomarla: puede ser de otra semana, que esta lectura ya no trae.
    const visto = o.visto ?? { current: vistoDeLugar(m.c) };
    const antes = turnoDeProgramacion(lectura, m.c.programacionId);
    const desde: LugarMs = {
      salaId: m.c.salaId,
      fecha: m.c.fecha,
      turno: (m.c.turno ?? "matutino") as Turno,
      espacio: antes?.espacio ?? m.c.espacio ?? 1,
      completo: m.c.turnoCompleto,
    };
    const guardado = guardar(
      { op: "mover", programacionId: m.c.programacionId, lugar },
      (version, v) =>
        moverMsAccion({
          programacionId: m.c.programacionId,
          version: version(m.c),
          lugar,
          festivoOk: o.festivoOk,
          ...v,
        }).catch(sinRespuesta),
      {
        soloRevisar: o.soloRevisar,
        visto,
        nombre: nombreDe(m.c.paciente),
        adelanto: adelantoDeMover(crypto.randomUUID(), m.c, lugar),
      },
    );
    if (!o.soloRevisar) setMoviendo(null);
    const suya = llegadaDeAhora.current;
    iniciar(async () => {
      const r = await guardado;
      if (!r.ok) {
        if (r.choque) return;
        // Ya llegó otra de «Programar»: de esta solo se dice por qué no quedó.
        if (suya !== llegadaDeAhora.current && !seQueda(r))
          return fallo(
            { ...r, mensaje: porQueNoQuedo(r) },
            undefined,
            true,
            nombreDe(m.c.paciente),
          );
        if (r.codigo === "festivo")
          return setPregunta({
            titulo: `Es ${lectura.festivos[lugar.fecha] ?? "día festivo"}`,
            mensaje: preguntaDe(nombreDe(m.c.paciente), "Se puede, pero confírmalo."),
            etiqueta: "Mover",
            hacer: () => moverA(m, lugar, { festivoOk: true, visto }),
          });
        setErrorFicha(r.mensaje);
        return fallo(
          r,
          () => moverA(m, lugar, { ...o, soloRevisar: true }),
          true,
          nombreDe(m.c.paciente),
        );
      }
      setErrorFicha(null);
      hecho(
        completarPaso(
          { tipo: "mover", programacionId: m.c.programacionId, desde, hacia: lugar },
          r,
        ),
        lugar.salaId === desde.salaId && lugar.fecha === desde.fecha && lugar.turno === desde.turno
          ? lugar.completo
            ? "Ocupa el turno completo"
            : "Cambió de lugar"
          : "Movida",
        `${sala(lugar.salaId)} · ${r.inicio ? textoHorasIso(r.inicio, r.fin, lectura.zona) : ""}`,
        r.avisos,
        nombreDe(m.c.paciente),
      );
    });
  }

  function ordenar(
    t: TurnoMs,
    antes: string[],
    orden: string[],
    arrastrada: string,
    o: SoloRevisar = {},
  ) {
    const lugar = { salaId: t.salaId, fecha: t.fecha, turno: t.turno };
    iniciar(async () => {
      const r = await guardar(
        { op: "ordenarTurno", ...lugar, orden },
        (_version, v) =>
          ordenarTurnoMsAccion({ ...lugar, orden, arrastrada, ...v }).catch(sinRespuesta),
        o,
      );
      if (!r.ok) {
        if (r.choque) return;
        setErrorFicha(r.mensaje);
        return fallo(r, () => ordenar(t, antes, orden, arrastrada, { soloRevisar: true }));
      }
      setErrorFicha(null);
      hecho(
        completarPaso(
          {
            tipo: "ordenar",
            salaId: t.salaId,
            fecha: t.fecha,
            turno: t.turno,
            antes,
            despues: orden,
          },
          r,
        ),
        "Orden del turno cambiado",
      );
    });
  }

  function desprogramar(c: CirugiaMs) {
    setPregunta({
      titulo: "¿Desprogramar?",
      mensaje: "La cirugía se queda sin fecha.",
      etiqueta: "Desprogramar",
      destructiva: true,
      hacer: () => quitarFecha(c),
    });
  }

  function quitarFecha(c: CirugiaMs, o: SoloRevisar = {}) {
    if (!lectura) return;
    const lugar = turnoDeProgramacion(lectura, c.programacionId);
    iniciar(async () => {
      const r = await guardar(
        { op: "desprogramar", programacionId: c.programacionId },
        (version, v) =>
          desprogramarMsAccion({
            programacionId: c.programacionId,
            version: version(c),
            ...v,
          }).catch(sinRespuesta),
        o,
      );
      if (!r.ok) {
        // Con la X la ficha sigue; al dejar lo de ahora se vuelve a leer y se ve.
        if (r.choque) return;
        setErrorFicha(r.mensaje);
        return fallo(r, () => quitarFecha(c, { soloRevisar: true }), false, nombreDe(c.paciente));
      }
      setFichaId(null);
      hecho(
        lugar
          ? completarPaso(
              {
                tipo: "desprogramar",
                programacionId: c.programacionId,
                ref:
                  c.ref.tipo === "estancia"
                    ? { tipo: "estancia", id: c.ref.id }
                    : { tipo: "cirugia", id: c.cirugiaId },
                lugar: {
                  salaId: lugar.turno.salaId,
                  fecha: lugar.turno.fecha,
                  turno: lugar.turno.turno,
                  espacio: lugar.espacio,
                  completo: c.turnoCompleto,
                },
                duracionMin: c.duracionMin,
              },
              r,
            )
          : null,
        (r as { suspendida?: boolean }).suspendida
          ? "Volvió a «Suspendidas»"
          : "Volvió a «Por programar»",
        undefined,
        [],
        nombreDe(c.paciente),
      );
    });
  }

  function duracion(c: CirugiaMs, min: number, o: SoloRevisar = {}) {
    if (ocupado && !o.soloRevisar) return;
    iniciar(async () => {
      const r = await guardar(
        { op: "duracion", programacionId: c.programacionId, duracionMin: min },
        (version, v) =>
          cambiarDuracionMsAccion({
            programacionId: c.programacionId,
            version: version(c),
            duracionMin: min,
            ...v,
          }).catch(sinRespuesta),
        o,
      );
      if (!r.ok) {
        if (r.choque) return;
        setErrorFicha(r.mensaje);
        if (seQueda(r))
          fallo(r, () => duracion(c, min, { soloRevisar: true }), false, nombreDe(c.paciente));
        return;
      }
      setAviso((a) => (a?.titulo === REVISANDO ? null : a));
      setErrorFicha(null);
    });
  }

  // ── Tocar ───────────────────────────────────────────────────────────────────

  const durTomada = moviendo ? moviendo.c.duracionMin : (tomada?.duracionMin ?? 0);
  const completoTomada = moviendo ? moviendo.completo : !!tomada?.completo;
  const destinos = useMemo(
    () =>
      lectura && (tomada || moviendo)
        ? destinosValidos(
            lectura,
            durTomada,
            completoTomada ? "completo" : "espacio",
            moviendo?.c.programacionId,
          )
        : null,
    [lectura, tomada, moviendo, durTomada, completoTomada],
  );

  function alTocarLibre(t: TurnoMs, espacio: number, extra: boolean, juntos?: number[]) {
    if (!lectura) return;
    const k = claveDestino(t.salaId, t.fecha, t.turno, completoTomada ? 1 : espacio);
    const lugar: LugarMs = {
      salaId: t.salaId,
      fecha: t.fecha,
      turno: t.turno,
      espacio: completoTomada ? 1 : espacio,
      ...(completoTomada ? { completo: true } : {}),
    };
    if (tomada || moviendo) {
      const d = destinos?.get(k);
      if (!d || !d.ok) {
        avisar({
          titulo: "Ahí no",
          mensaje: d && !d.ok ? d.motivo : "Elige un espacio verde.",
          tono: "naranja",
        });
        return;
      }
      if (moviendo) moverA(moviendo, lugar);
      else if (tomada && tomada.tipo !== "mover")
        programarItem(tomada.item, lugar, tomada.duracionMin);
      return;
    }
    setElegir({ turno: t, espacio, extra, juntos });
  }

  function tomar(i: ItemColaMs) {
    setMoviendo(null);
    setTomada({ item: i, duracionMin: duracionDeItem(i), completo: false });
    setColaAbierta(false);
    cuerpo.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ── Arrastrar con el dedo (pulsación larga) ─────────────────────────────────

  const [levantada, setLevantada] = useState<
    (Levantada & { titulo: string; sub: string; programacionId: string | null }) | null
  >(null);
  const arrastreId = useRef<string | null>(null);
  // Se vuelven a calcular al cambiar de semana a medio arrastre.
  const destinosEnMano = useMemo(
    () =>
      lectura && levantada
        ? destinosValidos(
            lectura,
            levantada.duracionMin,
            levantada.completo ? "completo" : "espacio",
            levantada.programacionId ?? undefined,
          )
        : null,
    [lectura, levantada],
  );

  const itemDe = (id: string) =>
    [...cola.piso, ...cola.externa, ...cola.suspendidas].find((x) => x.ref.id === id) ?? null;
  /**
   * Lo levantado, como estaba al tomarlo: al pasar a otro día o semana la lectura cambia y ya no lo trae.
   */
  const enMano = useRef<{ id: string; x: Levantada; c: CirugiaMs | null } | null>(null);
  const idDe = (o: OrigenArrastreMs) => (o.tipo === "cola" ? o.refId : o.programacionId);
  const levantar = (o: OrigenArrastreMs): Levantada | null =>
    enMano.current?.id === idDe(o) ? enMano.current.x : leerLevantada(o);
  /** Lo que se levanta: su tiempo de sala y si va como turno completo (lo elegido al tomarla). */
  const leerLevantada = (o: OrigenArrastreMs): Levantada | null => {
    if (o.tipo === "cola") {
      const item = itemDe(o.refId);
      const esta = tomada && tomada.tipo !== "mover" && tomada.item.ref.id === o.refId;
      return item
        ? {
            paciente: item.paciente,
            complemento: item.complemento,
            duracionMin: esta ? tomada.duracionMin : duracionDeItem(item),
            completo: !!esta && tomada.completo,
          }
        : null;
    }
    const c = lectura ? cirugiaPorId(lectura, o.programacionId) : null;
    return c
      ? {
          paciente: c.paciente,
          complemento: c.complemento,
          duracionMin: c.duracionMin,
          completo: moviendo?.c.programacionId === c.programacionId && moviendo.completo,
        }
      : null;
  };
  const destinosDe = (o: OrigenArrastreMs) => {
    if (destinosEnMano && arrastreId.current === idDe(o)) return destinosEnMano;
    const x = levantar(o);
    return lectura && x
      ? destinosValidos(
          lectura,
          x.duracionMin,
          x.completo ? "completo" : "espacio",
          o.tipo === "chip" ? o.programacionId : undefined,
        )
      : new Map<string, Destino>();
  };
  const lugarDeClave = (clave: string, completo: boolean): LugarMs => {
    const [salaId, fecha, turno, esp] = clave.split("|");
    return {
      salaId,
      fecha,
      turno: turno as Turno,
      espacio: completo ? 1 : Number(esp),
      ...(completo ? { completo: true } : {}),
    };
  };
  const evaluar = (o: OrigenArrastreMs, d: DestinoArrastreMs): EvaluacionMs => {
    if (!lectura) return { ok: false, mensaje: "" };
    if (d.tipo === "cola") {
      const misma = o.tipo === "cola" && itemDe(o.refId)?.cola === d.cola;
      return { ok: misma, mensaje: misma ? "Acomodar aquí" : "" };
    }
    if (d.tipo === "orden") {
      if (o.tipo === "chip" && d.programacionId === o.programacionId)
        return { ok: false, mensaje: "" };
      const t = o.tipo === "chip" ? turnoDeProgramacion(lectura, o.programacionId)?.turno : null;
      if (t?.espacios.some((e) => e.cirugia?.guardando))
        return { ok: false, mensaje: "Se está guardando" };
      if (o.tipo !== "chip" || !t || !d.clave.startsWith(`${t.salaId}|${t.fecha}|${t.turno}|`))
        return { ok: false, mensaje: "Ese espacio ya está ocupado" };
      return { ok: true, mensaje: "Reordenar aquí" };
    }
    const completo = !!levantar(o)?.completo;
    const [salaId, fecha, turno, esp] = d.clave.split("|");
    // Soltarla donde ya está no cambia nada.
    const suyo = o.tipo === "chip" ? turnoDeProgramacion(lectura, o.programacionId) : null;
    if (
      suyo &&
      !completo &&
      claveDestino(suyo.turno.salaId, suyo.turno.fecha, suyo.turno.turno, suyo.espacio) === d.clave
    )
      return { ok: false, mensaje: "" };
    const x = destinosDe(o).get(claveDestino(salaId, fecha, turno, completo ? 1 : Number(esp)));
    if (!x) {
      const t = lectura.turnos.find(
        (y) => y.salaId === salaId && y.fecha === fecha && y.turno === turno,
      );
      return { ok: false, mensaje: t?.abierto ? "Turno lleno" : "Ahí no se puede" };
    }
    return x.ok
      ? { ok: true, mensaje: completo ? "Turno completo" : "Cabe aquí" }
      : { ok: false, mensaje: x.motivo };
  };
  const alSoltar = (o: OrigenArrastreMs, d: DestinoArrastreMs) => {
    const x = levantar(o);
    if (!lectura || !x) return;
    if (d.tipo === "cola") {
      const ids = colaVisible(cola, d.cola, { ...filtro, rt: true, eg: true }).map((i) => i.ref.id);
      setFiltro((f) => ({ ...f, [d.cola]: "sugerido" }));
      acomodar(d.cola, reacomodar(ids, o.tipo === "cola" ? o.refId : "", d.refId, d.despues));
      return;
    }
    if (d.tipo === "orden") {
      const donde = o.tipo === "chip" ? turnoDeProgramacion(lectura, o.programacionId) : null;
      if (!donde || o.tipo !== "chip") return;
      const antes = donde.turno.espacios
        .filter((e) => e.cirugia && !e.prestamo)
        .map((e) => e.cirugia!.programacionId);
      const espacio = Number(d.clave.split("|")[3]);
      ordenar(
        donde.turno,
        antes,
        ordenTrasSoltar(donde.turno, o.programacionId, espacio),
        o.programacionId,
      );
      return;
    }
    const lugar = lugarDeClave(d.clave, x.completo);
    if (o.tipo === "cola") {
      const item = itemDe(o.refId);
      if (item) programarItem(item, lugar, x.duracionMin);
      return;
    }
    const c = cirugiaPorId(lectura, o.programacionId) ?? enMano.current?.c;
    if (c) moverA({ c, completo: x.completo }, lugar);
  };
  const copia = useRef<HTMLDivElement>(null);
  const arrastre = useArrastreMs({
    habilitado: !!lectura?.puedeProgramar,
    copia,
    alIniciar: (o) => {
      const x = leerLevantada(o);
      if (!x) return;
      enMano.current = {
        id: idDe(o),
        x,
        c: o.tipo === "chip" && lectura ? cirugiaPorId(lectura, o.programacionId) : null,
      };
      arrastreId.current = idDe(o);
      setLevantada({
        ...x,
        programacionId: o.tipo === "chip" ? o.programacionId : null,
        titulo: x.paciente.nombre ?? x.paciente.iniciales,
        sub: [textoQuedan(x.duracionMin), x.complemento].filter(Boolean).join(" · "),
      });
    },
    evaluar,
    alSoltar,
    alRechazar: (_o, e) => {
      if (e.mensaje) avisar({ titulo: "Ahí no", mensaje: e.mensaje, tono: "naranja" });
    },
    alTerminar: () => {
      arrastreId.current = null;
      setLevantada(null);
    },
    alSobrevolar: (clave) => {
      const [tipo, valor] = clave.split("|");
      if (tipo === "dia") {
        setDia(valor);
        if (vistaReal === "mes") setVistaCruda("dia");
      } else if (vistaReal === "mes") setDia(sumarMeses(`${dia.slice(0, 8)}01`, Number(valor)));
      else setDia(masTarde(sumarDias(dia, 7 * Number(valor)), hoy));
    },
    alSalirDeCajon: () => setColaAbierta(false),
  });

  // ── Contexto para las piezas compartidas (S4: prestar / recuperar) ────────────

  const hoja: HojaMs | null = fichaId
    ? { tipo: "ficha", programacionId: fichaId }
    : prestado
      ? { tipo: "prestado", prestamoId: prestado.id }
      : leyenda
        ? { tipo: "leyenda" }
        : null;
  const contexto: ContextoMiServicio = {
    lectura,
    cola,
    carga,
    vista: vistaReal,
    dia,
    hoy,
    zona,
    turnos: lectura ? mapa(lectura) : new Map(),
    puede: !!lectura?.puedeProgramar,
    ocupado,
    guardando,
    destinos: destinosEnMano ?? destinos,
    destinosCompleto: null,
    arrastrando: arrastre.activo,
    refrescar: () => void datos.recargar(),
    irADia: (f) => {
      setDia(f);
      setVistaCruda("dia");
    },
    irAVista: (v, f) => {
      if (f) setDia(f);
      setVistaCruda(v);
    },
    tocarLibre: (t, espacio) =>
      alTocarLibre(t, espacio, espacio > (lectura?.reglas.espaciosPorTurno ?? 2)),
    tocarCompleto: () => undefined,
    cirugiaDe: (id) => (lectura ? cirugiaPorId(lectura, id) : null),
    tomada,
    hoja,
    pilaDeshacer: pila,
    tomar: (t) => {
      setMoviendo(null);
      setTomada(t);
    },
    abrir: (h) => {
      setFichaId(h?.tipo === "ficha" ? h.programacionId : null);
      setLeyenda(h?.tipo === "leyenda");
      if (h?.tipo === "elegir")
        setElegir({ turno: h.turno, espacio: h.lugar.espacio, extra: false });
      if (!h) {
        setPrestado(null);
        setElegir(null);
      }
    },
    ejecutar: async (op, o) => {
      const r = await correr(op, { soloRevisar: o?.soloRevisar });
      if (r.ok) {
        setElegir(null);
        setPrestado(null);
        hecho(
          o?.deshacer ? completarPaso(o.deshacer, r) : null,
          o?.exito ?? "Listo",
          undefined,
          r.avisos,
        );
      } else if (!r.choque)
        fallo(r, () => void contexto.ejecutar(op, { ...o, soloRevisar: true }), false, deQuien(op));
      return r;
    },
    deshacerUltimo,
    avisar: (texto) => avisar({ titulo: texto, tono: "acento" }),
  };

  // ── Pantalla ────────────────────────────────────────────────────────────────

  const enDia = !!lectura && lectura.lunes === lunesVer && lectura.dias.includes(dia);
  const servicio = lectura?.servicio ?? null;
  const color = colorDe({ color: servicio?.color ?? 0, opera: servicio?.opera ?? true });
  const estiloRaiz = {
    ["--mst-serv" as string]: `light-dark(${color.claro}, ${color.oscuro})`,
  } as CSSProperties;
  const ficha = fichaId && lectura ? cirugiaPorId(lectura, fichaId) : null;
  const n = totalCola(cola);
  const manana = sumarDias(hoy, 1);
  const puede = !!lectura?.puedeProgramar;

  const irAnterior = () => {
    if (vistaReal === "dia") setDia(sumarDias(dia, -1));
    else if (vistaReal === "semana") setDia(sumarDias(lunesDe(dia), -7));
    else setDia(sumarMeses(`${dia.slice(0, 8)}01`, -1));
  };
  const irSiguiente = () => {
    if (vistaReal === "dia") setDia(sumarDias(dia, 1));
    else if (vistaReal === "semana") setDia(sumarDias(lunesDe(dia), 7));
    else setDia(sumarMeses(`${dia.slice(0, 8)}01`, 1));
  };
  const ant =
    vistaReal === "dia"
      ? "Día anterior"
      : vistaReal === "semana"
        ? "Semana anterior"
        : "Mes anterior";
  const sig = ant.replace("anterior", "siguiente");
  const cambiarVista = (v: VistaTel) => {
    setVistaCruda(v);
    cuerpo.current?.scrollTo({ top: 0 });
  };
  const verDia = (d: string) => {
    setDia(d);
    setVistaCruda("dia");
    cuerpo.current?.scrollTo({ top: 0 });
  };

  const menu: ElementoMenu[] = [
    { etiqueta: "Ver mañana", icono: "calendario" as const, alElegir: () => verDia(manana) },
    {
      etiqueta: "Hojas de mañana",
      icono: "imprimir" as const,
      alElegir: () => setHojasFecha(manana),
    },
    {
      etiqueta: "Programaciones anteriores",
      icono: "reloj" as const,
      alElegir: () => router.push(RUTA_ANTERIORES),
    },
    ...(puede
      ? [
          {
            etiqueta: "Cirugías de la semana",
            icono: "lista" as const,
            alElegir: () => router.push(enlaceCirugias(lunesVer)),
          },
        ]
      : []),
    // En el teléfono, la mesa va a un toque en la barra de abajo.
    ...(telefono
      ? []
      : [
          {
            etiqueta: "Ver la mesa",
            icono: "cuadricula" as const,
            alElegir: () => router.push(RUTA_QUIROFANO_COLEGIADA),
          },
        ]),
    ...(solicitaExterna
      ? [
          "separador" as const,
          {
            etiqueta: "Solicitar cirugía",
            icono: "documento" as const,
            alElegir: () => router.push(RUTA_SOLICITAR_EXTERNA),
          },
          {
            etiqueta: "Mis solicitudes",
            icono: "bandeja" as const,
            alElegir: () => router.push(RUTA_MIS_SOLICITUDES),
          },
        ]
      : []),
    ...(rutaAjustes
      ? [
          "separador" as const,
          {
            etiqueta: "Salas y horario",
            icono: "engrane" as const,
            alElegir: () => router.push(rutaAjustes),
          },
        ]
      : []),
    "separador",
    { etiqueta: "Qué significa", icono: "info" as const, alElegir: () => setLeyenda(true) },
  ];

  const salasPropias = lectura?.salas.map((s) => s.nombre).join(", ") || "ninguna";
  const info = (
    <BurbujaIcono
      titulo="Qué se ve aquí"
      texto={`Solo las salas propias de ${servicio?.abreviatura ?? "tu servicio"} (${salasPropias}). Aquí se programa directo. Lo de ${servicio?.abreviatura ?? "tu servicio"} en salas de la colegiada se ve aparte, en lectura.`}
      className="mt-ib mst-info"
    >
      <Icono nombre="info" tamano={19} />
    </BurbujaIcono>
  );
  const botonDeshacer = (
    <button
      type="button"
      className="mt-ib"
      onClick={() => void deshacerUltimo()}
      disabled={!pila.length || ocupado || guardando || seDeshace}
      aria-label="Deshacer el último cambio"
      data-pista="Deshacer el último cambio"
      data-ms-deshacer=""
    >
      <Icono nombre="deshacer" tamano={19} />
    </button>
  );
  const botonMenu = (
    <Menu
      etiqueta="Más opciones de Mi servicio"
      opciones={menu}
      claseDisparador={telefono ? "qt-ib" : "mt-ib"}
      disparador={<Icono nombre="mas-opciones" tamano={telefono ? 22 : 20} />}
    />
  );
  const flechas = (
    <span className="mst-nav">
      <button
        type="button"
        className="mt-ib"
        onClick={irAnterior}
        aria-label={ant}
        data-pista={ant}
      >
        <Icono nombre="chevron-derecha" tamano={19} className="rotate-180" />
      </button>
      <h2 className="mst-rango" aria-live="polite">
        {tituloPeriodo(vistaReal, dia, lunesDe(dia))}
      </h2>
      <button
        type="button"
        className="mt-ib"
        onClick={irSiguiente}
        aria-label={sig}
        data-pista={sig}
      >
        <Icono nombre="chevron-derecha" tamano={19} />
      </button>
    </span>
  );
  const segmentos = (
    <span className="mst-seg">
      <ControlSegmentado
        etiqueta="Vista"
        valor={vistaReal}
        alCambiar={(v) => cambiarVista(v as VistaTel)}
        opciones={[
          { valor: "dia", etiqueta: "Día" },
          { valor: "semana", etiqueta: "Semana" },
          { valor: "mes", etiqueta: "Mes" },
        ]}
      />
    </span>
  );
  // Todas las del servicio en la semana. En el teléfono, un icono en el renglón del día (con texto,
  // el renglón crecería y bajaría los espacios) y su renglón en «⋯».
  const verCirugias = puede ? (
    <EnlaceTransicion
      href={enlaceCirugias(lunesVer)}
      transicion="avanzar"
      className={telefono ? "qt-ib" : "mst-pill"}
      aria-label={telefono ? "Cirugías de la semana" : undefined}
      data-pista="Cirugías de la semana"
      data-ms-cirugias=""
    >
      {telefono ? <Icono nombre="lista" tamano={21} /> : "Cirugías"}
    </EnlaceTransicion>
  ) : null;
  const botonHoy = (
    <button
      type="button"
      className="mst-hoy"
      onClick={() => {
        setDia(hoy);
        cuerpo.current?.scrollTo({ top: 0 });
      }}
    >
      Hoy
    </button>
  );
  const botonCola = (
    <button
      type="button"
      className={telefono ? "qt-bt" : "mst-pill"}
      data-tono={telefono ? "solido" : "acento"}
      data-crece={telefono ? "" : undefined}
      aria-haspopup="dialog"
      aria-expanded={colaAbierta}
      onClick={() => setColaAbierta(true)}
      data-boton-por-programar=""
      aria-label={`Por programar: ${n}`}
    >
      Por programar <b className={telefono ? "qt-cuenta" : undefined}>{n}</b>
    </button>
  );
  const barra = (
    <header className="mst-barra" data-modo="plegable">
      <div className="mst-fila mst-envuelve">
        <h1>Mi servicio</h1>
        {info}
        {flechas}
        {botonHoy}
        {verCirugias}
      </div>
      <div className="mst-fila mst-pills">
        {segmentos}
        {botonCola}
        {urgencias?.(datos.resto.urgencias)}
        <PendientesMs avisos={datos.avisos} zona={zona} alGuardar={() => void datos.recargar()} />
        <span className="mst-hueco" />
        {botonDeshacer}
        {botonMenu}
      </div>
    </header>
  );

  const publicada = lectura?.publicados[dia] ?? null;
  const publicacion = lectura?.publicaciones?.[dia] ?? null;
  const pasado = dia < hoy;
  const banda = lectura ? (
    <div className="mst-banda" data-banda-del-dia={dia}>
      {pasado ? (
        <span className="mst-tag">Día pasado</span>
      ) : publicada ? (
        <span className="mst-tag" data-tono="operada">
          <Icono nombre="cheque" tamano={12} /> Publicada
          {publicacion && publicacion.version > 1 ? ` · versión ${publicacion.version}` : ""}
        </span>
      ) : (
        <span className="mst-tag">Tentativa</span>
      )}
      {lectura.festivos[dia] ? (
        <span className="mst-tag" data-tono="fest">
          {lectura.festivos[dia]}
        </span>
      ) : null}
      <span className="mst-hueco" />
      <BotonesHojasDelDia fecha={dia} puedePublicar={puede} soloIconos />
    </div>
  ) : null;

  const vacio = (
    <div className="mst-vacio" data-ms-vacio="">
      <Icono nombre="bisturi" tamano={28} />
      <b>Tu servicio no tiene salas propias</b>
      <span>Lo tuyo en salas de la colegiada se ve en la mesa.</span>
      <EnlaceTransicion
        href={RUTA_QUIROFANO_COLEGIADA}
        transicion="avanzar"
        className="mst-enlace-b"
      >
        Ver la mesa
      </EnlaceTransicion>
    </div>
  );

  const interaccion: PropsInteraccion | null = lectura
    ? {
        lectura,
        modo,
        destinos: destinosEnMano ?? destinos,
        completo: levantada ? levantada.completo : completoTomada,
        moviendo: moviendo?.c.programacionId ?? null,
        faltaUsado: new Set(datos.avisos.faltaUsado.map((x) => x.cirugiaId)),
        alTocarChip: (c) => {
          // La que se está guardando aún no tiene ficha; un aviso que se queda no se tapa con esto.
          if (c.guardando)
            return setAviso((a) =>
              a?.fijo ? a : { titulo: SE_GUARDA, tono: "acento", n: (a?.n ?? 0) + 1 },
            );
          setErrorFicha(null);
          setFichaId(c.programacionId);
        },
        alTocarLibre,
        alTocarPrestado: (t, e) => {
          const x = t.espacios.find((y) => y.espacio === e)?.prestamo ?? null;
          setPrestado(x);
        },
      }
    : null;

  const tomadaCola = tomada && tomada.tipo !== "mover" ? tomada : null;
  const toma =
    tomadaCola || moviendo ? (
      <div className="mst-toma" role="status" data-ms-toma={moviendo ? "mover" : "colocar"}>
        <div
          className="mst-toma-t"
          data-ms-arrastrable={
            moviendo ? `chip:${moviendo.c.programacionId}` : `cola:${tomadaCola!.item.ref.id}`
          }
        >
          <b>
            {moviendo ? "Moviendo a " : "Colocando a "}
            {moviendo
              ? (moviendo.c.paciente.nombre ?? moviendo.c.paciente.iniciales)
              : (tomadaCola!.item.paciente.nombre ?? tomadaCola!.item.paciente.iniciales)}
          </b>
          <small>Toca un espacio verde</small>
        </div>
        {tomadaCola && !moviendo ? (
          <div className="mst-toma-c">
            <PasoDuracion
              valor={tomadaCola.duracionMin}
              alCambiar={(v) => setTomada({ ...tomadaCola, duracionMin: v })}
            />
            <BotonTurnoCompleto
              activo={tomadaCola.completo}
              alCambiar={(v) => setTomada({ ...tomadaCola, completo: v })}
              n={lectura?.reglas.espaciosPorTurno ?? 2}
            />
          </div>
        ) : null}
        {tomadaCola && !moviendo ? (
          <RetirarMs
            item={tomadaCola.item}
            alHecho={() => {
              setTomada(null);
              void datos.recargar();
            }}
          />
        ) : null}
        <button
          type="button"
          className="mst-pill"
          onClick={() => {
            setTomada(null);
            setMoviendo(null);
          }}
        >
          Cancelar
        </button>
      </div>
    ) : null;

  let cuerpoVista: ReactNode = null;
  if (!lectura || !interaccion) cuerpoVista = vacio;
  else if (vistaReal === "mes")
    cuerpoVista = (
      <VistaMesTel
        mes={mes.mes}
        dias={mes.dias}
        hoy={hoy}
        cargando={mes.cargando}
        alVerDia={verDia}
      />
    );
  else if (!enDia)
    cuerpoVista = (
      <p className="mt-calma" aria-busy="true">
        Cargando…
      </p>
    );
  else if (vistaReal === "dia")
    cuerpoVista = (
      <>
        <SelectorDias l={lectura} dia={dia} alElegir={setDia} />
        <VistaDiaTel
          p={interaccion}
          dia={dia}
          banda={
            <>
              {banda}
              <CambiosDelDiaMs fecha={dia} publicacion={publicacion} puede={puede} />
            </>
          }
          vacio={vacio}
        />
      </>
    );
  else
    cuerpoVista = <VistaSemanaRejilla p={interaccion} dia={dia} alVerDia={verDia} vacio={vacio} />;

  const tomadaId = tomadaCola?.item.ref.id ?? moviendo?.c.programacionId ?? null;
  const enfocar = tomadaId ? `${tomadaId}|${completoTomada}|${durTomada}` : null;
  const reimprimir = porReimprimir(publicacion?.cambios ?? []).length;
  const pantallaTelefono = () => {
    if (!lectura || !interaccion) return <div className="mst-cuerpo">{vacio}</div>;
    const p: PropsCalendarioMs = {
      ...interaccion,
      arrastrada: levantada?.programacionId ?? null,
      alVerColegiada: (f) =>
        navegar(`${RUTA_QUIROFANO_COLEGIADA}?vista=dia&dia=${encodeURIComponent(f)}`, "avanzar"),
    };
    const semanaDe = (l: string) => Array.from({ length: 7 }, (_, i) => sumarDias(l, i));
    const enMes = vistaReal === "mes";
    const irA = (f: string) => setDia(f);
    const pasoAnterior = enMes ? sumarMeses(`${dia.slice(0, 8)}01`, -1) : sumarDias(dia, -7);
    const pasoSiguiente = enMes ? sumarMeses(`${dia.slice(0, 8)}01`, 1) : sumarDias(dia, 7);
    const enHoy = enMes ? dia.slice(0, 7) === hoy.slice(0, 7) : dia === hoy;
    const lista = enDia ? tarjetasDelDia(p, dia) : null;
    const cal =
      !enDia || enMes || !lectura.salas.length
        ? null
        : vistaReal === "dia"
          ? calendarioDelDia(p, dia)
          : calendarioDeSemana(p, verDia);
    return (
      <>
        {enMes ? null : (
          <TiraDias
            dias={diasDeTira(semanaDe(lunesVer), hoy, lectura)}
            anterior={diasDeTira(semanaDe(sumarDias(lunesVer, -7)), hoy, null)}
            siguiente={diasDeTira(semanaDe(sumarDias(lunesVer, 7)), hoy, null)}
            elegido={dia}
            alElegir={irA}
            alSemana={(paso) => irA(sumarDias(dia, 7 * paso))}
          />
        )}
        <RenglonDia
          titulo={
            enMes
              ? tituloPeriodo("mes", dia, lunesVer)
              : dia.slice(0, 7) === hoy.slice(0, 7)
                ? `${mayuscula(DIAS_SEMANA[diaSemana(dia)])} ${Number(dia.slice(8))}`
                : tituloPeriodo("dia", dia, lunesVer)
          }
          alHoy={enHoy ? undefined : () => irA(hoy)}
          anterior={{
            etiqueta: enMes ? "Mes anterior" : "Semana anterior",
            alTocar: () => irA(pasoAnterior),
          }}
          siguiente={{
            etiqueta: enMes ? "Mes siguiente" : "Semana siguiente",
            alTocar: () => irA(pasoSiguiente),
          }}
          acciones={
            <>
              {verCirugias}
              <BotonIcono
                icono="imprimir"
                etiqueta="Hojas del día"
                cuenta={puede ? reimprimir : 0}
                aria-haspopup="dialog"
                onClick={() => setHojasFecha(dia)}
                data-ms-hojas=""
              />
            </>
          }
        >
          {!enMes && lectura.festivos[dia] ? (
            <span className="qt-pil" data-tono="naranja">
              {lectura.festivos[dia]}
            </span>
          ) : null}
          {!enMes && pasado ? <span className="qt-pil">Pasado</span> : null}
          <AvisoJuntaMs fase={lectura.faseJunta} />
        </RenglonDia>
        {!lectura.salas.length && !lectura.franjaColegiada.length ? (
          <div className="mst-cuerpo">{vacio}</div>
        ) : enMes ? (
          <MesTelefono
            mes={mes.mes}
            dias={celdasDelMes(mes.mes, hoy, mes.dias)}
            elegido={dia}
            alElegir={irA}
            cargando={mes.cargando}
            titulo={`${mayuscula(DIAS_SEMANA[diaSemana(dia)])} ${Number(dia.slice(8))}`}
            accion={
              <button type="button" className="qt-bt" onClick={() => verDia(dia)}>
                Abrir día
              </button>
            }
            tarjetas={lista}
          />
        ) : cal && cal.columnas.length ? (
          <CalendarioTelefono
            key={vistaReal}
            etiqueta={
              vistaReal === "dia"
                ? "Salas del día: desliza para ver las demás"
                : "Semana: desliza para ver los demás días"
            }
            columnas={cal.columnas}
            grupos={cal.grupos}
            ancho={vistaReal === "dia" ? 0.86 : 0.7}
            activa={vistaReal === "semana" ? dia : null}
            alVer={irA}
            enfocar={enfocar}
            datos={
              vistaReal === "dia" ? { "data-ms-vista-dia": dia } : { "data-ms-semana": lunesVer }
            }
          />
        ) : (
          <div className="mst-cuerpo">
            {enDia ? (
              lectura.salas.length ? (
                <p className="mt-calma">Ninguna sala propia abre este día.</p>
              ) : (
                vacio
              )
            ) : (
              <p className="mt-calma" aria-busy="true">
                Cargando…
              </p>
            )}
          </div>
        )}
      </>
    );
  };
  const tomaTelefono =
    tomadaCola || moviendo ? (
      <BarraToma
        titulo={`${moviendo ? "Mover a" : "Colocar a"} ${
          (moviendo ? moviendo.c.paciente : tomadaCola!.item.paciente).nombre ??
          (moviendo ? moviendo.c.paciente : tomadaCola!.item.paciente).iniciales
        }`}
        sub="Toca un lugar verde"
        alCancelar={() => {
          setTomada(null);
          setMoviendo(null);
        }}
        datos={{ "data-ms-toma": moviendo ? "mover" : "colocar" }}
      >
        {tomadaCola && !moviendo ? (
          <PasoDuracion
            valor={tomadaCola.duracionMin}
            alCambiar={(v) => setTomada({ ...tomadaCola, duracionMin: v })}
          />
        ) : null}
        <BotonTurnoCompleto
          activo={completoTomada}
          alCambiar={(v) =>
            moviendo
              ? setMoviendo({ ...moviendo, completo: v })
              : setTomada({ ...tomadaCola!, completo: v })
          }
          n={lectura?.reglas.espaciosPorTurno ?? 2}
        />
        {tomadaCola && !moviendo ? (
          <RetirarMs
            item={tomadaCola.item}
            alHecho={() => {
              setTomada(null);
              void datos.recargar();
            }}
          />
        ) : null}
      </BarraToma>
    ) : null;

  const fichaTurno = ficha && lectura ? turnoDeProgramacion(lectura, ficha.programacionId) : null;

  // En el teléfono, el que se queda con alguien por colocar: arriba taparía los días que hay que tocar. Al soltarla no se
  // mueve. El que se va solo sigue arriba: abajo dejaría sin lugar al calendario en los más chicos.
  const [lugarAviso, setLugarAviso] = useState({ n: 0, abajo: false });
  if (aviso) {
    const abajo =
      telefono &&
      !!aviso.fijo &&
      (!!tomaTelefono || (lugarAviso.n === aviso.n && lugarAviso.abajo));
    if (lugarAviso.n !== aviso.n || lugarAviso.abajo !== abajo)
      setLugarAviso({ n: aviso.n, abajo });
  }
  const avisoAbajo = telefono && lugarAviso.abajo;
  const notificacion = (
    <Notificacion
      key={aviso?.n}
      visible={!!aviso}
      alCerrar={cerrarAviso}
      titulo={aviso?.titulo ?? ""}
      mensaje={aviso?.mensaje}
      deQuien={aviso?.deQuien}
      icono={aviso?.tono === "rojo" ? "error" : aviso?.tono === "naranja" ? "atencion" : "exito"}
      tono={aviso?.tono ?? "verde"}
      duracion={aviso?.fijo ? 0 : duracionDeAviso(5000, aviso?.titulo, aviso?.mensaje)}
      posicion={avisoAbajo ? "abajo" : "pantalla"}
      accion={
        aviso?.deshacer && !seDeshace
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
  );

  return (
    <ContextoMs.Provider value={contexto}>
      <section
        className="mt mst"
        data-ms="telefono"
        data-ms-modo={modo}
        data-ms-vista={vistaReal}
        aria-label="Mi servicio"
        aria-busy={datos.cargando || ocupado || undefined}
        data-ms-leyendo={datos.deMemoria ? "" : undefined}
        style={estiloRaiz}
      >
        {telefono ? (
          <CabeceraTelefono
            titulo="Mi servicio"
            vista={vistaReal}
            alVista={(v) => setVistaCruda(v as VistaTel)}
          >
            {puede || datos.avisos.faltaUsado.length ? (
              <CampanaMs
                avisos={datos.avisos}
                zona={zona}
                alGuardar={() => void datos.recargar()}
              />
            ) : null}
            {botonMenu}
          </CabeceraTelefono>
        ) : (
          barra
        )}
        <FranjaLiberar
          inicial={oficial}
          rutaMesa={RUTA_QUIROFANO_COLEGIADA}
          conNombre
          clave={datos.version}
          quieto={!!arrastre.activo}
          oculta={telefono && !!(tomada || moviendo)}
          corta={telefono}
        />
        {datos.error ? (
          <p className="mt-aviso mst-error" data-tono="error" role="alert">
            {datos.error}
          </p>
        ) : null}
        {telefono ? (
          <>
            {pantallaTelefono()}
            {avisoAbajo ? <div className="mst-aviso-abajo">{notificacion}</div> : null}
            {tomaTelefono ?? (
              <PieTelefono>
                {puede ? (
                  <BotonIcono
                    icono="deshacer"
                    etiqueta="Deshacer el último cambio"
                    onClick={() => void deshacerUltimo()}
                    disabled={!pila.length || ocupado || guardando || seDeshace}
                    data-ms-deshacer=""
                  />
                ) : null}
                {botonCola}
                {urgencias?.(datos.resto.urgencias)}
              </PieTelefono>
            )}
          </>
        ) : (
          <div ref={cuerpo} className="mst-cuerpo" data-ms-vista-cuerpo={vistaReal}>
            {lectura ? <AvisoJuntaMs fase={lectura.faseJunta} /> : null}
            {toma}
            {cuerpoVista}
          </div>
        )}
        {datos.deMemoria ? <DeMemoriaMs /> : null}
        <CapaArrastre ref={copia} titulo={levantada?.titulo ?? ""} sub={levantada?.sub ?? ""} />
      </section>

      <HojaPorProgramar
        abierta={colaAbierta}
        alCerrar={() => setColaAbierta(false)}
        cola={cola}
        pestana={pestana}
        alPestana={setPestana}
        filtro={filtro}
        alFiltro={setFiltro}
        zona={zona}
        hoy={hoy}
        puedeProgramar={puede}
        alTomar={tomar}
        alGuardar={() => void datos.recargar()}
        arrastrandoId={arrastre.activo?.tipo === "cola" ? arrastre.activo.refId : null}
        alSugerido={(p) => acomodar(p, [])}
      />
      {lectura ? (
        <>
          <HojaElegir
            lugar={
              elegir && {
                ...elegir,
                // Siempre el turno de la lectura más nueva (otro pudo ocupar algo mientras).
                turno:
                  lectura.turnos.find(
                    (t) =>
                      t.salaId === elegir.turno.salaId &&
                      t.fecha === elegir.turno.fecha &&
                      t.turno === elegir.turno.turno,
                  ) ?? elegir.turno,
              }
            }
            lectura={lectura}
            cola={cola}
            alCerrar={() => setElegir(null)}
            alElegir={(i, completo) => {
              if (!elegir) return;
              const t = elegir.turno;
              programarItem(
                i,
                {
                  salaId: t.salaId,
                  fecha: t.fecha,
                  turno: t.turno,
                  espacio: completo ? 1 : elegir.espacio,
                  ...(completo ? { completo: true } : {}),
                },
                duracionDeItem(i),
              );
            }}
          />
          <FichaTel
            cirugia={ficha}
            lectura={lectura}
            cirujanos={carga.cirujanos}
            sinComoSale={datos.resto.sinComoSale}
            sinIngresar={datos.resto.sinIngresar}
            ocupado={ocupado}
            error={errorFicha}
            alCerrar={() => {
              setFichaId(null);
              setErrorFicha(null);
            }}
            acciones={{
              alMover: () => {
                if (!ficha) return;
                setTomada(null);
                setMoviendo({ c: ficha, completo: false });
                setFichaId(null);
              },
              alSubirBajar: (paso) => {
                if (!ficha || !fichaTurno) return;
                const x = ordenAlSubirBajar(fichaTurno.turno, ficha.programacionId, paso);
                if (x) ordenar(fichaTurno.turno, x.antes, x.orden, ficha.programacionId);
              },
              alDesprogramar: () => ficha && desprogramar(ficha),
              alDuracion: (v) => ficha && duracion(ficha, v),
              alCompleto: (v) => {
                if (!ficha || !fichaTurno) return;
                moverA(
                  { c: ficha, completo: v },
                  {
                    salaId: fichaTurno.turno.salaId,
                    fecha: fichaTurno.turno.fecha,
                    turno: fichaTurno.turno.turno,
                    espacio: 1,
                    completo: v,
                  },
                );
              },
              alGuardar: () => {
                void datos.recargar();
                // «N sin código» y «N sin cierre» de la barra los arma la página.
                router.refresh();
              },
            }}
          />
          {prestado ? (
            <FichaPrestado prestamo={prestado} alCerrar={() => setPrestado(null)} />
          ) : null}
        </>
      ) : null}
      <HojaLeyenda abierta={leyenda} alCerrar={() => setLeyenda(false)} />
      <HojaHojasDelDia
        fecha={hojasFecha}
        alCerrar={() => setHojasFecha(null)}
        puedePublicar={puede}
      >
        {hojasFecha ? (
          <CambiosDelDiaMs
            fecha={hojasFecha}
            publicacion={lectura?.publicaciones?.[hojasFecha] ?? null}
            puede={puede}
          />
        ) : null}
      </HojaHojasDelDia>
      {tarjetaDeCola}
      {tarjetaDeLugar}
      {pideCodigo ? (
        <Modal
          abierto
          alCerrar={() => setPideCodigo(null)}
          titulo="Falta el código"
          descripcion={pideCodigo.complemento || "Cirugía"}
        >
          <CapturaCodigo
            item={
              {
                ref: pideCodigo.ref,
                complemento: pideCodigo.complemento,
                codigo: null,
                faltaCodigo: pideCodigo.falta,
              } as unknown as ItemCola
            }
            falta={pideCodigo.falta}
            textoBoton="Guardar y seguir"
            zona={zona}
            alCambiar={() => void datos.recargar()}
            alCancelar={() => setPideCodigo(null)}
            alFallar={(mensaje) => {
              if (pideAhora.current !== pideCodigo)
                avisar({
                  titulo: "No se guardó el código",
                  mensaje,
                  deQuien: nombreDe(pideCodigo.paciente),
                  tono: "naranja",
                  fijo: true,
                });
            }}
            alListo={() => {
              // Su código ya quedó, aunque no siga: no se vuelve a pedir.
              if (pideCodigo.falta.operacion) conCodigo.current.add(pideCodigo.ref.id);
              if (pideAhora.current !== pideCodigo) return void datos.recargar();
              setPideCodigo(null);
              pideCodigo.seguir();
            }}
          />
        </Modal>
      ) : null}
      <Alerta
        abierto={!!pregunta}
        alCerrar={() => setPregunta(null)}
        titulo={pregunta?.titulo ?? ""}
        mensaje={pregunta?.mensaje}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setPregunta(null) },
          {
            etiqueta: pregunta?.etiqueta ?? "Aceptar",
            estilo: pregunta?.destructiva ? "destructiva" : "normal",
            alElegir: () => {
              const p = pregunta;
              setPregunta(null);
              p?.hacer();
            },
          },
        ]}
      />
      {avisoAbajo ? null : notificacion}
    </ContextoMs.Provider>
  );
}

const masTarde = (a: string, b: string) => (a > b ? a : b);

/** Los días del Mes desde el lunes de su primera semana. */
function celdasDelMes(mes: string, hoy: string, dias: DiaMesMs[] | null): DiaMesCal[] {
  const por = new Map((dias ?? []).map((d) => [d.fecha, d]));
  const fin = sumarMeses(mes, 1);
  const out: DiaMesCal[] = [];
  for (let f = lunesDe(mes); f < fin; f = sumarDias(f, 1)) {
    const d = por.get(f);
    out.push({
      fecha: f,
      numero: Number(f.slice(8)),
      fuera: f < mes,
      hoy: f === hoy,
      festivo: d?.festivo,
      ocupacion: d?.ocupacion ?? {},
      etiqueta: [
        diaCorto(f),
        d?.festivo,
        d ? plural(d.cirugias, "cirugía", "cirugías") : null,
        ...Object.entries(d?.ocupacion ?? {}).map(([t, n]) => `${t} ${n} % ocupado`),
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return out;
}

/** «10:30–12:29» de un inicio y fin ISO en la zona de la unidad. */
function textoHorasIso(inicio: string, fin: string, zona: string): string {
  const aMin = (iso: string) => {
    const t = new Date(iso);
    if (Number.isNaN(t.getTime())) return null;
    const p = paredEn(t, zona);
    return Number(p.slice(11, 13)) * 60 + Number(p.slice(14, 16));
  };
  const a = aMin(inicio);
  const b = aMin(fin);
  return a === null || b === null ? "" : textoHoras(a, b < a ? b + 1440 : b);
}
