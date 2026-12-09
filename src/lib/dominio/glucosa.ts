/**
 * Glucosa en tres bandas (Ángel, 9 dic; base 0711). En mg/dL, por servicio:
 * - menor que el mínimo del normal (de fábrica 60): rojo, «hipoglucemia»;
 * - del mínimo al máximo del normal (60–125, en ayuno; los extremos son normales): normal;
 * - arriba del normal y hasta el corte de no operable (126–190): amarillo, alerta. No bloquea
 *   cirugía ni genera pendiente;
 * - arriba del corte de no operable (más de 190): rojo, «descontrol metabólico» y no operable.
 *
 * Un solo número arriba: el rojo y el «no operable» son el mismo corte (`glucosa_no_operable`). El
 * normal es el rango de la glucosa del servicio. La única regla: la usan el censo, la ficha, el
 * pase, la gráfica, la tabla, los impresos y la captura.
 */
export type BandaGlucosa = "hipoglucemia" | "normal" | "alerta" | "descontrol";

export interface LimitesGlucosa {
  /** Mínimo del normal: debajo, hipoglucemia. */
  min: number;
  /** Máximo del normal: arriba, alerta. */
  max: number;
  /** Corte de no operable: arriba, descontrol metabólico. */
  noOperable: number;
}

/** De fábrica (0711): 60–125, alerta hasta 190. */
export const GLUCOSA_FABRICA: Readonly<LimitesGlucosa> = Object.freeze({
  min: 60,
  max: 125,
  noOperable: 190,
});

export function bandaGlucosa(valor: number, l: LimitesGlucosa): BandaGlucosa {
  if (valor > l.noOperable) return "descontrol";
  if (valor < l.min) return "hipoglucemia";
  if (valor > l.max) return "alerta";
  return "normal";
}

/** Rojo, amarillo o nada: cómo se pinta. */
export function nivelGlucosa(valor: number, l: LimitesGlucosa): "rojo" | "alerta" | null {
  const b = bandaGlucosa(valor, l);
  return b === "normal" ? null : b === "alerta" ? "alerta" : "rojo";
}

const n = (v: number) => v.toLocaleString("es-MX", { maximumFractionDigits: 1 });

/** «Hipoglucemia», «Alerta», «Descontrol metabólico», «Dentro del normal». */
export const TEXTO_BANDA_GLUCOSA: Readonly<Record<BandaGlucosa, string>> = {
  hipoglucemia: "Hipoglucemia",
  normal: "Dentro del normal",
  alerta: "Alerta",
  descontrol: "Descontrol metabólico",
};

/** Lo que dice el aviso del censo y la ficha («Glucosa menor de 60: hipoglucemia»…). */
export function avisoGlucosa(valor: number, l: LimitesGlucosa): string | null {
  switch (bandaGlucosa(valor, l)) {
    case "hipoglucemia":
      return `Glucosa menor de ${n(l.min)}: hipoglucemia`;
    case "alerta":
      return `Glucosa mayor de ${n(l.max)}: alerta`;
    case "descontrol":
      return `Glucosa mayor de ${n(l.noOperable)}: descontrol metabólico, no operable`;
    default:
      return null;
  }
}

/** «Normal 60–125 · alerta hasta 190 · menos de 60, hipoglucemia; más de 190, no operable». */
export function textoBandasGlucosa(l: LimitesGlucosa): string {
  return `Normal ${n(l.min)}–${n(l.max)} · alerta hasta ${n(l.noOperable)} · menos de ${n(l.min)}, hipoglucemia; más de ${n(l.noOperable)}, no operable`;
}
