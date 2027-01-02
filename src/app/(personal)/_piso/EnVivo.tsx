"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { VERSIONES_INICIALES, versionDe } from "@/lib/en-vivo/aplicador";
import { HUELLA_INCOMPLETA } from "@/lib/en-vivo/huella";
import type { PantallaQueMira } from "@/lib/en-vivo/por-cambios";
import { modulosDe } from "./memoria-de-modulos";
import { SinConexionEnVivo } from "./SinConexionEnVivo";
import { useEnVivo, type EnVivo, type ModoEnVivo } from "./useEnVivo";

/**
 * «En vivo» en toda la app del piso (l1; Ángel, 6 dic: «la función de en tiempo real… la íbamos a
 * aplicar para toda la app»). UNA suscripción por pantalla, en su marco (`MarcoPiso` o el tablero
 * del jefe): censo, ficha, pase de visita, modo pendientes, Pendientes de hoy, Pendientes más
 * antiguos, Resumen de piso y el tablero. Las piezas lo leen con `useEnVivoDelPiso` y
 * `useVersionEnVivo`; nadie más abre otra.
 *
 * Fuera de un proveedor (pantallas que no se ponen al día solas) todo queda quieto: sin aviso ni
 * versiones que cambien.
 */
const QUIETO: EnVivo = {
  sinConexion: false,
  deOtros: new Map(),
  avisos: 0,
  versiones: VERSIONES_INICIALES,
  leidoCon: null,
  porCambios: false,
  cursor: null,
  conPendientes: false,
  yo: null,
  comparar: async () => "no-se-pudo",
  porPaciente: () => () => undefined,
};
const Contexto = createContext<EnVivo>(QUIETO);

export interface OpcionesEnVivo {
  /** «cuidadoso» (por omisión) espera el momento seguro; «directo» es el del pase de visita. */
  modo?: ModoEnVivo;
  /** Cuál es, para releerla solo con lo que le importa (`CLASES_DE`, src/lib/en-vivo/por-cambios.ts). */
  pantalla?: PantallaQueMira;
  /**
   * Quien mira (también el jefe): lo suyo no se resalta ni se relee dos veces. `MarcoPiso` lo pone de
   * la sesión si la pantalla no lo da.
   */
  yo?: string | null;
  /**
   * «Sin conexión en vivo» flotante, abajo al centro (por omisión). El pase lo pinta en su lugar.
   */
  indicador?: boolean;
  /**
   * Pantallas de Quirófano: lo que enseñan (su carga, tal cual). Un aviso de Piso solo las relee si es
   * de un paciente que sale ahí o que ahora podría salir (`filtro-quirofano.ts`).
   */
  enQuirofano?: object;
}

export function ProveedorEnVivo({
  modo = "cuidadoso",
  pantalla,
  yo = null,
  indicador = true,
  enQuirofano,
  huella,
  sesion = null,
  children,
}: OpcionesEnVivo & {
  /** Persona y servicio de la sesión que leyó la pantalla: lo recordado de otra se borra. */
  sesion?: string | null;
  /**
   * La huella del en vivo con que el servidor pintó la pantalla (q2), leída ANTES que sus datos
   * (`capturaDeLaPeticion` en el piso, `leerTablero` en el tablero). Al quedar suscrito el canal se
   * compara con la de ahora: si cambió, la pantalla se pone al día una vez. null: no se pudo leer
   * (se pone al día una vez al conectar).
   */
  huella: string | null;
  children: ReactNode;
}) {
  useEffect(() => {
    if (sesion) modulosDe(sesion, huella !== HUELLA_INCOMPLETA);
  }, [sesion, huella]);
  const en = useEnVivo({ yo, modo, pantalla, huella, enQuirofano });
  const enCliente = useSyncExternalStore(
    sinSuscripcion,
    () => true,
    () => false,
  );
  return (
    <Contexto.Provider value={en}>
      {children}
      {indicador && enCliente
        ? // Flota (no empuja nada) sobre la barra de pestañas del teléfono, sin tapar toques. Va
          // al body, fuera de [data-escena] (o1): la escena se transforma (la ficha la empuja, las
          // hojas la retraen) y un fijo dentro de ella se movía y encogía con ella. En el servidor
          // no se pinta: empieza sin aviso y se monta una sola vez, ya en su lugar.
          createPortal(
            <div
              data-fijo-abajo=""
              data-aviso-en-vivo=""
              className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)_+_4.75rem)] z-30 flex justify-center pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:bottom-3"
            >
              <SinConexionEnVivo visible={en.sinConexion} flotante />
            </div>,
            document.body,
          )
        : null}
    </Contexto.Provider>
  );
}

const sinSuscripcion = () => () => undefined;

/** Lo del en vivo de esta pantalla (o todo quieto si no lo hay). */
export function useEnVivoDelPiso(): EnVivo {
  return useContext(Contexto);
}

/**
 * La versión de un paciente: súmala a las dependencias de una lectura aparte de la ficha y se
 * vuelve a leer cuando ESE paciente cambió (o llegó un «algo cambió» sin paciente).
 */
export function useVersionEnVivo(estancia: string | null | undefined): number {
  const { versiones } = useContext(Contexto);
  return useMemo(() => versionDe(versiones, estancia), [versiones, estancia]);
}

/** Lo que se espera a que dejen de llegar avisos antes de rehacer algo grande. */
const RAFAGA_MS = 1_200;

/**
 * Cambia cuando algo del servicio cambió: para lo que está abierto y no se relee con la pantalla (que espera a que se
 * cierre la hoja), como un PDF en su vista previa.
 */
export function useCambiosEnVivo(): number {
  const { avisos } = useContext(Contexto);
  const [asentados, setAsentados] = useState(avisos);
  useEffect(() => {
    const t = setTimeout(() => setAsentados(avisos), RAFAGA_MS);
    return () => clearTimeout(t);
  }, [avisos]);
  return asentados;
}
