"use client";

import { useState } from "react";
import { Boton, Modal } from "@/componentes/ui";
import {
  OpcionesAntecedente,
  TEXTO_PREGUNTA,
} from "@/componentes/censo/ingreso/OpcionesAntecedente";
import type { PreguntaAntecedente } from "@/lib/dominio/censo";

export interface PreguntaAbierta {
  estanciaId: string;
  pregunta: PreguntaAntecedente;
  /** El pendiente que se cierra con la respuesta (sin él, solo se anota el dato). */
  pendienteId: string | null;
  paciente?: string;
}

/**
 * Contestar una pregunta del ingreso que quedó para después (defecto D1): la misma hoja de
 * opciones del embudo de ingreso. «Sin alergias conocidas», «No, ninguna», «No toma» o un
 * anticoagulante se guardan al tocarlos (un toque); marcar alergias o crónicas pide «Guardar».
 * Cerrar la hoja sin contestar no cierra el pendiente.
 */
export function HojaPregunta({
  abierta,
  alCerrar,
  alContestar,
  guardando,
}: {
  abierta: PreguntaAbierta | null;
  alCerrar: () => void;
  alContestar: (respuesta: string[]) => void;
  guardando: boolean;
}) {
  // La última abierta se conserva mientras la hoja sale (su animación de cierre).
  const [ultima, setUltima] = useState<PreguntaAbierta | null>(abierta);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  if (abierta && abierta !== ultima) {
    setUltima(abierta);
    setMarcadas([]);
  }
  const p = abierta ?? ultima;
  const multiple = p?.pregunta === "alergias" || p?.pregunta === "cronicas";
  return (
    <Modal
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo={p ? TEXTO_PREGUNTA[p.pregunta] : ""}
      descripcion={p?.paciente}
      tamano="chico"
      acciones={
        multiple ? (
          <Boton
            cargando={guardando}
            textoCargando="Guardando…"
            disabled={marcadas.length === 0}
            onClick={() => alContestar(marcadas)}
          >
            Guardar
          </Boton>
        ) : undefined
      }
    >
      {p ? (
        <div className="flex flex-col gap-1 pb-2" data-hoja-pregunta={p.pregunta}>
          {p.pregunta === "anticoagulante" ? (
            <OpcionesAntecedente
              pregunta="anticoagulante"
              valor={null}
              alElegir={(a) => {
                if (!guardando) alContestar(a === "no" ? [] : [a]);
              }}
            />
          ) : (
            <OpcionesAntecedente
              pregunta={p.pregunta}
              valor={marcadas.length ? marcadas : null}
              alElegirNinguna={() => {
                if (!guardando) alContestar([]);
              }}
              alCambiar={setMarcadas}
            />
          )}
        </div>
      ) : null}
    </Modal>
  );
}
