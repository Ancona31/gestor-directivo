"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { EVENTO_FALLO_ACCION, esErrorDeVersion } from "@/lib/navegacion/acciones";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  vigilarPagina,
} from "@/lib/navegacion/momento-seguro";
import {
  CLAVE_RECARGA_HACIA,
  CLAVE_ULTIMA_RECARGA,
  EVENTO_VERSION_NUEVA,
  hayVersionNueva,
  INTERVALO_SONDEO_MS,
  leerRecargaHacia,
  puedeRecargarHacia,
  puedeRecargarSola,
  RUTA_VERSION,
  SONDEO_MINIMO_MS,
  VERSION_APP,
} from "@/lib/navegacion/version-nueva";

/** Lo que se ve antes de recargar tras un error de versión: lo justo para que el aviso se lea. */
const ESPERA_ANTES_DE_RECARGAR_MS = 1_200;
/** Con la recarga pendiente y algo abierto, cada cuánto se vuelve a mirar si ya es seguro. */
const REVISAR_ESPERA_MS = 1_000;
/** Cuánto se queda a la vista «No se pudo completar». */
const FALLO_VISIBLE_MS = 6_000;
/** Evento interno: cambió la ruta (lo lanza VigiaRuta). */
const EVENTO_RUTA = "gestor:ruta";

function leerSesion(clave: string): string | null {
  try {
    return sessionStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribirSesion(clave: string, valor: string) {
  try {
    sessionStorage.setItem(clave, valor);
  } catch {
    /* Sin almacenamiento: recarga igual (a lo sumo, una vez más). */
  }
}

/** Recarga pendiente: por un error de versión (con aviso) o porque el sondeo vio otra versión (sola). */
interface Pendiente {
  origen: "error" | "sondeo";
  /** Versión que dijo el servidor (solo del sondeo). */
  hacia: string | null;
}

type EstadoAviso = null | "esperando" | "recargando" | "manual";

/**
 * Versión nueva de la app (decisión del jefe, 6 dic: «sola, en momento seguro»):
 *
 * 1. Detecta: pregunta /api/version al volver a primer plano (visibilitychange, focus, pageshow),
 *    al cambiar de pantalla y cada INTERVALO_SONDEO_MS; además escucha los errores de cliente
 *    desactualizado (acción inexistente, fragmento que ya no está) y el evento de avisarVersionNueva.
 * 2. Recarga en momento seguro (src/lib/navegacion/momento-seguro.ts): al volver a la app, al
 *    cambiar de pantalla o al cerrar una hoja; nunca con una hoja o diálogo abierto, texto a medio
 *    escribir, un envío o una captura en curso. Si no es seguro, espera y lo vuelve a mirar cada
 *    segundo. La ruta se conserva (location.reload).
 * 3. Sin bucles: no recarga dos veces hacia la misma versión (puedeRecargarHacia) ni dos veces
 *    seguidas por error (puedeRecargarSola); entonces deja el aviso con «Recargar».
 *
 * Lo que vino del sondeo es silencioso (sin aviso obligatorio). Lo que vino de un error sí avisa,
 * porque algo que la persona tocó no funcionó. También muestra «No se pudo completar» cuando una
 * acción falla por otra causa (fallaDeAccion).
 */
export function AvisoVersionNueva() {
  const [estado, setEstado] = useState<EstadoAviso>(null);
  const [fallo, setFallo] = useState(false);
  const pendiente = useRef<Pendiente | null>(null);

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let espera: ReturnType<typeof setInterval> | undefined;
    let ultimoSondeo = 0;
    let sondeando: Promise<void> | null = null;

    const dejarDeEsperar = () => {
      clearInterval(espera);
      espera = undefined;
    };

    const recargar = () => {
      dejarDeEsperar();
      const p = pendiente.current;
      if (!p) return;
      const ahora = Date.now();
      escribirSesion(CLAVE_ULTIMA_RECARGA, String(ahora));
      if (p.hacia)
        escribirSesion(CLAVE_RECARGA_HACIA, JSON.stringify({ hacia: p.hacia, en: ahora }));
      window.location.reload();
    };

    /** Si hay recarga pendiente y es momento seguro, recarga; si no, espera. */
    const intentar = () => {
      const p = pendiente.current;
      if (!p || temporizador) return;
      if (!esMomentoSeguro(leerSenales())) {
        if (p.origen === "error") setEstado("esperando");
        espera ??= setInterval(intentar, REVISAR_ESPERA_MS);
        return;
      }
      dejarDeEsperar();
      const ahora = Date.now();
      const sinBucle = p.hacia
        ? puedeRecargarHacia(p.hacia, leerRecargaHacia(leerSesion(CLAVE_RECARGA_HACIA)), ahora)
        : puedeRecargarSola(Number(leerSesion(CLAVE_ULTIMA_RECARGA) ?? Number.NaN), ahora);
      if (!sinBucle) {
        // Ya se recargó hacia esa versión y no llegó: no se insiste. Si fue por un error, la
        // persona ve el aviso con «Recargar»; si fue del sondeo, nada (sin aviso obligatorio).
        pendiente.current = null;
        if (p.origen === "error") setEstado("manual");
        return;
      }
      if (p.origen === "sondeo") {
        recargar();
        return;
      }
      setEstado("recargando");
      temporizador = setTimeout(() => {
        temporizador = undefined;
        // En el segundo y pico algo pudo abrirse: se vuelve a mirar.
        if (esMomentoSeguro(leerSenales())) recargar();
        else intentar();
      }, ESPERA_ANTES_DE_RECARGAR_MS);
    };

    /** Pregunta la versión del servidor; si es otra, deja la recarga pendiente. */
    const sondear = (forzar = false): Promise<void> => {
      if (document.visibilityState !== "visible") return Promise.resolve();
      const ahora = Date.now();
      if (sondeando) return sondeando;
      if (!forzar && ahora - ultimoSondeo < SONDEO_MINIMO_MS) return Promise.resolve();
      ultimoSondeo = ahora;
      sondeando = fetch(RUTA_VERSION, { cache: "no-store", credentials: "omit" })
        .then((r) => (r.ok ? (r.json() as Promise<{ version?: unknown }>) : null))
        .then((cuerpo) => {
          const v = cuerpo?.version;
          if (typeof v === "string" && hayVersionNueva(VERSION_APP, v)) {
            if (!pendiente.current) pendiente.current = { origen: "sondeo", hacia: v };
            else pendiente.current = { ...pendiente.current, hacia: v };
          }
        })
        // Sin red o el servidor no respondió: se pregunta la próxima vez. No es un error de la
        // persona ni cambia nada en pantalla.
        .catch(() => undefined)
        .finally(() => {
          sondeando = null;
        });
      return sondeando;
    };

    /** Momentos de «volver» o «cambiar de pantalla»: pregunta y, si toca, recarga. */
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      void sondear().then(intentar);
    };
    const alVisibilidad = () => alVolver();
    const alCerrarHoja = (e: Event) => {
      if (e.target instanceof HTMLDialogElement) setTimeout(intentar, 0);
    };

    const porError = () => {
      pendiente.current = { origen: "error", hacia: pendiente.current?.hacia ?? null };
      intentar();
    };
    const revisar = (error: unknown) => {
      if (esErrorDeVersion(error)) porError();
    };
    const alError = (e: ErrorEvent) => revisar(e.error);
    const alRechazo = (e: PromiseRejectionEvent) => revisar(e.reason);
    const alFallo = () => setFallo(true);

    const dejarDeVigilar = vigilarPagina(document);
    const dejarDeOir = alSoltarOcupacion(() => {
      if (espera) setTimeout(intentar, 0);
    });
    const sondeo = setInterval(() => void sondear(), INTERVALO_SONDEO_MS);
    document.addEventListener("visibilitychange", alVisibilidad);
    document.addEventListener("close", alCerrarHoja, true);
    window.addEventListener("focus", alVolver);
    window.addEventListener("pageshow", alVolver);
    window.addEventListener(EVENTO_RUTA, alVolver);
    window.addEventListener("error", alError);
    window.addEventListener("unhandledrejection", alRechazo);
    window.addEventListener(EVENTO_VERSION_NUEVA, porError);
    window.addEventListener(EVENTO_FALLO_ACCION, alFallo);
    // Al montar (la página acaba de cargar): una pregunta, por si se abrió una copia vieja.
    void sondear(true);
    return () => {
      dejarDeVigilar();
      dejarDeOir();
      dejarDeEsperar();
      clearInterval(sondeo);
      clearTimeout(temporizador);
      document.removeEventListener("visibilitychange", alVisibilidad);
      document.removeEventListener("close", alCerrarHoja, true);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("pageshow", alVolver);
      window.removeEventListener(EVENTO_RUTA, alVolver);
      window.removeEventListener("error", alError);
      window.removeEventListener("unhandledrejection", alRechazo);
      window.removeEventListener(EVENTO_VERSION_NUEVA, porError);
      window.removeEventListener(EVENTO_FALLO_ACCION, alFallo);
    };
  }, []);

  useEffect(() => {
    if (!fallo) return;
    const t = setTimeout(() => setFallo(false), FALLO_VISIBLE_MS);
    return () => clearTimeout(t);
  }, [fallo]);

  if (!estado && !fallo) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--zona-superior)+0.75rem)] z-[60] flex flex-col items-center gap-2 px-4">
      {estado ? (
        <div
          data-version-nueva={estado}
          className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
        >
          <Aviso
            tono="info"
            anunciar="cortes"
            titulo="Hay una versión nueva de la app"
            accion={
              estado === "manual" || estado === "esperando" ? (
                <Boton icono="deshacer" onClick={() => window.location.reload()}>
                  {estado === "esperando" ? "Recargar ahora" : "Recargar"}
                </Boton>
              ) : undefined
            }
          >
            {estado === "recargando"
              ? "Recargando para traerla. No se perdió nada guardado."
              : estado === "esperando"
                ? "Se actualizará sola al cerrar lo que tienes abierto. Lo que escribes no se pierde mientras tanto."
                : "Recarga para seguir. No se perdió nada guardado."}
          </Aviso>
        </div>
      ) : null}
      {fallo ? (
        <div
          data-fallo-accion=""
          className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
        >
          <Aviso tono="atencion" anunciar="cortes" titulo="No se pudo completar">
            Revisa la conexión e intenta de nuevo.
          </Aviso>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Cambio de pantalla: avisa a AvisoVersionNueva para que pregunte la versión y, si hay una
 * nueva y es momento seguro, recargue. Va dentro de un <Suspense> (usa usePathname).
 */
export function VigiaRuta() {
  const ruta = usePathname();
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    window.dispatchEvent(new Event(EVENTO_RUTA));
  }, [ruta]);
  return null;
}
