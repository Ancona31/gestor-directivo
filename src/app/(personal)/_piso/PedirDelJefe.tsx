"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import type { PedidoPendiente } from "@/lib/dominio/censo";
import { agregarPendienteDelJefeAccion } from "./acciones-pedir-jefe";
import { prepararPrioritarioAccion } from "./acciones-prioritarios";
import { usePiso } from "./contexto";
import { RenglonInterruptor } from "./AjustesDelPendiente";
import type { ResidenteParaPedir } from "./residentes-para-asignar";
import { fallaDeAccion, guardarAccion } from "@/lib/navegacion/acciones";

/**
 * «Agregar pendiente» del jefe en un solo paso (a1-ver-y-asignar, añadido B): en el mismo diálogo
 * elige a quién se asigna («¿Para un residente?», opcional) y si es prioritario, y el pendiente
 * (escrito con su tipo, con «Agregar») se guarda ya así. Sin elegir nada, se guarda
 * como siempre con un toque (`hayOpciones` falso: quien llama sigue su camino de siempre).
 * El médico de base tiene lo suyo en `usePedidoMedicoBase` (asigna; no marca prioritario).
 */
export function usePedidoDelJefe(abierto: boolean, esJefe: boolean) {
  const piso = usePiso();
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [prioritario, setPrioritario] = useState(false);
  const [guardando, iniciar] = useTransition();

  // Cada apertura empieza sin nada elegido desde el primer toque (no al llegar la lista: un toque
  // rápido antes de que llegue guardaría lo elegido la vez anterior).
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setPara(null);
      setPrioritario(false);
    }
  }

  useEffect(() => {
    if (!abierto || !esJefe) return;
    let vigente = true;
    void prepararPrioritarioAccion()
      .catch(fallaDeAccion)
      .then((r) => {
        if (!vigente) return;
        setResidentes(r && r.ok ? r.valor.residentes : []);
      });
    return () => {
      vigente = false;
    };
  }, [abierto, esJefe]);

  const agregar = useCallback(
    (
      estanciaId: string,
      pedido: PedidoPendiente,
      alTerminar: (r: { ok: true } | { ok: false; error: string }) => void,
    ) => {
      const elegido = residentes.find((r) => r.id === para) ?? null;
      guardarAccion(
        iniciar,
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
        (r) => {
          if (!r.ok) {
            if (r.sesionVencida) piso.revisar(r);
            alTerminar({ ok: false, error: r.error });
            return;
          }
          const v = r.valor;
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
          alTerminar({ ok: true });
        },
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
    /** Eligió residente o prioritario: el guardado va por `agregar`. */
    hayOpciones: esJefe && (para !== null || prioritario),
    agregar,
    guardando,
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
