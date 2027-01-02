"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { esMomentoSeguro, leerSenales, OPCIONES_EN_VIVO } from "@/lib/navegacion/momento-seguro";
import { mirarQuirofano, type PantallaQuirofano } from "@/lib/en-vivo/pantalla-por-cambios";
import { mirarCambios } from "@/lib/en-vivo/vigia-de-la-pestana";
import { leerAparte } from "@/lib/navegacion/fila";

/** Ráfaga: varios avisos seguidos (una sala que cambia en tres tablas) dan una sola lectura. */
const RAFAGA_MS = 400;
/** Si no es buen momento (alguien escribe o tiene un diálogo abierto), se vuelve a mirar. */
const REINTENTO_MS = 1_500;
/** Sin canal: se vuelve a leer cada tanto. */
const SONDEO_MS = 30_000;

function transporte(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(() => leerAparte("canalDeQuirofano"));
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
 *
 * `oye`: false si la página ya se pide sola con esos cambios. `porCambios`: con el registro de cambios
 * encendido (fase 3), solo se lee si cambió algo de la junta después de `cursor`, el de lo que se ve.
 */
export function useEnVivoQuirofano(
  alCambiar: () => Promise<void>,
  { oye, porCambios, cursor }: { oye: boolean; porCambios: boolean; cursor: string | null },
): void {
  const actual = useRef(alCambiar);
  useLayoutEffect(() => {
    actual.current = alCambiar;
  });

  const cursorRef = useRef(cursor);
  const alDia = useRef<PantallaQuirofano | null>(null);
  useEffect(() => {
    if (!oye || !porCambios) return;
    const senales = () => leerSenales(document, OPCIONES_EN_VIVO);
    const suya = mirarQuirofano(
      {
        pantalla: "ciclo",
        pintada: () => cursorRef.current,
        seguro: () => esMomentoSeguro(senales()),
        guardando: () => senales().enviosEnCurso > 0,
        yo: null,
        // El estado recién leído se pinta antes de decir que terminó.
        releer: () => void actual.current().finally(() => setTimeout(suya.refrescoTermino, 0)),
        mirar: mirarCambios,
      },
      { aparte: true },
    );
    alDia.current = suya;
    return () => {
      suya.cancelar();
      alDia.current = null;
    };
  }, [oye, porCambios]);
  useEffect(() => {
    cursorRef.current = cursor;
    alDia.current?.pintadaNueva();
  }, [cursor]);

  useEffect(() => {
    if (!oye || porCambios) return;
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
      void actual.current();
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
  }, [oye, porCambios]);
}
