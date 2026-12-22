"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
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
} from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { paredEnZona } from "@/lib/dominio/fechas";
import type { FaltaCodigo } from "@/lib/dominio/quirofano/codigo-al-programar";
import { lunesDe, sumarDias, sumarMeses } from "@/lib/dominio/quirofano/dia";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import type { ItemCola } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  apilar,
  inverso,
  type OperacionMs,
  type PasoDeshacer,
  type RefMs,
} from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import { destinosValidos } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { ordenTrasSoltar } from "@/lib/dominio/quirofano/mi-servicio/reordenar";
import type {
  CirugiaMs,
  ItemColaMs,
  LugarMs,
  PrestamoMs,
  ResultadoMs,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  RUTA_MIS_SOLICITUDES,
  RUTA_QUIROFANO_COLEGIADA,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import { publicarDiaAccion } from "@/lib/servidor/quirofano/publicar";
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
import { CapaArrastre } from "../arrastre/CapaArrastre";
import { useArrastreMs, type OrigenArrastreMs } from "../arrastre/useArrastreMs";
import { ContextoMs, type ContextoMiServicio, type HojaMs, type TomadaMs } from "../contexto";
import {
  BotonesHojasDelDia,
  FichaTel,
  HojaElegir,
  HojaHojasDelDia,
  HojaLeyenda,
  HojaPorProgramar,
  HojaPrestado,
  type LugarElegir,
} from "./Hojas";
import {
  cirugiaPorId,
  cirugiasDelDia,
  duracionDeItem,
  FILTRO_INICIAL,
  ordenAlSubirBajar,
  totalCola,
  tituloPeriodo,
  turnoDeProgramacion,
  type FiltroCola,
  type ModoPantalla,
  type PestanaCola,
  type VistaTel,
} from "./logica";
import { useDatosMs, useMesMs } from "./useDatosMs";
import {
  SelectorDias,
  VistaDiaTel,
  VistaMesTel,
  VistaSemanaLista,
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

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const JUNTA = new Set(["en_sesion", "congelada"]);

type Aviso = {
  titulo: string;
  mensaje?: string;
  tono: "verde" | "naranja" | "rojo" | "acento";
  deshacer?: boolean;
  n: number;
};
type Pregunta = {
  titulo: string;
  mensaje: string;
  etiqueta: string;
  destructiva?: boolean;
  hacer: () => void;
};
type PideCodigo = { ref: RefMs; complemento: string; falta: FaltaCodigo; seguir: () => void };
type Moviendo = { c: CirugiaMs; completo: boolean };
type OpcionesProgramar = { festivoOk?: boolean; sinProtocolo?: boolean; clave?: string };

export interface PropsMiServicioTelefono {
  carga: CargaMiServicio;
  /** «Urgencias N» con su hoja (lo arma la página). */
  urgencias?: ReactNode;
  /** «N sin cierre», «N sin código» (lo arma la página). */
  extrasBarra?: ReactNode;
  /** `?programar=<estancia|cirugía>`: llega tomada (una vez). */
  programar?: string | null;
  /** Manda pacientes de consulta externa: «Mis solicitudes» y «Solicitar cirugía» en el menú. */
  solicitaExterna?: boolean;
}

const vistaDeLaDireccion = (modo: ModoPantalla, carga: CargaMiServicio): VistaTel => {
  const pedida =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("vista");
  if (pedida === "dia" || pedida === "semana") return pedida;
  if (pedida === "mes") return modo === "telefono" ? "dia" : "mes";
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
 * reordenar con toques en la ficha («Mover a…», «Subir», «Bajar»); el arrastre con el dedo lo
 * conecta `useArrastreMs` (S1b) en los mismos chips y «+». Deshacer: pila de 10 en la pestaña.
 */
export function MiServicioTelefono({
  carga,
  urgencias = null,
  extrasBarra = null,
  programar = null,
  solicitaExterna = false,
}: PropsMiServicioTelefono) {
  const modo = useModoMs();
  const router = useRouter();
  const datos = useDatosMs(carga);
  const lectura = datos.lectura;
  const cola = datos.cola;
  const hoy = lectura?.hoy ?? carga.hoy;

  const [vista, setVistaCruda] = useState<VistaTel>(() => vistaDeLaDireccion(modo, carga));
  const vistaReal: VistaTel = modo === "telefono" && vista === "mes" ? "dia" : vista;
  const [dia, setDia] = useState(() =>
    lectura && lectura.dias.includes(carga.dia) ? carga.dia : carga.dia || hoy,
  );
  // `?programar=` de una detenida: la cola se abre en su pestaña para que se vea por qué.
  const [detenidoInicial] = useState<PestanaCola | null>(() => {
    if (!programar) return null;
    for (const p of ["piso", "externa", "suspendidas"] as const) {
      const i = carga.cola[p].find((x) => x.ref.id.toLowerCase() === programar.toLowerCase());
      if (i?.detenido) return p;
    }
    return null;
  });
  const [pestana, setPestana] = useState<PestanaCola>(detenidoInicial ?? "piso");
  const [filtro, setFiltro] = useState<FiltroCola>(FILTRO_INICIAL);
  const [colaAbierta, setColaAbierta] = useState(!!detenidoInicial);
  const [tomada, setTomada] = useState<TomadaMs | null>(() => {
    if (!programar) return null;
    const i = [...carga.cola.piso, ...carga.cola.externa, ...carga.cola.suspendidas].find(
      (x) => x.ref.id.toLowerCase() === programar.toLowerCase(),
    );
    return i && !i.detenido ? { item: i, duracionMin: duracionDeItem(i), completo: false } : null;
  });
  const [moviendo, setMoviendo] = useState<Moviendo | null>(null);
  const [elegir, setElegir] = useState<LugarElegir | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [prestado, setPrestado] = useState<PrestamoMs | null>(null);
  const [leyenda, setLeyenda] = useState(false);
  const [hojasFecha, setHojasFecha] = useState<string | null>(null);
  const [pregunta, setPregunta] = useState<Pregunta | null>(null);
  const [pideCodigo, setPideCodigo] = useState<PideCodigo | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [errorFicha, setErrorFicha] = useState<string | null>(null);
  const [pila, setPila] = useState<PasoDeshacer[]>([]);
  const [ocupado, iniciar] = useTransition();
  const conCodigo = useRef(new Set<string>());
  const cuerpo = useRef<HTMLDivElement>(null);

  // `?programar=` ya tomado: fuera de la dirección (recargar no lo repite).
  useEffect(() => {
    if (!programar) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("programar")) return;
    url.searchParams.delete("programar");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [programar]);

  // La semana del día que se ve (Día y Semana); el mes no pide semana.
  const lunesVer = lunesDe(dia);
  const { irASemana } = datos;
  const lunesLeido = lectura?.lunes ?? null;
  useEffect(() => {
    if (lunesLeido && vistaReal !== "mes" && lunesLeido !== lunesVer) irASemana(lunesVer);
  }, [lunesLeido, lunesVer, vistaReal, irASemana]);
  const mes = useMesMs(carga, vistaReal === "mes", dia, lectura?.generadoEn ?? "");

  const avisar = useCallback((a: Omit<Aviso, "n">) => setAviso({ ...a, n: Date.now() }), []);

  // ── Escrituras ──────────────────────────────────────────────────────────────

  /** Corre una operación (también las de «Deshacer» y las de S4) y vuelve a leer. */
  const correr = useCallback(
    async (op: OperacionMs): Promise<ResultadoMs<object>> => {
      let r: ResultadoMs<object> | null = null;
      switch (op.op) {
        case "desprogramar":
          r = await desprogramarMsAccion({ programacionId: op.programacionId }).catch(
            fallaDeAccionCallada,
          );
          break;
        case "programar":
          r = await programarMsAccion({
            ref: op.ref,
            lugar: op.lugar,
            duracionMin: op.duracionMin,
            clave: crypto.randomUUID(),
          }).catch(fallaDeAccionCallada);
          break;
        case "mover":
          r = await moverMsAccion({ programacionId: op.programacionId, lugar: op.lugar }).catch(
            fallaDeAccionCallada,
          );
          break;
        case "ordenarTurno":
          r = await ordenarTurnoMsAccion({
            salaId: op.salaId,
            fecha: op.fecha,
            turno: op.turno,
            orden: op.orden,
          }).catch(fallaDeAccionCallada);
          break;
        case "recuperar":
          r = await recuperarMsAccion({ prestamoId: op.prestamoId }).catch(fallaDeAccionCallada);
          break;
        case "prestar":
          r = await prestarMsAccion({
            salaId: op.salaId,
            fecha: op.fecha,
            turno: op.turno,
            completo: op.completo,
            clave: crypto.randomUUID(),
          }).catch(fallaDeAccionCallada);
          break;
      }
      const res: ResultadoMs<object> = r ?? { ok: false, mensaje: NO_SE_PUDO, codigo: null };
      await datos.recargar();
      return res;
    },
    [datos],
  );

  const deshacerUltimo = useCallback(async () => {
    const paso = pila[pila.length - 1];
    if (!paso) return;
    setPila((p) => p.slice(0, -1));
    const r = await correr(inverso(paso));
    if (r.ok) avisar({ titulo: "Deshecho", tono: "acento" });
    else
      avisar({
        titulo: "Ya no se puede deshacer",
        mensaje: r.codigo === "ocupado" ? "Ese lugar se ocupó." : r.mensaje,
        tono: "rojo",
      });
  }, [pila, correr, avisar]);

  const hecho = useCallback(
    (paso: PasoDeshacer | null, titulo: string, mensaje?: string, avisos: string[] = []) => {
      if (paso) setPila((p) => apilar(p, paso));
      avisar({
        titulo,
        mensaje: [mensaje, ...avisos].filter(Boolean).join(" · ") || undefined,
        tono: avisos.length ? "naranja" : "verde",
        deshacer: !!paso,
      });
    },
    [avisar],
  );

  const fallo = useCallback(
    (r: { mensaje: string; codigo: string | null }) => {
      if (r.codigo === "ocupado") void datos.recargar();
      avisar({ titulo: "No se pudo", mensaje: r.mensaje, tono: "rojo" });
    },
    [avisar, datos],
  );

  const sala = (id: string) => lectura?.salas.find((s) => s.id === id)?.nombre ?? "Sala";

  function programarItem(
    item: ItemColaMs,
    lugar: LugarMs,
    duracionMin: number,
    o: OpcionesProgramar = {},
  ) {
    if (!lectura) return;
    if (item.sinCodigo && !conCodigo.current.has(item.ref.id)) {
      setPideCodigo({
        ref: item.ref,
        complemento: item.complemento,
        falta: { operacion: true, diagnostico: false },
        seguir: () => {
          conCodigo.current.add(item.ref.id);
          programarItem(item, lugar, duracionMin, o);
        },
      });
      return;
    }
    const clave = o.clave ?? crypto.randomUUID();
    iniciar(async () => {
      const r =
        item.cola === "suspendidas"
          ? await reprogramarMsAccion({
              cirugiaId: item.ref.id,
              lugar,
              duracionMin,
              festivoOk: o.festivoOk,
              sinProtocolo: o.sinProtocolo,
              clave,
            }).catch(fallaDeAccionCallada)
          : await programarMsAccion({
              ref: item.ref,
              lugar,
              duracionMin,
              festivoOk: o.festivoOk,
              sinProtocolo: o.sinProtocolo,
              clave,
            }).catch(fallaDeAccionCallada);
      if (!r) return fallo({ mensaje: NO_SE_PUDO, codigo: null });
      if (!r.ok) {
        if (r.codigo === "festivo")
          return setPregunta({
            titulo: `Es ${lectura.festivos[lugar.fecha] ?? "día festivo"}`,
            mensaje: "Se puede, pero confírmalo.",
            etiqueta: "Programar",
            hacer: () => programarItem(item, lugar, duracionMin, { ...o, festivoOk: true, clave }),
          });
        if (r.codigo === "sin_protocolo" || r.codigo === "labs_alterados")
          return setPregunta({
            titulo:
              r.codigo === "labs_alterados" ? "Laboratorios alterados" : "Sin protocolo completo",
            mensaje: `${r.mensaje} ¿La programas de todos modos?`,
            etiqueta: "Programar",
            hacer: () =>
              programarItem(item, lugar, duracionMin, { ...o, sinProtocolo: true, clave }),
          });
        if (r.codigo === "procedimiento" || r.codigo === "diagnostico")
          return setPideCodigo({
            ref: item.ref,
            complemento: item.complemento,
            falta: {
              operacion: r.codigo === "procedimiento",
              diagnostico: r.codigo === "diagnostico",
            },
            seguir: () => programarItem(item, lugar, duracionMin, { ...o, clave: undefined }),
          });
        return fallo(r);
      }
      setTomada(null);
      setElegir(null);
      await datos.recargar();
      router.refresh();
      hecho(
        {
          tipo: "programar",
          programacionId: r.programacionId,
          ref: item.ref,
          lugar,
          duracionMin,
        },
        "Programada",
        `${sala(lugar.salaId)} · ${r.inicio ? textoHorasIso(r.inicio, r.fin, lectura.zona) : ""}`,
        r.avisos,
      );
    });
  }

  function moverA(m: Moviendo, lugar: LugarMs, o: { festivoOk?: boolean } = {}) {
    if (!lectura) return;
    const antes = turnoDeProgramacion(lectura, m.c.programacionId);
    const desde: LugarMs = {
      salaId: m.c.salaId,
      fecha: m.c.fecha,
      turno: (m.c.turno ?? "matutino") as Turno,
      espacio: antes?.espacio ?? m.c.espacio ?? 1,
      completo: m.c.turnoCompleto,
    };
    iniciar(async () => {
      const r = await moverMsAccion({
        programacionId: m.c.programacionId,
        version: m.c.version,
        lugar,
        festivoOk: o.festivoOk,
      }).catch(fallaDeAccionCallada);
      if (!r) return fallo({ mensaje: NO_SE_PUDO, codigo: null });
      if (!r.ok) {
        if (r.codigo === "festivo")
          return setPregunta({
            titulo: `Es ${lectura.festivos[lugar.fecha] ?? "día festivo"}`,
            mensaje: "Se puede, pero confírmalo.",
            etiqueta: "Mover",
            hacer: () => moverA(m, lugar, { festivoOk: true }),
          });
        setErrorFicha(r.mensaje);
        return fallo(r);
      }
      setMoviendo(null);
      setErrorFicha(null);
      await datos.recargar();
      hecho(
        { tipo: "mover", programacionId: m.c.programacionId, desde, hacia: lugar },
        lugar.salaId === desde.salaId && lugar.fecha === desde.fecha && lugar.turno === desde.turno
          ? lugar.completo
            ? "Ocupa el turno completo"
            : "Cambió de lugar"
          : "Movida",
        `${sala(lugar.salaId)} · ${r.inicio ? textoHorasIso(r.inicio, r.fin, lectura.zona) : ""}`,
        r.avisos,
      );
    });
  }

  function ordenar(t: TurnoMs, antes: string[], orden: string[], arrastrada: string) {
    iniciar(async () => {
      const r = await ordenarTurnoMsAccion({
        salaId: t.salaId,
        fecha: t.fecha,
        turno: t.turno,
        orden,
        arrastrada,
      }).catch(fallaDeAccionCallada);
      if (!r) return fallo({ mensaje: NO_SE_PUDO, codigo: null });
      if (!r.ok) {
        setErrorFicha(r.mensaje);
        return fallo(r);
      }
      setErrorFicha(null);
      await datos.recargar();
      hecho(
        {
          tipo: "ordenar",
          salaId: t.salaId,
          fecha: t.fecha,
          turno: t.turno,
          antes,
          despues: orden,
        },
        "Orden del turno cambiado",
      );
    });
  }

  function desprogramar(c: CirugiaMs) {
    if (!lectura) return;
    const lugar = turnoDeProgramacion(lectura, c.programacionId);
    setPregunta({
      titulo: "¿Desprogramar?",
      mensaje: "La cirugía vuelve a «Por programar».",
      etiqueta: "Desprogramar",
      destructiva: true,
      hacer: () =>
        iniciar(async () => {
          const r = await desprogramarMsAccion({
            programacionId: c.programacionId,
            version: c.version,
          }).catch(fallaDeAccionCallada);
          if (!r) return fallo({ mensaje: NO_SE_PUDO, codigo: null });
          if (!r.ok) {
            setErrorFicha(r.mensaje);
            return fallo(r);
          }
          setFichaId(null);
          await datos.recargar();
          router.refresh();
          hecho(
            lugar
              ? {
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
                }
              : null,
            "Volvió a «Por programar»",
          );
        }),
    });
  }

  function duracion(c: CirugiaMs, min: number) {
    if (ocupado) return;
    iniciar(async () => {
      const r = await cambiarDuracionMsAccion({
        programacionId: c.programacionId,
        version: c.version,
        duracionMin: min,
      }).catch(fallaDeAccionCallada);
      if (!r) return setErrorFicha(NO_SE_PUDO);
      if (!r.ok) return setErrorFicha(r.mensaje);
      setErrorFicha(null);
      await datos.recargar();
    });
  }

  function publicar(fecha: string) {
    setPregunta({
      titulo: fecha === sumarDias(hoy, 1) ? "¿Publicar mañana?" : "¿Publicar el día?",
      mensaje: "Desde ahora, todo cambio queda marcado «cambió después de publicar».",
      etiqueta: "Publicar",
      hacer: () =>
        iniciar(async () => {
          const r = await publicarDiaAccion(fecha).catch(fallaDeAccionCallada);
          if (!r) return fallo({ mensaje: NO_SE_PUDO, codigo: null });
          if (!r.ok) return fallo({ mensaje: r.mensaje, codigo: null });
          await datos.recargar();
          avisar({
            titulo: r.nueva ? "Publicada" : "No cambió nada desde la última publicación",
            tono: r.nueva ? "verde" : "acento",
          });
        }),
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

  function alTocarLibre(t: TurnoMs, espacio: number, extra: boolean) {
    if (!lectura || ocupado) return;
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
      else if (tomada) programarItem(tomada.item, lugar, tomada.duracionMin);
      return;
    }
    setElegir({ turno: t, espacio, extra });
  }

  function tomar(i: ItemColaMs) {
    setMoviendo(null);
    setTomada({ item: i, duracionMin: duracionDeItem(i), completo: false });
    setColaAbierta(false);
    cuerpo.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  // El arrastre con el dedo (S1b): soltar hace lo mismo que los toques.
  const alSoltar = (origen: OrigenArrastreMs, destino: string) => {
    if (!lectura) return;
    const [salaId, fecha, turno, esp] = destino.split("|");
    const t = lectura.turnos.find(
      (x) => x.salaId === salaId && x.fecha === fecha && x.turno === turno,
    );
    if (!t) return;
    const lugar: LugarMs = { salaId, fecha, turno: turno as Turno, espacio: Number(esp) };
    if (origen.tipo === "cola") {
      const i = [...cola.piso, ...cola.externa, ...cola.suspendidas].find(
        (x) => x.ref.id === origen.refId,
      );
      if (i) programarItem(i, lugar, duracionDeItem(i));
      return;
    }
    const c = cirugiaPorId(lectura, origen.programacionId);
    if (!c) return;
    const donde = turnoDeProgramacion(lectura, c.programacionId);
    if (donde && donde.turno === t) {
      const antes = donde.turno.espacios
        .filter((e) => e.cirugia && !e.prestamo)
        .map((e) => e.cirugia!.programacionId);
      ordenar(t, antes, ordenTrasSoltar(t, c.programacionId, Number(esp)), c.programacionId);
    } else moverA({ c, completo: false }, lugar);
  };
  const arrastre = useArrastreMs({ lectura, alSoltar });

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
      const r = await correr(op);
      if (r.ok) {
        setElegir(null);
        setPrestado(null);
        hecho(o?.deshacer ?? null, o?.exito ?? "Listo", undefined, r.avisos);
      } else fallo(r);
      return r;
    },
    deshacerUltimo,
    avisar: (texto) => avisar({ titulo: texto, tono: "acento" }),
  };

  // ── Pantalla ────────────────────────────────────────────────────────────────

  const telefono = modo === "telefono";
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
    ...(puede
      ? [
          {
            etiqueta: "Publicar mañana",
            icono: "enviar" as const,
            alElegir: () => publicar(manana),
          },
        ]
      : []),
    {
      etiqueta: "Hojas de mañana",
      icono: "imprimir" as const,
      alElegir: () => setHojasFecha(manana),
    },
    {
      etiqueta: "Ver la mesa",
      icono: "cuadricula" as const,
      alElegir: () => router.push(RUTA_QUIROFANO_COLEGIADA),
    },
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
      disabled={!pila.length || ocupado}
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
      claseDisparador="mt-ib"
      disparador={<Icono nombre="mas-opciones" tamano={20} />}
    />
  );
  const navegar = (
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
          ...(telefono ? [] : [{ valor: "mes", etiqueta: "Mes" }]),
        ]}
      />
    </span>
  );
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
  const botonCola = (flota: boolean) => (
    <button
      type="button"
      className="mst-pill"
      data-tono="acento"
      data-flota={flota || undefined}
      aria-haspopup="dialog"
      aria-expanded={colaAbierta}
      onClick={() => setColaAbierta(true)}
      data-boton-por-programar=""
      aria-label={`Por programar: ${n}`}
    >
      Por programar <b>{n}</b>
    </button>
  );

  const barra = telefono ? (
    <header className="mst-barra" data-modo="telefono">
      <div className="mst-fila">
        <h1>Mi servicio</h1>
        {info}
        <span className="mst-hueco" />
        {botonDeshacer}
        {botonMenu}
      </div>
      <div className="mst-fila mst-envuelve">
        {navegar}
        <span className="mst-hueco" />
        {segmentos}
      </div>
      <div className="mst-fila mst-pills">
        {botonHoy}
        {extrasBarra}
      </div>
    </header>
  ) : (
    <header className="mst-barra" data-modo="plegable">
      <div className="mst-fila mst-envuelve">
        <h1>Mi servicio</h1>
        {info}
        {navegar}
        {botonHoy}
      </div>
      <div className="mst-fila mst-pills">
        {segmentos}
        {botonCola(false)}
        {urgencias}
        {extrasBarra}
        <span className="mst-hueco" />
        {botonDeshacer}
        {botonMenu}
      </div>
    </header>
  );

  const publicada = lectura?.publicados[dia] ?? null;
  const pasado = dia < hoy;
  const nDia = lectura ? cirugiasDelDia(lectura, dia).length : 0;
  const banda = lectura ? (
    <div className="mst-banda" data-banda-del-dia={dia}>
      {pasado ? (
        <span className="mst-tag">Día pasado</span>
      ) : publicada ? (
        <span className="mst-tag" data-tono="operada">
          <Icono nombre="cheque" tamano={12} /> Publicada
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
      {puede && !pasado && !publicada && nDia > 0 ? (
        <button type="button" className="mst-pill" data-tono="solido" onClick={() => publicar(dia)}>
          Publicar
        </button>
      ) : null}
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
        destinos,
        completo: completoTomada,
        moviendo: moviendo?.c.programacionId ?? null,
        alTocarChip: (c) => {
          setErrorFicha(null);
          setFichaId(c.programacionId);
        },
        alTocarLibre,
        alTocarPrestado: (t, e) => {
          const x = t.espacios.find((y) => y.espacio === e)?.prestamo ?? null;
          setPrestado(x);
        },
        arrastre,
      }
    : null;

  const toma =
    tomada || moviendo ? (
      <div className="mst-toma" role="status" data-ms-toma={moviendo ? "mover" : "colocar"}>
        <div className="mst-toma-t">
          <b>
            {moviendo ? "Moviendo a " : "Colocando a "}
            {moviendo
              ? (moviendo.c.paciente.nombre ?? moviendo.c.paciente.iniciales)
              : (tomada!.item.paciente.nombre ?? tomada!.item.paciente.iniciales)}
          </b>
          <small>Toca un espacio verde</small>
        </div>
        {tomada && !moviendo ? (
          <div className="mst-toma-c">
            <PasoDuracion
              valor={tomada.duracionMin}
              alCambiar={(v) => setTomada({ ...tomada, duracionMin: v })}
            />
            <BotonTurnoCompleto
              activo={tomada.completo}
              alCambiar={(v) => setTomada({ ...tomada, completo: v })}
              n={lectura?.reglas.espaciosPorTurno ?? 2}
            />
          </div>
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
        <VistaDiaTel p={interaccion} dia={dia} banda={banda} vacio={vacio} />
      </>
    );
  else if (telefono)
    cuerpoVista = <VistaSemanaLista p={interaccion} alVerDia={verDia} vacio={vacio} />;
  else cuerpoVista = <VistaSemanaRejilla p={interaccion} alVerDia={verDia} vacio={vacio} />;

  const fichaTurno = ficha && lectura ? turnoDeProgramacion(lectura, ficha.programacionId) : null;

  return (
    <ContextoMs.Provider value={contexto}>
      <section
        className="mt mst"
        data-ms="telefono"
        data-ms-modo={modo}
        data-ms-vista={vistaReal}
        aria-label="Mi servicio"
        aria-busy={datos.cargando || ocupado || undefined}
        style={estiloRaiz}
      >
        {barra}
        {datos.error ? (
          <p className="mt-aviso mst-error" data-tono="error" role="alert">
            {datos.error}
          </p>
        ) : null}
        <div ref={cuerpo} className="mst-cuerpo" data-ms-vista-cuerpo={vistaReal}>
          {lectura && JUNTA.has(lectura.faseJunta) ? (
            <div className="mst-junta" role="note">
              <Icono nombre="personas" tamano={18} />
              <span>
                <b>Junta abierta</b>
                <small>Tus salas propias siguen normales.</small>
              </span>
            </div>
          ) : null}
          {toma}
          {cuerpoVista}
        </div>
        {telefono ? (
          <nav className="mst-flotantes" aria-label="Accesos">
            {botonCola(true)}
            {urgencias}
            {puede ? (
              <EnlaceTransicion
                href={RUTA_QUIROFANO_COLEGIADA}
                transicion="avanzar"
                className="mst-pill"
                data-flota=""
                data-boton-colegiada=""
              >
                Colegiada
              </EnlaceTransicion>
            ) : null}
          </nav>
        ) : null}
        <CapaArrastre />
      </section>

      <HojaPorProgramar
        abierta={colaAbierta}
        alCerrar={() => setColaAbierta(false)}
        cola={cola}
        pestana={pestana}
        alPestana={setPestana}
        filtro={filtro}
        alFiltro={setFiltro}
        zona={lectura?.zona ?? carga.zona}
        puedeProgramar={puede}
        alTomar={tomar}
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
            ocupado={ocupado}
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
              alPonerCodigo: () => {
                if (!ficha) return;
                setPideCodigo({
                  ref: { tipo: "cirugia", id: ficha.cirugiaId },
                  complemento: ficha.complemento,
                  falta: { operacion: true, diagnostico: false },
                  seguir: () => {
                    void datos.recargar();
                    router.refresh();
                    avisar({ titulo: "Código guardado", tono: "verde" });
                  },
                });
              },
            }}
          />
          <HojaPrestado prestamo={prestado} alCerrar={() => setPrestado(null)} />
        </>
      ) : null}
      <HojaLeyenda abierta={leyenda} alCerrar={() => setLeyenda(false)} />
      <HojaHojasDelDia
        fecha={hojasFecha}
        alCerrar={() => setHojasFecha(null)}
        puedePublicar={puede}
      />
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
            alCancelar={() => setPideCodigo(null)}
            alListo={() => {
              const x = pideCodigo;
              setPideCodigo(null);
              x.seguir();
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
      <Notificacion
        key={aviso?.n}
        visible={!!aviso}
        alCerrar={() => setAviso(null)}
        titulo={aviso?.titulo ?? ""}
        mensaje={aviso?.mensaje}
        icono={aviso?.tono === "rojo" ? "error" : aviso?.tono === "naranja" ? "atencion" : "exito"}
        tono={aviso?.tono ?? "verde"}
        duracion={5000}
        accion={
          aviso?.deshacer
            ? {
                etiqueta: "Deshacer",
                alElegir: () => {
                  setAviso(null);
                  void deshacerUltimo();
                },
              }
            : undefined
        }
      />
    </ContextoMs.Provider>
  );
}

/** «10:30–12:29» de un inicio y fin ISO en la zona de la unidad. */
function textoHorasIso(inicio: string, fin: string, zona: string): string {
  const aMin = (iso: string) => {
    const t = new Date(iso);
    if (Number.isNaN(t.getTime())) return null;
    const p = paredEnZona(t, zona);
    return Number(p.slice(11, 13)) * 60 + Number(p.slice(14, 16));
  };
  const a = aMin(inicio);
  const b = aMin(fin);
  return a === null || b === null ? "" : textoHoras(a, b < a ? b + 1440 : b);
}
