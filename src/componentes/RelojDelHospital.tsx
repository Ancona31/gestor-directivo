"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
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

/**
 * Para elegir o guardar un día. Con la hora en orden, `hacer` corre en el mismo toque. Si el aparato
 * saltó (durmió o le movieron la hora), primero la confirma el servidor y luego corre solo; si no
 * hay conexión, o el día ya no es el que se veía, no hace nada y `alFallar` recibe qué decir.
 */
export function useCuidarDia(): {
  cuidar: (hacer: () => void, alFallar: (texto: string) => void) => void;
  /** Esperando la hora del servidor. */
  confirmando: boolean;
} {
  const { zona, hoy } = useReloj();
  const [confirmando, setConfirmando] = useState(false);
  const enEspera = useRef(false);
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
      if (enEspera.current) return;
      if (!horaEnDuda()) return hacer();
      enEspera.current = true;
      setConfirmando(true);
      void confirmar().then((ok) => {
        enEspera.current = false;
        setConfirmando(false);
        if (!aLaVista.current) return;
        if (!ok) alFallar(SIN_HORA);
        else if (fechaEnZona(ahoraDelServidor(), zona) !== hoy) alFallar(CAMBIO_EL_DIA);
        else hacer();
      });
    },
    [zona, hoy],
  );
  return { cuidar, confirmando };
}
