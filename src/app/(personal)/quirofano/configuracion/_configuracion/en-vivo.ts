"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { DIA_SIN_AGENDA } from "@/lib/dominio/quirofano/huella-configuracion";
import { sinConexionCallada } from "@/lib/navegacion/acciones";
import { esMomentoSeguro, leerSenales, OPCIONES_EN_VIVO } from "@/lib/navegacion/momento-seguro";
import { canalQuirofanoAccion, versionQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";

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
 * `huella`: la que leyó el servidor ANTES que los datos (null: no pudo). Lo que cambia entre esa
 * lectura y quedar conectado no llega como aviso; por eso, al conectar (y al reconectar) se compara con
 * la de ahora, como en «Mi servicio» y la mesa, y se vuelve a leer solo si cambió. Sin ella no se compara.
 */
export function useEnVivoQuirofano(alCambiar: () => void, huella?: string | null): void {
  const actual = useRef(alCambiar);
  useLayoutEffect(() => {
    actual.current = alCambiar;
  });
  const conocida = useRef(huella);
  useLayoutEffect(() => {
    conocida.current = huella;
  }, [huella]);

  useEffect(() => {
    let rafaga: ReturnType<typeof setTimeout> | null = null;
    let sondeo: ReturnType<typeof setInterval> | null = null;
    let pendiente = false;
    let desmontada = false;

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
    const comparar = async () => {
      if (conocida.current === undefined) return;
      const ahora = await versionQuirofanoAccion(DIA_SIN_AGENDA, DIA_SIN_AGENDA).catch(
        sinConexionCallada,
      );
      if (desmontada || !ahora || ahora === conocida.current) return;
      conocida.current = ahora;
      programar();
    };
    const quitar = suscribirQuirofano(
      {
        alAviso: programar,
        alEstado: (vivo) => {
          if (sondeo) clearInterval(sondeo);
          sondeo = vivo ? null : setInterval(programar, SONDEO_MS);
          if (vivo) void comparar();
        },
      },
      transporte,
    );
    const alVolver = () => {
      if (!document.hidden && pendiente) programar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      desmontada = true;
      quitar();
      if (rafaga) clearTimeout(rafaga);
      if (sondeo) clearInterval(sondeo);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, []);
}
