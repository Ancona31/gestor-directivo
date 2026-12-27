"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { esMomentoSeguro, leerSenales, OPCIONES_EN_VIVO } from "@/lib/navegacion/momento-seguro";
import { canalQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";

/** Ráfaga: varios avisos seguidos (una sala que cambia en tres tablas) dan una sola lectura. */
const RAFAGA_MS = 400;
/** Si no es buen momento (alguien escribe o tiene un diálogo abierto), se vuelve a mirar. */
const REINTENTO_MS = 1_500;
/** Sin canal: se vuelve a leer cada tanto. */
const SONDEO_MS = 30_000;

function transporte(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(canalQuirofanoAccion);
}

/**
 * La configuración del quirófano se pone al día sola cuando otra sesión de la misma unidad cambia
 * salas, turnos, servicios o festivos (canal `quirofano:<unidad>`, 0851; los avisos no traen
 * datos, solo «algo cambió»). `alCambiar` vuelve a leer por el camino de siempre. No se mueve la
 * pantalla mientras se escribe o hay un diálogo abierto (el momento seguro de toda la app), ni
 * con la pestaña oculta: se aplica al volver.
 *
 * Al quedar conectada (y al reconectar) también se lee: lo que cambió entre pintar la página y ese
 * momento no llega como aviso.
 */
export function useEnVivoQuirofano(alCambiar: () => void): void {
  const actual = useRef(alCambiar);
  useLayoutEffect(() => {
    actual.current = alCambiar;
  });

  useEffect(() => {
    let rafaga: ReturnType<typeof setTimeout> | null = null;
    let sondeo: ReturnType<typeof setInterval> | null = null;
    let pendiente = false;

    const aplicar = () => {
      rafaga = null;
      if (document.hidden) {
        pendiente = true;
        return;
      }
      if (!esMomentoSeguro(leerSenales(document, OPCIONES_EN_VIVO))) {
        pendiente = true;
        rafaga = setTimeout(aplicar, REINTENTO_MS);
        return;
      }
      pendiente = false;
      actual.current();
    };
    const programar = () => {
      if (rafaga) clearTimeout(rafaga);
      rafaga = setTimeout(aplicar, RAFAGA_MS);
    };
    const quitar = suscribirQuirofano(
      {
        alAviso: programar,
        alEstado: (vivo) => {
          if (sondeo) clearInterval(sondeo);
          sondeo = vivo ? null : setInterval(programar, SONDEO_MS);
          if (vivo) programar();
        },
      },
      transporte,
    );
    const alVolver = () => {
      if (!document.hidden && pendiente) programar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      quitar();
      if (rafaga) clearTimeout(rafaga);
      if (sondeo) clearInterval(sondeo);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, []);
}
