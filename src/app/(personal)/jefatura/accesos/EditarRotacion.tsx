"use client";

import { useState } from "react";
import { Boton, ControlSegmentado, Hoja } from "@/componentes/ui";
import { problemaPeriodo, seEncima } from "@/lib/acceso/registro";
import type { useGuardadosDePersona } from "../_componentes/useGuardadosDePersona";
import type { PersonaFicha } from "../datos";
import { CamposPeriodo } from "./CamposPeriodo";

type Guardar = ReturnType<ReturnType<typeof useGuardadosDePersona>["periodoDeRotacion"]>;

/**
 * «Rotación» de la ficha (maqueta del pedido 120): de planta, o rotante con su primer y su último día.
 * Quien ya terminó no pasa por aquí: vuelve con «Reactivar rotación».
 */
export function EditarRotacion({
  persona: p,
  guardar,
  hoy,
  ocupado,
  error,
  alCerrar,
}: {
  persona: PersonaFicha;
  /** Cómo guardarla, con lo que se veía al abrir; null, cerrada. */
  guardar: Guardar | null;
  hoy: string;
  ocupado: boolean;
  error: string | null;
  alCerrar: () => void;
}) {
  return (
    <Hoja
      abierto={guardar !== null}
      alCerrar={alCerrar}
      titulo="Rotación"
      justa
      accionIzquierda={
        <button
          type="button"
          onClick={alCerrar}
          className="min-h-toque px-2 text-cuerpo text-acento active:opacity-50"
        >
          Cancelar
        </button>
      }
    >
      {guardar ? (
        <Formulario p={p} guardar={guardar} hoy={hoy} ocupado={ocupado} error={error} />
      ) : null}
    </Hoja>
  );
}

function Formulario({
  p,
  guardar,
  hoy,
  ocupado,
  error,
}: {
  p: PersonaFicha;
  guardar: Guardar;
  hoy: string;
  ocupado: boolean;
  error: string | null;
}) {
  const [rotante, setRotante] = useState(p.rotante);
  // Quien solo tiene su último día sigue así: no se inventa que empezó hoy.
  const sinInicio = p.rotante && p.finRotacion !== null && p.inicioRotacion === null;
  const [inicio, setInicio] = useState(p.inicioRotacion ?? (sinInicio ? "" : hoy));
  const [fin, setFin] = useState(p.finRotacion ?? "");
  const terminoAntes = p.rotacionesAnteriores.reduce<string | null>(
    (ultimo, r) => (ultimo && ultimo > r.fin ? ultimo : r.fin),
    null,
  );
  const cambioInicio = !p.rotante || inicio !== (p.inicioRotacion ?? "");
  const problema = rotante
    ? ((cambioInicio ? seEncima(inicio, terminoAntes, Number(hoy.slice(0, 4))) : null) ??
      problemaPeriodo(inicio || fin, fin, hoy))
    : null;
  return (
    <div className="flex flex-col gap-4 pb-2" data-editar-rotacion="">
      <p className="px-4 text-subencabezado text-texto-secundario">{p.nombre}</p>
      <div className="esquina-continua flex flex-col gap-3.5 rounded-grupo bg-superficie p-4">
        <ControlSegmentado
          etiqueta="Rotación"
          anchoCompleto
          opciones={[
            { valor: "planta", etiqueta: "De planta" },
            { valor: "rotante", etiqueta: "Rotante" },
          ]}
          valor={rotante ? "rotante" : "planta"}
          alCambiar={(v) => setRotante(v === "rotante")}
        />
        {rotante ? (
          <CamposPeriodo
            inicio={inicio}
            fin={fin}
            hoy={hoy}
            problema={problema}
            ocupado={ocupado}
            alInicio={setInicio}
            alFin={setFin}
          />
        ) : null}
        <Boton
          ancho="completo"
          cargando={ocupado}
          disabled={rotante && ((!inicio && !sinInicio) || !fin || problema !== null)}
          onClick={() =>
            guardar(
              rotante
                ? { rotante, inicio: inicio || null, fin }
                : { rotante: false, inicio: null, fin: null },
            )
          }
        >
          Guardar
        </Boton>
        {error ? (
          <p role="alert" className="text-pie text-rojo-texto">
            {error}
          </p>
        ) : null}
      </div>
      <p className="px-4 text-pie text-texto-secundario">
        {rotante ? "Al terminar se da de baja solo." : "No tiene fecha de salida."}
      </p>
    </div>
  );
}
