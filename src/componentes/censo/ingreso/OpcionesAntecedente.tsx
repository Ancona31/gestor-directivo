"use client";

import { CasillasConNinguna, GrupoOpcionesEmbudo, OpcionEmbudo } from "@/componentes/ui";
import type { PreguntaAntecedente } from "@/lib/dominio/censo";
import { ALERGIAS, ANTICOAGULANTES, CRONICAS } from "./flujo-ingreso";

/** La pregunta tal como la hace el embudo de ingreso. */
export const TEXTO_PREGUNTA: Record<PreguntaAntecedente, string> = {
  alergias: "¿Tiene alergias?",
  cronicas: "¿Tiene enfermedades crónicas?",
  anticoagulante: "¿Toma anticoagulante?",
};

type Props =
  | {
      pregunta: "alergias" | "cronicas";
      /** null = sin contestar, [] = ninguna, [..] = las marcadas. */
      valor: readonly string[] | null;
      alElegirNinguna: () => void;
      alCambiar: (valor: string[]) => void;
    }
  | {
      pregunta: "anticoagulante";
      /** "no" o el nombre del anticoagulante; null = sin contestar. */
      valor: string | null;
      alElegir: (valor: string) => void;
    };

/**
 * Las opciones de alergias, enfermedades crónicas y anticoagulante: las MISMAS en el embudo de
 * ingreso y en la hoja que contesta la pregunta pendiente desde la ficha o Hoy (defecto D1).
 * «Sin alergias conocidas», «No, ninguna» y «No toma» van primero y se eligen de un toque.
 */
export function OpcionesAntecedente(props: Props) {
  if (props.pregunta === "anticoagulante")
    return (
      <>
        <GrupoOpcionesEmbudo etiqueta="No toma">
          <OpcionEmbudo
            id="o-anticoag-no"
            titulo="No toma"
            icono="cheque"
            color="verde"
            seleccionada={props.valor === "no"}
            onClick={() => props.alElegir("no")}
          />
        </GrupoOpcionesEmbudo>
        <GrupoOpcionesEmbudo titulo="Sí: ¿cuál?" columnas={2}>
          {ANTICOAGULANTES.map((a) => (
            <OpcionEmbudo
              key={a}
              tamano="chica"
              titulo={a}
              seleccionada={props.valor === a}
              onClick={() => props.alElegir(a)}
            />
          ))}
        </GrupoOpcionesEmbudo>
      </>
    );
  const alergias = props.pregunta === "alergias";
  return (
    <CasillasConNinguna
      idPrefijo={alergias ? "o-alergias" : "o-cronicas"}
      ninguna={{ titulo: alergias ? "Sin alergias conocidas" : "No, ninguna" }}
      encabezado={alergias ? "Sí: marca a qué" : "Sí: marca las que tenga"}
      opciones={alergias ? ALERGIAS : CRONICAS}
      valor={props.valor}
      alElegirNinguna={props.alElegirNinguna}
      alCambiar={props.alCambiar}
    />
  );
}
