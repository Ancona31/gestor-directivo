/**
 * Las alergias de una cirugía del propio servicio en las pantallas de Quirófano (maqueta aprobada por
 * Ángel, dic-2026). Con los textos de la ficha de Piso, que es donde se contestan. Puro.
 */
import { textoAnotado } from "@/lib/dominio/censo/antecedentes";
import { fechaEnZona } from "@/lib/dominio/fechas";
import { fechaDiaMes } from "./dia";

/**
 * Con algo: todas las anotadas. []: ya se preguntó y no tiene conocidas. null: sin preguntar.
 * «sin_dato»: no está internado, y sin internamiento no hay dónde contestarlo. «no_leido»: la lectura
 * no lo trajo. «porConfirmar»: lo anotado antes, con su pregunta abierta otra vez (reingresó) o sin
 * internamiento: igual que en Piso, no vale como contestado. Sin valor: no se enseña (es de otro servicio); nunca quiere decir «no tiene».
 */
export type AlergiasQx =
  | string[]
  | {
      porConfirmar: string[];
      internado: boolean;
      /** «AAAA-MM-DD» en que se preguntó por última vez. */ el?: string;
    }
  | null
  | "sin_dato"
  | "no_leido";

export type EstadoAlergias =
  "tiene" | "ninguna" | "por-confirmar" | "sin-preguntar" | "sin-dato" | "no-leido";

/** Un internamiento del paciente en el servicio, con sus preguntas de alergias. */
export interface InternamientoConPregunta {
  id: string;
  creado_en: string;
  egreso_en: string | null;
  invalidada_en: string | null;
  pendientes: { estado: "abierto" | "resuelto" | "cancelado"; cerrado_en: string | null }[];
}

/** Lo que guarda la base; sin algo de esto, no se pudo leer. */
export interface AlergiasDeLaBase {
  paciente:
    | {
        alergias: string[];
        sin_alergias_conocidas: boolean;
        estancias: InternamientoConPregunta[] | null;
        unidades: { zona_horaria: string } | null;
      }
    | null
    | undefined;
  /** El internamiento en que se operó: lo contestado ahí vale para esa cirugía aunque ya egresó. */
  operadaEn?: string | null;
}

/**
 * El último día en que se contestó su pregunta. El internamiento que nació sin ella no dice si se preguntó al ingresar o si solo
 * trajo lo de antes: si es posterior, no se sabe cuándo fue la última y no se da fecha. Un «Cambiar» de la ficha no se cuenta.
 */
function preguntadasEl(estancias: InternamientoConPregunta[], zona: string | undefined) {
  if (!zona) return undefined;
  const contestadas = estancias.flatMap((e) =>
    e.pendientes.flatMap((x) => (x.estado === "resuelto" && x.cerrado_en ? [x.cerrado_en] : [])),
  );
  if (!contestadas.length) return undefined;
  const ultima = Math.max(...contestadas.map((x) => Date.parse(x)));
  if (estancias.some((e) => !e.pendientes.length && Date.parse(e.creado_en) > ultima))
    return undefined;
  return fechaEnZona(new Date(ultima), zona);
}

/** Egresó sin contestarla: su pregunta se canceló después de la última respuesta. */
function egresoSinContestar(e: InternamientoConPregunta): boolean {
  if (!e.egreso_en) return false;
  const ultima = e.pendientes.toSorted(
    (a, b) => Date.parse(b.cerrado_en ?? "") - Date.parse(a.cerrado_en ?? ""),
  )[0];
  return ultima?.estado === "cancelado";
}

/**
 * El internamiento que cuenta es el que el paciente tiene abierto, esté o no ligada a él la cirugía. Con
 * su pregunta abierta, o sin internamiento, lo de antes está por confirmar.
 */
export function alergiasDe({ paciente: p, operadaEn }: AlergiasDeLaBase): AlergiasQx {
  if (!p?.estancias) return "no_leido";
  const validas = p.estancias.filter((e) => !e.invalidada_en);
  const abierto = validas.find((e) => !e.egreso_en);
  const enQueSeOpero = validas.find((e) => !!operadaEn && e.id === operadaEn);
  const aqui =
    abierto ?? (enQueSeOpero && !egresoSinContestar(enQueSeOpero) ? enQueSeOpero : undefined);
  const abierta = !!aqui?.pendientes.some((x) => x.estado === "abierto");
  if (!p.alergias.length && !p.sin_alergias_conocidas) return aqui ? null : "sin_dato";
  if (abierta || (!aqui && !p.alergias.length)) {
    const el = preguntadasEl(validas, p.unidades?.zona_horaria);
    return { porConfirmar: p.alergias, internado: !!aqui, ...(el && { el }) };
  }
  return p.alergias;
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
  if (!Array.isArray(a)) {
    const anotado = a.porConfirmar.map((x) => textoAnotado("alergias", [x]));
    const cuando = a.el
      ? `Se preguntó por última vez el ${fechaDiaMes(a.el)} de ${a.el.slice(0, 4)}.`
      : "Se preguntó antes.";
    const texto = `${cuando} ${a.internado ? "Falta confirmarlo en Piso, en su ficha." : "Falta confirmarlo al internarse."}`;
    // Con algo anotado se avisa como siempre; un «no» sin confirmar nunca sale como contestado.
    return anotado.length
      ? { estado: "tiene", titulo: "Alergia por confirmar", lista: anotado, texto }
      : { estado: "por-confirmar", titulo: "Por confirmar: Sin alergias conocidas", texto };
  }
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
