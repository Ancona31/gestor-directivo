"use client";

/**
 * Paso del comentario de una valoración (VPO o VPA), igual en el ingreso y en "Completar
 * protocolo" (decisión del 29-nov, ronda nocturna): se pide siempre y nunca bloquea.
 *  - Apto: "¿Alguna recomendación?" con "Ninguna" de un toque (avanza), sugerencias y texto.
 *  - Apto con recomendación: la recomendación (sugerencias y texto); se puede seguir sin ella.
 *  - No apto: "¿Por qué no fue apto?" con el campo destacado y enfocado y sugerencias; se puede
 *    seguir vacío y el resumen lo marca "sin motivo".
 */
import type { ReactNode } from "react";
import {
  BotonPie,
  CampoEmbudo,
  GrupoOpcionesEmbudo,
  EncabezadoGrupo,
  OpcionEmbudo,
  SugerenciasTexto,
} from "@/componentes/ui";
import { ETIQUETA_RESULTADO_VALORACION, type ResultadoValoracion } from "@/lib/dominio/censo";
import { MOTIVOS_NO_APTO, RECOMENDACIONES_VALORACION, preguntaNota } from "./flujo-ingreso";

export function pantallaComentario({
  tipo,
  resultado,
  nota,
  alCambiar,
  alNinguna,
  alListo,
}: {
  tipo: "vpo" | "vpa";
  resultado: ResultadoValoracion;
  nota: string;
  alCambiar: (texto: string) => void;
  /** "Ninguna" (solo en apto): guarda vacío y avanza. */
  alNinguna: () => void;
  alListo: () => void;
}): { seccion: string; pregunta: string; ayuda: string; contenido: ReactNode; pie: ReactNode } {
  const noApto = resultado === "no_apto";
  const etiqueta = tipo === "vpo" ? "VPO" : "VPA";
  return {
    seccion: `Valoraciones · ${etiqueta} ${ETIQUETA_RESULTADO_VALORACION[resultado].toLowerCase()}`,
    pregunta: preguntaNota(resultado),
    ayuda: noApto
      ? "Se mostrará donde se decide qué hacer con el paciente. Puedes seguir sin escribirlo."
      : "Lo que pidió el valorador; viaja a la programación.",
    contenido: (
      <>
        {resultado === "apto" ? (
          <GrupoOpcionesEmbudo etiqueta="Sin recomendación">
            <OpcionEmbudo
              id={`o-${tipo}Nota-ninguna`}
              titulo="Ninguna"
              icono="cheque"
              color="verde"
              seleccionada={false}
              onClick={alNinguna}
            />
          </GrupoOpcionesEmbudo>
        ) : null}
        {noApto ? null : <EncabezadoGrupo>Toca una o escribe</EncabezadoGrupo>}
        <CampoEmbudo
          etiqueta={noApto ? "Motivo del no apto" : "Recomendación"}
          etiquetaVisible={noApto}
          nombreCampo={`${tipo}Nota`}
          enfocar={noApto}
          valor={nota}
          maxLength={300}
          placeholder={noApto ? "p. ej. TSH elevada: control tiroideo" : "p. ej. corregir Hb"}
          alCambiar={alCambiar}
          alEnter={alListo}
          tono={noApto && !nota.trim() ? "aviso" : null}
          pista={noApto && !nota.trim() ? "Sin motivo, el resumen lo marca." : undefined}
        />
        <SugerenciasTexto
          etiqueta="Sugerencias"
          sugerencias={noApto ? MOTIVOS_NO_APTO : RECOMENDACIONES_VALORACION}
          valor={nota}
          alCambiar={alCambiar}
        />
      </>
    ),
    pie: (
      <BotonPie id="f-ok" onClick={alListo}>
        {nota.trim() ? "Listo" : noApto ? "Seguir sin motivo" : "Seguir"}
      </BotonPie>
    ),
  };
}
