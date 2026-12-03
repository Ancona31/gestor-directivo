"use client";

/**
 * Paso del texto de una valoración (VPO o VPA), igual en el ingreso y en "Completar protocolo".
 * «Apto» no llega aquí: no lleva texto (entrega 1 de docs/propuestas/flujo-valoraciones-preoperatorias.md).
 *  - Apto con recomendaciones: «¿Qué recomendaciones dejó?», escritas a mano como vienen en la nota
 *    (nunca un catálogo). Obligatorio: sin texto no se sigue.
 *  - No apto: "¿Por qué no fue apto?" con el campo destacado y enfocado y sugerencias; se puede
 *    seguir vacío y el resumen lo marca "sin motivo".
 */
import type { ReactNode } from "react";
import { BotonPie, CampoEmbudo, SugerenciasTexto } from "@/componentes/ui";
import { ETIQUETA_RESULTADO_VALORACION, type ResultadoValoracion } from "@/lib/dominio/censo";
import { MOTIVOS_NO_APTO, preguntaNota } from "./flujo-ingreso";

export function pantallaComentario({
  tipo,
  resultado,
  nota,
  alCambiar,
  alListo,
}: {
  tipo: "vpo" | "vpa";
  resultado: ResultadoValoracion;
  nota: string;
  alCambiar: (texto: string) => void;
  alListo: () => void;
}): { seccion: string; pregunta: string; ayuda: string; contenido: ReactNode; pie: ReactNode } {
  const noApto = resultado === "no_apto";
  const etiqueta = tipo === "vpo" ? "VPO" : "VPA";
  return {
    seccion: `Valoraciones · ${etiqueta} ${ETIQUETA_RESULTADO_VALORACION[resultado].toLowerCase()}`,
    pregunta: preguntaNota(resultado),
    ayuda: noApto
      ? "Se mostrará donde se decide qué hacer con el paciente. Puedes seguir sin escribirlo."
      : "Escríbelas como vienen en la nota. Se verán al programar y en la entrega.",
    contenido: (
      <>
        <CampoEmbudo
          etiqueta={noApto ? "Motivo del no apto" : "Recomendaciones"}
          etiquetaVisible={noApto}
          nombreCampo={`${tipo}Nota`}
          enfocar
          valor={nota}
          maxLength={500}
          placeholder={
            noApto
              ? "p. ej. TSH elevada: control tiroideo"
              : "p. ej. Tomar antihipertensivo la mañana de la cirugía"
          }
          alCambiar={alCambiar}
          alEnter={() => (noApto || nota.trim() ? alListo() : undefined)}
          tono={noApto && !nota.trim() ? "aviso" : null}
          pista={
            noApto && !nota.trim()
              ? "Sin motivo, el resumen lo marca."
              : noApto
                ? undefined
                : `${nota.length}/500`
          }
        />
        {noApto ? (
          <SugerenciasTexto
            etiqueta="Sugerencias"
            sugerencias={MOTIVOS_NO_APTO}
            valor={nota}
            alCambiar={alCambiar}
          />
        ) : null}
      </>
    ),
    pie: (
      <BotonPie id="f-ok" onClick={alListo} disabled={!noApto && !nota.trim()}>
        {nota.trim() ? "Listo" : noApto ? "Seguir sin motivo" : "Escribe las recomendaciones"}
      </BotonPie>
    ),
  };
}
