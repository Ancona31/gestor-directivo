"use client";

import { useCallback, useEffect, useState } from "react";
import type { PedidoPendiente } from "@/lib/dominio/censo";
import { agregarPendienteDelJefeAccion } from "./acciones-pedir-jefe";
import { prepararPrioritarioAccion } from "./acciones-prioritarios";
import { usePiso } from "./contexto";
import { RenglonInterruptor } from "./AjustesDelPendiente";
import type { ResidenteParaPedir } from "./residentes-para-asignar";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { envioDe } from "./mandar-pendiente";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * «Agregar pendiente» del jefe en un solo paso (a1-ver-y-asignar, añadido B): en el mismo diálogo
 * elige a quién se asigna («¿Para un residente?», opcional) y si es prioritario, y el pendiente
 * (escrito con su tipo, con «Agregar») se guarda ya así. Sin elegir nada, se guarda
 * como siempre con un toque (`hayOpciones` falso: quien llama sigue su camino de siempre).
 * El médico de base tiene lo suyo en `usePedidoMedicoBase` (asigna; no marca prioritario).
 */
export function usePedidoDelJefe(
  abierto: boolean,
  esJefe: boolean,
  /** Regresa algo que no se guardó: lo que se había elegido. */
  alVolver?: { para: string | null; prioritario: boolean },
) {
  const piso = usePiso();
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [prioritario, setPrioritario] = useState(false);

  // Cada apertura empieza sin nada elegido desde el primer toque (no al llegar la lista: un toque
  // rápido antes de que llegue guardaría lo elegido la vez anterior).
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setPara(alVolver?.para ?? null);
      setPrioritario(alVolver?.prioritario ?? false);
    }
  }

  useEffect(() => {
    if (!abierto || !esJefe) return;
    let vigente = true;
    void soloLeer(prepararPrioritarioAccion)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (!vigente) return;
        setResidentes(r && r.ok ? r.valor.residentes : []);
      });
    return () => {
      vigente = false;
    };
  }, [abierto, esJefe]);

  const envio = useCallback(
    (estanciaId: string, pedido: PedidoPendiente) => {
      const elegido = residentes.find((r) => r.id === para) ?? null;
      return envioDe(
        pedido,
        {
          nombre: "Agregar pendiente del equipo",
          accion: agregarPendienteDelJefeAccion,
          args: (clave) => [
            estanciaId,
            pedido,
            {
              para: elegido?.id ?? null,
              prioritario,
              clave,
            },
          ],
          repetible: true,
        },
        (v) => {
          const a = elegido ? elegido.nombre : null;
          piso.avisar(
            v.prioritario
              ? {
                  titulo: a ? `Prioritario para ${a}` : "Agregado como prioritario",
                  mensaje: `${v.texto} · se avisa a todos los residentes`,
                  icono: "bandera",
                  tono: "rojo",
                }
              : v.sinAsignar
                ? {
                    titulo: "Pendiente agregado, sin asignar",
                    mensaje: `${v.texto} · ${v.sinAsignar}`,
                    icono: "atencion",
                    tono: "acento",
                  }
                : {
                    titulo: a ? `Agregado y asignado a ${a}` : "Pendiente agregado",
                    mensaje: v.texto,
                    icono: "persona",
                    tono: "acento",
                  },
          );
          return v.id;
        },
        piso.revisar,
      );
    },
    [residentes, para, prioritario, piso],
  );

  return {
    residentes,
    para,
    setPara,
    prioritario,
    setPrioritario,
    /** Eligió residente o prioritario: el guardado va por `envio`. */
    hayOpciones: esJefe && (para !== null || prioritario),
    envio,
  };
}

/**
 * «Prioritario» del jefe en «Agregar pendiente» (z1, lista de ajustes): su renglón con interruptor,
 * en rojo al encenderse. «Para» va en su propio renglón (`RenglonPara`).
 */
export function RenglonPrioritario({
  pedido,
  deshabilitado,
}: {
  pedido: ReturnType<typeof usePedidoDelJefe>;
  deshabilitado?: boolean;
}) {
  return (
    <RenglonInterruptor
      etiqueta="Prioritario"
      tono="rojo"
      checked={pedido.prioritario}
      disabled={deshabilitado}
      onChange={(e) => pedido.setPrioritario(e.currentTarget.checked)}
      data-agregar-prioritario=""
    />
  );
}
