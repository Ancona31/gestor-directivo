"use client";

/**
 * Lo que los avisos de toda la app (SubidasEnCurso.tsx) dicen de lo que se guarda y se lee:
 *  - «Guardando»: algo sigue en camino a la base y nada en la pantalla lo dice ya (su botón girando o
 *    su renglón). Solo si tarda: con buena red no parpadea. Nunca encima de un botón (PildoraLibre.tsx).
 *  - «Sigue guardando. No cierres la app.»: un guardado lleva mucho más de lo normal. Se dice en toda la app, aunque
 *    su botón ya gire, porque lo que se pide es no cerrarla. Se quita solo al contestar la base.
 *  - «Actualizando»: se ve lo último de este módulo mientras llega lo de ahora.
 *  - «No se guardó», con lo escrito: no se quita solo. «Reintentar» manda lo mismo con la misma clave.
 *  - «Falta guardar: Penicilina», con su paciente: alergias, crónicas y anticoagulante cuyo renglón no está a la vista.
 *  - «No se guardó tu «No se pudo» de la 301», con su motivo (AvisoNoSePudo.tsx).
 *  - Algo no terminó de guardarse porque la página se cerró o cambió la sesión: sin decir qué.
 */
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { IndicadorActividad } from "@/componentes/ui/Boton";
import {
  alCambiarEnviosEnCamino,
  esperandoDesde,
  hayEnviosEnCamino,
} from "@/lib/navegacion/acciones";
import { alCambiarLaRed, sinRed } from "@/lib/navegacion/sin-red";
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import { useActualizando } from "./actualizando";
import { PildoraLibre } from "./PildoraLibre";
import { AvisoNoSePudo } from "./AvisoNoSePudo";
import { AntecedenteSinRenglon, useAntecedentesSinRenglon } from "./AntecedenteSinGuardar";
import {
  enCamino,
  olvidarSinTerminar,
  quedoSinTerminar,
  soltarPorCambioDeSesion,
  useEnCamino,
  useNoSePudoSinGuardar,
} from "./en-camino";

export const PILDORA =
  "vidrio vidrio-barra flex max-w-full items-center gap-2 rounded-full px-3.5 py-2 text-pie text-texto";

/** Lo que tarda menos no se dice. */
const GUARDANDO_TRAS_MS = 400;
/** Un guardado normal tarda menos de 1 s, y con red lenta, unos 3: a los 5 ya no es lo de siempre. */
const SIGUE_TRAS_MS = 5_000;
const ACTUALIZANDO_TRAS_MS = 150;
/** Quien ya lo dice en su lugar. */
const YA_LO_DICE = 'button[aria-busy="true"], [data-en-camino]';
/** Quirófano y la colegiada tienen sus propios avisos. */
const CON_LO_SUYO = /^\/(quirofano|colegiada|proveedor)(\/|$)/;

function useTras(ms: number, activo: boolean): boolean {
  const [listo, setListo] = useState(false);
  if (!activo && listo) setListo(false);
  useEffect(() => {
    if (!activo) return;
    const t = window.setTimeout(() => setListo(true), ms);
    return () => window.clearTimeout(t);
  }, [ms, activo]);
  return activo && listo;
}

/** ¿El que más lleva esperando ya pasó de lo normal? Varios cortos seguidos no cuentan como uno largo. */
function useSigueGuardando(): boolean {
  const desde = useSyncExternalStore(alCambiarEnviosEnCamino, esperandoDesde, () => null);
  const [tardo, setTardo] = useState<number | null>(null);
  useEffect(() => {
    if (desde === null) return;
    const t = window.setTimeout(() => setTardo(desde), desde + SIGUE_TRAS_MS - Date.now());
    return () => window.clearTimeout(t);
  }, [desde]);
  return desde !== null && tardo === desde;
}

/** ¿Hay algo a la vista que ya diga que se guarda? Se mira de vez en cuando, solo mientras se guarda. */
function useYaSeDice(activo: boolean): boolean {
  const [dicho, setDicho] = useState(true);
  useEffect(() => {
    if (!activo) return;
    const mirar = () =>
      setDicho(
        [...document.querySelectorAll(YA_LO_DICE)].some((x) => x.getClientRects().length > 0),
      );
    mirar();
    const t = window.setInterval(mirar, 300);
    return () => window.clearInterval(t);
  }, [activo]);
  return dicho;
}

export function useAvisosDeGuardado(entrando: boolean): ReactNode {
  const suyo = CON_LO_SUYO.test(usePathname());
  const enviando = useSyncExternalStore(alCambiarEnviosEnCamino, hayEnviosEnCamino, () => false);
  const tarda = useTras(GUARDANDO_TRAS_MS, enviando && !suyo);
  const seDice = useYaSeDice(tarda);
  // Sin red ya lo dice la cápsula «Sin conexión» (AvisoSinRed.tsx).
  const cortada = useSyncExternalStore(alCambiarLaRed, sinRed, () => false);
  const actualizando = useTras(ACTUALIZANDO_TRAS_MS, useActualizando() && !cortada);
  const fallidos = useEnCamino().filter((x) => x.estado === "no-guardado" && !x.enHoja);
  const noSePudieron = useNoSePudoSinGuardar();
  const porGuardar = useAntecedentesSinRenglon();
  const [sinTerminar, setSinTerminar] = useState(false);

  // Se dice a quien ya entró: mientras se entra, la marca espera a su persona (pestana.ts).
  useEffect(() => {
    if (entrando) soltarPorCambioDeSesion();
    else if (quedoSinTerminar()) queueMicrotask(() => setSinTerminar(true));
  }, [entrando]);
  useEffect(
    () =>
      alCerrarseLaSesion(() => {
        if (soltarPorCambioDeSesion()) setSinTerminar(true);
      }),
    [],
  );

  const guardando = tarda && !seDice;
  const sigue = useSigueGuardando() && !entrando;
  if (
    !guardando &&
    !sigue &&
    !actualizando &&
    fallidos.length === 0 &&
    noSePudieron.length === 0 &&
    porGuardar.length === 0 &&
    !sinTerminar
  )
    return null;
  return (
    <>
      {actualizando || porGuardar.length > 0 ? (
        // Abajo, sobre las pestañas y la barra de acciones: arriba tapaba botones de la pantalla y, en la ficha de otro
        // paciente, su nombre.
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+min(7rem,112px)+var(--alto-sin-respuesta,0px))] flex max-h-[min(50dvh,calc(53dvh-var(--alto-sin-respuesta,0px)))] flex-col items-center gap-2 overflow-y-auto px-4 in-[dialog]:bottom-[calc(env(safe-area-inset-bottom)+1rem+var(--alto-sin-respuesta,0px))]">
          {porGuardar.map((x) => (
            <div
              key={x.llave}
              data-antecedente-por-guardar=""
              className="pointer-events-auto w-full max-w-sm shrink-0 rounded-2xl bg-superficie shadow-lg"
            >
              <AntecedenteSinRenglon {...x} />
            </div>
          ))}
          {actualizando ? (
            <p role="status" data-actualizando="" className={PILDORA}>
              <IndicadorActividad />
              <span className="font-semibold">Actualizando</span>
            </p>
          ) : null}
        </div>
      ) : null}
      {sigue ? (
        <PildoraLibre key="sigue" data-sigue-guardando="" className={PILDORA}>
          <IndicadorActividad />
          <span className="font-semibold">Sigue guardando. No cierres la app.</span>
        </PildoraLibre>
      ) : guardando ? (
        <PildoraLibre key="guardando" data-guardando="" className={PILDORA}>
          <IndicadorActividad />
          <span className="font-semibold">Guardando</span>
        </PildoraLibre>
      ) : null}
      {fallidos.map((x) => (
        <div
          key={x.id}
          data-no-se-guardo=""
          className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
        >
          <Aviso
            tono="atencion"
            anunciar="urgente"
            titulo="No se guardó el pendiente"
            accion={
              <div className="flex flex-wrap gap-2">
                <Boton
                  variante="tintado"
                  tamano="compacto"
                  onClick={() => enCamino.reintentar(x.id)}
                >
                  Reintentar
                </Boton>
                <Boton variante="plano" tamano="compacto" onClick={() => enCamino.descartar(x.id)}>
                  Descartar
                </Boton>
              </div>
            }
          >
            <span className="block font-semibold text-texto">
              {x.descripcion} · {x.paciente}
            </span>
            {x.motivo}
          </Aviso>
        </div>
      ))}
      {noSePudieron.length > 0 ? (
        // Uno debajo de otro; si no caben, se recorren: ninguno tapa a otro.
        <div className="pointer-events-auto flex max-h-[min(60dvh,30rem)] w-full max-w-sm flex-col gap-2 overflow-y-auto overscroll-contain rounded-grupo shadow-lg">
          {noSePudieron.map((x) => (
            <div key={x.id} data-aviso-no-se-pudo="" className="shrink-0">
              <AvisoNoSePudo x={x} />
            </div>
          ))}
        </div>
      ) : null}
      {sinTerminar ? (
        <div
          data-sin-terminar=""
          className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
        >
          <Aviso
            tono="atencion"
            anunciar="urgente"
            titulo="Algo no terminó de guardarse"
            accion={
              <Boton
                variante="tintado"
                tamano="compacto"
                onClick={() => {
                  olvidarSinTerminar();
                  setSinTerminar(false);
                }}
              >
                Entendido
              </Boton>
            }
          >
            La página se cerró o cambió la sesión mientras se guardaba. Revisa en el paciente qué
            quedó antes de repetirlo.
          </Aviso>
        </div>
      ) : null}
    </>
  );
}
