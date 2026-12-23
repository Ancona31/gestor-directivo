"use client";

import { useState } from "react";
import { useEsTelefono } from "@/componentes/quirofano";
import { Pantalla } from "@/componentes/ui";
import { PASOS_SOLICITUD, type PasoSolicitud } from "@/lib/dominio/quirofano/solicitud-externa";
import type { VigenciasMeses } from "@/lib/dominio/quirofano/vigencias";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { FormularioSolicitud } from "./FormularioSolicitud";

export const TITULO_SOLICITUD = "Solicitud de consulta externa";

/**
 * «Solicitar cirugía». En el teléfono son tres pasos cortos (maqueta de celular, 23-dic): «‹»
 * regresa al paso anterior y, desde el primero, a «Mi servicio». En grande, el formulario de siempre.
 */
export function PantallaSolicitud(props: {
  hoy: string;
  vigencias: VigenciasMeses;
  puedeEnviar: boolean;
  esJefe: boolean;
}) {
  const [paso, setPaso] = useState<PasoSolicitud>(0);
  const telefono = useEsTelefono();
  const irA = (p: PasoSolicitud) => {
    setPaso(p);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  return (
    <Pantalla
      titulo={telefono ? "Solicitar cirugía" : TITULO_SOLICITUD}
      subtitulo={
        <span className="max-md:hidden">
          Manda a un paciente a la cola de programación. Solo con el protocolo completo y vigente.
        </span>
      }
      volver={{
        href: RUTA_QUIROFANO,
        etiqueta: paso === 0 ? "Mi servicio" : PASOS_SOLICITUD[paso - 1],
        soloTelefono: true,
        alTocar:
          paso === 0
            ? undefined
            : (e) => {
                e.preventDefault();
                irA((paso - 1) as PasoSolicitud);
              },
      }}
    >
      <FormularioSolicitud {...props} paso={paso} alIrA={irA} />
    </Pantalla>
  );
}
