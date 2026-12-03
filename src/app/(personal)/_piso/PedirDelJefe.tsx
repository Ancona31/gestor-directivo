"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { clases, Icono } from "@/componentes/ui";
import type { TipoPendiente } from "@/lib/dominio/censo";
import { agregarPendienteDelJefeAccion } from "./acciones-pedir-jefe";
import { prepararPrioritarioAccion } from "./acciones-prioritarios";
import { usePiso } from "./contexto";
import { ParaResidente } from "./PedirPendiente";
import type { ResidenteParaPedir } from "./residentes-para-asignar";

/**
 * «Agregar pendiente» del jefe en un solo paso (a1-ver-y-asignar, añadido B): en el mismo diálogo
 * elige a quién se asigna («¿Para un residente?», opcional) y si es prioritario, y el pendiente
 * (uno rápido de un toque o el de texto con «Agregar») se guarda ya así. Sin elegir nada, se guarda
 * como siempre con un toque (`hayOpciones` falso: quien llama sigue su camino de siempre).
 * El médico de base tiene lo suyo en `usePedidoMedicoBase` (asigna; no marca prioritario).
 */
export function usePedidoDelJefe(abierto: boolean, esJefe: boolean) {
  const piso = usePiso();
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [prioritario, setPrioritario] = useState(false);
  const [guardando, iniciar] = useTransition();
  // Una clave por apertura: un doble toque o un reintento no duplican la asignación.
  const clave = useRef<string>("");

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
    clave.current = crypto.randomUUID();
    let vigente = true;
    void prepararPrioritarioAccion()
      .catch(() => null)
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
      pedido: { tipo: TipoPendiente } | { texto: string },
      alTerminar: (r: { ok: true } | { ok: false; error: string }) => void,
    ) => {
      const elegido = residentes.find((r) => r.id === para) ?? null;
      iniciar(async () => {
        const r = await agregarPendienteDelJefeAccion(estanciaId, pedido, {
          para: elegido?.id ?? null,
          prioritario,
          clave: clave.current || crypto.randomUUID(),
        });
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          alTerminar({ ok: false, error: r.error });
          return;
        }
        clave.current = crypto.randomUUID();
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
      });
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

/** Lo que el jefe decide al agregar: para quién (opcional) y si es prioritario. */
export function OpcionesDelJefe({
  pedido,
  deshabilitado,
}: {
  pedido: ReturnType<typeof usePedidoDelJefe>;
  deshabilitado?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3" data-opciones-jefe="">
      <ParaResidente
        residentes={pedido.residentes}
        para={pedido.para}
        alElegir={pedido.setPara}
        deshabilitado={deshabilitado}
        textoNadie="Sin asignar"
      />
      <button
        type="button"
        role="switch"
        aria-checked={pedido.prioritario}
        disabled={deshabilitado}
        onClick={() => pedido.setPrioritario(!pedido.prioritario)}
        data-agregar-prioritario=""
        className={clases(
          "boton-resorte inline-flex h-9 items-center gap-1.5 self-start rounded-full px-3.5 text-subencabezado disabled:opacity-50",
          pedido.prioritario
            ? "bg-rojo-suave font-semibold text-rojo-texto ring-2 ring-rojo-borde"
            : "bg-superficie text-texto",
        )}
      >
        <Icono nombre="bandera" tamano={15} grosor={2.2} />
        Prioritario
      </button>
    </div>
  );
}
