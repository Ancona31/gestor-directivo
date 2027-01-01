"use client";

import { useEffect, useRef, useTransition } from "react";
import { crearPuestaAlDia } from "@/lib/en-vivo/al-dia";
import { esPropioDeQuirofano } from "@/lib/en-vivo/propio";
import { vigilarToques } from "@/lib/en-vivo/toques";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { sinConexionCallada } from "@/lib/navegacion/acciones";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import { releerPantalla } from "../../_material/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * Quirófano en vivo (lo usan «Mi servicio», la mesa y «Salas y horario»): lo que cambian otros llega por el tema
 * `quirofano:<unidad>` y, sin canal, por el sondeo de la huella; entonces se pide un refresco.
 */

function transporteDeSiempre(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(() => leerAparte("canalDeQuirofano"));
}

/**
 * Quirófano en vivo: un refresco cuando cambia algo de la unidad. Lo de `yo` (quien mira) dentro del
 * rango que cubre la huella no relee dos veces: se compara antes. Ningún aviso se descarta por su
 * fecha: programar en otra semana también mueve la cola, los pendientes y las bandejas a la vista.
 * `releer`: cómo se piden los datos frescos (de siempre, `releerPantalla`); una función estable.
 */
export function useQuirofanoEnVivo(
  huella: string | null,
  desde: string,
  hasta: string,
  yo: string | null = null,
  releer?: () => void,
) {
  const [refrescando, iniciar] = useTransition();
  const huellaRef = useRef(huella);
  const alDiaRef = useRef<ReturnType<typeof crearPuestaAlDia> | null>(null);
  useEffect(() => {
    const toques = vigilarToques();
    const senales = () => leerSenales(document, OPCIONES_EN_VIVO);
    const alDia = crearPuestaAlDia({
      visible: () => document.visibilityState === "visible",
      seguro: () => esMomentoSeguro(senales()),
      pintada: () => huellaRef.current,
      leerHuella: () =>
        leerAparte("versionDeQuirofano", { desde, hasta }).catch(sinConexionCallada),
      // Por una acción y no con `router.refresh()`: el marco de Piso escucha el mismo cambio y también
      // refresca. Si la dirección se cambió sin pasar por la página (otra semana, `?programar=`), Next
      // no reconoce lo que llega y, con dos refrescos a la vez, recarga la página entera: se pierde la
      // hoja abierta y lo escrito. La respuesta de la acción trae la página completa y lo pone al día.
      aplicar: () =>
        iniciar(async () => {
          if (releer) return releer();
          await soloLeer(releerPantalla).catch(sinConexionCallada);
        }),
      guardando: () => senales().enviosEnCurso > 0,
      pudoSerAqui: toques.recientes,
    });
    alDiaRef.current = alDia;
    const quitar = suscribirQuirofano(
      {
        alAviso: (a) => alDia.aviso(null, esPropioDeQuirofano(a, yo, desde, hasta)),
        alEstado: (v) => alDia.estado(v),
      },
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
      toques.quitar();
      alDia.cancelar();
      alDiaRef.current = null;
      dejarDeOir();
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("close", yaMismo, true);
    };
  }, [desde, hasta, yo, releer]);
  useEffect(() => {
    huellaRef.current = huella;
    alDiaRef.current?.pintadaNueva();
  }, [huella]);
  useEffect(() => {
    if (!refrescando) alDiaRef.current?.refrescoTermino();
  }, [refrescando]);
}
