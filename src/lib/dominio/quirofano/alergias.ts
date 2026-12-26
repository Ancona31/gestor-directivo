/**
 * Las alergias de una cirugía del propio servicio en las pantallas de Quirófano (maqueta aprobada por
 * Ángel, dic-2026). Con los textos de la ficha de Piso, que es donde se contestan. Puro.
 */
import { textoAnotado } from "@/lib/dominio/censo/antecedentes";

/**
 * Con algo: todas las anotadas. []: ya se preguntó y no tiene conocidas. null: sin preguntar.
 * «sin_dato»: no está internado, y sin internamiento no hay dónde contestarlo. «no_leido»: la lectura
 * no lo trajo. Sin valor: no se enseña (es de otro servicio); nunca quiere decir «no tiene».
 */
export type AlergiasQx = string[] | null | "sin_dato" | "no_leido";

export type EstadoAlergias = "tiene" | "ninguna" | "sin-preguntar" | "sin-dato" | "no-leido";

/** Lo que guarda la base; `paciente` nulo: no se pudo leer. */
export interface AlergiasDeLaBase {
  internado: boolean;
  paciente: { alergias: string[]; sin_alergias_conocidas: boolean } | null | undefined;
}

export function alergiasDe({ internado, paciente: p }: AlergiasDeLaBase): AlergiasQx {
  if (!p) return "no_leido";
  if (p.alergias.length > 0) return p.alergias;
  if (p.sin_alergias_conocidas) return [];
  return internado ? null : "sin_dato";
}

export interface TextosAlergias {
  estado: EstadoAlergias;
  titulo: string;
  lista?: string[];
  texto?: string;
}

const NO_ES_NO = "No quiere decir que no tenga.";

export function textosDeAlergias(a: AlergiasQx): TextosAlergias {
  if (a === "no_leido")
    return {
      estado: "no-leido",
      titulo: "Alergias: no se pudieron leer",
      texto: `Vuelve a abrir la pantalla. ${NO_ES_NO}`,
    };
  if (a === "sin_dato")
    return {
      estado: "sin-dato",
      titulo: "Alergias: sin dato",
      texto: `No está internado y Argus todavía no las pregunta. ${NO_ES_NO}`,
    };
  if (a === null)
    return {
      estado: "sin-preguntar",
      titulo: "Alergias sin preguntar",
      texto: "Nadie lo ha contestado. Se contesta en Piso, en su ficha.",
    };
  if (!a.length)
    return { estado: "ninguna", titulo: textoAnotado("alergias", a), texto: "Ya se preguntó." };
  return { estado: "tiene", titulo: "Alergia", lista: a.map((x) => textoAnotado("alergias", [x])) };
}

/** En una frase, para la etiqueta de la tarjeta: «Alergia: Penicilina, Látex». null: no se enseña. */
export function etiquetaAlergias(a: AlergiasQx | undefined): string | null {
  if (a === undefined) return null;
  const { titulo, lista } = textosDeAlergias(a);
  return lista ? `${titulo}: ${lista.join(", ")}` : titulo;
}
