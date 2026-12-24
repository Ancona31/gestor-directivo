"use client";

import { useEffect, useRef, useTransition } from "react";
import { crearPuestaAlDia } from "@/lib/en-vivo/al-dia";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import { releerPantalla } from "../../_material/acciones";
import { canalQuirofanoAccion, versionQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";

/**
 * Quirófano en vivo (lo usan «Mi servicio» y la mesa): lo que cambian otros llega por el tema
 * `quirofano:<unidad>` y, sin canal, por el sondeo de la huella; entonces se pide un refresco.
 */

function transporteDeSiempre(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(canalQuirofanoAccion);
}

/** Quirófano en vivo: un refresco cuando cambia algo de la unidad en el rango que se ve. */
export function useQuirofanoEnVivo(huella: string | null, desde: string, hasta: string) {
  const [refrescando, iniciar] = useTransition();
  const huellaRef = useRef(huella);
  const alDiaRef = useRef<ReturnType<typeof crearPuestaAlDia> | null>(null);
  useEffect(() => {
    const alDia = crearPuestaAlDia({
      visible: () => document.visibilityState === "visible",
      seguro: () => esMomentoSeguro(leerSenales(document, OPCIONES_EN_VIVO)),
      pintada: () => huellaRef.current,
      leerHuella: () => versionQuirofanoAccion(desde, hasta).catch(fallaDeAccionCallada),
      // Por una acción y no con `router.refresh()`: el marco de Piso escucha el mismo cambio y también
      // refresca. Si la dirección se cambió sin pasar por la página (otra semana, `?programar=`), Next
      // no reconoce lo que llega y, con dos refrescos a la vez, recarga la página entera: se pierde la
      // hoja abierta y lo escrito. La respuesta de la acción trae la página completa y lo pone al día.
      aplicar: () =>
        iniciar(async () => {
          await releerPantalla().catch(fallaDeAccionCallada);
        }),
    });
    alDiaRef.current = alDia;
    const quitar = suscribirQuirofano(
      { alAviso: () => alDia.aviso(null), alEstado: (v) => alDia.estado(v) },
      transporteDeSiempre,
    );
    const yaMismo = () => setTimeout(alDia.yaMismo, 0);
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      yaMismo();
      alDia.revisar();
    };
    const dejarDeOir = alSoltarOcupacion(yaMismo);
    document.addEventListener("visibilitychange", alVolver);
    document.addEventListener("close", yaMismo, true);
    return () => {
      quitar();
      alDia.cancelar();
      alDiaRef.current = null;
      dejarDeOir();
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("close", yaMismo, true);
    };
  }, [desde, hasta]);
  useEffect(() => {
    huellaRef.current = huella;
  }, [huella]);
  useEffect(() => {
    if (!refrescando) alDiaRef.current?.refrescoTermino();
  }, [refrescando]);
}
