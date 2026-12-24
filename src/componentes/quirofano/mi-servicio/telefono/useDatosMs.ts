"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { inicioDeMes } from "@/lib/dominio/quirofano/dia";
import type { AvisosMs, CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import type {
  ColaMs,
  DiaMesMs,
  LecturaMiServicio,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { canalQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";
import {
  leerAvisosMsAccion,
  leerColaMiServicioAccion,
  leerMiServicioMesAccion,
  leerMiServicioSemanaAccion,
} from "@/lib/servidor/quirofano/mi-servicio/acciones";

function transporteDeSiempre(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(canalQuirofanoAccion);
}

const masNueva = (a: LecturaMiServicio | null, b: LecturaMiServicio | null) =>
  !a ? b : !b ? a : a.generadoEn >= b.generadoEn ? a : b;

/**
 * Los datos que ve el teléfono: la semana que se mira (la de la página o la que se pidió con las
 * flechas), la cola y el mes. Tras escribir, y cuando otro cambia algo de la unidad (tema
 * `quirofano:<unidad>`) o la pestaña vuelve a verse, se vuelven a leer la semana, la cola y los pendientes (lo
 * más nuevo gana). Sin efectos que copien la carga en el estado: se deriva al pintar.
 */
export function useDatosMs(carga: CargaMiServicio) {
  const inicial = carga.lectura;
  const [lunes, setLunes] = useState<string | null>(inicial?.lunes ?? null);
  const [propia, setPropia] = useState<LecturaMiServicio | null>(null);
  const [colaPropia, setColaPropia] = useState<ColaMs | null>(null);
  const [avisosPropios, setAvisos] = useState<AvisosMs | null>(null);
  const [cargaVista, setCargaVista] = useState(carga);
  const [error, setError] = useState<string | null>(null);
  const [cargando, iniciar] = useTransition();
  const pedida = useRef(lunes);
  /** Cuántas veces se volvió a leer porque algo cambió (pasar de semana no cuenta). */
  const [vueltas, setVueltas] = useState(0);
  const programa = !!inicial?.puedeProgramar;

  // Una carga nueva del servidor (refresco) manda sobre la cola leída antes.
  if (carga !== cargaVista) {
    setCargaVista(carga);
    setColaPropia(null);
    setAvisos(null);
  }

  const deLaCarga = inicial && inicial.lunes === lunes ? inicial : null;
  const deLaLectura = propia && propia.lunes === lunes ? propia : null;
  const lectura = masNueva(deLaCarga, deLaLectura) ?? propia ?? inicial;
  const cola = colaPropia ?? carga.cola;

  const leerSemana = useCallback((l: string) => {
    pedida.current = l;
    setLunes(l);
    iniciar(async () => {
      const r = await leerMiServicioSemanaAccion({ lunes: l }).catch(fallaDeAccionCallada);
      if (pedida.current !== l) return;
      if (r) {
        setPropia(r);
        setError(null);
      } else setError("No se pudo abrir esa semana.");
    });
  }, []);

  /** Ir a la semana de ese lunes (si ya es la que se ve, nada). */
  const irASemana = useCallback(
    (l: string) => {
      if (l === pedida.current) return;
      leerSemana(l);
    },
    [leerSemana],
  );

  /** Vuelve a leer la semana que se ve y la cola (después de escribir o de un aviso). */
  const recargar = useCallback(async () => {
    const l = pedida.current;
    const [r, c, a] = await Promise.all([
      l ? leerMiServicioSemanaAccion({ lunes: l }).catch(fallaDeAccionCallada) : null,
      leerColaMiServicioAccion().catch(fallaDeAccionCallada),
      leerAvisosMsAccion(programa).catch(fallaDeAccionCallada),
    ]);
    if (r && pedida.current === l) setPropia(r);
    if (c) setColaPropia(c);
    if (a) setAvisos(a);
    setVueltas((n) => n + 1);
  }, [programa]);

  // Tiempo real: un aviso de la unidad (o volver a la pestaña) pide datos frescos, juntos.
  useEffect(() => {
    let espera: number | undefined;
    const pronto = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => void recargar(), 350);
    };
    const quitar = suscribirQuirofano(
      { alAviso: pronto, alEstado: () => undefined },
      transporteDeSiempre,
    );
    const alVolver = () => {
      if (document.visibilityState === "visible") pronto();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.clearTimeout(espera);
      quitar();
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [recargar]);

  const avisos: AvisosMs = avisosPropios ?? carga;
  /** Cambia solo cuando pudo cambiar algo guardado: lo que se lee aparte (el Mes) se vuelve a leer. */
  const version = `${vueltas}|${inicial?.generadoEn ?? ""}`;
  return { lectura, cola, avisos, lunes, irASemana, recargar, cargando, error, version };
}

/** El mes (plegable y teléfono), leído al abrir la vista y tras cada cambio. */
export function useMesMs(carga: CargaMiServicio, activo: boolean, dia: string, version: string) {
  const mes = inicioDeMes(dia || carga.dia || carga.hoy);
  const [leido, setLeido] = useState<{ mes: string; version: string; dias: DiaMesMs[] } | null>(
    carga.mes ? { mes: inicioDeMes(carga.dia), version: "", dias: carga.mes } : null,
  );
  const [cargando, iniciar] = useTransition();
  // El que ya trajo la página no se vuelve a pedir al abrir.
  const traido = useRef(carga.mes ? inicioDeMes(carga.dia) : null);
  useEffect(() => {
    if (!activo) return;
    const ya = traido.current === mes;
    traido.current = null;
    if (ya) return;
    let vivo = true;
    iniciar(async () => {
      const dias = await leerMiServicioMesAccion({ mes }).catch(fallaDeAccionCallada);
      if (vivo && dias) setLeido({ mes, version, dias });
    });
    return () => {
      vivo = false;
    };
  }, [activo, mes, version]);
  return { mes, dias: leido?.mes === mes ? leido.dias : null, cargando };
}
