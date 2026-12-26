/**
 * Alergias, enfermedades crónicas y anticoagulante en su renglón (maqueta aprobada por Ángel el 26-dic-2026): qué hay
 * anotado, cómo se dice y qué pide confirmar. La regla que manda es la de la base (1345): agregar suma, quitar confirma.
 * Puro.
 */
import type { TipoPendiente } from "./tipos";
import { ALERGIAS, ANTICOAGULANTES, CRONICAS } from "./ingreso";
import { PREGUNTAS_ANTECEDENTE, type PreguntaAntecedente } from "./siguiente-paso";

/** null: sin preguntar. []: contestó que no. Con algo: lo anotado (el anticoagulante, uno solo). */
export type Anotado = readonly string[] | null;
/** Lo que se veía al tocar, con el nombre del dato en la base. */
export type AntecedenteVisto = Partial<Record<PreguntaAntecedente, string[] | null>>;

export type CambioAntecedente =
  | { tipo: "agregar" | "quitar"; valor: string }
  /** «Ninguna» o «No». */
  | { tipo: "ninguna" }
  /** El paciente ya lo tenía y su pregunta sigue abierta: se confirma tal cual. */
  | { tipo: "confirmar" };

/** Toma, pero no se anotó cuál. */
export const ANTICOAGULANTE_SIN_ESPECIFICAR = "Sin especificar";

interface TextosAntecedente {
  titulo: string;
  /** El botón de un toque. */
  no: string;
  /** Cómo queda dicho. */
  vacio: string;
}

export const ANTECEDENTES: Record<PreguntaAntecedente, TextosAntecedente> = {
  alergias: {
    titulo: "Alergias",
    no: "Ninguna",
    vacio: "Sin alergias conocidas",
  },
  cronicas: {
    titulo: "Enfermedades crónicas",
    no: "Ninguna",
    vacio: "Ninguna",
  },
  anticoagulante: {
    titulo: "Anticoagulante",
    no: "No",
    vacio: "No toma",
  },
};

/** En una función: `ingreso.ts` y este archivo se importan entre sí por el índice. */
function opcionesDe(pregunta: PreguntaAntecedente): readonly { valor: string; titulo: string }[] {
  if (pregunta === "alergias") return ALERGIAS;
  if (pregunta === "cronicas") return CRONICAS;
  return ANTICOAGULANTES.map((a) => ({ valor: a, titulo: a }));
}

interface ConAntecedentes {
  paciente: { alergias: readonly string[]; sin_alergias_conocidas: boolean };
  comorbilidades: readonly string[];
  anticoagulante: boolean;
  anticoagulante_detalle: string | null;
  pendientes: readonly { id: string; tipo: TipoPendiente }[];
  /** Las que nadie ha contestado según la lectura (`sinContestarDe`). Sin este dato, un vacío no se lee como «no». */
  antecedentes_sin_contestar?: readonly PreguntaAntecedente[];
}

/**
 * Lo que nadie ha contestado, visto en la lectura completa: su pregunta sigue abierta, o se cerró con «No aplica»
 * (`cerradas`, de `app.antecedentes_sin_contestar`; undefined: no se pudo leer). Se calcula una vez al leer: quitar
 * después de `pendientes` una pregunta recién contestada no la vuelve un «no».
 */
export function sinContestarDe(
  pendientes: readonly { tipo: TipoPendiente }[],
  cerradas: readonly PreguntaAntecedente[] | undefined,
): PreguntaAntecedente[] | undefined {
  if (!cerradas) return undefined;
  return PREGUNTAS_ANTECEDENTE.filter(
    (q) => cerradas.includes(q) || pendientes.some((x) => x.tipo === `preguntar_${q}`),
  );
}

/** Lo anotado y su pregunta abierta, igual que lo lee la base (`app.antecedente_anotado`). */
export function antecedenteDe(
  p: ConAntecedentes,
  pregunta: PreguntaAntecedente,
): { anotado: Anotado; pendienteId: string | null } {
  const pendienteId = p.pendientes.find((x) => x.tipo === `preguntar_${pregunta}`)?.id ?? null;
  const contestada = !pendienteId && p.antecedentes_sin_contestar?.includes(pregunta) === false;
  const vacio = contestada ? [] : null;
  switch (pregunta) {
    case "alergias":
      return {
        anotado:
          p.paciente.alergias.length > 0 || p.paciente.sin_alergias_conocidas
            ? p.paciente.alergias
            : null,
        pendienteId,
      };
    case "cronicas":
      return { anotado: p.comorbilidades.length ? p.comorbilidades : vacio, pendienteId };
    case "anticoagulante":
      return {
        anotado: p.anticoagulante
          ? [p.anticoagulante_detalle ?? ANTICOAGULANTE_SIN_ESPECIFICAR]
          : vacio,
        pendienteId,
      };
  }
}

/** Cambia cuando cambia lo anotado: el historial dice «Ahora: …», así que se vuelve a leer con ella. */
export const firmaDeAntecedentes = (p: ConAntecedentes): string =>
  JSON.stringify([
    p.paciente.alergias,
    p.paciente.sin_alergias_conocidas,
    p.comorbilidades,
    p.anticoagulante,
    p.anticoagulante_detalle,
  ]);

/**
 * Lo que queda para la persona. El anticoagulante es uno: elegir otro lo cambia. Quitar lo último no es decir «ninguna»:
 * queda sin preguntar (Ángel, 26-dic).
 */
export function aplicarCambio(
  pregunta: PreguntaAntecedente,
  hay: Anotado,
  c: CambioAntecedente,
): string[] | null {
  if (c.tipo === "ninguna") return [];
  const lista = [...(hay ?? [])];
  if (c.tipo === "confirmar") return hay && lista;
  if (c.tipo === "quitar") {
    const quedan = lista.filter((x) => x !== c.valor);
    return quedan.length || hay?.length === 0 ? quedan : null;
  }
  if (pregunta === "anticoagulante") return [c.valor];
  return lista.includes(c.valor) ? lista : [...lista, c.valor];
}

/** ¿Dicen lo mismo, sin importar el orden? «Sin preguntar» (null) no es lo mismo que «ninguna». */
export function mismaLista(a: Anotado | undefined, b: Anotado | undefined): boolean {
  if (!a || !b) return a === b;
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Quitar una alergia o una crónica, o decir «ninguna» cuando ya hay algo, se confirma (Ángel, 25-dic). */
export function pideConfirmar(
  pregunta: PreguntaAntecedente,
  hay: Anotado,
  c: CambioAntecedente,
): boolean {
  if (pregunta === "anticoagulante" || !hay?.length) return false;
  return c.tipo === "ninguna" || (c.tipo === "quitar" && hay.includes(c.valor));
}

const tituloDe = (pregunta: PreguntaAntecedente, valor: string) =>
  opcionesDe(pregunta).find((o) => o.valor === valor)?.titulo ?? valor;

/** «Penicilina, Látex», «Sin alergias conocidas» o «Sin preguntar». `otra`: el detalle escrito de la crónica. */
export function textoAnotado(
  pregunta: PreguntaAntecedente,
  hay: Anotado,
  otra?: string | null,
): string {
  if (hay === null) return "Sin preguntar";
  if (!hay.length) return ANTECEDENTES[pregunta].vacio;
  return hay
    .map((x) => (x === "otra" && otra?.trim() ? `Otra: ${otra.trim()}` : tituloDe(pregunta, x)))
    .join(", ");
}

/**
 * Las fichas que se enseñan: «Ninguna» o «No», las opciones y, al final, lo anotado que no sea una de ellas. Siempre las
 * mismas y en el mismo lugar: al marcar una, las demás no se mueven bajo el dedo.
 */
export function fichasDe(
  pregunta: PreguntaAntecedente,
  hay: Anotado,
): { valor: string | null; titulo: string; marcada: boolean }[] {
  const opciones = opcionesDe(pregunta);
  const extra = (hay ?? []).filter((x) => !opciones.some((o) => o.valor === x));
  return [
    { valor: null, titulo: ANTECEDENTES[pregunta].no, marcada: hay?.length === 0 },
    ...[...opciones, ...extra.map((x) => ({ valor: x, titulo: x }))].map((o) => ({
      valor: o.valor,
      titulo: o.titulo,
      marcada: hay?.includes(o.valor) ?? false,
    })),
  ];
}

export interface TextoConfirmar {
  pregunta: string;
  yaTiene: string;
  quitar: string;
  dejar: string;
}

export function textoConfirmar(
  pregunta: PreguntaAntecedente,
  hay: readonly string[],
  c: CambioAntecedente,
): TextoConfirmar {
  const varias = c.tipo === "ninguna" && hay.length > 1;
  const quedaVacia = c.tipo === "quitar" && hay.length === 1 && hay[0] === c.valor;
  const vacio = pregunta === "alergias" ? "Sin alergias conocidas" : "Sin enfermedades crónicas";
  return {
    pregunta:
      c.tipo === "quitar" ? `¿Quitar «${tituloDe(pregunta, c.valor)}»?` : `¿Poner «${vacio}»?`,
    yaTiene: `Ya tiene: ${textoAnotado(pregunta, hay)}.${quedaVacia ? " Quedará «Sin preguntar» y su pregunta se abre otra vez." : ""}`,
    quitar: varias ? "Quitarlas" : c.tipo === "ninguna" ? "Quitarla" : "Quitar",
    dejar: varias ? "Dejarlas" : "Dejarla",
  };
}

/** ¿Lo que quedó en la base trae este cambio? Al repetir un envío, otra persona pudo deshacerlo ya. */
export function sigueComoLoPuse(quedo: Anotado, c: CambioAntecedente): boolean {
  if (c.tipo === "quitar") return !quedo?.includes(c.valor);
  if (quedo === null) return false;
  if (c.tipo === "agregar") return quedo.includes(c.valor);
  return c.tipo === "confirmar" || quedo.length === 0;
}

/** Un cambio en pocas palabras, para nombrar lo que no se ha guardado: «Penicilina», «quitar Látex», «Ninguna». */
export function textoCambio(pregunta: PreguntaAntecedente, c: CambioAntecedente): string {
  if (c.tipo === "agregar") return tituloDe(pregunta, c.valor);
  if (c.tipo === "quitar") return `quitar ${tituloDe(pregunta, c.valor)}`;
  return c.tipo === "ninguna" ? ANTECEDENTES[pregunta].vacio : "lo que ya tenía";
}

/** El aviso de lo que se guardó, con lo que devolvió la base: «Alergias: Penicilina», «Se quitó Penicilina». */
export function avisoAnotado(
  pregunta: PreguntaAntecedente,
  quedo: Anotado,
  c: CambioAntecedente,
): string {
  const t = ANTECEDENTES[pregunta].titulo;
  if (!sigueComoLoPuse(quedo, c)) return `Ya cambió. ${t}: ${textoAnotado(pregunta, quedo)}`;
  if (c.tipo === "quitar")
    return `Se quitó ${tituloDe(pregunta, c.valor)}${quedo === null ? `. ${t}: ${textoAnotado(pregunta, quedo)}` : ""}`;
  if (c.tipo === "agregar") return `${t}: ${tituloDe(pregunta, c.valor)}`;
  const texto = textoAnotado(pregunta, quedo);
  return c.tipo === "ninguna" && texto.startsWith("Sin ") ? texto : `${t}: ${texto}`;
}

/** El resumen de la sección plegada: qué falta preguntar, o lo que hay. */
export function resumenAntecedentes(
  p: ConAntecedentes,
  leer: (q: PreguntaAntecedente) => Anotado = (q) => antecedenteDe(p, q).anotado,
): string {
  const falta = PREGUNTAS_ANTECEDENTE.filter((q) => leer(q) === null);
  if (falta.length)
    return `Sin preguntar: ${falta.map((q) => ANTECEDENTES[q].titulo.toLowerCase()).join(", ")}`;
  const hay = PREGUNTAS_ANTECEDENTE.flatMap((q) => {
    const anotado = leer(q);
    return anotado?.length ? [textoAnotado(q, anotado)] : [];
  });
  return hay.length ? hay.join(" · ") : "Sin antecedentes";
}
