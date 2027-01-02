"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { crearPuestaAlDia, type PuestaAlDia } from "@/lib/en-vivo/al-dia";
import {
  crearFiltroQuirofano,
  seguirIds,
  type FiltroQuirofano,
} from "@/lib/en-vivo/filtro-quirofano";
import { mirarLectura, type LecturaAlDia } from "@/lib/en-vivo/lectura-por-cambios";
import { mirarQuirofano, type OpcionesPagina } from "@/lib/en-vivo/pantalla-por-cambios";
import type { PantallaQueMira } from "@/lib/en-vivo/por-cambios";
import { esCursor } from "@/lib/en-vivo/cursor";
import { esPropioDeQuirofano } from "@/lib/en-vivo/propio";
import { vigilarToques } from "@/lib/en-vivo/toques";
import { useLeePorCambios } from "@/lib/en-vivo/useLeePorCambios";
import { mirarCambios } from "@/lib/en-vivo/vigia-de-la-pestana";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { fallaDeAccionCallada, sinConexionCallada } from "@/lib/navegacion/acciones";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { releerPantalla } from "../../_material/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
import { soloLeer } from "@/lib/navegacion/fila";
import { useLlegando } from "../../_piso/AlInstante";
import { vieneRefrescoAjeno } from "../../_piso/memoria-de-modulos";

/**
 * Quirófano en vivo (lo usan «Mi servicio», la mesa y «Salas y horario»): lo que cambian otros llega por el tema
 * `quirofano:<unidad>` y, sin canal, por el sondeo de la huella; entonces se pide un refresco.
 *
 * Con el registro de cambios encendido (fase 3), la huella es un cursor: la pantalla se relee solo si cambió
 * algo de sus clases o de un paciente que sale en ella (`mirarQuirofano`), y el marco del piso no la relee.
 */

function transporteDeSiempre(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(() => leerAparte("canalDeQuirofano"));
}

const senales = () => leerSenales(document, OPCIONES_EN_VIVO);

/** ¿De qué pacientes habla? El filtro de siempre (`filtro-quirofano.ts`), para quien lee por cambios. */
export const filtrarPacientes =
  (enPantalla: () => ReadonlySet<string> | null) =>
  (pasar: (estancia: string | null, propio: boolean) => void) =>
    crearFiltroQuirofano({
      visible: () => document.visibilityState === "visible",
      enPantalla,
      preguntar: (e) =>
        leerAparte("pacientesEnQuirofano", { estancias: e }).catch(fallaDeAccionCallada),
      pasar,
    });

interface OpcionesQuirofano {
  /** Qué le importa, con el registro de cambios. */
  pantalla: PantallaQueMira;
  /** Lo que enseña: el cambio de un paciente que no sale ahí no la relee. Sin él, no mira pacientes. */
  enPantalla?: object;
  /** Cómo se piden los datos frescos (de siempre, `releerPantalla`); una función estable. */
  releer?: () => void;
  /** Leer solo a quienes cambiaron (`releerUnos`); una función estable. */
  releerUnos?: OpcionesPagina["releerUnos"];
}

/**
 * Quirófano en vivo: un refresco cuando cambia algo de la unidad. Lo de `yo` (quien mira) dentro del
 * rango que cubre la huella no relee dos veces: se compara antes. Ningún aviso se descarta por su
 * fecha: programar en otra semana también mueve la cola, los pendientes y las bandejas a la vista.
 */
export function useQuirofanoEnVivo(
  huella: string | null,
  desde: string,
  hasta: string,
  yo: string | null,
  { pantalla, enPantalla, releer, releerUnos }: OpcionesQuirofano,
) {
  const porCambios = useLeePorCambios(huella);
  const [refrescando, iniciar] = useTransition();
  const huellaRef = useRef(huella);
  /** Se ve lo de antes y lo de ahora ya viene (AlInstante): comparar pediría otra lectura. */
  const llegando = useLlegando();
  const llegandoRef = useRef(llegando);
  const idsRef = useRef<(() => ReadonlySet<string>) | null>(null);
  const filtra = enPantalla !== undefined;
  const alDiaRef = useRef<
    | (Pick<PuestaAlDia, "pintadaNueva" | "refrescoTermino" | "revisar"> & {
        filtro?: FiltroQuirofano | null;
      })
    | null
  >(null);
  // Con cursor los días no cuentan: pasar de semana no vuelve a empezar.
  const [d, h] = porCambios ? ["", ""] : [desde, hasta];
  useEffect(() => {
    // Por una acción y no con `router.refresh()`: el marco de Piso escucha el mismo cambio y también
    // refresca. Si la dirección se cambió sin pasar por la página (otra semana, `?programar=`), Next
    // no reconoce lo que llega y, con dos refrescos a la vez, recarga la página entera: se pierde la
    // hoja abierta y lo escrito. La respuesta de la acción trae la página completa y lo pone al día.
    const aplicar = () =>
      iniciar(async () => {
        if (releer) return releer();
        await soloLeer(releerPantalla).then(vieneRefrescoAjeno, sinConexionCallada);
      });
    const seguro = () => !llegandoRef.current && esMomentoSeguro(senales());
    const guardando = () => senales().enviosEnCurso > 0;
    if (porCambios) {
      const suya = mirarQuirofano({
        pantalla,
        pintada: () => huellaRef.current,
        seguro,
        guardando,
        yo,
        releer: aplicar,
        releerUnos,
        filtro: filtra ? filtrarPacientes(() => idsRef.current?.() ?? null) : undefined,
        mirar: mirarCambios,
      });
      alDiaRef.current = suya;
      return () => {
        suya.cancelar();
        alDiaRef.current = null;
      };
    }
    const toques = vigilarToques();
    const alDia = crearPuestaAlDia({
      visible: () => document.visibilityState === "visible" && !llegandoRef.current,
      seguro,
      pintada: () => huellaRef.current,
      leerHuella: () =>
        leerAparte("versionDeQuirofano", { desde: d, hasta: h }).catch(sinConexionCallada),
      aplicar,
      guardando,
      pudoSerAqui: toques.recientes,
    });
    alDiaRef.current = alDia;
    const quitar = suscribirQuirofano(
      {
        alAviso: (a) => alDia.aviso(null, esPropioDeQuirofano(a, yo, d, h)),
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
  }, [porCambios, d, h, yo, pantalla, filtra, releer, releerUnos]);
  useEffect(() => {
    huellaRef.current = huella;
    alDiaRef.current?.pintadaNueva();
  }, [huella]);
  // Ya llegó lo de esta visita: lo que cambió mientras venía se compara una vez, como al entrar.
  useEffect(() => {
    if (llegandoRef.current === llegando) return;
    llegandoRef.current = llegando;
    if (!llegando) alDiaRef.current?.revisar();
  }, [llegando]);
  useEffect(() => {
    if (!enPantalla) return;
    return seguirIds(enPantalla, (ids) => {
      idsRef.current = ids;
      alDiaRef.current?.filtro?.pintado();
    });
  }, [enPantalla]);
  useEffect(() => {
    if (!refrescando) alDiaRef.current?.refrescoTermino();
  }, [refrescando]);
}

/**
 * Quiénes operan (para cambiar el cirujano) viene solo con la página de «Mi servicio», no con lo que se
 * relee tras guardar: con el registro de cambios se mira aparte. `huella`: la de la página.
 */
export function useCirujanosEnVivo(huella: string | null, yo: string | null) {
  const porCambios = useLeePorCambios(huella);
  const [refrescando, iniciar] = useTransition();
  const huellaRef = useRef(huella);
  const llegando = useLlegando();
  const llegandoRef = useRef(llegando);
  const alDiaRef = useRef<ReturnType<typeof mirarQuirofano> | null>(null);
  useEffect(() => {
    if (!porCambios) return;
    const suya = mirarQuirofano(
      {
        pantalla: "cirujanos",
        pintada: () => huellaRef.current,
        seguro: () => !llegandoRef.current && esMomentoSeguro(senales()),
        guardando: () => senales().enviosEnCurso > 0,
        yo,
        releer: () =>
          iniciar(async () => {
            await soloLeer(releerPantalla).then(vieneRefrescoAjeno, sinConexionCallada);
          }),
        mirar: mirarCambios,
      },
      { aparte: true },
    );
    alDiaRef.current = suya;
    return () => {
      suya.cancelar();
      alDiaRef.current = null;
    };
  }, [porCambios, yo]);
  useEffect(() => {
    huellaRef.current = huella;
    alDiaRef.current?.pintadaNueva();
  }, [huella]);
  useEffect(() => {
    if (llegandoRef.current === llegando) return;
    llegandoRef.current = llegando;
    if (!llegando) alDiaRef.current?.revisar();
  }, [llegando]);
  useEffect(() => {
    if (!refrescando) alDiaRef.current?.refrescoTermino();
  }, [refrescando]);
}

/**
 * La franja «Liberar la de mañana» enseña pacientes de todo el hospital (a quién le falta cama): con el registro de
 * cambios se vuelve a leer solo ella cuando cambia uno, sin releer Mi servicio. Devuelve lo último que se leyó.
 * `deLaPagina`: null si quien mira no modera; entonces no oye nada.
 */
export function useOficialEnVivo(
  deLaPagina: LecturaOficial | null,
  huella: string | null,
  yo: string | null,
): LecturaOficial | null {
  const porCambios = useLeePorCambios(huella);
  const [aparte, setAparte] = useState<{ pagina: LecturaOficial | null; l: LecturaOficial } | null>(
    null,
  );
  const modera = deLaPagina !== null;
  /** La página de ahora ya viene, con su franja. */
  const llegando = useLlegando();
  const paginaRef = useRef({ deLaPagina, huella });
  const suya = useRef<LecturaAlDia | null>(null);
  useEffect(() => {
    paginaRef.current = { deLaPagina, huella };
    suya.current?.pintado(esCursor(huella) ? huella : null);
  }, [deLaPagina, huella]);
  useEffect(() => {
    if (!porCambios || !modera || llegando) return;
    const { huella: h } = paginaRef.current;
    const esta = mirarLectura<LecturaOficial>({
      clases: "franjaOficial",
      cursor: esCursor(h) ? h : null,
      leer: () => leerAparte("oficialConCursor").catch(fallaDeAccionCallada),
      recibir: (l) => setAparte({ pagina: paginaRef.current.deLaPagina, l }),
      guardando: () => senales().enviosEnCurso > 0,
      yo,
      mirar: mirarCambios,
    });
    suya.current = esta;
    return () => {
      suya.current = null;
      esta.dejar();
    };
  }, [porCambios, modera, llegando, yo]);
  // Lo que llegó después con la página ya lo trae.
  return aparte && aparte.pagina === deLaPagina ? aparte.l : deLaPagina;
}
