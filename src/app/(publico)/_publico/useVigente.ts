"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Con la pantalla a la vista: apagado el enlace, en menos de 30 segundos deja de verse. */
const COMPROBAR_MS = 20_000;
/** Sin poder comprobar (no hay red): a los 2 minutos se tapa. */
const SIN_COMPROBAR_MS = 120_000;
/** Lo que no cambia la huella se relee con menos frecuencia. */
const RELEER_MS = 120_000;
/** «Demasiadas consultas»: se vuelve a intentar cada minuto. */
const ESPERA_MS = 60_000;
/** Una petición sin respuesta no se queda esperando. */
const PACIENCIA_MS = 8_000;
/** El menú de imprimir de un teléfono tapa la página: mientras, no se vacía, pero tampoco para siempre. */
const IMPRIMIENDO_MS = 120_000;
/** Lo más que aguanta el reloj del navegador; si falta más, se relee entonces. */
const RELOJ_MS = 2 ** 31 - 1;

/** Lo que contesta un enlace público. Con `huella`, hay algo con qué comparar lo que se enseña. */
export interface LeidaPublica {
  estado: string;
  huella?: string;
  /** Hasta que termina lo primero que se enseña. */
  faltanMs?: number;
}

/** undefined: no se pudo saber. */
async function pedir<T>(
  ruta: string,
  token: string,
  que: "huella" | "programacion",
): Promise<T | undefined> {
  try {
    const r = await fetch(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, que }),
      cache: "no-store",
      signal: AbortSignal.timeout(PACIENCIA_MS),
    });
    return r.ok ? ((await r.json()) as Record<string, T>)[que] : undefined;
  } catch {
    return undefined;
  }
}

export interface Vigencia<T> {
  leida: T | null;
  /** Mientras se comprueba o se sale de la página: no se enseña nada. */
  tapada: boolean;
  sinRed: boolean;
  comprobar: () => Promise<void>;
  /** Se va a imprimir: mientras, salir de la página no la tapa. */
  alImprimir: () => void;
}

/**
 * Lo que enseña un enlace público, solo mientras abre (la programación liberada, 1394, y la semanal de la
 * colegiada, 1415). Los datos no vienen en la página: se piden aparte y viven en memoria, así que al taparla
 * salen también de su código.
 *  - al terminar lo que se enseña se tapa sola, aunque no haya red, y vuelve a leer;
 *  - a la vista, pregunta cada 20 segundos: si se apagó, se tapa; si hay algo nuevo, lo lee. Si en 2 minutos no
 *    logra preguntar, se tapa; al volver la red y seguir vigente, regresa sola;
 *  - al salir de la página se tapa, y al volver comprueba antes de enseñar nada, en el mismo lugar.
 *
 * `opciones` no cambia entre dibujos: `alEmpezar` corre antes de la primera lectura; `adelanto` da la que ya
 * venía en camino; `alLlegar` recibe lo que se enseñaba y lo que llega, antes de pintarlo.
 */
export function useVigente<T extends LeidaPublica>(
  token: string,
  ruta: string,
  opciones: RefObject<{
    alEmpezar?: () => void;
    adelanto?: () => Promise<T | undefined>;
    alLlegar?: (previa: T | null, llega: T) => void;
  }>,
): Vigencia<T> {
  const [leida, setLeida] = useState<T | null>(null);
  const [tapada, setTapada] = useState(false);
  const [sinRed, setSinRed] = useState(false);
  const turno = useRef(0);
  const actual = useRef({ leida: null as T | null, en: 0, vence: Infinity });
  const lugar = useRef<number | null>(null);
  const limite = useRef<number | undefined>(undefined);
  /** Hasta cuándo se está imprimiendo. */
  const imprimiendo = useRef(0);
  const alImprimir = useCallback(() => {
    imprimiendo.current = Date.now() + IMPRIMIENDO_MS;
  }, []);

  const tapar = useCallback(() => {
    lugar.current ??= window.scrollY;
    setTapada(true);
  }, []);
  /** Hubo respuesta: cuentan otra vez los 2 minutos. */
  const contesto = useCallback(() => {
    setSinRed(false);
    window.clearTimeout(limite.current);
    limite.current = window.setTimeout(() => {
      setSinRed(true);
      tapar();
    }, SIN_COMPROBAR_MS);
  }, [tapar]);

  /** Contesta si usó el adelanto. */
  const leer = useCallback(async (): Promise<boolean> => {
    const mio = ++turno.current;
    const adelanto = await opciones.current.adelanto?.();
    const r = adelanto ?? (await pedir<T>(ruta, token, "programacion"));
    if (mio !== turno.current) return false;
    if (!r) {
      setSinRed(true);
      return false;
    }
    opciones.current.alLlegar?.(actual.current.leida, r);
    const ahora = Date.now();
    actual.current = { leida: r, en: ahora, vence: ahora + (r.faltanMs ?? Infinity) };
    contesto();
    setLeida(r);
    setTapada(false);
    return adelanto !== undefined;
  }, [token, ruta, opciones, contesto]);

  const comprobar = useCallback(async (): Promise<void> => {
    const a = actual.current;
    if (a.leida?.estado === "no_disponible") return;
    if (a.leida?.estado === "espera" && Date.now() - a.en < ESPERA_MS) return;
    if (a.leida?.huella === undefined) return void (await leer());
    const mio = ++turno.current;
    const huella = await pedir<string | null>(ruta, token, "huella");
    if (mio !== turno.current) return;
    if (huella === undefined) return setSinRed(true);
    contesto();
    const ahora = Date.now();
    if (huella === a.leida.huella && ahora < a.vence) {
      setTapada(false);
      if (ahora - a.en < RELEER_MS) return;
    } else if (huella === null || ahora >= a.vence) tapar(); // Sin esperar la lectura.
    await leer();
  }, [token, ruta, leer, contesto, tapar]);

  useEffect(() => {
    const inicio = window.setTimeout(async () => {
      opciones.current.alEmpezar?.();
      // Entre que llegó el adelanto y ahora pudo pasar un rato: se pregunta si sigue vigente.
      if (await leer()) await comprobar();
    });
    const aLaVista = () => document.visibilityState === "visible";
    const cada = window.setInterval(() => aLaVista() && void comprobar(), COMPROBAR_MS);
    const alSalir = () => {
      if (Date.now() < imprimiendo.current) return;
      turno.current++;
      tapar();
    };
    const alTerminarDeImprimir = () => {
      imprimiendo.current = 0;
      if (!aLaVista()) alSalir();
    };
    const alCambiar = () => (aLaVista() ? void comprobar() : alSalir());
    // Con «atrás», el navegador puede devolver la página tal como quedó.
    const alMostrar = (e: PageTransitionEvent) => e.persisted && void comprobar();
    const alVolverLaRed = () => aLaVista() && void comprobar();
    document.addEventListener("visibilitychange", alCambiar);
    window.addEventListener("pagehide", alSalir);
    window.addEventListener("pageshow", alMostrar);
    window.addEventListener("online", alVolverLaRed);
    window.addEventListener("beforeprint", alImprimir);
    window.addEventListener("afterprint", alTerminarDeImprimir);
    return () => {
      window.clearTimeout(inicio);
      window.clearInterval(cada);
      window.clearTimeout(limite.current);
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("pagehide", alSalir);
      window.removeEventListener("pageshow", alMostrar);
      window.removeEventListener("online", alVolverLaRed);
      window.removeEventListener("beforeprint", alImprimir);
      window.removeEventListener("afterprint", alTerminarDeImprimir);
    };
  }, [opciones, leer, comprobar, tapar, alImprimir]);

  // Cuando termina: no depende de la red ni de la hora que tenga el celular.
  useEffect(() => {
    if (leida?.faltanMs === undefined) return;
    const t = window.setTimeout(
      () => {
        tapar();
        void leer();
      },
      Math.min(leida.faltanMs, RELOJ_MS),
    );
    return () => window.clearTimeout(t);
  }, [leida, leer, tapar]);

  // Al volver a verse, en el mismo lugar.
  const seVe = leida?.faltanMs !== undefined && !tapada;
  useLayoutEffect(() => {
    if (!seVe || lugar.current === null) return;
    window.scrollTo({ top: lugar.current, behavior: "instant" });
    lugar.current = null;
  }, [seVe]);

  return { leida, tapada, sinRed, comprobar, alImprimir };
}
