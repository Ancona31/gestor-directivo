"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { conoceZona, fechaEnZona } from "@/lib/dominio/fechas";
import {
  ahoraDelServidor,
  horaEnDuda,
  ponerHoraDelServidor,
  vecesConfirmada,
} from "@/lib/dominio/reloj";
import { confirmarHora } from "@/lib/navegacion/hora-del-servidor";

export interface Reloj {
  /** Ahora, según el servidor. Se pide al tocar o al pintar; no se guarda. */
  ahora: () => Date;
  /**
   * Zona IANA del hospital (la manda la base). Solo es null en producción, si faltó: se lee con la
   * de fábrica y `useCuidarDia` no deja guardar ningún día.
   */
  zona: string | null;
  /** El día de hoy (AAAA-MM-DD) en el hospital. Cambia solo a la medianoche. */
  hoy: string;
}

const Contexto = createContext<Pick<Reloj, "zona" | "hoy"> | null>(null);

/** Cada cuánto se mira si ya cambió el día (o si la hora saltó) con la pantalla abierta. */
const REVISION_MS = 15_000;

export const SIN_HORA =
  "No se pudo confirmar la hora del hospital. Revisa la conexión e intenta de nuevo; lo que escribiste sigue aquí.";
export const CAMBIO_EL_DIA = "Cambió el día. Revisa la fecha y vuelve a intentarlo.";
export const SIN_ZONA =
  "No se pudo leer la zona horaria del hospital y no se puede guardar un día. Recarga la pantalla.";

/**
 * Falta la zona: la página no la leyó o la pieza quedó fuera de `ProveedorReloj`. En desarrollo, en
 * las pruebas y en las vistas previas falla a la vista (`FALTA_ZONA`, next.config.ts). En producción
 * no se tira el censo entero: queda en la consola y no se guarda ningún día.
 */
function faltaZona(donde: string): null {
  const texto = `Falta la zona horaria del hospital: ${donde}`;
  if (process.env.FALTA_ZONA !== "tolerar") throw new Error(texto);
  console.error(texto);
  return null;
}

const oyentes = new Set<() => void>();

/** Confirma la hora y, de una vez, pone al día lo que se ve. */
async function confirmar(): Promise<boolean> {
  const ok = await confirmarHora();
  for (const revisar of oyentes) revisar();
  return ok;
}

function suscribir(revisar: () => void) {
  const mirar = () => {
    revisar();
    if (horaEnDuda()) void confirmar();
  };
  // Al volver se pregunta siempre: dormido y con la hora movida, los dos relojes podrían coincidir.
  const volver = () => {
    revisar();
    if (document.visibilityState === "visible") void confirmar();
  };
  oyentes.add(revisar);
  const t = window.setInterval(mirar, REVISION_MS);
  document.addEventListener("visibilitychange", volver);
  window.addEventListener("focus", volver);
  window.addEventListener("pageshow", volver);
  window.addEventListener("online", volver);
  mirar();
  return () => {
    oyentes.delete(revisar);
    window.clearInterval(t);
    document.removeEventListener("visibilitychange", volver);
    window.removeEventListener("focus", volver);
    window.removeEventListener("pageshow", volver);
    window.removeEventListener("online", volver);
  };
}

/**
 * La hora del servidor y la zona del hospital para lo que decide un día («Hoy», «Ayer», «Antier»…).
 * Lo pone la página con lo que ya leyó: `generadoEn` y `zonaHoraria` del censo.
 */
export function ProveedorReloj({
  instante,
  zona: leida,
  children,
}: {
  /** Hora del servidor en la lectura (ISO). */
  instante: string;
  zona: string | null;
  children: ReactNode;
}) {
  const zona = useMemo(
    () => (conoceZona(leida) ? leida : faltaZona(leida ? `no se conoce «${leida}»` : "no llegó")),
    [leida],
  );
  // Antes de pintar lo de adentro: el primer cuadro ya sale con la hora buena.
  useMemo(() => ponerHoraDelServidor(instante), [instante]);
  // El día y cuántas veces se confirmó la hora: al corregirla se vuelve a pintar aunque sea el mismo.
  const foto = useSyncExternalStore(
    suscribir,
    () => `${fechaEnZona(ahoraDelServidor(), zona)} ${vecesConfirmada()}`,
    () => `${fechaEnZona(new Date(instante), zona)} 0`,
  );
  const valor = useMemo(() => ({ zona, hoy: foto.slice(0, 10) }), [zona, foto]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** El reloj del hospital. Quien lo usa se vuelve a pintar a la medianoche. */
export function useReloj(): Reloj {
  const c = useContext(Contexto);
  return useMemo(() => {
    const zona = c ? c.zona : faltaZona("falta <ProveedorReloj>");
    return {
      ahora: ahoraDelServidor,
      zona,
      hoy: c?.hoy ?? fechaEnZona(ahoraDelServidor(), zona),
    };
  }, [c]);
}

/** Un toque (elegir o guardar un día) que espera a que el servidor confirme la hora. */
interface Turno {
  hacer: () => void;
  alFallar: (texto: string) => void;
  zona: string;
  /** El día que se veía al tocar. */
  hoy: string;
  /** Deja de esperar; `false` si su pantalla ya se fue. */
  soltar: () => boolean;
}

/** UNA espera para toda la pantalla, en el orden en que se tocó: elegir «Ayer» va antes que guardar. */
const turnos = new Map<object, Turno>();

async function atender() {
  const ok = await confirmar();
  const lote = [...turnos.values()];
  turnos.clear();
  // Si lo que se eligió no se pudo confirmar, lo que se tocó después (guardar) tampoco se hace.
  let falla: string | null = null;
  for (const t of lote) {
    if (!flushSync(t.soltar)) continue;
    if (!ok) falla ??= SIN_HORA;
    else if (fechaEnZona(ahoraDelServidor(), t.zona) !== t.hoy) falla ??= CAMBIO_EL_DIA;
    // Se pinta antes de seguir: quien guarda ya ve el día recién elegido (`useUltimo`).
    if (falla) t.alFallar(falla);
    else flushSync(t.hacer);
  }
}

/**
 * La versión de ahora de `hacer`, aunque se haya pedido antes. Va con `cuidar` cuando lo que se
 * guarda está en la pantalla: mientras se espera la hora, el día elegido puede cambiar.
 */
export function useUltimo<A extends unknown[]>(hacer: (...a: A) => void): (...a: A) => void {
  const ultimo = useRef(hacer);
  useLayoutEffect(() => {
    ultimo.current = hacer;
  });
  return useCallback((...a: A) => ultimo.current(...a), []);
}

/**
 * Para elegir o guardar un día. Con la hora en orden, `hacer` corre en el mismo toque. Si el aparato
 * saltó (durmió o le movieron la hora), primero la confirma el servidor y luego corre solo; si no
 * hay conexión, o el día ya no es el que se veía, no hace nada y `alFallar` recibe qué decir. La
 * espera es una para toda la pantalla: guardar enseguida de elegir espera a que se elija.
 */
export function useCuidarDia(): {
  /** Tocar otra vez en la misma pieza reemplaza lo que esperaba (vale lo último). */
  cuidar: (hacer: () => void, alFallar: (texto: string) => void) => void;
  /** Ya no hace falta lo que esperaba: se tocó algo que no lleva día. */
  olvidar: () => void;
  /** Esperando la hora del servidor. */
  confirmando: boolean;
} {
  const { zona, hoy } = useReloj();
  const [confirmando, setConfirmando] = useState(false);
  const [pieza] = useState(() => ({}));
  // Si la pantalla se fue mientras contestaba el servidor, ya no se guarda nada.
  const aLaVista = useRef(false);
  useEffect(() => {
    aLaVista.current = true;
    return () => {
      aLaVista.current = false;
    };
  }, []);
  const cuidar = useCallback(
    (hacer: () => void, alFallar: (texto: string) => void) => {
      if (!zona) return alFallar(SIN_ZONA);
      if (!horaEnDuda() && turnos.size === 0) return hacer();
      const primero = turnos.size === 0;
      const soltar = () => {
        setConfirmando(false);
        return aLaVista.current;
      };
      turnos.set(pieza, { hacer, alFallar, zona, hoy, soltar });
      setConfirmando(true);
      if (primero) void atender();
    },
    [zona, hoy, pieza],
  );
  const olvidar = useCallback(() => {
    if (turnos.delete(pieza)) setConfirmando(false);
  }, [pieza]);
  return { cuidar, olvidar, confirmando };
}
