"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { Alerta, Boton, Icono, Modal, Notificacion, useZona } from "@/componentes/ui";
import { duracionDeAviso } from "@/lib/dominio/quirofano/duracion-aviso";
import { inicioDeMes, lunesDe, sumarDias, sumarMeses } from "@/lib/dominio/quirofano/dia";
import { proponerEspacios } from "@/lib/dominio/quirofano/mesa/acomodo";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { armarEspacios, filasDeTurno } from "@/lib/dominio/quirofano/mesa/espacios";
import type {
  AvisoMesa,
  BandejaMesa,
  CirugiaMesa,
  DiaMes,
  ItemCola,
  LecturaMesa,
  ResultadoMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { llegueAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { BarraMesa, EncabezadoMesa, type VistaMesaUi } from "./BarraMesa";
import { ControlTiempoSala } from "./TiempoDeSala";
import {
  deLaCola,
  duracionDe,
  textoDeSuspendida,
  YA_NO_ESTA,
} from "@/lib/dominio/quirofano/mesa/cola";
import {
  RUTA_COLEGIADAS_ANTERIORES,
  RUTA_COLEGIADAS_ANTERIORES_PIN,
} from "@/lib/dominio/quirofano/copias";
import type { LecturaCirugias } from "@/lib/dominio/quirofano/mesa/cirugias";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { enFecha, permisosDeLaSemana, permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import { useLugaresMesa, type LoVistoMesa } from "./useLugaresMesa";
import { crearClaves } from "./claves";
import { useAlSoltarLlegada } from "../mi-servicio/useAlSoltarLlegada";
import { CapturaCodigo, faltaCodigoDe } from "./CapturaCodigo";
import { ChipServicio } from "./ChipServicio";
import { veLasCirugias, type Regreso } from "./CirugiasSemana";
import { AvisosMesa } from "./autorizar/AvisosMesa";
import { ProveedorCompromisos } from "./compromisos/contexto";
import { HojaCompromiso } from "./compromisos/HojaCompromiso";
import { VistaCompromisos } from "./compromisos/VistaCompromisos";
import {
  Contexto,
  type ContextoMesa,
  type HojaMesa,
  type ModoPanel,
  type OpcionesEjecutar,
  type PropuestaMesa,
} from "./contexto";
import { FichaCirugia } from "./FichaCirugia";
import { HojaCola } from "./HojaCola";
import { HojaPedirLugar } from "./HojaPedirLugar";
import { BotonOficial } from "./impresos/BotonOficial";
import { FranjaLiberar } from "./oficial/FranjaLiberar";
import { PanelBandeja, pendientesDeBandeja } from "./PanelBandeja";
import { PanelJefe } from "./PanelJefe";
import { TiraColas } from "./PanelColas";
import { PanelModerador, enJunta } from "./PanelModerador";
import { Pistas } from "./Pistas";
import { PREF_PANEL, usePreferencia } from "./preferencias";
import { RanuraRequisitos } from "./RanuraRequisitos";
import { MesaTelefono } from "./telefono/MesaTelefono";
import {
  claveTurno,
  diaCortoTitulo,
  duracionDeTomada,
  duracionTexto,
  evaluarSoltar,
  mapaServicios,
  pacienteCorto,
  plural,
  revisarLugar,
  servicioDeTomada,
  type Tomada,
} from "./util";
import { VistaDia } from "./VistaDia";
import { VistaMes } from "./VistaMes";
import { VistaSemana } from "./VistaSemana";
import { VistaTodos } from "./VistaTodos";
import { CapaArrastre } from "../mi-servicio/arrastre/CapaArrastre";
import {
  useArrastreMs,
  type DestinoArrastreMs,
  type OrigenArrastreMs,
} from "../mi-servicio/arrastre/useArrastreMs";
import "./mesa.css";
// La copia que sigue al puntero y las marcas de los destinos son las de «Mi servicio».
import "../mi-servicio/mi-servicio.css";

export interface PropsMesa {
  lectura: LecturaMesa;
  cola: ItemCola[];
  vista: "semana" | "dia" | "mes" | "todos" | "compromisos";
  /** Día abierto en la vista Día («AAAA-MM-DD»). */
  dia?: string;
  /** Lo que espera a quien mira (Me piden, propuestas, por autorizar). */
  bandeja?: BandejaMesa;
  /** Los avisos sin leer, leídos con la mesa (llegar después movería el calendario). */
  avisos?: AvisoMesa[];
  /** La programación oficial que toca, solo a moderadores (la franja «Liberar la de mañana»). */
  oficial?: LecturaOficial | null;
  /** «Todas las cirugías» de la semana leída: llegan detrás de la mesa. */
  cirugias?: Promise<LecturaCirugias | null> | null;
  /** La vista Mes: los días del mes y su primer día. */
  mes?: DiaMes[] | null;
  mesInicio?: string;
  /** Hoy en la unidad («AAAA-MM-DD»). */
  hoy?: string;
  /** «Subir cirugía» (médico de la colegiada: el formulario corto). */
  enlaceSubir?: string | null;
  /** Lo que va al inicio de la barra (volver, píldora del marco). */
  inicioBarra?: ReactNode;
  /** Se llegó a las cirugías desde «Mi servicio»: el regreso, con un toque. */
  regreso?: Regreso | null;
  /**
   * Va dentro de la app (bloque Quirófano): en el teléfono, la barra de arriba lleva el selector de
   * bloques; sin esto (gente de la colegiada con nombre y PIN), `inicioBarra`.
   */
  dentroDeLaApp?: boolean;
  /** A dónde lleva el engrane del moderador (por omisión, /colegiada/configuracion). */
  rutaConfiguracion?: string;
  /** `?programar=<cirugía>` («Reprogramar»): llega tomada; si algo la detiene, se abre su detalle. */
  programarInicial?: string | null;
  /** Sube con cada llegada con la mesa ya armada: se suelta la anterior y se toma la nueva. */
  llegada?: number;
  /** La que llegó ya no está tomada. */
  alSoltarLlegada?: () => void;
}

const BANDEJA_VACIA: BandejaMesa = { porAutorizar: [], mePiden: [], propuestas: [] };

/** Teléfono: bajo 700 px (un plegable abierto o una tableta ya llevan la mesa de escritorio). */
const TELEFONO = "(max-width: 699px)";
const suscribirAncho = (cb: () => void) => {
  const q = window.matchMedia(TELEFONO);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};
const esAngosto = () => window.matchMedia(TELEFONO).matches;

/** Bajo este ancho de la mesa (plegable abierto, tableta) el panel va como hoja desde abajo. */
const ANCHO_HOJA = 1000;
/** Desde este ancho de la mesa el panel va fijo (proyector, monitor grande). */
const ANCHO_FIJO = 1500;
/** En la junta el moderador lo lleva fijo desde aquí (laptop amplia o proyector). */
const ANCHO_FIJO_JUNTA = 1300;

const VISTAS: readonly VistaMesaUi[] = ["semana", "dia", "mes", "todos", "compromisos"];

/**
 * Manda la vista que dice la dirección: cambia sin pasar por el servidor y, al volver con «atrás» o al
 * plegar el aparato, lo que leyó el servidor es de la anterior. Si no la dice, la que se leyó.
 */
function vistaDeLaDireccion(consulta: URLSearchParams, leida: PropsMesa["vista"]) {
  const v = VISTAS.find((x) => x === consulta.get("vista"));
  if (v) return v;
  return leida === "todos" ? "semana" : leida;
}

/**
 * La mesa de la colegiada (P1): barra con el momento del ciclo y los pasos de la junta; panel
 * izquierdo (jefe: Mi cola; moderador: el orden del día); al centro la mesa en Semana, Día, Mes o
 * Todos con desplazamiento propio (encabezados y salas fijos); lo que espera respuesta se abre desde
 * la barra de arriba. El calendario manda: el panel va fijo solo con ancho de sobra (o en la junta);
 * si no, una tira angosta con un cajón encima de la mesa, y en un plegable o tableta, una hoja
 * desde abajo. Bajo 700 px se monta la versión de teléfono (P2).
 */
export function Mesa(props: PropsMesa) {
  const angosto = useSyncExternalStore(suscribirAncho, esAngosto, () => false);
  const { consulta } = useDireccionPropia();
  return (
    <ProveedorCompromisos lectura={props.lectura}>
      {angosto ? (
        <MesaTelefono
          lectura={props.lectura}
          cola={props.cola}
          avisos={props.avisos}
          oficial={props.oficial ?? null}
          cirugias={props.cirugias}
          inicio={props.dentroDeLaApp ? undefined : props.inicioBarra}
          vista={vistaDeLaDireccion(consulta, props.vista)}
          dia={props.dia}
          enlaceSubir={props.enlaceSubir}
          rutaConfiguracion={props.rutaConfiguracion}
          rutaAnteriores={rutaDeAnteriores(props.dentroDeLaApp)}
          regreso={props.regreso}
          programar={props.programarInicial}
          llegada={props.llegada}
          alSoltarLlegada={props.alSoltarLlegada}
        />
      ) : (
        <MesaEscritorio {...props} />
      )}
    </ProveedorCompromisos>
  );
}

/** Las colegiadas anteriores se abren por donde se entró: dentro de la app o en /colegiada. */
const rutaDeAnteriores = (dentroDeLaApp?: boolean) =>
  dentroDeLaApp ? RUTA_COLEGIADAS_ANTERIORES : RUTA_COLEGIADAS_ANTERIORES_PIN;

function MesaEscritorio({
  lectura,
  dentroDeLaApp,
  cola,
  vista: vistaInicial,
  dia: diaInicial,
  bandeja = BANDEJA_VACIA,
  avisos,
  oficial = null,
  cirugias,
  mes = null,
  mesInicio,
  hoy: hoyDado,
  enlaceSubir = null,
  inicioBarra,
  regreso = null,
  rutaConfiguracion,
  programarInicial = null,
  llegada = 0,
  alSoltarLlegada,
}: PropsMesa) {
  const router = useRouter();
  const ruta = usePathname();
  const { poner, consulta } = useDireccionPropia();
  const [, iniciar] = useTransition();
  const zona = useZona();
  const hoy = hoyDado ?? lectura.generadoEn.slice(0, 10);
  const moderador = lectura.rol === "moderador";
  const juntaViva = moderador && enJunta(lectura.fase);
  const suVista = vistaDeLaDireccion(consulta, vistaInicial);
  const vistaPedida = suVista === "todos" && !veLasCirugias(lectura) ? "semana" : suVista;
  const suDia = consulta.get("dia");
  const diaPedido = suDia && lectura.dias.includes(suDia) ? suDia : null;
  const diaLeido = diaInicial && lectura.dias.includes(diaInicial) ? diaInicial : null;
  const [vista, setVista] = useState<VistaMesaUi>(vistaPedida);
  const [dia, setDia] = useState(diaPedido ?? diaLeido ?? lectura.dias[0] ?? hoy);
  const alLlegar = (): { tomada?: Tomada; hoja?: HojaMesa; aviso?: string } => {
    if (!programarInicial) return {};
    const item = deLaCola(cola, programarInicial);
    if (!item) return { aviso: YA_NO_ESTA };
    const { apartar } = permisosDeLaSemana(lectura, lectura.rol, {
      esSuyo: true,
      turnoDeSuServicio: false,
    });
    // Si algo la detiene no se toma: su detalle dice por qué.
    if (!item.protocolo.completo || !apartar) return { hoja: { tipo: "detalle", item } };
    if (faltaCodigoDe(item)) return { hoja: { tipo: "codigo", item } };
    return { tomada: { tipo: "cola", item, duracionMin: duracionDe(item), completo: false } };
  };
  const [llego] = useState(alLlegar);
  const [tomada, setTomada] = useState<Tomada | null>(llego.tomada ?? null);
  const [arrastrada, setArrastrada] = useState<Tomada | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const copia = useRef<HTMLDivElement>(null);
  const [hoja, setHoja] = useState<HojaMesa | null>(llego.hoja ?? null);
  const [paso, setPaso] = useState(2);
  const [servicioEnTurno, setServicioEnTurno] = useState<string | null>(null);
  const [resaltar, setResaltar] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<{ sh: string; propuestas: PropuestaMesa[] } | null>(
    null,
  );
  const [derecha, setDerecha] = useState(false);
  const [cajon, setCajon] = useState(false);
  /** Se plegó solo al tomar una cirugía: «Cancelar» lo vuelve a abrir. */
  const [reabrir, setReabrir] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [prefPanel, ponerPrefPanel] = usePreferencia(PREF_PANEL);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(
    llego.aviso ? { texto: llego.aviso, n: 1 } : null,
  );
  const [forzar, setForzar] = useState<{ mensaje: string; resolver(v: boolean): void } | null>(
    null,
  );

  const [claves] = useState(crearClaves);
  useEffect(() => claves.olvidar(), [claves, lectura]);
  const nombreDeSala = useCallback(
    (id: string) => lectura.salas.find((s) => s.id === id)?.nombre,
    [lectura],
  );
  const { lugares, tarjeta: tarjetaDeLugar } = useLugaresMesa(
    zona,
    lectura.generadoEn,
    nombreDeSala,
  );

  // Cambió la dirección (flechas, Mes, «atrás») o lo que leyó el servidor: se ve lo que dice la dirección.
  const direccion = consulta.toString();
  const [pedida, setPedida] = useState({ vista: vistaInicial, dia: diaInicial, direccion });
  const otraLectura = pedida.vista !== vistaInicial || pedida.dia !== diaInicial;
  if (otraLectura || pedida.direccion !== direccion) {
    setPedida({ vista: vistaInicial, dia: diaInicial, direccion });
    setVista(vistaPedida);
    const d = diaPedido ?? (otraLectura ? diaLeido : null);
    if (d) setDia(d);
  }
  // Llegó la mesa con el cambio: lo que se soltó ya está en su lugar.
  const [leida, setLeida] = useState(lectura);
  if (leida !== lectura) {
    setLeida(lectura);
    setMoviendo(null);
  }
  // La lectura cambió (otra semana, o en vivo): lo tomado y el borrador ya no valen.
  const lunes = lectura.lunes;
  const [lunesVisto, setLunesVisto] = useState(lunes);
  if (lunesVisto !== lunes) {
    setLunesVisto(lunes);
    setTomada(null);
    setBorrador(null);
    if (!lectura.dias.includes(dia)) setDia(diaInicial ?? lectura.dias[0]);
  }
  const [llegadaVista, setLlegadaVista] = useState(llegada);
  if (llegada !== llegadaVista) {
    setLlegadaVista(llegada);
    const x = alLlegar();
    setTomada(x.tomada ?? null);
    setHoja(x.hoja ?? null);
    setAviso((a) => (x.aviso ? { texto: x.aviso, n: (a?.n ?? 0) + 1 } : null));
    setBorrador(null);
    setCajon(false);
    setDerecha(false);
    setReabrir(false);
  }
  useAlSoltarLlegada(
    programarInicial,
    tomada?.tipo === "cola" ? tomada.item.ref.id : null,
    alSoltarLlegada,
  );

  const servicios = useMemo(() => mapaServicios(lectura), [lectura]);
  const salas = useMemo(() => new Map(lectura.salas.map((s) => [s.id, s])), [lectura]);
  const mapaBorrador = useMemo(() => {
    const out = new Map<string, Map<number, PropuestaMesa>>();
    for (const p of borrador?.propuestas ?? []) {
      const k = claveTurno(p.salaId, p.fecha, p.turno);
      if (!out.has(k)) out.set(k, new Map());
      out.get(k)!.set(p.espacio, p);
    }
    return out;
  }, [borrador]);
  const turnos = useMemo(() => {
    const out = new Map<string, TurnoMesa>(
      lectura.turnos.map((t) => [claveTurno(t.salaId, t.fecha, t.turno), t]),
    );
    const n = lectura.reglas.espaciosPorTurno;
    for (const [k, props] of mapaBorrador) {
      const t = out.get(k);
      if (!t) continue;
      const filas = [
        ...filasDeTurno(t),
        ...[...props.values()].map((p) => ({
          espacio: p.espacio,
          duracionMin: p.duracionMin,
          turnoCompleto: p.completo,
          horaFija: false,
        })),
      ];
      const armado = armarEspacios(t, filas, n, lectura.reglas.extraSiSobranMin);
      out.set(k, {
        ...t,
        ...armado,
        turnoCompleto: t.turnoCompleto || filas.some((f) => f.turnoCompleto),
      });
    }
    return out;
  }, [lectura, mapaBorrador]);

  const cirugiaDe = (id: string): CirugiaMesa | null => {
    for (const t of lectura.turnos)
      for (const e of t.espacios) if (e.cirugia?.programacionId === id) return e.cirugia;
    return lectura.fueraDeTurno.find((c) => c.programacionId === id) ?? null;
  };

  const refrescar = useCallback(() => iniciar(() => router.refresh()), [router]);
  const avisar = useCallback(
    (texto: string) => setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 })),
    [],
  );

  const ejecutar = useCallback(
    async (
      f: () => Promise<ResultadoMesa<object> | null>,
      op: OpcionesEjecutar = {},
    ): Promise<boolean> => {
      const correr = async (g: () => Promise<ResultadoMesa<object> | null>) => {
        setOcupado(true);
        try {
          return await g().catch(fallaDeAccionCallada);
        } finally {
          setOcupado(false);
        }
      };
      let r = await correr(f);
      if (r && !r.ok && r.codigo === "confirmar_forzar" && op.conForzar) {
        const mensaje = r.mensaje;
        const sigue = await new Promise<boolean>((resolver) => setForzar({ mensaje, resolver }));
        if (!sigue) return false;
        const conForzar = op.conForzar;
        r = await correr(() => conForzar(true));
      }
      if (!r) {
        avisar(noSabemosSi());
        return false;
      }
      if (r.ok) {
        refrescar();
        const textos = [op.exito, ...r.avisos].filter(Boolean);
        if (textos.length) avisar(textos.join(" · "));
        return true;
      }
      if (r.choque) {
        // La tarjeta ya dijo qué hay y quién la cambió: se vuelve a leer y se ve.
        op.alChocar?.(r.choque, (r as { dejo?: boolean }).dejo === true);
        refrescar();
        return false;
      }
      (op.alFallar ?? avisar)(r.mensaje);
      if (r.codigo === "conflicto" || r.codigo === "ocupado" || r.codigo === "no_existe")
        refrescar();
      return false;
    },
    [avisar, refrescar],
  );

  // Auto-presente: quien abre la mesa durante la junta queda presente («En la app · HH:MM»).
  const ciclo = lectura.ciclo;
  const yaLlegue = useRef<string | null>(null);
  useEffect(() => {
    if (lectura.fase !== "en_sesion" || !ciclo || yaLlegue.current === ciclo.id) return;
    yaLlegue.current = ciclo.id;
    void llegueAccion({ cicloId: ciclo.id }).catch(fallaDeAccionCallada);
  }, [lectura.fase, ciclo]);

  const modo: ModoPanel =
    ancho > 0 && ancho < ANCHO_HOJA
      ? "hoja"
      : prefPanel === "fijo" || prefPanel === "tira"
        ? prefPanel
        : ancho >= ANCHO_FIJO || (juntaViva && ancho >= ANCHO_FIJO_JUNTA)
          ? "fijo"
          : "tira";
  const encima = modo !== "fijo" && cajon;

  // Esc suelta lo que se está colocando; si no, cierra lo que está encima de la mesa.
  useEffect(() => {
    if (!tomada && !encima && !derecha) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (tomada) setTomada(null);
      else {
        setCajon(false);
        setDerecha(false);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [tomada, encima, derecha]);

  const url = useCallback(
    (q: Record<string, string>) =>
      `${ruta}?${new URLSearchParams(regreso && q.vista === "todos" ? { ...q, desde: "mi-servicio" } : q).toString()}`,
    [ruta, regreso],
  );
  const recordar = useCallback((q: Record<string, string>) => poner(url(q)), [poner, url]);
  const irADia = useCallback(
    (f: string) => {
      if (lectura.dias.includes(f)) {
        setVista("dia");
        setDia(f);
        recordar({ vista: "dia", dia: f });
      } else router.push(url({ vista: "dia", dia: f }));
    },
    [lectura.dias, recordar, router, url],
  );
  const irASemana = useCallback(
    (l: string) => {
      if (l === lectura.lunes) {
        setVista("semana");
        recordar({ vista: "semana", semana: l });
      } else router.push(url({ vista: "semana", semana: l }));
    },
    [lectura.lunes, recordar, router, url],
  );
  const mesVisto = mesInicio ?? inicioDeMes(dia);
  /** Una vista de lo ya leído, con su dirección. */
  const verVista = (v: Exclude<VistaMesaUi, "mes">) => {
    setVista(v);
    recordar(v === "dia" ? { vista: v, dia } : { vista: v, semana: lectura.lunes });
  };
  const cambiarVista = (v: VistaMesaUi) => {
    setResaltar(null);
    if (v === "mes") {
      if (mes && vistaInicial === "mes") {
        setVista("mes");
        recordar({ vista: "mes", mes: mesVisto });
      } else {
        // Se abre al momento y dice que carga: la lectura del mes puede tardar.
        setVista("mes");
        router.push(url({ vista: "mes", mes: inicioDeMes(dia), semana: lectura.lunes }));
      }
      return;
    }
    verVista(v);
  };
  const mover = (sentido: -1 | 1) => {
    if (vista === "mes") {
      const m2 = sumarMeses(mesVisto, sentido);
      router.push(url({ vista: "mes", mes: m2, semana: lunesDe(m2) }));
      return;
    }
    if (vista === "dia") router.push(url({ vista: "dia", dia: sumarDias(dia, 7 * sentido) }));
    else router.push(url({ vista, semana: sumarDias(lectura.lunes, 7 * sentido) }));
  };

  /** Poner lo tomado (o lo arrastrado) en ese espacio: el mismo camino y las mismas revisiones. */
  const colocar = useCallback(
    async (tomada: Tomada, t: TurnoMesa, espacio: number): Promise<boolean> => {
      const r = revisarLugar(lectura, t, espacio, tomada);
      if (!r.valido) {
        avisar(r.motivo ?? "No se puede poner aquí");
        return false;
      }
      if (!r.cabe && !moderador) {
        avisar(
          `No cabe: terminaría a las ${hhmm(r.terminaMin - 1)}; quedan ${duracionTexto(t.quedanMin)} en este turno`,
        );
        return false;
      }
      const lugar = {
        salaId: t.salaId,
        fecha: t.fecha,
        turno: t.turno,
        espacio: tomada.completo ? 1 : espacio,
        completo: tomada.completo,
      };
      const s = servicios.get(servicioDeTomada(tomada));
      // Con la junta cerrada, lo del jefe queda por autorizar (lo del moderador entra directo).
      const porAutorizar = permisosMesa(enFecha(lectura, t.fecha).fase, lectura.rol, {
        esSuyo: true,
        turnoDeSuServicio: false,
      }).extemporaneo;
      const exito = `${s?.abreviatura ?? ""} · ${salas.get(t.salaId)?.nombre ?? ""}${porAutorizar ? " · queda por autorizar" : ""}`;
      const x = tomada;
      const visto: LoVistoMesa = {};
      const correr = (forzar: boolean) =>
        x.tipo === "cola"
          ? lugares.apartar(
              x.item.ref,
              lugar,
              x.duracionMin !== x.item.duracionMin ? x.duracionMin : undefined,
              { nombre: pacienteCorto(x.item.paciente), forzar, visto },
            )
          : lugares.mover(x.cirugia, lugar, {
              nombre: pacienteCorto(x.cirugia.paciente),
              forzar,
              visto,
            });
      return ejecutar(() => correr(false), { exito, conForzar: correr });
    },
    [lectura, moderador, servicios, salas, avisar, ejecutar, lugares],
  );
  const tocarEspacio = useCallback(
    (t: TurnoMesa, espacio: number, extra: boolean) => {
      if (!tomada) {
        setHoja({ tipo: "cola", turno: t, espacio, extra });
        return;
      }
      void colocar(tomada, t, espacio).then((ok) => {
        if (ok) {
          setTomada(null);
          setReabrir(false);
        }
      });
    },
    [tomada, colocar],
  );

  // ── Arrastrar una cirugía a otro lugar (el motor de «Mi servicio»; las reglas son las de tocar) ──
  const cirugiaArrastrada = (o: OrigenArrastreMs): Tomada | null => {
    const c = o.tipo === "chip" ? cirugiaDe(o.programacionId) : null;
    return c ? { tipo: "mover", cirugia: c, completo: c.turnoCompleto } : null;
  };
  const lugarDe = (d: DestinoArrastreMs) => {
    if (d.tipo !== "espacio") return null;
    const [salaId, fecha, turno, espacio] = d.clave.split("|");
    if (salaId === "dia") return { dia: fecha };
    return {
      turno: turnos.get(`${salaId}|${fecha}|${turno}`),
      espacio: Number(espacio),
      propuesta: !!mapaBorrador.get(`${salaId}|${fecha}|${turno}`)?.has(Number(espacio)),
    };
  };
  // Mantener la cirugía sobre otro día (vista Día) lo abre sin soltarla.
  const esperaDia = useRef<{ fecha: string; reloj: number } | null>(null);
  const olvidarDia = () => {
    if (esperaDia.current) window.clearTimeout(esperaDia.current.reloj);
    esperaDia.current = null;
  };
  const esperarDia = (fecha: string) => {
    if (esperaDia.current?.fecha === fecha) return;
    olvidarDia();
    const reloj = window.setTimeout(() => {
      esperaDia.current = null;
      const encima = document.querySelector(
        `[data-ms-encima][data-ms-soltar="espacio|dia|${fecha}|-|0"]`,
      );
      if (encima && document.body.hasAttribute("data-ms-arrastrando")) irADia(fecha);
    }, 600);
    esperaDia.current = { fecha, reloj };
  };
  const evaluar = (o: OrigenArrastreMs, d: DestinoArrastreMs) => {
    const x = cirugiaArrastrada(o);
    const l = lugarDe(d);
    if (!x || !l) return { ok: false, mensaje: "No se puede poner aquí" };
    if (l.dia !== undefined) {
      if (l.dia === dia) return { ok: false, mensaje: "Suelta en un espacio de este día" };
      esperarDia(l.dia);
      return {
        ok: false,
        mensaje: `Mantenla aquí para abrir el ${diaCortoTitulo(l.dia).toLowerCase()}`,
      };
    }
    olvidarDia();
    if (l.propuesta) return { ok: false, mensaje: "Ahí hay una propuesta sin enviar" };
    return evaluarSoltar(lectura, l.turno, l.espacio, x, hoy);
  };
  useArrastreMs({
    habilitado:
      (moderador || lectura.rol === "jefe") && (vista === "semana" || vista === "dia") && !ocupado,
    copia,
    alIniciar: (o) => {
      setTomada(null);
      setArrastrada(cirugiaArrastrada(o));
    },
    evaluar,
    alSoltar: (o, d) => {
      const x = cirugiaArrastrada(o);
      const l = lugarDe(d);
      if (x?.tipo !== "mover" || !l?.turno) return;
      setMoviendo(x.cirugia.programacionId);
      void colocar(x, l.turno, l.espacio).then((ok) => {
        if (!ok) setMoviendo(null);
      });
    },
    alRechazar: (_o, e) => avisar(e.mensaje),
    alTerminar: () => {
      olvidarDia();
      setArrastrada(null);
    },
  });

  const proponer = useCallback(
    (sh: string) => {
      // Sin código no se aparta (1185): «Proponer espacios» las deja en la cola.
      const conCodigo = cola.filter((i) => !faltaCodigoDe(i));
      const propuestas = proponerEspacios(lectura, conCodigo, sh).filter((p) => p.fecha >= hoy);
      if (!propuestas.length) {
        avisar("No cupo ninguna sin pasarse del turno");
        return;
      }
      setTomada(null);
      // El borrador se ve en la mesa: el cajón se pliega.
      setCajon(false);
      setBorrador({ sh, propuestas: propuestas.map((p) => ({ ...p, servicioHospitalId: sh })) });
      avisar(`Propuesta: ${propuestas.length} ${plural(propuestas.length, "cirugía", "cirugías")}`);
    },
    [lectura, cola, hoy, avisar],
  );
  const enviarBorrador = async () => {
    if (!borrador) return;
    const items = borrador.propuestas.map((p) => ({
      ref: p.ref,
      lugar: {
        salaId: p.salaId,
        fecha: p.fecha,
        turno: p.turno,
        espacio: p.espacio,
        completo: p.completo,
      },
      duracionMin: p.duracionMin,
    }));
    const ok = await ejecutar(
      () =>
        lugares.lote(items, (id) => {
          const i = cola.find((x) => x.ref.id === id);
          return i && pacienteCorto(i.paciente);
        }),
      {
        exito: "Enviada al jefe",
        // Se dejó la única que quedaba: ya no hay qué enviar.
        alChocar: (_c, dejo) => dejo && setBorrador(null),
      },
    );
    if (ok) setBorrador(null);
  };

  const contexto: ContextoMesa = {
    lectura,
    cola,
    bandeja,
    cirugias,
    hoy,
    zona,
    servicios,
    salas,
    turnos,
    borrador: mapaBorrador,
    tomada: tomada ?? arrastrada,
    moviendo,
    resaltar,
    moderador,
    servicioEnTurno,
    ocupado,
    borradorServicio: borrador?.sh ?? null,
    irADia,
    irASemana,
    resaltarServicio: setResaltar,
    ponerEnTurno: (sh) => {
      setServicioEnTurno(sh);
      setResaltar(sh);
    },
    proponer,
    descartarBorrador: () => setBorrador(null),
    tocarEspacio,
    abrirFicha: (c) => setHoja({ tipo: "ficha", programacionId: c.programacionId }),
    abrir: setHoja,
    tomar: (x) => {
      setTomada(x);
      if (x) {
        setHoja(null);
        // El cajón se pliega solo para dejar ver los «+» resaltados.
        if (encima) {
          setCajon(false);
          setReabrir(true);
        }
        if (vista === "mes" || vista === "todos" || vista === "compromisos") verVista("semana");
      }
    },
    avisar,
    refrescar,
    ejecutar,
    lugares,
    claves,
    modoPanel: modo,
    controlesPanel: (
      <ControlesPanel
        modo={modo}
        alFijar={() => {
          ponerPrefPanel("fijo");
          setCajon(false);
        }}
        alPlegar={() => {
          ponerPrefPanel("tira");
          setCajon(false);
        }}
        alCerrar={() => setCajon(false)}
      />
    ),
  };

  const pendientes = pendientesDeBandeja(contexto);
  const tieneIzq = moderador || lectura.rol === "jefe";

  let cuerpo: ReactNode;
  if (vista === "dia") cuerpo = <VistaDia dia={dia} />;
  else if (vista === "mes")
    cuerpo = mes?.length ? (
      <VistaMes mes={mes} mesInicio={mesVisto} />
    ) : mes && vistaInicial === "mes" ? (
      <div className="mesa-calma" role="alert">
        <p>No se pudo leer el mes.</p>
        <Boton tamano="compacto" variante="gris" onClick={refrescar}>
          Volver a intentar
        </Boton>
      </div>
    ) : (
      <p className="mesa-calma" role="status">
        Cargando el mes…
      </p>
    );
  else if (vista === "todos") cuerpo = <VistaTodos regreso={regreso} />;
  else if (vista === "compromisos")
    cuerpo = (
      <VistaCompromisos
        lectura={lectura}
        alAbrirCirugia={(id) => setHoja({ tipo: "ficha", programacionId: id })}
      />
    );
  else cuerpo = <VistaSemana />;

  const totalCola = moderador
    ? cola.length
    : cola.filter((i) => i.servicioHospitalId === lectura.miServicioHospitalId).length;
  const nombrePanel = moderador ? (juntaViva ? "Orden del día" : "Colas") : "Mi cola";
  const abrirServicio = (sh: string) => {
    if (moderador) {
      setServicioEnTurno(sh);
      setResaltar(sh);
      if (juntaViva && paso !== 3) setPaso(3);
    }
    setDerecha(false);
    setCajon(true);
  };
  const panelAbierto = modo === "fijo" || cajon;
  const textoBandeja = moderador
    ? "Por autorizar y solicitudes de lugar"
    : "Lo que te piden y te proponen";

  return (
    <Contexto.Provider value={contexto}>
      <div
        ref={raiz}
        className="mesa"
        data-sosteniendo={tomada || arrastrada ? "" : undefined}
        data-mesa
        data-rol={lectura.rol}
        data-modo-panel={ancho > 0 ? modo : undefined}
      >
        <EncabezadoMesa
          paso={paso}
          alPaso={(n) => {
            setPaso(n);
            setTomada(null);
            // Elegir un paso muestra su panel (en la tira o la hoja, abre el cajón).
            setDerecha(false);
            setCajon(true);
            setResaltar(null);
            if ((n === 1 || n === 5) && moderador) verVista("todos");
            // Paso 2: el Equilibrio va en el panel; al centro, el calendario (Semana si venía de Todos).
            if (n === 2 && vista === "todos") verVista("semana");
          }}
          inicio={inicioBarra}
          rutaConfiguracion={rutaConfiguracion}
          rutaAnteriores={rutaDeAnteriores(dentroDeLaApp)}
          fin={
            <>
              {moderador ? <BotonOficial lunes={lectura.lunes} /> : null}
              <button
                type="button"
                className="mesa-ib mesa-bandeja-b"
                aria-expanded={derecha}
                onClick={() => {
                  setCajon(false);
                  setDerecha((d) => !d);
                }}
                aria-label={`${moderador ? "Abrir pendientes" : "Abrir lo que te piden"}${pendientes ? ` (${pendientes})` : ""}`}
                data-mesa-pista={`${textoBandeja} · ${pendientes ? `${pendientes} por contestar` : "nada pendiente"}`}
                data-mesa-bandeja
              >
                <Icono nombre="bandeja" tamano={20} />
                <span
                  className="mesa-bandeja-n"
                  data-hay={pendientes > 0 || undefined}
                  aria-hidden="true"
                >
                  {pendientes || <Icono nombre="cheque" tamano={10} grosor={3} />}
                </span>
              </button>
            </>
          }
        />
        <FranjaLiberar inicial={oficial} rutaMesa={ruta} quieto={!!arrastrada} />
        <AvisosMesa
          lectura={lectura}
          inicial={avisos}
          quieto={!!arrastrada}
          alAbrirBandeja={
            moderador
              ? () => {
                  setCajon(false);
                  setDerecha(true);
                }
              : undefined
          }
        />
        <div className="mesa-cuerpo" data-izq={tieneIzq || undefined} data-modo={modo}>
          {tieneIzq ? (
            <aside className="mesa-izq" aria-label={nombrePanel}>
              {modo === "tira" ? (
                <TiraColas
                  abierto={cajon}
                  alAbrir={() => {
                    setDerecha(false);
                    setCajon((c) => !c);
                  }}
                  alServicio={abrirServicio}
                  enlaceSubir={enlaceSubir}
                />
              ) : null}
              <div
                // Al cambiar de modo (fijo, tira, hoja) se monta de nuevo: sin animar el cambio.
                key={modo}
                className="mesa-cajon"
                data-lado="izq"
                data-abierto={panelAbierto || undefined}
                data-capa-encima={(modo !== "fijo" && cajon) || undefined}
                inert={!panelAbierto || undefined}
                data-mesa-cajon
              >
                {moderador ? (
                  <PanelModerador paso={paso} alPaso={setPaso} />
                ) : (
                  <PanelJefe enlaceSubir={enlaceSubir} />
                )}
              </div>
            </aside>
          ) : null}
          <section className="mesa-cen" aria-label="Mesa">
            <BarraMesa
              vista={vista}
              dia={dia}
              mesInicio={mesVisto}
              alVista={cambiarVista}
              alMover={mover}
              inicio={
                tieneIzq && modo === "hoja" ? (
                  <button
                    type="button"
                    className="mesa-colas-b"
                    data-mesa-abrir-cola
                    aria-expanded={cajon}
                    onClick={() => {
                      setDerecha(false);
                      setCajon((c) => !c);
                    }}
                    aria-label={`${nombrePanel}: ${totalCola} en cola`}
                  >
                    <Icono nombre="lista" tamano={18} />
                    <span>{nombrePanel}</span>
                    <span className="mesa-cnt">{totalCola}</span>
                  </button>
                ) : null
              }
            />
            <Banda
              tomada={tomada}
              alSoltar={() => {
                setTomada(null);
                if (reabrir) setCajon(true);
                setReabrir(false);
              }}
              alCompleto={() => setTomada((t) => (t ? { ...t, completo: !t.completo } : t))}
              alDuracion={(v) =>
                setTomada((t) => (t && t.tipo === "cola" ? { ...t, duracionMin: v } : t))
              }
              borrador={borrador}
              alDescartar={() => setBorrador(null)}
              alEnviar={() => void enviarBorrador()}
              contexto={contexto}
            />
            <div
              className="mesa-lienzo mesa-scroll"
              data-mesa-lienzo
              data-ms-desplaza=""
              data-vista={vista}
            >
              {cuerpo}
            </div>
          </section>
          {encima || derecha ? (
            <div
              className="mesa-velo"
              data-modo={modo}
              data-capa-encima
              aria-hidden="true"
              onClick={() => {
                setCajon(false);
                setDerecha(false);
              }}
            />
          ) : null}
          <div
            key={modo}
            className="mesa-cajon"
            data-lado="der"
            data-abierto={derecha || undefined}
            data-capa-encima={derecha || undefined}
            inert={!derecha || undefined}
            role="region"
            aria-label={moderador ? "Pendientes" : "Me piden"}
          >
            <PanelBandeja alPlegar={() => setDerecha(false)} />
          </div>
        </div>
        <Hojas
          hoja={hoja}
          cirugiaDe={cirugiaDe}
          alCerrar={() => setHoja(null)}
          contexto={contexto}
        />
        <Alerta
          abierto={!!forzar}
          alCerrar={() => {
            forzar?.resolver(false);
            setForzar(null);
          }}
          icono="atencion"
          tonoIcono="naranja"
          titulo="Se pasa del turno"
          mensaje={`${forzar?.mensaje ?? ""} Quedará con aviso.`}
          acciones={[
            {
              etiqueta: "Cancelar",
              estilo: "cancelar",
              alElegir: () => {
                forzar?.resolver(false);
                setForzar(null);
              },
            },
            {
              etiqueta: "Ponerla así",
              alElegir: () => {
                forzar?.resolver(true);
                setForzar(null);
              },
            },
          ]}
        />
        <Notificacion
          key={aviso?.n ?? 0}
          visible={!!aviso}
          alCerrar={() => setAviso(null)}
          titulo={aviso?.texto ?? ""}
          icono="info"
          duracion={duracionDeAviso(3200, aviso?.texto)}
          posicion="pantalla"
        />
        {tarjetaDeLugar}
        <CapaArrastre
          ref={copia}
          titulo={arrastrada ? tituloDe(arrastrada, servicios) : ""}
          sub={arrastrada ? `${duracionTexto(duracionDeTomada(arrastrada))} de sala` : ""}
        />
        <Pistas />
      </div>
    </Contexto.Provider>
  );
}

/** «URO · R.C.P. · 67 a»: lo que dice la copia que sigue al puntero. */
function tituloDe(x: Tomada, servicios: ContextoMesa["servicios"]): string {
  const p = x.tipo === "cola" ? x.item.paciente : x.cirugia.paciente;
  return `${servicios.get(servicioDeTomada(x))?.abreviatura ?? "Cirugía"} · ${pacienteCorto(p)}`;
}

/** Fijar, plegar o cerrar el panel de la izquierda (van en el encabezado de cada panel). */
function ControlesPanel({
  modo,
  alFijar,
  alPlegar,
  alCerrar,
}: {
  modo: ModoPanel;
  alFijar(): void;
  alPlegar(): void;
  alCerrar(): void;
}) {
  if (modo === "fijo")
    return (
      <button
        type="button"
        className="mesa-ib"
        data-chico
        onClick={alPlegar}
        aria-label="Plegar el panel"
        data-mesa-pista="Plegar el panel: más espacio para la mesa"
        data-mesa-plegar
      >
        <Icono nombre="barra-lateral" tamano={18} />
      </button>
    );
  return (
    <>
      {modo === "tira" ? (
        <button
          type="button"
          className="mesa-ib"
          data-chico
          onClick={alFijar}
          aria-label="Fijar el panel"
          data-mesa-pista="Fijar el panel a la izquierda"
          data-mesa-fijar
        >
          <Icono nombre="barra-lateral" tamano={18} />
        </button>
      ) : null}
      <button
        type="button"
        className="mesa-ib"
        data-chico
        onClick={alCerrar}
        aria-label="Cerrar el panel"
        data-mesa-pista="Cerrar el panel"
      >
        <Icono nombre="cruz" tamano={17} />
      </button>
    </>
  );
}

/** La franja de arriba de la mesa cuando se coloca algo o hay un borrador del moderador. */
function Banda({
  tomada,
  alSoltar,
  alCompleto,
  alDuracion,
  borrador,
  alDescartar,
  alEnviar,
  contexto: m,
}: {
  tomada: Tomada | null;
  alSoltar(): void;
  alCompleto(): void;
  alDuracion(v: number): void;
  borrador: { sh: string; propuestas: PropuestaMesa[] } | null;
  alDescartar(): void;
  alEnviar(): void;
  contexto: ContextoMesa;
}) {
  if (tomada) {
    const s = m.servicios.get(servicioDeTomada(tomada));
    const quien =
      tomada.tipo === "cola"
        ? pacienteCorto(tomada.item.paciente)
        : pacienteCorto(tomada.cirugia.paciente);
    return (
      <div className="mesa-banda" data-mesa-banda="tomada" role="status">
        <Icono nombre="asa" tamano={18} />
        <span className="mesa-banda-t">
          {m.ocupado
            ? "Guardando…"
            : tomada.tipo === "mover"
              ? "Toca el espacio a donde la mueves"
              : "Toca un espacio resaltado"}{" "}
          · {s ? <ChipServicio servicio={s} tamano="semana" /> : null} {quien}
          {tomada.completo ? " · solo turnos vacíos" : ""}
        </span>
        {/* Tiempo de sala y «Turno completo» juntos, como en el detalle y la ficha. */}
        <ControlTiempoSala
          duracion={duracionDeTomada(tomada)}
          alDuracion={tomada.tipo === "cola" ? alDuracion : undefined}
          completo={tomada.completo}
          alCompleto={alCompleto}
          n={m.lectura.reglas.espaciosPorTurno}
        />
        <Boton tamano="compacto" variante="gris" onClick={alSoltar}>
          Cancelar
        </Boton>
      </div>
    );
  }
  if (borrador && m.moderador) {
    const s = m.servicios.get(borrador.sh);
    const n = borrador.propuestas.length;
    const sinEspacio = m.cola.filter(
      (i) =>
        i.servicioHospitalId === borrador.sh &&
        i.protocolo.completo &&
        !borrador.propuestas.some((p) => p.ref.id === i.ref.id),
    ).length;
    return (
      <div className="mesa-banda" data-borrador data-mesa-banda="borrador" role="status">
        <span className="mesa-banda-punto" aria-hidden="true" />
        <span className="mesa-banda-t">
          Propuesta para {s?.nombre ?? "el servicio"}: {n} {plural(n, "cirugía", "cirugías")}
          {sinEspacio ? ` · ${sinEspacio} sin espacio` : ""}
        </span>
        <Boton tamano="compacto" variante="gris" onClick={alDescartar}>
          Descartar
        </Boton>
        <Boton tamano="compacto" onClick={alEnviar} cargando={m.ocupado} textoCargando="Guardando…">
          Enviar al jefe
        </Boton>
      </div>
    );
  }
  return null;
}

function Hojas({
  hoja,
  cirugiaDe,
  alCerrar,
  contexto: m,
}: {
  hoja: HojaMesa | null;
  cirugiaDe(id: string): CirugiaMesa | null;
  alCerrar(): void;
  contexto: ContextoMesa;
}) {
  if (!hoja) return null;
  switch (hoja.tipo) {
    case "cola": {
      const t =
        m.turnos.get(claveTurno(hoja.turno.salaId, hoja.turno.fecha, hoja.turno.turno)) ??
        hoja.turno;
      return <HojaCola turno={t} espacio={hoja.espacio} extra={hoja.extra} alCerrar={alCerrar} />;
    }
    case "cambiar": {
      const c = hoja.cirugia;
      const t = c.turno ? m.turnos.get(claveTurno(c.salaId, c.fecha, c.turno)) : undefined;
      if (!t) return null;
      return (
        <HojaCola
          turno={t}
          espacio={c.espacio ?? 1}
          extra={false}
          cambiar={c}
          alCerrar={alCerrar}
        />
      );
    }
    case "ficha": {
      const c = cirugiaDe(hoja.programacionId);
      if (!c) return null;
      return (
        <FichaCirugia
          key={`${c.programacionId}-${c.version}`}
          cirugia={c}
          lectura={m.lectura}
          alCerrar={alCerrar}
        />
      );
    }
    case "pedir":
      return <HojaPedirLugar cirugia={hoja.cirugia} alCerrar={alCerrar} />;
    case "compromiso":
      return <HojaCompromiso cirugia={hoja.cirugia} lectura={m.lectura} alCerrar={alCerrar} />;
    case "detalle":
      return <HojaDetalle item={hoja.item} alCerrar={alCerrar} contexto={m} />;
    case "leyenda":
      return <HojaLeyenda alCerrar={alCerrar} />;
    case "codigo": {
      const i = hoja.item;
      return (
        <Modal
          abierto
          alCerrar={alCerrar}
          titulo="Falta el código"
          descripcion={`${pacienteCorto(i.paciente)} · ${i.complemento || "Cirugía"}`}
        >
          <div className="mesa-hoja" data-mesa-hoja="codigo">
            <CapturaCodigo
              item={i}
              falta={faltaCodigoDe(i) ?? { operacion: true, diagnostico: false }}
              textoBoton="Guardar"
              zona={m.zona}
              ajeno={i.servicioHospitalId !== m.lectura.miServicioHospitalId}
              alCambiar={m.refrescar}
              alCancelar={alCerrar}
              alListo={(dejado) => {
                m.refrescar();
                m.tomar({
                  tipo: "cola",
                  item: { ...i, faltaCodigo: { operacion: false, diagnostico: false } },
                  duracionMin: i.duracionMin ?? i.duracionSugeridaMin,
                  completo: false,
                });
                m.avisar(
                  `${dejado ? "Ya tiene su código" : "Código guardado"} · toca un espacio resaltado`,
                );
              }}
            />
          </div>
        </Modal>
      );
    }
  }
}

/**
 * El detalle de una cirugía de la cola: datos, requisitos (los palomea P5) y, si se puede colocar,
 * su tiempo de sala con «− / +» y «Turno completo» (correcciones de Ángel, 19-dic): «Colocar en la
 * mesa» la toma así y resalta solo donde cabe (con turno completo, solo los turnos vacíos).
 */
function HojaDetalle({
  item: i,
  alCerrar,
  contexto: m,
}: {
  item: ItemCola;
  alCerrar(): void;
  contexto: ContextoMesa;
}) {
  const [duracion, setDuracion] = useState(duracionDe(i));
  const [completo, setCompleto] = useState(false);
  const permisos = permisosDeLaSemana(m.lectura, m.lectura.rol, {
    esSuyo: true,
    turnoDeSuServicio: false,
  });
  const mi = m.lectura.miServicioHospitalId;
  const puedeTomar =
    i.protocolo.completo &&
    (m.moderador || (!!mi && i.servicioHospitalId === mi)) &&
    permisos.apartar;
  const colocar = () => {
    if (faltaCodigoDe(i)) return m.abrir({ tipo: "codigo", item: i });
    m.tomar({ tipo: "cola", item: i, duracionMin: duracion, completo });
  };
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={i.complemento || "Cirugía"}
      descripcion={i.suspendida ? "Suspendida, por reprogramar" : "En la cola"}
      acciones={
        puedeTomar ? (
          <Boton ancho="completo" icono="asa" onClick={colocar} data-colocar="">
            {completo ? "Colocar en un turno vacío" : "Colocar en la mesa"}
          </Boton>
        ) : undefined
      }
    >
      <div className="mesa-hoja" data-mesa-hoja="detalle">
        <dl className="mesa-dl">
          <dt>Paciente</dt>
          <dd>
            <b>{pacienteCorto({ ...i.paciente, edad: null }, true)}</b>
            {i.paciente.edad !== null ? ` · ${i.paciente.edad} años` : ""}
            {i.paciente.nss ? ` · NSS ${i.paciente.nss}` : ""}
          </dd>
          <dt>Procedimiento</dt>
          <dd>
            {i.codigo ? <span className="mesa-cod">{i.codigo}</span> : null}
            {i.complemento}
          </dd>
          <dt>{ETIQUETA_TIEMPO_SALA}</dt>
          <dd>
            {puedeTomar ? (
              <ControlTiempoSala
                duracion={duracion}
                alDuracion={setDuracion}
                completo={completo}
                alCompleto={setCompleto}
                n={m.lectura.reglas.espaciosPorTurno}
              />
            ) : (
              <b>{duracionTexto(i.duracionMin ?? i.duracionSugeridaMin)}</b>
            )}
            {i.duracionMin === null ? (
              <small className="mesa-dd-nota">Sugerido; se ajusta al apartar</small>
            ) : completo ? (
              <small className="mesa-dd-nota">
                Ocupará los {m.lectura.reglas.espaciosPorTurno} espacios de un turno vacío
              </small>
            ) : null}
          </dd>
          {i.cirujano ? (
            <>
              <dt>Cirujano</dt>
              <dd>{i.cirujano}</dd>
            </>
          ) : null}
          {i.suspendida ? (
            <>
              <dt>Suspensión</dt>
              <dd data-suspendida="">{textoDeSuspendida(i.suspendida)}</dd>
            </>
          ) : null}
          {!i.protocolo.completo ? (
            <>
              <dt>Protocolo</dt>
              <dd className="mesa-dd-no">
                Incompleto: {textoDeFalta(i.protocolo.falta, "sigue")}. No se puede apartar hasta
                completarlo.
              </dd>
            </>
          ) : null}
        </dl>
        {i.protocolo.completo && permisos.motivo && !permisos.apartar ? (
          <p className="mesa-nota">{permisos.motivo}</p>
        ) : null}
        <RanuraRequisitos
          cirugia={i.ref}
          servicioHospitalId={i.servicioHospitalId}
          protocolo={i.protocolo}
          version={i.version}
          paciente={pacienteCorto(i.paciente, true)}
          operacion={i.complemento}
          cie9={i.codigo}
        />
      </div>
    </Modal>
  );
}

function HojaLeyenda({ alCerrar }: { alCerrar(): void }) {
  const muestra = (estado: string, texto: string, extra?: ReactNode) => (
    <div className="mesa-ley-f">
      <span
        className="mesa-bl"
        data-chip
        data-estado={estado}
        style={{ ["--mesa-serv" as string]: "light-dark(#00727a, #4fd6d6)" }}
        aria-hidden="true"
      >
        {extra}
        <span className="mesa-bl-ctr">
          <span className="mesa-bl-ab">TyO</span>
        </span>
      </span>
      <span>{texto}</span>
    </div>
  );
  return (
    <Modal abierto alCerrar={alCerrar} titulo="Leyenda" tamano="chico">
      <div className="mesa-hoja mesa-ley" data-mesa-hoja="leyenda">
        <div className="mesa-ley-f">
          <span className="mesa-bl" data-libre aria-hidden="true">
            <Icono nombre="mas" tamano={15} />
          </span>
          <span>Espacio libre: tócalo para elegir una cirugía</span>
        </div>
        {muestra("apartado", "Apartado, sin confirmar en la junta")}
        {muestra("propuesto", "Propuesto por el moderador, sin aceptar")}
        {muestra("confirmado", "Confirmado en la junta")}
        {muestra("por_autorizar", "Extemporáneo, por autorizar")}
        {muestra(
          "confirmado",
          "Punto naranja: tiene un aviso (ver la ficha)",
          <span className="mesa-mk">
            <i className="mesa-mk-punto" />
          </span>,
        )}
        <div className="mesa-ley-f">
          <span className="mesa-bl" data-bloqueo aria-hidden="true">
            <Icono nombre="candado" tamano={14} />
          </span>
          <span>Lugar guardado mientras el moderador decide un cambio</span>
        </div>
        <div className="mesa-ley-f">
          <span className="mesa-bl" data-sin aria-hidden="true">
            Sin turno
          </span>
          <span>La sala no abre ese turno</span>
        </div>
        <p className="mesa-nota">P pediátrico en la esquina. Un chip alto es turno completo.</p>
      </div>
    </Modal>
  );
}
